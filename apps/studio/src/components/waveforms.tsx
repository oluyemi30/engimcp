import { quantity } from "@/lib/format";

export interface Trace { name: string; unit: string; samples: number[] }

const W = 640, H = 120;

/** One small plot per signal, on a shared time axis, so volts and amperes never share a scale. */
export function Waveforms({ time, traces, unit = "s" }: { time: number[]; traces: Trace[]; unit?: string }) {
  const start = time[0] ?? 0, end = time.at(-1) ?? 0;
  if (time.length < 2 || end <= start) return null;
  return (
    <div className="space-y-5">
      {traces.map((trace) => {
        const reach = Math.max(...trace.samples.map(Math.abs)), clean = (v: number) => (Math.abs(v) < reach * 1e-6 ? 0 : v); // rounding noise
        const low = clean(Math.min(...trace.samples)), high = clean(Math.max(...trace.samples));
        const span = high - low || Math.abs(high) || 1;
        const flat = high === low;
        const y = (v: number) => (flat ? H / 2 : H - 4 - ((v - low) / span) * (H - 8));
        const points = trace.samples.map((v, i) => `${((((time[i] ?? start) - start) / (end - start)) * W).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
        return (
          <figure key={trace.name}>
            <figcaption className="mb-1 flex flex-wrap justify-between gap-x-4">
              <span className="font-medium">{trace.name}</span>
              <span className="number text-soft">{quantity(low, trace.unit)} to {quantity(high, trace.unit)}</span>
            </figcaption>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" className="h-28 w-full bg-day"
              aria-label={`${trace.name} from ${start ? quantity(start, unit) : 0} to ${quantity(end, unit)}, ending at ${quantity(trace.samples.at(-1) ?? 0, trace.unit)}`}>
              {[0.25, 0.5, 0.75].map((x) => (
                <line key={x} x1={W * x} x2={W * x} y1={0} y2={H} stroke="var(--color-line)" vectorEffect="non-scaling-stroke" />
              ))}
              {low < 0 && high > 0 && <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--color-edge)" vectorEffect="non-scaling-stroke" />}
              <polyline points={points} fill="none" stroke={({ A: "var(--color-amber)", "N*m": "var(--color-civil)", m: "var(--color-fluids)" })[trace.unit] ?? "var(--color-blue)"} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
          </figure>
        );
      })}
      <div className="number flex justify-between text-soft"><span>{start ? quantity(start, unit) : `0 ${unit}`}</span><span>{quantity(end, unit)}</span></div>
    </div>
  );
}
