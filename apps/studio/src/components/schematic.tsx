import { quantity } from "@/lib/format";
import type { ToolResult } from "@/lib/types";

type Part = "led" | "resistor" | "capacitor";
interface Drawing { source: string; series: string; shunt: string; part: Part; title: string }

const num = (r: Record<string, unknown>, key: string) => (typeof r[key] === "number" ? (r[key] as number) : undefined);

/** Three calculations share one shape: a source, a series resistor, and a part to ground. */
function drawing(data: ToolResult, inputs: Record<string, unknown>): Drawing | null {
  const r = data.result, given = (key: string) => String(inputs[key] ?? "").trim();
  const labelled = (key: string, unit: string) => (/^[\d.eE+-]+$/.test(given(key)) ? `${given(key)} ${unit}` : given(key));
  if (!r || data.status !== "success") return null;
  switch (data.tool) {
    case "calculate_resistor_value": {
      const count = Number(given("leds_in_series") || 1);
      return { source: labelled("supply_voltage", "V"), series: `R = ${quantity(num(r, "resistance") ?? 0, "ohm")}`, shunt: `${count > 1 ? `${count} LEDs, each ` : ""}${labelled("led_forward_voltage", "V")}`, part: "led", title: "LED circuit" };
    }
    case "calculate_voltage_divider":
      return { source: labelled("input_voltage", "V"), series: `R1 = ${labelled("r1", "Ω")}`, shunt: `Out = ${quantity(num(r, "output_voltage") ?? 0, "V")}`, part: "resistor", title: "Voltage divider" };
    case "calculate_rc_circuit":
      return { source: labelled("supply_voltage", "V") || "Source", series: `R = ${labelled("resistance", "Ω")}`, shunt: `C = ${labelled("capacitance", "F")}`, part: "capacitor", title: "RC circuit" };
    default:
      return null;
  }
}

const SHUNT: Record<Part, string> = {
  led: "M330 50v45M312 95h36l-18 30zM312 125h36M330 125v45",
  resistor: "M330 50v35l-10 5 20 10-20 10 20 10-20 10 10 5v35",
  capacitor: "M330 50v53M308 103h44M308 117h44M330 117v53",
};

export function Schematic({ data, inputs }: { data: ToolResult; inputs: Record<string, unknown> }) {
  const d = drawing(data, inputs);
  if (!d) return null;
  return (
    <figure className="drawing-grid rounded-panel border border-rule">
      <svg viewBox="0 0 480 215" role="img" aria-label={`${d.title}: source ${d.source}, ${d.series}, ${d.shunt}`} className="mx-auto block w-full max-w-xl">
        <g fill="none" stroke="var(--color-green)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
          <path d="M90 95V50h70l6-10 12 20 12-20 12 20 12-20 6 10h110M90 125v45h240" />
          <path d="M72 95h36M80 105h20M72 115h36M80 125h20" />
          <path d={SHUNT[d.part]} />
          {d.part === "led" && <path className="lit" d="M356 98l16-10M372 88h-8M372 88l-3 7M360 114l16-10M376 104h-8M376 104l-3 7" />}
          <path d="M210 170v10M198 180h24M202 186h16M206 192h8" />
        </g>
        <g fill="var(--color-chalk)" fontSize={16} fontWeight={500}>
          <text x={62} y={115} textAnchor="end">{d.source}</text>
          <text x={190} y={28} textAnchor="middle">{d.series}</text>
          <text x={d.part === "led" ? 386 : 362} y={d.part === "led" ? 128 : 115}>{d.shunt}</text>
        </g>
      </svg>
    </figure>
  );
}
