// The circuit board behind the page. Everything is built here from simple shapes; there are no model files.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const W = 18, H = 11, TOP = 0.16;
const BANDS = ["#111111", "#7a4322", "#d02c2c", "#f08020", "#f4d03a", "#2e9e4f", "#2f63d8", "#8a4bc9", "#8b8f92", "#f5f5f5"];
// Copper is live current, green is a simulated result, pale blue is a drawing.
export const LED = { maths: "#8fbcff", electronics: "#ff9a4d", simulation: "#5dffb0", next: "#8fa3e8" };
// Capacitor voltage from a real ngspice 42 run: 1 kΩ, 1 µF, 5 V step, 0 to 5 ms in 0.1 ms steps.
const CURVE = [0, .5, .88, 1.3, 1.66, 1.94, 2.26, 2.52, 2.74, 2.96, 3.16, 3.32, 3.5, 3.64, 3.76, 3.88, 4, 4.08, 4.18, 4.26, 4.32, 4.38, 4.44, 4.5, 4.54, 4.6, 4.62, 4.66, 4.7, 4.72, 4.76, 4.78, 4.8, 4.82, 4.84, 4.84, 4.86, 4.88, 4.88, 4.9, 4.9, 4.92, 4.92, 4.94, 4.94, 4.94, 4.96, 4.96, 4.96, 4.96, 4.96];

/** Fan traces out of the chip: straight, one 45-degree bend, straight. */
function routes() {
  const list = [];
  for (let i = 0; i < 12; i++) {
    const p = -1.32 + i * 0.24, k = p / 1.32;
    for (const s of [-1, 1]) {
      const spread = k * 2.6 + (i % 3) * 0.12 * s, out = 1.9 + Math.abs(k) * 0.5;
      list.push([[s * 1.55, p], [s * out, p], [s * (out + Math.abs(spread)), p + spread], [s * (8.2 - (i % 4) * 0.35), p + spread]]);
      const wide = k * 3.4, down = 1.9 + (1 - Math.abs(k)) * 0.6;
      list.push([[p, s * 1.55], [p, s * down], [p + wide * 0.5, s * (down + Math.abs(wide) * 0.5)], [p + wide * 0.5, s * (4.9 - (i % 3) * 0.3)]]);
    }
  }
  return list;
}

function boardTexture(traces, size) {
  const c = document.createElement("canvas"), s = size / W;
  c.width = size; c.height = Math.round(H * s);
  const g = c.getContext("2d"), X = (x) => (x + W / 2) * s, Y = (z) => (z + H / 2) * s;
  g.fillStyle = "#0c1f74"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#11288a";
  for (let x = -W / 2; x < W / 2; x += 0.34) for (let z = -H / 2; z < H / 2; z += 0.34) g.fillRect(X(x), Y(z), s * 0.2, s * 0.2);
  g.lineJoin = "round"; g.lineCap = "round";
  for (const [width, color] of [[0.17, "#0c1f74"], [0.08, "#e58a48"]]) {
    g.lineWidth = width * s; g.strokeStyle = color;
    for (const t of traces) { g.beginPath(); t.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)))); g.stroke(); }
  }
  for (const t of traces) {
    const [x, z] = t.at(-1);
    g.fillStyle = "#ffc48f"; g.beginPath(); g.arc(X(x), Y(z), s * 0.12, 0, 7); g.fill();
    g.fillStyle = "#081242"; g.beginPath(); g.arc(X(x), Y(z), s * 0.055, 0, 7); g.fill();
  }
  g.fillStyle = "#eef3ff"; g.strokeStyle = "#eef3ff"; g.lineWidth = s * 0.03;
  const text = (t, x, z, h) => { g.font = `700 expanded ${h * s * 0.82}px Archivo`; g.fillText(t, X(x), Y(z)); };
  text("EngiMCP", -8.5, 5.0, 0.62); text("rev 0.1", -5.3, 5.0, 0.36);
  text("R1", 4.05, 2.35, 0.34); text("D1", 7.25, 2.35, 0.34); text("C1", -6.9, -1.75, 0.34); text("C2", -5.15, -1.75, 0.34); text("L1", -6.9, 3.55, 0.34);
  g.strokeRect(X(-1.95), Y(-1.95), s * 3.9, s * 3.9);
  for (const [x, z] of [[-8.45, -4.95], [8.45, -4.95], [8.45, 4.95]]) {
    g.fillStyle = "#ffc48f"; g.beginPath(); g.arc(X(x), Y(z), s * 0.3, 0, 7); g.fill();
    g.fillStyle = "#081242"; g.beginPath(); g.arc(X(x), Y(z), s * 0.17, 0, 7); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}

function labelTexture(draw, w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { texture: t, context: g };
}

export function createScene(canvas, { small, still }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  renderer.localClippingEnabled = true; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.42;
  const key = new THREE.DirectionalLight("#fff1d6", 3.2);
  key.position.set(-6, 11, -5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 1, far: 30 });
  const rim = new THREE.DirectionalLight("#7fa8ff", 1.3); rim.position.set(9, 4, -9);
  scene.add(key, rim);

  const mat = (color, roughness = 0.5, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const gold = mat("#f7a868", 0.28, 1), steel = mat("#d9dde0", 0.22, 1), black = mat("#0e1330", 0.45);
  const parts = [];
  const add = (geometry, material, x, y, z, parent = scene) => {
    const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); parts.push(m); return m;
  };
  const instances = (geometry, material, places) => {
    const mesh = new THREE.InstancedMesh(geometry, material, places.length), o = new THREE.Object3D();
    places.forEach(([x, y, z, ry = 0], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
    mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); parts.push(mesh); return mesh;
  };

  // Board
  const traces = routes();
  add(new RoundedBoxGeometry(W, TOP * 2, H, 3, 0.12), mat("#0a1a62", 0.5), 0, 0, 0);
  const face = add(new THREE.PlaneGeometry(W - 0.12, H - 0.12), new THREE.MeshStandardMaterial({ map: boardTexture(traces, small ? 2048 : 4096), roughness: 0.62, metalness: 0 }), 0, TOP + 0.002, 0);
  face.rotation.x = -Math.PI / 2; face.castShadow = false;

  // Main chip
  add(new RoundedBoxGeometry(2.9, 0.42, 2.9, 3, 0.05), black, 0, TOP + 0.27, 0);
  const label = labelTexture((g, w, h) => {
    g.fillStyle = "#0e1330"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#ff9a4d"; g.lineWidth = 9; g.lineJoin = "round";
    g.beginPath(); g.moveTo(140, 180); g.lineTo(215, 180); g.moveTo(215, 115); g.lineTo(215, 245); g.lineTo(325, 180); g.closePath(); g.moveTo(325, 115); g.lineTo(325, 245); g.moveTo(325, 180); g.lineTo(400, 180); g.stroke();
    g.fillStyle = "#f4f7ff"; g.font = '700 expanded 82px Archivo'; g.fillText("EngiMCP", 72, 372);
    g.fillStyle = "#a9b6de"; g.font = '500 34px Archivo'; g.fillText("Open source  v0.1", 76, 432);
  }, 512, 512);
  const cap = add(new THREE.PlaneGeometry(2.7, 2.7), new THREE.MeshStandardMaterial({ map: label.texture, roughness: 0.5 }), 0, TOP + 0.482, 0);
  cap.rotation.x = -Math.PI / 2; cap.castShadow = false;
  const pins = [];
  for (let i = 0; i < 12; i++) { const p = -1.32 + i * 0.24; pins.push([1.55, TOP + 0.08, p], [-1.55, TOP + 0.08, p], [p, TOP + 0.08, 1.55, Math.PI / 2], [p, TOP + 0.08, -1.55, Math.PI / 2]); }
  instances(new THREE.BoxGeometry(0.34, 0.1, 0.12), gold, pins);

  // Small parts
  const chips = [[3.4, -2.6], [-3.6, 2.9], [3.7, -4.3], [-3.3, -3.6]];
  for (const [x, z] of chips) {
    add(new RoundedBoxGeometry(1.15, 0.24, 0.8, 2, 0.03), black, x, TOP + 0.16, z);
    instances(new THREE.BoxGeometry(0.1, 0.07, 1.12), steel, [-0.4, -0.14, 0.14, 0.4].map((d) => [x + d, TOP + 0.05, z]));
  }
  const smd = [];
  for (let i = 0; i < 26; i++) smd.push([-8 + ((i * 3.77) % 16), TOP + 0.07, i % 2 ? -3.2 - ((i * 0.61) % 1.7) : 3.5 + ((i * 0.37) % 1.4), i % 3 ? 0 : Math.PI / 2]);
  const clear = smd.filter(([x, , z]) => Math.abs(x) > 1.4 && !chips.some(([a, b]) => Math.hypot(a - x, b - z) < 1.1) && !(x < -4.4 && z > 2) && !(x > 4.4 && z > 2.2) && !(x > 4.6 && z < 0));
  instances(new THREE.BoxGeometry(0.34, 0.13, 0.18), steel, clear);
  instances(new THREE.BoxGeometry(0.2, 0.15, 0.19), mat("#2a2420", 0.6), clear.map(([x, y, z, r]) => [x, y + 0.005, z, r]));

  // Electrolytic capacitors
  for (const [x, z, r, h, color] of [[-6.5, -0.7, 0.62, 1.7, "#eef2fb"], [-4.8, -0.75, 0.5, 1.35, "#ff8a3c"], [-6.55, -3.55, 0.46, 1.15, "#eef2fb"]]) {
    add(new THREE.CylinderGeometry(r, r, h, 40), mat(color, 0.32), x, TOP + h / 2, z);
    add(new THREE.CylinderGeometry(r * 0.88, r * 0.95, 0.06, 40), steel, x, TOP + h + 0.02, z);
    add(new THREE.BoxGeometry(0.03, h * 0.9, r * 0.6), mat("#0a1647", 0.5), x + r - 0.005, TOP + h / 2, z);
  }
  // Coil
  const coil = new THREE.Group(); coil.position.set(-6, TOP + 0.36, 2.6); coil.rotation.x = Math.PI / 2; scene.add(coil);
  add(new THREE.TorusGeometry(0.72, 0.27, 16, 48), mat("#2b2f31", 0.7), 0, 0, 0, coil);
  const copper = mat("#d9743a", 0.25, 1), turn = new THREE.TorusGeometry(0.31, 0.05, 8, 24);
  for (let i = 0; i < 26; i++) { const a = (i / 30) * Math.PI * 2, m = add(turn, copper, Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0, coil); m.rotation.order = "ZXY"; m.rotation.set(Math.PI / 2, 0, a); }
  // Header pins and crystal
  add(new THREE.BoxGeometry(4.6, 0.3, 0.46), black, -0.2, TOP + 0.15, -4.95);
  instances(new THREE.BoxGeometry(0.11, 1.0, 0.11), gold, Array.from({ length: 14 }, (_, i) => [-2.35 + i * 0.33, TOP + 0.5, -4.95]));
  add(new RoundedBoxGeometry(1.15, 0.36, 0.5, 4, 0.17), steel, -2.9, TOP + 0.18, 0.1);

  // Resistor with live colour bands
  const R = { x: 5, z: 3.1, y: 0.62 }, lead = steel;
  const profile = [[0, -0.75], [0.2, -0.74], [0.27, -0.62], [0.27, -0.44], [0.22, -0.32], [0.22, 0.32], [0.27, 0.44], [0.27, 0.62], [0.2, 0.74], [0, 0.75]].map(([r, y]) => new THREE.Vector2(r, y));
  add(new THREE.LatheGeometry(profile, 40), mat("#e3c79a", 0.5), R.x, R.y, R.z).rotation.z = Math.PI / 2;
  const bands = [[-0.53, 0.276], [-0.2, 0.226], [0.02, 0.226], [0.53, 0.276]].map(([x, r]) => { const m = add(new THREE.CylinderGeometry(r, r, 0.12, 40), mat("#333", 0.45), R.x + x, R.y, R.z); m.rotation.z = Math.PI / 2; return m.material; });
  for (const s of [-1, 1]) {
    const path = new THREE.CatmullRomCurve3([[0.7, 0], [0.98, 0], [1.1, -0.12], [1.1, -0.5]].map(([x, y]) => new THREE.Vector3(R.x + s * x, R.y + y, R.z)), false, "catmullrom", 0.2);
    add(new THREE.TubeGeometry(path, 24, 0.04, 8), lead, 0, 0, 0);
  }

  // LEDs, each with a soft glow
  const glowMap = labelTexture((g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,.38)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, w, w); }, 128, 128).texture;
  const makeLed = (x, z, color, k) => {
    const shell = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color).multiplyScalar(0.35), roughness: 0.15, transparent: true, opacity: 0.9, emissive: new THREE.Color(color).lerp(new THREE.Color(color).multiply(new THREE.Color(color)), 0.8), emissiveIntensity: 1, clearcoat: 1 });
    add(new THREE.CylinderGeometry(0.34 * k, 0.34 * k, 0.5 * k, 32), shell, x, TOP + 0.33 * k, z).castShadow = false;
    add(new THREE.SphereGeometry(0.34 * k, 32, 16, 0, 7, 0, Math.PI / 2), shell, x, TOP + 0.58 * k, z).castShadow = false;
    add(new THREE.CylinderGeometry(0.4 * k, 0.4 * k, 0.1 * k, 32), shell, x, TOP + 0.06, z);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    halo.position.set(x, TOP + 0.55 * k, z); scene.add(halo);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowMap, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(x, TOP + 0.012, z); scene.add(pool);
    return (b) => { shell.emissiveIntensity = 0.08 + b * 1.15; halo.scale.setScalar(k * (1 + b * 2.7)); halo.material.opacity = b * 0.5; pool.scale.setScalar(k * (2 + b * 4)); pool.material.opacity = b * 0.42; };
  };
  const main = makeLed(7.4, 3.1, LED.electronics, 1.15);
  const row = [LED.maths, LED.electronics, LED.simulation, LED.next].map((c, i) => makeLed(1.9 + i * 0.72, 4.55, c, 0.5));

  // Screen that plays the simulated curve
  const S = { x: 6.35, z: -1.75 };
  add(new RoundedBoxGeometry(4.0, 0.34, 2.75, 3, 0.06), mat("#10161a", 0.35), S.x, TOP + 0.32, S.z);
  instances(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 20), gold, [[-1.82, -1.2], [1.82, -1.2], [-1.82, 1.2], [1.82, 1.2]].map(([a, b]) => [S.x + a, TOP + 0.5, S.z + b]));
  // The grid and the whole glowing trace are drawn once. Playing the result only moves a cut-off across the trace,
  // because redrawing and uploading this picture on every frame was most of the cost of the page.
  const PX = (i) => 70 + (i / 50) * 640, PY = (v) => 430 - v * 68;
  const layer = (map, w, h, px, py, lift, extra) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry((w / 768) * 3.4, (h / 512) * 2.26), new THREE.MeshBasicMaterial({ map, toneMapped: false, ...extra }));
    m.rotation.x = -Math.PI / 2; m.position.set(S.x + (px / 768 - 0.5) * 3.4, TOP + 0.495 + lift, S.z + (py / 512 - 0.5) * 2.26); scene.add(m); return m;
  };
  parts.push(layer(labelTexture((g) => {
    g.fillStyle = "#03110c"; g.fillRect(0, 0, 768, 512);
    g.strokeStyle = "#0f3f2e"; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= 10; i++) { g.moveTo(PX(i * 5), 60); g.lineTo(PX(i * 5), 430); }
    for (let v = 0; v <= 5; v++) { g.moveTo(70, PY(v)); g.lineTo(710, PY(v)); }
    g.stroke();
    g.fillStyle = "#8fe8bd"; g.font = "500 27px Archivo"; g.fillText("ngspice   v(out)", 70, 42); g.fillText("0", 62, 474); g.fillText("5 ms", 652, 474); g.fillText("5 V", 16, PY(5) + 10);
  }, 768, 512).texture, 768, 512, 384, 256, 0));
  const reveal = { value: 0 }, trace = layer(labelTexture((g) => {
    g.strokeStyle = g.shadowColor = LED.simulation; g.lineWidth = 7; g.lineJoin = g.lineCap = "round"; g.shadowBlur = 18;
    g.beginPath(); CURVE.forEach((v, i) => g.lineTo(PX(i), PY(v))); g.stroke();
  }, 768, 512).texture, 768, 512, 384, 256, 0.004, { transparent: true });
  trace.material.onBeforeCompile = (shader) => {
    shader.uniforms.reveal = reveal;
    shader.fragmentShader = "uniform float reveal;\n" + shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n  if (vMapUv.x > reveal) discard;");
  };
  const spot = layer(labelTexture((g) => { g.fillStyle = "#fff"; g.shadowColor = LED.simulation; g.shadowBlur = 14; g.beginPath(); g.arc(32, 32, 11, 0, 7); g.fill(); }, 64, 64).texture, 52, 52, 70, 430, 0.008, { transparent: true });
  const digits = document.createElement("canvas"); digits.width = 224; digits.height = 72;
  const pen = digits.getContext("2d", { willReadFrequently: true }), digitsMap = new THREE.CanvasTexture(digits); digitsMap.colorSpace = THREE.SRGBColorSpace;
  layer(digitsMap, 224, 72, 610, 348, 0.006, { transparent: true });
  let written = "";
  const drawScreen = (p) => {
    const n = p * 50, k = Math.min(Math.floor(n), 49), now = CURVE[k] + (CURVE[k + 1] - CURVE[k]) * (n - k);
    reveal.value = PX(n) / 768;
    spot.position.x = S.x + (PX(n) / 768 - 0.5) * 3.4; spot.position.z = S.z + (PY(now) / 512 - 0.5) * 2.26;
    const text = `${(CURVE[k] + (CURVE[k + 1] - CURVE[k]) * (Math.floor((n - k) * 2) / 2)).toFixed(2)} V`; // Two readings per simulated step are enough to read
    if (text === written) return;
    written = text; pen.clearRect(0, 0, 224, 72); pen.fillStyle = "#fff"; pen.font = "700 48px Archivo"; pen.textAlign = "right"; pen.fillText(text, 218, 52); digitsMap.needsUpdate = true;
  };

  // Signals running along the traces
  const count = small ? 40 : 80, colors = ["#ffb27a", LED.electronics, "#ffd9b8", "#ffffff"].map((c) => new THREE.Color(c).multiplyScalar(1.6));
  const flow = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.035, 0.06), new THREE.MeshBasicMaterial({ toneMapped: false }), count), dummy = new THREE.Object3D();
  flow.frustumCulled = false; scene.add(flow);
  const lengths = traces.map((t) => t.slice(1).map(([x, z], i) => Math.hypot(x - t[i][0], z - t[i][1])));
  const signals = Array.from({ length: count }, (_, i) => { flow.setColorAt(i, colors[i % 4]); const t = (i * 7) % traces.length; return { t, total: lengths[t].reduce((a, b) => a + b), offset: (i * 0.618) % 1, speed: 0.16 + ((i * 0.37) % 1) * 0.2, back: i % 2 }; });
  const moveSignals = (time) => {
    signals.forEach((s, i) => {
      let p = (time * s.speed + s.offset) % 1; if (s.back) p = 1 - p;
      let d = p * s.total, k = 0; while (k < lengths[s.t].length - 1 && d > lengths[s.t][k]) d -= lengths[s.t][k++];
      const [a, b] = [traces[s.t][k], traces[s.t][k + 1]], f = Math.min(d / (lengths[s.t][k] || 1), 1);
      dummy.position.set(a[0] + (b[0] - a[0]) * f, TOP + 0.03, a[1] + (b[1] - a[1]) * f);
      dummy.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]); dummy.updateMatrix(); flow.setMatrixAt(i, dummy.matrix);
    });
    flow.instanceMatrix.needsUpdate = true;
  };

  // Blueprint: the same parts as line work. One plane cuts the solid board, its mirror cuts the drawing,
  // so moving the cut across the board turns the drawing into the built thing, or back again.
  const across = new THREE.Vector3(0.94, 0, 0.342), REACH = 10.6;
  const solidCut = new THREE.Plane(across.clone().negate(), 0), drawingCut = new THREE.Plane(across.clone(), 0);
  scene.updateMatrixWorld(true);
  const points = [], edgesOf = new Map(), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
  for (const part of parts) {
    if (part.geometry === turn) continue;
    if (!edgesOf.has(part.geometry)) edgesOf.set(part.geometry, new THREE.EdgesGeometry(part.geometry, 32).attributes.position);
    const edge = edgesOf.get(part.geometry), copies = part.isInstancedMesh ? part.count : 1;
    for (let c = 0; c < copies; c++) {
      if (part.isInstancedMesh) part.getMatrixAt(c, m4); else m4.copy(part.matrixWorld);
      for (let i = 0; i < edge.count; i++) { v3.fromBufferAttribute(edge, i).applyMatrix4(m4); points.push(v3.x, v3.y, v3.z); }
    }
  }
  for (const t of traces) for (let i = 1; i < t.length; i++) points.push(t[i - 1][0], TOP + 0.01, t[i - 1][1], t[i][0], TOP + 0.01, t[i][1]);
  const drawing = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3)),
    new THREE.LineBasicMaterial({ color: "#dbe6ff", transparent: true, opacity: 0.72, toneMapped: false, clippingPlanes: [drawingCut] }));
  drawing.frustumCulled = false;
  scene.traverse((o) => { if (o.material) o.material.clippingPlanes = [solidCut]; });
  scene.add(drawing);
  const sheet = labelTexture((g, w, h) => { const r = g.createLinearGradient(0, h, 0, 0); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.06, "rgba(255,255,255,.42)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, w, h); }, 8, 256).texture;
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 2.1), new THREE.MeshBasicMaterial({ map: sheet, color: "#ff9a4d", transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  beam.rotation.y = Math.atan2(across.x, across.z); scene.add(beam);
  const cut = (built) => {
    const s = (built * 2 - 1) * REACH; solidCut.constant = s; drawingCut.constant = -s;
    beam.position.copy(across).multiplyScalar(s).setY(TOP + 1.05); beam.material.opacity = Math.min(1, Math.sin(Math.PI * Math.min(Math.max(built, 0), 1)) * 3) * 0.9; beam.visible = beam.material.opacity > 0.01;
    drawing.visible = built < 0.999;
  };

  // Camera stops: opening view, chip, resistor and LED, screen
  const wide = [
    { p: [-7.2, 14.5, 17.5], t: [0.6, 0, 0.1], s: [0.235, 0.02] },
    { p: [-3.6, 5.6, 6.4], t: [0, 0.2, 0], s: [0.23, 0] },
    { p: [3.2, 4.2, 9.6], t: [6.2, 0.4, 2.9], s: [0.2, 0] },
    { p: [4.2, 7.4, 4.6], t: [6.3, 0.3, -1.6], s: [0.2, 0] },
  ];
  const tall = [
    { p: [-8, 19, 23], t: [0, 0, 0], s: [0, 0.2] },
    { p: [-3.8, 7.2, 8.4], t: [0, 0.2, 0], s: [0, 0.23] },
    { p: [3.4, 5.4, 12], t: [6.2, 0.4, 2.9], s: [0, 0.23] },
    { p: [4, 9.6, 6.2], t: [6.35, 0.3, -1.6], s: [0, 0.23] },
  ];
  const at = new THREE.Vector3(), look = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const state = { progress: 0, shown: 0, px: 0, py: 0, sx: 0, sy: 0, led: 0.66, ledShown: 0, age: 0, built: still ? 1 : 0, speed: 0, target: 1 };
  let width = 1, height = 1;
  const place = (time) => {
    const stops = width / height > 1 ? wide : tall;
    const v = Math.max(0, Math.min(state.shown, 2.999)), i = Math.floor(v), f = THREE.MathUtils.smootherstep(v - i, 0, 1), from = stops[i], to = stops[i + 1];
    at.lerpVectors(a.fromArray(from.p), b.fromArray(to.p), f); look.lerpVectors(a.fromArray(from.t), b.fromArray(to.t), f);
    const sway = still ? 0 : 1, reach = at.distanceTo(look) * 0.035;
    camera.position.set(at.x + (state.sx * 1.4 + Math.sin(time * 0.35) * 0.5 * sway) * reach, at.y - state.sy * reach, at.z);
    camera.lookAt(look);
    const sx = THREE.MathUtils.lerp(from.s[0], to.s[0], f), sy = THREE.MathUtils.lerp(from.s[1], to.s[1], f);
    camera.setViewOffset(width, height, -sx * width, sy * height, width, height);
  };

  const api = {
    resize(w, h) { width = w; height = h; camera.aspect = w / h; renderer.setSize(w, h, false); camera.updateProjectionMatrix(); },
    /** Draws fewer pixels, for graphics chips that cannot keep up. Returns false when it is already at the floor. */
    lighten() { const now = renderer.getPixelRatio(); if (now <= 1) return false; renderer.setPixelRatio(Math.max(1, now * 0.8)); renderer.setSize(width, height, false); return true; },
    scrollTo(p) { state.progress = p; }, jump() { state.shown = state.progress; },
    pointer(x, y) { state.px = x; state.py = y; },
    led(level) { state.led = level; },
    /** true shows the built board, false shows the drawing. Can be changed while it is moving. */
    show(built) { state.target = built ? 1 : 0; state.age = 9; },
    /** Colour bands for a two-digit value: 510 Ω is green, brown, brown, gold. */
    resistor(ohms) {
      const e = Math.floor(Math.log10(ohms) + 1e-9) - 1, digits = Math.round(ohms / 10 ** e);
      const list = [BANDS[Math.floor(digits / 10)], BANDS[digits % 10], e < 0 ? "#c9a13b" : BANDS[e], "#c9a13b"];
      bands.forEach((m, i) => { m.color.set(list[i]); m.metalness = list[i] === "#c9a13b" ? 0.9 : 0; });
    },
    render(time, delta) {
      state.shown += (state.progress - state.shown) * (still ? 1 : 1 - Math.exp(-delta * 5));
      const t = still ? 3 : time, ease = still ? 1 : 1 - Math.exp(-delta * 6);
      state.sx += (state.px - state.sx) * ease; state.sy += (state.py - state.sy) * ease; state.ledShown += (state.led - state.ledShown) * ease;
      // The drawing appears first, then a damped spring carries the cut across the board.
      state.age += delta;
      if (state.age < 9 && state.progress > 0.25) { state.age = 9; state.built = 1; state.speed = 0; } // Already scrolling past: do not keep the visitor waiting for the build
      drawing.geometry.setDrawRange(0, still ? Infinity : Math.floor(points.length / 3 * Math.min(1, (state.age / 0.9) ** 2)) & ~1);
      if (still) state.built = state.target;
      else if (state.age > 0.95) for (let left = delta; left > 0; left -= 1 / 120) { const step = Math.min(left, 1 / 120); state.speed += (9 * (state.target - state.built) - 6 * state.speed) * step; state.built += state.speed * step; }
      cut(state.built);
      main(state.ledShown); row.forEach((set, i) => set(i === 3 ? 0.06 : 0.55 + (still ? 0 : Math.sin(t * 1.7 + i * 1.9) * 0.2)));
      moveSignals(t); drawScreen(still ? 1 : Math.min(((t % 5) / 3.6), 1)); place(t);
      renderer.render(scene, camera);
      renderer.shadowMap.autoUpdate = false;
    },
  };
  api.resistor(510);
  return api;
}
