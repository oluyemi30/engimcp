import { quantity } from "@/lib/format";

export interface Trace { name: string; unit: string; samples: number[] }

const W = 640, H = 120;

/** One small plot per signal, on a shared time axis, so volts and amperes never share a scale. */
export function Waveforms({ time, traces }: { time: number[]; traces: Trace[] }) {
  const end = time.at(-1) ?? 0;
  if (time.length < 2 || end <= 0) return null;
  return (
    <div className="space-y-5">
      {traces.map((trace) => {
        const low = Math.min(...trace.samples), high = Math.max(...trace.samples);
        const span = high - low || Math.abs(high) || 1;
        const flat = high === low;
        const y = (v: number) => (flat ? H / 2 : H - 4 - ((v - low) / span) * (H - 8));
        const points = trace.samples.map((v, i) => `${(((time[i] ?? 0) / end) * W).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
        return (
          <figure key={trace.name}>
            <figcaption className="mb-1 flex flex-wrap justify-between gap-x-4">
              <span className="font-medium">{trace.name}</span>
              <span className="number text-ash">{quantity(low, trace.unit)} to {quantity(high, trace.unit)}</span>
            </figcaption>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" className="h-28 w-full bg-graphite"
              aria-label={`${trace.name} from 0 to ${quantity(end, "s")}, ending at ${quantity(trace.samples.at(-1) ?? 0, trace.unit)}`}>
              {[0.25, 0.5, 0.75].map((x) => (
                <line key={x} x1={W * x} x2={W * x} y1={0} y2={H} stroke="var(--color-slate)" vectorEffect="non-scaling-stroke" />
              ))}
              <polyline points={points} fill="none" stroke={trace.unit === "A" ? "var(--color-amber)" : "var(--color-green)"} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
          </figure>
        );
      })}
      <div className="number flex justify-between text-ash"><span>0 s</span><span>{quantity(end, "s")}</span></div>
    </div>
  );
}
