import { useEffect } from "react";
import type { RemoteContext } from "../contract";
import { Icon } from "./icons";
import { NAME_MAX, PANEL, pageRoute, parse } from "./layout";
import { useHome } from "./store";

// The workspace landing: every page as a card with a miniature of its layout
export default function Landing({ context }: { context: RemoteContext }) {
  const { breadcrumbs, navigate } = context;
  const [home, setHome] = useHome();
  useEffect(() => { breadcrumbs([{ label: "Workspace", route: "/" }]); return () => breadcrumbs([]); }, [breadcrumbs]);
  const add = () => {
    const n = home.pages.length;
    setHome({ pi: n, pages: [...home.pages, { name: `Page ${n + 1}`.slice(0, NAME_MAX), tiles: [], quiet: [] }] });
    navigate(pageRoute(n));
  };
  return (
    <div className="land">
      <h1 className="sr">Workspace</h1>
      <div className="pgrid">
        {home.pages.map((p, i) => (
          <a key={i} className="pcard" href={pageRoute(i)} onClick={(e) => { e.preventDefault(); navigate(pageRoute(i)); }}>
            <div className="pmini" aria-hidden="true">
              {p.tiles.map((t) => { const num = PANEL[t.id].type === "number"; return <i key={t.id} className={num ? "" : "c"} style={{ gridColumn: `span ${parse(t.size)[0]}`, height: num ? 14 : 30 }} />; })}
            </div>
            <span className="pc-t">{p.name}</span>
            <span className="pc-s">{p.tiles.length} {p.tiles.length === 1 ? "panel" : "panels"}{p.mine === false && ` · ${p.owner}`}</span>
          </a>
        ))}
        <button type="button" className="pcard new" onClick={add}><Icon name="plus" />New page</button>
      </div>
    </div>
  );
}
