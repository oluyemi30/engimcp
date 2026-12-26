import { quantity, when, words } from "@/lib/format";
import type { ToolResult } from "@/lib/types";
import { PartView } from "./part-view";
import { Timing } from "./timing";
import { Working } from "./working";
import { FitPlot, type Trace, Waveforms } from "./waveforms";

const isNumber = (v: unknown): v is number => typeof v === "number";
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function traces(result: Record<string, unknown>): { axis: string; time: number[]; traces: Trace[] } | null {
  const time = (Array.isArray(result.time) && result.time.length ? result.time : undefined) ?? result.position ?? result.axis ?? result.frequency, list = result.signals ?? result.nets;
  if (!Array.isArray(time) || time.length < 2 || !Array.isArray(list)) return null;
  return {
    axis: time === result.time ? "s" : time === result.frequency ? "Hz" : result.position ? "m" : "",
    time: time as number[],
    traces: (list as Record<string, unknown>[]).map((s) => ({
      name: String(s.name ?? s.net_id), unit: String(s.unit ?? "V"), samples: s.samples as number[],
    })),
  };
}

/** A list of flat records, such as the reactions of a beam or the members of a truss. */
function Records({ rows, name, units }: { rows: Record<string, unknown>[]; name: string; units: Record<string, string> }) {
  const columns = Object.keys(rows[0] ?? {});
  return (
    <div tabIndex={0} role="region" aria-label={words(name)} className="max-h-96 overflow-auto">
      <table className="w-full text-base">
        <thead><tr>{columns.map((c) => <th key={c} className="py-1 pr-5 font-normal whitespace-nowrap text-soft">{words(c)}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => (
          <tr key={i} className="border-t border-line">{columns.map((c) => <td key={c} className={`number py-1 pr-5 ${String(row[c] ?? "").length > 40 ? "min-w-72 align-top break-words" : "align-top whitespace-nowrap"}`}>{isNumber(row[c]) ? quantity(row[c], units[`${name}.${c}`]) : String(row[c] ?? "")}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function Value({ value, unit, name, units }: { value: unknown; unit?: string; name: string; units: Record<string, string> }) {
  if (value === null || value === undefined) return <span className="text-soft">Not given</span>;
  if (isNumber(value)) return <span className="number">{quantity(value, unit)}</span>;
  if (typeof value === "boolean") return <span>{value ? "Yes" : "No"}</span>;
  if (typeof value === "string" && value.includes("\n")) return <pre tabIndex={0} aria-label={words(name)} className="max-h-96 overflow-auto rounded-panel bg-day p-3 font-mono text-[0.9375rem]">{value}</pre>;
  if (value === "") return <span className="text-soft">None</span>;
  if (typeof value !== "object") return <span className="break-words">{String(value)}</span>;
  if (Array.isArray(value) && value.length > 0 && value.every((f) => isObject(f) && typeof f.id === "string" && typeof f.filename === "string" && typeof f.sha256 === "string")) {
    const files = value as { id: string; filename: string }[], part = files.find((f) => /\.stl$/i.test(f.filename));
    return <>{part && <PartView id={part.id} filename={part.filename} />}<ul>{files.map((f) => <li key={f.id}><a href={`/artifacts/${f.id}`} download={f.filename}>Download {f.filename}</a></li>)}</ul></>;
  }
  if (Array.isArray(value) && value.length === 0) return <span className="text-soft">None</span>;
  if (Array.isArray(value) && value.length <= 24 && value.every(isNumber)) return <span className="number">{value.map((v) => quantity(v, unit)).join(", ")}</span>;
  if (Array.isArray(value) && value.length <= 300 && value.every((r) => isObject(r) && Object.values(r).every((v) => v === null || typeof v !== "object"))) {
    return <Records rows={value as Record<string, unknown>[]} name={name} units={units} />;
  }
  if (isObject(value) && Object.values(value).length <= 40 && Object.values(value).every(isNumber)) {
    return (
      <dl className="grid grid-cols-[auto_1fr] gap-x-6">
        {Object.entries(value).map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-soft">{units[`${name}.${k}`] ? words(k) : k}</dt><dd className="number">{quantity(v as number, units[`${name}.${k}`] ?? unit)}</dd></div>
        ))}
      </dl>
    );
  }
  return (
    <details>
      <summary className="cursor-pointer text-blue">Show data</summary>
      <pre tabIndex={0} className="mt-2 max-h-96 overflow-auto rounded-panel bg-day p-3 font-sans text-base">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}

function Notes({ title, items, tone }: { title: string; items: string[]; tone?: string }) {
  if (!items.length) return null;
  return (
    <section>
      <h3 className={`font-medium ${tone ?? "text-soft"}`}>{title}</h3>
      <ul className="mt-1 max-w-prose list-disc space-y-1 pl-5">{items.map((t) => <li key={t}>{t}</li>)}</ul>
    </section>
  );
}

const ORIGIN = { calculated: "Calculated", generated: "Generated", simulated: "Simulated", measured: "Measured", inspected: "Read from source" };

/** A result laid out like an engineering drawing: the content, then a title block that says where it came from. `working` opens the steps. */
export function ResultSheet({ data, date, working }: { data: ToolResult; date?: string; working?: boolean }) {
  if (data.error) {
    return (
      <div role="status" className="panel space-y-2">
        <h2 className={data.status === "approval_required" ? "text-amber" : "text-red"}>
          {data.status === "approval_required" ? "Waiting for approval" : "This did not run"}
        </h2>
        <p className="max-w-prose break-words">{data.error.message}</p>
      </div>
    );
  }
  const result = data.result ?? {};
  const plot = traces(result);
  const rows = Object.entries(result).filter(([k]) => !(plot && ["time", "position", "axis", "frequency", "signals", "nets"].includes(k)));
  const failed = data.validation.checks.filter((c) => !c.passed).length;
  return (
    <article aria-label="Result" className="rounded-panel border border-edge bg-paper">
      <div className="space-y-6 p-4 sm:p-5">
        {plot && (data.tool === "simulate_logic" ? <Timing title="Timing diagram" traces={plot.traces} /> : data.tool === "analyze_data" ? <FitPlot x={plot.time} traces={plot.traces} /> : <Waveforms log={plot.axis === "Hz"} time={plot.time} unit={plot.axis} traces={plot.traces} />)}
        <dl className="divide-y divide-line">
          {rows.map(([key, value], i) => (
            <div key={key} className={i === 0 && isNumber(value) ? "pb-4" : "grid gap-x-6 py-2 sm:grid-cols-[16rem_minmax(0,1fr)]"}>
              <dt className="text-soft">{words(key)}</dt>
              <dd className={i === 0 && isNumber(value) ? "readout" : "min-w-0 text-lg"}>
                <Value value={value} unit={data.units[key]} name={key} units={data.units} />
              </dd>
            </div>
          ))}
        </dl>
        {data.method && <section><h3 className="font-medium text-soft">Method</h3><p className="mt-1 max-w-prose break-words">{data.method}</p></section>}
        {!!data.working?.length && <Working steps={data.working} start={working} />}
        <Notes title="Warnings" items={data.warnings} tone="text-amber" />
        <Notes title="Assumptions" items={data.assumptions} />
        {data.validation.checks.length > 0 && (
          <section>
            <h3 className={`font-medium ${failed ? "text-red" : "text-soft"}`}>Checks</h3>
            <ul className="mt-1 space-y-1">
              {data.validation.checks.map((c) => (
                <li key={c.name}><span className={c.passed ? "text-green" : "font-semibold text-red"}>{c.passed ? "Passed" : "Failed"}</span> {words(c.name)}{c.detail && <span className="text-soft">, {c.detail}</span>}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <dl className="grid grid-cols-2 border-t-2 border-edge sm:ml-auto sm:max-w-2xl sm:grid-cols-4 sm:border-l-2 [&>div]:border-edge [&>div]:px-3 [&>div]:py-2 [&>div+div]:border-l [&>div:nth-child(n+3)]:max-sm:border-t [&>div:nth-child(3)]:max-sm:border-l-0">
        <div><dt className="text-soft">Origin</dt><dd className="font-medium">{data.provenance ? ORIGIN[data.provenance.origin] : "Unknown"}</dd></div>
        <div><dt className="text-soft">Engine</dt><dd className="font-medium break-words">{data.provenance?.engine} {data.provenance?.version}</dd></div>
        <div><dt className="text-soft">Hardware test</dt><dd className="font-medium">None</dd></div>
        <div><dt className="text-soft">{date ? "Date" : "Record"}</dt><dd className="number font-medium">{date ? when(date) : data.execution_id.slice(0, 8)}</dd></div>
      </dl>
    </article>
  );
}
