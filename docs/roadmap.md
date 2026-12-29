# Roadmap

Done in 0.1: core, MCP over stdio and HTTP, mathematics, electronics, ngspice, OpenBench, approvals,
history, the command line, and Studio.

Done in 0.2: civil and structural, mechanical, fluids and heat, control and robotics, simple 3D parts,
the hosted server, and a desktop app for Windows.

Done in 0.3: firmware projects with PlatformIO, the MCP Hub, and the first
workflows with printable reports.

Done in desktop app 0.4: logic gates, flip-flops, the circuit board, floor plans, moving simulations, step-by-step working, drawing a beam, electrical power, building
materials, laboratory data, the Ask box, lessons and worksheets. The state of every area is in the
[assessment](assessment.md).

Next, in this order:

0. **Learning and simulation**: saved boards in projects, several floors and roofs in floor plans, and
   more moving simulations.
1. **Workflows**: more of them, use from AI clients, and a register of which clause and edition each
   tool follows.
2. **Design**: assemblies and drawings of parts, DWG, and a tool that lets an AI measure a CAD file. Opening and measuring CAD files, and designing one part with STEP files, are done in Studio.
3. **Electronics**: AC analysis, and KiCad rule checks through `kicad-cli`.
4. **Simulation**: finite elements for solids, then flow.
5. **Electrical power**: load flow with pandapower.
6. **Robotics**: more robots in the Robot Lab, then ROS 2 and Gazebo. The Robot Lab with two arms is done.
7. **Embedded**: flashing. It will always need approval.
8. **Hub**: reviews of community servers, and accounts if a hosted service is ever needed.
9. **Platform**: signed installers, Mac and Linux downloads, automatic updates, user accounts, and packages
   on PyPI.

The reasons for this order are in [engineering integrations](research/engineering-integrations.md).
