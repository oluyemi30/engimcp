"""Search in the official MCP Registry. It lists anything that is published, so trust nothing.

https://modelcontextprotocol.io/registry/registry-aggregators
"""

from __future__ import annotations

import logging
import re
from datetime import date
from typing import Any

import httpx2
from pydantic import ValidationError

from .listing import Listing

log = logging.getLogger(__name__)
ADDRESS = "https://registry.modelcontextprotocol.io/v0.1/servers"
MAX_REPLY = 4 << 20
_META = "io.modelcontextprotocol.registry/official"
_RUNNERS = {"npm": "npx", "pypi": "uvx"}


class RegistryUnavailableError(Exception):
    """The message is for the person who searched."""


def _setting(raw: dict[str, Any]) -> dict[str, Any]:
    name = str(raw.get("name", ""))
    return {"name": name, "description": str(raw.get("description") or name)[:200],
            "required": bool(raw.get("isRequired")), "secret": bool(raw.get("isSecret"))}


def _package(raw: dict[str, Any]) -> dict[str, Any] | None:
    """Only packages that need no arguments of their own: guessing them would mislead people."""
    runner = _RUNNERS.get(str(raw.get("registryType")))
    if (not runner or raw.get("transport", {}).get("type") != "stdio"
            or any(a.get("isRequired") or "value" in a
                   for key in ("packageArguments", "runtimeArguments")
                   for a in raw.get(key) or [])):
        return None
    return {"type": "stdio", "runner": runner, "package": raw.get("identifier"),
            "version": raw.get("version"),
            "environment": [_setting(e) for e in raw.get("environmentVariables") or []]}


def _remote(raw: dict[str, Any]) -> dict[str, Any] | None:
    if raw.get("type") != "streamable-http" or "{" in str(raw.get("url")):
        return None
    headers = raw.get("headers") or []
    if any(str(h.get("name", "")).lower() != "authorization" for h in headers
           if h.get("isRequired")):
        return None
    way: dict[str, Any] = {"type": "http", "url": raw.get("url")}
    if any(h.get("isRequired") for h in headers):
        way |= {"sign_in": "token", "token": {
            "name": "TOKEN", "description": "The access token from the publisher",
            "secret": True}}
    return way


def to_listing(entry: dict[str, Any]) -> Listing | None:
    """None for an entry that is withdrawn, or that we cannot describe correctly."""
    try:
        server, meta = entry["server"], (entry.get("_meta") or {}).get(_META) or {}
        if meta.get("status", "active") not in ("active", "deprecated"):
            return None
        name, version = str(server["name"]), str(server["version"])
        ways = [w for w in (*map(_package, server.get("packages") or []),
                            *map(_remote, server.get("remotes") or [])) if w]
        ways = [w for w in ways if w["type"] != "stdio" or w["version"] == version][:3]
        page = server.get("websiteUrl") or (server.get("repository") or {}).get("url")
        if not ways:
            if not page:
                return None
            ways = [{"type": "manual", "steps": [f"Follow the publisher's instructions: {page}"]}]
        old = meta.get("status") == "deprecated"
        released = str(meta.get("publishedAt") or "")[:10]
        return Listing.model_validate({
            "schema_version": 1,
            "id": re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:60],
            "name": str(server.get("title") or name.rpartition("/")[2])[:80],
            "description": str(server.get("description") or "No description")[:400],
            "publisher": {"name": name.partition("/")[0][:200]}, "registry_name": name[:200],
            "repository": (server.get("repository") or {}).get("url") or None,
            "documentation": server.get("websiteUrl") or None, "license": "Unknown",
            "version": version, "released": date.fromisoformat(released) if released else None,
            "connect": ways, "trust": "unverified",
            "status": "unmaintained" if old else "active",
            "status_reason": "Its publisher marked it as deprecated" if old else ""})
    except (KeyError, TypeError, ValueError, AttributeError, ValidationError):
        return None


async def search_registry(query: str, client: httpx2.AsyncClient | None = None) -> list[Listing]:
    own = client or httpx2.AsyncClient(timeout=15, headers={"User-Agent": "EngiMCP"})
    try:
        async with own.stream("GET", ADDRESS, params={
                "search": query, "version": "latest", "limit": "30"}) as reply:
            reply.raise_for_status()
            body = b""
            async for part in reply.aiter_bytes():
                body += part
                if len(body) > MAX_REPLY:
                    raise RegistryUnavailableError("the MCP Registry sent too much data")
        data = httpx2.Response(200, content=body).json()
        entries = data["servers"]
        if not isinstance(entries, list):
            raise ValueError("not a list")
    except (httpx2.HTTPError, ValueError, KeyError, TypeError) as exc:
        log.info("MCP Registry search failed", exc_info=True)
        raise RegistryUnavailableError(
            "the MCP Registry did not answer. Check the internet connection, then try again"
        ) from exc
    finally:
        if client is None:
            await own.aclose()
    found = {s.id: s for s in map(to_listing, entries) if s}
    return list(found.values())
