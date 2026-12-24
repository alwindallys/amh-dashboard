import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Breadcrumb, RemoteContext } from "../contract";
import { DashContext, Link, type Dash } from "./dash";
import { I } from "./icons";
import { Detail, Library } from "./Library";
import { sidebarMenu } from "./menu";
import { dropDrafts, freshName, isTemplate, KEY, load, MAX_PAGES, read, saved, tile, widths, write, type Page } from "./pages";
import { searchList } from "./pageList";
import { PANEL } from "./panels";
import { Landing, PageScreen } from "./Workspace";

// its own chunk, so the other screens do not load it
const Trace = lazy(() => import("../trace/Trace"));

export default function App({ context }: { context: RemoteContext }) {
  const { navigate, breadcrumbs, searchPages } = context;
  const [pages, setPages] = useState(() => load(read(KEY.pages)));
  const [last, setLast] = useState(() => read(KEY.last));
  const [editId, setEditId] = useState<string | null>(null);

  // Routes: /  /library  /library/<panel>  /trace  /trace/product/<id>  /trace/batch/<id>  /trace/place/<id>  /<page>  /<page>/<panel>
  const seg = context.route.split(/[?#]/)[0].split("/").filter(Boolean);
  const library = seg[0] === "library", trace = seg[0] === "trace";
  const page = library || trace ? undefined : pages.find((p) => p.id === seg[0]);
  const editing = !!page && editId === page.id && !isTemplate(page) && !seg[1];
  const fs = !editing && page && seg[1] && page.tiles.some((t) => t.id === seg[1]) ? seg[1] : null;
  const own = pages.filter((p) => !isTemplate(p));
  const target = own.find((p) => p.id === last) ?? own[0];
  const full = own.length >= MAX_PAGES;

  // Saved in this browser only (see pages.ts); drafts nobody filled in are dropped when the person leaves them
  useEffect(() => write(KEY.pages, saved(pages)), [pages]);
  useEffect(() => {
    setPages((ps) => { const n = dropDrafts(ps, page?.id); return n.length === ps.length ? ps : n; });
    setEditId((id) => (id && id === page?.id ? id : null));
    if (page && !isTemplate(page)) { setLast(page.id); write(KEY.last, page.id); }
  }, [page?.id]);

  const update = useCallback((id: string, f: (p: Page) => Page) => setPages((ps) => ps.map((p) => (p.id === id ? f(p) : p))), []);
  const dash = useMemo<Dash>(() => {
    const newId = () => "p" + Date.now().toString(36);
    return {
      ctx: context, pages, update, target, editing, full, setEditing: (on) => setEditId(on && page ? page.id : null),
      setTiles: (id, f) => update(id, (p) => ({ ...p, tiles: f(p.tiles), draft: undefined })),
      addTile: (panel, o = {}) => {
        if (o.page === "new" && full) return "";
        const id = o.page === "new" ? newId() : o.page ?? target?.id ?? newId();
        const t = tile(panel, o.w ?? widths(panel)[0], o.h);
        // a panel is on a page once: fullscreen and the table view are keyed by panel
        setPages((ps) => (ps.some((p) => p.id === id) ? ps.map((p) => (p.id === id && !p.tiles.some((x) => x.id === panel) ? { ...p, tiles: [...p.tiles, t], draft: undefined } : p)) : [...ps, { id, name: freshName(ps), tiles: [t] }]));
        setLast(id); write(KEY.last, id);
        // a page made from here opens in customizing, like the Pages button does, so the menu cannot be clicked again by mistake
        if (o.page === "new") { setEditId(id); navigate(`/${id}`); }
        return id;
      },
      remove: (id) => setPages((ps) => ps.filter((p) => p.id !== id || isTemplate(p))),
      newPage: () => {
        if (full) return;
        const id = newId();
        setPages((ps) => [...ps, { id, name: freshName(ps), tiles: [], draft: true }]);
        setEditId(id);
        navigate(`/${id}`);
      },
    };
  }, [context, pages, update, target, editing, full, page, navigate]);

  const names = pages.map((p) => p.id + p.name).join("|");
  useEffect(() => searchPages(searchList(pages)), [names, searchPages]);
  // Every view sends the same sidebar menu; amh reads it from any breadcrumb
  const menu = useMemo(() => sidebarMenu(pages, trace ? "trace" : library ? "library" : "workspace", page?.id), [names, library, trace, page?.id]);
  // Trace sets its own breadcrumbs, so the menu is added on the way through
  const traceContext = useMemo(() => ({ ...context, breadcrumbs: (items: Breadcrumb[]) => breadcrumbs(items.map((c, i) => (i ? c : { ...c, menu }))) }), [context, breadcrumbs, menu]);
  useEffect(() => {
    if (trace) return; // Trace sets its own (the batch or place being looked at)
    const items: Breadcrumb[] = [];
    if (library) {
      items.push({ label: "Library", route: "/library" });
      if (PANEL[seg[1]]) items.push({ label: PANEL[seg[1]].t, route: `/library/${seg[1]}` });
    } else {
      items.push({ label: "Pages", route: "/" });
      if (page) {
        items.push({ label: page.name, route: `/${page.id}` });
        if (fs) items.push({ label: PANEL[fs].t, route: `/${page.id}/${fs}` });
      }
    }
    breadcrumbs(items.map((c, i) => (i ? c : { ...c, menu })));
  }, [breadcrumbs, library, trace, seg[1], page?.id, menu, fs]);
  useEffect(() => () => breadcrumbs([]), [breadcrumbs]);

  // Customizing is for the person's own pages; the developer's pages are templates
  const customize = page && !isTemplate(page) && !editing && !fs && (
    <button type="button" className="icon-btn" aria-label="Customize" title="Customize" onClick={() => dash.setEditing(true)}>{I.edit}</button>
  );

  return (
    <DashContext.Provider value={dash}>
      {customize && (context.header ? createPortal(customize, context.header) : <div className="hfall">{customize}</div>)}
      <div className="dash">
        {!seg.length ? <Landing />
          : trace ? <Suspense fallback={<div className="empty" role="status">Loading Trace</div>}><Trace context={traceContext} /></Suspense>
          : library ? (PANEL[seg[1]] ? <Detail key={seg[1]} id={seg[1]} /> : <Library />)
          : page ? <PageScreen page={page} panel={seg[1]} />
          : (
            <div id="view"><div className="page"><div className="empty">
              <h2>This page doesn't exist</h2>
              <p>It may have been removed.</p>
              <Link className="btn" to="/">Go to Pages</Link>
            </div></div></div>
          )}
      </div>
    </DashContext.Provider>
  );
}
