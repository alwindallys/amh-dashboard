import { describe, expect, it } from "vitest";
import { sidebarMenu } from "./menu";

const pages = Array.from({ length: 22 }, (_, i) => ({ id: `p${i}`, name: `Page ${i}`, tiles: [] }));
const current = (menu: ReturnType<typeof sidebarMenu>) =>
  menu.pages.flatMap((p) => [p, ...(p.subpages ?? [])]).filter((p) => p.current).map((p) => p.label);

describe("sidebar menu", () => {
  it("lists Workspace with at most 20 of its pages, and Library", () => {
    const menu = sidebarMenu(pages, "library");
    expect(menu.pages.map((p) => p.label)).toEqual(["Workspace", "Library"]);
    expect(menu.pages[0].subpages).toHaveLength(20);
    expect(current(menu)).toEqual(["Library"]);
  });

  it("marks one current page, falling back to Workspace for a page it does not list", () => {
    expect(current(sidebarMenu(pages, "workspace", "p1"))).toEqual(["Page 1"]);
    expect(current(sidebarMenu(pages, "workspace", "p21"))).toEqual(["Workspace"]);
    expect(current(sidebarMenu(pages, "workspace"))).toEqual(["Workspace"]);
    expect(current(sidebarMenu(pages, "trace"))).toEqual([]);
  });
});
