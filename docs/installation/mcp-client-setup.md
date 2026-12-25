# MCP client setup

## The hosted server

Use `https://engimcp.vercel.app/mcp` as a remote MCP server (streamable HTTP, no sign-in).

- **Claude:** Customize > Connectors > Add custom connector. On Team and Enterprise plans an owner
  adds it first.
- **Claude Code:** `claude mcp add --transport http engimcp https://engimcp.vercel.app/mcp`

It has every tool that needs neither files nor OpenBench. It saves no inputs or results, and has limits on
request size and rate. It is a free service without an uptime promise.

## On the same computer

```bash
uv run engimcp connect client
```

This prints a configuration in the `mcpServers` format that many clients share. Paste it into your
client's MCP settings and restart the client. To keep a project's history separate, add
`"--project", "<project id>"` after `"mcp"`. The id is in the project's address in Studio.

Then ask: "Calculate the resistor required to run an LED from 12 V, assuming a 2 V forward voltage and
20 mA."

## Over HTTP

Run `engimcp start`. The endpoint is `http://127.0.0.1:8765/mcp`. Send the contents of
`~/.engimcp/api_token` as a bearer token.

To listen beyond your computer, you must supply a certificate and name the host:

```bash
engimcp start --host 0.0.0.0 --tls-cert cert.pem --tls-key key.pem --allowed-host eng.example.com
```

There is one token and no user accounts, so anyone who has it can use everything, approvals included.

## If something is wrong

`engimcp doctor` checks modules and programs, and `engimcp logs` shows recent errors.

## Other servers, and other clients

The [MCP Hub](https://engimcp.vercel.app/hub/) makes settings for Claude, Claude Desktop, Claude Code,
Cursor, VS Code and Codex. Each uses its own file and its own way to keep a key out of that file, so do
not copy settings from one client to another.
