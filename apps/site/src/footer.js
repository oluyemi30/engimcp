// The page ends on the finished board: contact fingers along the edge, copper running up from them, and signals on their way.
// It arrives as a white drawing and is cut to real, like the board at the top.
export function footer(node) {
  const canvas = node.querySelector("canvas"), gold = node.querySelector(".plated"), pen = canvas.getContext("2d"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PITCH = 46, FINGER = 32, TIGHT = 13, SIX = 6; let w = 0, h = 0, tracks = [], fingers = [], id = 0, seen = false, begun = 0, x = -999, y = -999, shine = 0.5;

  const layout = () => {
    const n = Math.floor((w - 24) / PITCH), left = (w - n * PITCH + PITCH - FINGER) / 2; fingers = Array.from({ length: n }, (_, i) => left + i * PITCH); tracks = [];
    for (let g = 0; g * SIX + SIX <= n; g++) {
      const middle = left + (g * SIX + (SIX - 1) / 2) * PITCH + FINGER / 2, roomy = w > 900, rise = h * (roomy ? [0.34, 0.2, 0.46, 0.27, 0.38][g % 5] : 0.22), jog = [70, -56, 40, -84, 60][g % 5], top = h * (roomy ? [0.52, 0.49, 0.9, 0.58, 0.55][g % 5] : 0.4);
      for (let j = 0; j < SIX; j++) { // narrow from the fingers, run together, step aside at 45 degrees, end in a via
        const from = fingers[g * SIX + j] + FINGER / 2, k = j - (SIX - 1) / 2, to = middle + k * TIGHT, turn = rise - Math.sign(jog) * k * TIGHT * 0.414, foot = h - 74;
        const points = [[from, h - 40], [from, foot], [to, foot - Math.abs(to - from)], [to, h - turn], [to + jog, h - turn - Math.abs(jog)], [to + jog, h - top + (j % 2) * 16 + Math.abs(k) * 5]], parts = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
        tracks.push({ points, parts, total: parts.reduce((a, b) => a + b), from: (tracks.length * 0.618) % 1, speed: 90 + ((tracks.length * 37) % 70), live: j % 3 === g % 3 });
      }
    }
  };
  const run = (points) => { pen.beginPath(); points.forEach((p) => pen.lineTo(p[0], p[1])); pen.stroke(); }, ring = (p, r) => { pen.beginPath(); pen.arc(p[0], p[1], r, 0, 7); };
  const near = (t) => { let d = 1e9; for (let i = 1; i < t.points.length; i++) { const [a, b] = [t.points[i - 1], t.points[i]], dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(x - a[0] - dx * u, y - a[1] - dy * u)); } return Math.max(0, 1 - d / 110); };

  const real = (time) => {
    pen.fillStyle = "#064a2c"; pen.fillRect(0, 0, w, h); pen.lineJoin = pen.lineCap = "round";
    for (const t of tracks) { pen.strokeStyle = "#043b22"; pen.lineWidth = 8; run(t.points); } for (const t of tracks) { const k = near(t); pen.strokeStyle = `rgb(${14 + k * 26} ${108 + k * 70} ${64 + k * 40})`; pen.lineWidth = 4; run(t.points); }
    for (const t of tracks) { const end = t.points.at(-1); pen.fillStyle = "#d9ab55"; ring(end, 6); pen.fill(); pen.fillStyle = "#0a130e"; ring(end, 2.6); pen.fill(); }
    if (!calm) for (const t of tracks) { if (!t.live) continue; let d = (((time / 1000) * t.speed) / t.total + t.from) % 1 * t.total, i = 0; while (i < t.parts.length - 1 && d > t.parts[i]) d -= t.parts[i++]; const [a, b] = [t.points[i], t.points[i + 1]], u = d / t.parts[i], q = Math.max(0, u - 16 / t.parts[i]); pen.strokeStyle = "#ffe9a0"; pen.lineWidth = 3; run([[a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q], [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]]); }
    fingers.forEach((f, i) => { const bright = Math.max(0, 1 - Math.abs((f + 16) / w - shine) * 5); pen.fillStyle = `rgb(${206 + bright * 44} ${158 + bright * 62} ${74 + bright * 96})`; pen.beginPath(); pen.roundRect(f, h - 48 + (i % 7 === 3 ? 10 : 0), FINGER, 60, 4); pen.fill(); });
  };
  const drawing = () => {
    pen.fillStyle = "#fcfdfe"; pen.fillRect(0, 0, w, h); pen.lineWidth = 1; pen.strokeStyle = "rgb(72 100 140 / .16)"; pen.beginPath(); for (let a = 0.5; a < w; a += 32) { pen.moveTo(a, 0); pen.lineTo(a, h); } for (let b = 0.5; b < h; b += 32) { pen.moveTo(0, b); pen.lineTo(w, b); } pen.stroke();
    pen.strokeStyle = "#23418f"; pen.lineWidth = 1.3; for (const t of tracks) { run(t.points); ring(t.points.at(-1), 6); pen.stroke(); } for (const f of fingers) pen.strokeRect(f, h - 48, FINGER, 60);
  };
  const draw = (time) => {
    id = 0; const t = calm ? 1 : begun ? Math.min(1, (time - begun) / 1700) : 0, soft = t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2, lean = h * 0.4, cut = (w + lean) * (1 - soft);
    if (t < 1) { drawing(); pen.save(); pen.beginPath(); pen.moveTo(cut, 0); pen.lineTo(w + lean, 0); pen.lineTo(w + lean, h); pen.lineTo(cut - lean, h); pen.closePath(); pen.clip(); real(time); pen.restore(); if (soft) { pen.strokeStyle = "#1b4fd8"; pen.lineWidth = 3; run([[cut, 0], [cut - lean, h]]); } } else real(time);
    if (seen && !calm) id = requestAnimationFrame(draw);
  };
  const wake = () => { if (!id) id = requestAnimationFrame(draw); };
  new ResizeObserver(() => { const r = Math.min(devicePixelRatio, 1.5); w = node.clientWidth; h = node.clientHeight; canvas.width = w * r; canvas.height = h * r; pen.setTransform(r, 0, 0, r, 0, 0); layout(); wake(); }).observe(node);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(node);
  new IntersectionObserver(([e], me) => { if (!e.isIntersecting) return; begun = performance.now(); me.disconnect(); }, { rootMargin: "0px 0px -22% 0px" }).observe(node);
  // Gold catches the light where the pointer is.
  const light = (k) => { shine = k; gold.style.setProperty("--shine", `${100 - k * 100}%`); }; light(0.35);
  if (!calm && matchMedia("(hover: hover) and (pointer: fine)").matches) { node.addEventListener("pointermove", (e) => { const r = node.getBoundingClientRect(); x = e.clientX - r.left; y = e.clientY - r.top; light(x / r.width); }); node.addEventListener("pointerleave", () => { x = y = -999; }); }
}
