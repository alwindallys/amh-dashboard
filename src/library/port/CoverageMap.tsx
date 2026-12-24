// Port of amhinsight outlet/OutletCoverageMap.tsx: same Leaflet marker view and ECharts SVG territory view.
// Dropped: route planner, customer list, year range, exports and the 17 MB regency geojson. Outlets come in as props.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet.markercluster";
import { LinesChart } from "echarts/charts";
import { GeoComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { ChartCard } from "./kit";

echarts.use([GeoComponent, LinesChart, CanvasRenderer]);

export type MapStatus = "Active" | "Inactive" | "Closed" | "Prospect";
export type MapBranch = { branchId: string; branchName: string; revenue: number };
export type MapPoint = {
  code: string; customerId: string | null; name: string; customerName: string | null; status: MapStatus;
  lat: number; lng: number; province: string; city: string; address: string; hospitalClass: string; hospitalType: string;
  bedCount: number | null; revenue: number; revenueYear: number; lastActive: string | null; branches: MapBranch[];
};
export type BranchLocation = { branchId: string; branchName: string; name: string; address: string; city: string; province: string; lat: number; lng: number };

const STATUS_ORDER: MapStatus[] = ["Active", "Inactive", "Closed", "Prospect"];
const COLORS: Record<MapStatus, string> = { Active: "#0891b2", Inactive: "#f43f5e", Closed: "#64748b", Prospect: "#f59e0b" };
const STATUS_DEFINITIONS: Record<MapStatus, string> = {
  Active: "Ordered within the selected years", Inactive: "No orders in the selected years", Closed: "Outlet has closed", Prospect: "Not yet a customer",
};
const BRANCH_TERRITORY_COLORS = ["#9470cd", "#6fc995", "#398ad6", "#be7100", "#009f99", "#c35f92", "#cd605a", "#0098c0"];
const BRANCH_COLOR_OVERRIDES: Record<string, string> = {
  surabaya: "#9470cd", malang: "#6fc995", kediri: "#398ad6", aceh: "#37bea5", makassar: "#0098c0", medan: "#be4c37", tangerang: "#a637be",
  semarang: "#b7be37", palembang: "#3740be", banjarmasin: "#3cbe37", bali: "#be7100", mataram: "#be375e", balikpapan: "#be3799", pekanbaru: "#79be37",
};
const INDONESIA_BOUNDS = L.latLngBounds([-13.5, 92], [8.5, 144]);
const TERRITORY_SVG_MAP_NAME = "outlet-territories-svg";
const TERRITORY_SVG_BOUNDS = { minLng: 94.971911, maxLat: 6.076792, scale: 1400 / (141.020042 - 94.971911) };
const NEIGHBOR_PROVINCE_LABEL_TOUCH_RADIUS = 12;
const POPUP_TOP_CLEARANCE = 56;
const BRANCH_BUILDING_ICON_PATH = '<path d="M10 12h4"/><path d="M10 8h4"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"/><path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/>';
const branchBuildingIconSvg = (stroke: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${BRANCH_BUILDING_ICON_PATH}</svg>`;
const BRANCH_INDICATOR_ICON = `image://data:image/svg+xml,${encodeURIComponent(branchBuildingIconSvg("#fff"))}`;
const BRANCH_INDICATOR_ICON_SELECTED = `image://data:image/svg+xml,${encodeURIComponent(branchBuildingIconSvg("#475569"))}`;
const BRANCH_OFFICE_ICON_COLOR = "#0891b2";
const branchOfficeMarkerSvg = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30"><rect x="1" y="1" width="28" height="28" rx="8" fill="${fill}" stroke="#fff" stroke-width="1.5"/><svg x="6" y="6" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${BRANCH_BUILDING_ICON_PATH}</svg></svg>`;
const BRANCH_OFFICE_ICON = `image://data:image/svg+xml,${encodeURIComponent(branchOfficeMarkerSvg(BRANCH_OFFICE_ICON_COLOR))}`;

type OutletMarker = L.Marker & { outletStatus: MapStatus; outletCode: string; outletLatLng: L.LatLng };
type ProvinceBoundary = { provinceKeys: string[]; coords: number[][] };
type ProvinceLabel = { key: string; label: string; value: number[] };
type TerritoryLabel = { key: string; value: number[] };
let territorySvgPromise: Promise<string[]> | null = null;
let provinceBoundaryPromise: Promise<ProvinceBoundary[]> | null = null;
let provinceLabelPromise: Promise<ProvinceLabel[]> | null = null;
let territoryLabelPromise: Promise<TerritoryLabel[]> | null = null;

const isLeafletMapAlive = (map: L.Map | null | undefined): map is L.Map =>
  Boolean(map && (map as L.Map & { _loaded?: boolean; _mapPane?: unknown })._loaded && (map as L.Map & { _mapPane?: unknown })._mapPane);

function normalizeRegionName(value: string | null | undefined) {
  return (value ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/^kab\.?\s+/i, "kabupaten ").replace(/^city\s+/i, "kota ")
    .replace(/[^a-z0-9]+/gi, " ").replace(/\b(?:adm|administrasi)\b/gi, "").replace(/\s+/g, " ").trim().toLowerCase();
}
function normalizeAdministrativeAreaName(value: string | null | undefined) {
  const normalized = normalizeRegionName(value);
  if (!normalized || /^(?:kota|kabupaten)\b/.test(normalized)) return normalized;
  return `kabupaten ${normalized}`;
}
function displayAdministrativeAreaName(value: string | null | undefined) {
  const label = (value ?? "").trim();
  if (!label || /^(?:kota\b|kabupaten\b|kab\.)/i.test(label)) return label;
  return `Kabupaten ${label}`;
}
const outletRegionKey = (point: Pick<MapPoint, "city" | "province">) => `${normalizeRegionName(point.province)}|${normalizeAdministrativeAreaName(point.city)}`;

// Hand-confirmed province to branch assignments used by the boundaries mode
const PROVINCE_DEFAULT_BRANCH: Record<string, string> = {
  "Jawa Timur": "Kediri", "Jawa Tengah": "Semarang", "DKI Jakarta": "Tangerang", "Bali": "Bali", "Nusa Tenggara Barat": "Mataram", "Nusa Tenggara Timur": "Mataram",
  "Aceh": "Aceh", "Sumatera Utara": "Medan", "Riau": "Pekanbaru", "Kepulauan Riau": "Pekanbaru", "Sumatera Barat": "Pekanbaru", "Jambi": "Palembang",
  "Bengkulu": "Palembang", "Kepulauan Bangka Belitung": "Palembang", "Sumatera Selatan": "Palembang", "Lampung": "Palembang", "Kalimantan Timur": "Balikpapan",
  "Kalimantan Utara": "Balikpapan", "Kalimantan Barat": "Banjarmasin", "Kalimantan Tengah": "Banjarmasin", "Kalimantan Selatan": "Banjarmasin",
  "Sulawesi Tengah": "Makassar", "Sulawesi Selatan": "Makassar", "Sulawesi Utara": "Makassar", "Sulawesi Tenggara": "Makassar", "Sulawesi Barat": "Makassar",
  "Gorontalo": "Makassar", "Maluku": "Makassar", "Maluku Utara": "Makassar",
};
const REGENCY_BRANCH_OVERRIDES: Array<{ province: string; city: string; branch: string }> = [
  ...["Kabupaten Sumenep", "Kabupaten Pamekasan", "Kabupaten Sampang", "Kabupaten Bangkalan", "Kabupaten Gresik", "Kabupaten Lamongan", "Kabupaten Tuban", "Kabupaten Bojonegoro", "Kabupaten Sidoarjo", "Kota Surabaya", "Kabupaten Pasuruan", "Kota Pasuruan"]
    .map((city) => ({ province: "Jawa Timur", city, branch: "Surabaya" })),
  ...["Kota Batu", "Kabupaten Malang", "Kota Malang", "Kabupaten Probolinggo", "Kota Probolinggo", "Kabupaten Lumajang", "Kabupaten Situbondo", "Kabupaten Bondowoso", "Kabupaten Jember", "Kabupaten Banyuwangi"]
    .map((city) => ({ province: "Jawa Timur", city, branch: "Malang" })),
  ...["Kabupaten Wonogiri", "Kabupaten Sukoharjo", "Kabupaten Sragen", "Kota Surakarta", "Kabupaten Klaten", "Kabupaten Banjarnegara", "Kabupaten Banyumas", "Kabupaten Boyolali", "Kabupaten Grobogan", "Kabupaten Karanganyar", "Kabupaten Kebumen", "Kabupaten Purbalingga", "Kabupaten Purworejo", "Kabupaten Temanggung", "Kabupaten Wonosobo", "Kabupaten Cilacap"]
    .map((city) => ({ province: "Jawa Tengah", city, branch: "Kediri" })),
  ...["Kabupaten Tangerang", "Kota Tangerang", "Kota Tangerang Selatan"].map((city) => ({ province: "Banten", city, branch: "Tangerang" })),
  ...["Kota Depok", "Kota Bekasi", "Kabupaten Bekasi"].map((city) => ({ province: "Jawa Barat", city, branch: "Tangerang" })),
];
const PROVINCE_DEFAULT_BRANCH_BY_KEY = new Map(Object.entries(PROVINCE_DEFAULT_BRANCH).map(([province, branch]) => [normalizeRegionName(province), branch]));
const REGENCY_BRANCH_OVERRIDE_BY_KEY = new Map(REGENCY_BRANCH_OVERRIDES.map(({ province, city, branch }) => [outletRegionKey({ province, city }), branch]));
const hardcodedBranchForRegionKey = (key: string) => REGENCY_BRANCH_OVERRIDE_BY_KEY.get(key) ?? PROVINCE_DEFAULT_BRANCH_BY_KEY.get(key.split("|")[0]);
const hardcodedTerritoryColor = (branch: string) => BRANCH_COLOR_OVERRIDES[normalizeRegionName(branch)] ?? "#94a3b8";

function weightedTerritoryColor(color: string, count: number, minimum: number, maximum: number) {
  const ratio = maximum === minimum ? 1 : (count - minimum) / (maximum - minimum);
  const strength = 0.4 + 0.6 * Math.sqrt(Math.max(0, Math.min(1, ratio)));
  const channels = [1, 3, 5].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16));
  const weighted = channels.map((channel) => Math.round(255 + (channel - 255) * strength));
  return `rgb(${weighted[0]}, ${weighted[1]}, ${weighted[2]})`;
}

function formatRevenue(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", notation: "compact", maximumFractionDigits: 1 })
    .format(value).replace(",", ".").replace(/\srb$/, " thousand").replace(/\sjt$/, " million").replace(/\sM$/, " billion").replace(/\sT$/, " trillion");
}
function outletTypeLabel(value: string) {
  const label = value.replace(/^class\s+/i, "");
  return /^(?:A|B|C|D(?:\s+PRATAMA)?|NON\s+KELAS)$/i.test(label) ? `Hospital (${label})` : label;
}

// Route planner stand-in: the real one asks a routing service for roads and tolls. Here the roads are gentle arcs between the two stops.
export type RoutePoint = { code: string; label: string; lat: number; lng: number };
export type RouteAlt = { index: number; coords: L.LatLngTuple[]; durationSeconds: number; distanceMeters: number };
type TravelMode = "car" | "motorcycle";
const ROUTE_BUFFER_KM_OPTIONS = [1, 2, 5];
const km = (a: L.LatLngTuple, b: L.LatLngTuple) => L.latLng(a).distanceTo(L.latLng(b)) / 1000;

function buildRouteAlternatives(origin: RoutePoint, destination: RoutePoint, mode: TravelMode): RouteAlt[] {
  const a: L.LatLngTuple = [origin.lat, origin.lng], b: L.LatLngTuple = [destination.lat, destination.lng];
  const speed = mode === "car" ? 38 : 32;
  return [0.05, -0.1, 0.16].map((bend, index) => {
    const coords: L.LatLngTuple[] = Array.from({ length: 25 }, (_, step) => {
      const t = step / 24, swing = Math.sin(Math.PI * t) * bend;
      return [a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) * swing, a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) * swing];
    });
    const distance = coords.slice(1).reduce((total, point, i) => total + km(coords[i], point), 0);
    return { index, coords, distanceMeters: Math.round(distance * 1000), durationSeconds: Math.round((distance / (speed * (1 - index * 0.08))) * 3600) };
  });
}
function distanceToRouteKm(point: MapPoint, coords: L.LatLngTuple[]) {
  // Flat-earth projection around the point; fine at corridor scale
  const scale = Math.cos((point.lat * Math.PI) / 180), project = ([lat, lng]: L.LatLngTuple) => [(lng - point.lng) * scale * 111.32, (lat - point.lat) * 110.57];
  let best = Infinity;
  for (let i = 1; i < coords.length; i++) {
    const [x1, y1] = project(coords[i - 1]), [x2, y2] = project(coords[i]), dx = x2 - x1, dy = y2 - y1, len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / len));
    best = Math.min(best, Math.hypot(x1 + dx * t, y1 + dy * t));
  }
  return best;
}
const formatRouteDuration = (seconds: number) => { const minutes = Math.max(1, Math.round(seconds / 60)); return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`; };
const formatRouteDistance = (meters: number) => (meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`);
const routeSummaryNode = (lines: string[]) => {
  const node = document.createElement("div");
  lines.forEach((line, index) => { const part = document.createElement(index === 0 ? "strong" : "span"); part.textContent = line; node.appendChild(part); });
  return node;
};
// Pixel width of a band that is `bufferKm` either side of the line at the current zoom
const corridorWeight = (map: L.Map, bufferKm: number) => {
  const metersPerPixel = (156543.03392 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / 2 ** map.getZoom();
  return Math.max(6, (bufferKm * 2000) / metersPerPixel);
};

const el = (tag: string, css: string, text?: string) => { const node = document.createElement(tag); node.style.cssText = css; if (text !== undefined) node.textContent = text; return node; };
const RULE = "margin-top:10px;padding-top:9px;border-top:1px solid #e2e8f0";
const CARD = "color:#334155;font:13px/1.5 Manrope,sans-serif";

function tooltipContent(point: MapPoint) {
  const root = el("div", CARD);
  root.append(el("div", "font-size:14px;line-height:1.4;font-weight:500;color:#0f172a", point.customerName ?? point.name));
  if (point.customerId) root.append(el("div", "margin-top:2px;color:#64748b", point.customerId));
  root.append(el("div", "margin-top:4px;color:#64748b", outletTypeLabel(point.hospitalClass)));
  if (point.branches.length === 1) {
    const row = el("div", `display:flex;align-items:center;justify-content:space-between;gap:24px;${RULE}`);
    row.append(el("span", "color:#64748b", "Branch"), el("strong", "font-weight:500", point.branches[0].branchName));
    root.append(row);
  } else if (point.branches.length > 1) {
    const wrap = el("div", RULE);
    wrap.append(el("div", "color:#64748b", `${point.branches.length} branches`));
    const list = el("div", "display:grid;grid-template-columns:1fr auto;gap:5px 24px;margin-top:5px");
    point.branches.forEach((branch) => list.append(el("span", "color:#334155;font-weight:500", branch.branchName), el("strong", "font-weight:400;color:#64748b", formatRevenue(branch.revenue))));
    wrap.append(list);
    root.append(wrap);
  }
  root.append(el("div", "margin-top:11px;font-weight:500;color:#334155", [point.province, point.city].filter((v) => v && v !== "Unknown").join(", ") || "Location unavailable"));
  root.append(el("div", "margin-top:3px;line-height:1.55;color:#64748b", point.address));
  if (/^Hospital\s*\(/i.test(point.hospitalType)) {
    const row = el("div", `display:flex;align-items:center;justify-content:space-between;gap:24px;${RULE}`);
    row.append(el("span", "color:#64748b", "Reported beds"), el("strong", "font-weight:400", point.bedCount == null ? "Unavailable" : point.bedCount.toLocaleString("en-US")));
    root.append(row);
  }
  if (point.status !== "Prospect") {
    const details = el("div", "display:grid;grid-template-columns:1fr auto;gap:7px 24px;margin-top:11px;padding-top:10px;border-top:1px solid #e2e8f0");
    [[`${point.revenueYear} revenue`, formatRevenue(point.revenue)], ["Last active", point.lastActive ?? "Unknown"]].forEach(([label, value]) =>
      details.append(el("span", "color:#64748b", label), el("strong", "font-weight:400", value)));
    root.append(details);
  }
  return root;
}

function clusterTooltipContent(markers: L.Marker[]) {
  const counts: Record<MapStatus, number> = { Active: 0, Inactive: 0, Closed: 0, Prospect: 0 };
  markers.forEach((marker) => { counts[(marker as OutletMarker).outletStatus] += 1; });
  const root = el("div", CARD);
  root.append(el("div", "font-size:14px;font-weight:500;color:#0f172a", `${markers.length} outlets`));
  STATUS_ORDER.forEach((status) => {
    if (counts[status] === 0) return;
    const row = el("div", "display:flex;align-items:center;justify-content:space-between;gap:22px;margin-top:7px");
    // Status shown as coloured text, not a dot; darkened so the amber stays readable
    row.append(el("span", `color:color-mix(in srgb,${COLORS[status]} 70%,#000)`, status), el("strong", "font-weight:400", String(counts[status])));
    root.append(row);
  });
  return root;
}

function branchTooltipContent(branch: BranchLocation) {
  const root = el("div", CARD);
  root.append(el("div", "font-size:14px;line-height:1.4;font-weight:500;color:#0f172a", branch.name));
  if (branch.branchId) root.append(el("div", "margin-top:2px;color:#64748b", branch.branchId));
  const line = [branch.address, branch.city].filter(Boolean).join(", ");
  if (line) root.append(el("div", `${RULE};color:#64748b`, line));
  return root;
}

type RouteProps = {
  routeMode: boolean; routePickRole: "origin" | "destination" | null; routeOrigin: RoutePoint | null; routeDestination: RoutePoint | null;
  routeAlternatives: RouteAlt[]; routeSummaries: string[][]; selectedRouteIndex: number; routeBufferKm: number;
  onRouteAlternativeSelect: (index: number) => void; onRouteMapPick: (latlng: L.LatLng) => void;
};

function LeafletOutletMap({ points, branchLocations, resetToken, onCanResetChange, ...route }: {
  points: MapPoint[]; branchLocations: BranchLocation[]; resetToken: number; onCanResetChange: (can: boolean) => void;
} & RouteProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const clusterGroupRef = useRef<L.MarkerClusterGroup | null>(null);
  const branchGroupRef = useRef<L.LayerGroup | null>(null);
  const routeGroupRef = useRef<L.LayerGroup | null>(null);
  const corridorRef = useRef<L.Polyline | null>(null);
  const homeRef = useRef<{ center: L.LatLng; zoom: number } | null>(null);
  const prevRouteModeRef = useRef(route.routeMode);
  const lastRouteFitRef = useRef("");
  // Map handlers are bound once, so they read the latest props through a ref
  const live = useRef({ ...route, onCanResetChange });
  live.current = { ...route, onCanResetChange };

  const centerMarker = useCallback((marker: OutletMarker) => {
    const leafletMap = leafletMapRef.current;
    if (!isLeafletMapAlive(leafletMap)) return;
    const outletCode = marker.outletCode;
    // The cluster group can rebuild its markers, so resolve the live one by code before revealing it
    const openMarkerPopup = () => {
      const clusterGroup = clusterGroupRef.current;
      const liveMarker = clusterGroup?.getLayers().find((layer) => (layer as OutletMarker).outletCode === outletCode) as OutletMarker | undefined;
      if (!clusterGroup || !liveMarker || !isLeafletMapAlive(leafletMap)) return;
      clusterGroup.zoomToShowLayer(liveMarker, () => {
        if (!isLeafletMapAlive(leafletMap)) return;
        liveMarker.openPopup();
        requestAnimationFrame(() => {
          if (!isLeafletMapAlive(leafletMap) || !liveMarker.isPopupOpen()) return;
          const popupElement = liveMarker.getPopup()?.getElement();
          if (!popupElement) return;
          const overflowTop = leafletMap.getContainer().getBoundingClientRect().top + POPUP_TOP_CLEARANCE - popupElement.getBoundingClientRect().top;
          if (overflowTop > 0) leafletMap.panBy([0, -Math.ceil(overflowTop)], { animate: false });
        });
      });
    };
    const target = marker.outletLatLng;
    const targetZoom = Math.max(leafletMap.getZoom(), 16);
    const mapSize = leafletMap.getSize();
    const popupElement = marker.getPopup()?.getElement();
    const mapRect = leafletMap.getContainer().getBoundingClientRect();
    const markerPoint = leafletMap.latLngToContainerPoint(target);
    const popupTopOffset = popupElement ? popupElement.getBoundingClientRect().top - mapRect.top - markerPoint.y : 0;
    const centeredPopupTop = mapSize.y / 2 + popupTopOffset;
    const verticalOffset = Math.min(Math.max(0, mapSize.y / 2 - POPUP_TOP_CLEARANCE), Math.max(0, POPUP_TOP_CLEARANCE - centeredPopupTop));
    const targetCenter = leafletMap.unproject(leafletMap.project(target, targetZoom).subtract(L.point(0, verticalOffset)), targetZoom);
    const mapCenterPoint = L.point(mapSize.x / 2, mapSize.y / 2);
    const alreadyCentered = leafletMap.getZoom() === targetZoom && leafletMap.getCenter().distanceTo(targetCenter) < 0.5;
    const alreadyVisuallyFocused = leafletMap.getZoom() === targetZoom && Math.abs(markerPoint.x - mapCenterPoint.x) <= 36
      && markerPoint.y >= mapCenterPoint.y - 36 && markerPoint.y <= mapCenterPoint.y + 200;
    if (alreadyCentered || alreadyVisuallyFocused) { openMarkerPopup(); return; }
    leafletMap.once("moveend", openMarkerPopup);
    leafletMap.flyTo(targetCenter, targetZoom, { animate: true, duration: 0.6 });
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    const leafletMap = L.map(containerRef.current, {
      zoomControl: false, scrollWheelZoom: true, zoomAnimation: true, markerZoomAnimation: true, attributionControl: true,
      maxBounds: INDONESIA_BOUNDS, maxBoundsViscosity: 1, minZoom: 4, maxZoom: 19,
    }).setView([-2.5, 118], 4);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      crossOrigin: true, maxNativeZoom: 19, maxZoom: 19, updateWhenZooming: false,
    }).addTo(leafletMap);

    const clusterGroup = L.markerClusterGroup({
      zoomToBoundsOnClick: false, spiderfyOnMaxZoom: false, showCoverageOnHover: false, removeOutsideVisibleBounds: true, maxClusterRadius: 50,
      iconCreateFunction: (cluster) => {
        const childMarkers = cluster.getAllChildMarkers();
        const count = childMarkers.length;
        const size = count >= 50 ? 50 : count >= 10 ? 42 : 34;
        const range = count >= 50 ? "large" : count >= 10 ? "medium" : "small";
        const statuses = new Set(childMarkers.map((marker) => (marker as OutletMarker).outletStatus));
        const category = statuses.size === 1 ? [...statuses][0].toLowerCase() : "mixed";
        cluster.bindTooltip(() => clusterTooltipContent(childMarkers), { direction: "auto", sticky: true, offset: [14, 0], opacity: 1, className: "outlet-cluster-tooltip" });
        return L.divIcon({ className: `outlet-cluster outlet-cluster-${range} outlet-cluster-${category}`, html: `<span>${count}</span>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
      },
    }).addTo(leafletMap);
    const branchGroup = L.layerGroup().addTo(leafletMap);
    const routeGroup = L.layerGroup().addTo(leafletMap);
    leafletMap.on("click", (event) => { const r = live.current; if (r.routeMode && r.routePickRole) r.onRouteMapPick(event.latlng); });
    leafletMap.on("zoomend", () => corridorRef.current?.setStyle({ weight: corridorWeight(leafletMap, live.current.routeBufferKm) }));
    leafletMap.on("moveend", () => {
      const home = homeRef.current;
      if (!home) return;
      const moved = leafletMap.getZoom() !== home.zoom || leafletMap.latLngToContainerPoint(home.center).distanceTo(leafletMap.getSize().divideBy(2)) > 8;
      live.current.onCanResetChange(moved);
    });
    clusterGroup.on("clusterclick", (event) => {
      const cluster = (event as L.LeafletEvent & { layer: L.MarkerCluster }).layer;
      const childMarkers = cluster.getAllChildMarkers() as OutletMarker[];
      const firstCoordinate = childMarkers[0]?.outletLatLng;
      const sharesCoordinate = firstCoordinate && childMarkers.every((marker) => marker.outletLatLng.equals(firstCoordinate));
      if (sharesCoordinate) {
        const expandMarkers = () => requestAnimationFrame(() => {
          if (!isLeafletMapAlive(leafletMap)) return;
          const visibleParent = clusterGroup.getVisibleParent(childMarkers[0]);
          if (visibleParent && visibleParent !== childMarkers[0]) (visibleParent as L.MarkerCluster).spiderfy();
        });
        if (leafletMap.getZoom() === leafletMap.getMaxZoom()) { expandMarkers(); return; }
        leafletMap.once("moveend", () => {
          const animating = (clusterGroup as L.MarkerClusterGroup & { _inZoomAnimation?: number })._inZoomAnimation;
          if (animating) clusterGroup.once("animationend", expandMarkers); else expandMarkers();
        });
        leafletMap.flyTo(firstCoordinate, leafletMap.getMaxZoom(), { animate: true, duration: 0.7 });
        return;
      }
      if (leafletMap.getZoom() === leafletMap.getMaxZoom()) { requestAnimationFrame(() => { if (isLeafletMapAlive(leafletMap)) cluster.spiderfy(); }); return; }
      cluster.zoomToBounds();
    });
    clusterGroup.on("spiderfied", (event) => (event as L.LeafletEvent & { cluster: L.MarkerCluster }).cluster.setOpacity(0));
    clusterGroup.on("unspiderfied", (event) => (event as L.LeafletEvent & { cluster: L.MarkerCluster }).cluster.setOpacity(1));
    // Branch icons sit above outlet dots; a hovered cluster is lifted past them
    clusterGroup.on("clustermouseover", (event) => (event as L.LeafletEvent & { layer: L.MarkerCluster }).layer.setZIndexOffset(1000));
    clusterGroup.on("clustermouseout", (event) => (event as L.LeafletEvent & { layer: L.MarkerCluster }).layer.setZIndexOffset(0));

    const container = containerRef.current;
    const blockBrowserZoom = (event: WheelEvent) => { if (event.ctrlKey || event.metaKey) event.preventDefault(); };
    container.addEventListener("wheel", blockBrowserZoom, { passive: false });
    leafletMapRef.current = leafletMap;
    clusterGroupRef.current = clusterGroup;
    branchGroupRef.current = branchGroup;
    routeGroupRef.current = routeGroup;
    requestAnimationFrame(() => leafletMap.invalidateSize());
    return () => {
      container.removeEventListener("wheel", blockBrowserZoom);
      clusterGroupRef.current = null; branchGroupRef.current = null; routeGroupRef.current = null; corridorRef.current = null; leafletMapRef.current = null;
      leafletMap.stop();
      (leafletMap as L.Map & { _animatingZoom?: boolean })._animatingZoom = false;
      leafletMap.off();
      leafletMap.remove();
    };
  }, []);

  useEffect(() => {
    const branchGroup = branchGroupRef.current;
    if (!branchGroup) return;
    branchGroup.clearLayers();
    branchLocations.forEach((branchLocation) => {
      const marker = L.marker([branchLocation.lat, branchLocation.lng], {
        icon: L.divIcon({ className: "outlet-branch-marker-icon", html: `<span class="outlet-branch-marker">${branchBuildingIconSvg("#fff")}</span>`, iconSize: [18, 18], iconAnchor: [9, 9] }),
        keyboard: false, zIndexOffset: 900,
      });
      marker.bindTooltip(() => branchTooltipContent(branchLocation), { direction: "top", sticky: true, offset: [0, -8], opacity: 1, className: "outlet-marker-tooltip outlet-branch-marker-tooltip" });
      // bindTooltip wires its own click handler, which made the tooltip blink; drop it so only the popup's toggle remains
      marker.off("click");
      marker.bindPopup(() => branchTooltipContent(branchLocation), { autoPan: false, closeButton: false, maxWidth: 340, minWidth: 180, offset: [0, 0], className: "outlet-marker-popup" });
      let wasPopupOpenBeforeClick = false;
      marker.on("preclick", () => { wasPopupOpenBeforeClick = marker.isPopupOpen(); });
      const setTooltipDisabled = (disabled: boolean) => marker.getTooltip()?.getElement()?.classList.toggle("outlet-tooltip-disabled", disabled);
      marker.on("popupopen", () => setTooltipDisabled(true));
      marker.on("tooltipopen", () => setTooltipDisabled(marker.isPopupOpen()));
      marker.on("popupclose", () => setTooltipDisabled(false));
      marker.on("click", () => { if (wasPopupOpenBeforeClick) marker.closePopup(); else marker.openPopup(); });
      marker.addTo(branchGroup);
    });
  }, [branchLocations]);

  useEffect(() => {
    const leafletMap = leafletMapRef.current;
    const clusterGroup = clusterGroupRef.current;
    if (!leafletMap || !clusterGroup) return;
    clusterGroup.clearLayers();
    const markers: L.Marker[] = [];
    points.forEach((point) => {
      const radius = point.status === "Prospect" ? 6 : Math.max(7, Math.min(13, 6 + Math.log10(Math.max(1, point.revenue)) * 0.75));
      const diameter = radius * 2;
      const icon = L.divIcon({
        className: "outlet-marker-icon",
        html: `<span class="outlet-marker" style="width:${diameter}px;height:${diameter}px;background:${COLORS[point.status]}"></span>`,
        iconSize: [diameter, diameter], iconAnchor: [radius, radius],
      });
      const marker = L.marker([point.lat, point.lng], { icon }) as OutletMarker;
      marker.outletStatus = point.status;
      marker.outletCode = point.code;
      marker.outletLatLng = L.latLng(point.lat, point.lng);
      marker.bindTooltip(() => tooltipContent(point), { direction: "auto", sticky: true, offset: [14, 0], opacity: 1, className: `outlet-marker-tooltip outlet-marker-tooltip-${point.status.toLowerCase()}` });
      marker.bindPopup(() => tooltipContent(point), {
        autoPan: false, closeButton: false, maxWidth: 340, minWidth: 180, offset: [0, -radius],
        className: `outlet-marker-popup outlet-marker-popup-${point.status.toLowerCase()}`,
      });
      let wasPopupOpenBeforeClick = false;
      marker.on("preclick", () => { wasPopupOpenBeforeClick = marker.isPopupOpen(); });
      const setTooltipDisabled = (disabled: boolean) => marker.getTooltip()?.getElement()?.classList.toggle("outlet-tooltip-disabled", disabled);
      marker.on("popupopen", () => setTooltipDisabled(true));
      marker.on("tooltipopen", () => setTooltipDisabled(marker.isPopupOpen()));
      marker.on("popupclose", () => setTooltipDisabled(false));
      marker.on("mouseover", () => marker.setZIndexOffset(1000));
      marker.on("mouseout", () => marker.setZIndexOffset(0));
      marker.on("click", () => { if (wasPopupOpenBeforeClick) marker.closePopup(); else centerMarker(marker); });
      markers.push(marker);
    });
    clusterGroup.addLayers(markers);
    const bounds = L.latLngBounds(points.map((point) => [point.lat, point.lng] as L.LatLngTuple));
    // Route mode frames the route instead, and the first update after leaving it keeps the current view
    if (live.current.routeMode || prevRouteModeRef.current) return;
    if (!bounds.isValid() || !isLeafletMapAlive(leafletMap)) return;
    if (points.length === 1) leafletMap.setView(bounds.getCenter(), 11, { animate: false });
    else leafletMap.fitBounds(bounds, { padding: [36, 36], maxZoom: 12, animate: false });
    homeRef.current = { center: leafletMap.getCenter(), zoom: leafletMap.getZoom() };
    live.current.onCanResetChange(false);
  }, [centerMarker, points]);

  useEffect(() => { prevRouteModeRef.current = route.routeMode; }, [route.routeMode]);

  const firstReset = useRef(true);
  useEffect(() => {
    if (firstReset.current) { firstReset.current = false; return; }
    const leafletMap = leafletMapRef.current, home = homeRef.current;
    if (!isLeafletMapAlive(leafletMap) || !home) return;
    leafletMap.closePopup();
    leafletMap.setView(home.center, home.zoom, { animate: true });
  }, [resetToken]);

  const { routeMode, routePickRole, routeOrigin, routeDestination, routeAlternatives, routeSummaries, selectedRouteIndex, routeBufferKm, onRouteAlternativeSelect } = route;
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.classList.toggle("outlet-route-picking", Boolean(routeMode && routePickRole));
  }, [routeMode, routePickRole]);

  useEffect(() => {
    const leafletMap = leafletMapRef.current, routeGroup = routeGroupRef.current;
    if (!isLeafletMapAlive(leafletMap) || !routeGroup) return;
    routeGroup.clearLayers();
    corridorRef.current = null;
    if (!routeMode) { lastRouteFitRef.current = ""; return; }
    const endpointIcon = (label: string) => L.divIcon({ className: "outlet-route-endpoint-icon", html: `<span class="outlet-route-endpoint" style="background:#64748b">${label}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] });
    const line = (coords: L.LatLngTuple[], options: L.PolylineOptions) => L.polyline(coords, { lineCap: "round", lineJoin: "round", interactive: false, ...options }).addTo(routeGroup);

    routeAlternatives.filter((alternative) => alternative.index !== selectedRouteIndex).forEach((alternative) => {
      const visible = line(alternative.coords, { color: "#5b9fb3", weight: 3.5, opacity: 0.9, className: "outlet-route-line-alternative" });
      const hit = line(alternative.coords, { color: "#5b9fb3", weight: 14, opacity: 0.001, interactive: true, bubblingMouseEvents: false, className: "outlet-route-line-alternative-hit" })
        .on("mouseover", () => visible.setStyle({ opacity: 1 }))
        .on("mouseout", () => visible.setStyle({ opacity: 0.9 }))
        .on("click", (event: L.LeafletMouseEvent) => { L.DomEvent.stopPropagation(event.originalEvent); hit.closeTooltip(); onRouteAlternativeSelect(alternative.index); });
      hit.bindTooltip(routeSummaryNode(routeSummaries[alternative.index] ?? []), { sticky: true, direction: "top", offset: [0, -7], opacity: 1, interactive: false, className: "outlet-route-summary-tooltip" });
      (hit.getElement() as SVGElement | undefined)?.style.setProperty("cursor", "pointer");
    });

    const selected = routeAlternatives.find((alternative) => alternative.index === selectedRouteIndex);
    if (selected) {
      // A thick translucent band stands in for the corridor; an offset polygon self-intersects on sharp corners
      corridorRef.current = line(selected.coords, { color: "#06b6d4", weight: corridorWeight(leafletMap, routeBufferKm), opacity: 0.16, className: "outlet-route-corridor" });
      line(selected.coords, { color: "#0f172a", weight: 5, opacity: 0.2 });
      line(selected.coords, { color: "#0891b2", weight: 3.5, opacity: 0.95, className: "outlet-route-line" })
        .bindTooltip(routeSummaryNode(routeSummaries[selected.index] ?? []), { permanent: true, direction: "top", offset: [0, -7], opacity: 1, interactive: false, className: "outlet-route-summary-tooltip" }).openTooltip();
      const fitKey = `${routeOrigin?.code}|${routeDestination?.code}`;
      if (lastRouteFitRef.current !== fitKey) {
        lastRouteFitRef.current = fitKey;
        leafletMap.fitBounds(L.latLngBounds(selected.coords).pad(0.25), { padding: [48, 48], maxZoom: 14 });
      }
    }
    if (routeOrigin) L.marker([routeOrigin.lat, routeOrigin.lng], { interactive: false, keyboard: false, zIndexOffset: 800, icon: endpointIcon("A") }).addTo(routeGroup);
    if (routeDestination) L.marker([routeDestination.lat, routeDestination.lng], { interactive: false, keyboard: false, zIndexOffset: 800, icon: endpointIcon("B") }).addTo(routeGroup);
  }, [onRouteAlternativeSelect, routeAlternatives, routeBufferKm, routeDestination, routeMode, routeOrigin, routeSummaries, selectedRouteIndex]);

  return <div ref={containerRef} className="cov-leaflet" role="application" aria-label="Outlet coverage map" />;
}

function TerritoryMap({ points, branchLocations, selectedTerritoryKey, onSelectTerritory }: {
  points: MapPoint[]; branchLocations: BranchLocation[]; selectedTerritoryKey: string | null; onSelectTerritory: (key: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const syncedSelectedTerritoryRef = useRef<string | null>(null);
  const syncedHoveredTerritoryRef = useRef("");
  const roamDebounceRef = useRef<number | null>(null);
  const [viewport, setViewport] = useState<{ center: number[]; zoom: number } | null>(null);
  // Mirrors `viewport` for reads that must not rebuild the option: echarts' own roam already renders pan and zoom live
  const viewportRef = useRef(viewport);
  const [hoveredProvinceKey, setHoveredProvinceKey] = useState("");
  const [hoveredTerritoryKey, setHoveredTerritoryKey] = useState("");
  const [branchLegendSelection, setBranchLegendSelection] = useState<Record<string, boolean>>({});
  const [showBranchTerritories, setShowBranchTerritories] = useState(false);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [territoryRegionKeys, setTerritoryRegionKeys] = useState<string[]>([]);
  const [provinceBoundaries, setProvinceBoundaries] = useState<ProvinceBoundary[]>([]);
  const [provinceLabels, setProvinceLabels] = useState<ProvinceLabel[]>([]);
  const [territoryLabels, setTerritoryLabels] = useState<TerritoryLabel[]>([]);
  const regions = useMemo(() => {
    const values = new Map<string, { label: string; province: string; outletIds: Set<string>; branches: Map<string, { label: string; count: number }> }>();
    points.forEach((point) => {
      if (point.status === "Prospect") return;
      const key = outletRegionKey(point);
      if (key === "|") return;
      const current = values.get(key) ?? { label: displayAdministrativeAreaName(point.city), province: point.province.trim(), outletIds: new Set<string>(), branches: new Map<string, { label: string; count: number }>() };
      if (point.customerId) current.outletIds.add(point.customerId);
      new Map(point.branches.map((branch) => [branch.branchId || branch.branchName, branch.branchName])).forEach((label, branchKey) => {
        const branch = current.branches.get(branchKey) ?? { label, count: 0 };
        branch.count += 1;
        current.branches.set(branchKey, branch);
      });
      values.set(key, current);
    });
    return values;
  }, [points]);

  useEffect(() => {
    let active = true;
    // From this app's own address: inside amh a bare /data/ would ask amh
    const load = <T,>(url: string, what: string, read: (response: Response) => Promise<T>) =>
      fetch(new URL(url, import.meta.url)).then((response) => { if (!response.ok) throw new Error(`${what} request failed (${response.status})`); return read(response); });
    territorySvgPromise ??= load("/data/outlet-territories.svg?v=20260818-original-geometry", "Territory SVG", (response) => response.text()).then((svg) => {
      echarts.registerMap(TERRITORY_SVG_MAP_NAME, { svg });
      const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
      return [...parsed.querySelectorAll("[name]")].map((element) => element.getAttribute("name")).filter((name): name is string => Boolean(name));
    });
    provinceBoundaryPromise ??= load("/data/outlet-province-boundaries.json?v=20260818-existing-junction-edges", "Province boundary", (r) => r.json() as Promise<ProvinceBoundary[]>);
    provinceLabelPromise ??= load("/data/outlet-province-labels.json?v=20260818-original-geometry", "Province label", (r) => r.json() as Promise<ProvinceLabel[]>);
    territoryLabelPromise ??= load("/data/outlet-territory-labels.json?v=20260818-original-geometry", "Territory label", (r) => r.json() as Promise<TerritoryLabel[]>);
    void Promise.all([territorySvgPromise, provinceBoundaryPromise, provinceLabelPromise, territoryLabelPromise]).then(([regionKeys, boundaries, labels, regionLabels]) => {
      if (!active) return;
      setTerritoryRegionKeys(regionKeys); setProvinceBoundaries(boundaries); setProvinceLabels(labels); setTerritoryLabels(regionLabels); setLoadState("ready");
    }).catch(() => {
      // Let the next mount retry instead of caching the failure
      territorySvgPromise = provinceBoundaryPromise = provinceLabelPromise = territoryLabelPromise = null;
      if (active) setLoadState("error");
    });
    return () => { active = false; };
  }, []);

  const pointBounds = useMemo(() => L.latLngBounds(points.map((point) => [point.lat, point.lng] as L.LatLngTuple)), [points]);
  const mapCenter = pointBounds.isValid() ? pointBounds.getCenter() : L.latLng(-2.5, 118);
  const span = pointBounds.isValid() ? Math.max(pointBounds.getEast() - pointBounds.getWest(), pointBounds.getNorth() - pointBounds.getSouth()) : 20;
  const mapZoom = Math.max(1.15, Math.min(12, 34 / Math.max(span, 0.25)));
  const svgCenter = useMemo(() => [
    (mapCenter.lng - TERRITORY_SVG_BOUNDS.minLng) * TERRITORY_SVG_BOUNDS.scale,
    (TERRITORY_SVG_BOUNDS.maxLat - mapCenter.lat) * TERRITORY_SVG_BOUNDS.scale,
  ], [mapCenter.lat, mapCenter.lng]);
  const regionList = useMemo(() => [...regions.entries()].map(([key, region]) => ({
    key, label: region.label, province: region.province, outletIds: [...region.outletIds],
    branchCounts: [...region.branches.entries()].map(([branchKey, branch]) => ({ key: branchKey, ...branch })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  })).map((region) => ({ ...region, dominantBranch: region.branchCounts[0] ?? null })), [regions]);
  const regionByKey = useMemo(() => new Map(regionList.map((region) => [region.key, region])), [regionList]);
  const relevantProvinceKeys = useMemo(() => new Set(regionList.map((region) => normalizeRegionName(region.province))), [regionList]);
  const visibleProvinceBoundaries = useMemo(() => provinceBoundaries.filter((boundary) => boundary.provinceKeys.some((key) => relevantProvinceKeys.has(key))), [provinceBoundaries, relevantProvinceKeys]);
  const territoryLabelByKey = useMemo(() => new Map(territoryLabels.map((label) => [label.key, label.value])), [territoryLabels]);
  const visibleProvinceLabelKeys = useMemo(() => {
    const visibleKeys = new Set(relevantProvinceKeys);
    const activeTerritoryPositions = regionList
      .map((region) => ({ provinceKey: normalizeRegionName(region.province), value: territoryLabelByKey.get(region.key) }))
      .filter((region): region is { provinceKey: string; value: number[] } => Boolean(region.value));
    visibleProvinceBoundaries.forEach((boundary) => {
      const relevant = boundary.provinceKeys.filter((key) => relevantProvinceKeys.has(key));
      if (relevant.length === 0) return;
      const touches = activeTerritoryPositions.some((territory) => relevant.includes(territory.provinceKey)
        && boundary.coords.some((point) => Math.hypot(point[0] - territory.value[0], point[1] - territory.value[1]) <= NEIGHBOR_PROVINCE_LABEL_TOUCH_RADIUS));
      if (touches) boundary.provinceKeys.forEach((key) => visibleKeys.add(key));
    });
    return visibleKeys;
  }, [regionList, relevantProvinceKeys, territoryLabelByKey, visibleProvinceBoundaries]);
  const selectedTerritoryLabel = useMemo(() => {
    if (!selectedTerritoryKey) return null;
    const region = regionByKey.get(selectedTerritoryKey);
    const value = territoryLabelByKey.get(selectedTerritoryKey);
    return region && value ? { name: region.label, value } : null;
  }, [regionByKey, selectedTerritoryKey, territoryLabelByKey]);
  const selectedProvinceKey = useMemo(() => normalizeRegionName(regionByKey.get(selectedTerritoryKey ?? "")?.province), [regionByKey, selectedTerritoryKey]);
  const branches = useMemo(() => {
    const values = new Map<string, { label: string; count: number }>();
    regionList.forEach((region) => region.branchCounts.forEach((branch) => {
      const current = values.get(branch.key) ?? { label: branch.label, count: 0 };
      current.count += branch.count;
      values.set(branch.key, current);
    }));
    return [...values].map(([key, branch]) => ({ key, ...branch }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .map((branch, index) => ({ ...branch, color: BRANCH_COLOR_OVERRIDES[normalizeRegionName(branch.label)] ?? BRANCH_TERRITORY_COLORS[index % BRANCH_TERRITORY_COLORS.length] }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [regionList]);
  const branchColorByKey = useMemo(() => new Map(branches.map((branch) => [branch.key, branch.color])), [branches]);
  const branchIndicatorPoints = useMemo(() => branchLocations.map((branchLocation) => {
    const isSemarangOffice = branchLocation.branchId.toUpperCase() === "SMR" || /\bsemarang\b/.test(normalizeRegionName(branchLocation.name));
    const color = isSemarangOffice ? BRANCH_COLOR_OVERRIDES.semarang
      : BRANCH_COLOR_OVERRIDES[normalizeRegionName(branchLocation.branchName)] ?? branchColorByKey.get(branchLocation.branchId || branchLocation.branchName) ?? BRANCH_OFFICE_ICON_COLOR;
    return {
      name: branchLocation.name,
      value: [(branchLocation.lng - TERRITORY_SVG_BOUNDS.minLng) * TERRITORY_SVG_BOUNDS.scale, (TERRITORY_SVG_BOUNDS.maxLat - branchLocation.lat) * TERRITORY_SVG_BOUNDS.scale],
      symbol: `image://data:image/svg+xml,${encodeURIComponent(branchOfficeMarkerSvg(color))}`,
    };
  }), [branchColorByKey, branchLocations]);
  const activeRegionList = useMemo(() => regionList.map((region) => {
    const branchCounts = region.branchCounts.filter((branch) => branchLegendSelection[branch.label] !== false);
    const outletIds = points.filter((point) => outletRegionKey(point) === region.key && point.customerId && point.branches.some((branch) => branchLegendSelection[branch.branchName] !== false))
      .map((point) => point.customerId as string);
    return { ...region, outletIds: [...new Set(outletIds)], branchCounts, dominantBranch: branchCounts[0] ?? null };
  }), [branchLegendSelection, points, regionList]);
  const activeRegionByKey = useMemo(() => new Map(activeRegionList.map((region) => [region.key, region])), [activeRegionList]);
  const selectedTerritoryBranchIndicator = useMemo(() => {
    // Boundaries mode paints one flat branch per territory, so flagging other branches here would undercut it
    if (showBranchTerritories || !selectedTerritoryKey) return null;
    const region = activeRegionByKey.get(selectedTerritoryKey);
    const position = territoryLabelByKey.get(selectedTerritoryKey);
    if (!region || !position || region.branchCounts.length <= 1) return null;
    return { name: region.label, value: [...position, region.branchCounts.length] };
  }, [activeRegionByKey, selectedTerritoryKey, showBranchTerritories, territoryLabelByKey]);
  const mixedTerritoryIndicators = useMemo(() => activeRegionList
    .filter((region) => region.branchCounts.length > 1 && region.key !== selectedTerritoryKey)
    .map((region) => { const position = territoryLabelByKey.get(region.key); return position ? { name: region.label, value: [...position, region.branchCounts.length] } : null; })
    .filter((region): region is { name: string; value: number[] } => Boolean(region)), [activeRegionList, selectedTerritoryKey, territoryLabelByKey]);
  const territoryIndicatorZoom = viewport?.zoom ?? mapZoom;
  const showMixedTerritoryIndicators = territoryIndicatorZoom >= 5 && !showBranchTerritories;
  const showMixedTerritoryIndicatorCounts = territoryIndicatorZoom >= 7;
  const showBranchOffices = territoryIndicatorZoom >= 1.5;
  const territoryCountRangeByBranch = useMemo(() => {
    const ranges = new Map<string, { minimum: number; maximum: number }>();
    activeRegionList.forEach((region) => {
      if (!region.dominantBranch) return;
      const current = ranges.get(region.dominantBranch.key);
      ranges.set(region.dominantBranch.key, {
        minimum: Math.min(current?.minimum ?? region.dominantBranch.count, region.dominantBranch.count),
        maximum: Math.max(current?.maximum ?? region.dominantBranch.count, region.dominantBranch.count),
      });
    });
    return ranges;
  }, [activeRegionList]);
  const territoryTooltipHtml = useCallback((name?: string) => {
    const label = (value: string) => value.replace(/\b\w/g, (letter) => letter.toUpperCase());
    const region = activeRegionByKey.get(name ?? "");
    if (!region && !showBranchTerritories) return "";
    const [provinceKey = "", areaKey = ""] = (name ?? "").split("|");
    const branch = hardcodedBranchForRegionKey(name ?? "");
    const branchDetail = showBranchTerritories
      ? echarts.format.encodeHTML(branch ?? "Unassigned")
      : region!.branchCounts.map((entry, index) => {
        const count = entry.count.toLocaleString("en-US");
        return `${echarts.format.encodeHTML(entry.label)}: ${index === 0 ? `<strong>${count}</strong>` : count}`;
      }).join("<br>");
    return `<div style="color:#64748b;font-size:11px;letter-spacing:.04em">${echarts.format.encodeHTML(region?.province ?? label(provinceKey))}</div><div style="margin-top:4px;font-size:14px;font-weight:600">${echarts.format.encodeHTML(region?.label ?? label(areaKey))}</div><div style="margin-top:7px;font-size:13px;line-height:21px">${branchDetail}</div>`;
  }, [activeRegionByKey, showBranchTerritories]);

  const labelText = { fontFamily: "Manrope, sans-serif", fontWeight: 400, textBorderWidth: 0 };
  const option = useMemo(() => ({
    animation: false,
    backgroundColor: "#eef3f5",
    geo: {
      map: TERRITORY_SVG_MAP_NAME,
      // Deliberately not viewport-driven: pan and zoom are rendered live by roam, and the layout effect below reapplies the camera
      center: svgCenter, zoom: mapZoom, roam: true, scaleLimit: { min: 1, max: 200 }, selectedMode: "single", label: { show: false },
      tooltip: { show: true, formatter: (params: { name?: string }) => territoryTooltipHtml(params.name) },
      itemStyle: { areaColor: echarts.color.modifyAlpha("#dfe8eb", 0.66), borderColor: "#ffffff", borderWidth: 0.5 },
      emphasis: { itemStyle: { areaColor: echarts.color.modifyAlpha("#fde68a", 0.94), borderColor: "#ffffff", borderWidth: 0.5 }, label: { show: false } },
      select: { itemStyle: { areaColor: echarts.color.modifyAlpha("#fde68a", 0.96), borderColor: "#ffffff", borderWidth: 0.5 }, label: { show: false } },
      regions: [
        ...territoryRegionKeys.filter((key) => !regionByKey.has(key)).map((key) => {
          const hardcodedBranch = showBranchTerritories ? hardcodedBranchForRegionKey(key) : undefined;
          const enabled = Boolean(hardcodedBranch) && branchLegendSelection[hardcodedBranch as string] !== false;
          return {
            name: key, silent: !showBranchTerritories || !enabled, tooltip: { show: showBranchTerritories && enabled },
            itemStyle: enabled
              ? { areaColor: echarts.color.modifyAlpha(hardcodedTerritoryColor(hardcodedBranch as string), 0.41), borderColor: "#ffffff", borderWidth: 0.5 }
              : { areaColor: echarts.color.modifyAlpha("#dfe8eb", 0.66), borderColor: "#ffffff", borderWidth: 0.5 },
            emphasis: { disabled: !showBranchTerritories || !enabled, label: { show: false } },
            select: { disabled: true, label: { show: false } },
          };
        }),
        ...regionList.map((region) => {
          const activeRegion = activeRegionByKey.get(region.key);
          // Boundaries mode paints only the hand-confirmed assignments, with no live dominant-branch fallback
          const hardcodedBranch = showBranchTerritories ? hardcodedBranchForRegionKey(region.key) : undefined;
          const flatBranch = hardcodedBranch ? { name: hardcodedBranch, color: hardcodedTerritoryColor(hardcodedBranch) } : null;
          const enabled = showBranchTerritories
            ? Boolean(flatBranch) && branchLegendSelection[flatBranch!.name] !== false
            : Boolean(activeRegion?.dominantBranch);
          const areaColor = !enabled ? echarts.color.modifyAlpha("#dfe8eb", 0.66)
                : region.key === selectedTerritoryKey ? "#fde68a"
                : flatBranch ? echarts.color.modifyAlpha(flatBranch.color, 0.41)
                : echarts.color.modifyAlpha(activeRegion?.dominantBranch ? (() => {
                  const range = territoryCountRangeByBranch.get(activeRegion.dominantBranch.key) ?? { minimum: 1, maximum: 1 };
                  return weightedTerritoryColor(branchColorByKey.get(activeRegion.dominantBranch.key) ?? "#94a3b8", activeRegion.dominantBranch.count, range.minimum, range.maximum);
                })() : "#e5edef", 0.82);
          return {
            name: region.key, silent: !enabled, selected: enabled && region.key === selectedTerritoryKey, tooltip: { show: enabled },
            itemStyle: { areaColor, borderColor: "#ffffff", borderWidth: 0.5 },
            label: { show: false, formatter: region.label, color: "#334155", fontSize: 12, ...labelText },
            emphasis: { disabled: !enabled, itemStyle: { areaColor: "#fde68a", borderColor: "#ffffff", borderWidth: 0.5 }, label: { show: false } },
            select: { disabled: !enabled, itemStyle: { areaColor: "#fde68a", borderColor: "#ffffff", borderWidth: 0.5 }, label: { show: false } },
          };
        }),
      ],
    },
    tooltip: {
      trigger: "item", backgroundColor: "#ffffff", borderWidth: 0, padding: [8, 10],
      textStyle: { color: "#334155", fontFamily: "Manrope, sans-serif", fontSize: 13 },
      formatter: (params: { name?: string }) => territoryTooltipHtml(params.name),
    },
    series: [{
      name: "Province boundaries", type: "lines", coordinateSystem: "geo", geoIndex: 0, polyline: true, silent: true, symbol: ["none", "none"], zlevel: 10, z: 101,
      lineStyle: { color: "#475569", width: 0.65, opacity: 0.9, cap: "round", join: "round" }, tooltip: { show: false },
      data: visibleProvinceBoundaries.map((boundary) => ({ coords: boundary.coords })),
    }, {
      id: "province-labels", name: "Province labels", type: "scatter", coordinateSystem: "geo", geoIndex: 0, silent: true, symbolSize: 1, z: 10,
      itemStyle: { color: "transparent" }, tooltip: { show: false },
      label: { show: true, position: "inside", formatter: "{b}", color: "#475569", fontSize: 15, letterSpacing: 0.3, ...labelText },
      data: provinceLabels.filter((label) => visibleProvinceLabelKeys.has(label.key)).map((label) => ({ name: label.label, value: label.value })),
    }, {
      name: "Mixed branch coverage", type: "scatter", coordinateSystem: "geo", geoIndex: 0, silent: true, symbol: BRANCH_INDICATOR_ICON, symbolSize: 17,
      symbolOffset: showMixedTerritoryIndicatorCounts ? [-14, 0] : [0, 0], z: 6,
      itemStyle: { color: "#1e293b", shadowColor: "rgba(15, 23, 42, 0.7)", shadowBlur: 4, shadowOffsetY: 1 }, tooltip: { show: false },
      label: {
        show: true, position: "inside", align: "center", verticalAlign: "middle", distance: 0, offset: [15, 2],
        formatter: (params: { value?: number[] }) => showMixedTerritoryIndicatorCounts ? String(params.value?.[2] ?? "") : "",
        color: "#ffffff", fontSize: 13, textShadowColor: "rgba(15, 23, 42, 0.7)", textShadowBlur: 3, textShadowOffsetY: 1, ...labelText,
      },
      data: showMixedTerritoryIndicators ? mixedTerritoryIndicators : [],
    }, {
      name: "Selected territory label", type: "scatter", coordinateSystem: "geo", geoIndex: 0, silent: true, symbolSize: 1, z: 6, itemStyle: { color: "transparent" }, tooltip: { show: false },
      label: { show: true, position: "inside", offset: selectedTerritoryBranchIndicator ? [0, -20] : [0, 0], formatter: "{b}", color: "#334155", fontSize: 14, ...labelText },
      data: selectedTerritoryLabel ? [selectedTerritoryLabel] : [],
    }, {
      name: "Selected territory branch indicator", type: "scatter", coordinateSystem: "geo", geoIndex: 0, silent: true, symbol: BRANCH_INDICATOR_ICON_SELECTED, symbolSize: 17,
      symbolOffset: [-14, 0], z: 6, tooltip: { show: false },
      label: {
        show: true, position: "inside", align: "center", verticalAlign: "middle", distance: 0, offset: [15, 2],
        formatter: (params: { value?: number[] }) => String(params.value?.[2] ?? ""), color: "#475569", fontSize: 13, ...labelText,
      },
      data: selectedTerritoryBranchIndicator ? [selectedTerritoryBranchIndicator] : [],
    }, {
      name: "Branch offices", type: "scatter", coordinateSystem: "geo", geoIndex: 0, symbol: BRANCH_OFFICE_ICON, symbolSize: 20, z: 7,
      itemStyle: { shadowColor: "rgba(15, 23, 42, 0.35)", shadowBlur: 5, shadowOffsetY: 1 },
      tooltip: {
        show: true, backgroundColor: "transparent", borderWidth: 0, padding: 0, extraCssText: "box-shadow: none;",
        formatter: (params: { name?: string }) => `<span style="font-family:Manrope, sans-serif;font-size:13px;font-weight:500;color:#334155">${echarts.format.encodeHTML(params.name ?? "")}</span>`,
      },
      label: { show: false }, data: showBranchOffices ? branchIndicatorPoints : [],
    }],
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [activeRegionByKey, branchColorByKey, branchIndicatorPoints, branchLegendSelection, mapZoom, mixedTerritoryIndicators, provinceLabels, regionByKey, regionList, selectedTerritoryBranchIndicator, selectedTerritoryKey, selectedTerritoryLabel, showBranchOffices, showBranchTerritories, showMixedTerritoryIndicatorCounts, showMixedTerritoryIndicators, svgCenter, territoryCountRangeByBranch, territoryRegionKeys, territoryTooltipHtml, visibleProvinceBoundaries, visibleProvinceLabelKeys]);

  const preserveViewport = useCallback(() => {
    const geoOption = chartRef.current?.getOption().geo;
    const currentGeo = Array.isArray(geoOption) ? geoOption[0] as { center?: number[]; zoom?: number } : null;
    if (!currentGeo?.center || typeof currentGeo.zoom !== "number") return;
    const nextCenter = currentGeo.center, nextZoom = currentGeo.zoom;
    viewportRef.current = { center: nextCenter, zoom: nextZoom };
    setViewport((previous) => previous && previous.zoom === nextZoom && previous.center[0] === nextCenter[0] && previous.center[1] === nextCenter[1] ? previous : { center: nextCenter, zoom: nextZoom });
  }, []);

  // Handlers read the latest state through a ref so the chart is created once
  const handlers = useRef({ regionByKey, activeRegionByKey, onSelectTerritory, preserveViewport });
  handlers.current = { regionByKey, activeRegionByKey, onSelectTerritory, preserveViewport };

  // A layout effect so the chart exists before the option effect below runs in the same commit
  useLayoutEffect(() => {
    if (loadState !== "ready" || !hostRef.current) return;
    const chart = echarts.init(hostRef.current, undefined, { renderer: "canvas", devicePixelRatio: 2 });
    chartRef.current = chart;
    chart.on("georoam", (params) => {
      if (typeof (params as { zoom?: number }).zoom !== "number") return;
      if (roamDebounceRef.current) window.clearTimeout(roamDebounceRef.current);
      roamDebounceRef.current = window.setTimeout(() => { handlers.current.preserveViewport(); roamDebounceRef.current = null; }, 200);
    });
    chart.on("mouseover", (params: { componentType?: string; name?: string }) => {
      if (params.componentType !== "geo") return;
      setHoveredTerritoryKey(params.name ?? "");
      setHoveredProvinceKey(normalizeRegionName(handlers.current.regionByKey.get(params.name ?? "")?.province));
    });
    chart.on("mouseout", (params: { componentType?: string }) => {
      if (params.componentType === "geo") { setHoveredTerritoryKey(""); setHoveredProvinceKey(""); }
    });
    chart.on("click", (params: { componentType?: string; name?: string }) => {
      if (params.componentType !== "geo") return;
      const region = handlers.current.activeRegionByKey.get(params.name ?? "");
      if (region?.dominantBranch) { handlers.current.preserveViewport(); handlers.current.onSelectTerritory(region.key); }
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(hostRef.current);
    return () => {
      ro.disconnect();
      if (roamDebounceRef.current) window.clearTimeout(roamDebounceRef.current);
      chart.dispose();
      chartRef.current = null;
    };
  }, [loadState]);

  // The option bakes in a static default camera, so reapply the last known camera on every rebuild, before paint
  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (loadState !== "ready" || !chart) return;
    chart.setOption(option, { notMerge: true, lazyUpdate: false });
    if (viewportRef.current) chart.setOption({ geo: { center: viewportRef.current.center, zoom: viewportRef.current.zoom } }, { lazyUpdate: true });
  }, [loadState, option]);

  useLayoutEffect(() => {
    if (loadState !== "ready") return;
    const frame = window.requestAnimationFrame(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const previousKey = syncedSelectedTerritoryRef.current;
      if (previousKey && previousKey !== selectedTerritoryKey) chart.dispatchAction({ type: "geoUnSelect", name: previousKey });
      if (selectedTerritoryKey) chart.dispatchAction({ type: "geoSelect", name: selectedTerritoryKey });
      const previousHoveredKey = syncedHoveredTerritoryRef.current;
      if (previousHoveredKey && previousHoveredKey !== hoveredTerritoryKey) chart.dispatchAction({ type: "downplay", geoIndex: 0, name: previousHoveredKey });
      if (hoveredTerritoryKey) chart.dispatchAction({ type: "highlight", geoIndex: 0, name: hoveredTerritoryKey });
      syncedSelectedTerritoryRef.current = selectedTerritoryKey;
      syncedHoveredTerritoryRef.current = hoveredTerritoryKey;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [hoveredTerritoryKey, loadState, option, selectedTerritoryKey]);

  // Hide a province's name while its territory is hovered or selected
  useEffect(() => {
    const chart = chartRef.current;
    if (loadState !== "ready" || !chart) return;
    const existing = chart.getOption()?.series;
    if (!Array.isArray(existing) || !existing.some((series: { id?: string }) => series.id === "province-labels")) return;
    chart.setOption({
      series: [{
        id: "province-labels",
        data: provinceLabels.filter((label) => visibleProvinceLabelKeys.has(label.key)).map((label) => ({
          name: label.label, value: label.value, label: { opacity: label.key === hoveredProvinceKey || label.key === selectedProvinceKey ? 0 : 1 },
        })),
      }],
    }, { notMerge: false, lazyUpdate: true });
  }, [hoveredProvinceKey, loadState, option, provinceLabels, selectedProvinceKey, visibleProvinceLabelKeys]);

  if (loadState === "loading") return <div className="cov-message" role="status">Loading territories</div>;
  if (loadState === "error") {
    return <div className="cov-message" role="alert">
      <p className="cov-message-title">Territory boundaries unavailable</p>
      <p>Unable to load geographic vector data. Switch to Markers view to view outlet locations.</p>
    </div>;
  }
  return <div className="cov-territory">
    <div ref={hostRef} className="cov-territory-canvas" role="img" aria-label="Outlet territory map" />
    <div className="cov-seg cov-seg-sm cov-territory-mode" role="group" aria-label="Territory coloring">
      {([[false, "Density"], [true, "Boundaries"]] as const).map(([value, label]) => (
        <button key={label} type="button" aria-pressed={showBranchTerritories === value} className={showBranchTerritories === value ? "on" : ""}
          onClick={() => { preserveViewport(); setShowBranchTerritories(value); }}>{label}</button>
      ))}
    </div>
    <div className="cov-legend">
      {branches.map((branch) => {
        const enabled = branchLegendSelection[branch.label] !== false;
        return <button key={branch.key} type="button" aria-pressed={enabled} onClick={() => { preserveViewport(); setBranchLegendSelection((current) => ({ ...current, [branch.label]: !enabled })); }}>
          <span className={enabled ? "" : "off"} style={enabled ? { color: `color-mix(in srgb, ${branch.color} 65%, #000)` } : undefined}>{branch.label}</span>
        </button>;
      })}
    </div>
  </div>;
}

const GLYPHS = {
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  navigation: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  collapse: '<path d="M5 3h14"/><path d="m18 13-6-6-6 6"/><path d="M12 7v14"/>',
  car: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  bike: '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>',
  swap: '<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
  reset: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/><path d="m16 16-1.9-1.9"/>',
};
const Glyph = ({ name }: { name: keyof typeof GLYPHS }) => <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: GLYPHS[name] }} />;

// Stop picker: type to search outlets and branch offices, or click the map while the field is active
function RouteSearch({ role, points, branchLocations, selected, active, onActivate, onSelect }: {
  role: "origin" | "destination"; points: MapPoint[]; branchLocations: BranchLocation[]; selected: RoutePoint | null; active: boolean;
  onActivate: () => void; onSelect: (point: RoutePoint) => void;
}) {
  const [query, setQuery] = useState(""), [focused, setFocused] = useState(false);
  const options = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return [
      ...branchLocations.map((branch) => ({ code: branch.branchId, label: branch.name, lat: branch.lat, lng: branch.lng })),
      ...points.map((point) => ({ code: point.code, label: point.customerName ?? point.name, lat: point.lat, lng: point.lng })),
    ].filter((option) => !needle || option.label.toLowerCase().includes(needle)).slice(0, 6);
  }, [branchLocations, points, query]);
  const letter = role === "origin" ? "A" : "B";
  return <div className={`cov-route-field ${active ? "active" : ""}`}>
    <span className="cov-route-badge">{letter}</span>
    <input value={focused ? query : selected?.label ?? ""} placeholder={role === "origin" ? "Starting point" : "Destination"} aria-label={role === "origin" ? "Starting point" : "Destination"}
      onFocus={() => { setFocused(true); setQuery(""); onActivate(); }} onBlur={() => setFocused(false)} onChange={(event) => setQuery(event.target.value)} />
    {focused && options.length > 0 ? <ul role="listbox">
      {options.map((option) => <li key={option.code} role="option" aria-selected={selected?.code === option.code}
        onMouseDown={(event) => { event.preventDefault(); onSelect(option); setFocused(false); }}>{option.label}</li>)}
    </ul> : null}
  </div>;
}

// Two panels share this body: "markers" is the outlet map, "territory" the heatmap of active customers per area
export function CoverageMap({ points, branchLocations, unmapped, view = "markers" }: {
  points: MapPoint[]; branchLocations: BranchLocation[]; unmapped: Record<MapStatus, number>; view?: "markers" | "territory";
}) {
  const [status, setStatus] = useState<MapStatus | null>(null);
  const [selectedTerritoryKey, setSelectedTerritoryKey] = useState<string | null>(null);
  const toggleTerritory = useCallback((key: string) => setSelectedTerritoryKey((current) => (current === key ? null : key)), []);

  const [routeMode, setRouteMode] = useState(false);
  const [routeCardOpen, setRouteCardOpen] = useState(false);
  const [routePickRole, setRoutePickRole] = useState<"origin" | "destination" | null>(null);
  const [routeOrigin, setRouteOrigin] = useState<RoutePoint | null>(null);
  const [routeDestination, setRouteDestination] = useState<RoutePoint | null>(null);
  const [travelMode, setTravelMode] = useState<TravelMode>("car");
  const [routeBufferKm, setRouteBufferKm] = useState(2);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [canReset, setCanReset] = useState(false);
  const [resetToken, setResetToken] = useState(0);

  const routeAlternatives = useMemo(() => routeOrigin && routeDestination ? buildRouteAlternatives(routeOrigin, routeDestination, travelMode) : [], [routeDestination, routeOrigin, travelMode]);
  const resolvedRouteIndex = Math.min(selectedRouteIndex, Math.max(0, routeAlternatives.length - 1));
  const alternativeOutletCounts = useMemo(() => routeAlternatives.map((alternative) => points.filter((point) => distanceToRouteKm(point, alternative.coords) <= routeBufferKm).length), [points, routeAlternatives, routeBufferKm]);
  const routeSummaries = useMemo(() => routeAlternatives.map((alternative, index) => [formatRouteDuration(alternative.durationSeconds), formatRouteDistance(alternative.distanceMeters), `${alternativeOutletCounts[index] ?? 0} outlets`]), [alternativeOutletCounts, routeAlternatives]);
  const routeActive = routeMode && routeAlternatives.length > 0;
  const routedPoints = useMemo(() => routeActive ? points.filter((point) => distanceToRouteKm(point, routeAlternatives[resolvedRouteIndex].coords) <= routeBufferKm) : points,
    [points, resolvedRouteIndex, routeActive, routeAlternatives, routeBufferKm]);

  const clearRoute = useCallback(() => { setRouteMode(false); setRouteCardOpen(false); setRoutePickRole(null); setRouteOrigin(null); setRouteDestination(null); setSelectedRouteIndex(0); }, []);
  const pickEndpoint = useCallback((role: "origin" | "destination", point: RoutePoint) => {
    (role === "origin" ? setRouteOrigin : setRouteDestination)(point);
    setSelectedRouteIndex(0);
    setRoutePickRole(role === "origin" && !routeDestination ? "destination" : null);
  }, [routeDestination]);
  const handleRouteMapPick = useCallback((latlng: L.LatLng) => {
    if (routePickRole) pickEndpoint(routePickRole, { code: `pin-${routePickRole}`, label: `${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)}`, lat: latlng.lat, lng: latlng.lng });
  }, [pickEndpoint, routePickRole]);
  const swapRoute = () => { setRouteOrigin(routeDestination); setRouteDestination(routeOrigin); setSelectedRouteIndex(0); };
  const resetMapView = () => { setCanReset(false); setStatus(null); clearRoute(); setResetToken((token) => token + 1); };

  const mappedCounts = useMemo(() => routedPoints.reduce<Record<MapStatus, number>>((result, point) => { result[point.status] += 1; return result; }, { Active: 0, Inactive: 0, Closed: 0, Prospect: 0 }), [routedPoints]);
  const markerPoints = useMemo(() => status ? routedPoints.filter((point) => point.status === status) : routedPoints, [status, routedPoints]);
  const activePoints = useMemo(() => points.filter((point) => point.status === "Active"), [points]);

  return (
    <ChartCard title={view === "markers" ? "Outlet coverage" : "Outlet territory"}>
      <div className="cov">
        {view === "markers" ? <div className="cov-tiles">
          {STATUS_ORDER.map((name) => {
            const mapped = mappedCounts[name], total = mapped + (routeActive ? 0 : unmapped[name]);
            const percentage = total > 0 ? Math.round((mapped / total) * 100) : 0;
            return <button key={name} type="button" aria-pressed={status === name} title={STATUS_DEFINITIONS[name]} onClick={() => setStatus(status === name ? null : name)} className={`cov-tile ${status && status !== name ? "dim" : ""}`}>
              <svg viewBox="0 0 40 40" className="cov-ring" role="progressbar" aria-label={`${name} outlets mapped`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}>
                <circle cx="20" cy="20" r="16" fill="none" stroke={`${COLORS[name]}26`} strokeWidth="6" />
                {total > 0 ? <circle cx="20" cy="20" r="16" fill="none" stroke={COLORS[name]} strokeWidth="6" strokeLinecap="round" pathLength="100" strokeDasharray={`${percentage} 100`} /> : null}
              </svg>
              <span className="cov-tile-text">
                <span className="cov-tile-name">{name}</span>
                <span className="cov-tile-count"><b style={{ color: COLORS[name] }}>{mapped.toLocaleString("en-US")}</b><i>/</i><em>{total.toLocaleString("en-US")}</em></span>
              </span>
            </button>;
          })}
        </div> : null}
        <div className="cov-frame">
          {view === "markers"
            ? <LeafletOutletMap points={markerPoints} branchLocations={branchLocations} resetToken={resetToken} onCanResetChange={setCanReset}
              routeMode={routeMode} routePickRole={routePickRole} routeOrigin={routeOrigin} routeDestination={routeDestination} routeAlternatives={routeAlternatives}
              routeSummaries={routeSummaries} selectedRouteIndex={resolvedRouteIndex} routeBufferKm={routeBufferKm} onRouteAlternativeSelect={setSelectedRouteIndex} onRouteMapPick={handleRouteMapPick} />
            : <TerritoryMap points={activePoints}branchLocations={branchLocations} selectedTerritoryKey={selectedTerritoryKey} onSelectTerritory={toggleTerritory} />}
          {view === "markers" && !routeCardOpen ? <button type="button" className="cov-pill cov-pill-route" aria-label="Plan a route" onClick={() => { setRouteMode(true); setRouteCardOpen(true); if (!routeOrigin) setRoutePickRole("origin"); }}><Glyph name="route" />Route</button> : null}
          {view === "markers" && routeCardOpen ? <div className="cov-route" role="dialog" aria-label="Plan a route">
            <div className="cov-route-head">
              <div>
                <div className="cov-route-title"><Glyph name="navigation" />Plan a route</div>
                <p>{routePickRole === "origin" ? "Search or click the map to set starting point (A)."
                  : routePickRole === "destination" ? "Search or click the map to set destination (B)."
                    : routeAlternatives.length > 1 ? "Click another route to compare." : "Pick a starting point and destination to filter outlets near the road."}</p>
              </div>
              <div className="cov-route-icons">
                <button type="button" onClick={() => setRouteCardOpen(false)} aria-label="Collapse route card"><Glyph name="collapse" /></button>
                <button type="button" onClick={clearRoute} aria-label="Close route mode"><Glyph name="x" /></button>
              </div>
            </div>
            <div className="cov-route-row">
              <div className="cov-seg cov-seg-sm" role="group" aria-label="Travel mode">
                {(["car", "motorcycle"] as const).map((mode) => (
                  <button key={mode} type="button" aria-pressed={travelMode === mode} className={travelMode === mode ? "on" : ""} onClick={() => { setSelectedRouteIndex(0); setTravelMode(mode); }}>
                    <Glyph name={mode === "car" ? "car" : "bike"} />{mode === "car" ? "Car" : "Motorcycle"}
                  </button>
                ))}
              </div>
            </div>
            <div className="cov-route-stops">
              <RouteSearch role="origin" points={points} branchLocations={branchLocations} selected={routeOrigin} active={routePickRole === "origin"} onActivate={() => setRoutePickRole("origin")} onSelect={(point) => pickEndpoint("origin", point)} />
              <RouteSearch role="destination" points={points} branchLocations={branchLocations} selected={routeDestination} active={routePickRole === "destination"} onActivate={() => setRoutePickRole("destination")} onSelect={(point) => pickEndpoint("destination", point)} />
            </div>
            {routeAlternatives.length > 1 ? <div className="cov-route-alts" role="group" aria-label="Route options">
              {routeAlternatives.map((alternative, index) => (
                <button key={alternative.index} type="button" aria-pressed={resolvedRouteIndex === index} className={resolvedRouteIndex === index ? "on" : ""} onClick={() => setSelectedRouteIndex(index)}>
                  <span><b>{index === 0 ? "Recommended" : `Route ${index + 1}`}</b><i>{(alternativeOutletCounts[index] ?? 0).toLocaleString("en-US")} outlets</i></span>
                  <span className="r"><b>{formatRouteDuration(alternative.durationSeconds)}</b><i>{formatRouteDistance(alternative.distanceMeters)}</i></span>
                </button>
              ))}
            </div> : null}
            <div className="cov-route-row">
              <div className="cov-seg cov-seg-sm" role="group" aria-label="Corridor width">
                {ROUTE_BUFFER_KM_OPTIONS.map((value) => <button key={value} type="button" aria-pressed={routeBufferKm === value} className={routeBufferKm === value ? "on" : ""} onClick={() => setRouteBufferKm(value)}>{value} km</button>)}
              </div>
              <button type="button" className="cov-route-swap" onClick={swapRoute} disabled={!routeOrigin && !routeDestination}><Glyph name="swap" />Swap</button>
            </div>
          </div> : null}
          {view === "markers" && (canReset || routeMode || status) ? <button type="button" className="cov-pill cov-pill-reset" aria-label="Reset map view" onClick={resetMapView}><Glyph name="reset" />Reset view</button> : null}
        </div>
      </div>
    </ChartCard>
  );
}

// Fixed sample outlets in real regencies, so both views have something to show
function rng(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
const SAMPLE_BRANCHES: BranchLocation[] = [
  { branchId: "SBY", branchName: "Surabaya", name: "Surabaya branch office", address: "Jl. Raya Darmo 41", city: "Kota Surabaya", province: "Jawa Timur", lat: -7.2930, lng: 112.7340 },
  { branchId: "MLG", branchName: "Malang", name: "Malang branch office", address: "Jl. Ijen 12", city: "Kota Malang", province: "Jawa Timur", lat: -7.9666, lng: 112.6326 },
  { branchId: "KDR", branchName: "Kediri", name: "Kediri branch office", address: "Jl. Brawijaya 8", city: "Kota Kediri", province: "Jawa Timur", lat: -7.8480, lng: 112.0178 },
  { branchId: "SMR", branchName: "Semarang", name: "Semarang branch office", address: "Jl. Pandanaran 27", city: "Kota Semarang", province: "Jawa Tengah", lat: -6.9932, lng: 110.4203 },
  { branchId: "TNG", branchName: "Tangerang", name: "Tangerang branch office", address: "Jl. Jenderal Sudirman 5", city: "Kota Tangerang", province: "Banten", lat: -6.1783, lng: 106.6319 },
  { branchId: "BLI", branchName: "Bali", name: "Bali branch office", address: "Jl. Teuku Umar 90", city: "Kota Denpasar", province: "Bali", lat: -8.6705, lng: 115.2126 },
  { branchId: "MDN", branchName: "Medan", name: "Medan branch office", address: "Jl. Gatot Subroto 33", city: "Kota Medan", province: "Sumatera Utara", lat: 3.5952, lng: 98.6722 },
  { branchId: "MKS", branchName: "Makassar", name: "Makassar branch office", address: "Jl. Pettarani 14", city: "Kota Makassar", province: "Sulawesi Selatan", lat: -5.1477, lng: 119.4327 },
];
export function sampleCoverage() {
  const random = rng(7), year = new Date().getFullYear();
  const byId = new Map(SAMPLE_BRANCHES.map((b) => [b.branchId, b]));
  // city, province, centre, branch id, outlet count, a second branch that also serves some outlets
  const cities: Array<[string, string, number, number, string, number, string?]> = [
    ["Kota Surabaya", "Jawa Timur", -7.2575, 112.7521, "SBY", 16, "MLG"], ["Kabupaten Sidoarjo", "Jawa Timur", -7.4478, 112.7183, "SBY", 8],
    ["Kota Malang", "Jawa Timur", -7.9666, 112.6326, "MLG", 12, "SBY"], ["Kabupaten Jember", "Jawa Timur", -8.1845, 113.6681, "MLG", 7, "SBY"],
    ["Kota Kediri", "Jawa Timur", -7.8480, 112.0178, "KDR", 8], ["Kota Semarang", "Jawa Tengah", -6.9932, 110.4203, "SMR", 12],
    ["Kota Surakarta", "Jawa Tengah", -7.5666, 110.8167, "KDR", 7, "SMR"], ["Kota Jakarta Selatan", "DKI Jakarta", -6.2615, 106.8106, "TNG", 14],
    ["Kota Tangerang", "Banten", -6.1783, 106.6319, "TNG", 9], ["Kota Denpasar", "Bali", -8.6705, 115.2126, "BLI", 10],
    ["Kota Medan", "Sumatera Utara", 3.5952, 98.6722, "MDN", 11], ["Kota Makassar", "Sulawesi Selatan", -5.1477, 119.4327, "MKS", 10],
  ];
  const points: MapPoint[] = [];
  cities.forEach(([city, province, lat, lng, branchId, count, secondId]) => {
    for (let i = 0; i < count; i++) {
      const r = random(), status: MapStatus = r < 0.62 ? "Active" : r < 0.78 ? "Inactive" : r < 0.86 ? "Closed" : "Prospect";
      const branches = [branchId, ...(secondId && random() < 0.3 ? [secondId] : [])].map((id): MapBranch => ({ branchId: id, branchName: byId.get(id)!.branchName, revenue: Math.round(40e6 + random() * 900e6) }));
      const code = `${branchId}-${String(points.length + 1).padStart(3, "0")}`;
      const hospital = random() < 0.6;
      points.push({
        code, customerId: status === "Prospect" ? null : `CUST-${code}`, name: `${hospital ? "RS" : "Klinik"} ${city.replace(/^(Kota|Kabupaten) /, "")} ${i + 1}`,
        customerName: status === "Prospect" ? null : `${hospital ? "RS" : "Klinik"} ${city.replace(/^(Kota|Kabupaten) /, "")} ${i + 1}`, status,
        lat: lat + (random() - 0.5) * 0.12, lng: lng + (random() - 0.5) * 0.12, province, city, address: `Jl. Contoh No. ${10 + Math.floor(random() * 90)}, ${city}`,
        hospitalClass: hospital ? ["Class A", "Class B", "Class C", "Class D"][Math.floor(random() * 4)] : "Clinic", hospitalType: hospital ? "Hospital (General)" : "Clinic",
        bedCount: hospital ? 40 + Math.floor(random() * 400) : null, revenue: status === "Prospect" ? 0 : branches.reduce((t, b) => t + b.revenue, 0), revenueYear: year,
        lastActive: status === "Prospect" ? null : `${year}-${String(1 + Math.floor(random() * 9)).padStart(2, "0")}-${String(1 + Math.floor(random() * 27)).padStart(2, "0")}`,
        branches: status === "Prospect" ? [] : branches,
      });
    }
  });
  return { points, branchLocations: SAMPLE_BRANCHES, unmapped: { Active: 6, Inactive: 3, Closed: 2, Prospect: 0 } satisfies Record<MapStatus, number>, firstYear: year - 1, secondYear: year };
}
