# Packing v3: stable walls, securement and a second truck

## Why

Packer v2 fixed the straight stop walls of v1, but the load it builds is not one a dock crew would ship. On 20261210 (v2), 127 of 325 boxes have nothing in front of them toward the nose (they would slide forward under braking), 133 have an open side, and about 8% of the floor inside the load is bare. Two causes:

- A box may hang 25% over the box below. The floor under that overhang can never be filled, so towers form with gaps between them.
- The score (shortest reach toward the door, then lowest) fills wherever a box happens to fit, not a wall at a time.

It also never shows a second truck. Freight that does not fit is listed as overflow, and only on 9 of the 34 cached days.

## Plan

| Area | File | Change |
| --- | --- | --- |
| Packer | `lib/packing/pack.ts` | Wall building. The trailer is filled in walls across the full 100 in width, floor up to the 108 in ceiling, each wall tight against the nose or the wall before it. A wall's depth comes from the boxes in hand; slots inside a wall are filled lowest first, then nose-most, then left-most, and each slot takes the box that fills it best (depth closest to the wall depth, then largest). Boxes shallower than the wall leave a step that the next wall fills, so walls interlock. |
| | | Multi-drop rule unchanged in substance: boxes go last stop first and must be reachable from the door when placed. Because a stop's boxes are only ever loaded after every later stop's, an earlier stop can sit on top of a later stop, never the reverse, and stops share walls instead of ending in one. |
| | | Stability rules: at least 75% of the base supported and no overhang over open floor (the unsupported part must rest over freight, so no shadow is left underneath); no stack taller than 3 times its narrowest base side unless both sides are braced by a neighbour or a wall; existing rules kept (nothing on fragile or high-value cartons, stack-load limits down the column, yaw only, payload, CoG band). |
| | | Orderings and seeded restarts kept, under the fixed work budget. |
| Securement | `lib/packing/secure.ts` (new) | After packing: dunnage airbags for every gap of 3 to 18 in (wider gaps are counted as needing void fill or blocking) between a box and its neighbour or the sidewall, and for gaps toward the nose; a load bar at the rear face of the load and at the rear face left after each stop. Counts go in the load plan. |
| Generator | `lib/generate.ts`, `lib/data/catalog.ts` | Bigger days: more orders and more pallets, so about a third of days need a second truck and some heavy days reach the payload limit. Same random draws for the stop set, so cached routes keep matching their days. |
| Dispatch | `lib/dispatch.ts` (new), `lib/route/ors.ts`, `lib/route/fallback.ts`, `app/api/route/route.ts`, `lib/types.ts` | When the freight needs more than one trailer at a practical fill, ask openrouteservice optimization (VROOM) for two vehicles with cube and weight capacities, so each truck gets its own stops and road route. The fallback splits too: stops are assigned to two trucks by sweep angle from the depot under the same capacities, then each tour uses nearest neighbour plus 2-opt. The API returns one route per truck. |
| Model | `lib/model.ts` | One load plan per truck. |
| UI | `components/planner.tsx`, `trailer-view.tsx`, `floor-view.tsx`, `route-map.tsx`, `stats-panel.tsx`, `step-list.tsx`, `stop-list.tsx`, `timeline.tsx` | Trailer 1 / Trailer 2 switch for the 3D view, floor, load sequence and stats; the timeline plays the selected trailer. Both routes on the map in distinct colours. Airbags drawn as soft light blocks and load bars as thin bars across the trailer; a "How the load is secured" note. |
| Route cache | `data/route-cache/` | Re-precompute Dec 3 2026 to Jan 3 2027 (32 days) with the two-truck format, spacing the calls. |
| Tests | `lib/packing/pack.test.ts`, `lib/dispatch.test.ts` (new), `lib/route/fallback.test.ts` | Stability rules (no overhang over open floor, braced tall stacks), multi-drop with earlier-on-top allowed and later-on-top refused, securement output, the capacity split, determinism. |
| Bench and docs | `bench/`, this file, README, `public/llms*.txt`, project dossier | v2 against v3 on the same days: cube, payload, trucks, airbags, bare floor, unbraced boxes, runtime. |

## Results

Measured by `bench/compare-v3.test.ts` (raw rows in `bench/results-v3.json`):

```
npx vitest run -c bench/vitest.config.mts --root . bench/compare-v3.test.ts
```

v2 packs each day into one trailer and lists what does not fit. v3 dispatches the day to one or two trucks and packs each one. Load quality is measured on a 2 in grid by `bench/metrics.ts`: open floor is bare floor inside the loaded length; a box is unbraced fore if less than half of its nose-side face touches the nose wall or other boxes, and unbraced sideways if either side is more than 3 in from a box or the sidewall; trapped space is empty space under the top of the load.

### 32 days with cached openrouteservice routes (Dec 3 2026 to Jan 3 2027, 8,882 boxes)

| | v2, one trailer | v3, dispatch |
| --- | --- | --- |
| Trucks | 32 (13 days with overflow) | 48 (16 two-truck days) |
| Boxes left at the dock | 179 | 13 (on 2 days) |
| Cube used, mean per trailer | 57.2% (max 72.7%) | 39.2% (max 59.5%) |
| Payload, mean per trailer | 69.6% | 47.8% (max 80.1%) |
| Open floor inside the load | 11.1% | 11.2% |
| Boxes unbraced toward the nose | 36.0% | 33.2% |
| Boxes unbraced sideways | 55.5% | 39.9% |
| Trapped space under the top | 34 ft3 | 8 ft3 |
| Airbags per truck | none | 31 |
| Load bar positions per truck | none | 5.0 |
| Centre of gravity in band | 32 of 32 | 48 of 48 |
| Pack time, median / max | 10 / 73 ms | 26 / 108 ms (whole day) |

### 20 heaviest of seeds 1 to 3000 (6,774 boxes, fallback routes)

| | v2, one trailer | v3, dispatch |
| --- | --- | --- |
| Trucks | 20 | 40 |
| Boxes left at the dock | 1,024 (every day) | 0 |
| Cube used, mean per trailer | 70.9% | 47.0% (max 59.6%) |
| Payload, mean per trailer | 93.7% | 62.7% (max 84.4%) |
| Open floor | 8.8% | 12.0% |
| Unbraced toward the nose | 27.9% | 27.7% |
| Unbraced sideways | 51.6% | 40.0% |
| Trapped space | 27 ft3 | 7 ft3 |
| Airbags per truck | none | 28 |
| Pack time, median / max | 60 / 72 ms | 21 / 51 ms |

### Generator demand, seeds 1 to 1000

Days now have 40 to 76 orders and about 20% of orders are a pallet. Carton cube over trailer cube: p10 38.7%, median 55.6%, p90 73.7%, max 96.6%. Weight over payload: p10 44.0%, median 66.6%, p90 92.8%, max 135.3%. A truck is planned to 60% of the cube (2,363 ft3) and 95% of the payload (19,391 kg), so 39.0% of days need a second truck, and on 8.4% of days the weight alone is over one truck's planned payload.

### What this means

- The stop walls are gone and the load is steadier: a third fewer boxes have an open side, trapped space under the top fell by about three quarters, and every load has airbags and load bars placed.
- Cube per trailer went down because the freight that used to sit at the dock now rides in a second truck, and dispatch splits the day between the two. The fair comparison is boxes delivered: 13 left at the dock instead of 179 on the cached days, and none instead of 1,024 on the heavy days.
- The packer's honest ceiling is about 60 to 66% of the cube on one trailer. Each stop must stay reachable from the door, only firm support counts, fragile and high-value cartons ride on top with nothing above, and towers must be braced. That is why dispatch plans a truck to 60% of the cube rather than 80% or more. Getting higher would need a solver that plans whole walls at once (for example a layer or column generation approach), not a greedy one.
- Open floor did not improve. Box faces next to gaps wider than 18 in (about 40 per truck) are listed as needing void fill or blocking instead of being hidden.

### Screenshots

Same days, 1440 x 900, in `docs/screens/packing-v3/`: `before/` is v2 as deployed, `after/` is v3. `heavy-full` is 20261210 fully loaded (v2: one trailer with stop walls and overflow; v3: trailer 1, and `heavy-full-trailer2` for the second truck), `typical-full` is 20261203, `heavy-step150` is the same heavy day part-way through loading, and `two-truck-day` is 20261205 on trailer 2. Each has a `-page` version showing the whole screen.

### Securement and the rules

FMCSA's cargo securement rules (49 CFR 393.100 to 393.136) say cargo must be contained, immobilized or secured so it cannot shift in a way that hurts the vehicle's stability (393.100(c)). The performance standard is 0.8 g forward, 0.5 g rearward and 0.5 g sideways (393.102(a)); cargo in a sided vehicle that is in contact with, or close to, a wall or other cargo meets it (393.102(c)(2)), and 393.106(b) lists the means: structures of adequate strength, dunnage or dunnage bags, shoring bars and tiedowns. v3 follows that pattern: walls tight to the sidewalls and to each other, dunnage airbags in gaps of 3 to 18 in, and a load bar across the open face, moved up after each stop. No cargo net is drawn; the rules read for this did not call for one in a closed van, and the walls, bags and bars do that job.

v4 keeps these rules and raises the planned fill per truck from 60% to 65%: [packing-v4.md](packing-v4.md).
