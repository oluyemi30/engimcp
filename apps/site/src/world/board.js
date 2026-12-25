// The circuit board: its copper, its print and the parts soldered to it.
import * as THREE from "three";
import { Part, TAU, V, drafted, m } from "./kit.js";

export const BOARDS = [{ x0: -30, x1: -17.6, z0: -8, z1: 8 }, { x0: -8.4, x1: 16, z0: -8, z1: 8 }], CHIP = { x: 4.8, z: 1.7, half: 1.75 }, LED = { x: 8.6, z: 6.7 }, R1 = { x: 5.6, z: 6.7 };
const COLORS = { black: "#161616", brown: "#6b3a1e", red: "#c3281f", orange: "#ea7317", yellow: "#efc51c", green: "#2c8a45", blue: "#2458c5", violet: "#7b3fa0", grey: "#85898c", white: "#f7f7f5", gold: "#b98a2f" };
// Capacitor voltage from a real ngspice 42 run: 1 kΩ, 1 µF, 5 V step, 0 to 5 ms in 0.1 ms steps.
const CURVE = [0, .5, .88, 1.3, 1.66, 1.94, 2.26, 2.52, 2.74, 2.96, 3.16, 3.32, 3.5, 3.64, 3.76, 3.88, 4, 4.08, 4.18, 4.26, 4.32, 4.38, 4.44, 4.5, 4.54, 4.6, 4.62, 4.66, 4.7, 4.72, 4.76, 4.78, 4.8, 4.82, 4.84, 4.84, 4.86, 4.88, 4.88, 4.9, 4.9, 4.92, 4.92, 4.94, 4.94, 4.94, 4.96, 4.96, 4.96, 4.96, 4.96];

/** Straight, one 45-degree bend, straight: the way copper leaves a chip. */
function fanout() {
  const list = [], { x, z, half } = CHIP, N = 14;
  for (let i = 0; i < N; i++) {
    const p = (i - (N - 1) / 2) * 0.23, k = p / 1.5, bend = 0.5 + (1 - Math.abs(k)) * 0.75;
    const side = (s, far) => { const d = k * 1.25; list.push([[x + s * half, z + p], [x + s * (half + bend), z + p], [x + s * (half + bend + Math.abs(d)), z + p + d], [x + s * (far - (i % 3) * 0.3), z + p + d]]); };
    side(1, 5.6); if (Math.abs(k) < 0.8) side(-1, 3.3);
    const end = (s, far) => { const d = k * (s > 0 ? 1.6 : 0.55), turn = s > 0 ? bend : 0.3 + (1 - Math.abs(k)) * 0.3; list.push([[x + p, z + s * half], [x + p, z + s * (half + turn)], [x + p + d, z + s * (half + turn + Math.abs(d))], [x + p + d, z + s * (far - (i % 3) * 0.26)]]); };
    end(1, 4.3); end(-1, 3.1);
  }
  return list;
}
/** Parallel tracks that turn together. */
function bus(points, n, gap = 0.2) {
  return Array.from({ length: n }, (_, i) => { const off = (i - (n - 1) / 2) * gap; return points.map(([x, z], k) => {
    const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, a = k ? dir(points[k - 1], points[k]) : dir(points[0], points[1]), b = k < points.length - 1 ? dir(points[k], points[k + 1]) : a;
    const nx = -(a[1] + b[1]), nz = a[0] + b[0], l = Math.hypot(nx, nz), miter = 1 / Math.max(0.5, (nx * -a[1] + nz * a[0]) / l); return [x + (nx / l) * off * miter, z + (nz / l) * off * miter]; }); });
}
export const tracks = [...fanout(),
  ...bus([[-7.6, -6.4], [-3.4, -6.4], [-1.9, -4.9], [-1.9, -2.6], [-1.3, -2]], 6), ...bus([[-7.7, -3.4], [-5.2, -3.4], [-4, -2.2], [-2.6, -2.2]], 5), ...bus([[-6, 7.3], [0.6, 7.3], [1.8, 6.1], [3.2, 6.1]], 4), ...bus([[3, -7.3], [13.2, -7.3], [15.2, -5.3], [15.2, 1]], 7, 0.18), ...bus([[10.6, 1.2], [13.6, 1.2], [15, 2.6], [15, 7]], 5),
  ...bus([[-29.4, -6.6], [-24, -6.6], [-21.8, -4.4], [-18.2, -4.4]], 8), ...bus([[-29.3, -3.6], [-26.6, -3.6], [-25.4, -2.4], [-22, -2.4]], 5), ...bus([[-29.4, 7.3], [-20.6, 7.3], [-19, 5.7], [-18.1, 5.7]], 4)];

function paintBoard(b, road, size, max) {
  const s = size / (b.x1 - b.x0), wide = size, tall = Math.round((b.z1 - b.z0) * s), pens = [0, 1].map(() => { const c = document.createElement("canvas"); c.width = wide; c.height = tall; return c.getContext("2d"); }), [g, d] = pens;
  // First picture: colour. Second picture: red is the drawing, green is roughness, blue is metal.
  const ink = (color, line, rough, metal) => { g.fillStyle = g.strokeStyle = color; d.fillStyle = d.strokeStyle = `rgb(${line * 255} ${rough * 255} ${metal * 255})`; }, both = (f) => pens.forEach((c) => { c.save(); c.scale(s, s); c.translate(-b.x0, -b.z0); c.lineJoin = c.lineCap = "round"; f(c); c.restore(); });
  const line = (points, w) => both((c) => { c.lineWidth = w; c.beginPath(); points.forEach(([x, z]) => c.lineTo(x, z)); c.stroke(); }), dot = (x, z, r) => both((c) => { c.beginPath(); c.arc(x, z, r, 0, 7); c.fill(); }), ring = (x, z, r, w) => both((c) => { c.lineWidth = w; c.beginPath(); c.arc(x, z, r, 0, 7); c.stroke(); }), rect = (x, z, w, h) => both((c) => c.fillRect(x - w / 2, z - h / 2, w, h)), frame = (x, z, w, h, t = 0.035) => both((c) => { c.lineWidth = t; c.strokeRect(x - w / 2, z - h / 2, w, h); }), text = (t, x, z, h, align = "left") => both((c) => { c.font = `600 ${h}px "Barlow Semi Condensed", sans-serif`; c.textAlign = align; c.fillText(t, x, z); });
  const MASK = ["#04331d", 0, 0.34, 0], POUR = ["#075030", 0, 0.3, 0], TRACK = ["#117a47", 0, 0.24, 0], THIN = ["#15854f", 1, 0.24, 0], GOLD = ["#e6b75f", 0, 0.28, 1], SILK = ["#f1f5f0", 1, 0.6, 0], HOLE = ["#0b0d0c", 1, 0.9, 0];
  ink(...MASK); both((c) => c.fillRect(b.x0, b.z0, 60, 60));
  ink(...POUR); both((c) => { c.fillRect(b.x0 + 0.25, b.z0 + 0.25, b.x1 - b.x0 - 0.5, b.z1 - b.z0 - 0.5); }); // the ground copper below the green
  const here = tracks.filter((t) => t[0][0] > b.x0 - 0.1 && t[0][0] < b.x1), smooth = (w) => both((c) => { c.lineWidth = w; c.beginPath(); road.forEach(([x, z]) => c.lineTo(x, z)); c.closePath(); c.stroke(); });
  ink(...MASK); here.forEach((t) => line(t, 0.2)); ink(...TRACK); here.forEach((t) => line(t, 0.095)); ink(...THIN); here.forEach((t) => line(t, 0.02));
  for (let x = Math.ceil(b.x0) + 0.5, i = 0; x < b.x1; x += 0.94) for (let z = b.z0 + 0.7; z < b.z1; z += 0.94, i++) { // vias that tie the ground together
    const vx = x + Math.sin(i * 12.9) * 0.2, vz = z + Math.cos(i * 7.7) * 0.2; if (here.some((t) => t.some(([a, c], k) => k && near(vx, vz, t[k - 1], [a, c]) < 0.2)) || road.some(([a, c]) => Math.hypot(a - vx, c - vz) < 1.2)) continue;
    ink("#16794a", 0, 0.3, 0); dot(vx, vz, 0.075); ink("#07331f", 0, 0.8, 0); dot(vx, vz, 0.034); }
  here.forEach((t) => { for (const [x, z] of [t[0], t.at(-1)]) { ink(...MASK); dot(x, z, 0.15); ink(...GOLD); dot(x, z, 0.105); ink(...HOLE); dot(x, z, 0.045); ink("#e6b75f", 1, 0.28, 1); ring(x, z, 0.1, 0.012); } });
  ink("#f1f5f0", 1, 0.6, 0); smooth(2.02); ink("#1b211e", 0, 0.86, 0); smooth(1.94); // the road is black solder mask, its lines are white print
  ink(...SILK); both((c) => { c.lineWidth = 0.05; c.setLineDash([0.42, 0.5]); c.lineCap = "butt"; c.beginPath(); road.forEach(([x, z]) => c.lineTo(x, z)); c.closePath(); c.stroke(); });
  for (const x of [b.x0 + 0.75, b.x1 - 0.75]) for (const z of [b.z0 + 0.75, b.z1 - 0.75]) { ink(...MASK); dot(x, z, 0.62); ink(...GOLD); dot(x, z, 0.5); ink("#e6b75f", 1, 0.28, 1); ring(x, z, 0.5, 0.02); }
  if (b.x0 > -10) {
    const { x, z, half } = CHIP; ink("#075030", 0, 0.3, 0); rect(x, z, 3.7, 3.7); ink(...GOLD); rect(x, z, 1.9, 1.9); ink("#0a5a34", 0, 0.4, 0); for (let i = -4; i < 5; i++) for (let k = -4; k < 5; k++) dot(x + i * 0.2, z + k * 0.2, 0.03);
    for (let i = 0; i < 14; i++) { const p = (i - 6.5) * 0.23; for (const s2 of [-1, 1]) { ink(...GOLD); rect(x + s2 * half, z + p, 0.42, 0.13); rect(x + p, z + s2 * half, 0.13, 0.42); ink("#e6b75f", 1, 0.28, 1); frame(x + s2 * half, z + p, 0.42, 0.13, 0.014); frame(x + p, z + s2 * half, 0.13, 0.42, 0.014); } }
    ink(...SILK); frame(x, z, 4.15, 4.15); dot(x - 2.25, z - 2.25, 0.08); text("U1", x + 1.65, z - 2.2, 0.36); text("EngiMCP", -7.4, -7.05, 0.62); text("R1", R1.x - 0.2, 7.65, 0.32, "center"); text("D1", LED.x, 7.65, 0.32, "center"); text("L1", -6.6, 7.65, 0.32); text("M1", 13.9, -1.1, 0.36); text("RB1", 10.4, 4.6, 0.36, "center"); text("DS1", 1.05, 4.9, 0.3); frame(R1.x, R1.z, 2.7, 0.85); ring(LED.x, LED.z, 0.62, 0.035); frame(9.2, -3.5, 11.1, 4.6);
  } else { ink(...SILK); text("rev 0.3", -24.4, 7.1, 0.5); text("PS1", -28.6, -1, 0.36); text("U2", -20.6, -7.1, 0.34); }
  const [map, data] = pens.map((c) => { const t = new THREE.CanvasTexture(c.canvas); t.anisotropy = max; return t; }); map.colorSpace = THREE.SRGBColorSpace; return { map, data };
}
/** Lets the page answer clicks and scrolling between two pieces of work. */
export const rest = () => new Promise((done) => setTimeout(done));
const near = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
const picture = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.pen = g; return t; };
const label = (parent, texture, w, h, x, y, z, turn = 0, extra = {}) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), drafted(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.5, ...extra }))); q.rotation.set(-Math.PI / 2, 0, turn); q.position.set(x, y, z); q.receiveShadow = true; parent.add(q); return q; };

export function chip(parent) {
  const p = new Part(parent), h = CHIP.half - 0.18; p.box(h * 2, 0.36, h * 2, m.resin, [0, 0.26, 0], 0, 0.04);
  for (let i = 0; i < 14; i++) { const q = (i - 6.5) * 0.23; for (const s of [-1, 1]) p.box(0.16, 0.05, 0.1, m.steel, [s * (h + 0.05), 0.2, q]).box(0.05, 0.18, 0.1, m.steel, [s * (h + 0.13), 0.12, q]).box(0.2, 0.05, 0.1, m.steel, [s * (h + 0.22), 0.04, q]).box(0.1, 0.05, 0.16, m.steel, [q, 0.2, s * (h + 0.05)]).box(0.1, 0.18, 0.05, m.steel, [q, 0.12, s * (h + 0.13)]).box(0.1, 0.05, 0.2, m.steel, [q, 0.04, s * (h + 0.22)]); }
  const g = p.done(); label(g, picture(512, 512, (c) => { // laser marks on moulded resin
    c.fillStyle = "#17191b"; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 9000; i++) { c.fillStyle = `rgb(${i % 2 ? "255 255 255" : "0 0 0"} / .035)`; c.fillRect((i * 197.3) % 512, (i * 71.9 + (i % 97) * 31) % 512, 2, 2); }
    c.strokeStyle = "#c9ced0"; c.lineWidth = 15; c.lineJoin = "round"; c.beginPath(); c.moveTo(208, 150); c.lineTo(160, 122); c.lineTo(112, 150); c.lineTo(112, 206); c.lineTo(160, 234); c.lineTo(208, 206); c.moveTo(150, 178); c.lineTo(226, 178); c.stroke();
    c.fillStyle = "#c9ced0"; c.font = '600 104px "Barlow Semi Condensed"'; c.fillText("EngiMCP", 66, 356); c.fillStyle = "#8f9698"; c.font = "500 40px Barlow"; c.fillText("Open source  v0.3", 70, 414); c.fillStyle = "#0c0d0e"; c.beginPath(); c.arc(62, 62, 17, 0, 7); c.fill();
  }), h * 2 - 0.1, h * 2 - 0.1, 0, 0.445, 0); return g;
}

export async function buildBoards(scene, road, small, max) {
  const under = new Part(scene); // laminate, solder feet and brass standoffs
  const edge = drafted(new THREE.MeshStandardMaterial({ color: "#5d7d3f", roughness: 0.7 }), "plastic");
  for (const b of BOARDS) {
    const w = b.x1 - b.x0, d = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2; under.add(new THREE.BoxGeometry(w, 0.3, d), edge, [cx, -0.16, 0]).box(w - 0.02, 0.05, d - 0.02, m.copper, [cx, -0.13, 0]);
    const { map, data } = paintBoard(b, road, w > 20 ? (small ? 2048 : 4096) : small ? 1024 : 2048, max), face = new THREE.Mesh(new THREE.PlaneGeometry(w, d), drafted(new THREE.MeshStandardMaterial({ map, roughnessMap: data, metalnessMap: data, roughness: 1, metalness: 1, bumpMap: data, bumpScale: 0.6 }), "", true)); face.rotation.x = -Math.PI / 2; face.position.set(cx, 0, 0); face.receiveShadow = true; scene.add(face); await rest();
    for (const x of [b.x0 + 0.75, b.x1 - 0.75]) for (const z of [b.z0 + 0.75, b.z1 - 0.75]) under.rod(0.32, 1.7, m.gold, [x, -1.15, z], 0, 0.32, 6).lathe([[0, 0.2], [0.16, 0.2], [0.33, 0.1], [0.36, 0]].reverse(), m.steel, [x, 0.01, z], 0, 24).box(0.34, 0.03, 0.06, m.dark, [x, 0.21, z]);
  }
  under.done(); await rest();

  const p = new Part(scene), soic = (x, z, turn = 0) => { const at = (a, b) => (turn ? [x + b, z + a] : [x + a, z + b]); p.box(turn ? 0.85 : 1.25, 0.26, turn ? 1.25 : 0.85, m.resin, [x, 0.2, z], 0, 0.03); for (const a of [-0.45, -0.15, 0.15, 0.45]) for (const s of [-1, 1]) { const [u, v] = at(a, s * 0.52), [u2, v2] = at(a, s * 0.62); p.box(turn ? 0.18 : 0.1, 0.16, turn ? 0.1 : 0.18, m.steel, [u, 0.1, v]).box(turn ? 0.18 : 0.1, 0.04, turn ? 0.1 : 0.18, m.steel, [u2, 0.02, v2]); } };
  for (const [x, z, t] of [[9.6, -0.2], [9.9, 3.2, 1], [1.4, -1.3, 1], [-6.4, -4.9], [-20, -6.4], [-26.2, -5.1, 1], [-23.4, -4.2]]) soic(x, z, t);
  // Small chip parts: two solder ends and a dark or tan body
  for (const [x, z, n, turn, tan] of [[8.2, 4.4, 5, 0, 0], [7.9, 5, 5, 0, 1], [1.7, -2.6, 4, 0, 0], [-5.4, -0.9, 6, 0, 1], [-7.4, 0.2, 3, 1, 0], [2, 5.1, 3, 1, 1], [13.8, 2, 3, 1, 0], [-28.9, 5.6, 4, 1, 0], [-21.5, -6.2, 4, 0, 1], [-19.3, -2.9, 3, 0, 0]]) for (let i = 0; i < n; i++) { const u = turn ? x : x + i * 0.52, v = turn ? z + i * 0.52 : z, a = turn ? [0.36, 0.17, 0.2] : [0.2, 0.17, 0.36]; p.box(...a, m.steel, [u, 0.1, v]).box(turn ? 0.22 : 0.205, 0.18, turn ? 0.205 : 0.22, tan ? m.ceramic : m.resin, [u, 0.1, v]); }
  const can = (x, z, r, h) => { p.lathe([[0, 0.02], [r * 0.96, 0.02], [r, 0.08], [r, 0.2], [r * 0.93, 0.27], [r, 0.34], [r, h - 0.08], [r * 0.94, h]], m.resin, [x, 0, z], 0, 36).lathe([[r * 0.94, h - 0.005], [r * 0.86, h - 0.02], [0, h - 0.03]], m.steel, [x, 0, z], 0, 36); for (const a of [0, Math.PI / 2]) p.box(r * 1.5, 0.012, 0.03, m.dark, [x, h - 0.02, z], [0, a + 0.4, 0]); const stripe = new THREE.CylinderGeometry(r + 0.004, r + 0.004, h - 0.5, 10, 1, true, -0.35 + 0.9, 0.7); p.add(stripe, m.white, [x, h / 2 + 0.12, z]); };
  for (const [x, z, r, h] of [[-6.9, -1.7, 0.52, 1.5], [-28.3, -5.2, 0.8, 2.3], [-26.9, 6.6, 0.6, 1.6], [14.8, 6.2, 0.5, 1.4]]) can(x, z, r, h);
  // Coil on a ferrite ring
  const coil = V(-6.1, 0.42, 6.3); p.add(new THREE.TorusGeometry(0.72, 0.25, 12, 40), m.iron, coil.toArray(), [Math.PI / 2, 0, 0], { sharp: 60 });
  for (let i = 0; i < 26; i++) { const a = (i / 29) * TAU, o = new THREE.Object3D(); o.position.set(coil.x + Math.cos(a) * 0.72, coil.y, coil.z + Math.sin(a) * 0.72); o.rotation.set(0, -a, 0); o.updateMatrix(); p.add(new THREE.TorusGeometry(0.3, 0.05, 6, 16), m.copper, 0, 0, { matrix: o.matrix, lines: i % 4 === 0, sharp: 50 }); }
  // Pin header, crystal, USB-C socket, screw terminals and a finned regulator
  p.box(4.9, 0.32, 0.5, m.resin, [-4.4, 0.16, -5.5]); for (let i = 0; i < 14; i++) p.box(0.11, 1.05, 0.11, m.gold, [-6.68 + i * 0.35, 0.52, -5.5]);
  p.box(1.15, 0.34, 0.5, m.steel, [1.5, 0.19, 3.9], 0, 0.15).box(1.5, 0.46, 1.25, m.steel, [15.5, 0.24, 4.6], 0, 0.18).box(0.05, 0.2, 0.85, m.dark, [16.27, 0.25, 4.6]);
  for (let i = 0; i < 4; i++) p.slab([[-0.5, 0], [0.5, 0], [0.5, 0.75], [0.25, 1.1], [-0.35, 1.1], [-0.5, 0.75]], 0.6, m.green, [-29.2, 0.02, 0.1 + i * 0.68], 0, 0.02).rod(0.18, 0.04, m.steel, [-29.24, 1.13, 0.1 + i * 0.68], 0, 0.18, 20).box(0.3, 0.02, 0.05, m.dark, [-29.24, 1.155, 0.1 + i * 0.68], [0, 0.5, 0]).box(0.04, 0.4, 0.4, m.dark, [-29.73, 0.36, 0.1 + i * 0.68]);
  p.box(2.3, 0.22, 1.7, m.dark, [-20, 0.13, -1.1]); for (let i = 0; i < 9; i++) p.box(0.09, 1, 1.7, m.dark, [-21.05 + i * 0.262, 0.66, -1.1]);
  // Resistor with bands that follow the calculation
  const barrel = [[0, -0.72], [0.17, -0.71], [0.26, -0.6], [0.27, -0.42], [0.215, -0.3], [0.215, 0.3], [0.27, 0.42], [0.26, 0.6], [0.17, 0.71], [0, 0.72]]; p.lathe(barrel, m.ceramic, [R1.x, 0.46, R1.z], [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) p.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.68, 0.46], [1, 0.46], [1.14, 0.36], [1.16, -0.05]].map(([x, y]) => V(R1.x + s * x, y, R1.z)), false, "catmullrom", 0.2), 20, 0.035, 8), m.steel, [0, 0, 0], 0, { sharp: 80 });
  p.done();
  const bands = [[-0.5, 0.272], [-0.17, 0.219], [0.05, 0.219], [0.5, 0.272]].map(([x, r]) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.12, 32, 1, true), drafted(new THREE.MeshStandardMaterial({ roughness: 0.45 }))); q.rotation.z = Math.PI / 2; q.position.set(R1.x + x, 0.46, R1.z); scene.add(q); return q.material; });
  ["green", "brown", "brown", "gold"].forEach((c, i) => bands[i].color.set(COLORS[c]));

  const halo = picture(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgb(255 255 255 / 1)"); r.addColorStop(0.3, "rgb(255 255 255 / .4)"); r.addColorStop(1, "rgb(255 255 255 / 0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  const led = (x, z, color, k) => {
    const shell = drafted(new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.62), roughness: 0.08, transparent: true, opacity: 0.84, emissive: color, emissiveIntensity: 0, envMapIntensity: 0.45, toneMapped: false })), q = new Part(scene, x, 0, z);
    q.lathe([[0, 0.98], [0.13, 0.95], [0.26, 0.85], [0.33, 0.68], [0.34, 0.14], [0.4, 0.13], [0.4, 0.02], [0, 0.02]].map(([a, b]) => [a * k, b * k]).reverse(), shell, [0, 0, 0], 0, 32).box(0.1 * k, 0.42 * k, 0.05 * k, m.steel, [-0.08 * k, 0.3 * k, 0]).box(0.16 * k, 0.3 * k, 0.05 * k, m.steel, [0.09 * k, 0.24 * k, 0]); q.done({ cast: false });
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(5 * k, 5 * k), new THREE.MeshBasicMaterial({ map: halo, color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); spill.rotation.x = -Math.PI / 2; spill.position.set(x, 0.015, z); const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); aura.position.set(x, 0.6 * k, z); aura.scale.setScalar(2.6 * k); scene.add(spill, aura);
    return (n) => { shell.emissiveIntensity = n * 0.85; spill.material.opacity = n * 0.5; aura.material.opacity = n * 0.42; };
  };
  const main = led(LED.x, LED.z, "#ff2a18", 1.05), row = [["#17b04a", 0], ["#17b04a", 1], ["#ffab1a", 2]].map(([c, i]) => [led(-18.9 - i * 0.75, 6.6, c, 0.45), -18.9 - i * 0.75, 6.6]).concat(["#2f6bff", "#17b04a"].map((c, i) => [led(11 + i * 0.8, 7.2, c, 0.45), 11 + i * 0.8, 7.2]));

  // A small display that plays the simulated curve
  const X = (i) => 46 + (i / 50) * 420, Y = (v) => 262 - v * 42, play = picture(512, 320, () => {}), show = label(scene, play, 2.5, 1.56, 13.2, 0.42, -0.15, 0, { emissive: "#fff", emissiveMap: play, emissiveIntensity: 0.9, color: "#000", roughness: 0.12 }); let drawn = -1;
  const frame = new Part(scene, 13.2, 0, -0.15); frame.box(2.9, 0.3, 2.1, m.glass, [0, 0.25, 0], 0, 0.04); for (const a of [-1.3, 1.3]) for (const b of [-0.9, 0.9]) frame.rod(0.08, 0.04, m.gold, [a, 0.41, b], 0, 0.08, 16); frame.done(); show.renderOrder = 1;
  const plot = (n) => { if (n === drawn) return; drawn = n; const g = play.pen; g.fillStyle = "#06131f"; g.fillRect(0, 0, 512, 320); g.strokeStyle = "#1d3a52"; g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i <= 10; i++) { g.moveTo(X(i * 5), Y(5)); g.lineTo(X(i * 5), Y(0)); } for (let v = 0; v <= 5; v++) { g.moveTo(X(0), Y(v)); g.lineTo(X(50), Y(v)); } g.stroke(); g.strokeStyle = "#7fd0ff"; g.lineWidth = 6; g.lineJoin = "round"; g.beginPath(); CURVE.slice(0, n + 1).forEach((v, i) => g.lineTo(X(i), Y(v))); g.stroke(); g.fillStyle = "#d8efff"; g.font = "500 25px Barlow"; g.fillText("ngspice  v(out)", 46, 34); g.textAlign = "right"; g.fillText(`${CURVE[n].toFixed(2)} V`, 466, 34); g.textAlign = "left"; g.fillText("0", 42, 296); g.fillText("5 ms", 418, 296); play.needsUpdate = true; };
  plot(50);

  // Current on its way through the copper
  const count = small ? 34 : 70, spark = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.016, 0.05), new THREE.MeshBasicMaterial({ color: "#ffe9a0", toneMapped: false }), count), o = new THREE.Object3D(); spark.frustumCulled = false; scene.add(spark);
  const runs = Array.from({ length: count }, (_, i) => { const t = tracks[(i * 13) % tracks.length], parts = t.slice(1).map(([x, z], k) => Math.hypot(x - t[k][0], z - t[k][1])); return { t, parts, total: parts.reduce((a, b) => a + b), from: (i * 0.618) % 1, speed: 1.6 + ((i * 0.37) % 1) * 1.8, back: i % 2 }; });
  return { main, tick(time, still, isBuilt) {
    row.forEach(([set, x, z], i) => set(!isBuilt(x, z) ? 0 : still ? 0.6 : Math.sin(time * (2 + i * 0.7) + i * 1.9) > 0 ? 0.9 : 0.08)); plot(still ? 50 : Math.min(50, Math.floor(((time % 5) / 3.6) * 50)));
    runs.forEach((r, i) => { let q = ((time * r.speed) / r.total + r.from) % 1; if (r.back) q = 1 - q; let d = q * r.total, k = 0; while (k < r.parts.length - 1 && d > r.parts[k]) d -= r.parts[k++]; const [a, b] = [r.t[k], r.t[k + 1]], f = Math.min(1, d / r.parts[k]); o.position.set(a[0] + (b[0] - a[0]) * f, 0.02, a[1] + (b[1] - a[1]) * f); o.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]); o.scale.setScalar(isBuilt(o.position.x, o.position.z) ? 1 : 0); o.updateMatrix(); spark.setMatrixAt(i, o.matrix); }); spark.instanceMatrix.needsUpdate = true;
  } };
}
