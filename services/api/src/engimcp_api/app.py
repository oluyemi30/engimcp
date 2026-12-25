from __future__ import annotations

import logging
import re
import secrets
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable, Iterable
from contextlib import asynccontextmanager
from typing import Annotated, Any
from urllib.parse import urlsplit

from engimcp_core import __version__
from engimcp_core.execution import NotAwaitingApprovalError, UnknownToolError
from engimcp_core.gateway import build_server
from engimcp_core.platform import NameTakenError, Platform
from engimcp_core.storage import Artifact, Project, ToolExecution
from engimcp_sdk import ToolResult
from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import BaseModel, ConfigDict, Field

log = logging.getLogger(__name__)
LOCAL_HOSTS = ("localhost", "127.0.0.1", "[::1]")
STUDIO_ORIGINS = ("http://localhost:3000", "http://127.0.0.1:3000")
MAX_BODY = 2 << 20


class ExecuteBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    arguments: dict[str, Any] = Field(default_factory=dict)
    project_id: uuid.UUID | None = None


class ProjectBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=2000)


def project_json(project: Project, executions: int | None = None) -> dict[str, Any]:
    return {"id": str(project.id), "name": project.name, "description": project.description,
            "created_at": project.created_at.isoformat(),
            **({"executions": executions} if executions is not None else {})}


def execution_json(row: ToolExecution, full: bool = False) -> dict[str, Any]:
    return {"id": str(row.id), "project_id": str(row.project_id), "module_id": row.module_id,
            "module_version": row.module_version, "tool": row.tool, "source": row.source,
            "status": row.status, "duration_ms": row.duration_ms,
            "created_at": row.created_at.isoformat(),
            **({"arguments": row.arguments, "result": row.result} if full else {})}


def artifact_json(row: Artifact) -> dict[str, Any]:
    return {"id": str(row.id), "filename": row.filename, "media_type": row.media_type,
            "size": row.size, "sha256": row.sha256, "execution_id": str(row.execution_id),
            "created_at": row.created_at.isoformat()}


def host_name(header: str) -> str:
    return re.sub(r":\d+$", "", header.lower())


def create_app(platform: Platform, *, allowed_hosts: Iterable[str] = LOCAL_HOSTS,
               allowed_origins: Iterable[str] = STUDIO_ORIGINS) -> FastAPI:
    hosts, origins = {h.lower() for h in allowed_hosts}, set(allowed_origins)
    token = platform.home.api_token()
    # The middleware below checks host, origin and token for every route, /mcp included.
    mcp_app = build_server(platform).streamable_http_app(
        json_response=True, stateless_http=True, max_request_body_size=MAX_BODY,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False))

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        async with mcp_app.router.lifespan_context(mcp_app):
            yield

    app = FastAPI(title="EngiMCP API", version=__version__, lifespan=lifespan, docs_url=None,
                  redoc_url=None, openapi_url="/api/openapi.json")

    @app.middleware("http")
    async def guard(request: Request, call_next: Callable[[Request], Awaitable[Response]],
                    ) -> Response:
        def refuse(status: int, message: str) -> JSONResponse:
            return JSONResponse({"detail": message}, status_code=status)

        if host_name(request.headers.get("host", "")) not in hosts:
            return refuse(421, "this host name is not allowed")
        origin = request.headers.get("origin")
        if origin is not None and origin not in origins:
            return refuse(403, "this origin is not allowed")
        if request.url.path != "/health":
            scheme, _, given = request.headers.get("authorization", "").partition(" ")
            if scheme.lower() != "bearer" or not secrets.compare_digest(
                    given.encode(), token.encode()):
                refusal = refuse(401, "a valid API token is required")
                refusal.headers["WWW-Authenticate"] = "Bearer"
                return refusal
        length = request.headers.get("content-length", "0")
        if not length.isdigit() or int(length) > MAX_BODY or "chunked" in request.headers.get(
                "transfer-encoding", "").lower():
            return refuse(413, "the request body is too large or has no declared length")
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        return response

    def missing(what: str) -> HTTPException:
        return HTTPException(404, f"{what} was not found")

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/status")
    def status() -> dict[str, Any]:
        config = platform.config()
        modules = [platform.describe_module(r) for r in platform.registry.records()]
        return {
            "version": __version__,
            "modules": {m["id"]: m["status"] for m in modules},
            "engines": list({r["name"]: r for m in modules for r in m["requirements"]}.values()),
            "permissions": {str(k): str(v) for k, v in config.permissions.items()},
            "awaiting_approval": len(platform.history(status="approval_required", limit=200)),
        }

    @app.get("/api/modules")
    def modules() -> list[dict[str, Any]]:
        return [platform.describe_module(r) for r in platform.registry.records()]

    @app.post("/api/modules/{module_id}/{action}")
    def switch(module_id: str, action: str) -> dict[str, Any]:
        record = platform.registry.get(module_id)
        if record is None or action not in ("enable", "disable"):
            raise missing("that module or action")
        platform.set_enabled(module_id, action == "enable", "api")
        return platform.describe_module(record)

    @app.get("/api/tools")
    def tools() -> list[dict[str, Any]]:
        return platform.ready_tools()

    @app.post("/api/tools/{name}/execute")
    async def execute(name: str, body: ExecuteBody) -> ToolResult:
        project_id = body.project_id or platform.default_project_id
        if platform.project(project_id) is None:
            raise missing("that project")
        try:
            return await platform.executions.execute(name, body.arguments, project_id=project_id,
                                                     source="api")
        except UnknownToolError as exc:
            raise HTTPException(404, str(exc)) from exc

    @app.get("/api/executions")
    def executions(project_id: uuid.UUID | None = None,
                   status: Annotated[str | None, Query(max_length=20)] = None,
                   limit: Annotated[int, Query(ge=1, le=200)] = 50,
                   offset: Annotated[int, Query(ge=0)] = 0) -> list[dict[str, Any]]:
        return [execution_json(r) for r in platform.history(
            project_id=project_id, status=status, limit=limit, offset=offset)]

    @app.get("/api/executions/{execution_id}")
    def execution(execution_id: uuid.UUID) -> dict[str, Any]:
        if (row := platform.execution(execution_id)) is None:
            raise missing("that execution")
        return execution_json(row, full=True)

    @app.post("/api/executions/{execution_id}/approve")
    async def approve(execution_id: uuid.UUID) -> ToolResult:
        try:
            return await platform.executions.approve(execution_id, "api")
        except NotAwaitingApprovalError as exc:
            raise HTTPException(409, "this execution is not waiting for approval") from exc
        except UnknownToolError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.post("/api/executions/{execution_id}/reject")
    def reject(execution_id: uuid.UUID) -> ToolResult:
        try:
            return platform.executions.reject(execution_id, "api")
        except NotAwaitingApprovalError as exc:
            raise HTTPException(409, "this execution is not waiting for approval") from exc

    @app.get("/api/projects")
    def projects() -> list[dict[str, Any]]:
        return [project_json(p, n) for p, n in platform.projects()]

    @app.post("/api/projects", status_code=201)
    def create_project(body: ProjectBody) -> dict[str, Any]:
        try:
            return project_json(platform.create_project(body.name, body.description, "api"), 0)
        except NameTakenError as exc:
            raise HTTPException(409, "a project with this name exists") from exc

    @app.get("/api/projects/{project_id}")
    def project(project_id: uuid.UUID) -> dict[str, Any]:
        if (row := platform.project(project_id)) is None:
            raise missing("that project")
        return {**project_json(row),
                "artifacts": [artifact_json(a) for a in platform.list_artifacts(project_id)]}

    @app.get("/api/artifacts/{artifact_id}")
    def artifact(artifact_id: uuid.UUID) -> FileResponse:
        row = platform.artifact(artifact_id)
        if row is None or not (path := platform.artifacts.path(row.id)).is_file():
            raise missing("that file")
        # Always a download: a browser must never render generated content on this origin.
        return FileResponse(path, media_type="application/octet-stream", filename=row.filename)

    @app.get("/api/audit")
    def audit(limit: Annotated[int, Query(ge=1, le=500)] = 100) -> list[dict[str, Any]]:
        return [{"action": a.action, "actor": a.actor, "subject": a.subject, "detail": a.detail,
                 "created_at": a.created_at.isoformat()} for a in platform.audit(limit)]

    app.mount("/", mcp_app)
    return app


def is_loopback(host: str) -> bool:
    return host in ("localhost", "::1") or host.startswith("127.")


def origin_of(url: str) -> str:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.netloc or parts.path not in ("", "/"):
        raise ValueError(f"'{url}' is not an origin such as https://studio.example.com")
    return f"{parts.scheme}://{parts.netloc}"
