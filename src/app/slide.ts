// Every segmented toggle (.seg and .k-seg) slides one tint pill to the chosen button instead of each button filling by itself.
// The pill is the toggle's ::before (app.css), moved by the variables set here, so the toggles keep their markup and need no shared component.
const SEG = ".seg, .k-seg";

export function slide(root: HTMLElement) {
  const ro = new ResizeObserver((l) => l.forEach((e) => place(e.target as HTMLElement)));
  function place(s: HTMLElement) {
    const on = s.querySelector<HTMLElement>(':scope > button[aria-pressed="true"]');
    if (!on && !s.hasAttribute("data-pill")) return;
    if (on && !on.offsetWidth) return; // hidden: the resize observer comes back when it shows
    const coming = !!on && s.hasAttribute("data-none"); // from nothing chosen: fade in where it is, do not travel from the old place
    if (!s.hasAttribute("data-pill") || coming) s.removeAttribute("data-glide");
    if (on) {
      s.style.setProperty("--px", on.offsetLeft + "px");
      s.style.setProperty("--py", on.offsetTop + "px");
      s.style.setProperty("--pw", on.offsetWidth + "px");
      s.style.setProperty("--ph", on.offsetHeight + "px");
      s.style.setProperty("--pr", getComputedStyle(on).borderRadius);
    }
    s.toggleAttribute("data-pill", true);
    s.toggleAttribute("data-none", !on);
    ro.observe(s);
    if (!s.hasAttribute("data-glide")) requestAnimationFrame(() => requestAnimationFrame(() => s.setAttribute("data-glide", ""))); // after the first paint, so nothing glides in on load
  }
  const all = () => root.querySelectorAll<HTMLElement>(SEG).forEach(place);
  const mo = new MutationObserver((l) => {
    const todo = new Set<HTMLElement>();
    for (const m of l) {
      if (m.type === "attributes") { const s = (m.target as HTMLElement).closest<HTMLElement>(SEG); if (s) todo.add(s); }
      else m.addedNodes.forEach((n) => { if (n instanceof HTMLElement) { if (n.matches(SEG)) todo.add(n); n.querySelectorAll<HTMLElement>(SEG).forEach((s) => todo.add(s)); } });
    }
    todo.forEach(place);
  });
  mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-pressed"] });
  all();
  return () => { mo.disconnect(); ro.disconnect(); };
}
