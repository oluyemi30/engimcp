"""What a PlatformIO project is made of, and what is wrong with it. It runs no project code."""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from engimcp_platformio import (
    BUILD_TARGETS,
    CODE_TYPES,
    core_folder,
    hide_secrets,
    inside,
    private,
    read_config,
    source_files,
)
from engimcp_sdk import InvalidInputError
from pydantic import BaseModel

_BOARD_ID = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.-]{0,79}$")
_INCLUDE = re.compile(r"^\s*#\s*include\s*[<\"]([^>\"]+)[>\"]", re.M)
_COMMENT = re.compile(r"//[^\n]*|/\*.*?\*/", re.S)
_ENTRY = {name: re.compile(rf"\bvoid\s+{name}\s*\(\s*(?:void)?\s*\)\s*\{{")
          for name in ("setup", "loop")}
_SERIAL = re.compile(r"\bSerial\s*\.\s*begin\s*\(\s*(\d+)")
_SYSENV = re.compile(r"\$\{\s*sysenv\.(\w+)\s*\}")
#: Folders that PlatformIO empties or fills by itself.
_WORKING = ("workspace_dir", "build_dir", "libdeps_dir")
_SOURCES = ("src_dir", "include_dir", "lib_dir", "test_dir", "boards_dir", "data_dir")


class Board(BaseModel):
    id: str
    name: str
    vendor: str | None = None
    mcu: str | None = None
    clock_hz: int | None = None
    ram_bytes: int | None = None
    flash_bytes: int | None = None
    frameworks: list[str] = []


class Dependency(BaseModel):
    name: str
    version: str | None
    pinned: bool


class Environment(BaseModel):
    name: str
    is_default: bool
    platform: str | None
    board: Board | None
    board_id: str | None
    frameworks: list[str]
    dependencies: list[Dependency]
    build_flags: list[str]
    monitor_speed: int | None
    runs_project_code: list[str]


class SourceFile(BaseModel):
    file: str
    lines: int
    bytes: int


class Finding(BaseModel):
    severity: str
    environment: str | None
    message: str


@dataclass(frozen=True)
class Project:
    root: Path
    options: dict[str, dict[str, Any]]

    def general(self, name: str) -> Any:
        return self.options.get("platformio", {}).get(name)

    @property
    def names(self) -> list[str]:
        return [s[4:] for s in self.options if s.startswith("env:")]

    def option(self, environment: str, name: str) -> Any:
        return self.options[f"env:{environment}"].get(name)

    def folder(self, name: str, default: str) -> Path:
        return self.root / (self.general(name) or default)


async def open_project(settings: Mapping[str, str], root: Path) -> Project:
    project = Project(root, await read_config(settings, root))
    if not project.names:
        raise InvalidInputError("platformio.ini has no [env:...] section, so there is nothing to "
                                "build")
    return project


def _list(value: Any) -> list[str]:
    if value is None:
        return []
    return [str(v) for v in value] if isinstance(value, list) else [str(value)]


def dependency(text: str) -> Dependency:
    text = text.strip()
    if "://" in text or text.startswith("git@"):
        base, mark, version = text.partition("#")
        address = re.sub(r"//[^/@]*@", "//", base)  # a token can hide in the address
        return Dependency(name=address, version=version or None, pinned=bool(mark and version))
    name, _, version = text.partition("@")
    version = version.strip()
    return Dependency(name=name.strip(), version=version or None,
                      pinned=bool(re.match(r"^[~^=]?\s*\d", version)))


def find_board(project: Project, board_id: str) -> Board | None:
    """Read the board from the project or an installed platform. None if it is not known yet."""
    if not _BOARD_ID.match(board_id):
        return None
    folders = [project.folder("boards_dir", "boards")]
    if not inside(project.root, folders[0]):
        folders = []
    folders += sorted((core_folder() / "platforms").glob("*/boards"))
    for folder in folders:
        try:
            data = json.loads((folder / f"{board_id}.json").read_text("utf-8"))
            build, upload = data.get("build", {}), data.get("upload", {})
            clock = re.sub(r"\D", "", str(build.get("f_cpu", "")))
            return Board(id=board_id, name=str(data.get("name", board_id))[:120],
                         vendor=data.get("vendor"), mcu=build.get("mcu"),
                         clock_hz=int(clock) if clock else None,
                         ram_bytes=upload.get("maximum_ram_size"),
                         flash_bytes=upload.get("maximum_size"),
                         frameworks=_list(data.get("frameworks")))
        except (OSError, ValueError, AttributeError):
            continue
    return None


def project_code(project: Project, environment: str) -> list[str]:
    """The settings through which the project itself runs commands during a build."""
    found = [f"extra_scripts: {hide_secrets(s)[:200]}"
             for s in _list(project.option(environment, "extra_scripts"))]
    for name in ("build_flags", "build_src_flags", "build_unflags"):
        found += [f"{name}: {hide_secrets(flag)[:200]}"
                  for flag in _list(project.option(environment, name))
                  if flag.lstrip().startswith("!")]
    return found


def describe(project: Project, name: str) -> Environment:
    defaults = _list(project.general("default_envs"))
    speed, board_id = project.option(name, "monitor_speed"), project.option(name, "board")
    return Environment(
        name=name, is_default=name in defaults or not defaults,
        platform=project.option(name, "platform"), board_id=board_id,
        board=find_board(project, str(board_id)) if board_id else None,
        frameworks=_list(project.option(name, "framework")),
        dependencies=[dependency(d) for d in _list(project.option(name, "lib_deps"))][:200],
        build_flags=[hide_secrets(f)[:300]
                     for f in _list(project.option(name, "build_flags"))][:200],
        monitor_speed=int(speed) if str(speed or "").isdigit() else None,
        runs_project_code=project_code(project, name))


def list_sources(project: Project) -> list[SourceFile]:
    out = []
    for name, path in source_files(project.root):
        size = path.stat().st_size
        with path.open("rb") as file:
            out.append(SourceFile(file=name, bytes=size,
                                  lines=file.read(1 << 20).count(b"\n") + 1))
    return out


@dataclass(frozen=True)
class Code:
    includes: list[str]
    has_setup: bool
    has_loop: bool
    serial_speeds: list[int]
    files: int


def scan_code(project: Project) -> Code:
    source = project.folder("src_dir", "src").resolve()
    own, includes, speeds = set(), set(), set()
    found = dict.fromkeys(_ENTRY, False)
    count = 0
    for name, path in source_files(project.root):
        if path.suffix.lower() not in CODE_TYPES:
            continue
        own.add(path.name)
        if not path.resolve().is_relative_to(source) or private(name):
            continue
        text = _COMMENT.sub(" ", path.read_text("utf-8", errors="replace")[: 1 << 20])
        count += path.suffix.lower() in CODE_TYPES - {".h", ".hh", ".hpp", ".hxx"}
        includes |= set(_INCLUDE.findall(text))
        speeds |= {int(s) for s in _SERIAL.findall(text)}
        for entry, pattern in _ENTRY.items():
            found[entry] |= bool(pattern.search(text))
    return Code(sorted(i for i in includes if i.rsplit("/", 1)[-1] not in own),
                found["setup"], found["loop"], sorted(speeds), count)


def unsafe(project: Project, environment: str) -> list[str]:
    """Reasons not to build at all. A person's approval does not lift these."""
    problems = []
    extra = [t for t in _list(project.option(environment, "targets")) 
             if t not in (*BUILD_TARGETS, "checkprogsize")]
    if extra:
        problems.append(f"it sets 'targets = {', '.join(extra)[:80]}', which can flash a board or "
                        "run other steps. Remove that line from platformio.ini")
    for name in _WORKING:
        value = project.general(name)
        folder = (project.root / str(value)).resolve() if value else None
        if folder and (folder == project.root or not folder.is_relative_to(project.root)):
            problems.append(f"its {name} is not a folder of its own inside the project. PlatformIO "
                            "empties that folder")
    return problems


def check(project: Project, only: str | None = None) -> list[Finding]:
    """Look for mistakes without compiling."""
    out: list[Finding] = []

    def add(severity: str, message: str, environment: str | None = None) -> None:
        out.append(Finding(severity=severity, environment=environment, message=message))

    for name in _SOURCES:
        value = project.general(name)
        if value and not inside(project.root, project.root / str(value)):
            add("warning", f"{name} points outside the project, so EngiMCP does not read it")
    source = project.folder("src_dir", "src")
    code = scan_code(project) if inside(project.root, source) else None
    if code and not source.is_dir():
        add("error", f"the source folder '{source.relative_to(project.root).as_posix()}' does not "
                     "exist")
    elif code and not code.files:
        add("error", "there are no source files to compile")
    text = (project.root / "platformio.ini").read_text("utf-8", errors="replace")
    for variable in sorted(set(_SYSENV.findall(text))):
        add("warning", f"platformio.ini reads the environment variable {variable}. EngiMCP does "
                       "not pass it on, so it will be empty")
    for missing in [d for d in _list(project.general("default_envs")) if d not in project.names]:
        add("error", f"default_envs names '{missing}', which does not exist")

    for name in [only] if only else project.names:
        env = describe(project, name)
        for reason in unsafe(project, name):
            add("error", f"EngiMCP will not build this: {reason}", name)
        if not env.platform:
            add("error", "no platform is set", name)
        elif "@" not in env.platform and "#" not in env.platform:
            add("info", f"the platform '{hide_secrets(env.platform)}' has no version, so a later "
                        "release can change the build", name)
        if not env.board_id and env.platform and not env.platform.startswith("native"):
            add("error", "no board is set", name)
        if env.board_id and not env.board:
            add("info", f"the board '{env.board_id}' is not known on this computer yet. PlatformIO "
                        "checks it when it installs the platform", name)
        if env.board:
            for framework in env.frameworks:
                if env.board.frameworks and framework not in env.board.frameworks:
                    add("error", f"the board '{env.board.id}' does not support the framework "
                        f"'{framework}'. It supports: {', '.join(env.board.frameworks)}", name)
        for item in env.dependencies:
            if not item.pinned:
                add("warning", f"the library '{item.name}' has no version, so a later release can "
                               "break the build", name)
        if code and "arduino" in env.frameworks and code.files:
            for entry, present in (("setup", code.has_setup), ("loop", code.has_loop)):
                if not present:
                    add("error", f"an Arduino program needs void {entry}(), and it was not found",
                        name)
            if code.serial_speeds and (env.monitor_speed or 9600) not in code.serial_speeds:
                add("warning", f"the code opens Serial at {code.serial_speeds[0]} baud and the "
                    f"monitor uses {env.monitor_speed or 9600}, so its output will be unreadable",
                    name)
        if env.runs_project_code:
            add("warning", "building runs the project's own commands: "
                + "; ".join(env.runs_project_code), name)
    return out
