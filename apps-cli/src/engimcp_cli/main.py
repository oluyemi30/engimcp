from __future__ import annotations

import asyncio
import json
import logging
import logging.handlers
import os
import shutil
import signal
import subprocess
import sys
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Annotated, Any
from urllib.error import URLError
from urllib.request import urlopen

import typer
from engimcp_core import __version__
from engimcp_core.config import Decision, Home
from engimcp_core.execution import NotAwaitingApprovalError, UnknownToolError
from engimcp_core.platform import Platform
from engimcp_hub import Listing, load, search
from engimcp_sdk import Permission, ToolResult
from pydantic import ValidationError

app = typer.Typer(no_args_is_help=True, add_completion=False,
                  help="EngiMCP: Engineering Without Boundaries.")
modules_app = typer.Typer(no_args_is_help=True, help="List, inspect and switch modules.")
approvals_app = typer.Typer(no_args_is_help=True, help="Decide on calls that need a person.")
config_app = typer.Typer(no_args_is_help=True, help="Read and change settings.")
connect_app = typer.Typer(no_args_is_help=True, help="Connect AI clients and OpenBench.")
app.add_typer(modules_app, name="modules")
app.add_typer(approvals_app, name="approvals")
app.add_typer(config_app, name="config")
app.add_typer(connect_app, name="connect")
firmware_app = typer.Typer(no_args_is_help=True,
                           help="Choose the PlatformIO folders that EngiMCP may read.")
app.add_typer(firmware_app, name="firmware")
hub_app = typer.Typer(no_args_is_help=True, help="Find MCP servers, and check a listing.")
app.add_typer(hub_app, name="hub")


@contextmanager
def opened() -> Iterator[Platform]:
    platform = Platform()
    try:
        yield platform
    finally:
        platform.close()


def fail(message: str) -> typer.Exit:
    typer.echo(f"Error: {message}", err=True)
    return typer.Exit(1)


def show(data: Any) -> None:
    typer.echo(json.dumps(data, indent=2, ensure_ascii=False))


def log_to_file(home: Home) -> None:
    home.create()
    handler = logging.handlers.RotatingFileHandler(home.log, maxBytes=5 << 20, backupCount=3)
    handler.setFormatter(logging.Formatter(
        '{"time":"%(asctime)s","level":"%(levelname)s","logger":"%(name)s","message":%(json)s}'))

    class AsJson(logging.Filter):
        def filter(self, record: logging.LogRecord) -> bool:
            text = record.getMessage()
            if record.exc_info:
                text += "\n" + logging.Formatter().formatException(record.exc_info)
                record.exc_info, record.exc_text = None, None
            record.json = json.dumps(text)
            return True

    handler.addFilter(AsJson())
    logging.basicConfig(level=logging.INFO, handlers=[handler], force=True)


@app.callback(invoke_without_command=True)
def root(version: Annotated[bool, typer.Option("--version")] = False) -> None:
    if version:
        typer.echo(__version__)
        raise typer.Exit


@app.command()
def init() -> None:
    """Create the data folder, database and API token."""
    with opened() as platform:
        if not (platform.home.path / "config.json").exists():
            platform.home.save(platform.home.stored())
        platform.home.api_token()
        typer.echo(f"Ready: {platform.home.path}\nNext: engimcp doctor")


@app.command()
def doctor() -> None:
    """Check modules and external programs."""
    broken = False
    typer.echo(f"EngiMCP {__version__}, Python {sys.version.split()[0]}")
    with opened() as platform:
        typer.echo(f"Data folder: {platform.home.path}")
        for record in platform.registry.records():
            info = platform.describe_module(record)
            broken |= info["status"] == "failed"
            typer.echo(f"\n{record.id}: {info['status']}"
                       + (f" ({info['reason']})" if info["reason"] else ""))
            for item in info["requirements"]:
                typer.echo(f"  {item['name']}: "
                           f"{'found' if item['available'] else 'missing'}. {item['detail']}")
    if broken:
        raise typer.Exit(1)


@app.command()
def run(tool: str, arguments: Annotated[str, typer.Argument(help="JSON object")] = "{}") -> None:
    """Run one tool and print its result."""
    try:
        data = json.loads(arguments)
    except json.JSONDecodeError as exc:
        raise fail(f"the arguments are not valid JSON: {exc}") from exc
    with opened() as platform:
        try:
            result = asyncio.run(platform.executions.execute(
                tool, data, project_id=platform.default_project_id, source="cli"))
        except UnknownToolError as exc:
            raise fail(str(exc)) from exc
    show(result.model_dump(mode="json"))
    if result.status == "error":
        raise typer.Exit(1)


@app.command()
def mcp(project: Annotated[str | None, typer.Option(help="Project id for the history")] = None,
        ) -> None:
    """Serve MCP over stdio. An AI client starts this command."""
    from engimcp_core.gateway import serve_stdio

    log_to_file(Home.default())
    with opened() as platform:
        project_id = None
        if project:
            try:
                project_id = uuid.UUID(project)
            except ValueError as exc:
                raise fail("the project id is not valid") from exc
            if platform.project(project_id) is None:
                raise fail("there is no project with this id")
        asyncio.run(serve_stdio(platform, project_id))


# --- server --------------------------------------------------------------------------------------


def server_state(home: Home) -> dict[str, Any] | None:
    try:
        state: dict[str, Any] = json.loads((home.path / "server.json").read_text("utf-8"))
        return state
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def healthy(state: dict[str, Any]) -> bool:
    if state["tls"]:
        try:
            os.kill(state["pid"], 0)
        except OSError:
            return False
        return True
    try:
        with urlopen(f"http://127.0.0.1:{state['port']}/health", timeout=2) as reply:
            return bool(reply.status == 200)
    except (URLError, OSError):
        return False


@app.command()
def start(
    host: Annotated[str, typer.Option()] = "127.0.0.1",
    port: Annotated[int, typer.Option(min=1, max=65535)] = 8765,
    detach: Annotated[bool, typer.Option(help="Run in the background")] = False,
    tls_cert: Annotated[Path | None, typer.Option(exists=True, dir_okay=False)] = None,
    tls_key: Annotated[Path | None, typer.Option(exists=True, dir_okay=False)] = None,
    allowed_host: Annotated[list[str] | None, typer.Option(help="Extra Host name")] = None,
    allowed_origin: Annotated[list[str] | None, typer.Option(help="Extra browser origin")] = None,
) -> None:
    """Start the HTTP API and the remote MCP endpoint."""
    import uvicorn
    from engimcp_api import create_app
    from engimcp_api.app import LOCAL_HOSTS, STUDIO_ORIGINS, is_loopback, origin_of

    if bool(tls_cert) != bool(tls_key):
        raise fail("give both --tls-cert and --tls-key")
    if not is_loopback(host) and not tls_cert:
        raise fail("listening beyond this computer needs --tls-cert and --tls-key")
    home = Home.default()
    if (state := server_state(home)) and healthy(state):
        raise fail(f"already running on port {state['port']}")
    if detach:
        log_to_file(home)
        arguments = [a for a in sys.argv[1:] if a != "--detach"]
        with open(home.log, "ab") as output:
            child = subprocess.Popen(  # noqa: S603 - re-runs this same command
                [sys.executable, "-m", "engimcp_cli.main", *arguments], stdin=subprocess.DEVNULL,
                stdout=output, stderr=output, start_new_session=True)
        for _ in range(60):
            time.sleep(0.25)
            if (state := server_state(home)) and state["pid"] == child.pid and healthy(state):
                typer.echo(f"Running on port {port} (process {child.pid})")
                return
            if child.poll() is not None:
                break
        raise fail(f"the server did not start; see {home.log}")
    try:
        origins = [origin_of(o) for o in allowed_origin or []]
    except ValueError as exc:
        raise fail(str(exc)) from exc
    log_to_file(home)
    with opened() as platform:
        api = create_app(platform, allowed_hosts=[*LOCAL_HOSTS, *(allowed_host or [])],
                         allowed_origins=[*STUDIO_ORIGINS, *origins])
        file = home.path / "server.json"
        file.write_text(json.dumps({"pid": os.getpid(), "port": port, "tls": bool(tls_cert)}))
        typer.echo(f"API and MCP on http{'s' if tls_cert else ''}://{host}:{port} (Ctrl+C stops)")
        try:
            uvicorn.run(api, host=host, port=port, log_config=None, server_header=False,
                        ssl_certfile=tls_cert, ssl_keyfile=tls_key,
                        timeout_graceful_shutdown=5)  # a stuck request must not keep it alive
        finally:
            if (state := server_state(home)) and state["pid"] == os.getpid():
                file.unlink(missing_ok=True)


@app.command()
def stop() -> None:
    """Stop the background server."""
    home = Home.default()
    state = server_state(home)
    if not state or not healthy(state):
        (home.path / "server.json").unlink(missing_ok=True)
        typer.echo("Not running")
        return
    os.kill(state["pid"], signal.SIGTERM)
    for _ in range(40):
        time.sleep(0.25)
        if not healthy(state):
            typer.echo("Stopped")
            return
    raise fail(f"process {state['pid']} did not stop")


@app.command()
def status() -> None:
    """Show whether the server is running."""
    state = server_state(Home.default())
    if state and healthy(state):
        typer.echo(f"Running on port {state['port']} (process {state['pid']})")
    else:
        typer.echo("Not running")
        raise typer.Exit(3)


@app.command()
def logs(lines: Annotated[int, typer.Option("--lines", "-n", min=1, max=10000)] = 50) -> None:
    """Print the end of the log."""
    file = Home.default().log
    if file.exists():
        for line in file.read_text("utf-8", errors="replace").splitlines()[-lines:]:
            typer.echo(line)


# --- modules -------------------------------------------------------------------------------------


@modules_app.command("list")
def modules_list() -> None:
    with opened() as platform:
        for record in platform.registry.records():
            state, reason = platform.registry.status(record)
            typer.echo(f"{record.id:<24} {state.value:<10} {len(record.tools):>3} tools"
                       + (f"  {reason}" if reason else ""))


@modules_app.command("inspect")
def modules_inspect(module_id: str) -> None:
    with opened() as platform:
        if (record := platform.registry.get(module_id)) is None:
            raise fail(f"there is no module '{module_id}'")
        show(platform.describe_module(record))


def _switch(module_id: str, enabled: bool) -> None:
    with opened() as platform:
        try:
            platform.set_enabled(module_id, enabled, "cli")
        except KeyError as exc:
            raise fail(f"there is no module '{module_id}'") from exc
        typer.echo(f"{module_id} is {'on' if enabled else 'off'}")


@modules_app.command("enable")
def modules_enable(module_id: str) -> None:
    _switch(module_id, True)


@modules_app.command("disable")
def modules_disable(module_id: str) -> None:
    _switch(module_id, False)


@modules_app.command("trust")
def modules_trust(name: Annotated[str, typer.Argument(help="<distribution>:<module id>")]) -> None:
    """Allow an installed third-party module to load. Review its code first."""
    home = Home.default()
    config = home.stored()
    if name.count(":") != 1:
        raise fail("write it as <distribution>:<module id>")
    typer.confirm(f"'{name}' will run with your user account's full access. Trust it?", abort=True)
    if name not in config.trusted_modules:
        config.trusted_modules = [*config.trusted_modules, name]
        home.save(config)
    typer.echo("Trusted. Restart running EngiMCP servers to load it.")


# --- firmware folders ----------------------------------------------------------------------------


@firmware_app.command("add")
def firmware_add(folder: Annotated[Path, typer.Argument(exists=True, file_okay=False)],
                 name: Annotated[str | None, typer.Option(help="A short name for it")] = None,
                 ) -> None:
    """Let EngiMCP and connected AI clients read this PlatformIO project. Builds still ask first."""
    with opened() as platform:
        try:
            label = platform.add_firmware_project(folder.resolve(), name, "cli")
        except ValueError as exc:
            raise fail(str(exc)) from exc
    typer.echo(f"Added as '{label}'. Try: engimcp run validate_firmware_project "
               f"'{json.dumps({'project': label})}'")


@firmware_app.command("list")
def firmware_list() -> None:
    for name, folder in sorted(Home.default().load().firmware_projects.items()):
        typer.echo(f"{name:<24} {folder}")


@firmware_app.command("remove")
def firmware_remove(name: str) -> None:
    """Stop reading the folder. Its files are not touched."""
    with opened() as platform:
        try:
            platform.remove_firmware_project(name, "cli")
        except KeyError as exc:
            raise fail(f"there is no firmware project '{name}'") from exc
    typer.echo("Removed. The files are still there.")


# --- MCP Hub --------------------------------------------------------------------------------------


@hub_app.command("search")
def hub_search(query: Annotated[str, typer.Argument()] = "") -> None:
    """Search the servers that ship with EngiMCP."""
    for s in search(query):
        typer.echo(f"{s.id:<22} {s.trust:<11} {s.version:<14} {s.description}")


@hub_app.command("show")
def hub_show(server: str) -> None:
    """Print one listing."""
    found = next((s for s in load() if s.id == server), None)
    if found is None:
        raise fail(f"there is no server '{server}' in the list")
    typer.echo(found.model_dump_json(indent=2, exclude_defaults=True))


@hub_app.command("validate")
def hub_validate(file: Annotated[Path, typer.Argument(exists=True, dir_okay=False)]) -> None:
    """Check a listing before you submit it."""
    try:
        found = Listing.model_validate_json(file.read_text("utf-8"))
    except ValidationError as exc:
        for problem in exc.errors(include_url=False, include_input=False):
            typer.echo(f"{'.'.join(map(str, problem['loc'])) or 'listing'}: {problem['msg']}",
                       err=True)
        raise typer.Exit(1) from exc
    if found.id != file.stem:
        raise fail(f"name the file {found.id}.json")
    typer.echo(f"{found.name} {found.version} is a valid listing")


# --- approvals -----------------------------------------------------------------------------------


@approvals_app.command("list")
def approvals_list() -> None:
    with opened() as platform:
        for row in platform.history(status="approval_required", limit=200):
            typer.echo(f"{row.id}  {row.tool}  {row.created_at:%Y-%m-%d %H:%M} UTC  "
                       f"{json.dumps(row.arguments)[:200]}")


@approvals_app.command("approve")
def approvals_approve(execution_id: uuid.UUID) -> None:
    with opened() as platform:
        try:
            result: ToolResult = asyncio.run(platform.executions.approve(execution_id, "cli"))
        except (NotAwaitingApprovalError, UnknownToolError) as exc:
            raise fail(str(exc) or "this execution is not waiting for approval") from exc
    show(result.model_dump(mode="json"))


@approvals_app.command("reject")
def approvals_reject(execution_id: uuid.UUID) -> None:
    with opened() as platform:
        try:
            platform.executions.reject(execution_id, "cli")
        except NotAwaitingApprovalError as exc:
            raise fail("this execution is not waiting for approval") from exc
    typer.echo("Rejected")


# --- configuration -------------------------------------------------------------------------------


@config_app.command("show")
def config_show() -> None:
    show(Home.default().load().model_dump(mode="json"))


@config_app.command("set")
def config_set(key: Annotated[str, typer.Argument(help="ngspice_path, openbench_path, "
                                                       "platformio_path or a "
                                                       "permission such as artifact:write")],
               value: str) -> None:
    home = Home.default()
    config = home.stored()
    try:
        if key in ("ngspice_path", "openbench_path", "platformio_path"):
            setattr(config, key, value)
        elif key in set(Permission):
            config.permissions = {**config.permissions, Permission(key): Decision(value)}
        else:
            raise fail(f"unknown setting '{key}'")
    except (ValidationError, ValueError) as exc:
        message = exc.errors()[0]["msg"] if isinstance(exc, ValidationError) else str(exc)
        raise fail(message) from exc
    home.save(config)
    typer.echo(f"{key} = {value}")


@connect_app.command("client")
def connect_client() -> None:
    """Print the MCP configuration for a local AI client. Nothing is changed."""
    command = shutil.which("engimcp") or sys.argv[0]
    show({"mcpServers": {"engimcp": {"command": str(Path(command).resolve()), "args": ["mcp"]}}})


@connect_app.command("openbench")
def connect_openbench(path: Annotated[Path, typer.Argument(exists=True, file_okay=False)]) -> None:
    """Use a built OpenBench checkout. The checkout is not changed."""
    from engimcp_openbench.client import SERVERS, locate
    from engimcp_sdk import EngineeringError

    home, full = Home.default(), path.resolve()
    try:
        for server in SERVERS:
            locate({"openbench_path": str(full)}, server)
    except EngineeringError as exc:
        raise fail(exc.message) from exc
    config = home.stored()
    config.openbench_path = str(full)
    home.save(config)
    typer.echo(f"Connected to {full}\nCheck it with: engimcp run inspect_openbench")


if __name__ == "__main__":
    app()
