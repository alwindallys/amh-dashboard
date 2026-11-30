// shortcut: seeded demo data shaped like amhinsight's stock and outlet tables, replace with the dashboard server's API once it has sign-in
export type Mode = "demo" | "worst" | "empty" | "one" | "many";

// Month 0 is Jan 2025; the data runs to Oct 2026
export const MONTHS = Array.from({ length: 22 }, (_, i) => {
  const d = new Date(Date.UTC(2025, i, 1)), f = (o: Intl.DateTimeFormatOptions) => d.toLocaleString("en-US", { ...o, timeZone: "UTC" });
  return { i, year: d.getUTCFullYear(), m: d.getUTCMonth(), label: f({ month: "short", year: "numeric" }), short: f({ month: "short" }), full: f({ month: "long", year: "numeric" }) };
});
export const LAST = MONTHS.length - 1;
export const YEARS = [2025, 2026];
export const MONTH_NAMES = MONTHS.slice(0, 12).map((m) => m.short);
export const monthOf = (iso: string) => {
  const [y, m] = iso.split("-").map(Number);
  return (y - 2025) * 12 + m - 1;
};

export type Branch = { id: string; name: string; region: string };
export type Product = { id: string; sku: string; name: string; cat: string; pri: string; price: number };
export type Outlet = { id: string; name: string; type: string; br: string; sp: string; ch: string; pt: string; ob: string; is: string };
// One product in one branch: stock on hand per month, months it sold in, and the month its batch expires
export type Stock = { br: string; prod: string; mv: string; st: string; qty: number[]; sold: number[]; exp: number };
export type Sale = { o: string; br: string; prod: string; mi: number; qty: number; rev: number };
export type Data = { branches: Branch[]; products: Product[]; outlets: Outlet[]; stock: Stock[]; sales: Sale[] };

export const MOVEMENTS = ["Fast moving", "Slow moving", "Dead stock"];
export const STATUSES = ["Healthy", "Low stock", "Overstock"];
export const EXPIRY = ["Expired", "Under 1 year", "1 to 1.5 years", "Over 1.5 years"];
export const TYPES = ["Retail pharmacy", "Clinic", "Hospital", "Wholesaler"];
const REGIONS = ["Jawa", "Sumatra", "Kalimantan", "Sulawesi", "Bali & Nusa Tenggara"];
const SALES = ["Rina Wijaya", "Budi Santoso", "Made Arta", "Sari Dewi"];
const CATS = ["Prescription (Rx)", "Over the counter (OTC)", "Supplements", "Medical devices"];
const PRINCIPALS = ["PT Medika Prima", "PT Farmasi Nusantara", "PT Sehat Global"];
const CHANNELS = ["Direct", "Tender", "E-catalogue"];
const TERMS = ["Cash", "14 days", "30 days", "60 days"];
const OVERDUE = ["Current", "1 to 30 days", "31 to 60 days", "Over 60 days"];
const INVOICE = ["Open", "Partially paid", "Paid"];

const BRANCHES: Branch[] = [
  { id: "BR-01", name: "Aceh", region: "Sumatra" },
  { id: "BR-02", name: "Bali", region: "Bali & Nusa Tenggara" },
  { id: "BR-03", name: "Malang", region: "Jawa" },
  { id: "BR-04", name: "Palembang", region: "Sumatra" },
  { id: "BR-05", name: "Surabaya", region: "Jawa" },
];
// [base name, category, lowest unit price in rupiah]
const BASES: [string, number, number][] = [
  ["Amoxicillin 500 mg", 0, 18000], ["Cefadroxil 500 mg", 0, 32000], ["Metformin 500 mg", 0, 12000], ["Amlodipine 10 mg", 0, 15000],
  ["Simvastatin 20 mg", 0, 21000], ["Omeprazole 20 mg", 0, 26000], ["Ciprofloxacin 500 mg", 0, 29000], ["Captopril 25 mg", 0, 9000],
  ["Paracetamol 500 mg", 1, 5000], ["Ibuprofen 400 mg", 1, 8000], ["Cetirizine 10 mg", 1, 11000], ["Loratadine 10 mg", 1, 13000],
  ["Antasida doen", 1, 6000], ["Dextromethorphan syrup", 1, 14000], ["Guaifenesin syrup", 1, 16000], ["Loperamide 2 mg", 1, 7000],
  ["Vitamin C 500 mg", 2, 22000], ["Vitamin D3 1000 IU", 2, 48000], ["Zinc 20 mg", 2, 25000], ["Calcium lactate", 2, 19000],
  ["Folic acid 400 mcg", 2, 15000], ["Multivitamin", 2, 61000], ["Syringe 3 ml", 3, 3000], ["Infusion set", 3, 18000],
  ["Surgical mask", 3, 35000], ["Glucose test strip", 3, 89000], ["Gauze roll", 3, 12000], ["Digital thermometer", 3, 54000],
];
const OUTLETS: [string, number, number][] = [
  ["Apotek Sehat Sentosa", 0, 1], ["Klinik Pratama Medika Husada", 1, 2], ["RSUD Dr. Soetomo", 2, 4], ["Apotek Maju Bersama", 0, 4],
  ["Toko Obat Berkah", 0, 0], ["Klinik Utama Bunda Mulia", 1, 3], ["RS Bhayangkara Tingkat III", 2, 3], ["Apotek Harapan Sehat", 0, 2],
  ["Apotek Mitra Farma", 0, 0], ["Klinik Kasih Ibu", 1, 1], ["RSIA Permata Hati", 2, 2],
  ["Klinik Pratama Rawat Inap Sehat Sejahtera Bersama Keluarga Mandiri", 1, 4], ["PBF Sinar Medika", 3, 4], ["PBF Nusantara Sejahtera", 3, 3],
  ["Apotek Kimia Sehat", 0, 1], ["RSU Bunda Aceh", 2, 0], ["Apotek Cahaya", 0, 3], ["Klinik Tirta Medika", 1, 1], ["PBF Dewata Farma", 3, 1], ["Apotek Arjuno", 0, 2],
];

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

export function generate(mode: Mode = "demo"): Data {
  const r = rng(20261013), pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const weighted = <T,>(a: T[], w: number[]) => {
    let x = r() * w.reduce((s, v) => s + v, 0);
    return a[w.findIndex((v) => (x -= v) < 0)] ?? a[0];
  };
  const worst = mode === "worst", copies = mode === "many" ? 3 : 1;
  let branches = BRANCHES.map((b) => ({ ...b }));
  if (worst) branches[4].name = "Surabaya Raya dan Sidoarjo Gerbangkertosusila";
  let products: Product[] = [];
  for (let c = 0; c < copies; c++)
    for (const [base, cat, price] of BASES)
      for (const pack of ["strip of 10", "box of 100"]) {
        const i = products.length, big = pack === "box of 100";
        products.push({
          id: `P${i}`, sku: `SKU-${1001 + i}`, cat: CATS[cat], pri: PRINCIPALS[i % 3],
          name: `${base}, ${pack}${c ? ` (batch ${c + 1})` : ""}${worst && i % 7 === 0 ? " hydrochloride extended release film-coated" : ""}`,
          price: Math.round((big ? price * 8 : price) * (0.9 + r() * 0.3) * (worst ? 4000 : 1)),
        });
      }
  let outlets: Outlet[] = [];
  for (let c = 0; c < copies; c++)
    for (const [name, type, b] of OUTLETS)
      outlets.push({
        id: `O${outlets.length}`, name: c ? `${name} ${c + 1}` : name, type: TYPES[type], br: branches[(b + c) % 5].id, sp: pick(SALES),
        ch: type === 2 ? pick(["Tender", "E-catalogue"]) : type === 3 ? "Direct" : weighted(CHANNELS, [6, 1, 1]),
        pt: type === 0 ? weighted(TERMS, [3, 2, 1, 0]) : pick(TERMS.slice(1)), ob: weighted(OVERDUE, [6, 2, 1, 1]), is: weighted(INVOICE, [2, 1, 4]),
      });
  if (mode === "one") [branches, products, outlets] = [branches.slice(0, 1), products.slice(0, 1), outlets.filter((o) => o.br === "BR-01").slice(0, 1)];

  const stock: Stock[] = [];
  for (const b of branches)
    for (const p of products) {
      const mv = mode === "one" ? MOVEMENTS[0] : weighted(MOVEMENTS, [45, 35, 20]), st = weighted(STATUSES, [60, 20, 20]);
      const base = (mv === MOVEMENTS[0] ? 200 + r() * 600 : mv === MOVEMENTS[1] ? 80 + r() * 220 : 30 + r() * 120) * (st === "Overstock" ? 2.5 : st === "Low stock" ? 0.25 : 1);
      const qty = MONTHS.map(() => Math.round(mv === MOVEMENTS[2] ? base : base * (0.85 + r() * 0.3)) * (worst ? 1000 : 1));
      // Dead stock stops selling half a year or more before now; some slow lines pause for a few months
      const stop = mv === MOVEMENTS[2] ? 4 + Math.floor(r() * 11) : mv === MOVEMENTS[1] && r() < 0.35 ? LAST - 3 - Math.floor(r() * 3) : LAST;
      stock.push({ br: b.id, prod: p.id, mv, st, qty, sold: [stop], exp: Math.round((mv === MOVEMENTS[2] ? 14 : 20) + r() * 26 - (r() < 0.06 ? 14 : 0)) });
    }
  const rows = new Map(stock.map((s) => [`${s.br}:${s.prod}`, s]));
  const prices = new Map(products.map((p) => [p.id, p.price]));
  const sales: Sale[] = [];
  for (const o of outlets) {
    const size = { Wholesaler: 3, Hospital: 2, Clinic: 1, "Retail pharmacy": 0.8 }[o.type] ?? 1;
    for (const p of products) {
      if (mode !== "one" && r() > 0.6) continue; // each outlet carries about 60% of the range
      const s = rows.get(`${o.br}:${p.id}`)!, stop = s.sold[0];
      const odds = s.mv === MOVEMENTS[0] ? 0.55 : s.mv === MOVEMENTS[1] ? 0.2 : 0.12;
      for (const m of MONTHS) {
        if (m.i > stop || (mode === "one" ? m.i < LAST - 1 : r() > odds)) continue;
        const season = 1 + 0.15 * Math.sin((2 * Math.PI * (m.m - 2)) / 12), growth = m.year === 2026 ? 1.08 : 1;
        const qty = Math.max(1, Math.round((s.mv === MOVEMENTS[0] ? 20 + r() * 100 : s.mv === MOVEMENTS[1] ? 5 + r() * 25 : 2 + r() * 8) * size * season * growth));
        sales.push({ o: o.id, br: o.br, prod: p.id, mi: m.i, qty, rev: Math.round(qty * prices.get(p.id)! * (0.9 + r() * 0.2)) });
      }
    }
  }
  const sold = new Map<Stock, Set<number>>();
  for (const x of sales) {
    const s = rows.get(`${x.br}:${x.prod}`)!;
    if (!sold.has(s)) sold.set(s, new Set());
    sold.get(s)!.add(x.mi);
  }
  for (const s of stock) s.sold = [...(sold.get(s) ?? [])].sort((a, b) => a - b);
  if (mode === "empty") return { branches, products, outlets, stock: [], sales: [] };
  return { branches, products, outlets, stock, sales };
}

// Measures as of a month: risk counts and expiry buckets move as time passes
export const lastSale = (s: Stock, m: number) => {
  let last = -1;
  for (const x of s.sold) if (x <= m) last = x;
  return last;
};
export const idle = (s: Stock, m: number) => m - lastSale(s, m);
export const expiryOf = (s: Stock, m: number) => {
  const left = s.exp - m;
  return left < 0 ? EXPIRY[0] : left < 12 ? EXPIRY[1] : left < 18 ? EXPIRY[2] : EXPIRY[3];
};
export type Risk = "ns3" | "ns6" | "e15" | "e1";
export const RISKS: Record<Risk, (s: Stock, m: number) => boolean> = {
  ns3: (s, m) => s.qty[m] > 0 && idle(s, m) > 3,
  ns6: (s, m) => s.qty[m] > 0 && idle(s, m) > 6,
  e15: (s, m) => s.exp - m >= 0 && s.exp - m < 18,
  e1: (s, m) => s.exp - m >= 0 && s.exp - m < 12,
};

// Filters: each key holds the chosen option values; an empty list means all
export type Filters = Record<string, string[]>;
export type Range = { s: string; e: string };
export type Cross = { mv?: string; st?: string; ex?: string; risk?: Risk; month?: number };
export type FilterDef = { k: string; group: string; label: string; noun: string; icon: string };
export const FILTERS: FilterDef[] = [
  { k: "br", group: "General", label: "Branch", noun: "branches", icon: "branch" },
  { k: "rg", group: "General", label: "Region", noun: "regions", icon: "globe" },
  { k: "cu", group: "Customer", label: "Customer", noun: "customers", icon: "user" },
  { k: "ct", group: "Customer", label: "Customer type", noun: "types", icon: "tag" },
  { k: "sp", group: "Customer", label: "Salesperson", noun: "salespeople", icon: "user" },
  { k: "prod", group: "Inventory", label: "Products", noun: "products", icon: "box" },
  { k: "cat", group: "Inventory", label: "Category", noun: "categories", icon: "layers" },
  { k: "pri", group: "Inventory", label: "Principal", noun: "principals", icon: "branch" },
  { k: "mv", group: "Inventory", label: "Movement", noun: "movements", icon: "sliders" },
  { k: "st", group: "Inventory", label: "Stock status", noun: "statuses", icon: "sliders" },
  { k: "ex", group: "Inventory", label: "Expiry window", noun: "windows", icon: "clock" },
  { k: "ch", group: "Revenue", label: "Channel", noun: "channels", icon: "cash" },
  { k: "pt", group: "Revenue", label: "Payment terms", noun: "terms", icon: "clock" },
  { k: "ob", group: "Revenue", label: "Overdue bucket", noun: "buckets", icon: "cash" },
  { k: "is", group: "Revenue", label: "Invoice status", noun: "statuses", icon: "tag" },
];
export const GROUPS = ["General", "Customer", "Inventory", "Revenue"];

export type Option = { v: string; label: string; detail?: string };
export function options(d: Data, k: string): Option[] {
  const plain = (a: string[]) => a.map((v) => ({ v, label: v }));
  switch (k) {
    case "br": return d.branches.map((b) => ({ v: b.id, label: b.name, detail: b.id }));
    case "rg": return plain(REGIONS);
    case "cu": return d.outlets.map((o) => ({ v: o.id, label: o.name, detail: `${o.type} · ${d.branches.find((b) => b.id === o.br)?.name}` }));
    case "ct": return plain(TYPES);
    case "sp": return plain(SALES);
    case "prod": return d.products.map((p) => ({ v: p.id, label: p.name, detail: p.sku }));
    case "cat": return plain(CATS);
    case "pri": return plain(PRINCIPALS);
    case "mv": return plain(MOVEMENTS);
    case "st": return plain(STATUSES);
    case "ex": return plain(EXPIRY);
    case "ch": return plain(CHANNELS);
    case "pt": return plain(TERMS);
    case "ob": return plain(OVERDUE);
    case "is": return plain(INVOICE);
  }
  return [];
}

export const span = (range: Range): [number, number] => [Math.max(0, monthOf(range.s)), Math.min(LAST, monthOf(range.e))];

export type View = { stock: Stock[]; sales: Sale[]; asOf: number; months: [number, number] };
// The rows every panel reads. A panel that sets a crossfilter skips its own, so it can show what is picked; time charts take every month
export function view(d: Data, f: Filters, range: Range, cross: Cross, o: { skip?: keyof Cross; allMonths?: boolean } = {}): View {
  const has = (k: string, v: string) => !f[k]?.length || f[k].includes(v);
  const [a, b] = span(range);
  const month = o.skip === "month" ? undefined : cross.month;
  const asOf = month ?? Math.max(0, b);
  const region = new Map(d.branches.map((x) => [x.id, x.region]));
  const prod = new Map(d.products.map((x) => [x.id, x]));
  const stock = d.stock.filter((s) => {
    const p = prod.get(s.prod)!;
    if (!has("br", s.br) || !has("rg", region.get(s.br)!) || !has("prod", s.prod) || !has("cat", p.cat) || !has("pri", p.pri)) return false;
    if (!has("mv", s.mv) || !has("st", s.st) || !has("ex", expiryOf(s, asOf))) return false;
    if (o.skip !== "mv" && cross.mv && s.mv !== cross.mv) return false;
    if (o.skip !== "st" && cross.st && s.st !== cross.st) return false;
    if (o.skip !== "ex" && cross.ex && expiryOf(s, asOf) !== cross.ex) return false;
    return o.skip === "risk" || !cross.risk || RISKS[cross.risk](s, asOf);
  });
  const keys = new Set(stock.map((s) => `${s.br}:${s.prod}`));
  const outlet = new Map(d.outlets.map((x) => [x.id, x]));
  const sales = d.sales.filter((s) => {
    if (!keys.has(`${s.br}:${s.prod}`)) return false;
    if (!o.allMonths && (s.mi < a || s.mi > b || (month !== undefined && s.mi !== month))) return false;
    const x = outlet.get(s.o)!;
    return has("cu", x.id) && has("ct", x.type) && has("sp", x.sp) && has("ch", x.ch) && has("pt", x.pt) && has("ob", x.ob) && has("is", x.is);
  });
  return { stock, sales, asOf, months: [a, b] };
}

export const sum = <T,>(rows: T[], f: (r: T, i: number) => number) => rows.reduce((s, r, i) => s + f(r, i), 0);
export function group<T>(rows: T[], key: (r: T) => string, val: (r: T) => number) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + val(r));
  return m;
}

export const num = (v: number, dec = 0) => Number(v).toLocaleString("en-US", { maximumFractionDigits: dec });
// Compact for charts, full for tooltips and tables
export function money(v: number, full?: boolean) {
  if (full) return "Rp " + num(v);
  const a = Math.abs(v);
  return "Rp " + (a >= 1e12 ? num(v / 1e12, 1) + " tn" : a >= 1e9 ? num(v / 1e9, 1) + " bn" : a >= 1e6 ? num(v / 1e6, 1) + " mn" : a >= 1e3 ? Math.round(v / 1e3) + " k" : num(v));
}
export const compact = (v: number) => {
  const a = Math.abs(v);
  return a >= 1e9 ? num(v / 1e9, 1) + " bn" : a >= 1e6 ? num(v / 1e6, 1) + " mn" : a >= 1e4 ? num(v / 1e3, 0) + " k" : num(v);
};

// Dates are ISO yyyy-mm-dd strings. Shown as "1 Jan – 19 Oct 2026"; the start keeps its year only when the years differ
const day = (iso: string, year: boolean) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
export const rangeLabel = (r: Range) => (r.s === r.e ? day(r.s, true) : `${day(r.s, r.s.slice(0, 4) !== r.e.slice(0, 4))} – ${day(r.e, true)}`);
// shortcut: today is pinned to the end of the demo data, use the real date once the data is live
export const TODAY = "2026-10-19";
export const DEFAULT_RANGE: Range = { s: "2026-01-01", e: TODAY };
