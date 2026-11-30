import { useState } from 'react'
import { CHARTS, SIZE_NAME, sizesFor, type Category, type Size, type Tile } from './catalog'
import { SizeShape } from './SizeShape'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '../components/ui/dialog'
import { ToggleGroup, ToggleGroupItem } from '../components/ui/toggle-group'
import { Button } from '../components/ui/button'
import { cn } from '../lib/utils'

const CATEGORIES: Category[] = ['Revenue', 'Inventory', 'Customer']
export const SIZES: Size[] = ['1x1', '2x1', '2x2', '4x2']

export function AddPanel({ placed, onAdd }: { placed: string[]; onAdd: (tile: Tile) => void }) {
  const [cat, setCat] = useState<Category>('Revenue')
  const rows = CHARTS.filter((c) => c.cat === cat && !placed.includes(c.id))

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Add panel</Button>
      </DialogTrigger>
      <DialogContent className="p-6">
        <DialogTitle>Add panel</DialogTitle>
        <DialogDescription className="mt-1">Choose a category, then a size.</DialogDescription>

        <ToggleGroup
          className="mt-4 self-start"
          value={cat}
          onValueChange={(v) => v && setCat(v as Category)}
          aria-label="Category"
        >
          {CATEGORIES.map((c) => (
            <ToggleGroupItem key={c} value={c}>
              {c}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <ul className="mt-4 -mx-2 overflow-y-auto">
          {rows.map((c) => (
            <li key={c.id} className="flex items-center gap-4 border-t border-(--border) px-2 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-(--text-h)">{c.title}</p>
                <p className="text-xs text-(--text-3)">{c.note}</p>
              </div>
              <div className="flex w-56 shrink-0 gap-1">
                {SIZES.map((s) => {
                  const ok = sizesFor(c.type).includes(s)
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={!ok}
                      aria-label={`${SIZE_NAME[s]}${ok ? '' : ' (not available)'}`}
                      onClick={() => onAdd({ id: c.id, size: s })}
                      className={cn(
                        'flex h-12 flex-1 items-center justify-center rounded-xl transition-colors duration-150',
                        ok ? 'text-(--text-3) hover:bg-(--hover)' : 'cursor-not-allowed text-(--disabled)',
                      )}
                    >
                      <SizeShape size={s} />
                    </button>
                  )
                })}
              </div>
            </li>
          ))}
          {rows.length === 0 && (
            <li className="px-2 py-6 text-center text-sm text-(--text-3)">All {cat} panels are on Home.</li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
