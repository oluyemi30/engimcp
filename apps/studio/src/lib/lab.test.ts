import { expect, it } from "vitest";
import { CIRCUITS, nodes, place, route, toComponents } from "./circuit";
import { path, pidStep, reach, rk4, SIMS, springNumbers, springStep, type State } from "./lab";
import { BOARDS, loops, solve, toCells, turn } from "./logic";
import { clashes, moveTo, PLANS, toArguments } from "./plan";

it("throws a ball as far as the formula says", () => {
  const end = path({ v: 25, a: 40, d: 0 }).at(-1)!;
  expect(end.x).toBeCloseTo((25 ** 2 * Math.sin((80 * Math.PI) / 180)) / 9.80665, 2);
  expect(path({ v: 25, a: 40, d: 1 }).at(-1)!.x).toBeLessThan(end.x);
});

it("reaches the point with either elbow", () => {
  for (const side of [1, -1] as const) {
    const { shoulder, elbow, can } = reach(300, 250, 350, 200, side);
    expect(can).toBe(true);
    expect(300 * Math.cos(shoulder) + 250 * Math.cos(shoulder + elbow)).toBeCloseTo(350, 6);
    expect(300 * Math.sin(shoulder) + 250 * Math.sin(shoulder + elbow)).toBeCloseTo(200, 6);
  }
  expect(reach(300, 250, 900, 0).can).toBe(false);
});

it("settles where control theory says", () => {
  const run = (v: Record<string, number>) => { let s: State = [0, 0, 0]; for (let i = 0; i < 40000; i++) s = rk4(pidStep(v, 1), s, 0.001); return s[0]!; };
  expect(run({ Kp: 8, Ki: 0, Kd: 0 })).toBeCloseTo(0.8, 4); // Kp / (2 + Kp)
  expect(run({ Kp: 8, Ki: 4, Kd: 1 })).toBeCloseTo(1, 4);
});

it("shakes as much as the vibration formula says", () => {
  const v = { m: 5, k: 120, c: 6, F: 10, f: 0.8 };
  let s: State = [0, 0], top = 0;
  for (let i = 0; i < 60000; i++) { const t = i * 0.001; s = rk4((q) => springStep(v, t)(q), s, 0.001); if (t > 50) top = Math.max(top, Math.abs(s[0]!)); }
  expect(top).toBeCloseTo(springNumbers(v).swing, 3);
});

it("counts, shifts and refuses only real loops", () => {
  let b = BOARDS.find((x) => x.name === "Counter")!.board;
  for (let pulse = 1; pulse <= 10; pulse++) {
    b = turn(turn(b, { CLK: true }), { CLK: false });
    const l = solve(b);
    expect(l.ONES! + 2 * l.TWOS! + 4 * l.FOURS!, `pulse ${pulse}`).toBe(pulse % 8);
  }
  const shift = BOARDS.find((x) => x.name === "Shift register")!.board, one = turn(turn(shift, { IN: true }), { CLK: true });
  expect([solve(one).L1, solve(one).L2, solve(one).L3]).toEqual([1, 0, 0]);
  expect(loops(b, "F0", "F0")).toBe(false);
  expect(loops(b, "G1", "G1")).toBe(true);
  expect(toCells(b, 8).inputs.CLK).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
});

it("names the nodes of every example circuit", () => {
  for (const { name, circuit } of CIRCUITS) {
    const made = toComponents(circuit);
    expect("problem" in made ? made.problem : "", name).toBe("");
    expect(Object.values(nodes(circuit)), name).toContain("0");
  }
  const led = CIRCUITS[0]!.circuit;
  expect(toComponents({ ...led, wires: led.wires.slice(1) })).toEqual({ problem: "V1 is not connected at its plus side." });
  expect(toComponents({ parts: [], wires: [] })).toEqual({ problem: "Add a source and some parts first." });
});

it("snaps rooms together and sees overlaps", () => {
  const { plan } = PLANS[0]!, kitchen = plan.rooms[1]!;
  expect(moveTo(plan, kitchen, 5.17, 0.1)).toMatchObject({ x: 5, y: 0 });
  expect(clashes(plan).size).toBe(0);
  expect(clashes({ ...plan, rooms: plan.rooms.map((r) => (r.id === 2 ? { ...r, x: 4 } : r)) })).toEqual(new Set([1, 2]));
  expect(toArguments(plan, "My house!").name).toBe("My-house");
  expect(SIMS.every((s) => s.controls.length)).toBe(true);
});

it("never routes a wire of an example back through a part it starts or ends on", () => {
  for (const { name, circuit } of CIRCUITS) for (const [a, b] of circuit.wires) {
    const d = route(circuit, a, place(circuit, b)!, b), points: [number, number][] = [];
    for (const [, c, x, y] of d.matchAll(/([MLHV])(-?\d+)(?: (-?\d+))?/g)) { const last = points.at(-1) ?? [0, 0]; points.push(c === "H" ? [Number(x), last[1]] : c === "V" ? [last[0], Number(x)] : [Number(x), Number(y)]); }
    for (const pin of [a, b]) {
      const part = circuit.parts.find((p) => pin.startsWith(`${p.id}.`))!;
      const hit = points.slice(1).some((p, i) => { const q = points[i]!; for (let k = 0; k <= 40; k++) if (Math.hypot(q[0] + ((p[0] - q[0]) * k) / 40 - part.x, q[1] + ((p[1] - q[1]) * k) / 40 - part.y) < 8) return part.kind !== "ground" && part.kind !== "joint"; return false; });
      expect(hit, `${name}: ${a} to ${b} crosses ${part.id}`).toBe(false);
    }
  }
});
