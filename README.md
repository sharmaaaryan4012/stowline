# Stowline | Route-Aware Trailer Loading

**Stowline** plans a delivery day the way a distribution centre has to: route first, then load. It generates a day of orders, decides whether the day needs one 53 ft dry van or two, gets each truck's stops and a truck-legal road route from openrouteservice, then packs each van in stable floor-to-ceiling walls so that at every stop, that stop's freight comes off through the door without moving anything for a later stop. Airbags and load bars show how the load is held in place. The planner walks through it in four steps: Route, Cargo, Load (a 3D trailer or warehouse floor playing the load box by box) and Explain (the outcome, the rules and why each box went where it did).

**[Preview](#preview)** · **[How it works](#how-it-works)** · **[Architecture](#architecture)** · **[Packing rules](#packing-rules)** · **[Local Development](#local-development)**

---

## Overview

Trailer loading and routing are usually planned by different people with different tools. If the load plan ignores the route, freight for the first stop ends up behind freight for the last, and the driver unloads half the trailer at every door. Stowline ties them together: the route decides the stop order, the stop order decides the loading order (last stop at the nose), and the packer works inside that constraint while checking support, stacking limits, payload and axle balance.

Every day is reproducible. The seed is in the URL (`/?day=20261203&step=120`), so the same link always shows the same orders, the same route and the same load, paused at the same box.

---

## Preview

Four steps, in the order the problem is solved: plan the route, check the cargo, load the trailer, explain the load.

<table>
  <tr>
    <td align="center"><strong>1 Route</strong></td>
    <td align="center"><strong>2 Cargo</strong></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screens/flow/desktop-1440x900-route.png" alt="Route step: a large road map of the day's stops with the delivery order beside it, and distance, drive time, stops and orders above" /></td>
    <td width="50%"><img src="docs/screens/flow/desktop-1440x900-cargo.png" alt="Cargo step: space and weight gauges against one trailer, the verdict that the day fits in one truck, and the carton catalog drawn to scale with today's counts" /></td>
  </tr>
  <tr>
    <td align="center"><strong>3 Load</strong></td>
    <td align="center"><strong>4 Explain</strong></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screens/flow/desktop-1440x900-load.png" alt="Load step: the 3D trailer at box 120 with playback controls under it, a card naming the current box, its stop and why it went there, and the legend" /></td>
    <td width="50%"><img src="docs/screens/flow/desktop-1440x900-explain.png" alt="Explain step: outcome table (space, payload, centre of gravity, axle split, boxes loaded, limit) and the packing rules, each with a drawing and a link into the 3D view" /></td>
  </tr>
  <tr>
    <td align="center"><strong>Two-truck day</strong></td>
    <td align="center"><strong>On a phone</strong></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screens/flow/desktop-1440x900-two-trucks-route.png" alt="Route step on a two-truck day: both road routes on the map and the stops grouped by truck" /></td>
    <td width="50%" align="center"><img src="docs/screens/flow/phone-390x844-load.png" alt="Load step on a phone: the 3D trailer, playback controls, and the current box card below" width="300" /></td>
  </tr>
</table>

---

## Key Features

- **Route first**: stop order from openrouteservice's optimization endpoint (VROOM) with the `driving-hgv` profile, and the road polyline from openrouteservice directions with the tractor-trailer's length, width, height and weight as restrictions.
- **One or two trucks**: when a day's freight is more than one van can carry at a practical fill (65% of the cube or 95% of the payload), openrouteservice optimization gets two vehicles with cube and weight capacities, so each truck has its own stops, road route and load plan. Without a routing key the stops are split by sweep angle from the depot under the same capacities. Truck 1 / Truck 2 tabs on the Load and Explain steps switch the 3D view, floor, sequence and figures; both routes show on the map in their own colours.
- **Stable walls, no stop walls**: freight is loaded in walls across the full 100 in width, floor to ceiling, each tight against the nose or the wall before it. The last stop is loaded first, and at every stop no freight for a later stop sits on top of that stop's freight or between it and the door; an earlier stop's cartons may ride on top of a later stop's, so stops share walls instead of ending in one.
- **Securement**: dunnage airbags in every gap of 3 to 18 in, a load bar across the open face that the driver moves up after each stop, and a plain-words note on how that meets the FMCSA cargo securement rules (49 CFR 393.100 to 393.136).
- **Real constraints**: at least 75% base support, nothing stacked on fragile or high-value cartons, a stack-load limit per carton size passed down through every box underneath, the 45,000 lb payload limit, and a longitudinal centre of gravity kept in a 40% to 60% band.
- **Four guided steps**: Route (the map is the hero, with the delivery order beside it), Cargo (carton catalog drawn to scale, space and weight against one trailer, and the one-or-two-truck decision with its reason), Load (3D trailer or warehouse floor on one timeline, a card for the current box with the rule that put it there, and a legend), Explain (outcome, the rules in plain language with links into the 3D view, securement, and a searchable load sequence). The URL keeps the day, step, box and truck, so any view can be shared.
- **Map**: MapLibre GL with an OpenFreeMap basemap, the depot, numbered stops and the road route. Selecting a stop highlights its freight in the trailer.
- **Built for every screen**: checked on 13 device sizes from a 320 px phone to a 1920 px desktop, with no sideways scrolling and 44 px touch targets. The 3D view frames the whole trailer for any screen shape. With a keyboard, Space plays or pauses, arrow keys step, Home and End jump; each playback button shows its shortcut on hover.
- **Nothing hidden**: boxes that still do not fit are listed as left at the dock, and the Explain step says which limit bound first, space or payload.
- **Never breaks without a key**: with no routing key, or if openrouteservice fails, the app falls back to nearest neighbour plus 2-opt over straight-line distances and says so on screen.

---

## How It Works

1. **Generate.** A 32-bit mulberry32 RNG seeded from the URL (default: today's date in Central time) picks 6 to 10 stops from a pool of 32 commercial locations around the Twin Cities, then 40 to 76 orders. Each order is cartons from a fixed catalog of six sizes, or (about 20% of orders) 1 to 3 standard 48 x 40 in pallets. About 26% of days need a second truck and about 8% are over one truck's planned payload on weight alone. About 8% of cartons are fragile and about 5% high value.
2. **Route.** `GET /api/route?day=<seed>` rebuilds the stop set from the seed on the server, so the routing key is only spent on the app's own days. `lib/dispatch.ts` decides one truck or two from the day's cube and weight. The result is cached by a hash of the stops and their freight: in memory, then in committed files under `data/route-cache/`, then a live openrouteservice call (optimization with one or two capacitated vehicles, then directions per truck).
3. **Pack.** `lib/packing/pack.ts` packs each truck. It loads the last stop first and builds walls: a wall's depth comes from the next box in hand, and slots inside it are filled lowest first, then nose-most, then left-most, each with the box that fills it best. A slot is only taken if it is reachable from the door at that moment, its box rests on at least 75% support with no overhang over bare floor, nothing goes on fragile or high-value cartons, stacking limits hold down the column, and a stack taller than three times its base is braced by a neighbour or the sidewall. Fragile and high-value cartons may cap a column that is already within 8 in of the ceiling instead of waiting for the end of their stop. Several strategies (how deep each wall is, lowest-first or column-by-column filling, whether to keep usable headroom), each with two box orderings and then seeded restarts, are packed under a fixed work budget: the first plan that loads everything wins, otherwise the one with the most cube. `lib/packing/secure.ts` then places airbags in the gaps and load bars at the open face.
4. **Balance.** It computes the centre of gravity and the kingpin and tandem split. If the load sits ahead of the 40% band and there is free floor, the whole load moves back toward the door and the void at the nose is flagged for bracing.
5. **Play.** The placements become the load sequence that drives the floor animation, the 3D trailer and the step list.

---

## Architecture

```mermaid
graph TD
    subgraph Browser["Browser (Next.js client)"]
        URL["URL: ?day=seed&step=n"]
        Gen["lib/generate.ts<br/>seeded day: stops, orders, boxes"]
        Pack["lib/packing/pack.ts + secure.ts<br/>one plan per truck: walls, reachability,<br/>support, braced stacks, CoG, airbags, load bars"]
        Floor["Warehouse floor<br/>SVG, lift + placement robot"]
        Trailer["3D trailer<br/>three.js, react-three-fiber"]
        Map["Route map<br/>MapLibre + OpenFreeMap"]
        Steps["Timeline + load sequence"]
    end

    subgraph Server["Next.js route handler"]
        API["GET /api/route?day=seed"]
        Mem["In-memory cache"]
        Files["data/route-cache/*.json"]
        Fallback["Sweep split into trucks,<br/>nearest neighbour + 2-opt, straight segments"]
    end

    subgraph ORS["openrouteservice (api.heigit.org)"]
        Opt["VROOM optimization<br/>driving-hgv, 1 or 2 vehicles, cube + kg capacity"]
        Dir["Directions driving-hgv<br/>GeoJSON, HGV restrictions"]
    end

    URL --> Gen
    Gen --> API
    API --> Mem --> Files
    Files -->|miss, key set| Opt --> Dir
    Files -->|miss, no key or error| Fallback
    Dir --> API
    Fallback --> API
    API -->|stops + polyline per truck| Pack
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
| Stable walls over the densest score | v2's score filled wherever a box fitted and let boxes hang over bare floor, so towers stood with gaps between them. v3 builds walls and refuses overhangs over open floor: trapped space under the top fell from 34 ft3 to 8 ft3 per load and boxes with an open side from 56% to 40% ([docs/packing-v3.md](docs/packing-v3.md)). |
| A strategy portfolio over a single rule | No one wall rule suits every day. v4 tries several under one budget with v3's first, and lets fragile cartons cap nearly full columns. A day whose cartons fill 65% of the trailer now fits in one trailer 24 times in 25, against 18 for v3 ([docs/packing-v4.md](docs/packing-v4.md)). |
| A second truck instead of overflow | Dispatch plans each truck to the share the packer fits reliably, 65% of the cube, and sends a second one when the day needs more. The brief's 75% to 80% was not reached with every loading rule kept. |
| Fixed work budget for restarts | The packer tries several strategies and orderings, but stops after a fixed number of geometry checks, so the same day always gives the same plan and the slowest cached day packs in 270 ms in a browser. |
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

Over the 32 days with cached openrouteservice routes (Dec 3 2026 to Jan 3 2027, 8,882 boxes), v4 with dispatch used 44 trucks (12 two-truck days) and left nothing at the dock, against 48 trucks and 13 boxes left on 2 days for v3 (and 179 boxes on 13 days for v2 in one trailer). Per truck it used 43% of the cube on average (max 65%, v3 39% and 60%), kept the centre of gravity in band on all 44 loads, placed about 34 airbags per truck, and packed a whole day in 27 ms median, 199 ms at worst in Node. In one trailer, days whose cartons fill 65% to 70% of it now fit 17 times in 25 (v3: 8). On the 20 heaviest of 3,000 generated days both use two trucks and leave nothing behind. Full method and tables: [docs/packing-v4.md](docs/packing-v4.md); the walls and securement rules are in [docs/packing-v3.md](docs/packing-v3.md) and the v1 to v2 change in [docs/packing-v2.md](docs/packing-v2.md). The packer is a greedy heuristic with restarts, not an optimal solver.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router), React 19, TypeScript
- **3D**: three.js 0.187 with @react-three/fiber and @react-three/drei
- **Map**: MapLibre GL JS 5 with the OpenFreeMap style (no key)
- **Routing**: openrouteservice optimization (VROOM) and directions, `driving-hgv` profile
- **Styling**: Tailwind CSS 4, IBM Plex Sans and IBM Plex Mono
- **Tests**: Vitest (32 tests: every loading rule on plans from each packing strategy, multi-drop accessibility with earlier stops on top, delicate capping, determinism, securement, load sequence, two-truck dispatch and split, one-trailer fit at the planned share, day generator, route fallback)
- **Discoverability**: per-page titles, descriptions and canonical URLs, Open Graph and Twitter cards, schema.org `SoftwareApplication` JSON-LD, `sitemap.xml`, `robots.txt`, `llms.txt` and `llms-full.txt`
- **Hosting**: Vercel at stowline.saaryan.com. The only server code is the `/api/route` function; there is no database.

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
│   ├── planner.tsx              # Flow shell: day, timeline and URL state
│   ├── steps/                   # route-, cargo-, load- and explain-step.tsx
│   ├── floor-view.tsx           # Warehouse floor, lift and placement robot (SVG)
│   ├── trailer-view.tsx         # 3D trailer (three.js)
│   ├── route-map.tsx            # MapLibre map
│   └── flow-ui.tsx, legend.tsx, carton-iso.tsx, timeline.tsx, stop-list.tsx
├── lib/
│   ├── rng.ts                   # mulberry32 and seed parsing
│   ├── generate.ts              # One day of stops, orders and boxes
│   ├── dispatch.ts              # One truck or two, capacity split, cache key
│   ├── flow.ts, reasons.ts      # Step URLs; why each box went where it did
│   ├── data/                    # Carton catalog, depot and location pool
│   ├── packing/                 # Packer, securement, trailer spec, tests
│   └── route/                   # openrouteservice client, cache, fallback, tests
├── public/                      # llms.txt, llms-full.txt, Open Graph image
├── data/route-cache/            # Precomputed routes, one file per dispatched day
├── scripts/precompute-routes.mjs
├── bench/                       # Packer benchmarks, v1 to v4 (not part of npm test)
└── docs/                        # packing-v2.md to packing-v4.md, UX notes, screenshots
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

# Packer benchmark, v3 against v4 with dispatch (writes bench/results-v4.json)
npx vitest run -c bench/vitest.config.mts --root . bench/compare-v4.test.ts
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

Each uncached day costs one optimization call and one directions call per truck.

---

## Known Limits

- The packer is greedy with restarts. It reliably fits a day whose cartons fill 65% of one trailer's cube, and reaches about 70% on tighter days; keeping every stop reachable, firm support, fragile cartons on top, stack limits and braced stacks leave gaps. Gaps wider than 18 in are reported as needing void fill rather than drawn.
- At most two trucks per day.
- The load sequence assumes the placement robot can reach any slot that is clear in front and above; there is no reach-depth or forklift-mast limit.
- There is no lateral (left to right) balance check.
- Locations are plausible commercial areas with generic labels; no real customers are named.

---

## Author

Designed and built by [Aaryan Sharma](https://www.saaryan.com) ([GitHub](https://github.com/sharmaaaryan4012) · [LinkedIn](https://www.linkedin.com/in/sharmaaaryan)).
