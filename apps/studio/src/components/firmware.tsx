"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import { addFirmware, removeFirmware, runTool } from "@/lib/actions";

const LOST = "Studio lost its connection. Try again.";

/** Loads the page again every two seconds until the server stops drawing this. */
export function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

export function AddFirmware() {
  const [problem, action, busy] = useActionState(addFirmware, "");
  return (
    <form action={action} className="panel space-y-4">
      <h2>Add a project</h2>
      <div>
        <label htmlFor="folder" className="mb-1 block font-medium">Folder</label>
        <input id="folder" name="folder" required maxLength={1000} className="field" autoComplete="off" spellCheck={false} aria-describedby="folder-help" />
        <p id="folder-help" className="mt-1 text-soft">The full path of the folder that holds platformio.ini.</p>
      </div>
      <div><label htmlFor="label" className="mb-1 block font-medium">Name <span className="font-normal text-soft">(optional)</span></label><input id="label" name="label" maxLength={48} className="field" autoComplete="off" /></div>
      <p className="text-soft">Connected AI clients can then read its source code. Quoted values that look secret are hidden. Each build waits for your approval.</p>
      <button className="button button-primary" disabled={busy}>Add project</button>
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </form>
  );
}

export function RemoveFirmware({ name }: { name: string }) {
  const [busy, start] = useTransition();
  const [problem, setProblem] = useState("");
  return (
    <div>
      <button className="button" disabled={busy} onClick={() => start(async () => setProblem((await removeFirmware(name)) ?? ""))}>Remove from EngiMCP</button>
      <p className="mt-1 text-soft">The files stay on your computer.</p>
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </div>
  );
}

export function BuildButton({ project, environment, commands, ready, savedTo }: { project: string; environment: string; commands: string[]; ready: boolean; savedTo: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [allow, setAllow] = useState(false);
  const [problem, setProblem] = useState("");
  const build = () => start(async () => {
    const reply = await runTool("generate_firmware", { project, environment, allow_project_scripts: allow }, savedTo).catch(() => ({ ok: false as const, message: LOST }));
    if (!reply.ok) return setProblem(reply.message);
    router.push(`/executions/${reply.data.execution_id}`);
  });
  return (
    <div className="space-y-3">
      {commands.length > 0 && (
        <div className="space-y-2">
          <p className="text-amber">The build runs commands from this project. Read them first:</p>
          <ul className="list-disc pl-5 break-words">{commands.map((c) => <li key={c}>{c}</li>)}</ul>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-blue" checked={allow} onChange={(e) => setAllow(e.target.checked)} />I have read them, and they may run</label>
        </div>
      )}
      <button className="button button-primary" disabled={busy || !ready || (commands.length > 0 && !allow)} onClick={build}>Build {environment}</button>
      {!ready && <p className="text-soft">Fix the errors above first.</p>}
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </div>
  );
}
