import { cpSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { EXAMPLES } from "../src/lib/examples";

const token = () => readFileSync(join(process.env.ENGIMCP_HOME ?? "", "api_token"), "utf8").trim();

const fixtures = join(__dirname, "../../../tests/fixtures/firmware");
const api = "http://127.0.0.1:8799/api";

test.beforeAll(async ({ request }) => {
  const folder = join(process.env.ENGIMCP_HOME ?? "", "lamp");
  cpSync(join(fixtures, "uno"), folder, { recursive: true });
  const reply = await request.post(`${api}/firmware`, { headers: { Authorization: `Bearer ${token()}` }, data: { folder } });
  expect(reply.ok()).toBe(true);
});

test("the LED example, from form to history", async ({ page }) => {
  await page.goto("/tools/calculate_resistor_value");
  await page.getByLabel("Supply voltage").fill("12 V");
  await page.getByLabel("Led forward voltage").fill("2");
  await page.getByLabel("Led current").fill("20 mA");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  const sheet = page.getByRole("article", { name: "Result" });
  await expect(sheet.getByText("500 Ω", { exact: true })).toBeVisible();
  await expect(sheet.getByText("510 Ω", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Calculated", { exact: true })).toBeVisible();
  await page.goto("/executions");
  await page.getByRole("link", { name: "Calculate resistor value" }).first().click();
  await expect(page.getByText("500 Ω", { exact: true })).toBeVisible();
});

test("mistakes are explained next to the field", async ({ page }) => {
  await page.goto("/tools/calculate_resistor_value");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("Supply voltage is needed")).toBeVisible();
  await page.getByRole("button", { name: "Fill in an example" }).click();
  await page.getByLabel("Led current").fill("20 V");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.locator("#field-led_current-help")).toContainText("cannot convert");
});

test("a real ngspice transient is plotted", async ({ page }) => {
  await page.goto("/tools/simulate_circuit");
  await page.getByRole("button", { name: "Fill in an example" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByRole("img", { name: /v\(out\) from 0 to 5 ms/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Simulated", { exact: true })).toBeVisible();
});

test("every example gives a result with no failed check", async ({ page }) => {
  test.setTimeout(180_000);
  const skip = /openbench|generate_part/;
  for (const tool of Object.keys(EXAMPLES).filter((t) => !skip.test(t))) {
    await page.goto(`/tools/${tool}`);
    await page.getByRole("button", { name: "Fill in an example" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.getByRole("article", { name: "Result" }), tool).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Failed", { exact: true }), tool).toHaveCount(0);
  }
});

test("a 3D part waits for approval, then gives two files", async ({ page }) => {
  await page.goto("/tools/generate_part");
  await page.getByRole("button", { name: "Fill in an example" }).click();
  await page.getByRole("button", { name: "Request approval" }).click();
  await page.getByRole("button", { name: "Approve and run" }).click();
  await expect(page.getByRole("article", { name: "Result" })).toBeVisible({ timeout: 20_000 });
  for (const file of ["bracket.stl", "bracket.dxf"]) await expect(page.getByRole("link", { name: `Download ${file}` })).toBeVisible();
});

test("a generated part can be seen and turned", async ({ page }) => {
  await page.goto("/tools/generate_part");
  await page.getByRole("button", { name: "Fill in an example" }).click();
  await page.getByRole("button", { name: "Request approval" }).click();
  await page.getByRole("button", { name: "Approve and run" }).click();
  const view = page.getByRole("img", { name: "3D view of bracket.stl, 60 × 80 × 50 mm" }); // measured from the file
  await expect(view).toBeVisible({ timeout: 30_000 });
  const before = await view.screenshot();
  await page.getByRole("button", { name: "Drawing" }).click();
  await expect(page.getByRole("button", { name: "Drawing" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Turn right" }).click();
  expect((await view.screenshot()).equals(before)).toBe(false);
});

test("the dashboard shows its board, and the tools work without it", async ({ page, browser }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".bench-stage:is(.live, .picture)")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("link", { name: "Beam analysis" }).focus();
  await page.getByRole("link", { name: "Tools", exact: true }).click(); // leave, then come back to the same picture
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.locator(".bench-stage:is(.live, .picture)")).toBeVisible({ timeout: 60_000 });
  expect(errors).toEqual([]);

  const plain = await browser.newPage(); // a computer whose graphics cannot draw 3D
  await plain.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await plain.goto("/");
  await expect(plain.locator(".bench-stage.picture")).toBeVisible({ timeout: 30_000 });
  await plain.getByRole("link", { name: "Beam analysis" }).click();
  await expect(plain.getByRole("heading", { name: "Beam analysis" })).toBeVisible();
  await plain.close();
});

test("a firmware folder is added, read and removed", async ({ page }) => {
  await page.goto("/firmware");
  await page.getByLabel("Folder").fill("/nowhere");
  await page.getByRole("button", { name: "Add project" }).click();
  await expect(page.getByText("this folder has no platformio.ini file")).toBeVisible();
  const folder = join(process.env.ENGIMCP_HOME ?? "", "second");
  cpSync(join(fixtures, "broken"), folder, { recursive: true });
  await page.getByLabel("Folder").fill(folder);
  await page.getByRole("button", { name: "Add project" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "second" })).toBeVisible();
  await page.getByRole("button", { name: "Remove from EngiMCP" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Firmware" })).toBeVisible();
  await expect(page.getByText("second")).toHaveCount(0);
  expect(readFileSync(join(folder, "platformio.ini"), "utf8")).toContain("[env:uno]");
});

test("a firmware project is inspected, and its build waits for a person", async ({ page }) => {
  test.skip(!process.env.ENGIMCP_PLATFORMIO_PATH, "needs PlatformIO");
  test.setTimeout(700_000);
  await page.goto("/firmware/lamp");
  await expect(page.getByText("atmelavr@5.1.0").first()).toBeVisible();
  await page.getByRole("link", { name: "src/main.cpp" }).click();
  await expect(page.getByLabel("src/main.cpp", { exact: true })).toContainText("digitalWrite");
  await page.getByRole("button", { name: "Build uno" }).click();
  await expect(page.getByText(/It uploads nothing to a board/)).toBeVisible();
  if (process.env.ENGIMCP_BUILD_FIRMWARE !== "1") return page.getByRole("button", { name: "Reject" }).click();
  await page.getByRole("button", { name: "Approve and run" }).click();
  await expect(page.getByRole("link", { name: "Download lamp-uno.hex" })).toBeVisible({ timeout: 600_000 });
});

test("a server is found, set up for a client and kept", async ({ page }) => {
  await page.goto("/hub");
  await page.getByLabel("Search").fill("cad fem");
  await page.getByRole("search").getByRole("button", { name: "Search" }).click();
  await page.getByRole("link", { name: /FreeCAD/ }).click();
  await expect(page.getByText("Nobody at EngiMCP has reviewed its code", { exact: false })).toBeVisible();
  await expect(page.getByLabel("claude_desktop_config.json")).toContainText("freecad-mcp==0.1.35");
  await page.getByLabel("Your AI client").selectOption("Claude Code");
  await expect(page.getByLabel("Command or address")).toContainText("claude mcp add --scope user --transport stdio freecad -- uvx freecad-mcp==0.1.35");
  await page.goto("/hub/filesystem");
  await page.getByRole("button", { name: "Keep in My connections" }).click();
  await expect(page.getByText("folder is needed", { exact: false })).toBeVisible();
  await page.getByLabel("The folder that it may use").fill("/data/my files");
  await page.getByRole("button", { name: "Keep in My connections" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "My connections" })).toBeVisible();
  await expect(page.getByText("npx -y @modelcontextprotocol/server-filesystem@2.5.0 '/data/my files'")).toBeVisible();
  await expect(page.getByRole("button", { name: "Test connection" })).toBeDisabled();
  await page.getByRole("button", { name: "Turn off filesystem" }).click();
  await expect(page.getByText("Turned off")).toBeVisible();
  await page.getByRole("button", { name: "Remove filesystem" }).click();
  await expect(page.getByText("Nothing yet.")).toBeVisible();
});

test("a real MCP server is tested, with a key that is not stored", async ({ page, request }) => {
  const auth = { Authorization: `Bearer ${token()}` };
  const listing = { schema_version: 1, id: "own", name: "Own server", description: "This one", publisher: { name: "Me" }, license: "MIT", version: "1.0.0",
    connect: [{ type: "http", url: "http://127.0.0.1:8799/mcp", sign_in: "token", token: { name: "TOKEN", description: "The key", secret: true } }] };
  expect((await request.post(`${api}/hub/connections`, { headers: auth, data: { listing, name: "own" } })).ok()).toBe(true);
  await page.goto("/hub/connections");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText(/it wants you to sign in/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("TOKEN").fill(token());
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText(/It answered with \d+ tools/)).toBeVisible({ timeout: 20_000 });
  expect(await (await request.get(`${api}/hub/connections`, { headers: auth })).text()).not.toContain(token());
});

test("a listing is checked before it can be sent", async ({ page }) => {
  await page.goto("/hub/submit");
  await page.getByRole("button", { name: "Check it" }).click();
  await expect(page.getByRole("link", { name: "Open the GitHub form" })).toHaveAttribute("href", /github\.com\/oluyemi30\/engimcp\/issues\/new\?template=mcp_server/);
  await page.getByLabel("Your listing").fill('{"schema_version": 1}');
  await expect(page.getByRole("link", { name: "Open the GitHub form" })).toHaveCount(0);
  await page.getByRole("button", { name: "Check it" }).click();
  await expect(page.getByText("publisher: Field required")).toBeVisible();
});

test("a workflow runs every step and gives a printable report", async ({ page }) => {
  await page.goto("/workflows/concrete-beam");
  await page.getByRole("button", { name: "Run every step" }).click();
  await expect(page.getByText("Span is needed")).toBeVisible();
  await page.getByRole("button", { name: "Fill in an example" }).click();
  await page.getByRole("button", { name: "Run every step" }).click();
  await expect(page.getByText("Bending strength is enough")).toBeVisible();
  await expect(page.getByRole("article", { name: "Result" })).toHaveCount(4);
  await expect(page.getByRole("img", { name: /Bending moment from 0 to 6 m/ })).toBeVisible();
  const report = await page.pdf({ path: join(process.env.ENGIMCP_HOME ?? "", "report.pdf"), preferCSSPageSize: true, format: "A4" });
  expect(report.subarray(0, 4).toString()).toBe("%PDF");
  await page.goto("/workflows");
  await expect(page.getByRole("link", { name: "Reinforced concrete beam", exact: true }).last()).toHaveAttribute("href", /runs/);
});

test("a workflow with a wrong input says where it stopped", async ({ page }) => {
  await page.goto("/workflows/concrete-beam");
  await page.getByRole("button", { name: "Fill in an example" }).click();
  await page.getByLabel("Effective depth").fill("600 mm");
  await page.getByRole("button", { name: "Run every step" }).click();
  await expect(page.getByText("The effective depth must be smaller than the full depth", { exact: false })).toBeVisible();
});

test("the menu works on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.locator("summary", { hasText: "Menu" }).click();
  await page.getByRole("link", { name: "Workflows", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Workflows" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Firmware", exact: true })).toBeHidden();
});

test("a beam is drawn with its forces", async ({ page }) => {
  await page.goto("/tools/analyze_beam");
  await page.getByRole("button", { name: "Fill in an example" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByRole("img", { name: /Bending moment from 0 to 6 m/ })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Force" })).toBeVisible();
});

test("turning a module off removes its tools", async ({ page }) => {
  await page.goto("/modules");
  await page.getByRole("button", { name: "Turn off Mathematics" }).click();
  await expect(page.getByRole("button", { name: "Turn on Mathematics" })).toBeVisible();
  expect((await page.goto("/tools/calculate_matrix"))?.status()).toBe(404);
  await page.goto("/modules");
  await page.getByRole("button", { name: "Turn on Mathematics" }).click();
  await expect(page.getByRole("button", { name: "Turn off Mathematics" })).toBeVisible();
});

test("a project keeps its own history", async ({ page }) => {
  await page.goto("/projects");
  await page.getByLabel("Name").fill("Bench lamp");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Bench lamp" })).toBeVisible();
  await expect(page.getByText("Nothing has run in this project")).toBeVisible();
  await page.goto("/projects");
  await page.getByLabel("Name").fill("Bench lamp");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByText("a project with this name exists")).toBeVisible();
});

test("KiCad export waits for approval, then gives a file", async ({ page, request }) => {
  test.skip(!process.env.ENGIMCP_OPENBENCH_PATH, "needs a built OpenBench checkout");
  test.setTimeout(60_000);
  await page.goto("/tools/generate_openbench_schematic");
  await page.getByRole("button", { name: "Fill in an example" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("Generated", { exact: true })).toBeVisible({ timeout: 20_000 });
  const api = "http://127.0.0.1:8799/api", headers = { Authorization: `Bearer ${token()}` };
  const [latest] = await (await request.get(`${api}/executions?limit=1`, { headers })).json();
  const made = await (await request.get(`${api}/executions/${latest.id}`, { headers })).json();
  await page.goto("/tools/generate_kicad_schematic");
  await page.getByLabel("Schematic").fill(JSON.stringify(made.result.result.schematic));
  await page.getByRole("button", { name: "Request approval" }).click();
  await expect(page.getByRole("heading", { name: "Approve this call?" })).toBeVisible();
  await page.getByRole("button", { name: "Approve and run" }).click();
  await expect(page.getByText("Done", { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Open project" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /Download schematic.kicad_sch/ }).click()]);
  expect(readFileSync(await download.path(), "utf8")).toContain("(kicad_sch");
});

test("the token never reaches the browser, and other host names are refused", async ({ page, request }) => {
  const seen: string[] = [];
  page.on("response", async (r) => seen.push(await r.text().catch(() => "")));
  await page.goto("/connect");
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(seen.length).toBeGreaterThan(2);
  expect(seen.join("")).not.toContain(token());
  expect((await request.get("/", { headers: { Host: "evil.example" } })).status()).toBe(421);
});

for (const path of ["/", "/tools", "/tools/calculate_resistor_value", "/workflows", "/workflows/motor-shaft", "/projects", "/firmware", "/firmware/lamp", "/hub", "/hub?q=pcb", "/hub/platformio-community", "/hub/context7", "/hub/connections", "/hub/submit", "/modules", "/executions", "/connect"]) {
  for (const width of [390, 1280]) {
    test(`${path} is accessible and fits at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
}
