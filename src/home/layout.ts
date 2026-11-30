// A size is "<twelfths>w<rows>": 6w2 is half the row and two 150px rows tall (same keys as prototypes/prototype.html)
export type ChartType = "number" | "donut" | "pie" | "line" | "area" | "bar" | "hbar" | "list";
export type Category = "Revenue" | "Inventory" | "Customer";
export type PanelDef = { id: string; title: string; note: string; cat: Category; type: ChartType };
export type Tile = { id: string; size: string };
// The first three fields are the document the server stores; the rest comes from the server and is never saved back
export type Page = { name: string; tiles: Tile[]; quiet: string[]; id?: string; version?: number; scope?: "global" | "personal"; mine?: boolean; owner?: string; canEdit?: boolean; shares?: string[] };
export type Home = { pi: number; pages: Page[] };

// The panels ported from amhinsight's stock and outlet modules
export const PANELS: PanelDef[] = [
  { id: "branches", title: "Branches", note: "Branches holding stock.", cat: "Inventory", type: "number" },
  { id: "products", title: "Products", note: "Products in stock across the chosen branches.", cat: "Inventory", type: "number" },
  { id: "stockValue", title: "Stock value", note: "Stock on hand at its unit price.", cat: "Inventory", type: "number" },
  { id: "movement", title: "Movement", note: "Product lines by how fast they sell. Pick a slice to filter.", cat: "Inventory", type: "donut" },
  { id: "status", title: "Stock status", note: "Product lines by stock level. Pick a bar to filter.", cat: "Inventory", type: "hbar" },
  { id: "topStock", title: "Top stock value", note: "The ten products holding the most value.", cat: "Inventory", type: "hbar" },
  { id: "stockByBranch", title: "Stock value by branch", note: "Stock on hand at its unit price, per branch.", cat: "Inventory", type: "bar" },
  { id: "noSales3", title: "No sales over 3 months", note: "Lines in stock with no sale in the last 3 months.", cat: "Inventory", type: "number" },
  { id: "noSales6", title: "No sales over 6 months", note: "Lines in stock with no sale in the last 6 months.", cat: "Inventory", type: "number" },
  { id: "exp15", title: "Expiring within 1.5 years", note: "Lines whose batch expires within 18 months.", cat: "Inventory", type: "number" },
  { id: "exp1", title: "Expiring within 1 year", note: "Lines whose batch expires within 12 months.", cat: "Inventory", type: "number" },
  { id: "expiry", title: "Expiry window", note: "Product lines by time left before their batch expires. Pick a row to filter.", cat: "Inventory", type: "list" },
  { id: "revenue", title: "Revenue", note: "Invoiced revenue.", cat: "Revenue", type: "number" },
  { id: "outlets", title: "Active outlets", note: "Outlets that bought in the month.", cat: "Customer", type: "number" },
  { id: "units", title: "Units sold", note: "Units invoiced.", cat: "Revenue", type: "number" },
  { id: "revPerOutlet", title: "Revenue per outlet", note: "Revenue divided by active outlets.", cat: "Revenue", type: "number" },
  { id: "revTrend", title: "Revenue trend", note: "Monthly revenue, one year against another. Pick a month to filter.", cat: "Revenue", type: "line" },
  { id: "movementYoY", title: "Movement YoY", note: "Monthly movement compared year over year.", cat: "Revenue", type: "bar" },
  { id: "forecast", title: "Revenue forecast", note: "Monthly revenue and the next three months, projected from the last six.", cat: "Revenue", type: "area" },
  { id: "revByType", title: "Revenue by customer type", note: "Share of revenue per type of outlet.", cat: "Customer", type: "pie" },
  { id: "topOutlets", title: "Top outlets", note: "The ten outlets with the most revenue.", cat: "Customer", type: "hbar" },
  { id: "revByBranch", title: "Revenue by branch", note: "Monthly revenue per branch.", cat: "Revenue", type: "line" },
];
export const PANEL = Object.fromEntries(PANELS.map((p) => [p.id, p])) as Record<string, PanelDef>;
export const CATEGORIES: Category[] = ["Revenue", "Inventory", "Customer"];

const SIZES: Record<ChartType, { w: number[]; h: number[] }> = {
  number: { w: [3, 6], h: [1] },
  donut: { w: [3, 6], h: [1, 2] },
  pie: { w: [3, 6], h: [1, 2] },
  line: { w: [6, 12], h: [2, 3] },
  area: { w: [6, 12], h: [2, 3] },
  bar: { w: [6, 12], h: [2, 3] },
  hbar: { w: [6, 12], h: [2, 3] },
  list: { w: [6, 12], h: [2, 3] },
};
export const limits = (t: ChartType) => SIZES[t];
export const WIDTHS: Record<number, string> = { 3: "Quarter", 6: "Half", 12: "Full" };
export const HEIGHTS: Record<number, string> = { 1: "Short", 2: "Medium", 3: "Tall" };
export const parse = (s: string) => s.split("w").map(Number) as [number, number];
export const sizes = (t: ChartType) => SIZES[t].h.flatMap((h) => SIZES[t].w.map((w) => `${w}w${h}`));
export const sizeName = (s: string) => {
  const [w, h] = parse(s);
  return `${WIDTHS[w]} × ${HEIGHTS[h]}`;
};
export const defaultSize = (t: ChartType) => (t === "number" ? "3w1" : t === "donut" || t === "pie" ? "6w2" : `6w${SIZES[t].h[0]}`);
// The closest size this type can take, so a width or height change from the menu keeps the other side when it can
export function fit(t: ChartType, w: number, h: number) {
  const l = SIZES[t], near = (a: number[], v: number) => a.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b));
  return `${near(l.w, w)}w${near(l.h, h)}`;
}

// Columns a width really takes in a grid cw px wide: a quarter under 140px becomes a half, a half under 300px the full row
export function span(w: number, cw: number) {
  const px = (k: number) => (k / 12) * (cw + 20) - 20;
  if (cw < 320) return 12;
  if (w <= 3) return px(3) < 140 ? 6 : 3;
  if (w <= 6) return px(6) < 300 ? 12 : 6;
  return 12;
}

// The allowed size closest to a pointer that has stretched the panel to cols x rows
export function nearest(t: ChartType, cols: number, rows: number, cw: number) {
  let best = "", bd = Infinity;
  for (const s of sizes(t)) {
    const [w, h] = parse(s);
    const d = (span(w, cw) - cols) ** 2 + (h - rows) ** 2;
    if (d < bd) [bd, best] = [d, s];
  }
  return best;
}

const t = (id: string, size?: string): Tile => ({ id, size: size ?? defaultSize(PANEL[id].type) });
export const DEFAULT: Home = {
  pi: 0,
  pages: [
    { name: "Stock", quiet: [], tiles: [t("branches"), t("products"), t("stockValue", "6w1"), t("movement"), t("status"), t("stockByBranch"), t("topStock")] },
    { name: "Risk", quiet: [], tiles: [t("noSales3"), t("noSales6"), t("exp15"), t("exp1"), t("expiry"), t("movement")] },
    {
      name: "Outlet", quiet: [],
      tiles: [t("revenue"), t("outlets"), t("units"), t("revPerOutlet"), t("revTrend", "12w2"), t("movementYoY"), t("forecast"), t("revByType"), t("topOutlets"), t("revByBranch", "12w2")],
    },
  ],
};
export const NAME_MAX = 24;
// "/" is the workspace landing (every page as a card); each page is /pages/<n>. -1 means the route is not a Home page
export const pageRoute = (i: number) => `/pages/${i + 1}`;
export function pageAt(route: string) {
  const m = /^\/pages\/([1-9]\d{0,2})$/.exec(route.split(/[?#]/)[0]);
  return m ? +m[1] - 1 : -1;
}

export const doc = (p: Page) => ({ name: p.name, tiles: p.tiles, quiet: p.quiet });

// One stored page, from the browser or the request body: anything unknown is dropped. null means it is not a page at all
export function cleanPage(p: any): Page | null {
  if (typeof p?.name !== "string" || !Array.isArray(p.tiles)) return null;
  const ids = new Set<string>();
  const tiles = p.tiles.flatMap((x: any): Tile[] => {
    const def = PANEL[x?.id];
    if (!def || !Object.hasOwn(PANEL, x.id) || ids.has(x.id)) return [];
    ids.add(x.id);
    return [{ id: x.id, size: sizes(def.type).includes(x.size) ? x.size : defaultSize(def.type) }];
  });
  const quiet = Array.isArray(p.quiet) ? p.quiet.filter((q: unknown) => typeof q === "string" && ids.has(q)) : [];
  return { name: p.name.trim().slice(0, NAME_MAX) || "Page", tiles, quiet };
}

// Stored layouts come from the browser, so a broken store falls back to the default
export function load(raw: string | null): Home {
  try {
    const v = JSON.parse(raw ?? "");
    if (!Array.isArray(v?.pages)) return DEFAULT;
    const pages = (v.pages as unknown[]).slice(0, 12).flatMap((p) => cleanPage(p) ?? []);
    if (!pages.length) return DEFAULT;
    return { pi: Number.isInteger(v.pi) && v.pi >= 0 && v.pi < pages.length ? v.pi : 0, pages };
  } catch {
    return DEFAULT;
  }
}
