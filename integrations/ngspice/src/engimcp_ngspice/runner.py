from __future__ import annotations

import asyncio
import contextlib
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from engimcp_sdk import EngineFailedError, EngineUnavailableError, InvalidInputError

MAX_POINTS = 100_000
MAX_CARDS = 2_000

# Sets limits in the child itself, then becomes ngspice. Safer than preexec_fn in a threaded parent.
_LAUNCHER = """
import os, resource, sys
for name, limit in (("RLIMIT_AS", 2 << 30), ("RLIMIT_FSIZE", 256 << 20), ("RLIMIT_CPU", 60),
                    ("RLIMIT_CORE", 0)):
    try:
        resource.setrlimit(getattr(resource, name), (limit, limit))
    except (ValueError, OSError):
        pass
os.execv(sys.argv[1], sys.argv[1:])
"""


@dataclass(frozen=True)
class OperatingPoint:
    def card(self) -> str:
        return ".op"


@dataclass(frozen=True)
class Transient:
    stop: float
    step: float

    def card(self) -> str:
        if not (0 < self.step <= self.stop and math.isfinite(self.stop)):
            raise InvalidInputError("the time step must be positive and not above the stop time")
        if self.stop / self.step > MAX_POINTS:
            raise InvalidInputError(f"too many time points; the limit is {MAX_POINTS}")
        return f".tran {self.step:.9g} {self.stop:.9g} 0 {self.step:.9g}"


@dataclass(frozen=True)
class Sweep:
    """Small-signal response over frequency."""

    start: float
    stop: float

    def card(self) -> str:
        if not (0 < self.start < self.stop <= 1e12):
            raise InvalidInputError("the sweep must go up, from above 0 to at most 1 THz")
        if self.stop / self.start > 1e12:
            raise InvalidInputError("the sweep is too wide: use at most 12 decades")
        return f".ac dec 40 {self.start:.9g} {self.stop:.9g}"


Analysis = OperatingPoint | Transient | Sweep


@dataclass(frozen=True)
class SimulationData:
    vectors: dict[str, list[float]]
    engine_version: str
    warnings: tuple[str, ...] = ()
    #: From a sweep only: the size and angle of each signal.
    phasors: dict[str, list[complex]] = field(default_factory=dict)


def find_ngspice(settings: Mapping[str, str] | None = None) -> str:
    configured = (settings or {}).get("ngspice_path", "")
    found = shutil.which(configured or "ngspice")
    if not found:
        raise EngineUnavailableError(
            "ngspice was not found. Install it (https://ngspice.sourceforge.io/download.html) "
            "or run: engimcp config set ngspice_path <path>")
    return os.path.realpath(found)


@lru_cache(maxsize=8)
def ngspice_version(binary: str) -> str:
    out = subprocess.run(  # noqa: S603 - the resolved ngspice binary, fixed arguments
        [binary, "--version"], capture_output=True, text=True, timeout=10, check=False,
        stdin=subprocess.DEVNULL)
    match = re.search(r"ngspice-([\w.+]+)", out.stdout + out.stderr)
    if not match:
        raise EngineUnavailableError(f"'{binary}' does not identify itself as ngspice")
    return match.group(1)


def _parse(text: str, paired: bool) -> dict[str, list[complex]]:
    """Parse the last plot of an ASCII ngspice rawfile. A sweep writes pairs of numbers."""
    start = text.rfind("Title:")
    header, found, body = text[max(start, 0):].partition("\nValues:\n")
    variables = re.search(r"No\. Variables:\s*(\d+)", header)
    points = re.search(r"No\. Points:\s*(\d+)", header)
    if not (found and variables and points) or bool(
            re.search(r"Flags:.*complex", header)) != paired:
        raise EngineFailedError("ngspice wrote a result file that could not be read")
    count, total = int(variables.group(1)), int(points.group(1))
    names = re.findall(r"^\s*\d+\s+(\S+)\s+\S+", header.partition("Variables:\n")[2], re.M)
    tokens = body.split()
    if len(names) != count or len(tokens) < total * (count + 1) or total < 1:
        raise EngineFailedError("ngspice wrote an incomplete result file")
    out: dict[str, list[complex]] = {}
    for i, name in enumerate(names):
        cells = [tokens[row * (count + 1) + 1 + i] for row in range(total)]
        values = [complex(*map(float, c.split(","))) if paired else complex(float(c))
                  for c in cells]
        if not all(math.isfinite(v.real) and math.isfinite(v.imag) for v in values):
            raise EngineFailedError(f"ngspice returned a non-finite value for {name}")
        out[name.lower()] = values
    return out


def parse_raw(text: str) -> dict[str, list[float]]:
    return {name: [v.real for v in values] for name, values in _parse(text, False).items()}


async def run(cards: Sequence[str], analysis: Analysis, settings: Mapping[str, str] | None = None,
              ) -> SimulationData:
    """Simulate ``cards``. The caller builds them, or passes foreign ones through check_card."""
    if not cards or len(cards) > MAX_CARDS:
        raise InvalidInputError(f"a circuit needs between 1 and {MAX_CARDS} cards")
    analysis_card = analysis.card()
    binary = find_ngspice(settings)
    version = await asyncio.to_thread(ngspice_version, binary)
    deck = "\n".join(["* EngiMCP", *cards, ".save all", analysis_card, ".end", ""])
    with tempfile.TemporaryDirectory(prefix="engimcp-ngspice-") as folder:
        work = Path(folder)
        (work / "deck.cir").write_text(deck, encoding="ascii")
        command = [binary, "-n", "-b", "-r", "out.raw", "deck.cir"]
        if os.name == "posix":
            command = [sys.executable, "-I", "-S", "-c", _LAUNCHER, *command]
        process = await asyncio.create_subprocess_exec(
            *command, cwd=folder, stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
            env={"PATH": os.defpath, "HOME": folder, "SPICE_ASCIIRAWFILE": "1", "LC_ALL": "C",
                 **({"SYSTEMROOT": os.environ["SYSTEMROOT"]} if "SYSTEMROOT" in os.environ
                    else {})})
        try:
            stdout, _ = await process.communicate()
        finally:  # also runs when the execution manager cancels us on timeout
            if process.returncode is None:
                with contextlib.suppress(ProcessLookupError):
                    process.kill()
                await process.wait()
        log = stdout.decode("utf-8", "replace")
        problems = [line.strip()[:300] for line in log.splitlines()
                    if re.search(r"error|singular|too small|fatal|no such|aborted", line, re.I)]
        raw = work / "out.raw"
        if process.returncode != 0 or not raw.exists():
            raise EngineFailedError("ngspice could not simulate this circuit: "
                                    + ("; ".join(problems[:3]) or f"exit {process.returncode}"))
        text = raw.read_text(encoding="utf-8", errors="replace")
    if isinstance(analysis, Sweep):
        pairs = _parse(text, True)
        frequency = [v.real for v in pairs.pop("frequency")]
        return SimulationData({"frequency": frequency}, version, tuple(problems[:5]), pairs)
    vectors = parse_raw(text)
    if isinstance(analysis, Transient) and vectors["time"][-1] < analysis.stop * (1 - 1e-6):
        raise EngineFailedError("ngspice stopped before the end time: "
                                + ("; ".join(problems[:3]) or "no reason given"))
    return SimulationData(vectors=vectors, engine_version=version, warnings=tuple(problems[:5]))
