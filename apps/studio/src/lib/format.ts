const PREFIXES: [number, string][] = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"]];
const SCALED = new Set(["N/m", "V", "A", "ohm", "W", "s", "Hz", "F", "H", "C", "J", "N", "N*m", "Pa", "m", "Wh", "VA", "var"]);
const symbol = (unit: string) => unit.replace("ohm", "Ω").replace("deg/", "°/").replace(/^deg$/, "°").replace(/\*/g, "·").replace(/\^2/g, "²").replace(/\^3/g, "³").replace(/\^4/g, "⁴");

const plain = (value: number) => {
  if (Math.abs(value) < 1e-12) return "0";
  if (value === 0) return "0";
  const size = Math.abs(value);
  return size >= 1e6 || size < 1e-4 ? value.toExponential(4) : String(Number(value.toPrecision(6)));
};

/** Money reads as money, in the currency the person chose. */
const MONEY = /^[A-Z]{3}$/;

export function quantity(value: number, unit = ""): string {
  if (MONEY.test(unit)) return `${unit === "NGN" ? "₦" : `${unit} `}${value.toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
  if (!SCALED.has(unit) || value === 0) return `${plain(value)}${unit ? ` ${symbol(unit)}` : ""}`;
  const size = Math.abs(value);
  const [factor, prefix] = PREFIXES.find(([f]) => size >= f * 0.9999995) ?? [1e-12, "p"];
  return `${Number((value / factor).toPrecision(5))} ${prefix}${symbol(unit)}`;
}

const ACRONYMS: Record<string, string> = { led: "LED", leds: "LEDs", rc: "RC", kicad: "KiCad", openbench: "OpenBench", usb: "USB", ram: "RAM", platformio: "PlatformIO", ohms: "Ohm's" };

/** "led_forward_voltage" becomes "LED forward voltage". */
export const words = (name: string) => {
  const text = name.split(/[_ ]/).map((w) => ACRONYMS[w] ?? w).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** With the year, for reports. */
export const onDate = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** The symbol that says most about a workflow. */
export const WORKFLOW_GLYPH: Record<string, string> = { "concrete-beam": "calculate_concrete_beam", "motor-shaft": "calculate_shaft", "led-circuit": "calculate_resistor_value" };

export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const STATUS_WORDS: Record<string, string> = {
  success: "Done", error: "Failed", approval_required: "Needs approval", running: "Running", rejected: "Rejected", skipped: "Skipped", waiting: "Waiting for you",
};
