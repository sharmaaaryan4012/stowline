# Stowline | Route-Aware Trailer Loading

**Stowline** plans a delivery day the way a distribution centre has to: route first, then load. It generates a day of orders, gets the stop order and a truck-legal road route from openrouteservice, then packs a 53 ft dry van so the last stop's freight sits at the nose and every stop's freight is at the door when the truck arrives. A warehouse floor view, a 3D trailer and the route map all play the same load sequence, box by box.

**[Preview](#preview)** · **[How it works](#how-it-works)** · **[Architecture](#architecture)** · **[Packing rules](#packing-rules)** · **[Local Development](#local-development)**

---

## Overview

Trailer loading and routing are usually planned by different people with different tools. If the load plan ignores the route, freight for the first stop ends up behind freight for the last, and the driver unloads half the trailer at every door. Stowline ties them together: the route decides the stop order, the stop order decides the loading order (last in, first out), and the packer works inside that constraint while checking support, stacking limits, payload and axle balance.

Every day is reproducible. The seed is in the URL (`/?day=20261203&step=120`), so the same link always shows the same orders, the same route and the same load, paused at the same box.

---

## Preview

<table>
  <tr>
    <td colspan="2"><img src="docs/screens/desktop-1440x900-ors.png" alt="Stowline on a desktop: stop list and road route on the map at left, the fully loaded 3D trailer in the centre, the warehouse floor below it, load plan figures and the load sequence at right" /></td>
  </tr>
  <tr>
    <td align="center"><strong>Mid-load, step 120 of 188</strong></td>
    <td align="center"><strong>On a phone</strong></td>
  </tr>
  <tr>
    <td width="60%"><img src="docs/screens/desktop-1440x900-mid-load.png" alt="The same day paused at step 120: stops 7 to 4 are loaded from the nose, the floor view shows the remaining boxes in their staging lanes" /></td>
    <td width="40%" align="center"><img src="docs/screens/phone-390x844.png" alt="Stowline on a phone: the 3D trailer fills the screen above the playback dock and the Trailer, Floor, Load and Route tabs" width="300" /></td>
  </tr>
</table>

---

## Key Features

- **Route first**: stop order from openrouteservice's optimization endpoint (VROOM) with the `driving-hgv` profile, and the road polyline from openrouteservice directions with the tractor-trailer's length, width, height and weight as restrictions.
- **LIFO load plan**: the last stop is loaded first at the nose; each stop gets one contiguous slice of the trailer, so stop 1 is at the door.
- **Real constraints**: at least 75% base support, nothing stacked on fragile or high-value cartons, a stack-load limit per carton size passed down through every box underneath, the 45,000 lb payload limit, and a longitudinal centre of gravity kept in a 40% to 60% band.
- **One timeline, three views**: the warehouse floor (SVG, a lift carries each box from its staging lane to the dock and a placement robot sets it), the 3D trailer (three.js) and the step list all follow the same step index. Play, pause, step, scrub, or click any box in the sequence.
- **Map**: MapLibre GL with an OpenFreeMap basemap, the depot, numbered stops and the road route. Selecting a stop highlights its freight on the floor and in the trailer.
- **Built for every screen**: on phones and small tablets one view fills the screen (Trailer, Floor, Load, Route) above a thumb-reach playback dock; two columns on 1024 px tablets; three columns from 1280 px. The 3D view frames the whole trailer for any screen shape, takes one-finger orbit and pinch zoom, and lets the page scroll where it needs to. Keyboard: Space plays or pauses, arrow keys step, Home and End jump.
- **Overflow is reported, not hidden**: boxes that do not fit by space or by weight are listed as freight for a second trailer.
- **Never breaks without a key**: with no routing key, or if openrouteservice fails, the app falls back to nearest neighbour plus 2-opt over straight-line distances and says so on screen.

---

## How It Works

1. **Generate.** A 32-bit mulberry32 RNG seeded from the URL (default: today's date in Central time) picks 6 to 10 stops from a pool of 32 commercial locations around the Twin Cities, then 40 to 80 orders. Each order is cartons from a fixed catalog of six sizes, or 1 to 3 standard 48 x 40 in pallets. About 8% of cartons are fragile and about 5% high value.
2. **Route.** `GET /api/route?day=<seed>` rebuilds the stop set from the seed on the server, so the routing key is only spent on the app's own days. The result is cached by a hash of the stop set: in memory, then in committed files under `data/route-cache/`, then a live openrouteservice call.
3. **Pack.** `lib/packing/pack.ts` walks the stops in reverse delivery order. Inside each stop's zone it uses extreme-point placement with yaw-only rotation (this side up), sorting sturdy before fragile, then heavier, then larger. It picks the spot that extends the load least toward the door, then the lowest, then nearest the left wall, so freight builds as walls from floor to ceiling.
4. **Balance.** It computes the centre of gravity and the kingpin and tandem split. If the load sits ahead of the 40% band and there is free floor, the whole load moves back toward the door and the void at the nose is flagged for bracing.
5. **Play.** The placements become the load sequence that drives the floor animation, the 3D trailer and the step list.

---

## Architecture

```mermaid
graph TD
    subgraph Browser["Browser (Next.js client)"]
        URL["URL: ?day=seed&step=n"]
        Gen["lib/generate.ts<br/>seeded day: stops, orders, boxes"]
        Pack["lib/packing/pack.ts<br/>LIFO zones, extreme points,<br/>support, stack load, CoG"]
        Floor["Warehouse floor<br/>SVG, lift + placement robot"]
        Trailer["3D trailer<br/>three.js, react-three-fiber"]
        Map["Route map<br/>MapLibre + OpenFreeMap"]
        Steps["Timeline + load sequence"]
    end

    subgraph Server["Next.js route handler"]
        API["GET /api/route?day=seed"]
        Mem["In-memory cache"]
        Files["data/route-cache/*.json"]
        Fallback["Nearest neighbour + 2-opt<br/>straight segments"]
    end

    subgraph ORS["openrouteservice (api.heigit.org)"]
        Opt["VROOM optimization<br/>driving-hgv"]
        Dir["Directions driving-hgv<br/>GeoJSON, HGV restrictions"]
    end

    URL --> Gen
    Gen --> API
    API --> Mem --> Files
    Files -->|miss, key set| Opt --> Dir
    Files -->|miss, no key or error| Fallback
    Dir --> API
    Fallback --> API
    API -->|stop order + polyline| Pack
    Gen --> Pack
    Pack --> Steps
    Steps --> Floor
    Steps --> Trailer
    API --> Map
```

### Design decisions

| Decision | Why |
| --- | --- |
| Route before load | The delivery order fixes the loading order. Packing first and routing second gives a dense trailer that has to be dug through at every stop. |
| One contiguous zone per stop | Each stop's freight comes off in one piece at the door. It costs some cube, since every zone ends at a straight wall. |
| Yaw-only rotation | Cartons stay "this side up". The packer may turn a box on the floor but never tip it. |
| Stack load passed down the whole column | A box resting on two others shares its weight by contact area, and that share is checked against every box beneath, not only the one directly under it. |
| Seeded days in the URL | Any plan can be shared, reproduced and tested. Same seed, same orders, same route, same load. |
| Route cache committed to the repo | The deployed app serves precomputed routes for the coming month and only calls openrouteservice for other days, so the free quota does not matter. |
| Honest fallback | Without a key the route is labelled approximate and distances are straight-line. The app does not guess a driving time. |

---

## Packing Rules

The trailer (`lib/packing/trailer.ts`) is a typical 53 ft dry van interior from common manufacturer spec sheets: about 52 ft 6 in long (630 in), 100 in wide, 108 in usable height (the rear door opening is the binding height). Payload is 45,000 lb (about 20,412 kg). For balance reporting the kingpin is taken as 36 in behind the nose wall and the trailer tandem centre 480 in behind the kingpin; these are approximations.

| Carton | Size (in) | Weight (kg) | Max load on top (kg) |
| --- | --- | --- | --- |
| Small | 12 x 10 x 8 | 2 to 7 | 35 |
| Medium | 18 x 14 x 12 | 4 to 14 | 70 |
| Large | 24 x 18 x 16 | 8 to 22 | 110 |
| Extra-large | 30 x 24 x 20 | 12 to 32 | 150 |
| Flat | 36 x 24 x 8 | 6 to 18 | 60 |
| Tall | 20 x 16 x 30 | 10 to 26 | 90 |
| Pallet | 48 x 40 x 50 | 250 to 650 | 900 |

Over 31 consecutive generated days with their cached openrouteservice routes, the packer placed 8,554 of 9,014 boxes (the other 460 were reported as second-trailer freight), used 31% to 67% of the cube and 33% to 85% of the payload, and kept the centre of gravity in band on 30 of 31 days. The packer is a greedy heuristic, not an optimal solver.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router), React 19, TypeScript
- **3D**: three.js 0.187 with @react-three/fiber and @react-three/drei
- **Map**: MapLibre GL JS 5 with the OpenFreeMap style (no key)
- **Routing**: openrouteservice optimization (VROOM) and directions, `driving-hgv` profile
- **Styling**: Tailwind CSS 4, IBM Plex Sans and IBM Plex Mono
- **Tests**: Vitest (17 tests: packer, day generator, route fallback)
- **Discoverability**: per-page titles, descriptions and canonical URLs, Open Graph and Twitter cards, schema.org `SoftwareApplication` JSON-LD, `sitemap.xml`, `robots.txt`, `llms.txt` and `llms-full.txt`
- **Hosting**: Vercel (planned at stowline.saaryan.com). The only server code is the `/api/route` function; there is no database.

---

## Project Structure

```plaintext
stowline/
├── app/
│   ├── api/route/route.ts       # GET /api/route?day=seed
│   ├── layout.tsx               # Fonts, metadata, Open Graph
│   ├── page.tsx                 # The planner, seeded from the URL, plus JSON-LD
│   ├── terms/, privacy/         # Terms of Service and Privacy Policy
│   ├── not-found.tsx            # Custom 404
│   └── sitemap.ts, robots.ts
├── components/
│   ├── planner.tsx              # Shared timeline state for every view
│   ├── floor-view.tsx           # Warehouse floor, lift and placement robot (SVG)
│   ├── trailer-view.tsx         # 3D trailer (three.js)
│   ├── route-map.tsx            # MapLibre map
│   └── timeline.tsx, step-list.tsx, stop-list.tsx, stats-panel.tsx
├── lib/
│   ├── rng.ts                   # mulberry32 and seed parsing
│   ├── generate.ts              # One day of stops, orders and boxes
│   ├── data/                    # Carton catalog, depot and location pool
│   ├── packing/                 # Packer, trailer spec, tests
│   └── route/                   # openrouteservice client, cache, fallback, tests
├── public/                      # llms.txt, llms-full.txt, Open Graph image
├── data/route-cache/            # Precomputed routes, one file per stop set
├── scripts/precompute-routes.mjs
└── docs/screens/                # README screenshots
```

---

## Local Development

Requires Node.js 20 or newer.

```bash
# Install dependencies
npm install

# Run the dev server (http://localhost:3000)
npm run dev

# Run the tests
npm test

# Production build
npm run build
```

### Routing key (optional)

Copy `.env.example` to `.env.local` and set `ORS_API_KEY` to an openrouteservice key. `.env.local` is gitignored. Without a key, cached days still get real routes and every other day uses the approximate fallback.

To precompute more routes into `data/route-cache/`:

```bash
# Terminal 1: dev server that is allowed to write cache files
ROUTE_CACHE_WRITE=1 npm run dev

# Terminal 2: today plus the next 30 days, or a seed range
npm run precompute-routes
node scripts/precompute-routes.mjs 1 50
```

Each uncached day costs one optimization call and one directions call.

---

## Known Limits

- The packer is greedy. On heavy days it reaches about 55% to 67% of the cube before freight overflows, partly because each stop's zone ends at a straight wall.
- The load sequence assumes the placement robot can reach any free slot inside the current stop's zone.
- There is no lateral (left to right) balance check.
- Locations are plausible commercial areas with generic labels; no real customers are named.

---

## Author

Designed and built by [Aaryan Sharma](https://www.saaryan.com) ([GitHub](https://github.com/sharmaaaryan4012) · [LinkedIn](https://www.linkedin.com/in/sharmaaaryan)).
