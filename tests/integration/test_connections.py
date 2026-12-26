"""Keeping and checking connections, against real MCP servers: our own, over HTTP and stdio."""

from __future__ import annotations

import os
import socket
import subprocess
import sys
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from engimcp_api import create_app
from engimcp_core.platform import Platform
from fastapi.testclient import TestClient


@pytest.fixture
def client(platform: Platform) -> Iterator[TestClient]:
    with TestClient(create_app(platform), base_url="http://127.0.0.1:8765", headers={
            "Authorization": f"Bearer {platform.home.api_token()}"}) as instance:
        yield instance


def custom(way: dict[str, Any], version: str = "1.0.0") -> dict[str, Any]:
    return {"schema_version": 1, "id": "demo", "name": "Demo", "description": "x", "license": "MIT",
            "publisher": {"name": "Someone"}, "version": version, "connect": [way]}


def add(client: TestClient, **body: Any) -> dict[str, Any]:
    reply = client.post("/api/hub/connections", json={"name": "demo", **body})
    assert reply.status_code == 201, reply.text
    result: dict[str, Any] = reply.json()
    return result


@pytest.fixture(scope="module")
def hosted(tmp_path_factory: pytest.TempPathFactory) -> Iterator[str]:
    """The same server as the hosted one, on this computer."""
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = subprocess.Popen([sys.executable, "-m", "engimcp_api.public"],
                              env={**os.environ, "PORT": str(port)})
    for _ in range(100):
        with socket.socket() as probe:
            if probe.connect_ex(("127.0.0.1", port)) == 0:
                break
        time.sleep(0.2)
    yield f"http://127.0.0.1:{port}"
    server.kill()
    server.wait()


def test_a_real_remote_server_answers(client: TestClient, hosted: str) -> None:
    row = add(client, listing=custom({"type": "http", "url": f"{hosted}/mcp"}))
    result = client.post(f"/api/hub/connections/{row['id']}/check", json={}).json()
    assert result["reachable"], result
    assert "analyze_beam" in result["tools"] and len(result["tools"]) == 50
    [kept] = client.get("/api/hub/connections").json()
    assert kept["check"]["reachable"] and kept["checked_at"]


def test_an_address_that_is_not_mcp(client: TestClient, hosted: str) -> None:
    row = add(client, listing=custom({"type": "http", "url": f"{hosted}/nothing"}))
    result = client.post(f"/api/hub/connections/{row['id']}/check", json={}).json()
    assert not result["reachable"] and result["message"]


def test_a_server_that_wants_a_sign_in(client: TestClient, platform: Platform,
                                       monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """Our own API refuses without a token, and takes the right one."""
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    home = tmp_path / "other"
    server = subprocess.Popen(
        [sys.executable, "-m", "engimcp_cli.main", "start", "--port", str(port)],
        env={**os.environ, "ENGIMCP_HOME": str(home)}, stdout=subprocess.DEVNULL)
    try:
        for _ in range(100):
            with socket.socket() as probe:
                if probe.connect_ex(("127.0.0.1", port)) == 0:
                    break
            time.sleep(0.2)
        row = add(client, listing=custom({
            "type": "http", "url": f"http://127.0.0.1:{port}/mcp", "sign_in": "token",
            "token": {"name": "TOKEN", "description": "Token", "secret": True}}))
        path = f"/api/hub/connections/{row['id']}/check"
        assert "sign in" in client.post(path, json={}).json()["message"]
        wrong = client.post(path, json={"secrets": {"TOKEN": "nope-hunter2"}}).json()
        assert "refused the token" in wrong["message"]
        token = (home / "api_token").read_text().strip()
        right = client.post(path, json={"secrets": {"TOKEN": token}}).json()
        assert right["reachable"], right
        # Neither token is anywhere in our data folder.
        platform.db.close()
        for file in platform.home.path.rglob("*"):
            if file.is_file():
                assert token.encode() not in file.read_bytes()
                assert b"hunter2" not in file.read_bytes()
    finally:
        server.kill()
        server.wait()


@pytest.fixture
def runner(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A stand-in for uvx that starts our own stdio server and notes what it was given."""
    if sys.platform == "win32":
        pytest.skip("the stand-in is a POSIX script")
    folder = tmp_path / "bin"
    folder.mkdir()
    note = tmp_path / "note"
    (folder / "uvx").write_text(f"""#!/bin/sh
echo "$@" > {note}; env >> {note}
ENGIMCP_HOME={tmp_path}/child exec {sys.executable} -m engimcp_cli.main mcp
""")
    (folder / "uvx").chmod(0o755)
    monkeypatch.setenv("PATH", f"{folder}:{os.environ['PATH']}")
    return note


def test_a_local_server_runs_only_after_the_exact_command_is_agreed(
        client: TestClient, runner: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "hunter2")
    row = add(client, inputs={"folder": "/data/a b"}, listing=custom({
        "type": "stdio", "runner": "uvx", "package": "demo", "version": "1.0.0",
        "arguments": ["{folder}"], "inputs": [{"name": "folder", "description": "A folder"}],
        "environment": [{"name": "KEY", "description": "A key", "secret": True}]}))
    path = f"/api/hub/connections/{row['id']}/check"
    for agreed in ("", "uvx demo", row["command"] + " "):
        assert client.post(path, json={"agreed": agreed}).status_code == 409
    assert not runner.exists()
    assert "KEY is needed" in client.post(path, json={"agreed": row["command"]}).json()["message"]
    assert not runner.exists()
    result = client.post(path, json={"agreed": row["command"], "secrets": {
        "KEY": "given", "PATH": "/evil"}}).json()
    assert result["reachable"], result
    assert "analyze_beam" in result["tools"]
    seen = runner.read_text()
    assert seen.startswith("demo==1.0.0 /data/a b\n")
    assert "KEY=given" in seen and "hunter2" not in seen and "PATH=/evil" not in seen


def test_a_program_that_is_not_mcp(client: TestClient, runner: Path) -> None:
    script = Path(os.environ["PATH"].split(":")[0]) / "uvx"
    script.write_text("#!/bin/sh\necho hello\n")
    row = add(client, server="time")
    result = client.post(f"/api/hub/connections/{row['id']}/check",
                         json={"agreed": row["command"]}).json()
    assert not result["reachable"] and "did not answer as an MCP server" in result["message"]


def test_a_missing_runner_is_explained(client: TestClient,
                                       monkeypatch: pytest.MonkeyPatch) -> None:
    row = add(client, server="time")
    monkeypatch.setenv("PATH", "/nowhere")
    result = client.post(f"/api/hub/connections/{row['id']}/check",
                         json={"agreed": row["command"]}).json()
    assert "Install uv" in result["message"]


def test_switching_and_removing(client: TestClient, platform: Platform) -> None:
    row = add(client, server="time")
    path = f"/api/hub/connections/{row['id']}"
    assert client.post(f"{path}/disable").json()["enabled"] is False
    assert client.post(f"{path}/check", json={"agreed": row["command"]}).status_code == 409
    assert client.post(f"{path}/enable").json()["enabled"] is True
    assert client.post(f"{path}/explode").status_code == 404
    assert client.delete(path).status_code == 204
    assert client.delete(path).status_code == 404
    assert client.get("/api/hub/connections").json() == []
    assert {a.action for a in platform.audit()} >= {
        "mcp_connection_added", "mcp_connection_disabled", "mcp_connection_removed"}
