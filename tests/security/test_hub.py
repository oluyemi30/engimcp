"""A listing from outside must not gain trust, run by surprise, or reach a private network."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import engimcp_core.connections as connections
import pytest
from engimcp_api import create_app
from engimcp_core.platform import Platform
from engimcp_hub import Listing, Remote, check, load
from fastapi.testclient import TestClient

from ..integration.test_connections import add, custom


@pytest.fixture
def client(platform: Platform) -> Iterator[TestClient]:
    with TestClient(create_app(platform), base_url="http://127.0.0.1:8765", headers={
            "Authorization": f"Bearer {platform.home.api_token()}"}) as instance:
        yield instance


def test_every_route_needs_the_token(client: TestClient) -> None:
    del client.headers["Authorization"]
    for path in ("servers", "registry?q=ab", "connections"):
        assert client.get(f"/api/hub/{path}").status_code == 401
    assert client.post("/api/hub/connections", json={}).status_code == 401


def test_outside_listings_cannot_claim_trust(client: TestClient) -> None:
    way = {"type": "http", "url": "https://demo.example/mcp"}
    for trust, extra in (("verified", {"review": {"by": "me", "date": "2026-12-25",
                                                  "version": "1.0.0"}}),
                         ("official", {"repository": "https://github.com/oluyemi30/engimcp"})):
        row = add(client, name=trust, listing=custom(way) | {"trust": trust} | extra)
        assert row["listing"]["trust"] == "unverified" and row["listing"].get("review") is None


@pytest.mark.parametrize("body", [
    {}, {"server": "nothing"}, {"server": "engimcp"}, {"server": "time", "way": 1},
    {"server": "time", "inputs": {"x": "y"}}, {"server": "filesystem"},
    {"server": "filesystem", "inputs": {"folder": "--help"}}, {"server": "time", "name": "a b"},
    {"server": "time", "name": "x; ls"},
    {"listing": custom({"type": "stdio", "runner": "bash", "package": "x", "version": "1.0.0"})},
])
def test_bad_connections_are_refused(client: TestClient, body: dict[str, Any]) -> None:
    reply = client.post("/api/hub/connections", json={"name": "demo", **body})
    assert reply.status_code in (404, 409, 422)
    assert client.get("/api/hub/connections").json() == []


def test_a_name_is_used_once(client: TestClient) -> None:
    add(client, server="time")
    reply = client.post("/api/hub/connections", json={"name": "demo", "server": "git"})
    assert reply.status_code == 409 and "already" in reply.json()["detail"]


def test_a_withdrawn_server_stops_working(client: TestClient,
                                          monkeypatch: pytest.MonkeyPatch) -> None:
    row = add(client, server="time")
    gone = [Listing.model_validate(s.model_dump() | (
        {"status": "suspended", "status_reason": "It was taken over"} if s.id == "time" else {}))
        for s in load()]
    monkeypatch.setattr(connections, "load", lambda: gone)
    reply = client.post(f"/api/hub/connections/{row['id']}/check", json={"agreed": row["command"]})
    assert reply.status_code == 409 and "taken over" in reply.json()["detail"]
    assert client.post("/api/hub/connections",
                       json={"name": "again", "server": "time"}).status_code == 409


@pytest.mark.parametrize("host", ["10.0.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1",
                                  "[fd00::1]", "[::ffff:10.0.0.1]"])
async def test_private_addresses_are_not_reached(host: str) -> None:
    result = await check(Remote(type="http", url=f"https://{host}/mcp"))
    assert not result.reachable and "private network" in result.message


def test_the_hosted_server_has_no_hub(tmp_path: Any) -> None:
    from engimcp_api.public import create_public_app, public_platform

    app = create_public_app(public_platform(tmp_path))
    assert not any("hub" in getattr(r, "path", "") for r in app.routes)
