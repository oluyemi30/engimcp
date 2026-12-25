"""Parsing and checks, with configurations as PlatformIO would return them."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from engimcp_embedded.project import Project, check, dependency, describe, unsafe
from engimcp_platformio import hide_secrets, read_report

SKETCH = "#include <Arduino.h>\nvoid setup() { Serial.begin(115200); }\nvoid loop() {}\n"
UNO = {"platform": "atmelavr@5.1.0", "board": "uno", "framework": ["arduino"],
       "monitor_speed": 115200}


@pytest.fixture
def folder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("PLATFORMIO_CORE_DIR", str(tmp_path / "core"))
    root = tmp_path / "project"
    (root / "src").mkdir(parents=True)
    (root / "src" / "main.cpp").write_text(SKETCH)
    (root / "platformio.ini").write_text("[env:uno]\n")
    return root.resolve()


def make(folder: Path, general: dict[str, Any] | None = None, **options: Any) -> Project:
    return Project(folder, {"platformio": general or {}, "env:uno": {**UNO, **options}})


def messages(project: Project, severity: str) -> str:
    return " | ".join(f.message for f in check(project) if f.severity == severity)


def test_a_good_project_has_no_errors(folder: Path) -> None:
    assert messages(make(folder), "error") == messages(make(folder), "warning") == ""


@pytest.mark.parametrize(("text", "name", "version", "pinned"), [
    ("bblanchon/ArduinoJson@^7.0.0", "bblanchon/ArduinoJson", "^7.0.0", True),
    ("Servo", "Servo", None, False),
    ("me/Lib@>=2", "me/Lib", ">=2", False),
    ("https://github.com/me/lib.git#v1.2", "https://github.com/me/lib.git", "v1.2", True),
    ("https://github.com/me/lib.git", "https://github.com/me/lib.git", None, False),
    ("https://user:tok3n@git.example/lib.git", "https://git.example/lib.git", None, False),
])
def test_dependencies(text: str, name: str, version: str | None, pinned: bool) -> None:
    found = dependency(text)
    assert (found.name, found.version, found.pinned) == (name, version, pinned)


def test_common_mistakes_are_found(folder: Path) -> None:
    assert "no board" in messages(make(folder, board=None), "error")
    assert "no platform" in messages(make(folder, platform=None), "error")
    assert "does not exist" in messages(make(folder, {"default_envs": ["esp"]}), "error")
    assert "'Servo' has no version" in messages(make(folder, lib_deps=["Servo"]), "warning")
    assert "115200 baud and the monitor uses 9600" in messages(
        make(folder, monitor_speed=None), "warning")
    (folder / "src" / "main.cpp").write_text("// void loop() {}\nvoid setup() {}\n")
    assert "needs void loop()" in messages(make(folder), "error")
    (folder / "src" / "main.cpp").unlink()
    assert "no source files" in messages(make(folder), "error")
    (folder / "src").rmdir()
    assert "'src' does not exist" in messages(make(folder), "error")


def test_the_board_is_read_from_the_project_or_an_installed_platform(folder: Path) -> None:
    assert "not known on this computer yet" in messages(make(folder), "info")
    boards = folder.parent / "core" / "platforms" / "atmelavr" / "boards"
    boards.mkdir(parents=True)
    (boards / "uno.json").write_text(
        '{"name": "Arduino Uno", "vendor": "Arduino", "frameworks": ["arduino"], "build": '
        '{"mcu": "atmega328p", "f_cpu": "16000000L"}, "upload": {"maximum_ram_size": 2048, '
        '"maximum_size": 32256}}')
    board = describe(make(folder), "uno").board
    assert board is not None
    assert (board.mcu, board.clock_hz, board.ram_bytes, board.flash_bytes) == (
        "atmega328p", 16_000_000, 2048, 32256)
    assert "does not support the framework 'espidf'" in messages(
        make(folder, framework=["espidf"]), "error")
    assert describe(make(folder, board="../../secret"), "uno").board is None


@pytest.mark.parametrize("targets", [["upload"], ["buildprog", "upload"], ["erase"], ["monitor"]])
def test_targets_that_do_more_than_build_are_refused(folder: Path, targets: list[str]) -> None:
    assert "can flash a board" in unsafe(make(folder, targets=targets), "uno")[0]
    assert "will not build" in messages(make(folder, targets=targets), "error")


@pytest.mark.parametrize("option", ["build_dir", "workspace_dir", "libdeps_dir"])
@pytest.mark.parametrize("value", ["/home", "../other", ".", "src/.."])
def test_working_folders_must_stay_inside(folder: Path, option: str, value: str) -> None:
    assert "empties that folder" in unsafe(make(folder, {option: value}), "uno")[0]
    assert unsafe(make(folder, {option: ".pio/x"}), "uno") == []


def test_project_commands_are_listed(folder: Path) -> None:
    project = make(folder, extra_scripts=["pre:tool.py"], build_flags=["-D A=1", "!git describe"])
    assert describe(project, "uno").runs_project_code == [
        "extra_scripts: pre:tool.py", "build_flags: !git describe"]
    assert "own commands" in messages(project, "warning")


def test_environment_variables_are_pointed_out(folder: Path) -> None:
    (folder / "platformio.ini").write_text("[env:uno]\nbuild_flags = -D X=${sysenv.MY_KEY}\n")
    assert "environment variable MY_KEY" in messages(make(folder), "warning")


@pytest.mark.parametrize("text", [
    'const char* wifi_password = "hunter2";', '#define API_KEY "hunter2"',
    "String apiToken('hunter2')", '-D WIFI_PASS=\\"hunter2\\"', "-DSECRET=hunter2",
    'static const char PASSWORD[] PROGMEM = "hunter2";'])
def test_secrets_are_hidden(text: str) -> None:
    assert "hunter2" not in hide_secrets(text) and "[hidden]" in hide_secrets(text)


def test_ordinary_code_is_left_alone() -> None:
    assert hide_secrets(SKETCH) == SKETCH
    assert hide_secrets('Serial.println("ready");') == 'Serial.println("ready");'


GCC = """Compiling .pio/build/uno/src/main.cpp.o
src/main.cpp: In function 'void setup()':
src/main.cpp:4:11: error: 'LAMP' was not declared in this scope
   pinMode(LAMP, OUTPUT)
src/main.cpp:5:1: error: expected ';' before '}' token
src/main.cpp:9:7: warning: unused variable 'x' [-Wunused-variable]
/home/me/project/src/net.cpp:2:10: fatal error: WiFi.h: No such file or directory
*** [.pio/build/uno/src/main.cpp.o] Error 1
"""


def test_compiler_errors() -> None:
    report = read_report(GCC, Path("/home/me/project"))
    first, second, third = report.errors
    assert (first.file, first.line, first.column) == ("src/main.cpp", 4, 11)
    assert "spelling" in first.hint and "semicolon" in second.hint
    assert (third.file, third.line) == ("src/net.cpp", 2) and "lib_deps" in third.hint
    assert [w.line for w in report.warnings] == [9]


@pytest.mark.parametrize(("line", "message", "hint"), [
    ("main.cpp:(.text.setup+0x2): undefined reference to `blink()'", "blink()", "never defined"),
    ("ld: region `text' overflowed by 1204 bytes", "overflowed", "does not fit"),
    ("Error: The program size (40000 bytes) is greater than maximum allowed (32256 bytes)",
     "40000", "does not fit"),
    ("UnknownBoard: Unknown board ID 'unoo'", "unoo", ""),
    ("UnknownPackageError: Could not find the package with 'x' requirements", "x", ""),
    ("HTTPClientError: ", "could not download", "internet"),
])
def test_other_failures(line: str, message: str, hint: str) -> None:
    [problem] = read_report(line, Path("/p")).errors
    assert message in problem.message and hint in problem.hint


def test_memory_use_and_windows_paths() -> None:
    report = read_report(
        "RAM:   [=         ]   9.2% (used 188 bytes from 2048 bytes)\n"
        "Flash: [=         ]   4.6% (used 1488 bytes from 32256 bytes)\n"
        "src\\main.cpp:4:11: error: bad\n", Path("/p"))
    assert report.memory == {"ram": (188, 2048), "flash": (1488, 32256)}
    assert report.errors[0].file == "src/main.cpp"
