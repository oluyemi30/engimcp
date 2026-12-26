"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { runTool } from "@/lib/actions";
import { ARROWS, press, spot } from "@/lib/board";
import { type Circuit, type CircuitKind, type CircuitPart, CIRCUITS, ends, type Mode, nodes, pinOf, place, SPECS, toComponents, watched } from "@/lib/circuit";
import { quantity } from "@/lib/format";
import type { ToolResult } from "@/lib/types";
import { ResultSheet } from "./result-sheet";

const W = 800, H = 460;
let kept: { circuit: Circuit; mode: Mode; stop: string } | null = null;
const LINES: Record<CircuitKind, string> = {
  dc: "M0-40v32M-18-8h36M-9 8h18M0 8v32M12-24h10M17-29v10", sine: "M0-40v18M0 22v18M22 0a22 22 0 1 0-44 0 22 22 0 0 0 44 0M-12 0c4-12 8-12 12 0s8 12 12 0", square: "M0-40v18M0 22v18M22 0a22 22 0 1 0-44 0 22 22 0 0 0 44 0M-13 7v-14h9v14h9v-14h9v14",
  resistor: "M-40 0h16l4-9 8 18 8-18 8 18 8-18 8 18 4-9h16", capacitor: "M-40 0h35M-5-16v32M5-16v32M5 0h35", inductor: "M-40 0h12c0-14 14-14 14 0 0-14 14-14 14 0 0-14 14-14 14 0 0-14 14-14 14 0h12",
  diode: "M-40 0h28M12 0h28M-12-13v26L12 0zM12-13v26", led: "M-40 0h28M12 0h28M-12-13v26L12 0zM12-13v26M2-17l8-9M10-26h-6M10-26v6M12-13l8-9M20-22h-6M20-22v6",
  npn: "M-40 0h30M-10-18v36M-10-8L20-24V-40M-10 8L20 24V40M12 14l8 10-13-2", pnp: "M-40 0h30M-10-18v36M-10-8L20-24V-40M-10 8L20 24V40M1-20l-8 10 13-2",
  op_amp: "M-40-20h12M-40 20h12M-28-36v72L30 0zM30 0h10M-22-20h9M-22 20h9M-17.500 15.500v9", ground: "M0-20V0M-16 0h32M-10 6h20M-4 12h8", probe: "M0 20V6M0 6a9 9 0 1 1 .1 0", joint: "",
};
const wire = ([ax, ay]: [number, number], [bx, by]: [number, number], down: boolean) => (ax === bx || ay === by ? `M${ax} ${ay}L${bx} ${by}` : down ? `M${ax} ${ay}V${by}H${bx}` : `M${ax} ${ay}H${bx}V${by}`);
/** A wire leaves an upright pin upwards or downwards, and a flat one sideways. */
const upright = (c: Circuit, pin: string) => { const p = c.parts.find((x) => pin.startsWith(`${x.id}.`)), at = p && place(c, pin); return Boolean(p && at && at[0] === p.x && p.kind !== "joint"); };

export function CircuitBoard({ projectId }: { projectId: string }) {
  const first = CIRCUITS[0]!;
  const [circuit, setCircuit] = useState<Circuit>(() => kept?.circuit ?? first.circuit), [mode, setMode] = useState<Mode>(kept?.mode ?? first.mode), [stop, setStop] = useState(kept?.stop ?? "5 ms");
  const [low, setLow] = useState("1 Hz"), [high, setHigh] = useState("100 kHz");
  const [chosen, setChosen] = useState<string | null>(null), [cut, setCut] = useState<number | null>(null), [from, setFrom] = useState<string | null>(null), [tip, setTip] = useState<[number, number] | null>(null);
  const [note, setNote] = useState(""), [bad, setBad] = useState(false), [result, setResult] = useState<ToolResult | null>(null), [busy, start] = useTransition();
  const svg = useRef<SVGSVGElement>(null), held = useRef<{ id: string; dx: number; dy: number } | null>(null);
  useEffect(() => { kept = { circuit, mode, stop }; }, [circuit, mode, stop]);
  const net = useMemo(() => nodes(circuit), [circuit]), pick = circuit.parts.find((p) => p.id === chosen);

  const say = (text: string, wrong = false) => { setNote(text); setBad(wrong); };
  /** A result belongs to the drawing that made it. */
  const change = (next: Circuit, text = "") => { setCircuit(next); setResult(null); say(text); };
  const edit = (id: string, part: Partial<CircuitPart>, redraw = true) => { const next = { ...circuit, parts: circuit.parts.map((p) => (p.id === id ? { ...p, ...part } : p)) }; if (redraw) setCircuit(next); else change(next); };
  const move = (id: string, x: number, y: number) => edit(id, { x: Math.min(W - 40, Math.max(40, Math.round(x / 20) * 20)), y: Math.min(H - 40, Math.max(40, Math.round(y / 20) * 20)) });
  const free = () => { for (let i = 0; i < 40; i++) { const x = 120 + (i % 8) * 80, y = 60 + Math.floor(i / 8) * 80; if (!circuit.parts.some((p) => Math.abs(p.x - x) < 70 && Math.abs(p.y - y) < 60)) return [x, y] as const; } return [400, 220] as const; };
  function add(kind: CircuitKind) {
    if (circuit.parts.length >= 60) return say("The board is full at 60 parts.", true);
    const spec = SPECS[kind], id = Array.from({ length: 61 }, (_, i) => `${spec.letter}${i + 1}`).find((n) => !circuit.parts.some((p) => p.id === n))!, [x, y] = free();
    change({ ...circuit, parts: [...circuit.parts, { id, kind, x, y, turn: 0, values: kind === "probe" ? { name: id.toLowerCase() } : {} }] }, `${spec.name} ${id} is on the board. Drag it to its place.`);
    setChosen(id); setCut(null);
  }
  const remove = (id: string) => { change({ parts: circuit.parts.filter((p) => p.id !== id), wires: circuit.wires.filter((w) => !w.some((pin) => pin.startsWith(`${id}.`))) }, `${id} was removed.`); setChosen(null); setFrom(null); };
  const unwire = (i: number) => { change({ ...circuit, wires: circuit.wires.filter((_, j) => j !== i) }, "The wire was removed."); setCut(null); };
  function touch(pin: string) {
    if (!from) { setFrom(pin); setCut(null); return say("Now press the pin that it should connect to."); }
    setFrom(null); setTip(null);
    if (from === pin) return say("");
    if (circuit.wires.some((w) => w.includes(from) && w.includes(pin))) return say("Those two are connected already.");
    change({ ...circuit, wires: [...circuit.wires, [from, pin]] }, `${from.replace(/\.\d$/, "")} is connected to ${pin.replace(/\.\d$/, "")}.`);
  }
  function drop(e: React.PointerEvent) {
    held.current = null;
    if (!from || !tip) return;
    const pin = document.elementsFromPoint(e.clientX, e.clientY).map((n) => (n as SVGElement).dataset?.pin).find(Boolean);
    setTip(null);
    if (pin && pin !== from) touch(pin); else if (!pin) { setFrom(null); say(""); }
  }
  const run = () => {
    const made = toComponents(circuit);
    if ("problem" in made) return say(made.problem, true);
    start(async () => {
      const args = { components: made.components, analysis: mode, ...(mode === "transient" && { stop_time: stop }), ...(mode === "frequency" && { start_frequency: low, stop_frequency: high }) };
      const reply = await runTool("simulate_circuit", args, projectId).catch(() => ({ ok: false as const, message: "Studio lost its connection. Try again." }));
      const problem = reply.ok ? reply.data.error && [reply.data.error.message, ...reply.data.error.details.map((d) => d.message)].join(". ") : reply.message;
      setResult(reply.ok && !problem ? reply.data : null); say(problem ? problem.charAt(0).toUpperCase() + problem.slice(1) : "", Boolean(problem));
    });
  };
  const load = (i: number) => { const c = CIRCUITS[i]!; setChosen(null); setCut(null); setFrom(null); setMode(c.mode); if (c.stop) setStop(c.stop); change(c.circuit, c.about); };

  const all = (result?.result?.signals ?? []) as { name: string; final: number; unit: string }[], probes = watched(circuit);
  const volts = result && result.result?.analysis === "operating_point" ? Object.fromEntries([["0", 0], ...all.filter((s) => s.unit === "V").map((s) => [s.name.slice(2, -1), s.final])]) as Record<string, number> : null;
  const shown = result && { ...result, result: { ...result.result, signals: all.filter((s) => mode === "operating_point" || (s.unit !== "A" && (!probes.length || probes.some((p) => s.name.startsWith(`v(${p})`))))) } };
  const tagged = new Set<string>();

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Start from an example">{CIRCUITS.map((c, i) => <button key={c.name} type="button" className="button" onClick={() => load(i)}>{c.name}</button>)}<button type="button" className="button" onClick={() => { setChosen(null); setCut(null); change({ parts: [], wires: [] }); }}>Clear the board</button></div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Add a part">{(Object.keys(SPECS) as CircuitKind[]).map((k) => <button key={k} type="button" className="button gap-2 px-3" onClick={() => add(k)}><svg viewBox="-42 -42 84 84" aria-hidden="true" className="h-8 w-8" fill="none" stroke="var(--color-ink)" strokeWidth={4}><path d={LINES[k]} />{k === "joint" && <circle r={8} fill="var(--color-ink)" />}</svg><span><span className="sr-only">Add </span>{SPECS[k].name}</span></button>)}</div>
      </div>
      <div className="overflow-x-auto rounded-panel border border-line">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Circuit drawing" className="drawing-grid block w-full min-w-[44rem] select-none" fontSize={14}
          onPointerDown={(e) => { if (e.target === svg.current) { setChosen(null); setFrom(null); setCut(null); } }}
          onPointerMove={(e) => { const [x, y] = spot(svg.current!, e), h = held.current; if (h) move(h.id, x - h.dx, y - h.dy); else if (from && e.buttons) setTip([x, y]); }}
          onPointerUp={drop} onPointerCancel={() => { held.current = null; setTip(null); }} onKeyDown={(e) => { if (e.key === "Escape") { setFrom(null); setTip(null); say(""); } }}>
          {circuit.wires.map(([a, b], i) => { const p = place(circuit, a), q = place(circuit, b); if (!p || !q) return null; const d = wire(p, q, upright(circuit, a)); return (
            <g key={`${a}-${b}`} tabIndex={0} role="button" className="cursor-pointer" aria-label={`Wire from ${a.replace(/\.(\d)$/, " pin $1")} to ${b.replace(/\.(\d)$/, " pin $1")}`} aria-pressed={cut === i} onClick={() => { setCut(i); setChosen(null); }} onKeyDown={(e) => { if (e.key === "Delete" || e.key === "Backspace") unwire(i); else press(() => { setCut(i); setChosen(null); })(e); }}>
              <path d={d} fill="none" stroke="transparent" strokeWidth={14} /><path d={d} fill="none" stroke={cut === i ? "var(--color-blue)" : "var(--color-ink)"} strokeWidth={cut === i ? 4 : 2.5} strokeLinejoin="round" />
            </g>); })}
          {from && tip && place(circuit, from) && <path d={wire(place(circuit, from)!, tip, upright(circuit, from))} fill="none" stroke="var(--color-blue)" strokeWidth={3} strokeDasharray="6 5" pointerEvents="none" />}
          {circuit.parts.map((p) => {
            const spec = SPECS[p.kind], main = spec.fields[0], label = p.kind === "ground" || p.kind === "joint" ? "" : p.kind === "probe" ? p.values.name || p.id : p.kind === "op_amp" || p.kind === "npn" || p.kind === "pnp" ? p.id : `${p.id} ${(p.values[main![0]] || main![2]).replace("ohm", "Ω").replace(/^(.*) uF$/, "$1 µF")}`;
            const sideways = (p.turn % 2 === 1) !== (p.kind === "dc" || p.kind === "sine" || p.kind === "square");
            return (
              <g key={p.id}>
                <g tabIndex={0} role="button" className="cursor-grab touch-none" aria-label={`${spec.name} ${label || p.id}`} aria-pressed={chosen === p.id} onFocus={() => { setChosen(p.id); setCut(null); }}
                  onPointerDown={(e) => { const [x, y] = spot(svg.current!, e); held.current = { id: p.id, dx: x - p.x, dy: y - p.y }; setChosen(p.id); setCut(null); setFrom(null); }}
                  onKeyDown={(e) => { const by = ARROWS[e.key]; if (by) { e.preventDefault(); move(p.id, p.x + by[0] * 20, p.y + by[1] * 20); } else if (e.key === "Delete" || e.key === "Backspace") remove(p.id); else if (e.key.toLowerCase() === "r") edit(p.id, { turn: ((p.turn + 1) % 4) as 0 }); }}>
                  <g transform={`translate(${p.x} ${p.y}) rotate(${p.turn * 90})`}>
                    <rect x={-30} y={-30} width={60} height={60} rx={6} fill="transparent" stroke={chosen === p.id ? "var(--color-blue)" : "none"} strokeDasharray="4 4" strokeWidth={2} />
                    <path d={LINES[p.kind]} fill={p.kind === "op_amp" ? "var(--color-paper)" : p.kind === "led" && volts ? "var(--color-orange)" : "none"} fillOpacity={0.6} stroke={p.kind === "probe" ? "var(--color-blue)" : "var(--color-ink)"} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
                    {p.kind === "joint" && <circle r={5} fill="var(--color-ink)" />}
                  </g>
                </g>
                {label && <text x={sideways ? p.x + 30 : p.x} y={p.kind === "probe" ? p.y - 18 : sideways ? p.y + 5 : p.y + (p.kind === "op_amp" || p.kind === "npn" || p.kind === "pnp" ? 58 : 32)} textAnchor={sideways ? "start" : "middle"} fontWeight={600} fill={p.kind === "probe" ? "var(--color-blue)" : "var(--color-ink)"} pointerEvents="none" style={{ paintOrder: "stroke" }} stroke="var(--color-day)" strokeWidth={4}>{label}</text>}
              </g>);
          })}
          {circuit.parts.flatMap((p) => ends(p).map(([x, y], i) => { const pin = pinOf(p.id, i); return (
            <g key={pin} data-pin={pin} tabIndex={0} role="button" className="cursor-crosshair touch-none" aria-label={`${p.id} ${SPECS[p.kind].pins[i]}`} aria-pressed={from === pin}
              onPointerDown={(e) => { e.stopPropagation(); touch(pin); }} onKeyDown={press(() => touch(pin))}>
              <circle data-pin={pin} cx={x} cy={y} r={11} fill="transparent" /><circle data-pin={pin} cx={x} cy={y} r={from === pin ? 6 : 4} fill={from === pin ? "var(--color-blue)" : circuit.wires.some((w) => w.includes(pin)) ? "var(--color-ink)" : "var(--color-paper)"} stroke={from ? "var(--color-blue)" : "var(--color-ink)"} strokeWidth={2} />
            </g>); }))}
          {volts && circuit.parts.flatMap((p) => ends(p).map(([x, y], i) => { const n = net[pinOf(p.id, i)]!; if (n === "0" || tagged.has(n) || !(n in volts)) return null; tagged.add(n); const text = quantity(volts[n]!, "V"); return <g key={n} pointerEvents="none"><rect x={x + 8} y={y - 26} width={text.length * 7.6 + 12} height={20} rx={4} fill="var(--color-blue)" /><text x={x + 14} y={y - 11} fill="var(--color-paper)" fontWeight={600}>{text}</text></g>; }))}
        </svg>
      </div>
      <div className="flex min-h-11 flex-wrap items-center gap-3">
        <p role="status" className={`max-w-prose flex-1 basis-72 ${bad ? "text-red" : ""}`}>{note || "Press one pin and then another to connect them, or drag between them. Press a part to change it."}</p>
        {cut !== null && <button type="button" className="button" onClick={() => unwire(cut)}>Remove the wire</button>}
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="panel space-y-4">
          <h2>{pick ? `${SPECS[pick.kind].name} ${pick.id}` : "Choose a part"}</h2>
          {pick ? <div className="flex flex-wrap items-end gap-3">
            {SPECS[pick.kind].fields.map(([key, label, initial]) => <label key={key} className="w-40">{label}<input className="field mt-1" value={pick.values[key] ?? initial} maxLength={20} onChange={(e) => edit(pick.id, { values: { ...pick.values, [key]: e.target.value } }, false)} /></label>)}
            <button type="button" className="button" onClick={() => edit(pick.id, { turn: ((pick.turn + 1) % 4) as 0 })}>Turn</button><button type="button" className="button" onClick={() => remove(pick.id)}>Remove</button>
          </div> : <p className="text-soft">Press one in the drawing to set its value, turn it or remove it.</p>}
        </section>
        <section className="panel space-y-4">
          <h2>Simulate</h2>
          <div className="flex flex-wrap items-end gap-3">
            <label className="w-56">Show<select className="field mt-1" value={mode} onChange={(e) => { setMode(e.target.value as Mode); setResult(null); }}><option value="operating_point">Steady voltages</option><option value="transient">Voltage over time</option><option value="frequency">Response over frequency</option></select></label>
            {mode === "transient" && <label className="w-32">For<input className="field mt-1" value={stop} onChange={(e) => setStop(e.target.value)} /></label>}
            {mode === "frequency" && <><label className="w-32">From<input className="field mt-1" value={low} onChange={(e) => setLow(e.target.value)} /></label><label className="w-32">To<input className="field mt-1" value={high} onChange={(e) => setHigh(e.target.value)} /></label></>}
          </div>
          <button type="button" className="button button-primary" disabled={busy} onClick={run}>{busy ? "Simulating" : "Run the circuit"}</button>
          <p className="text-soft">This runs ngspice, a circuit simulator that engineers use. {mode === "operating_point" ? "Voltages are measured from ground." : "Add probes to choose what is plotted."}</p>
        </section>
      </div>
      {shown && <ResultSheet data={shown} />}
    </div>
  );
}
