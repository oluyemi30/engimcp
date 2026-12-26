/** Schematic-style symbols, drawn on a 48 by 32 grid with leads at mid-height. */
const PATHS: Record<string, string> = {
  resistor: "M2 16h8l3-7 5 14 5-14 5 14 5-14 3 7h10",
  led: "M2 16h16M18 7v18l14-9zM32 7v18M32 16h14M33 5l6-4M39 1h-3M39 1v3M39 8l6-4M45 4h-3M45 4v3",
  divider: "M24 1v4l-5 1.5 10 3-10 3 5 1.5v4l-5 1.5 10 3-10 3 5 1.5v3M24 16h16M40 14v4",
  parallel: "M2 16h8M10 7v18M10 7h5l2-3 4 6 4-6 4 6 2-3h7M10 25h5l2-3 4 6 4-6 4 6 2-3h7M38 7v18M38 16h8",
  capacitor: "M2 16h19M21 5v22M27 5v22M27 16h19",
  rc: "M4 4v24h40M4 28C12 10 22 8 44 7",
  power: "M27 2 14 18h9l-3 12 14-17h-9z",
  ohm: "M12 27h8c-5-3-8-7-8-12a12 11 0 0 1 24 0c0 5-3 9-8 12h8",
  circuit: "M8 6h32v20H8zM8 12v8M4 14h8M6 18h4M20 6l2-3 4 6 2-3M40 12v8",
  gate: "M14 4h10a12 12 0 0 1 0 24H14zM4 10h10M4 22h10M36 16h9",
  sun: "M24 10a6 6 0 1 0 0 12 6 6 0 0 0 0-12M24 2v4M24 26v4M10 16h4M34 16h4M14 6l3 3M31 23l3 3M34 6l-3 3M17 23l-3 3",
  cable: "M2 16h14M32 16h14M16 8h16v16H16zM16 13h16M16 19h16",
  triangle: "M6 27h36V5zM36 27v-5h6",
  coils: "M4 6h10M4 26h10M14 6c8 0 8 7 0 7 8 0 8 6 0 6 8 0 8 7 0 7M34 6c-8 0-8 7 0 7-8 0-8 6 0 6-8 0-8 7 0 7M34 6h10M34 26h10M24 4v24",
  bricks: "M4 4h40v24H4zM4 12h40M4 20h40M18 4v8M32 4v8M11 12v8M25 12v8M39 12v8M18 20v8M32 20v8",
  bag: "M14 8h20l3 20H11zM18 8l2-5h8l2 5M18 18h12",
  plot: "M6 2v26h38M8 24C16 24 16 6 24 6s8 14 18 4",
  points: "M6 2v26h38M12 22h.1M18 19h.1M23 14h.1M30 12h.1M36 7h.1M10 24L40 5",
  wave: "M2 16c5-18 10-18 15 0s10 18 15 0 9-14 14-6",
  convert: "M6 11h32l-7-7M42 21H10l7 7",
  sum: "M34 7V4H14l11 12-11 12h20v-3",
  integral: "M30 5c-5-4-7 1-7 11s-2 15-7 11M34 12l6 8M40 12l-6 8",
  root: "M4 16h40M8 28C16 28 20 4 40 4M24 12v8",
  matrix: "M12 4H7v24h5M36 4h5v24h-5M17 10h2M29 10h2M17 22h2M29 22h2M23 16h2",
  equals: "M10 12h28M10 20h28",
  chip: "M14 5h20v22H14zM14 10H7M14 16H7M14 22H7M34 10h7M34 16h7M34 22h7M21 5a3 3 0 0 0 6 0",
  check: "M12 17l8 8L37 6",
  file: "M14 3h14l7 7v19H14zM28 3v7h7M19 16h11M19 22h11",
  beam: "M4 12h40M10 12l-5 9h10zM38 12l-5 9h10zM24 1v9M20 6l4 4 4-4M2 25h44",
  truss: "M4 26h40L24 6zM14 16h20M14 16l10 10 10-10",
  section: "M14 4h20M14 28h20M24 4v24M14 4v4h7v16h-7v4M34 4v4h-7v16h7v4",
  column: "M24 1v5M18 6h12M20 6c-8 7 8 13 0 20M28 6c-8 7 8 13 0 20M14 26h20M14 30h20",
  concrete: "M12 3h24v26H12zM17 24h.1M24 24h.1M31 24h.1M16 8h16",
  footing: "M20 2h8v12h10v7H10v-7h10zM4 21h40M12 25l-4 5M24 25v5M36 25l4 5",
  channel: "M4 6l9 20h22l9-20M8 13c5-3 8 3 13 0s8 3 13 0 4 1 6 0",
  stress: "M16 8h16v16H16zM10 16H2M5 13l-3 3 3 3M38 16h8M43 13l3 3-3 3M24 5V0M24 27v5",
  shaft: "M8 10h32v12H8zM8 10a3 6 0 0 0 0 12M40 10a3 6 0 0 1 0 12M20 5a10 14 0 0 1 0 22M17 24l3 3 3-4",
  fatigue: "M2 26C6 8 9 8 12 17s6 8 9 0 6-8 9 0 5 8 8 0 4-6 6-4M4 4c10 0 20 6 40 6",
  spring: "M4 16h5l3-10 5 20 5-20 5 20 5-20 5 20 3-10h4",
  gear: "M24 9a7 7 0 1 0 0 14 7 7 0 0 0 0-14M22 2h4l1 4 4 2 4-2 3 4-3 3v4l3 3-3 4-4-2-4 2-1 4h-4l-1-4-4-2-4 2-3-4 3-3v-4l-3-3 3-4 4 2 4-2z",
  bolt: "M8 6h8v20H8zM16 11h24v10H16M22 11l3 10M28 11l3 10M34 11l3 10",
  vessel: "M12 5h24a11 11 0 0 1 0 22H12a11 11 0 0 1 0-22M24 11v10M20 14l4-3 4 3M20 18l4 3 4-3",
  vibration: "M2 16h6M8 9v14M8 16l3-5 4 10 4-10 4 10 3-5h4M30 8h14v16H30z",
  pipe: "M2 9h44M2 23h44M8 16h26M29 12l5 4-5 4",
  wall: "M16 3v26M24 3v26M32 3v26M4 10c4 0 4 0 8 2M36 20l8 4M4 20h6",
  exchanger: "M2 8h30a7 7 0 0 1 0 14H8M12 18l-4 4 4 4M46 28H20M24 2v28",
  shock: "M4 16l14-9v18zM22 3c8 7 8 19 0 26M31 5c5 6 5 16 0 22M39 8c3 5 3 11 0 16",
  reactor: "M14 6v16a10 6 0 0 0 20 0V6M10 6h28M24 1v16M17 17h14M20 21h8",
  loop: "M2 10h8M14 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8M18 10h6M24 4h12v12H24zM36 10h10M42 10v16H14V14",
  arm: "M4 28h14M11 28V20M11 20 24 7l13 8M37 15l6-3M37 15l5 5M11 17a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  part: "M24 3 42 11v11L24 30 6 22V11zM6 11l18 8 18-8M24 19v11",
  device: "M18 4h12v9H18zM14 13h20v8a6 6 0 0 1-6 6h-8a6 6 0 0 1-6-6zM22 7v2M26 7v2M24 27v4",
  code: "M16 8 7 16l9 8M32 8l9 8-9 8M27 5l-6 22",
  folder: "M6 7h13l4 4h19v16H6zM6 14h36",
  build: "M14 6h20v20H14zM19 11h10v10H19M14 12H8M14 20H8M34 12h6M34 20h6M20 6V2M28 6V2M20 26v4M28 26v4",
  search: "M21 5a9 9 0 1 0 0 18 9 9 0 0 0 0-18M28 21l10 8",
};

const TOOL: Record<string, string> = {
  calculate_resistor_value: "led", calculate_ohms_law: "ohm", calculate_electrical_power: "power", calculate_voltage_divider: "divider",
  calculate_resistor_network: "parallel", calculate_capacitor: "capacitor", calculate_rc_circuit: "rc", analyze_circuit: "circuit",
  simulate_circuit: "wave", analyze_logic: "gate", calculate_solar_system: "sun", calculate_cable: "cable", calculate_ac_power: "triangle", calculate_transformer: "coils",
  calculate_concrete_quantities: "bag", calculate_block_wall: "bricks", analyze_function: "plot", analyze_data: "points", convert_units: "convert", calculate_expression: "sum", calculate_symbolic: "integral",
  calculate_equation_solution: "equals", calculate_numerical_root: "root", calculate_numerical_integral: "integral", calculate_matrix: "matrix",
  analyze_beam: "beam", analyze_frame: "truss", calculate_section_properties: "section", calculate_column_buckling: "column",
  calculate_concrete_beam: "concrete", calculate_bearing_capacity: "footing", calculate_open_channel: "channel",
  calculate_stress_state: "stress", calculate_shaft: "shaft", calculate_fatigue: "fatigue", calculate_helical_spring: "spring",
  calculate_gear_pair: "gear", calculate_bolt: "bolt", calculate_pressure_vessel: "vessel", analyze_vibration: "vibration",
  calculate_pipe_flow: "pipe", calculate_wall_heat_loss: "wall", calculate_heat_exchanger: "exchanger",
  calculate_compressible_flow: "shock", calculate_reactor: "reactor",
  analyze_control_system: "loop", calculate_arm_position: "arm", calculate_arm_angles: "arm", generate_part: "part",
  inspect_firmware_projects: "folder", inspect_firmware_project: "search", inspect_firmware_source: "code",
  validate_firmware_project: "check", generate_firmware: "build", inspect_devices: "device",
  inspect_openbench: "chip", inspect_openbench_components: "search", generate_openbench_schematic: "circuit",
  validate_openbench_schematic: "check", simulate_openbench_schematic: "wave", generate_kicad_schematic: "file",
};

/** One colour for each discipline, the same as on the website. */
const COLOURS: [RegExp, string][] = [
  [/firmware|devices/, "text-embedded"],
  [/openbench|kicad/, "text-schematics"],
  [/function|_data|expression|symbolic|equation|numerical|matrix|convert/, "text-maths"],
  [/quantities|block_wall|beam|frame|section|column|bearing|channel/, "text-civil"],
  [/stress|shaft|fatigue|spring|gear|bolt|vessel|vibration/, "text-mechanical"],
  [/pipe|wall|exchanger|compressible|reactor/, "text-fluids"],
  [/control|arm_/, "text-control"],
  [/part/, "text-design"],
];
const colour = (tool: string) => COLOURS.find(([pattern]) => pattern.test(tool))?.[1] ?? "text-green";

export function Glyph({ tool, className = "h-8 w-12" }: { tool: string; className?: string }) {
  return (
    <svg viewBox="0 0 48 32" aria-hidden="true" className={`shrink-0 ${colour(tool)} ${className}`} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[TOOL[tool] ?? "resistor"]} />
    </svg>
  );
}
