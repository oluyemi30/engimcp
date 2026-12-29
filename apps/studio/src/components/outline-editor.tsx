"use client";

import { useRef, useState } from "react";
import { ARROWS, spot } from "@/lib/board";
import type { Pair } from "@/lib/design";
import { NumberField } from "./number-field";

const W = 340, H = 260;
/** Steps on the paper that people read easily: 1, 2 or 5 times a power of ten. */
const nice = (v: number) => { const p = 10 ** Math.floor(Math.log10(v)); return ([1, 2, 5].find((k) => k * p >= v) ?? 10) * p; };

/** An outline made of points. Drag a point, press a plus to add one, or type its place. `spun` draws the middle line that it turns round. */
export function OutlineEditor({ points, set, axes, spun = false }: { points: Pair[]; set: (p: Pair[], live?: boolean) => void; axes: [string, string]; spun?: boolean }) {
  const svg = useRef<SVGSVGElement>(null), [held, setHeld] = useState<number | null>(null), [chosen, setChosen] = useState(0), at = Math.min(chosen, points.length - 1);
  const fit = () => { const xs = [...points.map((p) => p[0]), ...(spun ? [0] : [])], ys = points.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min((W - 60) / Math.max(x1 - x0, 1), (H - 60) / Math.max(y1 - y0, 1)); return { k, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }; };
  const [view, setView] = useState(fit), seen = held === null ? fit() : view, grid = nice(18 / seen.k), snap = nice(4 / seen.k); // the paper keeps still while a point is dragged
  const x = (v: number) => W / 2 + (v - seen.cx) * seen.k, y = (v: number) => H / 2 - (v - seen.cy) * seen.k, tidy = (v: number) => Number((Math.round(v / snap) * snap).toFixed(4)), out = (v: number) => (spun ? Math.max(0, v) : v);
  const move = (i: number, p: Pair, live = false) => set(points.map((q, n) => (n === i ? [out(p[0]), p[1]] : q)), live);
  const lines = (mid: number, size: number) => { const from = Math.ceil((mid - size / 2 / seen.k) / grid), to = Math.floor((mid + size / 2 / seen.k) / grid); return Array.from({ length: Math.max(0, Math.min(80, to - from + 1)) }, (_, i) => (from + i) * grid); };
  const add = (i: number) => { const a = points[i]!, b = points[(i + 1) % points.length]!; set([...points.slice(0, i + 1), [Number(((a[0] + b[0]) / 2).toFixed(3)), Number(((a[1] + b[1]) / 2).toFixed(3))], ...points.slice(i + 1)]); setChosen(i + 1); };
  return (
    <div className="space-y-3">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Outline" className="block w-full touch-none select-none rounded-panel border border-line bg-paper"
        onPointerMove={(e) => { if (held === null) return; const [px, py] = spot(svg.current!, e); move(held, [tidy(seen.cx + (px - W / 2) / seen.k), tidy(seen.cy - (py - H / 2) / seen.k)], true); }} onPointerUp={() => { if (held !== null) { setHeld(null); set(points); } }} onPointerCancel={() => setHeld(null)}>
        <g className="stroke-line" strokeWidth={1}>{lines(seen.cx, W).map((v) => <line key={`x${v}`} x1={x(v)} x2={x(v)} y1={0} y2={H} strokeWidth={v === 0 ? 2 : 1} />)}{lines(seen.cy, H).map((v) => <line key={`y${v}`} y1={y(v)} y2={y(v)} x1={0} x2={W} strokeWidth={v === 0 ? 2 : 1} />)}</g>
        {spun && <line x1={x(0)} x2={x(0)} y1={0} y2={H} className="stroke-orange" strokeWidth={2} strokeDasharray="10 4 2 4" />}
        <polygon points={points.map(([a, b]) => `${x(a)},${y(b)}`).join(" ")} className="fill-blue/10 stroke-blue" strokeWidth={2} strokeLinejoin="round" />
        {points.length < 200 && points.map((p, i) => { const q = points[(i + 1) % points.length]!, mx = (x(p[0]) + x(q[0])) / 2, my = (y(p[1]) + y(q[1])) / 2; if (Math.hypot(x(p[0]) - x(q[0]), y(p[1]) - y(q[1])) < 34) return null; return <g key={`m${i}`} role="button" tabIndex={0} aria-label={`Add a point after point ${i + 1}`} className="cursor-pointer" onClick={() => add(i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); add(i); } }}><circle cx={mx} cy={my} r={12} fill="transparent" /><circle cx={mx} cy={my} r={6} className="fill-paper stroke-blue" /><path d={`M${mx - 3} ${my}h6M${mx} ${my - 3}v6`} className="stroke-blue" /></g>; })}
        {points.map((p, i) => <circle key={i} cx={x(p[0])} cy={y(p[1])} r={i === at ? 8 : 6} role="button" tabIndex={0} aria-label={`Point ${i + 1}, ${axes[0]} ${p[0]}, ${axes[1]} ${p[1]}`} aria-pressed={i === at} className={`cursor-grab stroke-paper ${i === at ? "fill-orange" : "fill-ink"}`} strokeWidth={2}
          onPointerDown={(e) => { e.preventDefault(); svg.current!.setPointerCapture(e.pointerId); setView(seen); setHeld(i); setChosen(i); }} onFocus={() => setChosen(i)}
          onKeyDown={(e) => { const d = ARROWS[e.key]; if (d) { e.preventDefault(); move(i, [Number((p[0] + d[0]! * snap).toFixed(4)), Number((p[1] - d[1]! * snap).toFixed(4))]); } if ((e.key === "Delete" || e.key === "Backspace") && points.length > 3) { e.preventDefault(); set(points.filter((_, n) => n !== i)); } }} />)}
      </svg>
      <div className="flex flex-wrap items-end gap-3">
        <NumberField className="w-28" label={`Point ${at + 1}, ${axes[0]}`} value={points[at]![0]} set={(v) => move(at, [v, points[at]![1]])} /><NumberField className="w-28" label={axes[1]} value={points[at]![1]} set={(v) => move(at, [points[at]![0], v])} />
        <button type="button" className="button" disabled={points.length <= 3} onClick={() => { set(points.filter((_, n) => n !== at)); setChosen(Math.max(0, at - 1)); }}>Remove point</button>
      </div>
      <p className="text-soft">Drag a point, or press a plus to add one. One square is {grid} mm.{spun ? " The orange line is the middle that it spins round." : ""}</p>
    </div>
  );
}
