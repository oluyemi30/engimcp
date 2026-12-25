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
  search: "M21 5a9 9 0 1 0 0 18 9 9 0 0 0 0-18M28 21l10 8",
};

const TOOL: Record<string, string> = {
  calculate_resistor_value: "led", calculate_ohms_law: "ohm", calculate_electrical_power: "power", calculate_voltage_divider: "divider",
  calculate_resistor_network: "parallel", calculate_capacitor: "capacitor", calculate_rc_circuit: "rc", analyze_circuit: "circuit",
  simulate_circuit: "wave", convert_units: "convert", calculate_expression: "sum", calculate_symbolic: "integral",
  calculate_equation_solution: "equals", calculate_numerical_root: "root", calculate_numerical_integral: "integral", calculate_matrix: "matrix",
  inspect_openbench: "chip", inspect_openbench_components: "search", generate_openbench_schematic: "circuit",
  validate_openbench_schematic: "check", simulate_openbench_schematic: "wave", generate_kicad_schematic: "file",
};

/** One colour for each discipline, the same as on the website. */
const colour = (tool: string) =>
  /openbench|kicad/.test(tool) ? "text-schematics"
    : /expression|symbolic|equation|numerical|matrix|convert/.test(tool) ? "text-maths" : "text-green";

export function Glyph({ tool, className = "h-8 w-12" }: { tool: string; className?: string }) {
  return (
    <svg viewBox="0 0 48 32" aria-hidden="true" className={`shrink-0 ${colour(tool)} ${className}`} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[TOOL[tool] ?? "resistor"]} />
    </svg>
  );
}
