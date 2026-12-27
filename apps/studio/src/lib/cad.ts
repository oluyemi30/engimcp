/** Reads and measures 3D files. Everything happens on this computer: a file never leaves the page. */
export interface Part { name: string; color?: [number, number, number]; /** x, y, z of every corner, in millimetres */ positions: Float32Array; index: Uint32Array; /** first and last triangle of each face, when the file has faces */ faces?: [number, number][] }
export interface Model { kind: "3d"; format: string; parts: Part[]; /** false when the file does not say its unit */ hasUnit: boolean }
export type Vec = [number, number, number];

export const UNITS = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 } as const;
export type Unit = keyof typeof UNITS;
export const MAX_BYTES = 200 * 2 ** 20;
const MAX_TRIANGLES = 6_000_000;
export class CadError extends Error {}

const OPENS = { step: "STEP", stp: "STEP", iges: "IGES", igs: "IGES", brep: "BREP", stl: "STL", obj: "OBJ", "3mf": "3MF", dxf: "DXF" } as const;
export type Format = (typeof OPENS)[keyof typeof OPENS];
export const ACCEPT = Object.keys(OPENS).map((e) => `.${e}`).join(",");
/** What to do with files that only their own program can open. */
const CLOSED: Record<string, string> = {
  dwg: "DWG is AutoCAD's private format. In AutoCAD or a free DWG converter, save it as DXF and open that.",
  sldprt: "In SolidWorks, save it as STEP and open that.", sldasm: "In SolidWorks, save it as STEP and open that.", ipt: "In Inventor, export it as STEP and open that.", iam: "In Inventor, export it as STEP and open that.",
  f3d: "In Fusion, export it as STEP and open that.", catpart: "In CATIA, save it as STEP and open that.", prt: "In the program that made it, export it as STEP and open that.", skp: "In SketchUp, export it as STL or DXF and open that.",
  fcstd: "In FreeCAD, export it as STEP and open that.", "3dm": "In Rhino, export it as STEP and open that.", ifc: "EngiMCP does not read IFC building models yet.", rvt: "In Revit, export it as DXF and open that.",
};
export function formatOf(name: string): Format {
  const end = name.toLowerCase().split(".").pop() ?? "";
  if (end in OPENS) return OPENS[end as keyof typeof OPENS];
  throw new CadError(CLOSED[end] ?? "EngiMCP opens STEP, IGES, BREP, STL, OBJ, 3MF and DXF files.");
}

export function parseStl(data: ArrayBuffer): Part {
  const view = new DataView(data), count = data.byteLength >= 84 ? view.getUint32(80, true) : -1;
  if (count >= 0 && data.byteLength >= 84 + count * 50 && (count > 0 || !isText(data))) {
    if (count > MAX_TRIANGLES) throw new CadError("This file has too many triangles to open here.");
    const positions = new Float32Array(count * 9);
    for (let t = 0; t < count; t++) for (let k = 0; k < 9; k++) positions[t * 9 + k] = view.getFloat32(84 + t * 50 + 12 + k * 4, true);
    return whole("Model", positions);
  }
  if (!isText(data)) throw new CadError("This STL file is cut short or damaged.");
  const found: number[] = [];
  for (const m of new TextDecoder().decode(data).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) found.push(Number(m[1]), Number(m[2]), Number(m[3]));
  if (found.length % 9) throw new CadError("This STL file is cut short or damaged.");
  return whole("Model", Float32Array.from(found));
}
const isText = (data: ArrayBuffer) => /^\s*solid/.test(new TextDecoder("latin1").decode(data.slice(0, 80)));

export function parseObj(text: string): Part[] {
  const at: number[] = [], parts: { name: string; index: number[] }[] = [{ name: "Model", index: [] }];
  for (const line of text.split(/\r?\n/)) {
    const [word, ...rest] = line.trim().split(/\s+/);
    if (word === "v") at.push(Number(rest[0]), Number(rest[1]), Number(rest[2]));
    else if (word === "o" || word === "g") { const last = parts.at(-1)!, name = rest.join(" ") || "Model"; if (last.index.length) parts.push({ name, index: [] }); else last.name = name; }
    else if (word === "f") {
      const corners = rest.map((c) => { const n = parseInt(c, 10); return n < 0 ? at.length / 3 + n : n - 1; });
      if (corners.some((c) => !(c >= 0 && c < at.length / 3))) throw new CadError("This OBJ file has a face with a missing corner.");
      for (let i = 2; i < corners.length; i++) parts.at(-1)!.index.push(corners[0]!, corners[i - 1]!, corners[i]!);
    }
  }
  return parts.filter((p) => p.index.length).map((p) => {
    // Each part keeps only its own corners.
    const seen = new Map<number, number>(), own: number[] = [], index = p.index.map((i) => { let n = seen.get(i); if (n === undefined) { n = seen.size; seen.set(i, n); own.push(at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!); } return n; });
    return { name: p.name, positions: Float32Array.from(own), index: Uint32Array.from(index) };
  });
}
const whole = (name: string, positions: Float32Array): Part => ({ name, positions, index: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i) });

/** Refuses a model that has nothing to show or that holds broken numbers. */
export function checked(model: Model): Model {
  const parts = model.parts.filter((p) => p.index.length);
  if (!parts.length) throw new CadError("There is no 3D shape in this file.");
  if (parts.reduce((n, p) => n + p.index.length / 3, 0) > MAX_TRIANGLES) throw new CadError("This file has too many triangles to open here.");
  for (const p of parts) if (!p.positions.every(Number.isFinite)) throw new CadError("This file holds coordinates that are not numbers.");
  return { ...model, parts };
}
export const scaled = (model: Model, by: number): Model => (by === 1 ? model : { ...model, parts: model.parts.map((p) => ({ ...p, positions: p.positions.map((v) => v * by) })) });

export interface Measures { min: Vec; max: Vec; size: Vec; area: number; volume: number; centre: Vec; /** null when it was too large to check */ closed: boolean | null; /** the surfaces are separate, as in most IGES files, but face every way equally, as those of a solid do */ loose: boolean; triangles: number }
/** Size, area, volume and centre of one part, from its triangles, by the divergence theorem. */
export function measure({ positions: p, index, faces }: Part): Measures {
  const min: Vec = [Infinity, Infinity, Infinity], max: Vec = [-Infinity, -Infinity, -Infinity];
  for (const i of index) for (let k = 0; k < 3; k++) { const v = p[i * 3 + k]!; if (v < min[k]!) min[k] = v; if (v > max[k]!) max[k] = v; }
  // Measured from the middle of the box, so that a part far from zero keeps its digits.
  const o = min.map((v, k) => (v + max[k]!) / 2) as Vec, sum: Vec = [0, 0, 0], face: Vec = [0, 0, 0]; let area = 0, six = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => { const i = index[t + n]! * 3; return [p[i]! - o[0], p[i + 1]! - o[1], p[i + 2]! - o[2]] as Vec; }) as [Vec, Vec, Vec];
    const n = cross(minus(b, a), minus(c, a)), v = dot(a, cross(b, c));
    area += Math.hypot(...n) / 2; six += v;
    for (let k = 0; k < 3; k++) face[k]! += n[k]! / 2;
    for (let k = 0; k < 3; k++) sum[k]! += (v * (a[k]! + b[k]! + c[k]!)) / 4;
  }
  const closed = index.length <= 1_500_000 ? isClosed(p, index, Math.max(...max.map((v, k) => v - min[k]!))) : null;
  return { min, max, size: max.map((v, k) => v - min[k]!) as Vec, area, volume: Math.abs(six) / 6, closed, loose: closed === false && Boolean(faces) && Math.hypot(...face) < area * 0.002, centre: six ? (sum.map((v, k) => v / six + o[k]!) as Vec) : o, triangles: index.length / 3 };
}
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A solid is closed when each edge is used the same number of times in both directions. */
function isClosed(p: Float32Array, index: Uint32Array, reach: number) {
  const grid = Math.max(reach * 1e-6, 1e-9), ids = new Map<string, number>(), id = new Uint32Array(p.length / 3);
  for (let i = 0; i < id.length; i++) { const key = `${Math.round(p[i * 3]! / grid)},${Math.round(p[i * 3 + 1]! / grid)},${Math.round(p[i * 3 + 2]! / grid)}`; let n = ids.get(key); if (n === undefined) ids.set(key, (n = ids.size)); id[i] = n; }
  const edges = new Map<number, number>(), N = ids.size;
  for (let t = 0; t < index.length; t += 3) {
    const c = [id[index[t]!]!, id[index[t + 1]!]!, id[index[t + 2]!]!]; if (c[0] === c[1] || c[1] === c[2] || c[0] === c[2]) continue;
    for (let k = 0; k < 3; k++) { const a = c[k]!, b = c[(k + 1) % 3]!, key = a < b ? a * N + b : b * N + a, n = (edges.get(key) ?? 0) + (a < b ? 1 : -1); if (n) edges.set(key, n); else edges.delete(key); }
  }
  return edges.size === 0;
}

export function together(all: Measures[]): Measures {
  const fold = (pick: (m: Measures) => Vec, f: (...v: number[]) => number) => [0, 1, 2].map((k) => all.reduce((v, m) => f(v, pick(m)[k]!), pick(all[0]!)[k]!)) as Vec, add = (f: (m: Measures) => number) => all.reduce((n, m) => n + f(m), 0);
  const min = fold((m) => m.min, Math.min), max = fold((m) => m.max, Math.max), volume = add((m) => m.volume);
  return { min, max, size: minus(max, min), area: add((m) => m.area), volume, centre: volume ? ([0, 1, 2].map((k) => add((m) => m.volume * m.centre[k]!) / volume) as Vec) : (min.map((v, k) => (v + max[k]!) / 2) as Vec), closed: all.some((m) => m.closed === false) ? false : all.some((m) => m.closed === null) ? null : true, loose: all.some((m) => m.loose) && all.every((m) => m.loose || m.closed !== false), triangles: add((m) => m.triangles) };
}

export interface Face { area: number; shape: "flat" | "round" | "curved"; diameter?: number }
/** What kind of face this is. A round face is a hole, a shaft or a fillet: its corners lie on one circle, seen along its axis. */
export function faceAt({ positions: p, index, faces }: Part, triangle: number): Face | null {
  const range = faces?.find(([a, b]) => triangle >= a && triangle <= b); if (!range) return null;
  const normals: Vec[] = [], points: Vec[] = []; let area = 0;
  for (let t = range[0]; t <= range[1]; t++) {
    const [a, b, c] = [0, 1, 2].map((n) => { const i = index[t * 3 + n]! * 3; return [p[i]!, p[i + 1]!, p[i + 2]!] as Vec; }) as [Vec, Vec, Vec], n = cross(minus(b, a), minus(c, a)), long = Math.hypot(...n);
    area += long / 2; if (long > 1e-12) normals.push(n.map((v) => v / long) as Vec); points.push(a, b, c);
  }
  const first = normals[0]; if (!first) return { area, shape: "curved" };
  if (normals.every((n) => dot(n, first) > 0.99999)) return { area, shape: "flat" };
  // The axis is square to every normal.
  let axis: Vec = [0, 0, 0]; for (const n of normals) { const c = cross(first, n); if (Math.hypot(...c) > Math.hypot(...axis)) axis = c; }
  const long = Math.hypot(...axis); if (long < 1e-6) return { area, shape: "curved" }; axis = axis.map((v) => v / long) as Vec;
  if (normals.some((n) => Math.abs(dot(n, axis)) > 0.02)) return { area, shape: "curved" };
  const u = cross(axis, first), flat = points.map((q) => { const d = minus(q, points[0]!); return [dot(d, first), dot(d, u)] as const; });
  // Least squares circle: x² + y² = 2ax + 2by + c
  let xx = 0, xy = 0, yy = 0, x = 0, y = 0, xz = 0, yz = 0, z = 0; for (const [a, b] of flat) { const s = a * a + b * b; xx += a * a; xy += a * b; yy += b * b; x += a; y += b; xz += a * s; yz += b * s; z += s; }
  const m = flat.length, A = xx - (x * x) / m, B = xy - (x * y) / m, C = yy - (y * y) / m, D = xz - (x * z) / m, E = yz - (y * z) / m, det = A * C - B * B; if (Math.abs(det) < 1e-12 * A * C) return { area, shape: "curved" };
  const cx = (D * C - B * E) / det / 2, cy = (A * E - B * D) / det / 2, far = flat.map(([a, b]) => Math.hypot(a - cx, b - cy)), r = far.reduce((a, b) => a + b, 0) / m;
  return far.every((v) => Math.abs(v - r) < r * 0.002) ? { area, shape: "round", diameter: 2 * r } : { area, shape: "curved" };
}

export function toStl(parts: Part[]): ArrayBuffer {
  const count = parts.reduce((n, p) => n + p.index.length / 3, 0), out = new ArrayBuffer(84 + count * 50), view = new DataView(out);
  new Uint8Array(out).set(new TextEncoder().encode("EngiMCP, units are millimetres")); view.setUint32(80, count, true); let at = 84;
  for (const { positions: p, index } of parts) for (let t = 0; t < index.length; t += 3) {
    const c = [0, 1, 2].map((n) => { const i = index[t + n]! * 3; return [p[i]!, p[i + 1]!, p[i + 2]!] as Vec; }) as [Vec, Vec, Vec], n = cross(minus(c[1], c[0]), minus(c[2], c[0])), long = Math.hypot(...n) || 1;
    for (const v of [...n.map((q) => q / long), ...c.flat()]) { view.setFloat32(at, v, true); at += 4; } at += 2;
  }
  return out;
}
export function toObj(parts: Part[]): string {
  const out = ["# EngiMCP, units are millimetres"]; let base = 1;
  for (const { name, positions: p, index } of parts) {
    out.push(`o ${name.replace(/\s+/g, "_")}`);
    for (let i = 0; i < p.length; i += 3) out.push(`v ${p[i]} ${p[i + 1]} ${p[i + 2]}`);
    for (let t = 0; t < index.length; t += 3) out.push(`f ${index[t]! + base} ${index[t + 1]! + base} ${index[t + 2]! + base}`);
    base += p.length / 3;
  }
  return out.join("\n") + "\n";
}
