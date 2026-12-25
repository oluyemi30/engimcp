import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCESS, categoryName, command, find, type Listing, quote, secretsOf, setups, submissionUrl, type Way } from "./hub";

const folder = join(__dirname, "../../../../packages/hub/src/engimcp_hub/servers");
const all = readdirSync(folder).map((f) => JSON.parse(readFileSync(join(folder, f), "utf8")) as Listing);
const get = (id: string) => all.find((s) => s.id === id)!;
const setup = (way: Way, client: string, values = {}) => Object.fromEntries(setups("demo", way, values))[client]!;

describe("settings for AI clients", () => {
  const folderWay = get("filesystem").connect[0]!, mongo = get("mongodb").connect[0]!, hosted = get("engimcp-hosted").connect[0]!;

  it("puts a person's value in as one argument, with nothing escaping the quotes", () => {
    const values = { folder: "C:\\My Files\\a" };
    expect(JSON.parse(setup(folderWay, "desktop", values).file!.text)).toEqual({ mcpServers: { demo: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem@2.5.0", "C:\\My Files\\a"] } } });
    expect(setup(folderWay, "code", values).command).toBe('claude mcp add --scope user --transport stdio demo -- npx -y @modelcontextprotocol/server-filesystem@2.5.0 "C:\\My Files\\a"');
  });
  it("quotes what a shell would act on", () => {
    expect(quote("$(reboot)")).toBe("'$(reboot)'");
    expect(quote("it's")).toBe(`'it'\\''s'`);
    expect(quote("a b")).toBe('"a b"');
    expect(quote("a\\")).toBe("'a\\'");
  });
  it("uses each client's own way to keep a key out of the file", () => {
    expect(JSON.parse(setup(mongo, "code").file!.text).mcpServers.demo.env).toEqual({ MDB_MCP_CONNECTION_STRING: "${MDB_MCP_CONNECTION_STRING}" });
    expect(JSON.parse(setup(mongo, "cursor").file!.text).mcpServers.demo.env).toEqual({ MDB_MCP_CONNECTION_STRING: "${env:MDB_MCP_CONNECTION_STRING}" });
    const code = JSON.parse(setup(mongo, "vscode").file!.text);
    expect(code.inputs[0]).toMatchObject({ type: "promptString", password: true });
    expect(code.servers.demo.env).toEqual({ MDB_MCP_CONNECTION_STRING: "${input:mdb-mcp-connection-string}" });
    expect(setup(mongo, "codex").file!.text).toContain('env_vars = ["MDB_MCP_CONNECTION_STRING"]');
    expect(setup(mongo, "desktop").note).toContain("plain text");
  });
  it("covers remote servers, and says when a client cannot use one", () => {
    expect(setup(hosted, "code").command).toBe("claude mcp add --scope user --transport http demo https://engimcp.vercel.app/mcp");
    expect(JSON.parse(setup(hosted, "vscode").file!.text)).toEqual({ servers: { demo: { type: "http", url: "https://engimcp.vercel.app/mcp" } } });
    expect(setup(hosted, "desktop").command).toBe("https://engimcp.vercel.app/mcp");
    expect(setup(folderWay, "claude").steps).toBeNull();
    const token = get("context7").connect[1]!;
    expect(setup(token, "claude").steps).toBeNull();
    expect(setup(token, "codex").file!.text).toContain('bearer_token_env_var = "CONTEXT7_API_KEY"');
  });
  it("makes a Cursor link that holds the same settings", () => {
    const url = new URL(setup(hosted, "cursor").link!.url);
    expect(JSON.parse(atob(url.searchParams.get("config")!))).toEqual({ url: "https://engimcp.vercel.app/mcp" });
    expect(setup(folderWay, "cursor").link).toBeUndefined();
  });
  it("works for every listing and never shows a real-looking key", () => {
    for (const s of all) for (const way of s.connect) for (const [, x] of setups(s.id, way)) {
      if (x.file && !x.file.path.endsWith(".toml")) JSON.parse(x.file.text);
      expect(x.steps ?? x.note).toBeTruthy();
      if (way.type === "stdio") expect(command(way, {}).join(" ")).toContain(way.version);
      for (const k of secretsOf(way)) expect(k.name).toMatch(/^[A-Z0-9_]+$/);
    }
  });
});

it("has a word for every category and kind of access that listings use", () => {
  for (const s of all) {
    for (const c of s.categories ?? []) expect(categoryName(c)).not.toBe(c);
    for (const a of s.access ?? []) expect(ACCESS[a]).toBeTruthy();
  }
});

it("finds the same servers as the Python search", () => {
  for (const [query, first] of [["beam", "engimcp"], ["pcb", "kicad-pro"], ["ros", "ros"], ["esp32", "platformio-community"], ["git_commit", "git"], ["3d fem", "freecad"]] as const) {
    const sorted = [...all].sort((a, b) => Number(b.trust === "official") - Number(a.trust === "official") || a.name.localeCompare(b.name));
    expect(find(sorted, query)[0]?.id, query).toBe(first);
  }
  expect(find(all, "beam zebra")).toEqual([]);
});

it("puts a submission in a GitHub form", () => {
  const url = new URL(submissionUrl(get("time")));
  expect(JSON.parse(url.searchParams.get("listing")!).id).toBe("time");
  expect(url.searchParams.get("template")).toBe("mcp_server.yml");
});
