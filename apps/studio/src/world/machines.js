// The machines that stand on the board: lorries, a truss bridge, a tower crane, gears, a robot arm and wind turbines.
import * as THREE from "three";
import { Part, TAU, V, m } from "./kit.js";

// --- Lorries, drawn in metres. x points forwards. ---
const wheels = [];
function chassis(p, axles, long = 7.4) {
  p.box(long, 0.26, 0.12, m.dark, [-0.2, 0.98, 0.42]).box(long, 0.26, 0.12, m.dark, [-0.2, 0.98, -0.42]);
  for (const x of axles) p.rod(0.09, 2, m.iron, [x, 0.52, 0], [Math.PI / 2, 0, 0]);
  p.rod(0.31, 1.05, m.steel, [1.15, 0.86, 1], [0, 0, Math.PI / 2]).box(0.8, 0.55, 0.5, m.dark, [1.15, 0.86, -1], 0, 0.05);
  p.box(0.12, 0.3, 2.3, m.dark, [-0.2 - long / 2, 0.86, 0]).box(0.06, 0.13, 0.34, m.tail, [-0.28 - long / 2, 0.9, 0.86]).box(0.06, 0.13, 0.34, m.tail, [-0.28 - long / 2, 0.9, -0.86]);
}
function cab(p, color) {
  p.slab([[2.15, 0.82], [4, 0.82], [4.08, 1.5], [3.98, 2], [3.64, 3.02], [3.42, 3.16], [2.3, 3.16], [2.15, 3]], 2.2, color, [0, 0, 0], [0, 0, 0], 0.08);
  p.box(0.05, 0.98, 2.02, m.glass, [3.925, 2.54, 0], [0, 0, 0.33], 0.02).box(0.05, 0.62, 1.7, m.dark, [4.17, 1.36, 0], 0, 0.02);
  for (let i = 0; i < 4; i++) p.box(0.03, 0.04, 1.6, m.steel, [4.21, 1.14 + i * 0.14, 0]);
  p.box(0.3, 0.38, 2.44, m.dark, [4.06, 0.7, 0], 0, 0.05).box(0.34, 0.06, 2.24, m.dark, [3.72, 3.16, 0], [0, 0, -0.28]);
  for (const s of [-1, 1]) {
    p.box(0.98, 0.74, 0.03, m.glass, [3.1, 2.5, s * 1.19], 0, 0.01).box(0.02, 1.9, 0.02, m.dark, [2.52, 1.9, s * 1.185]).box(0.02, 1, 0.02, m.dark, [3.72, 1.55, s * 1.185]).box(0.2, 0.05, 0.04, m.dark, [2.7, 1.95, s * 1.2]);
    p.box(0.06, 0.2, 0.42, m.lamp, [4.2, 0.92, s * 0.88]).box(0.1, 0.52, 0.2, m.dark, [3.86, 2.5, s * 1.44], 0, 0.03).box(0.05, 0.05, 0.3, m.dark, [3.82, 2.8, s * 1.28]);
    p.box(1.5, 0.06, 0.42, m.dark, [3.1, 1.13, s * 1.02]).box(0.5, 0.05, 0.3, m.steel, [2.55, 0.6, s * 1.1]);
  }
}
const roll = (axles) => axles.flatMap(([x, twin]) => [-1, 1].map((s) => ({ x, z: s * (twin ? 0.92 : 1.02), wide: twin ? 1.7 : 1 })));
function finish(p, axles) {
  const ring = new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.52, 0.52, 0.36, 28), 30).rotateX(Math.PI / 2), hub = new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.29, 0.29, 0.38, 20), 30).rotateX(Math.PI / 2);
  const at = roll(axles); for (const w of at) p.edges.push(ring.clone().translate(w.x, 0.52, w.z), hub.clone().translate(w.x, 0.52, w.z));
  const group = p.done(); group.scale.setScalar(1 / 2.4); at.forEach((w) => wheels.push({ ...w, group })); return group;
}
export function tipper(parent) {
  const p = new Part(parent), axles = [[3.12, 0], [-1.55, 1], [-2.95, 1]]; chassis(p, axles.map(([x]) => x)); cab(p, m.white);
  p.box(5.9, 0.12, 2.36, m.dark, [-1.25, 1.42, 0]);
  for (const s of [-1, 1]) { p.box(5.9, 1.42, 0.07, m.orange, [-1.25, 2.15, s * 1.17]).box(6, 0.13, 0.17, m.orange, [-1.25, 2.88, s * 1.18]); for (let i = 0; i < 8; i++) p.box(0.11, 1.4, 0.12, m.orange, [-4.05 + i * 0.8, 2.13, s * 1.23]); }
  p.box(0.08, 1.7, 2.4, m.orange, [1.68, 2.3, 0]).box(0.08, 1.45, 2.4, m.orange, [-4.2, 2.13, 0], [0, 0, 0.06]).box(1.1, 0.07, 2.4, m.orange, [2.15, 3.36, 0]);
  const heap = new THREE.IcosahedronGeometry(1, 5), a = heap.attributes.position; // a load of sand
  for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), n = 1 + 0.06 * Math.sin(x * 9 + z * 5) + 0.05 * Math.sin(z * 13 - x * 7); a.setXYZ(i, x * 2.8 * n, Math.max(-0.2, y * 0.85 * n), z * 1.1); }
  heap.computeVertexNormals(); p.add(heap, m.sand, [-1.2, 2.45, 0], 0, { lines: false }); return finish(p, axles);
}
export function mixer(parent) {
  const p = new Part(parent), axles = [[3.12, 0], [-1.55, 1], [-2.95, 1]]; chassis(p, axles.map(([x]) => x)); cab(p, m.yellow);
  p.slab([[1.2, 1.15], [1.75, 1.15], [1.65, 2.2], [1.3, 2.2]], 1.3, m.dark).slab([[-3.7, 1.15], [-2.9, 1.15], [-3.1, 2.7], [-3.6, 2.7]], 1.5, m.dark);
  p.slab([[-4.6, 1.9], [-3.9, 3.1], [-3.6, 3.1], [-4.35, 1.8]], 0.7, m.steel, [0, 0, 0], [0, 0, 0], 0.03).rod(0.4, 1.3, m.steel, [1.9, 1.7, 0], [Math.PI / 2, 0, 0]);
  const group = finish(p, axles), drum = new Part(group, -0.95, 2.35, 0), shape = [[0, -2.5], [0.62, -2.5], [0.78, -2.35], [1.16, -0.7], [1.22, 0.3], [1.1, 1.35], [0.72, 2.25], [0.4, 2.45], [0, 2.45]]; // it turns about its own axis
  drum.lathe(shape, m.white, [0, 0, 0]);
  const radius = (y) => { for (let i = 1; i < shape.length; i++) if (y <= shape[i][1]) { const [r0, y0] = shape[i - 1], [r1, y1] = shape[i]; return r0 + (r1 - r0) * ((y - y0) / (y1 - y0 || 1)); } return 0.4; };
  for (const o of [0, Math.PI]) drum.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => { const y = -2.2 + (i / 59) * 4.2, r = radius(y) + 0.02, t = o + i * 0.17; return V(Math.cos(t) * r, y, Math.sin(t) * r); })), 120, 0.075, 6), m.orange, [0, 0, 0], 0, { sharp: 40 });
  const g = drum.done(); g.rotation.order = "ZYX"; g.rotation.z = -Math.PI / 2 + 0.19 + Math.PI; group.userData.drum = g; return group;
}
export function van(parent) {
  const p = new Part(parent), axles = [[1.75, 0], [-1.75, 0]];
  p.slab([[-2.75, 0.5], [2.6, 0.5], [2.85, 0.75], [2.78, 1.25], [2, 1.5], [1.25, 2.42], [0.95, 2.52], [-2.7, 2.55]], 1.76, m.blue, [0, 0, 0], [0, 0, 0], 0.1);
  p.box(0.05, 1.12, 1.62, m.glass, [1.76, 2, 0], [0, 0, 0.7], 0.02).box(0.3, 0.25, 1.96, m.dark, [2.78, 0.62, 0], 0, 0.05).box(0.2, 0.25, 1.96, m.dark, [-2.82, 0.62, 0], 0, 0.05);
  for (const s of [-1, 1]) p.box(0.95, 0.6, 0.03, m.glass, [0.72, 1.98, s * 0.985], 0, 0.01).box(0.08, 0.2, 0.36, m.lamp, [2.88, 1, s * 0.7]).box(0.05, 0.6, 0.12, m.tail, [-2.86, 1.35, s * 0.82]).box(0.12, 0.3, 0.2, m.dark, [1.35, 1.75, s * 1.12], 0, 0.03).box(0.02, 1.6, 0.02, m.dark, [0.15, 1.5, s * 0.985]).box(0.02, 1.6, 0.02, m.dark, [-1.1, 1.5, s * 0.985]);
  return finish(p, axles);
}
/** Every wheel in the scene, drawn in two calls. */
export function wheelSet(scene) {
  const tyre = new THREE.LatheGeometry([[0.3, -0.17], [0.46, -0.18], [0.515, -0.14], [0.52, 0], [0.515, 0.14], [0.46, 0.18], [0.3, 0.17]].map(([r, y]) => new THREE.Vector2(r, y)), 28).rotateX(Math.PI / 2);
  const rim = new Part(null); rim.lathe([[0, 0.05], [0.1, 0.05], [0.12, 0.13], [0.24, 0.07], [0.3, 0.16], [0.3, -0.16], [0.24, -0.07], [0.12, -0.13], [0, -0.05]].reverse(), m.steel, [0, 0, 0], [Math.PI / 2, 0, 0], 28);
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) rim.rod(0.022, 0.05, m.steel, [Math.cos((i * TAU) / 8) * 0.17, Math.sin((i * TAU) / 8) * 0.17, s * 0.12], [Math.PI / 2, 0, 0], 0.022, 6);
  const sets = [[tyre, m.rubber], [rim.done().children[0].geometry, m.steel]].map(([g, material]) => { const s = new THREE.InstancedMesh(g, material, wheels.length); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; scene.add(s); return s; });
  const o = new THREE.Object3D(), all = new THREE.Matrix4();
  return () => { wheels.forEach((w, i) => { o.position.set(w.x, 0.52, w.z); o.rotation.set(0, 0, -(w.group.userData.run ?? 0) / 0.52); o.scale.set(1, 1, w.wide); o.updateMatrix(); w.group.updateMatrixWorld(); all.multiplyMatrices(w.group.matrixWorld, o.matrix); sets.forEach((s) => s.setMatrixAt(i, all)); }); sets.forEach((s) => { s.instanceMatrix.needsUpdate = true; }); };
}

export function bridge(parent, x0, z, span, panels = 7, rise = 2.1) {
  const p = new Part(parent, x0, 0, z), w = span / panels, half = 2.15, at = (i, top, s) => V(i * w, top ? rise + 0.1 : 0.1, s * half);
  for (const s of [-1, 1]) for (let i = 0; i < panels; i++) {
    p.bar(at(i, 0, s), at(i + 1, 0, s), 0.18, 0.28, m.oxide);
    if (i > 0 && i < panels - 1) p.bar(at(i, 1, s), at(i + 1, 1, s), 0.2, 0.24, m.oxide);
    if (i > 0) { p.bar(at(i, 0, s), at(i, 1, s), 0.12, 0.16, m.oxide); for (const top of [0, 1]) { const q = at(i, top, s); p.box(0.52, 0.42, 0.05, m.oxide, [q.x, q.y, q.z + s * 0.1]); for (let k = 0; k < 6; k++) p.rod(0.025, 0.04, m.iron, [q.x - 0.18 + (k % 3) * 0.18, q.y - 0.1 + Math.floor(k / 3) * 0.2, q.z + s * 0.14], [Math.PI / 2, 0, 0], 0.025, 8); } }
    if (i === 0) p.bar(at(0, 0, s), at(1, 1, s), 0.2, 0.24, m.oxide); else if (i === panels - 1) p.bar(at(i, 1, s), at(panels, 0, s), 0.2, 0.24, m.oxide);
    else if (i < panels / 2 - 0.5) p.bar(at(i, 1, s), at(i + 1, 0, s), 0.1, 0.16, m.oxide); else if (i > panels / 2 - 0.5) p.bar(at(i, 0, s), at(i + 1, 1, s), 0.1, 0.16, m.oxide); else p.bar(at(i, 1, s), at(i + 1, 0, s), 0.08, 0.12, m.oxide).bar(at(i, 0, s), at(i + 1, 1, s), 0.08, 0.12, m.oxide);
    p.box(w, 0.04, 0.05, m.steel, [(i + 0.5) * w, 0.62, s * 1.92]);
  }
  for (let i = 0; i <= panels; i++) { p.bar(at(i, 0, -1), at(i, 0, 1), 0.16, 0.3, m.oxide); if (i > 0 && i < panels) p.bar(at(i, 1, -1), at(i, 1, 1), 0.12, 0.16, m.oxide); }
  for (let i = 1; i < panels - 1; i++) p.bar(at(i, 1, -1), at(i + 1, 1, 1), 0.07, 0.07, m.oxide).bar(at(i, 1, 1), at(i + 1, 1, -1), 0.07, 0.07, m.oxide);
  p.box(span + 0.7, 0.1, 3.8, m.dark, [span / 2, 0.25, 0]); for (let x = 0.3; x < span; x += 1) p.box(0.5, 0.01, 0.06, m.white, [x, 0.306, 0]);
  return p.done();
}

function lattice(p, from, to, half, steps, up, thick = 0.1) {
  const axis = to.clone().sub(from).divideScalar(steps), side = up.clone().cross(axis).normalize().multiplyScalar(half), top = up.clone().multiplyScalar(half);
  const corner = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => side.clone().multiplyScalar(a).add(top.clone().multiplyScalar(b))), at = (s, i) => from.clone().addScaledVector(axis, s).add(corner[i % 4]);
  corner.forEach((_, i) => { p.bar(at(0, i), at(steps, i), thick, thick, m.yellow); for (let s = 0; s < steps; s++) p.bar(at(s, i + s), at(s + 1, i + s + 1), thick * 0.5, thick * 0.5, m.yellow).bar(at(s, i), at(s, i + 1), thick * 0.5, thick * 0.5, m.yellow); });
}
export function crane(parent, x, z, high, reach) {
  const p = new Part(parent, x, 0, z); lattice(p, V(0, 0.4, 0), V(0, high, 0), 0.36, 14, V(0, 0, 1)); p.box(2, 0.4, 2, m.concrete, [0, 0.2, 0], 0, 0.04).rod(0.62, 0.3, m.dark, [0, high + 0.12, 0]); const group = p.done();
  const j = new Part(group, 0, high + 0.3, 0); lattice(j, V(-3.6, 0.3, 0), V(reach + 1.6, 0.3, 0), 0.27, 18, V(0, 1, 0), 0.08);
  j.bar(V(0, 0, 0), V(0, 2.5, 0), 0.22, 0.22, m.yellow).bar(V(0, 2.45, 0), V(reach * 0.72, 0.6, 0), 0.045, 0.045, m.dark).bar(V(0, 2.45, 0), V(-3.3, 0.6, 0), 0.045, 0.045, m.dark);
  j.box(1.1, 1.15, 0.9, m.concrete, [-3, -0.35, 0], 0, 0.04).box(0.85, 0.95, 0.7, m.white, [0.72, -0.35, 0.6], 0, 0.06).box(0.03, 0.5, 0.55, m.glass, [1.15, -0.22, 0.6]).box(0.6, 0.4, 0.02, m.glass, [0.75, -0.2, 0.96]);
  const jib = j.done(), t = new Part(jib, reach, 0, 0); t.box(0.7, 0.14, 0.6, m.dark, [0, 0, 0]); for (const s of [-1, 1]) t.rod(0.09, 0.08, m.steel, [s * 0.25, -0.1, 0], [Math.PI / 2, 0, 0]); const trolley = t.done();
  const c = new Part(trolley); for (const s of [-1, 1]) c.box(0.03, 1, 0.03, m.dark, [s * 0.12, -0.5, 0]); const cable = c.done(), b = new Part(trolley); b.box(0.42, 0.5, 0.24, m.yellow, [0, 0, 0], 0, 0.05).rod(0.13, 0.3, m.steel, [0, 0.05, 0], [Math.PI / 2, 0, 0]).add(new THREE.TorusGeometry(0.13, 0.04, 8, 20, 4.4), m.iron, [0, -0.4, 0], [0, 0, 2.4]); const hook = b.done();
  return { group, jib, trolley, hook, lower(y) { hook.position.y = y; cable.scale.y = Math.max(0.01, -y - 0.2); } };
}

const MODULE = 0.15;
/** Involute teeth, as they are cut. */
function gearShape(z, holes, width) {
  const pitch = (MODULE * z) / 2, a20 = Math.PI / 9, root = pitch - 1.25 * MODULE, tip = pitch + MODULE, base = pitch * Math.cos(a20), inv = (r) => { const a = Math.acos(Math.min(1, base / r)); return Math.tan(a) - a; };
  const half = (Math.PI / (2 * z)) * 0.96 + inv(pitch), first = Math.max(base, root), flank = Array.from({ length: 5 }, (_, i) => first + ((tip - first) * i) / 4), edge = [...(root < base ? [[root, -half]] : []), ...flank.map((r) => [r, -(half - inv(r))])], tooth = [...edge, ...edge.slice().reverse().map(([r, a]) => [r, -a])];
  const shape = new THREE.Shape(); let started = false; for (let i = 0; i < z; i++) for (const [r, a] of tooth) { const t = a + (TAU * i) / z; shape[started ? "lineTo" : "moveTo"](r * Math.cos(t), r * Math.sin(t)); started = true; }
  for (let i = 0; i < holes; i++) { const t = (TAU * i) / holes, q = new THREE.Path(); q.absarc(pitch * 0.6 * Math.cos(t), pitch * 0.6 * Math.sin(t), pitch * 0.17, 0, TAU, true); shape.holes.push(q); }
  return new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 1, curveSegments: 20 }).translate(0, 0, -width / 2);
}
export function gears(parent, x, z) {
  const BIG = 48, SMALL = 16, reach = (MODULE * (BIG + SMALL)) / 2, tilt = -0.16, y = 4.35, p = new Part(parent, x, 0, z), sx = -reach * Math.cos(tilt), sy = y + reach * Math.sin(tilt);
  p.box(10.4, 0.3, 4, m.iron, [-1.9, 0.35, 0], 0, 0.06); for (const bx of [-6.7, -2, 2.9]) for (const bz of [-1.7, 1.7]) p.rod(0.17, 0.14, m.steel, [bx, 0.56, bz], 0, 0.17, 6).rod(0.09, 0.12, m.steel, [bx, 0.66, bz], 0, 0.09, 12);
  for (const s of [-1, 1]) p.slab([[-1.15, 0.5], [1.15, 0.5], [0.72, y], [0.5, y + 0.5], [-0.5, y + 0.5], [-0.72, y]], 0.4, m.dark, [0, 0, s * 1.15]).rod(0.62, 0.52, m.iron, [0, y, s * 1.17], [Math.PI / 2, 0, 0]).rod(0.44, 0.58, m.steel, [0, y, s * 1.17], [Math.PI / 2, 0, 0]);
  p.slab([[sx - 0.8, 0.5], [sx + 0.8, 0.5], [sx + 0.55, sy], [sx - 0.55, sy]], 0.34, m.dark, [0, 0, 0.95]).rod(0.46, 0.44, m.iron, [sx, sy, 0.96], [Math.PI / 2, 0, 0]);
  p.rod(0.95, 2.1, m.blue, [sx, sy, -1.95], [Math.PI / 2, 0, 0]).rod(0.98, 0.2, m.dark, [sx, sy, -0.86], [Math.PI / 2, 0, 0]).rod(0.9, 0.3, m.dark, [sx, sy, -3.1], [Math.PI / 2, 0, 0], 0.78); for (let i = 0; i < 24; i++) { const t = (i * TAU) / 24; p.box(0.05, 0.14, 1.8, m.blue, [sx + Math.cos(t) * 1, sy + Math.sin(t) * 1, -1.95], [0, 0, t - Math.PI / 2]); }
  p.box(0.7, 0.45, 0.8, m.blue, [sx, sy + 1.12, -1.9], 0, 0.06).box(1.6, sy - 1.4, 1.7, m.dark, [sx, (sy - 1.4) / 2 + 0.5, -1.95], 0, 0.05); const group = p.done();
  const g = new Part(group, 0, y, 0); g.add(gearShape(BIG, 8, 0.7), m.turned, [0, 0, 0], 0, { sharp: 40 }).lathe([[0.4, 0.62], [0.78, 0.62], [0.82, 0.56], [0.82, -0.56], [0.78, -0.62], [0.4, -0.62]].reverse(), m.turned, [0, 0, 0], [Math.PI / 2, 0, 0]).rod(0.34, 3.3, m.steel, [0, 0, 0], [Math.PI / 2, 0, 0]).box(0.16, 0.16, 1.26, m.dark, [0, 0.4, 0]); for (let i = 0; i < 6; i++) g.rod(0.07, 1.34, m.dark, [Math.cos((i * TAU) / 6) * 0.6, Math.sin((i * TAU) / 6) * 0.6, 0], [Math.PI / 2, 0, 0], 0.07, 6); const big = g.done();
  const s = new Part(group, sx, sy, 0); s.add(gearShape(SMALL, 0, 0.8), m.turned, [0, 0, 0], 0, { sharp: 40 }).rod(0.24, 2.9, m.steel, [0, 0, 0], [Math.PI / 2, 0, 0]).rod(0.46, 1, m.turned, [0, 0, 0], [Math.PI / 2, 0, 0]); const small = s.done();
  const line = Math.atan2(sy - y, sx);
  return { group, turn(angle) { big.rotation.z = -angle; small.rotation.z = line + Math.PI + Math.PI / SMALL + (BIG / SMALL) * (angle + line); } }; // a tooth always meets a gap
}

/** A two-link arm. The angles come from where the gripper has to be. */
export function robot(parent, x, z, face) {
  const A = 3, C = 2.7, p = new Part(parent, x, 0, z); p.rod(1.15, 0.35, m.dark, [0, 0.3, 0]).lathe([[0, 0], [0.95, 0], [0.9, 0.5], [0.7, 0.85], [0, 0.85]], m.dark, [0, 0.45, 0]); for (let i = 0; i < 8; i++) p.rod(0.08, 0.1, m.steel, [Math.cos((i * TAU) / 8), 0.5, Math.sin((i * TAU) / 8)], 0, 0.08, 6); const base = p.done();
  const w = new Part(base, 0, 1.3, 0); w.lathe([[0, 0], [0.72, 0], [0.76, 0.4], [0.62, 0.8], [0, 0.85]], m.white).box(0.9, 1.1, 0.42, m.white, [0, 0.85, 0.5], 0, 0.15).box(0.9, 1.1, 0.42, m.white, [0, 0.85, -0.5], 0, 0.15).rod(0.5, 1.62, m.orange, [0, 1.05, 0], [Math.PI / 2, 0, 0]).rod(0.3, 1.7, m.dark, [0, 1.05, 0], [Math.PI / 2, 0, 0]); const waist = w.done(); waist.rotation.y = face;
  const link = (part, long, r0, r1) => { const s = new THREE.Shape(); s.absarc(0, 0, r0, Math.PI / 2, -Math.PI / 2, false); s.lineTo(long, -r1); s.absarc(long, 0, r1, -Math.PI / 2, Math.PI / 2, false); s.lineTo(0, r0); part.add(new THREE.ExtrudeGeometry(s, { depth: 0.44, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 2, curveSegments: 18 }).translate(0, 0, -0.22), m.white); };
  const u = new Part(waist, 0, 1.05, 0); link(u, A, 0.5, 0.4); u.rod(0.43, 1.1, m.orange, [A, 0, 0], [Math.PI / 2, 0, 0]).rod(0.27, 1.18, m.dark, [A, 0, 0], [Math.PI / 2, 0, 0]).box(1.6, 0.34, 0.12, m.dark, [A / 2, 0, 0.32], 0, 0.04); const upper = u.done();
  const f = new Part(upper, A, 0, 0); f.box(1, 0.85, 0.72, m.white, [0.1, 0.12, 0], 0, 0.16).rod(0.3, C - 0.9, m.white, [C / 2 + 0.1, 0.1, 0], [0, 0, -Math.PI / 2], 0.24).rod(0.3, 0.62, m.orange, [C, 0.05, 0], [Math.PI / 2, 0, 0]).add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.2, 0.5, 0), V(0.4, 0.95, 0), V(1.4, 0.72, 0), V(2.4, 0.36, 0)]), 30, 0.07, 8), m.rubber); const fore = f.done();
  const h = new Part(fore, C, 0.05, 0); h.rod(0.2, 0.55, m.steel, [0, -0.3, 0]).box(0.75, 0.22, 0.4, m.dark, [0, -0.62, 0], 0, 0.04).box(0.12, 0.5, 0.26, m.steel, [-0.27, -0.95, 0]).box(0.12, 0.5, 0.26, m.steel, [0.27, -0.95, 0]).box(0.42, 0.14, 0.42, m.resin, [0, -1.15, 0]); const hand = h.done();
  return { base, waist, reach(px, py) { const d = Math.min(Math.hypot(px, py), A + C - 0.01), bend = -Math.acos(THREE.MathUtils.clamp((d * d - A * A - C * C) / (2 * A * C), -1, 1)), s = Math.atan2(py, px) - Math.atan2(C * Math.sin(bend), A + C * Math.cos(bend)); upper.rotation.z = s; fore.rotation.z = bend; hand.rotation.z = -s - bend; } };
}

export function turbine(parent, x, z, high, size) {
  const p = new Part(parent, x, 0, z); p.rod(0.26, high, m.white, [0, high / 2 + 0.2, 0], 0, 0.13).rod(0.55, 0.3, m.concrete, [0, 0.3, 0]).box(0.46, 0.46, 1.3, m.white, [0, high + 0.3, 0.1], 0, 0.16); const group = p.done(); group.rotation.y = -0.35;
  const r = new Part(group, 0, high + 0.3, 0.9), blade = new THREE.Shape(); blade.moveTo(-0.06, 0.1); blade.bezierCurveTo(-0.3, size * 0.12, -0.24, size * 0.3, -0.1, size); blade.lineTo(0, size); blade.bezierCurveTo(0.08, size * 0.4, 0.1, size * 0.15, 0.08, 0.1);
  r.lathe([[0, 0.42], [0.14, 0.36], [0.24, 0.15], [0.25, -0.15], [0, -0.15]].reverse(), m.white, [0, 0, 0], [Math.PI / 2, 0, 0]); const g = new THREE.ExtrudeGeometry(blade, { depth: 0.05, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 14 });
  for (let i = 0; i < 3; i++) r.add(g.clone().rotateY(0.22).rotateZ((i * TAU) / 3), m.white, [0, 0, 0], 0, { sharp: 20 }); return r.done();
}

/** A pump that lifts water from a tank, through a pipe with flanges, a valve and a gauge. */
export function pipework(parent, x, z) {
  const p = new Part(parent, x, 0, z), R = 0.3, y = 1.15, flat = [0, 0, Math.PI / 2];
  p.box(9.4, 0.22, 3.6, m.iron, [0, 0.14, 0], 0, 0.05).lathe([[0, 0], [1.35, 0], [1.4, 0.08], [1.4, 3.1], [1.15, 3.5], [0.4, 3.72], [0, 3.74]], m.white, [-3.1, 0.3, 0], [0, 0, 0], 44).lathe([[1.42, 0], [1.47, 0.04], [1.47, 0.16], [1.42, 0.2]], m.steel, [-3.1, 1.1, 0], [0, 0, 0], 44).lathe([[1.42, 0], [1.47, 0.04], [1.47, 0.16], [1.42, 0.2]], m.steel, [-3.1, 2.7, 0], [0, 0, 0], 44);
  const route = [V(-1.8, y, 0), V(2.6, y, 0), V(3, y + 0.1, 0), V(3.25, y + 0.5, 0), V(3.25, y + 2.2, 0), V(3.1, y + 2.6, 0), V(2.7, y + 2.75, 0), V(-2.2, y + 2.75, 0), V(-2.75, y + 2.7, 0), V(-3.05, y + 2.4, 0)];
  p.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(route, false, "centripetal"), 160, R, 22), m.blue, [0, 0, 0], 0, { sharp: 60 });
  const flange = (fx, fy, turn) => { p.rod(0.52, 0.12, m.steel, [fx, fy, 0], turn).rod(0.5, 0.1, m.dark, turn ? [fx + 0.12, fy, 0] : [fx, fy + 0.12, 0], turn); for (let i = 0; i < 8; i++) { const t = (i * TAU) / 8, c = Math.cos(t) * 0.42, s = Math.sin(t) * 0.42; p.rod(0.045, 0.34, m.iron, turn ? [fx + 0.06, fy + c, s] : [fx + c, fy + 0.06, s], turn, 0.045, 6); } };
  flange(-1.5, y, flat); flange(1.95, y, flat); flange(3.25, y + 1.1, 0); flange(1.6, y + 2.75, flat); flange(-1.7, y + 2.75, flat);
  p.lathe([[0, -0.5], [0.6, -0.5], [0.78, -0.3], [0.78, 0.3], [0.6, 0.5], [0, 0.5]], m.orange, [0.1, y, 0], [Math.PI / 2, 0, 0], 36).rod(0.55, 1.3, m.blue, [0.1, y, -1.1], [Math.PI / 2, 0, 0]).box(0.9, 0.7, 0.7, m.dark, [0.1, 0.55, 0], 0, 0.04).box(0.9, 0.5, 1, m.dark, [0.1, 0.45, -1.1], 0, 0.04);
  p.box(0.62, 0.62, 0.62, m.dark, [0, y + 2.75, 0], 0, 0.1).rod(0.07, 0.7, m.steel, [0, y + 3.35, 0]).rod(0.2, 0.3, m.steel, [1.1, y + 3.1, 0]).rod(0.34, 0.16, m.dark, [1.1, y + 3.45, 0.02], [Math.PI / 2, 0, 0]).rod(0.29, 0.17, m.white, [1.1, y + 3.45, 0.03], [Math.PI / 2, 0, 0]);
  for (const sx of [1.1, 2.5]) p.box(0.14, y + 2.3, 0.14, m.dark, [sx, (y + 2.3) / 2 + 0.2, -0.05]);
  const group = p.done(), w = new Part(group, 0, y + 3.65, 0); w.add(new THREE.TorusGeometry(0.5, 0.055, 10, 36), m.orange, [0, 0, 0], [Math.PI / 2, 0, 0]); for (let i = 0; i < 3; i++) w.box(1, 0.05, 0.07, m.orange, [0, 0, 0], [0, (i * Math.PI) / 3, 0]); const wheel = w.done();
  const n = new Part(group, 1.1, y + 3.45, 0.14); n.box(0.035, 0.24, 0.02, m.tail, [0, 0.08, 0]); const needle = n.done();
  return { turn(t) { wheel.rotation.y = Math.sin(t * 0.4) * 1.2; needle.rotation.z = -0.7 + Math.sin(t * 0.4) * 0.35; } };
}
