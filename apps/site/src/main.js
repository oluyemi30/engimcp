import "./style.css";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
const NAMES = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];
let board = null;

// --- LED resistor, the same formula as the EngiMCP tool ---
const ohms = (r) => (r >= 1000 ? `${+(r / 1000).toPrecision(4)} kΩ` : `${+r.toPrecision(4)} Ω`);
function standard(r) {
  const e = Math.floor(Math.log10(r)) - 1;
  for (const k of [e, e + 1]) for (const b of E24) { const v = Number(`${b}e${k}`); if (v >= r * (1 - 1e-9)) return v; }
}
function calculate() {
  const volts = +$("#volts").value, ma = +$("#current").value, r = (volts - 2) / (ma / 1000), next = standard(r);
  $("#volts-out").value = `${volts} V`; $("#current-out").value = `${ma} mA`; $("#answer").value = ohms(r);
  const e = Math.floor(Math.log10(next) + 1e-9) - 1, d = Math.round(next / 10 ** e);
  $("#bands").textContent = `Use ${ohms(next)}: ${NAMES[Math.floor(d / 10)]}, ${NAMES[d % 10]}, ${e < 0 ? "gold" : NAMES[e]}, gold`;
  board?.led(0.08 + (ma / 30) * 0.92); board?.resistor(next);
}
$("#volts").addEventListener("input", calculate); $("#current").addEventListener("input", calculate); calculate();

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

// --- Ways to connect ---
const tabs = $$("[role=tab]");
const show = (tab, focus) => tabs.forEach((t) => {
  const on = t === tab; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; $(`#${t.getAttribute("aria-controls")}`).hidden = !on; if (on && focus) t.focus();
});
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => show(tab));
  tab.addEventListener("keydown", (e) => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (step) { e.preventDefault(); show(tabs[(i + step + tabs.length) % tabs.length], true); } });
});

// --- 3D board ---
async function start() {
  const canvas = $("#board"), stage = $("#stage"), small = innerWidth < 760;
  await Promise.all(['600 40px "Barlow Semi Condensed"', "500 40px Barlow"].map((f) => document.fonts.load(f)));
  const { createScene } = await import("./scene.js");
  board = createScene(canvas, { small, still });
  const size = () => { board.resize(canvas.clientWidth, canvas.clientHeight); scroll(); };
  const scroll = () => { const r = stage.getBoundingClientRect(); board.scrollTo(Math.max(0, Math.min(1, -r.top / (r.height - innerHeight))) * 3); if (still) requestAnimationFrame(() => board.render(3, 0.1)); };
  new ResizeObserver(size).observe(canvas); addEventListener("scroll", scroll, { passive: true });
  if (matchMedia("(pointer: fine)").matches && !still) addEventListener("pointermove", (e) => board.pointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1), { passive: true });
  size(); board.jump(); calculate();
  let last = performance.now(), frame = 0;
  const loop = (now) => { board.render(now / 1000, Math.min((now - last) / 1000, 0.1)); last = now; frame = requestAnimationFrame(loop); };
  board.render(last / 1000, 0.1); canvas.classList.add("ready");
  if (still) { $("#volts").addEventListener("input", scroll); $("#current").addEventListener("input", scroll); return; }
  new IntersectionObserver(([e]) => { cancelAnimationFrame(frame); if (e.isIntersecting) { last = performance.now(); frame = requestAnimationFrame(loop); } }).observe(stage);

}
start().catch(() => { board = null; document.documentElement.classList.add("no-3d"); });
