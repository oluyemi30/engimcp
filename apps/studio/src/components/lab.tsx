"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { runTool } from "@/lib/actions";
import { spot } from "@/lib/board";
import { quantity } from "@/lib/format";
import { gears, path, pidKick, pidStep, reach, rk4, type Sim, SIMS, springNumbers, springStep, type State } from "@/lib/lab";
import type { ToolResult } from "@/lib/types";
import { ResultSheet } from "./result-sheet";

type V = Record<string, number>;
type Facts = [string, string][];
interface ViewProps { v: V; running: boolean; again: number; set: (more: V) => void }
const W = 720, H = 400;

/** Calls back with the seconds since the last picture, and stops while another tab is open. */
function useFrames(running: boolean, act: (dt: number) => void) {
  const latest = useRef(act);
  useEffect(() => { latest.current = act; });
  useEffect(() => {
    if (!running) return;
    let id = 0, last = 0;
    const frame = (t: number) => { if (last) latest.current(Math.min(0.05, (t - last) / 1000)); last = t; id = requestAnimationFrame(frame); };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [running]);
}
const Stage = ({ label, children, ...rest }: { label: string; children: React.ReactNode } & React.SVGProps<SVGSVGElement>) => <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="drawing-grid block w-full select-none rounded-panel border border-line" fontSize={15} {...rest}>{children}</svg>;

/** Trapezium teeth are enough to see the mesh. The tool has the real involute numbers. */
function wheel(teeth: number, pitch: number) {
  const m = (2 * pitch) / teeth, out = pitch + m, root = pitch - 1.2 * m, step = (2 * Math.PI) / teeth;
  return Array.from({ length: teeth }, (_, i) => ([[root, -0.3], [pitch, -0.25], [out, -0.12], [out, 0.12], [pitch, 0.25], [root, 0.3]] as const).map(([r, a]) => `${(r * Math.cos((i + a) * step)).toFixed(2)} ${(r * Math.sin((i + a) * step)).toFixed(2)}`).join("L")).join("L");
}
function Gears({ v, running, again }: ViewProps) {
  const [angle, setAngle] = useState(0), { ratio } = gears(v), scale = Math.min(300 / (v.z1! + v.z2!), 170 / Math.max(v.z1!, v.z2!)), r1 = v.z1! * scale, r2 = v.z2! * scale, x1 = 360 - (r2 + r1) / 2 - (r2 - r1) / 2, x2 = x1 + r1 + r2;
  useFrames(running, (dt) => setAngle((a) => a + v.n! * 6 * dt));
  useEffect(() => { setAngle(0); }, [again]); // eslint-disable-line react-hooks/set-state-in-effect
  const shift = 180 + 180 / v.z2!, a = useMemo(() => wheel(v.z1!, r1), [v.z1, r1]), b = useMemo(() => wheel(v.z2!, r2), [v.z2, r2]);
  const gear = (x: number, d: string, turn: number, r: number, fill: string) => <g transform={`translate(${x} 200) rotate(${turn})`}><path d={`M${d}Z`} fill={fill} stroke="var(--color-ink)" strokeWidth={1.5} /><circle r={r * 0.14 + 3} fill="var(--color-day)" stroke="var(--color-ink)" strokeWidth={2} /><path d={`M${r * 0.3} 0H${r * 0.7}`} stroke="var(--color-ink)" strokeWidth={5} strokeLinecap="round" /></g>;
  return <Stage label={`A gear of ${v.z1} teeth turns one of ${v.z2} teeth, ${ratio.toFixed(2)} times slower`}>{gear(x1, a, angle, r1, "var(--color-orange)")}{gear(x2, b, shift - angle / ratio, r2, "var(--color-line)")}</Stage>;
}

function Arm({ v, running, set }: ViewProps) {
  const svg = useRef<SVGSVGElement>(null), hold = useRef(false), [side, setSide] = useState<1 | -1>(1);
  const x = v.x ?? 300, y = v.y ?? 250, want = reach(v.a!, v.b!, x, y, side), [now, setNow] = useState({ s: want.shoulder, e: want.elbow });
  useFrames(running, (dt) => setNow((p) => { const k = Math.min(1, dt * 7), turn = Math.atan2(Math.sin(want.shoulder - p.s), Math.cos(want.shoulder - p.s)); return Math.abs(turn) + Math.abs(want.elbow - p.e) < 1e-4 ? p : { s: p.s + turn * k, e: p.e + (want.elbow - p.e) * k }; }));
  const u = 0.42, ox = 360, oy = 330, s = running ? now.s : want.shoulder, e = running ? now.e : want.elbow, ex = ox + v.a! * u * Math.cos(s), ey = oy - v.a! * u * Math.sin(s), hx = ex + v.b! * u * Math.cos(s + e), hy = ey - v.b! * u * Math.sin(s + e);
  const go = (p: React.PointerEvent) => { const [px, py] = spot(svg.current!, p); set({ x: Math.round((px - ox) / u), y: Math.round((oy - py) / u) }); };
  return (
    <div className="space-y-3">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Robot arm" className="drawing-grid block w-full touch-none select-none rounded-panel border border-line" onPointerDown={(p) => { hold.current = true; go(p); }} onPointerMove={(p) => { if (hold.current) go(p); }} onPointerUp={() => { hold.current = false; }} onPointerLeave={() => { hold.current = false; }}>
        <circle cx={ox} cy={oy} r={(v.a! + v.b!) * u} fill="var(--color-blue)" fillOpacity={0.06} stroke="var(--color-blue)" strokeDasharray="6 6" /><circle cx={ox} cy={oy} r={Math.abs(v.a! - v.b!) * u} fill="var(--color-day)" stroke="var(--color-blue)" strokeDasharray="6 6" />
        <path d={`M${ox - 46} ${oy + 34}h92l-22-34h-48z`} fill="var(--color-ink)" />
        <g strokeLinecap="round"><path d={`M${ox} ${oy}L${ex} ${ey}`} stroke="var(--color-ink)" strokeWidth={26} /><path d={`M${ox} ${oy}L${ex} ${ey}`} stroke="var(--color-orange)" strokeWidth={20} /><path d={`M${ex} ${ey}L${hx} ${hy}`} stroke="var(--color-ink)" strokeWidth={20} /><path d={`M${ex} ${ey}L${hx} ${hy}`} stroke="var(--color-paper)" strokeWidth={14} /></g>
        {[[ox, oy, 11], [ex, ey, 9], [hx, hy, 6]].map(([cx, cy, r], i) => <circle key={i} cx={cx} cy={cy} r={r} fill="var(--color-ink)" />)}
        <g tabIndex={0} role="button" className="cursor-grab" aria-label={`Target, ${x} mm across and ${y} mm up`} onKeyDown={(k) => { const by = ({ ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] } as Record<string, [number, number]>)[k.key]; if (by) { k.preventDefault(); set({ x: x + by[0], y: y + by[1] }); } }}>
          <circle cx={ox + x * u} cy={oy - y * u} r={18} fill="transparent" /><circle cx={ox + x * u} cy={oy - y * u} r={11} fill="none" stroke={want.can ? "var(--color-green)" : "var(--color-red)"} strokeWidth={3} /><path d={`M${ox + x * u - 17} ${oy - y * u}h34M${ox + x * u} ${oy - y * u - 17}v34`} stroke={want.can ? "var(--color-green)" : "var(--color-red)"} strokeWidth={2} /></g>
      </svg>
      <button type="button" className="button" onClick={() => setSide(side === 1 ? -1 : 1)}>Bend the elbow the other way</button>
    </div>
  );
}

const SPAN = 10;
function Pid({ v, running, again }: ViewProps) {
  const [target, setTarget] = useState(1), sim = useRef<State>([0, 0, 0]), clock = useRef(0), [trace, setTrace] = useState<[number, number, number][]>([]);
  const goal = useRef(0);
  const reset = () => { sim.current = [0, 0, 0]; clock.current = 0; goal.current = 0; setTrace([]); };
  useEffect(() => { sim.current = [0, 0, 0]; clock.current = 0; goal.current = 0; setTrace([]); }, [again]); // eslint-disable-line react-hooks/set-state-in-effect
  useFrames(running, (dt) => {
    if (goal.current !== target) { sim.current = pidKick(v, sim.current, target - goal.current); goal.current = target; }
    const steps = Math.ceil(dt / 0.001);
    for (let i = 0; i < steps; i++) sim.current = rk4(pidStep(v, target), sim.current, dt / steps);
    if (!Number.isFinite(sim.current[0]!) || Math.abs(sim.current[0]!) > 1e4) return reset();
    clock.current += dt;
    setTrace((all) => [...all.filter(([t]) => t > clock.current - SPAN), [clock.current, sim.current[0]!, target]]);
  });
  const end = Math.max(SPAN, trace.at(-1)?.[0] ?? 0), px = (t: number) => 210 + ((t - end + SPAN) / SPAN) * 490, py = (y: number) => 350 - (Math.max(-0.4, Math.min(2.4, y)) / 2) * 260, y = trace.at(-1)?.[1] ?? 0;
  return (
    <div className="space-y-3">
      <Stage label={`The output is ${y.toFixed(2)} and the target is ${target}`}>
        <rect x={40} y={60} width={90} height={300} rx={6} fill="var(--color-paper)" stroke="var(--color-ink)" strokeWidth={2} />
        <path d={`M30 ${py(target)}h110`} stroke="var(--color-green)" strokeWidth={3} strokeDasharray="8 5" /><rect x={46} y={py(y) - 14} width={78} height={28} rx={4} fill="var(--color-orange)" stroke="var(--color-ink)" strokeWidth={2} />
        <text x={85} y={40} textAnchor="middle" fontWeight={600}>Lift</text>
        {[0, 1, 2].map((m) => <g key={m}><line x1={210} x2={700} y1={py(m)} y2={py(m)} stroke="var(--color-line)" /><text x={198} y={py(m) + 5} textAnchor="end" fill="var(--color-soft)">{m}</text></g>)}
        <polyline points={trace.map(([t, , g]) => `${px(t).toFixed(1)},${py(g).toFixed(1)}`).join(" ")} fill="none" stroke="var(--color-green)" strokeWidth={2.5} strokeDasharray="8 5" /><polyline points={trace.map(([t, o]) => `${px(t).toFixed(1)},${py(o).toFixed(1)}`).join(" ")} fill="none" stroke="var(--color-blue)" strokeWidth={3} />
        <text x={455} y={388} textAnchor="middle" fill="var(--color-soft)">the last {SPAN} seconds</text>
      </Stage>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Target">{[0.5, 1, 1.5].map((g) => <button key={g} type="button" className="button aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper" aria-pressed={target === g} onClick={() => setTarget(g)}>Go to {g}</button>)}</div>
    </div>
  );
}

function Spring({ v, running, again }: ViewProps) {
  const svg = useRef<SVGSVGElement>(null), sim = useRef<State>([0.25, 0]), clock = useRef(0), hold = useRef(false), [x, setX] = useState(0.25), [trace, setTrace] = useState<[number, number][]>([]);
  useEffect(() => { sim.current = [0.25, 0]; clock.current = 0; setX(0.25); setTrace([]); }, [again]); // eslint-disable-line react-hooks/set-state-in-effect
  useFrames(running, (dt) => {
    const steps = Math.ceil(dt / 0.001);
    if (!hold.current) for (let i = 0; i < steps; i++) { const t = clock.current + (i * dt) / steps; sim.current = rk4(springStep(v, t), sim.current, dt / steps); }
    clock.current += dt; setX(sim.current[0]!);
    setTrace((all) => [...all.filter(([t]) => t > clock.current - 8), [clock.current, sim.current[0]!]]);
  });
  const mid = 210, py = (d: number) => mid - Math.max(-0.6, Math.min(0.6, d)) * 250, top = 40, block = py(x), size = 44 + v.m! * 1.6, coils = 9, end = Math.max(8, trace.at(-1)?.[0] ?? 0), px = (t: number) => 300 + ((t - end + 8) / 8) * 400;
  const spring = Array.from({ length: coils * 2 + 1 }, (_, i) => `${i ? "L" : "M"}${130 + (i === 0 || i === coils * 2 ? 0 : i % 2 ? 22 : -22)} ${(top + ((block - size / 2 - top) * i) / (coils * 2)).toFixed(1)}`).join("");
  const pull = (e: React.PointerEvent) => { const to = Math.max(-0.5, Math.min(0.5, (mid - spot(svg.current!, e)[1]) / 250)); sim.current = [to, 0]; setX(to); };
  return (
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Mass on a spring" className="drawing-grid block w-full select-none rounded-panel border border-line" fontSize={15} onPointerMove={(e) => { if (hold.current) pull(e); }} onPointerUp={() => { hold.current = false; }} onPointerLeave={() => { hold.current = false; }}>
      <path d="M60 40h140" stroke="var(--color-ink)" strokeWidth={6} /><path d={spring} fill="none" stroke="var(--color-ink)" strokeWidth={3} strokeLinejoin="round" />
      <path d={`M60 ${mid}h640`} stroke="var(--color-edge)" strokeDasharray="5 5" />
      <rect x={130 - size / 2} y={block - size / 2} width={size} height={size} rx={5} fill="var(--color-orange)" stroke="var(--color-ink)" strokeWidth={2} className="cursor-grab touch-none" tabIndex={0} role="button" aria-label="Block. Drag it, or press Enter to pull it down" onPointerDown={(e) => { hold.current = true; pull(e); }} onKeyDown={(e) => { if (e.key === "Enter") { sim.current = [-0.3, 0]; setX(-0.3); } }} />
      <text x={130} y={block + 5} textAnchor="middle" fontWeight={600} pointerEvents="none">{v.m} kg</text>
      <polyline points={trace.map(([t, d]) => `${px(t).toFixed(1)},${py(d).toFixed(1)}`).join(" ")} fill="none" stroke="var(--color-blue)" strokeWidth={3} /><text x={500} y={388} textAnchor="middle" fill="var(--color-soft)">the last 8 seconds, from 0.6 m above to 0.6 m below</text>
    </svg>
  );
}

function Throw({ v, running, again }: ViewProps) {
  const flight = useMemo(() => path(v), [v]), ideal = useMemo(() => path({ ...v, d: 0 }), [v]), [t, setT] = useState(0), end = flight.at(-1)!;
  useEffect(() => { setT(0); }, [again, v]); // eslint-disable-line react-hooks/set-state-in-effect
  useFrames(running, (dt) => setT((now) => (now > end.t + 1 ? 0 : now + dt)));
  const wide = Math.max(20, ideal.at(-1)!.x * 1.05), high = Math.max(...ideal.map((p) => p.y)), u = Math.min(660 / wide, 330 / Math.max(5, high * 1.05)), px = (x: number) => 35 + x * u, py = (y: number) => 365 - y * u;
  const at = flight[Math.min(flight.length - 1, Math.round(t / 0.01))]!, line = (all: typeof flight) => all.filter((_, i) => i % 4 === 0 || i === all.length - 1).map((p) => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(" "), gap = [1, 2, 5, 10, 20, 50].find((g) => g * u > 55) ?? 50;
  return (
    <Stage label={`The ball lands after ${end.t.toFixed(2)} seconds, ${end.x.toFixed(1)} metres away`}>
      <path d="M0 365h720" stroke="var(--color-ink)" strokeWidth={3} />{Array.from({ length: Math.floor(660 / (gap * u)) + 1 }, (_, i) => <text key={i} x={px(i * gap)} y={388} textAnchor="middle" fill="var(--color-soft)">{i * gap} m</text>)}
      {v.d! > 0 && <polyline points={line(ideal)} fill="none" stroke="var(--color-edge)" strokeWidth={2} strokeDasharray="6 6" />}<polyline points={line(flight)} fill="none" stroke="var(--color-blue)" strokeWidth={3} />
      <path d={`M35 365l${55 * Math.cos((v.a! * Math.PI) / 180)} ${-55 * Math.sin((v.a! * Math.PI) / 180)}`} stroke="var(--color-ink)" strokeWidth={14} strokeLinecap="round" /><circle cx={px(at.x)} cy={py(at.y)} r={9} fill="var(--color-orange)" stroke="var(--color-ink)" strokeWidth={2} />
    </Stage>
  );
}

const VIEWS: Record<Sim["id"], (p: ViewProps) => React.ReactNode> = { gears: Gears, arm: Arm, pid: Pid, spring: Spring, throw: Throw };
const degrees = (r: number) => `${(Math.round((r * 1800) / Math.PI) / 10).toFixed(1)}°`;
function facts(id: Sim["id"], v: V): Facts {
  switch (id) {
    case "gears": { const g = gears(v); return [["Ratio", g.ratio.toFixed(3)], ["Driven gear turns at", `${Number(g.speed.toPrecision(4))} rpm`], ["and pushes with", quantity(g.torque, "N*m")]]; }
    case "arm": { const r = reach(v.a!, v.b!, v.x ?? 300, v.y ?? 250); return r.can ? [["Shoulder", degrees(r.shoulder)], ["Elbow", degrees(r.elbow)], ["Target", `${v.x ?? 300} mm across, ${v.y ?? 250} mm up`]] : [["Target", "Out of reach"]]; }
    case "pid": { const gone = v.Ki! > 0 ? 0 : 100 * (1 - v.Kp! / (2 + v.Kp!)), firm = (3 + v.Kd!) * (2 + v.Kp!) > v.Ki!; return [["Stable", firm ? "Yes" : "No, it swings wider and wider"], ["Final error", firm ? `${gone.toFixed(1)}% of the target` : "It never settles"]]; }
    case "spring": { const s = springNumbers(v); return [["Natural frequency", `${Number(s.natural.toPrecision(4))} Hz`], ["Damping ratio", s.damping.toFixed(3)], ...(v.F! > 0 ? [["Steady swing", s.swing < 1000 ? quantity(s.swing, "m") : "Without limit"] as [string, string]] : [])]; }
    case "throw": { const p = path(v), end = p.at(-1)!; return [["Lands at", `${end.x.toFixed(2)} m`], ["after", `${end.t.toFixed(2)} s`], ["Highest point", `${Math.max(...p.map((q) => q.y)).toFixed(2)} m`]]; }
  }
}

export function Lab({ id, projectId }: { id: Sim["id"]; projectId: string }) {
  const sim = SIMS.find((s) => s.id === id)!, View = VIEWS[id];
  const [v, setV] = useState<V>(() => ({ ...Object.fromEntries(sim.controls.map((c) => [c.key, c.start])), ...(id === "arm" && { x: 300, y: 250 }) }));
  const [running, setRunning] = useState(false), [again, setAgain] = useState(0), [result, setResult] = useState<ToolResult | null>(null), [problem, setProblem] = useState(""), [busy, start] = useTransition();
  // Movement starts by itself, except for people who ask their device for less of it.
  useEffect(() => { if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setRunning(true); }, []); // eslint-disable-line react-hooks/set-state-in-effect
  const set = (more: V) => { setV((old) => ({ ...old, ...more })); setResult(null); setProblem(""); };
  const check = () => sim.tool && sim.args && start(async () => {
    const reply = await runTool(sim.tool!, sim.args!(v), projectId).catch(() => ({ ok: false as const, message: "Studio lost its connection. Try again." }));
    setProblem(reply.ok ? "" : reply.message); setResult(reply.ok ? reply.data : null);
  });
  return (
    <div className="space-y-6">
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-3">
          <View v={v} running={running} again={again} set={set} />
          <div className="flex flex-wrap gap-2"><button type="button" className="button" onClick={() => setRunning(!running)}>{running ? "Pause" : "Play"}</button><button type="button" className="button" onClick={() => setAgain(again + 1)}>Start again</button></div>
        </div>
        <section className="panel space-y-5" aria-label="Settings">
          {sim.controls.map((c) => <label key={c.key} className="block"><span className="flex justify-between gap-3 font-medium"><span>{c.label}</span><span className="number whitespace-nowrap">{v[c.key]} {c.unit}</span></span><input type="range" min={c.min} max={c.max} step={c.step} value={v[c.key]} onChange={(e) => set({ [c.key]: Number(e.target.value) })} className="mt-1 h-8 w-full accent-orange" /></label>)}
          <dl className="space-y-2 border-t border-line pt-4">{facts(id, v).map(([k, t]) => <div key={k}><dt className="text-soft">{k}</dt><dd className="number text-xl font-semibold text-blue">{t}</dd></div>)}</dl>
        </section>
      </div>
      <p className="max-w-prose text-soft">A simulation for learning. {sim.ideal}</p>
      {sim.tool && <div className="flex flex-wrap items-center gap-3"><button type="button" className="button button-primary" disabled={busy} onClick={check}>{busy ? "Running" : "Calculate with the engineering tool"}</button><p className="text-soft">It uses the settings above and shows its method.</p></div>}
      {problem && <p role="alert" className="text-red">{problem}</p>}
      {result && <ResultSheet data={result} />}
    </div>
  );
}
