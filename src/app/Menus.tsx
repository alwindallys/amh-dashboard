import { useLayoutEffect, useRef, useState } from "react";
import { I } from "./icons";
import { HEIGHTS, HL, WIDTHS, WN, heights, widths, type Tile } from "./pages";

// Menus open beside the button that asked for them, kept inside the window
function useBeside(rect: DOMRect, above: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; fl: boolean }>({ left: -9999, top: 0, fl: false });
  useLayoutEffect(() => {
    const m = ref.current!, w = m.offsetWidth, h = m.offsetHeight;
    // a transformed ancestor (the sliding sidebar layout) becomes the origin of position: fixed, so measure it
    const o = m.getBoundingClientRect(), ox = o.left - parseFloat(m.style.left), oy = o.top - parseFloat(m.style.top);
    setAt({
      left: Math.max(8, Math.min(rect.right - w, innerWidth - w - 8)) - ox,
      top: (above && rect.top - h - 6 > 8 ? rect.top - h - 6 : rect.bottom + 6) - oy,
      fl: rect.right + 140 > innerWidth, // no room for the flyout on the right
    });
  }, [rect, above]);
  return { ref, at };
}

export function ExportMenu({ rect, onPick }: { rect: DOMRect; onPick: (kind: "png" | "xlsx") => void }) {
  const { ref, at } = useBeside(rect, false);
  return (
    <div ref={ref} className="pop xport" role="menu" aria-label="Export" style={{ left: at.left, top: at.top }}>
      <button type="button" role="menuitem" onClick={() => onPick("png")}>{I.image}Download PNG</button>
      <button type="button" role="menuitem" onClick={() => onPick("xlsx")}>{I.sheet}Download Excel</button>
    </div>
  );
}

function Group({ label, values, current, name, can, set }: { label: string; values: number[]; current: number; name: (v: number) => string; can: (v: number) => boolean; set: (v: number) => void }) {
  return (
    <div className="dw-sub">
      <button type="button" role="menuitem" aria-haspopup="menu">{label}{I.chev}</button>
      <div className="dw-fly" role="menu" aria-label={label}>
        {values.map((v) => (
          <button key={v} type="button" role="menuitemradio" aria-checked={current === v} disabled={!can(v)} title={can(v) ? undefined : "Not available for this panel"} onClick={() => set(v)}>{name(v)}</button>
        ))}
      </div>
    </div>
  );
}

export function SizeMenu({ tile, rect, set, remove }: { tile: Tile; rect: DOMRect; set: (k: "w" | "h", v: number) => void; remove: () => void }) {
  const { ref, at } = useBeside(rect, true);
  const ok = widths(tile.id), okH = heights(tile.id);
  return (
    <div ref={ref} className={`pop sizes${at.fl ? " fl" : ""}`} role="menu" aria-label="Panel options" style={{ left: at.left, top: at.top }}>
      <Group label="Width" values={WIDTHS} current={tile.w} name={(v) => WN[v]} can={(v) => ok.includes(v)} set={(v) => set("w", v)} />
      <Group label="Height" values={HEIGHTS} current={tile.h} name={HL} can={(v) => okH.includes(v)} set={(v) => set("h", v)} />
      <button type="button" className="danger" role="menuitem" onClick={remove}>Remove panel</button>
    </div>
  );
}
