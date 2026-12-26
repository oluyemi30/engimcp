import { describe, expect, it } from "vitest";
import { fieldsOf, toArguments } from "./form";
import { quantity } from "./format";
import type { Schema } from "./types";

const volts: Schema = { anyOf: [{ type: "number" }, { type: "string" }], "x-unit": "volt", description: 'Number in volt, or a string with a unit such as "12 V"' };
const schema: Schema = {
  $defs: { Mode: { enum: ["a", "b"], type: "string" } }, required: ["supply", "count"],
  properties: {
    supply: volts, load: { anyOf: [volts, { type: "null" }], default: null }, count: { type: "integer", default: 1 },
    mode: { $ref: "#/$defs/Mode" }, parts: { type: "array" },
  },
};

describe("fieldsOf", () => {
  it("recognises each kind of field, also when optional", () => {
    const fields = fieldsOf(schema);
    expect(fields.map((f) => f.kind)).toEqual(["quantity", "quantity", "integer", "choice", "json"]);
    expect(fields[0]).toMatchObject({ required: true, unit: "volt", placeholder: "12 V" });
    expect(fields[1]).toMatchObject({ required: false, unit: "volt", initial: "" });
    expect(fields[3]?.choices).toEqual(["a", "b"]);
  });
});

describe("toArguments", () => {
  const fields = fieldsOf(schema);
  it("keeps units as text and leaves out empty optional fields", () => {
    expect(toArguments(fields, { supply: " 12 V ", count: "2", parts: "[1]" })).toEqual({ arguments: { supply: "12 V", count: 2, parts: [1] } });
  });
  it("reports problems by field", () => {
    expect(toArguments(fields, { count: "1.5", parts: "[" })).toEqual({ errors: { supply: "Supply is needed", count: "Enter a whole number", parts: "This is not valid JSON" } });
  });
});

describe("quantity", () => {
  it.each([[500, "ohm", "500 Ω"], [0.0196078, "A", "19.608 mA"], [999.99999999, "V", "1 kV"], [0, "V", "0 V"], [-0.02, "A", "-20 mA"], [1e-14, "F", "0.01 pF"], [42, "", "42"], [1.5, "kPa", "1.5 kPa"]])("%s %s", (value, unit, text) => {
    expect(quantity(value, unit)).toBe(text);
  });
});

it("reads a column pasted from a spreadsheet", () => {
  const fields = fieldsOf({ properties: { x: { type: "array", items: { type: "number" } } }, required: ["x"] });
  expect(toArguments(fields, { x: "1\n2.5\n-3e2" })).toEqual({ arguments: { x: [1, 2.5, -300] } });
  expect(toArguments(fields, { x: "[1, 2]" })).toEqual({ arguments: { x: [1, 2] } });
  expect(toArguments(fields, { x: "1, two" })).toEqual({ errors: { x: '"two" is not a number' } });
});
