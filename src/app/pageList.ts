// What amh's search lists for Dashboard. No imports: amh loads this without the rest of Dashboard.

// amh takes at most 50 pages and labels of at most 80 characters, and rejects the whole list beyond that
export const searchList = (pages: { id: string; name: string }[]) => [
  { label: "Workspace", route: "/" },
  { label: "Library", route: "/library" },
  { label: "Trace", route: "/trace" },
  ...pages.map((p) => ({ label: p.name.slice(0, 80), route: `/${p.id}`, parents: ["Workspace"] })),
].slice(0, 50);

// The pages amh ships with, plus the person's saved ones (see pages.ts)
export const TEMPLATE_PAGES = [{ id: "customer", name: "Customer" }, { id: "inventory", name: "Inventory" }];
export function savedPages(raw: string | null): { id: string; name: string }[] {
  let saved: unknown;
  try { saved = JSON.parse(raw ?? "[]"); } catch { saved = []; }
  const own = (Array.isArray(saved) ? saved : []).filter((p) => p && typeof p.id === "string" && typeof p.name === "string" && p.name && Array.isArray(p.tiles) && !TEMPLATE_PAGES.some((t) => t.id === p.id));
  return [...TEMPLATE_PAGES, ...own];
}
