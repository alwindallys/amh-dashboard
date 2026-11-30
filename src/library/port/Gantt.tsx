// Port of amhinsight stock/BatchExpiryGanttChart.tsx: same option, frozen date axis with zoom slider, row snapping and tooltips;
// products come in as props, cross-filter highlighting and export are dropped
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CustomSeriesRenderItem } from "echarts";
import { ChartCard, ChartCanvas, CURSOR, EmptyState, EXPIRY, formatNumber, type Chart } from "./kit";

export type GanttBatch = { batchId: string; expiryDate: string; daysToExpiry: number; batchQty: number };
export type GanttProduct = { productId: string; productName: string; branchProductId: string; branchName: string; unit?: string; batches: GanttBatch[] };

type BatchSegment = GanttBatch & { branchProductId: string; branchName: string; productId: string; unit?: string };
type ProductRow = { productId: string; productName: string; unit?: string; batches: BatchSegment[] };

const MAX_ROWS = 60, ROW_HEIGHT = 34, Y_AXIS_LABEL_FONT = "400 13px Manrope, sans-serif", Y_AXIS_LABEL_GAP = 12, GRID_LEFT_PADDING = 16;
const CHART_MAX_HEIGHT = 640, STICKY_AXIS_HEIGHT = 64, ZOOM_SLIDER_HEIGHT = 14;

function urgencyColor(days: number) {
  if (days < 0) return EXPIRY.expired;
  if (days <= 365) return EXPIRY.underOneYear;
  if (days <= 547) return EXPIRY.oneToOneHalfYears;
  return EXPIRY.overOneHalfYears;
}

function mixWithWhite(color: string, whiteMix: number) {
  const value = Number.parseInt(color.replace("#", ""), 16), mix = Math.min(1, Math.max(0, whiteMix));
  return `#${[(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => Math.round(c + (255 - c) * mix).toString(16).padStart(2, "0")).join("")}`;
}

function expirySegmentStyle(days: number) {
  const start = days <= 365 ? 0 : days <= 547 ? 366 : 548, end = days <= 365 ? 365 : days <= 547 ? 547 : 730;
  const progress = Math.min(1, Math.max(0, (days - start) / Math.max(1, end - start)));
  return { color: mixWithWhite(urgencyColor(days), 0.02 + progress * 0.14) };
}

function formatAxisDate(value: number) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + Math.round(value));
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
const formatDisplayDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");

let labelMeasureCanvas: HTMLCanvasElement | null = null;
function measureLabelWidth(text: string) {
  labelMeasureCanvas ??= document.createElement("canvas");
  const ctx = labelMeasureCanvas.getContext("2d");
  if (!ctx) return 0;
  ctx.font = Y_AXIS_LABEL_FONT;
  return ctx.measureText(text).width;
}

function lightenColor(hex: string, amount = 0.18) {
  const num = parseInt(hex.replace("#", ""), 16);
  if (isNaN(num)) return hex;
  const ch = (shift: number) => Math.min(255, Math.round(((num >> shift) & 255) + (255 - ((num >> shift) & 255)) * amount));
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

const CARD = "background:#FFFFFF;border:1px solid #E2E8F0;border-radius:6px;padding:8px 10px;box-shadow:0 2px 8px rgba(0,0,0,0.08);width:max-content;min-width:340px;max-width:420px;box-sizing:border-box;font-family:Manrope,sans-serif;font-size:13px;white-space:normal";
const TH = "color:#94A3B8;font-size:13px;font-weight:400;white-space:nowrap";

function batchRows(batches: BatchSegment[], unitSuffix: string) {
  return batches.map((b) => {
    const dateColor = Number.isNaN(b.daysToExpiry) ? "#64748B" : urgencyColor(b.daysToExpiry);
    return `<tr><td style="padding:3px 12px 3px 0;color:#0F172A;font-size:13px;white-space:nowrap">${escapeHtml(b.batchId)}</td><td style="padding:3px 12px;color:${dateColor};font-size:13px;white-space:nowrap;text-align:center">${formatDisplayDate(b.expiryDate)}</td><td style="padding:3px 0;text-align:right;color:#475569;font-size:13px;white-space:nowrap">${formatNumber(b.batchQty)}${unitSuffix}</td></tr>`;
  }).join("");
}

function renderProductTooltip(productId: string, productName: string, unit: string | undefined, batches: BatchSegment[]) {
  if (!batches.length) return "";
  const unitSuffix = unit ? ` ${escapeHtml(unit)}` : "";
  const byBranch = new Map<string, { branchName: string; batches: BatchSegment[] }>();
  for (const b of batches) {
    const entry = byBranch.get(b.branchProductId) ?? { branchName: b.branchName, batches: [] };
    entry.batches.push(b); byBranch.set(b.branchProductId, entry);
  }
  const entries = [...byBranch.values()];
  if (entries.length === 1) {
    const e = entries[0];
    return `<div style="${CARD}">${e.branchName ? `<div style="color:#707EAE;font-size:13px;line-height:1.3">${escapeHtml(e.branchName)}</div>` : ""}<div style="color:#00356E;font-size:13px;font-weight:500;line-height:1.35;${e.branchName ? "margin-top:3px" : ""}">${escapeHtml(productName)}</div><div style="color:#707EAE;font-size:13px;line-height:1.35;margin-top:1px">${escapeHtml(productId)}</div><div style="margin-top:8px;border-top:1px solid #EEF2F6;padding-top:6px"><table style="width:100%;border-collapse:collapse"><thead><tr><th style="${TH};padding:0 12px 0 0;text-align:left">Batch</th><th style="${TH};padding:0 12px;text-align:center">Expiry Date</th><th style="${TH};padding:0;text-align:right">Qty</th></tr></thead><tbody>${batchRows(e.batches, unitSuffix)}</tbody></table></div></div>`;
  }
  // Pin every branch's table to the same column widths so columns line up down the whole card
  const all = entries.flatMap((e) => e.batches), pad = 4;
  const bw = Math.max(measureLabelWidth("Batch"), ...all.map((b) => measureLabelWidth(b.batchId))) + pad;
  const dw = Math.max(measureLabelWidth("Expiry Date"), ...all.map((b) => measureLabelWidth(formatDisplayDate(b.expiryDate)))) + pad;
  const qw = Math.max(measureLabelWidth("Qty"), ...all.map((b) => measureLabelWidth(`${formatNumber(b.batchQty)}${unitSuffix}`))) + pad;
  const sections = entries.map((e) => `<div style="margin-top:8px;border-top:1px solid #EEF2F6;padding-top:6px"><div style="color:#707EAE;font-size:13px;line-height:1.3">${escapeHtml(e.branchName)}</div><table style="width:100%;border-collapse:collapse;margin-top:4px;table-layout:fixed"><thead><tr><th style="${TH};width:${bw}px;padding:0 12px 0 0;text-align:left">Batch</th><th style="${TH};width:${dw}px;padding:0 12px;text-align:center">Expiry Date</th><th style="${TH};width:${qw}px;padding:0;text-align:right">Qty</th></tr></thead><tbody>${batchRows(e.batches, unitSuffix)}</tbody></table></div>`).join("");
  return `<div style="${CARD}"><div style="color:#00356E;font-size:13px;font-weight:500;line-height:1.35">${escapeHtml(productName)}</div><div style="color:#707EAE;font-size:13px;line-height:1.35;margin-top:1px">${escapeHtml(productId)}</div>${sections}</div>`;
}

type Rect = { x: number; y: number; width: number; height: number };
const gridRectOf = (chart: Chart | undefined | null): Rect | undefined => {
  if (!chart || chart.isDisposed()) return undefined;
  return (chart as any).getModel?.()?.getComponent?.("grid")?.coordinateSystem?.getRect();
};

export function Gantt({ products }: { products: GanttProduct[] }) {
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number | null>(null);
  const [gridRect, setGridRect] = useState<{ left: number; right: number } | null>(null);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number } | null>(null);
  const chartRef = useRef<Chart | null>(null), snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!containerEl) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries.find((e) => e.contentRect.width > 0)?.contentRect.width;
      if (w) setContainerWidth(Math.round(w));
    });
    ro.observe(containerEl);
    return () => ro.disconnect();
  }, [containerEl]);

  // The frozen axis pins to the main chart's measured plot rect so its dates stay centred under the gridlines
  const syncGridRect = useCallback(() => {
    const chart = chartRef.current, rect = gridRectOf(chart);
    if (!chart || !rect) return;
    const left = Math.round(rect.x), right = Math.round(chart.getWidth() - (rect.x + rect.width));
    setGridRect((p) => (p && p.left === left && p.right === right ? p : { left, right }));
  }, []);

  const filteredRows = useMemo<ProductRow[]>(() => {
    const byBranchBatch = new Map<string, BatchSegment>();
    for (const product of products) {
      for (const batch of product.batches) {
        if (batch.batchQty <= 0 || !batch.expiryDate) continue;
        const key = `${product.branchProductId}::${batch.batchId}`, existing = byBranchBatch.get(key);
        if (existing) existing.batchQty += batch.batchQty;
        else byBranchBatch.set(key, { ...batch, branchProductId: product.branchProductId, branchName: product.branchName, productId: product.productId, unit: product.unit });
      }
    }
    const byProduct = new Map<string, ProductRow>();
    byBranchBatch.forEach((batch) => {
      const p = products.find((x) => x.productId === batch.productId);
      const entry = byProduct.get(batch.productId) ?? { productId: batch.productId, productName: p?.productName ?? batch.productId, unit: p?.unit ?? batch.unit, batches: [] };
      entry.batches.push(batch); byProduct.set(batch.productId, entry);
    });
    const rows: ProductRow[] = [];
    byProduct.forEach((entry) => {
      const future = [...entry.batches].sort((a, b) => a.daysToExpiry - b.daysToExpiry).filter((b) => b.daysToExpiry >= 0);
      if (future.length) rows.push({ ...entry, batches: future });
    });
    return rows.sort((a, b) => Math.abs(a.batches[0].daysToExpiry) - Math.abs(b.batches[0].daysToExpiry)).slice(0, MAX_ROWS);
  }, [products]);

  const maxYAxisLabelWidth = useMemo(() => filteredRows.reduce((m, r) => Math.max(m, measureLabelWidth(r.productId)), 0), [filteredRows]);

  const getTooltipPosition = useCallback((point: number[], _p: unknown, dom: HTMLElement | undefined, _r: unknown, size: { contentSize: [number, number] }) => {
    const chartDom = chartRef.current?.getDom();
    if (!chartDom) return [point[0] + 16, point[1] + 16];
    const cr = chartDom.getBoundingClientRect();
    const tw = (dom?.offsetWidth || size.contentSize[0]) || 340, th = (dom?.offsetHeight || size.contentSize[1]) || 280;
    const cx = cr.left + point[0], cy = cr.top + point[1];
    let x = cx + 16, y = cy + 16;
    if (x + tw > window.innerWidth - 16) x = cx - tw - 16;
    x = Math.max(16, Math.min(x, window.innerWidth - tw - 16));
    if (y + th > window.innerHeight - 16) y = cy - th - 16;
    y = Math.max(16, Math.min(y, window.innerHeight - th - 16));
    return [x - cr.left, y - cr.top];
  }, []);

  // Snap vertical scroll to row boundaries once scrolling stops, so a row is never left half-cut
  const handleScroll = useCallback(() => {
    chartRef.current?.dispatchAction({ type: "hideTip" });
    if (snapTimer.current) clearTimeout(snapTimer.current);
    snapTimer.current = setTimeout(() => {
      const rect = gridRectOf(chartRef.current);
      if (!containerEl || !rect || !filteredRows.length) return;
      const rowHeight = rect.height / filteredRows.length;
      if (!rowHeight) return;
      const snapped = Math.max(0, rect.y + Math.round((containerEl.scrollTop - rect.y) / rowHeight) * rowHeight);
      if (Math.abs(snapped - containerEl.scrollTop) > 1) containerEl.scrollTo({ top: snapped, behavior: "smooth" });
    }, 120);
  }, [containerEl, filteredRows.length]);

  useEffect(() => {
    const hide = () => chartRef.current?.dispatchAction({ type: "hideTip" });
    window.addEventListener("scroll", hide, { passive: true });
    return () => { window.removeEventListener("scroll", hide); if (snapTimer.current) clearTimeout(snapTimer.current); };
  }, []);

  const barItems = useMemo(() => {
    const allDays = filteredRows.flatMap((r) => r.batches.map((b) => b.daysToExpiry));
    const minDays = Math.min(0, ...allDays), maxDays = allDays.length ? Math.max(30, ...allDays) : 30;
    const axisMin = Math.max(-180, Math.floor(minDays / 50) * 50), axisMax = Math.min(547, Math.ceil(maxDays / 50) * 50 + 50);
    const clamp = (v: number) => Math.min(axisMax, Math.max(axisMin, v));
    const items: Array<{ start: number; end: number; categoryIndex: number; color: string; labelText: string; productId: string; productName: string; unit?: string; batches: BatchSegment[]; daysToExpiry: number; isLastSegment: boolean; dimmed: boolean }> = [];
    filteredRows.forEach((row, categoryIndex) => {
      // Batches sharing an expiry date would collapse to zero-width rectangles, so they group into one segment with a count
      const grouped = new Map<number, BatchSegment[]>();
      row.batches.forEach((s) => { const l = grouped.get(s.daysToExpiry); if (l) l.push(s); else grouped.set(s.daysToExpiry, [s]); });
      const sorted = [...grouped.entries()].map(([positionDays, batches]) => ({ positionDays, batches })).sort((a, b) => a.positionDays - b.positionDays);
      sorted.forEach((group, rank) => {
        const batches = [...group.batches].sort((a, b) => a.daysToExpiry - b.daysToExpiry), latest = batches[batches.length - 1];
        items.push({
          start: clamp(sorted[rank - 1]?.positionDays ?? 0), end: clamp(group.positionDays), categoryIndex, color: expirySegmentStyle(latest.daysToExpiry).color,
          labelText: `${formatDisplayDate(latest.expiryDate)}${batches.length > 1 ? ` (${batches.length})` : ""}`,
          productId: row.productId, productName: row.productName, unit: row.unit, batches, daysToExpiry: latest.daysToExpiry,
          isLastSegment: rank === sorted.length - 1, dimmed: false,
        });
      });
    });
    return { items, axisMin, axisMax };
  }, [filteredRows]);

  const viewOf = useCallback(() => {
    const { axisMin, axisMax } = barItems;
    const viewMin = zoomRange ? Math.max(axisMin, Math.min(zoomRange.min, axisMax)) : axisMin;
    const viewMax = zoomRange ? Math.min(axisMax, Math.max(zoomRange.max, viewMin + 1)) : axisMax;
    return { viewMin, viewMax, axisInterval: Math.max(1, (viewMax - viewMin) / 6) };
  }, [barItems, zoomRange]);

  const option = useMemo(() => {
    const { items } = barItems, { viewMin, viewMax, axisInterval } = viewOf();
    const categories = filteredRows.map((r) => r.productId);
    const renderBar: CustomSeriesRenderItem = (params, api) => {
      const item = items[params.dataIndex];
      if (!item) return undefined;
      const categoryIndex = api.value(2) as number, rawStart = api.value(0) as number, rawEnd = api.value(1) as number;
      if (Math.max(rawStart, rawEnd) < viewMin || Math.min(rawStart, rawEnd) > viewMax) return undefined;
      const sp = api.coord([Math.min(viewMax, Math.max(viewMin, rawStart)), categoryIndex]);
      const ep = api.coord([Math.min(viewMax, Math.max(viewMin, rawEnd)), categoryIndex]);
      const bandHeight = (api.size?.([0, 1]) as number[] | undefined)?.[1] ?? ROW_HEIGHT;
      const barHeight = Math.max(22, Math.min(32, bandHeight - 2));
      const width = Math.max(2, Math.abs(ep[0] - sp[0])), x = Math.max(sp[0], ep[0]) - width, y = sp[1] - barHeight / 2;

      let rowStart = params.dataIndex;
      while (rowStart > 0 && items[rowStart - 1].categoryIndex === item.categoryIndex) rowStart--;
      // A preceding segment too narrow for its label spills "+count" into this one
      let incomingSpill = 0;
      for (let i = rowStart; i < params.dataIndex; i++) {
        const seg = items[i];
        const a = api.coord([Math.min(viewMax, Math.max(viewMin, seg.start)), categoryIndex]), b = api.coord([Math.min(viewMax, Math.max(viewMin, seg.end)), categoryIndex]);
        const avail = Math.max(0, Math.max(1, Math.abs(b[0] - a[0])) - incomingSpill);
        const date = formatDisplayDate(seg.batches[seg.batches.length - 1].expiryDate), count = `${seg.batches.length}`;
        incomingSpill = avail >= seg.labelText.length * 6.5 + 12 || avail >= date.length * 6.5 + 10 || avail >= count.length * 6.5 + 12 ? 0 : 8 + `+${count}`.length * 7.0 + 10;
      }
      const availableWidth = Math.max(0, width - incomingSpill);
      const compactDate = formatDisplayDate(item.batches[item.batches.length - 1].expiryDate), compactCount = `${item.batches.length}`;
      const fullFits = availableWidth >= item.labelText.length * 6.5 + 12, dateFits = availableWidth >= compactDate.length * 6.5 + 10, countFits = availableWidth >= compactCount.length * 6.5 + 12;
      const children: NonNullable<ReturnType<CustomSeriesRenderItem>>[] = [{
        type: "rect", shape: { x, y, width, height: barHeight },
        style: { fill: item.color, opacity: item.dimmed ? 0.24 : 1, stroke: "rgba(255, 255, 255, 0.7)", lineWidth: 1 },
        emphasis: { style: { fill: lightenColor(item.color, 0.18), stroke: "rgba(255, 255, 255, 0.95)", lineWidth: 1.5 } },
      }];
      const barEndX = Math.max(sp[0], ep[0]);
      if (item.isLastSegment) {
        if (fullFits) children.push({ type: "text", silent: true, style: { text: item.labelText, x: x + width - 8, y: sp[1], fill: "#FFFFFF", font: "300 13px Manrope, sans-serif", align: "right", verticalAlign: "middle" } });
        else if (rawEnd <= viewMax) children.push({ type: "text", silent: true, z2: 10, style: { text: item.labelText, x: barEndX + 8, y: sp[1], fill: "#475569", font: "400 13px Manrope, sans-serif", align: "left", verticalAlign: "middle" } });
      } else {
        const inside = fullFits || dateFits || countFits;
        const text = fullFits ? item.labelText : dateFits ? compactDate : countFits ? compactCount : `+${compactCount}`;
        children.push({ type: "text", silent: true, z2: inside ? undefined : 10, style: { text, x: inside ? x + width - 8 : ep[0] + 8, y: sp[1], fill: "#FFFFFF", font: "300 13px Manrope, sans-serif", align: inside ? "right" : "left", verticalAlign: "middle" } });
      }
      return { type: "group", emphasisDisabled: true, children };
    };
    // Transparent full-width hit target per row, behind the segments, so the row as a whole hovers distinctly from one batch
    const renderRowHitArea: CustomSeriesRenderItem = (_p, api) => {
      const ci = api.value(2) as number, sp = api.coord([api.value(0), ci]), ep = api.coord([api.value(1), ci]);
      const bandHeight = (api.size?.([0, 1]) as number[] | undefined)?.[1] ?? ROW_HEIGHT;
      return { type: "rect", emphasisDisabled: true, shape: { x: Math.min(sp[0], ep[0]), y: sp[1] - bandHeight / 2, width: Math.abs(ep[0] - sp[0]), height: bandHeight }, style: { fill: "rgba(0, 0, 0, 0)" } };
    };
    const tip = (render: (i: number) => string) => ({
      confine: false, appendTo: "body", position: getTooltipPosition, transitionDuration: 0, borderWidth: 0, padding: 0, backgroundColor: "transparent",
      textStyle: { fontFamily: "Manrope, sans-serif", fontSize: 13, color: "#475569" },
      formatter: (raw: { dataIndex?: number } | Array<{ dataIndex?: number }>) => { const p = Array.isArray(raw) ? raw[0] : raw; return typeof p?.dataIndex === "number" ? render(p.dataIndex) : ""; },
      extraCssText: "box-shadow: none; z-index: 99999; pointer-events: none;",
    });
    return {
      animation: true, animationDuration: 600, animationDurationUpdate: 200, animationEasing: "cubicOut", animationEasingUpdate: "cubicOut",
      legend: {
        top: 4, left: 8, selectedMode: false,
        data: [{ name: "< 1 Year", itemStyle: { color: EXPIRY.underOneYear } }, { name: "1 - 1.5 Years", itemStyle: { color: EXPIRY.oneToOneHalfYears } }, { name: "> 1.5 Years", itemStyle: { color: EXPIRY.overOneHalfYears } }],
        textStyle: { fontFamily: "Manrope, sans-serif", fontSize: 12, color: "#64748B" },
      },
      grid: { left: GRID_LEFT_PADDING + maxYAxisLabelWidth + Y_AXIS_LABEL_GAP, right: 116, top: 0, bottom: 0, containLabel: false },
      xAxis: {
        type: "value", min: viewMin, max: viewMax, splitNumber: 6, interval: axisInterval, axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { show: false }, splitLine: { show: true, lineStyle: { color: "#E2E8F0", type: "dashed", width: 1 } }, name: "",
      },
      yAxis: {
        type: "category", inverse: true, data: categories, triggerEvent: true, axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { fontFamily: "Manrope, sans-serif", fontSize: 13, fontWeight: 400, color: "#334155" }, splitLine: { show: false },
        axisPointer: { show: true, type: "shadow", shadowStyle: { color: "rgba(148, 163, 184, 0.18)" }, label: { show: false }, z: 1 },
      },
      tooltip: { trigger: "item", ...tip((i) => { const it = items[i]; return it ? renderProductTooltip(it.productId, it.productName, it.unit, it.batches) : ""; }) },
      series: [
        { type: "bar", data: categories.map(() => 0), barWidth: 0, silent: true, markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: "#94A3B8", type: "dashed", width: 1 }, data: [{ xAxis: 0 }] } },
        {
          id: "batch-expiry-row", type: "custom", z: 1, renderItem: renderRowHitArea, encode: { x: [0, 1], y: 2 },
          data: categories.map((_, ci) => [viewMin, viewMax, ci]), clip: false,
          tooltip: tip((i) => { const r = filteredRows[i]; return r ? renderProductTooltip(r.productId, r.productName, r.unit, r.batches) : ""; }),
        },
        { id: "batch-expiry-segment", type: "custom", z: 2, renderItem: renderBar, encode: { x: [0, 1], y: 2 }, data: items.map((i) => [i.start, i.end, i.categoryIndex]), clip: false },
      ],
    };
  }, [barItems, filteredRows, getTooltipPosition, maxYAxisLabelWidth, viewOf]);

  const stickyAxisOption = useMemo(() => {
    const { axisMin, axisMax } = barItems, { viewMin, viewMax, axisInterval } = viewOf();
    const left = gridRect ? gridRect.left : GRID_LEFT_PADDING + maxYAxisLabelWidth + Y_AXIS_LABEL_GAP, right = gridRect ? gridRect.right : 116;
    return {
      animation: false, legend: { show: false },
      grid: gridRect ? { left, right, top: 0, height: 6, outerBoundsMode: "none" } : { left, right, top: 0, height: 6, containLabel: false },
      xAxis: [
        {
          type: "value", min: viewMin, max: viewMax, interval: axisInterval, axisLine: { show: false }, axisTick: { show: false },
          axisLabel: { show: true, color: "#7687A0", fontFamily: "Manrope, sans-serif", fontSize: 13, fontWeight: 400, margin: 2, hideOverlap: false, showMinLabel: true, showMaxLabel: true, formatter: formatAxisDate },
          splitLine: { show: false },
        },
        // Fixed full-range axis for the slider to measure against
        { type: "value", min: axisMin, max: axisMax, show: false },
      ],
      yAxis: { type: "category", inverse: true, data: filteredRows.map((r) => r.productId), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { show: true, color: "transparent", fontFamily: "Manrope, sans-serif", fontSize: 13, fontWeight: 400 }, splitLine: { show: false } },
      dataZoom: [{
        type: "slider", xAxisIndex: 1, filterMode: "none", left, right, bottom: 16, height: ZOOM_SLIDER_HEIGHT, startValue: viewMin, endValue: viewMax, showDetail: false,
        backgroundColor: "#F1F5F9", borderColor: "transparent", borderRadius: 4, fillerColor: "#D7E2EB",
        handleIcon: "path://M-2.25,-7.75 A2.25,2.25 0 0,1 2.25,-7.75 L2.25,7.75 A2.25,2.25 0 0,1 -2.25,7.75 Z", handleSize: "145%",
        handleStyle: { color: "#304862", borderColor: "#304862" }, emphasis: { handleStyle: { color: "#16222F", borderColor: "#16222F" } },
        moveHandleSize: 0, moveHandleStyle: { opacity: 0 }, dataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } }, selectedDataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } }, brushSelect: false,
      }],
      series: [],
    };
  }, [barItems, filteredRows, gridRect, maxYAxisLabelWidth, viewOf]);

  const handleZoom = useCallback((params: any) => {
    const info = params.batch?.[0] ?? params, { axisMin, axisMax } = barItems;
    if (typeof info.startValue === "number" && typeof info.endValue === "number") setZoomRange({ min: info.startValue, max: info.endValue });
    else if (typeof info.start === "number" && typeof info.end === "number") setZoomRange({ min: axisMin + (info.start / 100) * (axisMax - axisMin), max: axisMin + (info.end / 100) * (axisMax - axisMin) });
  }, [barItems]);

  const chartHeight = filteredRows.length * ROW_HEIGHT;
  const containerMaxHeight = Math.min(chartHeight, Math.max(1, Math.floor(CHART_MAX_HEIGHT / ROW_HEIGHT)) * ROW_HEIGHT);

  return (
    <ChartCard title="Expiring batch" description="Product batches positioned by days remaining; stronger shades indicate earlier expiry.">
      {filteredRows.length === 0 ? <EmptyState message="No batches match the current filters." /> : (
        <div>
          <div ref={setContainerEl} onScroll={handleScroll} style={{ width: "100%", overflowX: "hidden", maxHeight: containerMaxHeight, overflowY: chartHeight > containerMaxHeight ? "auto" : "hidden" }}>
            <ChartCanvas label="Expiring batches by product" className={CURSOR} option={option} height={chartHeight} onReady={(c) => { chartRef.current = c; }} onEvents={{ finished: syncGridRect }} />
          </div>
          <div style={{ overflow: "hidden", background: "#fff", width: containerWidth ? `${containerWidth}px` : "100%", height: STICKY_AXIS_HEIGHT }}>
            <ChartCanvas label="Expiry date axis and zoom" option={stickyAxisOption} height={STICKY_AXIS_HEIGHT} onEvents={{ datazoom: handleZoom }} />
          </div>
        </div>
      )}
    </ChartCard>
  );
}

// 14 products with 1 to 5 batches each; two share an expiry date and one spans two branches
export function sampleGantt(): GanttProduct[] {
  const iso = (d: number) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
  const names = ["Amoxicillin 500 mg", "Paracetamol 500 mg", "Vitamin C 1000 mg", "Cetirizine 10 mg", "Ibuprofen 400 mg", "Omeprazole 20 mg", "Metformin 500 mg", "Loratadine 10 mg", "Antacid suspension", "Zinc 20 mg", "Salbutamol inhaler", "Oral rehydration salts", "Cough syrup 100 ml", "Multivitamin kids"];
  const plans = [[12, 90, 240], [30, 160], [45, 45, 300, 520], [75, 410], [100, 220, 380, 540], [130], [150, 330], [200, 200, 450], [260, 500], [310], [360, 420, 530], [390], [470, 540], [20, 140, 275, 365, 505]];
  return names.flatMap((name, i): GanttProduct[] => {
    const id = `SKU-${String(1001 + i * 7)}`;
    const mk = (days: number[], tag: string) => days.map((d, j) => ({ batchId: `${tag}${i + 1}-${String(j + 1).padStart(2, "0")}`, expiryDate: iso(d), daysToExpiry: d, batchQty: 80 + ((i * 53 + j * 37) % 420) }));
    const base: GanttProduct = { productId: id, productName: name, branchProductId: `${id}-main`, branchName: "Central pharmacy", unit: "Box", batches: mk(plans[i], "B") };
    return i === 4 ? [base, { ...base, branchProductId: `${id}-north`, branchName: "North outlet", batches: mk([100, 300], "N") }] : [base];
  });
}
