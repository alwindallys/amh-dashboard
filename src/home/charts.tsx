import { useEffect, useRef, useState, type RefObject } from "react";
import { BarChart, CustomChart, HeatmapChart, LineChart, PieChart } from "echarts/charts";
import { GridComponent, MarkPointComponent, TitleComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { xlsx } from "../design-import/xlsx";
import { LegacyGridContainLabel } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";

echarts.use([LegacyGridContainLabel,BarChart, CustomChart, HeatmapChart, LineChart, PieChart, GridComponent, MarkPointComponent, TitleComponent, TooltipComponent, VisualMapComponent, CanvasRenderer]);
export type Option = echarts.EChartsCoreOption;
export type Chart = echarts.ECharts;

export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Colours come from the CSS tokens on the app root, read again when the colour scheme changes
export type Tokens = { text: string; text2: string; text3: string; border: string; border2: string; main: string; raised: string; font: string; s: string[] };
const read = (el: Element): Tokens => {
  // A custom property reads back unresolved (light-dark(), var()), so each colour goes through a probe's computed color
  const probe = el.appendChild(document.createElement("i")), cs = getComputedStyle(probe);
  const v = (n: string) => ((probe.style.color = `var(${n})`), cs.color);
  const t = {
    text: v("--text"), text2: v("--text-2"), text3: v("--text-3"), border: v("--border"), border2: v("--border-2"), main: v("--main"), raised: v("--raised"),
    font: cs.getPropertyValue("--font").trim() || "system-ui, sans-serif", s: [1, 2, 3, 4, 5, 6].map((i) => v(`--series-${i}`)),
  };
  probe.remove();
  return t;
};
export function useTokens(ref: RefObject<Element | null>) {
  const [t, setT] = useState<Tokens | null>(null);
  useEffect(() => {
    const update = () => ref.current && setT(read(ref.current));
    update();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", update);
    // amh can also switch the theme with an attribute on its root
    const mo = new MutationObserver(update);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
    return () => { mq.removeEventListener("change", update); mo.disconnect(); };
  }, [ref]);
  return t;
}

// Paints at the size of its box and repaints when the box changes; click and hover events go to the panel
export function EChart({ option, label, onClick, chart }: { option: Option; label: string; onClick?: (p: any) => void; chart?: RefObject<Chart | null> }) {
  const el = useRef<HTMLDivElement>(null), inst = useRef<Chart | null>(null), click = useRef(onClick);
  click.current = onClick;
  useEffect(() => {
    const c = echarts.init(el.current!, undefined, { renderer: "canvas" });
    inst.current = c;
    if (chart) chart.current = c;
    c.on("click", (p) => click.current?.(p));
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); c.dispose(); inst.current = null; if (chart) chart.current = null; };
  }, [chart]);
  useEffect(() => { inst.current?.setOption(option, { notMerge: true }); }, [option]);
  return <div ref={el} className="dec" role="img" aria-label={label} style={{ cursor: onClick ? "pointer" : undefined }} />;
}

export const motion = () => (reduced() ? { animation: false } : { animationDuration: 450, animationEasing: "cubicOut" as const, animationDurationUpdate: 250 });
export const tip = (t: Tokens) => ({
  confine: true, backgroundColor: t.main, borderColor: t.border2, borderWidth: 1, padding: [8, 14],
  textStyle: { color: t.text, fontSize: 13, fontFamily: t.font }, extraCssText: "border-radius:6px;box-shadow:0 2px 8px rgba(0,0,0,.1);",
});
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const swatch = (c: string, dash?: boolean) =>
  dash ? `<span style="display:inline-block;width:10px;border-top:2px dashed ${c};margin:0 6px 3px 0"></span>` : `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c};margin-right:8px"></span>`;
export const tipRow = (c: string, name: string, value: string, dash?: boolean) =>
  `<div style="display:flex;align-items:center;gap:12px"><span>${swatch(c, dash)}${esc(name)}</span><b style="margin-left:auto;font-weight:500;font-variant-numeric:tabular-nums">${esc(value)}</b></div>`;
export const tipHead = (s: string) => `<div style="font-weight:500;margin-bottom:6px">${esc(s)}</div>`;
export const axisText = (t: Tokens) => ({ color: t.text2, fontSize: 12, fontWeight: 300, fontFamily: t.font });
const grid = (t: Tokens) => ({ lineStyle: { color: t.border2, type: [1, 4] as number[], width: 1 } });

export type Row = { label: string; value: number; color?: string };
type Fmt = { short: (v: number) => string; full: (v: number) => string };

// Pie and donut: a 2px surface gap between slices, the legend beside them in HTML, the total in a donut's hole
export function pieOption(rows: Row[], t: Tokens, f: Fmt, o: { donut?: boolean; selected?: string; total?: string }): Option {
  const all = rows.reduce((s, r) => s + r.value, 0) || 1;
  return {
    ...motion(),
    tooltip: { ...tip(t), trigger: "item", formatter: (p: any) => tipRow(p.color, p.name, `${f.full(p.value)} · ${((p.value / all) * 100).toFixed(1)}%`) },
    title: o.donut && o.total ? { text: o.total, left: "center", top: "middle", textStyle: { color: t.text, fontSize: 15, fontWeight: 600, fontFamily: t.font } } : undefined,
    series: [{
      type: "pie", radius: o.donut ? ["52%", "84%"] : ["0%", "84%"], avoidLabelOverlap: false, label: { show: false }, emphasis: { scale: true },
      itemStyle: { borderColor: t.main, borderWidth: 3, borderRadius: o.donut ? 6 : 0 },
      data: rows.map((r) => ({ name: r.label, value: r.value, itemStyle: { color: r.color, opacity: o.selected && o.selected !== r.label ? 0.35 : 1 } })),
    }],
  };
}

// More than six categories, or a ranked list, reads better as horizontal bars with the value at the end
export function barOption(rows: Row[], t: Tokens, f: Fmt, o: { horizontal?: boolean; selected?: string; color: string; trim?: number }): Option {
  const h = o.horizontal ?? rows.length > 6, trim = (s: string) => (o.trim && s.length > o.trim ? s.slice(0, o.trim - 1) + "…" : s);
  const data = rows.map((r) => ({ value: r.value, itemStyle: { color: r.color ?? o.color, opacity: o.selected && o.selected !== r.label ? 0.35 : 1, borderRadius: h ? [0, 6, 6, 0] : [6, 6, 0, 0] } }));
  const cat = { type: "category", data: rows.map((r) => r.label), axisTick: { show: false }, axisLine: { lineStyle: { color: t.border } }, axisLabel: { ...axisText(t), formatter: trim, hideOverlap: true }, inverse: h };
  const val = { type: "value", splitLine: grid(t), axisLabel: { ...axisText(t), formatter: f.short }, show: !h };
  return {
    ...motion(),
    grid: { left: 4, right: h ? 56 : 8, top: h ? 4 : 20, bottom: 4, containLabel: true },
    tooltip: { ...tip(t), trigger: "item", formatter: (p: any) => tipHead(p.name) + tipRow(p.color, "Value", f.full(p.value)) },
    xAxis: h ? val : cat,
    yAxis: h ? cat : val,
    series: [{
      type: "bar", data, barMaxWidth: h ? 24 : 56, barCategoryGap: "30%",
      label: { show: h || rows.length <= 6, position: h ? "right" : "top", color: t.text2, fontSize: 11, fontFamily: t.font, formatter: (p: any) => f.short(p.value) },
    }],
  };
}

export type Series = { name: string; values: (number | null)[]; color: string; dash?: boolean; area?: boolean; dim?: boolean };
// Lines and grouped bars over months: one axis, a crosshair tooltip, a marker on the last value or the peak
export function seriesOption(x: string[], series: Series[], t: Tokens, f: Fmt, o: { bars?: boolean; peak?: boolean; last?: boolean; selected?: number; tooltip?: (i: number) => string; full?: string[] }): Option {
  return {
    ...motion(),
    grid: { left: 4, right: 12, top: o.peak ? 28 : 12, bottom: 4, containLabel: true },
    tooltip: {
      ...tip(t), trigger: "axis", axisPointer: { type: o.bars ? "shadow" : "line", lineStyle: { color: t.border2 }, shadowStyle: { color: t.border, opacity: 0.4 } },
      formatter: (ps: any[]) => {
        const i = ps[0]?.dataIndex ?? 0;
        if (o.tooltip) return o.tooltip(i);
        return tipHead(o.full?.[i] ?? x[i]) + series.filter((s) => s.values[i] != null).map((s) => tipRow(s.color, s.name, f.full(s.values[i]!), s.dash)).join("");
      },
    },
    xAxis: { type: "category", data: x, boundaryGap: !!o.bars, axisTick: { show: false }, axisLine: { lineStyle: { color: t.border } }, axisLabel: { ...axisText(t), hideOverlap: true } },
    yAxis: { type: "value", splitLine: grid(t), axisLabel: { ...axisText(t), formatter: f.short } },
    series: series.map((s, si) => {
      const last = s.values.reduce<number>((k, v, i) => (v == null ? k : i), -1);
      // Only the last series gets its peak marked, so two years' peaks never stack on each other
      const mark = o.peak && si === series.length - 1
        ? { symbol: "circle", symbolSize: 8, itemStyle: { color: s.color, borderColor: t.main, borderWidth: 2 }, data: [{ type: "max" }], label: { show: true, position: "top", color: t.text2, fontSize: 11, fontFamily: t.font, formatter: (p: any) => f.short(p.value) } }
        : o.last && last >= 0 ? { symbol: "circle", symbolSize: 8, itemStyle: { color: s.color, borderColor: t.main, borderWidth: 2 }, label: { show: false }, data: [{ coord: [last, s.values[last]] }] } : undefined;
      return o.bars
        ? {
          type: "bar", name: s.name, barMaxWidth: 18, barGap: "10%",
          data: s.values.map((v, i) => ({ value: v, itemStyle: { color: s.color, borderRadius: [4, 4, 0, 0], opacity: o.selected != null && o.selected !== i ? 0.35 : 1 } })),
        }
        : {
          type: "line", name: s.name, data: s.values, showSymbol: true, symbolSize: 7, itemStyle: { color: s.color }, connectNulls: false, smooth: false, color: s.color,
          lineStyle: { width: 2, color: s.color, type: s.dash ? "dashed" : "solid", opacity: s.dim ? 0.45 : 1 },
          areaStyle: s.area ? { color: s.color, opacity: s.dash ? 0.06 : 0.12 } : undefined,
          emphasis: { disabled: true }, markPoint: mark,
          markLine: o.selected != null ? { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: t.text3, type: "dashed" }, data: [{ xAxis: o.selected }] } : undefined,
        };
    }),
  };
}

export type LegendItem = { label: string; color: string; value?: string; dash?: boolean; pressed?: boolean; onClick?: () => void };
export function Legend({ items, vertical }: { items: LegendItem[]; vertical?: boolean }) {
  return (
    <ul className={vertical ? "dlegend v" : "dlegend"}>
      {items.map((i) => {
        const body = (
          <>
            <span className={i.dash ? "dsw dash" : "dsw"} style={{ background: i.dash ? undefined : i.color, borderColor: i.color }} aria-hidden="true" />
            <span className="dl-n">{i.label}</span>
            {i.value && <span className="dl-v">{i.value}</span>}
          </>
        );
        return (
          <li key={i.label}>
            {i.onClick ? <button type="button" aria-pressed={!!i.pressed} onClick={i.onClick}>{body}</button> : <span>{body}</span>}
          </li>
        );
      })}
    </ul>
  );
}

export type Table = { cols: string[]; rows: (string | number)[][]; fmt?: ((v: any) => string)[] };
export function TableView({ table, caption }: { table: Table; caption: string }) {
  return (
    <div className="dt-scroll" tabIndex={0}>
      <table className="dtable">
        <caption className="sr">{caption}</caption>
        <thead><tr>{table.cols.map((c, i) => <th key={c} scope="col" className={i ? "num" : undefined}>{c}</th>)}</tr></thead>
        <tbody>
          {table.rows.map((r, k) => (
            <tr key={k}>{r.map((v, i) => (i ? <td key={i} className="num">{table.fmt?.[i]?.(v) ?? String(v)}</td> : <th key={i} scope="row">{String(v)}</th>))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const save = (name: string, href: string) => {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
};
export function downloadXlsx(title: string, t: Table) {
  const url = URL.createObjectURL(xlsx(t.cols, t.rows));
  save(`${title}.xlsx`, url);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// A table has no chart instance to export, so it is drawn on a canvas with the .dtable metrics (12px, 6px 10px cells, 1px rules)
export function downloadTablePng(title: string, t: Table, k: Tokens) {
  const S = 2, pad = 12, hh = 30, rh = 31, f = `400 12px ${k.font}`, fh = `500 12px ${k.font}`;
  const cells = t.rows.map((r) => r.map((v, i) => t.fmt?.[i]?.(v) ?? String(v)));
  const m = document.createElement("canvas").getContext("2d")!;
  const w = t.cols.map((c, i) => Math.ceil(Math.max(...[c, ...cells.map((r) => r[i])].map((v, j) => ((m.font = j ? f : fh), m.measureText(v).width)))) + 20);
  const tw = w.reduce((a, b) => a + b, 0), th = hh + cells.length * rh, W = tw + 2 + pad * 2, H = th + 2 + pad * 2;
  const c = document.createElement("canvas");
  c.width = W * S; c.height = H * S;
  const g = c.getContext("2d")!;
  g.scale(S, S); g.fillStyle = k.main; g.fillRect(0, 0, W, H); g.textBaseline = "middle";
  const x0 = pad + 1, y0 = pad + 1;
  g.save(); g.beginPath(); g.roundRect(x0, y0, tw, th, 7); g.clip();
  g.fillStyle = k.raised; g.fillRect(x0, y0, tw, hh);
  const row = (r: string[], y: number, h: number, font: string, color: string) => {
    let x = x0;
    r.forEach((v, i) => {
      g.font = font; g.fillStyle = color; g.textAlign = i ? "right" : "left";
      g.fillText(v, i ? x + w[i] - 10 : x + 10, y + h / 2 + 0.5);
      x += w[i];
    });
  };
  row(t.cols, y0, hh, fh, k.text2);
  cells.forEach((r, j) => {
    const y = y0 + hh + j * rh;
    g.fillStyle = k.border; g.fillRect(x0, y, tw, 1);
    row(r, y + 1, rh - 1, f, k.text);
  });
  g.restore();
  g.strokeStyle = k.border; g.lineWidth = 1; g.beginPath(); g.roundRect(pad + 0.5, pad + 0.5, tw + 1, th + 1, 8); g.stroke();
  save(`${title}.png`, c.toDataURL("image/png"));
}
export const downloadPng =(title: string, c: Chart, bg: string) => save(`${title}.png`, c.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: bg }));
