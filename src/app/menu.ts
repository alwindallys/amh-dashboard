import type { PageMenu } from "../contract";
import type { Page } from "./pages";

// The pages amh lists in its sidebar. amh takes at most 20 subpages and rejects all the breadcrumbs above that.
export const sidebarMenu = (pages: Page[], section: "workspace" | "library" | "trace", openId?: string): PageMenu => {
  const subpages = pages.slice(0, 20).map((p) => ({ label: p.name, route: `/${p.id}`, current: p.id === openId }));
  return {
    pages: [
      // Workspace is the current page itself when no listed page is open
      { label: "Workspace", route: "/", current: section === "workspace" && !subpages.some((s) => s.current), subpages },
      { label: "Library", route: "/library", current: section === "library" },
    ],
  };
};
