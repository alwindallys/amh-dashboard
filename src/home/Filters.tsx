import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { FILTERS, GROUPS, MONTHS, TODAY, options, rangeLabel, type Cross, type Data, type FilterDef, type Filters, type Range } from "./data";
import { Icon, type IconName } from "./icons";

const BY = Object.fromEntries(FILTERS.map((f) => [f.k, f])) as Record<string, FilterDef>;
const MAXP = 4, PK = "amh-pinned-filters", SHOWN = 100;
// Pins are a per-person layout choice, kept apart from the picked values so clearing filters never unpins
const loadPins = () => {
  try {
    const v = JSON.parse(localStorage.getItem(PK) ?? "");
    if (Array.isArray(v)) return v.filter((k) => Object.hasOwn(BY, k)).slice(0, MAXP) as string[];
  } catch { /* fall through */ }
  return ["br", "prod"];
};
const savePins = (p: string[]) => { try { localStorage.setItem(PK, JSON.stringify(p)); } catch { /* private mode */ } };

const RISK: Record<string, string> = { ns3: "No sales over 3 months", ns6: "No sales over 6 months", e15: "Expiring within 1.5 years", e1: "Expiring within 1 year" };
export function crossChips(c: Cross): [keyof Cross, string][] {
  const out: [keyof Cross, string][] = [];
  if (c.mv) out.push(["mv", `Movement = ${c.mv}`]);
  if (c.st) out.push(["st", `Stock status = ${c.st}`]);
  if (c.ex) out.push(["ex", `Expiry window = ${c.ex}`]);
  if (c.risk) out.push(["risk", `Risk = ${RISK[c.risk]}`]);
  if (c.month != null) out.push(["month", `Month = ${MONTHS[c.month].full}`]);
  return out;
}

// The scroll box the home sits in: amh's content area, or the page in standalone dev
export function scroller(el: Element | null, always = false) {
  let n: Element | null = el;
  while (n) {
    n = n.parentElement ?? ((n.getRootNode() as ShadowRoot).host || null);
    if (n && /(auto|scroll)/.test(getComputedStyle(n).overflowY) && (always || n.scrollHeight > n.clientHeight)) return n;
  }
  return null;
}

type Props = {
  d: Data; f: Filters; setF: (f: Filters) => void; range: Range; setRange: (r: Range) => void; cross: Cross; setCross: (c: Cross) => void;
};

export default function FilterCard(p: Props) {
  const [pins, setPins] = useState(loadPins);
  const [open, setOpen] = useState(""); // a field key, "date", "pv" (panels) or "mm" (more actions)
  const [more, setMore] = useState(false);
  const [fq, setFq] = useState("");
  // Pinned unless the person unpinned it; the choice is kept in this browser
  const [stuck, setStuckNow] = useState(() => { try { return localStorage.getItem("amh-dashboard:pinbar") !== "0"; } catch { return true; } });
  const setStuck = (on: boolean) => { setStuckNow(on); try { localStorage.setItem("amh-dashboard:pinbar", on ? "1" : "0"); } catch { /* private mode */ } };
  const [hidden, setHidden] = useState(false);
  const [away, setAway] = useState<{ top: number; right: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const opts = useMemo(() => Object.fromEntries(FILTERS.map((x) => [x.k, options(p.d, x.k)])), [p.d]);
  const n = Object.values(p.f).reduce((s, v) => s + v.length, 0);
  const chips = crossChips(p.cross);

  // A click outside the open list or popup closes it; the app lives in a shadow root, so listen there
  useEffect(() => {
    const root = card.current?.getRootNode() as Document | ShadowRoot | undefined;
    if (!root || (!open && !more)) return;
    const down = (e: Event) => {
      const t = e.composedPath()[0] as Element;
      if (!(t instanceof Element)) return;
      if (open && !t.closest(".ctl")) setOpen("");
      if (more && !t.closest(".morewrap")) { setMore(false); setFq(""); }
    };
    root.addEventListener("pointerdown", down);
    return () => root.removeEventListener("pointerdown", down);
  }, [open, more]);

  // The filters drawer sits in the top layer (nothing clips or contains it), over the app's scroll area; focus goes in on open and back to its button on close
  const wasMore = useRef(false);
  useEffect(() => {
    const box = drawer.current;
    box?.showPopover();
    return () => box?.hidePopover();
  }, [hidden]); // hiding the filters unmounts the drawer, so it must enter the top layer again when they return
  useEffect(() => {
    const box = drawer.current;
    if (!box) return;
    const place = () => {
      const r = scroller(card.current, true)?.getBoundingClientRect();
      box.style.setProperty("--dt", `${r?.top ?? 0}px`);
      box.style.setProperty("--db", `${r ? innerHeight - r.bottom : 0}px`);
      box.style.setProperty("--dr", `${r ? innerWidth - r.right : 0}px`);
    };
    if (more) { place(); box.querySelector<HTMLInputElement>(".sf input")?.focus(); }
    else if (wasMore.current) moreBtn.current?.focus();
    wasMore.current = more;
    if (!more) return;
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [more]);

  // The floating pin shows once the card has scrolled out of view, unless it already sticks
  useEffect(() => {
    const el = card.current;
    if (!el || stuck || hidden) return setAway(null);
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) return setAway(null);
      const s = scroller(el)?.getBoundingClientRect(), h = el.getBoundingClientRect();
      setAway({ top: (s?.top ?? 0) + 12, right: innerWidth - h.right });
    });
    io.observe(el);
    return () => io.disconnect();
  }, [stuck, hidden]);

  const key = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || (!open && !more)) return;
    e.stopPropagation();
    if (open) setOpen("");
    else { setMore(false); setFq(""); }
  };
  const set = (k: string, v: string[]) => p.setF({ ...p.f, [k]: v });
  const pin = (k: string) => {
    const next = pins.includes(k) ? pins.filter((x) => x !== k) : pins.length < MAXP ? [...pins, k] : pins;
    setPins(next); savePins(next); setOpen("");
  };
  // The drawer lists the pinned filters too, so its fields get their own open key
  const field = (def: FilterDef, inline?: boolean) => { const id = (inline ? "d:" : "") + def.k; return (
    <Field key={def.k} def={def} opts={opts[def.k]} sel={p.f[def.k] ?? []} open={open === id} setOpen={(o) => setOpen(o ? id : "")} onChange={(v) => set(def.k, v)} inline={inline} />
  ); };

  if (hidden) return (
    <div ref={card} className="fcard hid">
      <button type="button" className="btn" onClick={() => setHidden(false)}><Icon name="eye" />Show filters{n > 0 && <span className="n">{n}</span>}</button>
    </div>
  );

  const hiddenActive = FILTERS.filter((x) => p.f[x.k]?.length && !pins.includes(x.k)).length;
  const q = fq.trim().toLowerCase();
  const groups = GROUPS.map((g) => ({ g, fs: FILTERS.filter((x) => x.group === g && (!q || `${x.label} ${g}`.toLowerCase().includes(q))) })).filter((x) => x.fs.length);

  return (
    <div ref={card} className={stuck ? "fcard stuck" : "fcard"} onKeyDown={key}>
      <div className="bar">
        <div className="fbar ctl"><DateField range={p.range} setRange={p.setRange} open={open === "date"} setOpen={(o) => setOpen(o ? "date" : "")} /></div>
        {pins.map((k) => <div key={k} className="pf">{field(BY[k])}</div>)}
        <div className="tools">
          <div className="ctl morewrap">
            <button ref={moreBtn} type="button" className="mb" aria-label="Filters" aria-haspopup="dialog" aria-expanded={more} data-tip="Filters" onClick={() => { setMore(!more); setFq(""); setOpen(""); }}>
              <Icon name="sliders" />{hiddenActive > 0 && <span className="badge">{hiddenActive}</span>}
            </button>
            {(
              <div ref={drawer} popover="manual" className="drawer" role="dialog" aria-label="Filters" data-open={more} inert={!more}>
                <div className="mp-h">
                  <label className="field sf"><Icon name="search" /><input value={fq} onChange={(e) => { setFq(e.target.value); setOpen(""); }} placeholder="Search filters" aria-label="Search filters" autoComplete="off" /></label>
                  {n > 0 && <button type="button" className="btn" onClick={() => p.setF({})}><Icon name="reset" />Clear</button>}
                </div>
                <div className="mp-b">
                  {groups.length ? groups.map(({ g, fs }) => {
                    const on = fs.filter((x) => p.f[x.k]?.length).length;
                    return (
                      <section key={g} className="grp">
                        <div className="grp-h">{g}{on > 0 && <span>{on}</span>}</div>
                        {fs.map((x) => {
                          const pinned = pins.includes(x.k), full = pins.length >= MAXP;
                          return (
                            <div key={x.k} className="prow">
                              {field(x, true)}
                              <button type="button" className="pinb" aria-pressed={pinned} disabled={!pinned && full} aria-label={`${pinned ? "Unpin" : "Pin"} ${x.label}`} data-tip={pinned ? "Unpin from toolbar" : full ? `Up to ${MAXP} pinned` : "Pin to toolbar"} onClick={() => pin(x.k)}>
                                <Icon name={pinned ? "pinOff" : "pin"} />
                              </button>
                            </div>
                          );
                        })}
                      </section>
                    );
                  }) : <p className="empty-s">No filters match</p>}
                </div>
                <div className="mp-f"><span className="hint">{pins.length}/{MAXP} pinned</span><button type="button" className="btn" onClick={() => { setMore(false); setFq(""); }}>Done</button></div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="foot">
        <div className="acts">
          <button type="button" className="btn ico pin" aria-pressed={stuck} aria-label={stuck ? "Unstick filters" : "Stick filters"} data-tip={stuck ? "Unstick filters" : "Stick filters"} onClick={() => { setStuck(!stuck); setOpen(""); }}><Icon name={stuck ? "pinOff" : "pin"} /></button>
          <button type="button" className="btn ico" aria-label="Hide filters" data-tip="Hide filters" onClick={() => { setHidden(true); setOpen(""); setMore(false); }}><Icon name="eyeOff" /></button>
          <Menu id="mm" open={open} setOpen={setOpen} label="More actions" tip="More actions" className="btn ico" button={<Icon name="more" />}>
            <button type="button" className="opt simple" role="menuitem" disabled={!chips.length} onClick={() => { p.setCross({}); setOpen(""); }}><Icon name="x" className="t" />Clear crossfilters</button>
            <button type="button" className="opt simple" role="menuitem" disabled={!n} onClick={() => { p.setF({}); setOpen(""); }}><Icon name="reset" className="t" />Clear filters</button>
          </Menu>
        </div>
      </div>
      {chips.length > 0 && (
        <div className="chips">
          {chips.map(([k, text]) => (
            <button key={k} type="button" className="chip" data-tip="Clear crossfilter" onClick={() => p.setCross({ ...p.cross, [k]: undefined })}>
              <Icon name="x" /><span>Crossfilter: {text}</span>
            </button>
          ))}
        </div>
      )}
      {away && <button type="button" className="fpin" style={{ top: away.top, right: away.right }} aria-label="Stick filters" data-tip="Stick filters" onClick={() => setStuck(true)}><Icon name="pin" /></button>}
    </div>
  );
}

function Menu({ id, open, setOpen, label, tip, className, button, children }: { id: string; open: string; setOpen: (k: string) => void; label: string; tip: string; className: string; button: ReactNode; children: ReactNode }) {
  return (
    <div className="ctl">
      <button type="button" className={className} aria-haspopup="menu" aria-expanded={open === id} aria-label={label} data-tip={tip} onClick={() => setOpen(open === id ? "" : id)}>{button}</button>
      {open === id && <div className="ml menu-end" role="menu">{children}</div>}
    </div>
  );
}

// A type-to-search multi-select; picked rows float to the top of the list as they are ticked
function Field({ def, opts, sel, open, setOpen, onChange, inline }: { def: FilterDef; opts: ReturnType<typeof options>; sel: string[]; open: boolean; setOpen: (o: boolean) => void; onChange: (v: string[]) => void; inline?: boolean }) {
  const [q, setQ] = useState("");
  const [act, setAct] = useState(0);
  const [kbd, setKbd] = useState(false); // the active row is only drawn while the keyboard drives the list; otherwise hover alone highlights
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) setAct(0); else { setQ(""); setKbd(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const ql = q.trim().toLowerCase();
  const rows = useMemo(() => {
    const hit = opts.filter((o) => !ql || `${o.label} ${o.detail ?? ""}`.toLowerCase().includes(ql));
    return [...hit.filter((o) => sel.includes(o.v)), ...hit.filter((o) => !sel.includes(o.v))];
  }, [opts, ql, sel]);
  const vis = rows.slice(0, SHOWN), name = sel.length === 1 ? opts.find((o) => o.v === sel[0])?.label : undefined;
  const ph = sel.length === 0 ? def.label : sel.length === 1 ? name ?? def.label : `${sel.length} ${def.noun} selected`;
  const flip = (v: string) => onChange(sel.includes(v) ? sel.filter((x) => x !== v) : [...sel, v]);
  useEffect(() => { list.current?.querySelector("[data-act]")?.scrollIntoView({ block: "nearest" }); }, [act]);

  // In the filters drawer the list floats in the top layer under its field (above it when short of room), so the panel's scrolling never clips it and the fields below keep their place
  useLayoutEffect(() => {
    const box = list.current;
    if (!inline || !open || !box) return;
    box.showPopover();
    const field = box.parentElement!.querySelector("label")!;
    const place = () => {
      const r = field.getBoundingClientRect(), below = innerHeight - r.bottom - 12, above = r.top - 12;
      const up = below < Math.min(box.scrollHeight, 288) && above > below, s = box.style;
      s.left = `${r.left}px`; s.width = `${r.width}px`;
      s.top = up ? "auto" : `${r.bottom + 4}px`; s.bottom = up ? `${innerHeight - r.top + 4}px` : "auto";
      s.maxHeight = `${Math.min(288, up ? above : below)}px`; s.transformOrigin = up ? "bottom left" : "top left";
    };
    place();
    const root = box.getRootNode() as ShadowRoot;
    const away = (e: Event) => { if (!box.contains(e.target as Node)) setOpen(false); };
    root.addEventListener("scroll", away, true);
    addEventListener("resize", place);
    return () => { root.removeEventListener("scroll", away, true); removeEventListener("resize", place); };
  }, [open, inline]); // eslint-disable-line react-hooks/exhaustive-deps

  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      setKbd(true);
      setAct((a) => Math.max(0, Math.min(vis.length - 1, a + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && open && vis[act]) { e.preventDefault(); flip(vis[act].v); }
    else if (e.key === "Tab") setOpen(false);
  };
  const lid = `fl-${def.k}${inline ? "-m" : ""}`;
  return (
    <div className={open ? "ctl open" : "ctl"}>
      <label className="field" onPointerDown={(e) => { if (open && !(e.target as Element).closest("input,button")) { e.preventDefault(); setOpen(false); } }}>
        <Icon name={def.icon as IconName} />
        <input
          ref={input} className={sel.length ? "on" : undefined} role="combobox" aria-expanded={open} aria-controls={lid} aria-autocomplete="list"
          aria-activedescendant={open && vis[act] ? `${lid}-${act}` : undefined} aria-label={def.label} placeholder={ph} value={open ? q : ""} autoComplete="off"
          onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setAct(0); setKbd(true); if (!open) setOpen(true); }} onKeyDown={key}
        />
        <span className="r">
          {sel.length > 0 && <span className="c">{sel.length}/{opts.length}</span>}
          {(sel.length > 0 || (open && q)) && (
            <button type="button" className="x" aria-label={`Clear ${def.noun}`} onClick={(e) => { e.preventDefault(); onChange([]); setQ(""); input.current?.focus(); }}><Icon name="x" /></button>
          )}
          <Icon name="chev" className="chev" />
        </span>
      </label>
      {open && (
        <div ref={list} id={lid} className={inline ? "ml inline" : "ml"} popover={inline ? "manual" : undefined} role="listbox" aria-multiselectable="true" aria-label={def.label} onPointerMove={() => setKbd(false)}>
          {vis.length ? vis.map((o, i) => {
            const on = sel.includes(o.v);
            return (
              <div key={o.v} id={`${lid}-${i}`} className="opt" role="option" aria-selected={on} data-act={i === act || undefined} data-kbd={kbd || undefined} onPointerDown={(e) => e.preventDefault()} onClick={() => { flip(o.v); setAct(i); }}>
                {on ? <Icon name="check" className="t" /> : <span className="t" />}
                <span><b>{o.label}</b>{o.detail && <small>{o.detail}</small>}</span>
              </div>
            );
          }) : <p className="empty-s">No matching {def.noun}</p>}
          {rows.length > SHOWN && <p className="empty-s">Showing {SHOWN} of {rows.length.toLocaleString("en-US")}. Type to narrow.</p>}
        </div>
      )}
    </div>
  );
}

// Dates are typed as dd/mm/yyyy or picked from a calendar; the data starts in January 2025
const MIN = "2025-01-01", MAX = TODAY, YMIN = 2025, YMAX = +TODAY.slice(0, 4);
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const fmt = (s: string) => `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
export function parseDay(v: string) {
  const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return "";
  const d = +m[1], mo = +m[2], y = +m[3], t = new Date(Date.UTC(y, mo - 1, d));
  const s = t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? iso(y, mo - 1, d) : "";
  return s && s >= MIN && s <= MAX ? s : "";
}
// Typed digits are kept to what a real date in 1900 to 2099 allows; a day too big for its month becomes the month's last day
export function mask(raw: string) {
  let d = "";
  for (const ch of raw.replace(/\D/g, "")) {
    const n = d.length;
    if (n === 0 && ch > "3") continue;
    if (n === 1 && (d[0] === "3" ? ch > "1" : d[0] === "0" && ch === "0")) continue;
    if (n === 2 && ch > "1") continue;
    if (n === 3 && (d[2] === "1" ? ch > "2" : ch === "0")) continue;
    if (n === 4 && ch !== "1" && ch !== "2") continue;
    if (n === 5 && ch !== (d[4] === "1" ? "9" : "0")) continue;
    if (n < 8) d += ch;
  }
  if (d.length >= 4) {
    const mo = +d.slice(2, 4), max = new Date(Date.UTC(d.length === 8 ? +d.slice(4) : 2024, mo, 0)).getUTCDate();
    if (+d.slice(0, 2) > max) d = String(max).padStart(2, "0") + d.slice(2);
  }
  return d.replace(/^(\d{2})(?=\d)/, "$1/").replace(/^(\d{2}\/\d{2})(?=\d)/, "$1/");
}
const presets = (): [string, Range][] => {
  const y = +TODAY.slice(0, 4), m = +TODAY.slice(5, 7) - 1, end = new Date(Date.UTC(y, m, 0));
  return [
    ["This month", { s: iso(y, m, 1), e: TODAY }],
    ["Last month", { s: iso(end.getUTCFullYear(), end.getUTCMonth(), 1), e: iso(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) }],
    ["Year to date", { s: iso(y, 0, 1), e: TODAY }],
    ["All time", { s: MIN, e: TODAY }],
  ];
};

function DateField({ range, setRange, open, setOpen }: { range: Range; setRange: (r: Range) => void; open: boolean; setOpen: (o: boolean) => void }) {
  const [draft, setDraft] = useState(range);
  const [typed, setTyped] = useState({ s: fmt(range.s), e: fmt(range.e) });
  const [cal, setCal] = useState<{ f: "s" | "e"; y: number; m: number; v: "d" | "m" | "y" } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open) { setDraft(range); setTyped({ s: fmt(range.s), e: fmt(range.e) }); setCal(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const bad = { s: typed.s.length === 10 && !parseDay(typed.s), e: typed.e.length === 10 && !parseDay(typed.e) };
  const put = (r: Range) => { setDraft(r); setTyped({ s: fmt(r.s), e: fmt(r.e) }); };
  // Like the other filters there is no Apply: every valid change is live
  const commit = (r: Range) => { put(r); setRange(r); };
  const pick = (f: "s" | "e", v: string) => {
    const r = { ...draft, [f]: v };
    // A start after the end moves the other end with it
    if (r.s > r.e) f === "s" ? (r.e = r.s) : (r.s = r.e);
    commit(r);
  };
  const close = () => { setOpen(false); btn.current?.focus(); };
  const ps = presets();
  return (
    <>
      <button ref={btn} type="button" className="fb fb-date" aria-haspopup="dialog" aria-expanded={open} data-open={open} onClick={() => setOpen(!open)}>
        <Icon name="calendar" />{rangeLabel(range)}
      </button>
      {open && (
        <div className="mp date" role="dialog" aria-label="Date range">
          <div className="dc-l">
            {ps.map(([l, r]) => {
              const on = r.s === draft.s && r.e === draft.e;
              return (
                <button key={l} type="button" className="opt simple" aria-pressed={on} onClick={() => { commit(r); close(); }}>
                  {on ? <Icon name="check" className="t" /> : <span className="t" />}{l}
                </button>
              );
            })}
          </div>
          <div className="dc-sep" />
          <div className="dc-in">
            {(["s", "e"] as const).map((k) => (
              <div key={k} className="dc-f">
                <label className="field" data-on={cal?.f === k || undefined}>
                  <span className="dc-fl" aria-hidden="true">{k === "s" ? "From" : "To"}</span>
                  <input
                    inputMode="numeric" maxLength={10} aria-label={k === "s" ? "From" : "To"} placeholder="dd/mm/yyyy" autoComplete="off" spellCheck={false}
                    value={typed[k]} aria-invalid={bad[k] || undefined}
                    onChange={(e) => { const v = mask(e.target.value), ok = parseDay(v); if (ok) pick(k, ok); else setTyped({ ...typed, [k]: v }); }}
                    onBlur={() => parseDay(typed[k]) || setTyped({ ...typed, [k]: fmt(draft[k]) })}
                    onKeyDown={(e) => { if (e.key === "Enter" && parseDay(typed[k])) { e.preventDefault(); close(); } }}
                  />
                  <button
                    type="button" className="dc-cal" aria-expanded={cal?.f === k} aria-label={`Pick ${k === "s" ? "from" : "to"} date`}
                    onClick={() => setCal(cal?.f === k ? null : { f: k, y: +draft[k].slice(0, 4), m: +draft[k].slice(5, 7) - 1, v: "d" })}
                  >
                    <Icon name="calendar" />
                  </button>
                </label>
                {cal?.f === k && <Calendar cal={cal} setCal={setCal} mine={draft[k]} other={draft[k === "s" ? "e" : "s"]} range={draft} onPick={(v) => { pick(k, v); setCal(null); }} />}
              </div>
            ))}
          </div>
          {(bad.s || bad.e) && <p className="dc-err" role="alert">Use dd/mm/yyyy from 01/01/2025 to today</p>}
        </div>
      )}
    </>
  );
}

type Cal = { f: "s" | "e"; y: number; m: number; v: "d" | "m" | "y" };
const MON = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2025, i, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" }));
function Calendar({ cal, setCal, mine, other, range, onPick }: { cal: Cal; setCal: (c: Cal) => void; mine: string; other: string; range: Range; onPick: (v: string) => void }) {
  const { y, m, v } = cal, dec = y - (y % 10);
  const step = (dir: number) => setCal(v === "d" ? { ...cal, y: m + dir < 0 ? y - 1 : m + dir > 11 ? y + 1 : y, m: (m + dir + 12) % 12 } : { ...cal, y: y + dir * (v === "y" ? 10 : 1) });
  const first = v === "y" ? dec <= YMIN : v === "m" ? y <= YMIN : y === YMIN && m === 0;
  const last = v === "y" ? dec + 9 >= YMAX : v === "m" ? y >= YMAX : `${y}-${String(m + 1).padStart(2, "0")}` >= MAX.slice(0, 7);
  const unit = v === "y" ? "decade" : v === "m" ? "year" : "month";
  let body: ReactNode;
  if (v === "y") {
    body = <div className="dc-pk">{Array.from({ length: 12 }, (_, i) => dec - 1 + i).map((yr) => (
      <button key={yr} type="button" className="dc-m" aria-pressed={yr === y} data-out={yr < dec || yr > dec + 9 || undefined} disabled={yr < YMIN || yr > YMAX} onClick={() => setCal({ ...cal, y: yr, v: "m" })}>{yr}</button>
    ))}</div>;
  } else if (v === "m") {
    body = <div className="dc-pk">{MON.map((name, i) => (
      <button key={name} type="button" className="dc-m" aria-pressed={i === m} disabled={iso(y, i, 1) > MAX || iso(y, i, 31) < MIN} onClick={() => setCal({ ...cal, m: i, v: "d" })}>{name.slice(0, 3)}</button>
    ))}</div>;
  } else {
    const off = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7;
    body = (
      <>
        <div className="dc-w" aria-hidden="true">{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((w) => <span key={w}>{w}</span>)}</div>
        <div className="dc-ds">{Array.from({ length: 42 }, (_, i) => {
          const dt = new Date(Date.UTC(y, m, 1 - off + i)), s = iso(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
          return (
            <button
              key={s} type="button" className="dc-d" aria-pressed={s === mine} disabled={s < MIN || s > MAX}
              aria-label={dt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}
              data-out={dt.getUTCMonth() !== m || undefined} data-alt={(s === other && s !== mine) || undefined} data-in={(s > range.s && s < range.e) || undefined} data-today={s === TODAY || undefined}
              onClick={() => onPick(s)}
            >
              {dt.getUTCDate()}
            </button>
          );
        })}</div>
      </>
    );
  }
  return (
    <div className="dc-g" role="group" aria-label="Calendar">
      <div className="dc-h">
        <button type="button" aria-label={`Previous ${unit}`} disabled={first} onClick={() => step(-1)}><Icon name="left" /></button>
        <div className="dc-ti" aria-live="polite">
          {v === "y" ? <b>{dec} – {dec + 9}</b> : (
            <>
              {v === "d" && <button type="button" className="dc-t" aria-label={`Choose month, ${MON[m]}`} onClick={() => setCal({ ...cal, v: "m" })}>{MON[m]}</button>}
              <button type="button" className="dc-t" aria-label={`Choose year, ${y}`} onClick={() => setCal({ ...cal, v: "y" })}>{y}</button>
            </>
          )}
        </div>
        <button type="button" aria-label={`Next ${unit}`} disabled={last} onClick={() => step(1)}><Icon name="right" /></button>
      </div>
      {body}
    </div>
  );
}
