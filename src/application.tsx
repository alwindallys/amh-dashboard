import { useEffect, useRef, useState } from "react";
import leafletCss from "leaflet/dist/leaflet.css?inline";
import clusterCss from "leaflet.markercluster/dist/MarkerCluster.css?inline";
import tailwindCss from "./ui/tailwind.css?inline";
import appCss from "./app/app.css?inline";
import coverageCss from "./app/coverage.css?inline";
import stockCss from "./app/stock.css?inline";
import traceCss from "./trace/trace.css?inline";
import App from "./app/App";
import { slide } from "./app/slide";
import { PortalContainer } from "./lib/portal";
import type { RemoteContext } from "./contract";

export const contractVersion = 1;
export const applicationId = "dashboard";
// Everything lives in the shadow root. The app's own sheets sit in the `app` layer (declared by tailwind.css, below its utilities), so a shadcn utility wins over an element rule
export const styles = [tailwindCss, "@layer app {", leafletCss, clusterCss, appCss, coverageCss, stockCss, traceCss, "}"].join("\n");
// @property is ignored inside a shadow root, and Tailwind's --tw-* defaults (shadows, rings, borders) and the trace dwell ring's --p depend on it: register them on the page once
if (typeof document !== "undefined") {
  const css = (tailwindCss + traceCss).match(/@property[^{]+\{[^}]*\}/g)?.join("\n");
  if (css) document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
}

export default function Application({ context }: { context: RemoteContext }) {
  const box = useRef<HTMLDivElement>(null), fit = useRef<HTMLDivElement>(null), [portal, setPortal] = useState<HTMLElement | null>(null);
  // On a narrow window amh opens its sidebar by sliding the page aside, which pushes the right part off screen: lay out in the part that is still visible,
  // measured on every frame of the slide so the width eases along with it. Written straight to the style so the app does not re-render per frame.
  // shortcut: any transform transition in amh's page starts the loop (it only measures), narrow it if one ever runs for long
  useEffect(() => {
    let running = 0, raf = 0;
    const measure = () => {
      const r = box.current!.getBoundingClientRect(), visible = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
      fit.current!.style.maxWidth = visible < r.width - 1 ? Math.max(0, visible) + "px" : "";
    };
    const tick = () => { measure(); raf = running ? requestAnimationFrame(tick) : 0; };
    const start = (e: Event) => { if ((e as TransitionEvent).propertyName === "transform") { running++; if (!raf) tick(); } };
    const stop = (e: Event) => { if ((e as TransitionEvent).propertyName === "transform") running = Math.max(0, running - 1); };
    measure();
    addEventListener("resize", measure);
    addEventListener("transitionrun", start, true);
    addEventListener("transitionend", stop, true);
    addEventListener("transitioncancel", stop, true);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", measure);
      removeEventListener("transitionrun", start, true);
      removeEventListener("transitionend", stop, true);
      removeEventListener("transitioncancel", stop, true);
    };
  }, []);
  useEffect(() => slide(box.current!), []);
  // the portal element sits beside the app's box, not inside it: popovers are position: fixed, and amh's sidebar slide can move the box
  return (
    <PortalContainer.Provider value={portal}>
      <div ref={box}><div ref={fit}><App context={context} /></div></div>
      <div ref={setPortal} />
    </PortalContainer.Provider>
  );
}
