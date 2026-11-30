import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Glyph } from "./icons";

export type FilterOption = { value: string; label: string };

type Props = {
  icon: ReactNode;
  placeholder: string;
  options: FilterOption[];
  selected: string[];
  onChange: (values: string[]) => void;
  showAllOnMenu?: boolean;
  size?: "default" | "sm";
};

// amhinsight's multi select: outlined trigger with icon, count and chevron; a menu of checkbox items and a clear (or show all) row
export function FilterSelect({ icon, placeholder, options, selected, onChange, showAllOnMenu = false, size = "default" }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null), menu = useRef<HTMLDivElement>(null), id = useId();
  const set = new Set(selected), n = selected.length, all = n === options.length && options.length > 0;
  const label = n === 0 ? placeholder : all ? `All ${placeholder.toLowerCase()}` : n === 1 ? options.find((o) => set.has(o.value))?.label ?? placeholder : `${n} selected`;
  const toggle = (v: string) => onChange(set.has(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  const rowOn = showAllOnMenu ? !all : n > 0;

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!e.composedPath().includes(root.current!)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const items = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])') ?? [])];
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { setOpen(false); root.current?.querySelector("button")?.focus(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const list = items(), at = list.indexOf(e.target as HTMLElement);
    list[(at + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
  };

  return (
    <div ref={root} className="di-select" onKeyDown={keys}>
      <button type="button" className="di-btn di-trigger" data-sm={size === "sm"} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); requestAnimationFrame(() => items()[0]?.focus()); } }}>
        <span className="di-l">{icon}<span className="di-t">{label}</span></span>
        <span className="di-r">{n > 0 && <span className="di-n">{n}/{options.length}</span>}<Glyph name="chevron" /></span>
      </button>
      {open && (
        <div ref={menu} id={id} role="menu" className="di-menu">
          {options.map((o) => (
            <button key={o.value} type="button" role="menuitemcheckbox" aria-checked={set.has(o.value)} className="di-item" onClick={() => toggle(o.value)}>
              <span className="di-chk">{set.has(o.value) && <Glyph name="check" />}</span>{o.label}
            </button>
          ))}
          <button type="button" role="menuitem" className="di-item" data-plain="true" data-muted={!rowOn} aria-disabled={!rowOn} onClick={() => rowOn && onChange(showAllOnMenu ? options.map((o) => o.value) : [])}>
            {showAllOnMenu ? "Show all" : "Clear all"}
          </button>
        </div>
      )}
    </div>
  );
}
