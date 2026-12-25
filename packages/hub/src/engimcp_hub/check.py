"""Does a server answer? This connects once, asks for its tools, and hangs up.

Checking a local server runs its code with the person's own rights, exactly as their AI client
would. The caller has to show the command first and pass back the line that the person agreed to.
"""

from __future__ import annotations

import asyncio
import logging
import os
import shlex
import shutil
import socket
import tempfile
import time
from ipaddress import ip_address
from typing import Any
from urllib.parse import urlsplit

import httpx2
from mcp import Client
from mcp.client.stdio import StdioServerParameters
from mcp.client.streamable_http import streamable_http_client
from pydantic import BaseModel

from .listing import Remote, Stdio, fill, is_local

log = logging.getLogger(__name__)
#: The first start downloads the package.
LOCAL_SECONDS, REMOTE_SECONDS = 180.0, 30.0
#: What a server sees of our environment. It never gets keys that happen to be set.
PASSED_ON = ("PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "TEMP", "TMP",
             "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA",
             "PROGRAMFILES", "LANG", "LC_ALL", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY",
             "http_proxy", "https_proxy", "no_proxy", "SSL_CERT_FILE", "NODE_EXTRA_CA_CERTS",
             "UV_SYSTEM_CERTS")
_HOW = {"npx": "Node.js (https://nodejs.org)", "uvx": "uv (https://docs.astral.sh/uv)"}


class CheckResult(BaseModel):
    reachable: bool
    message: str
    seconds: float = 0
    server_name: str = ""
    server_version: str = ""
    tools: list[str] = []


def command_line(way: Stdio, values: dict[str, str]) -> str:
    return shlex.join(fill(way, values))


async def _ask(target: Any) -> CheckResult:
    async with Client(target, read_timeout_seconds=LOCAL_SECONDS) as client:
        tools = (await client.list_tools()).tools
        info = client.server_info
        return CheckResult(
            reachable=True, message=f"It answered with {len(tools)} "
                                    f"{'tool' if len(tools) == 1 else 'tools'}.",
            server_name=str(info.name)[:100] if info else "",
            server_version=str(info.version)[:60] if info else "",
            tools=[t.name[:120] for t in tools][:300])


async def _public(url: str) -> str | None:
    """A reason not to connect. A listing must not send us to a router or a cloud's own address."""
    parts = urlsplit(url)
    host = parts.hostname or ""
    if is_local(host):
        return None
    try:
        found = await asyncio.get_running_loop().getaddrinfo(
            host, parts.port or 443, type=socket.SOCK_STREAM)
    except OSError:
        # Behind a proxy, names are often resolved there and not here.
        return None if os.environ.get("HTTPS_PROXY") else "That address does not exist."
    if any(not ip_address(str(item[4][0]).partition("%")[0]).is_global for item in found):
        return "That address is inside a private network, so EngiMCP does not connect to it."
    return None


def _http_reason(exc: BaseException) -> str | None:
    """The status or network problem that is buried in the task group's error."""
    if isinstance(exc, BaseExceptionGroup):
        return next((r for e in exc.exceptions if (r := _http_reason(e))), None)
    if isinstance(exc, httpx2.HTTPStatusError):
        code = exc.response.status_code
        if code in (401, 403):
            return ("The server is there, and it wants you to sign in. Your AI client does that "
                    "when it connects.")
        return f"The server answered with an error ({code})."
    if isinstance(exc, httpx2.TransportError):
        return "The server did not answer."
    return _http_reason(exc.__cause__) if exc.__cause__ else None


async def _check_remote(way: Remote, token: str) -> CheckResult:
    if problem := await _public(way.url):
        return CheckResult(reachable=False, message=problem)
    seen: list[int] = []

    async def note(response: httpx2.Response) -> None:
        seen.append(response.status_code)

    headers = {"Authorization": f"Bearer {token}"} if token else {}
    # Redirects stay off: one could carry the token to another host.
    async with httpx2.AsyncClient(headers=headers, timeout=REMOTE_SECONDS, follow_redirects=False,
                                 event_hooks={"response": [note]}) as http:
        try:
            async with asyncio.timeout(REMOTE_SECONDS):
                return await _ask(streamable_http_client(way.url, http_client=http))
        except TimeoutError:
            message = "The server did not answer in time."
        except Exception as exc:
            log.info("connection check failed", exc_info=True)
            wants = next((s for s in seen if s in (401, 403)), None)
            message = (
                "The server is there, and it wants you to sign in. Your AI client does that when "
                "it connects." if wants and not token else
                "The server refused the token." if wants else
                _http_reason(exc) or ("The address answered, but not as an MCP server." if seen
                                      else "The server did not answer."))
    return CheckResult(reachable=False, message=message)


async def _check_local(way: Stdio, values: dict[str, str], environment: dict[str, str],
                       ) -> CheckResult:
    command = fill(way, values)
    program = shutil.which(command[0])
    if not program:
        return CheckResult(reachable=False, message=f"{way.runner} was not found. Install "
                                                    f"{_HOW[way.runner]} first.")
    allowed = {e.name for e in way.environment}
    given = {k: v for k, v in environment.items() if k in allowed and v}
    if missing := [e.name for e in way.environment if e.required and e.name not in given]:
        return CheckResult(reachable=False, message=f"{missing[0]} is needed for this check.")
    child = {k: os.environ[k] for k in PASSED_ON if k in os.environ} | given
    with tempfile.TemporaryDirectory(prefix="engimcp-check-",
                                     ignore_cleanup_errors=True) as folder:
        try:
            async with asyncio.timeout(LOCAL_SECONDS):
                return await _ask(StdioServerParameters(command=program, args=command[1:],
                                                        env=child, cwd=folder))
        except TimeoutError:
            message = "It did not answer within three minutes, and was stopped."
        except Exception:
            log.info("connection check failed", exc_info=True)
            message = ("It started but did not answer as an MCP server. It may need software or "
                       "settings that are missing.")
    return CheckResult(reachable=False, message=message)


async def check(way: Stdio | Remote, *, values: dict[str, str] | None = None,
                secrets: dict[str, str] | None = None) -> CheckResult:
    """Secrets are used for this one check. They are not stored, logged or returned."""
    started = time.monotonic()
    if isinstance(way, Remote):
        token = (secrets or {}).get(way.token.name, "") if way.token else ""
        result = await _check_remote(way, token)
    else:
        result = await _check_local(way, values or {}, secrets or {})
    result.seconds = round(time.monotonic() - started, 1)
    return result
