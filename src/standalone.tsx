// Dev only: mounts the app the way amh does (app and header controls in shadow roots) with a fake context
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import "react/jsx-runtime"; // only libraries (Radix) use it in dev; loaded here so the wait below covers it
import { DevSidebar } from "./devshell";
import Application, { applicationId, styles } from "./application";
import type { Breadcrumb, PageMenu, RemoteContext } from "./contract";
// amh's own stylesheet and header title (served from ../amh, see vite.config.ts)
import "@/client/globals.css";
import { HeadTitle } from "@/components/head-title";

const shadow = (id: string) => {
  const host = document.getElementById(id)!;
  // Hot reload re-runs this file on the same page, so start from a clean root
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  root.replaceChildren();
  const style = document.createElement("style");
  style.textContent = styles;
  root.append(style);
  return root;
};
const header = shadow("header-slot");
const app = shadow("app");
// amh marks the application host so the page background applies
(app.host as HTMLElement).dataset.application = "";
const mount = document.createElement("div");
app.append(mount);


// Opened as /standalone.html, the app starts at its home
const here = () => (location.pathname.endsWith(".html") ? "/" : location.pathname) + location.search + location.hash;

function Standalone() {
  const [route, setRoute] = useState(here);
  const [menu, setMenu] = useState<PageMenu>();
  useEffect(() => {
    const pop = () => setRoute(here());
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, []);
  const [context] = useState<Omit<RemoteContext, "route">>(() => ({
    applicationId,
    basePath: "",
    authentication: { subject: "dev", issuer: "dev", displayName: "Developer" },
    signal: new AbortController().signal,
    navigate: (to: string, o?: { replace?: boolean }) => {
      history[o?.replace ? "replaceState" : "pushState"](null, "", to);
      setRoute(to);
    },
    platform: (d: string) => console.info("platform", d),
    breadcrumbs: (items: Breadcrumb[]) => {
      setMenu([...items].reverse().find((c) => c.menu)?.menu);
      w.crumbsRoot?.render(<HeadTitle path={["Dashboard", ...items.map((i) => i.label)]} links={items.length ? ["/", ...items.slice(0, -1).map((i) => i.route)] : undefined} go={(to) => context.navigate(to)} />);
    },
    header,
    searchPages: (items: unknown) => console.info("searchPages", items),
    beforeLeave: () => {},
    failure: (r: string) => console.warn("failure", r),
  }));
  return (
    <>
      {createPortal(<DevSidebar route={route} menu={menu} navigate={(to) => context.navigate(to)} />, document.getElementById("side")!)}
      <Application context={{ ...context, route } as RemoteContext} />
    </>
  );
}

// amh's sidebar slides the page aside; it starts closed on a phone
const shell = document.getElementById("shell")!, toggle = document.getElementById("side-toggle")!;
const setSide = (open: boolean) => { shell.dataset.side = open ? "open" : "hidden"; toggle.setAttribute("aria-expanded", String(open)); };
setSide(!matchMedia("(max-width: 860px)").matches);
toggle.onclick = () => setSide(shell.dataset.side !== "open");

// The federation dev proxy and hot reload can run this file twice; an old copy would keep its header controls next to the new one's
const w = window as { dashboardRoot?: ReturnType<typeof createRoot>; crumbsRoot?: ReturnType<typeof createRoot> };
w.dashboardRoot?.unmount();
w.crumbsRoot?.unmount();
w.crumbsRoot = createRoot(document.getElementById("crumbs")!);
w.dashboardRoot = createRoot(mount);
// Module Federation fills shared modules in after import; drawing sooner left the page blank ("jsx is not a function")
await Promise.all((globalThis as { __mf_module_cache__?: { pendingShareLoads?: Promise<unknown>[] } }).__mf_module_cache__?.pendingShareLoads ?? []);
w.dashboardRoot.render(<Standalone />);
