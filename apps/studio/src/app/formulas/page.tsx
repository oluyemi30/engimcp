import type { Metadata } from "next";
import Link from "next/link";
import { CONCEPTS } from "@/lib/concepts";

export const metadata: Metadata = { title: "Formulas and ideas" };

export default async function Formulas({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q, q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "", need = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = CONCEPTS.filter((c) => need.every((w) => `${c.name} ${c.words} ${c.field}`.toLowerCase().includes(w)));
  return (
    <div className="space-y-8">
      <div className="max-w-prose space-y-2"><h1>Formulas and ideas</h1><p>What each one means in plain words, and the tool that works it out.</p></div>
      <form role="search" className="flex max-w-xl gap-2"><label htmlFor="q" className="sr-only">Find a formula</label><input id="q" name="q" type="search" defaultValue={q} placeholder="Such as torque" className="field" /><button className="button">Find</button></form>
      {!shown.length && <p>No formula matches “{q}”. <Link href="/formulas">Show all</Link></p>}
      {[...new Set(shown.map((c) => c.field))].map((field) => (
        <section key={field} className="space-y-3">
          <h2>{field}</h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {shown.filter((c) => c.field === field).map((c) => (
              <li key={c.id} id={c.id} className="panel space-y-2">
                <h3 className="text-lg font-semibold">{c.name}</h3>
                <p>{c.plain}</p>
                {c.formula && <p className="font-display text-xl font-semibold text-blue">{c.formula}</p>}
                {c.symbols && <p className="text-soft">{c.symbols}</p>}
                <p className="flex flex-wrap gap-x-5">{c.tool && <Link href={`/tools/${c.tool}`}>Work it out</Link>}{c.lesson && <Link href={`/learn/${c.lesson}`}>Lesson</Link>}</p>
              </li>))}
          </ul>
        </section>))}
    </div>
  );
}
