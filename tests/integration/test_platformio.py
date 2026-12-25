"""The real PlatformIO. The compile tests also need its package registry, so they are separate."""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any
from uuid import UUID

import pytest
from engimcp_core.platform import Platform

from ..conftest import Run, refused, succeed

FIXTURES = Path(__file__).parents[1] / "fixtures" / "firmware"
pytestmark = pytest.mark.platformio


@pytest.fixture
def add(platform: Platform, tmp_path: Path) -> Any:
    def copy(name: str, extra: str = "") -> Path:
        root = tmp_path / name
        shutil.copytree(FIXTURES / name, root)
        with (root / "platformio.ini").open("a") as file:
            file.write(extra)
        platform.add_firmware_project(root, None, "test")
        return root
    return copy


async def test_inspection_resolves_inheritance(run: Run, add: Any) -> None:
    add("uno")
    out = await succeed(run, "inspect_firmware_project", project="uno")
    uno, slow = out["environments"]
    assert (uno["name"], uno["board_id"], uno["frameworks"]) == ("uno", "uno", ["arduino"])
    assert (uno["is_default"], slow["is_default"]) == (True, False)
    assert uno["build_flags"] == ["-D BAUD=115200"]
    assert (uno["monitor_speed"], slow["monitor_speed"]) == (115200, 9600)
    assert slow["platform"] == "atmelavr@5.1.0"
    assert {f["file"] for f in out["source_files"]} == {
        "platformio.ini", "src/main.cpp", "include/lamp.h"}
    assert out["includes"] == ["Arduino.h"]


async def test_checks(run: Run, add: Any) -> None:
    add("uno")
    good = await succeed(run, "validate_firmware_project", project="uno", environment="uno")
    assert good["ready_to_build"]
    everything = await succeed(run, "validate_firmware_project", project="uno")
    assert any("unreadable" in f["message"] and f["environment"] == "slow"
               for f in everything["findings"])
    assert "no environment 'esp'" in await refused(run, "validate_firmware_project", project="uno",
                                                   environment="esp")


async def test_upload_as_a_default_target_is_caught(run: Run, add: Any) -> None:
    add("uno", "targets = upload\n")
    out = await succeed(run, "validate_firmware_project", project="uno", environment="slow")
    assert not out["ready_to_build"] and "flash a board" in out["findings"][0]["message"]


async def test_our_secrets_do_not_reach_the_project(
        run: Run, add: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MY_CLOUD_THING", "hunter2")
    add("uno", "build_flags = -D X=${sysenv.MY_CLOUD_THING}\n")
    result = await run("inspect_firmware_project", project="uno")
    assert result.status == "success" and "hunter2" not in result.model_dump_json()


async def test_a_broken_configuration_is_explained(run: Run, add: Any) -> None:
    root = add("uno")
    (root / "platformio.ini").write_text("[env:uno\nplatform")
    result = await run("inspect_firmware_project", project="uno")
    assert result.error is not None and result.error.code == "engine_failed"


async def test_devices(run: Run, platform: Platform) -> None:
    waiting = await run("inspect_devices")
    assert waiting.status == "approval_required"
    done = await platform.executions.approve(UUID(waiting.execution_id), "test")
    assert done.status == "success", done.error


async def test_projects(run: Run, add: Any) -> None:
    add("uno")
    out = await succeed(run, "inspect_firmware_projects")
    assert out["projects"] == ["uno"] and out["platformio_version"][0].isdigit()


# --- real compilation ----------------------------------------------------------------------------


async def build(platform: Platform, run: Run, project: str) -> Any:
    waiting = await run("generate_firmware", project=project, environment="uno")
    done = await platform.executions.approve(UUID(waiting.execution_id), "test")
    assert done.error is None, done.error
    return done.result


@pytest.mark.firmware
async def test_a_real_arduino_uno_build(run: Run, add: Any, platform: Platform) -> None:
    add("uno")
    out = await build(platform, run, "uno")
    assert out["succeeded"], out["log_end"]
    assert out["flash"]["available"] == 32256 and 400 < out["flash"]["used"] < 4000
    assert out["ram"]["available"] == 2048
    [hex_file] = [f for f in out["files"] if f["filename"] == "uno-uno.hex"]
    text = platform.artifacts.path(UUID(hex_file["id"])).read_text()
    assert text.startswith(":") and text.rstrip().endswith(":00000001FF")
    # The board is known now that its platform is installed.
    seen = await succeed(run, "inspect_firmware_project", project="uno")
    assert seen["environments"][0]["board"]["mcu"] == "atmega328p"


@pytest.mark.firmware
async def test_a_real_compiler_error(run: Run, add: Any, platform: Platform) -> None:
    add("broken")
    out = await build(platform, run, "broken")
    assert not out["succeeded"] and out["files"] == []
    assert (out["errors"][0]["file"], out["errors"][0]["line"]) == ("src/main.cpp", 4)
    assert "LAMP" in out["errors"][0]["message"]


