import { useEffect, useState } from "react";
import { inside, Link, useDash } from "./dash";
import { I } from "./icons";
import { HEIGHTS, HL, heights, isTemplate, WN, WIDTHS, widths, tile } from "./pages";
import { CATEGORIES, LIBRARY, PANEL } from "./panels";
import { Thumb } from "./Thumb";

const CATS = ["All", ...CATEGORIES];

export function Library() {
  const { ctx, target, addTile } = useDash();
  const [cat, setCat] = useState("All"), [q, setQ] = useState(""), [added, setAdded] = useState<string[]>([]);
  const needle = q.toLowerCase();
  const list = LIBRARY.filter((x) => (cat === "All" || x.cat === cat) && x.t.toLowerCase().includes(needle));
  const count = (c: string) => (c === "All" ? LIBRARY.length : LIBRARY.filter((x) => x.cat === c).length);
  const open = (id: string) => ctx.navigate(`/library/${id}`);
  return (
    <>
      <div id="toolbar">
        <div className="toolbar">
          <label className="search">{I.search}<input id="q" type="search" placeholder="Search panels" aria-label="Search panels" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <span className="count" id="count">{list.length} {list.length === 1 ? "panel" : "panels"}</span>
        </div>
      </div>
      <div id="view">
        <div className="layout">
          <aside className="cats">
            <h2>Categories</h2>
            <div id="cats">
              {CATS.map((c) => (
                <button key={c} type="button" data-c={c} aria-current={c === cat} onClick={() => setCat(c)}>
                  <span>{c}</span><span className="n">{count(c)}</span>
                </button>
              ))}
            </div>
          </aside>
          <main className="grid" id="grid">
            {list.map((x) => {
              const done = added.includes(x.id);
              return (
                <article key={x.id} className="card" tabIndex={0} onClick={() => open(x.id)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) open(x.id); }}>
                  <div className="preview"><Thumb id={x.id} /></div>
                  <div className="caption">
                    <button type="button" className="add" disabled={done} aria-label={done ? "Added" : `Add ${x.t} to ${target?.name ?? "a new page"}`}
                      onClick={(e) => { e.stopPropagation(); addTile(x.id); setAdded((a) => [...a, x.id]); }}>{done ? I.tick : I.plus}</button>
                    <div className="title">{x.t}</div>                  </div>
                </article>
              );
            })}
            {!list.length && <p className="desc" style={{ padding: 24 }}>No panels match. Try a different word.</p>}
          </main>
        </div>
      </div>
    </>
  );
}

// One panel at the size it would have on a page, with the choice of where to add it
export function Detail({ id }: { id: string }) {
  const { pages, addTile, full } = useDash();
  const d = PANEL[id], ok = widths(id), hs = heights(id);
  const [w, setW] = useState(ok[0]), [h, setH] = useState(tile(id, ok[0]).h), [menu, setMenu] = useState(false), [done, setDone] = useState(false);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (!inside(e, ".fwrap")) setMenu(false); };
    document.addEventListener("click", away);
    return () => document.removeEventListener("click", away);
  }, []);
  const on = pages.filter((p) => p.tiles.some((t) => t.id === id));
  const add = (page: string) => { addTile(id, { page, w, h }); setMenu(false); setDone(true); };
  return (
    <>
      <div id="toolbar">
        <div className="toolbar dbar">
          <span className="lbl">Width</span>
          <div className="seg" role="group" aria-label="Width">
            {WIDTHS.map((z) => ok.includes(z)
              ? <button key={z} type="button" aria-pressed={z === w} onClick={() => { setW(z); setDone(false); }}>{WN[z]}</button>
              : <button key={z} type="button" className="lock" aria-disabled="true" title="Not available for this panel">{WN[z]}</button>)}
          </div>
          <span className="lbl">Height</span>
          <div className="seg" role="group" aria-label="Height">
            {HEIGHTS.map((z) => hs.includes(z)
              ? <button key={z} type="button" aria-pressed={z === h} title="150px per row" onClick={() => { setH(z); setDone(false); }}>{HL(z)}</button>
              : <button key={z} type="button" className="lock" aria-disabled="true" title="Not available for this panel">{HL(z)}</button>)}
          </div>
          <span className="end fwrap">
            <span className="seg add"><button type="button" id="dadd" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{done ? <>{I.tick}Added</> : "Add"}</button></span>
            {menu && (
              <div className="pop" role="menu">
                <div className="pop-h">Add to</div>
                {pages.filter((p) => !isTemplate(p)).map((p) => (
                  <button key={p.id} type="button" role="menuitem" onClick={() => add(p.id)}><span className="tick">{on.includes(p) ? I.tick : null}</span>{p.name}</button>
                ))}
                <hr />
                {full
                  ? <div className="pop-h">Page limit reached</div>
                  : <button type="button" role="menuitem" onClick={() => add("new")}><span className="tick">{I.plus}</span>New page</button>}
              </div>
            )}
          </span>
        </div>
      </div>
      <div id="view">
        <div className="dtl">
          <div className="stage"><div className="page"><article className={`tile w${w} h-${h}`}>{d.render()}</article></div></div>
          <section className="meta">
            <dl>
              <dt>Category</dt><dd>{d.cat}</dd>
              <dt>Used on</dt><dd>{on.length ? on.map((p, i) => <span key={p.id}>{i ? ", " : ""}<Link to={`/${p.id}`}>{p.name}</Link></span>) : "No page yet"}</dd>
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}
