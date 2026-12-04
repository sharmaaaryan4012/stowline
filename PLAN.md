# Stowline: route-aware trailer loading planner (build plan)

Working name "Stowline" (Aaryan can rename). Portfolio project aimed at 3M (DC / trailer-loading automation) and logistics routing roles. Free stack only: NO HERE APIs (paid, needs a card).

## The story the app tells (one "day" per run)
1. Generate today's orders (seeded RNG, seed shown + shareable in URL `?day=<seed>`).
   - Depot: a DC near Maplewood, MN (Twin Cities metro). 6 to 10 delivery stops picked from a fixed pool of ~30 plausible commercial locations around the Upper Midwest metro (lat/lng only, generic labels like "Customer 07 · Eagan", no real company names).
   - 40 to 80 orders total. Each order = 1..n boxes from a FIXED catalog of standard carton sizes (e.g. 6 sizes, inches + kg ranges, plus a standard 48x40 pallet). Box attrs: dims, weight, fragile, highValue, stopId, orderId.
2. Plan the route first: stop order from openrouteservice optimization (VROOM) with the driving-hgv profile (53 ft trailer dims/weight), polyline from ORS directions driving-hgv.
   - Server route `app/api/route` calls ORS with `ORS_API_KEY` (env, never committed). Cache results by stop-set hash (in-memory + a committed `data/route-cache/*.json` precompute script) so daily quotas never matter.
   - If no key is set: fall back to a nearest-neighbour + 2-opt order and straight segments, and show a small honest "Approximate route (routing key not configured)" note. App must never break.
3. Load plan (pure TS, `lib/packing/`, unit tested):
   - Trailer: 53 ft dry van interior ~ 630 x 100 x 108 in (use real interior numbers, document them), max payload ~ 45,000 lb.
   - LIFO by stop: last stop's freight goes deepest (nose), first stop's at the door. Stops occupy contiguous zones along the length.
   - Heuristic: extreme-point 3D packing, boxes sorted within a stop by (not fragile first, weight desc, volume desc). Allowed rotations: yaw only (keep "this side up").
   - Constraints: >= 75% base support; nothing stacked on fragile or highValue boxes (they are placed last within a zone, on top); max stack load per box category; heavy low; track longitudinal center of gravity and keep it within a band (report axle-balance %).
   - Output: ordered placement list (the load sequence), utilisation % (volume and weight), overflow boxes (shown as "overflow for trailer 2").
4. Warehouse floor (2D, SVG, top-down): staging lanes on the floor, one lane per stop, boxes as rectangles; dock door to the trailer. A variable-height autonomous loader (lift) picks each box from its lane and carries it to the dock; a smaller placement robot sets it inside. Animate along simple paths. Step scrubber: play / pause / step back / step forward / click any step in the list to jump.
5. Trailer (3D, the only 3D thing): three.js via @react-three/fiber + drei. Trailer as a cut-away / translucent-wall box with orbit controls; boxes appear in load order synced to the same step index; colour by stop; fragile/high-value marked by edge treatment or a small label, not loud colour. Toggle "hide roof", "x-ray to current stop".
6. Map panel: MapLibre GL JS + OpenFreeMap style (no key), depot + numbered stops + route line; selecting a stop highlights its boxes on the floor and in the trailer.

One synced timeline drives floor, trailer and the step list. URL holds seed + step.

## Stack
Next.js (App Router, TypeScript) + Tailwind, matching Aaryan's other sites; deploy target Vercel later (e.g. stowline.saaryan.com). Deps: maplibre-gl, three, @react-three/fiber, @react-three/drei, a seeded RNG (or a 20-line mulberry32, preferred), vitest for packing tests.

## Design rules (project guardrails, mandatory)
- No: pure #FFFFFF backgrounds, purple/black schemes, neon, pastel, harsh gradients, drop shadows, glassmorphism, big rounded corners, radial orbs, dot grids, coloured left-stripe cards, Lucide icons, emojis, sparkle icons, Inter / Geist / Space Grotesk, animated arrows, gratuitous hover effects, 3-card rows, bento grids, fake terminals, checkmark bullet lists, fake testimonials, em dashes in copy, "It's not X, it's Y" copy.
- Do: industrial, calm, precise. Warm off-white or deep graphite neutrals, one restrained accent, a small categorical palette for stops that works in both themes. Fonts e.g. IBM Plex Sans + IBM Plex Mono (or another non-banned pairing). Skeleton loaders for loading states. Real product UI is the hero; the landing view IS the tool with a generated day.
- Mobile: stacked panels, no horizontal scroll, tap targets >= 44px, working mobile menu.
- No 3M or HERE branding/logos. Copy is plain and specific; no invented metrics.

## Later (before deploy, not now)
Terms + Privacy pages, custom 404, favicon, per-page title/meta, llms.txt, sitemap.xml, robots.txt, canonical, OG/Twitter, JSON-LD, link to saaryan.com, current copyright year, full QA checklist.

## Git
Local repo only. Author: Aaryan Sharma <87175338+sharmaaaryan4012@users.noreply.github.com>. Plain commit messages, NO Co-Authored-By / Claude / AI attribution of any kind. Do not create a GitHub repo, push, or deploy without Aaryan's explicit OK.

## Milestone 1 (this session)
Scaffold, generator, route (with fallback), packer + tests, floor view, 3D trailer, map, synced timeline. Run `npm run build` and the tests; run the dev server and capture desktop + phone screenshots of the main screen into `docs/screens/`.
