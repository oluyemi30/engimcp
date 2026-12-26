import { quantity } from "./format";
import { type Lesson, LESSONS, type Output } from "./lessons";

export interface Problem { lesson: Lesson; output: Output; values: Record<string, number>; ask: string; answer: number; shown: string }

/** The same number always gives the same problems, so a worksheet can be printed again. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function problem(lesson: Lesson, seed: number): Problem {
  const next = random(seed * 7919 + LESSONS.indexOf(lesson) * 104729);
  for (let tries = 0; ; tries++) {
    const values = Object.fromEntries(lesson.sliders.map((s) => [s.key, Number((s.min + Math.floor(next() * (Math.round((s.max - s.min) / s.step) + 1)) * s.step).toFixed(6))]));
    const output = lesson.outputs[Math.floor(next() * lesson.outputs.length)]!, answer = output.of(values);
    if (Math.abs(answer) < 1e-9 && output.unit && tries < 30) continue; // "0 A" is not much of a problem
    const given = lesson.sliders.map((s) => `${s.label.toLowerCase()} ${values[s.key]}${s.unit ? ` ${s.unit}` : ""}`).join(", ");
    return { lesson, output, values, answer, shown: quantity(answer, output.unit), ask: `Given: ${given}. Find: ${output.label.charAt(0).toLowerCase() + output.label.slice(1)}.` };
  }
}

const POWER: Record<string, number> = { G: 1e9, M: 1e6, k: 1e3, "": 1, m: 1e-3, "µ": 1e-6, n: 1e-9, p: 1e-12 };
/** What is typed is in the unit that the box shows, such as kN m. */
export function mark(p: Problem, typed: string): boolean | null {
  const given = Number(typed.trim().replace(",", "."));
  if (!typed.trim() || !Number.isFinite(given)) return null;
  const scale = Number(p.shown.split(" ")[0]);
  return Math.abs(given - scale) <= Math.max(0.02 * Math.abs(scale), 1e-9);
}
export const unitOf = (p: Problem) => p.shown.split(" ").slice(1).join(" ");
/** The most common slip: the right figure with the wrong power of ten. */
export function slip(p: Problem, typed: string): boolean {
  const given = Number(typed.trim().replace(",", ".")), right = Number(p.shown.split(" ")[0]);
  return Boolean(given && right) && Object.values(POWER).some((f) => f !== 1 && Math.abs(given / (right * f) - 1) < 0.02);
}
