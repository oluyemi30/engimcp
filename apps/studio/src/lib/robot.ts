/** A robot arm in the MuJoCo physics engine, with a few blocks to pick up. It runs in this window. */
import type { MainModule, MjData, MjModel } from "@mujoco/mujoco";

export type V3 = [number, number, number];
export interface Joint { name: string; label: string }
export interface Robot {
  id: string; name: string; about: string; files: string[]; joints: Joint[]; home: number[]; open: number; closed: number; above: number; aside: number; shoulder: number;
  /** `above` is how far over the middle of a block the hand closes, which keeps its tips off the floor. `aside` is the gap left for a finger that does not move. Edge of a block in metres, its mass in kilograms, and where the blocks start. */
  block: number; mass: number; masses: [number, number, number]; spots: [number, number, number][]; reach: number; source: string; licence: string;
}
const stl = (names: string) => names.split(" ").map((n) => `${n}.stl`);
export const ROBOTS: Robot[] = [
  {
    id: "so100", name: "SO-ARM100", about: "A small arm that you can 3D print and build yourself. Five joints and a gripper.", block: 0.024, mass: 0.05, masses: [0.01, 1, 0.01], reach: 0.42, shoulder: 1, home: [0, -1.9, 1.75, 1.45, 0], open: 0.6, above: 0.002, aside: 0.006, closed: -0.17,
    spots: [[0.21, 0.06, 0.2], [0.22, -0.05, -0.3], [0.16, -0.13, 0.5]], source: "https://github.com/TheRobotStudio/SO-ARM100", licence: "Apache 2.0",
    joints: [{ name: "Rotation", label: "Base turn" }, { name: "Pitch", label: "Shoulder" }, { name: "Elbow", label: "Elbow" }, { name: "Wrist_Pitch", label: "Wrist bend" }, { name: "Wrist_Roll", label: "Wrist turn" }],
    files: stl("Base_visual Base_motor_visual Base_hull Rotation_Pitch_visual Rotation_Pitch_motor_visual Rotation_Pitch_hull Upper_Arm_visual Upper_Arm_motor_visual Upper_Arm_hull Lower_Arm_visual Lower_Arm_motor_visual Lower_Arm_hull Wrist_Pitch_Roll_visual Wrist_Pitch_Roll_motor_visual Wrist_Pitch_Roll_hull Fixed_Jaw_visual Fixed_Jaw_motor_visual Fixed_Jaw_Collision_1_hull Fixed_Jaw_Collision_2_hull Moving_Jaw_visual Moving_Jaw_Collision_1_hull Moving_Jaw_Collision_2_hull Moving_Jaw_Collision_3_hull"),
  },
  {
    id: "panda", name: "Franka Panda", about: "A research arm, used in many university laboratories. Seven joints and a gripper.", block: 0.05, mass: 0.3, masses: [0.05, 10, 0.05], reach: 0.95, shoulder: 1, home: [0, -0.35, 0, -2.1, 0, 1.75, 0.785], open: 255, above: 0, aside: 0, closed: 0,
    spots: [[0.5, 0.15, 0.2], [0.55, -0.12, -0.3], [0.38, -0.3, 0.5]], source: "https://franka.de", licence: "Apache 2.0",
    joints: ["Base turn", "Shoulder", "Upper arm turn", "Elbow", "Forearm turn", "Wrist bend", "Wrist turn"].map((label, i) => ({ name: `joint${i + 1}`, label })),
    files: stl("link0_off_white link0_black link0_white link0_c_hull link1_white link1_c_hull link2_white link2_c_hull link3_white link3_black link3_c_hull link4_white link4_black link4_c_hull link5_black link5_white link5_c0_hull link5_c1_hull link5_c2_hull link6_off_white link6_white link6_black link6_light_blue link6_green link6_c_hull link7_white link7_black link7_c_hull hand_off_white hand_black hand_white hand_c_hull left_finger_off_white left_finger_black right_finger_off_white right_finger_black finger_0_hull"),
  },
];
export const HELD = "The arm is holding the block.", SLIPPED = "The block slipped out of the gripper.";
export const PLACES: [string, number][] = [["Earth", 9.81], ["Mars", 3.73], ["the Moon", 1.62], ["Space, no gravity", 0]];
export const GRIPS: [string, number][] = [["Rubber", 1], ["Wood", 0.5], ["Wet soap", 0.05]];
export const BLOCKS = [{ name: "orange", rgba: "1 0.42 0.23 1" }, { name: "blue", rgba: "0.11 0.31 0.85 1" }, { name: "green", rgba: "0.1 0.55 0.33 1" }];

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const three = (from: ArrayLike<number>, i: number): V3 => [from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!];

/** The robot's own file, with a floor and the blocks added. */
export function scene(robot: Robot, xml: string): string {
  const h = robot.block / 2, i = (0.4 * robot.block) ** 2 * robot.mass;
  const things = BLOCKS.map((b, n) => { const [x, y, turn] = robot.spots[n]!; return `<body name="${b.name}" pos="${x} ${y} ${h}" euler="0 0 ${turn}"><freejoint/><inertial pos="0 0 0" mass="${robot.mass}" diaginertia="${i} ${i} ${i}"/><geom name="${b.name}" type="box" size="${h} ${h} ${h}" rgba="${b.rgba}" group="1" priority="1" condim="4" friction="1 0.01 0.0001"/></body>`; }).join("");
  return xml.replace(/<\/worldbody>/, `<geom name="floor" type="plane" size="0 0 0.05" group="4"/>${things}</worldbody>`);
}

/** Solves A x = b for a small symmetric matrix. */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length, m = a.map((row, i) => [...row, b[i]!]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(m[r]![i]!) > Math.abs(m[p]![i]!)) p = r;
    [m[i], m[p]] = [m[p]!, m[i]!];
    for (let r = i + 1; r < n; r++) { const k = m[r]![i]! / m[i]![i]!; for (let c = i; c <= n; c++) m[r]![c]! -= k * m[i]![c]!; }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (m[i]![n]! - x.reduce((s, v, c) => (c > i ? s + v * m[i]![c]! : s), 0)) / m[i]![i]!;
  return x;
}

export interface Reading { angle: number; low: number; high: number; goal: number; torque: number; limit: number }
export interface State { time: number; joints: Reading[]; grip: number; opening: number; holding: string | null; hand: V3; busy: string | null; motors: boolean }
type Step = { say: string; to?: number[]; grip?: number; time: number };
export class RobotError extends Error {}

export class Rig {
  readonly model: MjModel; readonly data: MjData;
  private readonly ghost: MjData; private readonly buffers; private readonly site: number; private readonly ids: { joint: number; q: number; v: number; motor: number }[]; private readonly gripper: number; private readonly fingers: [Set<number>, Set<number>]; private readonly block: { body: number; geom: number; q: number }[];
  private goal: number[]; private hand: number; private clock = 0; private inertia: number[]; private friction = 1; private weight: number;
  private plan: { steps: Step[]; from: number[]; start: number; trim: number[]; done: () => string } | null = null;
  /** What the last job ended with. */
  outcome: string | null = null;

  constructor(private readonly mj: MainModule, readonly robot: Robot, xml: string, meshes: Record<string, Uint8Array>) {
    const files = new mj.MjVFS();
    try { for (const [name, bytes] of Object.entries(meshes)) files.addBuffer(name, bytes); this.model = mj.MjModel.from_xml_string(scene(robot, xml), files); } finally { files.delete(); }
    const { model } = this, id = (kind: { value: number }, name: string) => { const n = mj.mj_name2id(model, kind.value, name); if (n < 0) throw new RobotError(`The robot file has no ${name}.`); return n; };
    this.data = new mj.MjData(model); this.ghost = new mj.MjData(model);
    this.buffers = { pos: new mj.DoubleBuffer(3 * model.nv), turn: new mj.DoubleBuffer(3 * model.nv), force: new mj.DoubleBuffer(6) };
    this.site = id(mj.mjtObj.mjOBJ_SITE, "grip");
    this.ids = robot.joints.map((j, motor) => { const joint = id(mj.mjtObj.mjOBJ_JOINT, j.name); return { joint, q: model.jnt_qposadr[joint] as number, v: model.jnt_dofadr[joint] as number, motor }; });
    this.gripper = robot.joints.length;
    const sides = robot.id === "panda" ? ["left_finger", "right_finger"] : ["Fixed_Jaw", "Moving_Jaw"];
    this.fingers = sides.map((s) => new Set([id(mj.mjtObj.mjOBJ_BODY, s)])) as [Set<number>, Set<number>];
    this.block = BLOCKS.map(({ name }) => { const body = id(mj.mjtObj.mjOBJ_BODY, name); return { body, geom: id(mj.mjtObj.mjOBJ_GEOM, name), q: model.jnt_qposadr[model.body_jntadr[body] as number] as number }; });
    this.inertia = [...(model.body_inertia as Float64Array).slice(this.block[0]!.body * 3, this.block[0]!.body * 3 + 3)]; this.weight = robot.mass;
    this.goal = [...robot.home]; this.hand = robot.open; this.reset();
  }

  /** Puts everything back where it started. The weight, surface and gravity stay as they were set. */
  reset() {
    const { mj, model, data, robot } = this; mj.mj_resetData(model, data);
    this.ids.forEach((j, i) => { data.qpos[j.q] = robot.home[i]!; }); this.goal = [...robot.home]; this.hand = robot.open; this.plan = null; this.outcome = null; this.clock = 0; this.motors(true);
    const g = model.actuator_trnid as Int32Array;
    if (robot.id === "panda") for (const f of ["finger_joint1", "finger_joint2"]) data.qpos[model.jnt_qposadr[mj.mj_name2id(model, mj.mjtObj.mjOBJ_JOINT.value, f)] as number] = 0.04;
    else data.qpos[model.jnt_qposadr[g[this.gripper * 2]!] as number] = robot.open;
    this.send(); mj.mj_forward(model, data);
  }

  private send() { this.goal.forEach((g, i) => { this.data.ctrl[i] = g; }); this.data.ctrl[this.gripper] = this.hand; }
  private angles() { return this.ids.map((j) => this.data.qpos[j.q] as number); }
  private range(i: number): [number, number] { const r = this.model.jnt_range as Float64Array, j = this.ids[i]!.joint; return [r[j * 2]!, r[j * 2 + 1]!]; }

  /** Moves the simulation on. Sliders move the target at a steady speed, as a real controller would. */
  step(seconds: number) {
    const { mj, model, data } = this, dt = model.opt.timestep as number; this.clock += seconds;
    while (this.clock >= dt) {
      this.clock -= dt;
      if (this.plan) this.follow();
      else this.goal.forEach((g, i) => { const c = data.ctrl[i] as number, most = 1.6 * dt; data.ctrl[i] = c + Math.max(-most, Math.min(most, g - c)); });
      const span = Math.abs(this.robot.open - this.robot.closed), c = data.ctrl[this.gripper] as number, most = 2.5 * span * dt;
      data.ctrl[this.gripper] = c + Math.max(-most, Math.min(most, this.hand - c));
      mj.mj_step(model, data);
    }
  }

  /** Runs the steps of a job. The path between two poses starts and stops gently. */
  private follow() {
    const p = this.plan!, s = p.steps[0], { data } = this;
    if (!s) { this.outcome = p.done(); this.plan = null; this.goal = this.goal.map((_, i) => data.ctrl[i] as number); return; }
    const t = (data.time as number) - p.start, u = Math.min(1, t / s.time), to = s.to ?? p.from;
    if (s.grip !== undefined) this.hand = s.grip;
    // The motors act like springs, so the arm sags under its weight. At the end of each move the target is raised to take that out.
    if (u >= 1 && s.to) this.angles().forEach((q, i) => { p.trim[i]! += (to[i]! - q) * 0.004; });
    const ease = u * u * u * (10 - 15 * u + 6 * u * u);
    to.forEach((g, i) => { const [low, high] = this.range(i); data.ctrl[i] = Math.max(low, Math.min(high, p.from[i]! + (g - p.from[i]!) * ease + p.trim[i]!)); });
    if (t >= s.time + (s.to ? 0.5 : 0)) { p.from = to; p.start = data.time as number; p.steps.shift(); }
  }

  set(joint: number, angle: number) { const [low, high] = this.range(joint); this.stop(); this.goal[joint] = Math.max(low, Math.min(high, angle)); }
  setGrip(open: boolean) { this.stop(); this.hand = open ? this.robot.open : this.robot.closed; }
  stop() { if (this.plan) { this.plan = null; this.outcome = null; this.goal = this.goal.map((_, i) => this.data.ctrl[i] as number); } }
  gravity(g: number) { this.model.opt.gravity[2] = -g; }
  get g() { return -(this.model.opt.gravity[2] as number); }
  surface(mu: number) { this.friction = mu; for (const b of this.block) this.model.geom_friction[b.geom * 3] = mu; }
  get grippy() { return this.friction; }
  /** Changes the mass of the orange block. */
  load(kg: number) { const { model, mj, block, inertia, robot } = this, b = block[0]!.body; this.weight = kg; model.body_mass[b] = kg; inertia.forEach((v, i) => { model.body_inertia[b * 3 + i] = (v * kg) / robot.mass; }); mj.mj_setConst(model, this.ghost); }
  get mass() { return this.weight; }
  /** Without power the arm falls. With power it holds the pose it is in. */
  motors(on: boolean) {
    const flag = this.mj.mjtDisableBit.mjDSBL_ACTUATION.value; this.stop();
    if (on && !this.powered) { this.goal = this.angles(); this.send(); }
    this.model.opt.disableflags = on ? this.model.opt.disableflags & ~flag : this.model.opt.disableflags | flag;
  }
  get powered() { return !(this.model.opt.disableflags & this.mj.mjtDisableBit.mjDSBL_ACTUATION.value); }

  /** Joint angles that bring the grip to a point. `turn` is the hand's rotation, row by row. Damped least squares, from several starts. */
  private reach(at: V3, turn: number[], from: number[], spin = 1): { q: number[]; miss: number } | null {
    const { mj, model, ghost, ids, buffers, site } = this, n = ids.length; let best: { q: number[]; miss: number } | null = null;
    const starts = [from, this.robot.home, this.robot.home.map((h, i) => (i ? h : Math.atan2(at[1], at[0])))];
    for (const start of starts) {
      const q = [...start]; let miss = Infinity;
      for (let k = 0; k < 150; k++) {
        ids.forEach((j, i) => { ghost.qpos[j.q] = q[i]!; }); mj.mj_kinematics(model, ghost); mj.mj_comPos(model, ghost);
        const p = three(ghost.site_xpos as Float64Array, site), m = (ghost.site_xmat as Float64Array).slice(site * 9, site * 9 + 9), e: number[] = at.map((v, i) => v - p[i]!), r: V3 = [0, 0, 0];
        for (let c = 0; c < 3; c++) { const x = cross([m[c]!, m[c + 3]!, m[c + 6]!], [turn[c]!, turn[c + 3]!, turn[c + 6]!]); for (let i = 0; i < 3; i++) r[i]! += x[i]! / 2; }
        const facing = m[2]! * turn[2]! + m[5]! * turn[5]! + m[8]! * turn[8]!; miss = Math.hypot(...e) + (spin === 1 ? 0.05 * Math.hypot(...r) + (facing < 0 ? 1 : 0) : 0);
        if (miss < 2e-4) break;
        const w = spin === 1 ? 0.2 : 0.02; e.push(...r.map((v) => v * w));
        mj.mj_jacSite(model, ghost, buffers.pos, buffers.turn, site); const jp = buffers.pos.GetView() as Float64Array, jr = buffers.turn.GetView() as Float64Array, nv = model.nv as number;
        const J = [0, 1, 2, 3, 4, 5].map((row) => ids.map((j) => (row < 3 ? jp[row * nv + j.v]! : jr[(row - 3) * nv + j.v]! * w)));
        const A = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => J.reduce((s, row) => s + row[a]! * row[b]!, a === b ? 1e-5 : 0))), d = solve(A, ids.map((_, a) => J.reduce((s, row, i) => s + row[a]! * e[i]!, 0)));
        const big = Math.max(...d.map(Math.abs)), scale = big > 0.3 ? 0.3 / big : 1; q.forEach((v, i) => { const [low, high] = this.range(i); q[i] = Math.max(low, Math.min(high, v + d[i]! * scale)); });
      }
      if (!best || miss < best.miss) best = { q, miss }; if (best.miss < 1e-3) break;
    }
    return best && best.miss < (spin === 1 ? 0.012 : 0.002) ? best : null;
  }

  /** A hand that points straight down, with its fingers closing along an angle. */
  private static down(yaw: number): number[] { const c = Math.cos(yaw), s = Math.sin(yaw); return [-s, c, 0, c, s, 0, 0, 0, -1]; }

  /** Moves the hand in a straight direction and keeps it facing the same way. Returns false when the arm cannot reach. */
  nudge(by: V3): boolean {
    this.stop(); const { mj, model, ghost, ids } = this; ids.forEach((j, i) => { ghost.qpos[j.q] = this.goal[i]!; }); mj.mj_kinematics(model, ghost);
    const p = three(ghost.site_xpos as Float64Array, this.site), to = p.map((v, i) => v + by[i]!) as V3, m = [...(ghost.site_xmat as Float64Array).slice(this.site * 9, this.site * 9 + 9)];
    if (to[2] < 0.004) return false;
    const a = Math.atan2(to[1], to[0]) - Math.atan2(p[1], p[0]), c = Math.cos(a), s = Math.sin(a), turned = [0, 1, 2].map((k) => c * m[k]! - s * m[k + 3]!).concat([0, 1, 2].map((k) => s * m[k]! + c * m[k + 3]!), m.slice(6));
    const found = this.reach(to, turned, this.goal, 0); if (!found) return false; this.goal = found.q; return true;
  }

  /** Where a block is, and how far it is turned. */
  where(n: number): { at: V3; yaw: number; flat: boolean } { const b = this.block[n]!.body, m = (this.data.xmat as Float64Array).slice(b * 9, b * 9 + 9); const up = [0, 1, 2].find((c) => Math.abs(m[6 + c]!) > 0.99), side = up === 0 ? 1 : 0; return { at: three(this.data.xpos as Float64Array, b), yaw: Math.atan2(m[3 + side]!, m[side]!), flat: up !== undefined }; }

  private above(at: V3, yaw: number, from: number[], heights: number[], aside = 0): number[][] | null {
    // A block can be held from four sides. A straight hand matters most, then the shortest way there.
    let best: { q: number[][]; cost: number } | null = null;
    for (let k = 0; k < 4; k++) {
      const side = yaw + (k * Math.PI) / 2, turn = Rig.down(side), q: number[][] = []; let last = from, tilt = 0;
      for (const h of heights) { const one = this.reach([at[0] + aside * Math.cos(side), at[1] + aside * Math.sin(side), at[2] + h], turn, last); if (!one) break; q.push(one.q); last = one.q; tilt = Math.max(tilt, one.miss); }
      const cost = tilt * 1000 + Math.max(...(q[0] ?? []).map((v, i) => Math.abs(v - from[i]!)));
      if (q.length === heights.length && (!best || cost < best.cost)) best = { q, cost };
    }
    return best?.q ?? null;
  }

  /** Works out the poses for a job from where the blocks are now, and starts it. Returns why it cannot, or null. */
  private begin(on: number | null): string | null {
    const { robot, data } = this; if (!this.powered) return "Switch the motors on first.";
    const a = this.where(0), lift = robot.block * 2.2, low = robot.block * 1.5, name = BLOCKS[0]!.name, from = this.angles();
    if (!a.flat) return `The ${name} block is not lying flat. Start again to put it back.`;
    if (Math.hypot(a.at[0], a.at[1]) > robot.reach) return `The ${name} block is out of reach. Start again to put it back.`;
    const pick = this.above(a.at, a.yaw, from, [lift, robot.above], robot.aside); if (!pick) return `The arm cannot reach the ${name} block from above. Start again to put it back.`;
    const steps: Step[] = [{ say: "Opening the gripper", grip: robot.open, time: 0.4 }, { say: "Moving above the block", to: pick[0]!, time: 1.6 }, { say: "Going down", to: pick[1]!, time: 1 }, { say: "Closing the gripper", grip: robot.closed, time: 0.8 }, { say: "Lifting", to: pick[0]!, time: 1.2 }];
    if (on !== null) {
      const b = this.where(on), top: V3 = [b.at[0], b.at[1], b.at[2] + robot.block + robot.block * 0.04]; if (!b.flat) return `The ${BLOCKS[on]!.name} block is not lying flat. Start again to put it back.`;
      const place = this.above(top, b.yaw, pick[0]!, [low, robot.above]); if (!place) return `The arm cannot reach above the ${BLOCKS[on]!.name} block. Start again to put it back.`;
      steps.push({ say: `Moving above the ${BLOCKS[on]!.name} block`, to: place[0]!, time: 1.8 }, { say: "Going down", to: place[1]!, time: 1.4 }, { say: "Letting go", grip: robot.open, time: 0.8 }, { say: "Moving away", to: place[0]!, time: 1 });
    }
    this.outcome = null; this.goal = this.goal.map((_, i) => data.ctrl[i] as number);
    this.plan = { steps, from: [...from], trim: from.map((q, i) => (data.ctrl[i] as number) - q), start: data.time as number, done: () => {
      const now = this.where(0).at; if (on === null) return this.holding() === name ? HELD : SLIPPED;
      const under = this.where(on).at; return Math.abs(now[2] - under[2] - robot.block) < robot.block * 0.1 && Math.hypot(now[0] - under[0], now[1] - under[1]) < robot.block / 2 ? `The ${name} block is on the ${BLOCKS[on]!.name} one.` : "The block did not stay on top.";
    } };
    return null;
  }
  pick() { return this.begin(null); }
  stack() { return this.begin(1); }

  /** Force of each finger on each block. */
  private touches() {
    const { data, model, mj, buffers, block, fingers } = this, out = block.map(() => [0, 0]), all = data.contact, n = all.size();
    for (let i = 0; i < n; i++) {
      const c = all.get(i)!, [a, b] = [c.geom1, c.geom2]; c.delete(); const k = block.findIndex((x) => x.geom === a || x.geom === b); if (k < 0) continue;
      const other = model.geom_bodyid[block[k]!.geom === a ? b : a] as number, side = fingers.findIndex((f) => f.has(other)); if (side < 0) continue;
      mj.mj_contactForce(model, data, i, buffers.force); out[k]![side]! += (buffers.force.GetView() as Float64Array)[0]!;
    }
    all.delete(); return out;
  }
  /** The block that both fingers press on and that is off the floor. */
  holding(): string | null { const t = this.touches(), n = t.findIndex((f, i) => f[0]! > 0.01 && f[1]! > 0.01 && this.where(i).at[2] > this.robot.block * 0.7); return n < 0 ? null : BLOCKS[n]!.name; }

  /**
   * The turning effect of gravity about a joint, by hand: each weight times its distance from the joint's axis, added up.
   * It does not use the engine's own forces, so it is a separate check on them.
   */
  weightTorque(joint: number, only?: "block"): number {
    const { model, data, ids } = this, j = ids[joint]!.joint, own = model.jnt_bodyid[j] as number, axis = three(data.xaxis as Float64Array, j), at = three(data.xanchor as Float64Array, j), parents = model.body_parentid as Int32Array, held = this.holding(), carried = held ? this.block[BLOCKS.findIndex((b) => b.name === held)]!.body : -1;
    let sum = 0;
    for (let b = 1; b < model.nbody; b++) {
      let up = b; while (up && up !== own) up = parents[up]!; if ((only || !up) && b !== carried) continue;
      const c = three(data.xipos as Float64Array, b), mass = model.body_mass[b] as number; sum += dot(axis, cross([c[0] - at[0], c[1] - at[1], c[2] - at[2]], [0, 0, -mass * this.g]));
    }
    return -sum;
  }
  /** Where a joint is, and the line it turns about. */
  axis(joint: number): { at: V3; axis: V3 } { const j = this.ids[joint]!.joint; return { at: three(this.data.xanchor as Float64Array, j), axis: three(this.data.xaxis as Float64Array, j) }; }
  /** Friction inside a joint, in newton metres. */
  rub(joint: number): number { return this.model.dof_frictionloss[this.ids[joint]!.v] as number; }
  /** Distance along the floor from the shoulder's axis to the block that is held. */
  lever(joint: number): number { const k = this.weightTorque(joint, "block"), held = this.holding(), b = BLOCKS.findIndex((x) => x.name === held); return b < 0 || !this.g ? 0 : Math.abs(k) / (this.g * (this.model.body_mass[this.block[b]!.body] as number)); }

  read(): State {
    const { data, model, ids } = this, q = this.angles(), touch = this.touches(), held = this.holding(), k = BLOCKS.findIndex((b) => b.name === held), c = data.ctrl[this.gripper] as number;
    return {
      time: data.time as number, motors: this.powered, busy: this.plan ? (this.plan.steps[0]?.say ?? "Finishing") : null, holding: held, grip: k < 0 ? 0 : Math.min(...(touch[k]! as [number, number])), opening: (c - this.robot.closed) / (this.robot.open - this.robot.closed), hand: three(data.site_xpos as Float64Array, this.site),
      joints: ids.map((j, i) => { const [low, high] = this.range(i); return { angle: q[i]!, low, high, goal: this.plan ? (data.ctrl[i] as number) : this.goal[i]!, torque: this.powered ? (data.actuator_force[j.motor] as number) : 0, limit: model.actuator_forcerange[j.motor * 2 + 1] as number }; }),
    };
  }
  close() { this.buffers.pos.delete(); this.buffers.turn.delete(); this.buffers.force.delete(); this.ghost.delete(); this.data.delete(); this.model.delete(); }
}
