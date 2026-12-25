// The Hub model by itself, for the top of the Hub page.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildHubModel } from "./hubmodel.js";

export function showHub(canvas, servers, still) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 1, 120), group = new THREE.Group(); scene.add(group);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.3;
  for (const [color, power, x, y, z] of [["#ff8a4d", 260, 6, 10, 10], ["#5a86ff", 420, -12, 9, 10], ["#ff6fa5", 160, 4, 6, -14]]) { const l = new THREE.PointLight(color, power, 50, 1.6); l.position.set(x, y, z); scene.add(l); }
  const move = buildHubModel(group, servers);
  let px = 0, py = 0, sx = 0, sy = 0, frame = 0, last = 0;
  const draw = (ms) => {
    const t = still ? 3 : ms / 1000, ease = Math.min(1, (ms - last) / 300); last = ms; sx += (px - sx) * ease; sy += (py - sy) * ease;
    move(t); group.rotation.y = still ? 0.3 : t * 0.12 + sx * 0.5;
    camera.position.set(0, 13 - sy * 4, 42); camera.lookAt(0, 2.6, 0); renderer.render(scene, camera);
  };
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 1.25 ? 37 : 30; camera.updateProjectionMatrix(); draw(performance.now()); };
  new ResizeObserver(size).observe(canvas); size();
  if (still) return;
  const loop = (ms) => { draw(ms); frame = requestAnimationFrame(loop); };
  addEventListener("pointermove", (e) => { px = (e.clientX / innerWidth) * 2 - 1; py = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  new IntersectionObserver(([e]) => { cancelAnimationFrame(frame); if (e.isIntersecting) { last = performance.now(); frame = requestAnimationFrame(loop); } }).observe(canvas);
}
