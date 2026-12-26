"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { runTool } from "@/lib/actions";
import { type Bit, BOARDS, type Board, FLIP_FLOPS, GATES, isFlipFlop, isInput, loops, type Part, pins, solve, table, toCells, toGates, turn } from "@/lib/logic";
import type { ToolResult } from "@/lib/types";
import { type Trace } from "./waveforms";
import { Timing } from "./timing";
import { Working } from "./working";

const W = 900, H = 480;
/** The board stays while the app is open, also when another page is shown. */
let kept: Board | null = null;
/** The usual symbols, on 64 by 48 with the leads at 14 and 34 on the left and 24 on the right. */
const SHAPE: Record<string, string> = {
  AND: "M12 4h20a20 20 0 0 1 0 40H12z", OR: "M8 4c12 0 32 2 44 20C40 42 20 44 8 44c8-12 8-28 0-40z", NOT: "M12 5l36 19-36 19z",
};
const BODY: Record<string, string> = { NAND: "AND", NOR: "OR", XOR: "OR", XNOR: "OR" };
const FLIPS = new Set(["NAND", "NOR", "XNOR", "NOT"]);
const pinAt = (p: Part, i: number): [number, number] => [p.x - 32, p.y + (pins(p.kind) === 1 ? 0 : pins(p.kind) === 3 ? (i - 1) * 16 : isFlipFlop(p.kind) ? (i ? 16 : -16) : i ? 10 : -10)];
const outAt = (p: Part): [number, number] => [p.x + 32, p.y];
const colour = (bit: Bit) => (bit === undefined ? "var(--color-edge)" : bit ? "var(--color-orange)" : "var(--color-ink)");
const say = (bit: Bit) => (bit === undefined ? "not connected" : bit ? "on" : "off");
const press = (act: () => void) => (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); act(); } };
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, Math.round(v / 10) * 10));

function Symbol({ kind, bit, bare }: { kind: Part["kind"]; bit: Bit; bare?: boolean }) {
  if (kind === "SWITCH") return <><rect x={8} y={8} width={48} height={32} rx={16} fill={bit ? "var(--color-orange)" : "var(--color-concrete)"} stroke="var(--color-ink)" strokeWidth={2} /><circle cx={bit ? 40 : 24} cy={24} r={11} fill="var(--color-paper)" stroke="var(--color-ink)" strokeWidth={2} /></>;
  if (kind === "LIGHT") return <><circle cx={26} cy={24} r={26} fill={bit ? "var(--color-orange)" : "none"} opacity={0.25} /><circle cx={26} cy={24} r={17} fill={bit ? "var(--color-orange)" : "var(--color-paper)"} stroke="var(--color-ink)" strokeWidth={2} /><path d="M14 12l24 24M38 12L14 36" stroke="var(--color-ink)" strokeWidth={1.5} /></>;
  if (kind === "CLOCK") return <><rect x={8} y={6} width={48} height={36} rx={4} fill={bit ? "var(--color-orange)" : "var(--color-paper)"} stroke="var(--color-ink)" strokeWidth={2} /><path d="M15 31v-14h11v14h11v-14h11v14" fill="none" stroke="var(--color-ink)" strokeWidth={2} /></>;
  if (isFlipFlop(kind)) {
    const names = kind === "JKFF" ? ["J", "K", ""] : [kind[0]!, ""], at = (i: number) => (kind === "JKFF" ? 8 + i * 16 : i ? 40 : 8);
    return (
      <g stroke="var(--color-ink)" strokeWidth={2} strokeLinejoin="round">
        <path d={names.map((_, i) => `M0 ${at(i)}h12`).join("") + "M52 24h12"} fill="none" /><rect x={12} y={-4} width={40} height={56} fill={bit ? "var(--color-orange)" : "var(--color-paper)"} fillOpacity={bit ? 0.35 : 1} /><path d="M12 34l9 6-9 6" fill="none" />
        <g fill="var(--color-ink)" stroke="none" fontSize={12} fontWeight={600}>{names.map((n, i) => <text key={i} x={16} y={at(i) + 4}>{n}</text>)}<text x={39} y={28}>Q</text></g>
      </g>);
  }
  const two = pins(kind) === 2;
  return (
    <g fill="var(--color-paper)" stroke="var(--color-ink)" strokeWidth={2} strokeLinejoin="round">
      <path d={two ? "M0 14h14M0 34h14M50 24h14" : "M0 24h12M48 24h16"} fill="none" />
      <path d={SHAPE[BODY[kind] ?? kind]} />
      {/^X/.test(kind) && <path d="M2 4c8 12 8 28 0 40" fill="none" />}
      {FLIPS.has(kind) && <circle cx={55} cy={24} r={4} />}
      {!bare && <text x={kind === "NOT" ? 24 : 29} y={28} textAnchor="middle" fill="var(--color-ink)" stroke="none" fontSize={11} fontWeight={600}>{kind}</text>}
    </g>
  );
}

const curve = ([ax, ay]: [number, number], [bx, by]: [number, number]) => { const pull = Math.max(30, Math.abs(bx - ax) / 2); return `M${ax} ${ay}C${ax + pull} ${ay} ${bx - pull} ${by} ${bx} ${by}`; };

export function LogicBoard({ projectId }: { projectId: string }) {
  const [board, setBoard] = useState<Board>(() => kept ?? BOARDS[1]!.board);
  const [chosen, setChosen] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const [tip, setTip] = useState<[number, number] | null>(null);
  const [note, setNote] = useState("");
  const [answer, setAnswer] = useState<ToolResult | null>(null);
  const [busy, start] = useTransition();
  const [running, setRunning] = useState(false), [pace, setPace] = useState(500), [past, setPast] = useState<Record<string, Bit>[]>([]), [run, setRun] = useState<Trace[] | null>(null);
  const svg = useRef<SVGSVGElement>(null), held = useRef<{ id: string; dx: number; dy: number } | null>(null), dragged = useRef(false);

  const now = useRef(board);
  useEffect(() => { kept = board; now.current = board; }, [board]);
  const clocked = board.parts.some((p) => isFlipFlop(p.kind)), clocks = board.parts.filter((p) => p.kind === "CLOCK");
  /** Every change of a switch or the clock goes through here, so the flip-flops and the diagram see it. */
  const set = (levels: Record<string, boolean>) => { const next = turn(now.current, levels); now.current = next; setBoard(next); setPast((all) => [...all, solve(next)].slice(-32)); };
  const tick = () => { const all = now.current.parts.filter((p) => p.kind === "CLOCK"), up = !all[0]?.on; if (all.length) set(Object.fromEntries(all.map((c) => [c.id, up]))); };
  const latest = useRef(tick);
  useEffect(() => { latest.current = tick; });
  useEffect(() => { if (!running) return; const id = setInterval(() => latest.current(), pace); return () => clearInterval(id); }, [running, pace]);

  const live = useMemo(() => solve(board), [board]), rows = useMemo(() => table(board), [board]);
  const byId = Object.fromEntries(board.parts.map((p) => [p.id, p])) as Record<string, Part>;
  const pick = chosen ? byId[chosen] : undefined;
  const title = (p: Part) => (p.kind === "SWITCH" ? `Switch ${p.id}` : p.kind === "CLOCK" ? `Clock ${p.id}` : isFlipFlop(p.kind) ? `${p.kind.replace("FF", "")} flip-flop ${p.id}` : p.kind === "LIGHT" ? `Light ${p.id}` : `${p.kind} gate ${p.id}`);

  /** A change to the wiring makes the simplified form out of date. */
  const rewire = (next: Board, words = "") => { setBoard(next); setAnswer(null); setRun(null); setPast([]); setNote(words); };
  const load = (next: Board) => { setRunning(false); setChosen(null); setFrom(null); rewire(next); };
  const move = (id: string, x: number, y: number) => setBoard((b) => ({ ...b, parts: b.parts.map((p) => (p.id === id ? { ...p, x: clamp(x, 40, W - 40), y: clamp(y, 40, H - 40) } : p)) }));
  const flip = (id: string) => set({ [id]: !byId[id]?.on });

  function add(kind: Part["kind"]) {
    if (board.parts.length >= 60) return setNote("The board is full at 60 parts.");
    const names = kind === "SWITCH" ? [..."ABCDEFGH"] : kind === "CLOCK" ? ["CLK"] : isFlipFlop(kind) ? Array.from({ length: 30 }, (_, i) => `F${i + 1}`) : Array.from({ length: 70 }, (_, i) => `${kind === "LIGHT" ? "L" : "G"}${i + 1}`);
    const id = names.find((n) => !byId[n]);
    if (!id) return setNote(kind === "CLOCK" ? "One clock is enough: connect it to every flip-flop." : "A board can have 8 switches at most.");
    const x = isInput(kind) ? 80 : kind === "LIGHT" ? 820 : 450;
    const y = Array.from({ length: 11 }, (_, i) => 60 + i * 40).find((v) => !board.parts.some((p) => Math.abs(p.x - x) < 70 && Math.abs(p.y - v) < 50)) ?? 240;
    rewire({ ...board, parts: [...board.parts, { id, kind, x, y }] }, `${id} is on the board.`);
    setChosen(id);
  }
  function remove(id: string) {
    rewire({ parts: board.parts.filter((p) => p.id !== id), wires: Object.fromEntries(Object.entries(board.wires).filter(([to, by]) => by !== id && !to.startsWith(`${id}.`))) }, `${id} was removed.`);
    setChosen(null); setFrom(null);
  }
  function join(to: string, pin: number, by = from) {
    if (!by) { // pressing a connected input takes its wire off
      if (!board.wires[`${to}.${pin}`]) return setNote("Start at the right side of a switch or gate, then press an input.");
      const wires = { ...board.wires }; delete wires[`${to}.${pin}`];
      return rewire({ ...board, wires }, "The wire was removed.");
    }
    setFrom(null); setTip(null);
    if (loops(board, by, to)) return setNote("That wire would feed a gate from itself. Put a flip-flop in the loop.");
    rewire({ ...board, wires: { ...board.wires, [`${to}.${pin}`]: by } }, `${by} is connected to ${to}.`);
  }
  function rename(id: string, name: string) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,11}$/.test(name) || byId[name] || /^(and|or|not|nand|nor|xor|xnor)$/i.test(name)) return setNote("Use letters and digits, starting with a letter, and a name that is free.");
    rewire({ parts: board.parts.map((p) => (p.id === id ? { ...p, id: name } : p)), wires: Object.fromEntries(Object.entries(board.wires).map(([to, by]) => [to.startsWith(`${id}.`) ? name + to.slice(id.length) : to, by === id ? name : by])) });
    setChosen(name);
  }
  const spot = (e: React.PointerEvent): [number, number] => { const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse()); return [at.x, at.y]; };
  /** Dragging a wire ends on whatever input is under the pointer. */
  function drop(e: React.PointerEvent) {
    if (held.current) { held.current = null; return; }
    if (!from || !tip) return;
    const pin = document.elementsFromPoint(e.clientX, e.clientY).map((n) => (n as SVGElement).dataset?.pin).find(Boolean);
    setTip(null);
    if (pin) { const dot = pin.lastIndexOf("."); join(pin.slice(0, dot), Number(pin.slice(dot + 1))); }
  }
  const simplify = () => start(async () => {
    const reply = await runTool("analyze_logic", toGates(board), projectId).catch(() => ({ ok: false as const, message: "Studio lost its connection. Try again." }));
    if (!reply.ok) return setNote(reply.message);
    if (reply.data.error) return setNote(reply.data.error.message);
    setAnswer(reply.data);
  });
  const record = () => start(async () => {
    setRunning(false);
    const reply = await runTool("simulate_logic", toCells(board, 32), projectId).catch(() => ({ ok: false as const, message: "Studio lost its connection. Try again." }));
    if (!reply.ok) return setNote(reply.message);
    if (reply.data.error) return setNote(reply.data.error.message);
    setRun((reply.data.result?.signals ?? []) as Trace[]);
  });
  const watched = board.parts.filter((p) => (isInput(p.kind) || p.kind === "LIGHT") && live[p.id] !== undefined);
  const outputs = (answer?.result?.outputs ?? []) as { name: string; simplified: string; exclusive_or: string | null }[];

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Start from an example">
          {BOARDS.map((b) => <button key={b.name} type="button" className="button" onClick={() => { load(b.board); setNote(b.about); }}>{b.name}</button>)}
          <button type="button" className="button" onClick={() => load({ parts: [], wires: {} })}>Clear the board</button>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Add a part">
          {(["SWITCH", "CLOCK", ...GATES, ...FLIP_FLOPS, "LIGHT"] as const).map((k) => <button key={k} type="button" className="button gap-2 pl-2" aria-label={`Add ${k === "SWITCH" ? "a switch" : k === "CLOCK" ? "a clock" : isFlipFlop(k) ? `a ${k.replace("FF", "")} flip-flop` : k === "LIGHT" ? "a light" : `${/^[AONX]/.test(k) && k !== "NOT" && k !== "NOR" && k !== "NAND" ? "an" : "a"} ${k} gate`}`} onClick={() => add(k)}><svg viewBox={isFlipFlop(k) ? "-2 -7 68 62" : "-2 0 68 48"} aria-hidden="true" className="h-7 w-10"><Symbol kind={k} bit={0} bare /></svg>{k === "SWITCH" ? "Switch" : k === "CLOCK" ? "Clock" : isFlipFlop(k) ? `${k.replace("FF", "")} flip-flop` : k === "LIGHT" ? "Light" : k}</button>)}
        </div>
      </div>
      <div className="overflow-x-auto rounded-panel border border-line">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Circuit board" className="drawing-grid block w-full min-w-[44rem] select-none"
          onPointerDown={(e) => { if (e.target === svg.current) { setChosen(null); setFrom(null); } }}
          onPointerMove={(e) => { const [x, y] = spot(e), h = held.current; if (h) { dragged.current = true; move(h.id, x - h.dx, y - h.dy); } else if (from && e.buttons) setTip([x, y]); }}
          onPointerUp={drop} onPointerCancel={() => { held.current = null; setTip(null); }}
          onKeyDown={(e) => { if (e.key === "Escape") { setFrom(null); setTip(null); setNote(""); } }}>
          <g fill="none" strokeLinecap="round">
            {Object.entries(board.wires).map(([to, by]) => { const dot = to.lastIndexOf("."), a = byId[by], b = byId[to.slice(0, dot)]; return a && b && <path key={to} data-wire={to} d={curve(outAt(a), pinAt(b, Number(to.slice(dot + 1))))} stroke={colour(live[by])} strokeWidth={live[by] ? 4 : 2.5} strokeDasharray={live[by] === undefined ? "5 6" : undefined} />; })}
            {from && tip && byId[from] && <path d={curve(outAt(byId[from]!), tip)} stroke="var(--color-blue)" strokeWidth={3} strokeDasharray="6 6" pointerEvents="none" />}
          </g>
          {board.parts.map((p) => (
            <g key={p.id}>
              <g transform={`translate(${p.x - 32} ${p.y - 24})`} tabIndex={0} role="button" aria-label={`${title(p)}, ${say(live[p.id])}`} aria-pressed={isInput(p.kind) ? !!p.on : undefined} className="cursor-grab touch-none"
                onPointerDown={(e) => { const [x, y] = spot(e); held.current = { id: p.id, dx: x - p.x, dy: y - p.y }; dragged.current = false; setChosen(p.id); setFrom(null); }}
                onClick={() => { if (isInput(p.kind) && !dragged.current) flip(p.id); }}
                onFocus={() => setChosen(p.id)}
                onKeyDown={(e) => {
                  const by = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
                  if (by) { e.preventDefault(); move(p.id, p.x + by[0]!, p.y + by[1]!); } else if (e.key === "Delete" || e.key === "Backspace") remove(p.id); else if (isInput(p.kind)) press(() => flip(p.id))(e);
                }}>
                <rect x={0} y={-2} width={64} height={52} rx={6} fill="transparent" stroke={chosen === p.id ? "var(--color-blue)" : "none"} strokeWidth={2} strokeDasharray="4 4" />
                <Symbol kind={p.kind} bit={live[p.id]} />
              </g>
              {(isInput(p.kind) || p.kind === "LIGHT" || isFlipFlop(p.kind)) && <text x={p.kind === "LIGHT" ? p.x - 6 : p.x} y={p.y + (isFlipFlop(p.kind) ? 46 : 42)} textAnchor="middle" fontSize={16} fontWeight={600} fill="var(--color-ink)" pointerEvents="none">{p.id}</text>}
              {Array.from({ length: pins(p.kind) }, (_, i) => { const [x, y] = pinAt(p, i), by = board.wires[`${p.id}.${i}`]; return (
                <g key={i} data-pin={`${p.id}.${i}`} tabIndex={0} role="button" className="cursor-pointer" aria-label={`Input ${pins(p.kind) === 1 ? "" : `${i + 1} `}of ${p.id}, ${by ? `connected to ${by}` : "free"}`} onClick={() => join(p.id, i)} onKeyDown={press(() => join(p.id, i))}>
                  <circle data-pin={`${p.id}.${i}`} cx={x - 3} cy={y} r={10} fill="transparent" /><circle data-pin={`${p.id}.${i}`} cx={x} cy={y} r={5} fill={by ? colour(live[by]) : "var(--color-paper)"} stroke={from ? "var(--color-blue)" : "var(--color-ink)"} strokeWidth={from ? 3 : 2} />
                </g>); })}
              {p.kind !== "LIGHT" && (() => { const begin = () => { setFrom(p.id); setNote(`Now press the input that ${p.id} should go to.`); }; return (
                <g tabIndex={0} role="button" className="cursor-crosshair touch-none" aria-label={`Output of ${p.id}`} aria-pressed={from === p.id} onPointerDown={(e) => { e.stopPropagation(); begin(); }} onKeyDown={press(begin)}>
                  <circle cx={p.x + 35} cy={p.y} r={12} fill="transparent" /><circle cx={p.x + 32} cy={p.y} r={5} fill={from === p.id ? "var(--color-blue)" : colour(live[p.id])} stroke="var(--color-ink)" strokeWidth={2} />
                </g>); })()}
            </g>
          ))}
        </svg>
      </div>
      <div className="flex min-h-11 flex-wrap items-center gap-3">
        <p role="status" className="max-w-prose flex-1 basis-72">{note || "Press a switch to turn it on. Drag from the right side of a part to an input to connect them. Press a connected input to take its wire off."}</p>
        {pick && (isInput(pick.kind) || pick.kind === "LIGHT") && (
          <form key={pick.id} className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get("name")).trim(); if (name !== pick.id) rename(pick.id, name); }}>
            <label htmlFor="part-name">Name</label><input id="part-name" name="name" defaultValue={pick.id} maxLength={12} className="field w-28" /><button className="button">Rename</button>
          </form>
        )}
        {pick && <button type="button" className="button" onClick={() => remove(pick.id)}>Remove {pick.id}</button>}
      </div>
      {(clocked || clocks.length > 0) && (
        <section className="panel space-y-4">
          <h2>Timing</h2>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="button button-primary" disabled={!clocks.length} aria-pressed={running} onClick={() => setRunning(!running)}>{running ? "Stop the clock" : "Run the clock"}</button>
            <button type="button" className="button" disabled={!clocks.length || running} onClick={tick}>One step</button>
            <label className="flex items-center gap-2">Speed<select className="field w-32" value={pace} onChange={(e) => setPace(Number(e.target.value))}><option value={1000}>Slow</option><option value={500}>Medium</option><option value={150}>Fast</option></select></label>
            <button type="button" className="button" onClick={() => rewire({ ...board, parts: board.parts.map((p) => (isFlipFlop(p.kind) || p.kind === "CLOCK" ? { ...p, on: false } : p)) }, "Every flip-flop holds 0.")}>Reset</button>
            <button type="button" className="button" disabled={!clocked || !clocks.length || busy} onClick={record}>{busy ? "Recording" : "Record 16 pulses"}</button>
          </div>
          {past.length > 1 ? <Timing title="On the board" traces={watched.map((p) => ({ name: p.id, unit: "", samples: past.map((h) => h[p.id] ?? 0) }))} /> : <p className="text-soft">{clocks.length ? "Run the clock, or step it, to draw the diagram." : "Add a clock and connect it to the clock input of each flip-flop: the lowest one, with the small triangle."}</p>}
          {run && <Timing title="Recorded by the simulator, from this state" traces={run} />}
        </section>)}
      {!clocked && <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="panel space-y-3">
          <h2>Truth table</h2>
          {rows ? (
            <div tabIndex={0} role="region" aria-label="Truth table" className="max-h-96 overflow-auto">
              <table className="number w-full text-center">
                <thead className="sticky top-0 bg-paper"><tr>{rows.inputs.map((n) => <th key={n} scope="col" className="px-3 py-1 !text-center font-medium">{n}</th>)}{rows.outputs.map((n, i) => <th key={n} scope="col" className={`px-3 py-1 !text-center font-semibold text-blue ${i ? "" : "border-l-2 border-edge"}`}>{n}</th>)}</tr></thead>
                <tbody>{rows.rows.map((r, i) => (
                  <tr key={i} aria-current={i === rows.now ? "true" : undefined} className={`border-t border-line ${i === rows.now ? "bg-ink text-paper" : ""}`}>
                    {r.in.map((b, j) => <td key={j} className="px-3 py-1 !text-center">{b}</td>)}{r.out.map((b, j) => <td key={j} className={`px-3 py-1 !text-center font-semibold ${j ? "" : "border-l-2 border-edge"}`}>{b}</td>)}
                  </tr>))}</tbody>
              </table>
            </div>
          ) : <p className="text-soft">Connect a light to see the table. Every input on the way to it needs a wire.</p>}
          {rows && <p className="text-soft">The dark row is what the board does now.</p>}
        </section>
        <section className="panel space-y-3" aria-live="polite">
          <h2>Simplest form</h2>
          <p className="max-w-prose">See if fewer gates can do the same job.</p>
          <button type="button" className="button button-primary" disabled={!rows || !rows.inputs.length || busy} onClick={simplify}>{busy ? "Working" : "Simplify"}</button>
          {answer && <>
            <dl className="space-y-2">{outputs.map((o) => <div key={o.name}><dt className="text-soft">{o.name}</dt><dd className="font-display text-2xl font-semibold text-blue [overflow-wrap:anywhere]">{o.simplified}</dd>{o.exclusive_or && <dd>or, with XOR gates only: <b>{o.exclusive_or}</b></dd>}</div>)}</dl>
            <p className="text-soft">· is AND, + is OR, &apos; is NOT.{answer.validation.checks.every((c) => c.passed) && " Checked against every row of the table."}</p>
            <Working key={answer.execution_id} steps={answer.working ?? []} start />
          </>}
        </section>
      </div>}
      <p className="max-w-prose text-soft">This is ideal logic. Real chips take time to switch and have voltage limits, which this board does not show. <Link href="/tools/analyze_logic" className="text-blue underline">Type an expression instead</Link></p>
    </div>
  );
}
