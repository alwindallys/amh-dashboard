// Port of amhinsight stock/MovementYoYChart.tsx + YtdRevenueChangeSummary: same option; monthly rows come in as props
import { useMemo, useState } from "react";
import { ChartCard, ChartCanvas, CURSOR, EmptyState, FONT, formatShortUnit, niceAxisScale } from "./kit";
import { MONTH_LABELS } from "./Forecast";

const SHORT = MONTH_LABELS.map((m) => m.slice(0, 3));
const A = "#F59E0B", B = "#1F8CFF";

export type YoYRow = { year: number; month: number; totalQty: number; unit: string; totalRevenue: number; branchRevenue: number };
export type DailyRevenue = { year: number; month: number; day: number; revenue: number };

export function YtdChange({ yearA, yearB, revenueA, revenueB, throughDate }: { yearA: string; yearB: string; revenueA: number; revenueB: number; throughDate: string }) {
  const diff = revenueB - revenueA, pct = revenueA === 0 ? null : diff / Math.abs(revenueA) * 100;
  const value = pct === null ? "N/A" : `${pct > 0 ? "+" : pct < 0 ? "-" : ""}${Math.abs(pct).toFixed(1)}%`;
  return <span className={`lib-ytd ${diff > 0 ? "up" : diff < 0 ? "down" : ""}`} aria-label={`YTD revenue change through ${throughDate}, ${yearB} vs ${yearA}: ${value}`}>{value}</span>;
}

export function YoY({ data, daily, revenueDisplay = "quantity" }: { data: YoYRow[]; daily: DailyRevenue[]; revenueDisplay?: "quantity" | "percent" }) {
  const displayMode = revenueDisplay === "percent" ? "revenue-share" : "quantity";
  const [selA, setSelA] = useState<string | null>(null), [selB, setSelB] = useState<string | null>(null);

  const years = useMemo(() => [...new Set(data.map((d) => d.year))].sort((a, b) => b - a).map(String), [data]);
  const yearA = selA ?? years[1] ?? null, yearB = selB ?? years[0] ?? null;
  const byYear = useMemo(() => {
    const m = new Map<number, Map<number, { qty: number; revenue: number; branchRevenue: number; units: Map<string, number> }>>();
    data.forEach((d) => {
      const months = m.get(d.year) ?? new Map(); m.set(d.year, months);
      const cur = months.get(d.month) ?? { qty: 0, revenue: 0, branchRevenue: 0, units: new Map<string, number>() };
      cur.qty += d.totalQty; cur.revenue += d.totalRevenue; cur.branchRevenue = Math.max(cur.branchRevenue, d.branchRevenue);
      cur.units.set(d.unit, (cur.units.get(d.unit) ?? 0) + d.totalQty); months.set(d.month, cur);
    });
    return m;
  }, [data]);
  const maxRevenue = Math.max(0, ...[yearA, yearB].flatMap((y) => [...(byYear.get(Number(y))?.values() ?? [])].map((v) => v.branchRevenue)));
  const series = (y: string | null) => MONTH_LABELS.map((_, i) => {
    const c = byYear.get(Number(y))?.get(i + 1);
    return displayMode === "quantity" ? c?.qty ?? 0 : maxRevenue > 0 ? ((c?.revenue ?? 0) / maxRevenue) * 100 : 0;
  });
  const dataA = series(yearA), dataB = series(yearB);

  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date());
  const throughMonth = Number(parts.find((p) => p.type === "month")?.value), throughDay = Number(parts.find((p) => p.type === "day")?.value);
  const ytd = (y: string | null) => daily.filter((r) => r.year === Number(y) && (r.month < throughMonth || (r.month === throughMonth && r.day <= throughDay))).reduce((s, r) => s + r.revenue, 0);

  const option = useMemo(() => {
    const yScale = niceAxisScale(Math.max(...dataA, ...dataB, 0), 6);
    const curLabel = SHORT[throughMonth - 1];
    const fmt = (v: number) => displayMode === "quantity" ? formatShortUnit(v) : `${v.toFixed(1)}%`;
    const label = { show: true, position: "top", color: "#40516B", fontSize: 11, fontFamily: FONT, fontWeight: 400, formatter: (p: { value: number }) => fmt(p.value) };
    return {
      animation: true, animationDuration: 600, animationEasing: "cubicOut", color: [A, B],
      tooltip: {
        trigger: "axis", axisPointer: { type: "shadow" }, borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 6, padding: [8, 14],
        textStyle: { fontFamily: FONT, fontSize: 14, color: "#00356E" },
        formatter: (params: Array<{ seriesName: string; value: number; name: string; color: string; dataIndex: number }>) => {
          const mi = params[0]?.dataIndex ?? 0, full = MONTH_LABELS[mi] ?? params[0]?.name ?? "";
          const pa = params.find((p) => p.seriesName === yearA), pb = params.find((p) => p.seriesName === yearB);
          const va = pa?.value ?? 0, vb = pb?.value ?? 0, ca = pa?.color ?? A, cb = pb?.color ?? B;
          const variance = vb - va, pctVar = va !== 0 ? (variance / va) * 100 : null, sign = variance >= 0 ? "+" : "-", vcolor = variance >= 0 ? "#047857" : "#BE123C";
          const dot = (c: string) => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c};margin-right:8px"></span>`;
          const ua = byYear.get(Number(yearA))?.get(mi + 1)?.units, ub = byYear.get(Number(yearB))?.get(mi + 1)?.units;
          const units = [...new Set([...(ua?.keys() ?? []), ...(ub?.keys() ?? [])])];
          const row = (year: string | null, color: string, total: number, um: Map<string, number> | undefined) => {
            if (displayMode === "revenue-share") return `<tr><td style="padding:2px 0 4px;font-size:13px">${dot(color)}${year}</td><td style="padding:2px 0 4px 28px;font-weight:500;font-size:13px;text-align:right">${fmt(total)}</td></tr>`;
            if (units.length > 1) {
              const ur = units.map((u) => `<tr><td style="padding:1px 0 1px 16px;color:#5B6B84;font-size:13px">${u}</td><td style="padding:1px 0 1px 28px;font-weight:500;font-size:13px;text-align:right">${formatShortUnit(um?.get(u) ?? 0)}</td></tr>`);
              return `<tr><td style="padding:2px 0 4px;font-size:13px">${dot(color)}${year}</td><td style="padding:2px 0 4px 28px;font-weight:500;font-size:13px;text-align:right">${formatShortUnit(total)}</td></tr><tr><td colspan="2" style="padding:0"><table style="width:100%;border-collapse:collapse">${ur.join("")}</table></td></tr>`;
            }
            const unit = units[0] ?? "";
            return `<tr><td style="padding:1px 0;font-size:13px">${dot(color)}${year}</td><td style="padding:1px 0 1px 28px;font-weight:500;font-size:13px;text-align:right">${formatShortUnit(total)}${unit ? ` ${unit}` : ""}</td></tr>`;
          };
          let variant = "";
          if (variance !== 0 || pctVar !== null) {
            variant = `<div style="margin-top:6px;border-top:1px solid #E2E8F0;padding-top:6px;color:${vcolor};font-size:13px">${sign}${displayMode === "quantity" ? formatShortUnit(Math.abs(variance)) : `${Math.abs(variance).toFixed(1)} pp`}`;
            if (displayMode === "quantity" && pctVar !== null) variant += ` (${sign}${Math.abs(pctVar).toFixed(1)}%)`;
            variant += `</div>`;
          }
          return `<div style="color:#00356E;font-family:Manrope,sans-serif;font-size:14px;font-weight:500;margin-bottom:6px">${full}</div><table style="width:100%;border-collapse:collapse">${row(yearA, ca, va, ua)}${row(yearB, cb, vb, ub)}</table>${variant}`;
        },
        extraCssText: "box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);",
      },
      legend: { show: false },
      grid: { left: 24, right: 26, top: 42, bottom: 34, containLabel: true },
      xAxis: {
        type: "category", data: SHORT, boundaryGap: true, axisLine: { lineStyle: { color: "#E2E8F0" } }, axisTick: { show: false },
        axisLabel: { color: "#4B5563", fontSize: 13, fontFamily: FONT, fontWeight: 300, rotate: 0, margin: 10, formatter: (v: string) => v === curLabel ? `{current|${v}}` : v, rich: { current: { color: B } } },
      },
      yAxis: {
        type: "value", name: displayMode === "quantity" ? "Quantity" : "Scaled revenue", nameLocation: "end", nameGap: 16,
        nameTextStyle: { color: "#40516B", fontSize: 12, fontFamily: FONT, fontWeight: 400, align: "left" },
        min: yScale.min, interval: yScale.interval, max: yScale.max, axisLine: { show: false }, axisTick: { show: false },
        splitLine: { lineStyle: { color: "#D5DDE8", type: [1, 4], width: 1 } },
        axisLabel: { color: "#5B6B84", fontSize: 13, fontFamily: FONT, fontWeight: 300, formatter: (v: number) => displayMode === "quantity" ? formatShortUnit(v) : `${v}%` },
      },
      series: [
        { name: yearA ?? "Year A", type: "bar", barWidth: "35%", barGap: "20%", itemStyle: { color: A, borderRadius: [4, 4, 0, 0] }, emphasis: { itemStyle: { color: A } }, label, data: dataA },
        { name: yearB ?? "Year B", type: "bar", barWidth: "35%", itemStyle: { color: B, borderRadius: [4, 4, 0, 0] }, emphasis: { itemStyle: { color: B } }, label, data: dataB },
      ],
    };
  }, [dataA, dataB, yearA, yearB, byYear, displayMode, throughMonth]);

  const picker = (value: string | null, set: (v: string | null) => void, color: string, name: string) => (
    <select className="lib-year" value={value ?? ""} onChange={(e) => set(e.target.value)} style={{ color }} aria-label={name}>
      {years.map((y) => <option key={y} value={y}>{y}</option>)}
    </select>
  );

  return (
    <ChartCard title="Movement YoY" description="Monthly movement compared year over year."
      actions={<div className="lib-yoy-pick">{picker(yearA, setSelA, A, "First year")}<span>vs</span>{picker(yearB, setSelB, B, "Second year")}</div>}>
      {dataA.some((v) => v > 0) || dataB.some((v) => v > 0) ? (
        <div className="lib-rel">
          <ChartCanvas label="Movement year over year" className={CURSOR} option={option} height={360} />
          {yearA && yearB ? <YtdChange yearA={yearA} yearB={yearB} revenueA={ytd(yearA)} revenueB={ytd(yearB)} throughDate={`${MONTH_LABELS[throughMonth - 1]} ${throughDay}`} /> : null}
        </div>
      ) : <EmptyState />}
    </ChartCard>
  );
}

export function sampleYoY(): { data: YoYRow[]; daily: DailyRevenue[] } {
  const y = new Date().getFullYear(), data: YoYRow[] = [], daily: DailyRevenue[] = [];
  [y - 2, y - 1, y].forEach((year, yi) => {
    for (let m = 1; m <= 12; m++) {
      const qty = Math.round(22000 + 8000 * Math.sin(m * 0.7 + yi) + yi * 3500);
      data.push({ year, month: m, totalQty: Math.round(qty * 0.7), unit: "Box", totalRevenue: qty * 41, branchRevenue: 1_900_000 });
      data.push({ year, month: m, totalQty: Math.round(qty * 0.3), unit: "Pcs", totalRevenue: 0, branchRevenue: 1_900_000 });
      daily.push({ year, month: m, day: 1, revenue: qty * 18 }, { year, month: m, day: 20, revenue: qty * 23 });
    }
  });
  return { data, daily };
}
