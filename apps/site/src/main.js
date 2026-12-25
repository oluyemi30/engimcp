import { get, ohms, set, solve, subscribe } from "./calc.js";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
let board = null;

// --- LED resistor ---
function draw() {
  const { volts, current } = get(), { r, next, bands } = solve(volts, current);
  $("#volts-out").value = `${volts} V`; $("#current-out").value = `${current} mA`; $("#bands").textContent = bands;
  const answer = $("#answer"); if (!answer.firstElementChild) answer.textContent = ohms(r);
  board?.led(0.08 + (current / 30) * 0.92); board?.resistor(next);
}
for (const name of ["volts", "current"]) $(`#${name}`).addEventListener("input", (e) => set({ [name]: +e.target.value }));
subscribe(draw); draw();

// --- Header gets a background once the page moves ---
const header = $("header"), shade = () => header.classList.toggle("solid", scrollY > 40);
addEventListener("scroll", shade, { passive: true }); shade();

// --- Section rail: marks the section that crosses the middle of the window ---
const rail = $$(".rail a");
const places = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) rail.forEach((a) => (a.hash === `#${e.target.id}` ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
}), { rootMargin: "-50% 0px -49% 0px" });
rail.slice(1).forEach((a) => places.observe($(a.hash)));
new IntersectionObserver(([e]) => { if (e.isIntersecting) rail.forEach((a, i) => (i ? a.removeAttribute("aria-current") : a.setAttribute("aria-current", "true"))); }, { rootMargin: "-50% 0px -49% 0px" }).observe($(".hero"));

// --- Copy buttons ---
const timers = new WeakMap();
document.addEventListener("click", async (e) => {
  const button = e.target.closest("[data-copy]"); if (!button) return;
  const source = $(button.dataset.copy), after = button.querySelector(".after b");
  let copied = true;
  try { await navigator.clipboard.writeText(source.textContent.trim()); } catch { copied = false; getSelection().selectAllChildren(source); }
  after.textContent = copied ? "Copied" : "Press Ctrl+C"; button.dataset.state = copied ? "copied" : "manual";
  $("#said").textContent = copied ? "Copied" : "The text is selected. Press Ctrl+C to copy it.";
  clearTimeout(timers.get(button));
  timers.set(button, setTimeout(() => { delete button.dataset.state; $("#said").textContent = ""; }, 1800));
});

// --- Ways to connect: a filled copy of the tabs is clipped to the chosen one, so label and fill change together ---
const list = $("[role=tablist]"), tabs = $$("[role=tab]"), filled = document.createElement("div");
filled.className = "filled"; filled.setAttribute("aria-hidden", "true");
tabs.forEach((t) => { const s = document.createElement("span"); s.textContent = t.textContent; filled.append(s); });
list.after(filled);
const clip = () => {
  const box = list.getBoundingClientRect(), t = tabs.find((x) => x.getAttribute("aria-selected") === "true").getBoundingClientRect();
  filled.style.clipPath = `inset(${t.top - box.top}px ${box.right - t.right}px ${box.bottom - t.bottom}px ${t.left - box.left}px round 99px)`;
};
const show = (tab, byKey) => {
  const from = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true"), to = tabs.indexOf(tab);
  if (from === to) return;
  tabs.forEach((t) => { const on = t === tab; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; $(`#${t.getAttribute("aria-controls")}`).hidden = !on; });
  filled.classList.toggle("instant", byKey); clip();
  if (byKey) tab.focus();
  else if (!still) $(`#${tab.getAttribute("aria-controls")}`).animate([{ opacity: 0, transform: `translateX(${to > from ? 24 : -24}px)` }, { opacity: 1, transform: "none" }], { duration: 280, easing: OUT });
};
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => show(tab, false));
  tab.addEventListener("keydown", (e) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); show(tabs[(to + tabs.length) % tabs.length], true); }
  });
});
new ResizeObserver(clip).observe(list);

// --- Worked example: question, tool, answer, checks. Order matters here because each step causes the next. ---
const talk = $("#talk"), again = $("#again");
let steps = [];
const stage = (run) => { talk.dataset.run = run; set({ run }); };
function play() {
  steps.forEach(clearTimeout); talk.classList.add("reset"); stage(0); void talk.offsetWidth; talk.classList.remove("reset");
  steps = [[1, 350], [2, 1250], [3, 1500], [4, 2350]].map(([run, at]) => setTimeout(stage, at, run));
}
if (!still) {
  stage(0); again.hidden = false; again.addEventListener("click", play);
  const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); play(); } }, { rootMargin: "0px 0px -35% 0px" });
  seen.observe(talk);
}

// --- Drawing set: each sheet is unrolled once, when it is reached ---
if (!still) {
  const sheets = new IntersectionObserver((entries) => {
    entries.filter((e) => e.isIntersecting).forEach((e, i) => { sheets.unobserve(e.target); setTimeout(() => e.target.classList.add("open"), [0, 90, 160, 210][i] ?? 240); });
  }, { rootMargin: "0px 0px -12% 0px" });
  $$(".set li").forEach((li) => { li.classList.add("rolled"); sheets.observe(li); });
}

// --- 3D board ---
async function start() {
  const canvas = $("#board"), area = $("#stage"), view = $("#view"), small = innerWidth < 760;
  await Promise.all(["700 expanded 40px Archivo", "500 40px Archivo"].map((f) => document.fonts.load(f)));
  const { createScene } = await import("./scene.js");
  board = createScene(canvas, { small, still });
  const size = () => { board.resize(canvas.clientWidth, canvas.clientHeight); scroll(); };
  const scroll = () => { const r = area.getBoundingClientRect(); board.scrollTo(Math.max(0, Math.min(1, -r.top / (r.height - innerHeight))) * 3); if (still) requestAnimationFrame(() => board.render(3, 0.1)); };
  new ResizeObserver(size).observe(canvas); addEventListener("scroll", scroll, { passive: true });
  if (matchMedia("(pointer: fine)").matches && !still) addEventListener("pointermove", (e) => board.pointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1), { passive: true });
  size(); board.jump(); draw();
  view.hidden = false;
  view.addEventListener("click", () => { const drawing = view.getAttribute("aria-pressed") !== "true"; view.setAttribute("aria-pressed", drawing); board.show(!drawing); if (still) scroll(); });
  let last = performance.now(), frame = 0, slow = 0, counted = 0, tune = true;
  const loop = (now) => {
    const gap = now - last; board.render(now / 1000, Math.min(gap / 1000, 0.1)); last = now; frame = requestAnimationFrame(loop);
    // Below about 50 frames a second, trade sharpness for smoothness. Long gaps are a hidden tab, not a slow chip.
    if (tune && gap < 120) { slow += gap; if (++counted === 40) { if (slow / counted > 20) tune = board.lighten(); slow = counted = 0; } }
  };
  board.render(last / 1000, 0); canvas.classList.add("ready");
  if (still) { subscribe(scroll); return; }
  new IntersectionObserver(([e]) => { cancelAnimationFrame(frame); if (e.isIntersecting) { last = performance.now(); frame = requestAnimationFrame(loop); } }, { rootMargin: "-12% 0px 0px 0px" }).observe(area); // Rests once only a sliver is left under the header
}
start().catch(() => { board = null; document.documentElement.classList.add("no-3d"); }).finally(() => import("./islands.jsx"));
