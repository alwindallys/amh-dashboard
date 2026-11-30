// Dev only: a stand-in for amh's sidebar (same classes and icons as amh's Shell) so the pages of this app can be walked through locally
import { useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import type { PageMenu } from "./contract";

// Other applications are listed as amh lists them, but only this one runs here
const OTHERS: { name: string; icon: IconName }[] = [{ name: "Work", icon: "work" }, { name: "ERP", icon: "erp" }];

export function DevSidebar({ route, menu, navigate }: { route: string; menu?: PageMenu; navigate: (to: string) => void }) {
  // What the person opened or closed by hand, by route
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState(true);
  const link = (label: string, to: string, current?: boolean) => (
    <a href={to} className="item" aria-current={current ? "page" : undefined} onClick={(e) => { e.preventDefault(); navigate(to); }}><span>{label}</span></a>
  );
  const chevron = (name: string, isOpen: boolean, toggle: () => void) => (
    <button type="button" className="chev" aria-expanded={isOpen} aria-label={`Pages: ${name}`} onClick={toggle}><Icon name="down" /></button>
  );
  return (
    <>
      <div className="side-resize" aria-hidden="true" />
      <div className="side-inner">
        <nav className="nav" aria-label="Main">
          <div className="sec" style={{ marginTop: 0 }}>
            <div className="sec-h"><span>Applications</span></div>
            <ul className="list">
              <li className="li">
                <a href="/" className="item" onClick={(e) => { e.preventDefault(); setOpen(true); navigate("/"); }}><Icon name="dashboard" /><span>Dashboard</span></a>
                {chevron("Dashboard", open, () => setOpen(!open))}
                {open && (
                  <ul className="list pages">
                    {menu?.pages.map((p) => {
                      const within = !!p.subpages?.some((sub) => sub.current);
                      const isOpen = chosen[p.route] ?? (!!p.current || within);
                      return (
                        <li className="li" key={p.route}>
                          {link(p.label, p.route, within ? !isOpen : p.current)}
                          {!!p.subpages?.length && chevron(p.label, isOpen, () => setChosen({ ...chosen, [p.route]: !isOpen }))}
                          {isOpen && !!p.subpages?.length && (
                            <ul className="list pages">{p.subpages.map((sub) => <li className="li" key={sub.route}>{link(sub.label, sub.route, sub.current)}</li>)}</ul>
                          )}
                        </li>
                      );
                    })}
                    {/* Dev only: amh does not list Trace, so this is the way to it here */}
                    <li className="li">{link("Trace", "/trace", /^\/trace(\/|$)/.test(route.split(/[?#]/)[0]))}</li>
                  </ul>
                )}
              </li>
              {OTHERS.map((a) => (
                <li className="li" key={a.name}><a className="item" aria-disabled="true" title="Not running in this local shell" style={{ opacity: 0.5, cursor: "default" }} onClick={(e) => e.preventDefault()}><Icon name={a.icon} />{a.name}</a></li>
              ))}
            </ul>
          </div>
        </nav>
      </div>
    </>
  );
}
