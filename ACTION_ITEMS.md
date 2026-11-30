# Action items: port 5180 review

Source: a walk of every flow on port 5180 (the old `index.html` prototype (now `prototypes/old/amh-shell-prototype.html`) and the React app at `/standalone.html`) plus a read of `src/`. Nothing here is built yet.

Priority: **P0** blocks real use or breaks the amh contract. **P1** visible bug or missing core flow. **P2** polish or later.
Size: S under half a day, M one to two days, L more.

Corrections after reading the code and running the tests (follow-up pass):
- Item 1 is resolved: a unit test shows a branch filter changes the Branches, Products and Stock value numbers. The "no change" I saw in the browser was a test artefact (scripted focus does not open the filter list while the pane is hidden).
- Items 12, 15, 23 and 24 were partly wrong. The React app already has "Clear filters", "Clear crossfilters" and crossfilter chips, and `layout.test.ts` already tests `load()` with corrupt input and `view()` filters. Their scope is cut down below.

---

## A. Verify first

- [x] **1. Confirm the React branch filter changes the numbers** (P0, S) DONE
  - Result: works. Added a test in `src/home/layout.test.ts` ("a branch filter reaches the number panels"); 8 of 8 tests pass and `tsc --noEmit` is clean.
  - Still not checked by hand: picking a branch with a real mouse in the app (the pane was hidden).

## B. Amh contract gaps (`CLAUDE.md` rules 1, 2, 7, 8, 9)

- [x] **2. Handle session and access failures** (P0, M) DONE
  - `src/api.ts` `request(context, url, init)` maps 401 to `session-expired`, 403 to `denied`, network or 5xx to `unavailable`, never reports after the app closed, and throws an Error carrying `status` (so 409 can be told apart). Tests in `src/api.test.ts`. `src/home/store.ts` uses it for every call to the dashboard server.
  - Not checked in amh: that `session-expired` leads back through sign-in (the real sign-in does not exist yet, item 5).

- [~] **3. Add loading, error, denied and expired states** (P0, M) ERROR DONE
  - Done: a panel that throws shows "Couldn't load this panel" with Retry (`Guard` in `src/home/Home.tsx`, covers the grid, full screen and Library); the rest of the page keeps working. Text plus a button, announced as an alert.
  - Not needed yet: denied and expired pages (amh draws them once `failure(...)` is called) and loading skeletons (all data is generated in the browser).
  - Not checked: the error panel itself was never rendered, because no panel throws; there is no switch in the dev shell to force one.

- [x] **4. Cancel work when the app closes** (P1, S) NOTHING TO CHANGE
  - Every timer, animation frame, observer and listener in `src/` already clears in its effect cleanup, and amh unmounts the app on close. `signal` is now used by `request`; the only other request is the shared map-file cache.

- [~] **5. Move layouts from localStorage to the app's own server** (P0, L) BACKEND AND FRONT END BUILT, DEV SIGN-IN ONLY
  - Built (2026-11-07, see "As built" in ADR-001): `server/` (pages, shares, sessions, audit, 409 on stale save), `src/home/store.ts`, viewer mode, admin publish, loading and error gate. 17 tests pass against a throwaway Postgres; typecheck and `vite build` pass. Checked in a browser (without Module Federation): load, seed, publish (saved as global), viewer sees it read-only.
  - Auth is deferred on purpose (2026-11-07): with `DASHBOARD_DEV_AUTH=1` a request with no session is the dev user "Root"; `/auth/login` switches user.
  - Not built: real authentik sign-in, amh entitlement re-check, back-channel logout, share picker screen (needs the amh directory), cookie test, soft-delete purge and Undo, migrations.
  - Not checked: save errors and the "Changed elsewhere" state in a browser; sharing through the UI.
  - `npm run dev` blank page: fixed, see item 26.
  - Why: layouts are per browser and lost with site data. Marked as a shortcut in `src/home/Home.tsx` (`KEY`, `read`, `save`) and `application.tsx` (background choice).
  - Do: decide the store and API; add authentik sign-in and per-request authorization on the server (rule 1); keep `localStorage` only as a cache. Show a saved or saving state; handle conflicts (two tabs).
  - Done when: a layout follows the person across browsers; unauthorised requests return 401/403.
  - Decided (sharing model): a page has an owner and an audience; viewers can only look, like a read-only Google Doc. Admin pages are owned by an admin and shared with everyone, so they appear in every person's page list. Users keep their own pages private until they share them; any user can share their own pages. Sharing is live (viewers see the owner's current version), the owner can stop sharing or delete the page, and viewers then get a "no longer available" or "denied" state. Viewers can use filters but nothing they pick is saved to the page. Each panel's data is authorised for the viewer, not by the layout.
  - Assumed, confirm: the audience is named people (the safest start), not anyone with a link or all of amh. Admin status comes from an authentik group or claim checked on the server. Not built: "Make a copy" for viewers, editor roles.
  - Accepted in `docs/adr-001-storage-and-sharing.md` (2026-11-07): own Node server and Postgres, authentik sign-in like amh, one sharing model for admin and user pages, built in four phases. Needs from amh: roles and directory endpoint (same as Work), and registering the dashboard. Open: confirm the hostname is a subdomain of amhinsight.com (cookie test), and ADR-002 for where panel data comes from.

- [ ] **5b. Real panel data, limited per viewer** (P0, L)
  - Proposed in `docs/adr-002-panel-data-and-scope.md` (rewritten source-agnostic): server returns a scoped `Data` object, scope from amh, enforced in the server. The data comes from the amh database (different repo, same ETL, different structure): to be discussed. Demo `generate()` data stays until then.

- [~] **6. Guard unsaved work with `beforeLeave`** (P2, S) SAVES DONE
  - Done: `store.ts` registers a check while a save is pending; leaving saves first and asks only if that fails; cleared with `null` when idle.
  - Left: a rename that is not committed yet (check in the browser).

## C. Bugs found in the old prototype (dropped)

- [x] **7 to 10. Export menu error, dead controls, unknown routes, empty exports** DROPPED
  - The prototype is now `prototypes/old/amh-shell-prototype.html`, kept for reference and not maintained, so these bugs stay unfixed on purpose. The React app already has a not-found page and real exports.

## D. Missing flows in the React app

- [ ] **11. Page management** (P1, M)
  - Do: duplicate page; reorder pages; "reset to default layout"; Undo on page delete (panel remove already has it); block or suffix duplicate page names.
  - Done when: each action works from the breadcrumb menu or edit bar, with a toast and Undo where data is lost.

- [ ] **12. Filters: persist and share** (P1, M)
  - Already there: "Clear filters" and "Clear crossfilters" in the filter menu.
  - Do: write the selected filters and date range to the URL so refresh, back and shared links keep them; confirm whether filters carry across pages and make that deliberate.
  - Done when: copying the URL into a new tab reproduces the same filtered view.
  - Risk: keep personal data out of query strings; use ids, not names.

- [ ] **13. Search across panels** (P2, M)
  - Why: `searchPages` registers only two pages (limit 50).
  - Do: register every page plus every panel (label `Workspace / Page / Panel`, route `?panel=<id>`); refresh the list when pages are renamed, added or removed.
  - Done when: Ctrl/Cmd+K finds a panel by name and opens it full screen.

- [ ] **14. Page-level export and print** (P2, M)
  - Do: export a whole page (Excel with one sheet per panel; PNG or PDF of the grid); a print stylesheet; a "data as of" label.
  - Done when: one action exports the page; printing shows panels without edit chrome.

- [ ] **15. Cross-filter persistence** (P2, S)
  - Already there: chips under the filters; clicking a chip clears that crossfilter.
  - Do: record the selection in the URL (with item 12); Esc clears.
  - Done when: a crossfilter survives refresh and back.

- [ ] **16. Library gaps** (P2, M)
  - Do: let the preview-only chart ports (Heatmap, Gantt, Forecast, YoY, Outlet, Coverage map) become addable panels, or label them clearly as previews; name the new page when adding to "New page"; show "used on N pages".
  - Done when: no card has a dead "+".

- [ ] **17. Edit mode depth** (P2, L)
  - Do: Undo and Redo for move and resize (today only remove); optional multi-select; keyboard-only move and resize fully tested.
  - Done when: Ctrl+Z reverses the last layout change.

- [ ] **18. Panel settings and drill-down** (P2, L)
  - Do: per-panel options (period override, metric); thresholds or alert colours on number tiles; drill from a chart to its rows in a table.
  - Needs design before build.

- [ ] **19. Compare to previous period** (P2, M)
  - Why: tiles already say "vs <previous month>", but the range picker has no compare toggle.
  - Do: a toggle that sets the comparison window and feeds all `vs` labels and the trend panels.

## E. Quality

- [ ] **20. Responsive and touch pass** (P1, M)
  - Do: test at phone and tablet widths; long-press to enter edit mode, touch drag and resize, filter bar wrapping, header controls within the 60% limit.
  - Done when: every flow works at 375px with no horizontal scroll.

- [ ] **21. Accessibility pass** (P1, M)
  - Do: keyboard-only walk of every flow (edit mode, dialogs, popovers); focus returns to the opener; contrast in light and dark; screen-reader labels for charts (table view exists, make it discoverable); reduced motion respected everywhere.
  - Done when: an audit against WCAG 2.1 AA has no open blockers.

- [ ] **22. Performance** (P2, M)
  - Do: lazy-mount Library previews further (31 live charts), measure first paint of a page with all panels, run the worst-case and empty data modes through every panel.
  - Done when: no panel breaks on `worst`, `one` or `empty` data.

- [ ] **23. Tests** (P1, M)
  - Already there (`src/home/layout.test.ts`, 8 tests): `load()` with bad input, `fit`, `nearest`, `span`, `view()` filters and crossfilters, risk nesting, page routes, branch filter into number panels.
  - Still missing: formatting helpers (`money`, `compact`, `rangeLabel`), the other panel builders (tables and empty states), and one end-to-end walk of create page, add panel, resize, remove, undo, delete.

- [ ] **24. Persistence safety** (P2, S)
  - Already there: `load()` drops unknown panels, fixes sizes and falls back to the default on bad JSON.
  - Still missing: a version field so a future change to panel ids or sizes can migrate instead of silently dropping panels.

## F. Housekeeping

- [x] **25. Decide the prototype's fate** DONE
  - Moved `index.html` to `prototypes/old/amh-shell-prototype.html`. Port 5180 now opens at `/standalone.html` (item 26).

- [x] **26. Dev entry point** (P2, S) DONE
  - `/standalone.html` now starts at `/` (`src/standalone.tsx`). Open it at `http://127.0.0.1:5180/standalone.html` (not `localhost`: the API only allows the `127.0.0.1` origin). `npm run dev` needs `../amh` beside this repo.
  - Fixed 2026-11-07: the dev server rendered a blank page (`Class extends value undefined`, `_jsxDEV is not a function`) because the plugin only starts Module Federation on html pages when the app has `remotes`, and this remote has none, so the shared `react` never loaded before the app ran. `hostInitInjectLocation: "entry"` in `vite.config.ts` fixes it. Checked: the standalone page renders with no console errors, `vite build` and `tsc` pass. Not checked: the same page against amh's real host (the option should not change `remoteEntry.js`, but test it in amh).

---

## Suggested order

1. Item 1, then 23 and 24 (cheap, make later work safer).
2. Decide 25 and 5 (they decide how much of the rest is worth doing).
3. Contract work: 2, 3, 4, 6 once the API exists.
4. User-facing flows: 12, 15, 11, then 13, 14, 16.
5. Quality passes 20, 21, 22 before any release.
