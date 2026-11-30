// Shared pieces for the ports of amhinsight's chart components: the SVG chart canvas, the card, the empty state and the palette
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { BarChart, CustomChart, LineChart, PieChart, ScatterChart } from "echarts/charts";
import { DataZoomComponent, GraphicComponent, GridComponent, LegendComponent, MarkLineComponent, MarkPointComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { LegacyGridContainLabel } from "echarts/features";
import { SVGRenderer } from "echarts/renderers";

echarts.use([LegacyGridContainLabel, CustomChart, DataZoomComponent, VisualMapComponent, BarChart, LineChart, PieChart, ScatterChart, GraphicComponent, GridComponent, LegendComponent, MarkLineComponent, MarkPointComponent, TooltipComponent, SVGRenderer]);
export type Chart = echarts.ECharts;

export const FORECAST = "#7C5CF0";
export const ACTUAL = "#1F8CFF";
export const INK = "#00356E";
export const FONT = "Manrope, sans-serif";

export function withAlpha(color: string, alpha: number) {
  const hex = color.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return color;
  const v = Number.parseInt(hex, 16);
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${alpha})`;
}

export function formatShortUnit(value: number) {
  const n = Math.floor(Number.isFinite(value) ? value : 0), sign = n < 0 ? "-" : "", a = Math.abs(n);
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${sign}${(a / 1e3).toFixed(1)}K`;
  return n.toLocaleString("en-US");
}

export function niceAxisScale(max: number, steps = 3) {
  if (!Number.isFinite(max) || max <= 0) return { min: 0, max: 1, interval: 1 };
  const raw = max / Math.max(1, steps), exp = Math.floor(Math.log10(raw)), f = raw / 10 ** exp;
  const interval = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * 10 ** exp;
  return { min: 0, max: Math.ceil(max / interval) * interval, interval };
}

// Same contract as amhinsight's EChartCanvas: SVG renderer, a fixed height, tooltips appended to the body
export function ChartCanvas({ option, height, className, onEvents, onReady, label }: {
  option: any; height: number; className?: string; label: string;
  onEvents?: Record<string, (p: any) => void>; onReady?: (c: Chart) => void;
}) {
  const el = useRef<HTMLDivElement>(null), inst = useRef<Chart | null>(null), ev = useRef(onEvents), ready = useRef(onReady);
  ev.current = onEvents; ready.current = onReady;
  useEffect(() => {
    const c = echarts.init(el.current!, undefined, { renderer: "svg" });
    inst.current = c;
    for (const name of ["click", "mouseover", "mouseout", "datazoom", "finished"]) c.on(name, (p) => ev.current?.[name]?.(p));
    ready.current?.(c);
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); c.dispose(); inst.current = null; };
  }, []);
  useEffect(() => {
    const tt = option.tooltip;
    inst.current?.setOption({ ...option, tooltip: tt && { appendTo: "body", confine: false, ...tt, extraCssText: `${tt.extraCssText ?? ""};z-index:99999;pointer-events:none;` } }, { notMerge: true });
  }, [option]);
  return <div ref={el} className={`lib-chart ${className ?? ""}`} role="img" aria-label={label} style={{ height }} />;
}

export const NEGATIVE = "#E04857";
export const EXPIRY = { expired: "#475569", underOneYear: "#BE123C", oneToOneHalfYears: "#F59E0B", overOneHalfYears: "#059669" } as const;
export const formatNumber = (v: number) => Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const CURSOR = "lib-pointer";

export function ChartCard({ title, description, actions, children }: { title: string; description?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="lib-card">
      <header>
        <div>
          <h3>{title}</h3>
          {description ? <p>{description}</p> : null}
        </div>
        {actions}
      </header>
      <div className="lib-card-body">{children}</div>
    </section>
  );
}

export const EmptyState = ({ message = "No stock records match the current filters." }: { message?: string }) => <div className="lib-empty">{message}</div>;

export const richKey = (name: string) => name.replace(/[^a-zA-Z0-9]/g, "") || "label";
export type { RefObject };
