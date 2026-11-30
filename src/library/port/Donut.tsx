// Port of amhinsight stock/DonutChart.tsx: same option, rows come in as props
import { useMemo } from "react";
import { ChartCanvas, CURSOR, FONT, INK, richKey, withAlpha } from "./kit";

export type DonutDatum = { name: string; value: number; color: string; definition?: string; labelBg?: string; labelColor?: string };

export function Donut({ data, height = 260, activeName = null, onSelect }: { data: DonutDatum[]; height?: number; activeName?: string | null; onSelect?: (name: string) => void }) {
  const rich = useMemo(() => ({
    ...Object.fromEntries(data.map((d) => [richKey(d.name), { fontSize: 14, fontWeight: 400, fontFamily: FONT, padding: [5, 8, 3, 8], height: 20, borderRadius: 9, backgroundColor: d.labelBg ?? "#F8FAFC", color: d.labelColor ?? INK }])),
    count: { fontSize: 14, fontWeight: 700, fontFamily: FONT, color: INK, padding: [6, 0, 0, 0] },
    percent: { fontSize: 14, fontWeight: 500, fontFamily: FONT, color: INK, padding: [6, 0, 0, 0] },
  }), [data]);
  const defs = useMemo(() => new Map(data.map((d) => [d.name, d.definition ?? ""])), [data]);

  const option = useMemo(() => ({
    tooltip: {
      trigger: "item", borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 6, padding: 8,
      formatter: (p: { name: string; color?: string }) =>
        `<span style="display:inline-block;color:${p.color || INK};font-family:Manrope,sans-serif;font-size:14px;font-weight:500">${p.name}</span><br/><span style="display:inline-block;margin-top:6px;color:#475569;font-family:Manrope,sans-serif;font-size:14px;font-weight:400">${defs.get(p.name) ?? ""}</span>`,
      extraCssText: "box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);",
    },
    series: [{
      type: "pie", radius: ["24%", "66%"], center: ["50%", "50%"], avoidLabelOverlap: true,
      animationType: "scale", animationDuration: 600, animationDurationUpdate: 400, animationEasingUpdate: "cubicOut",
      itemStyle: { borderColor: "#FFFFFF", borderRadius: 6, borderWidth: 3 },
      emphasis: { scale: true },
      label: {
        show: true,
        formatter: (p: { name: string; value: number; percent: number }) =>
          `{${richKey(p.name)}|${p.name}}\n{count|${p.value.toLocaleString("en-US")}}  {percent|${p.percent.toFixed(1)}%}`,
        color: INK, fontFamily: FONT, fontSize: 14, overflow: "none", rich,
      },
      labelLine: { length: 24, length2: 14 },
      labelLayout: (p: { labelRect: { x: number }; rect: { x: number; width: number } }) => ({
        align: p.labelRect.x < p.rect.x + p.rect.width / 2 ? "right" : "left", hideOverlap: false,
      }),
      data: data.map((d) => {
        const opacity = activeName === null || activeName === d.name ? 1 : 0.24;
        const color = opacity === 1 ? d.color : withAlpha(d.color, opacity);
        return {
          name: d.name, value: d.value, itemStyle: { color }, emphasis: { itemStyle: { color } }, label: { opacity }, labelLine: { lineStyle: { color } },
          tooltip: { borderColor: d.color, borderWidth: 1, borderRadius: 6, padding: 8, textStyle: { fontFamily: FONT, fontSize: 14, color: INK } },
        };
      }),
    }],
  }), [activeName, data, rich, defs]);

  return <ChartCanvas label="Donut chart" className={CURSOR} option={option} height={height} onEvents={onSelect ? { click: (p) => p.name && onSelect(p.name) } : undefined} />;
}
