# Device UX pass: plan

Audit screenshots before the change are in `docs/screens/devices/before/` (13 profiles: iPhone SE 320 and 375, iPhone 15 393, Pixel 412, Pro Max 430, iPhone landscape 852x393, iPad mini 744 and 1133, iPad Pro 1024 and 1366, laptop 1280x720, 1440x900, 1920x1080). After: `docs/screens/devices/after/`.

## What the audit found

- Phones: every panel is stacked into one 3,100 to 3,300 px page. The timeline only sticks while the centre column is on screen, so the play controls scroll away from the trailer and the steps.
- The trailer's Hide roof / X-ray buttons sit on top of the 3D view and cover the load on phones and on the 1280x720 laptop.
- Landscape phone: the sticky timeline covers half of a 300 px trailer view.
- iPad landscape (1133) and iPad Pro portrait (1024) get the phone stack, with a lot of empty width.
- Laptop 1280x720: the warehouse floor switches to its tall portrait drawing inside a wide, short panel, so it renders tiny.
- The 3D canvas takes every touch (drei OrbitControls sets `touch-action: none`), so on a scrolling page a swipe over the trailer cannot scroll.
- The Day input is 14 px, so iOS zooms the page when it is focused.
- The map uses cooperative gestures everywhere, so on a phone a one-finger drag does nothing.
- No safe-area insets for notched phones in landscape; no keyboard shortcuts; the lift animation ignores reduced motion.

## Planned changes

| File | Change |
| --- | --- |
| `components/planner.tsx` | Three layouts. Under 1024 px: one view at a time (Trailer, Floor, Load, Route) filling the screen between the header and a bottom dock. 1024 to 1279: two columns (trailer, timeline, floor on the left; load plan, sequence, route, map on the right). 1280 and up: the current three columns. Keyboard shortcuts (Space, arrow keys, Home, End). Reduced motion: boxes step without the lift travel animation. |
| `components/view-tabs.tsx` (new) | Segmented control for the four views, 44 px targets. In the bottom dock on narrow phones, in the header row from 640 px (landscape phones, iPad mini portrait). |
| `components/timeline.tsx` | Under 1024 px a fixed bottom dock with safe-area padding: one row from 640 px, two rows on narrow phones (controls, then a full-width scrubber). Speed becomes one button that cycles 1x / 4x / 16x on phones. |
| `components/header.tsx` | Safe-area padding, optional tab slot, 16 px Day input below 1280 px, menu items switch views instead of jumping to anchors, menu carries the footer links. |
| `components/trailer-view.tsx` | Hide roof / X-ray move into the panel header. Canvas `touch-action: none` when the view fills the screen, `pan-y` when the page scrolls (two-column tablets), so a vertical swipe scrolls and a horizontal drag orbits. Device pixel ratio capped at 1.5 on touch screens. Touch hint ("drag to orbit, pinch to zoom"). Camera fit for very tall and very short canvases. |
| `components/floor-view.tsx` | Pick the portrait or landscape drawing by the panel's aspect ratio, not width, so wide short panels use the landscape drawing. SVG fills its panel. |
| `components/route-map.tsx` | Resize and re-fit when its tab becomes visible; one-finger pan when the map fills the screen, cooperative gestures only when the page scrolls. |
| `components/panel.tsx` | No change needed: its existing header action slot now holds the trailer toggles. |
| `app/layout.tsx` | `viewport-fit=cover` for safe areas. |
| `app/globals.css` | `.tap` utility (44 px hit area on coarse pointers without changing the look), reduced-motion rules, dock spacing. |

Design rules stay as they are: no shadows, no glass, 2 px corners, IBM Plex, no icon libraries, no emojis, no em dashes.

## Result

Every profile was re-checked on the production build: no horizontal scroll at any width, the dock and tabs stay on screen in every view, the menu switches views, and the Day input is 16 px below 1280 px so iOS does not zoom.

| Device class | What changed | Screenshots (`docs/screens/devices/`) |
| --- | --- | --- |
| Phones, portrait (320 to 430) | Page went from about 3,100 to 3,300 px of stacked panels to one view at a time. The bottom dock holds play, step, a full-width scrubber, a speed button and the view tabs, inside the safe area. The trailer view looks down the length from the door so the whole van fills the tall canvas. The map pans with one finger. | `before/iphone-15-393-full.png`, `after/iphone-15-393.png`, `after/iphone-15-393-floor.png`, `after/iphone-15-393-route.png`, `after/iphone-se-320-load.png` |
| Phones, landscape (852x393) | Tabs move into the header row and the dock is one row, so the trailer gets the full width; the camera swings toward a side view for the wide, short canvas. Route list and map sit side by side. | `before/iphone-landscape-852.png`, `after/iphone-landscape-852.png`, `after/iphone-landscape-852-route.png` |
| Small tablets, portrait (744) | Same one-view layout with tabs in the header; Load and Route views use two columns. | `before/ipad-mini-portrait-744-full.png`, `after/ipad-mini-portrait-744*.png` |
| Tablets 1024 to 1279 (iPad Pro portrait, iPad mini landscape) | Two columns instead of the phone stack. The 3D view lets vertical swipes scroll the page (`touch-action: pan-y`) while horizontal drags orbit; the map uses two-finger panning there. | `before/ipad-mini-landscape-1133.png`, `after/ipad-mini-landscape-1133.png`, `after/ipad-pro-portrait-1024.png` |
| Laptops and desktops (1280 and up) | Hide roof / X-ray moved into the trailer panel header so they no longer cover the load. The warehouse floor picks its drawing by panel shape, so a wide short panel gets the landscape floor instead of a tiny portrait one. Keyboard shortcuts added. | `before/laptop-1280x720.png`, `after/laptop-1280x720.png`, `after/desktop-1440x900.png`, `after/desktop-1920x1080.png` |

Also: device pixel ratio capped at 1.5 on touch screens (the 3D view already renders only on change); the lift animation is skipped and transitions are cut when reduced motion is requested; `viewport-fit=cover` with safe-area padding on the header and dock; a `.tap` utility gives small controls a 44 px hit area on touch screens without changing their look.
