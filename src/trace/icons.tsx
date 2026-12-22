// The Trace screen's icons: the paths drawn in the design (prototypes/traceability-mockup.html). One source, used as a string by the map (its pins are plain DOM) and as a component by the cards.
import type { Kind, OutletType, Place, Status } from "../library/port/traceabilitySample";
import { building, buildingReach } from "./buildings";

const D = {
  in: '<path d="M12 4v12M7 12l5 5 5-5M5 20h14"/>', swap: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>', out: '<path d="M5 20h14M12 16V4M7 9l5-5 5 5"/>',
  back: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  store: '<path d="M4 10l1-5h14l1 5M4 10v10h16V10M4 10a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M10 20v-5h4v5"/>',
  branch: '<path d="M3 21V8l9-5 9 5v13M7 21V11h10v10M7 14.5h10M7 18h10"/>', hospital: '<path d="M5 21V4h14v17M3 21h18M12 7v6M9 10h6M10 21v-4h4v4"/>', clinic: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  pill: '<path d="M10.5 20.5l10-10a4.95 4.95 0 0 0-7-7l-10 10a4.95 4.95 0 0 0 7 7zM8.5 8.5l7 7"/>', truck: '<path d="M4 17H2V5h12v12H9M14 9h4l4 4v4h-2M15 17h-1"/><circle cx="6.5" cy="17" r="2.5"/><circle cx="17.5" cy="17" r="2.5"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', alert: '<path d="M12 4 3 20h18L12 4zM12 10v4M12 17v.01"/>',
  left: '<path d="M15 6l-6 6 6 6"/>', right: '<path d="M9 6l6 6-6 6"/>', down: '<path d="M6 9l6 6 6-6"/>',
  search: '<path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"/>', none: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5" transform="translate(0 -1.5)"/>', cal: '<path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 2v4M8 2v4M3 10h18"/>',
  filter: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>', box: '<path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5"/>', doc: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
};
export type IconName = keyof typeof D;
export const KIND_ICON: Record<Kind, IconName> = { received: "in", transferred: "swap", delivered: "out", returned: "back", disposed: "bin" };
export const STATUS_ICON: Record<Status, IconName> = { Active: "ok", Expired: "clock", Recalled: "alert" };

// Places are icon tiles on the map, one icon per kind of place
export type Shape = "Branch" | OutletType;
export const SHAPE_ICON: Record<Shape, IconName> = { Branch: "branch", Hospital: "hospital", Clinic: "clinic", "Retail pharmacy": "pill", Wholesaler: "truck" };
export const SHAPES = Object.keys(SHAPE_ICON) as Shape[];
export const shapeOf = (p: Place): Shape => (p.kind === "outlet" ? p.type ?? "Hospital" : "Branch");
export const LOOKS = { illustrated: "Buildings", standard: "Icons", mono: "Black and white" }; // the person's choice: small buildings with moving routes (the default), icon tiles and still routes, or the same on a grey map
export type Look = keyof typeof LOOKS;
// how far a marker reaches from its spot in px (to each side, up, down); outlets are smaller, so a branch leads
export const reach = (k: Shape, look: Look) => { if (look === "illustrated") return buildingReach(k); const r = k === "Branch" ? 18 : 15; return [r, r, r]; };
export const marker = (k: Shape, look: Look) => (look === "illustrated" ? building(k) : svg(SHAPE_ICON[k], 18));
export const PlaceIcon = ({ of, look, s }: { of: Shape; look: Look; s?: number }) => (look === "illustrated" ? <span className="t-bld-s" dangerouslySetInnerHTML={{ __html: building(of) }} /> : <Ic n={SHAPE_ICON[of]} s={s} />);

export const svg = (name: IconName, size = 16, w = 1.75) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${D[name]}</svg>`;
export function Ic({ n, s = 16, w = 1.75 }: { n: IconName; s?: number; w?: number }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: D[n] }} />;
}
