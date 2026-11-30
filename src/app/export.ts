import { toPng } from "html-to-image";
import { xlsx } from "../design-import/xlsx";
import { PANEL, TBL } from "./panels";

const saveAs = (name: string, href: string) => { const a = document.createElement("a"); a.href = href; a.download = name; a.click(); };

export type Sort = { col: number; dir: 1 | -1 } | undefined;
type Rows = (string | number)[][];
// a column is numeric when its first cell looks like a number (the same test the table uses to right-align it)
export const numeric = (rows: Rows, i: number) => i > 0 && /^[\d.,%\s-]+$/.test(String(rows[0]?.[i] ?? ""));
export function sortRows(rows: Rows, sort: Sort): Rows {
  if (!sort) return rows;
  const num = numeric(rows, sort.col), key = (r: Rows[number]) => (num ? parseFloat(String(r[sort.col]).replace(/,/g, "")) || 0 : String(r[sort.col]));
  return [...rows].sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir; });
}

// Excel is the panel's table, in the order the person sorted it; PNG is the panel as drawn (without its buttons)
export async function exportPanel(kind: "png" | "xlsx", id: string, node: HTMLElement, sort?: Sort) {
  const name = PANEL[id].t;
  if (kind === "xlsx") {
    const { cols, rows } = TBL[id]();
    const url = URL.createObjectURL(xlsx(cols, sortRows(rows, sort)));
    saveAs(`${name}.xlsx`, url);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const bg = getComputedStyle(node).getPropertyValue("--surface").trim() || "#fff";
  saveAs(`${name}.png`, await toPng(node, { pixelRatio: 2, backgroundColor: bg, filter: (n) => !(n instanceof Element && n.matches(".tacts, .fs header > span")) }));
}
