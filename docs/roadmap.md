# Roadmap

Done in 0.1: core, MCP over stdio and HTTP, mathematics, electronics, ngspice, OpenBench, approvals,
history, the command line, and Studio.

Done in 0.2: civil and structural, mechanical, fluids and heat, control and robotics, simple 3D parts,
the hosted server, and a desktop app for Windows.

Done in 0.3: firmware projects with PlatformIO, the MCP Hub, and the first
workflows with printable reports.

Next, in this order:

1. **Workflows**: more of them, use from AI clients, and a register of which clause and edition each
   tool follows.
2. **Design**: any shape with build123d, and STEP files.
3. **Electronics**: AC analysis, KiCad rule checks through `kicad-cli`, and a circuit form in Studio.
4. **Simulation**: finite elements for solids, then flow.
5. **Electrical power**: load flow with pandapower.
6. **Robotics**: ROS 2, then Gazebo.
7. **Embedded**: flashing. It will always need approval.
8. **Hub**: reviews of community servers, and accounts if a hosted service is ever needed.
9. **Platform**: signed installers, Mac and Linux downloads, automatic updates, user accounts, and packages
   on PyPI.

The reasons for this order are in [engineering integrations](research/engineering-integrations.md).
