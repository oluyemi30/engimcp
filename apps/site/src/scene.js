// A miniature engineering campus. The camera flies from one field to the next as the page scrolls.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { buildBoard } from "./board.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

export function createScene(canvas, { small, still }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.5, 220);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.62;
  const sun = new THREE.DirectionalLight("#fff0d2", 3.1);
  sun.position.set(-22, 40, 20); sun.castShadow = true; sun.shadow.mapSize.setScalar(2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 28, bottom: -28, near: 5, far: 90 });
  const bounce = new THREE.DirectionalLight("#9fd4ff", 0.9); bounce.position.set(30, 12, -20);
  scene.add(sun, bounce);

  // --- helpers ---
  const mat = (color, roughness = 0.55, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const paint = { orange: mat("#f04e23", 0.45), yellow: mat("#ffc21a", 0.45), blue: mat("#1f5eff", 0.4), white: mat("#f6f9fb", 0.45), concrete: mat("#d3dbe0", 0.85), dark: mat("#1b2a3a", 0.5), steel: mat("#c3ccd4", 0.28, 0.9), brass: mat("#e8b04a", 0.3, 0.95), red: mat("#d8372b", 0.45), green: mat("#2f8f52", 0.9), rubber: mat("#22282e", 0.8), glass: new THREE.MeshPhysicalMaterial({ color: "#dff3ff", roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false }) };
  const group = (x, y, z, parent = scene) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const add = (geometry, material, x, y, z, parent = scene) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const box = (w, h, d, material, x, y, z, parent, r = 0) => add(r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d), material, x, y, z, parent);
  const rod = (r, h, material, x, y, z, parent, r2 = r) => add(new THREE.CylinderGeometry(r2, r, h, 40), material, x, y, z, parent);
  const dummy = new THREE.Object3D(), mid = V(0, 0, 0);
  /** Bars between pairs of points, drawn in one call. Call set() again to move one. */
  const bars = (count, material, parent = scene) => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, count);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; parent.add(mesh);
    const set = (i, a, b, w = 0.16, h = w) => {
      dummy.position.copy(mid.addVectors(a, b).multiplyScalar(0.5)); dummy.up.set(0, 1, 0);
      if (Math.abs(b.y - a.y) > 0.999 * a.distanceTo(b)) dummy.up.set(1, 0, 0);
      dummy.lookAt(b); dummy.scale.set(w, h, a.distanceTo(b)); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); mesh.instanceMatrix.needsUpdate = true;
    };
    return { mesh, set, add: (a, b, w, h) => set(mesh.count++, a, b, w, h) };
  };

  // --- ground: a model base with a river through it ---
  const RIVER = -13, base = mat("#94c47a", 0.95);
  const slab = (x0, x1) => { box(x1 - x0, 1.6, 40, base, (x0 + x1) / 2, -0.8, 0); box(x1 - x0, 1.1, 40, mat("#c0865a", 0.95), (x0 + x1) / 2, -2.1, 0); box(x1 - x0, 0.9, 40, mat("#8d5f45", 0.95), (x0 + x1) / 2, -3.1, 0); };
  slab(-31, RIVER - 3.4); slab(RIVER + 3.4, 31);
  box(6.8, 1.6, 40, mat("#8d5f45", 0.95), RIVER, -2.75, 0);
  const water = box(6.8, 0.2, 39.9, new THREE.MeshPhysicalMaterial({ color: "#1d8fd6", roughness: 0.12, clearcoat: 1 }), RIVER, -1.25, 0); water.castShadow = false;
  const plot = (x, z, w, d, color) => { const m = box(w, 0.06, d, mat(color, 0.95), x, 0.02, z); m.castShadow = false; };
  plot(-24, -8.5, 11.5, 13, "#d9b98a"); plot(3, 9.5, 17, 11, "#aebcc7"); plot(4, -9, 21, 14, "#b7c3cc"); plot(21.5, 9, 14.5, 10.5, "#9fb0bd"); plot(22, -8.5, 13.5, 14, "#aebcc7");
  const lane = mat("#3a4652", 0.9);
  for (const [x, w] of [[-24, 14.2], [10.7, 40.6]]) { const r = box(w, 0.08, 3, lane, x, 0.05, 1.2); r.castShadow = false; }
  const dash = bars(40, paint.white); for (let x = -30; x < 30; x += 2) if (x < RIVER - 9 || x > RIVER + 9) dash.add(V(x, 0.1, 1.2), V(x + 1, 0.1, 1.2), 0.1, 0.02);
  for (let i = 0; i < 26; i++) { // trees
    const x = [-29.4, -18.4, -7.6, 29.6, 12.6][i % 5] + Math.sin(i * 7.3) * 0.5, z = -18 + ((i * 5.9) % 36), s = 0.7 + (i % 4) * 0.12;
    if (Math.abs(z - 1.2) < 3 || (x > -9 && x < -6 && z > 2) || (x < -16 && x > -20 && Math.abs(z - 1.2) < 5)) continue;
    rod(0.1 * s, 0.7 * s, mat("#8b5e3c", 0.9), x, 0.35 * s, z); add(new THREE.IcosahedronGeometry(0.85 * s, 1), paint.green, x, 1.3 * s, z);
  }

  // --- civil: a truss bridge that bends under a lorry ---
  const SPAN = 16, PANELS = 8, RISE = 2.5, bridge = group(RIVER - SPAN / 2, 0.35, 1.2), trussBars = bars(120, paint.orange, bridge), deck = bars(PANELS, lane, bridge);
  for (const x of [-0.35, SPAN + 0.35]) box(1.6, 3.4, 5, paint.concrete, x, -1.95, 0, bridge);
  const memberList = [];
  for (const z of [-1.8, 1.8]) for (let i = 0; i < PANELS; i++) {
    memberList.push([[i, 0, z], [i + 1, 0, z], 0.24]);
    if (i > 0 && i < PANELS - 1) memberList.push([[i, 1, z], [i + 1, 1, z], 0.24]);
    if (i > 0) memberList.push([[i, 0, z], [i, 1, z], 0.15]);
    memberList.push(i === 0 ? [[0, 0, z], [1, 1, z], 0.24] : i === PANELS - 1 ? [[i, 1, z], [i + 1, 0, z], 0.24] : i < PANELS / 2 ? [[i, 1, z], [i + 1, 0, z], 0.15] : [[i, 0, z], [i + 1, 1, z], 0.15]);
  }
  for (let i = 0; i <= PANELS; i++) { memberList.push([[i, 0, -1.8], [i, 0, 1.8], 0.18]); if (i > 0 && i < PANELS) memberList.push([[i, 1, -1.8], [i, 1, 1.8], 0.13]); }
  trussBars.mesh.count = memberList.length; deck.mesh.count = PANELS;
  const lorry = group(0, 0, 0, bridge);
  box(2.3, 1.15, 1.25, paint.white, -0.45, 1.05, 0, lorry, 0.06); box(0.85, 0.95, 1.2, paint.blue, 1.25, 0.9, 0, lorry, 0.12); box(3.3, 0.2, 1, paint.dark, 0, 0.42, 0, lorry);
  for (const x of [-1.1, -0.5, 1.15]) for (const z of [-0.55, 0.55]) { const w = rod(0.28, 0.22, paint.rubber, x, 0.3, z, lorry); w.rotation.x = Math.PI / 2; }
  /** Deflected shape of a simple beam with a load at a, scaled so that it can be seen. */
  const sag = (x, a) => { if (x > a) { x = SPAN - x; a = SPAN - a; } const b = SPAN - a; return -(b * x * (SPAN ** 2 - b ** 2 - x ** 2)) / SPAN ** 4 * 6; };
  const pa = V(0, 0, 0), pb = V(0, 0, 0);
  const placeLorry = (a) => {
    const spot = (v, [i, level, z]) => v.set((i * SPAN) / PANELS, level * RISE + sag((i * SPAN) / PANELS, a), z);
    memberList.forEach(([p, q, w], i) => trussBars.set(i, spot(pa, p), spot(pb, q), w));
    for (let i = 0; i < PANELS; i++) deck.set(i, spot(pa, [i, 0, 0]).setY(pa.y + 0.12), spot(pb, [i + 1, 0, 0]).setY(pb.y + 0.12), 3, 0.14);
    lorry.position.set(a, sag(a, a) + 0.2, 0); lorry.rotation.z = Math.atan2(sag(Math.min(a + 0.5, SPAN), a) - sag(Math.max(a - 0.5, 0), a), 1);
  };

  // --- building site ---
  const site = group(-24, 0, -9), frame = bars(140, paint.concrete, site);
  for (let f = 0; f < 5; f++) {
    const w = f < 4 ? 6 : 3.6;
    box(w + 0.6, 0.22, 5.2, paint.concrete, -(6 - w) / 2, f * 1.7 + 0.12, 0, site);
    if (f < 4) for (const x of [-2.8, 0, 2.8]) for (const z of [-2.3, 2.3]) if (f < 3 || x < 2) frame.add(V(x, f * 1.7 + 0.2, z), V(x, (f + 1) * 1.7 + 0.05, z), 0.3);
  }
  for (let f = 0; f < 2; f++) for (const x of [-1.4, 1.4]) { const m = box(2.45, 1.4, 0.06, new THREE.MeshPhysicalMaterial({ color: "#7cc4ee", roughness: 0.08, metalness: 0.2 }), x, f * 1.7 + 0.95, 2.42, site); m.castShadow = false; }
  const crane = group(4.2, 0, -3.6, site), mast = bars(120, paint.yellow, crane), H = 13;
  const lattice = (set, from, to, half, steps, up) => { // four chords and zigzag bracing
    const axis = to.clone().sub(from).divideScalar(steps), side = up.clone().cross(axis).normalize().multiplyScalar(half), top = up.clone().multiplyScalar(half);
    const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => side.clone().multiplyScalar(a).add(top.clone().multiplyScalar(b)));
    corners.forEach((c, i) => { set.add(from.clone().add(c), to.clone().add(c), 0.1); for (let s = 0; s < steps; s++) set.add(from.clone().addScaledVector(axis, s).add(corners[(i + s) % 4]), from.clone().addScaledVector(axis, s + 1).add(corners[(i + s + 1) % 4]), 0.05); });
  };
  lattice(mast, V(0, 0, 0), V(0, H, 0), 0.38, 12, V(0, 0, 1)); box(1.8, 0.4, 1.8, paint.concrete, 0, 0.2, 0, crane);
  const jib = group(0, H, 0, crane), jibBars = bars(120, paint.yellow, jib);
  lattice(jibBars, V(-3.4, 0.4, 0), V(9.5, 0.4, 0), 0.3, 14, V(0, 1, 0)); jibBars.add(V(0, 0, 0), V(0, 2.4, 0), 0.22); jibBars.add(V(0, 2.4, 0), V(7.2, 0.7, 0), 0.05); jibBars.add(V(0, 2.4, 0), V(-3.2, 0.7, 0), 0.05);
  box(1.2, 1.1, 0.9, paint.concrete, -3, -0.2, 0, jib); box(0.8, 0.9, 0.7, paint.white, 0.7, -0.3, 0.55, jib, 0.08);
  const hook = group(6, 0, 0, jib), cable = bars(1, paint.dark, hook); box(0.6, 0.2, 0.6, paint.dark, 0, 0.05, 0, hook); cable.mesh.count = 1;
  const load = group(0, -6, 0, hook); for (const y of [0, 0.32]) box(2.6, 0.12, 0.4, paint.orange, 0, y, 0, load); box(2.6, 0.3, 0.08, paint.orange, 0, 0.16, 0, load);

  // --- mechanical: motor, pinion and gear ---
  const MODULE = 0.17, GEAR = 48;
  const gearShape = (z, holes) => {
    const m = MODULE, pitch = (m * z) / 2, angle = Math.PI / 9, root = pitch - 1.25 * m, tip = pitch + m, bottom = pitch * Math.cos(angle);
    const inv = (r) => { const a = Math.acos(Math.min(1, bottom / r)); return Math.tan(a) - a; }, half = Math.PI / (2 * z) * 0.96 + inv(pitch), first = Math.max(bottom, root), flank = Array.from({ length: 6 }, (_, i) => first + ((tip - first) * i) / 5);
    const tooth = [...(root < bottom ? [[root, -half]] : []), ...flank.map((r) => [r, -(half - inv(r))])], all = [...tooth, ...tooth.slice().reverse().map(([r, a]) => [r, -a])];
    const shape = new THREE.Shape();
    for (let i = 0; i < z; i++) for (const [r, a] of all) { const t = a + (TAU * i) / z; shape[i || r !== all[0][0] || a !== all[0][1] ? "lineTo" : "moveTo"](r * Math.cos(t), r * Math.sin(t)); }
    if (holes) for (let i = 0; i < 6; i++) { const t = (TAU * i) / 6, p = new THREE.Path(); p.absarc(pitch * 0.56 * Math.cos(t), pitch * 0.56 * Math.sin(t), pitch * 0.2, 0, TAU, true); shape.holes.push(p); }
    return new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 2, curveSegments: 24 }).translate(0, 0, -0.45);
  };
  const machine = group(0.4, 5.1, 8.6), big = add(gearShape(GEAR, true), paint.brass, 0, 0, 0, machine), pinion = add(new THREE.BufferGeometry(), paint.steel, 0, 0, 0, machine), drive = group(0, 0, 0, machine);
  const shaft = rod(0.42, 3.6, paint.steel, 0, 0, 0.2, machine); shaft.rotation.x = Math.PI / 2; const hub = rod(0.95, 1.25, paint.dark, 0, 0, 0, machine); hub.rotation.x = Math.PI / 2;
  for (const z of [-1.35, 1.75]) { box(1.5, 5.4, 0.5, paint.dark, 0, -2.4, z, machine, 0.1); const cap = rod(0.95, 0.56, paint.dark, 0, 0, z, machine); cap.rotation.x = Math.PI / 2; }
  box(13.5, 0.5, 5.6, paint.dark, 2.6, -4.85, 0.1, machine, 0.12);
  const motor = rod(1.15, 2.7, paint.blue, 0, 0, -2.6, drive); motor.rotation.x = Math.PI / 2; for (let i = 0; i < 7; i++) { const fin = rod(1.28, 0.12, paint.blue, 0, 0, -3.6 + i * 0.33, drive); fin.rotation.x = Math.PI / 2; }
  const out = rod(0.3, 2.4, paint.steel, 0, 0, -0.4, drive); out.rotation.x = Math.PI / 2; box(1.7, 4, 2.2, paint.dark, 0, -2.9, -2.6, drive, 0.1);
  let teeth = 0, turn = 0;
  const setPinion = (z) => {
    if (z === teeth) return; teeth = z; pinion.geometry.dispose(); pinion.geometry = gearShape(z, false);
    const reach = (MODULE * (z + GEAR)) / 2, tilt = -0.22; drive.position.set(reach * Math.cos(tilt), reach * Math.sin(tilt), 0); pinion.position.copy(drive.position);
  };
  setPinion(16);

  // --- fluids: tanks, a glass pipe, an exchanger and wind turbines ---
  const plant = group(3.5, 0, -9.5);
  for (const [x, z, r, h, m] of [[-7, -2.6, 1.7, 5.2, paint.white], [-3.2, -3, 1.4, 6.6, paint.white], [7.4, -2.4, 2, 3.8, paint.steel]]) {
    rod(r, h, m, x, h / 2 + 0.3, z, plant); const cap = add(new THREE.SphereGeometry(r, 40, 16, 0, TAU, 0, Math.PI / 2), m, x, h + 0.3, z, plant); cap.scale.y = 0.42; rod(r + 0.15, 0.3, paint.concrete, x, 0.15, z, plant);
    const band = rod(r + 0.02, 0.5, r > 1.8 ? paint.orange : paint.blue, x, h * 0.72, z, plant); band.castShadow = false;
  }
  add(new THREE.SphereGeometry(1.7, 40, 24), paint.white, 2.3, 2.9, -3.6, plant); for (let i = 0; i < 5; i++) rod(0.1, 2.6, paint.steel, 2.3 + 1.35 * Math.cos((i * TAU) / 5), 1.3, -3.6 + 1.35 * Math.sin((i * TAU) / 5), plant);
  const route = new THREE.CurvePath(), way = [[-7, 1.4, -0.9], [-7, 1.4, 1.2], [-4.6, 1.4, 1.2], [-4.6, 3.6, 1.2], [1.2, 3.6, 1.2], [1.2, 1.4, 1.2], [7.4, 1.4, 1.2], [7.4, 1.4, -0.5]].map((p) => V(...p)), R = 0.7;
  let last = way[0];
  for (let i = 1; i < way.length - 1; i++) { const p = way[i], a = p.clone().add(way[i - 1].clone().sub(p).setLength(R)), b = p.clone().add(way[i + 1].clone().sub(p).setLength(R)); route.add(new THREE.LineCurve3(last, a)); route.add(new THREE.QuadraticBezierCurve3(a, p, b)); last = b; }
  route.add(new THREE.LineCurve3(last, way.at(-1)));
  const liquid = add(new THREE.TubeGeometry(route, 260, 0.3, 14), new THREE.MeshStandardMaterial({ color: "#0a84e0", roughness: 0.35, emissive: "#0560b8", emissiveIntensity: 0.4 }), 0, 0, 0, plant); liquid.castShadow = false;
  add(new THREE.TubeGeometry(route, 260, 0.44, 18), paint.glass, 0, 0, 0, plant).renderOrder = 2;
  for (const u of [0.02, 0.2, 0.34, 0.5, 0.66, 0.8, 0.98]) { const p = route.getPointAt(u), ring = add(new THREE.CylinderGeometry(0.62, 0.62, 0.22, 24), paint.orange, p.x, p.y, p.z, plant); ring.quaternion.setFromUnitVectors(V(0, 1, 0), route.getTangentAt(u)); }
  for (const x of [-1.6, 4.2]) rod(0.12, x < 0 ? 3.2 : 1.1, paint.dark, x, x < 0 ? 1.6 : 0.5, 1.2, plant);
  const BUBBLES = small ? 26 : 46, bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }), BUBBLES); bubbles.frustumCulled = false; plant.add(bubbles);
  const track = Array.from({ length: 401 }, (_, i) => route.getPointAt(i / 400)); let travelled = 0;
  const mill = (x, z, h) => {
    const g = group(x, 0, z); rod(0.34, h, paint.white, 0, h / 2, 0, g, 0.17); box(1.5, 0.55, 0.6, paint.white, 0.2, h + 0.1, 0, g, 0.2); g.rotation.y = -Math.PI / 2 + 0.55;
    const rotor = group(1.05, h + 0.1, 0, g); add(new THREE.SphereGeometry(0.28, 20, 12), paint.orange, 0, 0, 0, rotor);
    for (let i = 0; i < 3; i++) { const arm = group(0, 0, 0, rotor); arm.rotation.x = (i * TAU) / 3; const shape = new THREE.Shape(); shape.moveTo(-0.1, 0); shape.lineTo(-0.3, 0.9); shape.lineTo(-0.08, 4.3); shape.lineTo(0.05, 4.3); shape.lineTo(0.14, 0); const blade = add(new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false }), paint.white, 0, 0.1, 0, arm); blade.rotation.y = Math.PI / 2 + 0.25; }
    return rotor;
  };
  const mills = [mill(-8.3, -15.5, 11), mill(12.4, -17, 12.5), mill(1, -17.6, 9)];

  // --- electronics ---
  const pcb = group(21.5, 0.75, 9); pcb.scale.setScalar(0.72); const board = buildBoard(pcb, small);
  for (const [x, z] of [[15.6, 5.7], [27.4, 5.7], [15.6, 12.3], [27.4, 12.3]]) rod(0.22, 0.7, paint.steel, x, 0.35, z);

  // --- robotics: a two-link arm with real inverse kinematics ---
  const A = 3.6, C = 3, robot = group(20.2, 0, -8.6);
  box(3.4, 0.5, 3.4, paint.dark, 0, 0.25, 0, robot, 0.1); rod(1.25, 0.9, paint.dark, 0, 0.9, 0, robot, 1); box(1.5, 1.5, 1.9, paint.blue, 0, 1.8, 0, robot, 0.25);
  const joint = (parent, r, w) => { const j = rod(r, w, paint.dark, 0, 0, 0, parent); j.rotation.x = Math.PI / 2; return j; };
  const shoulder = group(0, 2.3, 0, robot); joint(shoulder, 0.75, 2.1); box(A, 0.95, 1.1, paint.blue, A / 2, 0, 0, shoulder, 0.3);
  const elbow = group(A, 0, 0, shoulder); joint(elbow, 0.62, 1.5); box(C - 0.5, 0.7, 0.8, paint.blue, (C - 0.5) / 2, 0, 0, elbow, 0.24);
  const wrist = group(C, 0, 0, elbow); const hand = group(0, 0, 0, wrist); joint(hand, 0.34, 0.9); box(0.5, 0.35, 1, paint.dark, 0, -0.35, 0, hand, 0.06); for (const z of [-0.38, 0.38]) box(0.2, 0.7, 0.14, paint.steel, 0, -0.8, z, hand);
  box(0.62, 0.62, 0.62, paint.orange, 0, -0.95, 0, hand, 0.06);
  const belt = group(24.6, 0, -8.6); box(2.2, 0.9, 11, paint.dark, 0, 0.45, 0, belt, 0.08); box(1.7, 0.08, 10.9, paint.rubber, 0, 0.93, 0, belt);
  const crates = Array.from({ length: 4 }, () => box(0.95, 0.85, 0.95, paint.yellow, 0, 1.4, 0, belt, 0.06));
  /** Joint angles that put the wrist at (x, y) from the shoulder. The elbow stays up. */
  const reachFor = (x, y) => { const d = Math.min(Math.hypot(x, y), A + C - 0.001), bend = -Math.acos(Math.max(-1, Math.min(1, (d * d - A * A - C * C) / (2 * A * C)))); return [Math.atan2(y, x) - Math.atan2(C * Math.sin(bend), A + C * Math.cos(bend)), bend]; };
  const pose = reachFor(4.2, 1.2);

  // --- camera: hero, civil, mechanical, fluids, electronics, robotics ---
  const wide = [
    { p: [-30, 30, 56], t: [0, 0.5, -1], s: [0.2, 0.04] }, { p: [-25, 9, 29], t: [-12, 1.3, 0.8], s: [0.235, 0] }, { p: [-11, 9.5, 35], t: [2.6, 3.9, 8], s: [0.24, 0] },
    { p: [-6.5, 8, 11.6], t: [3.8, 2.9, -9.6], s: [0.235, 0] }, { p: [18.4, 11.5, 25], t: [24.6, 0.9, 9.4], s: [0.235, 0] }, { p: [15, 6.4, 10.5], t: [22.2, 2.8, -8.4], s: [0.2, 0] },
  ];
  const tall = [
    { p: [-36, 46, 74], t: [0, 0, 0], s: [0, 0.22] }, { p: [-29, 15, 47], t: [-13, 1, 1], s: [0, 0.23] }, { p: [-12, 13, 47], t: [2.2, 3, 8], s: [0, 0.23] },
    { p: [-10, 17, 15], t: [2.4, 2.6, -9.6], s: [0, 0.23] }, { p: [16, 14, 29], t: [22.8, 0.8, 9.4], s: [0, 0.23] }, { p: [14, 9.5, 19], t: [22, 2.6, -8.4], s: [0, 0.23] },
  ];
  const eye = V(0, 0, 0), look = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), state = { progress: 0, shown: 0, px: 0, py: 0 };
  let width = 1, height = 1, lorryAt = 8, frameNumber = 0, shadowEvery = 2;
  const api = {
    panels: wide.length, lorry: 0.5, teeth: 16, flow: 0.5, reach: 0.6, height: 0.35, touched: {},
    resize(w, h) { width = w; height = h; camera.aspect = w / h; renderer.setSize(w, h, false); camera.updateProjectionMatrix(); },
    /** Draw fewer pixels and shadows. Returns false when there is nothing left to save. */
    lighter() {
      const ratio = renderer.getPixelRatio(); if (ratio <= 0.7) return false;
      renderer.setPixelRatio(Math.max(0.7, ratio * 0.78)); shadowEvery = Math.min(6, shadowEvery + 1); api.resize(width, height); return true;
    },
    scrollTo(p) { state.progress = p; }, jump() { state.shown = state.progress; }, pointer(x, y) { state.px = x; state.py = y; },
    led(level) { board.led = level; }, resistor: board.resistor,
    render(time, delta) {
      const ease = (speed) => (still ? 1 : 1 - Math.exp(-delta * speed)), t = still ? 3.1 : time;
      state.shown += (state.progress - state.shown) * ease(4.5);
      // The lorry drives by itself until the visitor moves it.
      const goal = api.touched.lorry || still ? api.lorry : 0.5 - 0.46 * Math.cos(t * 0.45);
      lorryAt += (goal * SPAN - lorryAt) * ease(6); placeLorry(lorryAt);
      jib.rotation.y = still ? 0.6 : 0.7 + Math.sin(t * 0.22) * 0.9; hook.position.x = 5.8 + Math.sin(t * 0.31) * 2; load.position.y = -5.4 + Math.sin(t * 0.4) * 2.2; cable.set(0, V(0, 0, 0), V(0, load.position.y + 0.4, 0), 0.04);
      setPinion(api.teeth); if (!still) turn += delta * 0.9 * (teeth / 16); big.rotation.z = -turn * (16 / GEAR);
      // Mesh the teeth: the pinion turns against the gear, offset so that a tooth meets a gap.
      const line = Math.atan2(drive.position.y, drive.position.x); pinion.rotation.z = line + Math.PI + Math.PI / teeth - (GEAR / teeth) * (big.rotation.z - line);
      if (!still) travelled += delta * (0.02 + api.flow * 0.14);
      for (let i = 0; i < BUBBLES; i++) { const u = ((i / BUBBLES + travelled) % 1) * 400, k = Math.floor(u), q = pa.lerpVectors(track[k], track[Math.min(k + 1, 400)], u - k); dummy.position.set(q.x + Math.sin(i * 9.1) * 0.13, q.y + Math.cos(i * 5.3) * 0.13, q.z + Math.sin(i * 3.7) * 0.13); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0.6 + (i % 3) * 0.35); dummy.updateMatrix(); bubbles.setMatrixAt(i, dummy.matrix); }
      bubbles.instanceMatrix.needsUpdate = true;
      mills.forEach((m, i) => { m.rotation.x = t * (1.1 + i * 0.2) + i; });
      board.update(t, still);
      const wander = api.touched.arm || still ? 0 : 1, x = 2.6 + 3.6 * api.reach + wander * Math.sin(t * 0.7) * 0.9, y = -1 + 5 * api.height + wander * Math.sin(t * 1.1) * 0.7;
      const [s1, e1] = reachFor(x, Math.min(y, Math.sqrt(Math.max(0, (A + C - 0.05) ** 2 - x * x)))); pose[0] += (s1 - pose[0]) * ease(7); pose[1] += (e1 - pose[1]) * ease(7);
      shoulder.rotation.z = pose[0]; elbow.rotation.z = pose[1]; hand.rotation.z = -pose[0] - pose[1];
      crates.forEach((c, i) => { c.position.z = ((t * 0.8 + i * 2.7) % 10.8) - 5.4; });
      const stops = width / height > 1 ? wide : tall, v = Math.max(0, Math.min(state.shown, stops.length - 1.001)), i = Math.floor(v), f = THREE.MathUtils.smootherstep(v - i, 0, 1), from = stops[i], to = stops[i + 1];
      eye.lerpVectors(a.fromArray(from.p), b.fromArray(to.p), f); look.lerpVectors(a.fromArray(from.t), b.fromArray(to.t), f);
      eye.y += Math.sin(f * Math.PI) * 5; // rise between stations
      const arc = eye.distanceTo(look) * 0.03; camera.position.set(eye.x + (state.px * 1.3 + (still ? 0 : Math.sin(t * 0.3) * 0.6)) * arc, eye.y - state.py * arc, eye.z); camera.lookAt(look);
      camera.setViewOffset(width, height, -THREE.MathUtils.lerp(from.s[0], to.s[0], f) * width, THREE.MathUtils.lerp(from.s[1], to.s[1], f) * height, width, height);
      renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = still || frameNumber++ % shadowEvery === 0;
      renderer.render(scene, camera);
    },
  };
  return api;
}
