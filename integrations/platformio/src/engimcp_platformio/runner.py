"""Starts PlatformIO for a fixed set of operations. There is no way to pass it other arguments.

PlatformIO can flash a board, open a serial monitor and run any target that a project defines. None
of that can be reached from here: every operation names its own targets, and names that reach the
command line are checked first.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import os
import re
import shutil
import signal
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from engimcp_sdk import EngineFailedError, EngineUnavailableError, InvalidInputError

MAX_OUTPUT = 8 << 20
ENVIRONMENT_NAME = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$")
#: Compile and measure. Naming the targets matters: without it, PlatformIO uses the project's own
#: "targets" option, and "targets = upload" would flash the board.
#: Do not add "checkprogsize": "buildprog" runs it already, and naming both makes a dependency cycle.
BUILD_TARGETS = ("buildprog",)
#: What the child sees of our environment. A project can read variables with ${sysenv.NAME}, so
#: passing everything would hand it any key that happens to be set.
PASSED_ON = ("PATH", "HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "SYSTEMROOT", "WINDIR",
             "SYSTEMDRIVE", "COMSPEC", "PATHEXT", "TEMP", "TMP", "TMPDIR", "APPDATA",
             "LOCALAPPDATA", "PROGRAMDATA", "LANG", "LC_ALL", "PLATFORMIO_CORE_DIR", "HTTP_PROXY",
             "HTTPS_PROXY", "NO_PROXY", "SSL_CERT_FILE", "REQUESTS_CA_BUNDLE")


@dataclass(frozen=True)
class Output:
    code: int
    text: str


def find_platformio(settings: Mapping[str, str] | None = None) -> str:
    configured = (settings or {}).get("platformio_path", "")
    folder = "Scripts" if os.name == "nt" else "bin"
    # The PlatformIO extension for VS Code installs here and does not change PATH.
    private = core_folder() / "penv" / folder
    found = shutil.which(configured) if configured else (
        shutil.which("pio") or shutil.which("platformio") or shutil.which("pio", path=str(private)))
    if not found:
        raise EngineUnavailableError(
            "PlatformIO was not found. Install it (https://docs.platformio.org/en/latest/core/"
            "installation/) or run: engimcp config set platformio_path <path>")
    return os.path.abspath(found)


def core_folder() -> Path:
    """Where PlatformIO keeps its platforms and packages."""
    if chosen := os.environ.get("PLATFORMIO_CORE_DIR"):
        return Path(chosen)
    usual = Path.home() / ".platformio"
    # On Windows, PlatformIO prefers a short path at the root of the drive when it exists.
    short = Path(usual.drive + "\\.platformio") if os.name == "nt" else usual
    return short if short.is_dir() else usual


def child_environment() -> dict[str, str]:
    kept = {k: v for k, v in os.environ.items() if k.upper() in PASSED_ON}
    return {**kept, "PLATFORMIO_SETTING_ENABLE_TELEMETRY": "No", "PLATFORMIO_NO_ANSI": "true",
            "PLATFORMIO_DISABLE_PROGRESSBAR": "true", "PYTHONIOENCODING": "utf-8",
            "PYTHONUTF8": "1"}


async def _stop(process: asyncio.subprocess.Process) -> None:
    """End the process and everything it started, compilers included."""
    if sys.platform == "win32":
        tool = Path(os.environ.get("SYSTEMROOT", r"C:\Windows")) / "System32" / "taskkill.exe"
        with contextlib.suppress(OSError):
            killer = await asyncio.create_subprocess_exec(
                str(tool), "/PID", str(process.pid), "/T", "/F",
                stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
            await killer.wait()
        if process.returncode is None:
            with contextlib.suppress(ProcessLookupError):
                process.kill()
    else:
        with contextlib.suppress(ProcessLookupError):
            os.killpg(process.pid, signal.SIGKILL)
    await process.wait()


async def _run(settings: Mapping[str, str], *arguments: str, folder: Path | None = None) -> Output:
    process = await asyncio.create_subprocess_exec(
        find_platformio(settings), *arguments, cwd=folder, env=child_environment(),
        stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT, start_new_session=os.name == "posix")
    assert process.stdout is not None  # noqa: S101 - it is a pipe
    kept = bytearray()
    try:
        while chunk := await process.stdout.read(1 << 16):
            kept += chunk
            if len(kept) > MAX_OUTPUT:
                del kept[: MAX_OUTPUT // 2]
        await process.wait()
    finally:  # also runs when the execution manager cancels us on timeout
        if process.returncode is None:
            await _stop(process)
    return Output(process.returncode or 0, kept.decode("utf-8", "replace").replace("\r\n", "\n"))


def _parsed(output: Output, what: str) -> Any:
    # A notice, such as one about a new version, can come before the JSON.
    for line in reversed(output.text.splitlines()):
        if line[:1] in "[{" and line:
            with contextlib.suppress(json.JSONDecodeError):
                return json.loads(line)
    reason = " ".join(output.text.split())[-400:]
    raise EngineFailedError(f"PlatformIO could not {what}: {reason or f'exit {output.code}'}")


async def version(settings: Mapping[str, str]) -> str:
    output = await asyncio.wait_for(_run(settings, "--version"), 20)
    found = re.search(r"PlatformIO Core, version ([\w.+-]+)", output.text)
    if not found:
        raise EngineUnavailableError("the configured program is not PlatformIO")
    return found.group(1)


async def read_config(settings: Mapping[str, str], root: Path) -> dict[str, dict[str, Any]]:
    """The project's options as PlatformIO resolves them, with inheritance and interpolation."""
    output = await asyncio.wait_for(
        _run(settings, "project", "config", "--json-output", "-d", str(root)), 30)
    return {section: dict(options)
            for section, options in _parsed(output, "read platformio.ini")}


async def list_serial_ports(settings: Mapping[str, str]) -> list[dict[str, str]]:
    output = await asyncio.wait_for(
        _run(settings, "device", "list", "--serial", "--json-output"), 30)
    ports: list[dict[str, str]] = _parsed(output, "list the devices")
    return ports


async def build(settings: Mapping[str, str], root: Path, environment: str) -> Output:
    """Compile one environment. The caller has a person's approval and has checked the options."""
    if not ENVIRONMENT_NAME.match(environment):
        raise InvalidInputError("the environment name has characters that are not allowed")
    targets = [part for target in BUILD_TARGETS for part in ("-t", target)]
    return await _run(settings, "run", "-d", str(root), "-e", environment, *targets, folder=root)
