// A piece of footage that plays while it can be seen, and that a slider can take over.
const quiet = matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData;

/**
 * figure: an element with a <video>.
 * start: the second to begin at. plays: whether it runs without being asked. tick(second, held): draws what lies on top.
 */
export function film(figure, src, { start = 0, plays = true, tick } = {}) {
  const video = figure.querySelector("video");
  let wanted = plays && !quiet, seen = false, loaded = false, goal = null, at = start, frame = 0, again = 0, idle = 0;

  const load = () => {
    if (loaded) return;
    loaded = true; video.muted = true; video.preload = "auto"; video.src = src;
    video.addEventListener("loadeddata", () => { if (start && goal === null) video.currentTime = start; figure.classList.add("ready"); wake(); }, { once: true });
  };
  const turn = () => {
    frame = 0;
    if (goal !== null) {
      const gap = goal - at; at = quiet || Math.abs(gap) < 0.02 ? goal : at + gap * 0.24;
      if (video.readyState && !video.seeking && Math.abs(video.currentTime - at) > 0.004) video.currentTime = at;
      tick?.(at, true);
      if (at !== goal || video.seeking || !video.readyState || Math.abs(video.currentTime - at) > 0.03) wake();
    } else { at = video.currentTime || start; tick?.(at, false); if (!video.paused) wake(); }
  };
  const wake = () => { if (seen && !frame) frame = requestAnimationFrame(turn); };
  const rest = () => {
    if (document.activeElement?.matches("input:focus-visible") || document.querySelector("input:active")) { idle = setTimeout(rest, 3000); return; } // still in use
    goal = null; wanted = true; settle();
  };
  const settle = () => {
    if (seen && wanted && goal === null) video.play().then(wake, (e) => {
      if (e.name === "NotAllowedError") addEventListener("pointerdown", settle, { once: true }); // the browser wants a press first
      else if (video.paused) { clearTimeout(again); again = setTimeout(settle, 500); }
    });
    else video.pause();
    wake();
  };
  new IntersectionObserver(([e]) => { if (e.isIntersecting) load(); }, { rootMargin: "90% 0px" }).observe(figure);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; settle(); }, { threshold: 0.15 }).observe(figure);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) settle(); });
  return {
    /** Hold the picture at one second. It goes on by itself when nobody has touched it for a while. */
    hold(second) { goal = second; wanted = false; load(); settle(); clearTimeout(idle); if (plays && !quiet) idle = setTimeout(rest, 6000); },
    speed(rate) { video.defaultPlaybackRate = video.playbackRate = rate; },
    get playing() { return wanted; },
  };
}
