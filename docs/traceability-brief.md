# Traceability: brief for a design discussion

Status: rewritten 2026-11-17; the map was restyled on 2026-12-22 to look corporate (icon tiles, still routes), as one of three map styles in the layers menu, remembered per browser: Buildings (the default, the earlier illustrated look), Icons, and Black and white, which is Icons on a grey map (`COLOURS` in `src/trace/streets.ts`). The marker and map descriptions below are Icons; Buildings differs in `src/trace/buildings.ts` and `src/trace/comet.ts`, and only it has ripples and moving comets. Prototype in `prototypes/traceability-mockup.html` (served at `http://localhost:3100/prototypes/traceability-mockup.html`); ported on 2026-11-17 into `src/trace/` as the Dashboard's third destination (`/trace`, `/trace/batch/<id>`, `/trace/place/<id>`), built on shadcn. Data is still the seeded sample; no server calls yet.

## Goal

See what moved, and follow one batch from branch to branch and outlet.

- **Activity:** every movement of one day. Three movement types, all between our own places: delivered (branch to outlet), transferred (branch to branch) and returned (outlet to branch). Received and disposed are left out until there is data for them. One row shape, only the kind chip differs. The default day is yesterday.
- **Batch:** click a row to see that batch's lifetime: every movement in date order, what is on hand where, expiry and status.

The unit is the batch, not the product. Read only; it cannot order or change anything.

## Where it lives

A third destination inside the Dashboard app, beside Workspace (pages made of panels) and Library (catalog of addable panels). It is not a panel, not a fourth workspace page and not a separate amh app. Only if it ever gets its own actions or writes does a separate app make sense.

The remote app contract (`CLAUDE.md`) applies: no shell UI, app-relative routes, styles inside the shadow root, `context.breadcrumbs` (`Trace`, then product and batch), the day control in `context.header`, `context.searchPages`, and loading, empty, denied, expired and error states. The prototype draws amh's sidebar and header (copied from `prototypes/amh-apps.html`) as a stand-in; the real page starts at the map.

## The prototype

The map is the whole page, full bleed, under amh's header. Floating glass cards sit on it. A Page / Components toggle in the header is prototype chrome, not part of the page.

**Page**

- Toolbar over the map: find (product, batch, place, document, with keyboard), movement kinds, branch, status, layers.
- Day control in the header (`context.header`): previous and next, presets, typed dd/mm/yyyy, calendar. Yesterday is the newest day; data starts 1 May 2026.
- The map owns the page: nothing sits on it by default except the toolbar, an "Activity N" button, the key and the zoom tools. Markers are the way in.
- Markers: only branches and outlets, drawn as small rounded tiles with a line icon (`SHAPE_ICON` in `src/trace/icons.tsx`): a filled dark tile for a branch, and a smaller white one per outlet category: hospital, clinic, retail pharmacy and wholesaler. A red ring marks recalled or expired stock. A place that moved something that day is full size with a label with units in and out; in the country view only places with a warning are labelled and the rest show theirs on hover; a place that did not is a little smaller, unlabelled and just as solid. Branches that have recalled or expired stock on hand now, and places that moved it that day, are filled (dark red, with an exclamation mark or warning icon); a branch's card lists those batches under "Needs action"; the rest are light, so what needs action is seen first. In the lists recalled movements come first, then expired, each with its icon and word. Lines are soft in the country overview and strong once a place, batch or line is picked or streets show. Only places of the same category merge, into their own building with a count; where several categories share a spot their buildings stand side by side in a small block, and neighbouring blocks join when they would collide (`src/trace/group.ts`). A picked place always gets its own building. Hovering a marker shows a tooltip and lights up what it moved with, dimming the rest. Clicking a marker opens its card; opening a branch or outlet also zooms to its own streets (the fit button shows all its movements); places where a recalled or expired batch moved that day carry a pulsing ring (plus the words "Recalled batch" or "Expired batch" in the label, never colour alone) and the open place has a slowly turning dashed ring; clicking a cluster zooms, or opens the city's branch when the places never part on this map. Markers are buttons, so Tab and Enter work.
- Right card, a place (units in and out, that day's movements as the same equal rows) or a batch (header, tiles, Lifetime and On hand tabs, back to the day).  Lifetime is a rail, oldest first: one node per movement holding its kind icon, route and quantity beside it, kind, date and document below, in transit as a dashed node and rail. Hovering a row shows its route. Opening a batch for the first time plays its lifetime: the movements in date order (about six seconds in all, never faster than 0.12 s a step), the map showing what has happened so far, the current route lit with its quantity and date, the place it reached filling a ring over the step, and the list following along: steps not reached yet are faint and the current one fills its node. A replay button in the card header runs it again; any click, key press or zoom stops it, and with reduced motion it does not play.
- Left card, "Activity N" opens the day's full list: kind chips with counts that toggle, then the equal rows. Closed by default.
- Map: wheel zoom and drag, zoom buttons with a percent, fit, animated camera (eased in and out), routes fade in and stay still, with an arrowhead at the destination (in transit routes are dashed), place labels that avoid each other, geography names, and a key. Line colour says the movement type (delivered green, transferred purple, returned amber; red stays free for recalled and expired), with its word in the key, which lists only that day's types. Line width follows quantity; hovering a route lights it up with a tooltip, clicking it opens its batch; those rings ripple in step; routes between the same two groups share one comet; with a movement, place or batch picked or hovered, only its own comets and ripples run; with reduced motion the routes appear without moving and the fade alone shows direction. Escape or the breadcrumb goes back.

**Components:** every part with its variants and states, drawn by the same functions as the page: kind, status, place, both row types, batch and place cards, on hand (adds up, does not add up, nothing), day control, toolbar, finder, map marks, loading, empty, denied, expired and error.

Rules shown in it:

- A transfer with no arrival day is in transit: dashed line, "In transit" chip, counted at the destination but on hand nowhere.
- On hand per place comes from the movements in the sample. Without received data the real page must take it from the recorded stock. When it differs from the recorded stock the row says "Recorded N".
- Never colour alone: every state has an icon and a word. Sundays carry no movement.
- Worst case is covered: very long product and place names.

## The map

- Apache ECharts 6.1.0 (the dashboard's version). At every zoom the map is a quiet street map: OpenFreeMap data drawn by MapLibre in Trace's own style (pale land, blue water, white streets, soft yellow main roads,(pale land, blue water, white streets, soft yellow main roads, few names, no city names in the country view), in `src/trace/streets.ts`. Under it, a plain drawing of the land in the same colours (`echarts.registerMap`) carries the camera and shows while the street map loads or if it cannot. Inside amh this needs two additions to its Content-Security-Policy: `https://tiles.openfreemap.org` in `connect-src`, and `worker-src 'self' blob:` plus the app origins; without them only the plain drawing shows. The map stays light in dark mode, with everything drawn on it; only the cards around it go dark.
- Land is the detailed coastline (GSHHS intermediate resolution, 75 paths joined into one) taken from the owner's `traceability_mockup.html` upload, drawn on a 1600 x 780 sheet: x = (lng - 91) / 52 x 1600, y = (10.5 - lat) / 23.8 x 780. It covers all of Indonesia; the prototype has branches from Medan to Jayapura.
- ECharts fills the geo box and stretches the map to it, so the box is set to the sheet's own proportions (`geoBox`), and the camera fit uses the same scale. The sheet cuts neighbouring land (Malaysia, Philippines, Papua New Guinea, Australia) with straight edges; sea-coloured bands fade those out.
- Routes are an SVG layer between the chart and the pins (curved paths in screen pixels, redrawn on every camera move; each ends where it meets the markers, so its arrowhead stays visible). Pins, clusters and labels are HTML over the chart so they stay keyboard reachable.
- Most movements of a day are inside one city (branch to outlet), so at country zoom a day shows clusters, not lines. Lines appear when a batch is open or a place is zoomed.

## Data

Target shape: `src/library/port/traceabilitySample.ts`. The prototype generates its own history in that shape from a fixed seed (17 batches, 1 May to 16 Nov 2026, "today" fixed to 17 Nov). It plants a recalled batch with stock in transit and in disposal, expired batches, a batch whose recorded stock does not add up, and very long names. The real movement feed (nightly ETL, ADR-002: scoped `Data`, deny by default, "Data as of") is not decided.

## Dropped for now

Suggested moves, product states and pairing thresholds. The first version only shows what happened. Say so if they should come back.

## Open questions

1. How the Dashboard app switches between Workspace, Library and Trace, and whether amh allows links between apps (unchecked).
2. The movement data source.
3. Whether the coastline path (about 140 KB, from the owner's upload) may ship in the real app.
4. Whether suggested moves return later.
5. A range of days (only one day, or one batch, is designed).
6. A narrow screen: the cards and toolbar are not designed below about 1000 px wide.

## Style

Follows `prototypes/amh-apps.html`: its tokens, header, buttons, popovers, date popover and segmented toggle. Glass surfaces, soft borders. Sentence case, no all caps. No colored dots. No divider between a card header and its content. No shrink animations. No sentences in data views.

## Limits

Read only; nightly data, so yesterday is the latest day. Light theme only; needs internet for the ECharts script.

## UI stack: shadcn (decided)

Decided 2026-11-17: Trace, and new UI in the Dashboard app, uses shadcn. It is set up in `src/`; the existing plain-CSS screens are untouched.

- Tailwind 4 (utilities only, no preflight), Radix (`radix-ui`), class-variance-authority, tailwind-merge, lucide-react, tw-animate-css. `components.json` points at `src/ui/tailwind.css`; components go in `src/components/ui` (button, popover, toggle-group, toggle so far). Add more with `npx shadcn@latest add <name>`, then check the import reads `~/lib/utils` (the CLI writes `"cn"` with the `~` alias).
- The alias is `~`, not `@`: in dev `@` is amh's source (vite.config.ts).
- Colours: shadcn's token names map onto the app's :host tokens in `src/ui/tailwind.css` (primary is the accent, border is --line), so light and dark follow the app.
- Shadow root: application.tsx puts the app's own CSS in the `app` layer below Tailwind's utilities, and registers Tailwind's `@property` defaults on the page (they are ignored inside a shadow root, which would drop shadows and borders). Radix portals render into an element inside the root (`PortalContainer`, `usePortalContainer`); a new portal-based component (dialog, select, tooltip, dropdown) must pass `container={usePortalContainer()}` to its Portal.
- Our rule of no shrink animations: the popover's zoom classes were removed (fade and slide only). Check each added component for `zoom-` classes.
- Not done: the Trace screen itself is still only the prototype; the nine-layer comet and the rail are not ported.
