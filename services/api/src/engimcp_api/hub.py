"""The MCP Hub routes: find servers, keep connections, check that they answer."""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from engimcp_core.connections import ConnectionRefusedByPolicyError, untrusted
from engimcp_core.platform import Platform
from engimcp_core.storage import McpConnection
from engimcp_hub import (
    Category,
    CheckResult,
    Listing,
    RegistryUnavailableError,
    Stdio,
    command_line,
    load,
    search,
    search_registry,
)
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

Value = Annotated[str, Field(max_length=2000)]


class AddBody(BaseModel):
    """Either a server from our list, by id, or a listing from elsewhere, which stays unverified."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    server: str | None = Field(default=None, max_length=80)
    listing: Listing | None = None
    way: int = Field(default=0, ge=0, le=2)
    name: str = Field(max_length=60)
    inputs: dict[str, Value] = Field(default={}, max_length=10)

    @model_validator(mode="after")
    def one(self) -> AddBody:
        if (self.server is None) == (self.listing is None):
            raise ValueError("give either 'server' or 'listing'")
        return self


class ValidateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(max_length=100_000)


class CheckBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    agreed: str = Field(default="", max_length=8000)
    secrets: dict[str, Value] = Field(default={}, max_length=20, repr=False)


def connection_json(row: McpConnection) -> dict[str, Any]:
    listing = Listing.model_validate(row.listing)
    way = listing.connect[row.way]
    return {"id": str(row.id), "name": row.name, "listing": row.listing, "way": row.way,
            "inputs": row.inputs, "enabled": row.enabled, "check": row.check,
            "command": command_line(way, row.inputs) if isinstance(way, Stdio) else None,
            "checked_at": row.checked_at.isoformat() if row.checked_at else None,
            "created_at": row.created_at.isoformat()}


def hub_router(platform: Platform) -> APIRouter:
    router = APIRouter(prefix="/api/hub")
    connections = platform.connections

    def missing(what: str) -> HTTPException:
        return HTTPException(404, f"{what} was not found")

    @router.get("/servers")
    def servers(q: Annotated[str, Query(max_length=200)] = "",
                category: Category | None = None) -> list[Listing]:
        return search(q, category)

    @router.get("/servers/{server_id}")
    def server(server_id: str) -> Listing:
        for listing in load():
            if listing.id == server_id:
                return listing
        raise missing("that server")

    @router.get("/registry")
    async def registry(q: Annotated[str, Query(min_length=2, max_length=100)]) -> list[Listing]:
        try:
            return await search_registry(q)
        except RegistryUnavailableError as exc:
            raise HTTPException(502, str(exc)) from exc

    @router.post("/validate")
    def validate(body: ValidateBody) -> dict[str, list[str]]:
        """Checks a listing before a developer submits it."""
        try:
            Listing.model_validate_json(body.text)
        except ValidationError as exc:
            return {"problems": [
                f"{'.'.join(map(str, p['loc'])) or 'listing'}: {p['msg']}"
                for p in exc.errors(include_url=False, include_input=False)][:20]}
        return {"problems": []}

    @router.get("/connections")
    def listed() -> list[dict[str, Any]]:
        return [connection_json(r) for r in connections.all()]

    @router.post("/connections", status_code=201)
    def add(body: AddBody) -> dict[str, Any]:
        listing = server(body.server) if body.server else untrusted(body.listing)  # type: ignore[arg-type]
        try:
            return connection_json(connections.add(listing, body.way, body.inputs, body.name,
                                                   "api"))
        except ConnectionRefusedByPolicyError as exc:
            raise HTTPException(409, str(exc)) from exc

    @router.post("/connections/{connection_id}/check")
    async def check(connection_id: uuid.UUID, body: CheckBody) -> CheckResult:
        try:
            return await connections.check(connection_id, body.agreed, body.secrets, "api")
        except ConnectionRefusedByPolicyError as exc:
            raise HTTPException(409, str(exc)) from exc
        except KeyError as exc:
            raise missing("that connection") from exc

    @router.post("/connections/{connection_id}/{action}")
    def switch(connection_id: uuid.UUID, action: str) -> dict[str, Any]:
        if action not in ("enable", "disable"):
            raise missing("that action")
        try:
            connections.set_enabled(connection_id, action == "enable", "api")
            return connection_json(connections.get(connection_id))
        except KeyError as exc:
            raise missing("that connection") from exc

    @router.delete("/connections/{connection_id}", status_code=204)
    def remove(connection_id: uuid.UUID) -> None:
        try:
            connections.remove(connection_id, "api")
        except KeyError as exc:
            raise missing("that connection") from exc

    return router
