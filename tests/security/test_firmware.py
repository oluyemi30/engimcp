"""What an AI client must not be able to do through the embedded tools."""

from __future__ import annotations

import asyncio
import os
import sys
import time
from pathlib import Path
from uuid import UUID

import pytest
from engimcp_core.platform import Platform
from engimcp_platformio import child_environment, runner
from engimcp_sdk import Permission

from ..conftest import Run, refused


@pytest.fixture
def firmware(platform: Platform, tmp_path: Path) -> Path:
    root = tmp_path / "lamp"
    (root / "src").mkdir(parents=True)
    (root / "platformio.ini").write_text("[env:uno]\nplatform = atmelavr\n")
    (root / "src" / "main.cpp").write_text('#define WIFI_PASSWORD "hunter2"\nint x;\n')
    (root / "src" / "secrets.h").write_text("hunter2")
    (root / ".env").write_text("hunter2")
    (tmp_path / "outside.txt").write_text("hunter2")
    assert platform.add_firmware_project(root, None, "test") == "lamp"
    return root


def test_no_tool_can_write_to_hardware(platform: Platform) -> None:
    for record in platform.registry.ready():
        for tool in record.tools.values():
            assert Permission.HARDWARE_WRITE not in tool.permissions
            assert "upload" not in tool.name and "flash" not in tool.name


def test_every_command_names_its_own_targets() -> None:
    assert runner.BUILD_TARGETS == ("buildprog", "checkprogsize")
    source = Path(runner.__file__).read_text()
    assert "shell=True" not in source and "create_subprocess_shell" not in source
    assert '"upload"' not in source


@pytest.mark.parametrize("file", [
    "../outside.txt", "src/../../outside.txt", "/etc/passwd", "C:\\Windows\\win.ini",
    "..\\outside.txt", ".env", "src/secrets.h", "src", "src/none.cpp"])
async def test_reading_stays_inside_the_project(run: Run, firmware: Path, file: str) -> None:
    message = await refused(run, "inspect_firmware_source", project="lamp", file=file)
    assert "hunter2" not in message


@pytest.mark.skipif(os.name == "nt", reason="links need special rights on Windows")
async def test_links_are_not_followed(run: Run, firmware: Path, tmp_path: Path) -> None:
    (firmware / "src" / "link.txt").symlink_to(tmp_path / "outside.txt")
    (firmware / "inner").symlink_to(firmware / "src")
    for file in ("src/link.txt", "inner/main.cpp"):
        await refused(run, "inspect_firmware_source", project="lamp", file=file)


async def test_secrets_in_source_are_hidden(run: Run, firmware: Path) -> None:
    result = await run("inspect_firmware_source", project="lamp", file="src/main.cpp")
    assert result.status == "success" and "hunter2" not in result.model_dump_json()


async def test_only_added_projects_exist(run: Run, firmware: Path, platform: Platform) -> None:
    assert "no firmware project" in await refused(run, "inspect_firmware_source", project="other",
                                                  file="src/main.cpp")
    platform.remove_firmware_project("lamp", "test")
    await refused(run, "inspect_firmware_source", project="lamp", file="src/main.cpp")


def test_which_folders_can_be_added(platform: Platform, firmware: Path, tmp_path: Path) -> None:
    with pytest.raises(ValueError, match=r"no platformio\.ini"):
        platform.add_firmware_project(tmp_path, None, "test")
    with pytest.raises(ValueError, match="full path"):
        platform.add_firmware_project(Path("lamp"), None, "test")
    with pytest.raises(ValueError, match="letters, digits"):
        platform.add_firmware_project(firmware, "../x", "test")
    other = tmp_path / "other"
    other.mkdir()
    (other / "platformio.ini").touch()
    with pytest.raises(ValueError, match="already used"):
        platform.add_firmware_project(other, "lamp", "test")
    assert [a.action for a in platform.audit()] == ["firmware_project_added"]


async def test_building_waits_for_a_person(run: Run, platform: Platform, firmware: Path) -> None:
    result = await run("generate_firmware", project="lamp", environment="uno")
    assert result.status == "approval_required"
    assert not (firmware / ".pio").exists()


@pytest.mark.parametrize("name", ["-t", "--target=upload", "uno upload", "uno;ls", "", "a/b"])
async def test_environment_names_cannot_add_options(run: Run, firmware: Path, name: str) -> None:
    result = await run("generate_firmware", project="lamp", environment=name)
    assert result.error is not None and result.error.code == "invalid_input"


def test_the_child_gets_a_short_list_of_variables(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "hunter2")
    monkeypatch.setenv("ENGIMCP_API_TOKEN", "hunter2")
    monkeypatch.setenv("PLATFORMIO_UPLOAD_PORT", "/dev/ttyUSB0")
    monkeypatch.setenv("PLATFORMIO_AUTH_TOKEN", "hunter2")
    given = child_environment()
    assert "hunter2" not in given.values() and "PLATFORMIO_UPLOAD_PORT" not in given
    assert given["PLATFORMIO_SETTING_ENABLE_TELEMETRY"] == "No"


@pytest.mark.mocked
@pytest.mark.skipif(sys.platform == "win32", reason="the stand-in is a POSIX script")
async def test_stopping_a_build_stops_its_children(platform: Platform, run: Run, firmware: Path,
                                                   tmp_path: Path,
                                                   monkeypatch: pytest.MonkeyPatch) -> None:
    """A stand-in PlatformIO starts a grandchild that would write a file after we give up."""
    late, fake = tmp_path / "late", tmp_path / "pio"
    fake.write_text(f"""#!/bin/sh
case "$1" in
  --version) echo "PlatformIO Core, version 6.2.0";;
  project) echo '[["env:uno", [["platform", "atmelavr"]]]]';;
  run) (sleep 2; touch {late}) & sleep 30;;
esac
""")
    fake.chmod(0o755)
    monkeypatch.setenv("ENGIMCP_PLATFORMIO_PATH", str(fake))
    waiting = await run("generate_firmware", project="lamp", environment="uno")
    started = time.monotonic()
    with pytest.raises(TimeoutError):
        await asyncio.wait_for(
            platform.executions.approve(UUID(waiting.execution_id), "test"), 1)
    assert time.monotonic() - started < 5
    await asyncio.sleep(2.5)
    assert not late.exists()
    row = platform.execution(UUID(waiting.execution_id))
    assert row is not None and row.status == "error"
