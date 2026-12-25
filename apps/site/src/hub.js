import "./style.css";
import "./hub.css";
import { ACCESS, CATEGORIES, categoryName, connectionName, find, inputsOf, reportUrl, setups, TRUST } from "../../studio/src/lib/hub.ts";

const $ = (s) => document.querySelector(s);
const files = import.meta.glob("../../../packages/hub/src/engimcp_hub/servers/*.json", { eager: true, import: "default" });
const ORDER = { official: 0, verified: 1, unverified: 2 }, engineering = new Set(CATEGORIES[0][1].map(([id]) => id).filter((id) => id !== "mathematics"));
const general = (s) => Number(!s.categories?.some((c) => engineering.has(c)));
const all = Object.values(files).sort((a, b) => ORDER[a.trust ?? "unverified"] - ORDER[b.trust ?? "unverified"] || general(a) - general(b) || a.name.localeCompare(b.name));

/** Builds elements from text only, so a listing can never add markup. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k.startsWith("on")) node.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null && v !== false) k in node && k !== "list" ? (node[k] = v) : node.setAttribute(k, v);
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
const out = (href, text) => el("a", { href, target: "_blank", rel: "noreferrer" }, text);
const badge = (s) => el("span", { className: `badge ${s.trust ?? "unverified"}` }, TRUST[s.trust ?? "unverified"].label);

// --- The list ---
for (const [group, list] of CATEGORIES) {
  const used = list.filter(([id]) => all.some((s) => s.categories?.includes(id)));
  $("#category").append(el("optgroup", { label: group }, used.map(([value, text]) => el("option", { value }, text))));
}
function draw() {
  const q = $("#q").value.trim(), category = $("#category").value, found = find(all, q, category);
  $("#count").textContent = q || category ? `${found.length} ${found.length === 1 ? "server" : "servers"} found` : `${all.length} servers`;
  $("#list").replaceChildren(...found.map((s, i) => el("li", { style: `--i: ${i}` }, el("a", { href: `#${s.id}` },
    el("span", { className: "top" }, el("strong", {}, s.name), badge(s)), el("span", {}, s.description),
    el("span", { className: "by" }, `${s.publisher.name}. ${(s.categories ?? []).map(categoryName).join(", ")}`)))));
  $("#none").hidden = found.length > 0;
}
$("#q").addEventListener("input", draw); $("#category").addEventListener("change", draw);
$("#search").addEventListener("submit", (e) => e.preventDefault());

// --- One server ---
const copy = (text, label) => {
  const pre = el("pre", { tabIndex: 0, ariaLabel: label }, text), button = el("button", { className: "button", type: "button" }, "Copy");
  button.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; } catch { getSelection().selectAllChildren(pre); button.textContent = "Press Ctrl+C"; }
    setTimeout(() => { button.textContent = "Copy"; }, 1800);
  });
  return el("div", { className: "command" }, pre, button);
};
function wizard(s) {
  const state = { way: 0, client: s.connect[0].type === "http" ? "claude" : "desktop", values: {} }, box = el("div", { ariaLive: "polite" }), form = el("div", { className: "choices" });
  const show = () => {
    const way = s.connect[state.way], setup = setups(connectionName(s), way, state.values).find(([id]) => id === state.client)[1];
    box.replaceChildren(...(setup.steps === null ? [el("p", { className: "note" }, setup.note)] : [
      el("ol", { className: "do" }, setup.steps.map((t) => el("li", {}, t))),
      setup.command && copy(setup.command, "Command or address"),
      setup.file && el("p", { className: "what" }, setup.file.path), setup.file && copy(setup.file.text, setup.file.path),
      setup.link && el("a", { className: "button", href: setup.link.url, ...(setup.link.url.startsWith("https") ? { target: "_blank", rel: "noreferrer" } : {}) }, setup.link.label),
      setup.note && el("p", {}, setup.note),
    ].filter(Boolean)));
  };
  const build = () => {
    const way = s.connect[state.way], names = setups("x", way), field = (id, label, control) => el("div", {}, el("label", { htmlFor: id }, label), control);
    form.replaceChildren(
      ...(s.connect.length > 1 ? [field("way", "Where it runs", el("select", { id: "way", onchange: (e) => { state.way = +e.target.value; build(); show(); } }, s.connect.map((w, i) => el("option", { value: i, selected: i === state.way }, w.type === "http" ? "On the publisher’s server" : "On your computer"))))] : []),
      field("client", "Your AI client", el("select", { id: "client", onchange: (e) => { state.client = e.target.value; show(); } }, names.map(([id, x]) => el("option", { value: id, selected: id === state.client }, x.client)))),
      ...inputsOf(way).map((i) => field(`in-${i.name}`, i.description, el("input", { id: `in-${i.name}`, type: "text", placeholder: i.example ?? "", autocomplete: "off", spellcheck: false, oninput: (e) => { state.values[i.name] = e.target.value; show(); } }))));
  };
  build(); show();
  return [form, box];
}
function details(s) {
  const trust = TRUST[s.trust ?? "unverified"], way = s.connect[0], row = (name, ...value) => [el("dt", {}, name), el("dd", {}, ...value)];
  return [
    el("p", {}, el("a", { href: "#", className: "back" }, "All servers")),
    el("h1", { tabIndex: -1 }, s.name), el("p", { className: "lead" }, s.description),
    s.status === "suspended" && el("p", { className: "note" }, `Withdrawn. ${s.status_reason}`),
    s.status === "unmaintained" && el("p", { className: "note" }, `Not maintained. ${s.status_reason}`),
    el("div", { className: "before" }, el("h2", {}, "Before you use it"), el("p", {}, badge(s), " ", trust.text),
      el("ul", {}, (s.access ?? []).map((a) => el("li", {}, ACCESS[a] ?? a)), (s.warnings ?? []).map((w) => el("li", { className: "warn" }, w)))),
    s.status !== "suspended" && el("div", { className: "connect" }, el("h2", {}, "Connect it"),
      ...(way.type === "manual" ? [el("ol", { className: "do" }, way.steps.map((t) => el("li", {}, t)))] : [...wizard(s), el("p", { className: "fine" }, "Copying does not install anything. Your AI client uses the server after you change its settings. To test a connection first, use EngiMCP Studio in the ", el("a", { href: "/#download" }, "desktop app"), ".")])),
    el("div", { className: "facts" },
      el("div", {}, el("h2", {}, "About"), el("dl", {},
        row("Publisher", s.publisher.url ? out(s.publisher.url, s.publisher.name) : s.publisher.name), row("Version", s.version + (s.released ? `, released ${s.released}` : "")), row("License", s.license),
        row("Runs", [...new Set(s.connect.map((w) => ({ stdio: "On your computer (stdio)", http: "Remote (Streamable HTTP)", manual: "Installed by hand" })[w.type]))].join(", ")),
        s.needs?.length ? row("Needs", s.needs.join(". ")) : [], row("Systems", s.systems?.length ? s.systems.map((x) => ({ windows: "Windows", macos: "macOS", linux: "Linux" })[x]).join(", ") : "Not stated"),
        s.repository ? row("Source", out(s.repository, s.repository.replace("https://", ""))) : [], s.documentation && s.documentation !== s.repository ? row("Instructions", out(s.documentation, s.documentation.replace("https://", ""))) : [],
        s.checked ? row("Listing checked", s.checked) : []), el("p", {}, out(reportUrl(s), "Report a problem with this server"))),
      el("div", {}, el("h2", {}, "Tools"), ...(s.tools?.length ? [el("p", {}, s.tools_from === "tested" ? "Read from the running server." : "From the publisher’s own documentation. EngiMCP has not run it."), el("ul", { className: "tools", tabIndex: 0, ariaLabel: "Tools" }, s.tools.map((t) => el("li", {}, t)))] : [el("p", {}, "Not listed here. The publisher’s instructions describe them.")]))),
  ].filter(Boolean);
}
const title = document.title;
let first = true;
function route() {
  const s = all.find((x) => x.id === decodeURIComponent(location.hash.slice(1)));
  $("#server").hidden = !s; $("#explore").hidden = Boolean(s);
  $("#server").replaceChildren(...(s ? details(s) : []));
  document.title = s ? `${s.name}, EngiMCP Hub` : title;
  if (s || !first) { scrollTo(0, 0); $(s ? "#server h1" : "#main").focus({ preventScroll: true }); }
  first = false;
}
addEventListener("hashchange", () => { if (!["#main", "#submit"].includes(location.hash)) route(); });
draw(); route();

// --- The model, and cards that lean towards the pointer ---
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
import("./hubscene.js").then(({ showHub }) => showHub($("#hub3d"), all.length, still)).catch(() => $("#hub3d").remove());
if (!still && matchMedia("(pointer: fine)").matches) {
  const card = (e) => (e.target instanceof Element ? e.target.closest(".servers a") : null);
  $("#list").addEventListener("pointermove", (e) => { const c = card(e); if (!c) return; const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; c.style.transform = `perspective(800px) rotateX(${(0.5 - y) * 9}deg) rotateY(${(x - 0.5) * 11}deg)`; c.style.setProperty("--x", `${x * 100}%`); c.style.setProperty("--y", `${y * 100}%`); });
  $("#list").addEventListener("pointerout", (e) => { const c = card(e); if (c && !c.contains(e.relatedTarget)) c.style.transform = ""; });
}
