import type { Metadata } from "next";
import Link from "next/link";
import { CircuitBoard } from "@/components/circuit-board";
import { get } from "@/lib/api";
import type { PlatformStatus, Project } from "@/lib/types";

export const metadata: Metadata = { title: "Circuit board" };

export default async function CircuitPage() {
  const [projects, status] = await Promise.all([get<Project[]>("/api/projects"), get<PlatformStatus>("/api/status")]);
  const engine = status.engines.find((e) => e.name === "ngspice");
  return (
    <div className="space-y-6">
      <h1>Circuits</h1>
      {engine && !engine.available && <p className="rounded-panel border border-amber p-4">ngspice was not found on this computer, so you can draw but not simulate. <a href="https://ngspice.sourceforge.io/download.html" target="_blank" rel="noreferrer">Install ngspice</a>, then load this page again. For DC circuits of resistors, <Link href="/tools/analyze_circuit">DC circuit analysis</Link> works without it.</p>}
      <CircuitBoard projectId={projects[0]?.id ?? ""} />
    </div>
  );
}
