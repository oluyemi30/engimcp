import type { Metadata } from "next";
import Link from "next/link";
import { Glyph } from "@/components/glyph";
import { get } from "@/lib/api";
import { STATUS_WORDS, when, WORKFLOW_GLYPH } from "@/lib/format";
import type { WorkflowInfo, WorkflowRun } from "@/lib/types";

export const metadata: Metadata = { title: "Workflows" };

export default async function Workflows() {
  const [workflows, runs] = await Promise.all([get<WorkflowInfo[]>("/api/workflows"), get<WorkflowRun[]>("/api/workflow-runs")]);
  return (
    <div className="space-y-8">
      <div className="max-w-prose space-y-2"><h1>Workflows</h1><p>A whole task from one form. Each step feeds the next, and the run stops when a check fails.</p></div>
      <ul className="grid gap-3 xl:grid-cols-3">
        {workflows.map((w) => (
          <li key={w.id}><Link href={`/workflows/${w.id}`} className="tile flex-col items-start gap-3">
            <Glyph tool={WORKFLOW_GLYPH[w.id] ?? ""} className="h-10 w-16" />
            <span className="font-display text-2xl font-semibold">{w.name}</span>
            <span className="text-soft">{w.description}</span>
          </Link></li>
        ))}
      </ul>
      <section className="panel space-y-3">
        <h2>Runs</h2>
        {runs.length === 0 ? <p className="text-soft">Finished runs appear here, each with a report that you can print.</p> : (
          <ul className="divide-y divide-line">{runs.map((r) => (
            <li key={r.id} className="flex flex-wrap gap-x-6 gap-y-1 py-2">
              <Link href={`/workflows/runs/${r.id}`}>{workflows.find((w) => w.id === r.workflow_id)?.name ?? r.workflow_id}</Link>
              <span className={r.status === "error" ? "text-red" : r.status === "waiting" ? "text-amber" : "text-green"}>{r.status === "error" ? "Stopped" : STATUS_WORDS[r.status]}</span>
              {r.conclusions.some((c) => c.passed === false) && <span className="text-red">Does not pass</span>}
              <span className="number text-soft">{when(r.created_at)}</span>
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}
