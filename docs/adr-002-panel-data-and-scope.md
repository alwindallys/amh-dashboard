# ADR-002: How panel data reaches the dashboard and how each viewer's data is limited

**Status:** Proposed (rewritten 2026-11-07: source-agnostic; the data source and its structure are to be discussed later)
**Date:** 2026-11-07
**Deciders:** Alwin (product owner); amh maintainers for the scope field; whoever runs the data pipeline

## Context

- Today every number is made up in the browser: `generate()` in `src/home/data.ts` returns a `Data` object (`branches`, `products`, `outlets`, `stock`, `sales`) and `view()` filters it.
- The dashboard will be served from the amh database, a separate repository. The nightly load (ETL) is the same as for the older app; the data structure is different and is not decided here.
- amh owns accounts and organisation data. Its access API returns no branch, department or roles today (`amh-work/docs/amh-additions-spec.md`).
- ADR-001 makes a shared page a live read-only view of the owner's layout. The layout is shared; the data must never be.
- Functionality comes first: the page store, API and sharing are built on demo data.

## Decision

The parts below do not depend on the source or its structure.

1. **The browser never talks to a database.** The dashboard server reads the data with a read-only role limited to what it needs. Analytics data is not copied into the dashboard's own database (that one holds only layouts, ADR-001).
2. **Keep `Data` as the contract** between server and client until real sizes say otherwise. A server endpoint returns a `Data` object already limited to the viewer; the client keeps `view()`, the crossfilters and the tests. `generate()` stays as the demo and test source. Move to per-panel server queries only if one payload becomes too big.
3. **Scope is always the viewer's.** A shared page shows the viewer's data, never the owner's. A layout never carries data or scope.
4. **The lock is in the server.** One query function takes the person's scope as a required argument, so no query can be written without it. Unknown scope returns nothing (deny by default). Add a test that a limited scope returns only its rows, and run it after each load.
5. **Scope source:** amh supplies it (a list of branch ids, or all), read live. A dashboard-owned person-to-branch table is allowed only as a short-lived bootstrap.
6. **Freshness follows the load:** data changes only when the ETL runs. Cache the scoped `Data` per scope and load id; send the load id as the ETag; keep serving the previous load while a load is running. Show "Data as of <load time>". Never reuse a cache entry across scopes.
7. **Empty is not error:** a person with no scope or no rows sees "No data for you". A failure goes through `request()` and the error panel, never raw text.

## Open until the data is discussed

- What the source tables or views look like, and whether `Data` still fits that grain.
- How amh's branch ids map to the data's branch ids.
- Whether row-level security is usable (it is lost when tables are dropped and recreated, and does not apply to materialized views).
- Payload size per scope (unmeasured).
- What a limited person may see of customer and outlet details.

## Options considered

- **A. Server returns a scoped `Data` object; client keeps `view()` (chosen first step).** Smallest change; crossfilters stay instant; payload grows with data, so it is only safe because scope is applied on the server.
- **B. Query per panel and per filter change.** Small payloads, scales; a request per click and the crossfilter logic moves to SQL. Choose it if A is too big.
- **C. Copy analytics tables into the dashboard database.** Rejected: duplicates data, goes stale.
- **D. Send everything and filter in the browser.** Rejected: exposes other branches' numbers in the network response.

## Consequences

- Easier: sharing is safe; real numbers can replace the demo without touching the panels.
- Harder: a scope lookup on every request and a database role to maintain.
- Revisit: option B, other scope dimensions, row-level security.

## Action items

1. [ ] Discuss the data structure and source; then fill the open list above.
2. [ ] Ask amh for the scope field (with roles and directory).
3. [ ] Build the `Data` endpoint with required scope and swap it in behind a flag, keeping `generate()`.
4. [ ] Add the "Data as of" label and the "No data for you" state.
