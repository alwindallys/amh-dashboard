// Port of amhinsight stock/MonthlySalesHeatmap.tsx: same custom-series option; sales and forecast rows come in as props
import { useMemo } from "react";
import type { CustomSeriesRenderItem } from "echarts";
import { ACTUAL, ChartCard, ChartCanvas, EmptyState, FORECAST, NEGATIVE, formatNumber, formatShortUnit } from "./kit";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type SalesRow = { month: string; totalQty: number; unit: string; transactionCount: number };
export type ForecastRow = { forecastMonth: string; valueQty: number; unit: string };
type Tip = { value: number[]; kind: "actual" | "forecast" | "combined"; transactionCount?: number; byUnit?: Array<[string, number]>; actualByUnit?: Array<[string, number]>; forecastByUnit?: Array<[string, number]> };

export function Heatmap({ rows, forecasts }: { rows: SalesRow[]; forecasts: ForecastRow[] }) {
  const now = new Date();
  const currentMonthLabel = MONTHS[now.getMonth()], currentYearLabel = String(now.getFullYear());
  const { years, positiveActualCells, negativeActualCells, forecastCells, combinedCells, maxValue } = useMemo(() => {
    const yearValues = [...new Set([...rows.map((r) => Number(r.month.slice(0, 4))), ...forecasts.map((r) => Number(r.forecastMonth.slice(0, 4)))].filter(Number.isInteger))].sort((a, b) => b - a);
    const totals = new Map<string, { total: number; transactionCount: number; byUnit: Map<string, number> }>();
    const forecastTotals = new Map<string, { total: number; byUnit: Map<string, number> }>();
    const keyOf = (iso: string) => { const d = new Date(`${iso.slice(0, 10)}T00:00:00`); return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${d.getMonth()}`; };
    rows.forEach((r) => {
      const key = keyOf(r.month); if (!key) return;
      const cur = totals.get(key) ?? { total: 0, transactionCount: 0, byUnit: new Map<string, number>() };
      cur.total += r.totalQty; cur.transactionCount = Math.max(cur.transactionCount, Number(r.transactionCount) || 0);
      cur.byUnit.set(r.unit, (cur.byUnit.get(r.unit) ?? 0) + r.totalQty); totals.set(key, cur);
    });
    forecasts.forEach((r) => {
      const key = keyOf(r.forecastMonth); if (!key) return;
      const cur = forecastTotals.get(key) ?? { total: 0, byUnit: new Map<string, number>() };
      cur.total += r.valueQty; cur.byUnit.set(r.unit, (cur.byUnit.get(r.unit) ?? 0) + r.valueQty); forecastTotals.set(key, cur);
    });
    const heatmapCells = yearValues.flatMap((year, yi) => MONTHS.map((_, mi) => {
      const key = `${year}-${mi}`, value = totals.get(key), total = value?.total ?? 0;
      return {
        value: [mi, yi, total, Math.abs(total)], kind: "actual" as const, split: Boolean(total && forecastTotals.get(key)?.total),
        transactionCount: value?.transactionCount ?? 0, byUnit: value ? [...value.byUnit.entries()] : [],
        itemStyle: total !== 0 ? undefined : { color: "#F8FAFC" }, emphasis: total !== 0 ? undefined : { disabled: true },
      };
    }));
    const forecastHeatmapCells = yearValues.flatMap((year, yi) => MONTHS.flatMap((_, mi) => {
      const key = `${year}-${mi}`, value = forecastTotals.get(key);
      if (!value || value.total <= 0) return [];
      return [{ value: [mi, yi, value.total], kind: "forecast" as const, split: Boolean(totals.get(key)?.total), projectedTotal: value.total + (totals.get(key)?.total ?? 0), byUnit: [...value.byUnit.entries()] }];
    }));
    const combined = yearValues.flatMap((year, yi) => MONTHS.flatMap((_, mi) => {
      const key = `${year}-${mi}`, a = totals.get(key), f = forecastTotals.get(key);
      if (!a?.total || !f?.total) return [];
      return [{ value: [mi, yi, a.total + f.total], kind: "combined" as const, actualTotal: a.total, forecastTotal: f.total, transactionCount: a.transactionCount, actualByUnit: [...a.byUnit.entries()], forecastByUnit: [...f.byUnit.entries()] }];
    }));
    return {
      years: yearValues.map(String),
      positiveActualCells: heatmapCells.filter((c) => Number(c.value[2]) >= 0),
      negativeActualCells: heatmapCells.filter((c) => Number(c.value[2]) < 0),
      forecastCells: forecastHeatmapCells, combinedCells: combined,
      maxValue: Math.max(1, ...heatmapCells.map((c) => Math.abs(Number(c.value[2]))), ...forecastHeatmapCells.map((c) => Number(c.value[2]))),
    };
  }, [forecasts, rows]);

  const option = useMemo(() => {
    const renderCell = (cells: Array<{ value: number[]; split: boolean; projectedTotal?: number }>, side: "left" | "right", textColor: string, hoverColor: string): CustomSeriesRenderItem => (params, api) => {
      const cell = cells[params.dataIndex];
      const center = api.coord([api.value(0), api.value(1)]);
      const size = api.size?.([1, 1]) as number[];
      const gap = 1.5, x = center[0] - size[0] / 2 + gap, y = center[1] - size[1] / 2 + gap, width = size[0] - gap * 2, height = size[1] - gap * 2;
      const fill = api.visual("color") as string, total = Number(api.value(2));
      const displayTotal = cell.split ? (cell.projectedTotal ?? total) : total;
      const showLabel = total !== 0 && (!cell.split || side === "right");
      const shape = cell.split
        ? { type: "polygon" as const, shape: { points: side === "left" ? [[x, y], [x + width, y], [x, y + height]] : [[x + width, y], [x + width, y + height], [x, y + height]] } }
        : { type: "rect" as const, shape: { x, y, width, height } };
      const textX = cell.split ? x + width * (side === "left" ? 1 / 3 : 2 / 3) : center[0];
      const textY = cell.split ? y + height * (side === "left" ? 1 / 3 : 2 / 3) : center[1];
      return {
        type: "group", silent: cell.split, emphasisDisabled: total === 0,
        children: [
          { ...shape, style: { fill }, emphasis: { style: { fill, stroke: hoverColor, lineWidth: 1 } } },
          { type: "text", silent: true, style: { text: showLabel ? formatShortUnit(displayTotal) : "", x: cell.split ? center[0] : textX, y: cell.split ? center[1] : textY, fill: textColor, font: "13px Manrope, sans-serif", align: "center", verticalAlign: "middle" } },
        ],
      };
    };
    const renderCombinedCell: CustomSeriesRenderItem = (_p, api) => {
      const center = api.coord([api.value(0), api.value(1)]);
      const size = api.size?.([1, 1]) as number[];
      const gap = 1.5, fill = "rgba(0,0,0,0.001)";
      return { type: "rect", shape: { x: center[0] - size[0] / 2 + gap, y: center[1] - size[1] / 2 + gap, width: size[0] - gap * 2, height: size[1] - gap * 2 }, style: { fill }, emphasis: { style: { fill, stroke: "#00356E", lineWidth: 1 } } };
    };
    return {
      animation: false,
      tooltip: {
        trigger: "item", backgroundColor: "transparent", borderWidth: 0, padding: 0,
        textStyle: { fontFamily: "Manrope, sans-serif", fontSize: 13, color: "#475569" },
        formatter: (param: { data: Tip }) => {
          const [mi, yi, total] = param.data.value;
          const title = `${MONTHS[mi]} ${years[yi]}`;
          if (param.data.kind === "combined") {
            const av = (param.data.actualByUnit ?? []).map(([u, q]) => `${formatNumber(q)} ${u}`).join(", ");
            const fv = (param.data.forecastByUnit ?? []).map(([u, q]) => `${formatNumber(q)} ${u}`).join(", ");
            const content = `<div style="font-weight:500">${title}</div><div style="display:flex;min-width:120px;justify-content:space-between;gap:12px;margin-top:6px;font-size:13px"><span style="color:#1F8CFF">Actual</span><span style="color:#475569;font-weight:400;text-align:right">${av}</span></div><div style="display:flex;min-width:120px;justify-content:space-between;gap:12px;margin-top:4px;font-size:13px"><span style="color:${FORECAST}">Forecast</span><span style="color:#475569;font-weight:400;text-align:right">${fv}</span></div>`;
            return `<div style="background:#FFFFFF;border-radius:6px;padding:8px;box-shadow:0 2px 8px rgba(0,0,0,0.1)">${content}</div>`;
          }
          const border = param.data.kind === "forecast" ? FORECAST : total < 0 ? NEGATIVE : ACTUAL;
          let content = `<div style="font-weight:500">${title}</div>`;
          if (total === 0) content += `<div style="margin-top:4px;color:#5B6B84">No sales</div>`;
          else {
            content += (param.data.byUnit ?? []).map(([u, q]) => `<div style="color:#475569;font-size:13px;font-weight:400;margin-top:3px">${formatNumber(q)} ${u}</div>`).join("");
            if (param.data.kind === "actual") {
              const n = param.data.transactionCount ?? 0;
              content += `<div style="margin-top:6px;border-top:1px solid #E2E8F0;padding-top:6px;color:#5B6B84">${formatNumber(n)} ${n === 1 ? "transaction" : "transactions"}</div>`;
            }
          }
          return `<div style="background:#FFFFFF;border:1px solid ${border};border-radius:6px;padding:8px;box-shadow:0 2px 8px rgba(0,0,0,0.1)">${content}</div>`;
        },
        extraCssText: "box-shadow:none;",
      },
      grid: { left: 52, right: 18, top: 42, bottom: 18, containLabel: false },
      xAxis: {
        type: "category", position: "top", data: MONTHS, axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: "#4B5563", fontFamily: "Manrope, sans-serif", fontSize: 13, interval: 0, formatter: (v: string) => v === currentMonthLabel ? `{current|${v}}` : v, rich: { current: { color: "#1F8CFF" } } },
      },
      yAxis: {
        type: "category", data: years, inverse: true, axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: "#4B5563", fontFamily: "Manrope, sans-serif", fontSize: 13, formatter: (v: string) => v === currentYearLabel ? `{current|${v}}` : v, rich: { current: { color: "#1F8CFF" } } },
      },
      visualMap: [
        { show: false, seriesIndex: 0, dimension: 3, min: 1, max: maxValue, inRange: { color: ["#DBEAFE", "#60A5FA", "#1F8CFF"] }, outOfRange: { color: ["#F8FAFC"] } },
        { show: false, seriesIndex: 1, dimension: 3, min: 1, max: maxValue, inRange: { color: ["#FEE2E2", "#FCA5A5", NEGATIVE] }, outOfRange: { color: ["#FFF1F2"] } },
        { show: false, seriesIndex: 2, min: 1, max: maxValue, inRange: { color: ["#EDE9FE", "#C4B5FD", FORECAST] }, outOfRange: { color: ["#F5F3FF"] } },
      ],
      series: [
        { type: "custom", name: "Actual", data: positiveActualCells, encode: { x: 0, y: 1 }, renderItem: renderCell(positiveActualCells, "left", "#475569", "#1F8CFF") },
        { type: "custom", name: "Negative actual", data: negativeActualCells, encode: { x: 0, y: 1 }, renderItem: renderCell(negativeActualCells, "left", "#475569", NEGATIVE) },
        { type: "custom", name: "Forecast", data: forecastCells, encode: { x: 0, y: 1 }, renderItem: renderCell(forecastCells, "right", "#475569", FORECAST) },
        { type: "custom", name: "Actual + Forecast", data: combinedCells, encode: { x: 0, y: 1 }, renderItem: renderCombinedCell, z: 3 },
      ],
    };
  }, [combinedCells, currentMonthLabel, currentYearLabel, forecastCells, maxValue, negativeActualCells, positiveActualCells, years]);

  return (
    <ChartCard title="Movement history" description="Actual sales and forecast quantity by year and month.">
      {years.length > 0 ? <ChartCanvas label="Movement history heatmap" option={option} height={60 + years.length * 45} /> : <EmptyState message="No recorded monthly sales." />}
    </ChartCard>
  );
}

// Three years of monthly sales up to last month (one negative month), plus six forecast months
export function sampleHeatmap(): { rows: SalesRow[]; forecasts: ForecastRow[] } {
  const now = new Date(), iso = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const rows: SalesRow[] = [], forecasts: ForecastRow[] = [];
  const at = (i: number) => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return [d.getFullYear(), d.getMonth()] as const; };
  for (let i = 1; i <= 30; i++) {
    const [y, m] = at(i), qty = Math.round(24000 + 9000 * Math.sin(i * 0.9) + (30 - i) * 450);
    rows.push({ month: iso(y, m), totalQty: i === 17 ? -1800 : qty, unit: "Box", transactionCount: 120 + ((i * 37) % 90) });
  }
  const [cy, cm] = [now.getFullYear(), now.getMonth()];
  rows.push({ month: iso(cy, cm), totalQty: 18400, unit: "Box", transactionCount: 96 });
  for (let k = 0; k < 6; k++) { const d = new Date(cy, cm + k, 1); forecasts.push({ forecastMonth: iso(d.getFullYear(), d.getMonth()), valueQty: 43000 + k * 2100, unit: "Box" }); }
  return { rows, forecasts };
}
