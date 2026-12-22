// The user's pages: which panels sit on a page, how wide and how tall. shortcut: saved in this browser only; move to the dashboard server (docs/adr-001) when it is wired in.
import { PANEL } from "./panels";

export type Tile = { uid: string; id: string; w: number; h: number };
export type Page = { id: string; name: string; tiles: Tile[]; draft?: boolean };

// Widths are 1/4, 2/4, 3/4 or a full row (of 12 columns); heights are 1 to 4 rows of 150px, of which a panel allows 1 to 3 unless it says otherwise
export const WIDTHS = [3, 6, 9, 12];
export const HEIGHTS = [1, 2, 3, 4];
export const WN: Record<number, string> = { 3: "1/4", 6: "2/4", 9: "3/4", 12: "Full" };
export const HL = (n: number) => n + (n === 1 ? " row" : " rows");
export const snapUp = (w: number): number => (w <= 3 ? 3 : w <= 6 ? 6 : w <= 9 ? 9 : 12);
export const widths = (id: string) => [...new Set(PANEL[id].sizes.map(snapUp))];
export const heights = (id: string) => PANEL[id].heights ?? [1, 2, 3];

const uid = () => Math.random().toString(36).slice(2, 9);
export const tile = (id: string, w?: number, h?: number, keep?: string): Tile => ({
  uid: keep ?? uid(), id,
  w: snapUp(w ?? PANEL[id].sizes[0]),
  h: heights(id).includes(h as number) ? (h as number) : PANEL[id].rows ?? (PANEL[id].sizes[0] === 3 ? 1 : 2),
});

// The developer's pages are templates: always as shipped, never saved. Only the user's own pages are kept.
const T = (id: string, w: number) => tile(id, w);
export const templates = (): Page[] => [
  { id: "customer", name: "Customer", tiles: [T("coverage", 12), T("territory", 12)] },
  { id: "inventory", name: "Inventory", tiles: [T("stock", 12)] },
];
export const isTemplate = (p: Page) => templates().some((t) => t.id === p.id);

// Read what was saved; anything unknown (a panel that no longer exists, bad json) is dropped rather than shown broken
export function load(raw: string | null): Page[] {
  let saved: unknown;
  try { saved = JSON.parse(raw ?? "[]"); } catch { saved = []; }
  const own = (Array.isArray(saved) ? saved : []).flatMap((p): Page[] => {
    if (!p || typeof p.id !== "string" || typeof p.name !== "string" || !Array.isArray(p.tiles) || templates().some((t) => t.id === p.id)) return [];
    return [{ id: p.id, name: p.name, tiles: p.tiles.filter((t: Tile) => t && PANEL[t.id]).map((t: Tile) => tile(t.id, t.w, t.h, t.uid)) }];
  });
  return [...templates(), ...own];
}

// Drafts nobody filled in are dropped, so opening "New page" by accident leaves nothing behind
export const dropDrafts = (pages: Page[], keep?: string) => pages.filter((p) => !p.draft || p.id === keep);
export const saved = (pages: Page[]) => JSON.stringify(pages.filter((p) => !isTemplate(p) && !p.draft));

// Pages of the person's own; the same 20 the breadcrumb menu lists
export const MAX_PAGES = 20;
// "New page", then "New page 2" and so on, so pages made one after another stay apart
export const freshName = (ps: Page[]) => {
  let n = 1;
  const name = () => (n > 1 ? `New page ${n}` : "New page");
  while (ps.some((p) => p.name === name())) n++;
  return name();
};

export const KEY = { pages: "amh-dashboard:pages", last: "amh-dashboard:last", bar: "amh-dashboard:pin-bar", traceLook: "amh-dashboard:trace-look" };
export const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
