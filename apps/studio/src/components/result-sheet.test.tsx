import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { ToolResult } from "@/lib/types";
import { ResultSheet } from "./result-sheet";

const base: ToolResult = {
  status: "success", tool: "calculate_resistor_value", execution_id: "0123456789", result: { resistance: 500 }, units: { resistance: "ohm" },
  method: "R = V / I", assumptions: ["Steady DC"], warnings: ["Check the datasheet"],
  validation: { checks: [{ name: "kirchhoff_voltage_law", passed: true, detail: "" }], physically_verified: false },
  provenance: { origin: "calculated", engine: "engimcp-electronics", version: "0.1.0" }, error: null,
};

it("shows the value, its origin and that no hardware test was done", () => {
  render(<ResultSheet data={base} />);
  expect(screen.getByText("500 Ω")).toBeTruthy();
  expect(screen.getByText("Calculated")).toBeTruthy();
  expect(screen.getByText("Hardware test").nextSibling?.textContent).toBe("None");
  expect(screen.getByText("Check the datasheet")).toBeTruthy();
});

it("makes a failed check obvious", () => {
  render(<ResultSheet data={{ ...base, validation: { checks: [{ name: "x", passed: false, detail: "" }], physically_verified: false } }} />);
  expect(screen.getByText("Failed")).toBeTruthy();
});

it("draws one plot per signal", () => {
  render(<ResultSheet data={{ ...base, result: { time: [0, 1, 2], signals: [{ name: "v(out)", unit: "V", samples: [0, 1, 2] }, { name: "i(V1)", unit: "A", samples: [1, 1, 1] }] } }} />);
  expect(screen.getAllByRole("img")).toHaveLength(2);
});

it("explains an error", () => {
  render(<ResultSheet data={{ ...base, status: "error", result: null, error: { code: "invalid_input", message: "led_current: too small", details: [] } }} />);
  expect(screen.getByText("led_current: too small")).toBeTruthy();
});

it("shows memory use, a log and a missing line number of a build", () => {
  render(<ResultSheet data={{ ...base, units: { "flash.used": "bytes" }, result: { succeeded: false, flash: { used: 1488 }, errors: [{ file: null, message: "x" }], log_end: "one\ntwo" } }} />);
  expect(screen.getByText("No")).toBeTruthy();
  expect(screen.getByText("1488 bytes")).toBeTruthy();
  expect(screen.queryByText("null")).toBeNull();
  expect(screen.getByLabelText("Log end").tagName).toBe("PRE");
});

it("shows the working when asked, and copes with older results", () => {
  render(<ResultSheet data={{ ...base, working: [{ title: "Resistance", formula: "V / I", numbers: "5 / 0.01", value: 500, unit: "ohm", meaning: "" }] }} />);
  expect(screen.getByRole("button", { name: "Show the working" }).getAttribute("aria-expanded")).toBe("false");
  expect(screen.getByText("5 / 0.01")).toBeTruthy();
});
