import type { ReactNode } from "react";
import { Glyph } from "./icons";

type Props = {
  controls: ReactNode;
  status: ReactNode;
  /** Extra buttons before the clear buttons, such as a panels menu */
  actions?: ReactNode;
  chips?: ReactNode;
  onClearCrossFilters?: () => void;
  onClearFilters?: () => void;
  /** Shows the pin button; pinned says whether the card is pinned now */
  onPin?: () => void;
  pinned?: boolean;
  className?: string;
};

// amhinsight's module filter card: a control grid, then a footer with the match count, buttons and crossfilter chips
export function FilterCard({ controls, status, actions, chips, onClearCrossFilters, onClearFilters, onPin, pinned, className = "" }: Props) {
  return (
    <section className={`di-card ${className}`} aria-label="Filters">
      <div className="di-grid">{controls}</div>
      <div className="di-foot">
        <div className="di-bar">
          <div className="di-status" role="status">{status}</div>
          <div className="di-actions">
            {actions}
            {onClearCrossFilters && <button type="button" className="di-btn" onClick={onClearCrossFilters}><Glyph name="xcircle" />Clear crossfilters</button>}
            {onClearFilters && <button type="button" className="di-btn" onClick={onClearFilters}><Glyph name="reset" />Clear filters</button>}
            {onPin && <button type="button" className="di-btn di-icon" onClick={onPin} aria-pressed={pinned} aria-label={pinned ? "Unpin filters" : "Pin filters"} title={pinned ? "Unpin filters" : "Pin filters"}><Glyph name="pin" /></button>}
          </div>
        </div>
        {chips && <div className="di-chips">{chips}</div>}
      </div>
    </section>
  );
}

export function Chip({ children, onRemove, label }: { children: ReactNode; onRemove?: () => void; label?: string }) {
  return (
    <span className="di-chip"><span>{children}</span>{onRemove && <button type="button" onClick={onRemove} aria-label={`Remove ${label ?? "filter"}`}><Glyph name="x" /></button>}</span>
  );
}

/** The outlined "Panels 5/7" button's look, as a plain trigger for any menu */
export function MenuButton({ icon, children, count, ...rest }: { icon?: ReactNode; children: ReactNode; count?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="di-btn" {...rest}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{icon}{children}</span>{count && <span className="di-n">{count}</span>}</button>;
}
