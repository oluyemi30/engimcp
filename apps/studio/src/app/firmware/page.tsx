import type { Metadata } from "next";
import Link from "next/link";
import { AddFirmware } from "@/components/firmware";
import { get } from "@/lib/api";
import type { Module } from "@/lib/types";

export const metadata: Metadata = { title: "Firmware" };

export default async function FirmwarePage() {
  const [projects, modules] = await Promise.all([get<{ name: string; folder: string }[]>("/api/firmware"), get<Module[]>("/api/modules")]);
  const embedded = modules.find((m) => m.id === "engimcp.embedded");
  const platformio = embedded?.requirements.find((r) => r.name === "platformio");
  return (
    <div className="space-y-6">
      <div className="max-w-prose space-y-2">
        <h1>Firmware</h1>
        <p>Check and compile PlatformIO projects. EngiMCP never uploads to a board: you do that yourself, with PlatformIO.</p>
      </div>
      {embedded?.status !== "ready" ? (
        <p className="rounded-panel border border-amber p-4">The embedded systems module is off. <Link href="/modules">Open modules</Link></p>
      ) : platformio && !platformio.available && (
        <p className="rounded-panel border border-amber p-4">PlatformIO was not found on this computer. <a href="https://docs.platformio.org/en/latest/core/installation/index.html" target="_blank" rel="noreferrer">Install PlatformIO Core</a>, then load this page again.</p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        {projects.length ? (
          <ul className="divide-y divide-slate border-y border-slate">
            {projects.map((p) => (
              <li key={p.name}><Link href={`/firmware/${p.name}`} className="block px-2 py-3 hover:bg-charcoal"><span className="block font-medium">{p.name}</span><span className="block text-ash [overflow-wrap:anywhere]">{p.folder}</span></Link></li>
            ))}
          </ul>
        ) : <p className="text-ash">No project yet. Add the folder of a PlatformIO project to inspect it.</p>}
        <AddFirmware />
      </div>
      {embedded?.status === "ready" && <p><Link href="/tools/inspect_devices">See which boards are connected</Link></p>}
    </div>
  );
}
