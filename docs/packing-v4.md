# Packing v4: more freight per trailer

## Why

v3 made the load stable, but it needs a second truck sooner than it should. On a full trailer it reaches about 69% of the cube, and a day whose cartons add up to 60% of the trailer only fits in one trailer about three times in four. Dispatch therefore planned each truck to 60% of the cube.

Measured on 20 days whose cartons fill 70% to 85% of a trailer (v3, one trailer; a one-off diagnostic, not kept in the repo), the empty space in a packed trailer breaks down as:

| Where the space goes | Share of trailer cube |
| --- | --- |
| Above fragile and high-value cartons (nothing may go on them) | 8.8% |
| Bare floor inside the load | 8.1% |
| Headroom of 50 in or more above sturdy boxes that nothing reached | 8.4% |
| Smaller headroom above sturdy boxes | 3.4% |
| Above boxes at their stack limit | 1.7% |

The biggest single loss is fragile and high-value cartons: about 33 a day, with the top of the average one at 61 in and 9 a day on the floor, so the whole column above each is lost.

Ablations (each rule switched off on its own, same days) put each of the three main rules at about 4 to 5 points of cube: nothing on delicate cartons, the braced-stack rule and the stack limits. All three stay; v4 works around them instead.

## Plan

| Area | File | Change |
| --- | --- | --- |
| Delicate cartons | `lib/packing/pack.ts` | A fragile or high-value carton that would top out within 8 in of the ceiling is preferred over a sturdy one for that slot, so delicate cartons cap columns that are already nearly full instead of waiting for the end of their stop and landing low. They still go last when nothing like that is open, and nothing is ever placed on them. |
| Strategy portfolio | `lib/packing/pack.ts` | Several packing strategies, each with two box orderings, under one work budget: wall depth from the first box (v3), from its long side, or from the side carrying the most remaining volume; walls filled lowest first (v3) or column by column; with or without a preference for boxes that leave a headroom smaller boxes can still use. The first plan that loads everything wins; otherwise the one with the most cube. v3's own strategy stays in the set and is tried first. |
| Budget | `lib/packing/pack.ts` | A fixed work budget, counted in boxes examined by the geometry checks, so the same day always gives the same plan and the worst day stays under 500 ms in a browser. A spatial index (placed boxes sorted by their door-side end) lets each check stop early, which makes one pass about twice as fast as v3's. |
| Dispatch | `lib/dispatch.ts` | Plan a truck to the cube share v4 fits reliably (measured, not assumed), instead of 60%. If it changes, re-precompute the route cache for the cached days with spaced calls. |
| Tests | `lib/packing/pack.test.ts`, `lib/dispatch.test.ts` | Every v3 rule on v4 plans (reachability, earlier stop on later only, no overhang over bare floor, braced stacks, stack limits, nothing on delicate, yaw only, payload, CoG band, securement), delicate capping, determinism, and that the planned share fits in one trailer on sampled days. |
| Bench and docs | `bench/compare-v4.test.ts`, this file, README, `public/llms*.txt`, dossier, portfolio case study | v3 against v4 on the same days: cube per truck, trucks, boxes left at the dock, open floor, wide gaps, open-sided boxes, airbags, runtime. Before and after screenshots. |

Tried and dropped (no gain on the same days): global lowest-first filling across all open walls (layers by stop, 65% cube), whole columns of one carton type stood on the floor, a penalty for boxes that shade open headroom behind them, preferring boxes with the same footprint as the box below.

## Results

All numbers from `bench/compare-v4.test.ts` (`bench/results-v4.json`). The v3 rows are the shipped v3 (`bench/results-v3.json`: v3 packer, trucks planned to 60% of the cube); v4 is the new packer with trucks planned to 65%.

The brief asked for 75% to 80% of the cube in one trailer before a second truck. v4 does not reach that. With every v3 rule kept, a day whose cartons fill 65% of the trailer now fits in one trailer about 24 times in 25, so dispatch plans each truck to 65% (up from 60%). Days above that still get a second truck.

### One trailer, by how much of the trailer the day's cartons fill

25 generated days per band (seeds 1 to 4,000, payload under 95%), one trailer, straight-line stop order.

| Cartons / trailer cube | v3 loads everything | v4 loads everything | v3 cube used | v4 cube used |
| --- | --- | --- | --- | --- |
| 55% to 60% | 19 of 25 | 25 of 25 | 56.6% | 57.0% |
| 60% to 65% | 18 of 25 | 24 of 25 | 61.0% | 62.2% |
| 65% to 70% | 8 of 25 | 17 of 25 | 63.5% | 66.1% |
| 70% to 75% | 1 of 25 | 5 of 25 | 65.9% | 69.5% |

### With dispatch, the 32 cached days (Dec 3 2026 to Jan 3 2027, 8,882 cartons)

| | v3 (60% plan) | v4 (65% plan) |
| --- | --- | --- |
| Trucks | 48 (16 two-truck days) | 44 (12 two-truck days) |
| Cartons left at the dock | 13, on 2 days | 0 |
| Cube per truck, mean (max) | 39.2% (59.5%) | 43.0% (64.7%) |
| Payload per truck, mean | 47.8% | 52.4% |
| Open floor inside the load | 11.2% | 10.7% |
| Cartons with an open side | 39.9% | 40.0% |
| Gaps wider than 18 in, per truck | 45.1 | 48.2 |
| Airbags per truck | 31 | 34 |
| Load bars per truck | 5.0 | 5.4 |
| Centre of gravity in band | 48 of 48 | 44 of 44 |
| Pack time for the day (Node), median / max | 26 / 108 ms | 27 / 199 ms |

Over seeds 1 to 1,000, 26.2% of days now need a second truck (39.0% at 60%); a truck is planned to 2,559 ft3. Four cached days that needed a second truck for 5% to 14% of the cube now go on one truck, and the two days where v3 left cartons at the dock (9 and 4) load fully. The 32 routes were recomputed with openrouteservice for the new split. With the straight-line fallback order instead of the routed one, one carton of 8,882 stays at the dock (Dec 24).

On the 20 heaviest of 3,000 generated days both versions use two trucks every day and leave nothing at the dock; the figures are the same to a tenth of a point except open floor (12.0% v3, 12.3% v4) and open-sided cartons (40.0%, 40.6%).

### Before and after

Live v3 against a v4 production build, same days and the same cached routes.

| Day | v3 | v4 |
| --- | --- | --- |
| Dec 24, one truck | ![v3: 53% of the cube, 9 cartons left at the dock](screens/packing-v4/before/dock-day.png) 53% of the cube, 9 cartons left at the dock | ![v4: 60% of the cube, everything on](screens/packing-v4/after/dock-day.png) 60% of the cube, everything on |
| Dec 11 | ![v3: a second truck for one stop at 5% of the cube; trailer 2 at 57%](screens/packing-v4/before/light-second-truck.png) Two trucks: one stop at 5% of the cube, the rest at 57% | ![v4: one truck at 62%, everything on](screens/packing-v4/after/light-second-truck.png) One truck at 62%, everything on |

### Where the gain comes from

- **Delicate cartons higher up.** Over 40 generated days in one trailer (one-off diagnostic), the top of the average fragile or high-value carton rose from 53.2 in to 61.9 in, and the number on the floor fell from 418 to 349.
- **The portfolio.** On days that fit, v3's own strategy usually wins on the first pass. On tighter days a later strategy loads everything v3 could not. v3's strategy is always the first one tried, and when nothing loads every carton the plan with the most cube wins.

### Runtime

One v4 pass takes about 26 to 74 ms against 46 to 162 ms for v3. Days that fit in the first pass finish there; tight days try more strategies within the budget. In Chromium (production build, `stowline:pack` performance measure) the slowest cached day takes 270 ms. One trailer loaded past its plan (70% to 75% of the cube, which dispatch never sends) takes up to 569 ms in Node.

### Tests

`lib/packing/pack.test.ts` runs every v3 rule on days where a strategy other than v3's wins: reachability, loadability in sequence, no overhang over bare floor, braced stacks, earlier stops only on later ones, nothing on delicate cartons, yaw only, stack limits shared down by contact area, payload and centre of gravity. It also checks delicate capping and that the same day gives the same plan and the same number of passes. `lib/dispatch.test.ts` checks that every truck on the 32 cached days loads every carton. 32 tests in all.

### Not done

- 75% to 80% of the cube in one trailer. The three rules that cost the most (nothing on delicate cartons, braced stacks, stack limits) each cost about 4 to 5 points and all stay. Getting much past 70% would need a search well beyond a greedy packer with restarts, or loosening one of those rules.
