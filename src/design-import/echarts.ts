import type { EChartsCoreOption } from "echarts/core";

// The stock and outlet charts of amhinsight as option builders: Manrope text, a white tooltip with a soft border and radius,
// name pills, rounded bars and straight year over year lines. Colors come from the design tokens so light and dark both work.
export type Tokens = { text: string; muted: string; card: string; border: string; axis: string; line: string; primary: string; amber: string; blue: string; font: string; shadow: string };

// Custom properties hold light-dark() as text, so read each one back as a computed color from a probe element
export function chartTokens(el: HTMLElement): Tokens {
  const probe = document.createElement("i");
  el.append(probe);
  const get = (v: string) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
  const card = get("--di-card");
  const dark = (card.match(/\d+/g) ?? [255]).slice(0, 3).map(Number).reduce((a, b) => a + b, 0) < 384;
  const t: Tokens = {
    text: get("--di-text"), muted: get("--di-muted"), card, border: get("--di-border"),
    axis: dark ? "#8FA3C4" : "#4B5563", line: dark ? "#1E3150" : "#E2E8F0",
    primary: dark ? "#6FA8E8" : "#1E5FA8", amber: "#F59E0B", blue: dark ? "#4DA3FF" : "#1F8CFF",
    font: getComputedStyle(el).fontFamily, shadow: dark ? "0 2px 8px rgba(0,0,0,.4)" : "0 2px 8px rgba(0,0,0,.1)",
  };
  probe.remove();
  return t;
}

const alpha = (hex: string, a: number) => { const v = parseInt(hex.slice(1), 16); return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${a})`; };

export const tooltip = (t: Tokens) => ({
  confine: true, backgroundColor: t.card, borderColor: t.line, borderWidth: 1, padding: [8, 14],
  textStyle: { color: t.text, fontFamily: t.font, fontSize: 14 }, extraCssText: `border-radius:6px;box-shadow:${t.shadow};`,
});

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const dot = (c: string) => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c};margin-right:8px"></span>`;
/** A tooltip body: a medium weight title, then a row per series with a dot, the name and a right aligned value */
export const tip = (title: string, rows: { color: string; name: string; value: string }[], t: Tokens, foot = "") =>
  `<div style="font-weight:500;margin-bottom:6px">${esc(title)}</div><table style="width:100%;border-collapse:collapse">${rows
    .map((r) => `<tr><td style="padding:1px 0;font-size:13px">${dot(r.color)}${esc(r.name)}</td><td style="padding:1px 0 1px 28px;font-weight:500;font-size:13px;text-align:right;color:${t.text}">${esc(r.value)}</td></tr>`)
    .join("")}</table>${foot}`;
/** A name and its definition, as the stock donut and health bars show on hover */
const define = (name: string, color: string, def: string, t: Tokens) =>
  `<span style="color:${color};font-weight:500">${esc(name)}</span><br/><span style="display:inline-block;margin-top:6px;color:${t.axis}">${esc(def)}</span>`;

export type Item = { name: string; value: number; color: string; definition: string };
export type Line = { name: string; values: (number | null)[]; color: string };

const key = (n: string) => n.replace(/[^a-zA-Z0-9]/g, "") || "label";
const on = (active: string | null, name: string) => active === null || active === name;
const faded = (i: Item, active: string | null) => (on(active, i.name) ? i.color : alpha(i.color, 0.24));
// Name as a soft pill, as the stock charts draw category labels
const pills = (items: Item[], t: Tokens, active: string | null) =>
  Object.fromEntries(items.map((i) => [key(i.name), { fontSize: 14, fontFamily: t.font, padding: [5, 8, 3, 8], height: 20, borderRadius: 9, backgroundColor: alpha(i.color, 0.14), color: t.text, opacity: on(active, i.name) ? 1 : 0.24 }]));

/** Stock movement donut: outside labels with a name pill, count and percent; other slices fade while one is selected */
export function movementDonut(items: Item[], t: Tokens, active: string | null): EChartsCoreOption {
  return {
    tooltip: { ...tooltip(t), trigger: "item", padding: 8, formatter: (p: any) => define(p.name, p.color, items.find((i) => i.name === p.name)?.definition ?? "", t) },
    series: [{
      type: "pie", radius: ["24%", "66%"], center: ["50%", "50%"], avoidLabelOverlap: true, animationType: "scale", animationDurationUpdate: 400,
      itemStyle: { borderColor: t.card, borderRadius: 6, borderWidth: 3 }, emphasis: { scale: true },
      label: { show: true, color: t.text, fontFamily: t.font, fontSize: 14, overflow: "none",
        formatter: (p: any) => `{${key(p.name)}|${p.name}}\n{count|${p.value.toLocaleString("en")}}  {percent|${p.percent.toFixed(1)}%}`,
        rich: { ...pills(items, t, active), count: { fontSize: 14, fontWeight: 700, fontFamily: t.font, color: t.text, padding: [6, 0, 0, 0] }, percent: { fontSize: 14, fontWeight: 500, fontFamily: t.font, color: t.text, padding: [6, 0, 0, 0] } } },
      labelLine: { length: 24, length2: 14 },
      labelLayout: (p: any) => ({ align: p.labelRect.x < p.rect.x + p.rect.width / 2 ? "right" : "left", hideOverlap: false }),
      data: items.map((i) => ({ name: i.name, value: i.value, itemStyle: { color: faded(i, active) }, emphasis: { itemStyle: { color: faded(i, active) } }, label: { opacity: on(active, i.name) ? 1 : 0.24 }, labelLine: { lineStyle: { color: faded(i, active) } }, tooltip: { borderColor: i.color } })),
    }],
  };
}

/** Stock health bars: a name pill on the left, thick rounded bars, count and percent at the end */
export function healthBars(items: Item[], t: Tokens, active: string | null): EChartsCoreOption {
  const total = items.reduce((s, i) => s + i.value, 0) || 1, max = Math.max(...items.map((i) => i.value), 0);
  return {
    grid: { left: 32, right: 116, top: 24, bottom: 8, containLabel: true },
    xAxis: { type: "value", show: false, max: max * 1.015 || 1 },
    yAxis: { type: "category", inverse: true, data: items.map((i) => i.name), axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { fontFamily: t.font, overflow: "none", formatter: (v: string) => `{${key(v)}|${v}}`, rich: pills(items, t, active) } },
    tooltip: { ...tooltip(t), trigger: "item", padding: 8, formatter: (p: any) => define(p.name, p.color, items.find((i) => i.name === p.name)?.definition ?? "", t) },
    series: [{
      type: "bar", barWidth: 28, animationDuration: 1000, animationDurationUpdate: 200, animationEasing: "cubicOut",
      data: items.map((i) => ({ value: i.value, name: i.name, itemStyle: { color: faded(i, active), borderRadius: 6 }, label: { opacity: on(active, i.name) ? 1 : 0.24 }, emphasis: { scale: true, scaleSize: 10, itemStyle: { color: faded(i, active) } } })),
      label: { show: true, position: "right", fontFamily: t.font, fontSize: 14, formatter: (p: any) => `{count|${p.value.toLocaleString("en")}}  {percent|${((p.value / total) * 100).toFixed(1)}%}`,
        rich: { count: { color: t.text, fontFamily: t.font, fontSize: 14, fontWeight: 700 }, percent: { color: t.text, fontFamily: t.font, fontSize: 14, fontWeight: 400 } } },
    }],
  };
}

/** Outlet year over year lines: straight 2px lines, 7px dots, a label on each peak, dotted grid and a variance row in the tooltip */
export function yoyLines(labels: string[], a: Line, b: Line, t: Tokens, fmt: (v: number) => string, axisName: string): EChartsCoreOption {
  const peak = (s: Line) => { const v = s.values.map((x) => x ?? -Infinity); return v.indexOf(Math.max(...v)); };
  const series = (s: Line, text: string) => ({
    name: s.name, type: "line", smooth: false, showSymbol: true, symbolSize: 7, data: s.values, itemStyle: { color: s.color }, lineStyle: { width: 2 }, emphasis: { scale: 1.2, lineStyle: { width: 2 } },
    markPoint: { silent: true, animation: false, symbolSize: 0, emphasis: { disabled: true },
      label: { show: true, position: "top", distance: 8.5, color: text, fontSize: 12, fontWeight: 300, fontFamily: t.font, formatter: fmt(s.values[peak(s)] ?? 0) },
      data: s.values.some((x) => x) ? [{ coord: [peak(s), s.values[peak(s)]] }] : [] },
  });
  return {
    color: [a.color, b.color], axisPointer: { triggerEmphasis: false },
    tooltip: { ...tooltip(t), trigger: "axis", axisPointer: { type: "line" }, formatter: (ps: any[]) => {
      const i = ps[0]?.dataIndex ?? 0, va = a.values[i], vb = b.values[i];
      const row = (s: Line, v: number | null) => ({ color: s.color, name: s.name, value: v == null ? "—" : fmt(v) });
      const d = va != null && vb != null ? vb - va : null, up = (d ?? 0) >= 0;
      const foot = d == null ? "" : `<div style="margin-top:6px;border-top:1px solid ${t.line};padding-top:6px;color:${up ? "#047857" : "#BE123C"};font-size:13px">${up ? "+" : ""}${fmt(d)}${va ? ` (${up ? "+" : ""}${((d / Math.abs(va)) * 100).toFixed(1)}%)` : ""}</div>`;
      return tip(labels[i] ?? "", [row(a, va), row(b, vb)], t, foot);
    } },
    grid: { left: 24, right: 26, top: 42, bottom: 34, containLabel: true },
    xAxis: { type: "category", data: labels, axisLine: { lineStyle: { color: t.line } }, axisTick: { show: false }, axisLabel: { color: t.axis, fontSize: 13, fontFamily: t.font, fontWeight: 300, margin: 10, interval: 0 } },
    yAxis: { type: "value", name: axisName, nameLocation: "end", nameGap: 16, nameTextStyle: { color: t.axis, fontSize: 12, fontFamily: t.font, align: "left" }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: t.line, type: [1, 4], width: 1 } }, axisLabel: { color: t.axis, fontSize: 13, fontFamily: t.font, fontWeight: 300, formatter: (v: number) => fmt(v) } },
    series: [series(a, "#92400E"), series(b, t.primary)],
  };
}

/** Stock movement year over year bars: 4px rounded tops at 35% width, shaded hover band */
export function bars(labels: string[], series: Line[], t: Tokens, fmt: (v: number) => string): EChartsCoreOption {
  return {
    tooltip: { ...tooltip(t), trigger: "axis", axisPointer: { type: "shadow", shadowStyle: { color: t.border, opacity: 0.5 } },
      formatter: (ps: any[]) => tip(ps[0]?.name ?? "", ps.map((p) => ({ color: p.color, name: p.seriesName, value: fmt(Number(p.value ?? 0)) })), t) },
    grid: { left: 24, right: 26, top: 42, bottom: 34, containLabel: true },
    xAxis: { type: "category", data: labels, axisTick: { show: false }, axisLine: { lineStyle: { color: t.line } }, axisLabel: { color: t.axis, fontSize: 13, fontFamily: t.font, fontWeight: 300, margin: 10 } },
    yAxis: { type: "value", axisLabel: { color: t.axis, fontSize: 12, fontFamily: t.font, formatter: (v: number) => String(v) }, splitLine: { lineStyle: { color: t.line, type: "dashed" } } },
    series: series.map((s) => ({
      name: s.name, type: "bar", barWidth: "35%", barGap: "20%", data: s.values,
      itemStyle: { color: s.color, borderRadius: [4, 4, 0, 0] }, emphasis: { itemStyle: { color: s.color } },
      label: { show: true, position: "top", color: t.axis, fontSize: 11, fontFamily: t.font, formatter: (p: any) => String(p.value) },
    })),
  };
}
