# ADR-001: Where dashboard pages live and how they are shared

**Status:** Accepted (2026-11-07, Alwin)
**Date:** 2026-11-07
**Deciders:** Alwin (product owner); amh maintainers for the two amh additions in "Needs from amh"

## Context

- Layouts live in each browser's `localStorage` (`src/home/Home.tsx`: `KEY`, `read`, `save`). They are lost with site data and never follow the person.
- Wanted: admin-made pages that everyone sees; user-made pages that stay private; a user can share their own page, read only and live, like a read-only Google Doc, with named people.
- The dashboard runs as a Module Federation remote inside amh. amh owns login, accounts, registry and entitlements. authentik is the identity provider. The dashboard must keep its own data and authorise every request itself (`CLAUDE.md` rules 1 and 2).
- What amh already does (read in `../amh`):
  - Each product app has its own authentik OIDC client. amh's `session-expired` screen sends the person to `/launch/<id>?authenticate=1&route=…`, which starts the app's own sign-in.
  - Product access tokens last 5 minutes. Apps validate them locally. `GET /api/platform/v1/access?application=<id>` confirms the person is active and entitled.
  - "Product APIs keep host-only sessions, exact-origin credentialed CORS and current backend permissions. No browser tokens or business API gateway" (`amh/docs/decisions.md`, 8 October 2026).
  - Accounts link by `sub` (authentik user UUID), never email.
  - Stack: Node HTTP server, Zod, server-only domain modules, parameterized `pg` SQL, no ORM.
- `../amh-work` already designed the same sharing (people and roles, can view) and found amh gaps: no roles or names in the access response, and no directory endpoint for the share picker (`amh-work/docs/amh-additions-spec.md`, proposals 1 and 2, not implemented).

## Decision

Build a small dashboard server with its own PostgreSQL database, in the same style as amh. One sharing model covers admin and user pages.

1. **Store:** dashboard-owned Postgres. The browser keeps `localStorage` only as a first-paint cache.
2. **Sign-in:** the dashboard server is its own authentik application (confidential client, code flow with PKCE, no `offline_access`). It keeps an opaque, database-held session in a host-only cookie on its own origin. On a 401 the remote calls `context.failure("session-expired")`; amh's "Sign in to application" button starts `/auth/login`, which returns to the same amh route. Add a back-channel logout endpoint, as amh has.
3. **Who is who:** `sub` identifies the person. The server confirms they are active and entitled through amh's access API on sign-in and again at least every 5 minutes. `context.authentication` is never trusted.
4. **Admins:** a dashboard-owned `admins(sub)` table, seeded from an environment variable. Later, grant it to an amh business role once amh returns roles (amh's rule: no role name grants authority by itself, so the dashboard keeps its own mapping).
5. **Pages:** one table, three audiences.
   - `global`: an admin publishes it; every entitled person sees it. Only admins edit.
   - `personal`: owner only until shared.
   - Shared: the owner adds people (later roles). Those people can view only. The owner can remove them or delete the page; they then get "no longer available".
6. **Authorisation:** read if global, owner, or named in a share (person now, role later). Write if owner of a personal page, or admin for a global page. Unshared or missing pages return 404, not 403, so existence is not revealed. All of this runs on the server, from live state.
7. **Concurrency:** each page has a `version`. A save sends the version it started from; a mismatch returns 409 and the client shows "This page changed elsewhere" with Reload. Saves are debounced and show Saved or Saving.
8. **Document:** `{ schema: 1, name, tiles, quiet }`, validated by Zod with the same rules as `load()` in `src/home/layout.ts` (unknown panels dropped, sizes fixed). Filters and the date range are not stored in the page.
9. **Viewer mode:** no Customize or Delete, a "Shared by <name> · view only" label, filters work but are not saved.

### Data model (sketch)

```
pages(id uuid pk, scope text check in ('global','personal'), owner_sub text, name text,
      doc jsonb, version int, created_at, updated_at, deleted_at)
page_shares(page_id fk, principal_type text check in ('person','role'), principal_id text,
            created_by_sub text, created_at, unique(page_id, principal_type, principal_id))
user_state(sub pk, page_order jsonb, last_page_id uuid)      -- order and last page, per person
admins(sub pk, granted_by_sub, created_at)
audit(id, at, actor_sub, action, page_id, detail jsonb)       -- written in the same transaction
```

No access-level column yet: every share is "view". Add one when editors exist.

### API (JSON, `Cache-Control: no-store`)

| Call | Who | Notes |
|---|---|---|
| `GET /api/pages` | signed in | Global, own, shared with me; each marked `mine` / `shared` / `global` and `canEdit` |
| `GET /api/pages/:id` | see rule 6 | 404 when not visible |
| `POST /api/pages` | signed in | Personal page |
| `PUT /api/pages/:id` | owner or admin | Body carries `version`; 409 on mismatch |
| `DELETE /api/pages/:id` | owner or admin | Soft delete, 30 days, so Undo works |
| `PUT /api/pages/:id/shares` | owner | Replaces the list; admins use `PUT /api/pages/:id/publish` for global |
| `GET /api/directory?q=` | signed in | Passes through to amh's directory endpoint |
| `GET/PUT /api/me/state` | signed in | Page order and last page |

The client uses `request()` from `src/api.ts`, so 401, 403 and outages reach amh as the right failure.

### Needs from amh

1. Roles and display name in the access response, and a directory endpoint (people and roles, no emails). Work needs the same two; ask for them once, as one change. Until they exist, the share picker cannot list people, so sharing waits (phase 3).
2. Register the dashboard as an application: OIDC client, callback URL, group binding (an unbound authentik application admits everyone).

### As built (phases 1 and 2, plus the sharing API; 2026-11-07)

Code in `server/` (`node:http` + `pg`, run with `npm run server`; tests need `DASHBOARD_TEST_DATABASE_URL`) and `src/home/store.ts`. Where it differs from the sketch above:

- `GET /api/pages` returns the documents, so there is no `GET /api/pages/:id`. There is no directory, `/api/me/state` or publish route; publishing is `scope` in `PUT`, for admins.
- No `user_state`, `admins` or `principal_type`: admins come from `DASHBOARD_ADMINS` (a list of `sub`), shares are `(page_id, sub)`, page order is the order of creation. `sessions` is a table (hashed id).
- Auth is deferred while this is in development. With `DASHBOARD_DEV_AUTH=1` nobody signs in: a request without a session is the dev person "Root" (an admin when `DASHBOARD_ADMINS` has `dev-root`); `/auth/login` is an optional name form to act as someone else. Without the flag every request is 401. Real authentik sign-in, the amh entitlement re-check, back-channel logout and the cookie test (risk 1) are not built. Sessions last a fixed 24 hours.
- The browser keeps no `localStorage` cache; the old local layout is read once, uploaded and removed. Deleting is soft; the 30-day purge and Undo are not built.
- Sharing has no screen yet (it needs the directory); only the API and its tests exist.
- `vite.config.ts` sets `hostInitInjectLocation: "entry"`: without it the dev pages (`standalone.html`) render blank, because the plugin starts Module Federation on html pages only when the app declares `remotes`.

## Options considered

### A. Dashboard-owned Postgres and small Node server (chosen)
| Dimension | Assessment |
|---|---|
| Complexity | Medium: one service, five tables |
| Fits amh rules | Yes: app owns its data, authorises itself |
| Team familiarity | High: same stack and patterns as amh |
| Cost | One container and one database |

Pros: matches the contract, simple to reason about, live sharing is a query. Cons: another service to deploy, back up and monitor.

### B. Store pages in amh's database through an amh API
Rejected. amh stores only the registry entry and entitlements (rule 2). It would couple every layout change to amh releases and put product data in the platform database.

### C. Keep `localStorage` and share by exported file
Rejected as the answer; fine as a stopgap. No live sharing, no admin pages, no cross-browser.

### D. Hosted backend service (for example Supabase)
Rejected. A second identity path next to authentik, and a new vendor, for five tables.

### Authorisation engine: grants table (chosen) or relationship engine (OpenFGA, pgauthz)
Three relations (owner, admin, viewer) fit a plain table and one SQL check. A Zanzibar-style engine adds a service and a modelling language. Revisit if groups nest, editors or folders appear, or checks multiply.

## Trade-offs

- A separate server is more to run, but it is the only way to get live sharing and server-side authorisation under the contract.
- Whole-page saves with a version check are simple and safe for one editor per page; they would not suit several people editing the same page at once (not planned).
- Views are live on open, not pushed; a viewer sees changes on reload or next visit.

## Consequences

- Easier: layouts follow the person; sharing and unsharing are immediate; admin pages reach everyone.
- Harder: a deployment, a backup plan, migrations that cannot be edited once released (amh's rule), and an outage now affects saving and opening pages. Cached layout in `localStorage` keeps the page readable if the server is down.
- Revisit: data access (below), editors, role-based audiences, a relationship engine, comments.

## Risks and open questions

1. **Cookies across origins.** The remote's code runs in amh's page; its API calls go to the dashboard's origin with `credentials: "include"` and exact-origin CORS. A `SameSite=Lax` cookie is sent when both are subdomains of the same registrable domain (sources agree on the rule, disagree on edge cases, and it is "verify in your own browser"). If the dashboard lives on a different registrable domain, use `SameSite=None; Secure`, which third-party-cookie blocking can still stop. **Decision: host the dashboard on a subdomain of amhinsight.com. Verify in Chrome, Safari and Firefox before building more.**
2. **Panel data is a separate decision.** Today all numbers are generated in the browser. Real stock and sales data will come from another source, and each viewer must only see what their branch or role allows, even on a page shared with them. That is covered by [ADR-002](adr-002-panel-data-and-scope.md), which must be accepted before sharing ships to real users.
3. **Directory not built.** Sharing with people depends on amh's directory endpoint.
4. **Revocation lag.** Access is re-checked every 5 minutes, like amh's other apps; back-channel logout shortens this for sign-out.
5. **Existing local layouts.** Offer a one-time "Import the pages from this browser" after first sign-in; otherwise they stay only in the old browser.
6. **Admin bootstrap.** Who the first admins are is an operations choice (environment variable seeded by `sub`).

## Phases

1. Server, sign-in, session, personal pages replace `localStorage` (items 2 to 6 get their first real caller).
2. Admin pages and viewer mode.
3. Share with people (needs amh directory).
4. Share with roles (needs roles in the access response).

## Action items

1. [ ] Confirm the dashboard's hostname is a subdomain of amhinsight.com and run the cookie test.
2. [ ] Ask amh for the two additions (roles and name in access; directory endpoint), together with Work.
3. [ ] Register the dashboard in amh and authentik (client, callback, group binding).
4. [ ] Write ADR-002: where panel data comes from and how it is limited per viewer.
5. [ ] Build phase 1.

## Sources

- `../amh/docs/decisions.md` (federation and security boundary, product access tokens, accounts by `sub`) and `../amh/docs/remote-app-contract.md`.
- `../amh/src/components/microfrontend-workspace.tsx` (what `session-expired` does).
- `../amh-work/docs/amh-additions-spec.md` (people and roles sharing, directory, roles in access).
- [SameSite cookies and CSRF](https://advancedweb.hu/shorts/samesite-cookies-and-csrf-vulnerabilities/) and [Credentials and Cookies](https://cloudstreet-dev.github.io/Understanding-CORS/ch08-credentials-and-cookies.html) for the same-site rule.
- [Permify: Google Docs example](https://docs.permify.co/getting-started/examples/google-docs) and [pgauthz](https://github.com/zvectorlabs/pgauthz) for relationship-based alternatives.
