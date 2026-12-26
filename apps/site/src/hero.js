// Runs the world behind the headline: scrolling builds it and moves the camera, and every number is calculated here.
const $ = (s) => document.querySelector(s), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export async function hero() {
  const section = $(".world"), stage = $(".stage"), canvas = $("#world"), copy = $(".stage .copy"), asks = [...document.querySelectorAll(".asks li")], cross = $(".cross"), readout = $(".cross output");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches, small = innerWidth < 760; if (still) section.classList.add("calm");
  const progress = () => (still ? 0 : clamp(scrollY / Math.max(1, section.offsetHeight - innerHeight)));
  const words = (p) => { const k = clamp(1 - (p - 0.015) / 0.085); copy.style.opacity = k; copy.style.transform = `translateY(${(1 - k) * -48}px)`; copy.style.visibility = k ? "visible" : "hidden"; };
  let world, dead = false; words(progress());
  const picture = () => { dead = true; section.classList.remove("ready"); section.classList.add("flat"); $("#still").hidden = false; words(0); land(); };
  // The section gets shorter without 3D. A link to a part further down must still end there, unless the reader has moved.
  let moved = false; for (const kind of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(kind, () => { moved = true; }, { once: true, passive: true });
  const land = () => { const part = location.hash.length > 1 && document.getElementById(location.hash.slice(1)); if (part && !moved) part.scrollIntoView({ behavior: "instant" }); };
  canvas.addEventListener("webglcontextlost", picture); addEventListener("scroll", () => { if (!dead) words(progress()); }, { passive: true });
  try {
    await document.fonts.load('600 20px "Barlow Semi Condensed"'); const { createWorld } = await import("./world/index.js");
    world = await createWorld(canvas, { small, still });
  } catch (e) { console.warn("The 3D view is not available, so a picture is shown.", e); picture(); return; }
  if (dead) return;
  const tags = Object.fromEntries(Object.keys(world.tags).map((name) => [name, $(`.tag[data-tag=${name}]`)]));
  let seen = true, time = 0, last = 0, id = 0, slow = 0, count = 0, waited = 0;
  const HOLD = [[0.36, 0.6], [0.65, 0.81], [0.9, 1.2]]; // when each question is on screen
  const paint = (delta) => {
    const p = progress(); world.scroll(p, !last); world.render(time, delta);
    for (const [name, tag] of Object.entries(world.tags)) { const n = tags[name]; n.style.opacity = tag.show; if (tag.show > 0) { n.style.transform = `translate(${clamp(tag.x, 90, innerWidth - 90)}px, ${clamp(tag.y, 215, innerHeight - 40)}px) translate(-50%, -100%)`; const out = n.querySelector("output"); if (out.textContent !== tag.words) out.textContent = tag.words; } }
    asks.forEach((li, i) => { const on = p > HOLD[i][0] && p < HOLD[i][1]; if (li.classList.contains("on") !== on) li.classList.toggle("on", on); });
  };
  const frame = (now) => {
    if (dead) return; id = requestAnimationFrame(frame); const gap = last ? (now - last) / 1000 : 0.016, delta = Math.min(0.05, gap); last = now || 1; time += delta; paint(delta);
    // If this computer cannot keep up, draw fewer pixels until it can.
    waited += gap; if (gap < 0.2 && waited > 1.5) { slow += gap; if (++count === 30) { if (slow / 30 > 1 / 46) world.lighter(); slow = count = 0; } }
  };
  const settle = () => { cancelAnimationFrame(id); id = 0; last = 0; if (seen && !document.hidden && !dead) { if (still) paint(1); else id = requestAnimationFrame(frame); } };
  const size = () => { if (dead) return; world.resize(stage.clientWidth, stage.clientHeight); if (still) paint(1); };
  new ResizeObserver(size).observe(stage); new IntersectionObserver(([e]) => { seen = e.isIntersecting; settle(); }).observe(section); document.addEventListener("visibilitychange", settle);
  size(); section.classList.add("ready"); settle();
  // Drafting crosshair: it follows a mouse and reads the position on the board.
  if (!still && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    stage.addEventListener("pointermove", (e) => { world.pointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1); const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; cross.classList.add("on"); cross.children[0].style.transform = `translateX(${x}px)`; cross.children[1].style.transform = `translateY(${y}px)`; readout.style.transform = `translate(${x + 12}px, ${y + 12}px)`; const q = world.locate((x / r.width) * 2 - 1, 1 - (y / r.height) * 2); readout.textContent = q ? `X ${q[0].toFixed(1)}  Y ${q[1].toFixed(1)}` : ""; });
    stage.addEventListener("pointerleave", () => { cross.classList.remove("on"); world.pointer(0, 0); });
  }
}
