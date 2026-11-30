import { useEffect, useRef, useState } from "react";
import { PANEL } from "./panels";

// The real panel drawn at a fixed size and scaled to the card, so it cannot be clicked; it mounts once the card is near the screen, so a long library does not start every map at once
export function Thumb({ id }: { id: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false), [k, setK] = useState(0);
  useEffect(() => {
    const el = box.current!;
    const fit = new ResizeObserver(() => setK(el.clientWidth / 960));
    const see = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); see.disconnect(); } }, { rootMargin: "200px" });
    fit.observe(el); see.observe(el);
    return () => { fit.disconnect(); see.disconnect(); };
  }, []);
  return <div ref={box} className="pt" aria-hidden="true">{on && <div className="pt-stage" inert style={{ transform: `scale(${k})` }}>{PANEL[id].render()}</div>}</div>;
}
