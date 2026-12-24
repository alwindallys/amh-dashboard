// What the server sends to Trace: each answer is one small query (server/trace.ts), ready to show
export type Kind = "opening" | "received" | "transferred" | "delivered" | "returned";
export type PlaceKind = "principal" | "branch" | "warehouse" | "outlet" | "unmapped"; // unmapped: a customer without a known position, in the lists but not on the map
// the same four categories as the Workspace (TYPES in src/home/data.ts), and the rest, such as a person or a health office
export type OutletType = "Hospital" | "Clinic" | "Retail pharmacy" | "Wholesaler" | "Other";
export type Status = "Active" | "Expired" | "Expiring" | "Recalled"; // expiring: within 90 days
/** sum: what the movements shown add up to there; way is what is still on its way to it. */
export type Place = { id: string; name: string; kind: PlaceKind; city: string; lat: number; lng: number; branch?: string; type?: OutletType; sum?: { in: number; out: number; way: number } };
// opening is what a branch already had on the first day of the history, so it has no from and no doc. day is the sent day; a transfer lands on arrived, and one without it is still in transit, unless it was sent so long ago that its receipt was never booked (unbooked). booked is the receipt's own number when the branch typed in another than doc. time is when the document was typed in ("10:42"), only when that was on the day itself
export type Move = { day: string; time?: string; kind: Kind; qty: number; from: string; to: string; doc: string; arrived?: string; booked?: string; unbooked?: boolean };
export type Batch = { id: string; name: string; no: string; expiry: string | null; status: Status };
export type Row = { id: string; m: Move; b: Batch };

export type Start = { first: string; last: string; branches: Place[]; empty: boolean };
export type Held = { b: Batch; qty: number };
/** A day, or one place's day. counts: per kind, before the kinds are filtered. branches: every branch's movements that day, whatever the filters. warn: how many batches a branch holds that need action. */
export type DayView = {
  rows: Row[]; places: Place[]; counts: Record<string, number>; branches: Record<string, number>; warn: { at: string; status: Status; n: number }[];
  place: { batches: number; in: number; out: number; held: Held[] } | null;
};
/** A batch's whole life, oldest first. own: the places it moved between or has stock at. stock: per place, the most first; recorded is what the system holds, qty what the movements add up to, null where it is not known (Jakarta). */
export type BatchView = {
  batch: Batch; rows: Row[]; places: Place[]; own: string[]; stock: { at: string; qty: number | null; recorded: number | null }[];
  onHand: number; transit: number; ways: { from: string; to: string; qty: number }[]; moved: number; openings: number;
};
export type Found = { batches: Batch[]; places: Place[]; documents: { id: string; doc: string; day: string; b: Batch }[] };
