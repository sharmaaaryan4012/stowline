# Stowline | Route-Aware Trailer Loading

**Stowline** plans a delivery day the way a distribution centre has to: route first, then load. It generates a day of orders, gets the stop order and a truck-legal road route from openrouteservice, then packs a 53 ft dry van so that at every stop, that stop's freight comes off through the door without moving anything for a later stop. A warehouse floor view, a 3D trailer and the route map all play the same load sequence, box by box.

**[Preview](#preview)** · **[How it works](#how-it-works)** · **[Architecture](#architecture)** · **[Packing rules](#packing-rules)** · **[Local Development](#local-development)**

---

## Overview

Trailer loading and routing are usually planned by different people with different tools. If the load plan ignores the route, freight for the first stop ends up behind freight for the last, and the driver unloads half the trailer at every door. Stowline ties them together: the route decides the stop order, the stop order decides the loading order (last stop at the nose), and the packer works inside that constraint while checking support, stacking limits, payload and axle balance.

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
- **Multi-drop load plan**: the last stop is loaded first at the nose, and at every stop no freight for a later stop sits on top of that stop's freight or between it and the door. Stops can share part of the trailer, so the boundary between two stops is a staircase rather than a straight wall.
- **Real constraints**: at least 75% base support, nothing stacked on fragile or high-value cartons, a stack-load limit per carton size passed down through every box underneath, the 45,000 lb payload limit, and a longitudinal centre of gravity kept in a 40% to 60% band.
- **One timeline, three views**: the warehouse floor (SVG, a lift carries each box from its staging lane to the dock and a placement robot sets it), the 3D trailer (three.js) and the step list all follow the same step index. Play, pause, step, scrub, or click any box in the sequence.
- **Map**: MapLibre GL with an OpenFreeMap basemap, the depot, numbered stops and the road route. Selecting a stop highlights its freight on the floor and in the trailer.
- **Built for every screen**: on phones and small tablets one view fills the screen (Trailer, Floor, Load, Route) above a thumb-reach playback dock; two columns on 1024 px tablets; three columns from 1280 px. The 3D view frames the whole trailer for any screen shape, takes one-finger orbit and pinch zoom, and lets the page scroll where it needs to. Keyboard: Space plays or pauses, arrow keys step, Home and End jump.
- **Overflow is reported, not hidden**: boxes that do not fit by space or by weight are listed as freight for a second trailer, and the Load plan panel says which limit bound first, cube or payload.
- **Never breaks without a key**: with no routing key, or if openrouteservice fails, the app falls back to nearest neighbour plus 2-opt over straight-line distances and says so on screen.

---

## How It Works

1. **Generate.** A 32-bit mulberry32 RNG seeded from the URL (default: today's date in Central time) picks 6 to 10 stops from a pool of 32 commercial locations around the Twin Cities, then 40 to 80 orders. Each order is cartons from a fixed catalog of six sizes, or 1 to 3 standard 48 x 40 in pallets. About 8% of cartons are fragile and about 5% high value.
2. **Route.** `GET /api/route?day=<seed>` rebuilds the stop set from the seed on the server, so the routing key is only spent on the app's own days. The result is cached by a hash of the stop set: in memory, then in committed files under `data/route-cache/`, then a live openrouteservice call.
3. **Pack.** `lib/packing/pack.ts` loads the last stop first and uses extreme-point placement over the whole trailer, nose to door, floor up, with yaw-only rotation (this side up). A slot is only taken if it is reachable from the door at that moment: nothing already loaded in front of it or above it. Since everything already loaded is for the same or a later stop, that one check keeps every stop unloadable without moving later freight. It prefers the slot that extends the load least toward the door, then the lowest, then nearest the left wall. Several box orderings and seeded restarts are packed under a fixed work budget, and the plan that loads the most cube wins.
4. **Balance.** It computes the centre of gravity and the kingpin and tandem split. If the load sits ahead of the 40% band and there is free floor, the whole load moves back toward the door and the void at the nose is flagged for bracing.
5. **Play.** The placements become the load sequence that drives the floor animation, the 3D trailer and the step list.

---

## Architecture

```mermaid
graph TD
    subgraph Browser["Browser (Next.js client)"]
        URL["URL: ?day=seed&step=n"]
        Gen["lib/generate.ts<br/>seeded day: stops, orders, boxes"]
        Pack["lib/packing/pack.ts<br/>multi-drop reachability, extreme points,<br/>restarts, support, stack load, CoG"]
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
| Multi-drop accessibility, not stop zones | v1 gave each stop one contiguous slice ending at a straight wall. Letting stops share slices, while keeping every stop unloadable from the door, placed 344 more boxes over 34 cached days and halved overflow on heavy days ([docs/packing-v2.md](docs/packing-v2.md)). |
| Fixed work budget for restarts | The packer tries several orderings, but stops after a fixed number of geometry checks, so the same day always gives the same plan and the worst day packs in about 200 ms in a browser. |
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

Over the 34 days with cached openrouteservice routes (9,964 boxes), the packer placed 9,848 boxes and sent 116 to a second trailer, against 9,504 and 460 for the earlier contiguous-zone packer. It used 31% to 73% of the cube (mean 54%) and 33% to 91% of the payload, kept the centre of gravity in band on all 34 days, and packed in 21 ms median, 176 ms at worst. On 20 heavy days that each need more than one trailer, overflow fell from 1,913 boxes to 969 and mean cube rose from 66% to 71%. Full method and per-day table: [docs/packing-v2.md](docs/packing-v2.md). The packer is a greedy heuristic with restarts, not an optimal solver.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router), React 19, TypeScript
- **3D**: three.js 0.187 with @react-three/fiber and @react-three/drei
- **Map**: MapLibre GL JS 5 with the OpenFreeMap style (no key)
- **Routing**: openrouteservice optimization (VROOM) and directions, `driving-hgv` profile
- **Styling**: Tailwind CSS 4, IBM Plex Sans and IBM Plex Mono
- **Tests**: Vitest (19 tests: packer including multi-drop accessibility and load-sequence checks, day generator, route fallback)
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
├── bench/                       # Packer v1 vs v2 benchmark (not part of npm test)
└── docs/                        # packing-v2.md, UX notes, screenshots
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

# Packer benchmark, v1 against v2 (writes bench/results.json)
npx vitest run -c bench/vitest.config.mts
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

- The packer is greedy with restarts. On heavy days it reaches about 64% to 77% of the cube before freight overflows; mixed carton sizes and the 75% support rule leave gaps.
- The load sequence assumes the placement robot can reach any slot that is clear in front and above; there is no reach-depth or forklift-mast limit.
- There is no lateral (left to right) balance check.
- Locations are plausible commercial areas with generic labels; no real customers are named.

---

## Author

Designed and built by [Aaryan Sharma](https://www.saaryan.com) ([GitHub](https://github.com/sharmaaaryan4012) · [LinkedIn](https://www.linkedin.com/in/sharmaaaryan)).
