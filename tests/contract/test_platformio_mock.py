"""Builds with a stand-in for PlatformIO. This proves our handling, not PlatformIO itself."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any
from uuid import UUID

import pytest
from engimcp_core.platform import Platform
from engimcp_sdk import ToolResult

from ..conftest import Run

pytestmark = [pytest.mark.mocked,
              pytest.mark.skipif(sys.platform == "win32", reason="the stand-in is a POSIX script")]

GOOD = """mkdir -p .pio/build/uno; echo 0123 > .pio/build/uno/firmware.hex
echo elf > .pio/build/uno/firmware.elf; echo boot > .pio/build/uno/bootloader.bin
echo "RAM:   [=         ]   9.2% (used 188 bytes from 2048 bytes)"
echo "Flash: [=         ]   4.6% (used 1488 bytes from 32256 bytes)" """
BAD = """echo "src/main.cpp:4:11: error: 'LAMP' was not declared in this scope"; exit 1"""


class Bench:
    def __init__(self, platform: Platform, run: Run, tmp_path: Path) -> None:
        self.platform, self.run, self.fake = platform, run, tmp_path / "pio"
        self.calls = tmp_path / "calls"
        self.root = tmp_path / "lamp"
        (self.root / "src").mkdir(parents=True)
        (self.root / "platformio.ini").touch()
        platform.add_firmware_project(self.root, None, "test")

    async def build(self, script: str, options: str = "", general: str = "",
                    **arguments: Any) -> ToolResult:
        self.fake.write_text(f"""#!/bin/sh
echo "$@" >> {self.calls}
case "$1" in
  --version) echo "PlatformIO Core, version 6.2.0";;
  project) echo '[["platformio", [{general}]], ["env:uno", [["platform", "atmelavr"]{options}]]]';;
  run) {script};;
esac
""")
        self.fake.chmod(0o755)
        waiting = await self.run("generate_firmware", project="lamp", environment="uno",
                                 **arguments)
        assert waiting.status == "approval_required"
        return await self.platform.executions.approve(UUID(waiting.execution_id), "test")


@pytest.fixture
def bench(platform: Platform, run: Run, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Bench:
    monkeypatch.setenv("ENGIMCP_PLATFORMIO_PATH", str(tmp_path / "pio"))
    return Bench(platform, run, tmp_path)


async def test_a_good_build(bench: Bench) -> None:
    done = await bench.build(GOOD)
    out = done.result
    assert done.status == "success" and out is not None and out["succeeded"]
    assert out["ram"] == {"used": 188, "available": 2048, "percent": 9.18}
    assert [f["name"] for f in out["firmware"]] == ["firmware.elf", "firmware.hex"]
    assert {f["filename"] for f in out["files"]} == {"lamp-uno.elf", "lamp-uno.hex"}
    saved = bench.platform.artifacts.path(UUID(out["files"][1]["id"]))
    assert saved.read_text() == "0123\n"
    assert any("Nothing was uploaded" in w for w in done.warnings)
    command = bench.calls.read_text().splitlines()[-1]
    assert command.endswith("-e uno -t buildprog") and "upload" not in command


async def test_missing_memory_use_is_pointed_out(bench: Bench) -> None:
    done = await bench.build(GOOD.split("\necho \"RAM")[0])
    assert done.result is not None and done.result["succeeded"]
    assert any("did not report memory use" in w for w in done.warnings)


async def test_a_failed_build_never_looks_like_a_success(bench: Bench) -> None:
    done = await bench.build(BAD)
    out = done.result
    assert out is not None and not out["succeeded"] and out["firmware"] == out["files"] == []
    assert out["errors"][0]["line"] == 4
    assert not all(c.passed for c in done.validation.checks)
    assert "no firmware" in done.warnings[0]


async def test_old_firmware_is_not_reported_after_a_failure(bench: Bench) -> None:
    await bench.build(GOOD)
    done = await bench.build(BAD)
    assert done.result is not None and done.result["firmware"] == []


async def test_success_without_a_file_is_not_success(bench: Bench) -> None:
    done = await bench.build("echo done")
    assert done.result is not None and not done.result["succeeded"]


@pytest.mark.parametrize(("options", "general", "message"), [
    (', ["targets", ["upload"]]', "", "can flash a board"),
    ("", '["build_dir", "/tmp"]', "empties that folder"),
    (', ["extra_scripts", ["pre:x.py"]]', "", "allow_project_scripts"),
    (', ["build_flags", ["!whoami"]]', "", "allow_project_scripts"),
])
async def test_dangerous_projects_are_refused_even_after_approval(
        bench: Bench, options: str, general: str, message: str) -> None:
    done = await bench.build(GOOD, options, general)
    assert done.error is not None and message in done.error.message
    assert not any(c.startswith("run") for c in bench.calls.read_text().splitlines())


async def test_scripts_run_only_when_asked_for(bench: Bench) -> None:
    done = await bench.build(GOOD, ', ["extra_scripts", ["pre:x.py"]]', allow_project_scripts=True)
    assert done.result is not None and done.result["succeeded"]


async def test_flashing_is_refused_even_with_scripts_allowed(bench: Bench) -> None:
    done = await bench.build(GOOD, ', ["targets", ["upload"]]', allow_project_scripts=True)
    assert done.error is not None and "flash" in done.error.message
