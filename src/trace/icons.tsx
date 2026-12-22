// The Trace screen's icons: the paths drawn in the design (prototypes/traceability-mockup.html). One source, used as a string by the map (its pins are plain DOM) and as a component by the cards.
import type { Kind, OutletType, Place, Status } from "../library/port/traceabilitySample";

const D = {
  in: '<path d="M12 4v12M7 12l5 5 5-5M5 20h14"/>', swap: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>', out: '<path d="M5 20h14M12 16V4M7 9l5-5 5 5"/>',
  back: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  store: '<path d="M4 10l1-5h14l1 5M4 10v10h16V10M4 10a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M10 20v-5h4v5"/>',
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

// Places are small buildings drawn in flat shapes, standing on 0,0: a warehouse with an office for a branch, and one shape per outlet category. trace.css turns --roof red for recalled or expired stock.
type P3 = [x: number, y: number, z: number];
const flat = (fill: string, ...p: P3[]) => `<polygon points="${p.map(([x, y, z]) => `${((x - y) * 0.866).toFixed(1)},${((x + y) / 2 - z).toFixed(1)}`).join(" ")}" style="fill:${fill};stroke:${fill}" stroke-width=".7" stroke-linejoin="round"/>`;
const left = (c: string, y: number, a: number, b: number, z: number, h: number) => flat(c, [a, y, z], [b, y, z], [b, y, z + h], [a, y, z + h]);
const right = (c: string, x: number, a: number, b: number, z: number, h: number) => flat(c, [x, a, z], [x, b, z], [x, b, z + h], [x, a, z + h]);
const shade = (w: number, d: number) => `<g opacity=".18">${flat("#18181b", [-w - 2, -d + 3, 0], [w + 3, -d + 3, 0], [w + 3, d + 6, 0], [-w - 2, d + 6, 0])}</g>`;
const top = (c: string, x0: number, x1: number, y0: number, y1: number, z: number) => flat(c, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
const box = (x0: number, x1: number, y0: number, y1: number, z: number, h: number, [t, l, r]: string[]) => left(l, y1, x0, x1, z, h) + right(r, x1, y0, y1, z, h) + top(t, x0, x1, y0, y1, z + h);
const cross = (c: string, y: number, x: number, z: number, s: number) => flat(c, ...([[-1, -3], [1, -3], [1, -1], [3, -1], [3, 1], [1, 1], [1, 3], [-1, 3], [-1, 1], [-3, 1], [-3, -1], [-1, -1]] as const).map(([a, b]): P3 => [x + a * s, y, z + b * s]));
const roof = (c: string) => `var(--roof, ${c})`, edge = (c: string) => `var(--roof2, ${c})`;

// a long hall with two loading doors, and a taller office at its right end
const branch = left("#f7ecd9", 14, -23, 6, 0, 13) + top(roof("#3d4c86"), -23, 6, -14, 14, 13) + left(edge("#2b3663"), 14, -23, 6, 10.5, 2.5) + left("#e2893b", 14, -20, -10, 0, 8) + left("#e2893b", 14, -7.5, 2.5, 0, 8)
  + box(6, 22, -14, 14, 0, 27, [roof("#3d4c86"), "#8e9ab4", "#6d7995"]) + [5, 12, 19].map((z) => left("#cfe6fa", 14, 8.5, 19.5, z, 4) + right("#a9cdee", 22, -11, 11, z, 4)).join("");
const hospital = box(-12, 12, -11, 11, 0, 30, [roof("#dfe6ef"), "#fff", "#d3dbe6"]) + left(edge("#2f6fd0"), 11, -12, 12, 27, 3) + right(edge("#2f6fd0"), 12, -11, 11, 27, 3)
  + [5, 12, 19].map((z) => right("#7fb4e6", 12, -8, 8, z, 3.8)).join("") + cross("#2f6fd0", 11, 0, 17, 2.5) + left("#e2a13b", 11, -3.5, 3.5, 0, 6.5);
const clinic = box(-14, 14, -11, 11, 0, 11, ["#fbf0da", "#fbf0da", "#ddcdb0"]) + box(-15.5, 15.5, -12.5, 12.5, 11, 2.6, [roof("#33aca3"), edge("#0d6f6a"), edge("#0d6f6a")])
  + cross("#0d6f6a", 11, -7, 5.8, 1.35) + left("#a8683a", 11, 2, 9, 0, 8) + right("#7fb4e6", 14, -7, 7, 4, 4);
const pharmacy = box(-11, 11, -10, 10, 0, 17, [roof("#8a8fa8"), "#fdf1e2", "#dfccb5"]) + left("#8cc3ec", 10, -8.5, 2, 1.5, 7) + left("#7a5236", 10, 4, 8.5, 0, 8.5) + right("#74abd8", 11, -6, 6, 5, 5)
  + [-12, -8, -4, 0, 4, 8].map((x, i) => flat(i % 2 ? "#fff" : "#c23f8a", [x, 10, 14.5], [x + 4, 10, 14.5], [x + 4, 16, 10.5], [x, 16, 10.5])).join("") + flat("#c23f8a", [12, 10, 14.5], [12, 16, 10.5], [12, 10, 10.5]);
// a taped cardboard box in front of the wall
const crate = (x: number, z: number) => box(x, x + 7, 16, 23, z, 6.5, ["#e8c994", "#d3a865", "#b98a4b"]) + top("#f8ead0", x + 2.8, x + 4.2, 16, 23, z + 6.5) + left("#f8ead0", 23, x + 2.8, x + 4.2, z + 3.5, 3);
const wholesaler = box(-22, 22, -13, 13, 0, 13, [roof("#b57b42"), "#eddcbd", "#cdb68f"]) + left(edge("#784c25"), 13, -22, 22, 11, 2) + right(edge("#784c25"), 22, -13, 13, 11, 2)
  + [-14, -2, 10].map((x) => box(x - 3, x + 3, -6, 3, 13, 2.4, ["#d5dae2", "#aab3c0", "#8b95a4"])).join("") + [-19, -8].map((x) => left("#5f7594", 13, x, x + 9, 0, 8.5)).join("")
  + crate(4.5, 0) + crate(12.5, 0) + crate(8.5, 6.5); // back to front, or a box covers the one before it

// the dark outline is the same drawing behind itself, in one color and slightly thicker; it keeps light walls readable on the streets
const outlined = (ground: string, art: string) => ground + art.replace(/style="[^"]*" stroke-width="\.7"/g, 'fill="#23273a" stroke="#23273a" stroke-width="3.4"') + art;
// art, then how far it reaches from its spot: to each side, up and down
const ART: Record<"Branch" | OutletType, [string, number, number, number]> = {
  Branch: [outlined(shade(23, 14), branch), 34, 39, 24], Hospital: [outlined(shade(12, 11), hospital), 22, 44, 14], Clinic: [outlined(shade(14, 11), clinic), 26, 30, 15],
  "Retail pharmacy": [outlined(shade(11, 10), pharmacy), 26, 30, 13], Wholesaler: [outlined(shade(22, 13), wholesaler), 32, 33, 23],
};
export type Shape = keyof typeof ART;
export const SHAPES = Object.keys(ART) as Shape[];
export const shapeOf = (p: Place): Shape => (p.kind === "outlet" ? p.type ?? "Hospital" : "Branch");
export const building = (k: Shape) => { const [art, w, u, d] = ART[k]; return `<svg class="t-bld" viewBox="${-w} ${-u} ${2 * w} ${u + d}" aria-hidden="true">${art}</svg>`; };
export const Building = ({ of }: { of: Shape }) => <span className="t-bld-s" dangerouslySetInnerHTML={{ __html: building(of) }} />;
// size on the map in px; outlets are drawn smaller, so a branch leads
export const reach = (k: Shape) => ART[k].slice(1).map((v) => Math.round((v as number) * (k === "Branch" ? 0.87 : 0.75)));

export const svg = (name: IconName, size = 16, w = 1.75) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${D[name]}</svg>`;
export function Ic({ n, s = 16, w = 1.75 }: { n: IconName; s?: number; w?: number }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: D[n] }} />;
}
