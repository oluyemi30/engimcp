"use client";

import { ACROSS, type Copies, EDGES, type Edges, type From, holeAxes, type Pair, type Shape, SIDES, type Step, type Way, WAYS } from "@/lib/design";
import { NumberField } from "./number-field";
import { OutlineEditor } from "./outline-editor";

const NEW: Record<Shape["kind"], Shape> = { rect: { kind: "rect", w: 40, h: 30, r: 0 }, circle: { kind: "circle", d: 30 }, polygon: { kind: "polygon", sides: 6, across: 30 }, outline: { kind: "outline", points: [[-20, -15], [20, -15], [20, 0], [0, 15], [-20, 15]], r: 0 } };
const SPREAD: Record<Copies["kind"], Copies> = { one: { kind: "one" }, grid: { kind: "grid", nx: 2, ny: 2, dx: 30, dy: 20 }, ring: { kind: "ring", n: 6, d: 40 } };

function Pick<T extends string>({ label, value, all, set }: { label: string; value: T; all: Record<T, string>; set: (v: T) => void }) {
  return <label className="block">{label}<select className="field mt-1" value={value} onChange={(e) => set(e.target.value as T)}>{(Object.keys(all) as T[]).map((k) => <option key={k} value={k}>{all[k]}</option>)}</select></label>;
}
const Row = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 gap-3">{children}</div>;
const N = (p: { label: string; value: number; set: (v: number) => void }) => <NumberField className="block" {...p} />;
const Place = ({ at, axes, set }: { at: Pair; axes: string[]; set: (p: Pair) => void }) => <Row><N label={`Middle in ${axes[0]}, mm`} value={at[0]} set={(v) => set([v, at[1]])} /><N label={`Middle in ${axes[1]}, mm`} value={at[1]} set={(v) => set([at[0], v])} /></Row>;

function Many({ copies: c, axes, set }: { copies: Copies; axes: string[]; set: (c: Copies) => void }) {
  return <>
    <Pick label="How many" value={c.kind} all={{ one: "One", grid: "Rows and columns", ring: "In a circle" }} set={(k) => set(SPREAD[k])} />
    {c.kind === "grid" && <><Row><N label={`Number in ${axes[0]}`} value={c.nx} set={(nx) => set({ ...c, nx })} /><N label={`Number in ${axes[1]}`} value={c.ny} set={(ny) => set({ ...c, ny })} /></Row><Row><N label={`Spacing in ${axes[0]}, mm`} value={c.dx} set={(dx) => set({ ...c, dx })} /><N label={`Spacing in ${axes[1]}, mm`} value={c.dy} set={(dy) => set({ ...c, dy })} /></Row></>}
    {c.kind === "ring" && <Row><N label="Number" value={c.n} set={(n) => set({ ...c, n })} /><N label="Circle diameter, mm" value={c.d} set={(d) => set({ ...c, d })} /></Row>}
  </>;
}

export function StepForm({ step: s, first, set }: { step: Step; first: boolean; /** `live` is true while a point is being dragged */ set: (s: Step, live?: boolean) => void }) {
  const how = (v: "add" | "cut") => !first && <Pick label="What it does" value={v} all={{ add: "Adds to the part", cut: "Cuts away from the part" }} set={(how) => set({ ...s, how } as Step)} />;
  switch (s.kind) {
    case "block": {
      const f = s.shape, axes = ACROSS[s.way], put = (shape: Shape, live?: boolean) => set({ ...s, shape }, live);
      return <>
        {how(s.how)}
        <Pick label="Shape" value={f.kind} all={{ rect: "Rectangle", circle: "Circle", polygon: "Equal sides", outline: "My own outline" }} set={(k) => put(NEW[k])} />
        {f.kind === "rect" && <><Row><N label={`Length in ${axes[0]}, mm`} value={f.w} set={(w) => put({ ...f, w })} /><N label={`Length in ${axes[1]}, mm`} value={f.h} set={(h) => put({ ...f, h })} /></Row><N label="Corner radius, mm" value={f.r} set={(r) => put({ ...f, r })} /></>}
        {f.kind === "circle" && <N label="Diameter, mm" value={f.d} set={(d) => put({ ...f, d })} />}
        {f.kind === "polygon" && <Row><N label="Number of sides" value={f.sides} set={(sides) => put({ ...f, sides })} /><N label="Across the flats, mm" value={f.across} set={(across) => put({ ...f, across })} /></Row>}
        {f.kind === "outline" && <><OutlineEditor points={f.points} axes={[axes[0], axes[1]]} set={(points, live) => put({ ...f, points }, live)} /><N label="Corner radius, mm" value={f.r} set={(r) => put({ ...f, r })} /></>}
        <Row><N label={s.way === "top" ? "Height, mm" : "Depth, mm"} value={s.depth} set={(depth) => set({ ...s, depth })} /><N label={`Starts at ${axes[2]}, mm`} value={s.from} set={(from) => set({ ...s, from })} /></Row>
        <Pick<Way> label="Which way" value={s.way} all={WAYS} set={(way) => set({ ...s, way })} />
        <Place at={s.at} axes={axes} set={(at) => set({ ...s, at })} /><Many copies={s.copies} axes={axes} set={(copies) => set({ ...s, copies })} />
      </>;
    }
    case "spin": {
      const axes = ACROSS[s.way];
      return <>{how(s.how)}<OutlineEditor spun points={s.points} axes={["out", "along"]} set={(points, live) => set({ ...s, points }, live)} /><Pick<Way> label="The middle line points" value={s.way} all={{ top: "Up (z)", front: "To the back (y)", side: "To the right (x)" }} set={(way) => set({ ...s, way })} /><Place at={s.at} axes={axes} set={(at) => set({ ...s, at })} /><N label={`Starts at ${axes[2]}, mm`} value={s.from} set={(from) => set({ ...s, from })} /></>;
    }
    case "hole": {
      const axes = holeAxes(s.side);
      return <>
        <Row><N label="Diameter, mm" value={s.d} set={(d) => set({ ...s, d })} /><Pick<From> label="Drilled from" value={s.side} all={SIDES} set={(side) => set({ ...s, side })} /></Row>
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-orange" checked={s.depth === null} onChange={(e) => set({ ...s, depth: e.target.checked ? null : 10 })} />Goes right through</label>
        {s.depth !== null && <N label="Depth, mm" value={s.depth} set={(depth) => set({ ...s, depth })} />}
        <Place at={s.at} axes={axes} set={(at) => set({ ...s, at })} /><Many copies={s.copies} axes={axes} set={(copies) => set({ ...s, copies })} />
        <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 accent-orange" checked={Boolean(s.head)} onChange={(e) => set({ ...s, head: e.target.checked ? { d: Number((s.d * 1.8).toFixed(1)), depth: Number(Math.max(1, s.d * 0.5).toFixed(1)) } : null })} />Wider at the start, for a bolt head</label>
        {s.head && <Row><N label="Head diameter, mm" value={s.head.d} set={(d) => set({ ...s, head: { ...s.head!, d } })} /><N label="Head depth, mm" value={s.head.depth} set={(depth) => set({ ...s, head: { ...s.head!, depth } })} /></Row>}
        <p className="text-soft">Depths start at the outside of the whole part on that side.</p>
      </>;
    }
    case "round": case "bevel": return <>
      <N label={s.kind === "round" ? "Radius, mm" : "Size, mm"} value={s.size} set={(size) => set({ ...s, size })} /><Pick<Edges> label="Which edges" value={s.edges} all={EDGES} set={(edges) => set({ ...s, edges })} />
      {s.edges === "picked" && <div className="space-y-2"><p>{s.points.length ? `${s.points.length} chosen, shown as orange dots.` : "None chosen yet."} Click near an edge in the picture to choose it. Click a dot again to remove it.</p>{s.points.length > 0 && <button type="button" className="button" onClick={() => set({ ...s, points: [] })}>Clear them</button>}<p className="text-soft">If the part changes shape a lot, check that these are still the right edges.</p></div>}
    </>;
    case "hollow": return <Row><N label="Wall, mm" value={s.wall} set={(wall) => set({ ...s, wall })} /><Pick label="Open at" value={s.open} all={{ top: "The top", bottom: "The bottom", both: "Both" }} set={(open) => set({ ...s, open })} /></Row>;
    case "mirror": return <Pick label="Mirror" value={s.across} all={{ x: "Left and right (x)", y: "Front and back (y)", z: "Top and bottom (z)" }} set={(across) => set({ ...s, across })} />;
  }
}
