import type { Metadata } from "next";
import Link from "next/link";
import { NewProject } from "@/components/buttons";
import { get } from "@/lib/api";
import type { Project } from "@/lib/types";

export const metadata: Metadata = { title: "Projects" };

export default async function Projects() {
  const projects = await get<Project[]>("/api/projects");
  return (
    <div className="space-y-6">
      <h1>Projects</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <ul className="divide-y divide-slate border-y border-slate">
          {projects.map((p) => (
            <li key={p.id}><Link href={`/projects/${p.id}`} className="flex justify-between gap-4 px-2 py-3 hover:bg-charcoal">
              <span><span className="font-medium">{p.name}</span>{p.description && <span className="block text-ash">{p.description}</span>}</span>
              <span className="number shrink-0 text-ash">{p.executions} {p.executions === 1 ? "execution" : "executions"}</span>
            </Link></li>
          ))}
        </ul>
        <NewProject />
      </div>
    </div>
  );
}
