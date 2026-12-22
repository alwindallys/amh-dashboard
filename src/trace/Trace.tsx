// The Trace screen: a read-only map of what moved. Activity level (a day's movements) and batch level (one batch's whole life), chosen by the route:
// /trace, /trace/batch/<id>, /trace/place/<id>. The map owns the page; the cards float over it. Map drawing lives in map.ts, what is shown in model.ts.
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { RemoteContext } from "../contract";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { onHand, traceSample, type Kind, type Status } from "../library/port/traceabilitySample";
import { reduced } from "../app/dash";
import { KEY, read, write } from "../app/pages";
import { Ic, KIND_ICON, LOOKS, PlaceIcon, shapeOf, SHAPES, STATUS_ICON, type IconName, type Look } from "./icons";
import { TraceMap, type Layers } from "./map";
import {
  addDay, dayFull, dayLabel, daysFrom, dayShort, derive, find as findHits, fmtDay, indexOf, inHubCount, KIND_LABEL, KINDS, lifeRows, MONTHS, onMap, parseDay, placeName, placeType, productName, route as routeName,
  STATUSES, stockTotal, today, transit, transitTotal, weekdayLong, type Hit, type Index, type Row,
} from "./model";

const f = (n: number) => n.toLocaleString("en-US");
const flip = <T,>(s: Set<T>, v: T) => { const n = new Set(s); if (!n.has(v)) n.add(v); else if (n.size > 1) n.delete(v); return n; }; // never empty
type Play = { ix: Map<string, number>; i: number; n: number; step: number; to: string; was: string | null; tm: number };

// ---- small pieces
// the key's little route: a movement kind in its colour, or in transit (dashed, any colour)
const Line = ({ k }: { k?: Kind }) => <svg data-k={k} width="22" height="10" aria-hidden="true"><path d="M1 5H14" stroke="currentColor" strokeWidth="2" strokeDasharray={k ? undefined : "4 3"} /><path d="M14 1.5 21 5 14 8.5z" fill="currentColor" /></svg>;
const Chip = ({ icon, cls = "", children }: { icon?: IconName; cls?: string; children: ReactNode }) => <span className={"t-lb " + cls}>{icon && <Ic n={icon} s={14} />}{children}</span>;
const StatusChip = ({ s }: { s: Status }) => <Chip icon={STATUS_ICON[s]} cls={s === "Expired" ? "warn" : s === "Recalled" ? "bad" : ""}>{s}</Chip>;
const Tile = ({ l, v, sub, cls = "" }: { l: string; v: ReactNode; sub?: string; cls?: string }) => <div className={"t-tile " + cls}><small>{l}</small><b>{v}</b>{sub && <i>{sub}</i>}</div>;
const Empty = ({ children }: { children: ReactNode }) => <div className="t-empty"><Ic n="none" />{children}</div>;
const Menu = ({ icon, label, on, children, align = "start" }: { icon: IconName; label?: string; on?: boolean; children: ReactNode; align?: "start" | "end" }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild><button type="button" className={"t-btn" + (on ? " on" : "") + (label ? "" : " sq")} aria-label={label ? undefined : "Layers"}><Ic n={icon} />{label && <span>{label}</span>}{label && <span className="cv"><Ic n="down" /></span>}</button></DropdownMenuTrigger>
    <DropdownMenuContent align={align} className="min-w-52">{children}</DropdownMenuContent>
  </DropdownMenu>
);
const Count = ({ n }: { n: number }) => <span className="ml-auto pl-4 text-xs text-muted-foreground tabular-nums">{n}</span>;
const keep = (e: Event) => e.preventDefault(); // multi-choice menus stay open

// ---- the day control, in amh's header
function DateCtl({ x, day, yest, setDay }: { x: Index; day: string; yest: string; setDay: (s: string) => void }) {
  const [open, setOpen] = useState(false), [cm, setCm] = useState({ y: 2026, m: 0 }), [txt, setTxt] = useState(""), [bad, setBad] = useState(false);
  useEffect(() => { if (open) { setCm({ y: +day.slice(0, 4), m: +day.slice(5, 7) - 1 }); setTxt(fmtDay(day)); setBad(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (s: string) => { setDay(s); setOpen(false); };
  const off = (new Date(Date.UTC(cm.y, cm.m, 1)).getUTCDay() + 6) % 7, ym = `${cm.y}-${String(cm.m + 1).padStart(2, "0")}`;
  const typed = (v: string) => {
    const d = v.replace(/\D/g, "").slice(0, 8), t = d.replace(/^(\d{2})(?=\d)/, "$1/").replace(/^(\d{2}\/\d{2})(?=\d)/, "$1/"); setTxt(t);
    if (d.length < 8) { setBad(false); return; }
    const s = parseDay(t); if (s && s >= x.first && s <= x.last) { setBad(false); setDay(s); setCm({ y: +s.slice(0, 4), m: +s.slice(5, 7) - 1 }); } else setBad(true);
  };
  const month = (n: number) => { const k = cm.m + n; setCm({ y: cm.y + Math.floor(k / 12), m: ((k % 12) + 12) % 12 }); };
  const quick: [string, string][] = [["Latest day", x.last], ["A day earlier", addDay(x.last, -1)], ["A week earlier", addDay(x.last, -7)]];
  return (
    <div className="t-dctl">
      <button type="button" className="icon-btn" aria-label="Previous day" disabled={day <= x.first} onClick={() => setDay(addDay(day, -1))}><Ic n="left" /></button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild><button type="button" className="cbtn" aria-haspopup="dialog" aria-expanded={open}><Ic n="cal" /><span>{dayLabel(day, yest)}</span><Ic n="down" /></button></PopoverTrigger>
        <PopoverContent align="end" className="w-[252px] p-2" aria-label="Choose a day">
          {quick.filter(([, s]) => s >= x.first).map(([l, s]) => <button key={l} type="button" className="t-o" onClick={() => pick(s)}><span className="t-tick">{day === s && <Ic n="ok" s={14} />}</span>{l}<span className="t-cnt">{dayShort(s)}</span></button>)}
          <div className="t-sep" />
          <label className="t-dfld" data-bad={bad || undefined}><span aria-hidden="true">Day</span><input inputMode="numeric" maxLength={10} placeholder="dd/mm/yyyy" autoComplete="off" spellCheck={false} aria-label="Day" value={txt} onChange={(e) => typed(e.target.value)} /></label>
          {bad && <p className="t-bad" role="alert">Use dd/mm/yyyy from {fmtDay(x.first)} to {fmtDay(x.last)}</p>}
          <div className="t-dc-h">
            <button type="button" className="icon-btn" aria-label="Previous month" disabled={ym <= x.first.slice(0, 7)} onClick={() => month(-1)}><Ic n="left" /></button>
            <b>{MONTHS[cm.m]} {cm.y}</b>
            <button type="button" className="icon-btn" aria-label="Next month" disabled={ym >= x.last.slice(0, 7)} onClick={() => month(1)}><Ic n="right" /></button>
          </div>
          <div className="t-dc-w" aria-hidden="true">{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((w) => <span key={w}>{w}</span>)}</div>
          <div className="t-dc-ds">
            {Array.from({ length: 42 }, (_, i) => {
              const t = new Date(Date.UTC(cm.y, cm.m, 1 - off + i)), s = t.toISOString().slice(0, 10);
              return <button key={s} type="button" className="t-dc-d" aria-pressed={s === day} aria-label={dayFull(s)} disabled={s < x.first || s > x.last} data-out={t.getUTCMonth() !== cm.m || undefined} data-today={s === today() || undefined} onClick={() => pick(s)}>{t.getUTCDate()}</button>;
            })}
          </div>
        </PopoverContent>
      </Popover>
      <button type="button" className="icon-btn" aria-label="Next day" disabled={day >= x.last} onClick={() => setDay(addDay(day, 1))}><Ic n="right" /></button>
    </div>
  );
}

export default function Trace({ context }: { context: RemoteContext }) {
  const { navigate, breadcrumbs, signal } = context;
  const x = useMemo(() => indexOf(traceSample()), []);
  const yest = addDay(today(), -1);
  const [day, setDayRaw] = useState(() => (yest < x.first ? x.first : yest > x.last ? x.last : yest));
  const [kinds, setKinds] = useState<Set<Kind>>(() => new Set(KINDS)), [stat, setStat] = useState<Set<Status>>(() => new Set(STATUSES)), [hub, setHub] = useState<string | null>(null);
  const [look, setLook] = useState<Look>(() => { const v = read(KEY.traceLook); return v && Object.hasOwn(LOOKS, v) ? (v as Look) : "illustrated"; });
  const [lay, setLay] = useState<Layers>({ flows: true, names: true, geo: true }), [leftOpen, setLeftOpen] = useState(false), [tab, setTab] = useState<"life" | "hold">("life");
  const [sel, setSel] = useState<string | null>(null), [hov, setHov] = useState<string | null>(null), [q, setQ] = useState(""), [fi, setFi] = useState(0), [zoom, setZoom] = useState(100);
  const [land, setLand] = useState<string | null>(null), [failed, setFailed] = useState(0), [tries, setTries] = useState(0), [ready, setReady] = useState(false), [, bump] = useReducer((n: number) => n + 1, 0);
  const stage = useRef<HTMLElement>(null), chart = useRef<HTMLDivElement>(null), ov = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), rbody = useRef<HTMLDivElement>(null);
  const map = useRef<TraceMap | null>(null), pl = useRef<Play | null>(null), L = useRef<{ sel: string | null }>({ sel });
  L.current.sel = sel;

  // route: /trace  /trace/batch/<id>  /trace/place/<id>
  const seg = context.route.split(/[?#]/)[0].split("/").filter(Boolean);
  const bid = seg[1] === "batch" && x.batch.has(seg[2]) ? seg[2] : null, plc = seg[1] === "place" && onMap(x, seg[2]) ? seg[2] : null;
  const s = derive(x, { day, hub, kinds, stat, plc, bid }), b = s.b, p = pl.current;
  const leftShown = !bid && !plc && leftOpen, rightShown = !!(bid || plc);
  const hits = useMemo(() => findHits(x, q), [x, q]), fiAt = Math.min(fi, Math.max(0, hits.length - 1));

  // the coastline is a lazy chunk (about 175 KB)
  useEffect(() => {
    let live = true; setFailed(0);
    import("./land").then((m) => live && !signal.aborted && setLand(m.default), () => live && setFailed(1));
    return () => { live = false; };
  }, [tries, signal]);
  useEffect(() => {
    if (!land || !chart.current || !ov.current || !tip.current || !stage.current) return;
    const m = new TraceMap({ chart: chart.current, ov: ov.current, tip: tip.current, stage: stage.current }, land, {
      openPlace: (id) => navigate(`/trace/place/${id}`), openBatch: (bi, mi) => openBatchRef.current(bi, mi), roamed: () => stopPlay(), zoomed: setZoom,
    }, look);
    map.current = m; setReady(true);
    return () => { m.dispose(); map.current = null; setReady(false); };
  }, [land]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = () => stopPlay(false); signal.addEventListener("abort", h); return () => signal.removeEventListener("abort", h); }, [signal]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the map follows what is shown; first of these effects, as the ones below aim the camera at what it holds
  const view = { index: x, rows: s.list, held: s.held, batch: b, plc, hov, sel, play: p && { i: p.i, n: p.n, step: p.step, to: p.to, ix: p.ix }, lay, look, left: leftShown, right: rightShown };
  useEffect(() => { map.current?.set(view); });

  // ---- playing a batch: its movements in date order, one at a time (about six seconds in all); the page shows what has happened so far
  function stopPlay(restore = true) { const c = pl.current; if (!c) return; clearTimeout(c.tm); pl.current = null; if (restore) { setSel(c.was); } bump(); }
  function startPlay(bt: NonNullable<typeof b>) {
    const ch = lifeRows(bt), c: Play = { ix: new Map(ch.map((r, i) => [r.id, i])), i: -1, n: 0, step: Math.max(120, Math.min(900, 6000 / ch.length)), to: "", was: L.current.sel, tm: 0 };
    pl.current = c; setSel(null); setHov(null); setTab("life"); map.current?.flyHome();
    const go = () => {
      if (pl.current !== c) return;
      if (++c.i >= ch.length) { pl.current = null; setSel(c.was); const r = ch.find((r) => r.id === c.was); if (r) map.current?.flyToRow(r); bump(); return; }
      const r = ch[c.i]; setSel(r.id); c.n++; c.to = r.m.to; bump(); c.tm = window.setTimeout(go, c.step);
    };
    go();
  }
  // the batch opens: play it once (the replay button plays it again), or go to the movement that was asked for
  useEffect(() => {
    if (!ready) return;
    if (!bid) { setSel(null); setHov(null); return; }
    const bt = x.batch.get(bid)!, mid = L.current.sel; setTab("life"); setHov(null);
    if (!reduced() && lifeRows(bt).length > 1) startPlay(bt);
    else { const r = lifeRows(bt).find((r) => r.id === mid); if (r) map.current?.flyToRow(r); else map.current?.flyHome(); }
    return () => stopPlay(false);
  }, [bid, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (ready && !bid) map.current?.flyHome(true); }, [ready, day, hub, plc, leftShown, bid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p) rbody.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" }); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const last = b ? `${productName(x, b)} · ${b.no}` : plc ? placeName(x, plc) : "";
    breadcrumbs([{ label: "Trace", route: "/trace" }, ...(last ? [{ label: last, route: b ? `/trace/batch/${b.id}` : `/trace/place/${plc}` }] : [])]);
  }, [bid, plc]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- actions
  function openBatch(id: string, mid: string | null = null, d?: string) {
    if (d) setDayRaw(d); setQ(""); setSel(mid);
    const r = bid === id && mid ? lifeRows(x.batch.get(id)!).find((r) => r.id === mid) : null;
    if (r) { stopPlay(false); map.current?.flyToRow(r); } else navigate(`/trace/batch/${id}`);
  }
  const openBatchRef = useRef(openBatch); openBatchRef.current = openBatch;
  const home = () => navigate("/trace");
  // Escape leaves a batch or place even when focus is on the page body (e.g. after picking a find result); menus and popovers take Escape first
  useEffect(() => {
    if (!bid && !plc) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) navigate("/trace"); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [bid, plc, navigate]);
  const setDay = (d: string) => { setDayRaw(d < x.first ? x.first : d > x.last ? x.last : d); if (bid || plc) home(); };
  const filter = (f: () => void) => { f(); if (bid || plc) home(); };
  const pickRow = (r: Row) => { const on = sel !== r.id; setSel(on ? r.id : null); if (on) map.current?.flyToRow(r); };
  const goHit = (h: Hit) => { setQ(""); h.open.bid ? openBatch(h.open.bid, h.open.mid ?? null, h.open.day) : navigate(`/trace/place/${h.open.plc}`); };
  const hover = (id: string | null) => ({ onMouseEnter: () => setHov(id), onMouseLeave: () => setHov(null), onFocus: () => setHov(id), onBlur: () => setHov(null) });
  const clearAll = () => { setKinds(new Set(KINDS)); setStat(new Set(STATUSES)); setHub(null); if (plc) home(); };
  const halt = () => { if (pl.current) stopPlay(); };

  // ---- rows
  const Act = ({ r }: { r: Row }) => (
    <button type="button" key={r.id} className="t-item" {...hover(r.id)} onClick={() => openBatch(r.b.id, r.id)}>
      <div className="t-l1"><span className="t-el" title={productName(x, r.b)}>{productName(x, r.b)}</span><span className="t-rr">{r.b.status !== "Active" && <StatusChip s={r.b.status} />}<span className="t-q">{f(r.m.qty)}</span></span></div>
      <div className="t-l2"><span className="t-el" title={routeName(x, r.m)}>{r.b.no} · {routeName(x, r.m)}</span><span className="t-chips">{transit(r.m) && <Chip icon="swap" cls="t-dash">In transit</Chip>}<Chip icon={KIND_ICON[r.m.kind]}>{KIND_LABEL[r.m.kind]}</Chip></span></div>
    </button>
  );
  const Life = ({ r }: { r: Row }) => {
    const m = r.m, tr = transit(m), fut = !!p && p.ix.get(r.id)! > p.i;
    return (
      <button type="button" key={r.id} className={"t-item t-tli" + (tr ? " tr" : "") + (fut ? " fut" : "")} aria-pressed={sel === r.id} {...hover(r.id)} onClick={() => pickRow(r)}>
        <span className="t-tn" aria-hidden="true"><Ic n={KIND_ICON[m.kind]} s={14} /></span>
        <div className="t-l1"><span className="t-el" title={routeName(x, m)}>{routeName(x, m)}</span><span className="t-q">{f(m.qty)}</span></div>
        <div className="t-l2"><span className="t-el">{KIND_LABEL[m.kind]} · {dayFull(m.day)} · {m.doc}{m.arrived ? ` · arrived ${dayShort(m.arrived)}` : ""}</span>{tr && <Chip icon="swap" cls="t-dash">In transit</Chip>}</div>
      </button>
    );
  };
  const hold = (bt: NonNullable<typeof b>) => {
    const h = onHand(bt), ids = [...new Set([...Object.keys(h), ...Object.keys(bt.recorded)])].filter((i) => h[i] || bt.recorded[i]), tr = bt.moves.filter(transit);
    return (
      <>
        <div className="t-gtl"><span>On hand</span></div>
        {ids.map((i) => { const bad = (h[i] ?? 0) !== (bt.recorded[i] ?? 0); return <div key={i} className="t-row"><span className="t-nm"><PlaceIcon of={shapeOf(x.place.get(i)!)} look={look} /><span className="t-el">{placeName(x, i)}</span></span><span className="t-rr">{bad && <Chip icon="alert" cls="warn">Recorded {f(bt.recorded[i] ?? 0)}</Chip>}<span className="t-num">{f(h[i] ?? 0)}</span></span></div>; })}
        {tr.map((m, i) => <div key={i} className="t-row"><span className="t-nm"><Ic n="swap" /><span className="t-el">In transit to {placeName(x, m.to)}</span></span><span className="t-num">{f(m.qty)}</span></div>)}
        {!ids.length && !tr.length && <Empty>Nothing on hand</Empty>}
      </>
    );
  };

  // ---- cards
  const left = !bid && !plc && (leftOpen ? (
    <div className="t-fl t-glass t-card t-lc">
      <div className="t-hd">
        <div className="t-hrow"><div><div className="t-ttl">{weekdayLong(day)} {dayShort(day)}</div><div className="t-mut" role="status">{s.list.length} movement{s.list.length === 1 ? "" : "s"}{weekdayLong(day) === "Sunday" ? " · Sunday" : ""}</div></div><button type="button" className="icon-btn" aria-label="Hide activity" onClick={() => setLeftOpen(false)}><Ic n="left" /></button></div>
        <div className="t-kk" role="group" aria-label="Movement kinds">{KINDS.map((k) => <button key={k} type="button" className="t-kb" aria-pressed={kinds.has(k)} onClick={() => setKinds(flip(kinds, k))}><Ic n={KIND_ICON[k]} s={14} />{KIND_LABEL[k]}<b>{s.counts[k]}</b></button>)}</div>
      </div>
      <div className="t-bd">{s.list.length ? s.list.map((r) => Act({ r })) : <><Empty>No movements</Empty>{(kinds.size < KINDS.length || hub || stat.size < 3) && <div className="px-2"><button type="button" className="t-btn2" onClick={clearAll}>Clear filters</button></div>}</>}</div>
    </div>
  ) : <button type="button" className="t-btn t-fl t-open" onClick={() => setLeftOpen(true)}><Ic n="route" />Activity<b className="t-num">{s.list.length}</b></button>);

  const here = s.held.filter((h) => h.at === plc);
  const right = rightShown && (
    <div className="t-fl t-glass t-card t-rc">
      {b ? (
        <>
          <div className="t-hd">
            <div className="t-hrow"><span className="t-mut t-sm"><Ic n="box" s={14} /> Batch lifetime</span><span className="flex gap-0.5">{!reduced() && lifeRows(b).length > 1 && <button type="button" className="icon-btn" aria-label="Replay the lifetime" onClick={() => startPlay(b)}><Ic n="refresh" /></button>}<button type="button" className="icon-btn" aria-label="Close" onClick={home}><Ic n="x" /></button></span></div>
            <div><div className="t-dt">{productName(x, b)}</div><div className="t-mut">{placeName(x, x.data.products.find((pr) => pr.id === b.product)?.principal ?? "")}</div></div>
            <div className="t-chips"><Chip>Batch {b.no}</Chip><StatusChip s={b.status} />{b.status !== "Active" && stockTotal(b) > 0 && <Chip icon="alert" cls="warn">{f(stockTotal(b))} on hand</Chip>}</div>
            <div className="t-tiles">
              <Tile l="On hand" v={f(stockTotal(b))} /><Tile l="In transit" v={f(transitTotal(b))} />
              <Tile l="Expiry" v={dayFull(b.expiry)} sub={(() => { const n = daysFrom(today(), b.expiry); return n >= 0 ? `in ${f(n)} days` : `${f(-n)} days ago`; })()} cls={b.status === "Expired" ? "warn" : ""} />
            </div>
          </div>
          <div className="px-3.5 pb-1.5"><div className="seg" role="group" aria-label="Batch view"><button type="button" aria-pressed={tab === "life"} onClick={() => setTab("life")}>Lifetime</button><button type="button" aria-pressed={tab === "hold"} onClick={() => setTab("hold")}>On hand</button></div></div>
          <div className="t-bd" ref={rbody}>{tab === "life" ? <><div className="t-gtl"><span>{lifeRows(b).length} movements</span><span>Oldest first</span></div>{lifeRows(b).map((r) => Life({ r }))}</> : hold(b)}</div>
          <div className="t-ft"><button type="button" className="t-btn2" onClick={home}>Back to {dayShort(day)}</button></div>
        </>
      ) : plc && (
        <>
          <div className="t-hd">
            <div className="t-hrow"><span className="t-mut t-sm"><PlaceIcon of={shapeOf(x.place.get(plc)!)} look={look} /> {placeType(x.place.get(plc)!)}</span><button type="button" className="icon-btn" aria-label="Close" onClick={home}><Ic n="x" /></button></div>
            <div><div className="t-dt">{placeName(x, plc)}</div><div className="t-mut">{x.place.get(plc)!.city}</div></div>
            <div className="t-tiles"><Tile l="Movements" v={f(s.list.length)} /><Tile l="Batches" v={f(new Set(s.list.map((r) => r.b.id)).size)} /><Tile l="Units in" v={f(s.list.filter((r) => r.m.to === plc).reduce((a, r) => a + r.m.qty, 0))} /><Tile l="Units out" v={f(s.list.filter((r) => r.m.from === plc).reduce((a, r) => a + r.m.qty, 0))} /></div>
          </div>
          <div className="t-bd" ref={rbody}>{here.length > 0 && <><div className="t-gtl"><span>Needs action</span><span>On hand now</span></div>{here.map((h) => <button key={h.b.id} type="button" className="t-item" onClick={() => openBatch(h.b.id)}><div className="t-l1"><span className="t-el" title={productName(x, h.b)}>{productName(x, h.b)}</span><span className="t-q">{f(h.qty)}</span></div><div className="t-l2"><span className="t-el">{h.b.no}</span><StatusChip s={h.b.status} /></div></button>)}</>}<div className="t-gtl"><span>{s.list.length} movements</span><span>{dayShort(day)}</span></div>{s.list.length ? s.list.map((r) => Act({ r })) : <Empty>No movements</Empty>}</div>
          <div className="t-ft"><button type="button" className="t-btn2" onClick={home}>All places</button></div>
        </>
      )}
    </div>
  );

  const ctl = <DateCtl x={x} day={day} yest={yest} setDay={setDay} />;
  const hc = context.header;
  const noData = !x.data.batches.length;

  return (
    <div className="t-root" onPointerDownCapture={halt} onKeyDownCapture={(e) => { if (!["Tab", "Shift", "Control", "Alt", "Meta"].includes(e.key)) halt(); }}>
      {hc && createPortal(ctl, hc)}
      <section className="t-stage" ref={stage} data-look={look} aria-label="Trace map">
        <div className="t-chart" ref={chart} />
        <div className="t-ov" ref={ov} aria-label="Places on the map" />
        {/* toolbar */}
        <div className="t-tb">
          <div className={"t-cb" + (q.trim() ? " open" : "")}>
            <label className="t-field"><Ic n="search" />
              <input role="combobox" aria-expanded={!!q.trim()} aria-autocomplete="list" aria-label="Find a product, batch, place or document" placeholder="Find a product, batch, place or document" autoComplete="off" spellCheck={false} value={q}
                onChange={(e) => { setQ(e.target.value); setFi(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setFi((fiAt + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % Math.max(1, hits.length)); }
                  else if (e.key === "Enter") { e.preventDefault(); if (hits[fiAt]) goHit(hits[fiAt]); } else if (e.key === "Escape") { e.stopPropagation(); setQ(""); }
                }} />
              {q && <button type="button" className="t-x" aria-label="Clear" onClick={() => setQ("")}><Ic n="x" s={14} /></button>}
            </label>
            {q.trim() && (
              <div className="t-ml" role="listbox">
                {!hits.length ? <Empty>No results</Empty> : hits.map((h, i) => (
                  <div key={h.t + h.id}>
                    {(i === 0 || hits[i - 1].t !== h.t) && <div className="t-gh">{h.t}</div>}
                    <button type="button" role="option" aria-selected={i === fiAt} className="t-co" data-act={i === fiAt || undefined} onClick={() => goHit(h)}>
                      {h.t === "Places" ? <PlaceIcon of={shapeOf(x.place.get(h.id)!)} look={look} /> : <Ic n={h.t === "Documents" ? "doc" : "box"} s={14} />}<span className="t-el">{h.a}</span><span className="t-mut t-el">{h.c}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <Menu icon="filter" label={kinds.size === KINDS.length ? "All movements" : kinds.size === 1 ? KIND_LABEL[[...kinds][0]] : `${kinds.size} kinds`} on={kinds.size < KINDS.length}>
            {KINDS.map((k) => <DropdownMenuCheckboxItem key={k} checked={kinds.has(k)} onSelect={keep} onCheckedChange={() => setKinds(flip(kinds, k))}><Ic n={KIND_ICON[k]} s={14} />{KIND_LABEL[k]}<Count n={s.counts[k]} /></DropdownMenuCheckboxItem>)}
            {kinds.size < KINDS.length && <><DropdownMenuSeparator /><DropdownMenuCheckboxItem checked={false} onCheckedChange={() => setKinds(new Set(KINDS))}>Show all</DropdownMenuCheckboxItem></>}
          </Menu>
          <Menu icon="branch" label={hub ? placeName(x, hub) : "All branches"} on={!!hub}>
            <DropdownMenuRadioGroup value={hub ?? "all"} onValueChange={(v) => filter(() => setHub(v === "all" ? null : v))}>
              <DropdownMenuRadioItem value="all">All branches</DropdownMenuRadioItem>
              {x.data.places.filter((pl2) => pl2.kind === "branch").map((br) => <DropdownMenuRadioItem key={br.id} value={br.id}><Ic n="branch" s={14} />{br.name}<Count n={inHubCount(x, s.dayAll, br.id)} /></DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </Menu>
          <Menu icon="ok" label={stat.size === 3 ? "All statuses" : stat.size === 1 ? [...stat][0] : `${stat.size} statuses`} on={stat.size < 3}>
            {STATUSES.map((st) => <DropdownMenuCheckboxItem key={st} checked={stat.has(st)} onSelect={keep} onCheckedChange={() => filter(() => setStat(flip(stat, st)))}><Ic n={STATUS_ICON[st]} s={14} />{st}</DropdownMenuCheckboxItem>)}
          </Menu>
          <span className="t-sp" />
          {!hc && ctl}
          <Menu icon="layers" align="end">
            {([["flows", "Movements"], ["names", "Place names"], ["geo", "Geography names"]] as const).map(([k, l]) => <DropdownMenuCheckboxItem key={k} checked={lay[k]} onSelect={keep} onCheckedChange={() => setLay({ ...lay, [k]: !lay[k] })}>{l}</DropdownMenuCheckboxItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Map style</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={look} onValueChange={(v) => { setLook(v as Look); write(KEY.traceLook, v); }}>
              {Object.entries(LOOKS).map(([k, l]) => <DropdownMenuRadioItem key={k} value={k} onSelect={keep}>{l}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </Menu>
        </div>
        {left}{right}
        <div className="t-hint">Scroll to zoom · Drag to pan · Select a marker to see its movements</div>
        <div className="t-fl t-glass t-key">
          {SHAPES.map((k) => <span key={k}><PlaceIcon of={k} look={look} s={14} />{k}</span>)}
          {KINDS.map((k) => s.list.some((r) => r.m.kind === k) && <span key={k}><Line k={k} />{KIND_LABEL[k]}</span>)}
          {s.list.some((r) => transit(r.m)) && <span><Line />In transit</span>}{bid && <span><b>Number</b> on hand</span>}
        </div>
        <div className="t-fl t-glass t-zoom">
          <button type="button" className="icon-btn" aria-label="Zoom out" onClick={() => map.current?.zoomBy(0.6)}><Ic n="minus" /></button>
          <span className="t-ro" aria-live="polite">{zoom}%</span>
          <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => map.current?.zoomBy(1.6)}><Ic n="plus" /></button>
          <button type="button" className="icon-btn" aria-label="Fit to the movements" onClick={() => map.current?.flyHome()}><Ic n="fit" /></button>
        </div>
        <div className="t-tip t-glass" ref={tip} hidden />
        {(!land || noData) && (
          <div className="t-fl t-glass t-state" role={failed ? "alert" : "status"}>
            {noData ? <><div className="t-t"><Ic n="none" />Nothing to trace yet</div><span className="t-mut">No batches have moved.</span></>
              : failed ? <><div className="t-t"><Ic n="alert" />The map could not load</div><button type="button" className="t-btn2" onClick={() => setTries(tries + 1)}>Try again</button></>
              : <><div className="t-t">Loading the map</div><div className="t-skel" style={{ width: 200 }} /><div className="t-skel" style={{ width: 140 }} /></>}
          </div>
        )}
      </section>
    </div>
  );
}
