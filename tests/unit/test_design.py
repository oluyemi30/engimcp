import math
import struct
from typing import Any
from uuid import UUID

import numpy as np
import pytest
from engimcp_core.platform import Platform

from ..conftest import Run


async def make(platform: Platform, run: Run, **arguments: Any) -> tuple[dict[str, Any], bytes, str]:
    waiting = await run("generate_part", **arguments)
    assert waiting.status == "approval_required"
    done = await platform.executions.approve(UUID(waiting.execution_id), "test")
    assert done.status == "success", done.error
    assert done.result and all(c.passed for c in done.validation.checks), done.validation
    stl, dxf = (platform.artifacts.path(UUID(f["id"])).read_bytes() for f in done.result["files"])
    return done.result, stl, dxf.decode()


def stl_volume(data: bytes) -> float:
    """Volume from the file itself, so that the file is tested and not the model in memory."""
    count = struct.unpack("<I", data[80:84])[0]
    assert len(data) == 84 + 50 * count
    rows = np.frombuffer(data[84:], dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
    v = rows["v"].astype(float)
    return float(np.einsum("ij,ij->i", v[:, 0], np.cross(v[:, 1], v[:, 2])).sum() / 6)


async def test_plate(platform: Platform, run: Run) -> None:
    out, stl, dxf = await make(platform, run, name="plate", part={
        "type": "plate", "width": "100 mm", "height": "60 mm", "thickness": "5 mm",
        "corner_radius": "8 mm", "holes": [{"x": "15 mm", "y": "15 mm", "diameter": "6 mm"},
                                           {"x": "85 mm", "y": "45 mm", "diameter": "6 mm"}]})
    area = 6000 - (4 - math.pi) * 64 - 2 * math.pi * 9
    assert stl_volume(stl) == pytest.approx(area * 5, rel=1e-3)
    assert out["mass"] == pytest.approx(area * 5e-9 * 7850, rel=1e-3)
    assert out["bounding_box"] == pytest.approx([0.1, 0.06, 0.005])
    assert dxf.count("POLYLINE") == 3 and dxf.endswith("EOF\n")


@pytest.mark.parametrize(("part", "volume"), [
    ({"type": "flange", "outer_diameter": 0.2, "bore": 0.08, "thickness": 0.02,
      "bolt_circle": 0.16, "bolts": 8, "bolt_hole": 0.018},
     math.pi / 4 * (200**2 - 80**2 - 8 * 18**2) * 20),
    ({"type": "bracket", "width": 0.05, "leg": 0.06, "height": 0.08, "thickness": 0.006,
      "hole": 0.01}, ((60 + 80 - 6) * 50 - math.pi / 2 * 100) * 6),
])
async def test_flange_and_bracket(platform: Platform, run: Run, part: dict[str, Any],
                                  volume: float) -> None:
    _, stl, _ = await make(platform, run, part=part)
    assert stl_volume(stl) == pytest.approx(volume, rel=2e-3)


async def test_gear(platform: Platform, run: Run) -> None:
    out, stl, _ = await make(platform, run, part={
        "type": "spur_gear", "gear_module": "2 mm", "teeth": 24, "thickness": "10 mm",
        "bore": "10 mm"})
    assert out["bounding_box"][0] == pytest.approx(0.052, rel=0.01)  # m (z + 2)
    # The material is close to a disc of the pitch diameter, less the bore.
    assert stl_volume(stl) == pytest.approx(math.pi / 4 * (48**2 - 100) * 10, rel=0.05)


@pytest.mark.parametrize(("part", "message"), [
    ({"type": "plate", "width": 0.1, "height": 0.1, "thickness": 0.01,
      "holes": [{"x": 0.001, "y": 0.05, "diameter": 0.01}]}, "crosses the edge"),
    ({"type": "flange", "outer_diameter": 0.1, "thickness": 0.01, "bolt_circle": 0.095,
      "bolts": 4, "bolt_hole": 0.01}, "must fit"),
    ({"type": "spur_gear", "gear_module": 0.002, "teeth": 12, "thickness": 0.01, "bore": 0.05},
     "bore is larger"),
])
async def test_impossible_parts(platform: Platform, run: Run, part: dict[str, Any],
                                message: str) -> None:
    waiting = await run("generate_part", part=part)
    done = await platform.executions.approve(UUID(waiting.execution_id), "test")
    assert done.error is not None and message in done.error.message
