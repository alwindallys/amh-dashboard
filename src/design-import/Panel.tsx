import { useEffect, useRef, useState, type ReactNode } from "react";
import { Glyph } from "./icons";
import { xlsx } from "./xlsx";

export type TableData = { cols: string[]; rows: (string | number)[][] };

const save = (name: string, href: string) => { const a = document.createElement("a"); a.href = href; a.download = name; a.click(); };

// amhinsight's chart card with the home's three header actions (table view, download, full screen). The header and body are one surface,
// and the body is only the chart: no filters or other controls live inside a panel
export function Panel({ title, description, table, rows = 2, children, className = "" }: {
  title: string; description?: string; table?: TableData; rows?: number; children: ReactNode; className?: string;
}) {
  const [showTable, setShowTable] = useState(false), [full, setFull] = useState(false), [menu, setMenu] = useState(false);
  const root = useRef<HTMLElement>(null), tools = useRef<HTMLDivElement>(null);
  const file = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  useEffect(() => {
    if (!full && !menu) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { if (menu) setMenu(false); else setFull(false); } };
    const away = (e: Event) => { if (menu && !e.composedPath().includes(tools.current!)) setMenu(false); };
    document.addEventListener("keydown", esc);
    document.addEventListener("pointerdown", away);
    return () => { document.removeEventListener("keydown", esc); document.removeEventListener("pointerdown", away); };
  }, [full, menu]);

  const png = () => {
    const src = root.current?.querySelector("canvas");
    if (!src) return;
    const out = document.createElement("canvas");
    out.width = src.width; out.height = src.height;
    const g = out.getContext("2d")!;
    g.fillStyle = getComputedStyle(root.current!).backgroundColor; g.fillRect(0, 0, out.width, out.height); g.drawImage(src, 0, 0);
    save(`${file}.png`, out.toDataURL("image/png"));
  };
  const excel = () => {
    const url = URL.createObjectURL(xlsx(table!.cols, table!.rows));
    save(`${file}.xlsx`, url);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section ref={root} className={`di-panel ${className}`} aria-label={title} data-full={full} style={{ "--di-rows": rows } as React.CSSProperties}>
      <header className="di-head">
        <div style={{ minWidth: 0 }}>
          <h3 className="di-title">{title}</h3>
          {description && <p className="di-desc">{description}</p>}
        </div>
        <div ref={tools} className="di-tools">
          {table && <button type="button" className="di-ib" aria-pressed={showTable} aria-label={showTable ? "Show chart" : "Show as table"} title={showTable ? "Show chart" : "Show as table"} onClick={() => setShowTable(!showTable)}><Glyph name="table" /></button>}
          <div className="di-select" style={{ flex: "none" }}>
            <button type="button" className="di-ib" aria-haspopup="menu" aria-expanded={menu} aria-label="Download" title="Download" onClick={() => setMenu(!menu)}><Glyph name="download" /></button>
            {menu && (
              <div role="menu" className="di-menu" data-end="true">
                <button type="button" role="menuitem" className="di-item" data-plain="true" aria-disabled={showTable} onClick={() => { if (!showTable) png(); setMenu(false); }}>Download PNG</button>
                {table && <button type="button" role="menuitem" className="di-item" data-plain="true" onClick={() => { excel(); setMenu(false); }}>Download Excel</button>}
              </div>
            )}
          </div>
          <button type="button" className="di-ib" aria-pressed={full} aria-label={full ? "Close full screen" : "Open full screen"} title="Full screen" onClick={() => setFull(!full)}><Glyph name="expand" /></button>
        </div>
      </header>
      {showTable && table ? (
        <div className="di-table-wrap"><table className="di-table"><thead><tr>{table.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === "number" ? "num" : undefined}>{typeof v === "number" ? v.toLocaleString("en") : v}</td>)}</tr>)}</tbody></table></div>
      ) : <div className="di-body">{children}</div>}
    </section>
  );
}
