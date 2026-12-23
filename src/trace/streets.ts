// The map under the places at every zoom: OpenFreeMap's data drawn by MapLibre in Trace's own quiet style, so the markers and routes lead.
// A plain drawing of the land in the same colours shows while it loads, and where it cannot (offline, no WebGL, or amh's security rules do not allow the server).
import type { FilterSpecification, LayerSpecification, Map as StreetMap, StyleSpecification } from "maplibre-gl";
import worker from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

export const MW = 1600, MH = 780; // the sheet, in its own units
const W0 = 91, N0 = 10.5, PX = MW / 52, PY = MH / 23.8; // the sheet: its west and north edge, and units per degree

/** Where the street map must look to lie exactly under the sheet. The sheet is a little taller than a street map is, which sy makes up for. */
export function under(o: number[], k: number, w: number, h: number) {
  const lat = N0 - (h / 2 - o[1]) / k / PY;
  return { center: [W0 + (w / 2 - o[0]) / k / PX, lat] as [number, number], zoom: Math.log2(360 * PX * k / 512), sy: PY / PX * Math.cos(lat * Math.PI / 180) };
}

const src = (layer: string) => ({ source: "o", "source-layer": layer }) as const;
const grow = (...stops: number[]) => ["interpolate", ["exponential", 1.2], ["zoom"], ...stops] as unknown as number;
const road = (id: string, classes: string[], color: string, width: number): LayerSpecification => ({
  id, type: "line", ...src("transportation"), filter: ["all", ["in", ["get", "class"], ["literal", classes]], ["!=", ["get", "ramp"], 1]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": width },
});
const name = (cls: string, minzoom: number, size: number): LayerSpecification => ({
  id: cls, type: "symbol", ...src("place"), minzoom, filter: ["==", ["get", "class"], cls], layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-max-width": 8, "text-size": size }, paint: { "text-color": "#6b6b70", "text-halo-color": "#fff", "text-halo-width": 1.2 },
});
export const COLOUR = { water: "#a9d5ea", land: "#f5f5f3", green: "#cfe8cf", main: "#fbe3a1", mainEdge: "#e9c46a" };
const STREET = ["secondary", "tertiary"], MAIN = ["trunk", "motorway"];
const { water: WATER, land: LAND, main, mainEdge } = COLOUR, GREEN = { "fill-color": COLOUR.green, "fill-opacity": 0.8 };
const far = (marked: string[]) => ["all", ["==", ["get", "class"], "city"], ["<=", ["get", "rank"], 6], ["!", ["in", ["get", "name"], ["literal", marked]]]] as FilterSpecification;
const styleOf = (marked: string[]): StyleSpecification => ({
  version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources: { o: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  layers: [
    { id: "land", type: "background", paint: { "background-color": LAND } },
    { id: "grass", type: "fill", ...src("landcover"), filter: ["==", ["get", "class"], "grass"], paint: GREEN },
    { id: "wood", type: "fill", ...src("landcover"), filter: ["==", ["get", "class"], "wood"], paint: { ...GREEN, "fill-opacity": 0.4 } },
    { id: "park", type: "fill", ...src("park"), filter: ["==", ["get", "class"], "public_park"], paint: GREEN },
    { id: "forest", type: "fill", ...src("park"), maxzoom: 9, filter: ["!=", ["get", "class"], "marine"], paint: { ...GREEN, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 9, 0] } }, // zoomed out the data has no woods, only protected land; it fades as the woods come in
    { id: "river", type: "line", ...src("waterway"), minzoom: 5.5, filter: ["==", ["get", "class"], "river"], paint: { "line-color": WATER, "line-width": grow(10, 0.8, 20, 6) } },
    { id: "water", type: "fill", ...src("water"), paint: { "fill-color": WATER } },
    // every road's edge first, then the roads, so crossings join up
    road("street-edge", STREET, "#dcdcd8", grow(8, 1.5, 20, 17)), road("primary-edge", ["primary"], "#dcdcd8", grow(7, 0, 8, 0.6, 9, 1.5, 20, 22)), road("main-edge", MAIN, mainEdge, grow(3, 1.2, 7, 1.5, 20, 22)),
    road("street", STREET, "#fff", grow(6.5, 0, 8, 0.5, 20, 13)), road("primary", ["primary"], "#fff", grow(8.5, 0, 9, 0.5, 20, 18)), road("main", MAIN, main, grow(3, 0.5, 7, 0.5, 20, 18)),
    name("village", 9, 12), name("town", 7, 13), name("city", 5.5, grow(5.5, 12, 9, 17)), // the last one gets its place first
    { ...name("city", 3, 11), id: "city-far", maxzoom: 5.5, filter: far(marked) } as LayerSpecification, // the country view: large cities only, and none that have a marker on them, so the markers lead
  ],
});

export class Streets {
  private el = document.createElement("div");
  private box = document.createElement("div");
  private credit = document.createElement("span");
  private map: StreetMap | null = null;
  private at: ReturnType<typeof under> | null = null;
  private state: "idle" | "loading" | "ready" | "gone" = "idle";

  private marked: string[] = [];

  constructor(before: Element) {
    this.el.className = "t-streets"; this.credit.className = "t-credit"; this.credit.hidden = true; this.el.append(this.box);
    this.credit.innerHTML = [["https://openfreemap.org", "OpenFreeMap"], ["https://www.openmaptiles.org", "© OpenMapTiles"], ["https://www.openstreetmap.org/copyright", "Data from OpenStreetMap"]].map(([u, t]) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join(" ");
    before.before(this.el, this.credit);
  }
  dispose() { this.state = "gone"; this.map?.remove(); this.el.remove(); this.credit.remove(); }

  /** The cities with a marker on them, whose names the country view leaves out. */
  mark(cities: string[]) {
    const next = [...new Set(cities)].sort(); if (next.join() === this.marked.join()) return;
    this.marked = next; if (this.state === "ready") this.map!.setFilter("city-far", far(next));
  }
  /** o: where the sheet's origin is on screen; k: pixels per sheet unit. */
  update(o: number[], k: number, w: number, h: number) {
    this.at = under(o, k, w, h);
    if (this.map) this.place(); else if (this.state === "idle") void this.start();
  }
  private place() { const { center, zoom, sy } = this.at!; this.box.style.transform = `scaleY(${sy})`; this.map!.jumpTo({ center, zoom }).redraw(); } // drawn at once, or the streets would trail the markers by a frame
  /** The library is large, so it loads after the page is up. */
  private async start() {
    this.state = "loading";
    try {
      const m = await import("maplibre-gl"); if (this.isGone()) return;
      m.setWorkerUrl(new URL(worker, import.meta.url).href); // in full: inside amh this app comes from another address
      this.map = new m.Map({ container: this.box, style: styleOf(this.marked), center: this.at!.center, zoom: this.at!.zoom, interactive: false, attributionControl: false });
      this.map.once("styledata", () => { const s = this.map?.getSource("o"); if (s) s.roundZoom = true; }); // the nearest level of detail, not the one below: the opening view sits just under the level that has the highways
      let got = false; // the map calls itself finished even when nothing could be fetched, which would hide the drawing behind an empty sheet
      this.map.on("sourcedata", (e) => { got ||= !!e.tile; }); this.map.on("idle", () => { if (got && this.state === "loading") { this.state = "ready"; this.map!.setFilter("city-far", far(this.marked)); this.el.classList.add("on"); this.credit.hidden = false; } });
      this.place();
    } catch { /* the drawing stays */ }
  }
  private isGone() { return this.state === "gone"; }
}
