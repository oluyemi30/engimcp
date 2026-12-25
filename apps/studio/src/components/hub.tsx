"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { addConnection, checkConnection, removeConnection, switchConnection, validateListing } from "@/lib/actions";
import { connectionName, inputsOf, type Listing, type Setting, setups, submissionUrl, secretsOf } from "@/lib/hub";
import type { Connection } from "@/lib/types";
import { CopyButton } from "./buttons";

const LOST = { ok: false as const, message: "Studio lost its connection. Try again." };

function Inputs({ settings, values, onChange }: { settings: Setting[]; values: Record<string, string>; onChange: (name: string, value: string) => void }) {
  const id = useId();
  return settings.map((s) => (
    <div key={s.name}>
      <label htmlFor={`${id}-${s.name}`} className="mb-1 block font-medium">{s.secret || s.name === s.name.toUpperCase() ? s.name : s.description}{s.required === false && <span className="font-normal text-ash"> (optional)</span>}</label>
      <input id={`${id}-${s.name}`} type={s.secret ? "password" : "text"} autoComplete="off" spellCheck={false} className="field" value={values[s.name] ?? ""} placeholder={s.example}
        onChange={(e) => onChange(s.name, e.target.value)} aria-describedby={`${id}-${s.name}-help`} />
      <p id={`${id}-${s.name}-help`} className="mt-1 text-ash">{s.secret || s.name === s.name.toUpperCase() ? s.description : ""}</p>
    </div>
  ));
}

const Code = ({ children, label }: { children: string; label: string }) => (
  <div className="space-y-2">
    <pre tabIndex={0} aria-label={label} className="max-h-96 overflow-auto rounded-panel bg-graphite p-3 font-mono text-[0.9375rem]">{children}</pre>
    <CopyButton text={children} />
  </div>
);

/** Choose a way and a client, then copy the settings. Nothing is installed from here, and the page says so. */
export function ConnectWizard({ listing, known }: { listing: Listing; known: boolean }) {
  const router = useRouter();
  const [index, setIndex] = useState(0), [client, setClient] = useState("desktop");
  const [name, setName] = useState(connectionName(listing)), [values, setValues] = useState<Record<string, string>>({});
  const [busy, start] = useTransition(), [problem, setProblem] = useState("");
  const way = listing.connect[index]!;
  if (way.type === "manual") {
    return <ol className="max-w-prose list-decimal space-y-2 pl-5">{way.steps.map((s) => <li key={s} className="[overflow-wrap:anywhere]">{s}</li>)}</ol>;
  }
  const list = setups(name || "server", way, values), setup = list.find(([id]) => id === client)![1];
  return (
    <div className="space-y-5">
      {listing.connect.length > 1 && (
        <fieldset><legend className="mb-1 font-medium">Where it runs</legend>
          {listing.connect.map((w, i) => <label key={i} className="flex min-h-9 items-center gap-2"><input type="radio" name="way" className="size-5 accent-green" checked={i === index} onChange={() => setIndex(i)} />{w.type === "http" ? "On the publisher's server" : "On this computer"}</label>)}
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="client" className="mb-1 block font-medium">Your AI client</label>
          <select id="client" className="field" value={client} onChange={(e) => setClient(e.target.value)}>{list.map(([id, s]) => <option key={id} value={id}>{s.client}</option>)}</select></div>
        <div><label htmlFor="connection" className="mb-1 block font-medium">Name for it</label>
          <input id="connection" className="field" value={name} maxLength={60} spellCheck={false} onChange={(e) => setName(e.target.value.replace(/[^A-Za-z0-9_-]/g, "-"))} /></div>
        <Inputs settings={inputsOf(way)} values={values} onChange={(k, v) => setValues((old) => ({ ...old, [k]: v }))} />
      </div>
      <div aria-live="polite" className="space-y-4">
        {setup.steps === null ? <p className="rounded-panel border border-amber p-4">{setup.note}</p> : (
          <>
            <ol className="max-w-prose list-decimal space-y-1 pl-5">{setup.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            {setup.command && <Code label="Command or address">{setup.command}</Code>}
            {setup.file && <div className="space-y-1"><p className="text-ash">{setup.file.path}</p><Code label={setup.file.path}>{setup.file.text}</Code></div>}
            {setup.link && <a className="button" href={setup.link.url} {...(setup.link.url.startsWith("https") ? { target: "_blank", rel: "noreferrer" } : {})}>{setup.link.label}</a>}
            {setup.note && <p className="max-w-prose text-ash">{setup.note}</p>}
          </>
        )}
      </div>
      <div className="space-y-2 border-t border-slate pt-4">
        <p className="max-w-prose">Copying does not install anything: your AI client starts to use the server after you change its settings. Keep the server in My connections to test it from here.</p>
        <button className="button button-primary" disabled={busy || !name || listing.status === "suspended"} onClick={() => start(async () => {
          const reply = await addConnection({ ...(known ? { server: listing.id } : { listing }), way: index, name, inputs: Object.fromEntries(Object.entries(values).filter(([k, v]) => v.trim() && inputsOf(way).some((i) => i.name === k))) }).catch(() => LOST);
          if (reply.ok) router.push("/hub/connections"); else setProblem(reply.message);
        })}>Keep in My connections</button>
        {problem && <p role="alert" className="text-red">{problem}</p>}
      </div>
    </div>
  );
}

export function ConnectionCard({ row, when }: { row: Connection; when: string }) {
  const way = row.listing.connect[row.way]!, secrets = secretsOf(way), [agreed, setAgreed] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({}), [busy, start] = useTransition(), [problem, setProblem] = useState("");
  const act = (work: () => Promise<string>) => start(async () => setProblem(await work().catch(() => LOST.message)));
  return (
    <li className="panel space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2><Link className="underline decoration-rule underline-offset-4 hover:decoration-green" href={row.listing.registry_name && !row.listing.checked ? `/hub?q=${encodeURIComponent(row.listing.name)}&more=1` : `/hub/${row.listing.id}`}>{row.name}</Link></h2>
        <p className={!row.enabled ? "text-ash" : row.check ? (row.check.reachable ? "font-medium text-green" : "font-medium text-amber") : "text-ash"}>{!row.enabled ? "Turned off" : row.check ? (row.check.reachable ? "Answered" : "Did not connect") : "Not tested"}{row.enabled && when && `, ${when}`}</p>
      </div>
      <p className="text-ash">{row.listing.name} {row.listing.version}, {way.type === "http" ? "at an address" : "on this computer"}</p>
      <p className="font-mono text-[0.9375rem] [overflow-wrap:anywhere]">{row.command ?? (way.type === "http" ? way.url : "")}</p>
      {row.enabled && row.check && <p className="max-w-prose">{row.check.message}{row.check.server_name && ` It calls itself ${row.check.server_name} ${row.check.server_version}.`}</p>}
      {row.enabled && row.check && row.check.tools.length > 0 && <details><summary className="cursor-pointer text-green">Show its tools</summary><p className="mt-2 break-words text-ash">{row.check.tools.join(", ")}</p></details>}
      {row.enabled && (
        <div className="space-y-3 border-t border-slate pt-4">
          {secrets.length > 0 && <div className="grid gap-4 sm:grid-cols-2"><Inputs settings={secrets} values={values} onChange={(k, v) => setValues((old) => ({ ...old, [k]: v }))} /></div>}
          {secrets.some((s) => s.secret) && <p className="text-ash">EngiMCP uses the key for this test only, and does not store it.</p>}
          {row.command && <label className="flex min-h-11 items-start gap-2 py-2"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-green" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /><span className="max-w-prose">The test downloads this program and runs it on this computer with my rights. {row.listing.trust === "unverified" && "EngiMCP has not reviewed it. "}I agree to run the command above.</span></label>}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {row.enabled && <button className="button button-primary" disabled={busy || (row.command !== null && !agreed)} onClick={() => act(async () => {
          const reply = await checkConnection(row.id, row.command ?? "", values);
          return reply.ok ? "" : reply.message;
        })}>{busy ? "Working" : "Test connection"}</button>}
        <button className="button" disabled={busy} aria-label={`Turn ${row.enabled ? "off" : "on"} ${row.name}`} onClick={() => act(async () => {
          const reply = await switchConnection(row.id, !row.enabled);
          return reply.ok ? "" : reply.message;
        })}>Turn {row.enabled ? "off" : "on"}</button>
        <button className="button" disabled={busy} aria-label={`Remove ${row.name}`} onClick={() => act(() => removeConnection(row.id))}>Remove</button>
      </div>
      {problem && <p role="alert" className="text-red">{problem}</p>}
      <details><summary className="cursor-pointer text-green">Remove it from your AI client too</summary>
        <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-[14rem_1fr]">{setups(row.name, way, row.inputs).filter(([, s]) => s.remove).map(([id, s]) => <div key={id} className="contents"><dt className="text-ash">{s.client}</dt><dd className="break-words">{s.remove}</dd></div>)}</dl>
      </details>
    </li>
  );
}

const TEMPLATE: Listing = {
  schema_version: 1, id: "my-server", name: "My Server", description: "One sentence about what it does.",
  publisher: { name: "Your name", url: "https://github.com/you" }, repository: "https://github.com/you/my-server", license: "MIT", version: "1.0.0",
  categories: ["mechanical"], connect: [{ type: "stdio", runner: "npx", package: "my-server", version: "1.0.0" }],
  tools: ["calculate_something"], tools_from: "publisher", access: ["network"],
};

export function SubmitForm() {
  const [text, setText] = useState(JSON.stringify(TEMPLATE, null, 2)), [busy, start] = useTransition();
  const [problems, setProblems] = useState<string[] | null>(null);
  return (
    <div className="space-y-3">
      <label htmlFor="listing" className="block font-medium">Your listing</label>
      <textarea id="listing" rows={24} spellCheck={false} className="field font-mono text-[0.9375rem]" value={text} onChange={(e) => { setText(e.target.value); setProblems(null); }} />
      <div className="flex flex-wrap gap-3">
        <button className="button button-primary" disabled={busy} onClick={() => start(async () => {
          const reply = await validateListing(text).catch(() => LOST);
          setProblems(reply.ok ? reply.data : [reply.message]);
        })}>Check it</button>
        {problems?.length === 0 && <a className="button" target="_blank" rel="noreferrer" href={submissionUrl(JSON.parse(text) as Listing)}>Open the GitHub form</a>}
      </div>
      <div aria-live="polite">
        {problems?.length === 0 && <p className="text-green">The format is right. Send it from GitHub.</p>}
        {problems && problems.length > 0 && <ul className="list-disc space-y-1 pl-5 text-red">{problems.map((p) => <li key={p} className="break-words">{p}</li>)}</ul>}
      </div>
    </div>
  );
}
