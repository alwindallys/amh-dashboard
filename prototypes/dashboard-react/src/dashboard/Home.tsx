import { useEffect, useState } from 'react'
import { MinusCircle } from 'lucide-react'
import { CHART_BY_ID, SIZE_NAME, TEMPLATE, sizeOf, sizesFor, type Size, type Tile } from './catalog'
import { AddPanel, SIZES } from './AddPanel'
import { DateRange, defaultRange } from './DateRange'
import { SizeShape } from './SizeShape'
import { Button } from '../components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { cn } from '../lib/utils'

const KEY = 'amh-react-home'

// Saved layout if it reads back, otherwise the Head office template. Unknown panel ids are dropped.
function load(): Tile[] {
  try {
    const saved: Tile[] = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (Array.isArray(saved)) return saved.filter((t) => CHART_BY_ID[t.id])
  } catch {
    // Storage blocked or corrupt: start from the template.
  }
  return TEMPLATE.layout
}

// The iOS-style widget menu: a size row, then the destructive action. Sizes the panel cannot take are greyed.
function TileMenu({ tile, onSize, onRemove }: { tile: Tile; onSize: (s: Size) => void; onRemove: () => void }) {
  const c = CHART_BY_ID[tile.id]
  const size = sizeOf(tile)
  const ok = sizesFor(c.type)
  return (
    <PopoverContent align="start">
      <div role="group" aria-label="Size" className="flex gap-1">
        {SIZES.map((s) => {
          const on = ok.includes(s)
          const selected = s === size
          return (
            <button
              key={s}
              type="button"
              disabled={!on}
              aria-label={`${SIZE_NAME[s]}${on ? '' : ' (not available)'}`}
              aria-pressed={selected}
              onClick={() => onSize(s)}
              className={cn(
                'flex h-12 flex-1 items-center justify-center rounded-xl transition-colors duration-150',
                selected ? 'bg-(--hover) text-(--accent)' : on ? 'text-(--text-3) hover:bg-(--hover)' : 'cursor-not-allowed text-(--disabled)',
              )}
            >
              <SizeShape size={s} />
            </button>
          )
        })}
      </div>
      <div className="mt-1 border-t border-(--border) pt-1">
        <button
          type="button"
          onClick={onRemove}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-(--danger) transition-colors duration-150 hover:bg-(--hover)"
        >
          <MinusCircle className="size-4" aria-hidden="true" />
          Remove widget
        </button>
      </div>
    </PopoverContent>
  )
}

function HomeTile({
  tile,
  edit,
  onSize,
  onRemove,
}: {
  tile: Tile
  edit: boolean
  onSize: (s: Size) => void
  onRemove: () => void
}) {
  const c = CHART_BY_ID[tile.id]
  const size = sizeOf(tile)
  const body = (
    <>
      <span className="block text-sm leading-tight font-semibold text-(--text-h)">{c.title}</span>
      <span className="block text-xs text-(--text-3)">{c.note}</span>
      {/* Chart body not ported yet: placeholder keeps the tile's shape. */}
      <div aria-hidden="true" className="mt-3 min-h-0 flex-1 rounded-md bg-(--hover)" />
    </>
  )
  return (
    <article
      aria-label={`${c.title}, ${SIZE_NAME[size]}`}
      data-size={size}
      className="dtile relative flex flex-col overflow-hidden rounded-2xl border border-(--border) bg-(--surface) p-4"
    >
      {edit ? (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" aria-label={`Edit ${c.title}`} className="absolute inset-0 z-10 flex flex-col rounded-2xl p-4 text-left active:scale-[0.99]">
              {body}
            </button>
          </PopoverTrigger>
          <TileMenu tile={tile} onSize={onSize} onRemove={onRemove} />
        </Popover>
      ) : (
        body
      )}
    </article>
  )
}

export function Home() {
  const [tiles, setTiles] = useState<Tile[]>(load)
  const [edit, setEdit] = useState(false)
  const [range, setRange] = useState(defaultRange)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(tiles))
    } catch {
      // Not saved; the layout still works for this visit.
    }
  }, [tiles])

  return (
    <main className="px-4 py-10">
      <div className="mx-auto mb-6 flex w-[min(100%,1100px)] items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-(--text-h)">Home</h1>
          <p className="text-sm text-(--text-3)">{tiles.length} panels</p>
        </div>
        <div className="flex gap-2">
          <DateRange value={range} onChange={setRange} />
          <AddPanel placed={tiles.map((t) => t.id)} onAdd={(t) => setTiles((ts) => [...ts, t])} />
          <Button variant="outline" aria-pressed={edit} onClick={() => setEdit((e) => !e)}>
            {edit ? 'Done' : 'Edit'}
          </Button>
        </div>
      </div>

      <div className="dwrap">
        <div className="dgrid">
          {tiles.map((t, i) => (
            <HomeTile
              key={t.id}
              tile={t}
              edit={edit}
              onSize={(size) => setTiles((ts) => ts.map((x, j) => (j === i ? { ...x, size } : x)))}
              onRemove={() => setTiles((ts) => ts.filter((_, j) => j !== i))}
            />
          ))}
        </div>
      </div>
    </main>
  )
}
