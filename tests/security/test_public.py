"""The hosted server has no sign-in, so what it leaves out matters most."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from engimcp_api.public import Limiter, create_public_app, public_platform
from engimcp_core.platform import Platform
from fastapi.testclient import TestClient
from sqlalchemy import func, select

HEADERS = {"Accept": "application/json, text/event-stream"}


@pytest.fixture
def hosted(tmp_path: Path) -> Iterator[Platform]:
    platform = public_platform(tmp_path / "home")
    yield platform
    platform.close()


@pytest.fixture
def client(hosted: Platform) -> Iterator[TestClient]:
    with TestClient(create_public_app(hosted), headers=HEADERS) as instance:
        yield instance


def rpc(client: TestClient, method: str, **params: Any) -> Any:
    reply = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": method,
                                      "params": params})
    assert reply.status_code == 200, reply.text
    return reply.json()


def test_an_older_client_can_connect_without_signing_in(client: TestClient) -> None:
    hello = rpc(client, "initialize", protocolVersion="2025-06-18", capabilities={},
                clientInfo={"name": "test", "version": "1"})["result"]
    assert hello["serverInfo"]["name"] == "engimcp"
    names = {t["name"] for t in rpc(client, "tools/list")["result"]["tools"]}
    assert len(names) == 9 + 11 + 4 + 9 + 8 + 5 + 3 + 1 + 1
    assert not {n for n in names if "openbench" in n or "kicad" in n
                or n in ("inspect_execution", "generate_part")}


def test_every_public_tool_is_read_only(client: TestClient) -> None:
    for tool in rpc(client, "tools/list")["result"]["tools"]:
        assert tool["annotations"]["readOnlyHint"] is True


def test_nothing_is_stored(client: TestClient, hosted: Platform) -> None:
    from engimcp_core.storage import AuditLog, ToolExecution
    good = rpc(client, "tools/call", name="calculate_ohms_law",
               arguments={"voltage": 123.456, "current": 1})["result"]
    assert good["structuredContent"]["result"]["resistance"] == 123.456
    bad = rpc(client, "tools/call", name="calculate_ohms_law", arguments={"voltage": "x"})
    assert bad["result"]["isError"]
    with hosted.db.session() as session:
        for table in (ToolExecution, AuditLog):
            assert session.scalar(select(func.count()).select_from(table)) == 0


def test_isolated_tools_work(client: TestClient) -> None:
    out = rpc(client, "tools/call", name="calculate_symbolic",
              arguments={"operation": "differentiate", "expression": "x**3"})["result"]
    assert out["structuredContent"]["result"]["expression"] == "3*x**2"


def test_history_cannot_be_read(client: TestClient) -> None:
    assert "error" in rpc(client, "tools/call", name="inspect_execution",
                          arguments={"execution_id": "00000000-0000-0000-0000-000000000000"})


def test_there_is_no_http_api(client: TestClient) -> None:
    for path in ("/api/status", "/api/executions", "/api/projects", "/docs", "/openapi.json"):
        assert client.get(path).status_code == 404


def test_limits(hosted: Platform) -> None:
    with TestClient(create_public_app(hosted, Limiter(per_minute=1)), headers=HEADERS) as client:
        assert client.post("/mcp", content=b"x" * (300 << 10)).status_code == 413
        rpc(client, "ping")
        assert client.post("/mcp", json={}).status_code == 429
        assert client.get("/health").status_code == 200


def test_it_refuses_to_start_with_a_tool_that_writes(tmp_path: Path) -> None:
    platform = Platform(public_platform(tmp_path / "home").home)
    with pytest.raises(RuntimeError, match="generate_kicad_schematic"):
        create_public_app(platform)
    platform.close()
