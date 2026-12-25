// The MCP Hub as a machine room: the EngiMCP mark in the middle, and one small server for each listing.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const TAU = Math.PI * 2, V = (x, y, z) => new THREE.Vector3(x, y, z);
const COLORS = ["#ff7a3d", "#ffc933", "#3d8bff", "#2fd6c4", "#b98cff", "#ff6fa5"];

export function buildHubModel(parent, servers = 20) {
  const std = (color, roughness, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const dark = std("#16223a", 0.45, 0.5), shell = std("#2a3a5c", 0.35, 0.6), dummy = new THREE.Object3D();
  const add = (geometry, material, x, y, z, to = parent) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  for (const [r, h, y] of [[13.4, 0.5, -0.25], [4.2, 0.7, 0.35], [3.2, 0.5, 0.95]]) add(new THREE.CylinderGeometry(r, r + 0.25, h, 6), dark, 0, y, 0).rotation.y = Math.PI / 6;

  // The mark: an open hexagon, and the beam that slides out through the open side.
  const mark = new THREE.Group(); mark.position.y = 5.2; parent.add(mark);
  const white = std("#f4f7ff", 0.3, 0.1, { emissive: "#6f9cff", emissiveIntensity: 0.22 }), orange = std("#ff5a2b", 0.35, 0, { emissive: "#ff4a18", emissiveIntensity: 1.6 });
  const at = (x, y) => V((x - 32) * 0.105, (32 - y) * 0.105, 0), points = [[46, 21.6], [28, 11.2], [10, 21.6], [10, 42.4], [28, 52.8], [46, 42.4]].map(([x, y]) => at(x, y));
  const stick = (a, b, r, material, to) => { const m = add(new THREE.CapsuleGeometry(r, a.distanceTo(b), 8, 20), material, 0, 0, 0, to); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); return m; };
  points.slice(1).forEach((p, i) => stick(points[i], p, 0.36, white, mark));
  const beam = stick(at(20, 32), at(59, 32), 0.36, orange, mark), beamX = beam.position.x;

  const cores = [], paths = [], leds = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.07, 0.03), new THREE.MeshBasicMaterial({ toneMapped: false }), servers * 6), tint = new THREE.Color();
  leds.frustumCulled = false; parent.add(leds);
  for (let i = 0; i < servers; i++) {
    const inner = i < 8, count = inner ? 8 : servers - 8, k = inner ? i : i - 8, angle = (k / count) * TAU + (inner ? 0.2 : 0.42), r = inner ? 6.6 : 10.6, height = 1.7 + ((i * 7) % 5) * 0.34, color = COLORS[i % COLORS.length];
    const g = new THREE.Group(); g.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r); g.rotation.y = -angle + Math.PI / 2; parent.add(g);
    add(new RoundedBoxGeometry(1.35, height, 1.1, 3, 0.1), shell, 0, height / 2, 0, g);
    for (const z of [-0.565, 0.565]) add(new THREE.BoxGeometry(1.02, 0.1, 0.02), std(color, 0.4, 0, { emissive: color, emissiveIntensity: 1.7 }), 0, height - 0.24, z, g).castShadow = false;
    cores.push({ g, angle, height, color });
    const from = V(Math.cos(angle) * (r - 0.6), 0.5, Math.sin(angle) * (r - 0.6)), to = V(Math.cos(angle) * 2.3, 1.25, Math.sin(angle) * 2.3), curve = new THREE.QuadraticBezierCurve3(from, V(Math.cos(angle) * (r + 2.3) / 2, 2.5 + (inner ? 0 : 1), Math.sin(angle) * (r + 2.3) / 2), to);
    paths.push(curve); add(new THREE.TubeGeometry(curve, 30, 0.045, 6), std(color, 0.5, 0, { emissive: color, emissiveIntensity: 0.45 }), 0, 0, 0).castShadow = false;
  }
  const EACH = 3, pulses = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), servers * EACH); pulses.frustumCulled = false; parent.add(pulses);
  for (let i = 0; i < servers * EACH; i++) pulses.setColorAt(i, tint.set(COLORS[Math.floor(i / EACH) % COLORS.length]).lerp(new THREE.Color("#fff"), 0.35));
  const p = V(0, 0, 0);
  return (t) => {
    mark.rotation.y = Math.sin(t * 0.5) * 0.5; mark.position.y = 5.2 + Math.sin(t * 0.9) * 0.22; beam.position.x = beamX + Math.max(0, Math.sin(t * 1.3)) ** 6 * 0.7;
    orange.emissiveIntensity = 1.1 + Math.sin(t * 2.6) * 0.35;
    cores.forEach(({ g }, i) => { g.position.y = Math.max(0, Math.sin(t * 1.1 - i * 0.62)) ** 8 * 0.55; });
    for (let i = 0; i < servers * EACH; i++) { const k = Math.floor(i / EACH), u = (t * (0.28 + (k % 4) * 0.05) + (i % EACH) / EACH + k * 0.37) % 1; paths[k].getPoint(k % 3 ? u : 1 - u, p); dummy.position.copy(p); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0.5 + Math.sin(u * Math.PI)); dummy.updateMatrix(); pulses.setMatrixAt(i, dummy.matrix); }
    pulses.instanceMatrix.needsUpdate = true;
    cores.forEach(({ g, height, color }, i) => { for (let j = 0; j < 6; j++) {
      const n = i * 6 + j; dummy.position.set(-0.34 + (j % 3) * 0.34, height - 0.58 - Math.floor(j / 3) * 0.26, 0.565).applyQuaternion(g.quaternion).add(g.position); dummy.quaternion.copy(g.quaternion); dummy.scale.setScalar(1); dummy.updateMatrix(); leds.setMatrixAt(n, dummy.matrix);
      leds.setColorAt(n, tint.set(j % 3 ? "#8fd8ff" : color).multiplyScalar(Math.sin(t * (2 + (n % 5)) + n * 1.7) > -0.2 ? 1 : 0.12)); } });
    leds.instanceMatrix.needsUpdate = leds.instanceColor.needsUpdate = true;
  };
}
