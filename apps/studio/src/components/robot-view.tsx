import type * as THREE_ from "three";
import type { Rig, V3 } from "@/lib/robot";

export type RobotSide = "3d" | "side" | "top";
export interface RobotStage { draw(): void; view(side: RobotSide): void; turn(angle: number): void; zoom(by: number): void; mark(joint: number | null): void; close(): void }
const FROM: Record<RobotSide, V3> = { "3d": [0.75, 0.55, 1], side: [0, 0.12, 1], top: [0, 1, 0.001] };

/** Draws the arm from the shapes in the physics engine, so the picture and the simulation cannot disagree. */
export async function robotStage(box: HTMLElement, rig: Rig): Promise<RobotStage> {
  const [THREE, { OrbitControls }, { RoomEnvironment }, { toCreasedNormals }] = await Promise.all([import("three"), import("three/addons/controls/OrbitControls.js"), import("three/addons/environments/RoomEnvironment.js"), import("three/addons/utils/BufferGeometryUtils.js")]);
  const { model, data, robot } = rig, size = robot.reach;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, size / 50, size * 60), room = new THREE.PMREMGenerator(renderer), light = room.fromScene(new RoomEnvironment(), 0.03).texture; scene.environment = light; scene.environmentIntensity = 0.75;
  const sun = new THREE.DirectionalLight("#fff6e8", 1.7); sun.position.set(-0.6 * size, 2.4 * size, 1.1 * size); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = size * 0.004; Object.assign(sun.shadow.camera, { left: -1.5 * size, right: 1.5 * size, top: 1.5 * size, bottom: -1.5 * size, near: 0.1 * size, far: 6 * size }); scene.add(sun);
  const trash: { dispose(): void }[] = [light, room, renderer], keep = <T extends { dispose(): void }>(x: T) => { trash.push(x); return x; };
  const world = new THREE.Group(); world.rotation.x = -Math.PI / 2; scene.add(world); // the engine has z up
  const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(8 * size, 8 * size)), keep(new THREE.ShadowMaterial({ opacity: 0.22 }))); floor.receiveShadow = true; world.add(floor);
  const grid = new THREE.GridHelper(4 * size, 40, "#aab6c0", "#ccd5db"); grid.position.y = -size * 0.001; scene.add(grid); keep(grid.geometry); keep(grid.material);

  const box_ = model.geom_type as Int32Array, groups = model.geom_group as Int32Array, shapes: { mesh: THREE_.Mesh; geom: number }[] = [];
  for (let i = 0; i < model.ngeom; i++) {
    if (groups[i] !== 2 && groups[i] !== 1) continue; // the other groups are the plain shapes for contact
    let shape: THREE_.BufferGeometry; const m = model.geom_dataid[i] as number;
    if (m >= 0) {
      const v = model.mesh_vertadr[m] as number, f = model.mesh_faceadr[m] as number, raw = new THREE.BufferGeometry();
      raw.setAttribute("position", new THREE.BufferAttribute((model.mesh_vert as Float32Array).slice(v * 3, (v + (model.mesh_vertnum[m] as number)) * 3), 3));
      raw.setIndex([...(model.mesh_face as Int32Array).slice(f * 3, (f + (model.mesh_facenum[m] as number)) * 3)]); shape = toCreasedNormals(raw, 0.6); raw.dispose();
    } else { const s = (model.geom_size as Float64Array).slice(i * 3, i * 3 + 3); shape = new THREE.BoxGeometry(s[0]! * 2, s[1]! * 2, s[2]! * 2); if (box_[i] !== 6) continue; }
    const skin = model.geom_matid[i] as number, c = skin >= 0 ? (model.mat_rgba as Float32Array).slice(skin * 4, skin * 4 + 3) : (model.geom_rgba as Float32Array).slice(i * 4, i * 4 + 3);
    const mesh = new THREE.Mesh(keep(shape), keep(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(c[0]!, c[1]!, c[2]!, THREE.SRGBColorSpace), roughness: 0.5, metalness: 0.08 }))); mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; world.add(mesh); shapes.push({ mesh, geom: i });
  }
  const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(size * 0.085, size * 0.006, 12, 48)), keep(new THREE.MeshBasicMaterial({ color: "#1b4fd8", toneMapped: false, depthTest: false, transparent: true, opacity: 0.9 }))); ring.visible = false; ring.renderOrder = 3; world.add(ring);
  let marked: number | null = null;

  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = false; controls.minDistance = size * 0.6; controls.maxDistance = size * 9; controls.maxPolarAngle = Math.PI / 2 - 0.02;
  const draw = () => {
    const at = data.geom_xpos as Float64Array, r = data.geom_xmat as Float64Array;
    for (const { mesh, geom: g } of shapes) mesh.matrix.set(r[g * 9]!, r[g * 9 + 1]!, r[g * 9 + 2]!, at[g * 3]!, r[g * 9 + 3]!, r[g * 9 + 4]!, r[g * 9 + 5]!, at[g * 3 + 1]!, r[g * 9 + 6]!, r[g * 9 + 7]!, r[g * 9 + 8]!, at[g * 3 + 2]!, 0, 0, 0, 1);
    if (marked !== null) { const { at: p, axis } = rig.axis(marked); ring.position.set(...p); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...axis)); }
    renderer.render(scene, camera);
  };
  controls.addEventListener("change", draw);
  const view = (side: RobotSide) => { controls.target.set(size * 0.3, size * 0.3, 0); camera.position.set(...FROM[side]).normalize().multiplyScalar((size * 0.72) / Math.sin((15 * Math.PI) / 180) / Math.min(1, camera.aspect)).add(controls.target); controls.update(); draw(); };
  const canvas = renderer.domElement; canvas.className = "absolute inset-0 size-full cursor-grab active:cursor-grabbing"; canvas.style.touchAction = "none"; box.append(canvas);
  let first = true;
  const fit = () => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false); if (first) { first = false; view("3d"); } draw(); };
  const watch = new ResizeObserver(fit); watch.observe(box); fit();
  return {
    draw, view, mark(j) { marked = j; ring.visible = j !== null; draw(); },
    turn(angle) { camera.position.sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle).add(controls.target); controls.update(); draw(); },
    zoom(by) { camera.position.sub(controls.target).multiplyScalar(by).clampLength(controls.minDistance, controls.maxDistance).add(controls.target); controls.update(); draw(); },
    close() { watch.disconnect(); controls.dispose(); for (const t of trash.reverse()) t.dispose(); canvas.remove(); },
  };
}
