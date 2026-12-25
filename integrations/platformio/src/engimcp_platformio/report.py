"""Turns PlatformIO's build output into errors, warnings and memory use."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

from .files import hide_secrets

_COMPILER = re.compile(r"^(?P<file>(?:[A-Za-z]:)?[^:\n]+?):(?P<line>\d+):(?:(?P<column>\d+):)?\s+"
                       r"(?P<kind>fatal error|error|warning):\s+(?P<message>.+)$")
_MISSING_SYMBOL = re.compile(r"undefined reference to [`'‘](?P<symbol>.+?)['’]")
_TOO_LARGE = re.compile(r"region [`'‘](?P<region>[\w.]+)['’] overflowed by (?P<bytes>\d+) bytes|"
                        r"The program size \((?P<used>\d+) bytes\) is greater than maximum allowed "
                        r"\((?P<limit>\d+) bytes\)")
_PLATFORMIO = re.compile(r"^(?:Error: )?(?P<kind>Unknown\w+|\w*Error|\w*Exception|Incompatible\w+|"
                         r"NotPlatformIO\w+|Undefined\w+): (?P<message>.+)$")
_MEMORY = re.compile(r"^(?P<name>RAM|Flash):\s+\[.*?\]\s+[\d.]+% \(used (?P<used>\d+) bytes from "
                     r"(?P<total>\d+) bytes\)", re.M)
_HEADER = re.compile(r"^(?P<header>[\w./+-]+\.h(?:pp)?): No such file")
_NETWORK = re.compile(r"HTTPClientError|InternetConnectionError|ConnectionError|Could not (?:reach|"
                      r"connect)|Name or service not known|getaddrinfo|Max retries exceeded", re.I)
MAX_PROBLEMS = 50


@dataclass
class Problem:
    message: str
    file: str | None = None
    line: int | None = None
    column: int | None = None
    hint: str = ""


@dataclass
class Report:
    errors: list[Problem] = field(default_factory=list)
    warnings: list[Problem] = field(default_factory=list)
    memory: dict[str, tuple[int, int]] = field(default_factory=dict)


def shorten(text: str, root: Path) -> str:
    """Leave out the user's own folder names, and values that look secret."""
    for folder, name in ((str(root), "."), (str(Path.home()), "~")):
        text = text.replace(folder, name).replace(folder.replace("\\", "/"), name)
    return hide_secrets(text)


def _hint(message: str) -> str:
    if found := _HEADER.match(message):
        return (f"Nothing provides {found['header']}. Add the library to lib_deps, or check the "
                "spelling of the include.")
    if "was not declared in this scope" in message:
        return "Check the spelling, and that its header is included before this line."
    if "expected ';'" in message or "expected ‘;’" in message:
        return "A semicolon is missing, often at the end of the line above."
    return ""


def read_report(output: str, root: Path) -> Report:
    report, seen = Report(), set()
    for raw in shorten(output, root).splitlines():
        line = raw.strip()
        problem, serious = None, True
        if found := _COMPILER.match(line):
            serious = found["kind"] != "warning"
            message = found["message"]
            problem = Problem(message[:500], found["file"].removeprefix("./").replace("\\", "/"),
                              int(found["line"]), int(found["column"] or 0) or None, _hint(message))
        elif found := _MISSING_SYMBOL.search(line):
            problem = Problem(f"undefined reference to {found['symbol']}"[:500], hint=(
                "It is declared but never defined. A source file or library is missing."))
        elif found := _TOO_LARGE.search(line):
            problem = Problem(line[:500], hint="The program does not fit on this board. Remove "
                              "features or libraries, or choose a board with more memory.")
        elif _NETWORK.search(line):
            problem = Problem("PlatformIO could not download a package", hint="Check the internet "
                              "connection, then build again. Packages are only downloaded once.")
        elif found := _PLATFORMIO.match(line):
            problem = Problem(f"{found['kind']}: {found['message']}"[:500])
        if problem is None:
            continue
        key = (problem.file, problem.line, problem.message)
        target = report.errors if serious else report.warnings
        if key not in seen and len(target) < MAX_PROBLEMS:
            seen.add(key)
            target.append(problem)
    for found in _MEMORY.finditer(output):
        report.memory[found["name"].lower()] = (int(found["used"]), int(found["total"]))
    return report
