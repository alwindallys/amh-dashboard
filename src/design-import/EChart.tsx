import { BarChart, LineChart, PieChart } from "echarts/charts";
import { GridComponent, MarkPointComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { chartTokens, type Tokens } from "./echarts";

echarts.use([BarChart, LineChart, PieChart, GridComponent, MarkPointComponent, TooltipComponent, CanvasRenderer]);

/** Renders an option built from the current tokens; scheme changes the tokens, so pass it to redraw on light or dark.
 *  build must be stable between renders unless the chart should redraw. onSelect gets the clicked slice or bar name. */
export function EChart({ build, scheme, height = "100%", label, onSelect }: { build: (t: Tokens) => echarts.EChartsCoreOption; scheme: string; height?: number | string; label: string; onSelect?: (name: string) => void }) {
  const box = useRef<HTMLDivElement>(null), chart = useRef<echarts.ECharts>(undefined), pick = useRef(onSelect);
  pick.current = onSelect;
  useEffect(() => {
    const c = (chart.current = echarts.init(box.current!, undefined, { renderer: "canvas" }));
    c.on("click", (p) => { if (p.name) pick.current?.(p.name); });
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(box.current!);
    return () => { ro.disconnect(); c.dispose(); };
  }, []);
  useEffect(() => { chart.current?.setOption(build(chartTokens(box.current!)), true); }, [build, scheme]);
  return <div ref={box} role="img" aria-label={label} style={{ width: "100%", height, cursor: onSelect ? "pointer" : undefined }} />;
}
