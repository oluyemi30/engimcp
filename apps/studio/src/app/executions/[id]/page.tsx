import Link from "next/link";
import { notFound } from "next/navigation";
import { ApprovalButtons } from "@/components/buttons";
import { StatusWord } from "@/components/execution-table";
import { ResultSheet } from "@/components/result-sheet";
import { ApiError, get } from "@/lib/api";
import { when, words } from "@/lib/format";
import type { Execution } from "@/lib/types";

export default async function ExecutionPage({ params }: { params: Promise<{ id: string }> }) {
  const run = await get<Execution>(`/api/executions/${encodeURIComponent((await params).id)}`).catch((e: unknown) => {
    if (e instanceof ApiError && (e.status === 404 || e.status === 422)) notFound();
    throw e;
  });
  const waiting = run.status === "approval_required";
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1>{words(run.tool)}</h1>
        <p className="text-ash"><StatusWord status={run.status} />, {when(run.created_at)}{run.duration_ms !== null && `, took ${run.duration_ms} ms`}. <Link href={`/projects/${run.project_id}`}>Open project</Link></p>
      </div>
      {waiting && (
        <section className="space-y-4 rounded-panel border border-amber p-4 sm:p-5">
          <h2>Approve this call?</h2>
          <p className="max-w-prose">It will create a file in the project, using exactly the inputs below.</p>
          <ApprovalButtons id={run.id} />
        </section>
      )}
      {run.result && !waiting && <ResultSheet data={run.result} date={run.created_at} />}
      <section className="panel space-y-2">
        <h2>Inputs</h2>
        <pre tabIndex={0} className="max-h-[32rem] overflow-auto font-sans whitespace-pre-wrap break-words">{JSON.stringify(run.arguments, null, 2)}</pre>
      </section>
    </div>
  );
}
