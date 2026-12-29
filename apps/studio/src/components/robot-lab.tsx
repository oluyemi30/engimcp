"use client";

import Link from "next/link";
import type { MainModule } from "@mujoco/mujoco";
import { useEffect, useRef, useState } from "react";
import { HELD, SLIPPED, GRIPS, PLACES, Rig, type Robot, ROBOTS, type State, type V3 } from "@/lib/robot";
import type { RobotSide, RobotStage } from "./robot-view";

const PRESSED = "button aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper";
const degrees = (r: number) => Math.round((r * 180) / Math.PI);
const kilos = (kg: number) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${Number(kg.toFixed(2))} kg`);
let engine: Promise<MainModule> | null = null;
/** The physics engine is a 6 MB file, so it loads only on this page. */
const physics = () => (engine ??= (import(/* turbopackIgnore: true */ /* webpackIgnore: true */ `${location.origin}/mujoco/mujoco.js`) as Promise<{ default: () => Promise<MainModule> }>).then((m) => m.default()).catch((e: unknown) => { engine = null; throw e; }));
const fetched = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(url); return r; };

export function RobotLab() {
  const [robot, setRobot] = useState<Robot>(ROBOTS[0]!);
  return (
    <div className="space-y-6">
      <div role="group" aria-label="Robot" className="grid gap-3 sm:grid-cols-2">{ROBOTS.map((r) => <button key={r.id} type="button" aria-pressed={robot.id === r.id} onClick={() => setRobot(r)} className="rounded-panel border border-edge bg-paper p-4 text-left aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"><span className="block text-lg font-semibold">{r.name}</span><span className="block">{r.about}</span></button>)}</div>
      <Bench key={robot.id} robot={robot} />
    </div>
  );
}

const SPAN = 10;
interface Point { t: number; torque: number; weight: number }

function Bench({ robot }: { robot: Robot }) {
  const box = useRef<HTMLDivElement>(null), rig = useRef<Rig | null>(null), stage = useRef<RobotStage | null>(null), run = useRef(true), watch = useRef(robot.shoulder), trace = useRef<Point[]>([]);
  const [ready, setReady] = useState<"loading" | "ready" | "problem">("loading"), [state, setState] = useState<State | null>(null), [points, setPoints] = useState<Point[]>([]), [arm, setArm] = useState({ weight: 0, block: 0, lever: 0, rub: 0 });
  const [joint, setJoint] = useState(robot.shoulder), [running, setRunning] = useState(true), [note, setNote] = useState(""), [mass, setMass] = useState(robot.mass), [place, setPlace] = useState(0), [grip, setGrip] = useState(0), [flat, setFlat] = useState(false);
  const digits = robot.id === "panda" ? 1 : 2;

  useEffect(() => {
    let gone = false, frame = 0, made: Rig | null = null, last = 0, told = 0;
    const read = () => {
      const r = rig.current; if (!r) return; const s = r.read(), j = watch.current, own = r.weightTorque(j), t = trace.current; if (t.length && s.time < t.at(-1)!.t) t.length = 0;
      t.push({ t: s.time, torque: s.joints[j]!.torque, weight: own }); while (t.length && t[0]!.t < s.time - SPAN) t.shift();
      setState(s); setPoints([...t]); setArm({ weight: own, block: r.weightTorque(j, "block"), lever: r.lever(j), rub: r.rub(j) }); if (r.outcome) { setNote(r.outcome); r.outcome = null; }
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick); const r = rig.current; if (!r) return; const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
      if (run.current && dt) { r.step(dt); stage.current?.draw(); }
      if (now - told > 90 && run.current) { told = now; read(); }
    };
    (async () => {
      const [mj, xml, ...files] = await Promise.all([physics(), fetched(`/robots/${robot.id}/robot.xml`).then((r) => r.text()), ...robot.files.map((f) => fetched(`/robots/${robot.id}/${f}`).then(async (r) => [f, new Uint8Array(await r.arrayBuffer())] as const))]);
      if (gone) return; made = new Rig(mj, robot, xml, Object.fromEntries(files)); rig.current = made; made.step(0.3);
      try { const { robotStage } = await import("./robot-view"), s = await robotStage(box.current!, made); if (gone) return s.close(); stage.current = s; } catch { if (!gone) setFlat(true); }
      if (gone) return; read(); setReady("ready"); frame = requestAnimationFrame(tick);
    })().catch(() => { if (!gone) setReady("problem"); });
    return () => { gone = true; cancelAnimationFrame(frame); stage.current?.close(); stage.current = null; rig.current = null; made?.close(); };
  }, [robot]);

  const act = (does: (r: Rig) => string | null | void) => { const r = rig.current; if (!r) return; if (!run.current) { run.current = true; setRunning(true); } setNote(does(r) ?? ""); };
  const choose = (j: number) => { watch.current = j; trace.current = []; setPoints([]); setJoint(j); stage.current?.mark(j); };
  const nudge = (by: V3) => act((r) => { if (!r.powered) return "Switch the motors on first."; const k = robot.block * 0.5; return r.nudge(by.map((v) => v * k) as V3) ? null : "The arm cannot reach further that way."; });
  const s = state, now = s?.joints[joint], off = ready !== "ready", strained = s?.motors ? s.joints.findIndex((j) => Math.abs(j.torque) > j.limit * 0.98) : -1;
  const status = ready === "problem" ? "" : off ? "Loading the physics engine and the robot." : s?.busy ?? ((note === HELD && s && !s.holding ? SLIPPED : note) || (strained >= 0 ? `The ${robot.joints[strained]!.label.toLowerCase()} motor is at its limit. It cannot push any harder.` : !s?.motors ? "The motors are off, so only gravity moves the arm." : s.holding ? `The gripper holds the ${s.holding} block with ${s.grip.toFixed(0)} N on each side.` : "Move a joint, or let the arm pick up the block."));
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="space-y-4">
        <figure className="overflow-hidden rounded-panel border border-line">
          <div ref={box} role="img" aria-label={`${robot.name} robot arm with three blocks on the floor`} data-state={ready} className="relative h-[24rem] overflow-hidden bg-day lg:h-[32rem]">
            {ready === "problem" && <p role="alert" className="p-4 text-red">The Robot Lab did not start. This computer or browser may not support it. Reload the page to try again.</p>}{off && ready !== "problem" && <p className="p-4">Loading the robot</p>}{flat && <p className="p-4">The 3D view did not open, because this computer has no 3D graphics here. The numbers still work.</p>}
          </div>
          <figcaption className="flex flex-wrap items-center gap-2 border-t border-line bg-paper p-3">
            {(["3d", "side", "top"] as RobotSide[]).map((v) => <button key={v} type="button" className="button" disabled={off} onClick={() => stage.current?.view(v)}>{{ "3d": "3D", side: "Side", top: "Top" }[v]}</button>)}
            <button type="button" className="button" aria-label="Turn left" disabled={off} onClick={() => stage.current?.turn(-Math.PI / 8)}>←</button><button type="button" className="button" aria-label="Turn right" disabled={off} onClick={() => stage.current?.turn(Math.PI / 8)}>→</button>
            <button type="button" className="button" aria-label="Zoom in" disabled={off} onClick={() => stage.current?.zoom(0.8)}>+</button><button type="button" className="button" aria-label="Zoom out" disabled={off} onClick={() => stage.current?.zoom(1.25)}>−</button>
            <button type="button" className="button" disabled={off} onClick={() => { run.current = !running; setRunning(!running); }}>{running ? "Pause" : "Play"}</button>
            <button type="button" className="button" disabled={off} onClick={() => act((r) => { r.reset(); trace.current = []; })}>Start again</button>
          </figcaption>
        </figure>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="button button-primary" disabled={off} onClick={() => act((r) => r.pick())}>Pick up the orange block</button>
          <button type="button" className="button" disabled={off} onClick={() => act((r) => r.stack())}>Stack it on the blue one</button>
          <button type="button" className="button" disabled={off} onClick={() => act((r) => r.setGrip(false))}>Close the gripper</button><button type="button" className="button" disabled={off} onClick={() => act((r) => r.setGrip(true))}>Open the gripper</button>
          <button type="button" className={PRESSED} disabled={off} aria-pressed={s ? !s.motors : false} onClick={() => act((r) => r.motors(!r.powered))}>Motors off</button>
        </div>
        <p role="status" className="min-h-6 font-medium">{status}</p>
        <section className="panel space-y-4" aria-label="Load on a motor">
          <h2>Load on the {robot.joints[joint]!.label.toLowerCase()} motor</h2>
          <Graph points={points} limit={now?.limit ?? 1} label={robot.joints[joint]!.label} digits={digits} />
          <dl className="grid gap-4 sm:grid-cols-3">
            <div><dt className="text-soft">The motor pushes with</dt><dd className="number text-xl font-semibold text-blue">{now ? `${now.torque.toFixed(digits)} N·m` : "–"}</dd></div>
            <div><dt className="text-soft">Weight, worked out by hand</dt><dd className="number text-xl font-semibold text-green">{s ? `${arm.weight.toFixed(digits)} N·m` : "–"}</dd></div>
            <div><dt className="text-soft">Of the motor’s limit</dt><dd className="number text-xl font-semibold">{now ? `${Math.round((Math.abs(now.torque) / now.limit) * 100)}% of ${now.limit} N·m` : "–"}</dd></div>
          </dl>
          <p className="max-w-prose">“By hand” takes each part of the arm beyond this joint, multiplies its weight by its distance from the joint, and adds them up.{arm.lever > 0.001 ? <> The block adds <span className="number font-medium">{kilos(mass)} × {PLACES[place]![1]} × {arm.lever.toFixed(3)} m = {Math.abs(arm.block).toFixed(digits + 1)} N·m</span>.</> : ""} The two agree when the arm is still{arm.rub ? `, within the ${arm.rub} N·m of friction in this joint` : ""}. While it moves, the motor also has to speed the arm up and slow it down.</p>
          <p><Link href="/learn/torque">Lesson: why a robot arm tires when it reaches out</Link></p>
        </section>
      </div>
      <div className="space-y-6">
        <section className="panel space-y-4" aria-label="Joints"><h2>Joints</h2>
          {robot.joints.map((j, i) => { const v = s?.joints[i], load = v ? Math.min(1, Math.abs(v.torque) / v.limit) : 0; return (
            <div key={j.name}>
              <label className="block"><span className="flex justify-between gap-3 font-medium"><span>{j.label}</span><span className="number whitespace-nowrap">{v ? degrees(v.angle) : 0}°</span></span>
                <input type="range" disabled={off} min={v ? degrees(v.low) : -90} max={v ? degrees(v.high) : 90} step={1} value={v ? degrees(v.goal) : 0} onFocus={() => choose(i)} onChange={(e) => { const to = (Number(e.target.value) * Math.PI) / 180; act((r) => { r.set(i, to); return r.powered ? null : "Switch the motors on first."; }); }} className="mt-1 h-8 w-full accent-orange" /></label>
              <div className="flex items-center gap-3"><div className="h-2 flex-1 overflow-hidden rounded-full bg-concrete" aria-hidden="true"><div className={`h-full ${load > 0.9 ? "bg-red" : load > 0.6 ? "bg-amber" : "bg-blue"}`} style={{ width: `${Math.max(1, load * 100)}%` }} /></div>
                <button type="button" className="number min-h-6 cursor-pointer whitespace-nowrap text-blue underline underline-offset-4 aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:no-underline" aria-pressed={joint === i} aria-label={`Show the load on the ${j.label.toLowerCase()} motor`} onClick={() => choose(i)}>{v ? Math.abs(v.torque).toFixed(digits) : "0"} N·m</button></div>
            </div>); })}
        </section>
        <section className="panel space-y-3" aria-label="Move the hand"><h2>Move the hand</h2><p className="text-soft">The computer finds the joint angles.</p>
          <div className="grid grid-cols-3 gap-2">{([["Forward", [1, 0, 0]], ["Left", [0, 1, 0]], ["Up", [0, 0, 1]], ["Back", [-1, 0, 0]], ["Right", [0, -1, 0]], ["Down", [0, 0, -1]]] as [string, V3][]).map(([name, by]) => <button key={name} type="button" className="button px-2" disabled={off} onClick={() => nudge(by)}>{name}</button>)}</div>
          <p className="number text-soft">{s ? `${(s.hand[0] * 1000).toFixed(0)} mm forward, ${Math.round(s.hand[1] * 1000) || 0} mm left, ${(s.hand[2] * 1000).toFixed(0)} mm up` : "–"}</p></section>
        <section className="panel space-y-4" aria-label="Change the world"><h2>Change the world</h2>
          <label className="block"><span className="flex justify-between gap-3 font-medium"><span>Orange block</span><span className="number">{kilos(mass)}</span></span><input type="range" disabled={off} min={robot.masses[0]} max={robot.masses[1]} step={robot.masses[2]} value={mass} onChange={(e) => { const kg = Number(e.target.value); setMass(kg); rig.current?.load(kg); }} className="mt-1 h-8 w-full accent-orange" /></label>
          <label className="block">Surface of the blocks<select className="field mt-1" disabled={off} value={grip} onChange={(e) => { const i = Number(e.target.value); setGrip(i); rig.current?.surface(GRIPS[i]![1]); }}>{GRIPS.map(([name, mu], i) => <option key={name} value={i}>{name}, friction {mu}</option>)}</select></label>
          <label className="block">Gravity<select className="field mt-1" disabled={off} value={place} onChange={(e) => { const i = Number(e.target.value); setPlace(i); rig.current?.gravity(PLACES[i]![1]); }}>{PLACES.map(([name, g], i) => <option key={name} value={i}>{name}{g ? `, ${g} m/s²` : ""}</option>)}</select></label>
        </section>
        <details className="panel"><summary className="cursor-pointer font-medium">About this simulation</summary><div className="mt-3 space-y-3"><p>The physics is MuJoCo by Google DeepMind. The <a href={robot.source}>{robot.name}</a> model is from MuJoCo Menagerie ({robot.licence}). Everything runs on this computer.</p><p>It is a simulation for learning. It does not control a real robot, and a real arm will differ: motors heat up, gears have play and cables pull.</p></div></details>
      </div>
    </div>
  );
}

function Graph({ points, limit, label, digits }: { points: Point[]; limit: number; label: string; digits: number }) {
  const W = 720, H = 220, end = Math.max(SPAN, points.at(-1)?.t ?? 0), top = Math.min(limit * 1.1, Math.max(limit * 0.12, ...points.flatMap((p) => [Math.abs(p.torque), Math.abs(p.weight)])) * 1.25), x = (t: number) => 70 + ((t - end + SPAN) / SPAN) * 640, y = (v: number) => 100 - (Math.max(-top, Math.min(top, v)) / top) * 86, line = (of: (p: Point) => number) => points.map((p) => `${x(p.t).toFixed(1)},${y(of(p)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Load on the ${label.toLowerCase()} motor over the last ${SPAN} seconds`} className="block w-full" fontSize={15}>
      {[top * 0.8, 0, -top * 0.8].map((v) => <g key={v}><line x1={70} x2={710} y1={y(v)} y2={y(v)} stroke={v ? "var(--color-line)" : "var(--color-edge)"} /><text x={62} y={y(v) + 5} textAnchor="end" fill="var(--color-soft)">{v.toFixed(digits)}</text></g>)}
      {top > limit && [limit, -limit].map((v) => <line key={v} x1={70} x2={710} y1={y(v)} y2={y(v)} stroke="var(--color-red)" strokeWidth={2} strokeDasharray="4 5" />)}
      <polyline points={line((p) => p.weight)} fill="none" stroke="var(--color-green)" strokeWidth={2.5} strokeDasharray="8 5" /><polyline points={line((p) => p.torque)} fill="none" stroke="var(--color-blue)" strokeWidth={3} />
      <g fill="var(--color-soft)"><path d="M70 211h26" stroke="var(--color-blue)" strokeWidth={3} /><text x={102} y={216}>motor, N·m</text><path d="M210 211h26" stroke="var(--color-green)" strokeWidth={2.5} strokeDasharray="8 5" /><text x={242} y={216}>weight by hand</text><text x={710} y={216} textAnchor="end">the last {SPAN} seconds</text></g>
    </svg>
  );
}
