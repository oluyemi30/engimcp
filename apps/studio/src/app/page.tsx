import Link from "next/link";
import { ExecutionTable } from "@/components/execution-table";
import { Glyph } from "@/components/glyph";
import { Workbench } from "@/components/workbench";
import { get } from "@/lib/api";
import { FIELDS } from "@/lib/fields";
import { WORKFLOW_GLYPH } from "@/lib/format";
import type { Execution, Module, PlatformStatus, Project, WorkflowInfo } from "@/lib/types";

const START = ["analyze_beam", "calculate_shaft", "calculate_pipe_flow", "simulate_circuit", "analyze_control_system", "calculate_symbolic"];

export default async function Dashboard() {
  const [status, executions, modules, projects, workflows] = await Promise.all([
    get<PlatformStatus>("/api/status"), get<Execution[]>("/api/executions?limit=8"),
    get<Module[]>("/api/modules"), get<Project[]>("/api/projects"), get<WorkflowInfo[]>("/api/workflows"),
  ]);
  const ready = modules.filter((m) => m.status === "ready").flatMap((m) => m.tools);
  const start = START.flatMap((name) => ready.find((t) => t.name === name) ?? []);
  return (
    <div className="space-y-6">
      <Workbench tools={start.map(({ name, title }) => ({ name, title }))}><Link href="/tools">See all {ready.length} tools</Link></Workbench>
      <section className="space-y-3">
        <h2>What do you do?</h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {FIELDS.map((f) => <li key={f.id}><Link href={`/fields/${f.id}`} className="tile"><Glyph tool={f.glyph} /><span className="font-medium">{f.name}</span></Link></li>)}
        </ul>
      </section>
      <section className="space-y-3">
        <h2>Do the whole job at once</h2>
        <ul className="grid gap-3 xl:grid-cols-3">
          {workflows.map((w) => <li key={w.id}><Link href={`/workflows/${w.id}`} className="tile items-start"><Glyph tool={WORKFLOW_GLYPH[w.id] ?? ""} className="mt-0.5 h-8 w-12" /><span><span className="block font-medium">{w.name}</span><span className="block text-soft">{w.steps.length} steps and a report</span></span></Link></li>)}
        </ul>
      </section>
      {status.awaiting_approval > 0 && (
        <p className="rounded-panel border border-amber p-4">
          <Link href="/executions?status=approval_required">{status.awaiting_approval} {status.awaiting_approval === 1 ? "call needs" : "calls need"} your approval</Link>
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <section className="panel space-y-3">
          <h2>Recent executions</h2>
          <ExecutionTable rows={executions} empty={<>Nothing has run yet. <Link href="/tools/calculate_resistor_value">Size an LED resistor</Link> to see a result.</>} />
        </section>
        <div className="space-y-6">
          <section className="rounded-panel border border-hub/60 p-4 sm:p-6">
            <h2>MCP Hub</h2>
            <p className="mt-1">Give your AI client more tools: CAD, KiCad, robots, notebooks and code.</p>
            <p className="mt-3"><Link href="/hub">Explore servers</Link></p>
          </section>
          <section className="panel space-y-3">
            <h2>Engines</h2>
            <ul className="space-y-3">
              {status.engines.map((e) => (
                <li key={e.name}><span className="font-medium">{e.name}</span> <span className={e.available ? "text-green" : "text-amber"}>{e.available ? "found" : "missing"}</span><p className="[overflow-wrap:anywhere] text-soft">{e.detail}</p></li>
              ))}
            </ul>
          </section>
          <section className="panel space-y-3">
            <h2>Modules</h2>
            <ul className="space-y-1">
              {modules.map((m) => <li key={m.id} className="flex justify-between gap-4"><span>{m.manifest?.name ?? m.id}</span><span className="text-soft">{m.status === "ready" ? `${m.tools.length} tools` : m.status}</span></li>)}
            </ul>
            <p><Link href="/modules">See modules</Link></p>
          </section>
          <section className="panel space-y-3">
            <h2>Projects</h2>
            <ul className="space-y-1">{projects.slice(0, 5).map((p) => <li key={p.id}><Link href={`/projects/${p.id}`}>{p.name}</Link></li>)}</ul>
          </section>
        </div>
      </div>
    </div>
  );
}
