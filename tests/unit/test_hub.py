"""The listing format, our own list, search, and entries from the MCP Registry."""

from __future__ import annotations

import json
from typing import Any

import httpx2
import pytest
from engimcp_hub import (
    SERVERS,
    Listing,
    RegistryUnavailableError,
    Stdio,
    command_line,
    fill,
    load,
    search,
    search_registry,
)
from pydantic import ValidationError

from ..conftest import Run


def listing(**changes: Any) -> dict[str, Any]:
    return {"schema_version": 1, "id": "demo", "name": "Demo", "description": "A demo",
            "publisher": {"name": "Someone"}, "repository": "https://github.com/someone/demo",
            "license": "MIT", "version": "1.2.3",
            "connect": [{"type": "stdio", "runner": "npx", "package": "demo",
                         "version": "1.2.3"}], **changes}


def way(**changes: Any) -> dict[str, Any]:
    return {"connect": [{"type": "stdio", "runner": "npx", "package": "demo", "version": "1.2.3",
                         **changes}]}


def test_every_listing_is_valid_and_honest() -> None:
    found = load()
    assert len(found) == len(list(SERVERS.glob("*.json"))) >= 15
    for s in found:
        assert s.checked and s.categories and s.access is not None
        assert (s.trust == "official") == s.id.startswith("engimcp")
        # Nobody has reviewed the code of a community server yet, so none may say so.
        assert s.trust != "verified"
        assert s.license != "Unknown"


async def test_our_own_listings_match_the_real_tools(run: Run, platform: Any,
                                                     tmp_path: Any) -> None:
    from engimcp_api.public import public_platform

    ours = {s.id: s for s in load() if s.trust == "official"}
    local = {t for r in platform.registry.ready() for t in r.tools}
    assert set(ours["engimcp"].tools) == local | {"inspect_modules", "inspect_execution"}
    hosted = {t for r in public_platform(tmp_path / "p").registry.ready() for t in r.tools}
    assert set(ours["engimcp-hosted"].tools) == hosted | {"inspect_modules"}


@pytest.mark.parametrize("bad", [
    {"id": "Has Space"}, {"repository": "http://example.com"},
    {"repository": "javascript:alert(1)"}, {"repository": "https://user:pw@example.com"},
    {"trust": "official"}, {"trust": "verified"}, {"status": "suspended"}, {"unknown": 1},
    {"tools": ["x"]}, {"schema_version": 2}, {"categories": ["nonsense"]},
    way(version="latest"), way(version="^1.0.0"), way(version="1.2.4"),
    way(package="demo; rm -rf /"), way(package="--help"), way(package="../demo"),
    way(runner="bash"), way(command="bash"), way(arguments=["{folder}"]),
    way(arguments=["a\nb"]), way(inputs=[{"name": "x", "description": "y"}]),
    {"connect": []}, {"connect": [{"type": "http", "url": "http://example.com/mcp"}]},
    *({"connect": [{"type": "http", "url": f"https://x.example/mcp{c}"}]}
      for c in ("$(id)", "`id`", "?a=1&b", ";ls", "|ls", "'x", '"x', "\nx")),
    {"connect": [{"type": "http", "url": "https://x.example/mcp", "sign_in": "token"}]},
])
def test_bad_listings_are_refused(bad: dict[str, Any]) -> None:
    Listing.model_validate(listing())
    with pytest.raises(ValidationError):
        Listing.model_validate(listing(**bad))


def test_a_review_counts_for_one_version() -> None:
    review = {"by": "A maintainer", "date": "2026-12-25", "version": "1.2.3"}
    assert Listing.model_validate(listing(trust="verified", review=review)).trust == "verified"
    with pytest.raises(ValidationError, match="exact version"):
        Listing.model_validate(listing(trust="verified", review=review | {"version": "1.2.2"}))


def test_values_stay_single_arguments() -> None:
    step = Stdio.model_validate(way(arguments=["{folder}"], inputs=[
        {"name": "folder", "description": "A folder"}])["connect"][0])
    assert fill(step, {"folder": "/a b; rm -rf /"}) == [
        "npx", "-y", "demo@1.2.3", "/a b; rm -rf /"]
    assert command_line(step, {"folder": "/a b"}) == "npx -y demo@1.2.3 '/a b'"
    for values in ({}, {"folder": " "}, {"folder": "--unsafe"}, {"folder": "a\x00b"},
                   {"folder": "a", "other": "b"}):
        with pytest.raises(ValueError):
            fill(step, values)


@pytest.mark.parametrize(("query", "first"), [
    ("beam", "engimcp"), ("pcb", "kicad-pro"), ("Microsoft", "markitdown"), ("ros", "ros"),
    ("esp32", "platformio-community"), ("git_commit", "git"), ("3d fem", "freecad"),
])
def test_search(query: str, first: str) -> None:
    assert search(query)[0].id == first


def test_search_needs_every_word_and_can_filter() -> None:
    assert search("beam zebra") == []
    assert len(search()) == len(load())
    assert {s.id for s in search(category="cad")} == {"engimcp", "freecad", "build123d"}


# --- the official registry, with replies in its documented shape ---------------------------------

META = "io.modelcontextprotocol.registry/official"


def entry(status: str = "active", **server: Any) -> dict[str, Any]:
    return {"server": {
        "name": "io.github.someone/demo", "title": "Demo", "description": "A demo",
        "version": "1.0.0", "repository": {"url": "https://github.com/someone/demo",
                                           "source": "github"},
        "packages": [{"registryType": "npm", "identifier": "demo", "version": "1.0.0",
                      "transport": {"type": "stdio"}, "environmentVariables": [
                          {"name": "KEY", "description": "A key", "isRequired": True,
                           "isSecret": True}]}], **server},
        "_meta": {META: {"status": status, "publishedAt": "2026-07-31T09:12:04.000Z",
                         "isLatest": True}}}


async def ask(*entries: Any, status: int = 200, raw: bytes | None = None) -> list[Listing]:
    def reply(request: httpx2.Request) -> httpx2.Response:
        assert request.url.host == "registry.modelcontextprotocol.io"
        assert dict(request.url.params) == {"search": "a&b=c", "version": "latest", "limit": "30"}
        return httpx2.Response(status, content=raw or json.dumps({"servers": entries}).encode())

    async with httpx2.AsyncClient(transport=httpx2.MockTransport(reply)) as client:
        return await search_registry("a&b=c", client)


@pytest.mark.mocked
async def test_registry_entries_become_unverified_listings() -> None:
    [found] = await ask(entry())
    assert (found.trust, found.publisher.name, found.version) == (
        "unverified", "io.github.someone", "1.0.0")
    [step] = found.connect
    assert isinstance(step, Stdio) and step.environment[0].secret
    assert command_line(step, {}) == "npx -y demo@1.0.0"


@pytest.mark.mocked
async def test_registry_remotes() -> None:
    header = {"name": "Authorization", "isRequired": True, "isSecret": True}
    remote = {"type": "streamable-http", "url": "https://demo.example/mcp"}
    [plain] = await ask(entry(packages=[], remotes=[remote]))
    [token] = await ask(entry(packages=[], remotes=[remote | {"headers": [header]}]))
    assert plain.connect[0].sign_in == "none"  # type: ignore[union-attr]
    assert token.connect[0].sign_in == "token"  # type: ignore[union-attr]


@pytest.mark.mocked
@pytest.mark.parametrize("server", [
    {"packages": [{"registryType": "oci", "identifier": "demo", "version": "1",
                   "transport": {"type": "stdio"}}]},
    {"packages": [{"registryType": "npm", "identifier": "x; reboot", "version": "1.0.0",
                   "transport": {"type": "stdio"},
                   "packageArguments": [{"type": "positional", "isRequired": True}]}]},
    {"packages": [], "remotes": [{"type": "sse", "url": "https://demo.example/sse"}]},
])
async def test_what_we_cannot_describe_points_to_the_publisher(server: dict[str, Any]) -> None:
    [found] = await ask(entry(**server))
    assert found.connect[0].type == "manual"


@pytest.mark.mocked
async def test_withdrawn_and_broken_entries_are_left_out() -> None:
    broken = entry(packages=[{"registryType": "npm", "identifier": "x; reboot", "version": "1.0.0",
                              "transport": {"type": "stdio"}}])
    assert await ask(entry("deleted"), broken, {}, None, 5,
                     entry(repository={"url": "javascript:alert(1)"})) == []
    [old] = await ask(entry("deprecated"))
    assert old.status == "unmaintained"


@pytest.mark.mocked
@pytest.mark.parametrize("reply", [{"status": 500}, {"raw": b"<html>"}, {"raw": b"{}"},
                                   {"raw": b'{"servers": 3}'}, {"raw": b" " * (5 << 20)}])
async def test_registry_failures_are_explained(reply: dict[str, Any]) -> None:
    with pytest.raises(RegistryUnavailableError):
        await ask(**reply)
