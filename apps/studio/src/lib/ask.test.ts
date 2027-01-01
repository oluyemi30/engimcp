import { expect, it } from "vitest";
import { ask, quantities } from "./ask";
import { CONCEPTS } from "./concepts";
import { LESSONS } from "./lessons";
import { mark, problem, slip } from "./practice";
import tools from "./tools.fixture.json";
import type { Tool } from "./types";

const find = (q: string) => ask(q, tools as unknown as Tool[]);

it.each([
  ["Explain Kirchhoff's laws", "analyze_circuit"], ["Simulate an AND gate", "analyze_logic"], ["Calculate the concrete required for a slab", "calculate_concrete_quantities"],
  ["Analyse a mechanical shaft", "calculate_shaft"], ["Calculate solar panel requirements", "calculate_solar_system"], ["Teach me Boolean algebra from scratch", "analyze_logic"],
  ["how do I size a cable for my workshop", "calculate_cable"], ["water pump for a pipe", "calculate_pipe_flow"], ["where does a lens form an image", "calculate_lens_image"], ["roof truss", "analyze_frame"], ["plot sin(x)", "analyze_function"],
  ["fit my lab results", "analyze_data"], ["PID tuning", "analyze_control_system"], ["how many blocks for a wall", "calculate_block_wall"], ["design a simple robotic arm", "calculate_arm_position"],
  ["convert psi to bar", "convert_units"], ["Generate a building floor plan", "generate_floor_plan"], ["simulate a JK flip-flop", "simulate_logic"], ["op-amp amplifier", "simulate_circuit"], ["heat lost through insulation", "calculate_wall_heat_loss"], ["gear ratio for a gearbox", "calculate_gear_pair"],
])("%s", (question, tool) => expect(find(question).tool?.name).toBe(tool));

it("teaches when asked to teach", () => {
  const a = find("Teach me how a transistor works");
  expect([a.intent, a.concept?.id, a.lesson?.id]).toEqual(["learn", "transistor", "transistor"]);
  expect(find("Teach me logic gates like I've never encountered them before").lesson?.id).toBe("logic");
  expect(find("Explain Kirchhoff's laws").concept?.id).toBe("kirchhoff");
});

it("puts values where they belong", () => {
  expect(find("cable for 32 A over 40 m").fill).toEqual({ current: "32 A", length: "40 m" });
  expect(find("concrete slab 5 m by 4 m by 150 mm").fill).toEqual({ length: "5 m", width: "4 m", thickness: "150 mm" });
  expect(find("LED resistor, supply voltage 12 V, forward voltage 2 V, current 20 mA").fill).toEqual({ supply_voltage: "12 V", led_forward_voltage: "2 V", led_current: "20 mA" });
  expect(find("shaft torque 300 N m yield strength 350 MPa").fill).toEqual({ torque: "300 N*m", yield_strength: "350 MPa" });
  expect(find("cantilever beam 2 m with 5 kN at the end").fill).toMatchObject({ supports: [{ position: 0, type: "fixed" }], point_loads: [{ position: 2, force: "5 kN" }] });
  expect(find("simplify A AND B OR A AND NOT B").fill).toEqual({ expression: "A AND B OR A AND NOT B" });
});

it("does not guess when a value could go in two places", () => {
  const a = find("shaft with 40 MPa and 90 MPa");
  expect(a.fill).toEqual({});
  expect(a.missing).toContain("Torque");
  expect(quantities("4 lamps in 2 rooms")).toEqual([]);
});

it("says what it cannot do", () => {
  expect(find("layout for a pcb").cannot?.href).toBe("/tools/generate_openbench_schematic");
  expect(find("Analyse this engineering diagram").cannot?.why).toContain("cannot look at pictures");
  expect(find("cfd of a wing").cannot?.href).toBe("/tools");
});

it("only points at tools and lessons that exist", () => {
  const names = new Set((tools as unknown as Tool[]).map((t) => t.name));
  for (const c of CONCEPTS) { if (c.tool) expect(names, c.id).toContain(c.tool); if (c.lesson) expect(LESSONS.map((l) => l.id), c.id).toContain(c.lesson); }
});

it("marks practice problems", () => {
  for (const lesson of LESSONS) for (let seed = 1; seed < 40; seed++) {
    const p = problem(lesson, seed), figure = p.shown.split(" ")[0]!;
    expect(Number.isFinite(p.answer), lesson.id).toBe(true);
    expect(mark(p, figure), `${lesson.id} ${p.shown}`).toBe(true);
    expect(problem(lesson, seed).ask).toBe(p.ask);
    if (Number(figure)) { expect(mark(p, String(Number(figure) * 1.1))).toBe(false); expect(slip(p, String(Number(figure) * 1000))).toBe(true); }
  }
  expect(mark(problem(LESSONS[0]!, 1), "abc")).toBeNull();
});
