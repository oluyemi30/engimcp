"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { runTool } from "@/lib/actions";
import { quantity } from "@/lib/format";
import { type Lesson as Data, LESSONS } from "@/lib/lessons";
import type { ToolResult } from "@/lib/types";
import { Practice } from "./practice";
import { ResultSheet } from "./result-sheet";

const W = 560, H = 240;

function Curve({ lesson, values }: { lesson: Data; values: Record<string, number> }) {
  if (!lesson.curve) return null;
  const { along, output } = lesson.curve, slider = lesson.sliders.find((s) => s.key === along)!, out = lesson.outputs[output]!;
  const spots = Array.from({ length: 121 }, (_, i) => slider.min + ((slider.max - slider.min) * i) / 120);
  const heights = spots.map((v) => out.of({ ...values, [along]: v })), now = values[along]!, value = out.of(values);
  const low = Math.min(0, ...heights), high = Math.max(0, ...heights), px = (v: number) => ((v - slider.min) / (slider.max - slider.min)) * W, py = (v: number) => 14 + (1 - (v - low) / (high - low || 1)) * (H - 28);
  return (
    <figure>
      <svg viewBox={`-8 0 ${W + 16} ${H}`} role="img" aria-label={`${out.label} against ${slider.label.toLowerCase()}. Now ${quantity(value, out.unit)} at ${now} ${slider.unit}.`} className="drawing-grid w-full rounded-panel border border-line">
        <line x1={0} x2={W} y1={py(0)} y2={py(0)} stroke="var(--color-edge)" />
        <polyline points={spots.map((v, i) => `${px(v).toFixed(1)},${py(heights[i]!).toFixed(1)}`).join(" ")} fill="none" stroke="var(--color-blue)" strokeWidth={3} />
        <line x1={px(now)} x2={px(now)} y1={py(0)} y2={py(value)} stroke="var(--color-orange)" strokeWidth={2} strokeDasharray="5 4" />
        <circle cx={px(now)} cy={py(value)} r={7} fill="var(--color-orange)" stroke="var(--color-ink)" strokeWidth={2} />
      </svg>
      <figcaption className="mt-1 flex justify-between text-soft"><span className="number">{slider.min} {slider.unit}</span><span>{out.label} as the {slider.label.toLowerCase()} changes</span><span className="number">{slider.max} {slider.unit}</span></figcaption>
    </figure>
  );
}

function Quiz({ lesson }: { lesson: Data }) {
  const [picked, setPicked] = useState<Record<number, number>>({});
  return (
    <ol className="space-y-6">
      {lesson.questions.map((q, i) => { const mine = picked[i], right = mine === q.right; return (
        <li key={q.ask}>
          <fieldset><legend className="mb-2 max-w-prose font-medium">{q.ask}</legend>
            <div className="flex flex-wrap gap-2">{q.options.map((o, j) => <button key={o} type="button" className={`button ${mine === j ? (right ? "border-green text-green" : "border-red text-red") : ""}`} aria-pressed={mine === j} onClick={() => setPicked({ ...picked, [i]: j })}>{o}</button>)}</div>
          </fieldset>
          <p role="status" className="mt-2 max-w-prose">{mine !== undefined && <><b className={right ? "text-green" : "text-red"}>{right ? "Right." : "Not this one."}</b> {right ? q.why : "Try again."}</>}</p>
        </li>); })}
    </ol>
  );
}

export function Lesson({ id, projectId }: { id: string; projectId: string }) {
  const lesson = LESSONS.find((l) => l.id === id)!;
  const [values, setValues] = useState<Record<string, number>>(() => Object.fromEntries(lesson.sliders.map((s) => [s.key, s.start])));
  const [result, setResult] = useState<ToolResult | null>(null), [problem, setProblem] = useState(""), [busy, start] = useTransition();
  const { tool, args } = lesson;
  const check = () => tool && args && start(async () => {
    const reply = await runTool(tool, args(values), projectId).catch(() => ({ ok: false as const, message: "Studio lost its connection. Try again." }));
    setProblem(reply.ok ? "" : reply.message); setResult(reply.ok ? reply.data : null);
  });
  return (
    <div className="space-y-8">
      <div className="max-w-prose space-y-3">{lesson.idea.map((p) => <p key={p}>{p}</p>)}</div>
      <section className="panel space-y-5">
        <h2>Try it</h2>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="space-y-5">
            {lesson.sliders.map((s) => <label key={s.key} className="block"><span className="flex justify-between gap-4 font-medium"><span>{s.label}</span><span className="number">{values[s.key]} {s.unit}</span></span><input type="range" min={s.min} max={s.max} step={s.step} value={values[s.key]} onChange={(e) => { setValues({ ...values, [s.key]: Number(e.target.value) }); setResult(null); }} className="mt-2 h-8 w-full accent-orange" /></label>)}
            <dl className="space-y-3">{lesson.outputs.map((o, i) => <div key={o.label}><dt className="text-soft">{o.label}</dt><dd className={i ? "number text-xl font-semibold" : "readout"}>{quantity(o.of(values), o.unit)}</dd></div>)}</dl>
          </div>
          <Curve lesson={lesson} values={values} />
        </div>
        <p className="max-w-prose">{lesson.notice}</p>
      </section>
      {tool && <section className="space-y-4">
        <h2>Worked example</h2>
        <p className="max-w-prose">Run the real tool with the numbers you chose, and read each step of its working.</p>
        <div className="flex flex-wrap gap-3"><button type="button" className="button button-primary" disabled={busy} onClick={check}>{busy ? "Running" : "Work it out"}</button>{lesson.board && <Link href={lesson.board[0]} className="button">{lesson.board[1]}</Link>}</div>
        {problem && <p role="alert" className="text-red">{problem}</p>}
        {result && <ResultSheet data={result} working />}
      </section>}
      <section className="space-y-4"><h2>Check yourself</h2><Quiz lesson={lesson} /></section>
      <section className="space-y-4"><h2>Practice</h2><Practice lesson={lesson} /></section>
      {tool && <p><Link href={`/tools/${tool}`} className="text-blue underline">Open the full tool</Link></p>}
    </div>
  );
}
