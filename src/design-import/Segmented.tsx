import type { ReactNode } from "react";

type Option<T> = { value: T; label: ReactNode; ariaLabel?: string };

// amhinsight's segmented toggle: a soft pill with the active segment raised
export function Segmented<T extends string | number | boolean>({ value, options, onChange, ariaLabel, size = "sm" }: {
  value: T; options: Option<T>[]; onChange: (v: T) => void; ariaLabel: string; size?: "xs" | "sm";
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="di-seg" data-size={size}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} aria-label={o.ariaLabel} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}
