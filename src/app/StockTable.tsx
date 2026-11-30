import { useContext, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { I } from "./icons";
import { SelCtx } from "./sel";

// The amh Work batch list: one row per product at a branch, its batches one level down (prototypes/table-work.html)
const DAY = 864e5, TODAY = new Date().setHours(0, 0, 0, 0);
type Batch = { batch: string; qty: number; exp: number };
export type Stock = { branch: string; product: string; unit: string; sku: string; batches: Batch[]; qty: number; last: number | null; exp: number; rate: number; rank: number | null; of: number };

// shortcut: product ids, names, units and branches are taken from the amhinsight database (Datasets/Clean/Master) so the sample looks like the real list: long names, ids of different lengths, mixed units
export const PRODUCTS: [string, string, string][] = [["EUROMEDICAL-03", "ETT NO. 4.0 MM", "pcs"], ["WB003", "ELASTIC CREPE BANDAGE MEDIUM 7.5 CM X 1.5 M", "pcs"], ["AURUM-04", "GLOVE SIZE \"L\"", "box"], ["NICE-01", "UNDERPAD", "pcs"], ["HONGAN-24", "FEEDING TUBE NO. 08", "pcs"], ["187930", "DUODERM PASTE 30G", "tub"], ["AWC001", "OSMONATE CALCIUM ALGINATE DRESSING 5 X 5CM", "pcs"], ["AMBUMAX-02", "SURGICAL GLOVES SIZE 6.5", "psg"], ["HOS-075", "GUEDEL AIRWAY 80 MM", "pcs"], ["AMBUMAX-19", "GLOVE STERILE FREE POWDER NO. 7.0", "psg"], ["COB051", "COHESIVE BANDAGE 2.5 CM X 4.5 M BLUE", "pcs"], ["MC1620", "MAGNUM NEEDLE 16G 20CM", "pcs"], ["HOS-093", "FEMALE CATHETER CH. 14", "pcs"], ["UNICORN-080", "DISPOSABLE TRANSFUSION SET", "pcs"], ["BARD-31", "ALL SILICONE FOLEY CATHETER CH-10", "pcs"], ["WIN-062", "CHROMIC CATGUT 1/2 CIRCLE ROUND BODIED 3/0", "pcs"], ["AWH051", "OSMOCOL HYDROCOLLOID STANDARD 15CM X 15CM", "pcs"], ["UNICORN-029", "KASA GULUNG EKONOMIS 35x80", "rol"], ["187662", "DUODERM CGF DRESSING 8X8", "pcs"], ["HOS-070", "THORARIC TROCAR & CANNULA CH-32", "pcs"], ["CFB005", "CONFORMING GAUZE BANDAGE 15 CM X 1.5 M", "pcs"], ["HOMED-13", "SIDE RAILING ( KIRI )", "pcs"], ["AWS161", "OSMOCEL SI SILICONE HYDROPOROUS FOAM SACRUM BUTTERFLY BORDERED 23 X 23 CM", "pcs"], ["MEDGA060", "DISPOSABLE INFUSION PUMP MULTIPLE FREQUENCY CBI + PCA (HXIPMFA0600515)", "pcs"], ["NWC009", "IMPERVIA ABSORBENT DRESSING WITH FLUID RESISTANT BARRIER 10 X 10 CM", "pcs"], ["UNICORN-072", "DISPOSABLE SYRINGE WITH NEEDLE 3 CC", "pcs"], ["AMBUMAX-04", "SURGICAL GLOVES SIZE 7.5", "psg"], ["177902", "AQUACEL DRESSING 10X10 CM", "pcs"]];
export const BRANCHES = ["Aceh", "Amplas", "Banjarmasin", "Balikpapan", "Bali", "Kediri", "Medan", "Makassar", "Malang", "Mataram", "Pekanbaru", "Palembang", "Surabaya", "Semarang", "Tangerang"];
// shortcut: the region of each branch, by hand; the real branch master has none (docs/adr-002)
export const REGIONS: Record<string, string> = { Aceh: "Sumatra", Amplas: "Sumatra", Medan: "Sumatra", Pekanbaru: "Sumatra", Palembang: "Sumatra", Banjarmasin: "Kalimantan", Balikpapan: "Kalimantan", Makassar: "Sulawesi", Bali: "Bali & Nusa Tenggara", Mataram: "Bali & Nusa Tenggara", Kediri: "Java", Malang: "Java", Surabaya: "Java", Semarang: "Java", Tangerang: "Java" };

const group = <T,>(l: T[], f: (o: T) => string) => {
  const m = new Map<string, T[]>();
  l.forEach((o) => { const k = f(o); m.set(k, [...(m.get(k) ?? []), o]); });
  return [...m].map(([key, l]) => ({ key, l }));
};

// shortcut: seeded sample rows so the table has something to show; the server will send the rows once the panel has an API (docs/adr-002)
function seed(): Stock[] {
  let a = 11;
  const rnd = () => ((a = (a + 0x6d2b79f5) | 0), (Math.imul(a ^ (a >>> 15), 1 | a) >>> 0) / 4294967296);
  // the real shape: a branch stocks about half the products, most with one batch (70%, up to 4 here), a few big quantities, 14% of batches already expired and few about to
  const rows = BRANCHES.flatMap((branch) => PRODUCTS.filter(() => rnd() < 0.55).map(([sku, product, unit]): Stock => {
    const r = rnd(), n = r < 0.7 ? 1 : r < 0.91 ? 2 : r < 0.97 ? 3 : 4;
    const batches = Array.from({ length: n }, () => {
      const e = rnd();
      return { batch: `${1 + Math.floor(rnd() * 9)}${"ADEGKM"[Math.floor(rnd() * 6)]}0${String(Math.floor(rnd() * 3000)).padStart(4, "0")}`, qty: rnd() < 0.03 ? 5000 + Math.floor(rnd() * 100000) : 1 + Math.floor(rnd() ** 3 * 700), exp: TODAY + (e < 0.14 ? -(30 + Math.floor(rnd() * 2000)) : e < 0.17 ? Math.floor(rnd() * 30) : 60 + Math.floor(rnd() * 1700)) * DAY };
    }).sort((x, y) => x.exp - y.exp);
    return { branch, product, unit, sku, batches, qty: batches.reduce((s, b) => s + (b.exp < TODAY ? 0 : b.qty), 0), last: rnd() < 0.08 ? null : TODAY - Math.floor(rnd() * 40) * DAY, exp: (batches.find((b) => b.exp >= TODAY) ?? batches[0]).exp, rate: 0, rank: null, of: 0 };
  }));
  rows.forEach((o) => { if (rnd() < 0.5) o.last = TODAY - (370 + Math.floor(rnd() * 200)) * DAY; }); // half have not sold for over a year
  // sold per month over the last year (none if it has not sold in that time); the rank is the branch's place among the branches that sold the same product, 1 = fastest, and ignores the filter bar so a pick never changes it
  rows.forEach((o) => { o.rate = o.last != null && TODAY - o.last < 365 * DAY ? 1 + Math.floor(rnd() ** 2 * 400) : 0; });
  PRODUCTS.forEach(([sku]) => { const s = rows.filter((o) => o.sku === sku && o.rate > 0).sort((a, b) => b.rate - a.rate); s.forEach((o, i) => { o.rank = i + 1; o.of = s.length; }); });
  return rows;
}
export const STOCK = seed();

const fmt = (n: number) => n.toLocaleString("en-US");
const date = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const plural = (n: number, w: string) => `${n} ${n === 1 ? w : w + (w.endsWith("ch") ? "es" : "s")}`;
// the place on the badge; with one seller there is nothing to compare, so no badge
const place = (o: Stock) => (o.rank == null || o.of < 2 ? "" : `#${o.rank}`);
const days = (t: number) => Math.round((t - TODAY) / DAY);
const span = (d: number) => (d < 60 ? plural(d, "day") : d < 700 ? plural(Math.round(d / 30), "month") : plural(Math.round(d / 365), "year"));
const ago = (t: number) => { const d = days(t) * -1; return d === 0 ? "Today" : d === 1 ? "Yesterday" : `${span(d)} ago`; };
const until = (d: number) => (d < 0 ? "Expired" : d === 0 ? "Today" : `${span(d)} left`);
// as amhinsight: a year or less left is red, up to a year and a half (547 days) yellow, longer is the plain text colour; expired is grey (amhinsight draws it red)
const tone = (d: number) => (d < 0 ? "k-gone" : d <= 365 ? "k-late" : d <= 547 ? "k-warn" : "");
const id = (o: Stock) => o.branch + o.sku;
const byId = new Map(STOCK.map((o) => [id(o), o]));
const OVER = 480, STEP = 16; // px of lines kept above and below the visible part; lines per step of a range
type Item = { o: Stock; b?: Batch };

// the rows as the Excel export
export const stockTable = () => ({
  cols: ["Branch", "SKU", "Product", "Quantity", "Unit", "Sales rank", "Last sale", "Nearest expiry"],
  rows: STOCK.map((o) => [o.branch, o.sku, o.product, o.qty, o.unit, place(o) ? o.rank! : "", o.last == null ? "" : date(o.last), date(o.exp)]),
});

const BYS =["Branch", "Product"] as const;
type By = (typeof BYS)[number] | "None";
type SortKey = "branch" | "sku" | "product" | "qty" | "last" | "exp";
type Sort = { key: SortKey | null; dir: 1 | -1 };

const Ic = ({ d, c = "" }: { d: string; c?: string }) => <svg className={`k-i ${c}`} viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
// the sort icon is always the same two chevrons; the chosen direction keeps its full strength and the other fades (none chosen: both, dimmed by .ar)
const Arrows = ({ dir = 0 }: { dir?: 1 | -1 | 0 }) => <svg className="k-i" viewBox="0 0 24 24" aria-hidden="true"><path className={dir === -1 ? "k-off" : undefined} d="m7 9 5-5 5 5" /><path className={dir === 1 ? "k-off" : undefined} d="m7 15 5 5 5-5" /></svg>;
const flip = (s: Set<string>, k: string) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; };
const expiry = (d: number) => <span className={tone(d)}>{until(d)}</span>;

export function StockTable() {
  const [picked, setBy] = useState<By>("Branch"), [q, setQ] = useState(""), [sort, setSort] = useState<Sort>({ key: "exp", dir: 1 });
  // the rows are the ones this person may see and the filter bar lets through, so one branch means nothing to group by and no Branch column
  const sel = useContext(SelCtx), has = (k: string, v: string) => !sel[k]?.length || sel[k].includes(v);
  const base = STOCK.filter((o) => has("br", o.branch) && has("rg", REGIONS[o.branch]) && has("pr", o.product));
  const many = new Set(base.map((o) => o.branch)).size > 1, by: By = many ? picked : "None";
  const [open, setOpen] = useState(() => new Set<string>()), [closed, setClosed] = useState(() => new Set<string>());
  const search = useRef<HTMLInputElement>(null), bodyEl = useRef<HTMLDivElement>(null);
  // Only the lines near the visible part exist: each group keeps the range of its lines [from, to) in the DOM and a stand-in as tall as the rest, so the scroll height never changes. The range moves in steps of STEP lines, so scrolling re-renders once in a while, not on every pixel.
  const [win, setWin] = useState<Record<string, [number, number]>>({}), [gap, setGap] = useState(0), [row, setRow] = useState(0), counts = useRef(new Map<string, number>());

  // Folding and unfolding is one wipe: the rows that go (or come) are a copy clipped from the bottom while everything below glides the same distance on the same curve, so the edge of the copy and the next row stay together and nothing lingers or pops.
  // A region is a group's rows or a product's batches. Only transform and clip-path move. Tables are measured from the viewport, rows from their own table, so a moved table is not added twice. Search, sort and grouping stay instant.
  type Plan = { was: Map<string, number>; out: { k: string; el: HTMLElement; y: number; x: number; w: number; h: number }[]; into: string[] };
  const plan = useRef<Plan | null>(null), live = useRef<(() => void)[]>([]);
  const top = (e: HTMLElement) => e.getBoundingClientRect().top - (e.matches("tr") ? e.closest("table")!.getBoundingClientRect().top : 0);
  const keyed = () => [...bodyEl.current!.querySelectorAll<HTMLElement>("[data-f]")];
  const want = (k: string) => counts.current.get(k) ?? byId.get(k)?.batches.length; // the lines a region has: a group's, or a product's batches
  // only a region that is wholly in the DOM is copied and wiped; one that is partly out of the window just appears or goes
  const rowsOf = (k: string) => [...bodyEl.current!.querySelectorAll<HTMLElement>("tr:not(.k-g):not(.k-sp)")].filter((r) => r.dataset.b === k || r.closest<HTMLElement>("table")!.dataset.f === k);
  // a table of its own holding copies of the rows, which can sit where they are
  const copy = (rows: HTMLElement[]) => {
    const src = rows[0].closest("table")!, t = src.cloneNode(false) as HTMLElement, tb = t.ownerDocument.createElement("tbody");
    t.removeAttribute("data-f");
    t.className = "k-t k-ghost";
    t.setAttribute("aria-hidden", "true");
    rows.forEach((r) => { const c = r.cloneNode(true) as HTMLElement; ["data-f", "data-nav", "tabindex"].forEach((a) => c.removeAttribute(a)); tb.append(c); });
    t.append(src.querySelector("colgroup")!.cloneNode(true), tb);
    return t;
  };
  const extent = (rows: HTMLElement[]) => { // top, left, width of the table and height of the rows with their gaps, as the content below moves by it
    const a = rows[0].getBoundingClientRect(), z = rows.at(-1)!.getBoundingClientRect(), t = rows[0].closest("table")!.getBoundingClientRect();
    return { y: a.top, x: t.left, w: t.width, h: z.bottom - a.top };
  };
  const change = (f: () => void, fold: string[] = [], into: string[] = []) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return f();
    const was = new Map(keyed().map((e) => [e.dataset.f!, top(e)]));
    const out = fold.flatMap((k) => { const rows = rowsOf(k); return rows.length && rows.length === want(k) ? [{ k, el: copy(rows), ...extent(rows) }] : []; });
    live.current.forEach((d) => d()); // a toggle before the last one ended: its copies go and it is not restarted, the glide continues from where things are
    bodyEl.current!.getAnimations({ subtree: true }).filter((a) => !(a instanceof CSSTransition)).forEach((a) => a.cancel());
    plan.current = { was, out, into };
    f();
  };
  useLayoutEffect(() => {
    const p = plan.current;
    plan.current = null;
    if (!p) return;
    const body = bodyEl.current!, b = body.getBoundingClientRect(), eased = { duration: 200, easing: "cubic-bezier(.77, 0, .175, 1)" };
    const els = keyed(), rel = new Map(els.map((e) => [e, (p.was.get(e.dataset.f!) ?? top(e)) - top(e)])); // before any animation starts, which would change what is measured
    const shift = (k: string) => { const e = els.find((x) => x.dataset.f === k)!; return rel.get(e)! + (e.matches("tr") ? rel.get(e.closest("table")!)! : 0); };
    const enter = p.into.flatMap((k) => { const rows = rowsOf(k); return rows.length && rows.length === want(k) ? [{ k, rows, el: copy(rows), ...extent(rows) }] : []; });
    els.forEach((e) => rel.get(e) && e.animate({ transform: [`translateY(${rel.get(e)}px)`, "none"] }, eased));
    // the copy sits where the rows were (leaving) or are (arriving, while the real rows wait hidden); it travels with its anchor and is clipped from the bottom by the height of the rows
    const wipe = (el: HTMLElement, { y, x, w }: { y: number; x: number; w: number }, transform: string[], clipPath: string[], rows: HTMLElement[] = []) => {
      el.style.cssText = `top:${y - b.top + body.scrollTop}px;left:${x - b.left + body.scrollLeft}px;width:${w}px`;
      rows.forEach((r) => (r.style.visibility = "hidden"));
      body.append(el);
      const end = () => { el.remove(); rows.forEach((r) => (r.style.visibility = "")); };
      live.current.push(end);
      el.animate({ transform, clipPath }, eased).finished.then(end, end);
    };
    live.current = [];
    p.out.forEach((o) => wipe(o.el, o, ["none", `translateY(${-shift(o.k)}px)`], ["inset(0 0 0px 0)", `inset(0 0 ${o.h}px 0)`]));
    enter.forEach((o) => wipe(o.el, o, [`translateY(${shift(o.k)}px)`, "none"], [`inset(0 0 ${o.h}px 0)`, "inset(0 0 0px 0)"], o.rows));
  });

  // Which lines of each group are near the visible part. The row, gap and header sizes are typed once in stock.css and rounded here to whole device pixels (at a fractional display scale a size like 36px lands between pixels, and rows and gaps then alternate or drift down the list). shortcut: a group's lines start one line below its top when it has a header
  const fit = () => {
    const body = bodyEl.current, first = body?.querySelector<HTMLElement>("table[data-f]"), tok = body?.closest(".stk");
    if (!body || !first || !tok) return;
    const px = (v: string) => Math.round(parseFloat(getComputedStyle(tok).getPropertyValue(v)) * devicePixelRatio) / devicePixelRatio;
    const r = px("--k-row"), g = px("--k-gap"), h = px("--k-head");
    if (!isFinite(r + g + h)) return; // the stylesheet has not arrived yet: NaN would never equal itself and re-render forever
    const s = r + g, lo = body.scrollTop - OVER, hi = body.scrollTop + body.clientHeight + OVER, next: Record<string, [number, number]> = {};
    body.querySelectorAll<HTMLElement>("table[data-f]").forEach((t) => {
      const k = t.dataset.f!, n = counts.current.get(k) ?? 0, base = t.offsetTop + (t.querySelector(".k-g") ? s : 0);
      const a = Math.min(n, Math.max(0, Math.floor((lo - base) / s))), z = Math.min(n, Math.max(0, Math.ceil((hi - base) / s)));
      next[k] = [a === n ? n : a - (a % STEP), Math.min(n, Math.ceil(z / STEP) * STEP)];
    });
    body.style.setProperty("--k-gap", g + "px");
    body.style.setProperty("--k-row", r + "px");
    body.style.setProperty("--k-head", h + "px");
    setGap(g);
    setRow(r);
    setWin((w) => { const ks = Object.keys(next); return ks.length === Object.keys(w).length && ks.every((k) => w[k]?.[0] === next[k][0] && w[k]?.[1] === next[k][1]) ? w : next; });
  };
  const fitNow = useRef(fit);
  fitNow.current = fit;
  useLayoutEffect(fit); // after every change: a fold moves the groups below it
  useLayoutEffect(() => {
    const body = bodyEl.current!, on = () => fitNow.current(), ro = new ResizeObserver(on);
    body.addEventListener("scroll", on, { passive: true });
    ro.observe(body);
    return () => { body.removeEventListener("scroll", on); ro.disconnect(); };
  }, []);

  const term = q.trim().toLowerCase(), { key, dir } = sort;
  const v = (o: Stock) => (key ? o[key] ?? (dir > 0 ? Infinity : -Infinity) : 0) as number;
  const l = base.filter((o) => !term || (o.sku + o.product + o.branch).toLowerCase().includes(term)).sort((a, b) => (v(a) > v(b) ? 1 : v(a) < v(b) ? -1 : 0) * dir);
  const gs = by === "None" ? [{ key: "", l }]
    : group(l, (o) => (by === "Product" ? o.product : o.branch));
  const keys = gs[0]?.key ? gs.map((g) => by + g.key) : null, ids = l.map(id);
  // the lines of each group, a product's batches right after it while it is open; a shut group has none
  const lines = gs.map((g) => (closed.has(by + g.key) ? [] : g.l.flatMap((o): Item[] => (open.has(id(o)) ? [{ o }, ...o.batches.map((b) => ({ o, b }))] : [{ o }]))));
  counts.current = new Map(gs.map((g, i) => [by + g.key, lines[i].length]));
  const some = keys ? keys.some((k) => !closed.has(k)) : ids.some((k) => open.has(k));
  const toggleAll = () => (keys
    ? change(() => { setClosed(new Set(some ? [...closed, ...keys] : [...closed].filter((k) => !keys.includes(k)))); if (some) setOpen(new Set([...open].filter((k) => !ids.includes(k)))); }, some ? keys.filter((k) => !closed.has(k)) : [], some ? [] : keys.filter((k) => closed.has(k)))
    : change(() => setOpen(new Set(some ? [...open].filter((k) => !ids.includes(k)) : [...open, ...ids])), some ? ids.filter((k) => open.has(k)) : [], some ? [] : ids.filter((k) => !open.has(k))));

  const hide = by === "Branch" || !many ? "branch" : by === "Product" ? "product" : "", noSku = by === "Product"; // in Product grouping the SKU is in the group title
  const cols = 7 - (hide ? 1 : 0) - (noSku ? 1 : 0);
  const text = (hide === "branch" ? 0 : 1) + (noSku ? 0 : 1) + (hide === "product" ? 0 : 1); // text columns before Quantity; the batch ID spans all of them

  const sortBy = (k: SortKey) => setSort(sort.key !== k ? { key: k, dir: 1 } : sort.dir === 1 ? { key: k, dir: -1 } : { key: null, dir: 1 });
  const th = (k: SortKey, t: string, cls = "") => (
    <th className={cls} aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className="k-hb" onClick={() => sortBy(k)}>{t}{sort.key === k ? <Arrows dir={sort.dir} /> : <span className="ar"><Arrows /></span>}</button>
    </th>
  );
  // one line of a group: a product row, or one of its batches when it is open
  const line = ({ o, b }: Item) => {
    const rid = id(o);
    if (b) return (
      <tr key={rid + "/" + b.batch} data-b={rid} data-f={rid + "/" + b.batch}><td /><td className="k-m" colSpan={text}>{b.batch}</td><td className={b.exp < TODAY ? "k-n k-q k-x" : "k-n k-q"} title={b.exp < TODAY ? "Expired, not counted in the total" : undefined}>{fmt(b.qty)} {o.unit}</td><td className="k-a" /><td className="k-n k-e" title={date(b.exp)}>{expiry(days(b.exp))}</td></tr>
    );
    const d = days(o.exp), on = open.has(rid), toggle = () => change(() => setOpen(flip(open, rid)), on ? [rid] : [], on ? [] : [rid]);
    // the extras fill the room a wide panel leaves (stock.css hides them below that): the batch count after the name in the flexible column, the quantity that expires on the nearest date before the expiry
    const cnt = <span className="k-w">{plural(o.batches.length, "batch")}</span>, near = o.batches.find((x) => x.exp >= TODAY) ?? o.batches[0];
    return (
      <tr key={rid} className="k-row" data-f={rid} data-nav tabIndex={0} aria-expanded={on} onClick={toggle} onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); toggle(); } }}
        aria-label={`${o.branch}, ${o.sku}, ${o.product}, ${fmt(o.qty)} ${o.unit} in ${plural(o.batches.length, "batch")}, ${place(o) ? `rank ${o.rank} in sales, ` : ""}nearest expiry ${until(d)}`}>
        <td className="k-xc"><Ic d="m6 9 6 6 6-6" c="k-chev" /></td>
        {hide !== "branch" && <td>{hide === "product" ? <><span className="k-nm">{o.branch}</span>{cnt}</> : o.branch}</td>}
        {!noSku && <td className="k-s">{o.sku}</td>}
        {hide !== "product" && <td><span className="k-nm">{o.product}</span>{cnt}</td>}
        <td className="k-n k-q">{fmt(o.qty)} {o.unit}</td>
        {/* the rank badge sits with the last sale: both say how this branch sells the product */}
        <td className="k-n k-a" title={o.last == null ? undefined : date(o.last)}>{place(o) && <span title={`Rank ${o.rank} of ${o.of} branches selling this product, ${fmt(o.rate)} ${o.unit} a month`} className={`k-bd ${o.rank! <= 3 ? "k-r" + o.rank : ""}`}>{place(o)}</span>}{o.last == null ? "" : ago(o.last)}</td>
        <td className="k-n k-e" title={date(o.exp)}><span className="k-w">({fmt(near.qty)} {o.unit})</span><span className="k-u">{expiry(d)}</span></td>
      </tr>
    );
  };
  // a stand-in as tall as the lines it replaces (each is the row height plus the table's spacing, minus the spacing the stand-in's own row adds)
  const room = (n: number) => n > 0 && <tr className="k-sp" aria-hidden="true"><td colSpan={cols} style={{ height: n * (row + gap) }} /></tr>;
  // arrow keys step through the rows and group headers
  const nav = (e: KeyboardEvent<HTMLElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const els = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-nav]")], i = els.indexOf(e.target as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    els[e.key === "Home" ? 0 : e.key === "End" ? els.length - 1 : Math.max(0, Math.min(els.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))].focus();
  };

  // every column always shows: each one takes a share of the panel (cqw = 1% of its width) between a floor (what its longest value needs) and its roomy size; the Product column keeps the rest and is the one that gives way
  const w = (floor: number, share: number, roomy: number) => ({ width: `clamp(${floor}px, ${share}cqw, ${roomy}px)` });
  // below the columns' floors the panel scrolls sideways instead of squeezing them; shortcut: Product's floor is 104px, the sum of the other floors is the rest
  const minWidth = 28 + 108 + 172 + 116 + (hide === "branch" ? 0 : 104) + (noSku ? 0 : 140) + (hide === "product" ? 0 : 112);
  const cg = <colgroup><col style={{ width: 28 }} />{hide === "branch" ? null : hide === "product" ? <col /> : <col style={w(104, 12, 108)} />}{noSku ? null : <col style={w(140, 12, 140)} />}{hide === "product" ? null : <col />}<col style={w(108, 13, 130)} /><col style={w(172, 16, 190)} /><col style={w(116, 18, 250)} /></colgroup>;

  return (
    <div className="covtable stk">
      <div className="k-bar" role="toolbar" aria-label="Table options">
        {many && <>
          <span className="lbl">Group by</span>
          <div className="k-seg" role="group" aria-label="Group by">
            {/* pressing the chosen one again ungroups; no segment pressed is the flat list */}
            {BYS.map((b) => <button type="button" key={b} aria-pressed={b === by} aria-label={"Group by " + b.toLowerCase()} onClick={() => setBy(b === by ? "None" : b)}>{b}</button>)}
          </div>
        </>}
        {(by !== "None" || some) && <button type="button" className="cbtn k-ib" onClick={toggleAll}>{some ? "Collapse all" : "Expand all"}<svg className="k-i k-flip" viewBox="0 0 24 24" aria-hidden="true" data-x={!some || undefined}><path d="m7 20 5-5 5 5" /><path d="m7 4 5 5 5-5" /></svg></button>}
        <label className="search">{I.search}<input ref={search} type="search" placeholder={many ? "Search SKU, product or branch" : "Search SKU or product"} aria-label={many ? "Search SKU, product or branch" : "Search SKU or product"} autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      <div className="k-body" ref={bodyEl} onKeyDown={nav}>
        {l.length ? (
          <>
            {/* shortcut: the column header and each group are separate tables with one colgroup, so a group header is pushed out by the next one (sticky stops at its own table); screen readers lose the header-to-cell link, use one table with a JS push if that matters */}
            <table className="k-t k-h" style={{ minWidth }}>
              {cg}
              <thead><tr><th><span className="k-sr">Expand</span></th>{hide !== "branch" && th("branch", "Branch")}{!noSku && th("sku", "SKU", "k-s")}{hide !== "product" && th("product", "Product")}{th("qty", "Quantity", "k-n")}{th("last", "Activity", "k-n")}{th("exp", "Expiry", "k-n")}</tr></thead>
            </table>
            {gs.map((g, gi) => {
              const k = by + g.key, shut = closed.has(k), n = counts.current.get(k)!, [a, z] = (win[k] ?? [0, 0]).map((x) => Math.min(x, n));
              return (
                <table className="k-t" key={k} data-f={k} style={{ minWidth }}>{cg}<tbody>
                  {g.key && (
                    <tr className="k-g"><th colSpan={cols}>
                      <button type="button" className="k-sec" data-nav aria-expanded={!shut} onClick={() => change(() => setClosed(flip(closed, k)), shut ? [] : [k], shut ? [k] : [])}>
                        <Ic d="m6 9 6 6 6-6" c="k-chev" /><span className="k-gt">{by === "Product" ? <>{g.l[0].sku}<span className="k-gsp" />{g.key}</> : g.key}</span><span className="k-cnt">{g.l.length}</span>
                      </button>
                    </th></tr>
                  )}
                  {room(a)}{lines[gi].slice(a, z).map(line)}{room(n - z)}
                </tbody></table>
              );
            })}
          </>
        ) : (
          <div className="k-none"><p>No stock matches.</p><button type="button" className="cbtn" onClick={() => { setQ(""); search.current?.focus(); }}>Clear search</button></div>
        )}
      </div>
    </div>
  );
}
