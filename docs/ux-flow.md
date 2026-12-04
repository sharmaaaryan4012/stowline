# Guided flow: plan

The planner was one dashboard: route list, a small map, the 3D trailer, the timeline, the warehouse floor, the load plan and the load sequence all on one screen. A newcomer could not tell where to start, the map (step one of the problem) was the smallest panel, and the 3D key was one long sentence under the trailer.

The redesign splits it into four steps, in the order the problem is solved. The packer (v4) and the dispatch rules do not change.

| Step | Question it answers | Hero |
| --- | --- | --- |
| 1 Route | Where is the truck going, in what order? | The map |
| 2 Cargo | What has to go on, and does it fit one truck? | Carton catalog and capacity gauges |
| 3 Load | Where does each box go, and why there? | The 3D trailer |
| 4 Explain | How good is the load and what rules made it? | Outcomes, rules, full sequence |

## Shell

- Header: logo (home), day field, Copy link, New day. Phones: New day and a menu with the day field, Copy link and the footer links.
- Stepper under the header, always visible: `1 Route  2 Cargo  3 Load  4 Explain`, current step in ink, done steps plain, each a 44 px link.
- Each step opens with one line: the step title, a single sentence of what happened, and Back / Next. Next names where it goes ("Cargo", "Pack the trailer", "Explain the load").
- URL: `?day=20261203&step=route|cargo|load|explain&t=<load step>&truck=2`. Old links (`?step=<number>`) open the Load step at that box. Copy link copies the current URL.
- Truck 1 / Truck 2 tabs appear on Load and Explain only on two-truck days.

## 1 Route

- Map fills most of the viewport (desktop: map left, about 70% width, full height; phones: map 58% of the screen, stop list below).
- One summary line: distance, drive time, stops, orders, source.
- Sentence: "Stops ordered for a 53 ft truck by openrouteservice" (or the fallback note).
- Compact stop list beside the map; on two-truck days grouped by truck with each truck's distance and time, and both routes drawn.

## 2 Cargo

- Capacity first: two gauges (carton cube vs the trailer, payload vs the limit) with the 65% / 95% planning marks, then the decision: "Fits in 1 truck" or "Needs 2 trucks" with the reason (which limit, by how much).
- Catalog table: an isometric drawing of each carton to scale, name, dimensions, count today, total weight. Pallet row only when a day has pallets.
- Per stop: boxes, weight, share of the cube (thin bar), fragile and high-value counts.
- Primary action at the end: Pack the trailer.

## 3 Load

- 3D trailer large; playback controls directly under it (play, step, scrubber, speed); keyboard shortcuts stay (Space, arrows, Home, End).
- View switch: 3D trailer | Warehouse floor (one at a time).
- Side panel (below on phones): the current box (id, carton, stop) and why it went there: the rule that decided it (stop order, heavy low, fragile on top, stacked, braced, balance) with one sentence.
- Legend panel, collapsible: stop swatches, fragile band, high-value cross, current box outline, airbag, load bar, cut-away wall, door end. Replaces the one-line key.
- Hide roof and X-ray stop toggles stay in the view's toolbar.

## 4 Explain

- Outcomes as one calm table: cube used, payload, centre of gravity, axle split, boxes loaded, binding limit.
- Rules in plain language, each with a small drawing and "See it at box N" that opens the Load step there.
- Securement: airbags, load bars, the FMCSA note.
- Full load sequence as a searchable table (box, carton, stop, kg, position, reason). Rows open the Load step at that box.

## Files

| File | Change |
| --- | --- |
| `lib/flow.ts` (new) | Step ids, labels, URL parsing and building. |
| `lib/reasons.ts` (new) + test | Derives, for each placement, the rule that explains it from the finished plan (stop rank, delicate flag, height, support, wall contact, weight rank). Read-only over the plan. |
| `app/page.tsx` | Parse `step` and `t` (and old numeric `step`). |
| `components/planner.tsx` | Rewritten as the flow shell: data loading, playback state, URL sync, renders the stepper and the current step. |
| `components/header.tsx` | Drop the view menu; keep day, Copy link, New day, menu with footer links. |
| `components/stepper.tsx` (new) | The persistent stepper. |
| `components/step-head.tsx` (new) | Step title, sentence, Back / Next. |
| `components/steps/route-step.tsx` (new) | Step 1. |
| `components/steps/cargo-step.tsx` (new) | Step 2, with `carton-iso.tsx` (isometric carton drawing) and `gauge.tsx`. |
| `components/steps/load-step.tsx` (new) | Step 3, with `legend.tsx` and `box-caption.tsx`. |
| `components/steps/explain-step.tsx` (new) | Step 4, with `sequence-table.tsx` and `rule-figure.tsx`. |
| `components/stop-list.tsx` | Compact rows for the Route step. |
| `components/timeline.tsx` | Static control bar under the 3D view (no fixed dock). |
| `components/trailer-view.tsx` | Remove the one-line key overlay (now the legend); keep a short orbit hint. |
| `components/route-map.tsx` | One-finger pan on phones, two-finger on desktop page scroll unchanged; refit on resize. |
| removed | `view-tabs.tsx`, `stats-panel.tsx`, `step-list.tsx` (replaced by the steps above). |
| `app/globals.css` | Drop the dock variables. |

Design rules are unchanged: IBM Plex, the existing palette, 2 px corners, hairline rules, no shadows, no gradients except the skeleton shimmer, no icon library, no emojis, no em dashes.

## Checks

Tests, lint, build; the 13-device profiles from `docs/ux-pass.md` on every step (no horizontal scroll, 44 px targets); desktop and phone screenshots of each step in `docs/screens/flow/`.

## Result

Built as planned on the `ux-flow` branch. Tests (35), lint and the production build pass. The 13 device profiles were run on every step against the production build: no horizontal scroll on any of them. Controls stay 44 px tall below 1280 px, with a 44 px hit area on touch screens above that. Under 360 px the stepper drops its numbers so all four labels fit.

Screenshots in `docs/screens/flow/`: `desktop-1440x900-{route,cargo,load,explain}.png`, `phone-390x844-{route,cargo,load,explain}.png`, `desktop-1440x900-two-trucks-{route,cargo,load}.png` (day 20261205) and `phone-320x568-route.png`.
