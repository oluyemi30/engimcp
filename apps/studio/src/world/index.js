// An engineering site that stands on a circuit board, made by adeyanjufuhad for the website (apps/site/src/world).
// Here it starts as a white drawing, builds itself, and the camera visits the machine that fits the chosen tool.
import * as THREE from "three";
import { CHIP, buildBoards, chip, rest } from "./board.js";
import { Part, V, lineMaterial, m, shared } from "./kit.js";
import { bridge, crane, gears, mixer, pipework, robot, tipper, turbine, van, wheelSet } from "./machines.js";

const { clamp, lerp, smootherstep, smoothstep } = THREE.MathUtils, SPAN = { x: -18, z: 3, long: 10 }, DECK = 0.3;
const ROAD = [[-19.6, 3.95], [-13, 3.95], [-6.6, 3.95], [-5.2, 4.6], [-3.5, 5.35], [-1.5, 4.75], [-0.7, 3], [-1.5, 1.25], [-3.5, 0.65], [-5.2, 1.4], [-6.6, 2.05], [-13, 2.05], [-19.6, 2.05], [-21, 1.4], [-22.7, 0.65], [-24.8, 1.25], [-25.6, 3], [-24.8, 4.75], [-22.7, 5.35], [-21, 4.6]];

/** Light like a bright studio: a white room, two large soft lamps and a darker floor line, so that metal has something to reflect. */
function studio(renderer) {
  const s = new THREE.Scene(), wall = new THREE.Mesh(new THREE.BoxGeometry(40, 24, 40), new THREE.MeshBasicMaterial({ color: "#c9d1d8", side: THREE.BackSide })); s.add(wall);
  const panel = (color, power, w, h, x, y, z) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); q.position.set(x, y, z); q.lookAt(0, 0, 0); s.add(q); };
  panel("#fff", 7, 20, 12, -8, 11, 6); panel("#eaf2ff", 4, 7, 16, 18, 3, 8); panel("#fff4e2", 5, 16, 5, 2, 6, -18); panel("#39434e", 1, 38, 5, 0, -5, 19); panel("#39434e", 1, 38, 6, 0, -4, -19.5); panel("#55606b", 1, 38, 38, 0, -11.5, 0);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, 0.02).texture; p.dispose(); return t;
}

export async function createWorld(canvas, { small, still }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.06; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), world = new THREE.Group(), camera = new THREE.PerspectiveCamera(28, 1, 0.5, 260); scene.add(world); await rest(); scene.environment = studio(renderer); await rest(); scene.environmentIntensity = 0.62;
  const sun = new THREE.DirectionalLight("#fff3df", 3.1); sun.position.set(-17, 30, 17); sun.target.position.set(-5, 0, 0); sun.castShadow = true; sun.shadow.mapSize.setScalar(small ? 1024 : 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04; sun.shadow.radius = 4; Object.assign(sun.shadow.camera, { left: -29, right: 29, top: 19, bottom: -19, near: 5, far: 70 }); scene.add(sun, sun.target);

  const curve = new THREE.CatmullRomCurve3(ROAD.map(([x, z]) => V(x, 0, z)), true, "centripetal"), STEPS = 600, lane = curve.getSpacedPoints(STEPS), LENGTH = curve.getLength();
  const board = await buildBoards(world, lane.map((q) => [q.x, q.z]), small, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  bridge(world, SPAN.x, SPAN.z, SPAN.long);
  { const p = new Part(world); for (const s of [0, 1]) p.slab([[0, 0.02], [1.3, 0.02], [0, 0.29]], 3.7, m.dark, [SPAN.x + s * SPAN.long + (s ? 0.35 : -0.35), 0, SPAN.z], [0, s ? 0 : Math.PI, 0], 0.01).box(0.7, 0.24, 4.7, m.concrete, [SPAN.x + s * SPAN.long + (s ? 0.05 : -0.05), 0.02, SPAN.z]); p.done(); }
  await rest(); const fleet = [[tipper(world), 0, 200], [mixer(world), 0.2, 260], [van(world), 0.37, 35], [tipper(world), 0.58, 200], [van(world), 0.8, 35]].map(([g, from, load]) => ({ g, from, load, s: 0 })), spin = wheelSet(world);
  const tower = crane(world, 1.3, -5.3, 10.5, Math.hypot(CHIP.x - 1.3, CHIP.z + 5.3)), aim = -Math.atan2(CHIP.z + 5.3, CHIP.x - 1.3), hung = chip(world);
  const sling = (() => { const p = new Part(tower.hook); for (const x of [-1, 1]) for (const z of [-1, 1]) p.bar(V(0, -0.5, 0), V(x * 1.38, -1.78, z * 1.38), 0.03, 0.03, m.dark); return p.done(); })();
  await rest(); const train = gears(world, 11.5, -3.5), arm = robot(world, 12.4, 4.3, 0), flow = pipework(world, -23.6, -5), mills = [turbine(world, -4.2, -7.2, 5.4, 2.5), turbine(world, -1.2, -7.3, 6.6, 2.9), turbine(world, 6.4, -7.4, 6.9, 2.9)];
  const drone = (() => { const p = new Part(world); p.box(0.8, 0.22, 0.45, m.white, [0, 0, 0], 0, 0.08).add(new THREE.SphereGeometry(0.13, 16, 10), m.glass, [0.38, -0.14, 0]); const props = []; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.bar(V(0, 0, 0), V(x * 0.62, 0.06, z * 0.62), 0.07, 0.05, m.dark).rod(0.09, 0.16, m.dark, [x * 0.62, 0.1, z * 0.62], 0, 0.09, 14); for (const s of [-1, 1]) p.bar(V(-0.3, -0.36, s * 0.3), V(0.3, -0.36, s * 0.3), 0.04, 0.04, m.dark).bar(V(0, -0.05, s * 0.18), V(0, -0.36, s * 0.3), 0.04, 0.04, m.dark); const g = p.done(); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = new Part(g, x * 0.62, 0.2, z * 0.62); q.box(0.78, 0.015, 0.07, m.dark, [0, 0, 0]); props.push(q.done()); } return { g, props }; })();

  // The desk: drafting paper with a grid, which also catches the shadow of whatever is built.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    vertexShader: "varying vec2 at; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); at = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: "varying vec2 at; float rule(float every, float w){ vec2 q = at / every, d = fwidth(q), g = abs(fract(q - 0.5) - 0.5) / d; return (1.0 - min(min(g.x, g.y) / w, 1.0)) * (1.0 - smoothstep(0.12, 0.5, max(d.x, d.y))); } void main(){ float k = max(rule(1.0, 1.0) * 0.2, rule(5.0, 1.2) * 0.42); gl_FragColor = vec4(0.36, 0.48, 0.66, k * (1.0 - smoothstep(24.0, 72.0, length(at + vec2(4.0, 0.0))))); }" }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -2; scene.add(floor);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(90, 60), new THREE.ShadowMaterial({ opacity: 0.26, color: "#17263a", depthWrite: false })); shade.rotation.x = -Math.PI / 2; shade.position.y = -1.99; shade.receiveShadow = true; scene.add(shade);
  shade.material.onBeforeCompile = (s) => { s.uniforms.cut = shared.cut; s.vertexShader = s.vertexShader.replace("void main() {", "varying vec2 at; void main() { at = (modelMatrix * vec4(position, 1.0)).xz;"); s.fragmentShader = s.fragmentShader.replace("void main() {", "uniform float cut; varying vec2 at; void main() {").replace("#include <tonemapping_fragment>", "gl_FragColor.a *= smoothstep(-0.5, 1.5, dot(at, vec2(0.94, -0.34)) - cut);\n#include <tonemapping_fragment>"); };

  // Dimension lines. They belong to the drawing, so they go when the thing is built.
  const dims = new THREE.Group(); world.add(dims);
  const note = (words, x, y, z, turn = 0, stand = false) => { const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = 512; c.height = 96; g.font = '600 60px "Barlow Semi Condensed", sans-serif'; g.fillStyle = "#23418f"; g.textAlign = "center"; g.fillText(words, 256, 68); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const k = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }); k.onBeforeCompile = (s) => { s.uniforms.cut = shared.cut; s.vertexShader = s.vertexShader.replace("void main() {", "varying vec2 at; void main() { at = (modelMatrix * vec4(position, 1.0)).xz;"); s.fragmentShader = s.fragmentShader.replace("void main() {", "uniform float cut; varying vec2 at; void main() { if (dot(at, vec2(0.94, -0.34)) > cut) discard;"); }; const q = new THREE.Mesh(new THREE.PlaneGeometry(5.3, 1), k); q.position.set(x, y, z); q.rotation.set(stand ? 0 : -Math.PI / 2, 0, turn); dims.add(q); };
  const dim = (a, b, tick, points = []) => { const put = (p, q) => points.push(...p.toArray(), ...q.toArray()), along = b.clone().sub(a).setLength(0.5), w = tick.clone().multiplyScalar(0.18); put(a, b); for (const [p, s] of [[a, 1], [b, -1]]) { put(p, p.clone().addScaledVector(along, s).add(w)); put(p, p.clone().addScaledVector(along, s).sub(w)); put(p.clone().add(tick.clone().multiplyScalar(0.5)), p.clone().sub(tick.clone().multiplyScalar(2.4))); } return points; };
  { const pts = []; dim(V(-18, -1.98, 6.9), V(-8, -1.98, 6.9), V(0, 0, 1), pts); dim(V(-30, -1.98, 12.4), V(16, -1.98, 12.4), V(0, 0, 1), pts); dim(V(-33, -1.98, -8), V(-33, -1.98, 8), V(-1, 0, 0), pts); for (const [x, z, r] of [[-23.4, 3, 3], [-3, 3, 3], [CHIP.x, CHIP.z, 3]]) for (const [dx, dz] of [[r, 0], [0, r]]) for (let k = -4; k < 4; k++) if (k % 2 === 0) pts.push(x + (dx * k) / 4, 0.02, z + (dz * k) / 4, x + (dx * (k + 1.3)) / 4, 0.02, z + (dz * (k + 1.3)) / 4);
    dims.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)), lineMaterial)); note("24 m", -13, -1.97, 7.8); }

  // --- where the camera goes: p is the eye, t is what it looks at, s moves the picture aside for the words ---
  const VIEWS = {
    all: { p: [-17, 19, 40], t: [-4.4, 1.2, 0.4], s: [0.13, 0.05] }, plan: { p: [-13, 44, 26], t: [-6, 0, 0], s: [0.1, 0.04] },
    beam: { p: [-21.5, 6.4, 15.5], t: [-12.4, 1, 2.6], s: [0.17, 0.05] }, gears: { p: [4.4, 7.6, 15.5], t: [9.4, 3.3, -3], s: [0.19, 0.03] }, chip: { p: [-0.4, 9, 18], t: [5.6, 0.4, 3.6], s: [0.16, 0.03] },
    robot: { p: [3, 7.4, 21], t: [11.6, 2.5, 3.8], s: [0.17, 0.02] }, pipes: { p: [-34, 7.6, 9], t: [-24.4, 1.5, -4.6], s: [0.16, 0.03] },
  };
  const eye = V(0, 0, 0), look = V(0, 0, 0), side = [0, 0], a = V(0, 0, 0), b = V(0, 0, 0), state = { view: "all", px: 0, py: 0, sx: 0, sy: 0, age: still ? 99 : 0, land: still ? 1 : 0, cut: null, jumped: false };
  let width = 1, height = 1, frames = 0, every = 2;
  const heightAt = (x) => DECK * clamp(Math.min(x - (SPAN.x - 1.65), SPAN.x + SPAN.long + 1.65 - x) / 1.3, 0, 1), spot = (s, out) => { const u = (((s / LENGTH) % 1) + 1) % 1 * STEPS, i = Math.floor(u); out.lerpVectors(lane[i], lane[(i + 1) % STEPS], u - i); out.y = heightAt(out.x); return out; };
  const api = {
    resize(w, h) { width = Math.max(1, w); height = Math.max(1, h); camera.aspect = width / height; renderer.setSize(width, height, false); camera.updateProjectionMatrix(); },
    /** Draws less for graphics chips that cannot keep up. Returns false when nothing is left to save. */
    lighter() { const r = renderer.getPixelRatio(); if (r <= 0.75) return false; renderer.setPixelRatio(Math.max(0.75, r * 0.82)); every = Math.min(4, every + 1); api.resize(width, height); return true; },
    visit(name) { state.view = VIEWS[name] ? name : "all"; }, pointer(x, y) { state.px = x; state.py = y; },
    render(time, delta) {
      const ease = (k) => (still ? 1 : 1 - Math.exp(-delta * k)), t = still ? 7.2 : time; state.sx += (state.px - state.sx) * ease(3); state.sy += (state.py - state.sy) * ease(3); state.age += delta;
      // First it is a flat plan. It rises into a drawing in space, and then it is built from the right. The plan view turns it back into a drawing.
      const rise = smootherstep(state.age, 0.15, 1.3), built = smootherstep(state.age, 1.2, 3.6), drawn = state.view === "plan"; world.scale.y = 0.004 + 0.996 * rise; lineMaterial.opacity = 0.86 * smoothstep(state.age, 0, 0.4);
      const cut = drawn ? 22 : lerp(20, -34, built); state.cut = state.cut === null || !drawn && built < 1 ? cut : state.cut + (cut - state.cut) * ease(2.6); shared.cut.value = state.cut;

      // Traffic
      for (const v of fleet) { v.s = v.from * LENGTH + t * 1.75; spot(v.s + 1.1, a); spot(v.s - 0.95, b); v.g.position.lerpVectors(b, a, 0.47); v.g.rotation.set(0, -Math.atan2(a.z - b.z, a.x - b.x), Math.atan2(a.y - b.y, Math.hypot(a.x - b.x, a.z - b.z)), "YXZ"); v.g.userData.run = v.s * 2.4; if (v.g.userData.drum) v.g.userData.drum.rotation.y = t * 1.1; }
      spin();

      // The crane swings while it waits. It sets the chip down on the first visit, and the chip stays there.
      if (state.view === "chip" || state.land > 0) state.land = Math.min(1, state.land + (still ? 1 : delta / 3.2)); const p = state.land;
      const near = smootherstep(p, 0, 0.45), land = smootherstep(p, 0.35, 0.8), away = smootherstep(p, 0.84, 1), REACH = Math.hypot(CHIP.x - 1.3, CHIP.z + 5.3), DOWN = 2.24 - 10.8; tower.jib.rotation.y = aim - (1 - near) * (0.75 + (still ? 0 : Math.sin(t * 0.32) * 0.35));
      const hang = lerp(-2.6 + (still ? 0 : Math.sin(t * 0.5) * 0.5 * (1 - near)), DOWN, land); tower.lower(lerp(hang, -5.4, away)); sling.rotation.y = -tower.jib.rotation.y; sling.scale.set(1 - away * 0.85, 1, 1 - away * 0.85);
      hung.position.set(1.3 + Math.cos(tower.jib.rotation.y) * REACH, 10.8 + hang - 2.24, -5.3 - Math.sin(tower.jib.rotation.y) * REACH); hung.rotation.set(0, 0, still ? 0 : Math.sin(t * 1.3) * 0.025 * (1 - near));
      board.main((drawn ? 0 : smoothstep(p, 0.8, 0.88)) * (still ? 1 : 0.94 + Math.sin(t * 17) * 0.03)); board.tick(t, still, (x, z) => x * 0.94 - z * 0.34 > shared.cut.value);
      train.turn(t * 0.55); flow.turn(t);
      const k = still ? 0.2 : t * 0.7, lift = Math.max(0, Math.sin(k * 2)) * 1.3; arm.waist.rotation.y = 0.5 + Math.sin(k) * 1.15; arm.reach(3.5 + Math.sin(k * 0.7) * 0.5, -0.55 + lift); mills.forEach((r, i) => { r.rotation.z = -t * (1.5 + i * 0.22) - i; });
      { const u = t * 0.24; drone.g.position.set(Math.cos(u) * 11 - 4, 9.6 + Math.sin(t * 0.8) * 0.5, Math.sin(u * 1.3) * 5 + 1); drone.g.rotation.set(Math.cos(u) * 0.14, -u - Math.PI / 2, Math.sin(u) * 0.12); drone.props.forEach((q, i) => { q.rotation.y = t * 41 * (i % 2 ? 1 : -1); }); }

      // Camera. A narrow window has no room beside the words, so the picture goes below them and the camera steps back.
      const v = VIEWS[state.view], shape = width / height, tall = shape < 1.15, back = tall ? 1.5 : Math.max(1, 1.9 / shape), m = state.jumped ? ease(2.4) : 1; state.jumped = true;
      a.fromArray(v.t); b.fromArray(v.p).sub(a).multiplyScalar(back).add(a); eye.lerp(b, m); look.lerp(a, m); side[0] += ((tall ? 0 : v.s[0]) - side[0]) * m; side[1] += ((tall ? 0.16 : v.s[1]) - side[1]) * m;
      const far = eye.distanceTo(look) * 0.03, drift = still ? 0 : 1; camera.position.set(eye.x + (state.sx * 1.5 + Math.sin(t * 0.3) * 0.7 * drift) * far, Math.max(0.8, eye.y - state.sy * far + Math.sin(t * 0.23) * far * 0.35 * drift), eye.z); camera.lookAt(look); camera.setViewOffset(width, height, -side[0] * width, -side[1] * height, width, height);
      renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = still || frames++ % every === 0; renderer.render(scene, camera);
    },
  };
  // The graphics chip prepares everything before the first picture, so that the page does not freeze.
  renderer.debug.checkShaderErrors = process.env.NODE_ENV === "development"; api.resize(canvas.clientWidth || 1, canvas.clientHeight || 1); await rest(); await renderer.compileAsync(scene, camera);
  const pictures = new Set(); scene.traverse(({ material }) => { for (const k of ["map", "roughnessMap", "emissiveMap"]) if (material?.[k]) pictures.add(material[k]); }); for (const t of pictures) { renderer.initTexture(t); await rest(); }
  return api;
}
