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

for (const path of ["/", "/tools", "/tools/calculate_resistor_value", "/projects", "/firmware", "/firmware/lamp", "/modules", "/executions", "/connect"]) {
  for (const width of [390, 1280]) {
    test(`${path} is accessible and fits at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
}
