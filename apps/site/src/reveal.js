// Each part below the hero arrives once, in a way that fits it: gears open like an iris, water runs in from the left,
// the circuit board is cut from paper to real. Without JavaScript, or for people who ask for less motion, all of it is simply there.
const PARTS = ["section:not(.world) h2", ".scene .film", ".scene .tryit", ".sky .answer", ".shot", ".address", ".steps > li", ".talk > *", ".fields > li", ".plans > li", ".flows > li", ".three > li", "#more .actions"];

export function reveal() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const parts = [...document.querySelectorAll(PARTS.join())].filter((n) => !n.parentElement.closest(".tryit"));
  const show = (n) => { if (n.classList.contains("in-view")) return; seen.unobserve(n); n.classList.add("in-view"); setTimeout(() => n.classList.remove("arrives", "in-view"), 2200); };
  const seen = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting || e.boundingClientRect.bottom < 0) show(e.target); }), { rootMargin: "0px 0px -16% 0px" });
  for (const n of parts) { if (n.getBoundingClientRect().bottom < 0) continue; n.classList.add("arrives"); seen.observe(n); }
  document.addEventListener("focusin", (e) => { const n = e.target.closest(".arrives"); if (n) show(n); });
}
