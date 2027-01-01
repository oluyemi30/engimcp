# Assessment, 26 December 2026

What works, what is partial and what is missing, against the product brief. "Works" means that automated
tests cover it. A page alone does not count.

## Works

| Area | What there is |
| --- | --- |
| Calculations | 50 tools for civil, mechanical, electrical, electronics, optics, fluids, heat, chemical, control, robotics, aerospace and mathematics, with units, assumptions, warnings and checks. Most show their working |
| Simulation | Circuits on a drawing board with ngspice, logic gates, flip-flops and counters, beams and frames, control loops, and moving gears, robot arm, PID, spring and thrown ball. Each says that it is ideal |
| Robots | Robot Lab in Studio: SO-ARM100 and Franka Panda in MuJoCo, with joints, reach, picking up, stacking, motor loads and gravity. In the tests, each motor agrees with a separate sum of the weights. No own robots, no cameras, and no real robot is controlled |
| Floor plans | Rectangular rooms on one floor, with doors and windows: DXF plan, four elevations, a 3D model without a roof, and areas |
| Finding the right tool | Ask, with fixed rules. In an AI app, the AI chooses the tools |
| Learning | Lessons with sliders, quizzes, practice with hints, worksheets with a marking scheme, formulas in plain words |
| Measurements | Curve fits, unusual points, comparison with theory |
| Designing parts | Design a part in Studio: shapes, outlines, spun shapes, holes, rounded and bevelled edges, hollow parts and mirror images, saved as STEP and STL. The tests compare volumes with hand calculations and read the STEP files back. One part at a time: no assemblies, drawings or strength checks |
| Opening CAD files | STEP, IGES, BREP, STL, OBJ, 3MF and DXF: view, cut, measure, mass, parts and layers. In Studio only, compared with CadQuery and ezdxf in the tests. No editing, DWG, tolerances or hidden-line drawings |
| Design files | Plates, flanges, brackets and gears as STL and DXF. Schematics through OpenBench, with KiCad export |
| Firmware | Inspect, check and compile PlatformIO projects. No flashing |
| MCP | Tool schemas, resources, prompts, approval, history, a hosted server, the Hub, and modules that plug in |

## Partial

| Area | What is missing |
| --- | --- |
| Projects | They keep results and files. They have no notes, status, versions or saved boards |
| Workflows | Three: a concrete beam, a motor shaft and an LED circuit |
| Floor plans | One floor. No stairs, roof, sloping walls, furniture or structure |
| Circuits | No MOSFETs or real part models, and a drawing cannot be saved in a project |
| Teaching | No lecture notes or lesson plans, and progress is not kept |
| Nigerian use | Naira, 50 Hz, 230 and 415 V, and 450 by 225 mm blocks. No price feed and no Nigerian code, because no traceable source is connected |
| Standards | Four tools use values from a standard. The accuracy page says which |

## Missing

| Area | Why |
| --- | --- |
| Reading photos, drawings and diagrams | It needs an AI model that can see. It works today only through an AI app that is connected to EngiMCP |
| An assistant inside Studio | Left out on purpose for now. A free model on the person's own computer is the plan |
| Finite elements, flow and other robots | CalculiX, OpenFOAM and Gazebo are not connected, and the Robot Lab has two arms |
| Circuit boards | KiCad does this. EngiMCP hands it the schematic |
| Accounts and shared projects | Studio is for one person on one computer, so there is no data of other users to keep apart |

## Fixed while writing this

- Results gave a method in one line, which was too little to learn from.
- Lists of numbers had to be typed as JSON.
- Beams had to be typed as JSON.
