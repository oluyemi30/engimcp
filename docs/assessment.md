# Assessment, 26 December 2026

What works, what is partial and what is missing, against the product brief. "Works" means that automated
tests cover it. A page alone does not count.

## Works

| Area | What there is |
| --- | --- |
| Calculations | 48 tools for civil, mechanical, electrical, electronics, fluids, heat, chemical, control, robotics, aerospace and mathematics, with units, assumptions, warnings and checks. Most show their working |
| Simulation | ngspice circuits, logic gates, beams and frames, vibration, control loops |
| Finding the right tool | Ask, with fixed rules. In an AI app, the AI chooses the tools |
| Learning | Lessons with sliders, quizzes, practice with hints, worksheets with a marking scheme, formulas in plain words |
| Measurements | Curve fits, unusual points, comparison with theory |
| Design files | Plates, flanges, brackets and gears as STL and DXF. Schematics through OpenBench, with KiCad export |
| Firmware | Inspect, check and compile PlatformIO projects. No flashing |
| MCP | Tool schemas, resources, prompts, approval, history, a hosted server, the Hub, and modules that plug in |

## Partial

| Area | What is missing |
| --- | --- |
| Projects | They keep results and files. They have no notes, status, versions or saved boards |
| Workflows | Three: a concrete beam, a motor shaft and an LED circuit |
| Digital logic | No flip-flops, counters or timing |
| Analogue circuits | Simulated from a list of parts. There is no drawing board, AC sweep, or transistor and op-amp parts |
| Teaching | No lecture notes or lesson plans, and progress is not kept |
| Nigerian use | Naira, 50 Hz, 230 and 415 V, and 450 by 225 mm blocks. No price feed and no Nigerian code, because no traceable source is connected |
| Standards | Four tools use values from a standard. The accuracy page says which |

## Missing

| Area | Why |
| --- | --- |
| Reading photos, drawings and diagrams | It needs an AI model that can see. It works today only through an AI app that is connected to EngiMCP |
| An assistant inside Studio | Left out on purpose for now. A free model on the person's own computer is the plan |
| Floor plans, elevations and 3D buildings | Not started |
| Finite elements, flow and robot simulation | CalculiX, OpenFOAM, Gazebo and MuJoCo are not connected |
| Circuit boards | KiCad does this. EngiMCP hands it the schematic |
| Accounts and shared projects | Studio is for one person on one computer, so there is no data of other users to keep apart |

## Fixed while writing this

- Results gave a method in one line, which was too little to learn from.
- Lists of numbers had to be typed as JSON.
- Beams had to be typed as JSON.
