# Engineering integrations

Checked on 25 December 2026. Versions come from PyPI and each project's Git tags. Licenses come from
each project's own license file or package metadata, except where a note says otherwise. This is an
engineering assessment and not legal advice.

EngiMCP is Apache 2.0. A program under the GPL can be **run** as a separate program. Its code must not
be **copied or linked** into EngiMCP.

## Matrix

| Project | Latest seen | License | Interface | Existing MCP server | Difficulty | Safe to expose | Plan |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [OpenBench](https://github.com/shuvamk/openbench) | 0.1.0 | Apache-2.0 | MCP | Built in | Low | Yes | **Done** |
| [ngspice](https://ngspice.sourceforge.io) | 47 | Mostly Modified BSD, some files differ | CLI, shared library | Community, one is GPL-3.0 | Low | With checked input | **Done** |
| [NumPy](https://github.com/numpy/numpy), [SciPy](https://github.com/scipy/scipy), [SymPy](https://github.com/sympy/sympy), [Pint](https://github.com/hgrecco/pint) | 2.5.5, 1.18.1, 1.14.0, 0.26.2 | BSD family | Python | Not needed | Low | Yes, but not SymPy's text parser | **Done** |
| [PlatformIO](https://github.com/platformio/platformio-core) | 6.2.0 | Apache-2.0 | CLI | Community, several | Medium | Builds run project scripts. Flashing needs approval | 1 |
| [KiCad](https://gitlab.com/kicad/code/kicad) | 10.0.9 | GPL-3.0 or later | `kicad-cli`, IPC API | Community, many | Medium | Rule checks and exports, yes | 2 |
| [build123d](https://github.com/gumyr/build123d) | 0.15.0 | Apache-2.0 | Python | Not checked | Medium | Fixed shapes, yes. Not client scripts | 3 |
| [OpenSCAD](https://github.com/openscad/openscad) | 2026.11 RC1 | GPL-2.0, with a CGAL exception | CLI | Community | Low | With checked input | 3 |
| [FreeCAD](https://github.com/FreeCAD/FreeCAD) | 26.3 | LGPL-2.1 | Python, command line | Community, several | High | Many servers run Python from the client. EngiMCP must not | 4 |
| [PyNite](https://github.com/JWock82/Pynite) | 3.4.0 | MIT | Python | Not checked | Low | Yes | 5 |
| [pandapower](https://github.com/e2nIEE/pandapower) | 3.5.6 | BSD | Python | Not checked | Low | Yes | 5 |
| [ROS 2](https://github.com/ros2/ros2) | Lyrical Luth, supported to May 2031 | Core packages Apache-2.0, others vary | Python, CLI | Community, several | High | Reading, yes. Publishing can move a robot | 6 |
| [Gazebo](https://github.com/gazebosim/gz-sim) | gz-sim 10.8.0 | Apache-2.0 | CLI, transport | Community | High | Yes, in a simulator only | 7 |
| [RDKit](https://github.com/rdkit/rdkit) | 2026.9.3 | BSD-3-Clause | Python | Not checked | Low | Yes | Later |
| [Open Babel](https://github.com/openbabel/openbabel) | 3.2.1 | GPL-2.0 | CLI | Not checked | Low | As a separate program only | Prefer RDKit |
| [DWSIM](https://github.com/DanWBR/dwsim) | 52.0.11 | GPL-3.0 (not confirmed at source) | .NET automation | Not checked | High | Not assessed | Later |
| [OpenSees](https://github.com/OpenSees/OpenSees) | 3.8.0 | **Restricted, not open source** | Tcl, Python | Not checked | Medium | Not assessed | **Do not include** |

All of these run locally. All appear to be maintained: each has a 2025 or 2026 release, or a current
release tag. NumPy, SciPy, SymPy, Pint, PyNite, pandapower, RDKit, KiCad, OpenSCAD, FreeCAD, ngspice
and PlatformIO support Linux, macOS and Windows. ROS 2 and Gazebo work best on Ubuntu. Only the
entries marked Done were run for this report.

## Findings that change the plan

**OpenSees cannot be a dependency.** Its copyright file lets non-profit, educational and research users
redistribute it for noncommercial purposes, and limits everyone else to internal use. Posts on the
project's forum disagree about paid engineering work. PyNite (MIT) covers frames and trusses. A user
who has OpenSees could connect it as a separate module later.

**RDKit is a better start than Open Babel** for chemistry, because its license allows direct use.

**Write adapters, and do not adopt community MCP servers.** Their quality and licenses vary, and several
let the client run arbitrary code, which EngiMCP does not allow.

## Order

PlatformIO comes first. It has a permissive license and a stable command line, and it opens the
embedded discipline. KiCad follows, because it completes the circuit workflow that 0.1 starts. Simple
CAD and structural libraries give the most new ability for the least work after that. ROS 2 and Gazebo
come last, because they need the largest installation and the most care around hardware.
