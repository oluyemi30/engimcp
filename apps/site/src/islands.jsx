// The interactive pieces. The page is complete without them: each one replaces plain HTML once it has loaded.
import { createRoot } from "react-dom/client";
import { useSyncExternalStore } from "react";
import ClickSpark from "./react-bits/ClickSpark.jsx";
import Counter from "./react-bits/Counter.jsx";
import DotGrid from "./react-bits/DotGrid.jsx";
import FluxLines from "./react-bits/FluxLines.jsx";
import Magnet from "./react-bits/Magnet.jsx";
import StatusMark from "./react-bits/StatusMark.jsx";
import WakeSlider from "./react-bits/WakeSlider.jsx";
import { get, parts, set, solve, subscribe } from "./calc.js";

const useStore = () => useSyncExternalStore(subscribe, get);
const mount = (selector, node) => document.querySelectorAll(selector).forEach((el) => createRoot(el).render(node(el)));
const size = (el) => parseFloat(getComputedStyle(el).fontSize);

function Slider({ name, label, unit, min, max }) {
  const value = useStore()[name];
  return <WakeSlider value={value} onChange={(v) => set({ [name]: v })} min={min} max={max} bars={max - min + 1} height={52} restHeight={14} gap={4}
    fillColor="#ff9a4d" crestColor="#ffe0c7" trackColor="rgb(219 230 255 / .24)" ariaLabel={label} formatValue={(v) => `${v} ${unit}`} />;
}
function Resistance({ fontSize, value }) {
  const { volts, current } = useStore(), p = parts(value ?? solve(volts, current).r);
  return <Counter value={p.number} decimals={p.decimals} suffix={` ${p.unit}`} fontSize={fontSize} fontWeight={750} duration={0.5} bounce={0.1} stagger={0.03} motionBlur={false} />;
}
function Worked({ fontSize }) { return <Resistance fontSize={fontSize} value={useStore().run >= 3 ? 500 : 0} />; }
function Tool({ label }) {
  const { run } = useStore();
  return <StatusMark status={run >= 2 ? "done" : run === 1 ? "running" : "pending"} label={label} strike={false} size={24} fontSize={18} doneColor="#1238c8" />;
}
function Check({ label, at }) {
  const { run } = useStore();
  return <StatusMark status={run >= 4 ? "done" : run === 3 ? "running" : "pending"} label={label} strike={false} size={22} fontSize={17} doneColor="#0b7a4b" drawDuration={200 + at * 120} />;
}

const roomy = matchMedia("(min-width: 48rem)").matches;
mount("[data-slider]", (el) => <Slider name={el.dataset.slider} label={el.dataset.label} unit={el.dataset.unit} min={+el.dataset.min} max={+el.dataset.max} />);
mount("#answer", (el) => <Resistance fontSize={size(el)} />);
mount("#worked", (el) => <Worked fontSize={size(el)} />);
mount("[data-tool]", (el) => <Tool label={el.textContent} />);
mount("[data-check]", (el) => <Check label={el.textContent} at={+el.dataset.check} />);
mount("[data-breadboard]", () => <DotGrid dotSize={5} gap={roomy ? 21 : 19} baseColor="#e27f39" activeColor="#0a1647" proximity={150} glow={0} swell={0.9} shockStrength={4} dpr={1.25} />);
mount("[data-field]", () => <FluxLines colors={["#2f5bff", "#ff9a4d", "#8fbcff"]} speed={0.35} scale={1.5} glow={1.2} flowDirection="right" opacity={0.85} dpr={1} />);

// The main buttons lean towards a nearby pointer. Touch screens keep the plain links.
if (matchMedia("(hover: hover) and (pointer: fine)").matches)
  mount("[data-magnet]", (el) => { const html = el.innerHTML; return <Magnet padding={50} magnetStrength={5} maxOffset={8}><span dangerouslySetInnerHTML={{ __html: html }} /></Magnet>; });

// Solder sparks where a control is pressed
let sparks = null;
const layer = document.body.appendChild(Object.assign(document.createElement("div"), { className: "sparks", ariaHidden: "true" }));
createRoot(layer).render(<ClickSpark ref={(r) => { sparks = r; }} shape="streak" sparkColor={["#ff9a4d", "#ffe0c7", "#ffffff"]} sparkCount={9} sparkRadius={38} sparkSize={11} gravity={0.5} duration={520} />);
addEventListener("pointerdown", (e) => { if (e.button === 0 && e.target.closest?.(".button, [role=tab]")) sparks?.spark(e.clientX, e.clientY); }, { passive: true });
