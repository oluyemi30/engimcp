/** The equations behind the moving simulations. lab.test.ts and the browser tests compare them with the tools. */
type V = Record<string, number>;
const n = (v: V, k: string) => v[k] ?? 0;
export interface Control { key: string; label: string; unit: string; min: number; max: number; step: number; start: number }
const c = (key: string, label: string, unit: string, min: number, max: number, step: number, start: number): Control => ({ key, label, unit, min, max, step, start });
export interface Sim { id: "gears" | "arm" | "pid" | "spring" | "throw"; title: string; about: string; glyph: string; controls: Control[]; tool?: string; args?: (v: V) => Record<string, unknown>; ideal: string }

export const SIMS: Sim[] = [
  { id: "gears", title: "Gears", glyph: "calculate_gear_pair", about: "Turn a small gear against a large one. The large one turns slower and pushes harder.", controls: [c("z1", "Teeth on the driver", "", 10, 40, 1, 14), c("z2", "Teeth on the driven gear", "", 10, 60, 1, 35), c("n", "Driver speed", "rpm", 2, 60, 1, 20), c("T", "Driver torque", "N m", 1, 50, 1, 10)],
    tool: "calculate_gear_pair", args: (v) => ({ gear_module: "2 mm", pinion_teeth: n(v, "z1"), gear_teeth: n(v, "z2"), pinion_speed: n(v, "n"), power: (n(v, "T") * n(v, "n") * 2 * Math.PI) / 60, efficiency: 1 }), ideal: "The teeth are perfect and nothing is lost to friction." },
  { id: "arm", title: "Robot arm", glyph: "calculate_arm_position", about: "Drag the target. The arm works out its joint angles and follows.", controls: [c("a", "Upper arm", "mm", 100, 400, 10, 300), c("b", "Forearm", "mm", 100, 400, 10, 250)],
    tool: "calculate_arm_angles", args: (v) => ({ first_link: n(v, "a") / 1000, second_link: n(v, "b") / 1000, x: n(v, "x") / 1000, y: n(v, "y") / 1000 }), ideal: "The links are rigid, and the joints turn as far as they need to." },
  { id: "pid", title: "PID controller", glyph: "analyze_control_system", about: "Hold a machine at its target. Too little push is slow, and too much swings.", controls: [c("Kp", "Proportional", "", 0, 40, 0.5, 8), c("Ki", "Integral", "", 0, 30, 0.5, 0), c("Kd", "Derivative", "", 0, 10, 0.25, 0)],
    tool: "analyze_control_system", args: (v) => ({ numerator: [1], denominator: [1, 3, 2], feedback: true, proportional_gain: n(v, "Kp"), integral_gain: n(v, "Ki"), derivative_gain: n(v, "Kd") }), ideal: "The machine is 1 / (s² + 3s + 2), the sensor has no delay, and the motor has no limit." },
  { id: "spring", title: "Mass on a spring", glyph: "analyze_vibration", about: "Pull the block and let go, or shake it and look for the speed at which it goes wild.", controls: [c("m", "Mass", "kg", 1, 20, 0.5, 5), c("k", "Stiffness", "N/m", 20, 400, 10, 120), c("c", "Damping", "N s/m", 0, 40, 0.5, 3), c("F", "Shaking force", "N", 0, 40, 1, 0), c("f", "Shakes each second", "Hz", 0.1, 3, 0.05, 0.8)],
    tool: "analyze_vibration", args: (v) => ({ mass: n(v, "m"), stiffness: n(v, "k"), damping: n(v, "c"), ...(n(v, "F") > 0 && { force_amplitude: n(v, "F"), force_frequency: n(v, "f") }) }), ideal: "The spring never bottoms out, and the block only moves up and down." },
  { id: "throw", title: "Throw a ball", glyph: "calculate_expression", about: "Angle and speed decide how far it goes. Add air and the best angle drops.", controls: [c("v", "Speed", "m/s", 5, 40, 1, 25), c("a", "Angle", "°", 5, 85, 1, 45), c("d", "Air drag", "", 0, 1, 0.1, 0)], ideal: "A 0.15 kg ball, level ground and no wind. Full drag is a 73 mm ball in air at sea level." },
];

export const gears = (v: V) => { const ratio = n(v, "z2") / n(v, "z1"); return { ratio, speed: n(v, "n") / ratio, torque: n(v, "T") * ratio }; };

/** Joint angles in radians, with the elbow bent the way of `side`. A target out of reach is brought to the edge. */
export function reach(a: number, b: number, x: number, y: number, side: 1 | -1 = 1) {
  const far = Math.hypot(x, y) || 1e-9, held = Math.min(a + b, Math.max(Math.abs(a - b), far)), can = Math.abs(held - far) < 1e-9;
  const elbow = side * Math.acos(Math.max(-1, Math.min(1, (held * held - a * a - b * b) / (2 * a * b))));
  return { shoulder: Math.atan2(y, x) - Math.atan2(b * Math.sin(elbow), a + b * Math.cos(elbow)), elbow, can };
}

export type State = number[];
export function rk4(f: (s: State) => State, s: State, h: number): State {
  const add = (a: State, b: State, k: number) => a.map((v, i) => v + k * b[i]!), k1 = f(s), k2 = f(add(s, k1, h / 2)), k3 = f(add(s, k2, h / 2)), k4 = f(add(s, k3, h));
  return s.map((v, i) => v + (h / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!));
}

/**
 * The machine 1 / (s² + 3s + 2) under feedback. States: position, speed, and the added-up error.
 * The derivative acts on the error, so a jump of the target gives the speed a kick of Kd times the jump.
 */
export const pidStep = (v: V, target: number) => (s: State): State => {
  const [y, w, sum] = s as [number, number, number], error = target - y;
  return [w, n(v, "Kp") * error + n(v, "Ki") * sum - n(v, "Kd") * w - 3 * w - 2 * y, error];
};
export const pidKick = (v: V, s: State, jump: number): State => [s[0]!, s[1]! + n(v, "Kd") * jump, s[2]!];

/** Block on a spring, measured from where it rests. */
export const springStep = (v: V, t: number) => ([x, w]: State): State => [w!, (n(v, "F") * Math.cos(2 * Math.PI * n(v, "f") * t) - n(v, "c") * w! - n(v, "k") * x!) / n(v, "m")];
export function springNumbers(v: V) {
  const w = 2 * Math.PI * n(v, "f");
  return { natural: Math.sqrt(n(v, "k") / n(v, "m")) / (2 * Math.PI), damping: n(v, "c") / (2 * Math.sqrt(n(v, "k") * n(v, "m"))), swing: n(v, "F") ? n(v, "F") / Math.hypot(n(v, "k") - n(v, "m") * w * w, n(v, "c") * w) : 0 };
}

const G = 9.80665, DRAG = (0.5 * 1.225 * 0.47 * Math.PI * 0.0365 ** 2) / 0.15;
/** Points of the path at equal times, ending on the ground. */
export function path(v: V, h = 0.01): { t: number; x: number; y: number }[] {
  const angle = (n(v, "a") * Math.PI) / 180, k = DRAG * n(v, "d");
  let s: State = [0, 0, n(v, "v") * Math.cos(angle), n(v, "v") * Math.sin(angle)], t = 0;
  const out = [{ t, x: 0, y: 0 }], f = ([, , vx, vy]: State): State => { const speed = Math.hypot(vx!, vy!); return [vx!, vy!, -k * speed * vx!, -G - k * speed * vy!]; };
  while (t < 30) {
    const next = rk4(f, s, h);
    if (next[1]! < 0) { const part = s[1]! / (s[1]! - next[1]!); out.push({ t: t + part * h, x: s[0]! + part * (next[0]! - s[0]!), y: 0 }); break; }
    s = next; t += h; out.push({ t, x: s[0]!, y: s[1]! });
  }
  return out;
}
