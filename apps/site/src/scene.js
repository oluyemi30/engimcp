// A miniature engineering campus, from sunset into night. The camera flies from one stop to the next as the page scrolls.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { buildBoard } from "./board.js";
import { buildHubModel } from "./hubmodel.js";
import studioPicture from "./studio.webp";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

export function createScene(canvas, { small, still }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.5, 700);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.fog = new THREE.Fog("#c06a52", 90, 420);
  const sun = new THREE.DirectionalLight("#ffb072", 3.4);
  sun.position.set(-34, 22, 16); sun.castShadow = true; sun.shadow.mapSize.setScalar(2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 28, bottom: -28, near: 5, far: 90 });
  const bounce = new THREE.DirectionalLight("#6f8cff", 1); bounce.position.set(30, 14, -20);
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

  // --- light sources. Each one gets brighter as night falls ---
  const spot = document.createElement("canvas"); spot.width = spot.height = 128;
  { const c = spot.getContext("2d"), g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "#fff"); g.addColorStop(0.18, "rgb(255 255 255 / .55)"); g.addColorStop(0.5, "rgb(255 255 255 / .13)"); g.addColorStop(1, "rgb(255 255 255 / 0)"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }
  const halo = new THREE.CanvasTexture(spot), lamps = [];
  const additive = (color) => new THREE.MeshBasicMaterial({ map: halo, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  /** A soft glow around a lamp. */
  const glow = (color, size, x, y, z, parent = scene, strength = 0.9) => { const m = new THREE.SpriteMaterial({ map: halo, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), g = new THREE.Sprite(m); g.position.set(x, y, z); g.scale.setScalar(size); parent.add(g); lamps.push((n) => { m.opacity = strength * n; }); return g; };
  /** Light on the ground under a lamp. */
  const pool = (color, size, x, y, z, parent = scene, strength = 0.5) => { const m = additive(color), q = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m); q.rotation.x = -Math.PI / 2; q.position.set(x, y, z); parent.add(q); lamps.push((n) => { m.opacity = strength * n; }); return q; };
  const lit = (color, day, night, base = color) => { const m = mat(base, 0.4, 0, { emissive: color }); lamps.push((n) => { m.emissiveIntensity = day + (night - day) * n; }); return m; };
  // Every real light costs time on every pixel. So there are many places for one, and four lights that go to the nearest.
  const places = [], REAL = 4, real = Array.from({ length: REAL }, () => { const l = new THREE.PointLight("#fff", 0, 20, 1.6); scene.add(l); return l; });
  const point = (color, power, reach, x, y, z, parent = scene) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); const place = { o, color: new THREE.Color(color), power, reach, now: 1, far: 0, at: V(0, 0, 0) }; places.push(place); return place; };
  const shine = (target, n) => {
    for (const q of places) { q.o.getWorldPosition(q.at); q.far = q.at.distanceTo(target); }
    places.sort((m, k) => m.far - k.far);
    real.forEach((l, i) => { const q = places[i]; l.position.copy(q.at); l.color.copy(q.color); l.distance = q.reach; l.intensity = q.power * q.now * n * (1 - THREE.MathUtils.smoothstep(q.far, 14, 26)); });
  };

  // --- sky, stars, sea and a city on the horizon ---
  const skyColors = { top: { value: new THREE.Color() }, middle: { value: new THREE.Color() }, low: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyColors,
    vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 top, middle, low; varying vec3 d; void main(){ float h = normalize(d).y; vec3 c = mix(low, middle, smoothstep(-0.02, 0.16, h)); c = mix(c, top, smoothstep(0.12, 0.55, h)); gl_FragColor = vec4(c, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" }));
  sky.frustumCulled = false; scene.add(sky);
  const random = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
  const starSpots = new Float32Array(1500 * 3); for (let i = 0; i < 1500; i++) { const u = random(i) * TAU, h = 0.03 + random(i + 5000) * 0.95, q = Math.sqrt(1 - h * h); starSpots.set([q * Math.cos(u) * 560, h * 560, q * Math.sin(u) * 560], i * 3); }
  const starDots = new THREE.PointsMaterial({ color: "#dfe8ff", size: small ? 1.6 : 2, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false }), stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(starSpots, 3)), starDots); stars.frustumCulled = false; scene.add(stars);
  const sea = new THREE.Mesh(new THREE.CircleGeometry(520, 48), mat("#17305c", 0.32, 0.55)); sea.rotation.x = -Math.PI / 2; sea.position.y = -3.7; scene.add(sea);
  const windows = document.createElement("canvas"); windows.width = 64; windows.height = 128;
  { const c = windows.getContext("2d"); c.fillStyle = "#000"; c.fillRect(0, 0, 64, 128); for (let y = 0; y < 16; y++) for (let x = 0; x < 6; x++) { const v = random(x * 31 + y * 17); if (v < 0.42) continue; c.fillStyle = v > 0.9 ? "#9fd0ff" : v > 0.65 ? "#ffd592" : "#ffb35c"; c.globalAlpha = 0.45 + v * 0.55; c.fillRect(4 + x * 10, 5 + y * 7.7, 6, 4.4); } }
  const windowMap = new THREE.CanvasTexture(windows); windowMap.colorSpace = THREE.SRGBColorSpace;
  const towers = mat("#26365c", 0.7, 0.1, { emissive: "#fff", emissiveMap: windowMap }), skyline = mat("#1b2750", 0.9, 0, { emissive: "#fff", emissiveMap: windowMap }); lamps.push((n) => { towers.emissiveIntensity = 0.3 + n * 0.8; skyline.emissiveIntensity = 0.3 + n * 0.75; });
  const CITY = small ? 60 : 110, city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), skyline, CITY);
  { const o = new THREE.Object3D(); for (let i = 0; i < CITY; i++) { const u = -Math.PI * 0.02 - random(i) * Math.PI * 0.96, far = 170 + random(i + 300) * 110, tall = 7 + random(i + 700) ** 3 * 42; o.position.set(Math.cos(u) * far + 10, -4, Math.sin(u) * far); o.rotation.y = random(i + 90) * 0.6; o.scale.set(6 + random(i + 40) * 7, tall, 6 + random(i + 50) * 7); o.updateMatrix(); city.setMatrixAt(i, o.matrix); } }
  city.frustumCulled = false; scene.add(city);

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

  // --- offices with lit windows, street lamps, traffic and boats ---
  for (const [x, z, w, h, d] of [[-28.4, -17.6, 3.6, 9.5, 3.6], [-6.6, -17.4, 3.4, 8, 3.6], [28.6, -17.4, 3.4, 10.5, 3.6]]) { box(w, h, d, towers, x, h / 2, z); box(w + 0.3, 0.25, d + 0.3, paint.concrete, x, h, z); }
  glow("#ff3524", 1.6, 28.6, 11, -17.4);
  for (let x = -29, i = 0; x < 31; x += 4.6, i++) { if (x > RIVER - 9.5 && x < RIVER + 9.5) continue; const z = i % 2 ? 3.1 : -0.75; rod(0.05, 2.6, paint.dark, x, 1.3, z); add(new THREE.SphereGeometry(0.15, 12, 8), lit("#ffc070", 0.3, 5, "#fff2dc"), x, 2.65, z).castShadow = false; glow("#ffa64d", 1.7, x, 2.65, z, scene, 0.6); pool("#ff9a3d", 6, x, 0.12, z, scene, 0.5); }
  const cars = Array.from({ length: small ? 5 : 9 }, (_, i) => { const c = group(0, 0.1, 0), body = [paint.white, paint.orange, paint.blue, paint.yellow][i % 4]; box(1.3, 0.34, 0.62, body, 0, 0.32, 0, c, 0.08); box(0.7, 0.28, 0.54, paint.dark, -0.08, 0.6, 0, c, 0.08); for (const z of [-0.2, 0.2]) { box(0.05, 0.1, 0.13, lit("#fff1cf", 1, 6), 0.66, 0.33, z, c); box(0.05, 0.1, 0.13, lit("#ff2a1a", 0.6, 4), -0.66, 0.33, z, c); } pool("#ffe3ad", 2.6, 1.7, 0.02, 0, c, 0.65); return c; });
  const boats = Array.from({ length: 3 }, (_, i) => { const b = group(RIVER, -1.1, 0); box(1.1, 0.4, 2.6, i % 2 ? paint.white : paint.orange, 0, 0.2, 0, b, 0.16); box(0.75, 0.55, 0.9, paint.white, 0, 0.6, -0.4, b, 0.1); box(0.78, 0.18, 0.6, lit("#ffd28a", 0.4, 3), 0, 0.68, -0.3, b); glow("#ffcf8a", 2.4, 0, 0.9, -0.3, b, 0.6); pool("#ffb35c", 4.4, 0, 0.02, 0, b, 0.4); return b; });

  // --- civil: a truss bridge that bends under a lorry ---
  const SPAN = 16, PANELS = 8, RISE = 2.5, bridge = group(RIVER - SPAN / 2, 0.35, 1.2), trussBars = bars(120, paint.orange, bridge), deck = bars(PANELS, lane, bridge);
  for (const x of [-0.35, SPAN + 0.35]) box(1.6, 3.4, 5, paint.concrete, x, -1.95, 0, bridge);
  for (let i = 0; i <= PANELS * 2; i++) for (const z of [-2.02, 2.02]) add(new THREE.SphereGeometry(0.09, 8, 6), lit("#ffd08a", 0.6, 7, "#fff"), (i * SPAN) / PANELS / 2, 0.36, z, bridge).castShadow = false; // rail lights
  point("#ff9a45", 90, 16, SPAN / 2, 3.4, 0, bridge);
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
  for (const z of [-0.4, 0.4]) { box(0.05, 0.16, 0.2, lit("#fff3d6", 1.5, 9), 1.69, 0.72, z, lorry); box(0.05, 0.14, 0.18, lit("#ff2a1a", 0.8, 5), -1.62, 0.6, z, lorry); }
  pool("#ffe7ba", 5, 3.6, 0.32, 0, lorry, 0.8);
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
  for (let f = 0; f < 2; f++) for (const x of [-1.4, 1.4]) { const m = box(2.45, 1.4, 0.06, lit("#ff9d3d", 0.4, 0.95, "#a86a30"), x, f * 1.7 + 0.95, 2.42, site); m.castShadow = false; }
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

  const beacon = glow("#ff3020", 3, 0, 2.6, 0, jib, 1); glow("#ffe2b0", 3.2, 0.7, -0.3, 0.9, jib, 0.7);
  // Welding on the top floor: a flicker, and sparks that fall.
  const SPARKS = small ? 40 : 90, sparks = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 5, 4), new THREE.MeshBasicMaterial({ color: "#ffd08a", toneMapped: false, fog: false }), SPARKS); sparks.frustumCulled = false; site.add(sparks);
  const weld = point("#9fc8ff", 80, 12, -0.4, 7.3, 2.5, site); const weldGlow = glow("#bfdcff", 3, -0.4, 7.1, 2.5, site, 0); lamps.pop();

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
  point("#ffb15a", 130, 20, 3, 5, 7, machine); point("#4c7dff", 60, 16, -5, 3, -5, machine);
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
  const liquid = add(new THREE.TubeGeometry(route, 260, 0.3, 14), new THREE.MeshStandardMaterial({ color: "#0a84e0", roughness: 0.35, emissive: "#0a7bff", emissiveIntensity: 0.9 }), 0, 0, 0, plant); liquid.castShadow = false;
  add(new THREE.TubeGeometry(route, 260, 0.44, 18), paint.glass, 0, 0, 0, plant).renderOrder = 2;
  for (const u of [0.02, 0.2, 0.34, 0.5, 0.66, 0.8, 0.98]) { const p = route.getPointAt(u), ring = add(new THREE.CylinderGeometry(0.62, 0.62, 0.22, 24), paint.orange, p.x, p.y, p.z, plant); ring.quaternion.setFromUnitVectors(V(0, 1, 0), route.getTangentAt(u)); }
  for (const x of [-1.6, 4.2]) rod(0.12, x < 0 ? 3.2 : 1.1, paint.dark, x, x < 0 ? 1.6 : 0.5, 1.2, plant);
  const BUBBLES = small ? 26 : 46, bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }), BUBBLES); bubbles.frustumCulled = false; plant.add(bubbles);
  point("#2f8dff", 50, 15, 0.5, 4.4, 3, plant); point("#ffa050", 34, 16, 5, 6.5, 2, plant);
  for (const [x, y, z] of [[-7, 7, -2.6], [-3.2, 8.2, -3], [7.4, 5.4, -2.4]]) glow("#ff3524", 1.5, x, y, z, plant);
  const STEAM = small ? 14 : 26, steam = Array.from({ length: STEAM }, () => { const m = new THREE.SpriteMaterial({ map: halo, color: "#e8d9d6", transparent: true, depthWrite: false, opacity: 0 }), q = new THREE.Sprite(m); plant.add(q); return q; });
  const track = Array.from({ length: 401 }, (_, i) => route.getPointAt(i / 400)); let travelled = 0;
  const mill = (x, z, h) => {
    const g = group(x, 0, z); rod(0.34, h, paint.white, 0, h / 2, 0, g, 0.17); box(1.5, 0.55, 0.6, paint.white, 0.2, h + 0.1, 0, g, 0.2); g.rotation.y = -Math.PI / 2 + 0.55;
    const rotor = group(1.05, h + 0.1, 0, g); add(new THREE.SphereGeometry(0.28, 20, 12), paint.orange, 0, 0, 0, rotor); glow("#ff3524", 2, 0, h + 0.7, 0, g);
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
  point("#ffc98a", 70, 18, 1, 8, 6, robot); point("#4d7bff", 60, 14, -4, 3, 3, robot); glow("#ffd9a8", 1.6, 24.6, 5.2, -13.6);
  for (const z of [-1.12, 1.12]) box(0.05, 0.08, 10.9, lit("#2fd6ff", 1, 5), 24.6 + z, 0.72, -8.6);
  const crates = Array.from({ length: 4 }, () => box(0.95, 0.85, 0.95, paint.yellow, 0, 1.4, 0, belt, 0.06));
  /** Joint angles that put the wrist at (x, y) from the shoulder. The elbow stays up. */
  const reachFor = (x, y) => { const d = Math.min(Math.hypot(x, y), A + C - 0.001), bend = -Math.acos(Math.max(-1, Math.min(1, (d * d - A * A - C * C) / (2 * A * C)))); return [Math.atan2(y, x) - Math.atan2(C * Math.sin(bend), A + C * Math.cos(bend)), bend]; };
  const pose = reachFor(4.2, 1.2);

  // --- a computer that runs EngiMCP Studio, on its own island ---
  const desk = group(56, 0, 0); { const m = rod(9, 1.4, base, 0, -0.75, 0, desk); m.receiveShadow = true; rod(9, 1.6, mat("#8d5f45", 0.95), 0, -2.2, 0, desk); }
  const laptop = group(0, 0.1, 0, desk); laptop.rotation.y = -0.42;
  const alloy = mat("#aebbd0", 0.32, 0.85); box(10, 0.36, 6.6, alloy, 0, 0.2, 0.6, laptop, 0.16); box(8.8, 0.04, 3, paint.dark, 0, 0.4, 0, laptop);
  { const keys = new THREE.InstancedMesh(new RoundedBoxGeometry(0.5, 0.1, 0.46, 2, 0.05), mat("#2b3850", 0.6, 0, { emissive: "#5f8dff", emissiveIntensity: 0.35 }), 75), o = new THREE.Object3D(); for (let i = 0; i < 75; i++) { o.position.set(-4.05 + (i % 15) * 0.578, 0.45, -1.16 + Math.floor(i / 15) * 0.58); o.updateMatrix(); keys.setMatrixAt(i, o.matrix); } laptop.add(keys); }
  box(2.8, 0.03, 1.7, mat("#94a2ba", 0.3, 0.8), 0, 0.39, 2.7, laptop);
  const lid = group(0, 0.4, -2.6, laptop); lid.rotation.x = -0.24; box(10, 6.7, 0.26, alloy, 0, 3.35, 0, lid, 0.16); box(9.7, 6.4, 0.02, paint.dark, 0, 3.35, 0.135, lid);
  const picture = new THREE.TextureLoader().load(studioPicture, () => { api.changed?.(); }); picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 8;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(9.3, 6.15), new THREE.MeshBasicMaterial({ map: picture, fog: false, toneMapped: false })); glass.position.set(0, 3.38, 0.15); lid.add(glass);
  point("#6ea3ff", 90, 16, 0, 5, 4.5, desk); point("#ff9a4d", 60, 16, -7, 5, 5, desk);
  // Results fly up from the keyboard: a gear, a beam and a coil.
  const floaters = [add(gearShape(14, false), paint.brass, 0, 0, 0, desk), add(new THREE.TorusKnotGeometry(0.62, 0.17, 90, 12, 1, 6), paint.orange, 0, 0, 0, desk), add(new RoundedBoxGeometry(1, 1, 1, 3, 0.12), paint.blue, 0, 0, 0, desk)]; floaters[0].scale.setScalar(0.7);

  // --- the MCP Hub, on the next island ---
  const hubPlace = group(92, 0, -4); { rod(16, 1.4, base, 0, -1.2, 0, hubPlace); rod(16, 1.6, mat("#8d5f45", 0.95), 0, -2.6, 0, hubPlace); }
  const hubMoves = buildHubModel(hubPlace); point("#ff8a4d", 60, 24, 0, 8, 4, hubPlace); point("#5a86ff", 110, 26, -8, 6, 8, hubPlace);

  // --- things that fly: drones, a plane and shooting stars ---
  const drones = Array.from({ length: small ? 2 : 4 }, (_, i) => { const d = group(0, 0, 0); box(0.7, 0.22, 0.7, i % 2 ? paint.white : paint.orange, 0, 0, 0, d, 0.08); const props = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => { const q = bars(1, paint.dark, d); q.add(V(0, 0, 0), V(x * 0.62, 0.05, z * 0.62), 0.07); const prop = box(0.74, 0.02, 0.09, paint.white, x * 0.62, 0.13, z * 0.62, d); prop.castShadow = false; return prop; }); glow(i % 2 ? "#5cff9d" : "#ff4a30", 1.4, 0, -0.18, 0, d, 0.9); return { d, props }; });
  const streak = new THREE.Mesh(new THREE.PlaneGeometry(60, 1.1), additive("#dfe9ff")); streak.frustumCulled = false; scene.add(streak);
  const dayNight = { top: ["#1d2b6b", "#040817"], middle: ["#a1477a", "#0c1a44"], low: ["#ff9450", "#29407e"], fog: ["#b0607a", "#101f47"], sun: ["#ffb072", "#8fb0ff"], sea: ["#40406f", "#0d1f45"] }, mixer = new THREE.Color();
  const blend = (target, [from, to], n) => target.set(from).lerp(mixer.set(to), n);
  const setNight = (n) => {
    for (const k of ["top", "middle", "low"]) blend(skyColors[k].value, dayNight[k], n);
    blend(scene.fog.color, dayNight.fog, n); blend(sun.color, dayNight.sun, n); blend(sea.material.color, dayNight.sea, n);
    sun.intensity = 3.6 - 2.75 * n; bounce.intensity = 1 - 0.55 * n; scene.environmentIntensity = 0.42 - 0.27 * n; starDots.opacity = Math.max(0, n * 1.3 - 0.3); lamps.forEach((set) => set(0.3 + 0.7 * n));
  };

  // --- camera: hero, civil, mechanical, fluids, electronics, robotics ---, civil, mechanical, fluids, electronics, robotics ---
  // Then: the computer, the Hub from afar, the bridge again, the whole campus, the conveyor, the Hub, the building site, and the view home.
  const wide = [
    { p: [-34, 17, 58], t: [1, 3.2, -1], s: [0.17, 0.02] }, { p: [-25, 9, 29], t: [-12, 1.3, 0.8], s: [0.235, 0] }, { p: [-11, 9.5, 35], t: [2.6, 3.9, 8], s: [0.24, 0] },
    { p: [-6.5, 8, 11.6], t: [3.8, 2.9, -9.6], s: [0.235, 0] }, { p: [18.4, 11.5, 25], t: [24.6, 0.9, 9.4], s: [0.235, 0] }, { p: [15, 6.4, 10.5], t: [22.2, 2.8, -8.4], s: [0.2, 0] },
    { p: [48, 7.4, 23], t: [55.6, 3.4, 0], s: [0.23, 0] }, { p: [66, 19, 40], t: [90, 2.4, -4], s: [0.24, 0] }, { p: [-24, 5.4, 19], t: [-12.6, 2.4, 1.2], s: [-0.24, 0] },
    { p: [38, 34, 52], t: [2, 1, -2], s: [0, 0] }, { p: [31.5, 6.5, 6.5], t: [23.6, 1.8, -9.5], s: [0.2, 0] }, { p: [80, 9.5, 25], t: [92, 3.6, -4], s: [0.22, 0] },
    { p: [-34, 9, 14], t: [-22.6, 7.2, -8], s: [0.22, 0] }, { p: [-52, 26, 70], t: [10, 6, -4], s: [0, 0.12] },
  ];
  const tall = [
    { p: [-40, 26, 84], t: [0, 2, 0], s: [0, 0.2] }, { p: [-29, 15, 47], t: [-13, 1, 1], s: [0, 0.23] }, { p: [-12, 13, 47], t: [2.2, 3, 8], s: [0, 0.23] },
    { p: [-10, 17, 15], t: [2.4, 2.6, -9.6], s: [0, 0.23] }, { p: [16, 14, 29], t: [22.8, 0.8, 9.4], s: [0, 0.23] }, { p: [14, 9.5, 19], t: [22, 2.6, -8.4], s: [0, 0.23] },
    { p: [45, 13, 44], t: [56, 3, 0], s: [0, 0.25] }, { p: [68, 30, 62], t: [92, 2, -4], s: [0, 0.28] }, { p: [-30, 9, 38], t: [-13, 2, 1], s: [0, 0.3] },
    { p: [44, 52, 74], t: [2, 1, -2], s: [0, 0.2] }, { p: [34, 11, 15], t: [23.4, 1.6, -9], s: [0, 0.28] }, { p: [76, 18, 46], t: [92, 3, -4], s: [0, 0.27] },
    { p: [-42, 14, 26], t: [-22.6, 6, -8], s: [0, 0.28] }, { p: [-60, 34, 90], t: [6, 4, -4], s: [0, 0.2] },
  ];
  const eye = V(0, 0, 0), look = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), state = { progress: 0, shown: 0, px: 0, py: 0, sx: 0, sy: 0, roll: 0 };
  let width = 1, height = 1, lorryAt = 8, frameNumber = 0, shadowEvery = 2, burst = 0;
  // Bright things bleed a little light, as they do in a photograph. Phones do without.
  const composer = small ? null : new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  let bloomOn = Boolean(composer);
  if (composer) { composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.5, 1)); composer.addPass(new OutputPass()); }
  const api = {
    panels: wide.length, lorry: 0.5, teeth: 16, flow: 0.5, reach: 0.6, height: 0.35, touched: {},
    resize(w, h) { width = w; height = h; camera.aspect = w / h; renderer.setSize(w, h, false); composer?.setPixelRatio(renderer.getPixelRatio()); composer?.setSize(w, h); camera.updateProjectionMatrix(); },
    /** Draw fewer pixels and shadows. Returns false when there is nothing left to save. */
    lighter() {
      if (bloomOn && renderer.getPixelRatio() <= 1.1) { bloomOn = false; return true; }
      const ratio = renderer.getPixelRatio(); if (ratio <= 0.7) return false;
      renderer.setPixelRatio(Math.max(0.7, ratio * 0.78)); shadowEvery = Math.min(6, shadowEvery + 1); api.resize(width, height); return true;
    },
    scrollTo(p) { state.progress = p; }, jump() { state.shown = state.progress; }, pointer(x, y) { state.px = x; state.py = y; },
    led(level) { board.led = level; }, resistor: board.resistor,
    render(time, delta) {
      const ease = (speed) => (still ? 1 : 1 - Math.exp(-delta * speed)), t = still ? 3.1 : time;
      state.shown += (state.progress - state.shown) * ease(4.5);
      const now = state.shown, night = THREE.MathUtils.smoothstep(now, 0.15, 3.2); setNight(night);
      sky.position.copy(camera.position).setY(0); stars.position.copy(sky.position); stars.rotation.y = t * 0.004;
      state.sx += (state.px - state.sx) * ease(3); state.sy += (state.py - state.sy) * ease(3);
      // Traffic: each car keeps to its lane, and waits for nobody.
      cars.forEach((c, k) => { const way = k % 2 ? 1 : -1, x = ((t * (3.1 + (k % 3) * 0.5) + k * 9.7) % 39) - 8.4; c.position.x = way > 0 ? x : 22.2 - x; c.position.z = 1.2 + way * 0.72; c.rotation.y = way > 0 ? 0 : Math.PI; });
      boats.forEach((b, k) => { const way = k % 2 ? 1 : -1, z = ((t * (1.3 + k * 0.25) + k * 15) % 38) - 19; b.position.set(RIVER + way * 1.5, -1.1 + Math.sin(t * 1.6 + k) * 0.05, z * way); b.rotation.set(Math.sin(t * 1.3 + k) * 0.03, way > 0 ? 0 : Math.PI, Math.sin(t * 1.9 + k) * 0.05); });
      drones.forEach(({ d, props }, k) => { const u = t * (0.22 + k * 0.05) + k * 1.9, x = Math.cos(u) * (17 + k * 4), z = Math.sin(u * 1.4) * 11; d.position.set(x + 2, 9 + k * 1.6 + Math.sin(t * 0.8 + k) * 1.1, z); d.rotation.set(Math.cos(u * 1.4) * 0.16, -u, Math.sin(u) * 0.16); props.forEach((q) => { q.rotation.y = t * 38; }); });
      const fall = (t % 7.5) / 0.9; streak.visible = !still && fall < 1 && night > 0.4; if (streak.visible) { const k = Math.floor(t / 7.5); streak.position.set(camera.position.x - 160 + (k % 5) * 70 + fall * 130, 190 - fall * 60, camera.position.z - 420); streak.rotation.set(0, 0, -0.43); streak.material.opacity = Math.sin(fall * Math.PI); }
      const arcing = !still && Math.sin(t * 0.9) > -0.15; burst = arcing ? 0.45 + 0.55 * Math.abs(Math.sin(t * 47) * Math.sin(t * 31)) : 0; weld.now = burst; weldGlow.material.opacity = burst; beacon.material.opacity = Math.max(0.08, Math.sin(t * 2.4)) ** 2;
      for (let k = 0; k < SPARKS; k++) { const u = (t * (0.8 + random(k) * 0.7) + random(k + 60)) % 1, out = 0.5 + random(k + 9) * 1.9, turnAt = random(k + 20) * TAU; dummy.position.set(-0.4 + Math.cos(turnAt) * out * u, 7.1 + u * 1.5 - u * u * 6.5, 2.5 + Math.sin(turnAt) * out * u); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(arcing ? 1 - u : 0); dummy.updateMatrix(); sparks.setMatrixAt(k, dummy.matrix); } sparks.instanceMatrix.needsUpdate = true;
      steam.forEach((q, k) => { const u = (t * 0.13 + k / STEAM) % 1, from = k % 2 ? [-7, 6.9, -2.6] : [7.4, 5.2, -2.4]; q.position.set(from[0] + u * 2.6 + Math.sin(k * 5 + t * 0.6) * 0.3, from[1] + u * 5, from[2]); q.scale.setScalar(0.7 + u * 3.6); q.material.opacity = Math.sin(u * Math.PI) * 0.17; });
      floaters.forEach((m, k) => { const u = (t * 0.16 + k / 3) % 1; m.position.set(-4 + k * 3.4 + Math.sin(t + k * 2) * 0.4, 1.4 + u * 8, 3.6 - u * 2.4); m.rotation.set(t * 0.7 + k, t * 0.9, 0); m.scale.setScalar(Math.sin(u * Math.PI) * (k ? 0.95 : 0.7)); });
      laptop.position.y = 0.1 + Math.sin(t * 0.8) * 0.08; hubMoves(t);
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
      const stops = width / height > 1 ? wide : tall, v = Math.max(0, Math.min(now, stops.length - 1.001)), i = Math.floor(v), f = THREE.MathUtils.smootherstep(v - i, 0, 1), from = stops[i], to = stops[i + 1];
      eye.lerpVectors(a.fromArray(from.p), b.fromArray(to.p), f); look.lerpVectors(a.fromArray(from.t), b.fromArray(to.t), f);
      eye.y += Math.sin(f * Math.PI) * Math.min(12, 3 + eye.distanceTo(a.fromArray(from.p)) * 0.18); // rise between stations
      shine(look, 0.3 + 0.7 * night);
      const arc = eye.distanceTo(look) * 0.03; camera.position.set(eye.x + (state.sx * 1.7 + (still ? 0 : Math.sin(t * 0.3) * 0.9)) * arc, Math.max(1.5, eye.y - state.sy * arc * 1.2 + (still ? 0 : Math.sin(t * 0.23) * arc * 0.4)), eye.z); camera.lookAt(look);
      if (!still) camera.rotateZ(THREE.MathUtils.clamp((state.progress - now) * 0.05, -0.07, 0.07)); // bank into a turn
      camera.setViewOffset(width, height, -THREE.MathUtils.lerp(from.s[0], to.s[0], f) * width, THREE.MathUtils.lerp(from.s[1], to.s[1], f) * height, width, height);
      renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = still || frameNumber++ % shadowEvery === 0;
      if (bloomOn) composer.render(delta); else renderer.render(scene, camera);
    },
  };
  return api;
}
