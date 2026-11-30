# Remote app contract (version 1)

Paste this into the instruction file (`AGENTS.md` or `CLAUDE.md`) of every application that runs inside amh (Dashboard, Work, ERP). amh is the host: it owns login, accounts, navigation, search and the registry. The application owns its pages and its data.

Source of truth: `src/modules/microfrontends/contract.ts` and `protocol.ts` in the amh repository. A working example is `tests/fixtures/remote/` in amh.

## What the application builds

A Module Federation remote built with Vite and `@module-federation/vite`:

```ts
federation({
  name: "work", // unique federation name: ^[A-Za-z][A-Za-z0-9_]*$
  filename: "remoteEntry.js",
  exposes: { "./Application": "./application.tsx" },
  shared: { react: { singleton: true }, "react-dom": { singleton: true } },
});
```

- Keep `react` and `react-dom` as singletons so the host and the remote share one copy. Match amh's React major version.
- Serve the entry file over HTTPS. The URL must not contain `?` or `#`.
- The exposed module path looks like `./Application`.
- The registry `id` is a lowercase slug (`^[a-z][a-z0-9-]{1,39}$`) and must equal the module's `applicationId`.

## What the exposed module exports

```ts
export const contractVersion = 1; // any other value is rejected
export const applicationId = "work"; // equals the registry id
export const styles = "…css text…"; // optional, injected next to the app
export function initialize(context): void | (() => void) | Promise<…>; // optional; the return value is the cleanup
export default function Application({ context }) { … }
```

If the module is missing, has another contract version, or has a different `applicationId`, amh shows "Application unavailable".

## What amh passes in (`context`)

| Member                                                    | Use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `applicationId`, `basePath` (`/<id>`), `route`            | Where the app is mounted and the current in-app route (starts with `/`)                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `authentication`                                          | `subject`, `issuer`, `displayName`. Information only                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `navigate(route, { replace? })`                           | Move inside the app. Routes are app-relative, never full URLs                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `platform("home" \| "account" \| "security")`             | Go to an amh page                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `breadcrumbs([{ label, route, menu? }])`                  | Up to 8 items, label 1 to 80 characters. amh draws them in its header after the application name: `Work / Orders / #42`. The last item is the current page, so do not repeat the application name. Call with `[]` to clear. Give one item, normally the first, `menu: { pages: [{ label, route, current?, subpages? }], edit? }` and amh lists those pages under the application in its sidebar (the deepest item with a menu wins). 1 to 20 pages, each with at most 20 `subpages` of one level; more makes amh reject the whole call. Send the same menu on every view, with one `current`. `edit: { add() }` adds "New page" to the sidebar. Release amh before an app that sends `subpages`                                                                                                                                                                                                                                                                     |
| `header`                                                  | A shadow root at the right of the amh header, or `null` outside amh. Render page-level controls into it with `createPortal(<Controls />, context.header)` from the page that owns them. They mount and unmount with that page, so each page can show its own. amh copies your exported `styles` into it. amh only supplies the space: it grows from the right up to 60% of the header and clips anything larger, so keep it to a few compact controls (28px high, matching amh's icon buttons) |
| `searchPages([{ label, route }])`                         | Up to 50 pages for amh's search panel (Ctrl/Cmd+K). They show as `Work / label`. Send the full list; it replaces the previous one                                                                                                                                                                                                                                                                                                                                                              |
| `beforeLeave(check \| null)`                              | Ask before leaving with unsaved work. `check` returns `true` to allow leaving. Pass `null` to remove it                                                                                                                                                                                                                                                                                                                                                                                        |
| `failure("unavailable" \| "denied" \| "session-expired")` | Tell amh the app cannot continue                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `signal`                                                  | Aborts when the app is closed. Cancel requests and timers with it                                                                                                                                                                                                                                                                                                                                                                                                                              |

## Rules

1. **Do not trust `context.authentication`.** The application's own server must sign the person in through authentik and authorize every request itself. amh's entitlement only decides whether the app is shown.
2. **Own your data.** The application keeps its data in its own database. amh stores only the registry entry and the entitlement.
3. **No shell UI.** Do not draw a sidebar, a global search or a page header. amh provides them. Start with the page content.
4. **Routes stay inside the app.** Every link and `navigate` target is app-relative (`/orders/42`). The browser URL becomes `/<id>/orders/42`.
5. **Styles do not leak.** The app renders inside a shadow root. Put CSS in the exported `styles` string. Do not depend on global stylesheets, `document.querySelector` or `document.body`.
6. **Show breadcrumbs through the context and page-level controls in `context.header`**
7. **Clean up.** Return a cleanup from `initialize`, and stop work when `signal` aborts.
8. **Sessions.** On a `401`, or when the app's own session ends, call `context.failure("session-expired")`. On a `403`, call `context.failure("denied")`. Never show raw dependency errors.
9. **Quiet and accessible.** Provide loading, empty, denied, expired and error states. Do not rely on color alone, and make everything keyboard reachable.

## How an administrator turns an application on

In amh, an administrator sets for the application: destination, OIDC client id, callback URL, `remote_entry`, `remote_module`, `federation_name`, `workspace_enabled` and `availability = available`. The database rejects an enabled application with an incomplete or non-HTTPS configuration.

## Limits

- Search lists an application's pages only after the person has opened that application once in this browser. amh remembers the list per browser and shows only applications the person can launch.
- The header area is isolated in its own shadow root. It inherits amh's CSS variables (such as `--text` and `--border`) but not its classes.
