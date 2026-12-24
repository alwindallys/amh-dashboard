// The Trace screen: a read-only map of what moved. Activity level (a day's movements) and batch level (one batch's whole life), chosen by the route:
// /trace, /trace/batch/<id>, /trace/place/<id>. Every click that shows something else asks the server one question (server/trace.ts); the page only shows the answer.
// The map owns the page; the cards float over it. Map drawing lives in map.ts, wording in model.ts.
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import type { RemoteContext } from "../contract";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "../components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { request } from "../api";
import { API } from "../home/store";
import { reduced } from "../app/dash";
import { swatch } from "./comet";
import { Ic, KIND_ICON, PlaceIcon, shapeOf, SHAPES, STATUS_ICON, type IconName } from "./icons";
import { TraceMap, type Layers } from "./map";
import type { Batch, Kind, Start, Status } from "./types";
import {
  addDay, askPath, byPlace, dayFull, dayLabel, daysFrom, dayShort, daySteps, drawn, fmtDay, hitsOf, KIND_LABEL, KINDS, lifeRows, MONTHS, moved, onMap, parseDay, placeName, placeType, route as routeName, shownOf,
  STATUSES, today, transit, weekdayLong, worry, type Ask, type Hit, type Row, type Shown, type Step,
} from "./model";

const f = (n: number) => n.toLocaleString("en-US");
const flip = <T,>(s: Set<T>, v: T) => { const n = new Set(s); if (!n.has(v)) n.add(v); else if (n.size > 1) n.delete(v); return n; }; // never empty
const PLAY_MAX = 40; // a longer life is shown at once: played one by one, hundreds of movements take many minutes
type Play = { ix: Map<string, number>; i: number; n: number; to: string; qty?: number; time?: string; was?: Row; tm: number; drawn(ids: Set<string>): void };

// ---- small pieces
// the key's little route: a movement kind in its colour, or in transit (dashed, any colour)
const Chip = ({ icon, cls = "", children }: { icon?: IconName; cls?: string; children: ReactNode }) => <span className={"t-lb " + cls}>{icon && <Ic n={icon} s={14} />}{children}</span>;
const StatusChip = ({ b }: { b: Batch }) => { const n = b.status === "Expiring" ? daysFrom(today(), b.expiry!) : -1; return <Chip icon={STATUS_ICON[b.status]} cls={worry(b) ? "bad" : ""}>{n < 0 ? b.status : n === 0 ? "Expires today" : `${n} day${n === 1 ? "" : "s"} left`}</Chip>; };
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

// ---- the day control, on the map's toolbar
function DateCtl({ x, day, yest, setDay }: { x: Start; day: string; yest: string; setDay: (s: string) => void }) {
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

/** The server's answer to one question. The last answer stays until the next is in, so nothing blinks; a question that is no longer asked is dropped. */
function useAnswer<T>(context: RemoteContext, path: string | null, read: (v: never) => T, missing?: () => void) {
  const [got, setGot] = useState<{ path: string; v: T } | null>(null), [failed, setFailed] = useState<string | null>(null), [tries, setTries] = useState(0);
  useEffect(() => {
    setFailed(null); if (path === null) { setGot(null); return; }
    const drop = new AbortController(), signal = AbortSignal.any([context.signal, drop.signal]);
    request({ signal, failure: context.failure }, `${API}/api/trace${path}`, { credentials: "include" }).then((r) => r.json())
      .then((v) => { if (!signal.aborted) setGot({ path, v: read(v as never) }); }, (e) => { if (signal.aborted) return; if (e.status === 404 && missing) missing(); else setFailed(path); });
    return () => drop.abort();
  }, [path, tries]); // eslint-disable-line react-hooks/exhaustive-deps -- read belongs to the path
  return { v: got?.v ?? null, busy: path !== null && got?.path !== path && failed !== path, failed: failed !== null && failed === path, again: () => setTries(tries + 1) };
}
const Loading = ({ what }: { what: string }) => <><div className="t-t">Loading the {what}</div><div className="t-skel" style={{ width: 200 }} /><div className="t-skel" style={{ width: 140 }} /></>;
const Failed = ({ what, again }: { what: string; again: () => void }) => <><div className="t-t"><Ic n="alert" />The {what} could not load</div><button type="button" className="t-btn2" onClick={again}>Try again</button></>;

export default function Trace({ context }: { context: RemoteContext }) {
  const { v, failed, again } = useAnswer(context, "", (v: Start) => v);
  if (v) return <Screen context={context} start={v} />;
  return (
    <div className="t-root"><section className="t-stage" aria-label="Trace map">
      <div className="t-fl t-glass t-state" role={failed ? "alert" : "status"}>{failed ? <Failed what="movements" again={again} /> : <Loading what="movements" />}</div>
    </section></div>
  );
}

const NOTHING: Shown = { ask: { day: "", hub: null, kinds: new Set(), stat: new Set(), plc: null, bid: null }, place: new Map(), list: [], day: null, life: null, b: null }; // until the first answer
function Screen({ context, start }: { context: RemoteContext; start: Start }) {
  const { navigate, breadcrumbs, signal } = context;
  const yest = addDay(today(), -1);
  const [day, setDayRaw] = useState(() => (yest < start.first ? start.first : yest > start.last ? start.last : yest));
  const [kinds, setKinds] = useState<Set<Kind>>(() => new Set(KINDS)), [stat, setStat] = useState<Set<Status>>(() => new Set(STATUSES)), [hub, setHub] = useState<string | null>(null);
  const [lay, setLay] = useState<Layers>({ flows: true, names: true, geo: true }), [leftOpen, setLeftOpen] = useState(false), [tab, setTab] = useState<"life" | "hold">("life");
  const [sel, setSel] = useState<string | null>(null), [hov, setHov] = useState<string | null>(null), [spot, setSpot] = useState<string | null>(null), /* a place picked in an open batch */ [q, setQ] = useState(""), [fi, setFi] = useState(0), [zoom, setZoom] = useState(100);
  const [land, setLand] = useState<string | null>(null), [failed, setFailed] = useState(0), [tries, setTries] = useState(0), [mapped, setMapped] = useState(false), [, bump] = useReducer((n: number) => n + 1, 0);
  const stage = useRef<HTMLElement>(null), chart = useRef<HTMLDivElement>(null), ov = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), rbody = useRef<HTMLDivElement>(null), lbody = useRef<HTMLDivElement>(null);
  const map = useRef<TraceMap | null>(null), pl = useRef<Play | null>(null), L = useRef<{ sel: string | null }>({ sel });
  L.current.sel = sel;

  // route: /trace  /trace/batch/<id>  /trace/place/<id>
  const seg = context.route.split(/[?#]/)[0].split("/").filter(Boolean);
  // what is asked for, and what is shown: the page and the map change together, when the answer is in; the toolbar answers at once
  const ask: Ask = { day, hub, kinds, stat, bid: seg[1] === "batch" && seg[2] ? seg[2] : null, plc: seg[1] === "place" && seg[2] ? seg[2] : null };
  const answer = useAnswer(context, askPath(ask), (v: Parameters<typeof shownOf>[1]) => shownOf(ask, v), () => navigate("/trace", { replace: true })), s = answer.v ?? NOTHING, ready = mapped && !!answer.v;
  const x = s, { bid, plc } = s.ask, { b, life } = s, steps = useMemo(() => daySteps(s, s.list), [s]), p = pl.current, atDay = s.ask.day;
  const leftShown = !bid && !plc && leftOpen, rightShown = !!(bid || plc);
  // find asks once the typing rests
  const typed = q.trim(), [words, setWords] = useState(""), found = useAnswer(context, words ? `/find?${new URLSearchParams({ q: words })}` : null, hitsOf);
  useEffect(() => { const t = setTimeout(() => setWords(typed), typed ? 150 : 0); return () => clearTimeout(t); }, [typed]);
  const hits = found.v ?? [], fiAt = Math.min(fi, Math.max(0, hits.length - 1)), settled = words === typed && !found.busy;

  // the coastline is a lazy chunk (about 175 KB)
  useEffect(() => {
    let live = true; setFailed(0);
    import("./land").then((m) => live && !signal.aborted && setLand(m.default), () => live && setFailed(1));
    return () => { live = false; };
  }, [tries, signal]);
  useEffect(() => {
    if (!land || !chart.current || !ov.current || !tip.current || !stage.current) return;
    const m = new TraceMap({ chart: chart.current, ov: ov.current, tip: tip.current, stage: stage.current }, land, {
      openPlace: (id) => navigate(`/trace/place/${id}`), openBatch: (bi, mi) => openBatchRef.current(bi, mi), roamed: () => stopPlay(), drawn: (ids) => pl.current?.drawn(ids), zoomed: setZoom,
    });
    map.current = m; setMapped(true);
    return () => { m.dispose(); map.current = null; setMapped(false); };
  }, [land]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = () => stopPlay(false); signal.addEventListener("abort", h); return () => signal.removeEventListener("abort", h); }, [signal]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the map follows what is shown; first of these effects, as the ones below aim the camera at what it holds
  const warn = useMemo(() => s.day?.warn ?? (b?.status === "Recalled" ? life!.stock.filter((h) => h.recorded).map((h) => ({ at: h.at, status: b.status, n: 1 })) : []), [s]), hold = useMemo(() => life && new Map(life.stock.filter((h) => h.qty).map((h) => [h.at, h.qty!])), [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = { index: x, rows: s.list, warn, batch: b, own: life?.own ?? [], hold, plc: plc ?? spot, hov: p ? null : hov, sel, play: p && { i: p.i, n: p.n, to: p.to, ix: p.ix, qty: p.qty, time: p.time }, lay, left: leftShown, right: rightShown };
  useEffect(() => { if (ready) map.current?.set(view); }, [ready, s, plc, spot, hov, sel, p, p?.n, lay, leftShown, rightShown]); // eslint-disable-line react-hooks/exhaustive-deps -- not for the zoom percentage, which changes with every frame of a camera move

  // ---- playing a batch or a day: its movements in order, one at a time, each lasting until its line has been drawn; the page shows what has happened so far
  function stopPlay(restore = true) { const c = pl.current; if (!c) return; clearTimeout(c.tm); pl.current = null; if (restore) setSel(null); bump(); }
  const showRow = (r: Row) => { setSel(r.id); map.current?.flyToRow(r); };
  const plays = (bt: NonNullable<typeof life>) => { const n = lifeRows(bt).filter((r) => drawn(x, r)).length; return !reduced() && n > 1 && n <= PLAY_MAX; };
  function startPlay(bt: NonNullable<typeof life>) { // a movement that was picked is shown again at the end
    let at = 0; // one that is not on the map takes the place of the next that is
    const ch = lifeRows(bt).filter((r) => drawn(x, r)); setTab("life");
    run(ch.map((row) => ({ row })), new Map(bt.rows.map((r) => [r.id, drawn(x, r) ? at++ : at])), ch.find((r) => r.id === L.current.sel));
  }
  function run(steps: Step[], ix: Play["ix"], was?: Row) {
    const c: Play = { ix, i: -1, n: 0, to: "", time: steps[0].time, was, tm: 0, drawn: (ids) => { const r = steps[c.i]?.row; if (r && ids.has(r.id)) next(300); } }; // a beat to see it arrive
    const next = (ms: number) => { clearTimeout(c.tm); c.tm = window.setTimeout(go, ms); };
    pl.current = c; setSel(null); setHov(null); setSpot(null); bump();
    const go = () => { // the camera first, where the line would not show from here; then the step
      if (pl.current !== c) return;
      const st = steps[c.i + 1]; if (!st) { stopPlay(); if (c.was) showRow(c.was); else map.current?.flyHome(); return; }
      const { row } = st, fly = (row ? map.current?.flyToStep(row) : map.current?.flyHome()) ?? 0;
      c.tm = window.setTimeout(() => { if (pl.current !== c) return; c.i++; setSel(row?.id ?? null); c.n++; c.to = row?.m.to ?? ""; c.qty = st.qty; c.time = st.time; bump(); next(lay.flows ? 4000 : 1400); }, Math.max(c.i < 0 ? 260 : 0, fly)); // the wait is only for a line that never reports, such as with movements hidden; the first step lets the old lines fade out, so its own is drawn again
    };
    go();
  }
  // the batch opens: play it once (the replay button plays it again), then go to the movement that was asked for
  useEffect(() => {
    if (!ready) return;
    setSpot(null); if (!bid) { setSel(null); setHov(null); return; }
    const bt = life!, asked = lifeRows(bt).find((r) => r.id === L.current.sel); setTab("life"); setHov(null);
    if (plays(bt)) startPlay(bt); else if (asked) map.current?.flyToRow(asked); else map.current?.flyHome();
    return () => stopPlay(false);
  }, [bid, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (ready && !bid) map.current?.flyHome(true); return () => stopPlay(); }, [ready, atDay, s.ask.hub, plc, leftShown, bid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p) rbody.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" }); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p) [...lbody.current?.querySelectorAll('[aria-current]') ?? []].at(-1)?.scrollIntoView({ block: "nearest" }); }, [p?.i]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const last = b ? `${b.name} · ${b.no}` : plc ? placeName(x, plc) : "";
    breadcrumbs([{ label: "Trace", route: "/trace" }, ...(last ? [{ label: last, route: b ? `/trace/batch/${b.id}` : `/trace/place/${plc}` }] : [])]);
  }, [bid, plc]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- actions
  function openBatch(id: string, mid: string | null = null, d?: string) {
    if (d) setDayRaw(d); setQ(""); setSel(mid); setSpot(null);
    const r = bid === id && mid ? lifeRows(life!).find((r) => r.id === mid) : null;
    if (r) { stopPlay(false); map.current?.flyToRow(r); } else navigate(`/trace/batch/${id}`);
  }
  const openBatchRef = useRef(openBatch); openBatchRef.current = openBatch;
  const home = () => navigate("/trace");
  // Escape leaves a batch or place even when focus is on the page body (e.g. after picking a find result); menus and popovers take Escape first
  useEffect(() => {
    if (!ask.bid && !ask.plc) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) navigate("/trace"); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [ask.bid, ask.plc, navigate]);
  const setDay = (d: string) => { setDayRaw(d < start.first ? start.first : d > start.last ? start.last : d); if (plc) home(); };
  const filter = (f: () => void) => { f(); if (plc) home(); };
  const pickRow = (r: Row) => { const on = sel !== r.id; setSpot(null); setSel(on ? r.id : null); if (on) map.current?.flyToRow(r); else map.current?.flyHome(); };
  const pickSpot = (id: string) => { const to = spot === id ? null : id; setSel(null); setSpot(to); map.current?.set({ ...view, sel: null, plc: to }); map.current?.flyHome(!!to); }; // the map first, as the camera aims at what it holds
  const goHit = (h: Hit) => { setQ(""); h.open.bid ? openBatch(h.open.bid, h.open.mid ?? null, h.open.day) : navigate(`/trace/place/${h.open.plc}`); };
  const hover = (id: string | null) => ({ onMouseEnter: () => setHov(id), onMouseLeave: () => setHov(null), onFocus: () => setHov(id), onBlur: () => setHov(null) });
  const clearAll = () => { setKinds(new Set(KINDS)); setStat(new Set(STATUSES)); setHub(null); if (plc) home(); };
  // a click or key skips to the end; one on a button does what that button says instead
  const halt = (t: EventTarget, key?: string) => { const c = pl.current; if (!c || ((t as Element).closest("[data-play]") && [undefined, "Enter", " "].includes(key))) return; /* the day's own button stops it by itself */ stopPlay(); if (c.was && !(t as Element).closest("button")) showRow(c.was); };

  // ---- rows
  const Act = ({ r }: { r: Row }) => (
    <button type="button" key={r.id} className={"t-item" + (p && p.ix.get(r.id)! > p.i ? " fut" : "")} aria-current={p?.ix.get(r.id) === p?.i && p?.time ? "step" : undefined} {...hover(r.id)} onClick={() => openBatchRef.current(r.b.id, r.id)}>
      <div className="t-l1"><span className="t-el" title={r.b.name}>{r.b.name}</span><span className="t-rr">{r.b.status !== "Active" && <StatusChip b={r.b} />}<span className="t-q">{f(r.m.qty)}</span></span></div>
      <div className="t-l2"><span className="t-el" title={routeName(x, r.m)}>{r.m.time && `${r.m.time} · `}{r.b.no} · {routeName(x, r.m)}</span><span className="t-chips">{transit(r.m) && <Chip icon="swap" cls="t-dash">In transit</Chip>}<Chip icon={KIND_ICON[r.m.kind]}>{KIND_LABEL[r.m.kind]}</Chip></span></div>
    </button>
  );
  const Life = ({ r }: { r: Row }) => {
    const m = r.m, tr = transit(m), fut = !!p && p.ix.get(r.id)! > p.i;
    return (
      <button type="button" key={r.id} className={"t-item t-tli" + (tr ? " tr" : "") + (fut ? " fut" : "")} aria-pressed={sel === r.id} {...hover(r.id)} onClick={() => pickRow(r)}>
        <span className="t-tn" aria-hidden="true"><Ic n={KIND_ICON[m.kind]} s={14} /></span>
        <div className="t-l1"><span className="t-el" title={routeName(x, m)}>{routeName(x, m)}</span><span className="t-q">{f(m.qty)}</span></div>
        <div className="t-l2"><span className="t-el">{KIND_LABEL[m.kind]} · {dayFull(m.day)}{m.time && `, ${m.time}`}{m.doc && ` · ${m.doc}`}{m.booked ? "" : m.arrived ? ` · arrived ${dayShort(m.arrived)}` : m.unbooked ? " · no receipt found" : ""}</span>{tr && <Chip icon="swap" cls="t-dash">In transit</Chip>}</div>
        {m.booked && <div className="t-l2"><span className="t-el">Arrived {dayShort(m.arrived!)}, booked as {m.booked}</span></div>}
      </button>
    );
  };
  const holds = ({ stock, rows }: NonNullable<typeof life>) => { // what is on its way stands under the place it is going to, and the rows that are not its ends step back, as on the map
    const tr = rows.filter((r) => transit(r.m)), way = tr.find((r) => r.id === (hov ?? sel));
    return (
      <>
        <div className="t-gtl"><span>On hand</span></div>
        {stock.map(({ at: i, qty, recorded }) => (
          <div key={i}>
            <button type="button" className="t-item t-row" aria-pressed={spot === i} data-off={(way && way.m.from !== i && way.m.to !== i) || undefined} disabled={!onMap(x, i)} onClick={() => pickSpot(i)}><span className="t-nm"><PlaceIcon of={shapeOf(x.place.get(i)!)} /><span className="t-el">{placeName(x, i)}</span></span><span className="t-rr">{qty !== recorded && <Chip icon="alert" cls="warn">Recorded {f(recorded!)}</Chip>}{qty === null ? <span className="t-mut">Stock not known</span> : <span className="t-num">{f(qty)}</span>}</span></button>
            {tr.filter((r) => r.m.to === i).map((r) => <button type="button" key={r.id} className="t-item t-row t-way" aria-pressed={sel === r.id} data-off={(way && way !== r) || undefined} disabled={!drawn(x, r)} {...hover(r.id)} onClick={() => pickRow(r)}><span className="t-el">From {placeName(x, r.m.from)} · {dayShort(r.m.day)}</span><span className="t-rr"><Chip icon="swap" cls="t-dash">In transit</Chip><span className="t-num">{f(r.m.qty)}</span></span></button>)}
          </div>))}
        {!stock.length && <Empty>Nothing on hand</Empty>}
      </>
    );
  };

  // hundreds of rows, of which a step changes a few: each is kept as it was drawn while gone, current or still to come, so the camera and the line never wait for the list
  const kept = useMemo(() => new Map<string, ReactNode>(), [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const dayRow = (r: Row) => { const k = `${r.id} ${p ? Math.sign(p.ix.get(r.id)! - p.i) : ""}`; if (!kept.has(k)) kept.set(k, Act({ r })); return kept.get(k); };

  // ---- cards
  const left = answer.v && !bid && !plc && (leftOpen ? (
    <div className="t-fl t-glass t-card t-lc">
      <div className="t-hd">
        <div className="t-hrow">{p ? <div><div className="t-ttl t-num">{p.time ?? "No time recorded"}</div><div className="t-mut t-num">{dayShort(atDay)} · {s.list.filter((r) => p.ix.get(r.id)! <= p.i).length} of {s.list.length} movements</div></div> : <div><div className="t-ttl">{weekdayLong(atDay)} {dayShort(atDay)}</div><div className="t-mut" role="status">{s.list.length} movement{s.list.length === 1 ? "" : "s"}{weekdayLong(atDay) === "Sunday" ? " · Sunday" : ""}{s.list.some((r) => r.m.time) && " · times as entered"}</div></div>}<span className="flex gap-0.5">{!reduced() && steps.steps.length > 1 && <button type="button" className="icon-btn" data-play aria-label={p ? "Stop" : "Play the day"} onClick={() => { if (p) stopPlay(); else run(steps.steps, steps.ix); }}><Ic n={p ? "stop" : "play"} /></button>}<button type="button" className="icon-btn" aria-label="Hide activity" onClick={() => setLeftOpen(false)}><Ic n="left" /></button></span></div>
        <div className="t-kk" role="group" aria-label="Movement kinds">{KINDS.map((k) => <button key={k} type="button" className="t-kb" aria-pressed={kinds.has(k)} onClick={() => setKinds(flip(kinds, k))}><Ic n={KIND_ICON[k]} s={14} />{KIND_LABEL[k]}<b>{s.day?.counts[k] ?? 0}</b></button>)}</div>
      </div>
      <div className="t-bd" ref={lbody}>{s.list.length ? s.list.map(dayRow) : <><Empty>No movements</Empty>{(kinds.size < KINDS.length || hub || stat.size < STATUSES.length) && <div className="px-2"><button type="button" className="t-btn2" onClick={clearAll}>Clear filters</button></div>}</>}</div>
    </div>
  ) : <button type="button" className="t-btn t-fl t-open" onClick={() => setLeftOpen(true)}><Ic n="route" />Activity<b className="t-num">{s.list.length}</b></button>);

  const here = s.day?.place?.held ?? [], act = here.filter((h) => worry(h.b)), gone = here.filter((h) => !worry(h.b));
  const Held = (h: (typeof here)[number]) => <button key={h.b.id} type="button" className="t-item" onClick={() => openBatch(h.b.id)}><div className="t-l1"><span className="t-el" title={h.b.name}>{h.b.name}</span><span className="t-q">{f(h.qty)}</span></div><div className="t-l2"><span className="t-el">{h.b.no}</span><StatusChip b={h.b} /></div></button>;
  const right = rightShown && (
    <div className="t-fl t-glass t-card t-rc">
      {b && life ? (
        <>
          <div className="t-hd">
            <div className="t-hrow"><span className="t-mut t-sm"><Ic n="box" s={14} /> Batch lifetime</span><span className="flex gap-0.5">{plays(life) && <button type="button" className="icon-btn" aria-label="Replay the lifetime" onClick={() => startPlay(life)}><Ic n="refresh" /></button>}<button type="button" className="icon-btn" aria-label="Close" onClick={home}><Ic n="x" /></button></span></div>
            <div className="t-dt">{b.name}</div>
            <div className="t-chips"><Chip>{b.no === "No batch" ? "No batch number" : `Batch ${b.no}`}</Chip><StatusChip b={b} /></div>
            <div className="t-tiles">
              <Tile l="On hand" v={f(life.onHand)} sub={byPlace(x, life.stock)} cls={"wide" + (worry(b) && life.onHand > 0 ? " warn" : "")} /><Tile l="In transit" v={f(life.transit)} sub={life.ways.map((w) => `${placeName(x, w.from)} → ${placeName(x, w.to)} ${f(w.qty)}`).join(" · ")} />
              <Tile l="Expiry" v={b.expiry ? dayFull(b.expiry) : "None"} sub={(() => { if (!b.expiry) return "not recorded"; const n = daysFrom(today(), b.expiry); return n >= 0 ? `in ${f(n)} days` : `${f(-n)} days ago`; })()} cls={b.status === "Expiring" ? "bad" : ""} />
            </div>
          </div>
          <div className="px-3.5 pb-1.5"><div className="seg" role="group" aria-label="Batch view"><button type="button" aria-pressed={tab === "life"} onClick={() => { setTab("life"); setSpot(null); }}>Lifetime</button><button type="button" aria-pressed={tab === "hold"} onClick={() => setTab("hold")}>On hand</button></div></div>
          <div className="t-bd" ref={rbody}>{tab === "life" ? <><div className="t-gtl"><span>{moved(life)}</span><span>Oldest first{life.rows.some((r) => r.m.time) && ", times as entered"}</span></div>{life.rows.map((r) => Life({ r }))}</> : holds(life)}</div>
          <div className="t-ft"><button type="button" className="t-btn2" onClick={home}>Back to {dayShort(day)}</button></div>
        </>
      ) : plc && s.day?.place && (
        <>
          <div className="t-hd">
            <div className="t-hrow"><span className="t-mut t-sm"><PlaceIcon of={shapeOf(x.place.get(plc)!)} /> {placeType(x.place.get(plc)!)}</span><button type="button" className="icon-btn" aria-label="Close" onClick={home}><Ic n="x" /></button></div>
            <div><div className="t-dt">{placeName(x, plc)}</div><div className="t-mut">{x.place.get(plc)!.city}</div></div>
            <div className="t-tiles"><Tile l="Movements" v={f(s.list.length)} /><Tile l="Batches" v={f(s.day.place.batches)} /><Tile l="Units in" v={f(s.day.place.in)} /><Tile l="Units out" v={f(s.day.place.out)} /></div>
          </div>
          <div className="t-bd" ref={rbody}>{act.length > 0 && <><div className="t-gtl"><span>Needs action</span><span>On hand in {placeName(x, plc)}</span></div>{act.map(Held)}</>}<div className="t-gtl"><span>{s.list.length} movements</span><span>{dayShort(atDay)}</span></div>{s.list.length ? s.list.map((r) => Act({ r })) : <Empty>No movements</Empty>}{gone.length > 0 && <><div className="t-gtl"><span>Expired</span><span>On hand in {placeName(x, plc)}</span></div>{gone.map(Held)}</>}</div>
          <div className="t-ft"><button type="button" className="t-btn2" onClick={home}>All places</button></div>
        </>
      )}
    </div>
  );

  return (
    <div className="t-root" aria-busy={answer.busy || undefined} onPointerDownCapture={(e) => halt(e.target)} onKeyDownCapture={(e) => { if (!["Tab", "Shift", "Control", "Alt", "Meta"].includes(e.key)) halt(e.target, e.key); }}>
      <section className="t-stage" ref={stage} aria-label="Trace map">
        <div className="t-chart" ref={chart} />
        <div className="t-ov" ref={ov} aria-label="Places on the map" />
        {/* toolbar */}
        <div className="t-tb">
          <div className={"t-cb" + (q.trim() ? " open" : "")}>
            <label className="t-field"><Ic n="search" />
              <input role="combobox" aria-expanded={!!q.trim()} aria-autocomplete="list" aria-label="Find a product, batch, place or document" placeholder="Find a product, batch, place or document" autoComplete="off" spellCheck={false} maxLength={100} value={q}
                onChange={(e) => { setQ(e.target.value); setFi(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setFi((fiAt + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % Math.max(1, hits.length)); }
                  else if (e.key === "Enter") { e.preventDefault(); if (settled && hits[fiAt]) goHit(hits[fiAt]); } else if (e.key === "Escape") { e.stopPropagation(); setQ(""); }
                }} />
              {q && <button type="button" className="t-x" aria-label="Clear" onClick={() => setQ("")}><Ic n="x" s={14} /></button>}
            </label>
            {q.trim() && (
              <div className="t-ml" role="listbox">
                {!hits.length ? <Empty>{found.failed ? "The search could not load" : settled ? "No results" : "Searching"}</Empty> : hits.map((h, i) => (
                  <div key={h.t + h.id}>
                    {(i === 0 || hits[i - 1].t !== h.t) && <div className="t-gh">{h.t}</div>}
                    <button type="button" role="option" aria-selected={i === fiAt} className="t-co" data-act={i === fiAt || undefined} onClick={() => goHit(h)}>
                      {h.t === "Places" ? <PlaceIcon of={shapeOf(h.place!)} /> : <Ic n={h.t === "Documents" ? "doc" : "box"} s={14} />}<span className="t-el">{h.a}</span><span className="t-mut t-el">{h.c}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          {!bid && <>{/* a batch shows its whole history, so no filter or day applies */}
          <Menu icon="filter" label={kinds.size === KINDS.length ? "All movements" : kinds.size === 1 ? KIND_LABEL[[...kinds][0]] : `${kinds.size} kinds`} on={kinds.size < KINDS.length}>
            {KINDS.map((k) => <DropdownMenuCheckboxItem key={k} checked={kinds.has(k)} onSelect={keep} onCheckedChange={() => setKinds(flip(kinds, k))}><Ic n={KIND_ICON[k]} s={14} />{KIND_LABEL[k]}<Count n={s.day?.counts[k] ?? 0} /></DropdownMenuCheckboxItem>)}
            {kinds.size < KINDS.length && <><DropdownMenuSeparator /><DropdownMenuCheckboxItem checked={false} onCheckedChange={() => setKinds(new Set(KINDS))}>Show all</DropdownMenuCheckboxItem></>}
          </Menu>
          <Menu icon="branch" label={start.branches.find((br) => br.id === hub)?.name ?? "All branches"} on={!!hub}>
            <DropdownMenuRadioGroup value={hub ?? "all"} onValueChange={(v) => filter(() => setHub(v === "all" ? null : v))}>
              <DropdownMenuRadioItem value="all">All branches</DropdownMenuRadioItem>
              {start.branches.map((br) => <DropdownMenuRadioItem key={br.id} value={br.id}><Ic n="branch" s={14} />{br.name}<Count n={s.day?.branches[br.id] ?? 0} /></DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </Menu>
          <Menu icon="ok" label={stat.size === STATUSES.length ? "All statuses" : stat.size === 1 ? [...stat][0] : `${stat.size} statuses`} on={stat.size < STATUSES.length}>
            {STATUSES.map((st) => <DropdownMenuCheckboxItem key={st} checked={stat.has(st)} onSelect={keep} onCheckedChange={() => filter(() => setStat(flip(stat, st)))}><Ic n={STATUS_ICON[st]} s={14} />{st}</DropdownMenuCheckboxItem>)}
          </Menu>
          </>}
          <span className="t-sp" />
          {!bid && <DateCtl x={start} day={day} yest={yest} setDay={setDay} />}
          <Menu icon="layers" align="end">
            {([["flows", "Movements"], ["names", "Place names"], ["geo", "Geography names"]] as const).map(([k, l]) => <DropdownMenuCheckboxItem key={k} checked={lay[k]} onSelect={keep} onCheckedChange={() => setLay({ ...lay, [k]: !lay[k] })}>{l}</DropdownMenuCheckboxItem>)}
          </Menu>
        </div>
        {left}{right}
        <div className="t-hint">Scroll to zoom · Drag to pan · Select a marker to see its movements</div>
        <div className="t-fl t-glass t-key">
          {SHAPES.map((k) => (!life || life.own.some((i) => shapeOf(x.place.get(i)!) === k)) && <span key={k}><PlaceIcon of={k} />{k}</span>)}
          {KINDS.map((k) => s.list.some((r) => r.m.kind === k && !transit(r.m)) && <span key={k}><span className="t-sw" data-k={k} dangerouslySetInnerHTML={{ __html: swatch(k) }} />{KIND_LABEL[k]}</span>)}
          {s.list.some((r) => transit(r.m)) && <span><span className="t-sw" data-k="transferred" dangerouslySetInnerHTML={{ __html: swatch("transferred", true) }} />In transit</span>}
          {bid && <span><b>Number</b> on hand at that place</span>}
        </div>
        <div className="t-fl t-glass t-zoom">
          <button type="button" className="icon-btn" aria-label="Zoom out" onClick={() => map.current?.zoomBy(0.6)}><Ic n="minus" /></button>
          <span className="t-ro" aria-live="polite">{zoom < 1000 ? `${zoom}%` : `${f(Math.round(zoom / 100))}×`}</span>
          <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => map.current?.zoomBy(1.6)}><Ic n="plus" /></button>
          <button type="button" className="icon-btn" aria-label="Fit to the movements" onClick={() => { const r = b && s.list.find((r) => r.id === sel); if (r) map.current?.flyToRow(r); else map.current?.flyHome(); }}><Ic n="fit" /></button>
        </div>
        <div className="t-tip t-glass" ref={tip} hidden />
        {(!land || !answer.v || answer.failed || start.empty) && (
          <div className="t-fl t-glass t-state" role={failed || answer.failed ? "alert" : "status"}>
            {start.empty ? <><div className="t-t"><Ic n="none" />Nothing to trace yet</div><span className="t-mut">No batches have moved.</span></>
              : answer.failed ? <Failed what="movements" again={answer.again} />
              : failed ? <Failed what="map" again={() => setTries(tries + 1)} />
              : <Loading what={land ? "movements" : "map"} />}
          </div>
        )}
      </section>
    </div>
  );
}
