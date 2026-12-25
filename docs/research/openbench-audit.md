# OpenBench audit

Commit `bb0af57a7df558d62d3f9f2ff16b07989f501293` of <https://github.com/shuvamk/openbench>, audited on
25 December 2026 on Linux with Node.js 22.24.

## Summary

OpenBench is healthy and well tested. Its schematic format, component library, rule checks and
netlist compiler are worth using. **Its MCP servers do not simulate anything: they always return
waveforms from a mock.** EngiMCP therefore uses OpenBench for schematics, and runs ngspice itself.

## What was run

| Check | Result |
| --- | --- |
| `npm ci` | Works |
| `npx vitest run` | 1,119 of 1,119 tests in 109 files pass. The README says 525 |
| `npm run build -w apps/web` | Works |
| `node build.mjs` in each MCP package | All four servers build |
| `npm run lint` | Fails: `CLAUDE.md` documents it, but there is no such script |
| `npm audit --omit=dev` | 17 known vulnerabilities, 3 of them critical |

The checkout was not modified. Builds ran in a copy.

## README claims against the code

| Claim | Finding |
| --- | --- |
| Next.js app with a schematic editor | True. It builds, and its component tests pass. It was not tested by hand |
| Interchange format | True. Six document types, version 0.1.1, validated with Zod |
| ngspice simulation | True in the browser, through WebAssembly. Not on the MCP servers |
| KiCad import and export | Partial: flat, single-sheet schematics, with no KiCad program involved |
| PlatformIO and virtual ESP32 | Partial. Builds need a local `pio`. The virtual device loop is not finished |
| MCP servers | True: four servers, 19 tools |
| 17 parts | Out of date. The registry has 32 |

## The mock simulator

`packages/mcp-openbench/src/tools.ts` and `packages/mcp-sim-ngspice/src/server.ts` both construct
`new MockBackend()`. The tool descriptions say so, but the returned document has `"engine": "ngspice"`
and nothing in it marks the data as synthetic. A client that reads only the result would take it for a
real simulation. The repository does contain two adapters for the ngspice program, but its own status
page says that a run against a real binary is still pending.

## MCP servers

| Server | Tools |
| --- | --- |
| mcp-openbench | create_project, list_registry, add_instance, connect, set_param, remove_instances, validate_schematic, compile_netlist, run_simulation, read_waveform |
| mcp-sim-ngspice | build_deck, run_simulation, validate |
| mcp-kicad | import_schematic, export_schematic, validate |
| mcp-firmware-platformio | generate_ini, build_firmware, generate_machine_config |

They are stateless and use stdio only. They return JSON as text, without output schemas.

## What EngiMCP does with it

| Used through MCP | Stays in OpenBench | Built in EngiMCP |
| --- | --- | --- |
| Component registry, schematic editing, rule checks, netlist compiler, KiCad export | Editor, live mode, lessons, browser simulation | Simulation in ngspice, calculations, units, permissions, history, Studio |

No OpenBench source code was copied, modified or bundled.

## Risks

- **It changes quickly and is built by AI agents without human review**, by its own account. EngiMCP
  names a tested commit and checks for the tools it needs at each connection.
- The packages are not on npm as far as this audit saw, so users must clone and build.
- The format may change before version 1.0.
- Its dependency vulnerabilities apply to a user's checkout. EngiMCP does not start its web app.

## License

Apache 2.0, the same as EngiMCP. There is no NOTICE file. As nothing is copied, the only duty EngiMCP
takes on is honest attribution, which is in [NOTICE](../../NOTICE). If code is ever copied, keep its
license and copyright notices and mark the changed files.
