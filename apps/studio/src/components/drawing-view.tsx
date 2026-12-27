"use client";

import { type Ref, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { boxOf, type Drawing, type Point, type Shape } from "@/lib/dxf";

export interface SheetStage { fit(): void; zoom(by: number): void }
interface Eye { x: number; y: number; k: number }

/** A flat drawing. Drag moves it, the wheel zooms, and a click gives the point, or the end of a line when one is close. */
export function DrawingView({ drawing, hidden, shape, marks, label, onPoint, stageRef }: { drawing: Drawing; hidden: ReadonlySet<string>; shape: Shape | null; marks: Point[]; label: string; onPoint: (p: Point) => void; stageRef: Ref<SheetStage> }) {
  const canvas = useRef<HTMLCanvasElement>(null), eye = useRef<Eye | null>(null), held = useRef<{ x: number; y: number; far: number } | null>(null);
  const lines = useMemo(() => drawing.lines.filter((l) => !hidden.has(l.layer)), [drawing, hidden]), labels = useMemo(() => drawing.labels.filter((l) => !hidden.has(l.layer)), [drawing, hidden]);
  const paint = useRef(() => {});
  useEffect(() => {
    const el = canvas.current!, c = el.getContext("2d")!, ink = getComputedStyle(el), hue = (n: string) => ink.getPropertyValue(`--color-${n}`).trim();
    const trace = (p: Point[], closed: boolean, at: (q: Point) => Point) => { p.forEach((q, i) => { const [x, y] = at(q); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); if (closed) c.closePath(); };
    paint.current = () => {
      const w = el.clientWidth, h = el.clientHeight, d = Math.min(devicePixelRatio, 2); if (!w || !h) return;
      if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d); }
      if (!eye.current) { const b = boxOf(drawing.lines), k = 0.88 * Math.min(w / (b.w || b.h || 1), h / (b.h || b.w || 1)); eye.current = { x: b.x + b.w / 2, y: b.y + b.h / 2, k }; }
      const { x, y, k } = eye.current, at = ([u, v]: Point): Point => [w / 2 + (u - x) * k, h / 2 - (v - y) * k];
      c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); c.lineJoin = "round";
      if (shape) { c.beginPath(); for (const p of [shape.outline, ...shape.holes]) trace(p, true, at); c.fillStyle = hue("blue"); c.globalAlpha = 0.14; c.fill("evenodd"); c.globalAlpha = 1; }
      for (const note of [false, true]) { c.beginPath(); for (const l of lines) if (Boolean(l.note) === note) trace(l.points, l.closed, at); c.strokeStyle = hue(note ? "soft" : "ink"); c.lineWidth = note ? 1 : 1.75; c.stroke(); }
      c.fillStyle = hue("soft"); for (const l of labels) { const size = l.height * k * 1.35; if (size < 4 || size > 400) continue; const [u, v] = at(l.at); c.save(); c.translate(u, v); c.rotate((-l.angle * Math.PI) / 180); c.font = `${size}px Barlow, sans-serif`; c.fillText(l.text, 0, 0); c.restore(); }
      if (marks.length) { c.strokeStyle = c.fillStyle = hue("orange"); c.lineWidth = 2.5; c.beginPath(); trace(marks, false, at); c.stroke(); for (const m of marks) { const [u, v] = at(m); c.beginPath(); c.arc(u, v, 5, 0, 7); c.fill(); } }
    };
    paint.current(); const watch = new ResizeObserver(() => paint.current()); watch.observe(el); return () => watch.disconnect();
  }, [drawing, lines, labels, shape, marks]);
  useEffect(() => {
    const el = canvas.current!; // React's own wheel listener cannot stop the page from scrolling
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); closer(Math.exp(e.deltaY * 0.0015), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); };
    el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel);
  }, []);
  function closer(by: number, dx = 0, dy = 0) { const e = eye.current; if (!e) return; const k = e.k / by; eye.current = { x: e.x + dx / e.k - dx / k, y: e.y - dy / e.k + dy / k, k }; paint.current(); }
  useImperativeHandle(stageRef, () => ({ fit() { eye.current = null; paint.current(); }, zoom: (by) => closer(by) }), []);
  function click(e: React.PointerEvent) {
    const r = canvas.current!.getBoundingClientRect(), v = eye.current!, p: Point = [v.x + (e.clientX - r.left - r.width / 2) / v.k, v.y - (e.clientY - r.top - r.height / 2) / v.k]; let best = p, near = 11 / v.k;
    for (const l of lines) if (!l.note) for (const q of l.points) { const far = Math.hypot(q[0] - p[0], q[1] - p[1]); if (far < near) { near = far; best = q; } }
    onPoint(best);
  }
  return (
    <div role="img" aria-label={label} className="drawing-grid relative h-[26rem] overflow-hidden lg:h-[36rem]">
      <canvas ref={canvas} className="absolute inset-0 size-full cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); held.current = { x: e.clientX, y: e.clientY, far: 0 }; }}
        onPointerMove={(e) => { const h = held.current, v = eye.current; if (!h || !v) return; const dx = e.clientX - h.x, dy = e.clientY - h.y; held.current = { x: e.clientX, y: e.clientY, far: h.far + Math.hypot(dx, dy) }; if (held.current.far > 4) { eye.current = { ...v, x: v.x - dx / v.k, y: v.y + dy / v.k }; paint.current(); } }}
        onPointerUp={(e) => { const h = held.current; held.current = null; if (h && h.far <= 4) click(e); }} />
    </div>
  );
}
