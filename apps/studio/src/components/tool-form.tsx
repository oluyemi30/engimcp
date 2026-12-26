"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { runTool, startWorkflow } from "@/lib/actions";
import { fieldsOf, toArguments } from "@/lib/form";
import type { Project, Tool, ToolResult } from "@/lib/types";
import { Glyph } from "./glyph";
import { ResultSheet } from "./result-sheet";
import { Schematic } from "./schematic";

const UNITS: Record<string, string> = { volt: "volts", ampere: "amperes", ohm: "ohms", farad: "farads", second: "seconds", metre: "metres", newton: "newtons", pascal: "pascals", kilogram: "kilograms", watt: "watts", hertz: "hertz", degC: "°C" };
/** "newton / metre**2" reads as "newton / metre²". */
const unitName = (unit: string) => UNITS[unit] ?? unit.replace("delta_degC", "°C").replaceAll("**2", "²").replaceAll("**3", "³").replaceAll("**4", "⁴").replaceAll(" * ", " ");

const typed = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Array.isArray(v) && v.every((n) => typeof n === "number") ? v.join(", ") : typeof v === "object" ? JSON.stringify(v, null, 2) : String(v)]));

export function ToolForm({ tool, projects, example, projectId, workflow, fill }: { tool: Tool; projects: Project[]; workflow?: string; fill?: Record<string, unknown>; example?: Record<string, unknown>; projectId?: string }) {
  const router = useRouter();
  const fields = useMemo(() => fieldsOf(tool.input_schema), [tool]);
  const blank = () => Object.fromEntries(fields.map((f) => [f.name, f.initial]));
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...blank(), ...typed(fill ?? {}) }));
  const [project, setProject] = useState(projectId ?? projects[0]?.id ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState("");
  const [result, setResult] = useState<ToolResult | null>(null);
  const [ran, setRan] = useState<Record<string, unknown>>({});
  const [busy, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = toArguments(fields, values);
    setProblem("");
    setErrors("errors" in parsed ? parsed.errors : {});
    if ("errors" in parsed) return setResult(null);
    if (workflow) return start(async () => {
      const reply = await startWorkflow(workflow, parsed.arguments, project).catch(() => ({ ok: false as const, message: "Studio lost its connection. Try again." }));
      if (!reply.ok) return setProblem(reply.message);
      if (reply.data.run) return router.push(`/workflows/runs/${reply.data.run.id}`);
      setErrors(Object.fromEntries(reply.data.details.map((d) => [d.field.split(".")[0] ?? "", d.message])));
    });
    start(async () => {
      const reply = await runTool(tool.name, parsed.arguments, project).catch(() => ({ ok: false as const, message: "Studio lost its connection. Try again." }));
      if (!reply.ok) {
        setResult(null);
        return setProblem(reply.message);
      }
      if (reply.data.status === "approval_required") return router.push(`/executions/${reply.data.execution_id}`);
      setErrors(Object.fromEntries((reply.data.error?.details ?? []).map((d) => [d.field.split(".")[0] ?? "", d.message])));
      setRan(parsed.arguments);
      setResult(reply.data);
    });
  }

  return (
    <div className={workflow ? "" : "grid items-start gap-6 xl:grid-cols-[minmax(20rem,26rem)_1fr]"}>
      <form onSubmit={submit} noValidate className="panel space-y-4">
        {fields.map((field) => {
          const id = `field-${field.name}`, error = errors[field.name];
          const shared = {
            id, name: field.name, className: "field", required: field.required, value: values[field.name] ?? "",
            "aria-invalid": error ? true : undefined, "aria-describedby": `${id}-help`,
            onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [field.name]: e.target.value })),
          };
          return (
            <div key={field.name}>
              <label htmlFor={id} className="mb-1 block font-medium">
                {field.label}{!field.required && <span className="font-normal text-soft"> (optional)</span>}
              </label>
              {field.kind === "choice" || field.kind === "boolean" ? (
                <select {...shared}>
                  {!field.initial && <option value="">Choose one</option>}
                  {(field.choices ?? ["true", "false"]).map((c) => <option key={c} value={c}>{c.replaceAll("_", " ")}</option>)}
                </select>
              ) : field.kind === "json" || field.kind === "numbers" ? (
                <textarea {...shared} rows={field.kind === "numbers" ? 4 : 10} spellCheck={false} />
              ) : (
                <input {...shared} type="text" autoComplete="off" spellCheck={false} placeholder={field.placeholder} />
              )}
              <p id={`${id}-help`} className={error ? "mt-1 text-red" : "mt-1 text-soft"}>
                {error ?? [field.kind === "numbers" && "Numbers with commas or spaces, or a column pasted from a spreadsheet.", field.help && `${field.help.replace(/\.$/, "")}.`, field.unit && `Without a unit, the number is in ${unitName(field.unit)}.`].filter(Boolean).join(" ")}
              </p>
            </div>
          );
        })}
        <div>
          <label htmlFor="project" className="mb-1 block font-medium">Save to project</label>
          <select id="project" className="field" value={project} onChange={(e) => setProject(e.target.value)}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap gap-3">
          <button className="button button-primary" disabled={busy}>{busy ? "Running" : workflow ? "Run every step" : tool.read_only ? "Run" : "Request approval"}</button>
          {example && (
            <button type="button" className="button" disabled={busy} onClick={() => {
              setErrors({});
              setValues({ ...blank(), ...typed(example) });
            }}>Fill in an example</button>
          )}
        </div>
        {problem && <p role="alert" className="text-red">{problem}</p>}
      </form>
      {!workflow && <div aria-live="polite">{result ? (
        <div className="space-y-6"><Schematic data={result} inputs={ran} /><ResultSheet data={result} /></div>
      ) : (
        <div className="drawing-grid grid min-h-72 place-items-center rounded-panel border border-line p-6 text-center">
          <div className="space-y-4 text-soft"><Glyph tool={tool.name} className="mx-auto h-16 w-24" /><p>The result appears here, with its method, assumptions and checks.</p></div>
        </div>
      )}</div>}
    </div>
  );
}
