import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BuildButton, Refresh, RemoveFirmware } from "@/components/firmware";
import { ApiError, get } from "@/lib/api";
import { quantity, STATUS_WORDS, when } from "@/lib/format";
import type { Firmware, FirmwareCheck, FirmwareProject, Project, ToolResult } from "@/lib/types";

type Props = { params: Promise<{ name: string }>; searchParams: Promise<{ file?: string }> };
const TONE = { error: "text-red", warning: "text-amber", info: "text-soft" };
const LABEL = { error: "Error", warning: "Warning", info: "Note" };
const kilobytes = (bytes: number | null) => (bytes === null ? "" : `${Number((bytes / 1024).toFixed(1))} KB`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await params).name };
}

export default async function FirmwareProjectPage({ params, searchParams }: Props) {
  const [{ name }, { file }] = await Promise.all([params, searchParams]);
  const [data, projects] = await Promise.all([
    get<Firmware>(`/api/firmware/${encodeURIComponent(name)}`).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }),
    get<Project[]>("/api/projects"),
  ]);
  const project = data.project.result as unknown as FirmwareProject | null;
  const check = data.check.result as unknown as FirmwareCheck | null;
  const source = file && project ? await get<ToolResult>(`/api/firmware/${encodeURIComponent(name)}/source?file=${encodeURIComponent(file)}`) : null;
  const text = source?.result as { text: string; first_line: number; last_line: number; total_lines: number } | null | undefined;
  const problem = data.project.error ?? data.check.error;
  return (
    <div className="space-y-6">
      {data.builds.some((b) => b.status === "running") && <Refresh />}
      <div className="max-w-prose space-y-1">
        <h1>{data.name}</h1>
        {project?.description && <p>{project.description}</p>}
        <p className="text-soft [overflow-wrap:anywhere]">{data.folder}</p>
      </div>
      {problem && <div role="alert" className="panel space-y-1"><h2 className="text-red">This project could not be read</h2><p className="max-w-prose break-words">{problem.message}</p></div>}

      {check && (
        <section className="panel space-y-3">
          <h2>Checks before building</h2>
          {check.findings.length === 0 && <p>No problem was found. Only a build shows whether the code compiles.</p>}
          <ul className="space-y-2">
            {check.findings.map((f, i) => (
              <li key={i} className="grid gap-x-4 sm:grid-cols-[6rem_1fr]"><span className={`font-medium ${TONE[f.severity]}`}>{LABEL[f.severity]}</span><span className="max-w-prose break-words">{f.environment && <span className="text-soft">{f.environment}: </span>}{f.message}</span></li>
            ))}
          </ul>
        </section>
      )}

      {project?.environments.map((e) => (
        <section key={e.name} aria-labelledby={`env-${e.name}`} className="panel grid gap-6 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-3">
            <h2 id={`env-${e.name}`}>{e.name}{e.is_default && <span className="font-sans text-base font-normal text-soft"> (default)</span>}</h2>
            <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[9rem_1fr] [&>dt]:text-soft">
              <dt>Board</dt><dd>{e.board ? e.board.name : e.board_id ?? "Not given"}</dd>
              {e.board?.mcu && <><dt>Processor</dt><dd className="number">{e.board.mcu.toUpperCase()}{e.board.clock_hz ? `, ${quantity(e.board.clock_hz, "Hz")}` : ""}</dd></>}
              {e.board?.flash_bytes && <><dt>Memory</dt><dd className="number">{kilobytes(e.board.flash_bytes)} flash, {kilobytes(e.board.ram_bytes)} RAM</dd></>}
              <dt>Platform</dt><dd className="break-words">{e.platform ?? "Not given"}</dd>
              <dt>Framework</dt><dd>{e.frameworks.join(", ") || "None"}</dd>
              <dt>Libraries</dt><dd className="break-words">{e.dependencies.map((d) => (d.version ? `${d.name} ${d.version}` : d.name)).join(", ") || "None"}</dd>
              {e.build_flags.length > 0 && <><dt>Build flags</dt><dd className="break-words">{e.build_flags.join(" ")}</dd></>}
            </dl>
          </div>
          <BuildButton project={data.name} environment={e.name} commands={e.runs_project_code} savedTo={projects[0]?.id ?? ""}
            ready={!check?.findings.some((f) => f.severity === "error" && (f.environment === null || f.environment === e.name))} />
        </section>
      ))}

      {data.builds.length > 0 && (
        <section className="panel space-y-3">
          <h2>Builds</h2>
          <ul className="divide-y divide-line">
            {data.builds.map((b) => (
              <li key={b.id} className="flex flex-wrap gap-x-6 gap-y-1 py-2">
                <Link href={`/executions/${b.id}`}>{b.environment}</Link>
                <span className={`font-medium ${b.succeeded ? "text-green" : b.succeeded === false || b.status === "error" ? "text-red" : "text-amber"}`}>{b.succeeded === null ? STATUS_WORDS[b.status] ?? b.status : b.succeeded ? "Compiled" : "Did not compile"}</span>
                <span className="number text-soft">{when(b.created_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {project && (
        <section id="source" className="panel grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <div className="space-y-2">
            <h2>Source</h2>
            <ul tabIndex={0} aria-label="Source files" className="max-h-96 overflow-auto">
              {project.source_files.map((f) => (
                <li key={f.file}><Link href={`/firmware/${data.name}?file=${encodeURIComponent(f.file)}#source`} scroll={false} aria-current={f.file === file ? "true" : undefined} className={`flex min-h-9 items-center break-all ${f.file === file ? "font-medium text-green" : "underline decoration-edge underline-offset-4 hover:decoration-blue"}`}>{f.file}</Link></li>
              ))}
            </ul>
          </div>
          {source?.error ? <p role="alert" className="text-red">{source.error.message}</p>
            : text ? (
              <div className="min-w-0">
                <p className="number mb-2 text-soft">{file}, {text.total_lines} lines{text.last_line < text.total_lines && `. The first ${text.last_line} are shown`}</p>
                <pre tabIndex={0} aria-label={file} className="max-h-[36rem] overflow-auto rounded-panel bg-day p-4 font-mono text-[0.9375rem] leading-relaxed">{text.text}</pre>
              </div>
            ) : <p className="text-soft">Choose a file to read it.</p>}
        </section>
      )}
      <RemoveFirmware name={data.name} />
    </div>
  );
}
