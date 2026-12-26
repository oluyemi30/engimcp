import type { Metadata } from "next";
import Link from "next/link";
import { Glyph } from "@/components/glyph";
import { LESSONS } from "@/lib/lessons";

export const metadata: Metadata = { title: "Lessons" };

export default function Learn() {
  return (
    <div className="space-y-6">
      <div className="max-w-prose space-y-2"><h1>Lessons</h1><p>One idea at a time: move a slider, see what changes, work it out with the real tool, then practise. Teachers can <Link href="/learn/worksheet">print a worksheet</Link>.</p></div>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {LESSONS.map((l) => <li key={l.id}><Link href={`/learn/${l.id}`} className="tile items-start"><Glyph tool={l.tool ?? "simulate_circuit"} className="mt-0.5 h-8 w-12" /><span><span className="block font-medium">{l.title}</span><span className="block text-soft">{l.field}</span></span></Link></li>)}
      </ul>
    </div>
  );
}
