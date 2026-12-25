from __future__ import annotations

import stat
import time
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from engimcp_api import create_app
from engimcp_core.platform import Platform
from engimcp_sdk import InvalidInputError
from fastapi.testclient import TestClient


@pytest.fixture
def client(platform: Platform) -> Iterator[TestClient]:
    headers = {"Authorization": f"Bearer {platform.home.api_token()}"}
    with TestClient(create_app(platform), base_url="http://127.0.0.1:8765",
                    headers=headers) as instance:
        yield instance


def test_a_token_is_required_everywhere(client: TestClient) -> None:
    del client.headers["Authorization"]
    assert client.get("/health").json() == {"status": "ok"}
    for method, path in (("GET", "/api/status"), ("GET", "/api/openapi.json"), ("POST", "/mcp"),
                         ("GET", "/nothing"), ("POST", "/api/tools/calculate_matrix/execute")):
        assert client.request(method, path).status_code == 401
    for value in ("Bearer wrong", "Basic abc", "Bearer ", "bearer é"):
        assert client.get("/api/status", headers={
            "Authorization": value.encode()}).status_code == 401  # type: ignore[dict-item]


def test_dns_rebinding_and_cross_site_requests(client: TestClient) -> None:
    assert client.get("/api/status", headers={"Host": "evil.example"}).status_code == 421
    assert client.get("/api/status", headers={"Host": "localhost.evil.example"}).status_code == 421
    for origin in ("https://evil.example", "null", "http://localhost:3000.evil.example"):
        assert client.get("/api/status", headers={"Origin": origin}).status_code == 403
    assert client.get("/api/status", headers={"Origin": "http://localhost:3000"}).status_code == 200


def test_body_limits(client: TestClient) -> None:
    path = "/api/tools/calculate_expression/execute"
    assert client.post(path, content=b"x" * (3 << 20)).status_code == 413
    assert client.post(path, content=iter([b"{}"])).status_code == 413
    assert client.post(path, json={"argument": {}}).status_code == 422


def test_execution_flow(client: TestClient) -> None:
    project = client.post("/api/projects", json={"name": "Lamp"}).json()
    assert client.post("/api/projects", json={"name": " Lamp "}).status_code == 409
    done = client.post("/api/tools/calculate_ohms_law/execute", json={
        "arguments": {"voltage": 5, "current": 1}, "project_id": project["id"]}).json()
    assert done["result"]["resistance"] == 5
    listed = client.get("/api/executions", params={"project_id": project["id"]}).json()
    assert [e["id"] for e in listed] == [done["execution_id"]]
    full = client.get(f"/api/executions/{done['execution_id']}").json()
    assert full["arguments"] == {"voltage": 5, "current": 1} and full["source"] == "api"
    assert client.get(f"/api/projects/{project['id']}").json()["artifacts"] == []
    missing = {"arguments": {}, "project_id": str(uuid.uuid4())}
    assert client.post("/api/tools/calculate_ohms_law/execute", json=missing).status_code == 404
    assert client.post("/api/tools/nope/execute", json={}).status_code == 404
    assert client.post(f"/api/executions/{done['execution_id']}/approve").status_code == 409
    assert client.post(f"/api/executions/{uuid.uuid4()}/approve").status_code == 409


def test_module_switch(client: TestClient) -> None:
    out = client.post("/api/modules/engimcp.mathematics/disable").json()
    assert out["status"] == "disabled"
    names = {t["name"] for t in client.get("/api/tools").json()}
    assert "calculate_matrix" not in names and "calculate_ohms_law" in names
    assert client.post("/api/modules/nope/enable").status_code == 404
    assert client.post("/api/modules/engimcp.mathematics/remove").status_code == 404


def test_secrets_stay_private(client: TestClient, platform: Platform) -> None:
    token = platform.home.api_token()
    for path in ("/api/status", "/api/modules", "/api/audit", "/api/executions"):
        assert token not in client.get(path).text
    assert token.encode() not in platform.home.database.read_bytes()
    assert stat.S_IMODE((platform.home.path / "api_token").stat().st_mode) == 0o600
    assert stat.S_IMODE(platform.home.path.stat().st_mode) == 0o700


@pytest.mark.parametrize("name", ["../x", "/etc/passwd", "a/b", "..", "a\x00b", "", "a\nb",
                                  "x" * 200])
def test_artifact_names_cannot_be_paths(platform: Platform, name: str) -> None:
    writer = platform.artifacts.writer(platform.default_project_id, uuid.uuid4())
    with pytest.raises(InvalidInputError):
        writer.write(name, b"x", "text/plain")
    assert list(platform.home.artifacts.iterdir()) == []


def test_firmware_folders(client: TestClient, tmp_path: Path) -> None:
    root = tmp_path / "lamp"
    root.mkdir()
    assert client.post("/api/firmware", json={"folder": str(root)}).status_code == 409
    (root / "platformio.ini").touch()
    assert client.post("/api/firmware", json={"folder": str(root)}).json() == {"name": "lamp"}
    assert client.get("/api/firmware").json() == [{"name": "lamp", "folder": str(root)}]
    assert client.delete("/api/firmware/lamp").status_code == 204
    assert client.delete("/api/firmware/lamp").status_code == 404
    assert (root / "platformio.ini").exists()
    assert client.get("/api/firmware", headers={"Authorization": "Bearer no"}).status_code == 401


def test_a_long_approval_answers_before_it_ends(client: TestClient, platform: Platform,
                                                monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("engimcp_api.app.APPROVAL_WAIT", 0.0)
    asked = client.post("/api/tools/generate_part/execute", json={"arguments": {"part": {
        "type": "plate", "width": 0.1, "height": 0.1, "thickness": 0.01}}}).json()
    reply = client.post(f"/api/executions/{asked['execution_id']}/approve")
    assert (reply.status_code, reply.json()["status"]) == (202, "running")
    for _ in range(100):
        row = client.get(f"/api/executions/{asked['execution_id']}").json()
        if row["status"] == "success":
            break
        time.sleep(0.05)
    assert row["status"] == "success"


def test_workflow_routes(client: TestClient) -> None:
    [beam, *_] = client.get("/api/workflows").json()
    assert beam["id"] == "concrete-beam" and beam["input_schema"]["properties"]["span"]
    started = client.post("/api/workflows/concrete-beam/run",
                          json={"arguments": beam["example"]}).json()["run"]
    full = client.get(f"/api/workflow-runs/{started['id']}").json()
    assert full["status"] == "success" and full["results"]["effects"]["status"] == "success"
    assert client.get("/api/workflow-runs").json()[0]["id"] == started["id"]
    assert client.post(f"/api/workflow-runs/{started['id']}/continue").json()["steps"] == \
        full["steps"]
    wrong = client.post("/api/workflows/concrete-beam/run", json={"arguments": {}}).json()
    assert wrong["run"] is None and wrong["details"]
    for method, path in (("POST", "/api/workflows/nope/run"),
                         ("GET", f"/api/workflow-runs/{uuid.uuid4()}")):
        assert client.request(method, path, json={} if method == "POST" else None
                              ).status_code == 404
    assert client.get("/api/workflows", headers={"Authorization": "Bearer no"}).status_code == 401
