import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ToolForm } from "@/components/tool-form";
import { get } from "@/lib/api";
import type { Project, Tool, WorkflowInfo } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };
const find = async (id: string) => (await get<WorkflowInfo[]>("/api/workflows")).find((w) => w.id === id);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await find((await params).id))?.name };
}

export default async function WorkflowPage({ params }: Props) {
  const [w, projects] = await Promise.all([find((await params).id), get<Project[]>("/api/projects")]);
  if (!w) notFound();
  const form: Tool = { name: w.id, title: w.name, description: w.description, module_id: "", permissions: [], timeout_seconds: 0, read_only: true, limitations: [], input_schema: w.input_schema };
  return (
    <div className="space-y-6">
      <div className="max-w-prose space-y-2"><h1>{w.name}</h1><p>{w.description}</p></div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(20rem,30rem)_1fr]">
        <ToolForm tool={form} workflow={w.id} projects={projects} example={w.example} />
        <div className="space-y-6">
          <section className="panel space-y-3">
            <h2>What it does</h2>
            <ol className="list-decimal space-y-1 pl-5">{w.steps.map((s) => <li key={s.id}>{s.title}{s.optional && <span className="text-soft"> (when that program is installed)</span>}</li>)}</ol>
          </section>
          <section className="panel space-y-3">
            <h2>What it relies on</h2>
            <ul className="max-w-prose list-disc space-y-1 pl-5">{w.basis.map((t) => <li key={t}>{t}</li>)}</ul>
            <h3 className="font-medium text-amber">What it leaves out</h3>
            <ul className="max-w-prose list-disc space-y-1 pl-5">{w.limits.map((t) => <li key={t}>{t}</li>)}</ul>
          </section>
        </div>
      </div>
    </div>
  );
}
