"use client";

import { useActionState, useState, useTransition } from "react";
import { continueWorkflow, createProject, decide, switchModule } from "@/lib/actions";

const LOST = { ok: false as const, message: "Studio lost its connection. Try again." };

export function ApprovalButtons({ id }: { id: string }) {
  const [busy, start] = useTransition();
  const [problem, setProblem] = useState("");
  const act = (choice: "approve" | "reject") => start(async () => {
    const reply = await decide(id, choice).catch(() => LOST);
    setProblem(reply.ok ? "" : reply.message);
  });
  return (
    <div className="space-y-2">
      <div className="flex gap-3">
        <button className="button button-primary" disabled={busy} onClick={() => act("approve")}>Approve and run</button>
        <button className="button" disabled={busy} onClick={() => act("reject")}>Reject</button>
      </div>
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </div>
  );
}

export function ContinueButton({ id }: { id: string }) {
  const [busy, start] = useTransition();
  const [problem, setProblem] = useState("");
  return (
    <div className="space-y-2">
      <button className="button button-primary" disabled={busy} onClick={() => start(async () => {
        const reply = await continueWorkflow(id).catch(() => LOST);
        setProblem(reply.ok ? "" : reply.message);
      })}>Continue</button>
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </div>
  );
}

export const PrintButton = () => <button className="button print:hidden" onClick={() => window.print()}>Print or save as PDF</button>;

export function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy");
  return (
    <button className="button" onClick={async () => {
      setLabel(await navigator.clipboard.writeText(text).then(() => "Copied", () => "Select the text and copy it"));
      setTimeout(() => setLabel("Copy"), 2000);
    }}>{label}</button>
  );
}

export function ModuleSwitch({ id, name, on }: { id: string; name: string; on: boolean }) {
  const [busy, start] = useTransition();
  const [problem, setProblem] = useState("");
  return (
    <div>
      <button className="button" disabled={busy} aria-label={`Turn ${on ? "off" : "on"} ${name}`} onClick={() => start(async () => {
        const reply = await switchModule(id, !on).catch(() => LOST);
        setProblem(reply.ok ? "" : reply.message);
      })}>Turn {on ? "off" : "on"}</button>
      {problem && <p role="alert" className="mt-2 text-red">{problem}</p>}
    </div>
  );
}

export function NewProject() {
  const [problem, action, busy] = useActionState(createProject, "");
  return (
    <form action={action} className="panel space-y-4">
      <h2>New project</h2>
      <div><label htmlFor="name" className="mb-1 block font-medium">Name</label><input id="name" name="name" required maxLength={80} className="field" /></div>
      <div><label htmlFor="description" className="mb-1 block font-medium">Description <span className="font-normal text-soft">(optional)</span></label><textarea id="description" name="description" rows={3} maxLength={2000} className="field" /></div>
      <button className="button button-primary" disabled={busy}>Create project</button>
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </form>
  );
}
