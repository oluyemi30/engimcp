"""The hosted MCP endpoint that anyone can add to an AI client.

It differs from the local server in what it leaves out: there is no history, no file storage, no
approval, no OpenBench and no HTTP API. Inputs and results are not written anywhere. It has no
sign-in, so every tool here must be free of side effects.
"""

from __future__ import annotations

import logging
import os
import tempfile
import time
from collections import deque
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from importlib.metadata import entry_points
from pathlib import Path

from engimcp_core import __version__
from engimcp_core.config import Config, Decision, Home
from engimcp_core.gateway import WEBSITE, build_server
from engimcp_core.platform import Platform
from engimcp_core.registry import GROUP
from engimcp_sdk import Permission
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from mcp.server.transport_security import TransportSecuritySettings

MODULES = {f"engimcp.{name}" for name in ("mathematics", "electronics", "electrical", "civil",
                                          "mechanical", "fluids", "optics", "control")}
ALLOWED = {Permission.COMPUTE, Permission.ENGINE_RUN}
MAX_BODY = 256 << 10
MAX_ACTIVE = 24
MAX_PER_MINUTE = 600


class Limiter:
    """Protects one instance. It is not per user: AI clients share the addresses they call from."""

    def __init__(self, active: int = MAX_ACTIVE, per_minute: int = MAX_PER_MINUTE) -> None:
        self._max_active, self._per_minute = active, per_minute
        self._active = 0
        self._starts: deque[float] = deque()

    def enter(self) -> bool:
        now = time.monotonic()
        while self._starts and now - self._starts[0] > 60:
            self._starts.popleft()
        if self._active >= self._max_active or len(self._starts) >= self._per_minute:
            return False
        self._active += 1
        self._starts.append(now)
        return True

    def leave(self) -> None:
        self._active -= 1


def public_platform(folder: Path) -> Platform:
    home = Home(folder)
    home.save(Config(permissions={p: Decision.ALLOW if p in ALLOWED else Decision.DENY
                                  for p in Permission}))
    entries = [e for e in entry_points(group=GROUP) if e.name in MODULES]
    return Platform(home, entries, record=False)


def create_public_app(platform: Platform, limiter: Limiter | None = None) -> FastAPI:
    limits = limiter or Limiter()
    exposed = [t for r in platform.registry.ready() for t in r.tools.values()]
    if unsafe := [t.name for t in exposed if not t.permissions <= ALLOWED]:
        raise RuntimeError(f"these tools must not be public: {', '.join(unsafe)}")
    # Host checks protect servers on a private network from rebinding. This one is public.
    mcp_app = build_server(platform, history=False).streamable_http_app(
        json_response=True, stateless_http=True, max_request_body_size=MAX_BODY,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False))

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        async with mcp_app.router.lifespan_context(mcp_app):
            yield

    app = FastAPI(title="EngiMCP", version=__version__, lifespan=lifespan, docs_url=None,
                  redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def guard(request: Request, call_next: Callable[[Request], Awaitable[Response]],
                    ) -> Response:
        if request.url.path != "/mcp" or request.method != "POST":
            return await call_next(request)
        length = request.headers.get("content-length", "")
        if not length.isdigit() or int(length) > MAX_BODY:
            return JSONResponse({"detail": "the request is too large or has no length"}, 413)
        if not limits.enter():
            return JSONResponse({"detail": "EngiMCP is busy. Try again in a minute."}, 429,
                                headers={"Retry-After": "30"})
        try:
            return await call_next(request)
        finally:
            limits.leave()

    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"],
                       allow_headers=["*"], expose_headers=["Mcp-Session-Id"])

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    @app.get("/")
    def home() -> RedirectResponse:
        return RedirectResponse(WEBSITE)

    app.mount("/", mcp_app)
    return app


def main() -> None:
    import uvicorn

    logging.basicConfig(level=logging.WARNING)
    with tempfile.TemporaryDirectory(prefix="engimcp-") as folder:
        # The container has to listen on every interface; the host puts TLS in front of it.
        uvicorn.run(create_public_app(public_platform(Path(folder))),
                    host="0.0.0.0", port=int(os.environ.get("PORT", "8080")),  # noqa: S104
                    log_level="warning", access_log=False, server_header=False)


if __name__ == "__main__":
    main()
