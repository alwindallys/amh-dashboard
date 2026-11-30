import type { ReactNode } from "react";
import { barOption, pieOption, seriesOption, tipHead, tipRow, type LegendItem, type Option, type Row, type Series, type Table, type Tokens } from "./charts";
import {
  EXPIRY, LAST, MONTHS, MONTH_NAMES, MOVEMENTS, RISKS, STATUSES, TYPES, YEARS, compact, expiryOf, group, money, num, sum, view,
  type Cross, type Data, type Filters, type Range, type Risk, type Sale, type View,
} from "./data";
import { PANEL } from "./layout";

export type Ctx = {
  d: Data; f: Filters; range: Range; cross: Cross; t: Tokens;
  setCross: (c: Cross) => void; local: any; setLocal: (v: any) => void;
};
export type NumberSpec = { value: number; prev?: number; fmt: (v: number) => string; full: (v: number) => string; pct: boolean; tone: 1 | -1 | 0; month: string; prevMonth?: string; pressed?: boolean; toggle?: () => void };
export type Built = {
  label: string; empty?: boolean; number?: NumberSpec; option?: Option; onClick?: (p: any) => void;
  legend?: LegendItem[]; list?: ReactNode; table?: Table; controls?: ReactNode; summary?: ReactNode;
};

const M = { short: (v: number) => money(v), full: (v: number) => money(v, true) };
const N = { short: compact, full: (v: number) => num(v) };
const pct = (v: number, of: number) => (of ? ((v / of) * 100).toFixed(1) + "%" : "–");
const toggle = <K extends keyof Cross>(c: Ctx, k: K, v: Cross[K]) => c.setCross({ ...c.cross, [k]: c.cross[k] === v ? undefined : v });
const describe = (title: string, rows: Row[], f: (v: number) => string) => `${title}. ${rows.map((r) => `${r.label} ${f(r.value)}`).join(", ")}.`;
const catTable = (name: string, rows: Row[], f: (v: number) => string, unit = "Value"): Table => {
  const all = sum(rows, (r) => r.value);
  return { cols: [name, unit, "Share"], rows: rows.map((r) => [r.label, r.value, all ? +((r.value / all) * 100).toFixed(1) : 0]), fmt: [String, f, (v) => `${v}%`] };
};
const monthLabel = (i: number) => {
  const d = new Date(Date.UTC(2025, i, 1));
  return { short: d.toLocaleString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }).replace(" ", " ’"), full: d.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) };
};

function numberPanel(id: string, c: Ctx): Built {
  const def = PANEL[id], prod = new Map(c.d.products.map((p) => [p.id, p.price]));
  const risk = { noSales3: "ns3", noSales6: "ns6", exp15: "e15", exp1: "e1" }[id] as Risk | undefined;
  const v = view(c.d, c.f, c.range, c.cross, { allMonths: true, skip: risk ? "risk" : undefined });
  const m = v.asOf, live = (k: number) => v.stock.filter((s) => s.qty[k] > 0);
  const inMonth = (k: number) => v.sales.filter((s) => s.mi === k);
  const measure: Record<string, [(k: number) => number, boolean, 1 | -1 | 0]> = {
    branches: [(k) => new Set(live(k).map((s) => s.br)).size, false, 0],
    products: [(k) => new Set(live(k).map((s) => s.prod)).size, false, 0],
    stockValue: [(k) => sum(v.stock, (s) => s.qty[k] * prod.get(s.prod)!), true, 0],
    noSales3: [(k) => v.stock.filter((s) => RISKS.ns3(s, k)).length, false, -1],
    noSales6: [(k) => v.stock.filter((s) => RISKS.ns6(s, k)).length, false, -1],
    exp15: [(k) => v.stock.filter((s) => RISKS.e15(s, k)).length, false, -1],
    exp1: [(k) => v.stock.filter((s) => RISKS.e1(s, k)).length, false, -1],
    revenue: [(k) => sum(inMonth(k), (s) => s.rev), true, 1],
    outlets: [(k) => new Set(inMonth(k).map((s) => s.o)).size, false, 1],
    units: [(k) => sum(inMonth(k), (s) => s.qty), false, 1],
    revPerOutlet: [(k) => { const s = inMonth(k), n = new Set(s.map((x) => x.o)).size; return n ? sum(s, (x) => x.rev) / n : 0; }, true, 1],
  };
  const [f, isMoney, tone] = measure[id];
  const empty = id.startsWith("rev") || id === "outlets" || id === "units" ? !v.sales.length : !v.stock.length;
  const value = f(m), prev = m > 0 ? f(m - 1) : undefined, fm = isMoney ? M : N;
  return {
    label: def.title, empty,
    number: {
      value, prev, fmt: fm.short, full: fm.full, pct: isMoney, tone, month: MONTHS[m].full, prevMonth: m > 0 ? MONTHS[m - 1].short : undefined,
      pressed: risk ? c.cross.risk === risk : undefined, toggle: risk ? () => toggle(c, "risk", risk) : undefined,
    },
  };
}

function monthly(sales: Sale[], val: (s: Sale) => number) {
  const out = MONTHS.map(() => 0);
  for (const s of sales) out[s.mi] += val(s);
  return out;
}

// Two years side by side, Jan to Dec: amhinsight's OutletRevenueTrendLineChart and MovementYoYChart
function yearly(id: string, c: Ctx, units: boolean): Built {
  const a: number = c.local?.a ?? YEARS[0], b: number = c.local?.b ?? YEARS[1], fm = units ? N : M, t = c.t;
  const v = view(c.d, c.f, c.range, c.cross, { allMonths: true, skip: "month" });
  const per = monthly(v.sales, units ? (s) => s.qty : (s) => s.rev);
  const year = (y: number) => MONTH_NAMES.map((_, m) => { const i = (y - 2025) * 12 + m; return i <= LAST ? per[i] : null; });
  const A = year(a), B = year(b), sel = c.cross.month != null && MONTHS[c.cross.month].year === b ? MONTHS[c.cross.month].m : undefined;
  const series: Series[] = [
    { name: String(a), values: A, color: t.s[1], area: false },
    { name: String(b), values: B, color: t.s[0], area: !units },
  ];
  const variance = (i: number) => {
    const x = A[i], y = B[i];
    return x && y != null ? `${y >= x ? "+" : ""}${(((y - x) / x) * 100).toFixed(1)}%` : "–";
  };
  const option = seriesOption(MONTH_NAMES, series, t, fm, {
    bars: units, peak: !units, selected: sel,
    tooltip: (i) => tipHead(new Date(Date.UTC(2025, i, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" })) +
      series.map((s) => tipRow(s.color, s.name, s.values[i] == null ? "No data" : fm.full(s.values[i]!))).join("") + tipRow("transparent", "Change", variance(i)),
  });
  // Year to date compares the same months in both years
  const upto = B.reduce<number>((k, x, i) => (x == null ? k : i), -1), ytd = (s: (number | null)[]) => sum(s.slice(0, upto + 1), (x) => x ?? 0);
  const yb = ytd(B), ya = ytd(A);
  const pick = (k: "a" | "b", cur: number) => (
    <label className="dsel">
      <span className="sr">{k === "a" ? "Compare year" : "Year"}</span>
      <select value={cur} onChange={(e) => c.setLocal({ a, b, [k]: +e.target.value })}>
        {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
    </label>
  );
  return {
    label: `${PANEL[id].title}, ${b} against ${a}. Year to date ${fm.full(yb)}, ${variance(-1) && ya ? `${yb >= ya ? "up" : "down"} ${Math.abs(((yb - ya) / ya) * 100).toFixed(1)}%` : ""}.`,
    empty: !v.sales.length, option,
    onClick: (p) => { const i = (b - 2025) * 12 + p.dataIndex; if (i <= LAST) toggle(c, "month", i); },
    legend: series.map((s) => ({ label: s.name, color: s.color })),
    controls: <div className="dctl">{pick("b", b)}<span className="dctl-vs">vs</span>{pick("a", a)}</div>,
    summary: upto >= 0 && (
      <p className="dsum">
        <span>YTD {b}</span> <b>{fm.short(yb)}</b>{" "}
        {ya > 0 && a !== b && <span className={yb >= ya ? "up" : "down"}>{yb >= ya ? "↑" : "↓"} {Math.abs(((yb - ya) / ya) * 100).toFixed(1)}% vs {a}</span>}
      </p>
    ),
    table: { cols: ["Month", String(a), String(b), "Change"], rows: MONTH_NAMES.map((n, i) => [n, A[i] ?? "–", B[i] ?? "–", variance(i)]), fmt: [String, (x) => (typeof x === "number" ? fm.full(x) : x), (x) => (typeof x === "number" ? fm.full(x) : x), String] },
  };
}

// Actual revenue, a bridge from the last actual month, and three projected months: amhinsight's ForecastAreaChart
function forecast(c: Ctx): Built {
  const t = c.t, v = view(c.d, c.f, c.range, c.cross, { skip: "month" });
  const [a, b] = v.months, per = monthly(v.sales, (s) => s.rev).slice(a, b + 1);
  const recent = per.slice(-6), n = recent.length, mx = (n - 1) / 2, my = sum(recent, (x) => x) / (n || 1);
  const slope = n > 1 ? sum(recent, (y, i) => (i - mx) * (y - my)) / sum(recent, (_, i) => (i - mx) ** 2) : 0;
  const ahead = [1, 2, 3].map((k) => Math.max(0, Math.round(my + slope * (n - 1 - mx + k))));
  const focus = !!c.local?.focus, from = focus ? Math.max(0, per.length - 6) : 0;
  const idx = [...per.map((_, i) => a + i), b + 1, b + 2, b + 3].slice(from), labels = idx.map(monthLabel);
  const actual = [...per, null, null, null].slice(from), proj = [...per.map((x, i) => (i === per.length - 1 ? x : null)), ...ahead].slice(from);
  const series: Series[] = [
    { name: "Actual", values: actual, color: t.s[0], area: true },
    { name: "Forecast", values: proj, color: t.s[0], area: true, dash: true },
  ];
  const sel = c.cross.month != null ? idx.indexOf(c.cross.month) : -1;
  return {
    label: `Revenue forecast. Next three months ${ahead.map((x) => money(x)).join(", ")}.`,
    empty: !v.sales.length, option: seriesOption(labels.map((l) => l.short), series, t, M, { last: false, full: labels.map((l) => l.full), selected: sel >= 0 ? sel : undefined }),
    onClick: (p) => { const i = idx[p.dataIndex]; if (i <= LAST) toggle(c, "month", i); },
    legend: [{ label: "Actual", color: t.s[0] }, { label: "Forecast", color: t.s[0], dash: true }],
    controls: (
      <div className="dctl">
        <button type="button" className="chip" aria-pressed={focus} onClick={() => c.setLocal({ focus: !focus })}>Focus on forecast</button>
      </div>
    ),
    table: { cols: ["Month", "Actual", "Forecast"], rows: idx.map((i, k) => [labels[k].full, actual[k] ?? "–", i > b ? proj[k] ?? "–" : "–"]), fmt: [String, (x) => (typeof x === "number" ? money(x, true) : x), (x) => (typeof x === "number" ? money(x, true) : x)] },
  };
}

function expiry(c: Ctx): Built {
  const v = view(c.d, c.f, c.range, c.cross, { skip: "ex" }), price = new Map(c.d.products.map((p) => [p.id, p.price]));
  const rows = EXPIRY.map((e) => {
    const s = v.stock.filter((x) => x.qty[v.asOf] > 0 && expiryOf(x, v.asOf) === e);
    return { label: e, n: s.length, value: sum(s, (x) => x.qty[v.asOf] * price.get(x.prod)!) };
  });
  const max = Math.max(1, ...rows.map((r) => r.n));
  return {
    label: describe("Expiry window", rows.map((r) => ({ label: r.label, value: r.n })), (x) => `${num(x)} lines`),
    empty: !rows.some((r) => r.n),
    list: (
      <ul className="dexpiry">
        {rows.map((r, i) => (
          <li key={r.label}>
            <button type="button" aria-pressed={c.cross.ex === r.label} onClick={() => toggle(c, "ex", r.label)} style={{ "--c": `var(--exp-${i})`, "--w": `${(r.n / max) * 100}%` } as any}>
              <span className="dx-n"><span className="dsw" aria-hidden="true" />{r.label}</span>
              <span className="dx-v">{num(r.n)} {r.n === 1 ? "line" : "lines"}</span>
              <span className="dx-m">{money(r.value)}</span>
            </button>
          </li>
        ))}
      </ul>
    ),
    table: { cols: ["Window", "Lines", "Value"], rows: rows.map((r) => [r.label, r.n, r.value]), fmt: [String, num, (x) => money(x, true)] },
  };
}

export function build(id: string, c: Ctx): Built {
  const def = PANEL[id], t = c.t;
  if (def.type === "number") return numberPanel(id, c);
  if (id === "revTrend") return yearly(id, c, false);
  if (id === "movementYoY") return yearly(id, c, true);
  if (id === "forecast") return forecast(c);
  if (id === "expiry") return expiry(c);
  const price = new Map(c.d.products.map((p) => [p.id, p.price]));

  if (id === "movement" || id === "status") {
    const k = id === "movement" ? "mv" : "st", names = id === "movement" ? MOVEMENTS : STATUSES;
    const v = view(c.d, c.f, c.range, c.cross, { skip: k }), live = v.stock.filter((s) => s.qty[v.asOf] > 0);
    const counts = group(live, (s) => s[k], () => 1);
    const rows: Row[] = names.map((n, i) => ({ label: n, value: counts.get(n) ?? 0, color: id === "movement" ? t.s[i] : undefined }));
    const f = (x: number) => `${num(x)} lines`, sel = c.cross[k];
    const option = id === "movement"
      ? pieOption(rows, t, { short: compact, full: f }, { donut: true, selected: sel, total: num(live.length) })
      : barOption(rows, t, { short: compact, full: f }, { horizontal: true, selected: sel, color: t.s[0] });
    return {
      label: describe(def.title, rows, f), empty: !live.length, option, onClick: (p) => toggle(c, k, p.name),
      legend: id === "movement" ? rows.map((r) => ({ label: r.label, color: r.color!, value: pct(r.value, live.length), pressed: sel === r.label, onClick: () => toggle(c, k, r.label) })) : undefined,
      table: catTable(id === "movement" ? "Movement" : "Status", rows, num, "Lines"),
    };
  }

  if (id === "topStock" || id === "stockByBranch") {
    const v = view(c.d, c.f, c.range, c.cross), name = new Map([...c.d.products.map((p) => [p.id, p.name] as const), ...c.d.branches.map((b) => [b.id, b.name] as const)]);
    const by = group(v.stock, (s) => (id === "topStock" ? s.prod : s.br), (s) => s.qty[v.asOf] * price.get(s.prod)!);
    let rows: Row[] = [...by].map(([k, value]) => ({ label: name.get(k)!, value }));
    rows = id === "topStock" ? rows.sort((x, y) => y.value - x.value).slice(0, 10) : c.d.branches.filter((b) => by.has(b.id)).map((b) => ({ label: b.name, value: by.get(b.id)! }));
    return {
      label: describe(def.title, rows, (x) => money(x)), empty: !rows.some((r) => r.value),
      option: barOption(rows, t, M, { horizontal: id === "topStock", color: t.s[0], trim: 28 }),
      table: catTable(id === "topStock" ? "Product" : "Branch", rows, (x) => money(x, true)),
    };
  }

  if (id === "revByType" || id === "topOutlets") {
    const v = view(c.d, c.f, c.range, c.cross), outlet = new Map(c.d.outlets.map((o) => [o.id, o]));
    const by = group(v.sales, (s) => (id === "revByType" ? outlet.get(s.o)!.type : outlet.get(s.o)!.name), (s) => s.rev);
    const rows: Row[] = id === "revByType"
      ? TYPES.map((n, i) => ({ label: n, value: by.get(n) ?? 0, color: t.s[i] }))
      : [...by].map(([label, value]) => ({ label, value })).sort((x, y) => y.value - x.value).slice(0, 10);
    const all = sum(rows, (r) => r.value);
    return {
      label: describe(def.title, rows, (x) => money(x)), empty: !v.sales.length,
      option: id === "revByType" ? pieOption(rows, t, M, {}) : barOption(rows, t, M, { horizontal: true, color: t.s[0], trim: 28 }),
      legend: id === "revByType" ? rows.map((r) => ({ label: r.label, color: r.color!, value: pct(r.value, all) })) : undefined,
      table: catTable(id === "revByType" ? "Customer type" : "Outlet", rows, (x) => money(x, true)),
    };
  }

  // revByBranch: one line per branch; a branch keeps its colour when others are filtered out
  const v = view(c.d, c.f, c.range, c.cross, { skip: "month" }), [a, b] = v.months, labels = Array.from({ length: b - a + 1 }, (_, i) => monthLabel(a + i));
  const series: Series[] = c.d.branches.map((br, i) => ({ br, i })).filter(({ br }) => v.sales.some((s) => s.br === br.id)).map(({ br, i }) => {
    const per = monthly(v.sales.filter((s) => s.br === br.id), (s) => s.rev);
    return { name: br.name, values: per.slice(a, b + 1), color: t.s[i % t.s.length] };
  });
  const sel = c.cross.month != null && c.cross.month >= a && c.cross.month <= b ? c.cross.month - a : undefined;
  return {
    label: `${def.title}. ${series.map((s) => `${s.name} ${money(sum(s.values, (x) => x ?? 0))}`).join(", ")}.`, empty: !series.length,
    option: seriesOption(labels.map((l) => l.short), series, t, M, { last: true, full: labels.map((l) => l.full), selected: sel }),
    onClick: (p) => toggle(c, "month", a + p.dataIndex),
    legend: series.map((s) => ({ label: s.name, color: s.color })),
    table: { cols: ["Month", ...series.map((s) => s.name)], rows: labels.map((l, k) => [l.full, ...series.map((s) => s.values[k] ?? 0)]), fmt: [String, ...series.map(() => (x: number) => money(x, true))] },
  };
}
