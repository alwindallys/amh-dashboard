// Port of amhinsight outlet/OutletRevenueTrendLineChart.tsx and OutletMovementYoYChart.tsx: same options; monthly revenue rows come in as props
import { useMemo, useState } from "react";
import { ChartCard, ChartCanvas, CURSOR, EmptyState, FONT, niceAxisScale } from "./kit";
import { MONTH_LABELS } from "./Forecast";
import { YtdChange, type DailyRevenue } from "./YoY";

const SHORT = MONTH_LABELS.map((m) => m.slice(0, 3));
const A = "#F59E0B", B = "#1F8CFF";

export type OutletRow = { year: number; month: number; revenue: number; branchTotal: number };

const formatOutletRevenue = (v: number) => v === 0 ? "Rp 0" : `Rp ${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v)}`;

const jakarta = () => {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date());
  const n = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { year: n("year"), month: n("month"), day: n("day") };
};

function useYears(rows: OutletRow[], revenueDisplay: "idr" | "percent", peakMode: boolean) {
  const years = useMemo(() => [...new Set(rows.map((r) => r.year))].sort((a, b) => b - a).map(String), [rows]);
  const [selA, setSelA] = useState<string | null>(null), [selB, setSelB] = useState<string | null>(null);
  const yearA = selA ?? years[1] ?? years[0] ?? null, yearB = selB ?? years[0] ?? null;
  const monthly = (y: string | null) => MONTH_LABELS.map((_, i) => rows.filter((r) => r.year === Number(y) && r.month === i + 1).reduce((s, r) => s + r.revenue, 0));
  const share = (y: string | null, vals: number[]) => vals.map((v, i) => { const t = rows.find((r) => r.year === Number(y) && r.month === i + 1)?.branchTotal ?? 0; return t > 0 ? v / t * 100 : 0; });
  const rawA = monthly(yearA), rawB = monthly(yearB), peak = Math.max(0, ...rawA, ...rawB);
  const pick = (y: string | null, raw: number[]) => revenueDisplay === "idr" ? raw : peakMode ? raw.map((v) => peak > 0 ? v / peak * 100 : 0) : share(y, raw);
  const formatValue = (v: number) => revenueDisplay === "percent" ? `${v.toFixed(1)}%` : formatOutletRevenue(v);
  return { years, yearA, yearB, setSelA, setSelB, rawA, rawB, dataA: pick(yearA, rawA), dataB: pick(yearB, rawB), formatValue };
}

function YearSelect({ color, value, years, onChange, label }: { color: string; value: string | null; years: string[]; onChange: (v: string) => void; label: string }) {
  return <select className="lib-year" value={value ?? ""} onChange={(e) => onChange(e.target.value)} style={{ color }} aria-label={label}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>;
}
const Pick = ({ s }: { s: ReturnType<typeof useYears> }) => <div className="lib-yoy-pick"><YearSelect color={A} value={s.yearA} years={s.years} onChange={s.setSelA} label="First year" /><span>vs</span><YearSelect color={B} value={s.yearB} years={s.years} onChange={s.setSelB} label="Second year" /></div>;

const dot = (c: string) => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c};margin-right:8px"></span>`;
const axisBase = (name: string, scale: ReturnType<typeof niceAxisScale>, fmt: (v: number) => string) => ({
  grid: { left: 24, right: 26, top: 42, bottom: 34, containLabel: true },
  yAxis: { type: "value", name, nameLocation: "end", nameGap: 16, nameTextStyle: { color: "#40516B", fontSize: 12, fontFamily: FONT, fontWeight: 400, align: "left" }, min: scale.min, interval: scale.interval, max: scale.max, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: "#D5DDE8", type: [1, 4], width: 1 } }, axisLabel: { color: "#5B6B84", fontSize: 13, fontFamily: FONT, fontWeight: 300, formatter: fmt } },
});
const tooltipBase = { appendTo: "body", borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 6, padding: [8, 14], textStyle: { fontFamily: FONT, fontSize: 14, color: "#00356E" }, extraCssText: "box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);" };

export function OutletTrend({ rows, daily, revenueDisplay = "idr", percentageMode = "branch-share", title = "Outlet trend" }: { rows: OutletRow[]; daily: DailyRevenue[]; revenueDisplay?: "idr" | "percent"; percentageMode?: "branch-share" | "peak"; title?: string }) {
  const s = useYears(rows, revenueDisplay, percentageMode === "peak"), { yearA, yearB, dataA, dataB, rawA, rawB, formatValue } = s;
  const [selected, setSelected] = useState<{ month: number; year: number } | null>(null);
  const now = jakarta();
  const ytd = (y: string | null) => daily.filter((r) => r.year === Number(y) && (r.month < now.month || (r.month === now.month && r.day <= now.day))).reduce((t, r) => t + r.revenue, 0);
  const axisName = revenueDisplay === "percent" ? percentageMode === "peak" ? "Revenue (% of peak)" : "Branch share" : "Revenue";
  const hasData = rawA.some((v) => v !== 0) || rawB.some((v) => v !== 0);

  const option = useMemo(() => {
    const scale = niceAxisScale(Math.max(0, ...dataA, ...dataB), 6);
    const peakA = dataA.indexOf(Math.max(...dataA)), peakB = dataB.indexOf(Math.max(...dataB)), cur = now.month - 1;
    const isFuture = (y: string | null, i: number) => Number(y) > now.year || (Number(y) === now.year && i > cur);
    const opacity = (y: string | null) => selected && selected.year !== Number(y) ? 0.35 : 1;
    const withPeak = (values: number[], peak: number, hasSales: boolean, y: string | null, textColor: string) => ({
      lineStyle: { width: 2, opacity: opacity(y) },
      data: values.map((value, i) => isFuture(y, i) ? null : { value, symbolSize: selected?.month === i + 1 && selected.year === Number(y) ? 11 : 7, itemStyle: { opacity: opacity(y), borderWidth: selected?.month === i + 1 && selected.year === Number(y) ? 2 : 0, borderColor: "#FFFFFF" } }),
      markPoint: { silent: true, animation: false, symbolSize: 0, emphasis: { disabled: true }, label: { show: true, position: "top", distance: 8.5, opacity: opacity(y), color: textColor, lineHeight: 14, fontSize: 12, fontWeight: 300, fontFamily: FONT, textBorderWidth: 0, textShadowBlur: 0, formatter: formatValue(values[peak]) }, data: hasSales && !isFuture(y, peak) ? [{ coord: [peak, values[peak]] }] : [] },
    });
    const curLabel = SHORT[cur], base = axisBase(axisName, scale, formatValue);
    const line = (name: string | null, fallback: string, color: string) => ({ name: name ?? fallback, type: "line", smooth: false, connectNulls: false, showSymbol: true, symbolSize: 7, itemStyle: { color }, emphasis: { scale: 1.2, lineStyle: { width: 2 } }, stateAnimation: { duration: 0 }, label: { show: false } });
    return {
      animation: true, animationDuration: 600, animationEasing: "cubicOut", color: [A, B], axisPointer: { triggerEmphasis: false },
      tooltip: {
        trigger: "axis", axisPointer: { type: "line" }, ...tooltipBase,
        formatter: (params: Array<{ name: string; dataIndex: number }>) => {
          const mi = params[0]?.dataIndex ?? 0, va = dataA[mi] ?? 0, vb = dataB[mi] ?? 0, variance = vb - va;
          const pct = va === 0 ? null : variance / Math.abs(va) * 100, vcolor = variance >= 0 ? "#047857" : "#BE123C";
          const head = `<div style="color:#00356E;font-family:Manrope,sans-serif;font-size:14px;font-weight:500;margin-bottom:6px">${MONTH_LABELS[mi] ?? params[0]?.name ?? ""}</div>`;
          const row = (y: string | null, v: number, c: string, future: boolean) => `<tr><td style="padding:1px 0;font-size:13px">${dot(c)}${y ?? "Year"}</td><td style="padding:1px 0 1px 28px;font-weight:500;font-size:13px;text-align:right">${future ? "—" : formatValue(v)}</td></tr>`;
          if (isFuture(yearA, mi) || isFuture(yearB, mi)) return `${head}<table>${row(yearA, va, A, isFuture(yearA, mi))}${row(yearB, vb, B, isFuture(yearB, mi))}</table>`;
          return `${head}<table style="width:100%;border-collapse:collapse">${row(yearA, va, A, false)}${row(yearB, vb, B, false)}</table><div style="margin-top:6px;border-top:1px solid #E2E8F0;padding-top:6px;color:${vcolor};font-size:13px">${variance > 0 ? "+" : ""}${formatValue(variance)}${revenueDisplay === "percent" || pct === null ? "" : ` (${pct > 0 ? "+" : ""}${pct.toFixed(1)}%)`}</div>`;
        },
      },
      legend: { show: false }, grid: base.grid,
      xAxis: { type: "category", data: SHORT, axisLine: { lineStyle: { color: "#E2E8F0" } }, axisTick: { show: false }, axisLabel: { color: "#4B5563", fontSize: 13, fontFamily: FONT, fontWeight: 300, margin: 10, interval: 0, hideOverlap: false, formatter: (v: string) => v === curLabel ? `{current|${v}}` : v, rich: { current: { color: B } } } },
      yAxis: base.yAxis,
      series: [
        { ...line(yearA, "Year A", A), ...withPeak(dataA, peakA, rawA.some((v) => v !== 0), yearA, "#92400E") },
        { ...line(yearB, "Year B", B), ...withPeak(dataB, peakB, rawB.some((v) => v !== 0), yearB, "#0B4A86") },
      ],
    };
  }, [dataA, dataB, rawA, rawB, yearA, yearB, revenueDisplay, formatValue, axisName, selected, now.month, now.year]);

  const onClick = (e: { componentType?: string; seriesName?: string; dataIndex?: number }) => {
    if (e.componentType !== "series" || e.dataIndex === undefined) return;
    const year = Number(e.seriesName), month = e.dataIndex + 1;
    if (Number.isFinite(year)) setSelected((c) => c?.month === month && c.year === year ? null : { month, year });
  };

  return (
    <ChartCard title={title} description="Monthly outlet revenue compared year over year." actions={<Pick s={s} />}>
      {hasData ? (
        <div className="lib-rel">
          <ChartCanvas label="Outlet revenue trend" className={CURSOR} option={option} height={360} onEvents={{ click: onClick }} />
          {yearA && yearB ? <YtdChange yearA={yearA} yearB={yearB} revenueA={ytd(yearA)} revenueB={ytd(yearB)} throughDate={`${MONTH_LABELS[now.month - 1]} ${now.day}`} /> : null}
        </div>
      ) : <EmptyState message="No monthly customer revenue is available for the selected years." />}
    </ChartCard>
  );
}

export function OutletYoY({ rows, revenueDisplay = "idr" }: { rows: OutletRow[]; revenueDisplay?: "idr" | "percent" }) {
  const s = useYears(rows, revenueDisplay, false), { yearA, yearB, dataA, dataB, rawA, rawB, formatValue } = s;
  const hasData = rawA.some((v) => v !== 0) || rawB.some((v) => v !== 0);
  const option = useMemo(() => {
    const scale = niceAxisScale(Math.max(0, ...dataA, ...dataB), 6), base = axisBase(revenueDisplay === "percent" ? "Branch share" : "Revenue", scale, formatValue);
    const label = { show: true, position: "top", color: "#40516B", fontSize: 11, fontFamily: FONT, fontWeight: 400, formatter: (p: { value: number }) => p.value > 0 ? formatValue(p.value) : "" };
    return {
      animation: true, animationDuration: 600, animationEasing: "cubicOut", color: [A, B],
      tooltip: {
        trigger: "axis", axisPointer: { type: "shadow" }, ...tooltipBase,
        formatter: (params: Array<{ name: string; dataIndex: number }>) => {
          const mi = params[0]?.dataIndex ?? 0, va = dataA[mi] ?? 0, vb = dataB[mi] ?? 0, variance = vb - va;
          const pct = va === 0 ? null : variance / Math.abs(va) * 100, vcolor = variance >= 0 ? "#047857" : "#BE123C";
          const row = (y: string | null, v: number, c: string) => `<tr><td style="padding:1px 0;font-size:13px">${dot(c)}${y ?? "Year"}</td><td style="padding:1px 0 1px 28px;font-weight:500;font-size:13px;text-align:right">${formatValue(v)}</td></tr>`;
          return `<div style="color:#00356E;font-family:Manrope,sans-serif;font-size:14px;font-weight:500;margin-bottom:6px">${MONTH_LABELS[mi] ?? params[0]?.name ?? ""}</div><table style="width:100%;border-collapse:collapse">${row(yearA, va, A)}${row(yearB, vb, B)}</table><div style="margin-top:6px;border-top:1px solid #E2E8F0;padding-top:6px;color:${vcolor};font-size:13px">${variance > 0 ? "+" : ""}${formatValue(variance)}${pct === null ? "" : ` (${pct > 0 ? "+" : ""}${pct.toFixed(1)}%)`}</div>`;
        },
      },
      legend: { show: false }, grid: base.grid,
      xAxis: { type: "category", data: SHORT, axisLine: { lineStyle: { color: "#E2E8F0" } }, axisTick: { show: false }, axisLabel: { color: "#4B5563", fontSize: 13, fontFamily: FONT, fontWeight: 300, margin: 10 } },
      yAxis: base.yAxis,
      series: [
        { name: yearA ?? "Year A", type: "bar", barWidth: "35%", barGap: "20%", itemStyle: { color: A, borderRadius: [4, 4, 0, 0] }, label, data: dataA },
        { name: yearB ?? "Year B", type: "bar", barWidth: "35%", itemStyle: { color: B, borderRadius: [4, 4, 0, 0] }, label, data: dataB },
      ],
    };
  }, [dataA, dataB, yearA, yearB, revenueDisplay, formatValue]);
  return (
    <ChartCard title="Movement YoY" description="Monthly customer revenue compared year over year." actions={<Pick s={s} />}>
      {hasData ? <ChartCanvas label="Outlet revenue year over year" className={CURSOR} option={option} height={360} /> : <EmptyState message="No monthly customer revenue is available for the selected years." />}
    </ChartCard>
  );
}

// Three years of outlet revenue; a branch total about 2.5x the outlet for the share view
export function sampleOutlet(): { rows: OutletRow[]; daily: DailyRevenue[] } {
  const y = new Date().getFullYear(), rows: OutletRow[] = [], daily: DailyRevenue[] = [];
  [y - 2, y - 1, y].forEach((year, yi) => {
    for (let m = 1; m <= 12; m++) {
      const revenue = Math.round((180 + 70 * Math.sin(m * 0.8 + yi) + yi * 25) * 1_000_000);
      rows.push({ year, month: m, revenue, branchTotal: Math.round(revenue * (2.2 + 0.1 * ((m + yi) % 4))) });
      daily.push({ year, month: m, day: 1, revenue: revenue * 0.4 }, { year, month: m, day: 20, revenue: revenue * 0.6 });
    }
  });
  return { rows, daily };
}
