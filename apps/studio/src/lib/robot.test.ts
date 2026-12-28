import { readFileSync } from "node:fs";
import load from "@mujoco/mujoco";
import { beforeAll, describe, expect, it } from "vitest";
import { ROBOTS, Rig, type Robot } from "./robot";

type Engine = Awaited<ReturnType<typeof load>>;
let mj: Engine;
beforeAll(async () => { mj = await load(); });
const make = (r: Robot) => new Rig(mj, r, readFileSync(`public/robots/${r.id}/robot.xml`, "utf8"), Object.fromEntries(r.files.map((n) => [n, new Uint8Array(readFileSync(`public/robots/${r.id}/${n}`))])));
/** Runs a job the way the page does, a frame at a time. */
function finish(rig: Rig, why: string | null): string { if (why) return why; for (let i = 0; i < 1500 && !rig.outcome; i++) rig.step(0.016); const said = rig.outcome ?? "It did not finish."; rig.outcome = null; return said; }
/** Puts a block somewhere else, turned by an angle. */
function put(rig: Rig, n: number, x: number, y: number, yaw: number) { const { data, block } = rig as unknown as { data: { qpos: Float64Array }; block: { q: number }[] }, q = block[n]!.q; data.qpos[q] = x; data.qpos[q + 1] = y; data.qpos[q + 3] = Math.cos(yaw / 2); data.qpos[q + 6] = Math.sin(yaw / 2); }
const HELD = "The arm is holding the block.", ON = "The orange block is on the blue one.";

describe.each(ROBOTS)("$name", (robot) => {
  it("pushes as hard as the weight of the arm asks for", () => {
    const rig = make(robot); rig.step(6); const s = rig.read();
    s.joints.forEach((j, i) => expect(Math.abs(j.torque - rig.weightTorque(i))).toBeLessThan(rig.rub(i) + 0.02));
    expect(Math.abs(s.joints[robot.shoulder]!.torque)).toBeGreaterThan(0.1);
    rig.close();
  });

  it("picks up and stacks blocks that lie at any angle", () => {
    const rig = make(robot);
    for (const yaw of [-0.7, -0.35, 0, 0.35, 0.7]) {
      const [a, b] = robot.spots as [[number, number, number], [number, number, number]]; rig.reset(); put(rig, 0, a[0] + (yaw * robot.block) / 2, a[1], yaw); put(rig, 1, b[0], b[1] - (yaw * robot.block) / 2, -yaw); rig.step(0.3);
      expect(finish(rig, rig.stack())).toBe(ON);
    }
    rig.close();
  }, 60000);

  it("feels the weight of the block that it holds", () => {
    const rig = make(robot); rig.step(0.3); expect(finish(rig, rig.pick())).toBe(HELD); rig.step(3);
    expect(rig.holding()).toBe("orange");
    const light = rig.read().joints[robot.shoulder]!.torque, by = rig.weightTorque(robot.shoulder, "block"); expect(Math.abs(by)).toBeCloseTo(robot.mass * 9.81 * rig.lever(robot.shoulder), 6);
    rig.load(robot.mass * 3); rig.step(3); const more = rig.read().joints[robot.shoulder]!.torque - light;
    expect(Math.abs(more - by * 2)).toBeLessThan(rig.rub(robot.shoulder) * 2 + Math.abs(by) * 0.1);
    rig.close();
  }, 30000);

  it("drops a block that is as slippery as soap", () => {
    const rig = make(robot); rig.surface(0.05); rig.load(robot.masses[1]); rig.step(0.3);
    expect(finish(rig, rig.pick())).not.toBe(HELD);
    rig.close();
  }, 30000);

  it("falls when the motors go off, and not without gravity", () => {
    const rig = make(robot); rig.step(0.5); const start = rig.read().hand[2];
    rig.gravity(0); rig.motors(false); rig.step(1); expect(Math.abs(rig.read().hand[2] - start)).toBeLessThan(0.02);
    rig.reset(); rig.gravity(9.81); rig.motors(false); expect(rig.pick()).toBe("Switch the motors on first."); rig.step(2); expect(rig.read().hand[2]).toBeLessThan(start - 0.04);
    rig.motors(true); rig.step(0.2); expect(rig.read().motors).toBe(true);
    rig.close();
  });

  it("pushes six times less on the Moon", () => {
    const rig = make(robot), earth = rig.weightTorque(robot.shoulder); rig.gravity(1.62);
    expect(rig.weightTorque(robot.shoulder) / earth).toBeCloseTo(1.62 / 9.81, 6);
    rig.step(6); expect(Math.abs(rig.read().joints[robot.shoulder]!.torque - rig.weightTorque(robot.shoulder))).toBeLessThan(rig.rub(robot.shoulder) + 0.02);
    rig.close();
  });

  it("moves its hand in a straight direction, and says when it cannot reach", () => {
    const rig = make(robot); rig.step(2); const from = rig.read().hand; expect(rig.nudge([0, 0, 0.02])).toBe(true); rig.step(3); const to = rig.read().hand;
    expect(to[2] - from[2]).toBeGreaterThan(0.012); expect(Math.hypot(to[0] - from[0], to[1] - from[1])).toBeLessThan(0.008);
    let steps = 0; while (steps < 200 && rig.nudge([0.02, 0, 0])) steps++; expect(steps).toBeLessThan(200);
    put(rig, 0, robot.reach + 0.1, 0, 0); rig.step(0.1); expect(rig.pick()).toContain("out of reach");
    rig.close();
  });
});
