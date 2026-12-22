import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { inside, Link, reduced, useDash } from "./dash";
import { exportPanel, numeric, sortRows, type Sort } from "./export";
import { FilterBar } from "./filters";
import { SelCtx, type Sel } from "./sel";
import { I } from "./icons";
import { ChartCard } from "../library/port/kit";
import { ExportMenu, SizeMenu } from "./Menus";
import { HL, heights, isTemplate, KEY, WN, read, widths, write, type Page, type Tile } from "./pages";
import { PANEL, TBL } from "./panels";
import { Sheet } from "./Sheet";
import { Thumb } from "./Thumb";

const EASE = "cubic-bezier(.23, 1, .32, 1)", GLIDE = "cubic-bezier(.77, 0, .175, 1)";

// One page on the landing: its own pages get a menu to rename and delete
function PageCard({ page }: { page: Page }) {
  const { update, remove } = useDash();
  const own = !isTemplate(page);
  const [menu, setMenu] = useState<"menu" | "delete" | null>(null), [renaming, setRenaming] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => { if (!inside(e, ".pwrap.open")) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null); };
    document.addEventListener("click", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("click", away); document.removeEventListener("keydown", esc); };
  }, [menu]);
  const shot = <div className="pshot">{page.tiles[0] && <Thumb id={page.tiles[0].id} />}</div>;
  const panels = <span className="pc-s">{page.tiles.map((t) => PANEL[t.id].t).join(", ") || "No panels yet"}</span>;
  const skip = useRef(false); // Escape unmounts the field, which may still report a blur
  const commit = (name: string) => { setRenaming(false); if (skip.current) { skip.current = false; return; } const n = name.trim(); if (n && n !== page.name) update(page.id, (p) => ({ ...p, name: n })); };
  return (
    <div className={`pwrap${menu ? " open" : ""}`}>
      {renaming ? (
        <div className="pcard">
          {shot}
          <div className="pcap">
            <input className="pc-t pc-in" aria-label="Page name" autoFocus maxLength={60} defaultValue={page.name} onFocus={(e) => e.currentTarget.select()}
              onBlur={(e) => commit(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") commit(e.currentTarget.value); if (e.key === "Escape") { skip.current = true; setRenaming(false); } }} />
            {panels}
          </div>
        </div>
      ) : (
        <Link className="pcard" to={`/${page.id}`}>{shot}<div className="pcap"><span className="pc-t">{page.name}</span>{panels}</div></Link>
      )}
      {own && !renaming && (
        <>
          <button type="button" className="pmore" aria-label={`Options for ${page.name}`} aria-haspopup="menu" aria-expanded={!!menu} onClick={() => setMenu(menu ? null : "menu")}>{I.more}</button>
          {menu === "menu" && (
            <div className="pop pmenu" role="menu">
              <button type="button" role="menuitem" onClick={() => { setMenu(null); skip.current = false; setRenaming(true); }}>Rename</button>
              <button type="button" role="menuitem" className="danger" onClick={() => setMenu("delete")}>Delete…</button>
            </div>
          )}
          {menu === "delete" && (
            <div className="pop pmenu" role="alertdialog" aria-label={`Delete ${page.name}`}>
              <div className="pop-h">Delete “{page.name}”? This cannot be undone.</div>
              <button type="button" className="danger" autoFocus onClick={() => remove(page.id)}>Delete page</button>
              <button type="button" onClick={() => setMenu(null)}>Cancel</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function Landing() {
  const { ctx, pages, newPage, full } = useDash();
  const hour = new Date().getHours(), name = ctx.authentication.displayName.trim().split(/\s+/)[0];
  const cards = (list: Page[]) => list.map((p) => <PageCard key={p.id} page={p} />);
  return (
    <>
      <div id="toolbar" />
      <div id="view">
        <div className="home">
          <div className="hello">
            <h1>Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}{name && `, ${name}`}</h1>
            <div className="acts">
              <Link className="eb" to="/trace">{I.map}Trace</Link>
              <Link className="eb" to="/library">{I.grid}Browse library</Link>
            </div>
          </div>
          <section aria-labelledby="ready">
            <h2 id="ready">Ready-made pages</h2>
            <div className="pgrid">{cards(pages.filter(isTemplate))}</div>
          </section>
          <section aria-labelledby="own">
            <h2 id="own">Your pages</h2>
            <div className="pgrid">
              {cards(pages.filter((p) => !isTemplate(p)))}
              <button type="button" className="pcard new" disabled={full} title={full ? "Page limit reached" : undefined} onClick={newPage}>{I.plus}New page</button>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

function Table({ id, sort, setSort }: { id: string; sort: Sort; setSort: (s: Sort) => void }) {
  const { cols, rows } = TBL[id]();
  // numbers line up on the right; text columns stay on the left
  const n = (i: number) => numeric(rows, i) ? "n" : undefined;
  // asc, then desc, then back to the given order
  const next = (i: number) => setSort(sort?.col !== i ? { col: i, dir: 1 } : sort.dir === 1 ? { col: i, dir: -1 } : undefined);
  return (
    <div className="tw">
      <table>
        <thead><tr>{cols.map((c, i) => (
          <th key={c} className={n(i)} aria-sort={sort?.col === i ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
            <button type="button" className="sortb" onClick={() => next(i)}>{c}{sort?.col === i && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={sort.dir === 1 ? "m18 15-6-6-6 6" : "m6 9 6 6 6-6"} /></svg>}</button>
          </th>
        ))}</tr></thead>
        <tbody>{sortRows(rows, sort).map((r, j) => <tr key={j}>{r.map((c, i) => <td key={i} className={n(i)}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function TableButton({ on, toggle }: { on: boolean; toggle: () => void }) {
  const label = on ? "Show chart" : "Show as table";
  return <button type="button" data-act="table" aria-pressed={on} aria-label={label} title={label} onClick={toggle}>{I.table}</button>;
}

type Drag = {
  mode: "move" | "resize"; el: HTMLElement; uid: string; pid: number; x: number; y: number; px: number; py: number;
  lx: number; ly: number; w: number; h: number; pw: number; ok: number[]; hs: number[]; moved: boolean; start: Tile[];
};

// Drag a panel to move it, drag its grip to resize: the panel follows the pointer, the others glide aside, release settles it
function Grid({ page, editing, tables, toggleTable, sorts, sortBy, openExport, openSizes, closeSizes, sizesFor, openSheet }: {
  page: Page; editing: boolean; tables: Set<string>; toggleTable: (id: string) => void;
  sorts: Record<string, Sort>; sortBy: (id: string, v: Sort) => void;
  openExport: (key: string, id: string, rect: DOMRect, node: HTMLElement) => void;
  openSizes: (uid: string, rect: DOMRect) => void; closeSizes: () => void; sizesFor: string | undefined; openSheet: () => void;
}) {
  const { ctx, setTiles: set } = useDash();
  const setTiles = (f: (t: Tile[]) => Tile[]) => set(page.id, f);
  const grid = useRef<HTMLDivElement>(null), drag = useRef<Drag | null>(null), swallow = useRef(false), at = useRef(new Map<string, [number, number]>());
  const [live, setLive] = useState<{ uid: string; mode: "move" | "resize" } | null>(null);

  const place = (d: Drag) => { d.el.style.transform = `translate(${d.px - d.x - (d.el.offsetLeft - d.lx)}px,${d.py - d.y - (d.el.offsetTop - d.ly)}px)`; };
  // Other panels glide from where they were to where they are (FLIP); the one under the pointer is skipped
  useLayoutEffect(() => {
    const d = drag.current, next = new Map<string, [number, number]>();
    if (d?.moved && d.mode === "move") place(d);
    for (const c of grid.current?.children ?? []) {
      const el = c as HTMLElement, uid = el.dataset.uid;
      if (!uid) continue;
      const now: [number, number] = [el.offsetLeft, el.offsetTop], was = at.current.get(uid);
      next.set(uid, now);
      if (was && el !== d?.el && !reduced() && (was[0] !== now[0] || was[1] !== now[1])) {
        el.getAnimations().forEach((a) => a.cancel());
        el.animate([{ transform: `translate(${was[0] - now[0]}px,${was[1] - now[1]}px)` }, { transform: "none" }], { duration: 220, easing: GLIDE });
      }
    }
    at.current = next;
  });

  const move = (uid: string, over: string) => setTiles((ts) => {
    const from = ts.findIndex((t) => t.uid === uid), to = ts.findIndex((t) => t.uid === over);
    if (from < 0 || to < 0) return ts;
    const out = [...ts]; out.splice(to, 0, out.splice(from, 1)[0]);
    return out;
  });

  const down = (e: RPointerEvent<HTMLElement>, t: Tile) => {
    const target = e.target as Element, grip = target.closest("[data-grip]");
    if (!editing || e.button || (!grip && target.closest("button, a, input"))) return;
    const el = e.currentTarget;
    drag.current = { mode: grip ? "resize" : "move", el, uid: t.uid, pid: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, lx: el.offsetLeft, ly: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, pw: el.parentElement!.clientWidth, ok: widths(t.id), hs: heights(t.id), moved: false, start: page.tiles };
    try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
  };
  const moveTo = (e: RPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pid) return;
    d.px = e.clientX; d.py = e.clientY;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.moved = true; closeSizes(); setLive({ uid: d.uid, mode: d.mode });
    }
    if (d.mode === "resize") {
      const tw = ((d.w + e.clientX - d.x) / d.pw) * 12, th = (d.h + e.clientY - d.y) / 150;
      const w = d.ok.reduce((a, b) => (Math.abs(b - tw) < Math.abs(a - tw) ? b : a)), h = d.hs.reduce((a, b) => (Math.abs(b - th) < Math.abs(a - th) ? b : a));
      setTiles((ts) => ts.map((t) => (t.uid === d.uid && (t.w !== w || t.h !== h) ? { ...t, w, h } : t)));
      return;
    }
    place(d);
    const root = d.el.getRootNode() as Document | ShadowRoot;
    const over = root.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("#page > .tile");
    // a panel still sliding aside is skipped, so it cannot swap straight back
    if (over && over !== d.el && !over.getAnimations().length) move(d.uid, over.dataset.uid!);
  };
  const up = (e: RPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pid) return;
    drag.current = null;
    const held = d.el.getBoundingClientRect();
    d.el.style.transform = "";
    setLive(null);
    if (!d.moved) return;
    swallow.current = true; setTimeout(() => { swallow.current = false; });
    if (e.type === "pointercancel") return setTiles(() => d.start);
    if (d.mode === "move" && !reduced()) {
      const slot = d.el.getBoundingClientRect();
      d.el.animate([{ transform: `translate(${held.left - slot.left}px,${held.top - slot.top}px)` }, { transform: "none" }], { duration: 220, easing: EASE });
    }
  };
  // Arrow keys move a focused panel; on the grip they step through the widths
  const key = (e: React.KeyboardEvent<HTMLElement>, t: Tile, i: number) => {
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
    if (!editing || !step) return;
    if ((e.target as Element).closest("[data-grip]")) {
      const ok = widths(t.id), w = ok[ok.indexOf(t.w) + step];
      if (w) { e.preventDefault(); setTiles((ts) => ts.map((x) => (x.uid === t.uid ? { ...x, w } : x))); }
      return;
    }
    const over = page.tiles[i + step];
    if (e.target !== e.currentTarget || !over) return;
    e.preventDefault();
    const el = e.currentTarget;
    move(t.uid, over.uid);
    setTimeout(() => el.focus()); // moving the element in the document drops its focus
  };

  if (!page.tiles.length) {
    return (
      <div className="page" id="page">
        <div className="empty">
          <h2>No panels on this page yet</h2><p>Add a panel to start building it.</p>
          <button type="button" className="btn primary" onClick={openSheet}>{I.plus}Add panel</button>
        </div>
      </div>
    );
  }
  return (
    <div ref={grid} className={`page${editing ? " editing-page" : ""}`} id="page" onClickCapture={(e) => { if (swallow.current) { e.stopPropagation(); e.preventDefault(); } }}>
      {page.tiles.map((t, i) => {
        const d = PANEL[t.id], on = tables.has(t.id), grip = live?.uid === t.uid && live.mode === "resize";
        const mode = live?.uid === t.uid ? (live.mode === "move" ? " dragging" : " resizing") : "";
        return (
          <article key={t.uid} data-uid={t.uid} className={`tile w${t.w} h-${t.h}${mode}`} tabIndex={editing ? 0 : undefined}
            onPointerDown={(e) => down(e, t)} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => key(e, t, i)}
            onClick={(e) => editing && openSizes(t.uid, e.currentTarget.querySelector("[data-grip]")!.getBoundingClientRect())}>
            {editing ? (
              <>
                <button type="button" className={`grip${grip ? " live" : ""}`} data-grip aria-haspopup="menu" aria-label={`Size of ${d.t}`} title="Drag to resize, click for sizes" aria-expanded={sizesFor === t.uid}>
                  {grip ? `${WN[t.w]} × ${HL(t.h)}` : I.grip}
                </button>
                <p className="tcat">{d.cat}</p>
              </>
            ) : (
              <div className="tacts">
                {!d.num && !d.grid && <TableButton on={on} toggle={() => toggleTable(t.id)} />}
                {TBL[t.id] && <button type="button" data-act="export" aria-haspopup="menu" aria-label={`Export ${d.t}`} title="Export" onClick={(e) => openExport(t.uid, t.id, e.currentTarget.getBoundingClientRect(), e.currentTarget.closest<HTMLElement>(".tile")!)}>{I.download}</button>}
                {!d.num && <button type="button" data-act="full" aria-label={`Open ${d.t} full screen`} title="Full screen" onClick={() => ctx.navigate(`/${page.id}/${t.id}`)}>{I.expand}</button>}
              </div>
            )}
            {/* the table wears the same card as the panel, so title, spacing and buttons do not jump when it is toggled */}
            {on ? <div className="covpanel"><ChartCard title={d.t}><div className="covtable"><Table id={t.id} sort={sorts[t.id]} setSort={(v) => sortBy(t.id, v)} /></div></ChartCard></div> : d.render()}
          </article>
        );
      })}
    </div>
  );
}

// A page of the person's panels, its filters, edit mode and the full screen view of one panel
export function PageScreen({ page, panel }: { page: Page; panel?: string }) {
  const { ctx, pages, addTile, setTiles, editing, setEditing } = useDash();
  const [sel, setSel] = useState<Sel>({});
  const [sorts, setSorts] = useState<Record<string, Sort>>({}); // table sort per panel, shared by tile, full screen and export
  const sortBy = (id: string, v: Sort) => setSorts((s) => ({ ...s, [id]: v }));
  const [tables, setTables] = useState(() => new Set<string>()); // panels showing their table, shared by the tile and its full screen
  const [sheet, setSheet] = useState(false);
  const [sizes, setSizes] = useState<{ uid: string; rect: DOMRect } | null>(null);
  const [menu, setMenu] = useState<{ key: string; id: string; rect: DOMRect; node: HTMLElement } | null>(null);
  const [pinned, setPinned] = useState(() => read(KEY.bar) !== "0");
  const [hidden, setHidden] = useState(false); // the filter bar scrolled out of sight while unpinned
  const band = useRef<HTMLDivElement>(null);
  const fs = !editing && panel && page.tiles.some((t) => t.id === panel) ? panel : null;
  const mine = pages.find((p) => p.id === page.id) ?? page;

  const room = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    // Full screen is as tall as what is left under the toolbar; the toolbar wraps at narrow widths, so measure rather than guess
    const el = room.current, bar = band.current;
    if (!el || !bar) return;
    const fit = () => { el.style.height = `${Math.max(360, innerHeight - bar.getBoundingClientRect().bottom)}px`; };
    const ro = new ResizeObserver(fit);
    ro.observe(bar); addEventListener("resize", fit); fit();
    return () => { ro.disconnect(); removeEventListener("resize", fit); };
  }, [fs]);

  const pin = (p: boolean) => { setPinned(p); write(KEY.bar, p ? "1" : "0"); };
  useEffect(() => {
    // Capture, so whichever element scrolls (amh's content area or the window) is heard
    const f = () => setHidden((band.current?.getBoundingClientRect().bottom ?? 99) <= 44);
    document.addEventListener("scroll", f, true);
    f();
    return () => document.removeEventListener("scroll", f, true);
  }, [fs, editing]);
  useEffect(() => {
    // Any press outside a menu closes it, even inside its own panel; capture so the map cannot swallow it. The buttons that open the menus stay out so they toggle
    const click = (e: Event) => { if (!inside(e, ".pop, [data-act=export], [data-grip]")) { setSizes(null); setMenu(null); } };
    const away = () => { setSizes(null); setMenu(null); }; // a menu stays where its button was, so scrolling leaves it behind
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || sheet) return; // the sheet closes itself
      if (fs) ctx.navigate(`/${page.id}`); else if (sizes) setSizes(null); else if (menu) setMenu(null); else if (editing) setEditing(false);
    };
    document.addEventListener("pointerdown", click, true); document.addEventListener("scroll", away, true); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", click, true); document.removeEventListener("scroll", away, true); document.removeEventListener("keydown", esc); };
  });

  // The menu sits outside its tile, so the tile would lose hover (and its buttons) the moment the pointer enters the menu; mark it open instead
  useEffect(() => {
    const node = menu?.node;
    node?.setAttribute("data-exporting", "");
    return () => node?.removeAttribute("data-exporting");
  }, [menu]);

  const toggleTable = (id: string) => setTables((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const run = (kind: "png" | "xlsx") => {
    if (!menu) return;
    const { id, node } = menu;
    setMenu(null);
    exportPanel(kind, id, node, sorts[id]).catch(() => alert("The picture could not be made. Try again."));
  };
  const openExport = (key: string, id: string, rect: DOMRect, node: HTMLElement) => setMenu((m) => (m?.key === key ? null : { key, id, rect, node }));
  const openSizes = (uid: string, rect: DOMRect) => setSizes((s) => (s?.uid === uid ? null : { uid, rect }));
  const sized = sizes && mine.tiles.find((t) => t.uid === sizes.uid);

  return (
    <>
      <div id="toolbar" ref={band} className={pinned && !editing && !fs ? "pinned" : undefined}>
        {!editing && <FilterBar sel={sel} setSel={setSel} pinned={pinned} setPinned={pin} />}
      </div>
      {editing && (
        <div className="dock" role="toolbar" aria-label="Editing">
          <span className="etx">Editing</span>
          <button type="button" className="eb" id="addp" onClick={() => setSheet(true)}><span className="slots" aria-hidden="true"><i /><i /><i /></span>Add panel</button>
          <button type="button" className="eb" id="cz" onClick={() => setEditing(false)}>{I.tick}Done</button>
        </div>
      )}
      {!pinned && !editing && hidden && <button type="button" id="fpf" className="fpf fl" aria-label="Pin filter bar" title="Pin filter bar" onClick={() => pin(true)}>{I.pin}</button>}
      <SelCtx.Provider value={sel}><div id="view">
        {fs ? (
          <section className="fs" ref={room} aria-label={PANEL[fs].t}>
            <header>
              <h2>{PANEL[fs].t}</h2>
              <span>
                {TBL[fs] && !PANEL[fs].grid && <TableButton on={tables.has(fs)} toggle={() => toggleTable(fs)} />}
                {TBL[fs] && <button type="button" data-act="export" aria-haspopup="menu" aria-label={`Export ${PANEL[fs].t}`} title="Export" onClick={(e) => openExport("fs", fs, e.currentTarget.getBoundingClientRect(), e.currentTarget.closest<HTMLElement>(".fs")!)}>{I.download}</button>}
                <button type="button" aria-label="Close" title="Close" autoFocus onClick={() => ctx.navigate(`/${page.id}`)}>{I.x}</button>
              </span>
            </header>
            <div className="fsb">{tables.has(fs) && TBL[fs] ? <Table id={fs} sort={sorts[fs]} setSort={(v) => sortBy(fs, v)} /> : PANEL[fs].render()}</div>
          </section>
        ) : (
          <Grid page={mine} editing={editing} tables={tables} toggleTable={toggleTable} sorts={sorts} sortBy={sortBy} openExport={openExport} openSizes={openSizes} closeSizes={() => setSizes(null)} sizesFor={sizes?.uid} openSheet={() => { setEditing(true); setSheet(true); }} />
        )}
      </div></SelCtx.Provider>
      {menu && <ExportMenu rect={menu.rect} onPick={run} />}
      {sized && sizes && (
        <SizeMenu tile={sized} rect={sizes.rect}
          set={(k, v) => { setTiles(mine.id, (ts) => ts.map((t) => (t.uid === sized.uid ? { ...t, [k]: v } : t))); setSizes(null); }}
          remove={() => { setTiles(mine.id, (ts) => ts.filter((t) => t.uid !== sized.uid)); setSizes(null); }} />
      )}
      {sheet && <Sheet page={mine} add={(id) => addTile(id, { page: mine.id })} onClose={() => setSheet(false)} />}
    </>
  );
}
