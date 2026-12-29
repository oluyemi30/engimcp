import type { Metadata } from "next";
import Link from "next/link";
import { Glyph } from "@/components/glyph";
import { SIMS } from "@/lib/lab";

export const metadata: Metadata = { title: "Simulations" };
const BOARDS = [
  ["/design", "Design a part", "Build a 3D part in steps, and save it as STEP or STL.", "generate_part"],
  ["/robot", "Robot Lab", "Move a real robot arm with real weight, and pick up blocks.", "calculate_arm_angles"],
  ["/circuit", "Circuits", "Draw a circuit with diodes, transistors and op-amps, and run it.", "simulate_circuit"], ["/logic", "Logic gates", "Switches, gates, flip-flops, counters and a clock.", "analyze_logic"], ["/beam", "Beams", "Drag supports and loads, and see the beam bend.", "analyze_beam"],
];

export default function LabPage() {
  const tile = (href: string, name: string, about: string, glyph: string) => <li key={href}><Link href={href} className="tile items-start"><Glyph tool={glyph} className="mt-0.5 h-8 w-12" /><span><span className="block font-medium">{name}</span><span className="block text-soft">{about}</span></span></Link></li>;
  return (
    <div className="space-y-8">
      <h1>Simulations</h1>
      <section className="space-y-3"><h2>Build your own</h2><ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{BOARDS.map(([href, name, about, glyph]) => tile(href!, name!, about!, glyph!))}</ul></section>
      <section className="space-y-3"><h2>Watch it move</h2><ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{SIMS.map((s) => tile(`/lab/${s.id}`, s.title, s.about, s.glyph))}</ul></section>
    </div>
  );
}
