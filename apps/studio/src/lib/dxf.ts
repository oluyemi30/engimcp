import { CadError, type Unit } from "./cad";

export type Point = [number, number];
export interface Line2 { layer: string; points: Point[]; closed: boolean; /** part of a dimension, not of the shape */ note?: boolean }
export interface Label { layer: string; at: Point; height: number; angle: number; text: string }
export interface Drawing { kind: "2d"; format: "DXF"; lines: Line2[]; labels: Label[]; layers: string[]; unit: Unit | null; /** kinds of things in the file that are not drawn, with their number */ skipped: Record<string, number> }

type Pair = [number, string];
interface Entity { type: string; at: Pair[]; inner: Entity[] }
type Place = (p: Point) => Point;
const STEPS = 128, MAX_LINES = 400_000, INSUNITS: Record<string, Unit> = { 1: "in", 2: "ft", 4: "mm", 5: "cm", 6: "m" };

export const decode = (data: ArrayBuffer) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(data); } catch { return new TextDecoder("windows-1252").decode(data); } };

export function parseDxf(text: string): Drawing {
  if (text.startsWith("AutoCAD Binary DXF")) throw new CadError("This is a binary DXF file. Save it again as a text (ASCII) DXF.");
  const rows = text.split(/\r\n|\n|\r/), pairs: Pair[] = [];
  for (let i = 0; i + 1 < rows.length; i += 2) { const code = Number(rows[i]); if (!Number.isInteger(code)) throw new CadError("This is not a DXF file, or it is damaged."); pairs.push([code, rows[i + 1]!]); }
  const sections: Record<string, Pair[]> = {};
  for (let i = 0; i < pairs.length; i++) if (pairs[i]![0] === 0 && pairs[i]![1].trim() === "SECTION") {
    const name = pairs[i + 1]?.[1].trim() ?? "", from = i + 2; while (i < pairs.length && !(pairs[i]![0] === 0 && pairs[i]![1].trim() === "ENDSEC")) i++;
    sections[name] = pairs.slice(from, i);
  }
  if (!sections.ENTITIES) throw new CadError("This is not a DXF file, or it is damaged.");
  const head = sections.HEADER ?? [], unitAt = head.findIndex(([c, v]) => c === 9 && v.trim() === "$INSUNITS"), unit = INSUNITS[head[unitAt + 1]?.[1].trim() ?? ""] ?? null;
  const blocks = new Map<string, { base: Point; items: Entity[] }>();
  let open: { name: string; base: Point; items: Entity[] } | null = null;
  for (const e of entities(sections.BLOCKS ?? [])) {
    if (e.type === "BLOCK") open = { name: str(e, 2), base: [num(e, 10), num(e, 20)], items: [] };
    else if (e.type === "ENDBLK") { if (open) blocks.set(open.name, open); open = null; } else open?.items.push(e);
  }
  const out: Drawing = { kind: "2d", format: "DXF", lines: [], labels: [], layers: [], unit, skipped: {} };
  const draw = (e: Entity, place: Place, size: number, turn: number, parent: string, depth: number, note = false) => {
    if (out.lines.length > MAX_LINES) throw new CadError("This drawing has too many lines to open here.");
    const own = str(e, 8) || "0", layer = own === "0" && parent ? parent : own, flip = num(e, 230, 1) < 0 ? -1 : 1;
    const line = (l: Line2) => void out.lines.push(note ? { ...l, note } : l);
    const add = (points: Point[], closed = false) => { const put = points.map(([x, y]) => place([x * flip, y])); if (put.length > 1 && put.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))) line({ layer, points: put, closed }); };
    const x = num(e, 10), y = num(e, 20);
    switch (e.type) {
      case "LINE": return line({ layer, points: [place([x, y]), place([num(e, 11), num(e, 21)])], closed: false });
      case "CIRCLE": return add(arc(x, y, num(e, 40), 0, 2 * Math.PI).slice(0, -1), true);
      case "ARC": { const a = rad(num(e, 50)); let b = rad(num(e, 51)); while (b <= a) b += 2 * Math.PI; return add(arc(x, y, num(e, 40), a, b)); }
      case "LWPOLYLINE": {
        const corners: [number, number, number][] = [];
        for (const [c, v] of e.at) if (c === 10) corners.push([Number(v), 0, 0]); else if (corners.length && c === 20) corners.at(-1)![1] = Number(v); else if (corners.length && c === 42) corners.at(-1)![2] = Number(v);
        const closed = (num(e, 70) & 1) === 1; return add(bulges(corners, closed), closed);
      }
      case "POLYLINE": {
        const flag = num(e, 70); if (flag & (16 | 64)) return skip("3D mesh");
        const closed = (flag & 1) === 1; return add(bulges(e.inner.filter((v) => v.type === "VERTEX" && !(num(v, 70) & 16)).map((v) => [num(v, 10), num(v, 20), num(v, 42)]), closed), closed);
      }
      case "ELLIPSE": {
        const mx = num(e, 11), my = num(e, 21), ratio = num(e, 40, 1), a = num(e, 41); let b = num(e, 42, 2 * Math.PI); while (b <= a) b += 2 * Math.PI;
        // An ellipse is stored in world coordinates, so only its direction turns with the normal.
        const full = b - a > 2 * Math.PI - 1e-6, n = Math.max(8, Math.ceil(((b - a) / (2 * Math.PI)) * STEPS)), at = Array.from({ length: full ? n : n + 1 }, (_, i): Point => { const t = a + ((b - a) * i) / n, c = Math.cos(t), s = Math.sin(t) * ratio * flip; return [x + mx * c - my * s, y + my * c + mx * s]; });
        return line({ layer, points: at.map(place), closed: full });
      }
      case "SPLINE": { const at = spline(e); if (at.length > 1) line({ layer, points: at.map(place), closed: (num(e, 70) & 1) === 1 }); return; }
      // The corners of a solid are stored in the order 1, 2, 4, 3.
      case "SOLID": case "TRACE": case "3DFACE": return add((e.type === "3DFACE" ? [0, 1, 2, 3] : [0, 1, 3, 2]).map((k): Point => [num(e, 10 + k), num(e, 20 + k)]), true);
      case "TEXT": case "ATTRIB": case "MTEXT": {
        const text = plain((e.type === "MTEXT" ? e.at.filter(([c]) => c === 3).map(([, v]) => v).join("") : "") + str(e, 1)); if (!text) return;
        out.labels.push({ layer, at: place([x * flip, y]), height: num(e, 40, 1) * size, angle: turn + (e.type === "MTEXT" && has(e, 11) ? (Math.atan2(num(e, 21), num(e, 11)) * 180) / Math.PI : num(e, 50)), text }); return;
      }
      case "INSERT": case "DIMENSION": {
        const block = blocks.get(str(e, 2)); if (!block) return skip(e.type === "INSERT" ? "missing block" : "dimension");
        if (depth > 12) throw new CadError("The blocks in this drawing contain each other.");
        if (e.type === "DIMENSION") { for (const i of block.items) draw(i, place, size, turn, layer, depth + 1, true); return; }
        const sx = num(e, 41, 1), sy = num(e, 42, 1), a = rad(num(e, 50)), [c, s] = [Math.cos(a), Math.sin(a)], cols = Math.min(num(e, 70, 1) || 1, 500), all = Math.min(num(e, 71, 1) || 1, 500);
        for (let i = 0; i < cols; i++) for (let j = 0; j < all; j++) {
          const dx = i * num(e, 44), dy = j * num(e, 45), go: Place = ([px, py]) => { const u = (px - block.base[0]) * sx + dx, v = (py - block.base[1]) * sy + dy; return place([(x + u * c - v * s) * flip, y + u * s + v * c]); };
          for (const item of block.items) draw(item, go, size * Math.abs(sy), turn + num(e, 50), layer, depth + 1, note);
        }
        for (const v of e.inner) if (v.type === "ATTRIB") draw(v, place, size, turn, layer, depth + 1);
        return;
      }
      case "VIEWPORT": case "ATTDEF": case "SEQEND": case "POINT": return;
      default: return skip(e.type.toLowerCase());
    }
  };
  const skip = (what: string) => { out.skipped[what] = (out.skipped[what] ?? 0) + 1; };
  for (const e of entities(sections.ENTITIES)) if (num(e, 67) !== 1) draw(e, (p) => p, 1, 0, "", 0); // 67 marks things on a print layout
  if (!out.lines.length) throw new CadError(Object.keys(out.skipped).length ? `This drawing only holds things that EngiMCP cannot draw: ${Object.keys(out.skipped).join(", ")}.` : "There is nothing drawn in this file.");
  out.layers = [...new Set([...out.lines, ...out.labels].map((v) => v.layer))].sort((a, b) => a.localeCompare(b));
  return out;
}

function entities(pairs: Pair[]): Entity[] {
  const all: Entity[] = []; let parent: Entity | null = null;
  for (const [code, value] of pairs) {
    if (code !== 0) { const e: Entity | undefined = parent?.inner.at(-1) ?? all.at(-1); e?.at.push([code, value]); continue; }
    const type = value.trim(), e: Entity = { type, at: [], inner: [] };
    if (parent && (type === "VERTEX" || type === "ATTRIB" || type === "SEQEND")) { parent.inner.push(e); if (type === "SEQEND") parent = null; continue; }
    all.push(e); parent = type === "POLYLINE" || type === "INSERT" ? e : null;
  }
  return all;
}
const has = (e: Entity, code: number) => e.at.some(([c]) => c === code);
const str = (e: Entity, code: number) => e.at.find(([c]) => c === code)?.[1].trim() ?? "";
const num = (e: Entity, code: number, other = 0) => { const v = e.at.find(([c]) => c === code)?.[1]; return v === undefined ? other : Number(v); };
const rad = (d: number) => (d * Math.PI) / 180;
const plain = (s: string) => s.replace(/\\P/g, " ").replace(/\\[ACcFfHhQTWp][^;]*;/g, "").replace(/\\[LlOoKk]/g, "").replace(/[{}]/g, "").replace(/%%[cC]/g, "Ø").replace(/%%[dD]/g, "°").replace(/%%[pP]/g, "±").trim();

function arc(x: number, y: number, r: number, a: number, b: number): Point[] {
  const n = Math.max(2, Math.ceil((Math.abs(b - a) / (2 * Math.PI)) * STEPS)); return Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return [x + r * Math.cos(t), y + r * Math.sin(t)]; });
}
/** A bulge is the tangent of a quarter of the arc's angle. */
function bulges(c: [number, number, number][], closed: boolean): Point[] {
  const out: Point[] = [];
  c.forEach(([x, y, bulge], i) => {
    out.push([x, y]); const next = c[i + 1] ?? (closed ? c[0] : undefined); if (!next || !bulge) return;
    const dx = next[0] - x, dy = next[1] - y, off = (1 - bulge * bulge) / (4 * bulge), cx = x + dx / 2 - dy * off, cy = y + dy / 2 + dx * off, a = Math.atan2(y - cy, x - cx);
    out.push(...arc(cx, cy, Math.hypot(x - cx, y - cy), a, a + 4 * Math.atan(bulge)).slice(1, -1));
  });
  return out;
}
/** A smooth curve through points, for the rare file that stores only those. */
function through(p: Point[]): Point[] {
  return p.flatMap((b, i) => { const c = p[i + 1]; if (!c) return [b]; const a = p[i - 1] ?? b, d = p[i + 2] ?? c; return Array.from({ length: 16 }, (_, n): Point => { const t = n / 16, at = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3); return [at(0), at(1)]; }); });
}
function spline(e: Entity): Point[] {
  const list = (code: number) => e.at.filter(([c]) => c === code).map(([, v]) => Number(v)), degree = num(e, 71, 3), knots = list(40), xs = list(10), ys = list(20), weights = list(41), n = xs.length;
  if (n < 2) { const fx = list(11), fy = list(21); return through(fx.map((v, i) => [v, fy[i] ?? 0])); }
  if (degree < 1 || degree > 10 || knots.length !== n + degree + 1) return xs.map((v, i) => [v, ys[i] ?? 0]);
  const from = knots[degree]!, to = knots[n]!, steps = Math.min(2000, Math.max(24, (n - degree) * 16)), out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = from + ((to - from) * i) / steps; let k = degree; while (k < n - 1 && t >= knots[k + 1]!) k++;
    const d = Array.from({ length: degree + 1 }, (_, j) => { const q = j + k - degree, w = weights[q] ?? 1; return [xs[q]! * w, ys[q]! * w, w] as [number, number, number]; });
    for (let r = 1; r <= degree; r++) for (let j = degree; j >= r; j--) { const lo = knots[j + k - degree]!, hi = knots[j + 1 + k - r]!, a = hi === lo ? 0 : (t - lo) / (hi - lo); d[j] = d[j]!.map((v, m) => (1 - a) * d[j - 1]![m]! + a * v) as [number, number, number]; }
    const [x, y, w] = d[degree]!; out.push([x / w, y / w]);
  }
  return out;
}

export const lengthOf = ({ points: p, closed }: Line2) => p.reduce((n, [x, y], i) => { const q = p[i + 1] ?? (closed ? p[0]! : p[i]!); return n + Math.hypot(q[0] - x, q[1] - y); }, 0);
export function boxOf(lines: { points: Point[] }[]) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]; for (const l of lines) for (const [x, y] of l.points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export interface Shape { outline: Point[]; holes: Point[][]; area: number; perimeter: number; centre: Point; /** second moments about axes through the centre */ ix: number; iy: number }
/** Finds closed outlines, joins loose lines that meet at their ends, and takes each outline's holes away. */
export function shapes(drawn: Line2[]): Shape[] {
  const lines = drawn.filter((l) => !l.note); if (!lines.length) return [];
  const box = boxOf(lines), tol = Math.max(box.w, box.h) * 1e-6 || 1e-9, loops: Point[][] = lines.filter((l) => l.closed && l.points.length > 2).map((l) => l.points);
  const loose = lines.filter((l) => !l.closed), key = ([x, y]: Point) => `${Math.round(x / tol / 4)},${Math.round(y / tol / 4)}`, ends = new Map<string, number[]>();
  loose.forEach((l, i) => { const a = l.points[0]!, b = l.points.at(-1)!; if (l.points.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol) return void loops.push(l.points.slice(0, -1)); for (const p of [a, b]) ends.set(key(p), [...(ends.get(key(p)) ?? []), i]); });
  const used = new Set<number>();
  loose.forEach((first, i) => {
    if (used.has(i) || !ends.get(key(first.points[0]!))?.includes(i)) return;
    const path = [...first.points], mine = [i], start = key(path[0]!); let last = i;
    for (;;) {
      const end = key(path.at(-1)!); if (end === start && mine.length > 1) { path.pop(); loops.push(path); mine.forEach((m) => used.add(m)); return; }
      const near = ends.get(end) ?? [], next = near.length === 2 ? near.find((n) => n !== last && !mine.includes(n)) : undefined; if (next === undefined) return;
      const p = loose[next]!.points; path.push(...(key(p[0]!) === end ? p : [...p].reverse()).slice(1)); mine.push(next); last = next;
    }
  });
  const all = loops.slice(0, 5000).map((p) => ({ p, s: section(p), box: boxOf([{ points: p }]) })).filter((l) => l.s.area > tol * tol).sort((a, b) => b.s.area - a.s.area);
  const inside = all.map((l, i) => all.slice(0, i).filter((o) => l.box.x >= o.box.x - tol && l.box.y >= o.box.y - tol && l.box.x + l.box.w <= o.box.x + o.box.w + tol && l.box.y + l.box.h <= o.box.y + o.box.h + tol && within(l.p, o.p)));
  return all.flatMap((l, i) => {
    if (inside[i]!.length % 2) return []; // a hole
    const holes = all.filter((_, j) => inside[j]!.length === inside[i]!.length + 1 && inside[j]!.includes(l)), parts = [{ s: l.s, sign: 1 }, ...holes.map((h) => ({ s: h.s, sign: -1 }))], sum = (f: (s: Section) => number) => parts.reduce((n, q) => n + q.sign * f(q.s), 0);
    const area = sum((s) => s.area), cx = sum((s) => s.area * s.cx) / area, cy = sum((s) => s.area * s.cy) / area;
    return [{ outline: l.p, holes: holes.map((h) => h.p), area, perimeter: [l, ...holes].reduce((n, q) => n + lengthOf({ layer: "", points: q.p, closed: true }), 0), centre: [cx, cy] as Point, ix: sum((s) => s.ix + s.area * (s.cy - cy) ** 2), iy: sum((s) => s.iy + s.area * (s.cx - cx) ** 2) }];
  });
}
interface Section { area: number; cx: number; cy: number; ix: number; iy: number }
function section(p: Point[]): Section {
  const [ox, oy] = p[0]!; let a = 0, sx = 0, sy = 0, xx = 0, yy = 0;
  p.forEach(([u, v], i) => { const [q, r] = p[(i + 1) % p.length]!, x0 = u - ox, y0 = v - oy, x1 = q - ox, y1 = r - oy, c = x0 * y1 - x1 * y0; a += c; sx += (x0 + x1) * c; sy += (y0 + y1) * c; xx += (y0 * y0 + y0 * y1 + y1 * y1) * c; yy += (x0 * x0 + x0 * x1 + x1 * x1) * c; });
  const area = a / 2, cx = sx / (6 * area), cy = sy / (6 * area), sign = Math.sign(area);
  return { area: Math.abs(area), cx: cx + ox, cy: cy + oy, ix: sign * (xx / 12 - area * cy * cy), iy: sign * (yy / 12 - area * cx * cx) };
}
export const contains = (p: Point[], [x, y]: Point) => { let odd = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i]!, [c, d] = p[j]!; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) odd = !odd; } return odd; };
const within = (inner: Point[], outer: Point[]) => { const some = inner.filter((_, i) => i % Math.max(1, Math.floor(inner.length / 7)) === 0); return some.filter((p) => contains(outer, p)).length * 2 > some.length; };

export function toSvg(d: Drawing, lines: Line2[], scale: number): string {
  const b = boxOf(lines), pad = Math.max(b.w, b.h) * 0.02, r = (v: number) => Number((v * scale).toFixed(4)), w = r(b.w + 2 * pad), h = r(b.h + 2 * pad);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" fill="none" stroke="#000" stroke-width="${r(pad / 8)}">\n${lines.map((l) => `<path d="M${l.points.map(([x, y]) => `${r(x - b.x + pad)} ${r(b.y + b.h - y + pad)}`).join("L")}${l.closed ? "Z" : ""}"/>`).join("\n")}\n</svg>\n`;
}
