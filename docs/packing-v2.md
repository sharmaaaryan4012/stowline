# Packing v2: multi-drop accessibility

## What changed

v1 gave every stop one contiguous slice of the trailer, loaded last stop first. Each slice ended at a straight wall across the full width and height, so the space above and beside the last row of every stop went unused.

v2 drops the slices and packs the whole trailer at once, nose to door, floor up, across the full 100 in width and 108 in height, under one rule taken from the multi-drop container loading literature (Bortfeldt and Wäscher's survey of container loading constraints; Junqueira, Morabito and Yamashita's multi-drop formulation):

- At stop k, with every earlier stop's freight already off, no box for a later stop sits **above** a stop-k box (overlapping its footprint), and
- no box for a later stop sits **between** a stop-k box and the door (overlapping its width x height projection).

Stops can now share part of the length. The boundary between two stops is a staircase instead of a wall.

## How it packs

1. Boxes are ordered last stop first. Within a stop, sturdy cartons come before fragile or high-value ones, so nothing is ever placed on them.
2. Extreme-point placement over the whole trailer. A candidate slot is accepted only if it is inside the trailer, collides with nothing, and is **reachable from the door at that moment**: no box already loaded is in front of it (overlapping its width x height) or above it (overlapping its footprint). Every box already loaded belongs to the same or a later stop, so this one check enforces the accessibility rule for every stop.
3. The existing rules still apply: at least 75% of the base supported, nothing on fragile or high-value boxes, stack-load limits passed down every column, yaw-only rotation, the 45,000 lb (20,412 kg) payload, the 40% to 60% centre-of-gravity band (the load is set back toward the door when it sits too far forward), and overflow to a second trailer.
4. Score: the slot whose front face is deepest toward the nose, then the lowest, then nearest the left wall, then nearest the nose.
5. Extreme points that a new box blocks (inside it, behind it from the door, or under it) are dropped.
6. Several orderings within each stop are packed: by weight, by volume, by footprint, by height and by longest side, then seeded shuffles (mulberry32, seeded from the box ids) of the best one. The plan that loads the most cube wins, then the most weight, then the centre of gravity nearest the middle of the band. When an attempt loads everything, the search stops. A fixed budget of geometry checks (14 million) caps the search, so the same day always gives the same plan on any machine.
7. The plan reports its **binding limit**: `payload` when any box was refused for weight, `space` when boxes were refused only because no reachable, supported slot was left, or none. The Load plan panel shows it.

## Method

- **Cached days**: the 34 days with committed openrouteservice routes (seeds 20261203 to 20270102, 42, 777 and 123456), each packed in its cached stop order.
- **Heavy days**: of seeds 1 to 3,000, the 20 whose freight needs the most of the trailer (the larger of cube demand and payload demand). None has a cached route, so they use the fallback stop order (nearest neighbour plus 2-opt). Every one of them needs more than one trailer.
- **Runtime**: median of 3 runs in Node 25 on an Apple silicon laptop. Browser time was measured on the production build in headless Chromium on the same laptop, from the `stowline:pack` performance measure.
- Reproduce with `npx vitest run -c bench/vitest.config.mts` (writes `bench/results.json`). `bench/pack-v1.ts` is the v1 packer, kept only for this comparison.

## Results

| Set | Metric | v1 (zones) | v2 (accessibility) |
| --- | --- | --- | --- |
| 34 cached days, 9,964 boxes | Boxes placed | 9,504 | 9,848 |
| | Boxes to trailer 2 | 460 (on 16 days) | 116 (on 9 days) |
| | Cube used, mean (range) | 52.6% (31.3% to 67.1%) | 54.4% (31.3% to 72.6%) |
| | Payload used, mean (range) | 63.0% (33.3% to 85.3%) | 64.8% (33.3% to 91.3%) |
| | Centre of gravity in band | 33 of 34 days | 34 of 34 days |
| | Pack time, median (max), Node | 7 ms (26 ms) | 21 ms (176 ms) |
| 20 heavy days, 7,199 boxes | Boxes placed | 5,286 | 6,230 |
| | Boxes to trailer 2 | 1,913 | 969 |
| | Cube used, mean (range) | 66.4% (60.3% to 71.5%) | 70.7% (64.0% to 77.3%) |
| | Payload used, mean | 89.0% | 92.2% |
| | Centre of gravity in band | 20 of 20 | 20 of 20 |
| | Pack time, median (max), Node | 7 ms (12 ms) | 131 ms (175 ms) |

- On the 18 cached days where everything already fit, v1 and v2 give the same cube and payload figures. Of the 16 days where v1 overflowed, v2 fits everything on 7 and loads 1.2 to 9.7 more points of cube on the other 9.
- Binding limit under v2: cube on all 9 cached days that still overflow; on the heavy set, cube on 16 days and payload on 4.
- v2 is not better on every day. Heavy seed 907 sends 69 boxes to trailer 2 against 64 for v1 (with 2.1 points more cube loaded). Heavy seed 2269 sends far fewer boxes (25 against 91) but loads 0.7 points less cube and less weight, because it keeps many small cartons and leaves some heavier freight behind. The search maximises cube, not box count.
- The restarts matter. With a single ordering, v2 sends 216 boxes to trailer 2 on the cached days and 1,003 on the heavy days (mean cube 53.2% and 67.2%).
- **Browser**: on the production build, packing heavy cached day 20261210 took 205 ms and typical day 20261203 took 10 ms (headless Chromium, the same laptop). Phones were not measured; expect them to be slower.

## Per day

Demand is the day's total carton volume and weight as a share of one trailer.

| Set | Seed | Stops | Boxes | Demand cube / kg | Cube v1 | Cube v2 | Payload v1 | Payload v2 | Trailer 2 v1 | Trailer 2 v2 | Binding v2 | ms v1 | ms v2 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cached | 20261203 | 7 | 188 | 37.7% / 46.0% | 37.7% | 37.7% | 46.0% | 46.0% | 0 | 0 | none | 12 | 8 |
| cached | 20261204 | 8 | 320 | 53.2% / 59.4% | 53.2% | 53.2% | 59.4% | 59.4% | 0 | 0 | none | 17 | 22 |
| cached | 20261205 | 8 | 350 | 89.0% / 112.9% | 67.1% | 72.0% | 81.4% | 84.5% | 64 | 12 | space | 15 | 176 |
| cached | 20261206 | 9 | 199 | 49.4% / 71.4% | 49.4% | 49.4% | 71.4% | 71.4% | 0 | 0 | none | 3 | 10 |
| cached | 20261207 | 6 | 381 | 47.8% / 49.7% | 47.8% | 47.8% | 49.7% | 49.7% | 0 | 0 | none | 16 | 30 |
| cached | 20261208 | 8 | 205 | 34.4% / 37.3% | 34.4% | 34.4% | 37.3% | 37.3% | 0 | 0 | none | 3 | 9 |
| cached | 20261209 | 6 | 250 | 67.7% / 91.3% | 62.2% | 67.7% | 85.3% | 91.3% | 14 | 0 | none | 19 | 14 |
| cached | 20261210 | 9 | 347 | 77.0% / 93.8% | 64.8% | 66.7% | 78.6% | 80.1% | 37 | 10 | space | 26 | 154 |
| cached | 20261211 | 8 | 372 | 63.3% / 69.2% | 61.6% | 63.1% | 68.4% | 69.1% | 15 | 1 | space | 24 | 144 |
| cached | 20261212 | 6 | 331 | 68.0% / 84.4% | 65.3% | 66.6% | 82.0% | 82.8% | 10 | 1 | space | 10 | 137 |
| cached | 20261213 | 8 | 302 | 54.0% / 62.5% | 53.7% | 54.0% | 62.2% | 62.5% | 5 | 0 | none | 8 | 19 |
| cached | 20261214 | 8 | 296 | 44.1% / 45.6% | 44.1% | 44.1% | 45.6% | 45.6% | 0 | 0 | none | 7 | 17 |
| cached | 20261215 | 7 | 252 | 51.8% / 63.9% | 51.8% | 51.8% | 63.9% | 63.9% | 0 | 0 | none | 5 | 12 |
| cached | 20261216 | 7 | 184 | 44.5% / 58.3% | 44.5% | 44.5% | 58.3% | 58.3% | 0 | 0 | none | 3 | 7 |
| cached | 20261217 | 7 | 363 | 65.3% / 80.4% | 58.2% | 64.1% | 75.7% | 79.7% | 49 | 8 | space | 8 | 154 |
| cached | 20261218 | 9 | 270 | 58.6% / 75.6% | 58.2% | 58.6% | 75.4% | 75.6% | 3 | 0 | none | 5 | 17 |
| cached | 20261219 | 9 | 205 | 38.5% / 45.1% | 38.5% | 38.5% | 45.1% | 45.1% | 0 | 0 | none | 3 | 8 |
| cached | 20261220 | 7 | 356 | 71.2% / 88.6% | 62.6% | 64.9% | 80.9% | 82.1% | 59 | 47 | space | 8 | 164 |
| cached | 20261221 | 9 | 334 | 53.4% / 54.2% | 53.4% | 53.4% | 54.2% | 54.2% | 0 | 0 | none | 7 | 21 |
| cached | 20261222 | 8 | 307 | 66.8% / 86.1% | 65.3% | 66.8% | 84.6% | 86.1% | 2 | 0 | none | 7 | 52 |
| cached | 20261223 | 6 | 147 | 54.8% / 76.3% | 54.8% | 54.8% | 76.3% | 76.3% | 0 | 0 | none | 2 | 4 |
| cached | 20261224 | 10 | 369 | 58.9% / 60.6% | 45.0% | 54.6% | 45.6% | 56.3% | 40 | 3 | space | 8 | 140 |
| cached | 20261225 | 9 | 200 | 44.6% / 57.4% | 44.6% | 44.6% | 57.4% | 57.4% | 0 | 0 | none | 3 | 8 |
| cached | 20261226 | 10 | 348 | 60.0% / 71.1% | 51.3% | 60.0% | 64.0% | 71.1% | 58 | 0 | none | 7 | 63 |
| cached | 20261227 | 8 | 301 | 64.8% / 81.3% | 60.5% | 64.8% | 75.1% | 81.3% | 3 | 0 | none | 7 | 96 |
| cached | 20261228 | 9 | 330 | 74.8% / 92.0% | 65.4% | 72.6% | 79.3% | 90.5% | 48 | 23 | space | 5 | 143 |
| cached | 20261229 | 8 | 370 | 55.0% / 57.6% | 51.6% | 55.0% | 53.1% | 57.6% | 6 | 0 | none | 11 | 51 |
| cached | 20261230 | 8 | 269 | 59.1% / 77.2% | 59.1% | 59.1% | 77.2% | 77.2% | 0 | 0 | none | 6 | 25 |
| cached | 20261231 | 7 | 308 | 49.1% / 52.1% | 49.1% | 49.1% | 52.1% | 52.1% | 0 | 0 | none | 9 | 16 |
| cached | 20270101 | 8 | 205 | 31.3% / 33.3% | 31.3% | 31.3% | 33.3% | 33.3% | 0 | 0 | none | 3 | 10 |
| cached | 20270102 | 8 | 355 | 79.5% / 98.6% | 64.4% | 67.9% | 79.2% | 81.5% | 47 | 11 | space | 9 | 132 |
| cached | 42 | 9 | 284 | 47.1% / 55.1% | 47.1% | 47.1% | 55.1% | 55.1% | 0 | 0 | none | 7 | 17 |
| cached | 777 | 9 | 357 | 42.2% / 38.8% | 42.2% | 42.2% | 38.8% | 38.8% | 0 | 0 | none | 9 | 24 |
| cached | 123456 | 7 | 309 | 47.6% / 51.5% | 47.6% | 47.6% | 51.5% | 51.5% | 0 | 0 | none | 9 | 19 |
| heavy | 2268 | 7 | 395 | 106.2% / 136.4% | 67.1% | 70.0% | 85.2% | 84.0% | 130 | 45 | space | 7 | 116 |
| heavy | 1304 | 10 | 368 | 93.6% / 123.1% | 68.1% | 73.1% | 86.9% | 91.2% | 81 | 52 | space | 6 | 162 |
| heavy | 895 | 7 | 343 | 90.5% / 121.7% | 60.3% | 69.8% | 77.1% | 91.1% | 98 | 44 | space | 7 | 135 |
| heavy | 1866 | 7 | 344 | 90.4% / 121.4% | 70.0% | 73.0% | 95.8% | 98.8% | 97 | 74 | payload | 6 | 136 |
| heavy | 2397 | 10 | 413 | 95.6% / 120.3% | 67.7% | 77.3% | 83.5% | 93.6% | 105 | 35 | space | 8 | 175 |
| heavy | 2901 | 8 | 287 | 87.1% / 120.3% | 67.8% | 72.9% | 93.1% | 100.0% | 46 | 15 | payload | 5 | 100 |
| heavy | 2666 | 8 | 363 | 91.3% / 118.8% | 66.4% | 70.6% | 90.7% | 95.6% | 152 | 116 | space | 4 | 112 |
| heavy | 1655 | 6 | 337 | 91.9% / 118.5% | 71.5% | 74.9% | 100.0% | 100.0% | 121 | 108 | payload | 12 | 124 |
| heavy | 1369 | 8 | 361 | 92.8% / 117.8% | 69.0% | 72.9% | 86.9% | 89.4% | 77 | 32 | space | 12 | 161 |
| heavy | 1170 | 8 | 398 | 90.8% / 117.6% | 64.0% | 65.7% | 81.7% | 83.3% | 141 | 96 | space | 7 | 128 |
| heavy | 907 | 8 | 364 | 86.3% / 116.7% | 68.3% | 70.4% | 93.3% | 96.3% | 64 | 69 | space | 7 | 131 |
| heavy | 1822 | 8 | 367 | 85.3% / 116.3% | 64.1% | 71.4% | 91.2% | 98.0% | 97 | 20 | space | 7 | 123 |
| heavy | 49 | 7 | 385 | 87.5% / 116.3% | 63.6% | 68.0% | 85.4% | 83.7% | 122 | 21 | space | 8 | 136 |
| heavy | 2405 | 6 | 382 | 83.1% / 116.1% | 69.6% | 69.8% | 99.6% | 94.7% | 93 | 23 | space | 9 | 123 |
| heavy | 437 | 6 | 351 | 89.2% / 116.0% | 61.6% | 67.8% | 82.0% | 88.3% | 83 | 50 | space | 8 | 132 |
| heavy | 1067 | 6 | 342 | 88.1% / 115.8% | 63.0% | 67.6% | 83.4% | 86.4% | 66 | 18 | space | 8 | 149 |
| heavy | 2269 | 6 | 394 | 89.1% / 115.3% | 64.7% | 64.0% | 85.2% | 77.7% | 91 | 25 | space | 9 | 135 |
| heavy | 2379 | 7 | 343 | 85.9% / 115.3% | 68.5% | 73.0% | 91.8% | 97.0% | 77 | 46 | space | 6 | 121 |
| heavy | 2926 | 9 | 355 | 83.4% / 115.2% | 64.3% | 71.9% | 91.1% | 99.6% | 123 | 70 | payload | 6 | 130 |
| heavy | 1038 | 6 | 307 | 83.3% / 114.8% | 68.2% | 70.5% | 96.7% | 94.7% | 49 | 10 | space | 7 | 131 |

## Screenshots

`docs/screens/packing/before/` (v1) and `docs/screens/packing/after/` (v2), 1440 x 900 at 2x, trailer panel only:

- `heavy-full.png`: day 20261210 fully loaded. v1 leaves each stop's last row as a wall with space above and beside it and sends 37 boxes to trailer 2; v2 lets stops share those slices and sends 10.
- `heavy-step200.png`: the same day at step 200, mid-load.
- `typical-full.png`: day 20261203, where both fit everything.

## Tests

The two v1 tests that checked contiguous zones (every earlier-stop box entirely door-side of every later-stop box) were replaced:

- **Accessibility**: for every pair of boxes, a box for a later stop is never above a box for an earlier stop with overlapping footprint, nor between it and the door with overlapping width x height. Checked on a hand-built three-stop load and on four generated days.
- **Load-sequence feasibility**: in load order, every box rests on the floor or at least 75% on boxes already loaded, and nothing already loaded is in front of it or above it.
- **Determinism**: the same day packs to the same plan twice.
- **Binding limit**: a load of heavy pallets reports `payload`.

All other packer tests (support, fragile and high-value, stack load, payload, rotation, centre of gravity, overflow) pass unchanged.

## Limits

- Still a greedy heuristic with restarts, not an optimal solver.
- The placement robot is assumed to reach any slot that is clear in front and above; there is no reach-depth or forklift-mast limit.
- No lateral (left to right) balance check.
