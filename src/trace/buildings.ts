// Places as small buildings drawn in flat shapes, standing on 0,0: a warehouse with an office for a branch, and one shape per outlet category. trace.css turns --roof red for recalled stock.
import type { Shape } from "./icons";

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

// a plain house for a customer of no category
const other = box(-11, 11, -10, 10, 0, 15, [roof("#9aa1ad"), "#f4f4f5", "#d4d7dd"]) + left("#7d8592", 10, -3, 3, 0, 8) + right("#a9b4c4", 11, -6, 6, 5, 5);

// a hall under a saw-tooth roof with a tall chimney: where goods come from
const tooth = (x: number) => left("#eee6d8", 12, x, x + 13, 0, 12) + flat("#eee6d8", [x, 12, 12], [x + 13, 12, 12], [x + 13, 12, 20]) + right("#a9cdee", x + 13, -12, 12, 12, 8) + flat("#6b8a9a", [x, -12, 12], [x, 12, 12], [x + 13, 12, 20], [x + 13, -12, 20]);
const factory = box(-18, -12, -11, -5, 0, 40, ["#5b3a30", "#c9775a", "#a65a41"]) + left("#fff", -5, -18, -12, 33, 3) + right("#e6dcd6", -12, -11, -5, 33, 3)
  + [-20, -7, 6].map(tooth).join("") + right("#cdbfa8", 19, -12, 12, 0, 12) + [-17, -5].map((x) => left("#8cc3ec", 12, x, x + 7, 4, 4)).join("") + left("#7a5236", 12, 8, 16, 0, 8.5);
// a small furnace house with a fire behind its door: where goods end
const furnace = box(-9, -3, -8, -2, 0, 36, ["#3f434c", "#9aa1ad", "#7d8592"]) + left("#dc2626", -2, -9, -3, 29, 3) + right("#b01e1e", -3, -8, -2, 29, 3)
  + box(-13, 13, -10, 10, 0, 14, ["#c93a3a", "#e4e4e7", "#c3c6cd"]) + left("#8f2020", 10, -13, 13, 12, 2) + right("#7a1a1a", 13, -10, 10, 12, 2) + left("#3f434c", 10, -5, 5, 0, 9) + left("#f59e0b", 10, -3.2, 3.2, 0, 5.5);

// the dark outline is the same drawing behind itself, in one color and slightly thicker; it keeps light walls readable on the streets
const outlined = (ground: string, art: string) => ground + art.replace(/style="[^"]*" stroke-width="\.7"/g, 'fill="#23273a" stroke="#23273a" stroke-width="3.4"') + art;
// art, then how far it reaches from its spot: to each side, up and down
const ART: Record<Shape, [string, number, number, number]> = {
  Branch: [outlined(shade(23, 14), branch), 34, 39, 24], Hospital: [outlined(shade(12, 11), hospital), 22, 44, 14], Clinic: [outlined(shade(14, 11), clinic), 26, 30, 15],
  "Retail pharmacy": [outlined(shade(11, 10), pharmacy), 26, 30, 13], Wholesaler: [outlined(shade(22, 13), wholesaler), 32, 33, 23],
  Other: [outlined(shade(11, 10), other), 24, 28, 13], Supplier: [outlined(shade(20, 12), factory), 32, 43, 20], "Write-off site": [outlined(shade(13, 10), furnace), 25, 38, 15],
};
export const building = (k: Shape) => { const [art, w, u, d] = ART[k]; return `<svg class="t-bld" viewBox="${-w} ${-u} ${2 * w} ${u + d}" aria-hidden="true">${art}</svg>`; };
// how far a building reaches from its spot on the map in px (to each side, up, down); outlets are drawn smaller, so a branch leads
export const reach = (k: Shape) => ART[k].slice(1).map((v) => Math.round((v as number) * (k === "Branch" ? 0.87 : 0.75)));
