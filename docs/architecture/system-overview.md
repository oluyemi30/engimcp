# System overview

EngiMCP is a modular monolith. One Python process holds the core, and the MCP servers, API and
command line are thin layers over the same `Platform` object.

| Component | Where | Job |
| --- | --- | --- |
| Engineering SDK | `packages/engineering-sdk` | The module contract, units and result envelope |
| Module registry | `core/.../registry.py` | Finds modules, checks trust, compatibility and dependencies |
| Execution manager | `core/.../execution.py` | Validates, authorises, runs, times out and records each call |
| Validation | Pydantic models and each tool's `checks` | Checks input shape and units, then the result |
| Permissions | `core/.../config.py`, `execution.decide` | Allow, ask or deny |
| Projects and artifacts | `core/.../platform.py`, `artifacts.py` | History and generated files |
| Database | `core/.../storage` | SQLAlchemy models and Alembic migrations |
| MCP gateway | `core/.../gateway.py` | Exposes enabled modules over MCP |
| Adapters | `integrations/*` | ngspice and OpenBench |
| API, command line, Studio | `services/api`, `apps-cli`, `apps/studio` | Ways in |

## One call

1. The gateway, API or command line passes a tool name and arguments to the execution manager.
2. The registry finds the tool. A tool in a module that is off or untrusted does not exist.
3. Pydantic validates the arguments, including units. A mistake is recorded and returned.
4. The strictest permission decides. `ask` stores the call and stops until a person approves it.
5. The tool runs with a time limit. Isolated tools run in a child process with memory limits.
6. The result, its checks and its origin are stored and returned.

## Storage

SQLite in write-ahead mode, in `~/.engimcp`, or the folder in `ENGIMCP_HOME`. Generated files sit
next to it, named by id. An MCP server started by an AI client and the API share the same file, so
Studio shows both. Tests confirm that the schema compiles for PostgreSQL. Running on PostgreSQL is
not supported yet.

These tables exist: workspaces, projects, tool_executions, artifacts, module_states, audit_logs. The
original brief also lists users, members, jobs, connections and API credentials. They are left out
until a feature uses them, because unused tables only add migrations. Workspaces and foreign keys are
in place, so users can be added without moving data.
