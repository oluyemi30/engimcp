"use client";

import Link from "next/link";
import type * as THREE_ from "three";
import { useEffect, useRef, useState } from "react";

type Look = "solid" | "drawing";
interface Stage { look(name: Look): void; turn(angle: number): void; close(): void }

/** Shows an STL file that a tool made. Sizes are measured from the file itself, in the millimetres that the part tool writes. */
async function show(box: HTMLElement, id: string, calm: boolean): Promise<{ stage: Stage; size: string }> {
  const reply = await fetch(`/artifacts/${encodeURIComponent(id)}`);
  if (!reply.ok) throw new Error(await reply.text());
  const [THREE, { STLLoader }, { OrbitControls }, { RoomEnvironment }, data] = await Promise.all([
    import("three"), import("three/addons/loaders/STLLoader.js"), import("three/addons/controls/OrbitControls.js"), import("three/addons/environments/RoomEnvironment.js"), reply.arrayBuffer(),
  ]);
  const shape = new STLLoader().parse(data);
  shape.computeBoundingBox();
  const size = shape.boundingBox!.getSize(new THREE.Vector3()), reach = size.length() / 2;
  if (!(reach > 0)) throw new Error("The file has no shape in it.");
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, reach / 50, reach * 50), room = new THREE.PMREMGenerator(renderer), light = room.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environment = light;
  const sun = new THREE.DirectionalLight("#fff6e8", 1.6); sun.position.set(-1, 2, 1.4); scene.add(sun);
  shape.center().rotateX(-Math.PI / 2); // in the file, z is up
  const steel = new THREE.MeshStandardMaterial({ color: "#c6ced5", metalness: 0.6, roughness: 0.38, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const sheet = new THREE.MeshBasicMaterial({ color: "#fbfcfd", toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const body = new THREE.Mesh<THREE_.BufferGeometry, THREE_.Material>(shape, steel), ink = new THREE.LineBasicMaterial({ color: "#23418f", toneMapped: false, transparent: true, opacity: 0.35 }), edges = new THREE.LineSegments(new THREE.EdgesGeometry(shape, 24), ink);
  scene.add(body, edges);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false; controls.enableZoom = false; controls.enableDamping = !calm; // the wheel still scrolls the page
  const draw = () => renderer.render(scene, camera);
  let turnId = 0, idle = 0;
  const frame = () => { const moved = controls.update(); draw(); idle = moved ? 0 : idle + 1; turnId = idle < 20 ? requestAnimationFrame(frame) : 0; };
  const wake = () => { idle = 0; if (!turnId) turnId = requestAnimationFrame(frame); };
  controls.addEventListener("change", wake); controls.addEventListener("start", wake);
  const fit = () => {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    const away = camera.position.clone().normalize(); if (!away.lengthSq()) away.set(0.75, 0.62, 1).normalize();
    camera.aspect = w / h; camera.position.copy(away.multiplyScalar((reach * 1.08) / Math.sin(Math.PI / 12) / Math.min(1, camera.aspect))); camera.updateProjectionMatrix(); renderer.setSize(w, h, false); controls.update(); draw();
  };
  renderer.domElement.className = "absolute inset-0 size-full cursor-grab active:cursor-grabbing";
  renderer.domElement.style.touchAction = "pan-y";
  box.append(renderer.domElement);
  const watch = new ResizeObserver(fit); watch.observe(box); fit();
  const mm = (v: number) => String(Number(v.toFixed(2)));
  return {
    size: `${mm(size.x)} × ${mm(size.y)} × ${mm(size.z)} mm`,
    stage: {
      look(name) { body.material = name === "solid" ? steel : sheet; ink.opacity = name === "solid" ? 0.35 : 1; draw(); },
      turn(angle) { camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle); controls.update(); draw(); },
      close() { cancelAnimationFrame(turnId); watch.disconnect(); controls.dispose(); light.dispose(); room.dispose(); shape.dispose(); edges.geometry.dispose(); for (const m of [steel, sheet, ink]) m.dispose(); renderer.dispose(); renderer.domElement.remove(); },
    },
  };
}

export function PartView({ id, filename }: { id: string; filename: string }) {
  const box = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null);
  const [look, setLook] = useState<Look>("solid"), [size, setSize] = useState(""), [problem, setProblem] = useState(false);
  useEffect(() => {
    let gone = false;
    show(box.current!, id, matchMedia("(prefers-reduced-motion: reduce)").matches).then((made) => {
      if (gone) { made.stage.close(); return; }
      stage.current = made.stage; setSize(made.size);
    }, () => { if (!gone) setProblem(true); });
    return () => { gone = true; stage.current?.close(); stage.current = null; };
  }, [id]);
  const pick = (name: Look) => { setLook(name); stage.current?.look(name); };
  if (problem) return <p className="mb-3 text-soft">The 3D view did not open. You can still download the files.</p>;
  return (
    <figure className="mb-3 overflow-hidden rounded-panel border border-line print:hidden">
      <div ref={box} role="img" aria-label={size ? `3D view of ${filename}, ${size}` : `3D view of ${filename}`} className="drawing-grid relative h-72 sm:h-96" />
      <figcaption className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper p-3 text-base">
        <span className="number font-medium">{size || "Opening the part"}</span>
        <span className="flex flex-wrap gap-2">
          {(["solid", "drawing"] as const).map((name) => <button key={name} type="button" disabled={!size} aria-pressed={look === name} onClick={() => pick(name)} className="button aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper">{name === "solid" ? "Solid" : "Drawing"}</button>)}
          <Link href={`/cad?file=${encodeURIComponent(id)}&name=${encodeURIComponent(filename)}`} className="button">Measure it</Link>
          <button type="button" className="button" disabled={!size} aria-label="Turn left" onClick={() => stage.current?.turn(-Math.PI / 8)}>←</button>
          <button type="button" className="button" disabled={!size} aria-label="Turn right" onClick={() => stage.current?.turn(Math.PI / 8)}>→</button>
        </span>
      </figcaption>
    </figure>
  );
}
