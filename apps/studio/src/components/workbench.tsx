"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { View, World } from "@/world";
import { AskForm } from "./ask-form";
import { Glyph } from "./glyph";

/** The machine on the board that shows each kind of work. Algebra has none, so the board turns back into its drawing. */
const VIEW: Record<string, View> = {
  analyze_beam: "beam", calculate_shaft: "gears", calculate_pipe_flow: "pipes", simulate_circuit: "chip", analyze_control_system: "robot", calculate_symbolic: "plan",
};

// The scene takes about a second to prepare, so one is kept while the app is open.
let kept: { canvas: HTMLCanvasElement; world: Promise<World>; time: number } | null = null;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const prepare = () => {
  const canvas = document.createElement("canvas");
  canvas.className = "absolute inset-0 size-full";
  const world = document.fonts.load('600 20px "Barlow Semi Condensed"').then(() => import("@/world")).then((m) => m.createWorld(canvas, { small: innerWidth < 760, still: calm() }));
  return { canvas, world, time: 0 };
};

export function Workbench({ tools, children }: { tools: { name: string; title: string }[]; children: React.ReactNode }) {
  const stage = useRef<HTMLDivElement>(null), visit = useRef<(view: View) => void>(() => {});
  const [shown, setShown] = useState<"waiting" | "live" | "picture">("waiting");

  useEffect(() => {
    const box = stage.current!, scene = (kept ??= prepare());
    let world: World | undefined, id = 0, last = 0, seen = true, gone = false, count = 0, slow = 0, since = 0;
    const paint = (delta: number) => { scene.time += delta; world?.render(scene.time, delta); };
    const frame = (now: number) => {
      id = requestAnimationFrame(frame);
      const gap = last ? (now - last) / 1000 : 0.016;
      last = now;
      paint(Math.min(0.05, gap));
      // If this computer cannot keep up, draw fewer pixels until it can.
      since += gap;
      if (gap < 0.2 && since > 1.5) { slow += gap; if (++count === 30) { if (slow / 30 > 1 / 40) world?.lighter(); slow = count = 0; } }
    };
    // Nothing is drawn while the picture is out of sight or another window is in use. That saves the battery.
    const settle = () => {
      cancelAnimationFrame(id); last = 0;
      if (!world || gone || calm()) return;
      if (seen && !document.hidden && document.hasFocus()) id = requestAnimationFrame(frame); else paint(0);
    };
    const size = new ResizeObserver(() => { world?.resize(box.clientWidth, box.clientHeight); if (world) paint(calm() ? 1 : 0); });
    const sight = new IntersectionObserver(([e]) => { seen = e?.isIntersecting ?? true; settle(); });
    const move = (e: PointerEvent) => world?.pointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    const picture = () => { cancelAnimationFrame(id); gone = true; kept = null; scene.canvas.remove(); setShown("picture"); };
    scene.canvas.addEventListener("webglcontextlost", picture);
    scene.world.then((w) => {
      if (gone) return;
      world = w; box.append(scene.canvas); size.observe(box); sight.observe(box);
      visit.current = (view) => { w.visit(view); if (calm()) paint(1); };
      w.visit("all"); w.resize(box.clientWidth, box.clientHeight); paint(calm() ? 1 : 0); setShown("live"); settle();
    }, () => { if (!gone) picture(); });
    const clock = ["focus", "blur"] as const;
    clock.forEach((n) => window.addEventListener(n, settle)); document.addEventListener("visibilitychange", settle);
    if (matchMedia("(hover: hover) and (pointer: fine)").matches) window.addEventListener("pointermove", move);
    return () => {
      gone = true; cancelAnimationFrame(id); size.disconnect(); sight.disconnect(); visit.current = () => {};
      clock.forEach((n) => window.removeEventListener(n, settle)); document.removeEventListener("visibilitychange", settle); window.removeEventListener("pointermove", move);
      scene.canvas.removeEventListener("webglcontextlost", picture); scene.canvas.remove();
    };
  }, []);

  return (
    <section className="bench" aria-labelledby="ask">
      <div ref={stage} aria-hidden="true" className={`bench-stage ${shown}`} />
      <div className="relative z-[2] flex min-h-[21rem] flex-col p-5 sm:min-h-[27rem] sm:p-8"><h1 id="ask" className="max-w-[9ch] sm:text-6xl">What are you working out?</h1><div className="mt-auto"><AskForm big /></div></div>
      <ul className="relative grid gap-px border-t border-line bg-line sm:grid-cols-2 xl:grid-cols-3" onPointerLeave={() => visit.current("all")} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) visit.current("all"); }}>
        {tools.map((t) => (
          <li key={t.name}>
            <Link href={`/tools/${t.name}`} className="bench-tool" onPointerEnter={() => visit.current(VIEW[t.name] ?? "all")} onFocus={() => visit.current(VIEW[t.name] ?? "all")}>
              <Glyph tool={t.name} className="h-8 w-12" /><span className="font-medium">{t.title}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="relative border-t border-line bg-paper px-5 py-3 sm:px-8">{children}</div>
    </section>
  );
}
