import { useEffect, useState } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { dayFull, fmtDay, MONTHS, parseDay, today, typeDay } from "~/lib/days"

/** The app's one way to choose a day: a typed dd/mm/yyyy field, put right while typing, over a month. Goes inside a PopoverContent; every day is yyyy-mm-dd. onPick: a day was clicked, so the popover can close. */
function Calendar({ value, first, last, onChange, onPick }: { value: string; first: string; last: string; onChange: (day: string) => void; onPick?: () => void }) {
  const monthOf = (s: string) => ({ y: +s.slice(0, 4), m: +s.slice(5, 7) - 1 })
  const [txt, setTxt] = useState(fmtDay(value)), [out, setOut] = useState(false), [view, setView] = useState(monthOf(value))
  useEffect(() => { setTxt(fmtDay(value)); setView(monthOf(value)) }, [value]) // however the day was changed, the field and the month show it
  const { y, m } = view, off = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7, ym = `${y}-${String(m + 1).padStart(2, "0")}`
  const month = (n: number) => { const t = new Date(Date.UTC(y, m + n, 1)); setView({ y: t.getUTCFullYear(), m: t.getUTCMonth() }) }
  const typed = (v: string) => {
    const t = typeDay(v, first, last), s = parseDay(t.text); setTxt(t.text); setOut(t.out)
    if (s) { onChange(s); setView(monthOf(s)) }
  }
  return (
    <div className="cal">
      <label className="cal-f"><span aria-hidden="true">Day</span><input inputMode="numeric" maxLength={10} placeholder="dd/mm/yyyy" autoComplete="off" spellCheck={false} aria-label="Day" value={txt} onFocus={(e) => e.target.select()} onChange={(e) => typed(e.target.value)} /></label>
      {out && <p className="cal-n" role="status">Days run from {fmtDay(first)} to {fmtDay(last)}</p>}
      <div className="cal-h">
        <button type="button" className="icon-btn" aria-label="Previous month" disabled={ym <= first.slice(0, 7)} onClick={() => month(-1)}><ChevronLeftIcon size={16} strokeWidth={1.75} /></button>
        <b>{MONTHS[m]} {y}</b>
        <button type="button" className="icon-btn" aria-label="Next month" disabled={ym >= last.slice(0, 7)} onClick={() => month(1)}><ChevronRightIcon size={16} strokeWidth={1.75} /></button>
      </div>
      <div className="cal-w" aria-hidden="true">{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((w) => <span key={w}>{w}</span>)}</div>
      <div className="cal-ds">
        {Array.from({ length: 42 }, (_, i) => {
          const t = new Date(Date.UTC(y, m, 1 - off + i)), s = t.toISOString().slice(0, 10)
          return <button key={s} type="button" className="cal-d" aria-pressed={s === value} aria-label={dayFull(s)} disabled={s < first || s > last} data-out={t.getUTCMonth() !== m || undefined} data-today={s === today() || undefined} onClick={() => { setOut(false); onChange(s); onPick?.() }}>{t.getUTCDate()}</button>
        })}
      </div>
    </div>
  )
}

export { Calendar }
