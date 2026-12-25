import type { Metadata } from "next";
import Link from "next/link";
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
          <h2 id={m.id} className="mb-2">{m.manifest?.name}</h2>
          <ul className="divide-y divide-slate border-y border-slate">
            {m.tools.map((t) => (
              <li key={t.name}>
                <Link href={`/tools/${t.name}`} className="grid gap-x-6 px-2 py-3 hover:bg-charcoal sm:grid-cols-[16rem_1fr]">
                  <span className="font-medium">{t.title}</span><span className="max-w-prose text-ash">{t.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
