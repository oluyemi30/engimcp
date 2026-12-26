/** The drawing behind the circuit board. ngspice does every calculation: this only works out what is connected to what. */
export type CircuitKind = "dc" | "sine" | "square" | "resistor" | "capacitor" | "inductor" | "diode" | "led" | "npn" | "pnp" | "op_amp" | "ground" | "probe" | "joint";
export interface CircuitPart { id: string; kind: CircuitKind; x: number; y: number; turn: 0 | 1 | 2 | 3; values: Record<string, string> }
export interface Circuit { parts: CircuitPart[]; wires: [string, string][] }
type Point = [number, number];

interface Spec { name: string; letter: string; type?: string; ends: Point[]; pins: string[]; fields: [string, string, string][] }
const flat: Point[] = [[-40, 0], [40, 0]], upright: Point[] = [[0, -40], [0, 40]];
export const SPECS: Record<CircuitKind, Spec> = {
  dc: { name: "DC supply", letter: "V", type: "voltage_source", ends: upright, pins: ["plus", "minus"], fields: [["voltage", "Voltage", "9 V"]] },
  sine: { name: "Sine source", letter: "V", type: "sine_voltage_source", ends: upright, pins: ["plus", "minus"], fields: [["amplitude", "Peak voltage", "1 V"], ["frequency", "Frequency", "1 kHz"]] },
  square: { name: "Square wave", letter: "V", type: "square_voltage_source", ends: upright, pins: ["plus", "minus"], fields: [["voltage", "Voltage", "5 V"], ["frequency", "Frequency", "1 kHz"]] },
  resistor: { name: "Resistor", letter: "R", type: "resistor", ends: flat, pins: ["left", "right"], fields: [["resistance", "Resistance", "1 kohm"]] },
  capacitor: { name: "Capacitor", letter: "C", type: "capacitor", ends: flat, pins: ["left", "right"], fields: [["capacitance", "Capacitance", "1 uF"]] },
  inductor: { name: "Inductor", letter: "L", type: "inductor", ends: flat, pins: ["left", "right"], fields: [["inductance", "Inductance", "10 mH"]] },
  diode: { name: "Diode", letter: "D", type: "diode", ends: flat, pins: ["anode", "cathode"], fields: [["forward_voltage", "Forward voltage", "0.7 V"]] },
  led: { name: "LED", letter: "D", type: "led", ends: flat, pins: ["anode", "cathode"], fields: [["forward_voltage", "Forward voltage", "2 V"]] },
  npn: { name: "NPN transistor", letter: "Q", type: "npn", ends: [[20, -40], [-40, 0], [20, 40]], pins: ["collector", "base", "emitter"], fields: [["gain", "Gain", "100"]] },
  pnp: { name: "PNP transistor", letter: "Q", type: "pnp", ends: [[20, 40], [-40, 0], [20, -40]], pins: ["collector", "base", "emitter"], fields: [["gain", "Gain", "100"]] },
  op_amp: { name: "Op-amp", letter: "U", type: "op_amp", ends: [[-40, 20], [-40, -20], [40, 0]], pins: ["plus", "minus", "output"], fields: [["positive_supply", "Positive supply", "15 V"], ["negative_supply", "Negative supply", "-15 V"]] },
  ground: { name: "Ground", letter: "GND", ends: [[0, -20]], pins: ["ground"], fields: [] },
  probe: { name: "Probe", letter: "P", ends: [[0, 20]], pins: ["probe"], fields: [["name", "Name", "out"]] },
  joint: { name: "Joint", letter: "J", ends: [[0, 0]], pins: ["joint"], fields: [] },
};

const spin = ([x, y]: Point, turn: number): Point => (turn % 4 === 0 ? [x, y] : spin([-y, x], turn - 1));
export const ends = (p: CircuitPart): Point[] => SPECS[p.kind].ends.map((e) => { const [x, y] = spin(e, p.turn); return [p.x + x, p.y + y]; });
export const pinOf = (part: string, i: number) => `${part}.${i}`;
export const place = (c: Circuit, pin: string): Point | undefined => { const dot = pin.lastIndexOf("."), p = c.parts.find((x) => x.id === pin.slice(0, dot)); return p && ends(p)[Number(pin.slice(dot + 1))]; };

/** The way out of a part at this pin, or nothing for a joint. */
function away(c: Circuit, pin: string): Point { const p = c.parts.find((x) => pin.startsWith(`${x.id}.`)), at = place(c, pin); return p && at ? (Math.abs(at[1] - p.y) > Math.abs(at[0] - p.x) || (p.kind === "npn" || p.kind === "pnp") && at[0] !== p.x && at[1] !== p.y ? [0, Math.sign(at[1] - p.y)] : [Math.sign(at[0] - p.x), 0]) : [0, 0]; }
/** One bend at most, on the side where the wire does not run back through its own part. */
export function route(c: Circuit, from: string, [bx, by]: Point, to?: string): string {
  const [ax, ay] = place(c, from)!, out = away(c, from), end: Point = to ? away(c, to) : [0, 0];
  if (ax === bx || ay === by) return `M${ax} ${ay}L${bx} ${by}`;
  const cost = (way: Point, go: Point) => { const along = way[0] * go[0] + way[1] * go[1]; return along < 0 ? 10 : along > 0 ? 0 : 1; };
  const x = Math.sign(bx - ax), y = Math.sign(by - ay);
  return cost(out, [0, y]) + cost(end, [-x, 0]) <= cost(out, [x, 0]) + cost(end, [0, -y]) ? `M${ax} ${ay}V${by}H${bx}` : `M${ax} ${ay}H${bx}V${by}`;
}

/** The node that each pin belongs to: 0 for ground, the probe's name, or a number of its own. */
export function nodes(c: Circuit): Record<string, string> {
  const up = new Map<string, string>(), top = (a: string): string => { const b = up.get(a) ?? a; return b === a ? a : top(b); };
  for (const [a, b] of c.wires) up.set(top(a), top(b));
  const names = new Map<string, string>();
  for (const p of c.parts) if (p.kind === "ground") names.set(top(pinOf(p.id, 0)), "0");
  for (const p of c.parts) if (p.kind === "probe" && !names.has(top(pinOf(p.id, 0)))) names.set(top(pinOf(p.id, 0)), (p.values.name || p.id).replace(/[^A-Za-z0-9_]/g, "_").replace(/^(?![A-Za-z])/, "p").toLowerCase());
  let next = 1;
  const out: Record<string, string> = {};
  for (const p of c.parts) SPECS[p.kind].ends.forEach((_, i) => { const root = top(pinOf(p.id, i)); if (!names.has(root)) names.set(root, `n${next++}`); out[pinOf(p.id, i)] = names.get(root)!; });
  return out;
}

/** Arguments for simulate_circuit, or the first thing that is wrong with the drawing. */
export function toComponents(c: Circuit): { components: Record<string, unknown>[] } | { problem: string } {
  const real = c.parts.filter((p) => SPECS[p.kind].type), wired = new Set(c.wires.flat()), net = nodes(c);
  if (!real.length) return { problem: "Add a source and some parts first." };
  if (!c.parts.some((p) => p.kind === "ground" && wired.has(pinOf(p.id, 0)))) return { problem: "Connect a ground. Every voltage is measured from it." };
  for (const p of real) { const loose = SPECS[p.kind].ends.findIndex((_, i) => !wired.has(pinOf(p.id, i))); if (loose >= 0) return { problem: `${p.id} is not connected at its ${SPECS[p.kind].pins[loose]} side.` }; }
  const seen = new Map<string, string>();
  for (const p of c.parts) if (p.kind === "probe") {
    const name = (p.values.name || p.id).toLowerCase(), root = c.wires.filter((w) => w.includes(pinOf(p.id, 0))).length;
    if (root && seen.has(name)) return { problem: `Two probes are named ${name}.` };
    if (/^(0|gnd|n\d+)$/.test(name)) return { problem: `Give the probe ${name} another name.` };
    seen.set(name, p.id);
  }
  return {
    components: real.map((p) => {
      const spec = SPECS[p.kind], pins = spec.pins.map((_, i) => net[pinOf(p.id, i)]!), names = p.kind === "op_amp" || p.kind === "npn" || p.kind === "pnp" ? spec.pins : ["positive", "negative"];
      const values = Object.fromEntries(spec.fields.map(([key, , start]) => { const v = p.values[key]?.trim() || start; return [key, key === "gain" ? Number(v) : v]; }));
      return { type: spec.type, id: p.id, ...Object.fromEntries(names.map((n, i) => [n, pins[i]])), ...values };
    }),
  };
}
/** The names to plot: the probes if there are any, or else every node. */
export const watched = (c: Circuit) => { const net = nodes(c), probes = c.parts.filter((p) => p.kind === "probe").map((p) => net[pinOf(p.id, 0)]!); return [...new Set(probes)].filter((n) => n !== "0"); };

const part = (id: string, kind: CircuitKind, x: number, y: number, turn: 0 | 1 | 2 | 3 = 0, values: Record<string, string> = {}): CircuitPart => ({ id, kind, x, y, turn, values });
export type Mode = "operating_point" | "transient" | "frequency";
export const CIRCUITS: { name: string; about: string; mode: Mode; stop?: string; circuit: Circuit }[] = [
  { name: "LED and resistor", about: "The resistor takes the voltage that the LED does not need, and sets the current.", mode: "operating_point", circuit: {
    parts: [part("V1", "dc", 160, 240), part("R1", "resistor", 340, 140, 0, { resistance: "360 ohm" }), part("D1", "led", 520, 240, 1), part("GND1", "ground", 340, 380), part("P1", "probe", 520, 100, 0, { name: "led" })],
    wires: [["V1.0", "R1.0"], ["R1.1", "D1.0"], ["D1.1", "GND1.0"], ["V1.1", "GND1.0"], ["P1.0", "D1.0"]] } },
  { name: "Low-pass filter", about: "Slow signals pass and fast ones fade. The corner is at 1 / (2π R C), here 159 Hz.", mode: "frequency", circuit: {
    parts: [part("V1", "sine", 160, 240), part("R1", "resistor", 340, 140), part("C1", "capacitor", 520, 240, 1), part("GND1", "ground", 340, 380), part("P1", "probe", 520, 100, 0, { name: "out" })],
    wires: [["V1.0", "R1.0"], ["R1.1", "C1.0"], ["C1.1", "GND1.0"], ["V1.1", "GND1.0"], ["P1.0", "C1.0"]] } },
  { name: "Rectifier", about: "The diode lets only the top half through, and the capacitor fills the gaps.", mode: "transient", stop: "80 ms", circuit: {
    parts: [part("V1", "sine", 140, 240, 0, { amplitude: "12 V", frequency: "50 Hz" }), part("D1", "diode", 300, 140), part("C1", "capacitor", 440, 240, 1, { capacitance: "100 uF" }), part("R1", "resistor", 600, 240, 1), part("GND1", "ground", 360, 380), part("P1", "probe", 600, 100, 0, { name: "out" }), part("P2", "probe", 140, 100, 0, { name: "in" })],
    wires: [["V1.0", "D1.0"], ["D1.1", "C1.0"], ["C1.0", "R1.0"], ["C1.1", "GND1.0"], ["R1.1", "GND1.0"], ["V1.1", "GND1.0"], ["P1.0", "R1.0"], ["P2.0", "V1.0"]] } },
  { name: "Transistor switch", about: "A small square wave at the base turns a much larger current on and off.", mode: "transient", stop: "4 ms", circuit: {
    parts: [part("V1", "square", 120, 300), part("R1", "resistor", 260, 220, 0, { resistance: "4.7 kohm" }), part("Q1", "npn", 420, 220), part("R2", "resistor", 440, 100, 1, { resistance: "240 ohm" }), part("V2", "dc", 660, 240, 0, { voltage: "12 V" }), part("GND1", "ground", 440, 400), part("P1", "probe", 560, 140, 0, { name: "collector" }), part("P2", "probe", 120, 180, 0, { name: "in" })],
    wires: [["V1.0", "R1.0"], ["R1.1", "Q1.1"], ["Q1.0", "R2.1"], ["R2.0", "V2.0"], ["Q1.2", "GND1.0"], ["V1.1", "GND1.0"], ["V2.1", "GND1.0"], ["P1.0", "Q1.0"], ["P2.0", "V1.0"]] } },
  { name: "Op-amp amplifier", about: "The output is ten times the input, upside down: the gain is −R2 / R1.", mode: "transient", stop: "3 ms", circuit: {
    parts: [part("V1", "sine", 120, 300, 0, { amplitude: "0.5 V" }), part("R1", "resistor", 260, 200), part("U1", "op_amp", 460, 220), part("R2", "resistor", 460, 100, 0, { resistance: "10 kohm" }), part("GND1", "ground", 380, 400), part("P1", "probe", 620, 160, 0, { name: "out" }), part("P2", "probe", 120, 180, 0, { name: "in" })],
    wires: [["V1.0", "R1.0"], ["R1.1", "U1.1"], ["U1.1", "R2.0"], ["R2.1", "U1.2"], ["U1.0", "GND1.0"], ["V1.1", "GND1.0"], ["P1.0", "U1.2"], ["P2.0", "V1.0"]] } },
];
