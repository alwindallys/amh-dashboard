# Traceability: brief for a design discussion

Status: rewritten 2026-11-17; on 2026-12-23 Buildings became the only map style (Icons and Black and white, tried on 2026-12-22, were removed). Prototype in `prototypes/traceability-mockup.html` (served at `http://localhost:3100/prototypes/traceability-mockup.html`); ported on 2026-11-17 into `src/trace/` as the Dashboard's third destination (`/trace`, `/trace/batch/<id>`, `/trace/place/<id>`), built on shadcn. Data is still the seeded sample; no server calls yet.

## Goal

See what moved, and follow one batch from branch to branch and outlet.

- **Activity:** every movement of one day. Three movement types, all between our own places: delivered (branch to outlet), transferred (branch to branch) and returned (outlet to branch). How a batch came in (received from a supplier or Jakarta, or already in stock on 1 Jan 2022) is only in its lifetime, as those senders have no position on the map. Disposed is left out until there is data for it. One row shape, only the kind chip differs. The default day is yesterday.
- **Batch:** click a row to see that batch's lifetime: every movement in date order, what is on hand where, expiry and status.

The unit is the batch, not the product. Read only; it cannot order or change anything.

## Where it lives

A third destination inside the Dashboard app, beside Workspace (pages made of panels) and Library (catalog of addable panels). It is not a panel, not a fourth workspace page and not a separate amh app. Only if it ever gets its own actions or writes does a separate app make sense.

The remote app contract (`CLAUDE.md`) applies: no shell UI, app-relative routes, styles inside the shadow root, `context.breadcrumbs` (`Trace`, then product and batch), nothing in `context.header` (amh's header holds only breadcrumbs and notifications), `context.searchPages`, and loading, empty, denied, expired and error states. The prototype draws amh's sidebar and header (copied from `prototypes/amh-apps.html`) as a stand-in; the real page starts at the map.

## The prototype

The map is the whole page, full bleed, under amh's header. Floating glass cards sit on it. A Page / Components toggle in the header is prototype chrome, not part of the page.

**Page**

- Toolbar over the map: find (product, batch, place, document, with keyboard), movement kinds, branch, status, layers.
- An open batch hides everything that is not its own: only the places it moved between or has stock at, their categories in the key, and find and layers on the toolbar; the filters and the day are gone (a batch shows its whole history, so it is one day or full traceability, never both).
- A picked movement (from a list, the lifetime or its line) stands alone: only its two places and its line, zoomed in until they are about 460 px apart, so they never group and the line always shows, even with Movements switched off in the layers. Picking it from a day plays the batch's lifetime first and ends there (a click or key skips to it); picking it again shows the whole batch. A batch that stays inside one city opens zoomed in on it, with no groups: places that would still touch are pushed apart and tied to their spots by leader lines.
- Day control on the map toolbar: previous and next, presets, typed dd/mm/yyyy, calendar. Yesterday is the newest day; data starts 1 May 2026.
- The map owns the page: nothing sits on it by default except the toolbar, an "Activity N" button, the key and the zoom tools. Markers are the way in.
- Markers: only branches and outlets that a movement on screen touches (`shownPlaces` in `src/trace/model.ts`), as there are thousands of outlets; one without a movement is found by search, and opening it shows it. They are drawn as small 3D buildings standing on their spot: a warehouse with an office for a branch, and a smaller one per outlet category: hospital, clinic, retail pharmacy and wholesaler, each in five natural colors with a dark outline (`building` in `src/trace/buildings.ts`). The roof turns red for recalled stock only. Stock that expires within 90 days is counted in the label ("21 batches expiring"), as nearly every branch has some; where several places share a label each branch has its own line ("11 expiring in Surabaya"); expired stock gives no warning. A place that moved something that day is full size with a label with units in and out; in the country view only places with a warning are labelled and the rest show theirs on hover. Of the places shown, branches that have recalled stock on hand now, and places that moved it that day, are filled (dark red, with an exclamation mark or warning icon); a branch's card lists recalled and expiring batches under "Needs action" (the soonest first), and expired ones apart at the end; the rest are light, so what needs action is seen first. In the day's list recalled movements come first, then the day in the order it was typed in ("10:42", the entry time of the document, as Accurate has no time for the goods themselves). A document typed in on another day shows no time and comes last. Expiring movements carry their days left, each status with its icon and word. Only places of the same category merge, into their own building with a count; where several categories share a spot their buildings stand side by side in a small block, and neighbouring blocks join when they would collide (`src/trace/group.ts`). A picked place always gets its own building. Hovering a marker shows a tooltip and lights up what it moved with, dimming the rest. Clicking a marker opens its card; opening a branch or outlet also zooms to its own streets (the fit button shows all its movements); places where a recalled batch moved that day carry a pulsing ring (plus the words "Recalled batch" in the label, never colour alone) and the open place has a slowly turning dashed ring (every ring lies on the ground at the buildings' angle, behind the building); clicking a cluster zooms, or opens the city's branch when the places never part on this map. Markers are buttons, so Tab and Enter work.
- Right card, a place (units in and out, that day's movements as the same equal rows) or a batch (header, tiles, Lifetime and On hand tabs, back to the day).  Lifetime is a rail, oldest first, headed by how often the batch moved (what was already in stock on 1 Jan 2022 is not a movement; with only that it reads "In stock at 9 places on 1 Jan 2022"; stock adjustments, returns to suppliers and transfers in without a matching sender are not shown yet): one node per movement holding its kind icon, route and quantity beside it, kind, date and document below, in transit as a dashed node and rail. Hovering a row shows its route. Opening a batch for the first time plays its lifetime: the movements in date order (each step lasts until its line has been drawn, 1.4 to 2.6 s by its length, plus a short beat), the map showing what has happened so far, the current route lit with its quantity and date, the place it reached filling a ring over the step, and the list following along: steps not reached yet are faint and the current one fills its node. Where a step's two places are grouped or stand too close for its line to be seen, the map zooms in just for it and then returns; each step starts once the camera has arrived, and a mouse resting on a row does not take the highlight from it. A replay button in the card header runs it again; any click, key press or zoom stops it, and with reduced motion it does not play.
- Left card, "Activity N" opens the day's full list: kind chips with counts that toggle, then the equal rows. Closed by default. Its play button plays the day (never by itself) just as a batch plays its lifetime, through the same code (`run` in `src/trace/Trace.tsx`): one step per route and entry time, in the order it was typed in, each lasting until its line has been drawn, with its quantity and time beside it. The camera goes to each step, and stays put when the line already shows. The card shows the time and how many movements have gone; the list follows, the current one lit and what is still to come faint. Goods going the same way again draw their line again. Movements without a time come together at the end, on the whole map, under "No time recorded" (`daySteps` in `src/trace/model.ts`). Any click, key or zoom stops it, and with reduced motion there is no button. A busy day takes minutes; choosing a branch first plays only that branch.
- Map: wheel zoom and drag, zoom buttons with a percent, fit, animated camera (eased in and out), routes start thin and light and end wide and in full colour (2.4 to 4 px by quantity), so direction reads even when nothing moves, like flight paths: the first time one shows it is drawn slowly from origin to destination, led by the same droplet as the comet, so the eye follows it; its quantity stands beside the line, never on it; between markers standing so close that under 60 px of line would be left, none is drawn until the map is zoomed in, except for the movement being looked at; an open batch zooms in until its places fill the map, so its lines have room; once drawn, a small comet (a fine droplet: a round head slightly wider than the line, a tail thinning out behind it) runs along each one from origin to destination and the line itself widens and strengthens toward the destination, so direction needs no arrowheads (in transit routes are dashed along the whole line, in the transfer colour, with a slower comet; the word is in the key, the lists and on hover), place labels that avoid each other and cover as few lines as they can, geography names, and a key. Line colour says the movement type (delivered green, transferred deep blue, returned orange; red stays free for recalled and expired), with its word in the key, which lists only that day's types. Line width follows quantity; hovering a route lights it up with a tooltip, clicking it opens its batch; those rings ripple in step; each route has its own comet, smaller on a short line and never crossing it in under a second; with a movement, place or batch picked or hovered, only its own comets and ripples run; with reduced motion the routes appear without moving and the fade alone shows direction. Escape or the breadcrumb goes back.

**Components:** every part with its variants and states, drawn by the same functions as the page: kind, status, place, both row types, batch and place cards, on hand (adds up, does not add up, nothing), day control, toolbar, finder, map marks, loading, empty, denied, expired and error.

Rules shown in it:

- A transfer with no arrival day is in transit: "In transit" chip, counted at the destination but on hand nowhere.
- Branches often book a transfer in under another number. When a delivery note was never booked in, a receipt at its destination counts as its arrival if it came within 14 days, came from ourselves (not a supplier), has exactly the same products and quantities, shares a batch, and is the only one that fits. The row then says so on its own line, "Arrived 14 Dec, booked as JAKARTA-001", and that receipt is not shown a second time. It is a strong guess, not proof.
- One batch written several ways ("20260121", "20260121 / 01-2031", "20260121 ( JAN 31 )") is one batch when the expiry falls in the same month, under its shortest name. With another expiry month, or another ending such as "( RUSAK )", it stays apart.
- On hand per place comes from the movements in the sample. The real page takes it from the recorded stock, as not every batch has a receipt. When it differs from the recorded stock the row says "Recorded N".
- Stock is never shown without its warehouse or branch: the On hand tile lists them, the most first ("Pekanbaru 2,669 · Aceh 1,046"), In transit says from where to where, a place's lists say "On hand in Medan (Amplas)", and labels on the map name them (`byPlace` in `src/trace/model.ts`).
- A row on a batch's On hand tab zooms the map to that place, with only this batch's movements there lit; what is in transit hangs from its destination's row ("From Medan (Amplas) · 17 Dec"), and hovering or picking it keeps both ends' rows at full strength while the others step back (only the row under the pointer has a fill), and shows its route. Pressing it again shows the whole batch. The batch stays open throughout.
- Never colour alone: every state has an icon and a word. Sundays carry no movement.
- Worst case is covered: very long product and place names.

## The map

- Apache ECharts 6.1.0 (the dashboard's version). At every zoom the map is a quiet street map: OpenFreeMap data drawn by MapLibre in Trace's own style (pale land, blue water, white streets, soft yellow main roads, few names; the country view has the highways, protected forests and large cities, leaving out cities that have a marker at that moment), in `src/trace/streets.ts`. Under it, a plain drawing of the land in the same colours (`echarts.registerMap`) carries the camera and shows while the street map loads or if it cannot. Inside amh this needs `https://tiles.openfreemap.org` in `connect-src` and `worker-src 'self' blob:` plus the app origins in its Content-Security-Policy (added in amh on 2026-12-23, `src/server/main.ts`); without them only the plain drawing shows. The map stays light in dark mode, with everything drawn on it; only the cards around it go dark.
- Land is the detailed coastline (GSHHS intermediate resolution, 75 paths joined into one) taken from the owner's `traceability_mockup.html` upload, drawn on a 1600 x 780 sheet: x = (lng - 91) / 52 x 1600, y = (10.5 - lat) / 23.8 x 780. It covers all of Indonesia; the prototype has branches from Medan to Jayapura.
- ECharts fills the geo box and stretches the map to it, so the box is set to the sheet's own proportions (`geoBox`), and the camera fit uses the same scale. The sheet cuts neighbouring land (Malaysia, Philippines, Papua New Guinea, Australia) with straight edges; sea-coloured bands fade those out.
- Routes are an SVG layer between the chart and the pins (curved paths in screen pixels, redrawn on every camera move; each comet is 24 overlapping dashes (short and wide at the head, long and thin behind it, so the tail fades and tapers smoothly) drawn once as one picture, which the compositor slides along the route as a single animation, ending where it meets the markers). Pins, clusters and labels are HTML over the chart so they stay keyboard reachable.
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
