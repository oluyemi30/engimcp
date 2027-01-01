/** What the start screen offers for each kind of work. */
export interface Field { id: string; name: string; about: string; glyph: string; tools: string[]; lessons: string[]; boards?: [string, string][]; workflows?: string[] }

/** The symbol of each page that is not a tool. */
export const BOARD_GLYPH: Record<string, string> = { "/beam": "analyze_beam", "/logic": "analyze_logic", "/circuit": "simulate_circuit", "/plan": "generate_floor_plan", "/cad": "generate_part", "/design": "generate_part", "/firmware": "generate_firmware", "/lab": "analyze_vibration", "/lab/gears": "calculate_gear_pair", "/lab/spring": "analyze_vibration", "/lab/throw": "calculate_expression", "/lab/arm": "calculate_arm_position", "/robot": "calculate_arm_angles", "/lab/pid": "analyze_control_system" };

export const FIELDS: Field[] = [
  { id: "civil", name: "Civil and structural", about: "Beams, frames, columns, concrete, footings and channels.", glyph: "analyze_beam", boards: [["/beam", "Draw a beam"]], workflows: ["concrete-beam"], lessons: ["beam"],
    tools: ["analyze_beam", "analyze_frame", "calculate_section_properties", "calculate_column_buckling", "calculate_concrete_beam", "calculate_bearing_capacity", "calculate_open_channel", "calculate_concrete_quantities", "calculate_block_wall"] },
  { id: "mechanical", name: "Mechanical", about: "Shafts, gears, bolts, springs, fatigue, vibration and 3D parts.", glyph: "calculate_gear_pair", boards: [["/design", "Design a part"], ["/cad", "CAD files"], ["/lab/gears", "Gears"], ["/lab/spring", "Mass on a spring"], ["/lab/throw", "Throw a ball"]], workflows: ["motor-shaft"], lessons: ["shaft", "hollow", "vibration"],
    tools: ["calculate_shaft", "calculate_gear_pair", "calculate_bolt", "calculate_helical_spring", "calculate_stress_state", "calculate_fatigue", "calculate_pressure_vessel", "analyze_vibration", "generate_part"] },
  { id: "electrical", name: "Electrical and electronics", about: "Solar, cables, power, circuits and simulation.", glyph: "simulate_circuit", boards: [["/circuit", "Circuits"], ["/logic", "Logic gates"]], workflows: ["led-circuit"], lessons: ["led", "transistor", "logic"],
    tools: ["calculate_solar_system", "calculate_cable", "calculate_ac_power", "calculate_transformer", "calculate_ohms_law", "calculate_resistor_value", "calculate_voltage_divider", "calculate_resistor_network", "calculate_capacitor", "calculate_rc_circuit", "calculate_electrical_power", "analyze_circuit", "simulate_circuit", "generate_openbench_schematic"] },
  { id: "digital", name: "Digital and embedded", about: "Logic gates, truth tables, and firmware for microcontrollers.", glyph: "analyze_logic", boards: [["/logic", "Logic gates"], ["/circuit", "Circuits"], ["/firmware", "Firmware"]], lessons: ["logic", "led"],
    tools: ["analyze_logic", "simulate_logic", "calculate_resistor_value", "inspect_firmware_projects", "inspect_devices"] },
  { id: "chemical", name: "Chemical, fluids and heat", about: "Pipes, pumps, heat exchangers, walls, gases and reactors.", glyph: "calculate_reactor", lessons: ["pipe", "wall", "reactor"],
    tools: ["calculate_pipe_flow", "calculate_heat_exchanger", "calculate_wall_heat_loss", "calculate_reactor", "calculate_compressible_flow"] },
  { id: "control", name: "Control and robotics", about: "Feedback, stability, and robot arms.", glyph: "calculate_arm_position", boards: [["/robot", "Robot Lab"], ["/lab/arm", "Robot arm"], ["/lab/pid", "PID controller"], ["/lab/spring", "Mass on a spring"]], lessons: ["arm", "torque", "vibration"],
    tools: ["analyze_control_system", "calculate_arm_position", "calculate_arm_angles", "analyze_vibration"] },
  { id: "aerospace", name: "Aerospace", about: "Fast air, shocks, light structures, fatigue and control.", glyph: "calculate_compressible_flow", lessons: ["beam", "vibration"],
    tools: ["calculate_compressible_flow", "calculate_fatigue", "analyze_frame", "calculate_stress_state", "analyze_control_system", "analyze_vibration"] },
  { id: "architecture", name: "Architecture and building", about: "Floor plans in 3D, quantities, heat loss, and solar for a house.", glyph: "generate_floor_plan", boards: [["/plan", "Floor plan"], ["/cad", "CAD files"], ["/beam", "Draw a beam"]], lessons: ["wall", "beam"],
    tools: ["generate_floor_plan", "calculate_concrete_quantities", "calculate_block_wall", "calculate_wall_heat_loss", "calculate_solar_system", "analyze_beam", "calculate_section_properties"] },
  { id: "student", name: "Studying", about: "Short lessons, the maths tools, and the working behind every answer.", glyph: "calculate_symbolic", boards: [["/learn", "Lessons"], ["/formulas", "Formulas and ideas"], ["/lab", "Simulations"]], lessons: ["beam", "led", "logic", "pipe", "lens"],
    tools: ["analyze_function", "analyze_data", "calculate_lens_image", "calculate_symbolic", "calculate_equation_solution", "calculate_matrix", "calculate_expression", "calculate_numerical_integral", "convert_units"] },
];
