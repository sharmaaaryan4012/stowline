# Packing v5: solid loads

## Why

v4 packed a lot of freight, but the load it drew would not ride. Cartons came in sizes that do not divide the trailer, so walls ended in ragged edges and steps. Airbags went into gaps of 3 to 18 in, wider gaps were only counted, and the door side of a wall that was still being built was never checked. Checked by the audit below, about two boxes in three in a v4 load had at least one side with nothing holding it, on every truck.

The goal for v5: every box held on every side, every box stable on its own, and the dunnage that does the holding drawn in 3D as solid material, at no cost in space.

## What changed

| Area | File | Change |
| --- | --- | --- |
| Cartons | `lib/data/catalog.ts` | A modular catalog. Footprints are multiples of 12.5 in, so any mix, turned either way, tiles the 100 in width with no gap (8, 4 or 2 across). Heights of 9, 12, 24 and 36 in stack to the 108 in door height in many ways. This is the idea behind modular packaging standards such as ISO 3394. No carton is taller than three times its narrow side. The 48 x 40 in pallet is kept, because that is what customers ship on; two across leave a 4 in gap that an airbag fills. |
| Walls | `lib/packing/pack.ts` | The width is 8 lanes of 12.5 in. A wall is 25 in deep for cartons, or 40 in for pallets. Several boxes of one size go in a row to fill the wall's depth. The lowest run of lanes fills first, and each level keeps one height, so tops come out flat. Only the newest two walls are open. Wall heights of 108, 96, 84, 72 and 60 in are tried; the plan with the most freight wins, then the least dunnage. |
| Support | `lib/packing/pack.ts` | A stacked box needs at least 75% of its base supported, and no point of its base may be more than 2.5 in from a box under it, so nothing bridges a hole. Stack limits are checked down every path to the floor. A stack taller than three times its base needs a neighbour or wall within 3 in. |
| Delicate cartons | `lib/packing/pack.ts` | Fragile and high-value cartons still have nothing on top. They load last in their stop, or earlier where they top out a column within 24 in of the wall height. |
| Securement | `lib/packing/secure.ts` | Every side of every box is walked outward. A gap of 3 in or less is tight. 3 to 18 in gets an airbag. Wider gets void fill (blocking), always standing on the floor or on freight. Where a stop's face steps down, a load bar goes across the full width at the step if a 2 in slot is clear; otherwise the step is filled. Load bars at the door and at each stop's face. Every piece carries the load step it goes in at, so the 3D view and the checks see the load as it is mid-way too. |
| Audit | `lib/packing/audit.ts` | An independent check that does not reuse the securement code: from points over the lower half of each side of each box, the distance to the nearest box, dunnage, wall, load face or bar. Any point more than 3 in from everything makes that side loose. Holding the lower half is what stops a box sliding or tipping that way. A second check lists any box taller than three times its narrow side. |
| Tests | `lib/packing/pack.test.ts` | On generated days and every cached day: no loose side, nothing tippy, no overhang over a hole, dunnage never inside a box and always standing on something, airbags no wider than 18 in, every bar slot clear, plus every v4 rule (reachability, stop order, stack limits, nothing on delicate, payload, centre of gravity). |
| 3D view | `components/trailer-view.tsx` | Airbags and void fill drawn as solid blocks, load bars at each face and step, all appearing at the box they go in with. Boxes that are faded (another stop picked) or X-rayed draw as outlines only. |
| Explain | `components/steps/explain-step.tsx` | The securement section runs the audit on the plan shown and says how many box sides are held, with counts of airbags, void fill (volume and share of the trailer) and bars. |

Tried and dropped: forbidding pallets on pallets (fewer boxes fit), holding back cartons to fill valleys before a pallet wall (worse), a 48 in height cap (50 in pallets no longer fit).

## Results

All numbers from `bench/compare-v5.test.ts` (`bench/results-v5.json`): the 32 days with cached routes (the site's dates) and seeds 1 to 400, 432 days, 582 trucks, 150 two-truck days. Each day is split into trucks once, then every truck is packed three ways: v4 on the old carton sizes (as shipped), v4 on the new cartons (the old algorithm alone), and v5. All three loads go through the same audit; v4's airbags count as dunnage and its load bars as bars.

| Per truck, 582 trucks | v4 as shipped | v4, new cartons | v5 |
| --- | --- | --- | --- |
| Boxes loaded | 119,385 | 119,373 | 119,383 |
| Boxes left at the dock | 12 (2 trucks) | 24 (3 trucks) | 14 (2 trucks) |
| Cube used, mean | 41.9% | 44.1% | 44.1% |
| Cube used, highest | 62.8% | 65.0% | 65.0% |
| Boxes with a loose side | 81,783 (68.5%) | 71,732 (60.1%) | 0 |
| Loose box sides | 138,110 | 106,007 | 0 |
| Trucks with any loose box | 582 | 582 | 0 |
| Boxes that can tip on their own | 0 | 0 | 0 |
| Airbags | 34.5 | 13.1 | 35.7 |
| Void fill pieces | none | none | 102.7 |
| Void fill, share of trailer | none | none | 10.9% |
| Load bars | 9.6 | 9.4 | 15.4 |
| Pack time, median / 95th pct / slowest (node, one truck) | 21 / 104 / 312 ms | 18 / 118 / 469 ms | 100 / 212 / 354 ms |

How to read it:

- **Held.** v5 leaves no box side loose on any truck. v4 left more than 60% of boxes with a loose side, on both catalogs, so the new cartons alone do not fix it; the walls and the securement do.
- **Space.** On the same boxes v5 fills the same cube as v4 (44.1%). The space that v4 left as open gaps is now void fill: about 11% of the trailer, where it was air before.
- **Trucks.** The packer does not change the truck count; dispatch plans each truck to 65% of the cube for both. The new cartons are about 5% bigger by volume for the same orders, so the same orders need more trucks: on the 32 site days 47 trucks instead of 44, and on seeds 1 to 400, 535 instead of 502. That is the price of cartons that tile the trailer.
- **Boxes left.** 14 boxes on 2 trucks out of 582, both pallet-heavy (seed 23 has 18 pallets for one truck, seed 85 has 11). A 48 x 40 pallet does not divide the 100 in width or the wall depth, so a run of pallets wastes the most floor. v4 left 24 on the same boxes. None of the 32 site days leaves a box.
- **One trailer.** Whole days packed in one trailer, 20 days per band of how much of the trailer the day's cartons fill (seeds 1 to 3000, payload under 95%): 60% to 65% fits 19 of 20 for both; 65% to 70% fits 15 of 20 for v5 and 16 for v4; 70% to 75% fits 11 of 20 for v5 and 5 for v4. So dispatch stays at 65%.
- **Speed.** v5 tries five wall heights, so it is slower than v4 on small loads, but the slowest truck is about the same. The slowest site day packs in 214 ms per truck in node.

On the 32 site days with their openrouteservice routes: 47 trucks, 8,882 boxes, none left, 42.3% cube per truck, void fill 10.9% of the trailer, 0 loose sides.

## Limits

- The audit checks the lower half of each side. A box can still lean against a taller neighbour above that, which is how real loads are built.
- Void fill is modelled as solid blocks the size of the gap. In a real trailer this is dunnage, blocking or empty pallets stood on end, and it is cheaper to fill a gap than to leave it.
- The packer is a greedy heuristic. Pallet-heavy days are its weak spot.

Screens: `docs/screens/solid-load/`.
