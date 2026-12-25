from __future__ import annotations

import os
import shutil
from collections.abc import Awaitable, Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from engimcp_core.config import Home
from engimcp_core.platform import Platform
from engimcp_sdk import ToolResult

Run = Callable[..., Awaitable[ToolResult]]


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    """Skip real-engine tests when the engine is absent, unless CI says it must be there."""
    path = os.environ.get("ENGIMCP_OPENBENCH_PATH")
    required = os.environ.get("ENGIMCP_REQUIRE_ENGINES") == "1"
    have = {"ngspice": bool(shutil.which("ngspice")), "openbench": bool(path),
            "platformio": bool(os.environ.get("ENGIMCP_PLATFORMIO_PATH") or shutil.which("pio")),
            "firmware": os.environ.get("ENGIMCP_BUILD_FIRMWARE") == "1"}
    for item in items:
        for engine, present in have.items():
            if engine in item.keywords and not present and (not required or engine == "firmware"):
                item.add_marker(pytest.mark.skip(reason=f"{engine} is not available"))


@pytest.fixture
def home(tmp_path: Path) -> Home:
    return Home(tmp_path / "home")


@pytest.fixture
def platform(home: Home) -> Iterator[Platform]:
    instance = Platform(home)
    yield instance
    instance.close()


@pytest.fixture
def run(platform: Platform) -> Run:
    async def call(tool: str, **arguments: Any) -> ToolResult:
        return await platform.executions.execute(
            tool, arguments, project_id=platform.default_project_id, source="test")
    return call


async def succeed(run: Run, tool: str, **arguments: Any) -> dict[str, Any]:
    result = await run(tool, **arguments)
    assert result.status == "success", result.error
    assert result.result is not None
    assert all(c.passed for c in result.validation.checks), result.validation
    return result.result


async def refused(run: Run, tool: str, **arguments: Any) -> str:
    result = await run(tool, **arguments)
    assert result.status == "error" and result.error is not None
    assert result.error.code == "invalid_input", result.error
    return result.error.message
