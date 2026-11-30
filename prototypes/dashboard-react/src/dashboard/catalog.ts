// Ported from prototype.html (DASH_CHARTS, DASH_TEMPLATE, size rules).

export type Category = 'Revenue' | 'Inventory' | 'Customer'
export type ChartType = 'number' | 'line' | 'bar' | 'hbar' | 'donut' | 'map'
export type Size = '1x1' | '2x1' | '2x2' | '4x2'

export interface Chart {
  id: string
  cat: Category
  title: string
  note: string
  type: ChartType
  multi?: boolean
}

export interface Tile {
  id: string
  size?: Size
}

// Panels that compare branches or outlet types mean nothing to a user who sees one branch.
const MULTI = ['branch-net', 'region-net', 'outlet-mix', 'cover-branch', 'out-branch']

const RAW: Omit<Chart, 'multi'>[] = [
  { id: 'kpi-net', cat: 'Revenue', title: 'Net sales', note: 'Total for the period', type: 'number' },
  { id: 'kpi-margin', cat: 'Revenue', title: 'Gross margin', note: 'Total for the period', type: 'number' },
  { id: 'kpi-out', cat: 'Inventory', title: 'Stockout days', note: 'Total for the period', type: 'number' },
  { id: 'trend', cat: 'Revenue', title: 'Net sales trend', note: 'Monthly, all products', type: 'line' },
  { id: 'branch-net', cat: 'Revenue', title: 'Net sales by branch', note: 'Total for the period', type: 'hbar' },
  { id: 'region-net', cat: 'Revenue', title: 'Net sales by region', note: 'Total for the period', type: 'bar' },
  { id: 'cat-margin', cat: 'Revenue', title: 'Gross margin by category', note: 'Total for the period', type: 'bar' },
  { id: 'top-products', cat: 'Revenue', title: 'Top 10 products', note: 'Net sales for the period', type: 'hbar' },
  { id: 'outlet-mix', cat: 'Customer', title: 'Sales mix by outlet type', note: 'Share of net sales', type: 'donut' },
  { id: 'stock-cat', cat: 'Inventory', title: 'Stock value by category', note: 'Latest month-end', type: 'bar' },
  { id: 'cover-branch', cat: 'Inventory', title: 'Days of cover by branch', note: 'Average across products', type: 'hbar' },
  { id: 'out-branch', cat: 'Inventory', title: 'Stockout days by branch', note: 'Total for the period', type: 'hbar' },
  { id: 'exp-month', cat: 'Inventory', title: 'Units expiring within 90 days', note: 'Month-end snapshot by month', type: 'bar' },
  { id: 'outlet-map', cat: 'Customer', title: 'Outlet coverage', note: 'Outlets by status, with branch offices', type: 'map' },
]

export const CHARTS: Chart[] = RAW.map((c) => ({ ...c, multi: MULTI.includes(c.id) }))

export const CHART_BY_ID: Record<string, Chart> = Object.fromEntries(CHARTS.map((c) => [c.id, c]))

// Sizes are columns by rows. Each chart type only takes the sizes it can draw at.
export const SIZE_NAME: Record<Size, string> = {
  '1x1': 'One by one',
  '2x1': 'Two by one',
  '2x2': 'Two by two',
  '4x2': 'Four by two',
}

export const SPAN: Record<Size, [number, number]> = {
  '1x1': [1, 1],
  '2x1': [2, 1],
  '2x2': [2, 2],
  '4x2': [4, 2],
}

const TYPE_SIZES: Record<ChartType, Size[]> = {
  number: ['1x1'],
  donut: ['2x1', '2x2'],
  line: ['2x2', '4x2'],
  bar: ['2x2', '4x2'],
  hbar: ['2x2', '4x2'],
  map: ['2x2', '4x2'],
}

// Default size for a type when a tile has none (or one the type cannot take).
const TYPE_DEFAULT: Partial<Record<ChartType, Size>> = { donut: '2x2', map: '2x2' }

export function sizesFor(type: ChartType): Size[] {
  return TYPE_SIZES[type]
}

export function sizeOf(tile: Tile): Size {
  const type = CHART_BY_ID[tile.id].type
  const ok = sizesFor(type)
  if (tile.size && ok.includes(tile.size)) return tile.size
  return TYPE_DEFAULT[type] ?? ok[0]
}

// The admin's collection. Users copy it to Home and change the copy.
export const TEMPLATE = {
  name: 'Head office overview',
  layout: [
    'kpi-net', 'kpi-margin', 'kpi-out', 'outlet-mix', 'trend',
    'cat-margin', 'branch-net', 'top-products', 'stock-cat', 'out-branch',
  ].map((id): Tile => ({ id })),
}
