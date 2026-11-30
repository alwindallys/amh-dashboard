import { useEffect, useRef, useState, type ReactNode } from "react";
import { I } from "./icons";
import { BRANCHES, PRODUCTS, REGIONS } from "./StockTable";
import type { Sel } from "./sel";

// Customers (id, name) are from the amhinsight customer master, companies and hospitals only
const CUSTOMERS = [["BJM-JKT-001", "PT. SENTRA ASIA GEMILANG - JAKARTA"], ["SBY-493", "RS ISLAM NYAI AGENG PINATIH GRESIK"], ["MDN-233", "RS. COLUMBIA ASIA - AKSARA"], ["SBY-479", "PT. AZKEN INDONESIA"], ["BLP-081", "PT. ANDIKA JAYA MEDIKA"], ["BLP-MLG-001", "PT. SENTRA ASIA GEMILANG - MALANG"]];

// The real app's filter set: key, label, options. shortcut: sample options (the branches, regions and products are the Stock panel's own, so a pick matches its rows); only the Stock panel reacts to the picks (Customer has no link to stock rows), the rest wait for an API.
type Filter = { key: string; label: string; noun: string; options: string[]; combo?: ReactNode };
const F = (key: string, label: string, options: string[], noun = label.toLowerCase(), combo?: ReactNode): Filter => ({ key, label, noun, options, combo });
export const FILTERS: Record<string, Filter> = Object.fromEntries([
  F("br", "Branch", BRANCHES, "branches", I.building),
  F("rg", "Region", [...new Set(Object.values(REGIONS))], "regions", I.globe),
  F("cu", "Customer", CUSTOMERS.map((c) => c[1]), "customers", I.user),
  F("pr", "Products", PRODUCTS.map((p) => p[1]), "products", I.box),
].map((f) => [f.key, f]));
// Pinned to the toolbar, in order; the last one sits beside the pin button
const PINS = ["pr", "cu", "rg", "br"];
export type { Sel };

// Customers and products have an id under the name, so the list can be searched by either
const detail = (k: string, i: number) => (k === "cu" ? CUSTOMERS[i][0] : k === "pr" ? PRODUCTS[i][0] : "");

// The real app's type-to-search multi-select: customers and products have too many options for a plain menu
function Combo({ f, picked, toggle, clear }: { f: Filter; picked: string[]; toggle: (v: string) => void; clear: () => void }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), [act, setAct] = useState(0);
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  const needle = q.trim().toLowerCase();
  const all = f.options.map((v, i) => ({ v, d: detail(f.key, i) })).filter((o) => !needle || `${o.v} ${o.d}`.toLowerCase().includes(needle));
  const rows = [...all.filter((o) => picked.includes(o.v)), ...all.filter((o) => !picked.includes(o.v))];
  const close = () => { setOpen(false); setQ(""); };
  // Braces: newer browsers return a Promise from scrollIntoView, and an effect must return a function or nothing
  useEffect(() => { list.current?.querySelector("[data-act]")?.scrollIntoView({ block: "nearest" }); }, [act, open, q]);
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setAct(Math.max(0, Math.min(rows.length - 1, act + (e.key === "ArrowDown" ? 1 : -1)))); }
    else if (e.key === "Enter" && open && rows[act]) { e.preventDefault(); toggle(rows[act].v); }
    else if (e.key === "Escape" && open) { e.stopPropagation(); close(); }
    else if (e.key === "Tab") close();
  };
  const ph = picked.length === 0 ? f.label : picked.length === 1 ? picked[0] : `${picked.length} ${f.noun} selected`;
  return (
    <div className={`cb${open ? " open" : ""}`} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}>
      <label className="field">
        {f.combo}
        <input ref={input} className={picked.length ? "on" : undefined} role="combobox" aria-expanded={open} aria-autocomplete="list" aria-label={f.label} autoComplete="off" spellCheck={false}
          placeholder={ph} value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); setAct(0); }} onKeyDown={key} />
        <span className="r">
          <span className="c">{picked.length ? `${picked.length}/${f.options.length}` : ""}</span>
          <button type="button" className="x" aria-label={`Clear ${f.noun}`} hidden={!(picked.length || q)} onClick={() => { clear(); setQ(""); input.current?.focus(); }}>{I.x14}</button>
          <span className="chev">{I.down}</span>
        </span>
      </label>
      {open && (
        // pointerdown must not move focus off the input, or the list would close before the click lands
        <div ref={list} className="ml" role="listbox" aria-multiselectable="true" onPointerDown={(e) => e.preventDefault()}>
          {rows.length ? rows.map((o, i) => (
            <div key={o.v} className="co" role="option" aria-selected={picked.includes(o.v)} data-act={i === act ? "" : undefined} onPointerMove={() => i !== act && setAct(i)} onClick={() => toggle(o.v)}>
              <span className="t">{picked.includes(o.v) ? I.tick : null}</span>
              <span><b>{o.v}</b>{o.d && <small>{o.d}</small>}</span>
            </div>
          )) : <p className="empty">No matching {f.noun}</p>}
        </div>
      )}
    </div>
  );
}

export function FilterBar({ sel, setSel, pinned, setPinned }: { sel: Sel; setSel: (s: Sel) => void; pinned: boolean; setPinned: (p: boolean) => void }) {
  // Every filter is a type-to-search dropdown, short lists included
  const one = (k: string) => {
    const f = FILTERS[k], picked = sel[k] ?? [];
    const toggle = (v: string) => setSel({ ...sel, [k]: picked.includes(v) ? picked.filter((x) => x !== v) : [...picked, v] });
    return <Combo key={k} f={f} picked={picked} toggle={toggle} clear={() => setSel({ ...sel, [k]: [] })} />;
  };
  return (
    <div className="toolbar">
      {PINS.slice(0, -1).map(one)}
      <div className="tail">
        {PINS.slice(-1).map(one)}
        <span className="end">
          <button type="button" id="fpin" className="fpf" aria-label="Pin filter bar" aria-pressed={pinned} title={`${pinned ? "Unpin" : "Pin"} filter bar`} onClick={() => setPinned(!pinned)}>{I.pin}</button>
        </span>
      </div>
    </div>
  );
}
