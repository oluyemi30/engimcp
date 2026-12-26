import { expect, it } from "vitest";
import { behind, BOARDS, solve, table, toGates } from "./logic";

const board = (name: string) => BOARDS.find((b) => b.name === name)!.board;

it("adds with the full adder", () => {
  const t = table(board("Full adder"))!;
  expect(t.inputs).toEqual(["A", "B", "CIN"]);
  for (const r of t.rows) expect(r.out[0]! + 2 * r.out[1]!).toBe(r.in.reduce<number>((a, b) => a + b, 0));
});

it("selects A or B with S", () => {
  for (const r of table(board("Selector"))!.rows) expect(r.out[0]).toBe(r.in[2] ? r.in[1] : r.in[0]);
});

it("leaves out what is not wired, and never hangs on a loop", () => {
  const half = board("Half adder"), wires = { ...half.wires };
  delete wires["G2.1"];
  expect(table({ ...half, wires })!.outputs).toEqual(["SUM"]);
  expect(toGates({ ...half, wires }).gates.map((g) => g.id)).toEqual(["G1", "SUM"]);
  const loop = { ...half, wires: { ...half.wires, "G1.0": "G1" } };
  expect(solve(loop).SUM).toBeUndefined();
  expect(behind(half, "SUM").has("G1")).toBe(true);
  expect(table({ parts: [], wires: {} })).toBeNull();
});
