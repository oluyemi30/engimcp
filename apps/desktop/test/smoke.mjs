// Opens the packaged app, runs a real calculation in it, and talks to its MCP server.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const dist = resolve(import.meta.dirname, "../dist"), home = mkdtempSync(join(tmpdir(), "engimcp-desktop-"));
const folder = readdirSync(dist).find((n) => /^(win|mac|linux)(-.*)?-?(unpacked)?$/.test(n) && !n.includes("."));
const base = join(dist, folder);
const [exe, resources] = {
  win32: [join(base, "EngiMCP.exe"), join(base, "resources")],
  darwin: [join(base, "EngiMCP.app/Contents/MacOS/EngiMCP"), join(base, "EngiMCP.app/Contents/Resources")],
  linux: [join(base, "engimcp-desktop"), join(base, "resources")],
}[process.platform];
const python = process.platform === "win32" ? join(resources, "engine/python.exe") : join(resources, "engine/bin/python3.13");
const env = { ...process.env, ENGIMCP_HOME: home };

// Everything must come from the app itself. This computer also has the source, which would hide a mistake.
const outside = execFileSync(python, ["-I", "-c", `
import json, pathlib, sys
from importlib.metadata import distributions
from importlib.util import find_spec
root = pathlib.Path(sys.prefix).resolve()
names = {f.parts[0] for d in distributions() if d.metadata["Name"].startswith("engimcp") for f in d.files or [] if f.parts[0].startswith("engimcp") and "." not in f.parts[0]}
places = {n: pathlib.Path(find_spec(n).origin).resolve() for n in names}
assert len(names) > 12, names
print(json.dumps([str(p) for p in places.values() if root not in p.parents]))
`], { encoding: "utf8" }).trim();
if (outside !== "[]") throw new Error(`the app uses files outside itself: ${outside}`);

const started = Date.now();
const app = spawn(exe, ["--remote-debugging-port=9333", ...(process.platform === "linux" ? ["--no-sandbox"] : [])], { env, stdio: "inherit" });
let browser;
try {
  for (let i = 0; !browser; i++) {
    await new Promise((r) => setTimeout(r, 500));
    browser = await chromium.connectOverCDP("http://127.0.0.1:9333").catch((error) => { if (i > 120) throw error; });
  }
  const page = browser.contexts()[0].pages()[0];
  await page.getByRole("heading", { name: "What are you working out?" }).waitFor({ timeout: 150_000 });
  console.log(`Studio opened after ${((Date.now() - started) / 1000).toFixed(1)} s`);
  const stage = page.locator(".bench-stage:is(.live, .picture)");
  await stage.waitFor({ timeout: 90_000 });
  const picture = await page.evaluate(async () => (await fetch("/bench.webp")).status);
  if (picture !== 200) throw new Error(`the picture for computers without 3D is missing (${picture})`);
  console.log(`Dashboard picture: ${(await stage.getAttribute("class")).includes("live") ? "3D" : "still"}`);
  await page.screenshot({ path: join(dist, "dashboard.png") });
  for (const [name, answer] of [["Beam analysis", /Reactions/], ["Symbolic algebra and calculus", /2\*cos\(x\)/]]) {
    await page.getByRole("link", { name: "Dashboard" }).click();
    await page.getByRole("link", { name, exact: true }).click();
    await page.getByRole("button", { name: "Fill in an example" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    const sheet = page.getByRole("article", { name: "Result" });
    await sheet.getByText(answer).first().waitFor({ timeout: 60_000 });
    if (await sheet.getByText("Failed", { exact: true }).count()) throw new Error(`${name}: a check failed`);
    console.log(`${name}: ok`);
  }
  await page.getByRole("link", { name: "MCP Hub", exact: true }).click();
  await page.getByRole("link", { name: /KiCad MCP Pro/ }).waitFor();
  await page.getByRole("link", { name: "Workflows", exact: true }).click();
  await page.getByRole("link", { name: /Reinforced concrete beam/ }).first().click();
  await page.getByRole("button", { name: "Fill in an example" }).click();
  await page.getByRole("button", { name: "Run every step" }).click();
  await page.getByText("Bending strength is enough").waitFor({ timeout: 60_000 });
  console.log("Hub and workflow: ok");
  await page.getByRole("link", { name: "CAD files", exact: true }).click();
  await page.getByRole("button", { name: "Bearing bracket (STEP)" }).click();
  await page.getByText("2.085 kg").waitFor({ timeout: 90_000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(dist, "cad.png") });
  console.log("STEP file: ok");
  await page.getByRole("link", { name: "Robot Lab", exact: true }).click();
  await page.locator("[data-state=ready]").waitFor({ timeout: 90_000 });
  await page.getByRole("button", { name: "Stack it on the blue one" }).click();
  await page.getByText("The orange block is on the blue one.").waitFor({ timeout: 180_000 });
  await page.screenshot({ path: join(dist, "robot.png") });
  console.log("Robot Lab: ok");
  await page.getByRole("link", { name: "Design a part", exact: true }).click();
  await page.getByText("60 × 60 × 6 mm").waitFor({ timeout: 90_000 });
  await page.screenshot({ path: join(dist, "design.png") });
  console.log("Design a part: ok");
  await page.getByRole("link", { name: "Connect AI" }).click();
  await page.getByText("engimcp_cli.main").first().waitFor();
  await page.screenshot({ path: join(dist, "smoke.png") });
} catch (error) {
  if (existsSync(join(home, "desktop.log"))) console.log(readFileSync(join(home, "desktop.log"), "utf8").slice(-4000));
  throw error;
} finally {
  // Closing the window must also stop the engine and Studio.
  await browser?.contexts()[0].pages()[0]?.close().catch(() => {});
  await new Promise((done) => { app.once("exit", done); setTimeout(() => { app.kill(); done(); }, 15_000).unref(); });
}

if (app.exitCode !== 0) throw new Error(`the app did not close by itself (${app.exitCode ?? app.signalCode})`);
const port = existsSync(join(home, "server.json")) ? JSON.parse(readFileSync(join(home, "server.json"), "utf8")).port : 0;
const alive = () => fetch(`http://127.0.0.1:${port}/health`).then(() => true, () => false);
for (let i = 0; port && i < 20 && await alive(); i++) await new Promise((r) => setTimeout(r, 500));
if (port && await alive()) throw new Error("the engine is still running");

// The command that the Connect page gives to AI clients.
const mcp = spawn(python, ["-I", "-m", "engimcp_cli.main", "mcp"], { env, stdio: ["pipe", "pipe", "inherit"] });
const send = (message) => mcp.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
const tools = await new Promise((done, fail) => {
  setTimeout(() => fail(new Error("the MCP server did not answer")), 60_000).unref();
  let text = "";
  mcp.stdout.on("data", (chunk) => {
    text += chunk;
    const lines = text.split("\n");
    text = lines.pop();
    for (const line of lines.filter(Boolean).map((l) => JSON.parse(l))) {
      if (line.id === 1) { send({ method: "notifications/initialized" }); send({ id: 2, method: "tools/list" }); }
      if (line.id === 2) done(line.result.tools.length);
    }
  });
  send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } } });
});
mcp.kill();
if (tools < 40) throw new Error(`only ${tools} tools`);
console.log(`MCP server: ${tools} tools`);
process.exit(0);
