"""Drives the MCP server with the official client, in memory and over real transports."""

from __future__ import annotations

import json
import os
import re
import socket
import subprocess
import sys
import threading
import time
import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx2
import pytest
import uvicorn
from engimcp_api import create_app
from engimcp_core.config import Home
from engimcp_core.gateway import build_server
from engimcp_core.platform import Platform
from engimcp_sdk import TOOL_VERBS, to_si
from mcp import Client, MCPError
from mcp.client.stdio import StdioServerParameters
from mcp.client.streamable_http import streamable_http_client

LED = {"supply_voltage": "12 V", "led_forward_voltage": "2 V", "led_current": "20 mA"}


async def test_every_tool_has_a_complete_contract(platform: Platform) -> None:
    async with Client(build_server(platform)) as client:
        tools = (await client.list_tools()).tools
    assert len(tools) == 9 + 11 + 4 + 9 + 8 + 5 + 3 + 2 + 6 + 6 + 2 + 1
    for tool in tools:
        assert tool.name.split("_")[0] in TOOL_VERBS
        assert tool.description and tool.title and tool.annotations
        assert tool.input_schema["type"] == "object"
        assert tool.input_schema["additionalProperties"] is False
        if tool.name not in ("inspect_modules", "inspect_execution"):
            assert {"status", "units", "provenance"} <= set(tool.output_schema["properties"])


def test_every_unit_and_example_can_be_read(platform: Platform) -> None:
    def quantities(schema: Any) -> Iterator[tuple[str, str]]:
        if isinstance(schema, dict):
            if "x-unit" in schema:
                found = re.search('such as "(.+)"', schema["description"])
                yield schema["x-unit"], found.group(1) if found else "1"
            for value in schema.values():
                yield from quantities(value)
        elif isinstance(schema, list):
            for value in schema:
                yield from quantities(value)

    seen = {q for r in platform.registry.ready() for t in r.tools.values()
            for q in quantities(t.input_model.model_json_schema())}
    assert len(seen) > 60
    for unit, example in seen:
        to_si(example, unit)
        to_si(f"1 {unit}", unit)


async def test_the_led_workflow(platform: Platform) -> None:
    async with Client(build_server(platform)) as client:
        reply = await client.call_tool("calculate_resistor_value", LED)
        body = reply.structured_content
        assert not reply.is_error
        assert body["result"]["resistance"] == pytest.approx(500)
        assert json.loads(reply.content[0].text) == body
        earlier = await client.call_tool("inspect_execution",
                                         {"execution_id": body["execution_id"]})
        assert earlier.structured_content["result"]["result"] == body["result"]
    row = platform.execution(uuid.UUID(body["execution_id"]))
    assert row is not None and row.source == "mcp"


async def test_errors(platform: Platform) -> None:
    async with Client(build_server(platform)) as client:
        reply = await client.call_tool("calculate_resistor_value", {**LED, "led_current": "2 V"})
        assert reply.is_error and reply.structured_content["error"]["code"] == "invalid_input"
        with pytest.raises(MCPError):
            await client.call_tool("run_shell", {"command": "id"})
        reply = await client.call_tool("inspect_execution", {"execution_id": "nope"})
        assert reply.is_error


async def test_disabled_modules_disappear(platform: Platform) -> None:
    async with Client(build_server(platform), cache=None) as client:
        platform.set_enabled("engimcp.electronics", False, "test")
        names = {t.name for t in (await client.list_tools()).tools}
        assert "calculate_ohms_law" not in names and "calculate_matrix" in names


async def test_resources_and_prompts(platform: Platform) -> None:
    async with Client(build_server(platform)) as client:
        resource = (await client.list_resources()).resources[0]
        assert "Ground" in (await client.read_resource(resource.uri)).contents[0].text
        prompt = await client.get_prompt("design_led_resistor", {"supply": "9 V"})
        assert "9 V" in prompt.messages[0].content.text


async def test_no_tool_lets_a_client_approve(platform: Platform) -> None:
    async with Client(build_server(platform)) as client:
        assert not [t for t in (await client.list_tools()).tools
                    if "approve" in t.name or "config" in t.name]


async def test_stdio(tmp_path: Path) -> None:
    server = StdioServerParameters(command=sys.executable, args=["-m", "engimcp_cli.main", "mcp"],
                                   env={**os.environ, "ENGIMCP_HOME": str(tmp_path / "home")})
    async with Client(server) as client:
        assert client.server_info.name == "engimcp"
        reply = await client.call_tool("calculate_resistor_value", LED)
        assert reply.structured_content["result"]["resistance"] == pytest.approx(500)
        reply = await client.call_tool("calculate_symbolic",
                                       {"operation": "differentiate", "expression": "x**2"})
        assert reply.structured_content["result"]["expression"] == "2*x"
    platform = Platform(Home(tmp_path / "home"))
    assert len(platform.history()) == 2
    platform.close()


@pytest.fixture
def live(platform: Platform) -> Iterator[str]:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(create_app(platform), port=port, log_level="error"))
    thread = threading.Thread(target=server.run)
    thread.start()
    while not server.started:
        time.sleep(0.02)
    yield f"http://127.0.0.1:{port}"
    server.should_exit = True
    thread.join(10)


async def test_streamable_http(platform: Platform, live: str) -> None:
    token = platform.home.api_token()
    async with httpx2.AsyncClient(headers={"Authorization": f"Bearer {token}"}) as http, \
            Client(streamable_http_client(f"{live}/mcp", http_client=http)) as client:
        reply = await client.call_tool("calculate_resistor_value", LED)
        assert reply.structured_content["result"]["resistance"] == pytest.approx(500)
    async with httpx2.AsyncClient() as http:
        assert (await http.post(f"{live}/mcp", json={})).status_code == 401


def test_cli(tmp_path: Path) -> None:
    def cli(*arguments: str, code: int = 0) -> str:
        done = subprocess.run([sys.executable, "-m", "engimcp_cli.main", *arguments],
                              capture_output=True, text=True, timeout=60, check=False,
                              env={**os.environ, "ENGIMCP_HOME": str(tmp_path / "home")})
        assert done.returncode == code, done.stdout + done.stderr
        return done.stdout
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = str(probe.getsockname()[1])
    assert "Ready" in cli("init")
    assert "engimcp.electronics: ready" in cli("doctor")
    assert json.loads(cli("run", "calculate_ohms_law", '{"voltage": 5, "current": 1}'))[
        "result"]["resistance"] == 5
    cli("run", "calculate_ohms_law", "{}", code=1)
    cli("run", "nope", code=1)
    cli("modules", "disable", "engimcp.electronics")
    assert "disabled" in cli("modules", "list")
    cli("config", "set", "hardware:write", "allow", code=1)
    cli("config", "set", "artifact:write", "deny")
    assert '"artifact:write": "deny"' in cli("config", "show")
    assert "mcpServers" in cli("connect", "client")
    cli("start", "--host", "0.0.0.0", code=1)
    cli("status", code=3)
    try:
        assert "Running" in cli("start", "--detach", "--port", port)
        assert port in cli("status")
        cli("start", "--port", port, code=1)
    finally:
        cli("stop")
    cli("status", code=3)
