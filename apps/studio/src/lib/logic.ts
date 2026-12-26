/** The live part of the logic board. The truth table and simplified form in a saved result come from the analyze_logic tool. */
export const GATES = ["AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR"] as const;
export type GateKind = (typeof GATES)[number];
/** Each one changes when its clock, the last input, goes from off to on. */
export const FLIP_FLOPS = ["DFF", "TFF", "JKFF"] as const;
export type FlipFlop = (typeof FLIP_FLOPS)[number];
export const isFlipFlop = (kind: string): kind is FlipFlop => (FLIP_FLOPS as readonly string[]).includes(kind);
export const isInput = (kind: string) => kind === "SWITCH" || kind === "CLOCK";
/** For a flip-flop, `on` is what it holds. */
export interface Part { id: string; kind: GateKind | FlipFlop | "SWITCH" | "CLOCK" | "LIGHT"; x: number; y: number; on?: boolean }
/** A wire is stored at the pin it ends on, so a pin can never have two. */
export interface Board { parts: Part[]; wires: Record<string, string> }
export type Bit = 0 | 1 | undefined;

export const pins = (kind: Part["kind"]) => (isInput(kind) ? 0 : kind === "JKFF" ? 3 : kind === "NOT" || kind === "LIGHT" ? 1 : 2);

function gate(kind: Part["kind"], bits: Bit[]): Bit {
  if (bits.some((b) => b === undefined)) return undefined;
  const count = bits.filter(Boolean).length;
  const core = { AND: count === bits.length, NAND: count < bits.length, OR: count > 0, NOR: count === 0, XOR: count % 2 === 1, XNOR: count % 2 === 0, NOT: count === 0, LIGHT: count === 1 }[kind as GateKind | "LIGHT"];
  return core ? 1 : 0;
}

/** Would a wire from `by` into `to` feed a gate from itself? A flip-flop on the way makes that fine. */
export function loops(board: Board, by: string, to: string, seen = new Set<string>()): boolean {
  if (isFlipFlop(board.parts.find((p) => p.id === to)?.kind ?? "")) return false;
  if (by === to) return true;
  const part = board.parts.find((p) => p.id === by);
  if (!part || seen.has(by) || isFlipFlop(part.kind)) return false;
  seen.add(by);
  return Array.from({ length: pins(part.kind) }, (_, i) => board.wires[`${by}.${i}`]).some((from) => from && loops(board, from, to, seen));
}

/** Turn some switches or the clock, and let every flip-flop that sees a rising clock answer. The same rules as simulate_logic. */
export function turn(board: Board, levels: Record<string, boolean>): Board {
  let before = solve(board), next: Board = { ...board, parts: board.parts.map((p) => (p.id in levels ? { ...p, on: levels[p.id] } : p)) };
  const flops = board.parts.filter((p) => isFlipFlop(p.kind));
  for (let round = 0; round <= 4 * flops.length; round++) {
    const now = solve(next), at = (p: Part, i: number, from: Record<string, Bit>) => from[board.wires[`${p.id}.${i}`] ?? ""];
    const held: Record<string, boolean> = {};
    for (const f of flops) {
      const clock = pins(f.kind) - 1, q = Boolean(next.parts.find((p) => p.id === f.id)?.on), first = at(f, 0, before);
      if (at(f, clock, now) !== 1 || at(f, clock, before) !== 0) continue;
      held[f.id] = f.kind === "DFF" ? first === 1 : f.kind === "TFF" ? q !== (first === 1) : (first === 1 && !q) || (at(f, 1, before) !== 1 && q);
    }
    if (!Object.keys(held).length) break;
    before = now;
    next = { ...next, parts: next.parts.map((p) => (p.id in held ? { ...p, on: held[p.id] } : p)) };
  }
  return next;
}

/** The circuit as arguments for simulate_logic: the clock ticks, and the switches stay as they are. */
export function toCells(board: Board, steps: number) {
  const live = solve(board), used = board.parts.filter((p) => isInput(p.kind) || live[p.id] !== undefined);
  return {
    steps, outputs: used.filter((p) => isInput(p.kind) || p.kind === "LIGHT").map((p) => p.id).slice(0, 16),
    inputs: Object.fromEntries(used.filter((p) => isInput(p.kind)).map((p) => [p.id, p.kind === "CLOCK" ? Array.from({ length: steps }, (_, i) => i % 2) : [p.on ? 1 : 0]])),
    cells: used.filter((p) => !isInput(p.kind)).map((p) => ({ id: p.id, type: p.kind === "LIGHT" ? "BUFFER" : p.kind, inputs: Array.from({ length: pins(p.kind) }, (_, i) => board.wires[`${p.id}.${i}`]!), ...(isFlipFlop(p.kind) && { start: p.on ? 1 : 0 }) })),
  };
}

/** Everything that feeds a part, itself included. */
export function behind(board: Board, id: string, seen = new Set<string>()): Set<string> {
  if (seen.has(id)) return seen;
  seen.add(id);
  const part = board.parts.find((p) => p.id === id);
  for (let i = 0; part && i < pins(part.kind); i++) { const from = board.wires[`${id}.${i}`]; if (from) behind(board, from, seen); }
  return seen;
}

export function solve(board: Board, switches?: Record<string, 0 | 1>): Record<string, Bit> {
  const out: Record<string, Bit> = {}, byId = new Map(board.parts.map((p) => [p.id, p])), busy = new Set<string>();
  const find = (id: string | undefined): Bit => {
    const part = id ? byId.get(id) : undefined;
    if (!part || !id || busy.has(id)) return undefined;
    if (id in out) return out[id];
    busy.add(id);
    const bit = isInput(part.kind) || isFlipFlop(part.kind) ? (switches?.[id] ?? (part.on ? 1 : 0)) : gate(part.kind, Array.from({ length: pins(part.kind) }, (_, i) => find(board.wires[`${id}.${i}`])));
    busy.delete(id);
    return (out[id] = bit);
  };
  board.parts.forEach((p) => find(p.id));
  return out;
}

export interface Table { inputs: string[]; outputs: string[]; rows: { in: (0 | 1)[]; out: Bit[] }[]; now: number }

/** Only the lights that are fully wired, and the switches that reach them. */
export function table(board: Board): Table | null {
  const live = solve(board), lights = board.parts.filter((p) => p.kind === "LIGHT" && live[p.id] !== undefined).map((p) => p.id);
  const used = new Set(lights.flatMap((id) => [...behind(board, id)]));
  const inputs = board.parts.filter((p) => isInput(p.kind) && used.has(p.id)).map((p) => p.id).sort();
  if (!lights.length || inputs.length > 8 || board.parts.some((p) => used.has(p.id) && isFlipFlop(p.kind))) return null;
  const rows = Array.from({ length: 2 ** inputs.length }, (_, r) => {
    const bits = inputs.map((_, i) => ((r >> (inputs.length - 1 - i)) & 1) as 0 | 1);
    const at = solve(board, Object.fromEntries(inputs.map((n, i) => [n, bits[i]!])));
    return { in: bits, out: lights.map((id) => at[id]) };
  });
  return { inputs, outputs: lights, rows, now: inputs.reduce((n, id) => n * 2 + (live[id] ?? 0), 0) };
}

/** The same circuit as arguments for analyze_logic. */
export function toGates(board: Board) {
  const lights = table(board)?.outputs ?? [], used = new Set(lights.flatMap((id) => [...behind(board, id)]));
  return {
    outputs: lights,
    gates: board.parts.filter((p) => used.has(p.id) && !isInput(p.kind)).map((p) => ({
      id: p.id, type: p.kind === "LIGHT" ? "BUFFER" : p.kind, inputs: Array.from({ length: pins(p.kind) }, (_, i) => board.wires[`${p.id}.${i}`]!),
    })),
  };
}

const make = (parts: [string, Part["kind"], number, number][], wires: Record<string, string>): Board => ({ parts: parts.map(([id, kind, x, y]) => ({ id, kind, x, y })), wires });
export const BOARDS: { name: string; about: string; board: Board }[] = [
  { name: "One gate", about: "The light is on only when both switches are on.", board: make([["A", "SWITCH", 80, 120], ["B", "SWITCH", 80, 260], ["G1", "AND", 360, 190], ["OUT", "LIGHT", 660, 190]], { "G1.0": "A", "G1.1": "B", "OUT.0": "G1" }) },
  { name: "Half adder", about: "Adds two bits. SUM is the ones digit and CARRY is the twos digit.", board: make([["A", "SWITCH", 80, 100], ["B", "SWITCH", 80, 300], ["G1", "XOR", 400, 120], ["G2", "AND", 400, 300], ["SUM", "LIGHT", 700, 120], ["CARRY", "LIGHT", 700, 300]], { "G1.0": "A", "G1.1": "B", "G2.0": "A", "G2.1": "B", "SUM.0": "G1", "CARRY.0": "G2" }) },
  { name: "Full adder", about: "Adds three bits. Chain these to add whole numbers.", board: make([["A", "SWITCH", 60, 80], ["B", "SWITCH", 60, 180], ["CIN", "SWITCH", 60, 320], ["G1", "XOR", 250, 110], ["G2", "XOR", 480, 130], ["G3", "AND", 480, 260], ["G4", "AND", 480, 380], ["G5", "OR", 640, 320], ["SUM", "LIGHT", 810, 130], ["CARRY", "LIGHT", 810, 320]], { "G1.0": "A", "G1.1": "B", "G2.0": "G1", "G2.1": "CIN", "G3.0": "G1", "G3.1": "CIN", "G4.0": "A", "G4.1": "B", "G5.0": "G3", "G5.1": "G4", "SUM.0": "G2", "CARRY.0": "G5" }) },
  { name: "Selector", about: "S chooses which switch reaches the light: A when S is off, B when it is on.", board: make([["A", "SWITCH", 60, 90], ["S", "SWITCH", 60, 220], ["B", "SWITCH", 60, 370], ["G1", "NOT", 240, 170], ["G2", "AND", 430, 110], ["G3", "AND", 430, 330], ["G4", "OR", 620, 220], ["OUT", "LIGHT", 800, 220]], { "G1.0": "S", "G2.0": "A", "G2.1": "G1", "G3.0": "S", "G3.1": "B", "G4.0": "G2", "G4.1": "G3", "OUT.0": "G4" }) },
  { name: "Counter", about: "Counts clock pulses from 0 to 7 in binary. Run the clock to see it.", board: turn(make([["ON", "SWITCH", 70, 130], ["CLK", "CLOCK", 70, 290], ["F0", "TFF", 230, 170], ["G1", "NOT", 330, 290], ["F1", "TFF", 450, 170], ["G2", "NOT", 550, 290], ["F2", "TFF", 670, 170], ["ONES", "LIGHT", 360, 60], ["TWOS", "LIGHT", 580, 60], ["FOURS", "LIGHT", 810, 170]], { "F0.0": "ON", "F0.1": "CLK", "G1.0": "F0", "F1.0": "ON", "F1.1": "G1", "G2.0": "F1", "F2.0": "ON", "F2.1": "G2", "ONES.0": "F0", "TWOS.0": "F1", "FOURS.0": "F2" }), { ON: true }) },
  { name: "Shift register", about: "At each clock pulse every light takes the value of the one before it.", board: make([["IN", "SWITCH", 70, 140], ["CLK", "CLOCK", 70, 330], ["F1", "DFF", 270, 160], ["F2", "DFF", 460, 160], ["F3", "DFF", 650, 160], ["L1", "LIGHT", 370, 400], ["L2", "LIGHT", 560, 400], ["L3", "LIGHT", 800, 160]], { "F1.0": "IN", "F1.1": "CLK", "F2.0": "F1", "F2.1": "CLK", "F3.0": "F2", "F3.1": "CLK", "L1.0": "F1", "L2.0": "F2", "L3.0": "F3" }) },
];
