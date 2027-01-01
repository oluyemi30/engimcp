/** Each lesson moves with a slider here, and ends on the real tool. lessons.test.ts and the browser tests hold the two together. */
type Values = Record<string, number>;
export interface Slider { key: string; label: string; unit: string; min: number; max: number; step: number; start: number }
export interface Output { label: string; unit: string; of: (v: Values) => number; /** Where the tool gives the same number, such as "outputs.0". */ field?: string; /** How to work it out, for a hint and the marking scheme. */ rule: string }
export interface Question { ask: string; options: string[]; right: number; why: string }
export interface Lesson {
  id: string; title: string; field: string; idea: string[]; sliders: Slider[]; outputs: Output[];
  /** The curve shows this output as this slider moves. */
  curve?: { along: string; output: number }; notice: string; tool?: string; args?: (v: Values) => Record<string, unknown>; board?: [string, string]; questions: Question[];
}
const s = (key: string, label: string, unit: string, min: number, max: number, step: number, start: number): Slider => ({ key, label, unit, min, max, step, start });
const n = (v: Values, k: string) => v[k] ?? 0;

export const LESSONS: Lesson[] = [
  { id: "beam", field: "Civil", title: "Why long beams need to be deep",
    idea: ["A floor pushes down along a beam, and the two supports push back up. In between, the beam bends. Its bottom is stretched and its top is squeezed.", "The bending moment says how hard the beam is being bent. For an even load it is largest in the middle: M = w L² / 8. The length is squared, so a little more length matters a lot."],
    sliders: [s("L", "Length", "m", 2, 12, 0.5, 6), s("w", "Load on each metre", "kN/m", 1, 20, 1, 4)],
    outputs: [{ label: "Largest bending moment", rule: "M = w L² / 8", unit: "N*m", of: (v) => (n(v, "w") * 1000 * n(v, "L") ** 2) / 8, field: "maximum_sagging_moment" }, { label: "Each support pushes up with", rule: "R = w L / 2", unit: "N", of: (v) => (n(v, "w") * 1000 * n(v, "L")) / 2, field: "reactions.0.force" }],
    curve: { along: "L", output: 0 }, notice: "Set the length to 4 m, then to 8 m. The supports carry twice as much, but the bending is four times as large.",
    tool: "analyze_beam", args: (v) => ({ length: n(v, "L"), supports: [{ position: 0, type: "pinned" }, { position: n(v, "L"), type: "roller" }], distributed_loads: [{ start: 0, end: n(v, "L"), start_value: n(v, "w") * 1000 }] }), board: ["/beam", "Draw your own beam"],
    questions: [
      { ask: "A beam becomes three times as long, with the same load on each metre. How much larger is the bending moment?", options: ["3 times", "6 times", "9 times"], right: 2, why: "The length is squared, and 3 × 3 is 9." },
      { ask: "Where does an evenly loaded beam on two end supports bend the most?", options: ["At the supports", "In the middle", "The same everywhere"], right: 1, why: "The moment grows from zero at each support to its largest value in the middle." },
      { ask: "A beam is 4 m long and carries 2 kN/m. What is the largest bending moment?", options: ["4 kN m", "8 kN m", "1 kN m"], right: 0, why: "2 × 4² / 8 = 4 kN m." }] },
  { id: "shaft", field: "Mechanical", title: "Why a slightly thicker shaft is much stronger",
    idea: ["A motor twists its shaft. The twist makes a shear stress, which is zero at the centre and largest at the surface.", "For a solid round shaft the stress at the surface is τ = 16 T / (π d³). The diameter is cubed, so it is the strongest thing you can change."],
    sliders: [s("d", "Diameter", "mm", 10, 80, 1, 30), s("T", "Torque", "N m", 50, 1000, 50, 300)],
    outputs: [{ label: "Shear stress at the surface", rule: "τ = 16 T / (π d³)", unit: "Pa", of: (v) => (16 * n(v, "T")) / (Math.PI * (n(v, "d") / 1000) ** 3), field: "shear_stress" }],
    curve: { along: "d", output: 0 }, notice: "Go from 30 mm to 60 mm. The stress falls to one eighth, because 2 × 2 × 2 is 8.",
    tool: "calculate_shaft", args: (v) => ({ torque: n(v, "T"), diameter: n(v, "d") / 1000, yield_strength: "350 MPa" }),
    questions: [
      { ask: "The diameter doubles and the torque stays the same. What happens to the stress?", options: ["It halves", "It falls to a quarter", "It falls to an eighth"], right: 2, why: "The diameter is cubed: 2³ is 8." },
      { ask: "Where in a twisted solid shaft is the stress largest?", options: ["At the surface", "At the centre", "Halfway"], right: 0, why: "It grows evenly from zero at the centre to the surface. That is why hollow shafts save weight." }] },
  { id: "hollow", field: "Mechanical", title: "Why a tube beats a rod",
    idea: ["When a bar bends, the metal near its middle hardly works. The metal far from the middle does almost all of it, and its share grows with the distance squared.", "The second moment of area, I, measures how well a shape resists bending. For a tube, I = π (D⁴ − d⁴) / 64, where D is the outside diameter and d is the inside one. Taking metal from the middle makes a part much lighter, but only a little less stiff."],
    sliders: [s("D", "Outside diameter", "mm", 20, 100, 5, 40), s("t", "Wall", "mm", 1, 10, 0.5, 4)],
    outputs: [{ label: "Stiffness in bending, I", rule: "I = π (D⁴ − d⁴) / 64, with d = D − 2 t", unit: "m^4", of: (v) => (Math.PI * ((n(v, "D") / 1000) ** 4 - ((n(v, "D") - 2 * n(v, "t")) / 1000) ** 4)) / 64, field: "second_moment_strong_axis" }, { label: "Metal in the cross-section", rule: "A = π (D² − d²) / 4", unit: "m^2", of: (v) => (Math.PI * ((n(v, "D") / 1000) ** 2 - ((n(v, "D") - 2 * n(v, "t")) / 1000) ** 2)) / 4, field: "area" }],
    curve: { along: "t", output: 0 }, notice: "Make the wall thicker and watch the curve flatten. The last millimetres are close to the middle, so they add weight and little stiffness.",
    tool: "calculate_section_properties", args: (v) => ({ shape: "tube", depth: n(v, "D") / 1000, web_thickness: n(v, "t") / 1000 }), board: ["/design", "Hollow out a part of your own"],
    questions: [
      { ask: "A solid rod becomes twice as thick. How much stiffer is it in bending?", options: ["2 times", "8 times", "16 times"], right: 2, why: "I goes with the diameter to the fourth power, and 2 × 2 × 2 × 2 is 16." },
      { ask: "You drill out the middle of a rod, up to half of its diameter. How much stiffness does it lose?", options: ["About 6%", "About 25%", "About 50%"], right: 0, why: "(1/2)⁴ is 1/16, or about 6%. It loses 25% of its weight." },
      { ask: "Two parts use the same weight of steel. Which bends less?", options: ["A solid rod", "A wider tube", "They bend the same"], right: 1, why: "The tube holds its metal further from the middle. If its wall is very thin, though, it can buckle." }] },
  { id: "vibration", field: "Mechanical", title: "Why machines shake at one speed",
    idea: ["A mass on a spring likes to swing at its own rate, the natural frequency: f = √(k / m) / 2π. A stiffer spring is faster. A heavier mass is slower.", "If something pushes it at that same rate, each push adds to the last and the swing grows. This is resonance. Damping is what limits it."],
    sliders: [s("f", "Pushes each second", "Hz", 0.5, 8, 0.1, 2), s("c", "Damping", "N s/m", 10, 200, 10, 40)],
    outputs: [{ label: "Size of the swing", rule: "F / √((k − m ω²)² + (c ω)²), with F = 50 N, k = 4000 N/m, m = 10 kg and ω = 2 π f", unit: "m", of: (v) => { const w = 2 * Math.PI * n(v, "f"); return 50 / Math.hypot(4000 - 10 * w * w, n(v, "c") * w); }, field: "steady_amplitude" }, { label: "Natural frequency", rule: "f = √(k / m) / 2π, with k = 4000 N/m and m = 10 kg", unit: "Hz", of: () => Math.sqrt(4000 / 10) / (2 * Math.PI), field: "natural_frequency" }],
    curve: { along: "f", output: 0 }, notice: "This is 10 kg on a 4000 N/m spring, pushed with 50 N. Move the pushes past 3.2 Hz to see the peak, then add damping to flatten it.",
    tool: "analyze_vibration", args: (v) => ({ mass: 10, stiffness: 4000, damping: n(v, "c"), force_amplitude: 50, force_frequency: n(v, "f") }),
    questions: [
      { ask: "A machine shakes badly at its running speed. What helps?", options: ["Move its natural frequency away from that speed", "Make it run at exactly its natural frequency", "Take the damping away"], right: 0, why: "Changing the stiffness or the mass moves the peak away from the running speed." },
      { ask: "The spring becomes four times as stiff. What happens to the natural frequency?", options: ["It doubles", "It becomes 4 times as high", "It halves"], right: 0, why: "The frequency goes with the square root, and √4 is 2." }] },
  { id: "led", field: "Electrical", title: "Why an LED needs a resistor",
    idea: ["An LED keeps almost the same voltage across it, whatever the current. Connected straight to a battery, nothing limits the current, and it burns out.", "A resistor in line takes the voltage that is left. Ohm's law gives its value: R = (supply − LED voltage) / current."],
    sliders: [s("V", "Supply", "V", 3, 24, 0.5, 12), s("I", "Current you want", "mA", 2, 30, 1, 20)],
    outputs: [{ label: "Resistor you need", rule: "R = (V − 2) / I, for a 2 V LED", unit: "ohm", of: (v) => (n(v, "V") - 2) / (n(v, "I") / 1000), field: "resistance" }, { label: "Heat in the resistor", rule: "P = (V − 2) × I, for a 2 V LED", unit: "W", of: (v) => (n(v, "V") - 2) * (n(v, "I") / 1000), field: "resistor_power" }],
    curve: { along: "I", output: 0 }, notice: "This is a red LED that keeps 2 V. Raise the supply and see the heat grow: the extra voltage is all lost in the resistor.",
    tool: "calculate_resistor_value", args: (v) => ({ supply_voltage: n(v, "V"), led_forward_voltage: 2, led_current: n(v, "I") / 1000 }),
    questions: [
      { ask: "A 5 V supply feeds a 2 V LED at 10 mA. Which resistor is right?", options: ["500 Ω", "300 Ω", "200 Ω"], right: 1, why: "(5 − 2) / 0.01 = 300 Ω." },
      { ask: "The shop has no exact match. Should you take the next value up or down?", options: ["Up", "Down"], right: 0, why: "More resistance means less current, so the LED stays safe." }] },
  { id: "transistor", field: "Electronics", title: "How a transistor works as a switch",
    idea: ["A transistor has three legs: base, collector and emitter. A small current into the base lets a much larger current flow from collector to emitter. The ratio is the gain, about 100 here.", "The base needs about 0.7 V before anything happens. Push in more base current and the collector current grows, until the lamp takes all the supply voltage. Then the transistor is fully on, or saturated, and more base current changes nothing."],
    sliders: [s("V", "Input voltage", "V", 0, 5, 0.1, 1.5), s("R", "Base resistor", "kΩ", 1, 50, 1, 4)],
    outputs: [{ label: "Current through the lamp", unit: "A", rule: "the smaller of 100 × Ib and (12 − 0.2) / 240", of: (v) => Math.min(100 * Math.max(0, (n(v, "V") - 0.7) / (n(v, "R") * 1000)), 11.8 / 240) }, { label: "Current into the base", unit: "A", rule: "Ib = (V − 0.7) / R, or 0 below 0.7 V", of: (v) => Math.max(0, (n(v, "V") - 0.7) / (n(v, "R") * 1000)) }],
    curve: { along: "V", output: 0 }, notice: "The lamp is 240 Ω on 12 V. Raise the input from zero: nothing until 0.7 V, then a slope, then flat. On the flat part it is a switch, and on the slope it is an amplifier.",
    questions: [
      { ask: "What does a transistor do as a switch?", options: ["A small current controls a large one", "It stores charge", "It turns AC into DC"], right: 0, why: "A microcontroller pin gives a few milliamperes, and the transistor lets a motor or lamp have far more." },
      { ask: "The input is 0.4 V. What flows through the lamp?", options: ["Almost nothing", "Half the current", "The full current"], right: 0, why: "Below about 0.7 V the base does not conduct, so the transistor is off." },
      { ask: "The gain is 100 and the base gets 0.2 mA, on the slope. What is the collector current?", options: ["2 mA", "20 mA", "0.2 mA"], right: 1, why: "100 × 0.2 mA = 20 mA." }] },
  { id: "logic", field: "Digital", title: "How gates decide",
    idea: ["A logic gate has inputs that are 0 or 1, and one output. AND gives 1 when every input is 1. OR gives 1 when at least one is. XOR gives 1 when they differ.", "A computer is built from these. Put XOR and AND side by side and you have a half adder: XOR gives the ones digit, and AND gives the digit to carry."],
    sliders: [s("A", "Input A", "", 0, 1, 1, 1), s("B", "Input B", "", 0, 1, 1, 0)],
    outputs: [{ label: "A AND B, the carry", rule: "1 only when both are 1", unit: "", of: (v) => n(v, "A") & n(v, "B") }, { label: "A OR B", rule: "1 when at least one is 1", unit: "", of: (v) => n(v, "A") | n(v, "B") }, { label: "A XOR B, the sum", rule: "1 when they differ", unit: "", of: (v) => n(v, "A") ^ n(v, "B") }],
    notice: "Set both inputs to 1. The carry is 1 and the sum is 0, which is how 1 + 1 = 2 looks in binary: 10.",
    tool: "analyze_logic", args: () => ({ gates: [{ id: "SUM", type: "XOR", inputs: ["A", "B"] }, { id: "CARRY", type: "AND", inputs: ["A", "B"] }] }), board: ["/logic", "Build it on the board"],
    questions: [
      { ask: "Which gate gives 0 only when every input is 1?", options: ["NOR", "NAND", "XOR"], right: 1, why: "NAND is AND turned round. Every other gate can be built from it." },
      { ask: "What is the shortest form of A·B + A·B'?", options: ["A", "B", "A·B"], right: 0, why: "B makes no difference, so it goes." }] },
  { id: "pipe", field: "Fluids", title: "What a wider pipe does",
    idea: ["The same water has to get through whatever the pipe is. In a narrow pipe it must go faster: speed is flow divided by area.", "The Reynolds number compares the push of the moving water with its stickiness. Below about 2300 the flow is smooth. Above about 4000 it is full of eddies, and those cost pressure."],
    sliders: [s("D", "Inside diameter", "mm", 20, 200, 5, 50), s("Q", "Flow", "L/s", 0.5, 10, 0.5, 2)],
    outputs: [{ label: "Speed", rule: "v = Q / (π D² / 4)", unit: "m/s", of: (v) => n(v, "Q") / 1000 / ((Math.PI * (n(v, "D") / 1000) ** 2) / 4), field: "velocity" }, { label: "Reynolds number", rule: "Re = ρ v D / μ, with ρ = 998.2 kg/m³ and μ = 1.002 × 10⁻³ Pa s", unit: "", of: (v) => (998.2 * (n(v, "Q") / 1000 / ((Math.PI * (n(v, "D") / 1000) ** 2) / 4)) * (n(v, "D") / 1000)) / 1.002e-3, field: "reynolds_number" }],
    curve: { along: "D", output: 0 }, notice: "Double the diameter and the water moves at a quarter of the speed. Open the real tool to see how much pressure that saves.",
    tool: "calculate_pipe_flow", args: (v) => ({ flow_rate: n(v, "Q") / 1000, diameter: n(v, "D") / 1000, length: 100 }),
    questions: [
      { ask: "A pipe narrows to half its diameter. How does the speed change?", options: ["Twice as fast", "Four times as fast", "The same"], right: 1, why: "The area falls to a quarter, so the water has to go four times as fast." },
      { ask: "The Reynolds number is 50 000. What is the flow like?", options: ["Smooth", "Full of eddies"], right: 1, why: "Far above 4000 the flow is turbulent." }] },
  { id: "wall", field: "Heat", title: "How insulation keeps a room warm",
    idea: ["Heat flows from warm to cold. Every layer of a wall resists it, and the resistances add up: R = thickness / conductivity.", "Insulation conducts poorly, so a thin layer resists more than a thick layer of brick. The first few centimetres save the most."],
    sliders: [s("t", "Insulation", "mm", 10, 300, 10, 50), s("o", "Outside", "°C", -20, 15, 1, 0)],
    outputs: [{ label: "Heat lost through 20 m² of wall", rule: "Q = A (Ti − To) / (1/8 + 0.1/0.77 + t/0.035 + 1/25), with Ti = 20 °C", unit: "W", of: (v) => (20 * (20 - n(v, "o"))) / (1 / 8 + 0.1 / 0.77 + n(v, "t") / 1000 / 0.035 + 1 / 25), field: "heat_flow" }],
    curve: { along: "t", output: 0 }, notice: "Go from 10 to 60 mm, then from 200 to 250 mm. Both add 50 mm, but the first saves far more.",
    tool: "calculate_wall_heat_loss", args: (v) => ({ inside_temperature: 20, outside_temperature: n(v, "o"), area: 20, layers: [{ name: "Brick", thickness: 0.1, conductivity: 0.77 }, { name: "Insulation", thickness: n(v, "t") / 1000, conductivity: 0.035 }] }),
    questions: [
      { ask: "Which resists heat more?", options: ["100 mm of brick, k = 0.77", "50 mm of insulation, k = 0.035"], right: 1, why: "0.05 / 0.035 = 1.43, and 0.1 / 0.77 = 0.13. The insulation resists 11 times as much." },
      { ask: "It is 20 °C inside. Outside it falls from 10 °C to 0 °C. How does the heat loss change?", options: ["It doubles", "It stays the same", "It grows by a tenth"], right: 0, why: "The difference grows from 10 to 20 degrees." }] },
  { id: "lens", field: "Optics", title: "How a lens makes a picture",
    idea: ["Light spreads out from every point of an object. A lens that is thicker in the middle bends it back, so that it meets again at one point on the other side. Put a screen there and you see a picture, upside down.", "Where it meets depends on the focal length f and on how far away the object is, u: 1/v = 1/f − 1/u, where v is the distance from the lens to the picture. The picture is v / u times the size of the object."],
    sliders: [s("u", "Object to lens", "mm", 120, 1000, 10, 300), s("f", "Focal length", "mm", 30, 100, 5, 100)],
    outputs: [{ label: "Lens to picture", rule: "v = 1 / (1/f − 1/u)", unit: "m", of: (v) => 1 / (1000 / n(v, "f") - 1000 / n(v, "u")), field: "image_distance" }, { label: "Size compared with the object (minus means upside down)", rule: "m = −v / u", unit: "", of: (v) => -n(v, "f") / (n(v, "u") - n(v, "f")), field: "magnification" }],
    curve: { along: "u", output: 0 }, notice: "Set the focal length to 100 mm and the object to 200 mm. The picture is also 200 mm away and the same size. Move the object closer and the picture races away and grows. That is how a projector works.",
    tool: "calculate_lens_image", args: (v) => ({ focal_length: n(v, "f") / 1000, object_distance: n(v, "u") / 1000 }),
    questions: [
      { ask: "An object is very far away, such as the Moon. Where does the lens form its picture?", options: ["At the focal length", "At twice the focal length", "Nowhere"], right: 0, why: "1/u is almost zero, so v is almost equal to f." },
      { ask: "A 50 mm lens has an object 100 mm away. How large is the picture?", options: ["Half the size", "The same size", "Twice the size"], right: 1, why: "1/v = 1/50 − 1/100, so v = 100 mm, and v / u = 1." },
      { ask: "You hold a magnifying glass closer to a page than its focal length. What do you see?", options: ["A small picture, upside down", "A large picture, the right way up", "No picture"], right: 1, why: "The light still spreads after the lens, so it only seems to come from a larger page behind it. A screen cannot catch this picture." }] },
  { id: "reactor", field: "Chemical", title: "Why the last few percent cost the most",
    idea: ["In a stirred tank the feed is mixed at once with what has already reacted. The whole tank is as weak as its outlet, so the reaction is slow.", "For a first-order reaction the time needed is t = X / (k (1 − X)). As the conversion X nears 1, the bottom of the fraction nears zero and the tank becomes huge."],
    sliders: [s("X", "Conversion", "%", 10, 98, 1, 80), s("k", "Rate constant", "per minute", 0.1, 1, 0.1, 0.3)],
    outputs: [{ label: "Tank volume for 2 L/s", rule: "V = Q X / (k (1 − X)), with k in 1/s", unit: "m^3", of: (v) => (0.002 * (n(v, "X") / 100)) / ((n(v, "k") / 60) * (1 - n(v, "X") / 100)), field: "volume" }],
    curve: { along: "X", output: 0 }, notice: "Go from 80% to 90%, then to 95%. Each step more than doubles the tank.",
    tool: "calculate_reactor", args: (v) => ({ reactor: "stirred_tank", order: 1, rate_constant: n(v, "k") / 60, inlet_concentration: 1000, conversion: n(v, "X") / 100, flow_rate: 0.002 }),
    questions: [
      { ask: "How much larger is the tank for 90% than for 50%?", options: ["1.8 times", "5 times", "9 times"], right: 2, why: "0.9 / 0.1 is 9, and 0.5 / 0.5 is 1." },
      { ask: "Which needs less volume for a high conversion?", options: ["One stirred tank", "A plug-flow pipe"], right: 1, why: "In a pipe the feed stays strong until it reacts, so most of the length works fast." }] },
  { id: "arm", field: "Robotics", title: "How a robot knows where its hand is",
    idea: ["A robot measures its joint angles, not its position. Trigonometry does the rest: each link adds its own step across and up.", "x = a cos s + b cos(s + e) and y = a sin s + b sin(s + e). The second link starts from the direction of the first, so the angles add up."],
    sliders: [s("s", "Shoulder", "°", -90, 180, 5, 30), s("e", "Elbow", "°", -150, 150, 5, 45)],
    outputs: [{ label: "Across", rule: "x = 0.3 cos s + 0.25 cos(s + e)", unit: "m", of: (v) => 0.3 * Math.cos(rad(n(v, "s"))) + 0.25 * Math.cos(rad(n(v, "s") + n(v, "e"))), field: "x" }, { label: "Up", rule: "y = 0.3 sin s + 0.25 sin(s + e)", unit: "m", of: (v) => 0.3 * Math.sin(rad(n(v, "s"))) + 0.25 * Math.sin(rad(n(v, "s") + n(v, "e"))), field: "y" }],
    curve: { along: "s", output: 1 }, notice: "The links are 300 and 250 mm. Set the elbow to 0 and the arm is straight: its reach is 550 mm at any shoulder angle.",
    tool: "calculate_arm_position", args: (v) => ({ joints: [{ angle: n(v, "s"), length: 0.3 }, { angle: n(v, "e"), length: 0.25 }] }),
    questions: [
      { ask: "The shoulder is at 90° and the elbow at 0°. Where is the hand?", options: ["Straight up", "Straight ahead", "Behind"], right: 0, why: "Both links point up, so it is 550 mm above the shoulder." },
      { ask: "How many elbow positions reach a point inside the arm's range?", options: ["One", "Two", "None"], right: 1, why: "The elbow can bend up or down, except when the arm is straight." }] },
  { id: "torque", field: "Robotics", title: "Why a robot arm tires when it reaches out",
    idea: ["Hold a full bottle close to your chest, then hold it out straight. It weighs the same, but your shoulder works much harder.", "A joint feels a turning effect called torque: the weight times the distance from the joint, measured along the floor. T = m g d. A robot's motor has a largest torque, so the same arm can lift less when it reaches further."],
    sliders: [s("m", "Mass in the hand", "kg", 0.1, 5, 0.1, 1), s("d", "Distance from the shoulder", "m", 0.05, 1, 0.05, 0.4)],
    outputs: [{ label: "Torque at the shoulder", rule: "T = m × 9.81 × d", unit: "N*m", of: (v) => n(v, "m") * 9.81 * n(v, "d") }],
    curve: { along: "d", output: 0 }, notice: "This is only the load in the hand. The arm's own weight adds more, and on a small robot it is often the larger part. The Robot Lab shows both.",
    board: ["/robot", "Try it in the Robot Lab"],
    questions: [
      { ask: "The arm holds 2 kg at 0.5 m. It pulls the load in to 0.25 m. What happens to the torque?", options: ["It halves", "It stays the same", "It doubles"], right: 0, why: "The weight is the same and the distance is half, so the turning effect is half." },
      { ask: "Where is a load easiest for the shoulder to hold?", options: ["Straight out to the side", "Directly above or below the shoulder", "It makes no difference"], right: 1, why: "There the distance along the floor is zero, so the load has no turning effect on the shoulder." },
      { ask: "A motor can give 20 N m. About how much can it hold at 1 m, if the arm weighs nothing?", options: ["20 kg", "2 kg", "200 g"], right: 1, why: "20 / (9.81 × 1) is about 2 kg. The weight of a real arm leaves less." }] },
];
function rad(degrees: number) { return (degrees * Math.PI) / 180; }
