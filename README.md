# EngiMCP: Engineering Without Boundaries

[Website](https://www.engimcp.space) | [Quick start](#quick-start) | [Roadmap](docs/roadmap.md) | [Contributing](CONTRIBUTING.md) | [Apache 2.0](LICENSE)

EngiMCP is an open-source engineering infrastructure platform that connects AI assistants with
engineering software, calculations, simulations and hardware through a modular MCP ecosystem.

**This is an early release.** Everything listed under
"What works" is covered by automated tests. Everything else is on the [roadmap](docs/roadmap.md).

## What works

| Module | Tools | Needs |
| --- | --- | --- |
| Civil and structural | Beams, plane frames and trusses, sections, columns, concrete beams, footings, open channels, materials for concrete and block walls | Nothing extra |
| Electrical power | Solar and battery systems, cable size and voltage drop, AC power and power factor, transformers | Nothing extra |
| Mechanical | Stress, shafts, fatigue, springs, gears, bolts, pressure vessels, vibration | Nothing extra |
| Optics | Image position, size and orientation for one or more thin lenses | Nothing extra |
| Fluids, heat and process | Pipe flow, wall heat loss, heat exchangers, compressible flow, reactors | Nothing extra |
| Control and robotics | Transfer functions with PID feedback, arm position and joint angles | Nothing extra |
| Parts and floor plans | Plates, flanges, brackets and gears as STL and DXF files, and preliminary floor plans with elevations and a 3D model | Nothing extra. Not on the hosted server |
| Embedded systems | Inspect, check and compile firmware projects, list connected devices. It does not flash boards | [PlatformIO](https://platformio.org). Compiling is tested with an Arduino Uno project. Not on the hosted server |
| Mathematics | Unit conversion, expressions, symbolic algebra and calculus, equations, roots, integrals, matrices, function plots, curve fits for laboratory data | Nothing extra |
| Electronics | Ohm's law, power, dividers, LED resistors, resistor networks, capacitors, RC circuits, DC circuit analysis, logic gates, flip-flops and counters, simulation of diodes, transistors and op-amps over time and frequency | [ngspice](https://ngspice.sourceforge.io/download.html), for simulation only |
| OpenBench | Schematic generation, rule checks, simulation, KiCad export | An [OpenBench](https://github.com/shuvamk/openbench) checkout, and ngspice for simulation |

In Studio, workflows run several tools in order and give a report that you can print or save as a PDF:
a reinforced concrete beam, a motor shaft and an LED circuit.

Most calculations show their working: each formula, the numbers put in, and what comes out. Studio also has:

- an Ask box that finds the right tool from a plain question and fills in the values. It uses fixed rules, not
  an AI, so it needs no key and costs nothing
- a part designer: build a 3D part in steps, change any number later, and save it as STEP or STL
- a page that opens and measures CAD files: STEP, IGES, BREP, STL, OBJ, 3MF and DXF. The files stay on your computer
- boards for circuits, logic gates and flip-flops, beams and floor plans: draw, drag and run
- moving simulations of gears, a robot arm, a PID controller, a spring and a thrown ball
- a Robot Lab: two real robot arms in a physics engine, with gravity, grip and motor loads. It does not control a real robot
- short lessons with sliders and practice problems, a formula library, and worksheets with a marking scheme
- an accuracy page that compares the tools with published answers

You can use the tools from any MCP client, from the command line, or in EngiMCP Studio, a web
workspace that runs on your computer.

## Find other MCP servers

The [MCP Hub](https://www.engimcp.space/hub/) lists servers for CAD, electronics, robotics and software
work, says what each can reach, and gives the settings for your AI client. EngiMCP Studio has the same
list, and can also test a connection. Community servers are marked "Not reviewed" until a maintainer has
read their code. [Submit one](docs/modules/publishing.md), or read about
[servers from other people](docs/security/third-party-servers.md).

## Download the desktop app

Get it for Windows 10 or 11 from the [latest release](https://github.com/oluyemi30/engimcp/releases/latest).
It has every tool, needs nothing else installed (except ngspice for circuit simulation), and can give
its tools to Claude Desktop. It is not signed with a paid certificate, so the first start shows a
warning: the release page says what to do.

## Add it to Claude

The hosted server has 49 calculation tools, ngspice included. There is no account.

1. In Claude, open [Customize > Connectors](https://claude.ai/customize/connectors) and choose
   **Add custom connector**.
2. Name it EngiMCP and enter `https://www.engimcp.space/mcp`. Leave the sign-in fields empty.

For Claude Code: `claude mcp add --transport http engimcp https://www.engimcp.space/mcp`

The server does not save what you send, but requests do pass through its hosting provider. Run
EngiMCP on your own computer for confidential work, projects, history, schematics and KiCad export.

## Quick start

You need Python 3.11 or later, [uv](https://docs.astral.sh/uv/), and Node.js 22 or later for Studio.

```bash
git clone https://github.com/oluyemi30/engimcp.git
cd engimcp
uv sync
uv run engimcp init
uv run engimcp doctor
uv run engimcp run calculate_resistor_value \
  '{"supply_voltage": "12 V", "led_forward_voltage": "2 V", "led_current": "20 mA"}'
```

The last command returns 500 Ω, the next standard value (510 Ω), and the assumptions and warnings
that go with them.

To use it from an AI assistant, print the configuration and paste it into the client's MCP settings:

```bash
uv run engimcp connect client
```

To open Studio:

```bash
uv run engimcp start --detach
cd apps/studio && npm ci && npm run build && npm start    # http://localhost:3000
```

More detail: [local development](docs/installation/local-development.md) and
[MCP client setup](docs/installation/mcp-client-setup.md).

## How it fits together

```mermaid
flowchart LR
  client[AI assistant] -->|MCP over stdio or HTTP| gateway[MCP gateway]
  studio[EngiMCP Studio] -->|HTTP| api[API]
  cli[Command line] --> exec
  gateway --> exec[Execution manager]
  api --> exec
  exec --> policy[Validation and permissions]
  exec --> registry[Module registry]
  exec --> db[(SQLite)]
  registry --> maths[Mathematics]
  registry --> electronics[Electronics]
  registry --> more[Civil, mechanical, fluids, control, design]
  registry --> bench[OpenBench adapter]
  electronics --> ngspice[ngspice]
  bench -->|MCP| openbench[OpenBench]
  bench --> ngspice
```

## Results you can check

Every tool returns the same envelope: the result, units, method, assumptions, warnings, the checks
that ran, and whether the value was calculated, generated, simulated or inspected. The field
`physically_verified` is always false. A calculation or a simulation is not a test on hardware, and
EngiMCP results are not a substitute for a qualified engineer's review.

## Safety

- No tool runs shell commands. Tools read only the firmware folders that you add yourself.
- Creating a file needs a person's approval. An AI client cannot approve its own request.
- Third-party modules do not load until you trust them.

See [permissions](docs/security/permissions.md) for the model and its limits.

## Website

The public site is a Vite page in `apps/site`: `npm ci`, then `npm run dev`. It forwards `/mcp` to the
hosted server, which is built from `Dockerfile.vercel`.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), and [how to write a module](docs/modules/module-development.md).
Licensed under [Apache 2.0](LICENSE). Third-party attributions are in [NOTICE](NOTICE).
