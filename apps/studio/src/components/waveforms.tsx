import { quantity } from "@/lib/format";

export interface Trace { name: string; unit: string; samples: number[] }

const W = 640, H = 120;

/** One small plot per signal, on a shared time axis, so volts and amperes never share a scale. */
export function Waveforms({ time, traces, unit = "s", log }: { time: number[]; traces: Trace[]; unit?: string; /** Equal steps are equal ratios, as on a Bode plot. */ log?: boolean }) {
  const start = time[0] ?? 0, end = time.at(-1) ?? 0;
  if (time.length < 2 || end <= start) return null;
  const along = (t: number) => (log && start > 0 ? Math.log(t / start) / Math.log(end / start) : (t - start) / (end - start));
  const marks = log && start > 0 ? Array.from({ length: Math.ceil(Math.log10(end / start)) }, (_, i) => along(10 ** (Math.floor(Math.log10(start)) + i + 1))).filter((v) => v > 0 && v < 1) : [0.25, 0.5, 0.75];
  return (
    <div className="space-y-5">
      {traces.map((trace) => {
        const reach = Math.max(...trace.samples.map(Math.abs)), clean = (v: number) => (Math.abs(v) < reach * 1e-6 ? 0 : v); // rounding noise
        const low = clean(Math.min(...trace.samples)), high = clean(Math.max(...trace.samples));
        const span = high - low || Math.abs(high) || 1;
        const flat = high === low;
        const y = (v: number) => (flat ? H / 2 : H - 4 - ((v - low) / span) * (H - 8));
        const points = trace.samples.map((v, i) => `${(along(time[i] ?? start) * W).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
        return (
          <figure key={trace.name}>
            <figcaption className="mb-1 flex flex-wrap justify-between gap-x-4">
              <span className="font-medium">{trace.name}</span>
              <span className="number text-soft">{quantity(low, trace.unit)} to {quantity(high, trace.unit)}</span>
            </figcaption>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" className="h-28 w-full bg-day"
              aria-label={`${trace.name} from ${start ? quantity(start, unit) : 0} to ${quantity(end, unit)}, ending at ${quantity(trace.samples.at(-1) ?? 0, trace.unit)}`}>
              {marks.map((x) => (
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

/** Measurements as points, with the fitted curve and the theory on the same scale. */
export function FitPlot({ x, traces }: { x: number[]; traces: Trace[] }) {
  const [points, ...curves] = traces, all = traces.flatMap((t) => t.samples), left = x[0] ?? 0, right = x.at(-1) ?? 1, low = Math.min(...all), high = Math.max(...all);
  if (!points) return null;
  const px = (v: number) => 12 + ((v - left) / (right - left || 1)) * (W - 24), py = (v: number) => 268 - ((v - low) / (high - low || 1)) * 256;
  const looks = [["var(--color-blue)", undefined], ["var(--color-green)", "7 5"]] as const;
  return (
    <figure>
      <figcaption className="mb-2 flex flex-wrap gap-x-5 gap-y-1">
        <span className="flex items-center gap-2"><svg width={12} height={12} aria-hidden="true"><circle cx={6} cy={6} r={4.5} fill="var(--color-orange)" stroke="var(--color-ink)" /></svg>{points.name}</span>
        {curves.map((c, i) => <span key={c.name} className="flex items-center gap-2"><svg width={26} height={8} aria-hidden="true"><path d="M0 4h26" stroke={looks[i]?.[0]} strokeWidth={3} strokeDasharray={looks[i]?.[1]} /></svg>{c.name}</span>)}
      </figcaption>
      <svg viewBox={`0 0 ${W} 280`} role="img" className="w-full rounded-panel bg-day" aria-label={`${points.name}: ${x.length} points from ${quantity(left)} to ${quantity(right)}, between ${quantity(low)} and ${quantity(high)}, with ${curves.map((c) => c.name.toLowerCase()).join(" and ")}`}>
        {curves.map((c, i) => <polyline key={c.name} points={c.samples.map((v, j) => `${px(x[j]!).toFixed(1)},${py(v).toFixed(1)}`).join(" ")} fill="none" stroke={looks[i]?.[0]} strokeWidth={2.5} strokeDasharray={looks[i]?.[1]} />)}
        {points.samples.map((v, i) => <circle key={i} cx={px(x[i]!)} cy={py(v)} r={x.length > 200 ? 2 : 4.5} fill="var(--color-orange)" stroke="var(--color-ink)" />)}
      </svg>
      <div className="number mt-1 flex justify-between text-soft"><span>{quantity(left)}</span><span>{quantity(low)} to {quantity(high)} up the side</span><span>{quantity(right)}</span></div>
    </figure>
  );
}
