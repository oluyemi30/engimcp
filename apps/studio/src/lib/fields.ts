/** What the start screen offers for each kind of work. */
export interface Field { id: string; name: string; about: string; glyph: string; tools: string[]; lessons: string[]; boards?: [string, string][]; workflows?: string[] }

export const FIELDS: Field[] = [
  { id: "civil", name: "Civil and structural", about: "Beams, frames, columns, concrete, footings and channels.", glyph: "analyze_beam", boards: [["/beam", "Draw a beam"]], workflows: ["concrete-beam"], lessons: ["beam"],
    tools: ["analyze_beam", "analyze_frame", "calculate_section_properties", "calculate_column_buckling", "calculate_concrete_beam", "calculate_bearing_capacity", "calculate_open_channel", "calculate_concrete_quantities", "calculate_block_wall"] },
  { id: "mechanical", name: "Mechanical", about: "Shafts, gears, bolts, springs, fatigue, vibration and 3D parts.", glyph: "calculate_gear_pair", workflows: ["motor-shaft"], lessons: ["shaft", "vibration"],
    tools: ["calculate_shaft", "calculate_gear_pair", "calculate_bolt", "calculate_helical_spring", "calculate_stress_state", "calculate_fatigue", "calculate_pressure_vessel", "analyze_vibration", "generate_part"] },
  { id: "electrical", name: "Electrical and electronics", about: "Solar, cables, power, circuits and simulation.", glyph: "simulate_circuit", workflows: ["led-circuit"], lessons: ["led", "transistor", "logic"],
    tools: ["calculate_solar_system", "calculate_cable", "calculate_ac_power", "calculate_transformer", "calculate_ohms_law", "calculate_resistor_value", "calculate_voltage_divider", "calculate_resistor_network", "calculate_capacitor", "calculate_rc_circuit", "calculate_electrical_power", "analyze_circuit", "simulate_circuit", "generate_openbench_schematic"] },
  { id: "digital", name: "Digital and embedded", about: "Logic gates, truth tables, and firmware for microcontrollers.", glyph: "analyze_logic", boards: [["/logic", "Logic gates"], ["/firmware", "Firmware"]], lessons: ["logic", "led"],
    tools: ["analyze_logic", "calculate_resistor_value", "inspect_firmware_projects", "inspect_devices"] },
  { id: "chemical", name: "Chemical, fluids and heat", about: "Pipes, pumps, heat exchangers, walls, gases and reactors.", glyph: "calculate_reactor", lessons: ["pipe", "wall", "reactor"],
    tools: ["calculate_pipe_flow", "calculate_heat_exchanger", "calculate_wall_heat_loss", "calculate_reactor", "calculate_compressible_flow"] },
  { id: "control", name: "Control and robotics", about: "Feedback, stability, and robot arms.", glyph: "calculate_arm_position", lessons: ["arm", "vibration"],
    tools: ["analyze_control_system", "calculate_arm_position", "calculate_arm_angles", "analyze_vibration"] },
  { id: "aerospace", name: "Aerospace", about: "Fast air, shocks, light structures, fatigue and control.", glyph: "calculate_compressible_flow", lessons: ["beam", "vibration"],
    tools: ["calculate_compressible_flow", "calculate_fatigue", "analyze_frame", "calculate_stress_state", "analyze_control_system", "analyze_vibration"] },
  { id: "architecture", name: "Architecture and building", about: "Quantities for concrete and walls, heat loss, and solar for a house.", glyph: "calculate_block_wall", boards: [["/beam", "Draw a beam"]], lessons: ["wall", "beam"],
    tools: ["calculate_concrete_quantities", "calculate_block_wall", "calculate_wall_heat_loss", "calculate_solar_system", "analyze_beam", "calculate_section_properties"] },
  { id: "student", name: "Studying", about: "Short lessons, the maths tools, and the working behind every answer.", glyph: "calculate_symbolic", boards: [["/learn", "Lessons"], ["/formulas", "Formulas and ideas"], ["/logic", "Logic gates"], ["/beam", "Draw a beam"]], lessons: ["beam", "led", "logic", "pipe"],
    tools: ["analyze_function", "analyze_data", "calculate_symbolic", "calculate_equation_solution", "calculate_matrix", "calculate_expression", "calculate_numerical_integral", "convert_units"] },
];
