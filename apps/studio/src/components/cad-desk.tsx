"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ACCEPT, CadError, faceAt, measure, type Model, scaled, toObj, together, toStl, type Unit, UNITS, type Vec } from "@/lib/cad";
import { boxOf, contains, type Drawing, lengthOf, type Point, type Shape, shapes, toSvg } from "@/lib/dxf";
import { openCad } from "@/lib/open-cad";
import { type CadStage, CadView, type Hit, type Look, type Side } from "./cad-view";
import { DrawingView, type SheetStage } from "./drawing-view";

interface Opened { name: string; model: Model | Drawing }
let kept: Opened | null = null; // stays open while the person looks at another page
const EXAMPLES = [["bearing-bracket.step", "Bearing bracket (STEP)"], ["gasket.dxf", "Gasket (DXF)"]] as const;
const MATERIALS: [string, number][] = [["Steel", 7850], ["Stainless steel", 8000], ["Aluminium", 2700], ["Brass", 8500], ["Copper", 8960], ["Titanium", 4430], ["PLA plastic", 1240], ["ABS plastic", 1040], ["Concrete", 2400], ["Hardwood", 700]];
const UNIT_WORDS: Record<Unit, string> = { mm: "millimetres", cm: "centimetres", m: "metres", in: "inches", ft: "feet" };

const num = (v: number) => (v === 0 ? "0" : Math.abs(v) >= 1e7 || Math.abs(v) < 1e-3 ? v.toExponential(3) : Number(v.toPrecision(6)).toLocaleString("en-GB", { maximumFractionDigits: 3 }));
const area = (v: number) => (v >= 1e6 ? `${num(v / 1e6)} m²` : `${num(v)} mm²`), volume = (v: number) => (v >= 1e9 ? `${num(v / 1e9)} m³` : v >= 1e3 ? `${num(v / 1e3)} cm³` : `${num(v)} mm³`), mass = (kg: number) => (kg >= 1 ? `${num(kg)} kg` : `${num(kg * 1000)} g`);
const save = (name: string, data: BlobPart, type: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000); };
const stem = (name: string) => name.replace(/\.[^.]+$/, "");

export function CadDesk({ artifact }: { artifact: { id: string; name: string } | null }) {
  const [opened, setOpened] = useState<Opened | null>(artifact ? null : kept), [busy, setBusy] = useState(""), [problem, setProblem] = useState(""), [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null), stop = useRef<AbortController | null>(null);

  async function open(name: string, size: number, read: () => Promise<ArrayBuffer>) {
    stop.current?.abort(); const mine = new AbortController(); stop.current = mine; setBusy(name); setProblem("");
    try { const model = await openCad(name, size, read, mine.signal); if (mine.signal.aborted) return; kept = { name, model }; setOpened(kept); }
    catch (e) { if (!mine.signal.aborted) setProblem(e instanceof CadError ? e.message : "This file did not open. It may be damaged, or too large for this computer's memory."); }
    if (stop.current === mine) { stop.current = null; setBusy(""); }
  }
  const take = (file?: File) => { if (file) void open(file.name, file.size, () => file.arrayBuffer()); };
  const fetched = (name: string, url: string) => void open(name, 1, async () => { const reply = await fetch(url); if (!reply.ok) throw new CadError("That file is not here any more."); return reply.arrayBuffer(); });
  const { id, name: made } = artifact ?? {};
  useEffect(() => { if (id && made) fetched(made, `/artifacts/${encodeURIComponent(id)}`); return () => stop.current?.abort(); }, [id, made]); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect

  return (
    <div className="space-y-6" onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}>
      <section aria-label="Open a file" className={`rounded-panel border-2 border-dashed p-5 ${over ? "border-blue bg-paper" : "border-edge"}`}>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="button button-primary" onClick={() => input.current?.click()}>Open a CAD file</button>
          <input ref={input} type="file" accept={ACCEPT} aria-label="CAD file" className="sr-only" tabIndex={-1} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
          {EXAMPLES.map(([file, words]) => <button key={file} type="button" className="button" onClick={() => fetched(file, `/examples/${file}`)}>{words}</button>)}
          {busy && <button type="button" className="button" onClick={() => { stop.current?.abort(); stop.current = null; setBusy(""); }}>Stop</button>}
        </div>
        <p className="mt-3 max-w-prose text-soft">Or drop a file here: STEP, IGES, BREP, STL, OBJ, 3MF or DXF. It opens on this computer and is not sent anywhere.</p>
        <p role="status" className={busy ? "mt-2 font-medium" : "sr-only"}>{busy ? `Opening ${busy}. A large STEP file can take a minute.` : opened ? `${opened.name} is open.` : ""}</p>
        {problem && <p role="alert" className="mt-2 text-red">{problem}</p>}
      </section>
      {opened && (opened.model.kind === "3d" ? <Solid key={`${opened.name}${opened.model.parts.length}`} name={opened.name} raw={opened.model} /> : <Sheet key={opened.name} name={opened.name} drawing={opened.model} />)}
    </div>
  );
}

const Facts = ({ rows }: { rows: [string, string][] }) => <dl className="space-y-2">{rows.map(([k, v]) => <div key={k}><dt className="text-soft">{k}</dt><dd className="number font-medium">{v}</dd></div>)}</dl>;
const UnitPick = ({ unit, set }: { unit: Unit; set: (u: Unit) => void }) => <label className="block">The file does not say its unit. One unit is<select className="field mt-1" value={unit} onChange={(e) => set(e.target.value as Unit)}>{(Object.keys(UNITS) as Unit[]).map((u) => <option key={u} value={u}>1 {UNIT_WORDS[u].replace(/s$/, "").replace("feet", "foot").replace("inche", "inch")}</option>)}</select></label>;
const between = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));

function Solid({ name, raw }: { name: string; raw: Model }) {
  const [unit, setUnit] = useState<Unit>("mm"), { model, sizes, all } = useMemo(() => { const model = scaled(raw, raw.hasUnit ? 1 : UNITS[unit]), sizes = model.parts.map(measure); return { model, sizes, all: together(sizes) }; }, [raw, unit]);
  const [drawing, setDrawing] = useState(false), [hidden, setHidden] = useState<ReadonlySet<number>>(new Set()), [hit, setHit] = useState<Hit | null>(null), [measuring, setMeasuring] = useState(false), [marks, setMarks] = useState<Vec[]>([]);
  const [axis, setAxis] = useState<"" | "0" | "1" | "2">(""), [depth, setDepth] = useState(50), [material, setMaterial] = useState("Steel"), [density, setDensity] = useState(7850), stage = useRef<CadStage>(null);
  const part = hit && model.parts[hit.part], face = part && hit ? faceAt(part, hit.triangle) : null, range = part?.faces?.find(([a, b]) => hit!.triangle >= a && hit!.triangle <= b) ?? null;
  const n = axis === "" ? null : (Number(axis) as 0 | 1 | 2), cutAt = n === null ? 0 : all.min[n] + (all.size[n] * depth) / 100;
  const look: Look = useMemo(() => ({ drawing, hidden, chosen: hit?.part ?? null, face: range, cut: n === null ? null : { axis: n, at: cutAt }, marks }), [drawing, hidden, hit, range, n, cutAt, marks]);
  const clicked = (h: Hit | null) => { if (!measuring) return setHit(h); if (h) setMarks((m) => (m.length === 2 ? [h.at] : [...m, h.at])); };
  const shown = hit ? sizes[hit.part]! : all, visible = model.parts.filter((_, i) => !hidden.has(i)), box = shown.size.map(num).join(" × ");
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="space-y-3">
        <figure className="overflow-hidden rounded-panel border border-line">
          <CadView parts={model.parts} min={all.min} max={all.max} look={look} label={`3D view of ${name}, ${all.size.map(num).join(" by ")} millimetres`} onHit={clicked} stageRef={stage} />
          <figcaption className="flex flex-wrap items-center gap-2 border-t border-line bg-paper p-3">
            {(["3d", "front", "right", "top"] as Side[]).map((s) => <button key={s} type="button" className="button" onClick={() => stage.current?.view(s)}>{s === "3d" ? "3D" : s[0]!.toUpperCase() + s.slice(1)}</button>)}
            <button type="button" className="button" aria-label="Turn left" onClick={() => stage.current?.turn(-Math.PI / 8)}>←</button><button type="button" className="button" aria-label="Turn right" onClick={() => stage.current?.turn(Math.PI / 8)}>→</button>
            <button type="button" className="button" aria-label="Zoom in" onClick={() => stage.current?.zoom(0.8)}>+</button><button type="button" className="button" aria-label="Zoom out" onClick={() => stage.current?.zoom(1.25)}>−</button>
            <button type="button" className="button aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper" aria-pressed={drawing} onClick={() => setDrawing(!drawing)}>Drawing look</button>
            <button type="button" className="button aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper" aria-pressed={measuring} onClick={() => { setMeasuring(!measuring); setMarks([]); setHit(null); }}>Measure a distance</button>
          </figcaption>
        </figure>
        <p role="status" className="min-h-6">{measuring ? (marks.length === 2 ? <>The distance is <strong className="number text-blue">{num(between(marks[0]!, marks[1]!))} mm</strong>: {["x", "y", "z"].map((a, i) => `${a} ${num(Math.abs(marks[0]![i]! - marks[1]![i]!))}`).join(", ")}. Click again to start a new one.</> : marks.length ? "Now click the second point." : "Click the first point. A click near a corner takes the corner.") : "Drag to turn, scroll to zoom, and click a face or part to see its size."}</p>
        <div className="flex flex-wrap items-end gap-4">
          <label className="w-56">Cut it open<select className="field mt-1" value={axis} onChange={(e) => setAxis(e.target.value as typeof axis)}><option value="">No cut</option><option value="0">Across x, from the right</option><option value="1">Across y, from the back</option><option value="2">Across z, from the top</option></select></label>
          {n !== null && <label className="min-w-48 flex-1">Where: <span className="number">{num(cutAt)} mm</span><input type="range" min={1} max={99} value={depth} onChange={(e) => setDepth(Number(e.target.value))} className="mt-3 block w-full accent-orange" /></label>}
        </div>
      </div>
      <div className="space-y-6">
        <section className="panel space-y-4" aria-label="Measurements">
          <h2 className="break-words">{hit && model.parts.length > 1 ? part!.name : name}</h2>
          {!raw.hasUnit && <UnitPick unit={unit} set={(u) => { setUnit(u); setMarks([]); }} />}
          {hit && face && <div className="rounded-panel border border-line p-3"><Facts rows={[["The face you clicked", { flat: "Flat", round: "Round", curved: "Curved" }[face.shape]], ...(face.diameter ? [["Diameter", `${num(face.diameter)} mm`] as [string, string]] : []), ["Area of the face", area(face.area)]]} /></div>}
          <Facts rows={[["Size in x, y and z", `${box} mm`], ["Surface area", area(shown.area)], ...(shown.closed !== false || shown.loose ? [["Volume", volume(shown.volume)], ["Mass", mass(shown.volume * 1e-9 * density)], ["Centre of mass in x, y and z", `${shown.centre.map((v) => num(Math.abs(v) < Math.max(...all.size) * 1e-4 ? 0 : v)).join(", ")} mm`]] as [string, string][] : []), ["Triangles", shown.triangles.toLocaleString("en-GB")]]} />
          {shown.loose && <p className="text-amber">The surfaces in this file are not joined, which is usual for IGES. The volume and mass are right only if the shape has no gaps.</p>}
          {shown.closed === false && !shown.loose && <p className="text-red">{hit || model.parts.length === 1 ? "This shape has gaps, so it is not a closed solid. Its volume and mass would be wrong." : "Some parts have gaps. Choose a closed part to see its volume and mass."}</p>}
          {shown.closed === null && <p className="text-soft">This shape is too large to check for gaps. If it has any, the volume and mass are wrong.</p>}
          <label className="block">Material<select className="field mt-1" value={material} onChange={(e) => { setMaterial(e.target.value); const d = MATERIALS.find(([m]) => m === e.target.value)?.[1]; if (d) setDensity(d); }}>{MATERIALS.map(([m, d]) => <option key={m} value={m}>{m}, {d} kg/m³</option>)}</select></label>
          {hit && <button type="button" className="button" onClick={() => setHit(null)}>Show the whole file</button>}
          <p className="text-soft">{raw.format === "STL" || raw.format === "OBJ" || raw.format === "3MF" ? "Measured from the triangles in the file." : "Measured from a fine mesh of the exact shape. Curved parts can differ by up to 0.1%, and by more in files over 15 MB."}</p>
        </section>
        {model.parts.length > 1 && <section className="panel" aria-label="Parts"><h2>{model.parts.length} parts</h2><ul className="mt-3 max-h-80 space-y-1 overflow-y-auto" tabIndex={0} aria-label="List of parts">{model.parts.slice(0, 500).map((p, i) => (
          <li key={i} className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-orange" aria-label={`Show ${p.name}`} checked={!hidden.has(i)} onChange={() => { const next = new Set(hidden); if (!next.delete(i)) next.add(i); setHidden(next); if (hit?.part === i) setHit(null); }} /><button type="button" className={`min-h-10 flex-1 truncate rounded-panel px-2 text-left hover:bg-concrete ${hit?.part === i ? "bg-concrete font-medium" : ""}`} aria-pressed={hit?.part === i} onClick={() => setHit(hit?.part === i ? null : { part: i, triangle: -1, at: [0, 0, 0] })}>{p.name}</button></li>))}</ul>{model.parts.length > 500 && <p className="mt-2 text-soft">The first 500 are listed. Click the others in the picture.</p>}</section>}
        <section className="panel space-y-3" aria-label="Save"><h2>Save as</h2><div className="flex flex-wrap gap-2"><button type="button" className="button" disabled={!visible.length} onClick={() => save(`${stem(name)}.stl`, toStl(visible), "model/stl")}>STL</button><button type="button" className="button" disabled={!visible.length} onClick={() => save(`${stem(name)}.obj`, toObj(visible), "model/obj")}>OBJ</button></div><p className="text-soft">In millimetres, with the parts that are showing.</p></section>
      </div>
    </div>
  );
}

function Sheet({ name, drawing }: { name: string; drawing: Drawing }) {
  const [unit, setUnit] = useState<Unit>(drawing.unit ?? "mm"), k = UNITS[unit], [hidden, setHidden] = useState<ReadonlySet<string>>(new Set()), [picked, setPicked] = useState<number | null>(null), [measuring, setMeasuring] = useState(false), [marks, setMarks] = useState<Point[]>([]), stage = useRef<SheetStage>(null);
  const { lines, own, found, box } = useMemo(() => { const lines = drawing.lines.filter((l) => !hidden.has(l.layer)), own = lines.filter((l) => !l.note), b = boxOf(own); return { lines, own, found: shapes(lines), box: own.length ? [b.w, b.h] : [0, 0] }; }, [drawing, hidden]), shape: Shape | null = picked === null ? null : found[picked] ?? null;
  const point = (p: Point) => { if (measuring) return setMarks((m) => (m.length === 2 ? [p] : [...m, p])); let best: number | null = null; found.forEach((s, i) => { if (contains(s.outline, p) && !s.holes.some((h) => contains(h, p)) && (best === null || s.area < found[best]!.area)) best = i; }); setPicked(best); };
  const skipped = Object.entries(drawing.skipped);
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="space-y-3">
        <figure className="overflow-hidden rounded-panel border border-line">
          <DrawingView drawing={drawing} hidden={hidden} shape={shape} marks={marks} label={`Drawing of ${name}, ${num(box[0]! * k)} by ${num(box[1]! * k)} millimetres`} onPoint={point} stageRef={stage} />
          <figcaption className="flex flex-wrap items-center gap-2 border-t border-line bg-paper p-3">
            <button type="button" className="button" onClick={() => stage.current?.fit()}>Whole drawing</button><button type="button" className="button" aria-label="Zoom in" onClick={() => stage.current?.zoom(0.8)}>+</button><button type="button" className="button" aria-label="Zoom out" onClick={() => stage.current?.zoom(1.25)}>−</button>
            <button type="button" className="button aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper" aria-pressed={measuring} onClick={() => { setMeasuring(!measuring); setMarks([]); }}>Measure a distance</button>
          </figcaption>
        </figure>
        <p role="status" className="min-h-6">{measuring ? (marks.length === 2 ? <>The distance is <strong className="number text-blue">{num(between(marks[0]!, marks[1]!) * k)} mm</strong>. Click again to start a new one.</> : marks.length ? "Now click the second point." : "Click the first point. A click near the end of a line takes the end.") : "Drag to move, scroll to zoom, and click inside a closed shape to measure it."}</p>
        {skipped.length > 0 && <p className="text-amber">Not drawn here: {skipped.map(([what, n]) => `${n} ${what}`).join(", ")}.</p>}
      </div>
      <div className="space-y-6">
        <section className="panel space-y-4" aria-label="Measurements">
          <h2 className="break-words">{shape ? "Closed shape" : name}</h2>
          {drawing.unit === null && <UnitPick unit={unit} set={setUnit} />}
          {shape ? <>
            <Facts rows={[["Area, without its holes", area(shape.area * k * k)], ["Holes", String(shape.holes.length)], ["Length of all its edges", `${num(shape.perimeter * k)} mm`], ["Centre in x and y", `${num(shape.centre[0] * k)}, ${num(shape.centre[1] * k)} mm`], ["Second moment of area, Ix", `${num((shape.ix * k ** 4) / 1e4)} cm⁴`], ["Second moment of area, Iy", `${num((shape.iy * k ** 4) / 1e4)} cm⁴`]]} />
            <p className="text-soft">Ix and Iy are about level and upright lines through the centre. You can use Ix for a beam with this cross-section.</p><button type="button" className="button" onClick={() => setPicked(null)}>Show the whole drawing</button>
          </> : <Facts rows={[["Size", `${num(box[0]! * k)} × ${num(box[1]! * k)} mm`], ["Length of all lines, for cutting", `${num(own.reduce((n, l) => n + lengthOf(l), 0) * k)} mm`], ["Closed shapes", String(found.length)], ["Unit in the file", drawing.unit ? UNIT_WORDS[drawing.unit] : "Not given"]]} />}
        </section>
        {found.length > 0 && <section className="panel space-y-3" aria-label="Closed shapes"><h2>Measure a closed shape</h2><label className="block">Shape<select className="field mt-1" value={picked ?? ""} onChange={(e) => setPicked(e.target.value === "" ? null : Number(e.target.value))}><option value="">None</option>{found.slice(0, 200).map((s, i) => <option key={i} value={i}>{i + 1}: {area(s.area * k * k)}</option>)}</select></label></section>}
        <section className="panel" aria-label="Layers"><h2>Layers</h2><ul className="mt-3 max-h-72 space-y-1 overflow-y-auto" tabIndex={0} aria-label="List of layers">{drawing.layers.map((l) => <li key={l}><label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-orange" checked={!hidden.has(l)} onChange={() => { const next = new Set(hidden); if (!next.delete(l)) next.add(l); setHidden(next); setPicked(null); }} /><span className="truncate">{l}</span></label></li>)}</ul></section>
        <section className="panel space-y-3" aria-label="Save"><h2>Save as</h2><button type="button" className="button" disabled={!lines.length} onClick={() => save(`${stem(name)}.svg`, toSvg(drawing, lines, k), "image/svg+xml")}>SVG</button><p className="text-soft">At real size, with the layers that are showing.</p></section>
      </div>
    </div>
  );
}
