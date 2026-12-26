"use client";

import { useRef, useState, useTransition } from "react";
import { runTool } from "@/lib/actions";
import { quantity } from "@/lib/format";
import type { ToolResult } from "@/lib/types";
import { ResultSheet } from "./result-sheet";

type Kind = "pinned" | "roller" | "fixed" | "point" | "spread" | "moment";
/** `to` is the other end of a spread load. `value` is in kN, kN/m or kN m. */
export interface Item { id: number; kind: Kind; at: number; to: number; value: number }
const NAMES: Record<Kind, string> = { pinned: "Pinned support", roller: "Roller support", fixed: "Fixed support", point: "Point load", spread: "Spread load", moment: "Moment" };
const UNIT: Partial<Record<Kind, string>> = { point: "kN", spread: "kN/m", moment: "kN m" };
const support = (k: Kind) => k === "pinned" || k === "roller" || k === "fixed";
const START: Item[] = [{ id: 1, kind: "pinned", at: 0, to: 0, value: 0 }, { id: 2, kind: "roller", at: 6, to: 0, value: 0 }, { id: 3, kind: "point", at: 2, to: 0, value: 10 }, { id: 4, kind: "spread", at: 3, to: 6, value: 4 }];
const STUFF = { "Steel, 200 GPa": "200", "Aluminium, 70 GPa": "70", "Concrete, 30 GPa": "30", "Timber, 11 GPa": "11" };

export function toBeam(length: number, items: Item[], modulus: number, inertia: number) {
  const of = (...kinds: Kind[]) => items.filter((i) => kinds.includes(i.kind));
  return {
    length, supports: of("pinned", "roller", "fixed").map((i) => ({ position: i.at, type: i.kind })),
    point_loads: of("point").map((i) => ({ position: i.at, force: i.value * 1000 })),
    distributed_loads: of("spread").map((i) => ({ start: Math.min(i.at, i.to), end: Math.max(i.at, i.to), start_value: i.value * 1000 })),
    moments: of("moment").map((i) => ({ position: i.at, moment: i.value * 1000 })),
    ...(modulus > 0 && inertia > 0 && { elastic_modulus: modulus * 1e9, second_moment_of_area: inertia * 1e-8 }),
  };
}

const W = 1000, H = 300, LEFT = 60, RIGHT = 940, Y = 170;
const Arrow = ({ x, up, top = 95 }: { x: number; up?: boolean; top?: number }) => { const [tail, head] = up ? [Y + top, Y + 12] : [Y - top, Y - 8], d = up ? 11 : -11; return <path d={`M${x} ${tail}V${head}M${x - 6} ${head + d}L${x} ${head}L${x + 6} ${head + d}`} />; };

export function BeamBoard({ projectId }: { projectId: string }) {
  const [length, setLength] = useState("6"), [span, setSpan] = useState(6), [items, setItems] = useState(START), [chosen, setChosen] = useState<number | null>(3);
  const [modulus, setModulus] = useState("200"), [inertia, setInertia] = useState("8360");
  const [note, setNote] = useState(""), [result, setResult] = useState<ToolResult | null>(null), [stale, setStale] = useState(false);
  const [busy, start] = useTransition();
  const svg = useRef<SVGSVGElement>(null), held = useRef<{ id: number; end: "at" | "to"; off: number } | null>(null);
  const grid = span <= 2 ? 0.01 : span <= 20 ? 0.1 : 1;
  const x = (m: number) => LEFT + (m / span) * (RIGHT - LEFT);
  const snap = (m: number) => Math.min(span, Math.max(0, Number((Math.round(m / grid) * grid).toFixed(3))));
  const pick = items.find((i) => i.id === chosen);

  const edit = (id: number, change: Partial<Item>) => { setItems((all) => all.map((i) => (i.id === id ? { ...i, ...change } : i))); setStale(true); };
  const metres = (e: React.PointerEvent) => { const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse()); return ((at.x - LEFT) / (RIGHT - LEFT)) * span; };
  const grab = (i: Item, end: "at" | "to") => (e: React.PointerEvent) => { e.stopPropagation(); held.current = { id: i.id, end, off: metres(e) - i[end] }; setChosen(i.id); };
  function drag(e: React.PointerEvent) {
    const h = held.current, item = h && items.find((i) => i.id === h.id);
    if (!h || !item) return;
    const to = snap(metres(e) - h.off);
    if (h.end === "at" && item.kind === "spread") { const width = item.to - item.at, at = Math.min(Math.max(to, Math.max(0, -width)), span - Math.max(0, width)); return edit(item.id, { at: snap(at), to: snap(at + width) }); }
    edit(item.id, { [h.end]: to });
  }
  function add(kind: Kind) {
    const id = Math.max(0, ...items.map((i) => i.id)) + 1, taken = items.filter((i) => support(i.kind)).map((i) => i.at);
    const free = [0, span, span / 2, span / 4, (3 * span) / 4].map(snap).find((v) => !taken.includes(v)) ?? 0;
    setItems([...items, { id, kind, at: support(kind) ? free : snap(kind === "spread" ? span / 4 : span / 2), to: snap((3 * span) / 4), value: support(kind) ? 0 : 5 }]);
    setChosen(id); setStale(true); setNote(`${NAMES[kind]} added. Drag it to where it belongs.`);
  }
  const remove = (id: number) => { setItems(items.filter((i) => i.id !== id)); setChosen(null); setStale(true); };
  /** Waits until the length is typed, then keeps every part at the same share of the beam. */
  function resize() {
    const now = Number(length);
    if (!(now >= 0.1 && now <= 1000)) { setLength(String(span)); return setNote("Use a length from 0.1 to 1000 m."); }
    if (now === span) return;
    setItems(items.map((i) => ({ ...i, at: Number(((i.at / span) * now).toFixed(3)), to: Number(((i.to / span) * now).toFixed(3)) })));
    setSpan(now); setStale(true); setNote("");
  }
  const solve = () => start(async () => {
      const reply = await runTool("analyze_beam", toBeam(span, items, Number(modulus), Number(inertia)), projectId).catch(() => ({ ok: false as const, message: "Studio lost its connection. Try again." }));
      const problem = reply.ok ? reply.data.error?.message : reply.message;
      setNote(problem ? problem.charAt(0).toUpperCase() + problem.slice(1) + "." : "");
      setResult(reply.ok && !reply.data.error ? reply.data : null); setStale(false);
  });

  const out = result && !stale ? result.result as { position: number[]; signals: { name: string; samples: number[] }[]; reactions: { position: number; force: number }[] } : null;
  const bend = out?.signals.find((s) => s.name === "Deflection")?.samples, reach = Math.max(...(bend ?? []).map(Math.abs), 0);
  const bent = bend && reach > 0 ? out!.position.map((p, i) => `${x(p).toFixed(1)},${(Y - (bend[i]! / reach) * 42).toFixed(1)}`).join(" ") : "";
  const tone = (i: Item) => (i.id === chosen ? "var(--color-blue)" : support(i.kind) ? "var(--color-ink)" : "var(--color-civil)");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Add to the beam">
        {(Object.keys(NAMES) as Kind[]).map((k) => <button key={k} type="button" className="button" onClick={() => add(k)}>Add {NAMES[k].toLowerCase()}</button>)}
      </div>
      <div className="overflow-x-auto rounded-panel border border-line">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Beam drawing" className="drawing-grid block w-full min-w-[40rem] select-none" fontSize={17}
          onPointerMove={drag} onPointerUp={() => { held.current = null; }} onPointerLeave={() => { held.current = null; }} onPointerDown={() => setChosen(null)}>
          <rect x={LEFT} y={Y - 5} width={RIGHT - LEFT} height={10} fill="var(--color-ink)" />
          {bent && <polyline points={bent} fill="none" stroke="var(--color-blue)" strokeWidth={3} strokeDasharray="8 5" />}
          {out?.reactions.map((r) => <g key={r.position} stroke="var(--color-green)" strokeWidth={3} fill="none"><g transform={`translate(0 ${r.force < 0 ? 0 : 30})`}><Arrow x={x(r.position)} up={r.force >= 0} top={r.force < 0 ? 40 : 75} /></g><text x={x(r.position)} y={H - 4} textAnchor="middle" stroke="none" fill="var(--color-green)" fontWeight={600}>{quantity(r.force, "N")}</text></g>)}
          {items.map((i) => {
            const p = x(i.at), q = x(i.to), what = `${NAMES[i.kind]} at ${i.at} m${i.kind === "spread" ? ` to ${i.to} m` : ""}${UNIT[i.kind] ? `, ${i.value} ${UNIT[i.kind]}` : ""}`;
            return (
              <g key={i.id} tabIndex={0} role="button" aria-label={what} aria-pressed={i.id === chosen} className="cursor-ew-resize touch-none" stroke={tone(i)} strokeWidth={i.id === chosen ? 3.5 : 2.5} fill="none" onPointerDown={grab(i, "at")} onFocus={() => setChosen(i.id)}
                onKeyDown={(e) => { const by = { ArrowLeft: -grid, ArrowRight: grid }[e.key]; if (by) { e.preventDefault(); edit(i.id, { at: snap(i.at + by), to: i.kind === "spread" ? snap(i.to + by) : i.to }); } else if (e.key === "Delete" || e.key === "Backspace") remove(i.id); }}>
                {support(i.kind) ? <>
                  <rect x={p - 22} y={Y - 34} width={44} height={74} fill="transparent" stroke="none" />
                  {i.kind === "fixed" ? <path d={`M${p} ${Y - 32}v64${[-28, -14, 0, 14, 28].map((d) => `M${p} ${Y + d}l${i.at > span / 2 ? 10 : -10} 8`).join("")}`} strokeWidth={4} /> : <path d={`M${p} ${Y + 6}l-15 24h30z${i.kind === "pinned" ? `M${p - 22} ${Y + 32}h44` : `M${p - 22} ${Y + 42}h44`}`} fill="var(--color-paper)" />}
                  {i.kind === "roller" && <><circle cx={p - 8} cy={Y + 36} r={4.5} /><circle cx={p + 8} cy={Y + 36} r={4.5} /></>}
                </> : i.kind === "point" ? <>
                  <rect x={p - 18} y={Y - 125} width={36} height={118} fill="transparent" stroke="none" />
                  {i.value < 0 ? <path d={`M${p} ${Y - 10}V${Y - 95}M${p - 6} ${Y - 84}L${p} ${Y - 95}L${p + 6} ${Y - 84}`} /> : <Arrow x={p} />}
                  <text x={p} y={Y - 103} textAnchor="middle" stroke="none" fill="var(--color-ink)" fontWeight={600}>{i.value} kN</text>
                </> : i.kind === "spread" ? <>
                  <rect x={Math.min(p, q)} y={Y - 52} width={Math.max(1, Math.abs(q - p))} height={44} fill={tone(i)} fillOpacity={0.12} />
                  {Array.from({ length: Math.max(2, Math.round(Math.abs(q - p) / 45) + 1) }, (_, n, m = Math.max(1, Math.round(Math.abs(q - p) / 45))) => { const at = p + ((q - p) * n) / m, v = i.value < 0 ? [Y - 8, Y - 50, 8] : [Y - 50, Y - 8, -8]; return <path key={n} d={`M${at} ${v[0]}V${v[1]}M${at - 4} ${v[1]! + v[2]!}L${at} ${v[1]}L${at + 4} ${v[1]! + v[2]!}`} strokeWidth={2} />; })}
                  <text x={(p + q) / 2} y={Y - 60} textAnchor="middle" stroke="none" fill="var(--color-ink)" fontWeight={600}>{i.value} kN/m</text>
                  <circle cx={q} cy={Y - 52} r={8} fill="var(--color-paper)" className="cursor-ew-resize" onPointerDown={grab(i, "to")} />
                </> : <>
                  <circle cx={p} cy={Y} r={34} fill="transparent" stroke="none" />
                  <path d={i.value < 0 ? `M${p - 20} ${Y + 16}A26 26 0 1 1 ${p + 20} ${Y + 16}M${p + 24} ${Y + 4}L${p + 20} ${Y + 16}L${p + 8} ${Y + 13}` : `M${p + 20} ${Y + 16}A26 26 0 1 0 ${p - 20} ${Y + 16}M${p - 24} ${Y + 4}L${p - 20} ${Y + 16}L${p - 8} ${Y + 13}`} />
                  <text x={p} y={Y - 34} textAnchor="middle" stroke="none" fill="var(--color-ink)" fontWeight={600}>{i.value} kN m</text>
                </>}
              </g>
            );
          })}
          <g stroke="var(--color-edge)" fill="var(--color-soft)" fontSize={15}><path d={`M${LEFT} 24H${RIGHT}M${LEFT} 17v14M${RIGHT} 17v14`} /><text x={W / 2} y={18} textAnchor="middle" stroke="none">{span} m</text></g>
        </svg>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="panel space-y-4">
          <h2>{pick ? NAMES[pick.kind] : "Choose a support or a load"}</h2>
          {pick ? (
            <div className="flex flex-wrap items-end gap-3" key={pick.id}>
              <NumberField label={pick.kind === "spread" ? "From, in metres" : "Position in metres"} value={pick.at} set={(v) => edit(pick.id, { at: Math.min(span, Math.max(0, v)) })} />
              {pick.kind === "spread" && <NumberField label="To, in metres" value={pick.to} set={(v) => edit(pick.id, { to: Math.min(span, Math.max(0, v)) })} />}
              {UNIT[pick.kind] && <NumberField label={`Size in ${UNIT[pick.kind]}`} value={pick.value} set={(v) => edit(pick.id, { value: v })} />}
              <button type="button" className="button" onClick={() => remove(pick.id)}>Remove</button>
              {UNIT[pick.kind] && <p className="w-full text-soft">{pick.kind === "moment" ? "Positive turns anticlockwise." : "Positive pushes down."}</p>}
            </div>
          ) : <p className="text-soft">Press one in the drawing to change it, or drag it along the beam.</p>}
        </section>
        <section className="panel space-y-4">
          <h2>The beam</h2>
          <div className="flex flex-wrap items-end gap-3">
            <label className="w-36">Length in metres<input className="field mt-1" inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} onBlur={resize} onKeyDown={(e) => { if (e.key === "Enter") resize(); }} /></label>
            <label className="w-52">Material<select className="field mt-1" value={modulus} onChange={(e) => { setModulus(e.target.value); setStale(true); }}>{Object.entries(STUFF).map(([n, v]) => <option key={v} value={v}>{n}</option>)}</select></label>
            <label className="w-60">Second moment of area in cm⁴<input className="field mt-1" inputMode="decimal" value={inertia} onChange={(e) => { setInertia(e.target.value); setStale(true); }} /></label>
          </div>
          <button type="button" className="button button-primary" disabled={busy} onClick={solve}>{busy ? "Solving" : "Solve the beam"}</button>
        </section>
      </div>
      <p role="status" className={note && !result ? "text-red" : ""}>{note}</p>
      {result && (stale ? <p className="rounded-panel border border-amber p-4">The beam changed. Solve it again to see the new result.</p> : <><p className="text-soft">Green arrows are what the supports push back with. The dashed blue line is how the beam bends, drawn much larger than it is.</p><ResultSheet data={result} /></>)}
    </div>
  );
}

/** Keeps what is being typed, such as "-" or "2.", until it is a number. */
function NumberField({ label, value, set }: { label: string; value: number; set: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return <label className="w-40">{label}<input className="field mt-1" inputMode="decimal" value={text ?? String(value)} onChange={(e) => { setText(e.target.value); if (e.target.value.trim() && Number.isFinite(Number(e.target.value))) set(Number(e.target.value)); }} onBlur={() => setText(null)} /></label>;
}
