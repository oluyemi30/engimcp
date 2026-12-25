import Link from "next/link";
import { notFound } from "next/navigation";
import { ExecutionTable } from "@/components/execution-table";
import { ApiError, get } from "@/lib/api";
import type { Artifact, Execution, Project } from "@/lib/types";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const id = encodeURIComponent((await params).id);
  const project = await get<Project & { artifacts: Artifact[] }>(`/api/projects/${id}`).catch((e: unknown) => {
    if (e instanceof ApiError && (e.status === 404 || e.status === 422)) notFound();
    throw e;
  });
  const executions = await get<Execution[]>(`/api/executions?project_id=${id}&limit=100`);
  return (
    <div className="space-y-6">
      <div className="space-y-2"><h1>{project.name}</h1>{project.description && <p className="max-w-prose">{project.description}</p>}</div>
      <section className="panel space-y-3">
        <h2>Files</h2>
        {project.artifacts.length ? (
          <ul className="space-y-2">{project.artifacts.map((a) => (
            <li key={a.id}><a href={`/artifacts/${a.id}`} download={a.filename}>Download {a.filename}</a> <span className="number text-soft">{Math.max(1, Math.round(a.size / 1024))} KB</span></li>
          ))}</ul>
        ) : <p className="text-soft">Files that tools create for this project appear here.</p>}
      </section>
      <section className="panel space-y-3">
        <h2>History</h2>
        <ExecutionTable rows={executions} empty={<>Nothing has run in this project. <Link href="/tools">Choose a tool</Link> and save its result here.</>} />
      </section>
    </div>
  );
}
