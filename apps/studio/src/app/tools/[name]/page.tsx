import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ToolForm } from "@/components/tool-form";
import { get } from "@/lib/api";
import { EXAMPLES } from "@/lib/examples";
import type { Project, Tool } from "@/lib/types";

type Props = { params: Promise<{ name: string }>; searchParams: Promise<{ project?: string }> };
const find = async (name: string) => (await get<Tool[]>("/api/tools")).find((t) => t.name === name);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await find((await params).name))?.title };
}

export default async function ToolPage({ params, searchParams }: Props) {
  const [tool, projects, { project }] = await Promise.all([find((await params).name), get<Project[]>("/api/projects"), searchParams]);
  if (!tool) notFound();
  return (
    <div className="space-y-6">
      <div className="max-w-prose space-y-2">
        <h1>{tool.title}</h1>
        <p>{tool.description}</p>
        {tool.limitations.length > 0 && <p className="text-soft">{tool.limitations.join(" ")}</p>}
      </div>
      <ToolForm key={tool.name} tool={tool} projects={projects} example={EXAMPLES[tool.name]} projectId={projects.find((p) => p.id === project)?.id} />
    </div>
  );
}
