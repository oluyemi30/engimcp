/** The live part of the logic board. The truth table and simplified form in a saved result come from the analyze_logic tool. */
export const GATES = ["AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR"] as const;
export type GateKind = (typeof GATES)[number];
export interface Part { id: string; kind: GateKind | "SWITCH" | "LIGHT"; x: number; y: number; on?: boolean }
/** A wire is stored at the pin it ends on, so a pin can never have two. */
export interface Board { parts: Part[]; wires: Record<string, string> }
export type Bit = 0 | 1 | undefined;

export const pins = (kind: Part["kind"]) => (kind === "SWITCH" ? 0 : kind === "NOT" || kind === "LIGHT" ? 1 : 2);

function gate(kind: Part["kind"], bits: Bit[]): Bit {
  if (bits.some((b) => b === undefined)) return undefined;
  const count = bits.filter(Boolean).length;
  const core = { AND: count === bits.length, NAND: count < bits.length, OR: count > 0, NOR: count === 0, XOR: count % 2 === 1, XNOR: count % 2 === 0, NOT: count === 0, LIGHT: count === 1, SWITCH: false }[kind];
  return core ? 1 : 0;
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
    const bit = part.kind === "SWITCH" ? (switches?.[id] ?? (part.on ? 1 : 0)) : gate(part.kind, Array.from({ length: pins(part.kind) }, (_, i) => find(board.wires[`${id}.${i}`])));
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
  const inputs = board.parts.filter((p) => p.kind === "SWITCH" && used.has(p.id)).map((p) => p.id).sort();
  if (!lights.length || inputs.length > 8) return null;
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
    gates: board.parts.filter((p) => used.has(p.id) && p.kind !== "SWITCH").map((p) => ({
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
];
