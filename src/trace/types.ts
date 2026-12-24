// What the server sends to Trace: each answer is one small query (server/trace.ts), ready to show
export type Kind = "opening" | "received" | "transferred" | "delivered" | "returned" | "adjusted" | "writeoff" | "booked";
export type PlaceKind = "principal" | "branch" | "warehouse" | "outlet" | "unmapped"; // unmapped: a customer without a known position, in the lists but not on the map
// the same four categories as the Workspace (TYPES in src/home/data.ts), and the rest, such as a person or a health office
export type OutletType = "Hospital" | "Clinic" | "Retail pharmacy" | "Wholesaler" | "Other";
export type Status = "Active" | "Expired" | "Expiring" | "Recalled"; // expiring: within 90 days
/** sum: what the movements shown add up to there; way is what is still on its way to it. */
export type Place = { id: string; name: string; kind: PlaceKind; city: string; lat: number; lng: number; branch?: string; type?: OutletType; sum?: { in: number; out: number; way: number } };
// opening is what a branch already had on the first day of the history, so it has no from and no doc. day is the sent day; a transfer lands on arrived, and one without it is still in transit, unless it was sent so long ago that its receipt was never booked (unbooked). booked is the receipt's own number when the branch typed in another than doc. time is when the document was typed in ("10:42"), only when that was on the day itself
// adjusted is a stock adjustment as it is in Accurate, with its number; an opening without to is a balance below zero. writeoff is an adjustment out whose number or keterangan says the goods were expired, damaged or destroyed: Accurate has no type of its own for it, so the server reads it from there (WRITEOFF). booked is what a branch booked in or out without a movement that explains it (often the other side wrote another batch number); without a sender from is empty, without a receiver to is. got is what the receiver booked in, when that is not qty. stock is what the place had before and after an adjustment, a write-off or a booked one, counted by us from its records. gotAs is the batch number the receiver wrote when it is another one, sentAs the sender's in the receiver's batch: the load joined the two. memo is the document's keterangan in Accurate, of a transfer the sender's
export type Move = { day: string; time?: string; kind: Kind; qty: number; from: string; to: string; doc: string; arrived?: string; booked?: string; unbooked?: boolean; got?: number; memo?: string; stock?: [number, number]; gotAs?: string; sentAs?: string };
/** unit: what its quantities are counted in; null when the branches do not count it in the same one. */
export type Batch = { id: string; name: string; no: string; expiry: string | null; unit: string | null; status: Status };
export type Row = { id: string; m: Move; b: Batch };

export type Start = { first: string; last: string; branches: Place[]; empty: boolean };
export type Held = { b: Batch; qty: number };
/** A day, or one place's day. counts: per kind, before the kinds are filtered. branches: every branch's movements that day, whatever the filters. warn: how many batches a branch holds that need action. */
export type DayView = {
  rows: Row[]; places: Place[]; counts: Record<string, number>; branches: Record<string, number>; warn: { at: string; status: Status; n: number }[];
  place: { batches: number; in: number; out: number; held: Held[] } | null;
};
/** A batch's whole life, oldest first. own: the places it moved between or has stock at. stock: per place, the most first; recorded is what the system holds, qty what the movements add up to, null where it is not known (Jakarta). sourced: a supplier's receipt or stock at the start says how it came in. */
export type BatchView = {
  batch: Batch; rows: Row[]; places: Place[]; own: string[]; stock: { at: string; qty: number | null; recorded: number | null }[];
  onHand: number; transit: number; ways: { from: string; to: string; qty: number }[]; moved: number; openings: number; sourced: boolean;
};
/** A product's batches, in stock first; total counts those that were not sent too. stock: only places that hold some, by name. last: the day it last moved. */
export type ProductView = { name: string; total: number; batches: { b: Batch; qty: number; stock: { at: string; qty: number }[]; last: string | null }[] };
/** A product's id is that of any of its batches. */
export type Found = { products: { id: string; name: string; n: number }[]; batches: Batch[]; places: Place[]; documents: { id: string; doc: string; day: string; b: Batch }[] };
