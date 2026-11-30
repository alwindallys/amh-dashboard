import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { createPortal, flushSync } from "react-dom";
import type { RemoteContext } from "../contract";
import { EChart, Legend, TableView, downloadPng, downloadTablePng, downloadXlsx, reduced, useTokens, type Chart, type Tokens } from "./charts";
import { DEFAULT_RANGE, generate, type Cross, type Filters, type Range } from "./data";
import FilterCard, { scroller } from "./Filters";
import { Icon } from "./icons";
import { CATEGORIES, HEIGHTS, NAME_MAX, PANEL, PANELS, WIDTHS, defaultSize, fit, limits, nearest, pageAt, pageRoute, parse, sizeName, sizes, span, type ChartType, type Home as Layout, type Page, type Tile } from "./layout";
import { build, type Built, type Ctx, type NumberSpec } from "./panels";
import { flush, reload, useHome, useStatus } from "./store";

const EASE = "cubic-bezier(.23, 1, .32, 1)", MOVE = "cubic-bezier(.77, 0, .175, 1)";
const TYPE: Record<ChartType, string> = { number: "Number", donut: "Donut", pie: "Pie", line: "Line", area: "Area", bar: "Bar", hbar: "Bar", list: "List" };
const rects = (g: Element) => new Map([...g.children].map((c) => [c, c.getBoundingClientRect()]));
// Panels that changed slot glide from where they were; a glide already running is dropped so it starts from where the panel is now
function flip(g: Element, before: Map<Element, DOMRect>, skip?: Element) {
  if (reduced()) return;
  for (const c of g.children) {
    const a = before.get(c);
    if (!a || c === skip) continue;
    c.getAnimations().forEach((x) => x.cancel());
    const b = c.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
    if (dx || dy) c.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: 220, easing: MOVE });
  }
}

type Drag = { mode: "move" | "resize"; id: string; pid: number; el: HTMLElement; x: number; y: number; lx: number; ly: number; w: number; h: number; moved: boolean; start: Tile[] };
type Toast = { text: string; undo?: () => void; n: number };
type PopAt = { el: HTMLElement; id: string };

export default function Home({ context }: { context: RemoteContext }) {
  const [home, setHome] = useHome();
  const { save, me } = useStatus();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState<Filters>({});
  const [range, setRange] = useState<Range>(DEFAULT_RANGE);
  const [cross, setCross] = useState<Cross>({});
  const [locals, setLocals] = useState<Record<string, any>>({});
  const [tables, setTables] = useState<string[]>([]);
  const [dl, setDl] = useState<HTMLElement | null>(null); // full-screen Download menu anchor
  const [pop, setPop] = useState<PopAt | null>(null); // "size:<id>" or "export:<id>"
  const [dlg, setDlg] = useState<"" | "add" | "delete">("");
  const [sizing, setSizing] = useState(""); // the panel whose size is being dragged
  const [toast, setToast] = useState<Toast | null>(null);
  const root = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null), ghost = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null), hold = useRef<{ x: number; y: number; t: number } | null>(null);
  const fresh = useRef(""), scrolls = useRef<number[]>([]), charts = useRef<Record<string, Chart | null>>({});
  const t = useTokens(root);
  const d = useMemo(() => generate(), []);
  const page = home.pages[home.pi], shown = page.tiles;
  const editable = page.canEdit !== false; // a page shared with you, or published by an admin, can only be looked at
  const { breadcrumbs, navigate } = context;
  const routeAt = Math.max(0, pageAt(context.route));
  // A panel opened full screen lives in the URL (?panel=<id>) and fills the page, so the header, breadcrumb and filters keep working
  const full = new URLSearchParams(context.route.split("#")[0].split("?")[1]).get("panel") ?? "";
  const fullTile = full ? page.tiles.find((x) => x.id === full) : undefined;
  const setFull = (id: string) => navigate(pageRoute(home.pi) + (id ? `?panel=${id}` : ""));
  // The page lives in the URL; amh's breadcrumb menu and the browser's back button move between pages
  const act = useRef({ rename: (_: string) => {}, add: () => {} });
  act.current = { rename: (name) => setPage((p) => ({ ...p, name: name.slice(0, NAME_MAX) })), add: () => newPage() };
  const names = home.pages.map((p) => p.name).join("\n");

  useEffect(() => {
    if (routeAt >= home.pages.length) navigate(pageRoute(home.pi), { replace: true });
    else if (routeAt !== home.pi) go(routeAt);
  }, [routeAt]);
  useEffect(() => {
    // The page menu belongs to the last crumb, so it moves to the panel's name while one is open
    breadcrumbs([{ label: "Workspace", route: "/" }, {
      label: page.name, route: pageRoute(home.pi),
      menu: fullTile ? undefined : {
        pages: [...home.pages.map((p, i) => ({ label: p.name, route: pageRoute(i), current: i === home.pi })), { label: "Library", route: "/library" }],
        edit: edit ? { rename: (name) => act.current.rename(name), add: () => act.current.add() } : undefined,
      },
    }, ...(fullTile ? [{ label: PANEL[fullTile.id].title, route: `${pageRoute(home.pi)}?panel=${fullTile.id}` }] : [])]);
  }, [breadcrumbs, names, home.pi, edit, fullTile?.id]);
  useEffect(() => {
    if (!fullTile) return;
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !dl) setFull(""); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [fullTile?.id, dl, home.pi]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => breadcrumbs([]), [breadcrumbs]);
  useEffect(() => () => clearTimeout(hold.current?.t), []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(id);
  }, [toast]);
  // Escape leaves the layout editor, unless a menu or dialog takes it first
  useEffect(() => {
    if (!edit) return;
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !pop && !dlg) setEdit(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [edit, pop, dlg]);
  // Tiles rise in one after another when a page opens; a panel just added grows in instead
  useLayoutEffect(() => {
    if (reduced() || !grid.current) return;
    [...grid.current.children].slice(0, 8).forEach((c, i) =>
      c.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: i * 40, easing: EASE, fill: "backwards" }));
  }, [home.pi, t === null]);
  useLayoutEffect(() => {
    if (!fresh.current) return;
    const el = grid.current?.querySelector(`[data-id="${fresh.current}"]`);
    fresh.current = "";
    if (el && !reduced()) {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      el.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: EASE });
    }
  });

  const setPage = (fn: (p: Page) => Page) => setHome((h) => ({ ...h, pages: h.pages.map((p, i) => (i === h.pi ? fn(p) : p)) }));
  const setTiles = (fn: (t: Tile[]) => Tile[]) => setPage((p) => ({ ...p, tiles: fn(p.tiles) }));
  const go = (pi: number) => {
    const s = scroller(root.current);
    scrolls.current[home.pi] = s?.scrollTop ?? 0;
    setHome((h) => ({ ...h, pi }));
    setCross({});
    requestAnimationFrame(() => s && (s.scrollTop = scrolls.current[pi] ?? 0));
  };
  const reorder = (id: string, to: number, skip?: Element) => {
    const before = rects(grid.current!);
    flushSync(() => setTiles((ts) => {
      const vis = ts, target = vis[to];
      const n = ts.filter((x) => x.id !== id), at = target ? n.findIndex((x) => x.id === target.id) : n.length;
      n.splice(at + (target && ts.indexOf(target) > ts.findIndex((x) => x.id === id) ? 1 : 0), 0, ts.find((x) => x.id === id)!);
      return n;
    }));
    flip(grid.current!, before, skip);
  };
  const resize = (id: string, size: string) => setTiles((ts) => ts.map((x) => (x.id === id ? { ...x, size } : x)));
  const add = (id: string, w: number) => {
    const type = PANEL[id].type;
    fresh.current = id;
    setTiles((ts) => [...ts, { id, size: fit(type, w, parse(defaultSize(type))[1]) }]);
    setToast({ text: "Panel added", n: Date.now() });
  };
  const remove = (id: string) => {
    const before = page, pi = home.pi;
    setPage((p) => ({ ...p, tiles: p.tiles.filter((x) => x.id !== id), quiet: p.quiet.filter((q) => q !== id) }));
    setToast({ text: `Removed ‘${PANEL[id].title}’`, undo: () => setHome((h) => ({ ...h, pages: h.pages.map((p, i) => (i === pi ? before : p)) })), n: Date.now() });
  };
  const newPage = () => {
    const n = home.pages.length;
    scrolls.current[home.pi] = scroller(root.current)?.scrollTop ?? 0;
    setHome((h) => ({ pi: n, pages: [...h.pages, { name: `Page ${n + 1}`, tiles: [], quiet: [] }] }));
    setCross({});
    navigate(pageRoute(n));
  };
  const deletePage = () => {
    const pi = Math.min(home.pi, home.pages.length - 2);
    setHome((h) => ({ pi, pages: h.pages.filter((_, i) => i !== h.pi) }));
    navigate(pageRoute(pi), { replace: true });
    setDlg("");
    setToast({ text: `Deleted ‘${page.name}’`, n: Date.now() });
  };
  const cancelHold = () => { clearTimeout(hold.current?.t); hold.current = null; };
  // The dragged panel follows the pointer; its slot moves as the others step aside, so the offset is measured each time
  const place = (dr: Drag, x: number, y: number) => {
    dr.el.style.transform = `translate(${x - dr.x - (dr.el.offsetLeft - dr.lx)}px,${y - dr.y - (dr.el.offsetTop - dr.ly)}px)`;
  };

  function down(e: PointerEvent<HTMLElement>, tile: Tile) {
    const el = e.target as HTMLElement, grip = el.closest(".grip");
    if (e.button || (!grip && el.closest("button, a, input, select, .dt-scroll"))) return;
    if (!edit) {
      if (!editable) return;
      hold.current = { x: e.clientX, y: e.clientY, t: window.setTimeout(() => { hold.current = null; setEdit(true); }, 500) };
      return;
    }
    const box = e.currentTarget;
    drag.current = { mode: grip ? "resize" : "move", id: tile.id, pid: e.pointerId, el: box, x: e.clientX, y: e.clientY, lx: box.offsetLeft, ly: box.offsetTop, w: box.offsetWidth, h: box.offsetHeight, moved: false, start: page.tiles };
    box.setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent) {
    if (hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > 10) cancelHold();
    const dr = drag.current, g = grid.current!;
    if (!dr || e.pointerId !== dr.pid) return;
    if (!dr.moved) {
      if (Math.hypot(e.clientX - dr.x, e.clientY - dr.y) < 6) return;
      dr.moved = true;
      setPop(null);
      dr.el.classList.add(dr.mode === "move" ? "dragging" : "resizing");
      if (dr.mode === "resize") setSizing(dr.id);
    }
    if (dr.mode === "resize") {
      const cs = getComputedStyle(g), gap = parseFloat(cs.columnGap) || 0, row = parseFloat(cs.gridAutoRows);
      const tile = page.tiles.find((x) => x.id === dr.id)!;
      const n = nearest(PANEL[tile.id].type, ((dr.w + e.clientX - dr.x + gap) / (g.clientWidth + gap)) * 12, (dr.h + e.clientY - dr.y + gap) / (row + gap), g.clientWidth);
      if (n !== tile.size) {
        const before = rects(g);
        flushSync(() => resize(dr.id, n));
        flip(g, before, dr.el);
      }
      return;
    }
    place(dr, e.clientX, e.clientY);
    // The app renders in a shadow root, so hit-test from that root, not the document
    const over = (g.getRootNode() as Document).elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-id]");
    // A panel still sliding out of the way is skipped, so it cannot swap straight back
    if (over && over !== dr.el && over.parentNode === g && !over.getAnimations().length) {
      reorder(dr.id, [...g.children].indexOf(over), dr.el);
      place(dr, e.clientX, e.clientY);
    }
  }

  function up(e: PointerEvent) {
    cancelHold();
    const dr = drag.current;
    if (!dr || e.pointerId !== dr.pid) return;
    drag.current = null;
    const held = dr.el.getBoundingClientRect();
    setSizing("");
    dr.el.classList.remove("dragging", "resizing");
    dr.el.style.transform = "";
    if (e.type === "pointercancel") return void (dr.moved && setTiles(() => dr.start));
    // A press on the panel without a drag opens the panel menu
    if (!dr.moved) return setPop({ el: dr.el, id: `size:${dr.id}` });
    if (dr.mode === "move" && !reduced()) {
      const slot = dr.el.getBoundingClientRect();
      dr.el.animate([{ transform: `translate(${held.left - slot.left}px,${held.top - slot.top}px)` }, { transform: "none" }], { duration: 220, easing: EASE });
    }
  }

  // Arrow keys on the grip step through the sizes; Enter or Space opens the menu
  function sizeKey(e: KeyboardEvent, tile: Tile) {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); return setPop({ el: e.currentTarget as HTMLElement, id: `size:${tile.id}` }); }
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], list = sizes(PANEL[tile.id].type);
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const next = list[list.indexOf(tile.size) + d];
    if (next) resize(tile.id, next);
  }

  function moveKey(e: KeyboardEvent, i: number, id: string) {
    const to = { ArrowLeft: i - 1, ArrowUp: i - 1, ArrowRight: i + 1, ArrowDown: i + 1, Home: 0, End: shown.length - 1 }[e.key];
    if (to === undefined || e.target !== e.currentTarget) return;
    e.preventDefault();
    if (to >= 0 && to < shown.length && to !== i) {
      reorder(id, to);
      (e.currentTarget as HTMLElement).focus();
    }
  }


  const ctx = (id: string): Ctx => ({ d, f, range, cross, t: t!, setCross, local: locals[id] ?? {}, setLocal: (v) => setLocals((l) => ({ ...l, [id]: { ...l[id], ...v } })) });
  const openPop = (e: { currentTarget: HTMLElement }, id: string) => setPop(pop?.id === id ? null : { el: e.currentTarget, id });

  const header = (
    <div className="hbar">
      {save === "saving" && <span className="hnote" role="status">Saving…</span>}
      {save === "error" && <><span className="hnote" role="alert">Couldn’t save</span><button type="button" className="btn quiet" onClick={() => flush()}>Retry</button></>}
      {save === "conflict" && <><span className="hnote" role="alert">Changed elsewhere</span><button type="button" className="btn quiet" onClick={() => reload()}>Reload</button></>}
      {edit ? (
        <>
          <button type="button" className="ib" aria-label="Add panel" data-tip="Add panel" onClick={() => setDlg("add")}><Icon name="plus" /></button>
          {me?.admin && <button type="button" className="btn quiet" aria-pressed={page.scope === "global"} data-tip="Everyone can see a published page" onClick={() => setPage((p) => ({ ...p, scope: p.scope === "global" ? "personal" : "global" }))}>{page.scope === "global" ? "Published" : "Publish"}</button>}
          {home.pages.length > 1 && <button type="button" className="ib" aria-label="Delete page" data-tip="Delete page" onClick={() => setDlg("delete")}><Icon name="trash" /></button>}
          <button type="button" className="btn primary" aria-pressed="true" onClick={() => { setEdit(false); setPop(null); }}>Done</button>
        </>
      ) : !editable ? (
        <span className="hnote">View only · {page.owner}</span>
      ) : (
        <button type="button" className="btn quiet" aria-label="Customize" data-tip="Edit layout" onClick={() => setEdit(true)}><Icon name="pencil" /><span className="b-t">Customize</span></button>
      )}
    </div>
  );

  const sizeTile = pop?.id.startsWith("size:") ? page.tiles.find((x) => x.id === pop.id.slice(5)) : undefined;
  // Pointing at or arrowing to a size outlines where the panel would end up (top-left stays put); the panel itself is cut out of the outline
  const preview = (opt: HTMLElement | null) => {
    const gh = ghost.current!, g = grid.current, tile = sizeTile && g?.querySelector<HTMLElement>(`[data-id="${sizeTile.id}"]`);
    if (!opt || !g || !tile || (opt as HTMLButtonElement).disabled || opt.getAttribute("aria-checked") === "true") return void (gh.dataset.on = "false");
    const [cols, rows] = parse(opt.dataset.size!), cs = getComputedStyle(g), gap = parseFloat(cs.columnGap) || 0, row = parseFloat(cs.gridAutoRows);
    const r = tile.getBoundingClientRect(), gr = g.getBoundingClientRect(), w = ((g.clientWidth + gap) / 12) * span(cols, g.clientWidth) - gap, h = rows * row + (rows - 1) * gap;
    const gl = Math.max(gr.left, Math.min(r.left, gr.right - w)), e = w <= r.width && h <= r.height ? 1 : 0;
    const x0 = Math.max(e, r.left - gl), y0 = e, x1 = Math.min(w - e, r.right - gl), y1 = Math.min(h - e, r.height);
    Object.assign(gh.style, { left: `${gl}px`, top: `${r.top}px`, width: `${w}px`, height: `${h}px`, clipPath: x1 > x0 && y1 > y0 ? `path(evenodd, "M0 0H${w}V${h}H0Z M${x0} ${y0}H${x1}V${y1}H${x0}Z")` : "none" });
    gh.dataset.on = "true";
  };
  useEffect(() => { if (!sizeTile && ghost.current) ghost.current.dataset.on = "false"; }, [sizeTile]);
  const exportId = pop?.id.startsWith("export:") ? pop.id.slice(7) : "";

  return (
    <div ref={root} className="home" data-edit={edit}>
      <Tips roots={[root, context.header]} />
      {context.header ? createPortal(header, context.header) : <div className="hstand">{header}</div>}
      <FilterCard
        d={d} f={f} setF={setF} range={range} setRange={setRange} cross={cross} setCross={setCross}
      />
      <p id="move-hint" className="sr">Arrow keys move the focused panel. On the size grip, arrow keys change the size and Enter opens the menu.</p>
      {page.tiles.length === 0 ? (
        <div className="empty">
          <Icon name="layers" className="empty-i" />
          <p>Your workspace is empty. Add a widget to start.</p>
          {editable && <button type="button" className="btn primary" onClick={() => { setEdit(true); setDlg("add"); }}><Icon name="plus" />Add panel</button>}
        </div>
      ) : shown.length === 0 ? (
        <div className="empty"><p>Every panel on this page is hidden.</p><p className="muted">Use the panel count under the filters to show them again.</p></div>
      ) : null}
      <div className="grid" ref={grid} style={fullTile ? { display: "none" } : undefined} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={cancelHold}>
        {t && shown.map((tile, i) => {
          const def = PANEL[tile.id], [w, h] = parse(tile.size);
          return (
            <section
              key={tile.id} className="dtile" data-id={tile.id} data-type={def.type} data-w={w} data-h={h}
              aria-label={edit ? `${def.title}, ${i + 1} of ${shown.length}` : def.title} aria-describedby={edit ? "move-hint" : undefined}
              tabIndex={edit ? 0 : undefined} onPointerDown={(e) => down(e, tile)} onKeyDown={edit ? (e) => moveKey(e, i, tile.id) : undefined}
              onContextMenu={(e) => (edit || hold.current) && e.preventDefault()}
            >
              <TileBody
                id={tile.id} ctx={ctx(tile.id)} edit={edit} table={tables.includes(tile.id)} chart={charts}
                onTable={() => setTables((x) => (x.includes(tile.id) ? x.filter((y) => y !== tile.id) : [...x, tile.id]))}
                onExport={(e) => openPop(e, `export:${tile.id}`)} exportOpen={exportId === tile.id} onFull={() => setFull(tile.id)}
              />
              {edit && <p className="dtile-cat">{def.cat}</p>}
              {edit && (
                <>
                  <span
                    className="grip" role="slider" tabIndex={0} aria-label={`Size of ${def.title}`} aria-haspopup="menu"
                    aria-valuemin={1} aria-valuemax={sizes(def.type).length} aria-valuenow={sizes(def.type).indexOf(tile.size) + 1} aria-valuetext={sizeName(tile.size)}
                    data-tip="Drag to resize, click for sizes" onKeyDown={(e) => sizeKey(e, tile)}
                  />
                  {sizing === tile.id && <span className="sizetag">{sizeName(tile.size)}</span>}
                </>
              )}
            </section>
          );
        })}
      </div>

      <div ref={ghost} className="dw-ghost" aria-hidden="true" />
      {sizeTile && pop && (
        <Pop at={pop.el} onClose={() => setPop(null)} onPreview={preview} label="Widget options" className="sizes">
          {(["w", "h"] as const).map((k) => {
            const [w, h] = parse(sizeTile.size), l = limits(PANEL[sizeTile.id].type), names = k === "w" ? WIDTHS : HEIGHTS;
            return (
              <div key={k} className="dw-sub">
                <button type="button" className="mi dw-subbtn" role="menuitem" aria-haspopup="menu"><span>{k === "w" ? "Width" : "Height"}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 8l4 4-4 4" /></svg></button>
                <div className="dw-fly" role="menu" aria-label={k === "w" ? "Width" : "Height"}>
                  {Object.entries(names).map(([v, name]) => {
                    const n = +v, on = (k === "w" ? w : h) === n, ok = (k === "w" ? l.w : l.h).includes(n), to = k === "w" ? fit(PANEL[sizeTile.id].type, n, h) : fit(PANEL[sizeTile.id].type, w, n);
                    return <button key={v} type="button" className="mi dw-it" role="menuitemradio" aria-checked={on} disabled={!ok} data-size={to} onClick={() => { resize(sizeTile.id, to); setPop(null); }}>{name}</button>;
                  })}
                </div>
              </div>
            );
          })}
          <button type="button" className="mi mi-danger" role="menuitem" onClick={() => { setPop(null); remove(sizeTile.id); }}>Remove panel</button>
        </Pop>
      )}
      {exportId && pop && (
        <Pop at={pop.el} onClose={() => setPop(null)} label="Export" className="dl">
          <button type="button" className="mi" role="menuitem" onClick={() => { const b = build(exportId, ctx(exportId)); if (b.table) downloadXlsx(PANEL[exportId].title, b.table); setPop(null); }}><Icon name="sheet" />Excel</button>
          {(charts.current[exportId] || tables.includes(exportId)) && <button type="button" className="mi" role="menuitem" onClick={() => { const b = build(exportId, ctx(exportId)); if (tables.includes(exportId) && b.table) downloadTablePng(PANEL[exportId].title, b.table, t!); else downloadPng(PANEL[exportId].title, charts.current[exportId]!, t!.main); setPop(null); }}><Icon name="picture" />PNG</button>}
        </Pop>
      )}

      {dlg === "add" && (
        <Dialog label="Add panel" onClose={() => setDlg("")} className="pick wide">
          <div className="pick-b">
            {(() => {
              const on = new Set(page.tiles.map((x) => x.id)), left = PANELS.filter((p) => !on.has(p.id));
              if (!left.length) return <p className="empty-s">Every panel is already on your workspace.</p>;
              return CATEGORIES.map((c) => {
                const ps = left.filter((p) => p.cat === c);
                return ps.length ? (
                  <section key={c}>
                    <h3 className="sec-h">{c}</h3>
                    <ul className="ap-list">
                      {ps.map((p) => (
                        <li key={p.id} className="ap-row">
                          <span className="ap-shape"><Mini type={p.type} /></span>
                          <span className="ap-t"><b>{p.title}</b><small>{TYPE[p.type]} · {p.note}</small></span>
                          <span className="dw-row" role="group" aria-label={`Add ${p.title} at width`}>
                            {limits(p.type).w.map((w) => <button key={w} type="button" className="dw-opt" aria-label={`Add ${p.title}, ${WIDTHS[w]} width`} onClick={() => add(p.id, w)}>{WIDTHS[w]}</button>)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null;
              });
            })()}
          </div>
        </Dialog>
      )}
      {dlg === "delete" && (
        <Dialog label={`Delete ‘${page.name}’?`} onClose={() => setDlg("")}>
          <div className="dlg-c">
            <p className="dlg-b">This page and its {page.tiles.length} {page.tiles.length === 1 ? "panel is" : "panels are"} removed. This can’t be undone.</p>
            <div className="dlg-a">
              <button type="button" className="btn" autoFocus onClick={() => setDlg("")}>Keep page</button>
              <button type="button" className="btn danger" onClick={deletePage}>Delete page</button>
            </div>
          </div>
        </Dialog>
      )}
      {fullTile && t && (
        <section className="fv" aria-label={PANEL[fullTile.id].title}>
          <header className="fv-h">
            <h2 className="dlg-t">{PANEL[fullTile.id].title}</h2>
            <div className="fv-a">
            {PANEL[fullTile.id].type !== "number" && build(fullTile.id, ctx(fullTile.id)).table && (() => { const on = tables.includes(fullTile.id); return <button type="button" className="ib" aria-pressed={on} aria-label={on ? "Show chart" : "Show as table"} data-tip={on ? "Show chart" : "Show as table"} onClick={() => setTables((x) => (on ? x.filter((y) => y !== fullTile.id) : [...x, fullTile.id]))}><Icon name="table" /></button>; })()}
            <button type="button" className="ib" aria-label="Download" data-tip="Download" aria-haspopup="menu" onClick={(e) => setDl(e.currentTarget)}><Icon name="download" /></button>
            {dl && (
              <Pop at={dl} onClose={() => setDl(null)} label="Download" className="dl">
                {(() => { const id = fullTile.id, b = build(id, ctx(id)); return <>
                  {b.table && <button type="button" className="mi" role="menuitem" onClick={() => { downloadXlsx(PANEL[id].title, b.table!); setDl(null); }}><Icon name="sheet" />Excel</button>}
                  {(charts.current[id] || tables.includes(id)) && <button type="button" className="mi" role="menuitem" onClick={() => { if (tables.includes(id) && b.table) downloadTablePng(PANEL[id].title, b.table, t); else downloadPng(PANEL[id].title, charts.current[id]!, t.main); setDl(null); }}><Icon name="picture" />PNG</button>}
                </>; })()}
              </Pop>
            )}
            <button type="button" className="ib" aria-label="Close" data-tip="Close" onClick={() => setFull("")}><Icon name="x" /></button>
            </div>
          </header>
          <div className="dtile big" data-type={PANEL[fullTile.id].type}>
            <TileBody id={fullTile.id} ctx={ctx(fullTile.id)} edit={false} table={tables.includes(fullTile.id)} chart={charts} big
              onTable={() => setTables((x) => (x.includes(fullTile.id) ? x.filter((y) => y !== fullTile.id) : [...x, fullTile.id]))} />
          </div>
        </section>
      )}
      {toast && (
        <div key={toast.n} className="toast" role="status">
          {toast.text}
          {toast.undo && <button type="button" className="toast-undo" onClick={() => { toast.undo!(); setToast(null); }}>Undo</button>}
        </div>
      )}
    </div>
  );
}

type BodyProps = {
  id: string; ctx: Ctx; edit: boolean; table: boolean; chart: RefObject<Record<string, Chart | null>>; big?: boolean;
  onTable: () => void; onExport?: (e: { currentTarget: HTMLElement }) => void; exportOpen?: boolean; onFull?: () => void;
};

// A panel that throws shows its own error and Retry; the rest of the page keeps working
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() {
    return this.state.failed ? (
      <div className="dchart-empty" role="alert">
        <p>Couldn’t load this panel.</p>
        <button type="button" className="btn" onClick={() => this.setState({ failed: false })}>Retry</button>
      </div>
    ) : this.props.children;
  }
}

export function TileBody(p: BodyProps) {
  return <Guard><TileContent {...p} /></Guard>;
}

function TileContent({ id, ctx, edit, table, chart, onTable, onExport, exportOpen, onFull, big }: BodyProps) {
  const def = PANEL[id];
  const b: Built = useMemo(() => build(id, ctx), [id, ctx.d, ctx.f, ctx.range, ctx.cross, ctx.t, ctx.local]); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = useRef<Chart | null>(null);
  useEffect(() => { if (!big) chart.current[id] = ref.current; return () => { if (!big) chart.current[id] = null; }; });
  const isNum = def.type === "number", showTable = table && !!b.table && !isNum;
  let body: ReactNode;
  if (b.empty) body = <p className="dchart-empty">No data for these filters</p>;
  else if (isNum) body = <NumberBody n={b.number!} />;
  else if (showTable) body = <div className="dtv"><TableView table={b.table!} caption={def.title} /></div>;
  else if (b.list) body = b.list;
  else if (def.type === "donut" || def.type === "pie") body = (
    <div className="dchart-donut"><EChart option={b.option!} label={b.label} onClick={b.onClick} chart={ref} />{b.legend && <Legend items={b.legend} vertical />}</div>
  );
  else body = <><EChart option={b.option!} label={b.label} onClick={b.onClick} chart={ref} />{b.legend && b.legend.length > 1 && <Legend items={b.legend} />}</>;
  return (
    <>
      <div className="dtile-h">
        <div className="dtile-tt"><h3>{def.title}</h3><p>{def.note}</p></div>
        {!edit && (
          <div className="dtile-acts">
            {!isNum && b.table && <button type="button" className="ib" aria-pressed={table} aria-label={table ? "Show chart" : "Show as table"} data-tip={table ? "Show chart" : "Show as table"} onClick={onTable}><Icon name="table" /></button>}
            {onExport && b.table && <button type="button" className="ib" aria-haspopup="menu" aria-expanded={!!exportOpen} aria-label="Export" data-tip="Export" onClick={onExport}><Icon name="download" /></button>}
            {onFull && !isNum && <button type="button" className="ib" aria-label={`Open ${def.title} full screen`} data-tip="Full screen" onClick={onFull}><Icon name="expand" /></button>}
          </div>
        )}
      </div>
      <div className="dchart">
        {!b.empty && !showTable && (b.controls || b.summary) && <div className="dchart-top">{b.controls}{b.summary}</div>}
        {body}
      </div>
    </>
  );
}

// Counts up to a new value; reduced motion, or a value that did not change, shows it at once
function useCount(v: number) {
  const [x, setX] = useState(v), from = useRef(v);
  useEffect(() => {
    const a = from.current;
    from.current = v;
    if (a === v || reduced()) return setX(v);
    let raf = 0;
    const t0 = performance.now(), step = (now: number) => {
      const k = Math.min(1, (now - t0) / 500), e = 1 - (1 - k) ** 3;
      setX(a + (v - a) * e);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return x;
}

function NumberBody({ n }: { n: NumberSpec }) {
  const x = useCount(n.value);
  const ch = n.prev == null ? null : n.prev === 0 ? (n.value === 0 ? 0 : null) : (n.value - n.prev) / n.prev;
  const tone = ch == null || ch === 0 || n.tone === 0 ? "" : (ch > 0) === (n.tone > 0) ? "good" : "bad";
  const delta = ch == null ? null : ch === 0 ? <>No change<span> vs {n.prevMonth}</span></> : <>{ch > 0 ? "↑" : "↓"} {Math.abs(ch * 100).toFixed(1)}%<span> vs {n.prevMonth}</span></>;
  const inner = (
    <>
      <p className="dnum-v" title={n.full(n.value)}>{n.fmt(Math.round(x))}</p>
      <p className={`dnum-d ${tone}`}>{delta ?? <span>{n.month}</span>}</p>
    </>
  );
  const label = `${n.full(n.value)} in ${n.month}`;
  return n.toggle
    ? <button type="button" className="dnum" aria-pressed={!!n.pressed} aria-label={`${label}. Filter to these lines`} data-tip={n.pressed ? "Clear crossfilter" : "Filter to these lines"} onClick={n.toggle}>{inner}</button>
    : <div className="dnum" aria-label={label} role="group">{inner}</div>;
}

// A menu in the top layer, so tiles and amh's header cannot clip it; it opens under its trigger and keeps inside the window
function Pop({ at, onClose, onPreview, label, className, children }: { at: HTMLElement; onClose: () => void; onPreview?: (opt: HTMLElement | null) => void; label: string; className?: string; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null), close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const p = el.current!;
    p.showPopover?.();
    const r = at.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
    // The panel menu sits centred on its handle, above it when there is room; the others hang under their button, right-aligned
    const menu = className === "sizes", left = Math.max(8, Math.min(menu ? r.left + r.width / 2 - w / 2 : r.right - w, innerWidth - w - 8));
    const below = menu ? r.top - h - 4 < 8 : r.bottom + 4 + h < innerHeight - 8;
    p.style.left = `${left}px`;
    p.style.top = `${below ? r.bottom + 4 : Math.max(8, r.top - h - 4)}px`;
    p.style.transformOrigin = menu ? `center ${below ? "top" : "bottom"}` : `${r.left + r.width / 2 - left}px ${below ? "0" : "100%"}`;
    p.classList.toggle("fl", p.getBoundingClientRect().right + 136 > innerWidth); // the lists open to the left when there's no room on the right
    p.querySelector<HTMLElement>("[role^=menuitem]:not(:disabled)")?.focus({ preventScroll: true });
    const roots = new Set([at.getRootNode(), p.getRootNode(), at.ownerDocument]); // the document too, so a click on the host shell (header, sidebar) also closes it
    const down = (e: Event) => { const n = e.composedPath(); if (!n.includes(p) && !n.includes(at)) close.current(); };
    roots.forEach((r) => r.addEventListener("pointerdown", down));
    addEventListener("resize", close.current);
    return () => { roots.forEach((r) => r.removeEventListener("pointerdown", down)); removeEventListener("resize", close.current); };
  }, [at]);
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); at.focus(); return; }
    const sub = (e.target as Element).closest(".dw-sub");
    const items = [...el.current!.querySelectorAll<HTMLElement>(sub && (e.target as Element).closest(".dw-fly") ? ".dw-fly [role^=menuitem]:not(:disabled)" : ":scope > [role^=menuitem], :scope > .dw-sub > [role^=menuitem]")]
      .filter((x) => !sub || !(e.target as Element).closest(".dw-fly") || x.closest(".dw-sub") === sub);
    const i = items.indexOf(e.target as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus(); }
    else if ((e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") && (e.target as Element).classList.contains("dw-subbtn")) {
      e.preventDefault();
      sub?.querySelector<HTMLElement>(".dw-it[aria-checked=true]:not(:disabled), .dw-it:not(:disabled)")?.focus();
    } else if (e.key === "ArrowLeft" && (e.target as Element).closest(".dw-fly")) { e.preventDefault(); sub?.querySelector<HTMLElement>(".dw-subbtn")?.focus(); }
    else if (e.key === "Tab") onClose();
  };
  const focused = () => el.current!.querySelector<HTMLElement>(".dw-it:focus");
  const hit = (e: { target: EventTarget }) => (e.target as Element).closest<HTMLElement>(".dw-it");
  const subClick = (e: { target: EventTarget }) => { // a tap on Width or Height has no hover, so it opens the list by focusing in it
    const sub = (e.target as Element).closest(".dw-subbtn")?.parentElement;
    sub?.querySelector<HTMLElement>(".dw-it[aria-checked=true]:not(:disabled), .dw-it:not(:disabled)")?.focus();
  };
  return (
    <div ref={el} popover="manual" className={`pop ${className ?? ""}`} role="menu" aria-label={label} onKeyDown={key} onClick={subClick}
      onMouseOver={(e) => onPreview?.(hit(e))} onMouseLeave={() => onPreview?.(focused())} onFocus={(e) => onPreview?.(hit(e))}>{children}</div>
  );
}

function Dialog({ label, onClose, className, actions, children }: { label: string; onClose: () => void; className?: string; actions?: ReactNode; children: ReactNode }) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = el.current!, back = (d.getRootNode() as Document).activeElement as HTMLElement | null;
    d.showModal();
    return () => back?.focus?.();
  }, []);
  return (
    <dialog ref={el} className={`dlg ${className ?? ""}`} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pick-h">
        <h2 className="dlg-t">{label}</h2>
        <div className="pick-a">{actions}<button type="button" className="ib" aria-label="Close" onClick={onClose}><Icon name="x" /></button></div>
      </div>
      {children}
    </dialog>
  );
}

// One tooltip for every [data-tip] in the app and the header; once one has shown, the next opens at once
function Tips({ roots }: { roots: (RefObject<HTMLElement | null> | ShadowRoot | null)[] }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tip = el.current!;
    let timer = 0, last = 0, on: Element | null = null;
    const hide = () => { clearTimeout(timer); if (on) last = performance.now(); on = null; tip.dataset.open = "false"; };
    const show = (t: Element) => {
      on = t;
      tip.textContent = t.getAttribute("data-tip");
      tip.showPopover?.();
      const r = t.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, above = r.bottom + 6 + h > innerHeight - 8;
      tip.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8))}px`;
      tip.style.top = `${above ? r.top - h - 6 : r.bottom + 6}px`;
      tip.dataset.instant = String(performance.now() - last < 400);
      tip.dataset.open = "true";
    };
    const over = (e: Event) => {
      const t = (e.composedPath()[0] as Element)?.closest?.("[data-tip]");
      if (t === on) return;
      hide();
      if (!t || t.matches("[aria-expanded=true]")) return;
      if (e.type === "focusin" && !t.matches(":focus-visible")) return;
      const quick = performance.now() - last < 400;
      timer = window.setTimeout(() => show(t), quick ? 0 : 500);
    };
    const targets = roots.map((r) => (r && "current" in r ? r.current : r)).filter(Boolean) as (HTMLElement | ShadowRoot)[];
    const evs = ["pointerover", "focusin"] as const, offs = ["pointerdown", "focusout", "pointerleave"] as const;
    targets.forEach((x) => { evs.forEach((n) => x.addEventListener(n, over)); offs.forEach((n) => x.addEventListener(n, hide)); });
    addEventListener("scroll", hide, true);
    return () => { hide(); targets.forEach((x) => { evs.forEach((n) => x.removeEventListener(n, over)); offs.forEach((n) => x.removeEventListener(n, hide)); }); removeEventListener("scroll", hide, true); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={el} className="dtip" popover="manual" aria-hidden="true" data-open="false" />;
}

// A small drawing of each panel type for the add panel list
function Mini({ type }: { type: ChartType }) {
  const g: Record<ChartType, ReactNode> = {
    number: <><rect x="9" y="15" width="14" height="5" rx="1.5" className="m1" /><rect x="9" y="23" width="9" height="2.5" rx="1" className="m0" /></>,
    donut: <circle cx="20" cy="20" r="8" fill="none" strokeWidth="5" className="ms" strokeDasharray="30 50" />,
    pie: <path d="M20 20V11a9 9 0 1 1-8.5 6z" className="m1" />,
    line: <path d="M9 27l6-6 5 3 9-10" fill="none" strokeWidth="2" className="ms" />,
    area: <path d="M9 29V24l6-5 5 3 9-9v16z" className="m1" />,
    bar: <><rect x="10" y="20" width="4" height="9" rx="1" className="m1" /><rect x="18" y="14" width="4" height="15" rx="1" className="m1" /><rect x="26" y="17" width="4" height="12" rx="1" className="m1" /></>,
    hbar: <><rect x="10" y="12" width="18" height="4" rx="1" className="m1" /><rect x="10" y="18" width="13" height="4" rx="1" className="m1" /><rect x="10" y="24" width="8" height="4" rx="1" className="m1" /></>,
    list: <><rect x="9" y="12" width="22" height="3" rx="1" className="m1" /><rect x="9" y="18.5" width="16" height="3" rx="1" className="m1" /><rect x="9" y="25" width="19" height="3" rx="1" className="m1" /></>,
  };
  return <svg viewBox="0 0 40 40" aria-hidden="true" className="mini">{g[type]}</svg>;
}

export type { Tokens };
