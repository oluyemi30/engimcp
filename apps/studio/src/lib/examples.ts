/** Starting values for the "Fill in an example" button. */
export const EXAMPLES: Record<string, Record<string, unknown>> = {
  calculate_resistor_value: { supply_voltage: "12 V", led_forward_voltage: "2 V", led_current: "20 mA" },
  calculate_ohms_law: { voltage: "5 V", current: "10 mA" },
  calculate_electrical_power: { voltage: "230 V", resistance: "529 ohm" },
  calculate_voltage_divider: { input_voltage: "12 V", r1: "10 kohm", r2: "4.7 kohm", load_resistance: "100 kohm" },
  calculate_resistor_network: { connection: "parallel", resistances: ["1 kohm", "2.2 kohm"] },
  calculate_capacitor: { capacitance: "100 nF", voltage: "5 V", frequency: "1 kHz" },
  calculate_rc_circuit: { resistance: "1 kohm", capacitance: "1 uF", supply_voltage: "5 V", time: "1 ms" },
  analyze_circuit: { components: [
    { type: "voltage_source", id: "V1", positive: "in", negative: "0", voltage: "12 V" },
    { type: "resistor", id: "R1", positive: "in", negative: "out", resistance: "1 kohm" },
    { type: "resistor", id: "R2", positive: "out", negative: "0", resistance: "2 kohm" }] },
  simulate_circuit: { analysis: "transient", stop_time: "5 ms", components: [
    { type: "step_voltage_source", id: "V1", positive: "in", negative: "0", voltage: "5 V" },
    { type: "resistor", id: "R1", positive: "in", negative: "out", resistance: "1 kohm" },
    { type: "capacitor", id: "C1", positive: "out", negative: "0", capacitance: "1 uF" }] },
  convert_units: { value: 100, from_unit: "psi", to_unit: "kPa" },
  calculate_expression: { expression: "sqrt(a**2 + b**2)", variables: { a: 3, b: 4 } },
  calculate_symbolic: { operation: "integrate", expression: "x**2 * sin(x)" },
  calculate_equation_solution: { equation: "x**2 - 5*x + 6 = 0" },
  calculate_numerical_root: { expression: "cos(x) - x", lower: 0, upper: 1 },
  calculate_numerical_integral: { expression: "exp(-x**2)", lower: -5, upper: 5 },
  calculate_matrix: { operation: "solve", a: [[2, 1], [1, 3]], b: [[3], [5]] },
  inspect_openbench_components: { query: "resistor" },
  generate_openbench_schematic: { name: "LED indicator", parts: [
    { ref: "V1", component_id: "cmp_vsource_dc", parameters: { voltage: 12 } },
    { ref: "R1", component_id: "cmp_resistor_generic", parameters: { resistance: 510 } },
    { ref: "D1", component_id: "cmp_led_generic" }, { ref: "G1", component_id: "cmp_ground" }],
    connections: [
      [{ ref: "V1", pin: "pos" }, { ref: "R1", pin: "p1" }], [{ ref: "R1", pin: "p2" }, { ref: "D1", pin: "anode" }],
      [{ ref: "V1", pin: "neg" }, { ref: "D1", pin: "cathode" }, { ref: "G1", pin: "gnd" }]] },
};
