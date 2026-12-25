"""Whole tasks, compared with values worked out by hand, and what happens when a step goes wrong."""

from __future__ import annotations

import math
from dataclasses import replace
from typing import Any
from uuid import UUID

import pytest
from engimcp_core.platform import Platform
from engimcp_core.storage import WorkflowRun
from engimcp_core.workflows import LED_CIRCUIT, WORKFLOWS, Step, WorkflowError, Workflows


async def go(platform: Platform, name: str, **changes: Any) -> WorkflowRun:
    return await platform.workflows.start(name, {**WORKFLOWS[name].example, **changes},
                                          platform.default_project_id, "test")


def results(platform: Platform, row: WorkflowRun) -> dict[str, Any]:
    return {k: (e.result or {})["result"] for k, e in platform.workflows.executions(row).items()}


def passed(row: WorkflowRun) -> list[bool | None]:
    return [c["passed"] for c in row.conclusions]


async def test_concrete_beam_by_hand(platform: Platform) -> None:
    row = await go(platform, "concrete-beam")
    assert (row.status, passed(row)) == ("success", [True, True, True]), row.steps
    r = results(platform, row)
    load = 1.2 * (12e3 + 24e3 * 0.3 * 0.55) + 1.6 * 8e3  # 31.952 kN/m
    assert r["load"]["value"] == pytest.approx(load)
    assert r["effects"]["maximum_sagging_moment"] == pytest.approx(load * 36 / 8, rel=1e-6)
    # a = As fy / (0.85 fc b) = 88.24 mm, so phi Mn = 0.9 x 630 kN x (500 - 44.12) mm
    assert r["bending"]["design_moment"] == pytest.approx(258.5e3, rel=1e-3)
    assert r["shear"]["value"] == pytest.approx(0.75 * 0.17 * math.sqrt(28) * 300 * 500)


async def test_concrete_beam_says_when_it_is_too_weak(platform: Platform) -> None:
    row = await go(platform, "concrete-beam", live_load="60 kN/m")
    assert row.status == "success"  # the run worked, and its answer is no
    assert passed(row) == [False, True, False]
    assert "Stirrups must be designed" in row.conclusions[2]["detail"]
    dead = await go(platform, "concrete-beam", live_load=0)
    assert results(platform, dead)["load"]["value"] == pytest.approx(1.4 * (12e3 + 3960))


async def test_motor_shaft_by_hand(platform: Platform) -> None:
    row = await go(platform, "motor-shaft")
    assert row.status == "success", row.steps
    r = results(platform, row)
    torque, moment = 3000 / (2 * math.pi * 1450 / 60), 800 * 0.2 / 4
    assert r["torque"]["value"] == pytest.approx(torque)
    assert r["bending"]["maximum_sagging_moment"] == pytest.approx(moment, rel=1e-6)
    needed = (32 * 2 / (math.pi * 350e6) * math.sqrt(moment**2 + 0.75 * torque**2)) ** (1 / 3)
    assert r["size"]["diameter"] == pytest.approx(needed, rel=1e-4)
    size = r["check"]["diameter"]
    assert size >= needed and round(size * 1000) in (12, 15, 17, 20)
    swing = 32 * moment / (math.pi * size**3)
    steady = math.sqrt(3) * 16 * torque / (math.pi * size**3)
    goodman = 1 / (swing / 180e6 + steady / 600e6)
    assert r["fatigue"]["safety_factor_goodman"] == pytest.approx(goodman, rel=1e-3)
    assert row.conclusions[2]["passed"] is (goodman >= 2)


@pytest.mark.ngspice
async def test_led_circuit_agrees_with_ngspice(platform: Platform) -> None:
    row = await go(platform, "led-circuit")
    assert row.status == "success" and passed(row) == [None, True, True]
    assert "510" in row.conclusions[0]["text"]


async def test_a_missing_engine_skips_only_an_optional_step(
        platform: Platform, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PATH", "")
    monkeypatch.delenv("ENGIMCP_OPENBENCH_PATH", raising=False)
    row = await go(platform, "led-circuit")
    assert row.status == "success" and passed(row) == [None, True]
    assert [s["status"] for s in row.steps] == ["success", "skipped", "skipped"]
    assert row.steps[1]["note"]


async def test_mistakes_are_explained(platform: Platform) -> None:
    with pytest.raises(WorkflowError) as caught:
        await go(platform, "concrete-beam", span="6 kg")
    assert caught.value.details[0]["field"] == "span"
    row = await go(platform, "concrete-beam", effective_depth="600 mm")
    assert row.status == "error" and "smaller than the full depth" in row.steps[0]["note"]
    row = await go(platform, "motor-shaft", power="90 MW")
    assert row.status == "error" and "stops at 200 mm" in row.steps[3]["note"]


async def test_a_module_that_is_off_stops_the_run(platform: Platform) -> None:
    platform.set_enabled("engimcp.civil", False, "test")
    row = await go(platform, "concrete-beam")
    assert row.status == "error" and row.steps[1]["status"] == "error" and not row.conclusions


PART = {"part": {"type": "plate", "width": 0.1, "height": 0.1, "thickness": 0.01}}


async def test_a_sensitive_step_waits_for_a_person(platform: Platform) -> None:
    calls: list[str] = []

    def first(data: Any, r: Any) -> dict[str, Any]:
        calls.append("first")
        return {"expression": "1 + 1"}

    flow = replace(LED_CIRCUIT, steps=(
        Step("sum", "Sum", "calculate_expression", first),
        Step("part", "Part", "generate_part", lambda d, r: PART),
        Step("end", "End", "calculate_expression", lambda d, r: {"expression": "2 + 2"})),
        conclude=lambda d, r: [])
    flows = Workflows(platform.db, platform.executions, {"x": flow})
    row = await flows.start("x", LED_CIRCUIT.example, platform.default_project_id, "test")
    assert row.status == "waiting" and row.steps[-1]["status"] == "approval_required"
    assert (await flows.advance(row.id, "test")).status == "waiting"
    assert platform.list_artifacts(platform.default_project_id) == []
    await platform.executions.approve(UUID(row.steps[-1]["execution_id"]), "test")
    done = await flows.advance(row.id, "test")
    assert done.status == "success" and calls == ["first"]
    assert (await flows.advance(row.id, "test")).finished_at == done.finished_at

    row = await flows.start("x", LED_CIRCUIT.example, platform.default_project_id, "test")
    platform.executions.reject(UUID(row.steps[-1]["execution_id"]), "test")
    assert (await flows.advance(row.id, "test")).status == "error"
