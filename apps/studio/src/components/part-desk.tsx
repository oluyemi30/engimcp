"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Built } from "@/lib/build-part";
import { faceAt, toStl, type Vec } from "@/lib/cad";
import { type Design, fresh, MAX_STEPS, NAMES, PARTS, readDesign, says, type Step, writeDesign } from "@/lib/design";
import { PartShop } from "@/lib/part-shop";
import { area, mass, MATERIALS, num, save, volume } from "@/lib/solid";
import { type CadStage, CadView, type Hit, type Look, type Side } from "./cad-view";
import { StepForm } from "./step-form";

const PLACE = "engimcp-part"; // the design stays in this browser between visits
interface Work { past: Design[]; now: Design; next: Design[]; /** what kind of change came last, so that typing one number is one undo */ last: string }
const begin = (now: Design): Work => ({ past: [], now, next: [], last: "" });
const remembered = (): Work => { try { const text = localStorage.getItem(PLACE); if (text) return begin(readDesign(text)); } catch { /* there is none, or it is damaged */ } return begin(PARTS[0]!.design); };
let kept: { work: Work; open: number | null } | null = null, shop: PartShop | null = null;
const file = (name: string) => name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim() || "part";

export function PartDesk() {
  const [work, setWork] = useState<Work>(() => kept?.work ?? remembered()), design = work.now, [open, setOpen] = useState<number | null>(kept ? kept.open : null);
  const [built, setBuilt] = useState<{ of: Design; got: Built } | null>(null), [busy, setBusy] = useState(false), [slow, setSlow] = useState(false), [trouble, setTrouble] = useState(""), [note, setNote] = useState("");
  const [hit, setHit] = useState<Hit | null>(null), [visit, setVisit] = useState(0), [framed, setFramed] = useState(0), [drawing, setDrawing] = useState(false), [axis, setAxis] = useState<"" | "0" | "1" | "2">(""), [depth, setDepth] = useState(50), [material, setMaterial] = useState("Aluminium"), stage = useRef<CadStage>(null), input = useRef<HTMLInputElement>(null);
  useEffect(() => { kept = { work, open }; try { localStorage.setItem(PLACE, writeDesign(work.now)); } catch { /* it still stays while the app is open */ } }, [work, open]);

  const put = (now: Design, last = "") => setWork((w) => (last && last === w.last ? { ...w, now, next: [] } : { past: [...w.past.slice(-99), w.now], now, next: [], last }));
  const undo = () => setWork((w) => (w.past.length ? { past: w.past.slice(0, -1), now: w.past.at(-1)!, next: [w.now, ...w.next], last: "" } : w)), redo = () => setWork((w) => (w.next.length ? { past: [...w.past, w.now], now: w.next[0]!, next: w.next.slice(1), last: "" } : w));
  const steps = design.steps, setSteps = (next: Step[], last = "") => put({ ...design, steps: next }, last);
  const load = (d: Design) => { setVisit((v) => v + 1); put(d); setOpen(null); setHit(null); setNote(`${d.name} is open.`); };

  // One build at a time. Changes that arrive meanwhile wait, and only the newest is built.
  const wanted = useRef<Design | null>(null), running = useRef(false), now = useRef(visit); // a part that was just opened is shown whole
  useEffect(() => { now.current = visit; }, [visit]);
  useEffect(() => {
    wanted.current = design;
    const go = async () => {
      if (running.current) return; running.current = true; setBusy(true); const late = setTimeout(() => setSlow(true), 4000);
      while (wanted.current) { const d: Design = wanted.current; wanted.current = null; try { const got = await (shop ??= new PartShop()).view(d); setBuilt({ of: d, got }); setFramed(now.current); setHit(null); setTrouble(""); } catch (e) { setTrouble((e as Error).message); } }
      clearTimeout(late); running.current = false; setBusy(false); setSlow(false);
    };
    const wait = setTimeout(() => void go(), 180); return () => clearTimeout(wait);
  }, [design]);

  const got = built?.got ?? null, part = got?.part ?? null, size = got?.size ?? null, parts = useMemo(() => (part ? [part] : null), [part]), fresh_ = built?.of === design && !busy;
  const edit = steps.find((s) => s.id === open), picking = edit && (edit.kind === "round" || edit.kind === "bevel") && edit.edges === "picked" ? edit : null;
  const face = part && hit ? faceAt(part, hit.triangle) : null, range = (hit && part?.faces?.find(([a, b]) => hit.triangle >= a && hit.triangle <= b)) ?? null, n = axis === "" ? null : (Number(axis) as 0 | 1 | 2), cutAt = n === null || !size ? 0 : size.min[n] + (size.size[n] * depth) / 100, dots = picking?.points;
  const look: Look = useMemo(() => ({ drawing, hidden: new Set<number>(), chosen: hit ? 0 : null, face: range, cut: n === null ? null : { axis: n, at: cutAt }, marks: dots ?? [], loose: true }), [drawing, hit, range, n, cutAt, dots]);
  const TYPED = ["size", "depth", "from", "at", "d", "wall", "head", "copies", "shape"]; // typing one of these numbers is one undo, however many keys it takes
  const change = (s: Step, live = false) => {
    const old = steps.find((v) => v.id === s.id) as unknown as Record<string, unknown>, key = Object.keys(s).find((k) => (s as unknown as Record<string, unknown>)[k] !== old[k]) ?? "", kind = (o: unknown) => (o as { kind?: string } | null)?.kind, whole = !TYPED.includes(key) || kind(old[key]) !== kind((s as unknown as Record<string, unknown>)[key]);
    setSteps(steps.map((v) => (v.id === s.id ? s : v)), live ? `drag ${s.id}` : whole ? "" : `${key} ${s.id}`);
  };
  function clicked(h: Hit | null) {
    if (!picking || !h || !size) return setHit(h);
    const reach = Math.hypot(...size.size) * 0.02, old = picking.points.findIndex((p) => Math.hypot(...p.map((v, k) => v - h.at[k]!)) < reach), at = h.at.map((v) => Number(v.toFixed(3))) as Vec;
    change({ ...picking, points: old >= 0 ? picking.points.filter((_, i) => i !== old) : [...picking.points, at] });
  }
  const add = (kind: Step["kind"], more: object = {}) => { if (steps.length >= MAX_STEPS) return setNote(`A part can have ${MAX_STEPS} steps.`); const top = size ? size.max[2] : 0, s = fresh(kind, steps, kind === "block" && steps.length ? { shape: { kind: "circle", d: 20 }, from: top, ...more } : kind === "spin" && steps.length ? { from: top, ...more } : more); setSteps([...steps, s]); setOpen(s.id); };
  const move = (i: number, by: number) => { const next = [...steps], [s] = next.splice(i, 1); next.splice(i + by, 0, s!); setSteps(next); };
  async function out(kind: "step" | "stl") {
    setNote("Making the file."); try {
      if (kind === "step") save(`${file(design.name)}.step`, await shop!.step(design), "model/step"); else save(`${file(design.name)}.stl`, toStl([(await shop!.fine(design)).part!]), "model/stl");
      setNote(`${file(design.name)}.${kind} is saved.`);
    } catch (e) { setNote((e as Error).message); }
  }
  async function take(f?: File) { if (!f) return; try { if (f.size > 2e6) throw new Error("This is not an EngiMCP design file, or it is damaged."); load(readDesign(await f.text())); } catch (e) { setNote((e as Error).message); } }
  const wrong = got ? Object.keys(got.problems).length : 0, density = MATERIALS.find(([m]) => m === material)![1], ready = fresh_ && Boolean(size) && !wrong && !trouble;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-56">Name<input className="field mt-1" maxLength={80} value={design.name} onChange={(e) => put({ ...design, name: e.target.value }, "name")} /></label>
        <label className="w-56">Start from<select className="field mt-1" value="" onChange={(e) => { const v = e.target.value; load(v === "new" ? { name: "My part", steps: [fresh("block", [])] } : PARTS[Number(v)]!.design); if (v === "new") setOpen(1); }}><option value="" disabled>Choose</option><option value="new">A new block</option>{PARTS.map((p, i) => <option key={p.design.name} value={i}>{p.design.name}</option>)}</select></label>
        <button type="button" className="button" disabled={!work.past.length} onClick={undo}>Undo</button><button type="button" className="button" disabled={!work.next.length} onClick={redo}>Redo</button>
        <button type="button" className="button" onClick={() => input.current?.click()}>Open a design</button><input ref={input} type="file" accept=".json" aria-label="Design file" className="sr-only" tabIndex={-1} onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" className="button" onClick={() => { save(`${file(design.name)}.part.json`, writeDesign(design), "application/json"); setNote("The design is saved. Open it here again to change it."); }}>Save the design</button>
      </div>
      <p role="status" className="min-h-6 text-soft">{note}</p>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-3 xl:sticky xl:top-6">
          <figure className="overflow-hidden rounded-panel border border-line">
            {parts && size ? <CadView key={framed} steady parts={parts} min={size.min} max={size.max} look={look} label={`3D view of ${design.name}, ${size.size.map(num).join(" by ")} millimetres`} onHit={clicked} stageRef={stage} /> : <div className="drawing-grid grid h-[26rem] place-items-center p-6 text-center lg:h-[36rem]"><p>{busy || !got ? "Starting the CAD engine." : "There is nothing to show yet. Look at the first step."}</p></div>}
            <figcaption className="flex flex-wrap items-center gap-2 border-t border-line bg-paper p-3">
              {(["3d", "front", "right", "top"] as Side[]).map((s) => <button key={s} type="button" className="button" onClick={() => stage.current?.view(s)}>{s === "3d" ? "3D" : s[0]!.toUpperCase() + s.slice(1)}</button>)}
              <button type="button" className="button" aria-label="Turn left" onClick={() => stage.current?.turn(-Math.PI / 8)}>←</button><button type="button" className="button" aria-label="Turn right" onClick={() => stage.current?.turn(Math.PI / 8)}>→</button><button type="button" className="button" aria-label="Zoom in" onClick={() => stage.current?.zoom(0.8)}>+</button><button type="button" className="button" aria-label="Zoom out" onClick={() => stage.current?.zoom(1.25)}>−</button>
              <button type="button" className="button aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper" aria-pressed={drawing} onClick={() => setDrawing(!drawing)}>Drawing look</button>
            </figcaption>
          </figure>
          <p role="status" aria-label="Part" className="min-h-6">{trouble ? <span className="text-red">{trouble}</span> : busy || !fresh_ ? "Building." : wrong ? <span className="text-red">{wrong === 1 ? "One step" : `${wrong} steps`} did not work, and {wrong === 1 ? "is" : "are"} left out of the picture.</span> : got && got.pieces > 1 ? <span className="text-amber">The part is in {got.pieces} separate pieces. Move them together, or keep them if you mean it.</span> : picking ? "Click near an edge to choose it." : "Drag to turn, scroll to zoom, and click a face to see its size."}{slow && <button type="button" className="button ml-3" onClick={() => { wanted.current = null; shop?.stop(); }}>Stop</button>}</p>
          <div className="flex flex-wrap items-end gap-4">
            <label className="w-56">Cut it open<select className="field mt-1" value={axis} onChange={(e) => setAxis(e.target.value as typeof axis)}><option value="">No cut</option><option value="0">Across x, from the right</option><option value="1">Across y, from the back</option><option value="2">Across z, from the top</option></select></label>
            {n !== null && <label className="min-w-48 flex-1">Where: <span className="number">{num(cutAt)} mm</span><input type="range" min={1} max={99} value={depth} onChange={(e) => setDepth(Number(e.target.value))} className="mt-3 block w-full accent-orange" /></label>}
          </div>
        </div>
        <div className="space-y-6">
          <section className="panel space-y-4" aria-label="Steps">
            <h2>Steps</h2>
            <ol className="space-y-2">{steps.map((s, i) => { const bad = got?.problems[s.id], odd = got?.notes[s.id]; return (
              <li key={s.id} className={`rounded-panel border ${bad ? "border-red" : open === s.id ? "border-ink" : "border-line"}`}>
                <button type="button" aria-expanded={open === s.id} className="flex min-h-12 w-full items-baseline gap-3 px-3 py-2 text-left hover:bg-concrete" onClick={() => { setOpen(open === s.id ? null : s.id); setHit(null); }}><span className="number text-soft">{i + 1}</span><span className={s.off ? "text-soft line-through" : ""}><span className="block font-medium">{NAMES[s.kind]}</span><span className="block text-soft">{says(s)}</span></span></button>
                {bad && <p role="alert" className="px-3 pb-2 text-red">{bad}</p>}{!bad && odd && <p className="px-3 pb-2 text-amber">{odd}</p>}
                {open === s.id && <div className="space-y-4 border-t border-line p-3"><StepForm step={s} first={i === 0} set={change} /><div className="flex flex-wrap gap-2 border-t border-line pt-3"><button type="button" className="button" disabled={i === 0} onClick={() => move(i, -1)}>Move up</button><button type="button" className="button" disabled={i === steps.length - 1} onClick={() => move(i, 1)}>Move down</button><button type="button" className="button aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper" aria-pressed={Boolean(s.off)} onClick={() => change({ ...s, off: !s.off })}>Leave out</button><button type="button" className="button" disabled={steps.length === 1} onClick={() => { setSteps(steps.filter((v) => v.id !== s.id)); setOpen(null); }}>Delete</button></div></div>}
              </li>); })}</ol>
            <div><h3>Add a step</h3><div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="button button-primary" onClick={() => add("block")}>Shape</button><button type="button" className="button" onClick={() => add("block", { how: "cut", from: 0, shape: { kind: "rect", w: 20, h: 10, r: 0 }, depth: size ? Math.ceil(size.max[2]) + 1 : 20 })}>Cut-out</button><button type="button" className="button" onClick={() => add("hole")}>Hole</button><button type="button" className="button" onClick={() => add("round")}>Round edges</button><button type="button" className="button" onClick={() => add("bevel")}>Bevel edges</button><button type="button" className="button" onClick={() => add("hollow")}>Hollow out</button><button type="button" className="button" onClick={() => add("spin")}>Spun shape</button><button type="button" className="button" onClick={() => add("mirror")}>Mirror</button>
            </div></div>
          </section>
          <section className="panel space-y-4" aria-label="Measurements">
            <h2>Measurements</h2>
            {face && <div className="rounded-panel border border-line p-3"><Facts rows={[["The face you clicked", { flat: "Flat", round: "Round", curved: "Curved" }[face.shape]], ...(face.diameter ? [["Diameter", `${num(face.diameter)} mm`] as [string, string]] : []), ["Area of the face", area(face.area)]]} /></div>}
            {size && <Facts rows={[["Size in x, y and z", `${size.size.map(num).join(" × ")} mm`], ["Volume", volume(size.volume)], [`Mass in ${material.toLowerCase().replace(/^(pla|abs)/, (v) => v.toUpperCase())}`, mass(size.volume * 1e-9 * density)], ["Surface area", area(size.area)], ["Centre of mass in x, y and z", `${size.centre.map((v) => num(Math.abs(v) < Math.max(...size.size) * 1e-6 ? 0 : v)).join(", ")} mm`]]} />}
            <label className="block">Material<select className="field mt-1" value={material} onChange={(e) => setMaterial(e.target.value)}>{MATERIALS.map(([m, d]) => <option key={m} value={m}>{m}, {d} kg/m³</option>)}</select></label>
            <p className="text-soft">The volume is exact for this shape. The mass uses a usual density, and your material can differ.</p>
          </section>
          <section className="panel space-y-3" aria-label="Save"><h2>Save the part</h2><div className="flex flex-wrap gap-2"><button type="button" className="button button-primary" disabled={!ready} onClick={() => void out("step")}>STEP</button><button type="button" className="button" disabled={!ready} onClick={() => void out("stl")}>STL</button></div><p className="text-soft">{wrong ? "Fix or leave out the steps in red first." : "STEP keeps the exact shape, for other CAD programs and workshops. STL is for 3D printing. Both are in millimetres."}</p><p className="text-soft">EngiMCP does not check if the part is strong enough. A qualified engineer should review anything that carries a load.</p><p><Link href="/learn/hollow">Lesson: why a tube beats a rod</Link></p></section>
        </div>
      </div>
    </div>
  );
}
const Facts = ({ rows }: { rows: [string, string][] }) => <dl className="space-y-2">{rows.map(([k, v]) => <div key={k}><dt className="text-soft">{k}</dt><dd className="number font-medium">{v}</dd></div>)}</dl>;
