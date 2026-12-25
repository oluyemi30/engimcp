// Small behaviours that make the page feel like a drawing board. Written for this page.
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;

/** The strip of tool names runs faster while the page is being scrolled. */
export function strip(node) {
  if (calm) return; let at = scrollY, speed = 0, id = 0;
  const step = () => { const now = scrollY; speed += (Math.min(9, Math.abs(now - at) * 0.16) - speed) * 0.12; at = now; for (const a of node.getAnimations({ subtree: true })) a.playbackRate = 1 + speed; id = speed > 0.02 ? requestAnimationFrame(step) : 0; };
  addEventListener("scroll", () => { if (!id) { at = scrollY; id = requestAnimationFrame(step); } }, { passive: true });
}

/** A field of dots. The ones near the pointer are pushed aside and turn blue, then spring back. */
export function dots(canvas) {
  const pen = canvas.getContext("2d"), box = canvas.parentElement, GAP = 30, REACH = 130; let list = [], x = -999, y = -999, id = 0, w = 0, h = 0, seen = false;
  const draw = () => {
    let moving = false; pen.clearRect(0, 0, w, h);
    for (const d of list) {
      const dx = d.x - x, dy = d.y - y, far = Math.hypot(dx, dy), push = far < REACH ? (1 - far / REACH) ** 2 * 26 : 0, tx = far ? (dx / far) * push : 0, ty = far ? (dy / far) * push : 0;
      d.vx = (d.vx + (tx - d.ox) * 0.09) * 0.8; d.vy = (d.vy + (ty - d.oy) * 0.09) * 0.8; d.ox += d.vx; d.oy += d.vy; if (Math.abs(d.vx) + Math.abs(d.vy) > 0.02) moving = true;
      const near = Math.max(0, 1 - far / (REACH * 1.25)); pen.fillStyle = near > 0.02 ? `rgb(27 79 216 / ${0.4 + near * 0.6})` : "rgb(72 88 106 / .4)"; pen.fillRect(d.x + d.ox - 1 - near, d.y + d.oy - 1 - near, 2 + near * 2, 2 + near * 2);
    }
    id = moving && seen ? requestAnimationFrame(draw) : 0;
  };
  const wake = () => { if (!id) id = requestAnimationFrame(draw); };
  new ResizeObserver(() => { const r = Math.min(devicePixelRatio, 1.5); w = box.clientWidth; h = box.clientHeight; canvas.width = w * r; canvas.height = h * r; pen.setTransform(r, 0, 0, r, 0, 0); list = []; for (let a = GAP / 2; a < w; a += GAP) for (let b = GAP / 2; b < h; b += GAP) list.push({ x: a, y: b, ox: 0, oy: 0, vx: 0, vy: 0 }); draw(); }).observe(box);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(box); if (calm || !mouse) return;
  box.addEventListener("pointermove", (e) => { const r = box.getBoundingClientRect(); x = e.clientX - r.left; y = e.clientY - r.top; wake(); }); box.addEventListener("pointerleave", () => { x = y = -999; wake(); });
}

/** The scale at the side: a mark for each part of the page. */
export function scale(nav) {
  const links = [...nav.querySelectorAll("a")], parts = links.map((a) => document.querySelector(a.hash)); let last;
  const mark = () => { let k = 0; parts.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * 0.5) k = i; }); if (k === last) return; last = k; links.forEach((a, i) => (i === k ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"))); };
  addEventListener("scroll", mark, { passive: true }); mark();
}
