import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as kit from "replicad";
import make from "replicad-opencascadejs";
import { beforeAll, describe, expect, it } from "vitest";
import { buildPart, stepFile } from "./build-part";
import { measure, together } from "./cad";
import { areaOf, crosses, type Design, fault, fresh, PARTS, readDesign, says, type Step, writeDesign } from "./design";
import { fromOcct } from "./occt";

const need = createRequire(import.meta.url), π = Math.PI;
let reader: Parameters<typeof fromOcct>[0];
beforeAll(async () => {
  kit.setOC(await (make as unknown as (o: object) => Promise<Parameters<typeof kit.setOC>[0]>)({ wasmBinary: readFileSync(need.resolve("replicad-opencascadejs/wasm")), print: () => {} }));
  reader = await (need("occt-import-js") as () => Promise<typeof reader>)();
}, 60_000);
const design = (...steps: [Step["kind"], object][]): Design => ({ name: "Test", steps: steps.reduce<Step[]>((all, [kind, more]) => [...all, fresh(kind, all, more)], []) });
const plate: [Step["kind"], object] = ["block", { shape: { kind: "rect", w: 100, h: 60, r: 0 }, depth: 10 }];
const rect = (w: number, h: number, r = 0) => ({ kind: "rect", w, h, r }), circle = (d: number) => ({ kind: "circle", d });

describe("the volume that a hand calculation gives", () => {
  it.each<[string, Design, number]>([
    ["a plate", design(plate), 60000],
    ["rounded corners", design(["block", { shape: rect(100, 60, 8), depth: 10 }]), (6000 - (4 - π) * 64) * 10],
    ["a six-sided bar", design(["block", { shape: { kind: "polygon", sides: 6, across: 30 }, depth: 10 }]), 6 * 15 * 15 * Math.tan(π / 6) * 10],
    ["an outline", design(["block", { shape: { kind: "outline", points: [[0, 0], [40, 0], [40, 5], [5, 5], [5, 30], [0, 30]], r: 0 }, depth: 20 }]), (200 + 125) * 20],
    ["four holes in a grid", design(plate, ["hole", { d: 8, copies: { kind: "grid", nx: 2, ny: 2, dx: 80, dy: 40 } }]), 60000 - 4 * π * 16 * 10],
    ["six holes in a ring", design(plate, ["hole", { d: 6, copies: { kind: "ring", n: 6, d: 40 } }]), 60000 - 6 * π * 9 * 10],
    ["a hole that stops, with room for a bolt head", design(plate, ["hole", { d: 5, depth: 8, head: { d: 10, depth: 3 } }]), 60000 - π * 6.25 * 8 - π * (25 - 6.25) * 3],
    ["holes from the front, the back, the left and the right", design(["block", { shape: rect(50, 40), depth: 30 }], ["hole", { d: 6, side: "front", at: [-15, 20], depth: 10 }], ["hole", { d: 6, side: "back", at: [15, 20], depth: 12 }], ["hole", { d: 6, side: "left", at: [-8, 6], depth: 7 }], ["hole", { d: 6, side: "right", at: [8, 6], depth: 5 }], ["hole", { d: 4, side: "bottom", at: [0, 0], depth: 3 }]), 60000 - π * 9 * 34 - π * 4 * 3],
    ["a hole right through from the side", design(["block", { shape: rect(40, 40), depth: 40 }], ["hole", { d: 12, side: "left", at: [0, 20] }]), 64000 - π * 36 * 40],
    ["upright rounded edges", design(plate, ["round", { size: 8, edges: "upright" }]), (6000 - (4 - π) * 64) * 10],
    ["one edge that was clicked", design(plate, ["round", { size: 5, edges: "picked", points: [[50, 29.6, 6]] }]), 60000 - (1 - π / 4) * 25 * 10],
    ["a bevel on one edge that was clicked", design(plate, ["bevel", { size: 2, edges: "picked", points: [[20, 30, 10]] }]), 60000 - 2 * 100],
    ["a hollow box", design(["block", { shape: rect(80, 50), depth: 30 }], ["hollow", { wall: 3 }]), 80 * 50 * 30 - 74 * 44 * 27],
    ["a tube, open at both ends", design(["block", { shape: circle(40), depth: 30 }], ["hollow", { wall: 4, open: "both" }]), π * (400 - 256) * 30],
    ["a mirror image", design(["block", { shape: rect(20, 10), at: [30, 0], depth: 5 }], ["mirror", { across: "x" }]), 2000],
    ["a spun shape", design(["spin", { points: [[10, 0], [30, 0], [30, 5], [10, 5]] }]), π * (900 - 100) * 5],
    ["a cone, by Pappus", design(["spin", { points: [[0, 0], [20, 0], [0, 30]] }]), (π * 400 * 30) / 3],
    ["two crossing bars of the same size", design(["block", { shape: circle(40), depth: 120, from: -60 }], ["block", { shape: circle(40), way: "side", depth: 120, from: -60 }]), 2 * π * 400 * 120 - (16 * 8000) / 3],
    ["a pocket cut from the front", design(["block", { shape: rect(40, 40), depth: 40 }], ["block", { how: "cut", shape: rect(10, 10), way: "front", at: [5, 20], from: -20, depth: 15 }]), 64000 - 1500],
  ])("%s", (_, d, want) => {
    const got = buildPart(kit, d); expect(got.problems).toEqual({}); expect(got.notes).toEqual({});
    expect(Math.abs(got.size!.volume / want - 1)).toBeLessThan(1e-7);
    const m = measure(got.part!); expect(m.closed).toBe(true); expect(Math.abs(m.volume / want - 1)).toBeLessThan(0.004); m.size.forEach((v, k) => expect(Math.abs(v - got.size!.size[k]!)).toBeLessThan(0.05));
  });
});

it("puts shapes where their numbers say", () => {
  const box = (more: object) => { const s = buildPart(kit, design(["block", { shape: rect(10, 20), at: [100, 200], from: 7, depth: 3, ...more }])).size!; return [s.min, s.max]; };
  expect(box({ way: "top" })).toEqual([[95, 190, 7], [105, 210, 10]]); expect(box({ way: "front" })).toEqual([[95, 7, 190], [105, 10, 210]]); expect(box({ way: "side" })).toEqual([[7, 95, 190], [10, 105, 210]]);
  const spun = (way: string) => { const s = buildPart(kit, design(["spin", { points: [[0, 0], [5, 0], [5, 8], [0, 8]], way, at: [100, 200], from: 7 }])).size!; return [s.min, s.max]; };
  expect(spun("top")).toEqual([[95, 195, 7], [105, 205, 15]]); expect(spun("front")).toEqual([[95, 7, 195], [105, 15, 205]]); expect(spun("side")).toEqual([[7, 95, 195], [15, 105, 205]]);
});

it.each(PARTS.map((p) => [p.design.name, p.design] as const))("builds the example %s, and another reader finds the same part in its STEP file", async (_, d) => {
  const got = buildPart(kit, d); expect([got.problems, got.notes, got.pieces]).toEqual([{}, {}, 1]);
  const text = await stepFile(kit, d); expect(text).toContain("ISO-10303-21"); expect(text).toContain(d.name);
  const back = together(fromOcct(reader, "STEP", new TextEncoder().encode(text).buffer as ArrayBuffer).parts.map(measure)); expect(back.closed).toBe(true);
  expect(Math.abs(back.volume / got.size!.volume - 1)).toBeLessThan(0.001); back.size.forEach((v, k) => expect(Math.abs(v - got.size!.size[k]!)).toBeLessThan(0.02)); back.centre.forEach((v, k) => expect(Math.abs(v - got.size!.centre[k]!)).toBeLessThan(0.05));
  expect(readDesign(writeDesign(d))).toEqual(d);
}, 60_000);

it("says which step did not work, and keeps the rest", () => {
  const got = buildPart(kit, design(plate, ["round", { size: 40, edges: "upright" }], ["hole", { d: 10 }], ["hole", { d: 5, at: [500, 0] }], ["block", { how: "cut", shape: rect(300, 300), from: -5, depth: 50 }]));
  expect(Object.keys(got.problems)).toEqual(["2", "5"]); expect(got.problems[2]).toMatch(/smaller/); expect(got.problems[5]).toMatch(/whole part/); expect(got.notes[4]).toMatch(/changes nothing/);
  expect(got.size!.volume).toBeCloseTo(60000 - π * 25 * 10, 4);
  expect(buildPart(kit, design(plate, ["block", { at: [500, 0] }])).pieces).toBe(2);
  const off = design(plate, ["hole", {}]); off.steps[1]!.off = true; expect(buildPart(kit, off).size!.volume).toBeCloseTo(60000, 4);
  expect(buildPart(kit, design(["hole", {}])).part).toBeNull();
});

it("finds faults before it builds", () => {
  const f = (kind: Step["kind"], more: object, first = false) => fault(fresh(kind, [], more), first);
  expect(f("block", { shape: rect(0, 5) })).toMatch(/width/); expect(f("block", { shape: rect(10, 10, 5) })).toMatch(/radius/); expect(f("block", { shape: { kind: "polygon", sides: 2.5, across: 5 } })).toMatch(/sides/); expect(f("block", { copies: { kind: "grid", nx: 50, ny: 50, dx: 1, dy: 1 } })).toMatch(/200/); expect(f("block", { depth: NaN })).toMatch(/depth/); expect(f("block", { how: "cut" }, true)).toMatch(/add a shape/);
  expect(f("spin", { points: [[-1, 0], [5, 0], [5, 5]] })).toMatch(/one side/); expect(f("hole", { head: { d: 5, depth: 2 } })).toMatch(/wider/); expect(f("round", { edges: "picked" })).toMatch(/Click/); expect(f("block", {})).toBeNull();
  expect(crosses([[0, 0], [10, 10], [10, 0], [0, 10]])).toBe(true); expect(crosses([[0, 0], [10, 0], [5, 0], [5, 5]])).toBe(true); expect(crosses([[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(false); expect(areaOf([[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(100);
});

it("does not trust a design file", () => {
  for (const bad of ["", "{}", '{"engimcp":"part-1","steps":[]}', '{"engimcp":"part-1","steps":[{"kind":"evil"}]}', '{"engimcp":"part-1","steps":[{"kind":"hole","d":"8"}]}', JSON.stringify({ engimcp: "part-1", steps: Array(61).fill({ kind: "mirror", across: "x" }) })]) expect(() => readDesign(bad)).toThrow(/not an EngiMCP design/);
  expect(readDesign('{"engimcp":"part-1","name":"  ","steps":[{"kind":"mirror","across":"y","extra":1}]}')).toEqual({ name: "My part", steps: [{ id: 1, kind: "mirror", across: "y" }] });
  expect(PARTS.flatMap((p) => p.design.steps.map(says)).join(" ")).not.toMatch(/undefined|NaN/);
});
