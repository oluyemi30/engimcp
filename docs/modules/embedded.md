# Embedded systems

Works with [PlatformIO](https://platformio.org) projects. Install PlatformIO Core 6 first. EngiMCP
finds it on the PATH, or where the VS Code extension puts it. Otherwise, set the path:
`engimcp config set platformio_path <path>`.

## Use it

1. Add a folder that has a `platformio.ini`: open Firmware in Studio, or run
   `engimcp firmware add <folder>`.
2. Ask your AI client to check the project, or open it in Studio.
3. Start a build. It waits for your approval, in Studio or with `engimcp approvals approve <id>`.
4. Upload the firmware yourself, with `pio run -t upload`. EngiMCP does not do this.

## Tools

| Tool | What it does | Approval |
| --- | --- | --- |
| `inspect_firmware_projects` | Lists the added projects and the PlatformIO version | No |
| `inspect_firmware_project` | Boards, frameworks, libraries, flags and source files, as PlatformIO resolves them | No |
| `inspect_firmware_source` | Reads one source file | No |
| `validate_firmware_project` | Finds mistakes without compiling | No |
| `generate_firmware` | Compiles one environment. Gives errors by line, memory use, and the firmware files | Yes |
| `inspect_devices` | Lists serial ports and USB devices. Opens none | Yes |

## Limits

- The checks read the code with simple patterns. They do not replace the compiler.
- The first build downloads a compiler. It is stopped after ten minutes, and a second build continues
  with what was downloaded.
- Libraries and platforms without a fixed version can change between builds. The checks point them out.
- One build runs at a time in each project.
- A build does not show that the firmware works on the board.

Security decisions are in [decision 0006](../architecture/decisions/0006-firmware-without-flashing.md).
