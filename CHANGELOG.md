# Changelog

## Website, December 2026

- One 3D world behind the whole page, from sunset into night, with traffic, boats, drones, welding, a
  computer that shows Studio and a model of the MCP Hub. The Hub page has the model too.
- Headlines, cards and numbers move. All motion stops for people who ask their device for less.
- Fixed: the scene could stop on its first frame.

## 0.3.0, December 2026

### Added

- MCP Hub, in Studio and on the website: 20 servers with what each can reach, search, categories, and
  settings for Claude, Claude Desktop, Claude Code, Cursor, VS Code and Codex.
- My connections in Studio: keep the servers that you use, and test that they answer.
- Search in the public MCP Registry, from Studio.
- Workflows in Studio: a concrete beam, a motor shaft and an LED circuit, each from one form. A run
  stops when a check fails, waits when a step needs approval, and gives a report for print or PDF.
- Forms to submit and report a server, `engimcp hub`, and a checked listing format.
- Embedded systems: inspect, check and compile PlatformIO projects, and list connected devices. It
  cannot flash a board.
- A firmware workspace in Studio, and `engimcp firmware`.

### Fixed

- **The Windows app of 0.2.0 did not contain most of EngiMCP and could not start its engine on another
  computer.** The app is now built from finished packages, and its test fails if anything is missing.
- Extreme input values are explained instead of giving an internal error.
- An open channel with a V shape (bottom width 0) works.
- The engine stops within seconds when the app closes, even if a request is stuck.
- Long text no longer overflows on a phone in the dashboard and module pages.

### Changed

- The database has two new tables, `mcp_connections` and `workflow_runs`. They are added when EngiMCP
  starts.
- Studio has a grouped menu, and a real menu on phones.
- Modules must declare `requires_engimcp = ">=0.3,<0.4"`.

## 0.2.0, December 2026

- Civil, mechanical, fluids and heat, control and robotics, and part design tools.
- The hosted server and the Windows desktop app.

## 0.1.0

- Core, MCP over stdio and HTTP, mathematics, electronics, ngspice, OpenBench, approvals and Studio.
