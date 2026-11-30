// Port of amhinsight stock/ForecastAreaChart.tsx: same option; the monthly summary comes in as props instead of API rows
import { useEffect, useMemo, useState } from "react";
import { ACTUAL, ChartCard, ChartCanvas, CURSOR, EmptyState, FONT, FORECAST, INK, formatShortUnit, niceAxisScale } from "./kit";

export const MONTH_LABELS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT: Record<string, string> = Object.fromEntries(MONTH_LABELS.map((m) => [m, m.slice(0, 3)]));

export type ForecastMonth = {
  month: string; year: string; units: string[]; qtyByUnit: Map<string, number>;
  actual: number; bridge: number; forecast: number; forecastCount: number; actualShare: number; forecastShare: number;
};

const MONTH_SIZE = 13, YEAR_BOTTOM = 20, AXIS_BOTTOM = 46;
const tooltipFont = { fontFamily: FONT, fontSize: 14, color: INK };

export function Forecast({ summary, revenueDisplay = "quantity" }: { summary: ForecastMonth[]; revenueDisplay?: "quantity" | "percent" }) {
  const [focus, setFocus] = useState<"actual" | "forecast" | null>(null);
  const [reduced, setReduced] = useState(false);
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (reduced || animated || summary.length === 0) return;
    const t = window.setTimeout(() => setAnimated(true), 650);
    return () => window.clearTimeout(t);
  }, [summary.length, animated, reduced]);

  const now = useMemo(() => {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", year: "numeric", month: "numeric" }).formatToParts(new Date());
    return { year: Number(parts.find((p) => p.type === "year")?.value), month: Number(parts.find((p) => p.type === "month")?.value) - 1 };
  }, []);
  const startIndex = useMemo(() => summary.findIndex((item) => {
    const mi = MONTH_LABELS.indexOf(item.month);
    const after = Number(item.year) > now.year || (Number(item.year) === now.year && mi > now.month);
    return after && (item.forecastCount > 0 || item.forecast > 0) && item.actual <= 0 && item.bridge <= 0;
  }), [summary, now]);
  const forecastMonthCount = startIndex < 0 ? 0 : summary.slice(startIndex).filter((i) => i.forecastCount > 0 || i.forecast > 0).length;
  const centerLegend = forecastMonthCount >= 4 || startIndex / Math.max(summary.length, 1) >= 0.75;

  const option = useMemo(() => {
    const valueFormat = (v: number) => revenueDisplay === "percent" ? `${v.toFixed(1)}%` : formatShortUnit(v);
    const animate = !reduced && !animated;
    const labels = summary.map((i) => i.month);
    const currentMonth = MONTH_LABELS[now.month], currentYear = String(now.year);
    const yearLabels = [...new Set(summary.map((i) => i.year).filter(Boolean))].map((year) => {
      const years = summary.map((e) => e.year), a = years.indexOf(year), b = years.lastIndexOf(year);
      return { type: "text", left: `${((a + b + 1) / (2 * summary.length)) * 100}%`, bottom: YEAR_BOTTOM, style: { text: year, fill: "#4B5563", font: `300 13px Manrope, sans-serif`, align: "center" }, silent: true };
    });
    const maxVisible = summary.reduce((m, i) => Math.max(m, revenueDisplay === "percent" ? i.actualShare : i.actual, revenueDisplay === "percent" ? i.forecastShare : i.forecast), 0);
    const yScale = niceAxisScale(maxVisible, 3);
    const actualOpacity = focus === null || focus === "actual" ? 1 : 0.55;
    const forecastOpacity = focus === null || focus === "forecast" ? 1 : 0.55;
    const lineStart = startIndex >= 0 ? startIndex : null;
    const actualSeries = summary.map((item, i) => {
      if (startIndex >= 0 && i >= startIndex) return null;
      const value = revenueDisplay === "percent" ? item.actualShare : item.actual > 0 ? item.actual : item.bridge > 0 ? item.bridge : 0;
      return { value, symbolSize: 10, label: { opacity: actualOpacity }, itemStyle: { color: item.bridge > 0 && item.actual <= 0 ? FORECAST : ACTUAL, opacity: actualOpacity } };
    });
    const forecastSeries = summary.map((item, i) => {
      if (startIndex < 0 || i < startIndex) return null;
      const value = revenueDisplay === "percent" ? item.forecastShare : item.forecast;
      if (value <= 0 && item.forecastCount === 0) return null;
      return { value, symbolSize: 10, label: { opacity: forecastOpacity }, itemStyle: { color: FORECAST, opacity: forecastOpacity } };
    });
    const connector = startIndex > 0
      ? summary.map((_, i) => i === startIndex - 1 ? { value: actualSeries[i]?.value ?? null, symbolSize: 0, itemStyle: { opacity: 0 } }
        : i === startIndex ? { value: forecastSeries[i]?.value ?? null, symbolSize: 0, itemStyle: { opacity: 0 } } : null)
      : [];
    const peaks = new Map<string, { index: number; value: number; isForecast: boolean }>();
    summary.forEach((item, i) => {
      const isForecast = startIndex >= 0 && i >= startIndex;
      const value = isForecast ? (revenueDisplay === "percent" ? item.forecastShare : item.forecast) : actualSeries[i]?.value ?? 0;
      if (value > 0 && value > (peaks.get(item.year)?.value ?? 0)) peaks.set(item.year, { index: i, value, isForecast });
    });
    const peakLabels = (isForecast: boolean) => ({
      silent: true, animation: false, symbolSize: 0, emphasis: { disabled: true },
      label: {
        show: true, position: "top", distance: 8.5, color: isForecast ? "#4C3685" : "#0B4A86", opacity: isForecast ? forecastOpacity : actualOpacity,
        lineHeight: 14, fontSize: 12, fontWeight: 300, fontFamily: FONT, textBorderWidth: 0, textShadowBlur: 0, formatter: (p: { value: number }) => valueFormat(p.value),
      },
      data: [...peaks.values()].filter((p) => p.isForecast === isForecast).map((p) => ({ coord: [p.index, p.value], value: p.value })),
    });
    const area = (rgb: string, a0: number, a1: number, opacity: number) => ({
      color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: `rgba(${rgb},${a0})` }, { offset: 1, color: `rgba(${rgb},${a1})` }] }, opacity,
    });
    return {
      animation: animate, animationDuration: animate ? 600 : 0, animationDurationUpdate: 0, animationEasing: "cubicOut", animationEasingUpdate: "cubicOut",
      color: [ACTUAL, FORECAST, FORECAST],
      tooltip: {
        trigger: "axis", axisPointer: { type: "line", lineStyle: { color: "#CBD5E1", type: [4, 4], width: 1.2 } },
        backgroundColor: "transparent", borderWidth: 0, padding: 0, textStyle: tooltipFont,
        formatter: (params: Array<{ seriesName: string; value: number; dataIndex: number }>) => {
          const first = params.find((e) => e.value !== null && e.value !== undefined) ?? params[0];
          const preferred = first && startIndex >= 0 && first.dataIndex >= startIndex ? "Forecast" : "Actual";
          const param = params.find((e) => e.seriesName === preferred && e.value !== null && e.value !== undefined) ?? first;
          if (!param) return "";
          const item = summary[param.dataIndex];
          const title = [labels[param.dataIndex], item?.year].filter(Boolean).join(" ");
          const unitList = item?.units ?? [];
          const border = param.seriesName === "Forecast" ? FORECAST : ACTUAL;
          let content: string;
          if (revenueDisplay === "percent") {
            content = `<div style="color:#00356E;font-family:Manrope,sans-serif;font-size:13px;font-weight:400">${title}</div><div style="color:#00356E;font-size:13px;font-weight:400">Scaled revenue: ${valueFormat(Number(param.value ?? 0))}</div>`;
          } else if (unitList.length > 1) {
            const rows = unitList.map((u) => `<tr><td style="padding:1px 0;color:#5B6B84;font-size:13px">${u}</td><td style="padding:1px 0 1px 28px;font-weight:400;font-size:13px;text-align:right">${formatShortUnit(item?.qtyByUnit.get(u) ?? 0)}</td></tr>`);
            content = `<div style="color:#00356E;font-family:Manrope,sans-serif;font-size:13px;font-weight:500;margin-bottom:4px">${title}</div><div style="color:#00356E;font-size:13px;font-weight:400;margin-bottom:8px">${formatShortUnit(Number(param.value ?? 0))}</div><div style="margin-bottom:4px;border-top:1px solid #E2E8F0;padding-top:6px;color:#5B6B84;font-size:13px;font-weight:500">By unit</div><table style="width:100%;border-collapse:collapse">${rows.join("")}</table>`;
          } else {
            const unit = unitList[0] ? ` ${unitList[0]}` : "";
            content = `<div style="color:#00356E;font-family:Manrope,sans-serif;font-size:13px;font-weight:500;margin-bottom:4px">${title}</div><div style="color:#00356E;font-size:13px;font-weight:400">${formatShortUnit(Number(param.value ?? 0))}${unit}</div>`;
          }
          return `<div style="background:#FFFFFF;border:1px solid ${border};border-radius:6px;padding:8px;box-shadow:0 2px 8px rgba(0,0,0,0.1)">${content}</div>`;
        },
        extraCssText: "box-shadow:none;",
      },
      legend: { show: false },
      graphic: yearLabels,
      grid: { left: 24, right: 26, top: 42, bottom: AXIS_BOTTOM, containLabel: true },
      xAxis: {
        type: "category", data: labels, boundaryGap: true, axisLine: { lineStyle: { color: "#E2E8F0" } }, axisTick: { show: false },
        axisLabel: {
          color: "#4B5563", fontSize: MONTH_SIZE, fontFamily: FONT, fontWeight: 300, rotate: 0,
          formatter: (v: string, i: number) => v === currentMonth && summary[i]?.year === currentYear ? `{current|${SHORT[v] ?? v}}` : SHORT[v] ?? v,
          rich: { current: { color: ACTUAL } },
        },
      },
      yAxis: {
        type: "value", name: revenueDisplay === "percent" ? "Scaled revenue" : "Quantity", nameLocation: "end", nameGap: 16,
        nameTextStyle: { color: "#40516B", fontSize: 12, fontFamily: FONT, fontWeight: 400, align: "left" },
        min: yScale.min, interval: yScale.interval, max: yScale.max, axisLine: { show: false }, axisTick: { show: false },
        splitLine: { lineStyle: { color: "#D5DDE8", type: [1, 4], width: 1 } },
        axisLabel: { color: "#5B6B84", fontSize: 13, fontFamily: FONT, fontWeight: 300, formatter: valueFormat },
      },
      series: [
        {
          name: "Actual", markPoint: peakLabels(false), type: "line", smooth: false, connectNulls: false, data: actualSeries, z: 4, symbol: "circle", symbolSize: 10, showSymbol: true,
          itemStyle: { color: ACTUAL, opacity: actualOpacity, borderColor: "#FFFFFF", borderWidth: 2 }, emphasis: { scale: true, itemStyle: { borderWidth: 0 } },
          lineStyle: { width: 2, color: ACTUAL, opacity: actualOpacity }, areaStyle: area("31,140,255", 0.28, 0.04, actualOpacity),
          tooltip: { borderColor: ACTUAL, borderWidth: 1, borderRadius: 6, padding: 8, textStyle: tooltipFont },
          markLine: lineStart !== null ? {
            silent: true, symbol: ["none", "diamond"], symbolSize: [0, 8], symbolOffset: [0, 0],
            label: { show: true, formatter: "Forecast starts", position: "end", fontFamily: FONT, fontSize: 12, color: "#40516B", backgroundColor: "#F1F5F9", borderRadius: 4, padding: [6, 12], distance: 10 },
            lineStyle: { color: "#CBD5E1", type: [4, 4], width: 1.2 }, data: [{ xAxis: lineStart }],
          } : undefined,
        },
        {
          name: "Forecast connector", type: "line", smooth: false, connectNulls: false, data: connector, symbol: "none", showSymbol: false,
          lineStyle: { width: 2, color: FORECAST, opacity: forecastOpacity, type: [3, 3] }, areaStyle: area("124,92,240", 0.22, 0.03, forecastOpacity), tooltip: { show: false }, z: 2,
        },
        {
          name: "Forecast", markPoint: peakLabels(true), type: "line", smooth: false, connectNulls: false, data: forecastSeries, symbol: "circle", symbolSize: 10, showSymbol: true, z: 3,
          itemStyle: { color: FORECAST, opacity: forecastOpacity, borderColor: "#FFFFFF", borderWidth: 2 }, emphasis: { scale: true, itemStyle: { borderWidth: 0 } },
          lineStyle: { width: 2, color: FORECAST, opacity: forecastOpacity, type: [3, 3] }, areaStyle: area("124,92,240", 0.22, 0.03, forecastOpacity),
          tooltip: { borderColor: FORECAST, borderWidth: 1, borderRadius: 6, padding: 8, textStyle: tooltipFont },
        },
      ],
    };
  }, [animated, focus, now, reduced, revenueDisplay, startIndex, summary]);

  const hasData = summary.some((i) => revenueDisplay === "percent" ? i.actualShare > 0 || i.forecastShare > 0 : i.actual + i.bridge + i.forecast > 0);
  const toggle = (k: "actual" | "forecast") => setFocus((c) => c === k ? null : k);

  return (
    <ChartCard title="Movement forecast" description={revenueDisplay === "percent" ? "Revenue is shown as a share of the highest monthly branch revenue; forecast values use recent actual revenue per unit." : "Actual movement history and forecasted demand."}>
      {hasData ? (
        <div className="lib-rel">
          <div className={`lib-fc-legend${centerLegend ? " center" : ""}`}>
            {([{ key: "actual", label: "Actual", color: ACTUAL, dash: undefined }, { key: "forecast", label: "Forecast", color: FORECAST, dash: "3 3" }] as const).map((it) => (
              <button key={it.key} type="button" onClick={() => toggle(it.key)} style={{ opacity: focus !== null && focus !== it.key ? 0.7 : 1 }}>
                <svg width="28" height="14" aria-hidden="true">
                  <line x1="0" y1="7" x2="28" y2="7" stroke={it.color} strokeWidth="2" strokeDasharray={it.dash} />
                  <circle cx="14" cy="7" r="5" fill={it.color} stroke="white" strokeWidth="2" />
                </svg>
                <span>{it.label}</span>
              </button>
            ))}
          </div>
          <ChartCanvas label="Movement forecast" className={CURSOR} option={option} height={360} />
        </div>
      ) : <EmptyState />}
    </ChartCard>
  );
}

// Sample months around today: nine months of history, six of forecast
export function sampleForecast(): ForecastMonth[] {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", year: "numeric", month: "numeric" }).formatToParts(new Date());
  let y = Number(parts.find((p) => p.type === "year")?.value), m = Number(parts.find((p) => p.type === "month")?.value) - 1 - 9;
  while (m < 0) { m += 12; y--; }
  const history = [31200, 28400, 35100, 33800, 41200, 38700, 44900, 47300, 43100, 45800];
  const fc = [48200, 51400, 49800, 53600, 56100, 54700];
  const out: ForecastMonth[] = [];
  for (let i = 0; i < 16; i++) {
    const isFc = i >= 10, v = isFc ? fc[i - 10] : history[i];
    const qty = new Map([["Box", Math.round(v * 0.7)], ["Pcs", Math.round(v * 0.3)]]);
    out.push({
      month: MONTH_LABELS[m], year: String(y), units: ["Box", "Pcs"], qtyByUnit: qty,
      actual: isFc ? 0 : v, bridge: 0, forecast: isFc ? v : 0, forecastCount: isFc ? 1 : 0,
      actualShare: isFc ? 0 : v / 600, forecastShare: isFc ? v / 600 : 0,
    });
    if (++m > 11) { m = 0; y++; }
  }
  return out;
}
