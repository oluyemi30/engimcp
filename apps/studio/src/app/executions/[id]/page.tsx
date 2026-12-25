import Link from "next/link";
import { notFound } from "next/navigation";
import { ApprovalButtons, PrintButton } from "@/components/buttons";
import { StatusWord } from "@/components/execution-table";
import { Refresh } from "@/components/firmware";
import { ResultSheet } from "@/components/result-sheet";
import { ApiError, get } from "@/lib/api";
import { when, words } from "@/lib/format";
import type { Execution } from "@/lib/types";

const EFFECT: Record<string, string> = {
  generate_firmware: "It will run PlatformIO in the project folder. PlatformIO may download compilers and libraries, and it replaces the folder's old build. It uploads nothing to a board",
  inspect_devices: "It will read the names of the serial and USB devices on this computer. It opens none of them",
};

export default async function ExecutionPage({ params }: { params: Promise<{ id: string }> }) {
  const run = await get<Execution>(`/api/executions/${encodeURIComponent((await params).id)}`).catch((e: unknown) => {
    if (e instanceof ApiError && (e.status === 404 || e.status === 422)) notFound();
    throw e;
  });
  const waiting = run.status === "approval_required";
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-3"><h1>{words(run.tool)}</h1>{run.status === "success" && <PrintButton />}</div>
        <p className="text-soft">{run.result?.result?.succeeded === false ? <span className="font-medium text-red">Did not compile</span> : <StatusWord status={run.status} />}, {when(run.created_at)}{run.duration_ms !== null && `, took ${run.duration_ms < 10_000 ? `${run.duration_ms} ms` : `${Math.round(run.duration_ms / 1000)} s`}`}. {run.tool === "generate_firmware" ? <Link href={`/firmware/${run.arguments?.project}`}>Open firmware project</Link> : <Link href={`/projects/${run.project_id}`}>Open project</Link>}</p>
      </div>
      {waiting && (
        <section className="space-y-4 rounded-panel border border-amber p-4 sm:p-5">
          <h2>Approve this call?</h2>
          <p className="max-w-prose">{EFFECT[run.tool] ?? "It will create a file in the project"}, using exactly the inputs below.</p>
          <ApprovalButtons id={run.id} />
        </section>
      )}
      {run.status === "running" && (
        <section role="status" className="panel space-y-1">
          <h2>Running</h2>
          <p className="max-w-prose">{run.tool === "generate_firmware" ? "The first build for a board downloads its compiler, which can take several minutes. You can leave this page." : "You can leave this page. The result will be here."}</p>
          <Refresh />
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
