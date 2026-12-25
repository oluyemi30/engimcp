import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContinueButton, PrintButton } from "@/components/buttons";
import { StatusWord } from "@/components/execution-table";
import { ResultSheet } from "@/components/result-sheet";
import { ApiError, get } from "@/lib/api";
import { onDate, words } from "@/lib/format";
import type { PlatformStatus, Project, WorkflowInfo, WorkflowRun } from "@/lib/types";

export const metadata: Metadata = { title: "Workflow report" };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const run = await get<WorkflowRun>(`/api/workflow-runs/${encodeURIComponent((await params).id)}`).catch((e: unknown) => {
    if (e instanceof ApiError && (e.status === 404 || e.status === 422)) notFound();
    throw e;
  });
  const [workflows, projects, status] = await Promise.all([get<WorkflowInfo[]>("/api/workflows"), get<Project[]>("/api/projects"), get<PlatformStatus>("/api/status")]);
  const w = workflows.find((x) => x.id === run.workflow_id), stopped = run.steps.find((s) => s.status === "error"), asked = run.steps.find((s) => s.status === "approval_required");
  const fields = w?.input_schema.properties ?? {};
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1>{w?.name ?? run.workflow_id}</h1>
          <p className="text-soft">Project: <Link href={`/projects/${run.project_id}`}>{projects.find((p) => p.id === run.project_id)?.name}</Link>, {onDate(run.created_at)}, EngiMCP {status.version}</p>
        </div>
        {run.status === "success" && <PrintButton />}
      </div>

      {stopped && <section role="alert" className="rounded-panel border border-red p-4 sm:p-5"><h2 className="text-red">It stopped at “{stopped.title}”</h2><p className="max-w-prose break-words">{stopped.note.charAt(0).toUpperCase() + stopped.note.slice(1)}. The later steps did not run.</p>{w && <p className="mt-2"><Link href={`/workflows/${w.id}`}>Change the inputs</Link></p>}</section>}
      {asked?.execution_id && <section className="space-y-3 rounded-panel border border-amber p-4 sm:p-5"><h2>“{asked.title}” needs your approval</h2><p><Link href={`/executions/${asked.execution_id}`}>Look at the call and decide</Link>, then come back here and continue.</p><ContinueButton id={run.id} /></section>}

      {run.conclusions.length > 0 && (
        <section aria-labelledby="answer" className="keep space-y-3 border-l-4 border-blue pl-4 sm:pl-6">
          <h2 id="answer">Answer</h2>
          <ul className="space-y-3">{run.conclusions.map((c) => (
            <li key={c.text}><p className="text-lg font-medium">{c.passed !== null && <span className={c.passed ? "text-green" : "text-red"}>{c.passed ? "Yes: " : "No: "}</span>}{c.text}</p><p className="text-soft">{c.detail.charAt(0).toUpperCase() + c.detail.slice(1)}.</p></li>
          ))}</ul>
          <p className="max-w-prose">This is a preliminary calculation, not a certified design. Have a qualified engineer review anything that affects safety.</p>
        </section>
      )}

      <section className="panel keep space-y-3">
        <h2>Inputs</h2>
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[16rem_1fr] print:grid-cols-[16rem_1fr]">{Object.entries(run.inputs).map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{words(k)}</dt><dd className="number">{String(v)}{typeof v === "number" && fields[k]?.["x-unit"] ? ` ${fields[k]["x-unit"]}` : ""}</dd></div>)}</dl>
      </section>

      {run.steps.map((s, i) => {
        const result = run.results?.[s.id];
        return (
          <section key={s.id} aria-labelledby={`step-${s.id}`} className="space-y-3">
            <h2 id={`step-${s.id}`} className="flex flex-wrap items-baseline gap-x-3">{i + 1}. {s.title} <span className="font-sans text-base font-normal"><StatusWord status={s.status} /></span></h2>
            {s.status === "skipped" && <p className="max-w-prose break-words text-soft">Not run: {s.note}. The answer above does not use it.</p>}
            {result && s.status === "success" && <ResultSheet data={s.unit ? { ...result, units: { ...result.units, value: s.unit } } : result} date={run.created_at} />}
          </section>
        );
      })}

      {w && (
        <section className="panel space-y-3">
          <h2>Basis and limits</h2>
          <ul className="max-w-prose list-disc space-y-1 pl-5">{w.basis.map((t) => <li key={t}>{t}</li>)}</ul>
          <h3 className="font-medium text-amber">Not included</h3>
          <ul className="max-w-prose list-disc space-y-1 pl-5">{w.limits.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
      )}
    </div>
  );
}
