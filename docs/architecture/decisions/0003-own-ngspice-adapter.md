# 0003: Simulate in our own ngspice adapter

Accepted, December 2026.

OpenBench's MCP servers always use a mock simulator (see the [audit](../../research/openbench-audit.md)),
so their waveforms are synthetic. EngiMCP uses OpenBench to write, check and compile schematics, then
runs the compiled netlist in ngspice itself. Netlist lines pass an allow-list first, because ngspice
decks can run commands and read files.

ngspice compiled to WebAssembly (the `eecircuit-engine` package, MIT) also ran correctly in Node.js
during the audit. It is an option for computers where ngspice is hard to install.
