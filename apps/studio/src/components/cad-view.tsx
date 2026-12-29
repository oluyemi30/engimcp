"use client";

import type * as THREE_ from "three";
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Part, Vec } from "@/lib/cad";

export type Side = "3d" | "front" | "right" | "top";
export interface Hit { part: number; triangle: number; at: Vec }
export interface Look { drawing: boolean; hidden: ReadonlySet<number>; chosen: number | null; face: [number, number] | null; cut: { axis: 0 | 1 | 2; at: number } | null; marks: Vec[]; /** no line between the marks */ loose?: boolean }
export interface CadStage { view(side: Side): void; turn(angle: number): void; zoom(by: number): void }
interface Stage extends CadStage { look(l: Look): void; swap(parts: Part[], min: Vec, max: Vec): void; close(): void }

const STEEL = "#c6ced5", BLUE = "#1b4fd8", ORANGE = "#ff6a3a";
const TURNS: Record<Side, Vec> = { "3d": [0.8, 0.62, 1], front: [0, 0, 1], right: [1, 0, 0], top: [0, 1, 0.0001] };

async function show(box: HTMLElement, parts: Part[], min: Vec, max: Vec, onHit: (hit: Hit | null) => void): Promise<Stage> {
  const [THREE, { OrbitControls }, { RoomEnvironment }] = await Promise.all([import("three"), import("three/addons/controls/OrbitControls.js"), import("three/addons/environments/RoomEnvironment.js")]);
  const centre = (a: Vec, b: Vec) => new THREE.Vector3(...a).add(new THREE.Vector3(...b)).multiplyScalar(0.5), long = (a: Vec, b: Vec) => Math.max(new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).length() / 2, 1e-6);
  let middle = centre(min, max), reach = long(min, max);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.NeutralToneMapping; renderer.localClippingEnabled = true;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, 1, reach / 100, reach * 100), room = new THREE.PMREMGenerator(renderer), light = room.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environment = light; const sun = new THREE.DirectionalLight("#fff6e8", 1.4); sun.position.set(-1, 2, 1.4); scene.add(sun);
  // The file has z up and may lie far from zero, so the model is moved to the middle first.
  const world = new THREE.Group(); world.rotation.x = -Math.PI / 2; scene.add(world);
  const knife = new THREE.Plane(), soft = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
  const inside = new THREE.MeshBasicMaterial({ color: ORANGE, side: THREE.BackSide, toneMapped: false, ...soft }), glow = new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.55, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const build = (parts: Part[]) => { const total = parts.reduce((n, p) => n + p.index.length / 3, 0); return parts.map((p, i) => {
    const at = new Float32Array(p.positions.length); for (let k = 0; k < at.length; k += 3) { at[k] = p.positions[k]! - middle.x; at[k + 1] = p.positions[k + 1]! - middle.y; at[k + 2] = p.positions[k + 2]! - middle.z; }
    const shared = new THREE.BufferGeometry(); shared.setAttribute("position", new THREE.BufferAttribute(at, 3)); shared.setIndex(new THREE.BufferAttribute(p.index, 1));
    const flat = shared.toNonIndexed(); // each triangle keeps its own corners, so a flat face looks flat
    flat.computeVertexNormals(); if (p.faces) smooth(flat, p);
    const colour = p.color ? new THREE.Color().setRGB(...p.color, THREE.SRGBColorSpace) : new THREE.Color(STEEL);
    const skin = new THREE.MeshStandardMaterial({ color: colour, metalness: 0.45, roughness: 0.42, side: THREE.DoubleSide, ...soft }), sheet = new THREE.MeshBasicMaterial({ color: "#fbfcfd", toneMapped: false, side: THREE.DoubleSide, ...soft }), ink = new THREE.LineBasicMaterial({ color: "#23418f", toneMapped: false, transparent: true });
    const body = new THREE.Mesh<THREE_.BufferGeometry, THREE_.Material>(flat, skin), back = new THREE.Mesh(flat, inside), edges = total <= 400_000 ? new THREE.LineSegments(new THREE.EdgesGeometry(shared, 24), ink) : null;
    body.userData.part = i; const group = new THREE.Group(); group.add(body, back); if (edges) group.add(edges); world.add(group); shared.dispose();
    return { group, body, back, edges, skin, sheet, ink, colour };
  }); };
  let bodies = build(parts);
  const clear = () => { for (const b of bodies) { world.remove(b.group); b.body.geometry.dispose(); b.edges?.geometry.dispose(); b.skin.dispose(); b.sheet.dispose(); b.ink.dispose(); } };
  const lit = new THREE.Mesh(new THREE.BufferGeometry(), glow); lit.visible = false; world.add(lit);
  const dot = new THREE.SphereGeometry(1, 16, 12), dotInk = new THREE.MeshBasicMaterial({ color: ORANGE, toneMapped: false, depthTest: false }), dots: THREE_.Mesh[] = [], addDot = () => { const m = new THREE.Mesh(dot, dotInk); m.visible = false; m.renderOrder = 3; world.add(m); dots.push(m); };
  const tape = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: ORANGE, toneMapped: false, depthTest: false })); tape.visible = false; tape.renderOrder = 2; tape.frustumCulled = false; world.add(tape);

  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = false; controls.minDistance = reach / 20; controls.maxDistance = reach * 40;
  const draw = () => { const size = camera.position.distanceTo(controls.target) * 0.006; for (const d of dots) d.scale.setScalar(size); renderer.render(scene, camera); };
  controls.addEventListener("change", draw);
  const view = (side: Side) => { controls.target.set(0, 0, 0); camera.position.set(...TURNS[side]).normalize().multiplyScalar((reach * 1.06) / Math.sin((14 * Math.PI) / 180) / Math.min(1, camera.aspect)); controls.update(); draw(); };
  let first = true;
  const fit = () => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false); if (first) { first = false; view("3d"); } draw(); };
  const canvas = renderer.domElement; canvas.className = "absolute inset-0 size-full cursor-grab active:cursor-grabbing"; canvas.style.touchAction = "none"; box.append(canvas);
  const watch = new ResizeObserver(fit); watch.observe(box); fit();

  const ray = new THREE.Raycaster(); let down: [number, number] | null = null, cutting = false;
  canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", (e) => {
    if (!down || e.button || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return; // it was a turn, not a click
    const r = canvas.getBoundingClientRect(), mouse = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2); ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(bodies.filter((b) => b.group.visible).map((b) => b.body), false).find((h) => !cutting || knife.distanceToPoint(h.point) >= 0); if (!hit?.face) return onHit(null);
    // A click close to a corner means the corner.
    const at = hit.point.clone(), shape = (hit.object as THREE_.Mesh).geometry.getAttribute("position"); let near = 12;
    for (const i of [hit.face.a, hit.face.b, hit.face.c]) { const v = new THREE.Vector3().fromBufferAttribute(shape, i).applyMatrix4(world.matrixWorld), s = v.clone().project(camera), far = Math.hypot(((s.x - mouse.x) * r.width) / 2, ((s.y - mouse.y) * r.height) / 2); if (far < near) { near = far; at.copy(v); } }
    world.worldToLocal(at).add(middle); onHit({ part: hit.object.userData.part as number, triangle: hit.faceIndex!, at: [at.x, at.y, at.z] });
  });
  return {
    view, turn(angle) { camera.position.sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle).add(controls.target); controls.update(); draw(); },
    zoom(by) { camera.position.sub(controls.target).multiplyScalar(by).clampLength(controls.minDistance, controls.maxDistance).add(controls.target); controls.update(); draw(); },
    /** Shows a changed part from the same place, so that the picture does not jump. */
    swap(parts, min, max) {
      clear(); const next = centre(min, max), shift = next.clone().sub(middle).applyEuler(world.rotation).negate(); middle = next; reach = long(min, max); bodies = build(parts);
      controls.target.add(shift); camera.position.add(shift); camera.near = reach / 100; camera.far = reach * 100; camera.updateProjectionMatrix(); controls.minDistance = reach / 20; controls.maxDistance = reach * 40; controls.update();
    },
    look({ drawing, hidden, chosen, face, cut, marks, loose }) {
      cutting = Boolean(cut);
      if (cut) { const n: Vec = [0, 0, 0]; n[cut.axis] = -1; knife.setFromNormalAndCoplanarPoint(new THREE.Vector3(...n), new THREE.Vector3(...middle.toArray().map((v, k) => (k === cut.axis ? cut.at - v : 0)) as Vec)); world.updateMatrixWorld(); knife.applyMatrix4(world.matrixWorld); }
      const planes = cut ? [knife] : null; inside.clippingPlanes = planes; glow.clippingPlanes = planes;
      bodies.forEach((b, i) => { b.group.visible = !hidden.has(i); b.body.material = drawing ? b.sheet : b.skin; b.back.visible = Boolean(cut); b.skin.color.copy(b.colour); b.skin.emissive.set(chosen === i && !face ? BLUE : "#000"); b.skin.emissiveIntensity = 0.35; b.skin.side = b.sheet.side = cut ? THREE.FrontSide : THREE.DoubleSide; b.sheet.color.set(chosen === i && !face ? "#cfdbfa" : "#fbfcfd"); b.ink.opacity = drawing ? 1 : 0.35; for (const m of [b.skin, b.sheet, b.ink]) { m.clippingPlanes = planes; m.needsUpdate = true; } });
      lit.visible = Boolean(face) && chosen !== null && !hidden.has(chosen);
      if (face && chosen !== null) { const from = bodies[chosen]!.body.geometry.getAttribute("position").array as Float32Array; lit.geometry.dispose(); lit.geometry = new THREE.BufferGeometry(); lit.geometry.setAttribute("position", new THREE.BufferAttribute(from.slice(face[0] * 9, (face[1] + 1) * 9), 3)); }
      while (dots.length < marks.length) addDot();
      dots.forEach((d, i) => { const m = marks[i]; d.visible = Boolean(m); if (m) d.position.set(...m).sub(middle); });
      tape.visible = marks.length === 2 && !loose; if (tape.visible) { tape.geometry.dispose(); tape.geometry = new THREE.BufferGeometry().setFromPoints(marks.map((m) => new THREE.Vector3(...m).sub(middle))); }
      draw();
    },
    close() { watch.disconnect(); controls.dispose(); light.dispose(); room.dispose(); clear(); for (const m of [inside, glow, dotInk, tape.material as THREE_.Material]) m.dispose(); lit.geometry.dispose(); tape.geometry.dispose(); dot.dispose(); renderer.dispose(); canvas.remove(); },
  };

  /** Round faces from a CAD file are shaded smoothly, and only within the face. */
  function smooth(flat: THREE_.BufferGeometry, p: Part) {
    const n = flat.getAttribute("normal") as THREE_.BufferAttribute, at = p.positions, sum = new Float32Array(at.length);
    for (let t = 0; t < p.index.length; t += 3) { const [a, b, c] = [p.index[t]! * 3, p.index[t + 1]! * 3, p.index[t + 2]! * 3], u = [at[b]! - at[a]!, at[b + 1]! - at[a + 1]!, at[b + 2]! - at[a + 2]!] as Vec, v = [at[c]! - at[a]!, at[c + 1]! - at[a + 1]!, at[c + 2]! - at[a + 2]!] as Vec, x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const i of [a, b, c]) for (let k = 0; k < 3; k++) sum[i + k]! += x[k]!; }
    p.index.forEach((i, at) => { const long = Math.hypot(sum[i * 3]!, sum[i * 3 + 1]!, sum[i * 3 + 2]!); if (long) n.setXYZ(at, sum[i * 3]! / long, sum[i * 3 + 1]! / long, sum[i * 3 + 2]! / long); });
  }
}

export function CadView({ parts, min, max, look, label, onHit, stageRef, steady = false }: { parts: Part[]; min: Vec; max: Vec; look: Look; label: string; onHit: (hit: Hit | null) => void; stageRef: Ref<CadStage>; /** keep the same view when the part changes */ steady?: boolean }) {
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), hit = useRef(onHit), now = useRef(look), [state, setState] = useState<"opening" | "ready" | "problem">("opening");
  useEffect(() => { hit.current = onHit; now.current = look; stage.current?.look(look); });
  useImperativeHandle(stageRef, () => ({ view: (s) => stage.current?.view(s), turn: (a) => stage.current?.turn(a), zoom: (b) => stage.current?.zoom(b) }), []);
  const made = useRef({ parts, min, max }), first = steady ? "steady" : parts;
  useEffect(() => { if (made.current.parts === parts) return; made.current = { parts, min, max }; if (steady && stage.current) { stage.current.swap(parts, min, max); stage.current.look(now.current); } }, [parts, min, max, steady]);
  useEffect(() => {
    let gone = false; const { parts, min, max } = made.current;
    show(box.current!, parts, min, max, (h) => hit.current(h)).then((s) => { if (gone) return s.close(); stage.current = s; if (made.current.parts !== parts) s.swap(made.current.parts, made.current.min, made.current.max); s.look(now.current); setState("ready"); }, () => { if (!gone) setState("problem"); });
    return () => { gone = true; stage.current?.close(); stage.current = null; };
  }, [first]);
  return <div ref={box} role="img" aria-label={label} data-state={state} className="drawing-grid relative h-[26rem] overflow-hidden lg:h-[36rem]">{state === "problem" && <p className="p-4">The 3D view did not open, because this computer has no 3D graphics here. The measurements still work.</p>}</div>;
}
