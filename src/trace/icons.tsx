// The Trace screen's icons: the paths drawn in the design (prototypes/traceability-mockup.html). One source, used as a string by the map (its pins are plain DOM) and as a component by the cards.
import type { Kind, OutletType, Place, Status } from "./types";
import { building } from "./buildings";

const D = {
  in: '<path d="M12 4v12M7 12l5 5 5-5M5 20h14"/>', swap: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>', out: '<path d="M5 20h14M12 16V4M7 9l5-5 5 5"/>',
  back: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  store: '<path d="M4 10l1-5h14l1 5M4 10v10h16V10M4 10a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M10 20v-5h4v5"/>',
  branch: '<path d="M3 21V8l9-5 9 5v13M7 21V11h10v10M7 14.5h10M7 18h10"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', alert: '<path d="M12 4 3 20h18L12 4zM12 10v4M12 17v.01"/>',
  left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', up: '<path d="M6 15l6-6 6 6"/>',
  search: '<path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"/>', none: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', stock: '<path d="M8 4h8v6H8zM4 14h6v6H4zM14 14h6v6h-6z"/>', half: '<path d="M4 8h16M16 4l4 4-4 4M4 20h2M10 20h4M18 20h2"/>', adjust: '<path d="M7 20h10M6 6l6-1 6 1M12 3v17M9 12 6 6l-3 6a3 3 0 0 0 6 0M21 12l-3-6-3 6a3 3 0 0 0 6 0"/>',
  fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  fold: '<path d="m7 20 5-5 5 5M7 4l5 5 5-5"/>', unfold: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5" transform="translate(0 -1.5)"/>', cal: '<path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 2v4M8 2v4M3 10h18"/>',
  filter: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>', box: '<path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5"/>', doc: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
};
export type IconName = keyof typeof D;
export const KIND_ICON: Record<Kind, IconName> = { opening: "stock", received: "in", transferred: "swap", delivered: "out", returned: "back", adjusted: "adjust", writeoff: "bin", booked: "half" };
export const STATUS_ICON: Record<Status, IconName> = { Active: "ok", Expired: "clock", Expiring: "clock", Recalled: "alert" };

// Places are small buildings on the map, one per kind of place
export type Shape = "Branch" | OutletType | "Supplier" | "Write-off site";
export const SHAPES: Shape[] = ["Branch", "Hospital", "Clinic", "Retail pharmacy", "Wholesaler", "Other", "Supplier", "Write-off site"];
export const shapeOf = (p: Place): Shape => (p.kind === "outlet" ? p.type ?? "Other" : p.kind === "principal" ? "Supplier" : "Branch");
export const PlaceIcon = ({ of }: { of: Shape }) => <span className="t-bld-s" dangerouslySetInnerHTML={{ __html: building(of) }} />;

// Sharp on a 100% screen: half a pixel of shift puts a thin line on one row of pixels instead of across two. Use 12 or 16; at 14 the lines miss the pixels
const box = (size: number) => `${-12 / size} ${-12 / size} 24 24`;
export const svg = (name: IconName, size = 16, w = 2) => `<svg width="${size}" height="${size}" viewBox="${box(size)}" overflow="visible" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${D[name]}</svg>`;
export function Ic({ n, s = 16, w = 2 }: { n: IconName; s?: number; w?: number }) {
  return <svg width={s} height={s} viewBox={box(s)} overflow="visible" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: D[n] }} />;
}
