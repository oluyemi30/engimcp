"use strict";
// Starts the EngiMCP engine and Studio on this computer, and shows Studio in a window.
const { app, BrowserWindow, Menu, dialog, shell, utilityProcess } = require("electron");
const { spawn } = require("node:child_process");
const { existsSync, mkdirSync, createWriteStream, readFileSync, writeFileSync } = require("node:fs");
const { createServer } = require("node:net");
const { homedir } = require("node:os");
const { delimiter, join } = require("node:path");

const WEBSITE = "https://www.engimcp.space";
const windows = process.platform === "win32";
const resources = app.isPackaged ? process.resourcesPath : join(__dirname, "../out");
const python = windows ? join(resources, "engine", "python.exe") : join(resources, "engine", "bin", "python3.13");
const home = process.env.ENGIMCP_HOME || join(homedir(), ".engimcp");
// An app started from the desktop does not get the PATH of a terminal, so ngspice would be missed.
const EXTRA_PATHS = windows ? ["C:\\Spice64\\bin", "C:\\Program Files\\Spice64\\bin"] : ["/opt/homebrew/bin", "/usr/local/bin"];

let window = null, engine = null, studio = null, address = "", quitting = false, log = null;

const freePort = (wish = 0) => new Promise((resolve, reject) => {
  const server = createServer().once("error", (error) => (wish ? resolve(freePort()) : reject(error)));
  server.listen(wish, "127.0.0.1", () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

async function answers(url, check = () => true) {
  try {
    const reply = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return check(await reply.text(), reply);
  } catch { return false; }
}

async function until(test, seconds, alive) {
  for (let i = 0; i < seconds * 4; i++) {
    if (await test()) return;
    if (!alive()) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`EngiMCP did not start. The log is in ${join(home, "desktop.log")}`);
}

/** Use the server that is already running, for example one started in a terminal. */
async function running() {
  try {
    const state = JSON.parse(readFileSync(join(home, "server.json"), "utf8"));
    if (!state.tls && await answers(`http://127.0.0.1:${state.port}/health`)) return state.port;
  } catch { /* not running */ }
  return 0;
}

async function start() {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  log = createWriteStream(join(home, "desktop.log"));
  let port = await running();
  if (!port) {
    port = await freePort();
    const key = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
    const env = { ...process.env, [key]: [process.env[key], ...EXTRA_PATHS].filter(Boolean).join(delimiter), PYTHONUNBUFFERED: "1" };
    engine = spawn(python, ["-I", "-m", "engimcp_cli.main", "start", "--port", String(port)], { env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    engine.stdout.pipe(log, { end: false }); engine.stderr.pipe(log, { end: false });
    engine.on("error", (error) => log.write(`${error}\n`));
    engine.on("exit", () => { engine = null; stopped("The engineering engine"); });
    await until(() => answers(`http://127.0.0.1:${port}/health`, (_, r) => r.ok), 90, () => engine);
  }
  // Studio keeps drafts in its window's storage, which belongs to one address, so the same port is used again when it is free.
  const last = join(home, "studio-port"); let wish = 0; try { wish = Number(readFileSync(last, "utf8")); } catch { /* the first start */ }
  const view = await freePort(Number.isInteger(wish) && wish > 1023 && wish < 65536 ? wish : 0);
  try { writeFileSync(last, String(view)); } catch { /* only the drafts depend on it */ }
  studio = utilityProcess.fork(join(resources, "studio", "server.js"), [], {
    cwd: join(resources, "studio"), stdio: "pipe", serviceName: "EngiMCP Studio",
    env: {
      ...process.env, NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: String(view), ENGIMCP_HOME: home, ENGIMCP_API_URL: `http://127.0.0.1:${port}`,
      ENGIMCP_CLIENT_CONFIG: JSON.stringify({ command: python, args: ["-I", "-m", "engimcp_cli.main", "mcp"] }),
    },
  });
  studio.stdout.pipe(log, { end: false }); studio.stderr.pipe(log, { end: false });
  studio.on("exit", () => { studio = null; stopped("Studio"); });
  address = `http://127.0.0.1:${view}`;
  await until(() => answers(address, (_, r) => r.ok), 60, () => studio);
}

function stopped(name) {
  if (quitting || !address || !window) return;
  quitting = true;
  dialog.showErrorBox("EngiMCP has to close", `${name} stopped. Open EngiMCP again. The log is in ${join(home, "desktop.log")}`);
  app.quit();
}

const outside = (url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); };
const inside = (url) => Boolean(address) && URL.canParse(url) && new URL(url).origin === address;

function open() {
  window = new BrowserWindow({
    width: 1360, height: 880, minWidth: 420, minHeight: 560, backgroundColor: "#eef1f3", title: "EngiMCP",
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    ...(process.platform === "linux" ? { icon: join(__dirname, "icon.png") } : {}),
  });
  window.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: "deny" }; });
  window.webContents.on("will-navigate", (event, url) => { if (!inside(url)) { event.preventDefault(); outside(url); } });
  window.webContents.session.setPermissionRequestHandler((contents, permission, reply) =>
    reply(permission === "clipboard-sanitized-write" && inside(contents.getURL())));
  window.on("closed", () => { window = null; });
  return address ? window.loadURL(address) : window.loadFile(join(__dirname, "loading.html"));
}

const mac = process.platform === "darwin";
Menu.setApplicationMenu(Menu.buildFromTemplate([
  ...(mac ? [{ role: "appMenu" }] : [{ label: "File", submenu: [{ role: "quit" }] }]),
  { role: "editMenu" },
  { label: "View", submenu: [{ role: "reload" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "togglefullscreen" }] },
  { role: "windowMenu" },
  { role: "help", submenu: [
    { label: "EngiMCP website", click: () => outside(WEBSITE) },
    { label: "Report a problem", click: () => outside("https://github.com/oluyemi30/engimcp/issues") },
    { label: "Open data folder", click: () => shell.openPath(home) },
  ] },
]));

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => { quitting = true; });
  app.on("will-quit", () => { studio?.kill(); engine?.kill(); });
  app.whenReady().then(async () => {
    await open();
    if (!existsSync(python)) throw new Error("Some files are missing. Install EngiMCP again.");
    await start();
    await window?.loadURL(address);
  }).catch((error) => {
    if (quitting) return;
    quitting = true;
    dialog.showErrorBox("EngiMCP could not start", String(error?.message ?? error));
    app.quit();
  });
}
