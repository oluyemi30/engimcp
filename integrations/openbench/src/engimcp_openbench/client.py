"""Talks to the OpenBench MCP servers over stdio. No OpenBench source is copied here."""

from __future__ import annotations

import json
import logging
import shutil
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from engimcp_sdk import (
    EngineeringError,
    EngineFailedError,
    EngineUnavailableError,
    InvalidInputError,
)
from mcp import Client
from mcp.client.stdio import StdioServerParameters

log = logging.getLogger(__name__)

#: The upstream commit this adapter was written and tested against.
TESTED_COMMIT = "bb0af57a7df558d62d3f9f2ff16b07989f501293"
SERVERS = {"openbench": "packages/mcp-openbench", "kicad": "packages/mcp-kicad"}
REQUIRED_TOOLS = {
    "openbench": {"create_project", "list_registry", "add_instance", "connect",
                  "validate_schematic", "compile_netlist"},
    "kicad": {"export_schematic"},
}


def locate(settings: Mapping[str, str], server: str) -> tuple[str, Path, Path]:
    configured = settings.get("openbench_path", "")
    if not configured:
        raise EngineUnavailableError(
            "OpenBench is not connected. Run: engimcp connect openbench <path to a checkout>")
    root = Path(configured).expanduser().resolve()
    entry = root / SERVERS[server] / "dist" / "server-cli.js"
    if not entry.is_file():
        raise EngineUnavailableError(
            f"the OpenBench '{server}' server is not built. In the OpenBench checkout run "
            f"'npm ci', then 'npm run build -w {SERVERS[server]}'")
    node = shutil.which("node")
    if not node:
        raise EngineUnavailableError("Node.js 20 or later is needed to run OpenBench")
    return node, root, entry


class OpenBench:
    def __init__(self, client: Client) -> None:
        self._client = client

    async def tools(self) -> set[str]:
        return {t.name for t in (await self._client.list_tools()).tools}

    async def call(self, tool: str, arguments: dict[str, Any]) -> dict[str, Any]:
        """Call a tool and unwrap OpenBench's ``{ok, data | errors}`` reply."""
        reply = await self._client.call_tool(tool, arguments)
        text = next((c.text for c in reply.content if c.type == "text"), "")
        if reply.is_error:
            raise EngineFailedError(f"OpenBench {tool} failed: {text[:500]}")
        try:
            body = json.loads(text)
        except json.JSONDecodeError as exc:
            raise EngineFailedError(f"OpenBench {tool} sent a reply that is not JSON") from exc
        if not isinstance(body, dict) or "ok" not in body:
            raise EngineFailedError(f"OpenBench {tool} sent an unexpected reply")
        if not body["ok"]:
            errors = body.get("errors") or []
            raise InvalidInputError("OpenBench rejected the request: " + "; ".join(
                f"{e.get('path') or 'document'}: {e.get('message')}" for e in errors[:5]))
        return body


@asynccontextmanager
async def connect(settings: Mapping[str, str], server: str = "openbench",
                  ) -> AsyncIterator[OpenBench]:
    node, root, entry = locate(settings, server)
    parameters = StdioServerParameters(command=node, args=[str(entry)], cwd=str(root))
    failure: EngineeringError | None = None
    try:
        async with Client(parameters, read_timeout_seconds=30) as client:
            # The client's task groups would wrap our own errors, so carry them out by hand.
            try:
                bench = OpenBench(client)
                missing = REQUIRED_TOOLS[server] - await bench.tools()
                if missing:
                    raise EngineFailedError(
                        f"this OpenBench version lacks: {', '.join(sorted(missing))}. "
                        f"EngiMCP was tested with commit {TESTED_COMMIT[:7]}")
                yield bench
            except EngineeringError as exc:
                failure = exc
    except Exception as exc:
        if failure is None:
            log.warning("OpenBench connection failed", exc_info=True)
            raise EngineFailedError("the connection to OpenBench failed; see the EngiMCP log"
                                    ) from exc
    if failure is not None:
        raise failure
