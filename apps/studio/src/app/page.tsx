import Link from "next/link";
import { ExecutionTable } from "@/components/execution-table";
import { Glyph } from "@/components/glyph";
import { get } from "@/lib/api";
import type { Execution, Module, PlatformStatus, Project } from "@/lib/types";

const START = ["calculate_resistor_value", "simulate_circuit", "analyze_circuit", "calculate_voltage_divider", "convert_units", "calculate_symbolic"];

export default async function Dashboard() {
  const [status, executions, modules, projects] = await Promise.all([
    get<PlatformStatus>("/api/status"), get<Execution[]>("/api/executions?limit=8"),
    get<Module[]>("/api/modules"), get<Project[]>("/api/projects"),
  ]);
  const ready = modules.filter((m) => m.status === "ready").flatMap((m) => m.tools);
  const start = START.flatMap((name) => ready.find((t) => t.name === name) ?? []);
  return (
    <div className="space-y-6">
      <section className="drawing-grid space-y-6 rounded-panel border border-slate p-5 sm:p-8">
        <h1>What are you working out?</h1>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {start.map((t) => <li key={t.name}><Link href={`/tools/${t.name}`} className="tile"><Glyph tool={t.name} className="h-8 w-12 text-ash" /><span className="font-medium">{t.title}</span></Link></li>)}
        </ul>
        <p><Link href="/tools">See all {ready.length} tools</Link></p>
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
