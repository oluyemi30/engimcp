import type { AnyShape, Drawing, Edge, Shape3D } from "replicad";
import type { Measures, Part, Vec } from "./cad";
import { type Block, type Design, fault, type From, type Hole, type Pair, places, type Shape, type Smooth, type Spin, type Step, type Way } from "./design";

type Kit = typeof import("replicad");
export interface Built { part: Part | null; /** exact, from the CAD engine and not from the triangles */ size: Measures | null; /** a message for each step that did not work, by its id */ problems: Record<number, string>; /** a message for each step that worked but may not be what was meant */ notes: Record<number, string>; pieces: number; }

/** Builds a part with OpenCascade, an exact CAD engine. A step that fails is left out and says why. */
export function buildPart(kit: Kit, design: Design, want: "view" | "save" = "view"): Built {
  const problems: Built["problems"] = {}, notes: Built["notes"] = {}; let solid: Shape3D | null = null, volume = 0;
  for (const s of design.steps) {
    if (s.off) continue;
    const bad = fault(s, !solid); if (bad) { problems[s.id] = bad; continue; }
    try {
      const next: Shape3D = apply(kit, solid, s), v = kit.measureVolume(next);
      if (!(v > 1e-9)) { problems[s.id] = "This step would remove the whole part."; continue; }
      if (!sound(kit, next)) { problems[s.id] = s.kind === "round" || s.kind === "bevel" ? "This size does not fit these edges. Try a smaller one." : "The shape that this makes is broken. Change its size or place a little."; continue; }
      if (solid && Math.abs(v - volume) < Math.max(volume * 1e-9, 1e-9)) notes[s.id] = s.kind === "mirror" ? "The part is already the same on both sides." : "This step changes nothing. Check its place and size.";
      solid = next; volume = v;
    } catch (e) { problems[s.id] = e instanceof Fault ? e.message : WHY[s.kind]; }
  }
  if (!solid) return { part: null, size: null, problems, notes, pieces: 0 };
  const part = mesh(solid, design.name, want === "save"), [min, max] = solid.boundingBox.bounds.map((v) => v.map((n) => Math.round(n * 1e6) / 1e6 || 0)) as [Vec, Vec], whole = kit.measureShapeVolumeProperties(solid);
  const size: Measures = { min, max, size: max.map((v, k) => v - min[k]!) as Vec, area: kit.measureArea(solid), volume, centre: [...whole.centerOfMass] as Vec, closed: true, loose: false, triangles: part.index.length / 3 };
  return { part, size, problems, notes, pieces: count(kit, solid) };
}
/** The part as a STEP file, with exact surfaces, in millimetres. */
export async function stepFile(kit: Kit, design: Design): Promise<string> {
  const solid = design.steps.filter((s) => !s.off).reduce<Shape3D | null>((v, s) => apply(kit, v, s), null); if (!solid) throw new Fault("There is no part to save.");
  return kit.exportSTEP([{ shape: solid, name: design.name.replace(/[^\p{L}\p{N} ._-]/gu, "") || "Part" }], { unit: "MM", modelUnit: "MM" }).text();
}

class Fault extends Error {}
const WHY: Record<Step["kind"], string> = {
  block: "This shape could not be made. Try a smaller corner radius, or move it a little.", spin: "This outline could not be spun. Check that it stays on one side of the middle line.", hole: "This hole could not be cut. Move it a little.",
  round: "This radius does not fit these edges. Try a smaller one, or fewer edges.", bevel: "This size does not fit these edges. Try a smaller one, or fewer edges.", hollow: "The part could not be hollowed. Try a thinner wall, or hollow it before you round its edges.", mirror: "The mirror image could not be joined.",
};
const TURN: Record<Way, (s: Shape3D) => Shape3D> = { top: (s) => s, front: (s) => s.rotate(90, [0, 0, 0], [1, 0, 0]), side: (s) => s.rotate(120, [0, 0, 0], [1, 1, 1]) };
const TO: Record<Way, (u: number, v: number, d: number) => Vec> = { top: (u, v, d) => [u, v, d], front: (u, v, d) => [u, d, v], side: (u, v, d) => [d, u, v] };

function apply(kit: Kit, now: Shape3D | null, s: Step): Shape3D {
  if (s.kind === "block" || s.kind === "spin") { const tool = s.kind === "block" ? blocks(kit, s) : spun(kit, s); if (!now) return tool; return tidy(s.how === "add" ? now.fuse(tool) : now.cut(tool)); }
  if (!now) throw new Fault("The first step has to add a shape.");
  switch (s.kind) {
    case "hole": return tidy(now.cut(holes(kit, now, s)));
    case "round": case "bevel": { const chosen = edges(kit, now, s), has = (e: Edge) => chosen.some((c) => c.isSame(e)), f = new kit.EdgeFinder().when(({ element }) => has(element)); return s.kind === "round" ? now.fillet(s.size, () => f) : now.chamfer(s.size, () => f); }
    case "hollow": {
      const [[, , low], [, , high]] = now.boundingBox.bounds as [Vec, Vec], flat = (z: number) => now.faces.filter((f) => f.geomType === "PLANE" && f.edges.every((e) => [0, 0.5, 1].every((k) => Math.abs(e.pointAt(k).z - z) < 1e-4)));
      const open = [...(s.open !== "bottom" ? flat(near(now, high, "max")) : []), ...(s.open !== "top" ? flat(near(now, low, "min")) : [])]; if (!open.length) throw new Fault(`The ${s.open === "both" ? "top or bottom" : s.open} is not flat, so it cannot be left open.`);
      return now.shell(s.wall, (f) => f.when(({ element }) => open.some((o) => o.isSame(element))));
    }
    case "mirror": return tidy(now.fuse(now.clone().mirror(({ x: "YZ", y: "XZ", z: "XY" } as const)[s.across])));
  }
}
const tidy = (s: Shape3D) => s.simplify() as Shape3D;
const join = (all: Shape3D[]) => all.reduce((a, b) => a.fuse(b));

function drawn(kit: Kit, f: Shape): Drawing {
  switch (f.kind) {
    case "rect": return f.r > 0 ? kit.drawRoundedRectangle(f.w, f.h, f.r) : kit.drawRectangle(f.w, f.h);
    case "circle": return kit.drawCircle(f.d / 2);
    case "polygon": return kit.drawPolysides(f.across / 2 / Math.cos(Math.PI / f.sides), f.sides).rotate(180 / f.sides);
    case "outline": { const d = path(kit, f.points); return f.r > 0 ? d.fillet(f.r) : d; }
  }
}
function path(kit: Kit, points: Pair[]) { const pen = kit.draw(points[0]!); for (const p of points.slice(1)) pen.lineTo(p); return pen.close(); }
function blocks(kit: Kit, s: Block): Shape3D {
  const one = TURN[s.way](lift(drawn(kit, s.shape), s));
  return join(places(s.copies).map(([u, v]) => one.clone().translate(TO[s.way](s.at[0] + u, s.at[1] + v, s.from))));
}
/** Turning a shape to face the front points its depth forwards, so there it is made the other way. */
const lift = (d: Drawing, s: Block) => (d.sketchOnPlane("XY", s.way === "front" ? -s.depth : 0) as unknown as { extrude(n: number): Shape3D }).extrude(s.depth);
function spun(kit: Kit, s: Spin): Shape3D {
  const solid = (path(kit, s.points).sketchOnPlane("XZ") as unknown as { revolve(): Shape3D }).revolve();
  return (s.way === "front" ? solid.rotate(-90, [0, 0, 0], [1, 0, 0]) : TURN[s.way](solid)).translate(TO[s.way](s.at[0], s.at[1], s.from));
}
const INTO: Record<From, { way: Way; sign: 1 | -1; k: 0 | 1 | 2 }> = { top: { way: "top", sign: -1, k: 2 }, bottom: { way: "top", sign: 1, k: 2 }, front: { way: "front", sign: 1, k: 1 }, back: { way: "front", sign: -1, k: 1 }, left: { way: "side", sign: 1, k: 0 }, right: { way: "side", sign: -1, k: 0 } };
function holes(kit: Kit, now: Shape3D, s: Hole): Shape3D {
  const [min, max] = now.boundingBox.bounds as [Vec, Vec], { way, sign, k } = INTO[s.side], face = sign > 0 ? near(now, min[k], "min", k) : near(now, max[k], "max", k), all = max[k] - min[k], out = Math.max(1, all * 0.05), aim: Vec = [0, 0, 0]; aim[k] = sign;
  const drill = (d: number, depth: number, [u, v]: Pair) => kit.makeCylinder(d / 2, depth + out, TO[way](s.at[0] + u, s.at[1] + v, face - sign * out), aim) as Shape3D;
  return join(places(s.copies).flatMap((p) => [drill(s.d, s.depth ?? all + out, p), ...(s.head ? [drill(s.head.d, s.head.depth, p)] : [])]));
}

const ends = (s: AnyShape, k: number) => s.edges.flatMap((e) => [0, 0.25, 0.5, 0.75].map((f) => { const p = e.pointAt(f); return [p.x, p.y, p.z][k]!; }));
/** The engine's box is a hair too big, so the true level is the nearest edge to it. */
function near(s: AnyShape, level: number, which: "min" | "max", k = 2) { const all = ends(s, k); if (!all.length) return level; const edge = which === "max" ? all.reduce((a, b) => Math.max(a, b)) : all.reduce((a, b) => Math.min(a, b)); return Math.abs(edge - level) < 1e-3 ? edge : level; }
function edges(kit: Kit, now: Shape3D, s: Smooth): Edge[] {
  const real = now.edges.filter((e) => kit.measureLength(e) > 1e-6), at = (e: Edge, z: number) => [0, 0.25, 0.5, 0.75, 1].every((k) => Math.abs(e.pointAt(k).z - z) < 1e-4), [low, high] = [now.boundingBox.bounds[0][2], now.boundingBox.bounds[1][2]];
  const seam = (e: Edge) => now.faces.filter((f) => f.edges.some((o) => o.isSame(e))).length < 2; // the join along a cylinder is not a real corner
  let found: Edge[];
  switch (s.edges) {
    case "all": found = real.filter((e) => !seam(e)); break;
    case "upright": found = real.filter((e) => { const a = e.pointAt(0), b = e.pointAt(1); return e.geomType === "LINE" && Math.hypot(a.x - b.x, a.y - b.y) < 1e-6 && !seam(e); }); break;
    case "top": { const z = near(now, high, "max"); found = real.filter((e) => at(e, z)); break; }
    case "bottom": { const z = near(now, low, "min"); found = real.filter((e) => at(e, z)); break; }
    case "picked": found = s.points.map((p) => { const spot = kit.makeVertex(p); return real.filter((e) => !seam(e)).map((e) => [kit.measureDistanceBetween(e, spot), e] as const).reduce((a, b) => (b[0] < a[0] ? b : a))[1]; });
  }
  if (!found.length) throw new Fault("There are no such edges on the part."); return found;
}

function mesh(s: Shape3D, name: string, fine: boolean): Part {
  const [a, b] = s.boundingBox.bounds as [Vec, Vec], reach = Math.hypot(...a.map((v, k) => v - b[k]!)), m = s.mesh({ tolerance: reach * (fine ? 0.0001 : 0.0004), angularTolerance: fine ? 0.05 : 0.12 });
  return { name, positions: Float32Array.from(m.vertices), index: Uint32Array.from(m.triangles), faces: m.faceGroups.map((g) => [g.start / 3, (g.start + g.count) / 3 - 1]) };
}
function sound(kit: Kit, s: Shape3D) { const oc = kit.getOC(), test = new oc.BRepCheck_Analyzer(s.wrapped, true, false); try { return test.IsValid(); } finally { test.delete(); } }
const count = (kit: Kit, s: Shape3D) => [...kit.iterTopo(s.wrapped, "solid")].length;
