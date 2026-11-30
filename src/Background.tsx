// Port of amhinsight's LoginBackgroundPaths variant="app": gradients, glow orbs and animated neural / geometric lines
import { useEffect, useMemo, useState } from "react";

const GEOMETRIC = Array.from({ length: 18 }, (_, i) => {
  const x = 90 + (i % 6) * 220, y = 80 + Math.floor(i / 6) * 180;
  const w = 120 + ((i * 13) % 32), h = 68 + ((i * 11) % 30);
  return {
    id: `geo-${i}`, d: `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`,
    duration: `${7 + (i % 5) * 1.2}s`, delay: `${(i % 7) * -0.9}s`, opacity: 0.16 + (i % 4) * 0.05,
    color: i % 2 === 0 ? "var(--bg-path-primary)" : "var(--bg-path-accent)",
  };
});

const NODES = [
  [120, 120], [260, 180], [420, 110], [560, 230], [760, 150], [980, 240], [1160, 120], [1320, 210],
  [200, 360], [380, 430], [610, 360], [840, 450], [1060, 380], [1280, 470],
  [140, 620], [340, 690], [590, 620], [810, 720], [1080, 650], [1320, 740],
];
const LINKS = [
  [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [2, 9], [3, 10], [4, 11], [5, 11], [6, 12], [7, 13], [8, 14],
  [9, 10], [10, 11], [11, 12], [12, 13], [13, 14], [9, 15], [10, 16], [11, 17], [12, 18], [13, 19], [14, 20],
  [15, 16], [16, 17], [17, 18], [18, 19], [19, 20],
];
const NEURAL = LINKS.map(([a, b], i) => {
  const [x1, y1] = NODES[a - 1], [x2, y2] = NODES[b - 1];
  return {
    id: `${a}-${b}`, d: `M ${x1} ${y1} L ${x2} ${y2}`, duration: `${5.5 + (i % 5)}s`, delay: `${(i % 8) * -0.7}s`, opacity: 0.18 + (i % 4) * 0.06,
    color: i % 3 === 0 ? "var(--bg-path-primary)" : i % 3 === 1 ? "var(--bg-path-secondary)" : "var(--bg-path-accent)",
  };
});

export function Background() {
  const [pattern, setPattern] = useState<"neural" | "geometric">("neural");
  useEffect(() => {
    const timer = window.setInterval(() => setPattern((p) => (p === "neural" ? "geometric" : "neural")), 10000);
    return () => window.clearInterval(timer);
  }, []);
  const nodes = useMemo(() => NODES.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.8" className="bg-node" style={{ fill: i % 3 === 0 ? "var(--bg-node-accent)" : "var(--bg-node-primary)", animationDelay: `${(i % 6) * -0.8}s` }} />), []);
  return <div className="app-bg" aria-hidden="true">
    <div className="bg-wash" />
    <div className="bg-veil" />
    <div className="bg-center" />
    <div className="bg-lines">
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none" className={pattern === "geometric" ? "on" : ""}>
        {GEOMETRIC.map((p) => <path key={p.id} d={p.d} stroke={p.color} strokeWidth="1" strokeLinecap="round" className="bg-geo" style={{ animationDuration: p.duration, animationDelay: p.delay, opacity: p.opacity }} />)}
      </svg>
      <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none" className={pattern === "neural" ? "on" : ""}>
        {NEURAL.map((p) => <path key={p.id} d={p.d} stroke={p.color} strokeWidth="0.8" strokeLinecap="round" className="bg-neu" style={{ animationDuration: p.duration, animationDelay: p.delay, opacity: p.opacity }} />)}
        {nodes}
      </svg>
    </div>
    <div className="bg-orb bg-orb-1" /><div className="bg-orb bg-orb-2" /><div className="bg-orb bg-orb-3" /><div className="bg-orb bg-orb-4" />
  </div>;
}
