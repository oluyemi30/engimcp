# Changelog

## Unreleased

### Added

- Optics: `calculate_lens_image` finds where one or more thin lenses form an image, its size and which
  way up it is. It uses ray matrices and is checked lens by lens.
- A lesson on how a lens makes a picture.
- The tests compare the lens tool with RayTracing by DCC-Lab. It is used in tests only.

## Desktop app 0.7.0, December 2026

### Added

- Design a part, in Studio: build a 3D part from steps with OpenCascade, on this computer. Shapes,
  outlines, spun shapes, holes, rounded and bevelled edges, hollow parts and mirror images. Each step
  can be changed later. The volume is exact. Parts save as STEP and STL, and designs as a file.
- A lesson on why a tube beats a rod.

### Changed

- The desktop app opens Studio at the same local address each time when it can, so that a design is
  still there after the app closes.

### Fixed

- The Robot Lab still said that the arm was holding the block after the block had slipped out.

## Desktop app 0.6.0, December 2026

### Added

- Robot Lab in Studio: an SO-ARM100 and a Franka Panda in the MuJoCo physics engine, on this computer.
  Move each joint or the hand, pick up and stack blocks, change their weight and surface, change
  gravity, or switch the motors off. A graph compares each motor with the weight worked out by hand.
- A lesson on why a robot arm tires when it reaches out.

## Desktop app 0.5.0, December 2026

### Added

- CAD files in Studio: opens STEP, IGES, BREP, STL, OBJ, 3MF and DXF on this computer, without sending
  them anywhere. It shows size, surface area, volume, mass, centre of mass, parts and layers, the
  diameter of a round face, distances, and a cut through the inside. For a closed shape in a DXF it
  gives area, cutting length and second moments of area. Saves STL, OBJ and SVG.
- "Measure it" on every 3D model that a tool makes.

### Fixed

- The Hub listing of the hosted server gives the current number of tools.

## Desktop app 0.4.0, December 2026

### Added

- Working on 34 tools: each formula, the numbers put in, and the value. The tests do every sum again.
- Logic gates: truth tables and the shortest form of an expression or a circuit, and a board in Studio.
- Flip-flops, a clock, counters and shift registers, with a timing diagram.
- A circuit board in Studio that runs ngspice: steady voltages, over time, or over frequency. The
  simulator also takes diodes, transistors, op-amps, and sine and square sources.
- Floor plans: drag rooms, doors and windows, and get a DXF with four elevations, a 3D model, and a
  schedule of areas and walls.
- Moving simulations: gears, a robot arm, a PID controller, a mass on a spring and a thrown ball.
- Draw a beam in Studio: drag supports and loads, then solve.
- Electrical power: solar and battery systems, cables, AC power and transformers.
- Materials for concrete and block walls. Costs use only the prices that you type in, in naira by default.
- Function plots, and curve fits for laboratory data with unusual points and a comparison with theory.
- Ask, a box that finds the tool, lesson or idea behind a plain question with fixed rules.
- Ten lessons, practice problems, worksheets with a marking scheme, and 36 formulas in plain words.
- A start page for each kind of work, and an accuracy page with 24 comparisons with published answers.
- A column from a spreadsheet can be pasted into a list of numbers.

## Desktop app 0.3.1, December 2026

- The desktop app has the light design of the website. The dashboard opens on a drawing that is built into a
  circuit board, and the camera goes to the bridge, the gears, the pump, the chip or the robot arm when you
  point at a tool. It stops while another window is in use, and it stays still for people who ask for less motion.
- Parts that you generate open in 3D, as a solid or as a drawing, with their size measured from the file.
- The file name of the installer has the version in it.
- The engine and its tools are the same as in 0.3.0.

## Website, December 2026

- A light design. The page opens with a white technical drawing that is built into a green circuit board as
  you scroll, with traffic, a bridge, a crane, gears, a robot arm, turbines and a drone on it. The bridge
  moment is worked out again for every position of the traffic.
- Realistic footage of a bridge, a lorry, gears, a pipe, a circuit board and a robot arm, with the
  calculations drawn over it. The footage is computer-generated.
- The sliders move the lorry, the robot arm and the LED. The numbers are calculated on the page.
- The footer is the edge of the finished board. Each part arrives in its own way as you scroll. Pictures
  stay still for people who ask their device for less motion.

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
