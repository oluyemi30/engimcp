/** Finds the tool, lesson or idea behind a plain question. Fixed rules on this computer: no AI, no key, and nothing leaves it. */
import { CONCEPTS, type Concept } from "./concepts";
import { type Field, fieldsOf } from "./form";
import { type Lesson, LESSONS } from "./lessons";
import type { Tool } from "./types";

export type Intent = "learn" | "work";
export interface Answer {
  intent: Intent; concept?: Concept; lesson?: Lesson; tool?: Tool; board?: [string, string];
  /** Values found in the question, ready for the form. */
  fill: Record<string, unknown>; read: [string, string][]; missing: string[]; others: Tool[]; cannot?: { why: string; href: string; link: string };
}

/** Words that people use for a tool and that its title does not have. */
const ALSO: Record<string, string> = {
  analyze_beam: "beam girder joist cantilever lintel bending shear deflection", analyze_frame: "truss frame bridge roof", calculate_section_properties: "section inertia i-beam", calculate_column_buckling: "column strut buckling",
  calculate_concrete_beam: "reinforced reinforcement rebar", calculate_bearing_capacity: "foundation footing soil bearing", calculate_open_channel: "channel drain gutter canal drainage", calculate_concrete_quantities: "concrete slab cement sand gravel bags casting boq", calculate_block_wall: "blocks bricks wall blockwork masonry",
  simulate_logic: "flip flop flops flipflop flip-flop flip-flops counter counters sequential register shift clock timing", generate_floor_plan: "floor plan plans house room rooms layout building bungalow flat architecture elevation",
  calculate_solar_system: "solar panel panels battery batteries inverter backup", calculate_cable: "cable wire wiring drop", calculate_ac_power: "three-phase kva power factor capacitor correction", calculate_transformer: "transformer kva",
  calculate_resistor_value: "led resistor", calculate_ohms_law: "ohm", calculate_voltage_divider: "divider", calculate_resistor_network: "parallel series resistors", calculate_capacitor: "capacitor", calculate_rc_circuit: "rc filter time constant cutoff",
  analyze_circuit: "circuit node nodal kirchhoff", simulate_circuit: "simulate circuit spice transient transistor rectifier diode amplifier op-amp opamp inductor filter bode frequency", analyze_logic: "logic gate gates truth table boolean and or not nand nor xor xnor adder",
  calculate_shaft: "shaft axle torque", calculate_fatigue: "fatigue", calculate_helical_spring: "spring", calculate_gear_pair: "gear gears gearbox", calculate_bolt: "bolt torque tighten", calculate_pressure_vessel: "vessel boiler cylinder tank pressure", analyze_vibration: "vibration resonance mass", calculate_stress_state: "stress von mises principal",
  calculate_lens_image: "lens lenses optics focal magnification magnifier microscope telescope camera dioptre",
  calculate_pipe_flow: "pipe pump water pressure head", calculate_wall_heat_loss: "insulation heat u-value", calculate_heat_exchanger: "exchanger", calculate_compressible_flow: "mach nozzle shock supersonic", calculate_reactor: "reactor conversion",
  analyze_control_system: "control pid transfer stability feedback", calculate_arm_position: "robot arm robotic forward kinematics", calculate_arm_angles: "robot arm robotic inverse kinematics reach", generate_part: "part bracket plate stl print 3d cad",
  calculate_symbolic: "differentiate integrate derivative integral simplify factor", calculate_equation_solution: "solve equation", calculate_matrix: "matrix simultaneous determinant eigenvalues", analyze_function: "plot graph function curve", analyze_data: "data results experiment laboratory lab measurements readings regression fit sensor", convert_units: "convert unit units",
  inspect_firmware_projects: "firmware arduino esp32 microcontroller code",
};
const CANNOT: [RegExp, string, string, string][] = [
  [/\b(design|make|draw|model|create)\b.*\b(3d )?(parts?|brackets?|enclosures?|flanges?|3d models?)\b/i, "You can build a 3D part in steps, change any number later, and save it as STEP or STL.", "/design", "Design a part"],
  [/\b(cad files?|dwg|dxf|iges|(step|stl|3mf|obj) (file|model)s?)\b/i, "Studio can open CAD files and measure them: STEP, IGES, STL, OBJ, 3MF and DXF. Save a DWG file as DXF first.", "/cad", "Open a CAD file"],
  [/\b(photo|picture|image|scan|this (engineering )?(diagram|drawing|schematic))\b/i, "Studio cannot look at pictures. That needs an AI. Connect EngiMCP to an AI app that can see images, and it will use these tools on what it reads.", "/connect", "Connect an AI app"],
  [/\b(pcb|circuit board)\b/i, "EngiMCP does not lay out circuit boards. It can make the schematic and hand it to KiCad, where the board is drawn.", "/tools/generate_openbench_schematic", "Make a schematic"],
  [/\b(finite element|fea|cfd|openfoam)\b/i, "EngiMCP has no finite element or flow solver yet. It covers beams, frames, shafts, vessels and pipes with formulas.", "/tools", "See the tools"],
];
/** Screens that do the same work by drawing. */
const BOARDS: Record<string, [string, string]> = { analyze_logic: ["/logic", "Open the logic board"], simulate_logic: ["/logic", "Open the logic board"], simulate_circuit: ["/circuit", "Draw the circuit"], generate_floor_plan: ["/plan", "Draw the floor plan"], calculate_gear_pair: ["/lab/gears", "Watch the gears"], calculate_arm_position: ["/robot", "Open the Robot Lab"], calculate_arm_angles: ["/robot", "Open the Robot Lab"], analyze_control_system: ["/lab/pid", "Try the controller"], analyze_vibration: ["/lab/spring", "Watch it swing"] };
const LEARN = /\b(teach|explain|learn|understand|what (is|are|does)|how (does|do)|why|lesson|define|meaning|from scratch)\b/i;
const STOP = new Set("a an the of for to and or not in on with is are my me i help please design calculate analyse analyze simulate find get give work out basic simple how much many what does do using from by that this it can you need want required requirements engineering project".split(" "));

const UNITS: [RegExp, string][] = [
  [/^(kv|mv|v|volts?)$/i, "volt"], [/^(ma|a|ka|amps?|amperes?)$/i, "ampere"], [/^(k?Ω|k?ohms?|mohm)$/i, "ohm"], [/^(w|kw|mw|watts?)$/i, "watt"], [/^k?va$/i, "volt_ampere"], [/^([unp]?f|µf|farads?)$/i, "farad"], [/^(k|m)?hz$/i, "hertz"],
  [/^(mm|cm|m|km|met(re|er)s?|ft|feet|inch|inches)$/i, "metre"], [/^k?n\/m$/i, "newton / metre"], [/^k?n[ ·*]?m$/i, "newton * metre"], [/^(k?n|newtons?)$/i, "newton"], [/^([kmg]?pa|bar|psi)$/i, "pascal"], [/^(mm|cm|m)(²|\^2|2)$/i, "metre**2"],
  [/^(l\/s|m(³|\^3|3)\/s)$/i, "metre**3 / second"], [/^(kg|g)$/i, "kilogram"], [/^(s|ms|seconds?|min|minutes?)$/i, "second"], [/^rpm$/i, "rpm"], [/^(°c|degc|celsius)$/i, "degC"],
];
const QUANTITY = /(-?\d[\d,]*(?:\.\d+)?)\s*(k?n\/m\b|k?n[·* ]m\b|l\/s|m(?:³|\^3|3)\/s|(?:mm|cm|m)(?:²|\^2)|°c|k?Ω|µf|[a-z]+)/gi;
const TIDY: Record<string, string> = { volts: "V", volt: "V", amps: "A", amp: "A", amperes: "A", ampere: "A", ohms: "ohm", watts: "W", watt: "W", metres: "m", metre: "m", meters: "m", meter: "m", newtons: "N", newton: "N", feet: "ft", inches: "inch", seconds: "s", minutes: "min", "°c": "degC", celsius: "degC" };

interface Found { text: string; unit: string; words: string[]; index: number }
const wordsOf = (text: string): string[] => text.toLowerCase().replace(/[’']/g, "").match(/[a-z][a-z0-9-]*/g) ?? [];

export function quantities(text: string): Found[] {
  return [...text.matchAll(QUANTITY)].flatMap((m) => {
    const raw = m[2]!, unit = UNITS.find(([r]) => r.test(raw))?.[1];
    if (!unit) return [];
    // "5 mv" is far more likely 5 mV than 5 MV, so only the letter case of real symbols is kept.
    return [{ text: `${m[1]!.replaceAll(",", "")} ${TIDY[raw.toLowerCase()] ?? raw.replace("·", "*").replace(/^(k?n) m$/i, "$1*m").replace("²", "^2").replace("³", "^3")}`, unit, index: m.index, words: [...wordsOf(text.slice(0, m.index)).slice(-3).reverse(), "|", ...wordsOf(text.slice(m.index + m[0].length)).slice(0, 3)] }];
  });
}

const same = (a: string, b: string) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b.slice(0, Math.max(4, b.length - 2))) || b.startsWith(a.slice(0, Math.max(4, a.length - 2)))));

/** Gives each value to the field that its nearby words name, or to the only field that it can fit. */
function match(found: Found[], fields: Field[], text: string): [Field, Found][] {
  const out: [Field, Found][] = [], sides = text.match(/(\d[\d.]*\s*m{0,2})\s*(?:by|x|×)\s*(\d[\d.]*\s*m{0,2})(?:\s*(?:by|x|×)\s*(\d[\d.]*\s*m{0,2}))?/i);
  const lengths = found.filter((f) => f.unit === "metre");
  if (sides) ["length", "width", fields.some((f) => f.name === "thickness") ? "thickness" : "height"].forEach((name, i) => { const f = fields.find((x) => x.name === name), q = lengths[i]; if (f && q && sides[i + 1]) out.push([f, q]); });
  const pairs = found.flatMap((q) => fields.filter((f) => f.unit === q.unit).map((f) => {
    const cut = q.words.indexOf("|"), names = f.label.toLowerCase().split(" ");
    const before = q.words.slice(0, cut).findIndex((w) => names.some((n) => same(w, n))), after = q.words.slice(cut + 1).findIndex((w) => names.some((n) => same(w, n)));
    return { f, q, score: Math.max(before < 0 ? 0 : 4 - before, after < 0 ? 0 : 3.5 - after) };
  })).sort((a, b) => b.score - a.score);
  const free = (p: { f: Field; q: Found }) => !out.some(([f, q]) => f === p.f || q === p.q);
  for (const p of pairs) if (p.score > 0 && free(p)) out.push([p.f, p.q]);
  for (const q of found) { // nothing names it: only when there is no doubt
    const open = pairs.filter((p) => p.q === q && free(p)), needed = open.filter((p) => p.f.required);
    const rivals = found.filter((o) => o.unit === q.unit && !out.some(([, x]) => x === o)).length;
    const only = needed.length === 1 ? needed[0] : !needed.length && open.length === 1 ? open[0] : undefined;
    if (only && rivals === 1) out.push([only.f, q]);
  }
  return out;
}

/** The common beams that a sentence can describe. Anything else goes to the drawing board. */
function beam(text: string, found: Found[]): Pick<Answer, "fill" | "read"> | null {
  const span = found.find((f) => f.unit === "metre")?.text, force = found.find((f) => f.unit === "newton")?.text, line = found.find((f) => f.unit === "newton / metre")?.text;
  const metres = span ? parseFloat(span) * (/ mm$/.test(span) ? 0.001 : / cm$/.test(span) ? 0.01 : / m$/.test(span) ? 1 : NaN) : NaN;
  if (!(metres > 0) || (!force && !line)) return null;
  const free = /cantilever/i.test(text), end = free || /\b(tip|end)\b/i.test(text);
  return {
    fill: { length: span, supports: free ? [{ position: 0, type: "fixed" }] : [{ position: 0, type: "pinned" }, { position: metres, type: "roller" }], ...(force && { point_loads: [{ position: end && free ? metres : metres / 2, force }] }), ...(line && { distributed_loads: [{ start: 0, end: metres, start_value: line }] }) },
    read: [["Length", span!], ["Supports", free ? "fixed at the left end" : "one at each end"], ...(force ? [["Load", `${force} ${free ? "at the free end" : "in the middle"}`] as [string, string]] : []), ...(line ? [["Spread load", `${line} along the whole beam`] as [string, string]] : [])],
  };
}

export function ask(question: string, tools: Tool[]): Answer {
  const text = question.trim().slice(0, 500), words = wordsOf(text).filter((w) => !STOP.has(w)), gates = text.match(/\b(AND|OR|NOT|NAND|NOR|XOR|XNOR)\b/g);
  const score = (own: string, extra: string) => { const a = wordsOf(own), b = wordsOf(extra); return words.reduce((n, w) => n + (b.includes(w) ? 3.5 : b.some((x) => same(w, x)) ? 3 : a.some((x) => !STOP.has(x) && same(w, x)) ? 1.5 : 0), 0); };
  const ranked = tools.map((tool) => ({ tool, points: score(tool.title, ALSO[tool.name] ?? "") + (tool.name === "analyze_logic" && gates ? 4 : 0) })).filter((r) => r.points >= 1.5).sort((a, b) => b.points - a.points);
  const ideas = CONCEPTS.map((concept) => ({ concept, points: score(concept.name, concept.words) + (concept.id === "gates" && gates ? 4 : 0) })).filter((r) => r.points >= 3).sort((a, b) => b.points - a.points);
  const concept = ideas[0]?.concept, intent: Intent = LEARN.test(text) ? "learn" : "work";
  const stop = CANNOT.find(([r]) => r.test(text));
  const best = (intent === "learn" && concept?.tool ? tools.find((t) => t.name === concept.tool) : undefined) ?? ranked[0]?.tool;
  const answer: Answer = {
    intent, concept, lesson: LESSONS.find((l) => l.id === concept?.lesson), tool: best, fill: {}, read: [], missing: [],
    others: ranked.map((r) => r.tool).filter((t) => t !== best).slice(0, 4), cannot: stop && { why: stop[1], href: stop[2], link: stop[3] },
  };
  if (!best) return answer;
  if (best.name === "analyze_beam") answer.board = ["/beam", "Draw the beam"];
  answer.board ??= BOARDS[best.name];
  const found = quantities(text), fields = fieldsOf(best.input_schema);
  const known = best.name === "analyze_beam" ? beam(text, found) : null;
  if (known) Object.assign(answer, known);
  else if (best.name !== "analyze_beam") for (const [field, q] of match(found, fields, text)) { answer.fill[field.name] = q.text; answer.read.push([field.label, q.text]); }
  const logic = best.name === "analyze_logic" ? text.match(/\b(?:NOT\s+)?\(*[A-Z]\b[^.?,]*\b(?:AND|OR|NAND|NOR|XOR|XNOR)\b[^.?,]*\b[A-Z]\)*(?![a-z])/)?.[0] : undefined;
  if (logic && !/\b[a-z]{2,}\b/.test(logic)) { answer.fill.expression = logic; answer.read.push(["Expression", logic]); }
  answer.missing = fields.filter((f) => f.required && !(f.name in answer.fill)).map((f) => f.label);
  return answer;
}
