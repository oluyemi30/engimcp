import { quantity, when, words } from "@/lib/format";
import type { ToolResult } from "@/lib/types";
import { type Trace, Waveforms } from "./waveforms";

const isNumber = (v: unknown): v is number => typeof v === "number";
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function traces(result: Record<string, unknown>): { time: number[]; traces: Trace[] } | null {
  const time = result.time, list = result.signals ?? result.nets;
  if (!Array.isArray(time) || time.length < 2 || !Array.isArray(list)) return null;
  return {
    time: time as number[],
    traces: (list as Record<string, unknown>[]).map((s) => ({
      name: String(s.name ?? s.net_id), unit: String(s.unit ?? "V"), samples: s.samples as number[],
    })),
  };
}

function Value({ value, unit }: { value: unknown; unit?: string }) {
  if (value === null || value === undefined) return <span className="text-ash">Not given</span>;
  if (isNumber(value)) return <span className="number">{quantity(value, unit)}</span>;
  if (typeof value !== "object") return <span className="break-words">{String(value)}</span>;
  if (isObject(value) && Object.values(value).length <= 40 && Object.values(value).every(isNumber)) {
    return (
      <dl className="grid grid-cols-[auto_1fr] gap-x-6">
        {Object.entries(value).map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-ash">{k}</dt><dd className="number">{quantity(v as number, unit)}</dd></div>
        ))}
      </dl>
    );
  }
  return (
    <details>
      <summary className="cursor-pointer text-green">Show data</summary>
      <pre tabIndex={0} className="mt-2 max-h-96 overflow-auto rounded-panel bg-graphite p-3 font-sans text-base">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}

function Notes({ title, items, tone }: { title: string; items: string[]; tone?: string }) {
  if (!items.length) return null;
  return (
    <section>
      <h3 className={`font-medium ${tone ?? "text-ash"}`}>{title}</h3>
      <ul className="mt-1 max-w-prose list-disc space-y-1 pl-5">{items.map((t) => <li key={t}>{t}</li>)}</ul>
    </section>
  );
}

const ORIGIN = { calculated: "Calculated", generated: "Generated", simulated: "Simulated", measured: "Measured", inspected: "Read from source" };

/** A result laid out like an engineering drawing: the content, then a title block that says where it came from. */
export function ResultSheet({ data, date }: { data: ToolResult; date?: string }) {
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
  const rows = Object.entries(result).filter(([k]) => !(plot && ["time", "signals", "nets"].includes(k)));
  const failed = data.validation.checks.filter((c) => !c.passed).length;
  return (
    <article aria-label="Result" className="rounded-panel border border-rule bg-charcoal">
      <div className="space-y-6 p-4 sm:p-5">
        {plot && <Waveforms time={plot.time} traces={plot.traces} />}
        <dl className="divide-y divide-slate">
          {rows.map(([key, value], i) => (
            <div key={key} className={i === 0 && isNumber(value) ? "pb-4" : "grid gap-x-6 py-2 sm:grid-cols-[16rem_1fr]"}>
              <dt className="text-ash">{words(key)}</dt>
              <dd className={i === 0 && isNumber(value) ? "readout" : "text-lg"}>
                <Value value={value} unit={data.units[key]} />
              </dd>
            </div>
          ))}
        </dl>
        {data.method && <section><h3 className="font-medium text-ash">Method</h3><p className="mt-1 max-w-prose break-words">{data.method}</p></section>}
        <Notes title="Warnings" items={data.warnings} tone="text-amber" />
        <Notes title="Assumptions" items={data.assumptions} />
        {data.validation.checks.length > 0 && (
          <section>
            <h3 className={`font-medium ${failed ? "text-red" : "text-ash"}`}>Checks</h3>
            <ul className="mt-1 space-y-1">
              {data.validation.checks.map((c) => (
                <li key={c.name}><span className={c.passed ? "text-green" : "font-semibold text-red"}>{c.passed ? "Passed" : "Failed"}</span> {words(c.name)}{c.detail && <span className="text-ash">, {c.detail}</span>}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <dl className="grid grid-cols-2 border-t-2 border-rule sm:ml-auto sm:max-w-2xl sm:grid-cols-4 sm:border-l-2 [&>div]:border-rule [&>div]:px-3 [&>div]:py-2 [&>div+div]:border-l [&>div:nth-child(n+3)]:max-sm:border-t [&>div:nth-child(3)]:max-sm:border-l-0">
        <div><dt className="text-ash">Origin</dt><dd className="font-medium">{data.provenance ? ORIGIN[data.provenance.origin] : "Unknown"}</dd></div>
        <div><dt className="text-ash">Engine</dt><dd className="font-medium break-words">{data.provenance?.engine} {data.provenance?.version}</dd></div>
        <div><dt className="text-ash">Hardware test</dt><dd className="font-medium">None</dd></div>
        <div><dt className="text-ash">{date ? "Date" : "Record"}</dt><dd className="number font-medium">{date ? when(date) : data.execution_id.slice(0, 8)}</dd></div>
      </dl>
    </article>
  );
}
