// The pieces Trace is made of: chips, a row of a batch's lifetime, and the key's three parts
import type { ReactNode } from "react";
import { dayFull, daysFrom, today } from "../lib/days";
import { swatch } from "./comet";
import { Ic, KIND_ICON, PlaceIcon, SHAPES, STATUS_ICON, type IconName } from "./icons";
import { KIND_LABEL, KINDS, lifeTitle, ONE_END, placeName, sourceOf, transit, worry, type Index, type Row } from "./model";
import type { Batch } from "./types";

const f = (n: number) => n.toLocaleString("en-US");
export const Chip = ({ icon, cls = "", children }: { icon?: IconName; cls?: string; children: ReactNode }) => <span className={"t-lb " + cls}>{icon && <Ic n={icon} s={12} />}{children}</span>;
export const StatusChip = ({ b }: { b: Batch }) => { const n = b.status === "Expiring" ? daysFrom(today(), b.expiry!) : -1; return <Chip icon={STATUS_ICON[b.status]} cls={worry(b) ? "bad" : ""}>{n < 0 ? b.status : n === 0 ? "Expires today" : `${n} day${n === 1 ? "" : "s"} left`}</Chip>; };
/** A quantity with the unit it is counted in, which not every product has. */
export const Qty = ({ n, of }: { n: number; of: Batch }) => <span className="t-q">{f(n)}{of.unit && <span className="t-u">{of.unit}</span>}</span>;

// a transfer has two lines in Accurate, what the sender booked out and what the receiver booked in, each with its own number. Jakarta's goods without a note of its own have only the second
const Sides = ({ r: { m, b }, cut }: { r: Row; cut?: string }) => {
  const unsent = m.from === "JKT" && !!m.arrived && !m.booked, unit = b.unit ? ` ${b.unit}` : "", other = m.gotAs ?? m.sentAs;
  return <>
    <div className="t-l2"><span className={cut}>{unsent ? "No sent line found" : <>Sent {dayFull(m.day)}{m.time && `, ${m.time}`}{m.doc && ` · ${m.doc}`}</>}</span>{transit(m) && <Chip icon="swap" cls="t-dash">In transit</Chip>}</div>
    <div className="t-l2"><span className={cut}>{m.arrived ? <>Received {dayFull(m.arrived)}{(m.booked || m.to !== "JKT") && ` · ${m.booked ?? m.doc}`}{!other && m.got !== undefined && ` · ${f(m.got)}${unit} under this batch`}</> : m.unbooked ? "No received line found" : "No received line yet"}</span></div>
    {(m.booked || other) && <div className="t-l2"><span className={cut}>Matched by us: {other ? `batch ${m.sentAs ?? b.no} sent, ${m.gotAs ?? b.no} received` : "another document number"}</span></div>}
  </>;
};
/** What a row of a batch's lifetime says. full: the picked row shows long numbers in full, and its keterangan. */
export const LifeBody = ({ r, x, full }: { r: Row; x: Index; full?: boolean }) => {
  const m = r.m, cut = full ? undefined : "t-el", src = sourceOf(x, m);
  return (
    <>
      <span className="t-tn" data-k={m.kind === "adjusted" ? undefined : m.kind} aria-hidden="true"><Ic n={KIND_ICON[m.kind]} s={12} /></span>
      <div className="t-l1"><span className="t-el" title={lifeTitle(x, m)}>{lifeTitle(x, m)}</span><Qty n={m.to ? m.qty : -m.qty} of={r.b} /></div>
      {m.kind === "transferred" ? <Sides r={r} cut={cut} /> : <div className="t-l2"><span className={cut}>{m.to || m.kind === "adjusted" || m.kind === "writeoff" ? KIND_LABEL[m.kind] : m.kind === "opening" ? "Below zero at the start" : "Went out, no receiver record"} · {dayFull(m.day)}{m.time && `, ${m.time}`}{m.doc && ` · ${m.doc}`}</span></div>}
      {m.stock && <div className="t-l2"><span className={cut}>Counted stock in {placeName(x, m.to || m.from)}: {f(m.stock[0])} → {f(m.stock[1])}{r.b.unit && ` ${r.b.unit}`}</span></div>}
      {full && m.kind === "booked" && <div className="t-l2"><span>Only {placeName(x, m.to || m.from)} recorded this. No matching transfer was found on the other side, often because it wrote another batch number or document number.</span></div>}
      {src && <div className="t-l2"><span className={cut} title={src}>{src}</span></div>}
      {full && (m.memo || m.kind === "adjusted" || m.kind === "writeoff") && <div className="t-l2"><span>{m.memo ?? "No keterangan in Accurate"}</span></div>}
    </>
  );
};

// ---- the key
export const PlacesKey = () => <div className="t-key">{SHAPES.map((k) => <span key={k}><PlaceIcon of={k} />{k}</span>)}</div>;
export const MovesKey = () => (
  <div className="t-key">
    {(["received", "opening", "transferred", "way", "delivered", "returned", "writeoff", "adjusted", "booked"] as const).map((k) => {
      const way = k === "way", kind = way ? "transferred" : k, line = KINDS.includes(kind) || ONE_END.includes(kind);
      return <span key={k} className={way ? "tr" : undefined}><span className="t-tn" data-k={kind === "adjusted" ? undefined : kind} aria-hidden="true"><Ic n={KIND_ICON[kind]} s={12} /></span>{line && <span className="t-sw" data-k={kind} dangerouslySetInnerHTML={{ __html: swatch(kind, way) }} />}{way ? "In transit" : k === "booked" ? "In or out, one side only" : KIND_LABEL[k]}</span>;
    })}
  </div>
);
export const MarksKey = () => (
  <div className="t-key">
    <span><Ic n="in" s={12} />Units in</span><span><Ic n="out" s={12} />Units out</span>
    <span><Ic n="swap" s={12} />Units on the way</span><span><Ic n={STATUS_ICON.Expiring} s={12} />Expiring in 90 days</span>
    <span><span className="t-cnt">2</span>Places on one spot</span><span><b>24</b>On hand, open batch</span>
  </div>
);
