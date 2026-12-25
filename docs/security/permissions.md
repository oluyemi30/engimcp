# Permissions

| Permission | Default | Meaning |
| --- | --- | --- |
| compute | allow | Calculation without side effects |
| engine:run | allow | Run one known engineering program on input that EngiMCP built or checked |
| project:read | allow | Read a firmware folder that a person added. Links and private files are refused |
| project:build | ask | Compile a firmware project. PlatformIO can download packages, and those run as your user |
| artifact:write | ask | Create a file in the project store |
| network | deny | Reach the network. No tool uses this yet |
| hardware:read | ask | List serial and USB devices. No port is opened |
| hardware:write | ask | Change a device, such as flashing firmware. Can never be set to allow. No tool uses this yet |

Change one with `engimcp config set artifact:write deny`. When a tool needs several, the strictest wins.

## Approval

A call that needs approval is stored with its exact arguments and does nothing. A person approves it
in Studio or with `engimcp approvals approve <id>`, and it then runs once, with those arguments. MCP
clients have no tool for approving.

## Other protections

- Expressions are parsed into an allow-listed syntax tree. SymPy's own parser, which uses `eval`, is not used.
- SPICE lines from outside EngiMCP pass an allow-list that blocks commands and file access.
- ngspice runs in a temporary folder with limits on time, memory and file size.
- The API listens on this computer only, unless you supply a TLS certificate. Every route except
  `/health` needs the token, and the `Host` and `Origin` headers are checked.
- Unexpected errors go to the log. The caller sees a generic message.
- Module changes, approvals, refusals and created files are written to the audit log.

## Known limits

- **A program with your user account's access can bypass all of this.** An AI agent that also has a
  shell can run `engimcp approvals approve`, or read the token. Approval protects against clients that
  only have MCP.
- A trusted module runs in the EngiMCP process. Its declared permissions are checked, but it is not
  sandboxed. Installing any Python package can also run code. Review it before you install it.
- A firmware build runs PlatformIO and its packages as your user, without a sandbox. Approve builds only
  for projects that you trust. See [decision 0006](../architecture/decisions/0006-firmware-without-flashing.md).
- Secrets in source code are hidden when their name gives them away. Others are not.
- `engine:run` starts ngspice as your user. There is no container or system-call filter.
- Arguments and results are stored unencrypted in the data folder. Do not put secrets in tool input.
- `engimcp config` changes are not in the audit log.
- There is one user and one token.
