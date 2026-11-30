// Panel library: a browsable catalog of every panel the workspace can hold (live previews), a detail page per panel, and ports of the amhinsight chart components
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RemoteContext } from "../contract";
import { TileBody } from "../home/Home";
import { useHome } from "../home/store";
import { useTokens, type Chart } from "../home/charts";
import { DEFAULT_RANGE, generate, type Data } from "../home/data";
import { Icon } from "../home/icons";
import { CATEGORIES, PANEL, PANELS, defaultSize, parse, type Category, type Home as Layout } from "../home/layout";
import type { Ctx } from "../home/panels";
import { CoverageMap, sampleCoverage } from "./port/CoverageMap";
import { Donut, type DonutDatum } from "./port/Donut";
import { Forecast, sampleForecast } from "./port/Forecast";
import { HorizontalBar, type BarDatum } from "./port/HorizontalBar";
import { Gantt, sampleGantt } from "./port/Gantt";
import { Heatmap, sampleHeatmap } from "./port/Heatmap";
import { OutletTrend, OutletYoY, sampleOutlet } from "./port/Outlet";
import { YoY, sampleYoY } from "./port/YoY";

const MOVEMENT: DonutDatum[] = [
  { name: "Fast Moving", value: 1842, color: "#1F8CFF", definition: "Above the median across all branches", labelBg: "#EFF6FF", labelColor: "#1D4ED8" },
  { name: "Slow Moving", value: 963, color: "#F59E0B", definition: "Below the median across all branches", labelBg: "#FFFBEB", labelColor: "#B45309" },
  { name: "Dead Moving", value: 412, color: "#E04857", definition: "No movement in 12 months", labelBg: "#FFF1F2", labelColor: "#BE123C" },
  { name: "Discontinued", value: 128, color: "#64748B", definition: "Product discontinued", labelBg: "#F1F5F9", labelColor: "#334155" },
];
const HEALTH: BarDatum[] = [
  { name: "Healthy", value: 2104, color: "#059669", definition: "Stock covers expected demand", labelBg: "#ECFDF5", labelColor: "#047857" },
  { name: "Stockout soon", value: 487, color: "#F59E0B", definition: "Stock runs out within the lead time", labelBg: "#FFFBEB", labelColor: "#F59E0B" },
  { name: "Out of stock", value: 215, color: "#BE123C", definition: "No stock on hand", labelBg: "#FFF1F2", labelColor: "#BE123C" },
  { name: "Overstock", value: 356, color: "#6D28D9", definition: "Stock exceeds demand for the planning horizon", labelBg: "#F5F3FF", labelColor: "#6D28D9" },
  { name: "Idle stock", value: 183, color: "#64748B", definition: "No sales for 90 days", labelBg: "#F8FAFC", labelColor: "#1E293B" },
];
const noop = () => {};
const SORTS = [["default", "Catalog order"], ["az", "Name, A to Z"], ["za", "Name, Z to A"]] as const;
type Sort = (typeof SORTS)[number][0];

// panel: a workspace panel that can be added to a page. port: a standalone chart, preview only. w is the width it is laid out at before it is scaled into the card
type Item = { key: string; title: string; note: string; cat: Category; panel?: string; w: number; port?: ReactNode };
const route = (key: string) => `/library/${key}`;

// Lays children out at a fixed w x w/1.72 box and scales it to the card, so a panel looks as it does on a page. Mounts only once scrolled near view
function Preview({ w, children, over }: { w: number; children: ReactNode; over?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [s, setS] = useState(0), [seen, setSeen] = useState(false);
  useLayoutEffect(() => {
    const el = box.current!, ro = new ResizeObserver(() => setS(el.clientWidth / w));
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { rootMargin: "200px" });
    ro.observe(el); io.observe(el);
    return () => { ro.disconnect(); io.disconnect(); };
  }, [w]);
  return (
    <div ref={box} className="lib-visual">
      <div className="lib-scale" aria-hidden="true" style={{ width: w, height: w / 1.72, transform: `scale(${s})`, visibility: seen && s > 0 ? "visible" : "hidden" }}>{seen && children}</div>
      {over}
    </div>
  );
}

// The panel as the workspace draws it, or the port as is; used by the card previews and the detail page
function Body({ item, d, t, big }: { item: Item; d: Data; t: NonNullable<ReturnType<typeof useTokens>>; big?: boolean }) {
  const charts = useRef<Record<string, Chart | null>>({});
  if (!item.panel) return <div className="lib-port">{item.port}</div>;
  const type = PANEL[item.panel].type, [w, h] = parse(defaultSize(type));
  const ctx: Ctx = { d, f: {}, range: DEFAULT_RANGE, cross: {}, t, setCross: noop, local: {}, setLocal: noop };
  return (
    <section className={big ? "dtile big" : "dtile"} data-id={item.panel} data-type={type} data-w={w} data-h={h} style={big ? undefined : { width: "100%", height: "100%" }}>
      <TileBody id={item.panel} ctx={ctx} edit={false} table={false} chart={charts} big={big} onTable={noop} />
    </section>
  );
}

// Destination list shared by the card "+" and the detail page button
function AddMenu({ item, home, onAdd, className }: { item: Item; home: Layout; onAdd: (id: string, page: number) => void; className: string }) {
  return (
    <div className={`lib-menu ${className}`} role="menu" aria-label={`Add ${item.title}`}>
      <p className="lib-menu-t">Add to workspace</p>
      {home.pages.map((p, n) => {
        if (p.canEdit === false) return null; // pages that are only shared with you cannot take new panels
        const has = p.tiles.some((x) => x.id === item.panel);
        return (
          <button key={n} type="button" role="menuitem" className="lib-dest" disabled={has} onClick={() => onAdd(item.panel!, n)}>
            <span>{p.name}</span>{has && <small><Icon name="check" />Added</small>}
          </button>
        );
      })}
      <button type="button" role="menuitem" className="lib-dest" onClick={() => onAdd(item.panel!, home.pages.length)}><Icon name="plus" /><span>New page</span></button>
    </div>
  );
}

// Head and chart share one themed surface: the preview can be light or dark whatever the app is, and the head frosts over the chart
function Stage({ item, d, add }: { item: Item; d: Data; add: ReactNode }) {
  const root = useRef<HTMLDivElement>(null), t = useTokens(root);
  const main = useRef<HTMLElement>(null), [full, setFull] = useState(false);
  // Native fullscreen: position:fixed would be trapped by the layout container; Esc exits for free
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement); // in a shadow root this is the host, so only truthiness is meaningful
    document.addEventListener("fullscreenchange", on);
    return () => { document.removeEventListener("fullscreenchange", on); if (document.fullscreenElement) void document.exitFullscreen(); };
  }, []);
  const toggle = () => void (document.fullscreenElement ? document.exitFullscreen() : main.current?.requestFullscreen());
  return (
    <section ref={main} className="dd-main">
      <div ref={root} className="dd-stage">
        <div className="dd-bar">
          <p className="dd-note">{item.note}</p>
          <div className="dd-tools">
            {document.fullscreenEnabled && <button type="button" className="dd-full" aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"} onClick={toggle}><Icon name="expand" /></button>}
            {add}
          </div>
        </div>
        <div className="dd-canvas">{t && <Body item={item} d={d} t={t} big />}</div>
      </div>
    </section>
  );
}

export default function Library({ context }: { context: RemoteContext }) {
  const { breadcrumbs, navigate } = context;
  const [cat, setCat] = useState<Category | "All">("All"), [q, setQ] = useState(""), [sort, setSort] = useState<Sort>("default");
  const [menu, setMenu] = useState(""); // key of the card (or "detail") whose add menu is open
  const [home, setHome] = useHome();
  const root = useRef<HTMLDivElement>(null), t = useTokens(root), d = useMemo(generate, []);
  const forecast = useMemo(sampleForecast, []), heat = useMemo(sampleHeatmap, []), yoy = useMemo(sampleYoY, []);
  const gantt = useMemo(sampleGantt, []), outlet = useMemo(sampleOutlet, []), coverage = useMemo(sampleCoverage, []);

  const items: Item[] = useMemo(() => [
    ...PANELS.map((p) => ({ key: p.id, title: p.title, note: p.note, cat: p.cat, panel: p.id, w: p.type === "number" ? 340 : 560 })),
    { key: "movement-type", title: "Movement type", note: "Products by movement type.", cat: "Inventory", w: 520, port: <Donut data={MOVEMENT} activeName={null} onSelect={noop} /> },
    { key: "inventory-health", title: "Inventory health", note: "Products by stock status.", cat: "Inventory", w: 520, port: <HorizontalBar data={HEALTH} activeName={null} onSelect={noop} /> },
    { key: "stock-heatmap", title: "Stock heatmap", note: "Stock by product and month, with forecasts.", cat: "Inventory", w: 900, port: <Heatmap rows={heat.rows} forecasts={heat.forecasts} /> },
    { key: "batch-timeline", title: "Batch timeline", note: "Product batches over time.", cat: "Inventory", w: 900, port: <Gantt products={gantt} /> },
    { key: "forecast-summary", title: "Forecast summary", note: "Sales forecast against actuals.", cat: "Revenue", w: 900, port: <Forecast summary={forecast} /> },
    { key: "year-over-year", title: "Year over year", note: "Sales compared with the previous year.", cat: "Revenue", w: 900, port: <YoY data={yoy.data} daily={yoy.daily} /> },
    { key: "outlet-trend", title: "Outlet trend", note: "Outlet sales over time.", cat: "Customer", w: 640, port: <OutletTrend rows={outlet.rows} daily={outlet.daily} /> },
    { key: "outlet-yoy", title: "Outlet year over year", note: "Outlet sales against the previous year.", cat: "Customer", w: 640, port: <OutletYoY rows={outlet.rows} /> },
    { key: "coverage-map", title: "Coverage map", note: "Outlets around each branch.", cat: "Customer", w: 900, port: <CoverageMap {...coverage} /> },
  ], [forecast, heat, yoy, gantt, outlet, coverage]);

  const id = /^\/library\/([\w-]+)$/.exec(context.route.split(/[?#]/)[0])?.[1], open = items.find((i) => i.key === id);
  useEffect(() => {
    breadcrumbs(open ? [{ label: "Library", route: "/library" }, { label: open.title, route: route(open.key) }] : [{ label: "Library", route: "/library" }]);
    setMenu("");
    return () => breadcrumbs([]);
  }, [breadcrumbs, open]);

  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    const list = items.filter((i) => (cat === "All" || i.cat === cat) && (!n || `${i.title} ${i.note}`.toLowerCase().includes(n)));
    if (sort === "default") return list.sort((a, b) => CATEGORIES.indexOf(a.cat) - CATEGORIES.indexOf(b.cat));
    return list.sort((a, b) => a.title.localeCompare(b.title) * (sort === "az" ? 1 : -1));
  }, [items, cat, q, sort]);

  // The add menu closes on Escape or a press anywhere outside it
  useEffect(() => {
    if (!menu) return;
    const out = (e: PointerEvent) => { if (!e.composedPath().some((n) => n instanceof Element && n.hasAttribute("data-menu"))) setMenu(""); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(""); };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [menu]);

  // Same store as the workspace, so the panel is there the next time it opens
  const add = (panel: string, page: number) => {
    setHome((h) => {
      const pages = h.pages.map((p) => ({ ...p, tiles: [...p.tiles] }));
      if (page === pages.length) pages.push({ name: `Page ${page + 1}`, tiles: [], quiet: [] });
      if (!pages[page].tiles.some((x) => x.id === panel)) pages[page].tiles.push({ id: panel, size: defaultSize(PANEL[panel].type) });
      return { ...h, pages };
    });
    setMenu("");
  };

  if (open) {
    return (
      <div className="lib flush"><div ref={root} className="lib-pal" aria-hidden="true" />
        <main className="dd-page" aria-label={`${open.title} panel details`}>
          <Stage item={open} d={d} add={
            <div className="dd-add" data-menu={menu === "detail" ? "" : undefined}>
              <button type="button" className="lib-addwide" disabled={!open.panel} title={open.panel ? undefined : "This chart can’t be added to a workspace page yet."} aria-haspopup="menu" aria-expanded={menu === "detail"} onClick={() => setMenu(menu === "detail" ? "" : "detail")}><Icon name="plus" />Add to workspace</button>
              {menu === "detail" && open.panel && <AddMenu item={open} home={home} onAdd={add} className="below" />}
            </div>
          } />
        </main>
      </div>
    );
  }

  return (
    <div className="lib"><div ref={root} className="lib-pal" aria-hidden="true" />
      <div className="lib-bar">
        <label className="lib-search"><Icon name="search" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search panels" aria-label="Search panels" /></label>
        <label className="lib-sort">Sort<select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <p className="lib-count" aria-live="polite">{shown.length} {shown.length === 1 ? "panel" : "panels"}</p>
      </div>
      <div className="lib-browse">
        <nav className="lib-cats" aria-label="Categories">
          <p className="lib-ctitle">Categories</p>
          {(["All", ...CATEGORIES] as const).map((c) => (
            <button key={c} type="button" className="lib-cat" aria-pressed={cat === c} onClick={() => setCat(c)}>
              <span className="lib-name">{c !== "All" && <i className="lib-dot" data-c={c} aria-hidden="true" />}{c}</span><span>{c === "All" ? items.length : items.filter((i) => i.cat === c).length}</span>
            </button>
          ))}
        </nav>
        <main className="lib-main">
          <ul className="lib-cards">
            {t && shown.map((i) => (
              <li key={i.key} className="lib-tile" data-menu={menu === i.key ? "" : undefined}>
                <Preview w={i.w} over={
                  <>
                    <button type="button" className="lib-open" aria-label={`Open ${i.title}`} onClick={() => navigate(route(i.key))} />
                    <div className="lib-foot">
                      <div className="lib-copy"><h3>{i.title}</h3><p>{i.note}</p></div>
                      {i.panel && <button type="button" className="lib-plus" aria-label={`Add ${i.title} to a page`} aria-haspopup="menu" aria-expanded={menu === i.key} onClick={() => setMenu(menu === i.key ? "" : i.key)}><Icon name="plus" /></button>}
                    </div>
                  </>
                }><Body item={i} d={d} t={t} /></Preview>
                {menu === i.key && i.panel && <AddMenu item={i} home={home} onAdd={add} className="above" />}
              </li>
            ))}
            {!shown.length && <li className="lib-none">No panels match “{q.trim()}”.</li>}
          </ul>
        </main>
      </div>
    </div>
  );
}
