import type { Trace } from "./waveforms";

const ROW = 40, LEFT = 90;

/** Levels against clock steps, one row for each signal. */
export function Timing({ traces, title }: { traces: Trace[]; title: string }) {
  const steps = Math.max(...traces.map((t) => t.samples.length), 1), wide = Math.max(600, steps * 24), at = (i: number) => LEFT + (i / steps) * wide;
  if (!traces.length) return null;
  return (
    <figure>
      <figcaption className="mb-1 font-medium">{title}</figcaption>
      <div tabIndex={0} role="region" aria-label={title} className="overflow-x-auto rounded-panel bg-day">
        <svg viewBox={`0 0 ${LEFT + wide + 10} ${traces.length * ROW + 24}`} role="img" className="block w-full min-w-[40rem]" fontSize={14}
          aria-label={traces.map((t) => `${t.name}: ${t.samples.join("")}`).join(". ")}>
          {Array.from({ length: Math.floor((steps - 1) / 2) + 1 }, (_, i) => <g key={i}><line x1={at(i * 2)} x2={at(i * 2)} y1={6} y2={traces.length * ROW + 4} stroke="var(--color-line)" />{i % 2 === 0 && <text x={at(i * 2)} y={traces.length * ROW + 19} fill="var(--color-soft)" textAnchor="middle">{i * 2}</text>}</g>)}
          {traces.map((t, r) => {
            const y = (v: number) => r * ROW + (v ? 10 : 32);
            return <g key={t.name}><text x={LEFT - 12} y={r * ROW + 26} textAnchor="end" fill="var(--color-ink)" fontWeight={600}>{t.name}</text>
              <path d={t.samples.map((v, i) => `${i ? "" : `M${at(0)} ${y(v)}`}${i ? `V${y(v)}` : ""}H${at(i + 1)}`).join("")} fill="none" stroke={/^CLK/.test(t.name) ? "var(--color-ink)" : "var(--color-blue)"} strokeWidth={2.5} /></g>;
          })}
        </svg>
      </div>
    </figure>
  );
}
