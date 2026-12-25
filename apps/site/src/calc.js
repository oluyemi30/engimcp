// The LED resistor sum, the same formula as the EngiMCP tool, and the shared state the page draws from.
const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
const NAMES = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];

/** 1234 becomes { number: 1.234, decimals: 3, unit: "kΩ" }, to four significant figures. */
export function parts(r) {
  const kilo = r >= 1000, number = +(kilo ? r / 1000 : r).toPrecision(4);
  return { number, decimals: (String(number).split(".")[1] || "").length, unit: kilo ? "kΩ" : "Ω" };
}
export const ohms = (r) => { const p = parts(r); return `${p.number} ${p.unit}`; };

function standard(r) {
  const e = Math.floor(Math.log10(r)) - 1;
  for (const k of [e, e + 1]) for (const b of E24) { const v = Number(`${b}e${k}`); if (v >= r * (1 - 1e-9)) return v; }
}
function bandNames(value) {
  const e = Math.floor(Math.log10(value) + 1e-9) - 1, d = Math.round(value / 10 ** e);
  return `${NAMES[Math.floor(d / 10)]}, ${NAMES[d % 10]}, ${e < 0 ? "gold" : NAMES[e]}, gold`;
}
export function solve(volts, ma) {
  const r = (volts - 2) / (ma / 1000), next = standard(r);
  return { r, next, bands: `Use ${ohms(next)}: ${bandNames(next)}` };
}

// A very small store. `run` is how far the worked example has got, from 0 (asked) to 4 (checked).
let state = { volts: 12, current: 20, run: 4 };
const listeners = new Set();
export const get = () => state;
export const set = (change) => { state = { ...state, ...change }; listeners.forEach((f) => f()); };
export const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
