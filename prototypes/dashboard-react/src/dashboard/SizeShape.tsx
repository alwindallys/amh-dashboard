import { SPAN, type Size } from './catalog'

// Size glyph: one cell per column and row in a plain CSS grid. Takes its colour from the parent's text colour.
export function SizeShape({ size }: { size: Size }) {
  const [cols, rows] = SPAN[size]
  return (
    <span
      aria-hidden="true"
      className="grid gap-[2px]"
      style={{ gridTemplateColumns: `repeat(${cols}, 8px)`, gridTemplateRows: `repeat(${rows}, 8px)` }}
    >
      {Array.from({ length: cols * rows }, (_, i) => (
        <span key={i} className="size-2 rounded-[2px] bg-current" />
      ))}
    </span>
  )
}
