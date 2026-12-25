import "./style.css";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
const NAMES = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];
const scene = { current: null };
let redraw = () => {};
const fixed = (x, n = 0) => x.toLocaleString("en-GB", { minimumFractionDigits: n, maximumFractionDigits: n });
const value = (id) => +$(id).value;

// --- The live calculations. Each uses the same formula as the EngiMCP tool it names. ---
const panels = {
  // analyze_beam: a 200 kN load on a 20 m simply supported span
  bridge() {
    const a = value("#lorry"), span = 20, load = 200, right = (load * a) / span;
    $("#lorry-out").value = `${fixed(a, 1)} m`; $("#moment").value = `${fixed((load * a * (span - a)) / span)} kN·m`;
    $("#moment-note").textContent = `Supports carry ${fixed(load - right)} kN and ${fixed(right)} kN`;
    if (scene.current) scene.current.lorry = a / span;
  },
  // calculate_gear_pair: 3 kW at 1450 rpm into a 48-tooth gear, no losses
  gears() {
    const z = value("#teeth"), ratio = 48 / z, torque = 3000 / ((1450 * 2 * Math.PI) / 60);
    $("#teeth-out").value = z; $("#torque").value = `${fixed(torque * ratio, 1)} N·m`;
    $("#torque-note").textContent = `At ${fixed(1450 / ratio)} rpm, from ${fixed(torque, 1)} N·m at 1,450 rpm`;
    if (scene.current) scene.current.teeth = z;
  },
  // calculate_pipe_flow: 200 m of 100 mm steel pipe, water at 20 degrees
  pipe() {
    const q = value("#flow") / 1000, d = 0.1, speed = q / ((Math.PI * d * d) / 4), reynolds = (998.2 * speed * d) / 1.002e-3;
    let y = 7; for (let i = 0; i < 40; i++) y = -2 * Math.log10(4.5e-5 / d / 3.7 + (2.51 * y) / reynolds);
    const drop = ((1 / (y * y)) * 200 / d) * 998.2 * speed * speed / 2;
    $("#flow-out").value = `${value("#flow")} L/s`; $("#pressure").value = `${fixed(drop / 1e5, 2)} bar`;
    $("#pressure-note").textContent = `Water at ${fixed(speed, 2)} m/s, Reynolds number ${fixed(Math.round(reynolds / 1000) * 1000)}`;
    if (scene.current) scene.current.flow = (value("#flow") - 2) / 18;
  },
  // calculate_resistor_value: a 2 V LED
  led() {
    const volts = value("#volts"), ma = value("#current"), r = (volts - 2) / (ma / 1000), ohms = (x) => (x >= 1000 ? `${+(x / 1000).toPrecision(4)} kΩ` : `${+x.toPrecision(4)} Ω`);
    let next = r; const e = Math.floor(Math.log10(r)) - 1;
    search: for (const k of [e, e + 1]) for (const b of E24) { const v = Number(`${b}e${k}`); if (v >= r * (1 - 1e-9)) { next = v; break search; } }
    const p = Math.floor(Math.log10(next) + 1e-9) - 1, digits = Math.round(next / 10 ** p);
    $("#volts-out").value = `${volts} V`; $("#current-out").value = `${ma} mA`; $("#ohms").value = ohms(r);
    $("#ohms-note").textContent = `Use ${ohms(next)}: ${NAMES[Math.floor(digits / 10)]}, ${NAMES[digits % 10]}, ${p < 0 ? "gold" : NAMES[p]}, gold`;
    scene.current?.led(0.08 + (ma / 30) * 0.92); scene.current?.resistor(next);
  },
  // calculate_arm_angles: links of 360 mm and 300 mm, elbow up
  arm() {
    const x = 0.26 + 0.36 * (value("#reach") / 100), y = Math.min(-0.1 + 0.5 * (value("#height") / 100), Math.sqrt(0.655 ** 2 - x * x)), a = 0.36, c = 0.3;
    const bend = -Math.acos(Math.max(-1, Math.min(1, (x * x + y * y - a * a - c * c) / (2 * a * c)))), first = Math.atan2(y, x) - Math.atan2(c * Math.sin(bend), a + c * Math.cos(bend)), deg = (r) => `${fixed((r * 180) / Math.PI).replace("-", "−")}°`;
    $("#reach-out").value = `${fixed(x * 1000)} mm`; $("#height-out").value = `${fixed(y * 1000).replace("-", "−")} mm`; $("#angles").value = `${deg(first)}, ${deg(bend)}`;
    if (scene.current) { scene.current.reach = value("#reach") / 100; scene.current.height = value("#height") / 100; }
  },
};
const INPUTS = { "#lorry": "bridge", "#teeth": "gears", "#flow": "pipe", "#volts": "led", "#current": "led", "#reach": "arm", "#height": "arm" };
for (const [id, name] of Object.entries(INPUTS)) $(id).addEventListener("input", () => { if (scene.current) scene.current.touched[name === "bridge" ? "lorry" : name] = true; panels[name](); redraw(); });
const refresh = () => Object.values(panels).forEach((run) => run());
refresh();

// --- Header gets a background once the page moves ---
const header = $("header"), shade = () => header.classList.toggle("solid", scrollY > 40);
addEventListener("scroll", shade, { passive: true }); shade();

// --- Copy buttons ---
for (const button of $$("[data-copy]")) button.addEventListener("click", async () => {
  const before = button.textContent;
  try { await navigator.clipboard.writeText($(button.dataset.copy).textContent.trim()); button.textContent = "Copied"; }
  catch { getSelection().selectAllChildren($(button.dataset.copy)); button.textContent = "Press Ctrl+C"; }
  setTimeout(() => { button.textContent = before; }, 1800);
});

// --- Tabs ---
for (const list of $$("[role=tablist]")) {
  const tabs = [...list.querySelectorAll("[role=tab]")];
  const show = (tab, focus) => tabs.forEach((t) => {
    const on = t === tab; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; $(`#${t.getAttribute("aria-controls")}`).hidden = !on; if (on && focus) t.focus();
  });
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => show(tab));
    tab.addEventListener("keydown", (e) => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (step) { e.preventDefault(); show(tabs[(i + step + tabs.length) % tabs.length], true); } });
  });
}

// --- Motion. All of it is off for people who ask for less, and nothing is hidden without JavaScript. ---
if (!still) {
  document.documentElement.classList.add("moves");
  // Headlines rise word by word.
  for (const title of $$("h1, h2")) {
    const words = title.textContent.trim().split(/\s+/); title.setAttribute("aria-label", title.textContent.trim());
    title.replaceChildren(...words.flatMap((w, i) => { const outer = document.createElement("span"), inner = document.createElement("span"); outer.className = "word"; outer.setAttribute("aria-hidden", "true"); inner.textContent = w; inner.style.setProperty("--i", i); outer.append(inner); return i ? [" ", outer] : [outer]; }));
  }
  const seen = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); if (e.target.dataset.count) count(e.target); } }), { threshold: 0.2, rootMargin: "0px 0px -6% 0px" });
  for (const group of $$(".copy, .slab, .fields, .plans, .flow, .steps, .three, .talk")) [...group.children].forEach((child, i) => { if (!child.matches("h1, h2")) { child.classList.add("rise"); child.style.setProperty("--i", i % 9); } seen.observe(child); });
  $$("h1, h2, [data-count], .sheet svg").forEach((x) => seen.observe(x));
  const count = (node) => { const to = +node.dataset.count, tail = node.dataset.tail ?? "", began = performance.now(); (function step(now) { const u = Math.min(1, (now - began) / 1300), v = to * (1 - (1 - u) ** 4); node.textContent = `${Math.round(v)}${tail}`; if (u < 1) requestAnimationFrame(step); })(began); };
  // Cards lean towards the pointer.
  if (matchMedia("(pointer: fine)").matches) for (const card of $$(".fields li, .flow li, .three li")) {
    card.addEventListener("pointermove", (e) => { const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; card.style.transform = `perspective(700px) rotateX(${-y * 12}deg) rotateY(${x * 14}deg) translateZ(14px)`; card.style.setProperty("--x", `${(x + 0.5) * 100}%`); card.style.setProperty("--y", `${(y + 0.5) * 100}%`); });
    card.addEventListener("pointerleave", () => { card.style.transform = ""; });
  }
  const bar = $("#progress"), progress = () => { bar.style.transform = `scaleX(${scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)})`; };
  addEventListener("scroll", progress, { passive: true }); progress();
}

// --- 3D model ---
async function start() {
  const canvas = $("#model"), small = innerWidth < 760, stops = $$("[data-stop]");
  await Promise.all(['600 40px "Barlow Semi Condensed"', "500 40px Barlow"].map((f) => document.fonts.load(f)));
  const { createScene } = await import("./scene.js");
  const model = (scene.current = createScene(canvas, { small, still }));
  // The camera moves on while the edge between two parts crosses the window, and holds still inside a long part.
  const scroll = () => {
    const h = innerHeight; let at = 0;
    for (const stop of stops.slice(1)) at += Math.max(0, Math.min(1, (h * 0.92 - stop.getBoundingClientRect().top) / (h * 0.8)));
    model.scrollTo(at); redraw();
  };
  if (still) redraw = model.changed = () => requestAnimationFrame(() => model.render(3, 0.1));
  new ResizeObserver(() => { model.resize(canvas.clientWidth, canvas.clientHeight); scroll(); }).observe(canvas); addEventListener("scroll", scroll, { passive: true });
  if (matchMedia("(pointer: fine)").matches && !still) addEventListener("pointermove", (e) => model.pointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1), { passive: true });
  model.resize(canvas.clientWidth, canvas.clientHeight); scroll(); model.jump(); refresh();
  let last = performance.now(), frame = 0;
  // Slow computers get a lighter picture instead of a slow one: checked once a second.
  let frames = 0, since = last, canSave = true;
  const loop = (now) => {
    if (++frames === 40) { if (canSave && (now - since) / 40 > 24) canSave = model.lighter(); frames = 0; since = now; }
    model.render(now / 1000, Math.max(0, Math.min((now - last) / 1000, 0.1)) /* the first frame can be stamped before "last" */); last = now; frame = requestAnimationFrame(loop);
  };
  model.render(last / 1000, 0.1); canvas.classList.add("ready");
  if (!still) frame = requestAnimationFrame(loop);
  document.addEventListener("visibilitychange", () => { cancelAnimationFrame(frame); if (!still && !document.hidden) { last = since = performance.now(); frames = 0; frame = requestAnimationFrame(loop); } });
}
start().catch(() => { scene.current = null; document.documentElement.classList.add("no-3d"); });
