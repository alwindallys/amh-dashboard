import { useEffect, useState } from "react";
import { I } from "./icons";
import { CATEGORIES, LIBRARY } from "./panels";
import { Thumb } from "./Thumb";
import type { Page } from "./pages";

// The add-panel sheet: slides in from the right and leaves the page in place
export function Sheet({ page, add, onClose }: { page: Page; add: (panel: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(""), [cat, setCat] = useState("All"), [out, setOut] = useState(false);
  const close = () => { setOut(true); setTimeout(onClose, 180); };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  });
  const needle = q.trim().toLowerCase();
  const groups = CATEGORIES.filter((g) => cat === "All" || cat === g)
    .map((g) => ({ g, xs: LIBRARY.filter((x) => x.cat === g && x.t.toLowerCase().includes(needle)) }))
    .filter((o) => o.xs.length);
  return (
    <>
      <div className="scrim" id="scrim" style={out ? { opacity: 0 } : undefined} onClick={close} />
      <aside className={`sheet${out ? " out" : ""}`} id="sheet" role="dialog" aria-label="Add panel">
        <header>
          Add a panel
          <button type="button" className="icon-btn" id="sx" aria-label="Close" autoFocus onClick={close}>{I.x}</button>
        </header>
        <div className="sfilter">
          <label className="search">{I.search}<input id="sq" type="search" placeholder="Search panels" aria-label="Search panels" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="seg" id="scat" role="group" aria-label="Category">
            {["All", ...CATEGORIES].map((c) => <button key={c} type="button" data-c={c} aria-pressed={c === cat} onClick={() => setCat(c)}>{c}</button>)}
          </div>
        </div>
        <div className="body" id="sbody">
          {groups.length ? groups.map(({ g, xs }) => (
            <div key={g}>
              <h4>{g}</h4>
              {xs.map((x) => {
                const has = page.tiles.some((t) => t.id === x.id);
                return (
                  <article key={x.id} className="card" onClick={() => !has && add(x.id)}>
                    <div className="preview"><Thumb id={x.id} /></div>
                    <div className="caption"><div className="title">{x.t}</div></div>
                    <button type="button" className="add" aria-label={has ? "Added" : `Add ${x.t}`} disabled={has}>{has ? <>{I.tick}Added</> : "Add"}</button>
                  </article>
                );
              })}
            </div>
          )) : <p className="sempty">No panels match.</p>}
        </div>
      </aside>
    </>
  );
}
