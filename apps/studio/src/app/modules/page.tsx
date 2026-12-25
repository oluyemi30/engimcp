import type { Metadata } from "next";
import { ModuleSwitch } from "@/components/buttons";
import { get } from "@/lib/api";
import { words } from "@/lib/format";
import type { Module } from "@/lib/types";

export const metadata: Metadata = { title: "Modules" };

export default async function Modules() {
  const modules = await get<Module[]>("/api/modules");
  return (
    <div className="space-y-6">
      <h1>Modules</h1>
      {modules.map((m) => (
        <section key={`${m.distribution}:${m.id}`} className="panel space-y-4" aria-labelledby={m.id}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-prose">
              <h2 id={m.id}>{m.manifest?.name ?? m.id}</h2>
              <p>{m.manifest?.description}</p>
              {m.reason && <p className={m.status === "disabled" ? "text-soft" : "break-words text-amber"}>{words(m.reason)}</p>}
            </div>
            {(m.status === "ready" || m.status === "disabled") && <ModuleSwitch id={m.id} name={m.manifest?.name ?? m.id} on={m.status === "ready"} />}
          </div>
          {m.manifest && (
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[10rem_1fr] [&_dt]:text-soft">
              <dt>Version</dt><dd>{m.manifest.version}, for EngiMCP {m.manifest.requires_engimcp}</dd>
              <dt>Permissions</dt><dd>{m.manifest.permissions.join(", ")}</dd>
              {m.manifest.dependencies.length > 0 && <><dt>Depends on</dt><dd>{m.manifest.dependencies.join(", ")}</dd></>}
              {m.manifest.requirements.map((r) => {
                const found = m.requirements.find((x) => x.name === r.name);
                return <div key={r.name} className="contents"><dt>Needs {r.name}</dt><dd>
                  {found && <span className={found.available ? "text-green" : "text-amber"}>{found.available ? "Found. " : "Missing. "}</span>}
                  {found && !found.available ? <span className="[overflow-wrap:anywhere]">{found.detail} </span> : null}
                  Used by {r.purpose}. <a href={r.install_url} rel="noreferrer" target="_blank">Install guide</a></dd></div>;
              })}
              <dt>How it is checked</dt><dd className="max-w-prose">{m.manifest.validation}</dd>
              <dt>Limits</dt><dd className="max-w-prose">{m.manifest.limitations.join(" ")}</dd>
              <dt>Tools</dt><dd>{m.tools.map((t) => t.title).join(", ")}</dd>
            </dl>
          )}
        </section>
      ))}
    </div>
  );
}
