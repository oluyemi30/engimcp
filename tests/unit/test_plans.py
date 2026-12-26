from typing import Any
from uuid import UUID

import pytest
from engimcp_core.platform import Platform

from ..conftest import Run
from .test_design import stl_volume

HOUSE = {
    "rooms": [{"name": "Living room", "x": 0, "y": 0, "width": 5, "depth": 4},
              {"name": "Kitchen", "x": 5, "y": 0, "width": 3, "depth": 4},
              {"name": "Bedroom", "x": 0, "y": 4, "width": 4, "depth": 3.5},
              {"name": "Bathroom", "x": 4, "y": 4, "width": 4, "depth": 3.5}],
    "openings": [
        {"type": "door", "room": "Living room", "wall": "south", "offset": 2, "width": 0.9},
        {"type": "door", "room": "Kitchen", "wall": "west", "offset": 1, "width": 0.9},
        {"type": "door", "room": "Bedroom", "wall": "south", "offset": 1, "width": 0.8},
        {"type": "door", "room": "Bathroom", "wall": "south", "offset": 2, "width": 0.8},
        {"type": "window", "room": "Bedroom", "wall": "north", "offset": 1, "width": 1.5}]}


async def draw(platform: Platform, run: Run, **plan: Any) -> tuple[Any, bytes, str]:
    waiting = await run("generate_floor_plan", **plan)
    assert waiting.status == "approval_required"
    done = await platform.executions.approve(UUID(waiting.execution_id), "test")
    if done.status != "success" or done.result is None:
        return done, b"", ""
    stl, dxf = (platform.artifacts.path(UUID(f["id"])).read_bytes() for f in done.result["files"])
    return done, stl, dxf.decode()


async def test_one_room_by_hand(platform: Platform, run: Run) -> None:
    done, stl, _ = await draw(platform, run, outside_wall=0.2, wall_height=3, rooms=[
        {"name": "Hall", "x": 1, "y": 1, "width": 5, "depth": 4}], openings=[
        {"type": "door", "room": "Hall", "wall": "south", "offset": 1, "width": 1, "height": 2}])
    out = done.result
    assert all(c.passed for c in done.validation.checks), done.validation
    assert out["floor_area"] == pytest.approx(4.8 * 3.8)
    assert out["footprint"] == pytest.approx(5.2 * 4.2)
    assert out["outside_wall_length"] == pytest.approx(18)
    assert out["outside_wall_area"] == pytest.approx(18 * 3 - 2)
    assert out["rooms"][0]["clear_width"] == pytest.approx(4.8)
    walls = (5.2 * 4.2 - 4.8 * 3.8) * 3 - 1 * 2 * 0.2
    assert stl_volume(stl) == pytest.approx((walls + 5.2 * 4.2 * 0.15) * 1e9, rel=1e-4)
    assert "Hall has no window." in done.warnings


async def test_a_house(platform: Platform, run: Run) -> None:
    done, _, dxf = await draw(platform, run, **HOUSE)
    out = done.result
    assert all(c.passed for c in done.validation.checks), done.validation
    assert out["outside_wall_length"] == pytest.approx(2 * (8 + 7.5))
    # Between the rows 8 m, then one wall of 4 m and one of 3.5 m.
    assert out["inside_wall_length"] == pytest.approx(8 + 4 + 3.5)
    rows = {r["name"]: r for r in out["rooms"]}
    assert rows["Living room"]["floor_area"] == pytest.approx(
        (5 - 0.1125 - 0.075) * (4 - 0.1125 - 0.075))
    assert (rows["Living room"]["doors"], rows["Kitchen"]["doors"]) == (3, 2)
    assert rows["Bedroom"]["windows"] == 1
    assert rows["Bedroom"]["glass_share_percent"] == pytest.approx(
        100 * 1.5 * 1.2 / rows["Bedroom"]["floor_area"])
    assert dxf.count("elevation") == 4 and dxf.endswith("EOF\n")
    for layer in ("WALLS", "DOORS", "WINDOWS", "ELEVATIONS"):
        assert f"POLYLINE\n8\n{layer}" in dxf
    lines = dxf.split("\n")[:-1]
    assert len(lines) % 2 == 0 and all(c.strip().lstrip("-").isdigit() for c in lines[::2])


@pytest.mark.parametrize(("change", "message"), [
    ({"rooms": [HOUSE["rooms"][0], {"name": "B", "x": 4, "y": 0, "width": 3, "depth": 3}],
      "openings": []}, "overlap"),
    ({"openings": [{"type": "door", "room": "Attic", "wall": "south", "offset": 1, "width": 1}]},
     "no room named"),
    ({"openings": [{"type": "door", "room": "Kitchen", "wall": "south", "offset": 2.5,
                    "width": 1}]}, "does not fit"),
    ({"openings": [{"type": "window", "room": "Kitchen", "wall": "south", "offset": 1, "width": 1,
                    "sill": 2.5}]}, "taller than"),
    ({"openings": [{"type": "window", "room": "Kitchen", "wall": "south", "offset": 1,
                    "width": 1}] * 2}, "overlaps another"),
    ({"rooms": [{"name": "A", "x": 0, "y": 0, "width": 4, "depth": 4},
                {"name": "B", "x": 4, "y": 0, "width": 4, "depth": 2}],
      "openings": [{"type": "door", "room": "A", "wall": "east", "offset": 1.5, "width": 1}]},
     "into an inside wall"),
])
async def test_plan_mistakes(platform: Platform, run: Run, change: dict[str, Any],
                             message: str) -> None:
    done, _, _ = await draw(platform, run, **{**HOUSE, **change})
    assert done.error is not None and message in done.error.message


async def test_rooms_that_stand_apart_are_noticed(platform: Platform, run: Run) -> None:
    done, _, _ = await draw(platform, run, rooms=[
        {"name": "A", "x": 0, "y": 0, "width": 3, "depth": 3},
        {"name": "B", "x": 6, "y": 0, "width": 3, "depth": 3}])
    assert any("one_connected_building" in w for w in done.warnings)
