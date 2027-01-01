import { cpSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { EXAMPLES } from "../src/lib/examples";
import { CIRCUITS } from "../src/lib/circuit";
import { FIELDS } from "../src/lib/fields";
import { gears, reach, SIMS, springNumbers } from "../src/lib/lab";
import { LESSONS } from "../src/lib/lessons";
import { PLANS, toArguments as planArguments } from "../src/lib/plan";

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
  const skip = /openbench|generate_part|generate_floor_plan/;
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

for (const path of ["/", "/tools", "/tools/calculate_resistor_value", "/workflows", "/workflows/motor-shaft", "/projects", "/firmware", "/firmware/lamp", "/hub", "/hub?q=pcb", "/hub/platformio-community", "/hub/context7", "/hub/connections", "/hub/submit", "/modules", "/executions", "/connect", "/logic", "/beam", "/learn", "/learn/vibration", "/learn/logic", "/fields/civil", "/fields/student", "/accuracy", "/ask", "/ask?q=beam+6+m+with+10+kN", "/ask?q=how+does+a+transistor+work", "/formulas", "/learn/worksheet", "/learn/transistor", "/tools/calculate_solar_system", "/circuit", "/plan", "/cad", "/lab", "/lab/gears", "/lab/arm", "/lab/pid", "/lab/spring", "/lab/throw", "/robot", "/learn/torque", "/design", "/learn/hollow", "/learn/lens"]) {
  for (const width of [390, 1280]) {
    test(`${path} is accessible and fits at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
}

const digits = (text: string | null) => Number(text?.match(/-?[\d.]+(e[+-]?\d+)?/)?.[0]);

test("a half adder is switched, rewired and simplified", async ({ page }) => {
  await page.goto("/logic");
  const table = page.getByRole("region", { name: "Truth table" });
  await expect(table.locator("[aria-current]")).toHaveText("0000");
  await page.getByRole("button", { name: "Switch A, off" }).click();
  await expect(page.getByRole("button", { name: "Light SUM, on" })).toBeVisible();
  await page.getByRole("button", { name: "Switch B, off" }).press("Enter");
  await expect(table.locator("[aria-current]")).toHaveText("1101");
  await page.getByRole("button", { name: "Simplify" }).click();
  await expect(page.getByText("A·B' + A'·B", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("A ⊕ B", { exact: true })).toBeVisible();

  // Build a NOT gate from nothing, with the keyboard for one wire and a drag for the other.
  await page.getByRole("button", { name: "Clear the board" }).click();
  for (const part of ["Add a switch", "Add a NOT gate", "Add a light"]) await page.getByRole("button", { name: part, exact: true }).click();
  await page.getByRole("button", { name: "Output of A" }).press("Enter");
  await page.getByRole("button", { name: "Input of G1, free" }).press("Enter");
  const from = (await page.getByRole("button", { name: "Output of G1" }).boundingBox())!, to = (await page.getByRole("button", { name: "Input of L1, free" }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Light L1, on" })).toBeVisible();
  const gate = page.getByRole("button", { name: "NOT gate G1, on" }), before = (await gate.boundingBox())!;
  await page.mouse.move(before.x + 20, before.y + 20);
  await page.mouse.down();
  await page.mouse.move(before.x + 80, before.y + 70, { steps: 5 });
  await page.mouse.up();
  expect((await gate.boundingBox())!.x).toBeGreaterThan(before.x + 30);
  await page.getByRole("link", { name: "Dashboard" }).click(); // the board is still there on return
  await page.getByRole("link", { name: "Logic gates", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Light L1, on" })).toBeVisible();
  await page.getByRole("button", { name: "Input of L1, connected to G1" }).press("Enter");
  await expect(page.getByText("Connect a light to see the table", { exact: false })).toBeVisible();
});

test("the board and the tool give the same truth table", async ({ page, request }) => {
  await page.goto("/logic");
  for (const name of ["One gate", "Half adder", "Full adder", "Selector"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.getByRole("button", { name: "Simplify" }).click();
    await expect(page.getByText("Checked against every row", { exact: false })).toBeVisible();
    const headers = { Authorization: `Bearer ${token()}` };
    const [latest] = await (await request.get(`${api}/executions?limit=1`, { headers })).json();
    const { result } = (await (await request.get(`${api}/executions/${latest.id}`, { headers })).json()).result;
    const names = result.outputs.map((o: { name: string }) => o.name), rows = await page.getByRole("region", { name: "Truth table" }).locator("tbody tr").allTextContents();
    expect(await page.getByRole("region", { name: "Truth table" }).locator("th").allTextContents()).toEqual([...result.inputs, ...names]);
    expect(rows).toEqual(result.truth_table.map((r: { inputs: number[]; outputs: number[] }) => [...r.inputs, ...r.outputs].join("")));
  }
});

test("a beam is drawn, dragged and solved", async ({ page }) => {
  await page.goto("/beam");
  await page.getByRole("button", { name: "Solve the beam" }).click();
  await expect(page.getByRole("img", { name: /Bending moment from 0 to 6 m/ })).toBeVisible();
  // 10 kN at 2 m and 4 kN/m from 3 to 6 m: 9.6667 kN and 12.333 kN by hand.
  await expect(page.getByRole("group", { name: "Beam drawing" }).getByText("9.6667 kN")).toBeVisible();
  await expect(page.getByRole("group", { name: "Beam drawing" }).getByText("12.333 kN")).toBeVisible();
  const load = page.getByRole("button", { name: "Point load at 2 m, 10 kN" }), box = (await load.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect(load).toHaveCount(0);
  await expect(page.getByText("The beam changed.", { exact: false })).toBeVisible();
  await page.getByLabel("Position in metres").fill("3");
  await page.getByLabel("Size in kN").fill("-5");
  await expect(page.getByRole("button", { name: "Point load at 3 m, -5 kN" })).toBeVisible();
  await page.getByLabel("Length in metres").fill("12");
  await page.getByLabel("Length in metres").press("Enter");
  await expect(page.getByRole("button", { name: "Point load at 6 m, -5 kN" })).toBeVisible();
  await page.getByRole("button", { name: "Roller support at 12 m" }).press("Delete");
  await page.getByRole("button", { name: "Solve the beam" }).click();
  await expect(page.getByText("The beam can rotate freely", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Add fixed support" }).click();
  await page.getByRole("button", { name: "Solve the beam" }).click();
  await page.getByRole("button", { name: "Show the working" }).click();
  await expect(page.getByText("There are more supports than", { exact: false })).toBeVisible();
});

test("every lesson gives the same numbers as its tool", async ({ page, request }) => {
  test.setTimeout(120_000);
  const headers = { Authorization: `Bearer ${token()}` };
  for (const lesson of LESSONS.filter((l) => l.tool)) {
    await page.goto(`/learn/${lesson.id}`);
    await page.getByRole("button", { name: "Work it out" }).click();
    await expect(page.getByRole("article", { name: "Result" }), lesson.id).toBeVisible();
    for (const at of ["min", "max", "start"] as const) {
      const values = Object.fromEntries(lesson.sliders.map((s) => [s.key, s[at]]));
      const out = await (await request.post(`${api}/tools/${lesson.tool}/execute`, { headers, data: { arguments: lesson.args!(values) } })).json();
      expect(out.status, `${lesson.id} ${JSON.stringify(out.error)}`).toBe("success");
      for (const o of lesson.outputs.filter((x) => x.field)) {
        const tool = o.field!.split(".").reduce((v, k) => v[k], out.result);
        expect(Math.abs(o.of(values) - tool), `${lesson.id} ${o.label} at ${at}`).toBeLessThanOrEqual(1e-6 * Math.abs(tool) + 1e-12);
      }
    }
  }
});

test("a lesson moves, asks and explains", async ({ page }) => {
  await page.goto("/learn/beam");
  const moment = page.locator(".readout").first(), before = digits(await moment.textContent());
  await page.getByRole("slider", { name: /^Length/ }).fill("12");
  expect(digits(await moment.textContent())).toBe(before * 4);
  await page.getByRole("button", { name: "3 times" }).click();
  await expect(page.getByText("Not this one.")).toBeVisible();
  await page.getByRole("button", { name: "9 times" }).click();
  await expect(page.getByText("3 × 3 is 9", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Work it out" }).click();
  await expect(page.getByText("The beam does not spin", { exact: false })).toBeVisible();
});

test("each kind of work has its own start", async ({ page, request }) => {
  const tools = (await (await request.get(`${api}/tools`, { headers: { Authorization: `Bearer ${token()}` } })).json()).map((t: { name: string }) => t.name);
  for (const field of FIELDS) {
    expect(field.tools.filter((t) => !tools.includes(t) && !/firmware|devices/.test(t)), field.id).toEqual([]);
    expect(field.lessons.filter((l) => !LESSONS.some((x) => x.id === l)), field.id).toEqual([]);
  }
  await page.goto("/");
  await page.getByRole("link", { name: "Chemical, fluids and heat" }).click();
  await page.getByRole("link", { name: /Why the last few percent/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Why the last few percent");
});

test("a question opens the right tool with its values", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Ask in your own words").fill("beam 6 m with 10 kN");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Beam analysis" })).toBeVisible();
  await page.getByRole("link", { name: "Open with these values" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByRole("article", { name: "Result" }).getByText("15 kN·m", { exact: true }).first()).toBeVisible(); // P L / 4
  await page.goto("/ask?q=analyse+this+photo+of+a+circuit");
  await expect(page.getByText("Studio cannot look at pictures", { exact: false })).toBeVisible();
  await page.goto("/ask?q=zzz");
  await expect(page.getByText("Nothing matched that", { exact: false })).toBeVisible();
  await page.goto("/tools/analyze_beam?fill=not-json");
  await expect(page.getByRole("button", { name: "Run", exact: true })).toBeVisible();
});

test("practice marks an answer, and a worksheet prints with its scheme", async ({ page }) => {
  await page.goto("/learn/beam");
  await page.getByRole("button", { name: "Show the answer" }).click();
  const answer = await page.getByText("The answer is", { exact: false }).locator("b").textContent();
  await page.getByLabel(/^Your answer/).fill("0.5");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText(/Not yet|power of ten/)).toBeVisible();
  await page.getByLabel(/^Your answer/).fill(answer!.split(" ")[0]!);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText(`Right. It is ${answer}.`)).toBeVisible();
  await page.goto("/learn/worksheet");
  const first = await page.getByRole("region", { name: "Questions" }).locator("li").first().textContent();
  await page.getByLabel("Version").selectOption("2");
  expect(await page.getByRole("region", { name: "Questions" }).locator("li").first().textContent()).not.toBe(first);
  await expect(page.getByRole("region", { name: "Marking scheme" }).locator("li")).toHaveCount(6);
});

test("a counter counts on the board and in the simulator", async ({ page }) => {
  await page.goto("/logic");
  await page.getByRole("button", { name: "Counter", exact: true }).click();
  for (let i = 0; i < 10; i++) await page.getByRole("button", { name: "One step" }).click(); // five pulses
  await expect(page.getByRole("button", { name: "Light ONES, on" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Light TWOS, off" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Light FOURS, on" })).toBeVisible();
  await page.getByRole("button", { name: "Reset" }).click();
  for (let i = 0; i < 31; i++) await page.getByRole("button", { name: "One step" }).click();
  await page.getByRole("button", { name: "Reset" }).click();
  await page.getByRole("button", { name: "Record 16 pulses" }).click();
  const recorded = await page.getByRole("region", { name: /Recorded by the simulator/ }).getByRole("img").getAttribute("aria-label");
  expect(recorded).toContain("ONES: 01100110011001100110011001100110");
  for (let i = 0; i < 32; i++) await page.getByRole("button", { name: "One step" }).click();
  const live = await page.getByRole("region", { name: "On the board" }).getByRole("img").getAttribute("aria-label");
  const row = (text: string | null, name: string) => text?.match(new RegExp(`${name}: ([01]+)`))?.[1];
  for (const light of ["ONES", "TWOS", "FOURS"]) expect(row(live, light)!.slice(0, 31), light).toBe(row(recorded, light)!.slice(1)); // the board starts one step later
  await page.getByRole("button", { name: "Run the clock" }).click();
  await expect(page.getByRole("button", { name: "Clock CLK, on" })).toBeVisible();
  await page.getByRole("button", { name: "Stop the clock" }).click();
});

test("every example circuit runs in ngspice", async ({ page }) => {
  await page.goto("/circuit");
  for (const { name } of CIRCUITS) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.getByRole("button", { name: "Run the circuit" }).click();
    const sheet = page.getByRole("article", { name: "Result" });
    await expect(sheet, name).toBeVisible({ timeout: 20_000 });
    await expect(sheet.getByText("Failed", { exact: true }), name).toHaveCount(0);
  }
  await expect(page.getByRole("img", { name: /v\(out\) from 0 to 3 ms/ })).toBeVisible();
});

test("a circuit is drawn from nothing and measured", async ({ page }) => {
  await page.goto("/circuit");
  await page.getByRole("button", { name: "Clear the board" }).click();
  await page.getByRole("button", { name: "Run the circuit" }).click();
  await expect(page.getByText("Add a source and some parts first.")).toBeVisible();
  for (const part of ["Add DC supply", "Add Resistor", "Add Resistor", "Add Ground"]) await page.getByRole("button", { name: part, exact: true }).click();
  const join = async (a: string, b: string) => { await page.getByRole("button", { name: a, exact: true }).press("Enter"); await page.getByRole("button", { name: b, exact: true }).press("Enter"); };
  await join("V1 plus", "R1 left"); await join("R1 right", "R2 left"); await join("V1 minus", "GND1 ground");
  await page.getByRole("button", { name: "Run the circuit" }).click();
  await expect(page.getByText("R2 is not connected at its right side.")).toBeVisible();
  await join("R2 right", "GND1 ground");
  await page.getByRole("button", { name: /^Resistor R2/ }).focus();
  await page.getByLabel("Resistance").fill("2 kohm");
  await page.getByRole("button", { name: "Run the circuit" }).click();
  await expect(page.getByRole("group", { name: "Circuit drawing" }).getByText("6 V", { exact: true })).toBeVisible({ timeout: 20_000 }); // 9 V x 2 / 3
  await page.getByRole("button", { name: "Wire from R1 pin 1 to R2 pin 0" }).press("Delete");
  await expect(page.getByRole("article", { name: "Result" })).toHaveCount(0);
});

test("a floor plan is drawn, checked, approved and shown in 3D", async ({ page }) => {
  await page.goto("/plan");
  await page.getByRole("button", { name: "Add a room" }).click();
  await page.getByLabel("Name", { exact: true }).first().fill("Store");
  await page.getByLabel("Width in metres").fill("2");
  const store = page.getByRole("button", { name: /^Store/ }), box = (await store.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - box.width / 2, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: /Store.*overlaps another room/ })).toBeVisible();
  await page.getByRole("button", { name: "Make the drawing and 3D model" }).click();
  await expect(page.getByText("Some rooms overlap", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Remove the room" }).click();
  await page.getByRole("button", { name: "Make the drawing and 3D model" }).click();
  await page.getByRole("button", { name: "Approve and run" }).click();
  await expect(page.getByRole("link", { name: "Download My-house.dxf" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("img", { name: /3D view of My-house.stl, 8225 ×/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("cell", { name: "Bedroom" })).toBeVisible();
  await expect(page.getByText("Failed", { exact: true })).toHaveCount(0);
});

test("the example plans all make a building", async ({ request }) => {
  const headers = { Authorization: `Bearer ${token()}` };
  for (const { name, plan } of PLANS) {
    const waiting = await (await request.post(`${api}/tools/generate_floor_plan/execute`, { headers, data: { arguments: planArguments(plan, name) } })).json();
    const done = await (await request.post(`${api}/executions/${waiting.execution_id}/approve`, { headers })).json();
    expect(done.status, `${name} ${JSON.stringify(done.error)}`).toBe("success");
    expect(done.warnings.filter((w: string) => /failed|no door/.test(w)), name).toEqual([]);
  }
});

test("the moving simulations agree with the tools", async ({ page, request }) => {
  const headers = { Authorization: `Bearer ${token()}` };
  const run = async (id: string, v: Record<string, number>) => { const sim = SIMS.find((s) => s.id === id)!; const out = await (await request.post(`${api}/tools/${sim.tool}/execute`, { headers, data: { arguments: sim.args!({ ...Object.fromEntries(sim.controls.map((c) => [c.key, c.start])), ...v }) } })).json(); expect(out.status, JSON.stringify(out.error)).toBe("success"); return out.result; };
  const mesh = await run("gears", {}), g = gears({ z1: 14, z2: 35, n: 20, T: 10 });
  expect(mesh.ratio).toBeCloseTo(g.ratio, 9); expect(mesh.output_speed).toBeCloseTo(g.speed, 9); expect(mesh.output_torque).toBeCloseTo(g.torque, 9);
  const arm = await run("arm", { x: 300, y: 250 }), r = reach(300, 250, 300, 250);
  expect(arm.elbow_down.shoulder).toBeCloseTo((r.shoulder * 180) / Math.PI, 6); expect(arm.elbow_down.elbow).toBeCloseTo((r.elbow * 180) / Math.PI, 6);
  const swing = await run("spring", { F: 10 }), s = springNumbers({ m: 5, k: 120, c: 3, F: 10, f: 0.8 });
  expect(swing.steady_amplitude).toBeCloseTo(s.swing, 9); expect(swing.natural_frequency).toBeCloseTo(s.natural, 9);
  for (const [Kp, Ki, Kd] of [[8, 0, 0], [8, 4, 1], [20, 30, 0.5], [2, 30, 0]] as const) { // the last one is unstable
    const loop = await run("pid", { Kp, Ki, Kd });
    expect(loop.stable, `${Kp} ${Ki} ${Kd}`).toBe((3 + Kd) * (2 + Kp) > Ki);
  }
  await page.goto("/lab/spring");
  await page.getByRole("button", { name: "Calculate with the engineering tool" }).click();
  await expect(page.getByRole("article", { name: "Result" })).toBeVisible();
  await page.goto("/lab/arm");
  await page.getByRole("button", { name: /^Target/ }).press("ArrowRight");
  await expect(page.getByText("310 mm across, 250 mm up")).toBeVisible();
});

const files = join(__dirname, "files"), facts = JSON.parse(readFileSync(join(files, "facts.json"), "utf8")) as { bracket: { volume: number } };
test("a STEP file is opened, looked at, cut, measured and saved, and never sent anywhere", async ({ page }) => {
  const sent: string[] = []; page.on("request", (r) => { if (r.method() !== "GET") sent.push(r.url()); });
  await page.goto("/cad");
  await page.getByRole("button", { name: "Bearing bracket (STEP)" }).click();
  const facts3d = page.getByRole("region", { name: "Measurements" }), view = page.getByRole("img", { name: /3D view of bearing-bracket.step, 140 by 80 by/ });
  await expect(view).toHaveAttribute("data-state", "ready", { timeout: 60_000 });
  expect(Math.abs(digits(await facts3d.getByText(/cm³/).first().textContent()) - facts.bracket.volume / 1000)).toBeLessThan(0.1);
  await expect(facts3d.getByText(/^2.085 kg$/)).toBeVisible();
  await facts3d.getByLabel("Material").selectOption("Aluminium"); await expect(facts3d.getByText(/^717\.\d+ g$/)).toBeVisible();
  const box = (await view.boundingBox())!; await page.mouse.click(box.x + box.width * 0.46, box.y + box.height * 0.42);
  await expect(facts3d.getByText("Round", { exact: true })).toBeVisible(); await expect(facts3d.getByText(/^40 mm$/)).toBeVisible();
  const before = await view.screenshot(); await page.getByLabel("Cut it open").selectOption("0"); await expect(page.getByLabel(/^Where/)).toBeVisible(); expect((await view.screenshot()).equals(before)).toBe(false);
  await page.getByLabel("Cut it open").selectOption("");
  await page.getByRole("button", { name: "Measure a distance" }).click(); await view.scrollIntoViewIfNeeded(); const now = (await view.boundingBox())!; for (const at of [0.4, 0.55]) await page.mouse.click(now.x + now.width * at, now.y + now.height * 0.62);
  await expect(page.getByText(/The distance is/)).toBeVisible();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "STL" }).click()]); expect(saved.suggestedFilename()).toBe("bearing-bracket.stl");
  await page.getByLabel("CAD file").setInputFiles(await saved.path().then((path) => ({ name: "again.stl", mimeType: "model/stl", buffer: readFileSync(path) })));
  await expect(page.getByRole("img", { name: /3D view of again.stl/ })).toBeVisible(); expect(Math.abs(digits(await facts3d.getByText(/cm³/).first().textContent()) - facts.bracket.volume / 1000)).toBeLessThan(0.1);
  await page.getByLabel(/does not say its unit/).selectOption("in"); await expect(page.getByRole("img", { name: /3D view of again.stl, 3,556 by/ })).toBeVisible();
  expect(sent).toEqual([]);
});

test("IGES, 3MF and an assembly open", async ({ page }) => {
  await page.goto("/cad"); const input = page.getByLabel("CAD file"), panel = page.getByRole("region", { name: "Measurements" });
  for (const name of ["bracket.igs", "bracket.3mf"]) { await input.setInputFiles(join(files, name)); await expect(page.getByRole("img", { name: new RegExp(`3D view of ${name}, 140 by 80 by`) })).toBeVisible({ timeout: 60_000 }); expect(Math.abs(digits(await panel.getByText(/cm³/).first().textContent()) - facts.bracket.volume / 1000)).toBeLessThan(0.7); }
  await input.setInputFiles(join(files, "assembly.step")); const parts = page.getByRole("region", { name: "Parts", exact: true }); await expect(parts.getByRole("heading")).toHaveText("2 parts", { timeout: 60_000 });
  await parts.getByRole("button", { name: "Disc" }).click(); await expect(panel.getByRole("heading")).toHaveText("Disc"); await parts.getByLabel("Show Disc").uncheck(); await expect(panel.getByRole("heading")).toHaveText("assembly.step");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
});

test("a DXF drawing is measured, and files that cannot open say why", async ({ page }) => {
  await page.goto("/cad"); await page.getByRole("button", { name: "Gasket (DXF)" }).click();
  const view = page.getByRole("img", { name: "Drawing of gasket.dxf, 160 by 100 millimetres" }), panel = page.getByRole("region", { name: "Measurements" }); await expect(view).toBeVisible(); await expect(panel.getByText(/^813\.\d+ mm$/)).toBeVisible();
  const box = (await view.boundingBox())!; await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.5); await expect(panel.getByText(/^12,73\d\.?\d* mm²$/)).toBeVisible(); await expect(panel.getByText("5", { exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await page.getByLabel("CUT").uncheck(); await expect(panel.getByText("0 mm", { exact: true })).toBeVisible();
  const input = page.getByLabel("CAD file"), buffer = Buffer.from("not a cad file");
  for (const [name, why] of [["house.dwg", /save it as DXF/], ["broken.step", /did not find a shape/], ["broken.stl", /cut short/], ["broken.3mf", /damaged/], ["broken.dxf", /not a DXF file/]] as const) { await input.setInputFiles({ name, mimeType: "", buffer }); await expect(page.getByRole("alert").filter({ hasText: why })).toBeVisible({ timeout: 30_000 }); }
  await expect(panel.getByRole("heading")).toHaveText("gasket.dxf"); // the open file stays
});

test("a part that a tool made opens in the CAD page", async ({ page }) => {
  await page.goto("/tools/generate_part"); await page.getByRole("button", { name: "Fill in an example" }).click(); await page.getByRole("button", { name: "Request approval" }).click(); await page.getByRole("button", { name: "Approve and run" }).click();
  await page.getByRole("link", { name: "Measure it" }).click({ timeout: 30_000 }); await expect(page.getByRole("img", { name: /3D view of .*\.stl, 60 by 80 by 50/ })).toBeVisible({ timeout: 30_000 });
});

test("a robot arm is moved, stacks and picks up a block, and falls without power", async ({ page }) => {
  test.setTimeout(240_000); const problems: string[] = [], sent: string[] = []; page.on("pageerror", (e) => problems.push(e.message)); page.on("request", (r) => { if (r.method() !== "GET" || !/^(blob:|data:|http:\/\/(127\.0\.0\.1|localhost):)/.test(r.url())) sent.push(r.url()); });
  await page.goto("/robot"); const says = page.locator("main p[role=status]"), load = page.getByRole("region", { name: "Load on a motor" });
  await expect(page.getByRole("img", { name: "SO-ARM100 robot arm with three blocks on the floor" })).toHaveAttribute("data-state", "ready", { timeout: 60_000 });
  const turn = page.getByLabel(/^Base turn/); await turn.fill("30"); await expect(page.getByText(/^(29|30|31)°$/)).toBeVisible({ timeout: 30_000 }); await expect(load.getByRole("heading")).toHaveText("Load on the base turn motor");
  await page.getByRole("button", { name: "Start again" }).click(); await page.getByRole("button", { name: "Stack it on the blue one" }).click();
  await expect(says).toHaveText("The orange block is on the blue one.", { timeout: 90_000 });
  await page.getByRole("button", { name: "Pick up the orange block" }).click(); await expect(says).toHaveText("The arm is holding the block.", { timeout: 90_000 }); await expect(load.getByText(/50 g × 9.81 × 0\.\d+ m/)).toHaveCount(0);
  await page.getByRole("button", { name: "Show the load on the shoulder motor" }).click(); await expect(load.getByText(/50 g × 9.81 × 0\.\d+ m/)).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await page.getByLabel(/^Orange block/).press("End"); await page.getByLabel(/^Surface/).selectOption("2"); await expect(says).toHaveText("The block slipped out of the gripper.", { timeout: 60_000 }); // the message follows the block
  await page.getByRole("button", { name: "Motors off" }).click(); await expect(says).toHaveText("The motors are off, so only gravity moves the arm."); await page.getByRole("button", { name: "Up", exact: true }).click(); await expect(says).toHaveText("Switch the motors on first.");
  await page.getByRole("button", { name: /Franka Panda/ }).click(); await expect(page.getByRole("img", { name: /^Franka Panda/ })).toHaveAttribute("data-state", "ready", { timeout: 60_000 }); await expect(page.getByLabel(/^Forearm turn/)).toBeVisible();
  expect(problems).toEqual([]); expect(sent).toEqual([]);
});

test("a part is designed in steps, changed, saved as STEP and opened again", async ({ page }) => {
  test.setTimeout(180_000); const problems: string[] = [], sent: string[] = []; page.on("pageerror", (e) => problems.push(e.message)); page.on("request", (r) => { if (!/^(blob:|data:|http:\/\/(127\.0\.0\.1|localhost):)/.test(r.url())) sent.push(r.url()); });
  await page.goto("/design"); const says = page.getByRole("status", { name: "Part" }), sizes = page.getByRole("region", { name: "Measurements" }), steps = page.getByRole("region", { name: "Steps" }), idle = () => expect(says).not.toHaveText(/Building|^$/, { timeout: 60_000 });
  await expect(page.getByRole("img", { name: "3D view of Motor plate, 60 by 60 by 6 millimetres" })).toHaveAttribute("data-state", "ready", { timeout: 60_000 });
  await page.getByLabel("Start from").selectOption("new"); await page.getByLabel("Length in x, mm").fill("100"); await page.getByLabel("Length in y, mm").fill("50"); await page.getByLabel("Material").selectOption("Steel");
  await expect(sizes.getByText("100 × 50 × 10 mm")).toBeVisible({ timeout: 30_000 }); await expect(sizes.getByText("50 cm³")).toBeVisible(); await expect(sizes.getByText("392.5 g")).toBeVisible();
  await steps.getByRole("button", { name: "Hole", exact: true }).click(); await page.getByLabel("Diameter, mm").fill("20"); await expect(sizes.getByText("46.858 cm³")).toBeVisible({ timeout: 30_000 }); // 50 − π × 1² × 1
  await steps.getByRole("button", { name: "Round edges" }).click(); await page.getByLabel("Radius, mm").fill("30"); await expect(steps.getByRole("alert")).toHaveText(/smaller/, { timeout: 30_000 }); await expect(says).toHaveText(/One step did not work/); await expect(page.getByRole("button", { name: "STEP", exact: true })).toBeDisabled();
  await page.getByLabel("Radius, mm").fill("5"); await expect(steps.getByRole("alert")).toHaveCount(0, { timeout: 30_000 }); await expect(sizes.getByText("46.644 cm³")).toBeVisible(); // less (4 − π) × 0.25 × 1
  await page.getByLabel("Which edges").selectOption("picked"); await expect(steps.getByRole("alert")).toHaveText("Click an edge in the picture."); await page.getByRole("button", { name: "Top", exact: true }).click();
  const box = (await page.getByRole("img", { name: /^3D view of/ }).boundingBox())!; await page.mouse.click(box.x + box.width / 2 + 120, box.y + box.height / 2); await expect(page.getByText("1 chosen, shown as orange dots.")).toBeVisible(); await idle(); await expect(steps.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click(); await page.getByRole("button", { name: "Undo" }).click(); await expect(sizes.getByText("46.644 cm³")).toBeVisible({ timeout: 30_000 });
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  const file = page.waitForEvent("download"); await page.getByRole("button", { name: "STEP", exact: true }).click(); const step = await (await file).path(); expect((await file).suggestedFilename()).toBe("My part.step");
  await page.reload(); await expect(sizes.getByText("46.644 cm³")).toBeVisible({ timeout: 60_000 }); // the design is still there
  await page.goto("/cad"); await page.getByLabel("CAD file", { exact: true }).setInputFiles({ name: "My part.step", mimeType: "model/step", buffer: await (await import("node:fs/promises")).readFile(step) }); await expect(page.getByText("100 × 50 × 10 mm")).toBeVisible({ timeout: 60_000 });
  expect(problems).toEqual([]); expect(sent).toEqual([]);
});

test("an outline is drawn with points, by mouse and by keyboard", async ({ page }) => {
  test.setTimeout(120_000); await page.goto("/design"); await page.getByLabel("Start from").selectOption("new"); await page.getByLabel(/^Shape/).and(page.locator("select")).selectOption("outline"); const sizes = page.getByRole("region", { name: "Measurements" });
  await expect(sizes.getByText("40 × 30 × 10 mm")).toBeVisible({ timeout: 60_000 }); await page.getByRole("button", { name: "Add a point after point 1" }).click(); await expect(page.getByRole("button", { name: /^Point 2, x 0, y -15/ })).toBeVisible();
  await page.getByLabel("y", { exact: true }).fill("-25"); await expect(sizes.getByText("40 × 40 × 10 mm")).toBeVisible({ timeout: 30_000 });
  const point = page.getByRole("button", { name: /^Point 1,/ }), at = (await point.boundingBox())!; await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2); await page.mouse.down(); await page.mouse.move(at.x + at.width / 2 - 20, at.y + at.height / 2, { steps: 4 }); await page.mouse.up(); await expect(sizes.getByText("40 × 40 × 10 mm")).toHaveCount(0, { timeout: 30_000 });
  await point.focus(); await page.keyboard.press("Delete"); await expect(page.getByRole("button", { name: /^Point \d,/ })).toHaveCount(5);
});
