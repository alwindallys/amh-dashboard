import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '../components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { cn } from '../lib/utils'

export type Range = { from: Date; to: Date }
type Draft = { from?: Date; to?: Date }

const add = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const today = () => add(new Date(), 0)
const fmt = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const full = (d: Date) => d.toLocaleDateString(undefined, { dateStyle: 'full' })

export function defaultRange(): Range {
  const t = today()
  return { from: add(t, -29), to: t }
}

function presets(): { label: string; range: Range }[] {
  const t = today()
  const y = t.getFullYear()
  const m = t.getMonth()
  return [
    { label: 'Last 7 days', range: { from: add(t, -6), to: t } },
    { label: 'Last 30 days', range: { from: add(t, -29), to: t } },
    { label: 'This month', range: { from: new Date(y, m, 1), to: t } },
    { label: 'Last month', range: { from: new Date(y, m - 1, 1), to: new Date(y, m, 0) } },
  ]
}

// Always 6 weeks from Monday so the popover never changes height between months.
function cells(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = add(first, -((first.getDay() + 6) % 7))
  return Array.from({ length: 42 }, (_, i) => add(start, i))
}

export function DateRange({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>(value)
  const [month, setMonth] = useState(value.to)
  const [hover, setHover] = useState<Date>()

  const pick = (d: Date) =>
    setDraft((r) => {
      if (!r.from || r.to) return { from: d }
      return d < r.from ? { from: d, to: r.from } : { from: r.from, to: d }
    })

  // While choosing the end date, the hovered day previews the range.
  const a = draft.from
  const b = draft.to ?? (a && hover ? hover : a)
  const [lo, hi] = a && b && b < a ? [b, a] : [a, b]
  const ready = draft.from && draft.to
  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1))

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setDraft(value)
          setMonth(value.to)
        }
        setOpen(o)
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label={`Date range: ${fmt(value.from)} to ${fmt(value.to)}`}>
          <CalendarDays className="size-4" aria-hidden="true" />
          {fmt(value.from)} – {fmt(value.to)}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-3" onMouseLeave={() => setHover(undefined)}>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {presets().map((p) => (
            <Button
              key={p.label}
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => {
                setDraft(p.range)
                setMonth(p.range.to)
              }}
            >
              {p.label}
            </Button>
          ))}
        </div>

        <div className="mb-1 flex items-center justify-between">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => shift(-1)}>
            <ChevronLeft className="size-4" />
          </Button>
          <span aria-live="polite" className="text-sm font-semibold text-(--text-h)">
            {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </span>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => shift(1)}>
            <ChevronRight className="size-4" />
          </Button>
        </div>

        <div className="grid grid-cols-7 text-center text-xs text-(--text-3)" aria-hidden="true">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <span key={i} className="grid h-10 place-items-center">{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells(month).map((d) => {
            const end = (lo && +d === +lo) || (hi && +d === +hi)
            const inside = lo && hi && d > lo && d < hi
            return (
              <button
                key={+d}
                type="button"
                aria-label={full(d)}
                aria-pressed={!!end}
                onClick={() => pick(d)}
                onMouseEnter={() => setHover(d)}
                className={cn(
                  'h-10 w-full text-sm text-(--text-h) focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-(--focus)',
                  'transition-colors duration-100 ease-out active:scale-[0.97]',
                  d.getMonth() !== month.getMonth() && 'text-(--text-3)',
                  +d === +today() && 'font-bold underline underline-offset-4',
                  inside ? 'bg-(--accent)/15' : 'rounded-md hover:bg-(--hover)',
                  end && 'rounded-md bg-(--accent) text-white hover:bg-(--accent-hover)',
                )}
              >
                {d.getDate()}
              </button>
            )
          })}
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-(--border) pt-3">
          <span className="text-xs text-(--text-3)">
            {ready ? `${fmt(lo!)} – ${fmt(hi!)}` : a ? 'Pick an end date' : 'Pick a start date'}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!ready}
              onClick={() => {
                onChange({ from: draft.from!, to: draft.to! })
                setOpen(false)
              }}
            >
              Apply
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
