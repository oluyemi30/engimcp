import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lab } from "@/components/lab";
import { get } from "@/lib/api";
import { SIMS } from "@/lib/lab";
import type { Project } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: SIMS.find((s) => s.id === id)?.title };
}

export default async function SimPage({ params }: Props) {
  const [{ id }, projects] = await Promise.all([params, get<Project[]>("/api/projects")]), sim = SIMS.find((s) => s.id === id);
  if (!sim) notFound();
  return <div className="space-y-6"><div className="max-w-prose space-y-2"><h1>{sim.title}</h1><p>{sim.about}</p></div><Lab key={id} id={sim.id} projectId={projects[0]?.id ?? ""} /><p><Link href="/lab">All simulations</Link></p></div>;
}
