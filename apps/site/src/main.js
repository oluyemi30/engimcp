import "./style.css";
import { film } from "./film.js";
import { hero } from "./hero.js";
import { footer } from "./footer.js";
import { reveal } from "./reveal.js";
import { dots, scale, strip } from "./touches.js";
import tracks from "./footage/tracks.json";
import bridgeFilm from "./footage/bridge.mp4";
import lorryFilm from "./footage/lorry.mp4";
import gearsFilm from "./footage/gears.mp4";
import pipeFilm from "./footage/pipe.mp4";
import boardFilm from "./footage/board.mp4";
import robotFilm from "./footage/robot.mp4";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
const NAMES = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];
const fixed = (x, n = 0) => x.toLocaleString("en-GB", { minimumFractionDigits: n, maximumFractionDigits: n }).replace("-", "−");
const value = (id) => +$(id).value, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const set = (node, attributes) => { for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v); };
/** Where a list of samples, taken every `gap` seconds, stands at one second. */
const between = (list, second, gap) => { const i = clamp(second / gap, 0, list.length - 1), a = Math.floor(i), b = Math.min(a + 1, list.length - 1); return [list[a], list[b], i - a]; };
/** The filled part of a slider. */
const fill = (input) => input.style.setProperty("--v", (input.value - input.min) / (input.max - input.min));
/** A picture that moves by itself must not make a screen reader talk all the time. */
const announce = (box, on) => { const mode = on ? "polite" : "off"; for (const node of [box, ...box.querySelectorAll("output")]) if (node.getAttribute("aria-live") !== mode) node.setAttribute("aria-live", mode); };
const FRAME = 1 / 24;

hero(); film($(".closing .film"), bridgeFilm); strip($(".strip")); dots($(".dots")); scale($(".scale")); reveal(); footer($("footer"));

document.documentElement.classList.add("js");

// --- The live calculations. Each uses the same formula as the EngiMCP tool it names. ---

// analyze_beam: a 200 kN load on a 12 m simply supported span
{
  const SPAN = 12, LOAD = 200, LEFT = 200, RIGHT = 1090, BASE = 546, DEEP = 82, input = $("#lorry"), answer = $(".civil .answer");
  const centre = (second) => { const [a, b, u] = between(tracks.lorry, second, 4 * FRAME); return a + (b - a) * u; };
  const second = (x) => { const i = tracks.lorry.findIndex((c) => c >= x), a = tracks.lorry[i - 1], b = tracks.lorry[i]; return (i - 1 + (x - a) / (b - a)) * 4 * FRAME; };
  const numbers = (a) => {
    const right = (LOAD * a) / SPAN;
    $("#lorry-out").value = `${fixed(a, 1)} m`; $("#moment").value = `${fixed((LOAD * a * (SPAN - a)) / SPAN)} kN·m`;
    $("#moment-note").textContent = `Supports carry ${fixed(LOAD - right)} kN and ${fixed(right)} kN`;
  };
  const draw = (x) => {
    const a = clamp(((x - LEFT) / (RIGHT - LEFT)) * SPAN, 0, SPAN), m = (4 * a * (SPAN - a)) / SPAN ** 2, on = x > LEFT && x < RIGHT, y = BASE + DEEP * m;
    $("#m-area").setAttribute("points", `${LEFT},${BASE} ${clamp(x, LEFT, RIGHT)},${y} ${RIGHT},${BASE}`);
    $("#m-line").setAttribute("points", `${LEFT},${BASE} ${clamp(x, LEFT, RIGHT)},${y} ${RIGHT},${BASE}`);
    $("#load").setAttribute("transform", `translate(${x} 0)`); $("#m-on").classList.toggle("off", !on);
    set($("#m-text"), { x: clamp(x, LEFT + 130, RIGHT - 130), y: y + 10 }); $("#m-text").textContent = `${fixed((LOAD * a * (SPAN - a)) / SPAN)} kN·m`;
    return a;
  };
  const move = film($(".civil .film"), lorryFilm, { start: second(560), tick(at, held) {
    const a = draw(centre(at)); if (held) return;
    announce(answer, false); input.value = a; fill(input); numbers(clamp(a, 0, SPAN));
  } });
  input.addEventListener("input", () => { announce(answer, true); fill(input); numbers(value("#lorry")); move.hold(second(LEFT + (value("#lorry") / SPAN) * (RIGHT - LEFT))); });
  fill(input); numbers(value("#lorry")); draw(LEFT + (value("#lorry") / SPAN) * (RIGHT - LEFT));
}

// calculate_gear_pair: 3 kW through 16 teeth into 48, no losses
{
  const input = $("#rpm"), run = film($(".mechanical .film"), gearsFilm);
  const update = () => {
    const rpm = value("#rpm"), torque = 3000 / ((rpm * 2 * Math.PI) / 60);
    fill(input); $("#rpm-out").value = `${fixed(rpm)} rpm`; $("#torque").value = `${fixed(torque * 3, 1)} N·m`;
    $("#torque-note").textContent = `At ${fixed(rpm / 3)} rpm, from ${fixed(torque, 1)} N·m on the motor shaft`; run.speed(rpm / 1450);
  };
  input.addEventListener("input", update); update();
}

// calculate_pipe_flow: 200 m of 100 mm steel pipe, water at 20 degrees
{
  const input = $("#flow"), run = film($(".fluids .film"), pipeFilm);
  const update = () => {
    const q = value("#flow") / 1000, d = 0.1, speed = q / ((Math.PI * d * d) / 4), reynolds = (998.2 * speed * d) / 1.002e-3;
    let y = 7; for (let i = 0; i < 40; i++) y = -2 * Math.log10(4.5e-5 / d / 3.7 + (2.51 * y) / reynolds);
    const drop = (((1 / (y * y)) * 200 / d) * 998.2 * speed * speed) / 2 / 1e5;
    fill(input); $("#flow-out").value = `${value("#flow")} L/s`; $("#pressure").value = `${fixed(drop, 2)} bar`;
    $("#pressure-note").textContent = `Water at ${fixed(speed, 2)} m/s, Reynolds number ${fixed(Math.round(reynolds / 1000) * 1000)}`;
    $("#needle").style.rotate = `${-135 + (clamp(drop, 0, 1.2) / 1.2) * 270}deg`; run.speed(0.4 + (value("#flow") / 20) * 1.2);
  };
  input.addEventListener("input", update); update();
}

// calculate_resistor_value: a 2 V LED
{
  const light = film($(".electronics .film"), boardFilm, { plays: false });
  const update = () => {
    const volts = value("#volts"), ma = value("#current"), r = (volts - 2) / (ma / 1000), ohms = (x) => (x >= 1000 ? `${+(x / 1000).toPrecision(4)} kΩ` : `${+x.toPrecision(4)} Ω`);
    let next = r; const e = Math.floor(Math.log10(r)) - 1;
    search: for (const k of [e, e + 1]) for (const b of E24) { const v = Number(`${b}e${k}`); if (v >= r * (1 - 1e-9)) { next = v; break search; } }
    const p = Math.floor(Math.log10(next) + 1e-9) - 1, digits = Math.round(next / 10 ** p), bands = [NAMES[Math.floor(digits / 10)], NAMES[digits % 10], p < 0 ? "gold" : NAMES[p], "gold"];
    fill($("#volts")); fill($("#current")); $("#volts-out").value = `${volts} V`; $("#current-out").value = `${ma} mA`; $("#ohms").value = ohms(r);
    $("#ohms-note").textContent = `Use ${ohms(next)}: ${bands.join(", ")}`;
    bands.forEach((name, i) => { $$("#bands rect")[i].setAttribute("class", name); $$("#chips i")[i].className = name; });
    light.hold(1 + (ma / 30) * 8.8);
  };
  for (const id of ["#volts", "#current"]) $(id).addEventListener("input", update);
  update();
}

// calculate_arm_angles: links of 360 mm and 370 mm, elbow up. The wrist is where the footage has it; the angles are worked out.
{
  const A = 0.36, C = 0.37, SCALE = A / 221, LENGTH = 228 * FRAME, input = $("#move"), answer = $(".robotics .answer"), deg = (r) => `${fixed((r * 180) / Math.PI)}°`;
  const pose = (second) => {
    const [p, q, u] = between(tracks.arm, second, 3 * FRAME), [sx, sy, , , wx, wy] = p.map((v, i) => v + (q[i] - v) * u), x = (wx - sx) * SCALE, y = (sy - wy) * SCALE;
    const bend = -Math.acos(clamp((x * x + y * y - A * A - C * C) / (2 * A * C), -1, 1)), first = Math.atan2(y, x) - Math.atan2(C * Math.sin(bend), A + C * Math.cos(bend));
    return { sx, sy, x, y, first, bend, ex: sx + (A * Math.cos(first)) / SCALE, ey: sy - (A * Math.sin(first)) / SCALE, hx: sx + x / SCALE, hy: sy - y / SCALE };
  };
  const numbers = (s) => {
    const { x, y, first, bend } = pose(s);
    $("#move-out").value = `${fixed((s / LENGTH) * 100)}%`; $("#angles").value = `${deg(first)}, ${deg(bend)}`;
    $("#angles-note").textContent = `Wrist ${fixed(x * 1000)} mm out and ${fixed(y * 1000)} mm up from the shoulder`;
  };
  const draw = (s) => {
    const { sx, sy, first, bend, ex, ey, hx, hy } = pose(s), R = 74;
    $("#links").setAttribute("points", `${sx},${sy} ${ex},${ey} ${hx},${hy}`);
    [[sx, sy], [ex, ey], [hx, hy]].forEach(([cx, cy], i) => set($$("#joints circle")[i], { cx, cy }));
    const ux = Math.cos(first), uy = -Math.sin(first), vx = Math.cos(first + bend), vy = -Math.sin(first + bend);
    set($("#lines"), { d: `M${sx} ${sy}h130M${ex} ${ey}l${ux * 120} ${uy * 120}` });
    set($("#arcs"), { d: `M${sx + R} ${sy}A${R} ${R} 0 0 0 ${sx + R * ux} ${sy + R * uy}M${ex + R * ux} ${ey + R * uy}A${R} ${R} 0 0 1 ${ex + R * vx} ${ey + R * vy}` });
    const m = first / 2, n = first + bend / 2;
    set($("#a1"), { x: sx + 106 * Math.cos(m), y: sy - 106 * Math.sin(m) + 8 }); $("#a1").textContent = deg(first);
    set($("#a2"), { x: ex + 112 * Math.cos(n), y: ey - 112 * Math.sin(n) + 8 }); $("#a2").textContent = deg(bend);
  };
  const arm = film($(".robotics .film"), robotFilm, { start: 0, tick(at, held) {
    draw(at); if (held) return;
    announce(answer, false); input.value = (at / LENGTH) * 100; fill(input); numbers(at);
  } });
  input.addEventListener("input", () => { const s = (value("#move") / 100) * LENGTH; announce(answer, true); fill(input); numbers(s); arm.hold(Math.min(s, LENGTH - FRAME)); });
  fill(input); numbers(0); draw(0);
}

// --- Header gets a background once the page moves ---
const header = $("header"), shade = () => header.classList.toggle("solid", scrollY > 24);
addEventListener("scroll", shade, { passive: true }); shade();

// --- Copy buttons ---
for (const button of $$("[data-copy]")) {
  const words = button.querySelector("span"), before = words.textContent; let timer = 0;
  button.addEventListener("click", async () => {
    const source = $(button.dataset.copy);
    try { await navigator.clipboard.writeText(source.textContent.trim()); words.textContent = "Copied"; button.classList.add("done"); }
    catch { getSelection().selectAllChildren(source); words.textContent = "Press Ctrl+C"; }
    clearTimeout(timer); timer = setTimeout(() => { words.textContent = before; button.classList.remove("done"); }, 1800);
  });
}

// --- Tabs. The marker slides for a pointer and jumps for the keyboard. ---
for (const list of $$("[role=tablist]")) {
  const tabs = [...list.querySelectorAll("[role=tab]")];
  const mark = () => { const on = tabs.find((t) => t.getAttribute("aria-selected") === "true"); list.style.setProperty("--x", `${on.offsetLeft}px`); list.style.setProperty("--w", `${on.offsetWidth}px`); };
  const show = (tab, keyboard) => {
    list.classList.toggle("slides", !keyboard);
    tabs.forEach((t) => { const on = t === tab; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; $(`#${t.getAttribute("aria-controls")}`).hidden = !on; if (on && keyboard) t.focus(); });
    mark();
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => show(tab));
    tab.addEventListener("keydown", (e) => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (step) { e.preventDefault(); show(tabs[(i + step + tabs.length) % tabs.length], true); } });
  });
  new ResizeObserver(mark).observe(list);
}

// --- Two drawings draw themselves when they are reached. Nothing is hidden without JavaScript. ---
const seen = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); } }), { threshold: 0.45 });
$$(".sheet, .flow").forEach((x) => seen.observe(x));
