// Port of amhinsight stock/HorizontalBarChart.tsx: same option, rows come in as props
import { useMemo, useState } from "react";
import { ChartCanvas, CURSOR, FONT, INK, richKey, withAlpha } from "./kit";

export type BarDatum = { name: string; value: number; color: string; definition: string; labelBg?: string; labelColor?: string };

export function HorizontalBar({ data, height = 260, activeName = null, onSelect, labelStyle = "pill" }: {
  data: BarDatum[]; height?: number; activeName?: string | null; onSelect?: (name: string) => void; labelStyle?: "pill" | "text";
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const defs = useMemo(() => new Map(data.map((d) => [d.name, d.definition])), [data]);
  const total = useMemo(() => data.reduce((s, d) => s + d.value, 0), [data]);
  const maxVal = useMemo(() => Math.max(...data.map((d) => d.value), 0), [data]);
  const grow = maxVal > 0 ? maxVal * 0.015 : 0;
  const xMax = maxVal > 0 ? maxVal + grow : 1;

  const option = useMemo(() => {
    const rich = Object.fromEntries(data.map((d) => [richKey(d.name), {
      ...(labelStyle === "pill"
        ? { fontSize: 14, fontWeight: 400, fontFamily: FONT, padding: [5, 8, 3, 8], height: 20, borderRadius: 9, backgroundColor: d.labelBg ?? "#F8FAFC", color: d.labelColor ?? INK }
        : { fontSize: 14, fontWeight: 400, fontFamily: FONT, padding: [0, 0, 0, 0], color: d.labelColor ?? d.color }),
      opacity: activeName === null || activeName === d.name ? 1 : 0.24,
    }]));
    return {
      grid: { left: 32, right: 116, top: 24, bottom: 8, containLabel: true },
      xAxis: { type: "value", show: false, max: xMax },
      yAxis: {
        type: "category", inverse: true, data: data.map((d) => d.name), axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { fontFamily: FONT, overflow: "none", formatter: (v: string) => `{${richKey(v)}|${v}}`, rich },
      },
      tooltip: {
        trigger: "item",
        formatter: (p: { name: string; color: string }) =>
          `<span style="display:inline-block;color:${p.color || INK};font-family:Manrope,sans-serif;font-size:14px;font-weight:500">${p.name}</span><br/><span style="display:inline-block;margin-top:6px;color:#475569;font-family:Manrope,sans-serif;font-size:14px;font-weight:400">${defs.get(p.name) ?? ""}</span>`,
        extraCssText: "box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);",
      },
      series: [{
        type: "bar", barWidth: 28, animation: true, animationDuration: 1000, animationDurationUpdate: 200, animationEasing: "cubicOut", animationEasingUpdate: "cubicOut",
        data: data.map((d, i) => {
          const opacity = activeName === null || activeName === d.name ? 1 : 0.24;
          const color = opacity === 1 ? d.color : withAlpha(d.color, opacity);
          return {
            value: hovered === i && d.value > 0 ? d.value + grow : d.value, name: d.name, originalValue: d.value,
            itemStyle: { color, borderRadius: 6 }, label: { opacity },
            emphasis: { scale: true, scaleSize: 10, itemStyle: { color } },
            tooltip: { borderColor: d.color, borderWidth: 1, borderRadius: 6, padding: 8, textStyle: { fontFamily: FONT, fontSize: 14, color: INK } },
          };
        }),
        label: {
          show: true, position: "right", fontFamily: FONT, fontSize: 14,
          formatter: (p: { value: number; data?: { originalValue?: number } }) => {
            const v = p.data?.originalValue ?? p.value;
            return `{count|${v.toLocaleString("en-US")}}  {percent|${(total > 0 ? (v / total) * 100 : 0).toFixed(1)}%}`;
          },
          rich: { count: { color: INK, fontFamily: FONT, fontSize: 14, fontWeight: 700 }, percent: { color: INK, fontFamily: FONT, fontSize: 14, fontWeight: 500 } },
        },
      }],
    };
  }, [activeName, data, defs, total, hovered, grow, xMax, labelStyle]);

  return (
    <ChartCanvas label="Horizontal bar chart" className={CURSOR} option={option} height={height}
      onEvents={{
        ...(onSelect ? { click: (p) => p.name && onSelect(p.name) } : {}),
        mouseover: (p) => typeof p.dataIndex === "number" && setHovered(p.dataIndex),
        mouseout: () => setHovered(null),
      }} />
  );
}
