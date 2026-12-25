# Roadmap

Done in 0.1: core, MCP over stdio and HTTP, mathematics, electronics, ngspice, OpenBench, approvals,
history, the command line, and Studio.

Next, in this order:

1. **Embedded**: PlatformIO project inspection and builds, then device detection. Flashing comes last,
   and always needs approval.
2. **Electronics**: AC analysis, KiCad rule checks through `kicad-cli`, and a circuit form in Studio.
3. **Mechanical**: parametric models with build123d or OpenSCAD, and basic mechanics.
4. **Civil and electrical power**: PyNite frames and pandapower networks.
5. **Robotics**: transforms and kinematics first, then ROS 2, then Gazebo.
6. **Platform**: optional chat in Studio, multi-step workflows, user accounts, PostgreSQL, macOS and
   Windows testing, packages on PyPI, and an evaluation of a graphical installer.

The reasons for this order are in [engineering integrations](research/engineering-integrations.md).
