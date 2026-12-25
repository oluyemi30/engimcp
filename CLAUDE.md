# EngiMCP developer guide

## Layout

| Path | What it is |
| --- | --- |
| `packages/engineering-sdk` | Contracts, units and the result envelope. Modules depend on this and nothing else in EngiMCP |
| `packages/hub` | The MCP Hub: listing format, listings, search, connection tests |
| `core` | Workflows, registry, execution, permissions, storage, MCP gateway |
| `modules/*` | Disciplines, one package each, found through the `engimcp.modules` entry point |
| `integrations/*` | Adapters for external programs |
| `services/api`, `apps-cli`, `apps/studio` | HTTP API, command line, web workspace |
| `services/api/.../public.py` | The hosted MCP server. Only read-only tools; it must never store inputs |
| `apps/desktop` | The Electron app. It bundles Python, the engine and Studio. Push `release/vX.Y.Z` to publish |
| `apps/site` | The public website, hosted on Vercel, which forwards `/mcp` to the hosted server. It must only claim what works, and mark plans as plans |
| `tests` | `unit`, `integration` (real engines), `contract` (MCP, CLI, mocks), `security` |

## Commands

```bash
uv sync
uv run pytest                      # real-engine tests skip when the engine is missing
ENGIMCP_REQUIRE_ENGINES=1 ENGIMCP_OPENBENCH_PATH=<built checkout> uv run pytest   # nothing skips
ENGIMCP_PLATFORMIO_PATH=<pio> ENGIMCP_BUILD_FIRMWARE=1 uv run pytest -m firmware   # compiles, needs the PlatformIO registry
uv run ruff check .
uv run mypy packages/*/src core/src modules/*/src integrations/*/src services/api/src apps-cli/src
cd apps/studio && npm run typecheck && npm run lint && npm test && npm run build && npm run e2e
```

New migration, after changing `core/src/engimcp_core/storage/models.py`:
`uv run python scripts/new_migration.py "what changed"`

## Rules

- Never claim a result is measured or physically verified. `Validation.physically_verified` is fixed to false.
- A `Check` must be able to fail. Do not add one that only restates the formula.
- Text from a client never reaches `eval`, a shell, a file path or a SPICE deck without an allow-list.
- Never call OpenBench's `run_simulation`: upstream uses a mock there (ADR 0003).
- A listing in `packages/hub` needs facts from its source. Never mark one `verified` without a real code review (ADR 0007).
- The desktop engine is installed from wheels. A link to the source works here and nowhere else.
- EngiMCP never starts a third-party server without a person who agreed to the exact command.
- Nothing may flash a board. Every PlatformIO command names its own targets (ADR 0006).
- Tests that replace an external program carry the `mocked` marker.
- Input that can make work unbounded needs `isolated=True`, which runs the tool in a killable process.
- Synchronous handlers without `isolated` run in a thread that cannot be killed, so they must be bounded.
- Never commit secrets, databases or build output. Never publish or deploy without the owner's approval.

## Continue here

Done in 0.3: firmware, the MCP Hub, and workflows with printable reports. Next, from the product brief:

1. More workflows, and `run_workflow` for AI clients. Definitions are in `core/.../workflows.py`.
2. A standards register: which clause and edition each tool follows, without copying the text.
3. A code review of a community server, so that the first listing can be `verified`.
4. AC analysis, then build123d with STEP, KiCad rule checks and pandapower.

Not verified: the live MCP Registry search was tested only with replies in its documented shape.
Accounts and cloud workspaces do not exist (docs/architecture/cloud-connections.md).

## Workflow

Work on `feature/<name>` branches, use conventional commits, and write tests with the code. Record
significant decisions in `docs/architecture/decisions`. Keep OpenBench in its own checkout and never
edit it from here.
