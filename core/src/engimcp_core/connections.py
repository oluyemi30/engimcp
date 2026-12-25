"""The MCP servers that a person has chosen to use.

EngiMCP keeps their settings and can check them. It does not pass their tools on: the person's AI
client connects to each server itself, so a community server never runs inside EngiMCP.
"""

from __future__ import annotations

import re
import uuid
from typing import Any

from engimcp_hub import CheckResult, Listing, Manual, Stdio, check, command_line, fill, load
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from .audit import record_audit
from .storage import Database, McpConnection
from .storage.models import now

NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$")


class ConnectionRefusedByPolicyError(ValueError):
    """The message is for the person."""


def untrusted(listing: Listing) -> Listing:
    """A listing from outside our own list can claim nothing about its trust."""
    return Listing.model_validate(listing.model_dump() | {"trust": "unverified", "review": None})


def suspended(listing: Listing) -> str | None:
    """Our list can withdraw a server after a person added it, also when it came from elsewhere."""
    for known in load():
        same = known.id == listing.id or (known.registry_name is not None
                                          and known.registry_name == listing.registry_name)
        if same and known.status == "suspended":
            return known.status_reason
    return listing.status_reason if listing.status == "suspended" else None


class Connections:
    def __init__(self, database: Database, workspace_id: uuid.UUID) -> None:
        self._db = database
        self._workspace = workspace_id

    def all(self) -> list[McpConnection]:
        with self._db.session() as session:
            return list(session.scalars(select(McpConnection).where(
                McpConnection.workspace_id == self._workspace).order_by(McpConnection.name)))

    def get(self, connection_id: uuid.UUID) -> McpConnection:
        with self._db.session() as session:
            row = session.get(McpConnection, connection_id)
        if row is None or row.workspace_id != self._workspace:
            raise KeyError(connection_id)
        return row

    def add(self, listing: Listing, way: int, inputs: dict[str, str], name: str,
            actor: str) -> McpConnection:
        if not NAME.fullmatch(name):
            raise ConnectionRefusedByPolicyError(
                "use a name of up to 60 letters, digits, hyphens and underscores")
        if reason := suspended(listing):
            raise ConnectionRefusedByPolicyError(f"this server was withdrawn: {reason}")
        if not 0 <= way < len(listing.connect):
            raise ConnectionRefusedByPolicyError("this server has no such way to connect")
        chosen = listing.connect[way]
        if isinstance(chosen, Manual):
            raise ConnectionRefusedByPolicyError(
                "this server is installed by hand, so there is nothing to add here")
        if isinstance(chosen, Stdio):
            try:
                fill(chosen, inputs)
            except ValueError as exc:
                raise ConnectionRefusedByPolicyError(str(exc)) from exc
        elif inputs:
            raise ConnectionRefusedByPolicyError("this server takes no inputs")
        row = McpConnection(id=uuid.uuid4(), workspace_id=self._workspace, name=name,
                            listing=listing.model_dump(mode="json"), way=way, inputs=inputs,
                            enabled=True)
        try:
            with self._db.session() as session:
                session.add(row)
                record_audit(session, "mcp_connection_added", actor, name,
                             {"server": listing.id, "version": listing.version,
                              "trust": listing.trust})
        except IntegrityError as exc:
            raise ConnectionRefusedByPolicyError(
                f"you already have a connection named '{name}'") from exc
        return row

    def set_enabled(self, connection_id: uuid.UUID, enabled: bool, actor: str) -> None:
        self._change(connection_id, "mcp_connection_enabled" if enabled
                     else "mcp_connection_disabled", actor, {"enabled": enabled})

    def remove(self, connection_id: uuid.UUID, actor: str) -> None:
        self.get(connection_id)
        with self._db.session() as session:
            row = session.get_one(McpConnection, connection_id)
            record_audit(session, "mcp_connection_removed", actor, row.name)
            session.delete(row)

    async def check(self, connection_id: uuid.UUID, agreed: str, secrets: dict[str, str],
                    actor: str) -> CheckResult:
        """``agreed`` is the exact command that the person saw. It is not needed for an address."""
        row = self.get(connection_id)
        listing = Listing.model_validate(row.listing)
        way = listing.connect[row.way]
        if not row.enabled:
            raise ConnectionRefusedByPolicyError("turn this connection on first")
        if reason := suspended(listing):
            raise ConnectionRefusedByPolicyError(f"this server was withdrawn: {reason}")
        if isinstance(way, Manual):
            raise ConnectionRefusedByPolicyError("this server cannot be checked from here")
        if isinstance(way, Stdio) and agreed != command_line(way, row.inputs):
            raise ConnectionRefusedByPolicyError(
                "checking runs a program on this computer. Agree to the exact command first")
        with self._db.session() as session:
            record_audit(session, "mcp_connection_checked", actor, row.name,
                         {"server": listing.id, "version": listing.version})
        result = await check(way, values=row.inputs, secrets=secrets)
        self._change(connection_id, None, actor,
                     {"checked_at": now(), "check": result.model_dump(mode="json")})
        return result

    def _change(self, connection_id: uuid.UUID, action: str | None, actor: str,
                values: dict[str, Any]) -> None:
        self.get(connection_id)
        with self._db.session() as session:
            row = session.get_one(McpConnection, connection_id)
            for key, value in values.items():
                setattr(row, key, value)
            if action:
                record_audit(session, action, actor, row.name)
