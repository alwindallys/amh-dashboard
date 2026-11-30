import type { ReactNode } from "react";
import { CoverageMap, sampleCoverage } from "../library/port/CoverageMap";
import { ChartCard } from "../library/port/kit";
import { I } from "./icons";
import { StockTable, stockTable } from "./StockTable";

export type Category = "Revenue" | "Inventory" | "Customer";
export const CATEGORIES: Category[] = ["Revenue", "Inventory", "Customer"];
// rows: the height a new tile starts with (rows of 150px); numbers default to 1, charts to 2. heights: the only heights allowed, default 1 to 3
// grid: the panel is already a table, so it has no table view to switch to
export type Panel = { t: string; cat: Category; sizes: number[]; rows?: number; heights?: number[]; num?: boolean; grid?: boolean; icon: ReactNode; render: () => ReactNode };

// shortcut: demo outlets, made once so the map, the table and the thumbnail agree; the data source is still open (docs/adr-002)
const COVERAGE = sampleCoverage();

export const PANEL: Record<string, Panel> = {
  coverage: {
    t: "Outlet coverage", cat: "Customer", sizes: [12, 9], rows: 4, heights: [4], icon: I.map,
    render: () => <div className="covpanel"><CoverageMap {...COVERAGE} /></div>,
  },
  territory: {
    t: "Outlet territory", cat: "Customer", sizes: [12, 9], rows: 4, heights: [4], icon: I.grid,
    render: () => <div className="covpanel"><CoverageMap {...COVERAGE} view="territory" /></div>,
  },
  stock: {
    t: "Stock", cat: "Inventory", sizes: [12], rows: 4, heights: [3, 4], grid: true, icon: I.box,
    render: () => <div className="covpanel"><ChartCard title="Stock"><StockTable /></ChartCard></div>,
  },
};

// The table view of each panel: column names, then rows. Number panels have none.
export const TBL: Record<string, () => { cols: string[]; rows: (string | number)[][] }> = {
  coverage: () => ({
    cols: ["Code", "Outlet", "Status", "City", "Province", "Revenue (IDR)"],
    rows: COVERAGE.points.map((p) => [p.code, p.name, p.status, p.city, p.province, Math.round(p.revenue).toLocaleString("en-US")]),
  }),
  territory: () => {
    const by = new Map<string, { province: string; city: string; n: number }>();
    COVERAGE.points.filter((p) => p.status === "Active").forEach((p) => { const e = by.get(p.city) ?? { province: p.province, city: p.city, n: 0 }; e.n += 1; by.set(p.city, e); });
    return { cols: ["Province", "Area", "Active customers"], rows: [...by.values()].sort((a, b) => b.n - a.n).map((e) => [e.province, e.city, e.n]) };
  },
  stock: stockTable,
};

export const LIBRARY = Object.entries(PANEL).map(([id, d]) => ({ id, ...d }));
