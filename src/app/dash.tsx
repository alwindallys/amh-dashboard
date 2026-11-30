import { createContext, useContext, type ReactNode } from "react";
import type { RemoteContext } from "../contract";
import type { Page, Tile } from "./pages";

export type Dash = {
  ctx: RemoteContext;
  pages: Page[];
  // Change one page; a page that gets panels or a name stops being a draft
  update: (id: string, f: (p: Page) => Page) => void;
  // Add a panel to a page of the person's own (the last one visited by default, or a new page when there is none); returns that page's id
  addTile: (panel: string, o?: { page?: string | "new"; w?: number; h?: number }) => string;
  newPage: () => void;
  // The person has as many pages of their own as are allowed
  full: boolean;
  // Pages of the person's own only; the developer's templates stay as shipped
  remove: (id: string) => void;
  // Customizing the current page (only the person's own pages can be)
  editing: boolean;
  setEditing: (on: boolean) => void;
  // The page the Library adds to
  target: Page | undefined;
  setTiles: (id: string, f: (t: Tile[]) => Tile[]) => void;
};
export const DashContext = createContext<Dash>(null!);
export const useDash = () => useContext(DashContext);

// A link inside the app: the real address for new tabs and copying, a client-side move otherwise
export function Link({ to, children, ...rest }: { to: string; children: ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const { ctx } = useDash();
  return (
    <a {...rest} href={ctx.basePath + to} onClick={(e) => { if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); ctx.navigate(to); }}>
      {children}
    </a>
  );
}

// Did this event pass through an element matching the selector? Events from inside a shadow root are retargeted, so look at the whole path.
export const inside = (e: Event, selector: string) => e.composedPath().some((n) => n instanceof Element && n.matches(selector));
export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
