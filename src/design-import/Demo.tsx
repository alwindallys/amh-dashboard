import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointer, type ReactNode } from "react";
import { EChart } from "./EChart";
import { bars, healthBars, movementDonut, yoyLines, type Item, type Tokens } from "./echarts";
import { Chip, FilterCard, MenuButton } from "./FilterCard";
import { FilterSelect } from "./FilterSelect";
import { Glyph } from "./icons";
import { Panel } from "./Panel";
import { Segmented } from "./Segmented";
import "./design.css";

const opts = (...n: string[]) => n.map((x) => ({ value: x.toLowerCase(), label: x }));
const OUTLETS = opts("Aceh", "Bali", "Balikpapan", "Banjarmasin", "Kediri", "Makassar", "Malang", "Mataram", "Medan", "Palembang", "Pekanbaru", "Semarang", "Surabaya", "Tangerang");
const CATEGORIES = opts("Beverages", "Snacks", "Dairy", "Frozen");
const BRANDS = opts("Northfield", "Maple & Co", "Blue Lake", "Greenway");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const MOVEMENT: Item[] = [
  { name: "Fast moving", value: 482, color: "#1E5FA8", definition: "Above the median across all branches" },
  { name: "Slow moving", value: 318, color: "#F59E0B", definition: "Below the median across all branches" },
  { name: "Dead moving", value: 226, color: "#E11D48", definition: "No movement in 12 months" },
  { name: "Discontinued", value: 119, color: "#7C93B8", definition: "Product discontinued" },
];
const HEALTH: Item[] = [
  { name: "Healthy", value: 640, color: "#059669", definition: "Stock covers the next 60 days of demand" },
  { name: "Low stock", value: 280, color: "#F59E0B", definition: "Stock covers under 14 days of demand" },
  { name: "Out of stock", value: 130, color: "#E11D48", definition: "No units on hand" },
  { name: "Overstock", value: 95, color: "#1F8CFF", definition: "Stock covers more than 120 days of demand" },
];
const LAST = [980, 1120, 1240, 1180, 1390, 1450, 1380, 1520, 1610, 1700, 1820, 2100].map((v) => v * 1e6);
const THIS = [1100, 1210, 1160, 1390, 1520, 1610, 1570, 1740, 1850, 1960, null, null].map((v) => (v == null ? null : v * 1e6));
const YOY = [120, 148, 139, 171, 190, 204, 198, 215, 230, 241, 0, 0].map((v, i) => (i > 9 ? null : v));
const YOY_LAST = [98, 110, 125, 131, 142, 160, 158, 170, 181, 190, 205, 232];
const rp = (v: number) => (v === 0 ? "Rp 0" : `Rp ${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v)}`);
const units = (v: number) => `${Math.round(v).toLocaleString("en")} units`;
const share = (items: Item[], v: Item) => `${((v.value / items.reduce((s, i) => s + i.value, 0)) * 100).toFixed(1)}%`;
const catTable = (items: Item[], name: string) => ({ cols: [name, "Lines", "Share"], rows: items.map((i) => [i.name, i.value, share(items, i)]) });

// The home's size keys: "<twelfths>w<rows>". Chart panels take a half or full row and two or three 150px rows
const W = [6, 12], H = [2, 3];
const WIDTHS: Record<number, string> = { 6: "Half", 12: "Full" }, HEIGHTS: Record<number, string> = { 2: "Medium", 3: "Tall" };
const parse = (s: string) => s.split("w").map(Number) as [number, number];
const near = (a: number[], v: number) => a.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b));
const TILES = [{ id: "movement", size: "6w3" }, { id: "health", size: "6w3" }, { id: "trend", size: "12w3" }, { id: "yoy", size: "12w2" }];

export function Demo() {
  const [scheme, setScheme] = useState<"light" | "dark">("light");
  const [outlet, setOutlet] = useState(["aceh"]);
  const [cat, setCat] = useState<string[]>([]);
  const [brand, setBrand] = useState(BRANDS.map((b) => b.value));
  const [pinned, setPinned] = useState(false);
  const [move, setMove] = useState<string | null>("Fast moving");
  const [health, setHealth] = useState<string | null>(null);

  const donutOpt = useMemo(() => (t: Tokens) => movementDonut(MOVEMENT, t, move), [move]);
  const healthOpt = useMemo(() => (t: Tokens) => healthBars(HEALTH, t, health), [health]);
  const trendOpt = useMemo(() => (t: Tokens) => yoyLines(MONTHS, { name: "2025", values: LAST, color: t.amber }, { name: "2026", values: THIS, color: t.blue }, t, rp, "Revenue"), []);
  const barOpt = useMemo(() => (t: Tokens) => bars(MONTHS, [{ name: "2026", values: YOY, color: t.primary }, { name: "2025", values: YOY_LAST, color: t.amber }], t, units), []);
  const toggle = (cur: string | null, set: (v: string | null) => void) => (n: string) => set(cur === n ? null : n);

  const [edit, setEdit] = useState(false), [tiles, setTiles] = useState(TILES), [drag, setDrag] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const resize = (id: string, size: string) => setTiles((ts) => ts.map((x) => (x.id === id && x.size !== size ? { ...x, size } : x)));
  // The pointer stretches the panel to cols x rows; it snaps to the closest allowed size
  const gripDown = (e: ReactPointer<HTMLElement>, id: string) => {
    e.preventDefault(); e.stopPropagation();
    const el = e.currentTarget, r = el.closest(".di-tile")!.getBoundingClientRect(), cw = (grid.current!.clientWidth - 220) / 12, x = e.clientX, y = e.clientY;
    el.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => resize(id, `${near(W, (r.width + m.clientX - x + 20) / (cw + 20))}w${near(H, (r.height + m.clientY - y + 20) / 170)}`);
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
  };
  const sizeKey = (e: KeyboardEvent, t: { id: string; size: string }) => {
    const [w, h] = parse(t.size), d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    resize(t.id, `${W[Math.min(W.length - 1, Math.max(0, W.indexOf(w) + d[0]))]}w${H[Math.min(H.length - 1, Math.max(0, H.indexOf(h) + d[1]))]}`);
  };
  const moveKey = (e: KeyboardEvent, i: number) => {
    const to = { ArrowLeft: i - 1, ArrowUp: i - 1, ArrowRight: i + 1, ArrowDown: i + 1 }[e.key];
    if (to == null || to < 0 || to >= tiles.length) return;
    e.preventDefault();
    setTiles((ts) => { const a = [...ts]; a.splice(to, 0, a.splice(i, 1)[0]); return a; });
    requestAnimationFrame(() => grid.current?.querySelectorAll<HTMLElement>(".di-cover")[to]?.focus());
  };
  const panels: Record<string, (rows: number) => ReactNode> = {
    movement: (rows) => <Panel rows={rows} title="Stock movement" description="Click a slice to cross filter" table={catTable(MOVEMENT, "Movement")}><EChart build={donutOpt} scheme={scheme} label="Stock movement donut" onSelect={toggle(move, setMove)} /></Panel>,
    health: (rows) => <Panel rows={rows} title="Stock health" description="Click a bar to cross filter" table={catTable(HEALTH, "Health")}><EChart build={healthOpt} scheme={scheme} label="Stock health bars" onSelect={toggle(health, setHealth)} /></Panel>,
    trend: (rows) => <Panel rows={rows} title="Outlet trend" description="Monthly outlet revenue compared year over year"
      table={{ cols: ["Month", "2025", "2026"], rows: MONTHS.map((m, i) => [m, rp(LAST[i]), THIS[i] == null ? "–" : rp(THIS[i]!)]) }}><EChart build={trendOpt} scheme={scheme} label="Outlet revenue trend lines" /></Panel>,
    yoy: (rows) => <Panel rows={rows} title="Movement year over year" description="Units moved per month"
      table={{ cols: ["Month", "2026", "2025"], rows: MONTHS.map((m, i) => [m, YOY[i] ?? "–", YOY_LAST[i]]) }}><EChart build={barOpt} scheme={scheme} label="Movement year over year bars" /></Panel>,
  };

  const clear = () => { setOutlet([]); setCat([]); setBrand([]); };
  const labelOf = (list: { value: string; label: string }[], v: string) => list.find((o) => o.value === v)?.label ?? v;
  const lines = MOVEMENT.reduce((s, i) => s + i.value, 0);

  return (
    <div className="di" style={{ colorScheme: scheme, background: scheme === "dark" ? "#07111F" : "#F4F7FB", minHeight: "100vh", padding: "16px", display: "grid", gap: 16, alignContent: "start" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 500 }}>Design import demo</h1>
        <Segmented value={scheme} onChange={setScheme} ariaLabel="Color scheme" options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
      </div>

      <FilterCard
        controls={<>
          <FilterSelect icon={<Glyph name="store" />} placeholder="Outlets" options={OUTLETS} selected={outlet} onChange={setOutlet} />
          <FilterSelect icon={<Glyph name="box" />} placeholder="Categories" options={CATEGORIES} selected={cat} onChange={setCat} />
          <FilterSelect icon={<Glyph name="user" />} placeholder="Brands" options={BRANDS} selected={brand} onChange={setBrand} showAllOnMenu />
        </>}
        status={`${(MOVEMENT.find((i) => i.name === move)?.value ?? lines).toLocaleString("en")} of ${lines.toLocaleString("en")} lines match`}
        actions={<MenuButton icon={<Glyph name="eye" />} count="5/7" aria-haspopup="menu">Panels</MenuButton>}
        onClearCrossFilters={() => { setMove(null); setHealth(null); }}
        onClearFilters={clear}
        onPin={() => setPinned(!pinned)}
        pinned={pinned}
        chips={<>
          {outlet.map((v) => <Chip key={v} label={labelOf(OUTLETS, v)} onRemove={() => setOutlet(outlet.filter((x) => x !== v))}>Outlet: {labelOf(OUTLETS, v)}</Chip>)}
          {move && <Chip label={move} onRemove={() => setMove(null)}>Movement: {move}</Chip>}
          {health && <Chip label={health} onRemove={() => setHealth(null)}>Health: {health}</Chip>}
        </>}
      />

      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        {edit && <button type="button" className="di-btn" onClick={() => setTiles(TILES)}>Reset layout</button>}
        <button type="button" className="di-btn" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? "Done" : "Customize"}</button>
      </div>
      <p className="di-sr" id="di-move-hint">Arrow keys move the focused panel. On the size handle, arrow keys resize.</p>

      <div ref={grid} className="di-tiles">
        {tiles.map((t, i) => {
          const [w, h] = parse(t.size);
          return (
            <div key={t.id} className="di-tile" style={{ "--w": w, "--h": h } as CSSProperties} data-drag={drag === t.id}
              draggable={edit} onDragStart={() => setDrag(t.id)} onDragEnd={() => setDrag(null)}
              onDragOver={(e) => { if (edit) e.preventDefault(); }}
              onDragEnter={() => drag && drag !== t.id && setTiles((ts) => { const from = ts.findIndex((x) => x.id === drag), a = [...ts]; a.splice(i, 0, a.splice(from, 1)[0]); return a; })}>
              {panels[t.id](h)}
              {edit && (
                <div className="di-cover" tabIndex={0} aria-label={`${t.id}, ${i + 1} of ${tiles.length}`} aria-describedby="di-move-hint" onKeyDown={(e) => moveKey(e, i)}>
                  <span>{WIDTHS[w]} × {HEIGHTS[h]}</span>
                  <button type="button" className="di-grip" role="slider" aria-label="Resize" aria-valuetext={`${WIDTHS[w]} × ${HEIGHTS[h]}`} aria-valuenow={H.indexOf(h) * W.length + W.indexOf(w) + 1} aria-valuemin={1} aria-valuemax={W.length * H.length}
                    onPointerDown={(e) => gripDown(e, t.id)} onKeyDown={(e) => sizeKey(e, t)}><Glyph name="expand" /></button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
