/** A part as a list of steps. Each step can be changed later, and the part is built again from the first one. Lengths are in millimetres, z is up. */
export type Pair = [number, number];
export type Way = "top" | "front" | "side";
export type Shape =
  | { kind: "rect"; w: number; h: number; r: number }
  | { kind: "circle"; d: number }
  | { kind: "polygon"; sides: number; across: number }
  | { kind: "outline"; points: Pair[]; r: number };
/** Where the copies of a shape go, about its place. */
export type Copies = { kind: "one" } | { kind: "grid"; nx: number; ny: number; dx: number; dy: number } | { kind: "ring"; n: number; d: number };
export type Edges = "all" | "upright" | "top" | "bottom" | "picked";
export type From = "top" | "bottom" | "front" | "back" | "left" | "right";
interface Base { id: number; off?: boolean }
export type Block = Base & { kind: "block"; how: "add" | "cut"; shape: Shape; way: Way; at: Pair; from: number; depth: number; copies: Copies };
export type Spin = Base & { kind: "spin"; how: "add" | "cut"; points: Pair[]; way: Way; at: Pair; from: number };
export type Hole = Base & { kind: "hole"; d: number; side: From; at: Pair; /** null goes right through */ depth: number | null; /** a wider, shallow part for a bolt head */ head: { d: number; depth: number } | null; copies: Copies };
export type Smooth = Base & { kind: "round" | "bevel"; size: number; edges: Edges; points: [number, number, number][] };
export type Hollow = Base & { kind: "hollow"; wall: number; open: "top" | "bottom" | "both" };
export type Mirror = Base & { kind: "mirror"; across: "x" | "y" | "z" };
export type Step = Block | Spin | Hole | Smooth | Hollow | Mirror;
export interface Design { name: string; steps: Step[] }

export const MAX_STEPS = 60, MAX_COPIES = 200, BIGGEST = 20_000;
export const WAYS: Record<Way, string> = { top: "Flat, going up (z)", front: "Upright, going back (y)", side: "Upright, going right (x)" };
export const ACROSS: Record<Way, [string, string, string]> = { top: ["x", "y", "z"], front: ["x", "z", "y"], side: ["y", "z", "x"] };
export const SIDES: Record<From, string> = { top: "The top", bottom: "The bottom", front: "The front", back: "The back", left: "The left", right: "The right" };
/** The two directions that a hole's place is given in. */
export const holeAxes = (side: From): [string, string] => (side === "top" || side === "bottom" ? ["x", "y"] : side === "front" || side === "back" ? ["x", "z"] : ["y", "z"]);
export const EDGES: Record<Edges, string> = { all: "Every edge", upright: "The upright edges", top: "Round the top", bottom: "Round the bottom", picked: "Edges that I click" };

const one: Copies = { kind: "one" };
export const START: { [K in Step["kind"]]: Omit<Extract<Step, { kind: K }>, "id"> } = {
  block: { kind: "block", how: "add", shape: { kind: "rect", w: 60, h: 40, r: 0 }, way: "top", at: [0, 0], from: 0, depth: 10, copies: one },
  spin: { kind: "spin", how: "add", points: [[0, 0], [20, 0], [20, 10], [10, 10], [10, 40], [0, 40]], way: "top", at: [0, 0], from: 0 },
  hole: { kind: "hole", d: 8, side: "top", at: [0, 0], depth: null, head: null, copies: one },
  round: { kind: "round", size: 3, edges: "upright", points: [] }, bevel: { kind: "bevel", size: 1, edges: "top", points: [] },
  hollow: { kind: "hollow", wall: 2, open: "top" }, mirror: { kind: "mirror", across: "x" },
} as never;
export const fresh = (kind: Step["kind"], steps: Step[], more: object = {}): Step => ({ ...structuredClone(START[kind]), ...more, id: Math.max(0, ...steps.map((s) => s.id)) + 1 }) as Step;

const t = (v: number) => String(Number(v.toFixed(3)));
export const NAMES: Record<Step["kind"], string> = { block: "Shape", spin: "Spun shape", hole: "Hole", round: "Rounded edges", bevel: "Bevelled edges", hollow: "Hollow out", mirror: "Mirror" };
/** One line that says what a step does. */
export function says(s: Step): string {
  const times = (c: Copies) => (c.kind === "one" ? "" : `${c.kind === "grid" ? c.nx * c.ny : c.n} × `);
  switch (s.kind) {
    case "block": { const f = s.shape, what = f.kind === "rect" ? `${t(f.w)} × ${t(f.h)}` : f.kind === "circle" ? `Ø${t(f.d)}` : f.kind === "polygon" ? `${f.sides} sides, ${t(f.across)} across` : `outline of ${f.points.length} points`; return `${s.how === "add" ? "Add" : "Cut"} ${times(s.copies)}${what}, ${t(s.depth)} deep`; }
    case "spin": return `${s.how === "add" ? "Add" : "Cut"} an outline of ${s.points.length} points, spun round`;
    case "hole": return `${times(s.copies)}Ø${t(s.d)}, ${s.depth === null ? "right through" : `${t(s.depth)} deep`}`;
    case "round": case "bevel": return `${s.kind === "round" ? "Radius" : "Size"} ${t(s.size)}, ${s.edges === "picked" ? `${s.points.length} chosen edge${s.points.length === 1 ? "" : "s"}` : EDGES[s.edges].toLowerCase()}`;
    case "hollow": return `Walls of ${t(s.wall)}, open at the ${s.open === "both" ? "top and bottom" : s.open}`;
    case "mirror": return `Add the mirror image, left to right in ${s.across}`;
  }
}

export function places(c: Copies): Pair[] {
  if (c.kind === "grid") return Array.from({ length: c.nx * c.ny }, (_, i) => [((i % c.nx) - (c.nx - 1) / 2) * c.dx, (Math.floor(i / c.nx) - (c.ny - 1) / 2) * c.dy]);
  if (c.kind === "ring") return Array.from({ length: c.n }, (_, i) => { const a = (2 * Math.PI * i) / c.n; return [(Math.cos(a) * c.d) / 2, (Math.sin(a) * c.d) / 2]; });
  return [[0, 0]];
}

/** Does any side of this closed outline touch another one that is not its neighbour? */
export function crosses(p: Pair[]): boolean {
  const side = (a: Pair, b: Pair, c: Pair) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const on = (a: Pair, b: Pair, c: Pair) => Math.abs(side(a, b, c)) < 1e-9 && Math.min(a[0], b[0]) - 1e-9 <= c[0] && c[0] <= Math.max(a[0], b[0]) + 1e-9 && Math.min(a[1], b[1]) - 1e-9 <= c[1] && c[1] <= Math.max(a[1], b[1]) + 1e-9;
  const n = p.length, at = (i: number) => p[i % n]!;
  for (let i = 0; i < n; i++) {
    if (Math.hypot(at(i)[0] - at(i + 1)[0], at(i)[1] - at(i + 1)[1]) < 1e-6) return true;
    if (on(at(i), at(i + 1), at(i + 2)) || on(at(i + 1), at(i + 2), at(i))) return true; // it turns back on itself
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; const [a, b, c, d] = [at(i), at(i + 1), at(j), at(j + 1)] as [Pair, Pair, Pair, Pair];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
      if (on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b)) return true;
    }
  }
  return false;
}
export const areaOf = (p: Pair[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

/** What is wrong with the numbers in a step, before it is built. */
export function fault(s: Step, first: boolean): string | null {
  const size = (v: number, what: string) => (!Number.isFinite(v) || v < 0.01 ? `${what} must be at least 0.01 mm.` : v > BIGGEST ? `${what} must be under 20 metres.` : null);
  const spot = (...v: number[]) => (v.every((n) => Number.isFinite(n) && Math.abs(n) <= BIGGEST) ? null : "The place must be within 20 metres.");
  const outline = (p: Pair[]) => (p.length < 3 ? "An outline needs at least 3 points." : p.length > 200 ? "An outline can have 200 points." : (spot(...p.flat()) ?? (crosses(p) ? "The outline crosses or touches itself. Move a point." : null)));
  const copies = (c: Copies) => { const n = c.kind === "grid" ? c.nx * c.ny : c.kind === "ring" ? c.n : 1; return !Number.isInteger(n) || n < 1 || (c.kind === "grid" && (!Number.isInteger(c.nx) || !Number.isInteger(c.ny) || c.nx < 1)) ? "Use whole numbers of copies, from 1." : n > MAX_COPIES ? `A step can have ${MAX_COPIES} copies.` : c.kind === "grid" ? spot(c.dx, c.dy) : c.kind === "ring" ? size(c.d, "The circle") : null; };
  if (first && !((s.kind === "block" || s.kind === "spin") && s.how === "add")) return "The first step has to add a shape.";
  switch (s.kind) {
    case "block": {
      const f = s.shape, bad = f.kind === "rect" ? (size(f.w, "The width") ?? size(f.h, "The height") ?? (f.r < 0 || f.r * 2 > Math.min(f.w, f.h) - 0.001 && f.r > 0 ? "The corner radius must be less than half of the shorter side." : null)) : f.kind === "circle" ? size(f.d, "The diameter") : f.kind === "polygon" ? (!Number.isInteger(f.sides) || f.sides < 3 || f.sides > 60 ? "Use 3 to 60 sides." : size(f.across, "The size")) : (outline(f.points) ?? (f.r < 0 ? "The corner radius cannot be negative." : null));
      return bad ?? size(s.depth, "The depth") ?? spot(...s.at, s.from) ?? copies(s.copies);
    }
    case "spin": return outline(s.points) ?? (s.points.some(([r]) => r < 0) ? "The outline must stay on one side of the middle line, so the distance out cannot be negative." : null) ?? spot(...s.at, s.from);
    case "hole": return size(s.d, "The diameter") ?? (s.depth === null ? null : size(s.depth, "The depth")) ?? spot(...s.at) ?? (s.head ? (size(s.head.depth, "The depth for the bolt head") ?? (s.head.d <= s.d ? "The part for the bolt head must be wider than the hole." : size(s.head.d, "The bolt head"))) : null) ?? copies(s.copies);
    case "round": case "bevel": return size(s.size, s.kind === "round" ? "The radius" : "The size") ?? (s.edges === "picked" && !s.points.length ? "Click an edge in the picture." : null);
    case "hollow": return size(s.wall, "The wall");
    case "mirror": return null;
  }
}

/** Reads a saved design. Everything in the file is checked, because anyone could have written it. */
export function readDesign(text: string): Design {
  const no = () => new Error("This is not an EngiMCP design file, or it is damaged."); let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw no(); }
  const o = raw as { engimcp?: unknown; name?: unknown; steps?: unknown }; if (!o || typeof o !== "object" || o.engimcp !== "part-1" || !Array.isArray(o.steps) || !o.steps.length || o.steps.length > MAX_STEPS) throw no();
  const num = (v: unknown) => { if (typeof v !== "number" || !Number.isFinite(v)) throw no(); return v; }, pick = <T extends string>(v: unknown, all: readonly T[]) => { if (!all.includes(v as T)) throw no(); return v as T; };
  const list = (v: unknown, n: number, most = 200) => { if (!Array.isArray(v) || v.length > most) throw no(); return v.map((p) => { if (!Array.isArray(p) || p.length !== n) throw no(); return p.map(num); }); }, pair = (v: unknown) => list([v], 2)[0] as Pair;
  const copies = (v: Copies): Copies => { const k = pick(v?.kind, ["one", "grid", "ring"] as const); return k === "one" ? one : k === "grid" ? { kind: k, nx: num((v as never as { nx: unknown }).nx), ny: num((v as never as { ny: unknown }).ny), dx: num((v as never as { dx: unknown }).dx), dy: num((v as never as { dy: unknown }).dy) } : { kind: k, n: num((v as never as { n: unknown }).n), d: num((v as never as { d: unknown }).d) }; };
  const shape = (v: Shape): Shape => { switch (v?.kind) { case "rect": return { kind: "rect", w: num(v.w), h: num(v.h), r: num(v.r) }; case "circle": return { kind: "circle", d: num(v.d) }; case "polygon": return { kind: "polygon", sides: num(v.sides), across: num(v.across) }; case "outline": return { kind: "outline", points: list(v.points, 2) as Pair[], r: num(v.r) }; default: throw no(); } };
  const ways = Object.keys(WAYS) as Way[], how = ["add", "cut"] as const;
  const steps = (o.steps as Step[]).map((s, i): Step => {
    const base = { id: i + 1, ...(s?.off === true && { off: true }) };
    switch (s?.kind) {
      case "block": return { ...base, kind: "block", how: pick(s.how, how), shape: shape(s.shape), way: pick(s.way, ways), at: pair(s.at), from: num(s.from), depth: num(s.depth), copies: copies(s.copies) };
      case "spin": return { ...base, kind: "spin", how: pick(s.how, how), points: list(s.points, 2) as Pair[], way: pick(s.way, ways), at: pair(s.at), from: num(s.from) };
      case "hole": return { ...base, kind: "hole", d: num(s.d), side: pick(s.side, Object.keys(SIDES) as From[]), at: pair(s.at), depth: s.depth === null ? null : num(s.depth), head: s.head ? { d: num(s.head.d), depth: num(s.head.depth) } : null, copies: copies(s.copies) };
      case "round": case "bevel": return { ...base, kind: s.kind, size: num(s.size), edges: pick(s.edges, Object.keys(EDGES) as Edges[]), points: list(s.points, 3) as [number, number, number][] };
      case "hollow": return { ...base, kind: "hollow", wall: num(s.wall), open: pick(s.open, ["top", "bottom", "both"] as const) };
      case "mirror": return { ...base, kind: "mirror", across: pick(s.across, ["x", "y", "z"] as const) };
      default: throw no();
    }
  });
  return { name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 80) : "My part", steps };
}
export const writeDesign = (d: Design) => JSON.stringify({ engimcp: "part-1", units: "mm", ...d }, null, 1) + "\n";

const step = (s: object, i: number) => ({ ...s, id: i + 1 }) as Step, make = (name: string, ...steps: object[]): Design => ({ name, steps: steps.map(step) });
const block = (more: object) => ({ ...START.block, ...more }), hole = (more: object) => ({ ...START.hole, ...more });
export const PARTS: { about: string; design: Design }[] = [
  { about: "A plate with a big hole and four bolt holes", design: make("Motor plate", block({ shape: { kind: "rect", w: 60, h: 60, r: 6 }, depth: 6 }), hole({ d: 22.4 }), hole({ d: 4.5, copies: { kind: "grid", nx: 2, ny: 2, dx: 47, dy: 47 }, head: { d: 8, depth: 2.5 } }), { ...START.bevel, size: 0.8, edges: "top" }) },
  { about: "An L shape with a rib, to hold a shelf", design: make("Shelf bracket", block({ shape: { kind: "outline", points: [[0, 0], [80, 0], [80, 6], [36, 6], [6, 36], [6, 60], [0, 60]], r: 0 }, way: "front", from: -15, depth: 30 }), hole({ d: 5.5, side: "top", at: [62, 0] }), hole({ d: 5.5, side: "left", at: [0, 49] }), { ...START.round, size: 2, edges: "all" }) },
  { about: "A flange, spun round and drilled", design: make("Pipe flange", { ...START.spin, points: [[25, 0], [75, 0], [75, 14], [40, 14], [34, 45], [25, 45]] }, hole({ d: 13, side: "bottom", copies: { kind: "ring", n: 6, d: 115 }, depth: 14 }), { ...START.bevel, size: 1, edges: "bottom" }) },
  { about: "A box with thin walls, open at the top", design: make("Electronics box", block({ shape: { kind: "rect", w: 90, h: 60, r: 0 }, depth: 32 }), { ...START.round, size: 6, edges: "upright" }, { ...START.hollow, wall: 2.4 }, block({ how: "cut", shape: { kind: "rect", w: 12, h: 7, r: 1 }, way: "front", at: [-20, 12], from: -40, depth: 20 }), hole({ d: 3.2, at: [0, 0], copies: { kind: "grid", nx: 2, ny: 2, dx: 60, dy: 34 } })) },
  { about: "A nut you could print, from six sides", design: make("Hex knob", block({ shape: { kind: "polygon", sides: 6, across: 30 }, depth: 14 }), { ...START.round, size: 2, edges: "all" }, block({ shape: { kind: "circle", d: 16 }, from: 14, depth: 8 }), hole({ d: 8 }), hole({ d: 13, depth: 7, side: "bottom" })) },
];
