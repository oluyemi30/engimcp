"""Reads files inside a registered project folder, and nothing outside it."""

from __future__ import annotations

import json
import os
import re
from collections.abc import Iterator, Mapping
from pathlib import Path, PurePosixPath

from engimcp_sdk import InvalidInputError

SOURCE_TYPES = {".c", ".cc", ".cpp", ".cxx", ".ino", ".pde", ".h", ".hh", ".hpp", ".hxx", ".s",
                ".ld", ".ini", ".json", ".csv", ".md", ".txt", ".py", ".cmake"}
CODE_TYPES = {".c", ".cc", ".cpp", ".cxx", ".ino", ".pde", ".h", ".hh", ".hpp", ".hxx"}
SKIPPED_FOLDERS = {".pio", ".git", ".vscode", ".idea", "node_modules", "__pycache__", "build"}
MAX_FILES = 2_000
MAX_FILE_BYTES = 1 << 20

_PRIVATE_FILE = re.compile(r"secret|credential|password|private_?key|\.pem$|\.key$|(^|/)\.", re.I)
_WORD = (r"(?:pass(?:word|wd|phrase)?|pwd|psk|secret|token|api_?key|auth_?key|private_?key|"
         r"credentials?)")
#: A name that sounds secret, followed on the same line by a quoted value.
_SECRET = re.compile(rf"(\b\w*{_WORD}\w*\b[^\n\"']{{0,40}}?)(\\?[\"'])(?:(?!\2).)+(\2)", re.I)
_SECRET_FLAG = re.compile(rf"(-D\s*\w*{_WORD}\w*\s*=).+", re.I)
HIDDEN = "[hidden]"


def hide_secrets(text: str) -> str:
    return _SECRET.sub(rf"\1\2{HIDDEN}\3", _SECRET_FLAG.sub(rf"\1{HIDDEN}", text))


def project_folder(settings: Mapping[str, str], name: str) -> Path:
    projects: dict[str, str] = json.loads(settings.get("firmware_projects") or "{}")
    if name not in projects:
        known = ", ".join(sorted(projects)) or "none yet"
        raise InvalidInputError(
            f"there is no firmware project named '{name}' (known: {known}). A person can add a "
            "folder in EngiMCP Studio, or with: engimcp firmware add <folder>")
    root = Path(projects[name])
    if not (root / "platformio.ini").is_file():
        raise InvalidInputError(f"the folder of '{name}' no longer has a platformio.ini file")
    return root.resolve()


def inside(root: Path, path: Path) -> bool:
    try:
        return path.resolve().is_relative_to(root)
    except (OSError, RuntimeError):
        return False


def private(relative: str) -> bool:
    return bool(_PRIVATE_FILE.search(relative))


def source_files(root: Path) -> Iterator[tuple[str, Path]]:
    """Text files of the project as (relative name, path). Links are not followed."""
    count = 0
    for folder, names, files in os.walk(root, followlinks=False):
        names[:] = sorted(n for n in names if n not in SKIPPED_FOLDERS and not n.startswith(".")
                          and not (Path(folder) / n).is_symlink())
        for file in sorted(files):
            path = Path(folder) / file
            if path.suffix.lower() not in SOURCE_TYPES or path.is_symlink():
                continue
            count += 1
            if count > MAX_FILES:
                return
            yield path.relative_to(root).as_posix(), path


def read_source(root: Path, relative: str) -> str:
    parts = PurePosixPath(relative.replace("\\", "/"))
    path = root.joinpath(*parts.parts)
    if parts.is_absolute() or ".." in parts.parts or ":" in relative or not inside(root, path):
        raise InvalidInputError("the file must be inside the project")
    if any((root.joinpath(*parts.parts[: i + 1])).is_symlink() for i in range(len(parts.parts))):
        raise InvalidInputError("links are not followed")
    if private(parts.as_posix()):
        raise InvalidInputError("this file looks private, so EngiMCP does not read it")
    if path.suffix.lower() not in SOURCE_TYPES:
        raise InvalidInputError("only source and text files can be read")
    if not path.is_file():
        raise InvalidInputError(f"'{relative}' does not exist in this project")
    if path.stat().st_size > MAX_FILE_BYTES:
        raise InvalidInputError("the file is larger than 1 MB")
    return path.read_text("utf-8", errors="replace")
