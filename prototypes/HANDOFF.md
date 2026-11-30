# AMH dashboard prototype: handoff for Home page development

Status as of 2026-10-17. Live artifact: https://claude.ai/artifact/DTtkubDZkJc8vGJVUnhgAj (Version 64, "Anyone with the link").

## Scope of the next session

- **Home page** (`Dashboard / Home`): start the initial development from this prototype. The prototype is the design reference; chart data and variables stay out of scope until go-live.
- **Gallery page**: not decided and untouched by the user. Do not design, copy or scaffold it. The prototype has a gallery track (`galTrack`, `DASH.gi`, `dashCollections`) from earlier work; treat it as unreviewed.
- Other repos the user mentions (for example amhinsight) are context only. Do not copy, move or scaffold from them unless asked.

## Files

| Path | What it is |
|---|---|
| `prototypes/prototype.html` | The prototype. One file: CSS, markup and JS in one IIFE. ECharts 5.5.1 from cdn.jsdelivr.net. The only file published as the page. |
| `prototypes/chart-exact/index.html` + `assets/` | Built ChartCard harness (Recharts-based, from db-ai-agent), loaded in an iframe by the embed panel `age-50k`. Its data is a stub. |
| `prototypes/dashboard-react/` | Separate React prototype. Not part of this work; check before reusing. |
| `prototypes/prototype-v6-backup.html`, `prototypes/monitor-prototype.html` | Older files. Not reference. |

Nothing in `prototypes/` is committed (`prototypes/` is untracked). The ChartCard source used to build `chart-exact` is not in the repo.

## Home page spec (as built in the prototype)

**Layout**
- Six-column grid, 20px gap, at most 1100px wide, centred. Cells are square, so a row is one column wide.
- Phone (container under 640px): two columns. `4x2` takes the full width.
- Sizes (columns x rows): `1x1`, `2x1`, `2x2`, `4x2`. Constants: `DASH_ALL_SIZES`, `DASH_SPAN`. Each panel type offers a subset (`dashSizes`); a saved size the type does not offer is clamped to the default by `dashSize`. The embed panel only offers `4x2`.
- KPI ("number") tiles: title top, value centred (scales with the tile), change line bottom.

**Edit layout**
- Enter by holding a tile for 500ms, or the header Edit button (`[data-hedit]`). Done or Escape leaves.
- Drag a tile to move; the others step aside. Order is saved (`dashSaveMine`).
- Corner handle (`.dresize`, role slider, 24px target) resizes and snaps to the nearest allowed size; a dashed ghost previews it. Arrow keys, Home and End on the handle step through sizes.
- A press without a drag opens the size popover (`dwSizes`).
- Panel types: charts, numbers, tables, map, embed. Add panel from the header `+`.

**Panel header (top right of each chart panel)**
- Download (`<details class="dexp">`, menu: Download CSV, Download PNG), then the Table Mode toggle (`.dtile-tog`). Both 24px, 2px apart, 16px glyphs.
- Download glyph is the plain tray-and-arrow icon (`ICON.download`).
- Toggle inactive: transparent, `--text-2`. Active: `--accent-soft` background, `--accent-text` icon, no ring, track or shadow. Active hover deepens the tint.
- Tooltip reads "View as table" / "Show chart". On coarse pointers each button has a 44px hit area. Header is 60% opaque until hover or focus on hover devices, fully opaque on touch.

**Design tokens**: Linear-style, in `:root` (light) and `:root[data-theme="dark"]`. Accent `--accent` #5E6AD2, `--accent-soft`, `--accent-text`, `--hover`, `--border`, `--text`/`-2`/`-3`. Easing `cubic-bezier(.23, 1, .32, 1)`; hover effects gated on `(hover: hover) and (pointer: fine)`.

## Changes this session

- Header buttons are bare icons; Table Mode toggle restyled to the accent tint (reference violet was not used on purpose).
- Download icon swapped; both header buttons now 24px with a uniform 2px gap (the dropdown trigger was 28px before).
- `downloads` capability added so CSV and PNG work for viewers. It must be passed in `capabilities` on every publish, or it is revoked.
- Resize ghost fixed for the phone grid: spans and column width now come from the live grid (`dwNc`, `dwSpan`, `dwColW`) instead of assuming six columns. **Not tested on a phone.**

## Open items

1. Confirm the phone resize ghost shows a full-width box for `2x1` / `2x2` and disappears on release. If a stray box stays, check pointer-up handling in `dwEditEnd`.
2. Resize handle redesign is undecided. Proposed: clearer grip, 44px touch area, a size-name preview ("2x2") while dragging. One open comment thread (f4d99b84) is waiting for the user's choice; no reply is posted yet.
3. Icon glyph redesign (table and export glyphs, an export-menu signal) was discussed and never approved.
4. Embed tooltip shows the raw column name (`pct_over_50k : 10.3`); embed data is a stub from a screenshot.
5. Not checked: hover on the toggle, dark theme, keyboard focus, real touch hardware, the real download prompt in the viewer.
6. Page-wide `:focus-visible` now applies to every `.ib`.

## Publishing

`Artifact` publish with `file_path` `prototype.html`, `url` the artifact link, `capabilities: {"downloads": true}`, `root` `prototypes`, and `files`: `chart-exact/index.html`, `chart-exact/assets/index-D8nbrz4d.css`, `chart-exact/assets/index-BO13v5ql.js`, and the seven `chart-exact/assets/inter-*-wght-normal-*.woff2` files (check names with a glob). Read the live version first if the session has not.

## Local check

```
python -m http.server 8765 --bind 127.0.0.1 --directory <repo>/prototypes
```

Open `http://127.0.0.1:8765/prototype.html#Dashboard%20%2F%20Home`. Navigating to the same URL with a different hash does not reload; reload after edits. Call `document.getAnimations().forEach(a => a.finish())` before measuring. Screenshots often time out in the browser pane; JS measurement is more reliable. Do not call `location.reload()` inside a measuring script.

## Working agreement

- Publish to the artifact after each visible change.
- Plan the design before patching; the user dislikes patching without a plan.
- Changes that affect what viewers can do need the user's decision first.
- Commit and PR trailers: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; PR bodies end with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
