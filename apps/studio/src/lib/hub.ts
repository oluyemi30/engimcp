/** The MCP Hub, for Studio and the website: labels, and settings for each AI client. No network, no secrets. */

export interface Setting { name: string; description: string; example?: string; required?: boolean; secret?: boolean }
export type Way =
  | { type: "stdio"; runner: "npx" | "uvx"; package: string; version: string; arguments?: string[]; inputs?: Setting[]; environment?: Setting[] }
  | { type: "http"; url: string; sign_in?: "none" | "token" | "oauth"; token?: Setting | null }
  | { type: "manual"; steps: string[] };
export interface Listing {
  schema_version: 1; id: string; name: string; description: string;
  publisher: { name: string; url?: string | null };
  repository?: string | null; documentation?: string | null; registry_name?: string | null;
  license: string; version: string; released?: string | null; checked?: string | null;
  categories?: string[]; tags?: string[]; connect: Way[];
  tools?: string[]; resources?: string[]; prompts?: string[]; tools_from?: "tested" | "publisher" | "unknown";
  needs?: string[]; systems?: string[]; access?: string[]; warnings?: string[];
  trust?: "official" | "verified" | "unverified"; review?: { by: string; date: string; version: string } | null;
  status?: "active" | "unmaintained" | "suspended"; status_reason?: string;
}

export const REPOSITORY = "https://github.com/oluyemi30/engimcp";
export const TRUST = {
  official: { label: "EngiMCP", text: "Made and tested by the EngiMCP project." },
  verified: { label: "Reviewed", text: "An EngiMCP maintainer has reviewed the code of this version." },
  unverified: { label: "Not reviewed", text: "Nobody at EngiMCP has reviewed its code. Look at the source and the publisher before you run it." },
} as const;
export const ACCESS: Record<string, string> = {
  "files:read": "Reads files", "files:write": "Creates, changes or deletes files", "code:run": "Runs code", network: "Uses the internet",
  browser: "Controls a browser", hardware: "Talks to hardware", account: "Uses one of your accounts", database: "Reads a database",
};
export const CATEGORIES: [string, [string, string][]][] = [
  ["Engineering", [["civil", "Civil"], ["mechanical", "Mechanical"], ["electrical", "Electrical"], ["electronics", "Electronics"], ["robotics", "Robotics"], ["embedded", "Embedded systems"], ["aerospace", "Aerospace"], ["chemical", "Chemical"], ["environmental", "Environmental"], ["industrial", "Industrial"], ["mathematics", "Mathematics"], ["cad", "CAD"], ["simulation", "Simulation"]]],
  ["Development", [["software", "Software"], ["databases", "Databases"], ["apis", "APIs"], ["cloud", "Cloud"], ["devops", "DevOps"], ["testing", "Testing"], ["documentation", "Documentation"], ["data", "Data analysis"]]],
  ["General", [["productivity", "Productivity"], ["research", "Research"], ["education", "Education"], ["files", "Files"], ["automation", "Automation"]]],
];
export const categoryName = (id: string) => CATEGORIES.flatMap(([, list]) => list).find(([key]) => key === id)?.[1] ?? id;

const SCORE: [(s: Listing) => (string | undefined)[], number][] = [
  [(s) => [s.name, s.id], 8], [(s) => [...(s.categories ?? []), ...(s.tags ?? [])], 5], [(s) => s.tools ?? [], 4], [(s) => [s.publisher.name], 3], [(s) => [s.description], 1],
];
/** The same rules as engimcp_hub.search: every word must match, and the best match comes first. */
export function find(all: Listing[], query: string, category = ""): Listing[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 10);
  return all
    .filter((s) => !category || s.categories?.includes(category))
    .map((s, i) => ({ s, i, scores: words.map((w) => SCORE.find(([get]) => get(s).some((t) => t?.toLowerCase().includes(w)))?.[1] ?? 0) }))
    .filter((r) => r.scores.every(Boolean))
    .sort((a, b) => b.scores.reduce((x, y) => x + y, 0) - a.scores.reduce((x, y) => x + y, 0) || a.i - b.i)
    .map((r) => r.s);
}

export const connectionName = (s: Listing) => s.id.replace(/^(io|com|ai|org|dev)-/, "").slice(0, 60);
export const inputsOf = (way: Way): Setting[] => (way.type === "stdio" ? way.inputs ?? [] : []);
export const secretsOf = (way: Way): Setting[] =>
  way.type === "stdio" ? way.environment ?? [] : way.type === "http" && way.token ? [way.token] : [];

export function command(way: Extract<Way, { type: "stdio" }>, values: Record<string, string>): string[] {
  const name = way.runner === "npx" ? `${way.package}@${way.version}` : `${way.package}==${way.version}`;
  const known = new Map(inputsOf(way).map((i) => [i.name, values[i.name]?.trim() || `<${i.description}>`]));
  return [way.runner, ...(way.runner === "npx" ? ["-y"] : []), name, ...(way.arguments ?? []).map((a) => a.replace(/\{([a-z][a-z0-9_]*)\}/g, (all, key: string) => known.get(key) ?? all))];
}

/** Quotes for a terminal. Double quotes work in every shell when nothing inside is special. */
export const quote = (text: string) =>
  /^[\w@%+=:,./-]+$/.test(text) ? text : /^[\w@%+=:,./\\ ()<>-]+$/.test(text) && !text.endsWith("\\") ? `"${text}"` : `'${text.replaceAll("'", `'\\''`)}'`;

export interface Setup {
  client: string;
  /** null: this client cannot use the server this way, and `note` says why. */
  steps: string[] | null;
  command?: string;
  file?: { path: string; text: string };
  link?: { label: string; url: string };
  note?: string;
  remove?: string;
}
type Make = (name: string, way: Exclude<Way, { type: "manual" }>, values: Record<string, string>) => Setup;

const json = (value: unknown) => JSON.stringify(value, null, 2);
const env = (way: Way, show: (s: Setting) => string) => {
  const list = secretsOf(way).filter((s) => s.required !== false);
  return way.type === "stdio" && list.length ? { env: Object.fromEntries(list.map((s) => [s.name, show(s)])) } : {};
};
const bearer = (way: Way, show: (s: Setting) => string) =>
  way.type === "http" && way.token ? { headers: { Authorization: `Bearer ${show(way.token)}` } } : {};
const fill = (s: Setting) => (s.secret ? `YOUR_${s.name}` : s.example || `YOUR_${s.name}`);

const claude: Make = (name, way) => {
  if (way.type === "stdio") return { client: "Claude (web and phone)", steps: null, note: "Claude on the web and on a phone cannot start a program on your computer. Use Claude Desktop." };
  if (way.token) return { client: "Claude (web and phone)", steps: null, note: "Connectors in Claude sign you in through a page. This server needs a token instead, so use Claude Code or another client." };
  return {
    client: "Claude (web and phone)",
    steps: ["In Claude, open Customize, then Connectors.", "Choose Add custom connector.", `Name it ${name}, paste the address, and add it.${way.sign_in === "oauth" ? " Claude then asks you to sign in." : ""}`],
    command: way.url, link: { label: "Open Connectors", url: "https://claude.ai/customize/connectors" },
    note: "Claude's free plan allows one custom connector. On Team and Enterprise plans, an owner adds it first.",
    remove: "Open Customize, then Connectors, and remove it there.",
  };
};
const desktop: Make = (name, way, values) => {
  if (way.type === "http") return { ...claude(name, way, values), client: "Claude Desktop" };
  const [program, ...args] = command(way, values);
  return {
    client: "Claude Desktop",
    steps: ["Open Settings, then Developer, then Edit Config.", "Add this to the file. If it already has mcpServers, add only the inner part.", "Save the file, then quit and open Claude Desktop again."],
    file: { path: "claude_desktop_config.json", text: json({ mcpServers: { [name]: { command: program, args, ...env(way, fill) } } }) },
    note: `${secretsOf(way).some((s) => s.secret) ? "This file keeps your key as plain text, so do not share it. " : ""}If it does not start on Windows, set command to "cmd" and put "/c", "${program}" first in args.`,
    remove: "Delete its part of claude_desktop_config.json, then restart Claude Desktop.",
  };
};
const code: Make = (name, way, values) => ({
  client: "Claude Code",
  steps: ["Run this in a terminal. It adds the server for you in every project.", "To share it with a project instead, put the text below in .mcp.json in the project's folder."],
  command: way.type === "http"
    ? `claude mcp add --scope user --transport http ${name} ${quote(way.url)}${way.token ? ` --header "Authorization: Bearer ${fill(way.token)}"` : ""}`
    : `claude mcp add --scope user${secretsOf(way).filter((s) => s.required !== false).map((s) => ` --env ${s.name}=${quote(fill(s))}`).join("")} --transport stdio ${name} -- ${command(way, values).map(quote).join(" ")}`,
  file: {
    path: ".mcp.json",
    text: json({ mcpServers: { [name]: way.type === "http" ? { type: "http", url: way.url, ...bearer(way, (s) => `\${${s.name}}`) } : { command: way.runner, args: command(way, values).slice(1), ...env(way, (s) => `\${${s.name}}`) } } }),
  },
  note: secretsOf(way).length ? "The file reads the key from an environment variable, so it is safe to commit." : way.type === "http" && way.sign_in === "oauth" ? "Then run /mcp in Claude Code to sign in." : undefined,
  remove: `claude mcp remove ${name}`,
});
const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const cursor: Make = (name, way, values) => {
  const entry = way.type === "http" ? { url: way.url, ...bearer(way, (s) => `\${env:${s.name}}`) } : { command: way.runner, args: command(way, values).slice(1), ...env(way, (s) => `\${env:${s.name}}`) };
  const ready = !inputsOf(way).some((i) => i.required !== false && !values[i.name]?.trim());
  return {
    client: "Cursor",
    steps: [ready ? "Use the button, and confirm in Cursor. Or add this to the file yourself." : "Add this to the file."],
    file: { path: "~/.cursor/mcp.json, or .cursor/mcp.json in one project", text: json({ mcpServers: { [name]: entry } }) },
    link: ready ? { label: "Add to Cursor", url: `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(name)}&config=${encodeURIComponent(base64(JSON.stringify(entry)))}` } : undefined,
    note: secretsOf(way).length ? "Cursor reads the key from an environment variable. Set it before you start Cursor." : undefined,
    remove: "Delete its part of mcp.json.",
  };
};
const vscode: Make = (name, way, values) => {
  const id = (s: Setting) => s.name.toLowerCase().replaceAll("_", "-");
  const show = (s: Setting) => `\${input:${id(s)}}`;
  const asked = secretsOf(way).filter((s) => s.required !== false);
  return {
    client: "VS Code",
    steps: ["Put this in .vscode/mcp.json in your project. For every project, run the command MCP: Open User Configuration and use that file."],
    file: {
      path: ".vscode/mcp.json",
      text: json({
        ...(asked.length ? { inputs: asked.map((s) => ({ type: "promptString", id: id(s), description: s.description, password: Boolean(s.secret) })) } : {}),
        servers: { [name]: way.type === "http" ? { type: "http", url: way.url, ...bearer(way, show) } : { type: "stdio", command: way.runner, args: command(way, values).slice(1), ...env(way, show) } },
      }),
    },
    note: asked.length ? "VS Code asks for the key the first time, and keeps it for you." : undefined,
    remove: "Delete its part of mcp.json.",
  };
};
const codex: Make = (name, way, values) => {
  const asked = secretsOf(way).filter((s) => s.required !== false);
  const list = (items: string[]) => `[${items.map((i) => JSON.stringify(i)).join(", ")}]`;
  return {
    client: "Codex",
    steps: ["Add this to the file. Codex and ChatGPT's desktop app share it."],
    file: {
      path: "~/.codex/config.toml",
      text: [`[mcp_servers.${name}]`, ...(way.type === "http"
        ? [`url = ${JSON.stringify(way.url)}`, ...(way.token ? [`bearer_token_env_var = ${JSON.stringify(way.token.name)}`] : [])]
        : [`command = ${JSON.stringify(way.runner)}`, `args = ${list(command(way, values).slice(1))}`, ...(asked.length ? [`env_vars = ${list(asked.map((s) => s.name))}`] : [])])].join("\n"),
    },
    note: asked.length ? "Codex reads the key from an environment variable. Set it before you start Codex." : undefined,
    remove: `codex mcp remove ${name}`,
  };
};
const other: Make = (name, way, values) => ({
  client: "Another client",
  steps: [way.type === "http" ? "Any client that supports remote MCP servers over Streamable HTTP can use this address." : "Any client that can start local MCP servers can use this command."],
  command: way.type === "http" ? way.url : command(way, values).map(quote).join(" "),
  note: secretsOf(way).length ? `It also needs: ${secretsOf(way).map((s) => s.name).join(", ")}. Look in the client's own instructions for where to put a key.` : "Each client has its own settings file. Look in its instructions for the place.",
});

const CLIENTS: Record<string, Make> = { claude, desktop, code, cursor, vscode, codex, other };
export const setups = (name: string, way: Way, values: Record<string, string> = {}): [string, Setup][] =>
  way.type === "manual" ? [] : Object.entries(CLIENTS).map(([id, make]) => [id, make(name, way, values)]);

/** What a developer fills in to submit a server. It becomes a GitHub issue that maintainers review. */
export const submissionUrl = (listing: Listing) =>
  `${REPOSITORY}/issues/new?${new URLSearchParams({ template: "mcp_server.yml", title: `Server: ${listing.name}`, listing: json(listing) })}`;
export const reportUrl = (s: Listing) =>
  `${REPOSITORY}/issues/new?${new URLSearchParams({ template: "mcp_report.yml", title: `Report: ${s.name}`, server: s.registry_name ?? s.id, version: s.version })}`;
