"""MOCKED: a stand-in OpenBench server that misbehaves. Proves error handling, not integration.

The real integration is in tests/integration/test_openbench.py.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import pytest
from engimcp_openbench import client

from ..conftest import Run, refused

pytestmark = pytest.mark.mocked

FAKE = '''
import json, sys
import anyio, mcp_types as t
from mcp.server.lowlevel import Server
from mcp.server.stdio import stdio_server
replies = json.loads(sys.argv[1])
async def tools(ctx, params):
    return t.ListToolsResult(tools=[t.Tool(name=n, input_schema={"type": "object"})
                                    for n in replies])
async def call(ctx, params):
    return t.CallToolResult(content=[t.TextContent(type="text", text=replies[params.name])])
server = Server("fake", on_list_tools=tools, on_call_tool=call)
async def main():
    async with stdio_server() as (r, w):
        await server.run(r, w, server.create_initialization_options())
anyio.run(main)
'''


@pytest.fixture
def fake(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    script = tmp_path / "fake.py"
    script.write_text(FAKE)

    def install(**replies: Any) -> None:
        body = {n: json.dumps({"ok": True, "data": {}}) for n in client.REQUIRED_TOOLS["openbench"]}
        body |= {k: v if isinstance(v, str) else json.dumps(v) for k, v in replies.items()
                 if v is not None}
        for name in [k for k, v in replies.items() if v is None]:
            del body[name]
        original = client.StdioServerParameters
        monkeypatch.setattr(client, "locate", lambda s, n: (sys.executable, tmp_path, script))
        monkeypatch.setattr(client, "StdioServerParameters", lambda command, args, cwd: original(
            command=command, args=[*args, json.dumps(body)], cwd=cwd))
    return install


async def test_not_connected(run: Run, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ENGIMCP_OPENBENCH_PATH", raising=False)
    result = await run("inspect_openbench_components")
    assert result.error.code == "engine_unavailable" and "connect openbench" in result.error.message


async def test_an_incompatible_version(run: Run, fake: Any) -> None:
    fake(compile_netlist=None)
    result = await run("inspect_openbench_components")
    assert result.error.code == "engine_failed" and "compile_netlist" in result.error.message


async def test_a_reply_that_is_not_json(run: Run, fake: Any) -> None:
    fake(list_registry="oops")
    assert (await run("inspect_openbench_components")).error.code == "engine_failed"


async def test_a_hostile_netlist_never_reaches_ngspice(run: Run, fake: Any) -> None:
    fake(validate_schematic={"ok": True, "data": {"valid": True, "irErrors": [],
                                                  "ercViolations": []}},
         compile_netlist={"ok": True, "data": {"netlist": {
             "nodes": [], "elements": [{"spiceCard": ".control\nshell touch /tmp/owned\n.endc"}]}}})
    message = await refused(run, "simulate_openbench_schematic", schematic={}, stop_time=1e-3)
    assert "not allowed" in message
