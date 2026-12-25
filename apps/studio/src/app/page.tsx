import Link from "next/link";
import { ExecutionTable } from "@/components/execution-table";
import { get } from "@/lib/api";
import type { Execution, Module, PlatformStatus, Project } from "@/lib/types";

export default async function Dashboard() {
  const [status, executions, modules, projects] = await Promise.all([
    get<PlatformStatus>("/api/status"), get<Execution[]>("/api/executions?limit=8"),
    get<Module[]>("/api/modules"), get<Project[]>("/api/projects"),
  ]);
  return (
    <div className="space-y-6">
      <h1>Workbench</h1>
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
          <section className="panel space-y-3">
            <h2>Engines</h2>
            <ul className="space-y-3">
              {status.engines.map((e) => (
                <li key={e.name}><span className="font-medium">{e.name}</span> <span className={e.available ? "text-green" : "text-amber"}>{e.available ? "found" : "missing"}</span><p className="break-words text-ash">{e.detail}</p></li>
              ))}
            </ul>
          </section>
          <section className="panel space-y-3">
            <h2>Modules</h2>
            <ul className="space-y-1">
              {modules.map((m) => <li key={m.id} className="flex justify-between gap-4"><span>{m.manifest?.name ?? m.id}</span><span className="text-ash">{m.status === "ready" ? `${m.tools.length} tools` : m.status}</span></li>)}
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
