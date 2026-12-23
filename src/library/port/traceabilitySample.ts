// shortcut: seeded sample data for the traceability prototype, typed like a future API response. Replace with the server's scoped data (ADR-002).
// Hospitals and principals are real public institutions and companies; the clinics, pharmacies and wholesalers, and all quantities, batches and documents, are invented.
import { rng, type Mode } from "../../home/data";

export type Kind = "opening" | "received" | "transferred" | "delivered" | "returned" | "disposed";
export type PlaceKind = "principal" | "branch" | "warehouse" | "outlet" | "disposal" | "unmapped"; // unmapped: a customer without a known position, in the lists but not on the map
// the same four categories as the Workspace (TYPES in src/home/data.ts), and the rest, such as a person or a health office
export type OutletType = "Hospital" | "Clinic" | "Retail pharmacy" | "Wholesaler" | "Other";
export type Place = { id: string; name: string; kind: PlaceKind; city: string; lat: number; lng: number; branch?: string; type?: OutletType };
export type Product = { id: string; name: string; principal: string };
export type Status = "Active" | "Expired" | "Expiring" | "Recalled"; // expiring: within 90 days
// opening is what a branch already had on the first day of the history, so it has no from and no doc. day is the sent day; a transfer lands on arrived, and one without it is still in transit, unless it was sent so long ago that its receipt was never booked (unbooked). booked is the receipt's own number when the branch typed in another than doc. time is when the document was typed in ("10:42"), only when that was on day itself
export type Move = { day: string; time?: string; kind: Kind; qty: number; from: string; to: string; doc: string; arrived?: string; booked?: string; unbooked?: boolean };
// recorded is the on-hand figure the system holds per branch id; onHand(batch) is what the movements add up to, which the server sends as stock because it leaves out adjustments and the like
export type Batch = { id: string; product: string; no: string; expiry: string | null; status: Status; recorded: Record<string, number>; stock?: Record<string, number>; moves: Move[] };
export type TraceData = { lastDay: string; places: Place[]; products: Product[]; batches: Batch[] };

export const LAST_DAY = "2026-11-10"; // a Tuesday; Sundays carry no movement, so 2026-11-08 is the quiet day
// per branch id, so a one-branch slice of the moves still adds up; stock in transit belongs to no branch
export const onHand = (b: Batch) => {
  if (b.stock) return b.stock;
  const s: Record<string, number> = {}, add = (id: string, q: number) => (s[id] = (s[id] ?? 0) + q);
  for (const m of b.moves) {
    if (m.kind === "opening" || m.kind === "received" || m.kind === "returned") add(m.to, m.qty);
    else add(m.from, -m.qty);
    if (m.arrived) add(m.to, m.qty);
  }
  return s;
};
export const reconciles = (b: Batch) => {
  const h = onHand(b);
  return Object.keys({ ...h, ...b.recorded }).every((k) => (h[k] ?? 0) === (b.recorded[k] ?? 0));
};

const dateOf = (off: number) => new Date(Date.UTC(2026, 10, 10 - off));
const dayOf = (off: number) => dateOf(off).toISOString().slice(0, 10);
const sunday = (off: number) => dateOf(off).getUTCDay() === 0;

const BRANCHES: [string, string, number, number][] = [
  ["BR-SBY", "Surabaya", -7.257, 112.738], ["BR-MLG", "Malang", -7.983, 112.632], ["BR-SMG", "Semarang", -6.993, 110.42],
  ["BR-MDN", "Medan", 3.59, 98.674], ["BR-MKS", "Makassar", -5.147, 119.413], ["BR-DPS", "Bali", -8.65, 115.216],
];
const OUTLETS: [string, string, number, number, OutletType?][] = [ // [name, branch id, lat, lng, category; a hospital when left out]
  ["RSUD Dr. Soetomo", "BR-SBY", -7.2692, 112.7585], ["RS Premier Surabaya", "BR-SBY", -7.2989, 112.7597], ["RSUD Dr. Mohamad Soewandhie", "BR-SBY", -7.2418, 112.7384],
  // Surabaya has enough outlets to test "top five plus other"; coordinates are approximate
  ["RS Husada Utama", "BR-SBY", -7.2655, 112.756], ["Siloam Hospitals Surabaya", "BR-SBY", -7.2745, 112.7475], ["RS Darmo", "BR-SBY", -7.287, 112.7385],
  ["RS William Booth Surabaya", "BR-SBY", -7.2885, 112.733], ["RSAL Dr. Ramelan", "BR-SBY", -7.3085, 112.7375], ["RSI Jemursari", "BR-SBY", -7.3225, 112.7405],
  ["RSUD Dr. Saiful Anwar", "BR-MLG", -7.972, 112.633], ["RS Lavalette", "BR-MLG", -7.9785, 112.6275],
  ["RSUP Dr. Kariadi", "BR-SMG", -6.993, 110.408], ["RS Telogorejo", "BR-SMG", -7.0105, 110.4283],
  ["RSUP H. Adam Malik", "BR-MDN", 3.518, 98.605], ["RS Columbia Asia Medan", "BR-MDN", 3.592, 98.675], ["RS Santa Elisabeth Medan", "BR-MDN", 3.5720, 98.6586],
  ["RSUP Dr. Wahidin Sudirohusodo", "BR-MKS", -5.134, 119.493], ["RS Awal Bros Makassar", "BR-MKS", -5.1587, 119.4313],
  ["RSUP Prof. Dr. I.G.N.G. Ngoerah", "BR-DPS", -8.6755, 115.2175], ["RS BIMC Kuta", "BR-DPS", -8.7237, 115.1745],
  ["Klinik Contoh Rungkut", "BR-SBY", -7.302, 112.777, "Clinic"], ["Apotek Contoh Sawahan", "BR-SBY", -7.272, 112.718, "Retail pharmacy"], ["PBF Contoh Margomulyo", "BR-SBY", -7.248, 112.682, "Wholesaler"],
  ["Apotek Contoh Blimbing", "BR-MLG", -7.944, 112.643, "Retail pharmacy"], ["Klinik Contoh Banyumanik", "BR-SMG", -7.058, 110.42, "Clinic"], ["PBF Contoh Medan Timur", "BR-MDN", 3.612, 98.698, "Wholesaler"],
  ["Apotek Contoh Panakkukang", "BR-MKS", -5.152, 119.448, "Retail pharmacy"], ["Klinik Contoh Sanur", "BR-DPS", -8.682, 115.253, "Clinic"],
];
const PRINCIPALS: [string, string, number, number][] = [
  ["PT Kalbe Farma Tbk", "Jakarta", -6.2, 106.85], ["PT Kimia Farma Tbk", "Jakarta", -6.18, 106.83], ["PT Dexa Medica", "Palembang", -2.98, 104.76],
  ["PT Sanbe Farma", "Bandung", -6.92, 107.6], ["PT Becton Dickinson Indonesia", "Cikarang", -6.31, 107.15], ["PT Indofarma Tbk", "Bekasi", -6.24, 107.0],
];
const DISPOSAL: Place = { id: "DS-1", name: "PPLI Mojokerto", kind: "disposal", city: "Mojokerto", lat: -7.47, lng: 112.43 };
// [name, principal index]; the first one gets many batches
const PRODUCTS: [string, number][] = [
  ["Paracetamol 500 mg, strip of 10", 0], ["Amoxicillin 500 mg, strip of 10", 3], ["Cefadroxil 500 mg, box of 100", 3], ["Metformin 500 mg, strip of 10", 2],
  ["Amlodipine 10 mg, strip of 10", 2], ["Simvastatin 20 mg, strip of 10", 0], ["Omeprazole 20 mg, strip of 10", 1], ["Ciprofloxacin 500 mg film-coated extended release, box of 100", 1],
  ["Captopril 25 mg, strip of 10", 5], ["Cetirizine 10 mg, strip of 10", 0], ["Loratadine 10 mg, strip of 10", 1], ["Vitamin C 500 mg, box of 100", 0],
  ["Zinc 20 mg, strip of 10", 2], ["Infusion set, pack of 25", 4], ["Syringe 3 ml, box of 100", 4], ["BD Vacutainer Plus K2EDTA 4.0 mL, box of 100", 4],
  ["IV cannula 22G, box of 50", 4], ["Surgical mask, box of 50", 5], ["Glucose test strip, box of 50", 1], ["Gauze roll, pack of 10", 5],
];
// many mode stocks every product in every pack, so close to 30 products move at one branch on a day
const PACKS = ["", ", carton of 20", ", carton of 50", ", carton of 100"];
const PREFIX: Record<Kind, string> = { opening: "OP", received: "PO", transferred: "TO", delivered: "DO", returned: "RT", disposed: "AD" };

export function traceSample(mode: Mode = "demo"): TraceData {
  const r = rng(20261110), pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const round10 = (n: number) => Math.max(10, Math.round(n / 10) * 10);
  const worst = mode === "worst", scale = worst ? 1000 : 1, busy = mode === "many";
  const places: Place[] = [
    ...BRANCHES.map(([id, name, lat, lng]): Place => ({ id, name: worst && id === "BR-SBY" ? "Surabaya Raya dan Sidoarjo Gerbangkertosusila" : name, kind: "branch", city: name, lat, lng })),
    ...PRINCIPALS.map(([name, city, lat, lng], i): Place => ({ id: `PR-${i}`, name, kind: "principal", city, lat, lng })),
    ...OUTLETS.map(([name, branch, lat, lng, type = "Hospital"], i): Place => ({ id: `OT-${i}`, name, kind: "outlet", city: BRANCHES.find((b) => b[0] === branch)![1], lat, lng, branch, type })),
    DISPOSAL,
  ];
  const outletsOf = (branch: string) => places.filter((p) => p.kind === "outlet" && p.branch === branch);
  const products: Product[] = (busy ? PACKS : [""]).flatMap((pack) => PRODUCTS.map(([name, p]) => ({ name: name + pack, principal: `PR-${p}` }))).map((p, i) => ({ id: `P${i}`, ...p }));
  let doc = 1000, seq = 0;
  const batches: Batch[] = [];

  for (const product of products) {
    const count = product.id === "P0" ? (busy ? 40 : 18) : 1 + Math.floor(r() * (busy ? 6 : 3));
    for (let c = 0; c < count; c++, seq++) {
      const roll = r();
      // batches 5 and 9 are planted so every mode has a recalled and an expired batch to design against
      const status: Status = seq === 5 || roll < 0.04 ? "Recalled" : seq === 9 || roll < 0.12 ? "Expired" : roll > 0.9 ? "Expiring" : "Active";
      const dispOff = status === "Recalled" ? 0 : status === "Expired" ? 3 + Math.floor(r() * 50) : -1;
      const disposeOff = sunday(dispOff) ? dispOff + 1 : dispOff;
      const recvOff = Math.max(30 + Math.floor(r() * 170), disposeOff + 14);
      const expiryOff = status === "Expired" ? -(30 + Math.floor(r() * 400)) : roll > 0.9 ? -(10 + Math.floor(r() * 80)) : -(200 + Math.floor(r() * 900));
      const home = pick(BRANCHES)[0], recv = round10(scale * (600 + r() * 3400));
      const hold: Record<string, number> = { [home]: recv }, given: Record<string, number> = {}, moves: Move[] = [];
      const add = (off: number, kind: Kind, qty: number, from: string, to: string, arrived?: string) =>
        moves.push({ day: dayOf(off), kind, qty, from, to, doc: `${PREFIX[kind]}-${++doc}`, ...(arrived ? { arrived } : {}) });
      add(recvOff, "received", recv, product.principal, home);
      // stock sent between branches is usable at the destination only from its arrival day
      const transit: { at: number; to: string; q: number }[] = [];
      const land = (off: number) => { for (const t of transit) if (t.at >= off) { hold[t.to] = (hold[t.to] ?? 0) + t.q; t.q = 0; } };
      const top = () => Object.keys(hold).sort((p, q) => hold[q] - hold[p])[0];
      const send = (off: number, b: string, q: number, lag: number) => {
        const t = pick(BRANCHES.filter((y) => y[0] !== b))[0], at = sunday(off - lag) ? off - lag - 1 : off - lag;
        hold[b] -= q;
        if (at >= 0) transit.push({ at, to: t, q });
        add(off, "transferred", q, b, t, at >= 0 ? dayOf(at) : undefined);
      };

      const offs: number[] = [];
      for (let k = 0, n = (4 + Math.floor(r() * 5)) * (busy ? 2 : 1); k < n; k++) {
        const off = r() < 0.3 ? Math.floor(r() * 7) : Math.floor(r() * recvOff);
        if (off > disposeOff && off < recvOff && !sunday(off)) offs.push(off);
      }
      for (const off of offs.sort((a, b) => b - a)) {
        land(off);
        const held = Object.keys(hold).filter((b) => hold[b] >= 20), x = r();
        if (x < 0.62 && held.length) {
          const b = pick(held), o = pick(outletsOf(b));
          const q = Math.min(hold[b], round10(recv * (0.03 + r() * 0.2)));
          hold[b] -= q; given[o.id] = (given[o.id] ?? 0) + q; add(off, "delivered", q, b, o.id);
        } else if (x < 0.77 && held.length) {
          const b = pick(held);
          send(off, b, Math.min(hold[b], round10(hold[b] * (0.2 + r() * 0.4))), 1 + Math.floor(r() * 4));
        } else if (x < 0.87) {
          const back = Object.keys(given).filter((o) => given[o] >= 20);
          if (!back.length) continue;
          const o = pick(back), b = places.find((p) => p.id === o)!.branch!, q = Math.max(1, Math.round(given[o] * (0.05 + r() * 0.2)));
          given[o] -= q; hold[b] = (hold[b] ?? 0) + q; add(off, "returned", q, o, b);
        }
      }
      if (seq === 5) { // planted: the recalled batch still has stock on the road on the last day
        land(1);
        const b = top();
        send(1, b, Math.min(hold[b], round10(hold[b] * 0.3)), 9);
      }
      if (disposeOff >= 0) {
        land(disposeOff);
        const b = top();
        if (hold[b] > 0) add(disposeOff, "disposed", Math.max(1, Math.round(hold[b] * (0.4 + r() * 0.5))), b, DISPOSAL.id);
      }
      const batch: Batch = {
        id: `B${seq}`, product: product.id, status, expiry: dayOf(expiryOff), recorded: {}, moves,
        no: `${23 + (seq % 3)}${"ABCDEHKLMN"[seq % 10]}${String(100 + ((seq * 37) % 900))}`,
      };
      batch.recorded = onHand(batch);
      if (seq === 11 && mode !== "one") batch.recorded[home] += 40; // one batch deliberately does not reconcile
      batches.push(batch);
    }
  }
  if (mode === "empty") return { lastDay: LAST_DAY, places, products, batches: [] };
  if (mode === "one") {
    const b = batches[0], used = new Set(b.moves.flatMap((m) => [m.from, m.to]));
    return { lastDay: LAST_DAY, places: places.filter((p) => used.has(p.id)), products: products.filter((p) => p.id === b.product), batches: [b] };
  }
  return { lastDay: LAST_DAY, places, products, batches };
}
