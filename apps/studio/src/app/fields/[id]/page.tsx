import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Glyph } from "@/components/glyph";
import { get } from "@/lib/api";
import { FIELDS } from "@/lib/fields";
import { WORKFLOW_GLYPH } from "@/lib/format";
import { LESSONS } from "@/lib/lessons";
import type { Tool, WorkflowInfo } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: FIELDS.find((f) => f.id === id)?.name };
}

function Group({ title, items }: { title: string; items: { href: string; name: string; about?: string; glyph: string }[] }) {
  if (!items.length) return null;
  return (
    <section className="space-y-3">
      <h2>{title}</h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((i) => <li key={i.href}><Link href={i.href} className="tile items-start"><Glyph tool={i.glyph} className="mt-0.5 h-8 w-12" /><span><span className="block font-medium">{i.name}</span>{i.about && <span className="block text-soft">{i.about}</span>}</span></Link></li>)}
      </ul>
    </section>
  );
}

export default async function FieldPage({ params }: Props) {
  const { id } = await params, field = FIELDS.find((f) => f.id === id);
  if (!field) notFound();
  const [tools, workflows] = await Promise.all([get<Tool[]>("/api/tools"), get<WorkflowInfo[]>("/api/workflows")]);
  return (
    <div className="space-y-8">
      <div className="max-w-prose space-y-2"><h1>{field.name}</h1><p>{field.about}</p></div>
      <Group title="Start here" items={[
        ...(field.boards ?? []).map(([href, name]) => ({ href, name, glyph: href === "/beam" ? "analyze_beam" : href === "/logic" ? "analyze_logic" : href === "/learn" || href === "/formulas" ? "calculate_symbolic" : "generate_firmware" })),
        ...workflows.filter((w) => field.workflows?.includes(w.id)).map((w) => ({ href: `/workflows/${w.id}`, name: w.name, about: `${w.steps.length} steps and a report`, glyph: WORKFLOW_GLYPH[w.id] ?? "" }))]} />
      <Group title="Tools" items={field.tools.flatMap((name) => tools.find((t) => t.name === name) ?? []).map((t) => ({ href: `/tools/${t.name}`, name: t.title, about: t.description, glyph: t.name }))} />
      <Group title="Learn the idea" items={field.lessons.flatMap((l) => LESSONS.find((x) => x.id === l) ?? []).map((l) => ({ href: `/learn/${l.id}`, name: l.title, glyph: l.tool ?? "simulate_circuit" }))} />
      <p><Link href="/tools">See every tool</Link></p>
    </div>
  );
}
