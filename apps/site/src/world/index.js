// An engineering site that stands on a circuit board. It starts as a white drawing. Scrolling turns it into the built thing,
// and then the camera visits the bridge, the gears and the chip.
import * as THREE from "three";
import { CHIP, R1, buildBoards, chip, rest } from "./board.js";
import { Part, TAU, V, lineMaterial, m, shared } from "./kit.js";
import { bridge, crane, gears, mixer, robot, tipper, turbine, van, wheelSet } from "./machines.js";

const { clamp, lerp, smootherstep, smoothstep } = THREE.MathUtils, SPAN = { x: -18, z: 3, long: 10, metres: 24 }, DECK = 0.3;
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
  await rest(); const train = gears(world, 11.5, -3.5), arm = robot(world, 12.4, 4.3, 0), mills = [turbine(world, -4.2, -7.2, 5.4, 2.5), turbine(world, -1.2, -7.3, 6.6, 2.9), turbine(world, 6.4, -7.4, 6.9, 2.9)];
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

  // --- where the camera goes ---
  const wide = [{ p: [-20, 20, 45], t: [0.2, 1.6, 0], s: [0.19, 0.09] }, { p: [-14, 21, 40], t: [-4.6, 1, 0.6], s: [0, 0] }, { p: [-27, 6, 15.5], t: [-12.2, 0.9, 2.6], s: [0.12, 0] }, { p: [1, 7.6, 15], t: [9.4, 3.6, -3], s: [0.14, 0] }, { p: [0.6, 8.4, 17], t: [6.6, 0.4, 4], s: [0.1, 0] }];
  const tall = [{ p: [-20, 34, 90], t: [0.5, 0, 0], s: [0, 0.31] }, { p: [-18, 42, 88], t: [-5, 0, 0], s: [0, 0.02] }, { p: [-29, 9, 24], t: [-13, 0.8, 2.8], s: [0, 0.02] }, { p: [1, 9, 21], t: [9, 2.6, -3], s: [0, 0.02] }, { p: [2, 13, 25], t: [6.4, 0.6, 4], s: [0, -0.1] }];
  const HOLD = [0, 0.27, 0.52, 0.76, 1], eye = V(0, 0, 0), look = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), top = V(0, 0, 0), flat = V(0, 0, 0), state = { goal: 0, at: 0, px: 0, py: 0, sx: 0, sy: 0, age: still ? 99 : 0 };
  const ray = new THREE.Raycaster(), ground = new THREE.Plane(V(0, 1, 0), 0);
  let width = 1, height = 1, frames = 0, every = 2;
  const heightAt = (x) => DECK * clamp(Math.min(x - (SPAN.x - 1.65), SPAN.x + SPAN.long + 1.65 - x) / 1.3, 0, 1), spot = (s, out) => { const u = (((s / LENGTH) % 1) + 1) % 1 * STEPS, i = Math.floor(u); out.lerpVectors(lane[i], lane[(i + 1) % STEPS], u - i); out.y = heightAt(out.x); return out; };
  const tags = { bridge: { at: V(-13, 2.6, 3), words: "" }, gears: { at: V(11.5, 7.9, -3), words: "" }, led: { at: V(R1.x, 0.75, R1.z), words: "" } };
  const api = {
    tags, get built() { return state.at > 0.2; },
    resize(w, h) { width = w; height = h; camera.aspect = w / h; renderer.setSize(w, h, false); camera.updateProjectionMatrix(); },
    /** Draws less for graphics chips that cannot keep up. Returns false when nothing is left to save. */
    lighter() { const r = renderer.getPixelRatio(); if (r <= 0.75) return false; renderer.setPixelRatio(Math.max(0.75, r * 0.82)); every = Math.min(4, every + 1); api.resize(width, height); return true; },
    /** The point on the board under the pointer, or null. */
    locate(x, y) { ray.setFromCamera(a.set(x, y, 0), camera); const q = ray.ray.intersectPlane(ground, a); return q && Math.abs(q.x) < 60 && Math.abs(q.z) < 40 ? [q.x + 30, 8 - q.z] : null; },
    scroll(p, jump) { state.goal = p; if (jump) state.at = p; }, pointer(x, y) { state.px = x; state.py = y; },
    render(time, delta) {
      const ease = (k) => (still ? 1 : 1 - Math.exp(-delta * k)), t = still ? 7.2 : time; state.at += (state.goal - state.at) * ease(6); state.sx += (state.px - state.sx) * ease(3); state.sy += (state.py - state.sy) * ease(3);
      state.age += delta * (state.goal > 0.03 && state.age < 4 ? 4 : 1);
      // First it is a flat plan. It rises into a drawing in space, and then building starts at the right.
      const rise = smootherstep(state.age, 0.35, 1.9), start = smootherstep(state.age, 1.5, 3.7), p = state.at; world.scale.y = 0.004 + 0.996 * rise; lineMaterial.opacity = 0.86 * smoothstep(state.age, 0, 0.5);
      const hover = 2.6 + (still ? 0 : Math.sin(t * 0.5) * 0.7) - state.sx * 1.6, waiting = lerp(20, hover, start); shared.cut.value = lerp(waiting, -34, smoothstep(p, 0.02, 0.25));

      // Traffic
      let on = []; for (const v of fleet) { v.s = v.from * LENGTH + t * 1.75; spot(v.s + 1.1, a); spot(v.s - 0.95, b); v.g.position.lerpVectors(b, a, 0.47); v.g.rotation.set(0, -Math.atan2(a.z - b.z, a.x - b.x), Math.atan2(a.y - b.y, Math.hypot(a.x - b.x, a.z - b.z)), "YXZ"); v.g.userData.run = v.s * 2.4; if (v.g.userData.drum) v.g.userData.drum.rotation.y = t * 1.1; const x = v.g.position.x - SPAN.x; if (x > 0 && x < SPAN.long) on.push([(x / SPAN.long) * SPAN.metres, v.load]); }
      spin(); const L = SPAN.metres, left = on.reduce((n, [x, q]) => n + (q * (L - x)) / L, 0), under = on.map(([x]) => left * x - on.reduce((n, [y, q]) => n + (y < x ? q * (x - y) : 0), 0)), most = Math.max(0, ...under); tags.bridge.words = on.length ? `${Math.round(most).toLocaleString("en-GB")} kN·m` : "0 kN·m"; if (on.length) { const to = SPAN.x + (on[under.indexOf(most)][0] / L) * SPAN.long; tags.bridge.at.x += (to - tags.bridge.at.x) * ease(5); }

      // The crane swings while it waits, and sets the chip down at the end.
      const near = smootherstep(p, 0.74, 0.86), land = smootherstep(p, 0.82, 0.93), away = smootherstep(p, 0.94, 1), REACH = Math.hypot(CHIP.x - 1.3, CHIP.z + 5.3), DOWN = 2.24 - 10.8; tower.jib.rotation.y = aim - (1 - near) * (0.75 + (still ? 0 : Math.sin(t * 0.32) * 0.35));
      const hang = lerp(-2.6 + (still ? 0 : Math.sin(t * 0.5) * 0.5 * (1 - near)), DOWN, land); tower.lower(lerp(hang, -5.4, away)); sling.rotation.y = -tower.jib.rotation.y; sling.scale.set(1 - away * 0.85, 1, 1 - away * 0.85);
      hung.position.set(1.3 + Math.cos(tower.jib.rotation.y) * REACH, 10.8 + hang - 2.24, -5.3 - Math.sin(tower.jib.rotation.y) * REACH); hung.rotation.set(0, 0, still ? 0 : Math.sin(t * 1.3) * 0.025 * (1 - near));
      const lit = smoothstep(p, 0.925, 0.955); board.main(lit * (still ? 1 : 0.94 + Math.sin(t * 17) * 0.03)); board.tick(t, still, (x, z) => x * 0.94 - z * 0.34 > shared.cut.value);
      train.turn(t * 0.55);
      const k = still ? 0.2 : t * 0.7, lift = Math.max(0, Math.sin(k * 2)) * 1.3; arm.waist.rotation.y = 0.5 + Math.sin(k) * 1.15; arm.reach(3.5 + Math.sin(k * 0.7) * 0.5, -0.55 + lift); mills.forEach((r, i) => { r.rotation.z = -t * (1.5 + i * 0.22) - i; });
      { const u = t * 0.24; drone.g.position.set(Math.cos(u) * 11 - 4, 9.6 + Math.sin(t * 0.8) * 0.5, Math.sin(u * 1.3) * 5 + 1); drone.g.rotation.set(Math.cos(u) * 0.14, -u - Math.PI / 2, Math.sin(u) * 0.12); drone.props.forEach((q, i) => { q.rotation.y = t * 41 * (i % 2 ? 1 : -1); }); }

      // Camera
      const stops = width / height > 1 ? wide : tall; let i = 0; while (i < HOLD.length - 2 && p > HOLD[i + 1]) i++; const f = smootherstep((p - HOLD[i]) / (HOLD[i + 1] - HOLD[i]), 0.08, 0.92), from = stops[i], to = stops[i + 1];
      eye.lerpVectors(a.fromArray(from.p), b.fromArray(to.p), f); look.lerpVectors(a.fromArray(from.t), b.fromArray(to.t), f); if (rise < 1) { flat.set(look.x, stops[0].p[1] * 2.5, look.z + 1); eye.lerp(top.copy(flat), 1 - rise); }
      const far = eye.distanceTo(look) * 0.03, drift = still ? 0 : 1; camera.position.set(eye.x + (state.sx * 1.5 + Math.sin(t * 0.3) * 0.7 * drift) * far, Math.max(0.8, eye.y - state.sy * far + Math.sin(t * 0.23) * far * 0.35 * drift), eye.z); camera.lookAt(look); camera.setViewOffset(width, height, -lerp(from.s[0], to.s[0], f) * width, -lerp(from.s[1], to.s[1], f) * height, width, height);
      renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = still || frames++ % every === 0; renderer.render(scene, camera);
      tags.gears.words = "59.3 N·m"; tags.led.words = "510 Ω"; const show = { bridge: smoothstep(p, 0.36, 0.42) * (1 - smoothstep(p, 0.58, 0.63)), gears: smoothstep(p, 0.66, 0.71) * (1 - smoothstep(p, 0.8, 0.84)), led: smoothstep(p, 0.94, 0.97) };
      for (const [name, tag] of Object.entries(tags)) { a.copy(tag.at).project(camera); tag.x = (a.x * 0.5 + 0.5) * width; tag.y = (-a.y * 0.5 + 0.5) * height; tag.show = show[name]; }
    },
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ratio: renderer.getPixelRatio() }), dispose() { renderer.dispose(); },
  };
  // The graphics chip prepares everything before the first picture, so that the page does not freeze.
  renderer.debug.checkShaderErrors = import.meta.env.DEV; api.resize(canvas.clientWidth || 1, canvas.clientHeight || 1); await rest(); await renderer.compileAsync(scene, camera);
  const pictures = new Set(); scene.traverse(({ material }) => { for (const k of ["map", "roughnessMap", "emissiveMap"]) if (material?.[k]) pictures.add(material[k]); }); for (const t of pictures) { renderer.initTexture(t); await rest(); }
  return api;
}
