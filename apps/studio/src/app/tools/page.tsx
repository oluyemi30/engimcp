import type { Metadata } from "next";
import Link from "next/link";
import { Glyph } from "@/components/glyph";
import { get } from "@/lib/api";
import type { Module } from "@/lib/types";

export const metadata: Metadata = { title: "Tools" };

export default async function Tools() {
  const modules = (await get<Module[]>("/api/modules")).filter((m) => m.status === "ready");
  return (
    <div className="space-y-8">
      <h1>Tools</h1>
      {!modules.length && <p>Every module is off. <Link href="/modules">Turn one on</Link></p>}
      {modules.map((m) => (
        <section key={m.id} aria-labelledby={m.id}>
          <h2 id={m.id} className="mb-3">{m.manifest?.name}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {m.tools.map((t) => (
              <li key={t.name}>
                <Link href={`/tools/${t.name}`} className="tile items-start">
                  <Glyph tool={t.name} className="mt-0.5 h-8 w-12 text-ash" />
                  <span><span className="block font-medium">{t.title}</span><span className="block text-ash">{t.description}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
