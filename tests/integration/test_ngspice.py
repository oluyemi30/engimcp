"""Real ngspice runs, compared with closed-form answers."""

import asyncio
import math
from typing import Any

import pytest
from engimcp_core.config import Config, Home
from engimcp_core.platform import Platform

from ..conftest import Run, succeed
from ..unit.test_electronics import r, v

pytestmark = pytest.mark.ngspice


async def test_the_led_example_in_a_real_simulator(run: Run) -> None:
    result = await run("simulate_circuit", components=[
        v("V1", "supply", "0", 12), r("R1", "supply", "a", 500),
        {"type": "led", "id": "D1", "positive": "a", "negative": "0", "forward_voltage": 2,
         "forward_current": "20 mA"}])
    assert result.status == "success", result.error
    signals = {s["name"]: s for s in result.result["signals"]}
    assert signals["v(a)"]["final"] == pytest.approx(2, abs=0.01)
    assert signals["i(V1)"]["final"] == pytest.approx(-0.02, rel=0.005)
    assert result.provenance.origin == "simulated" and result.provenance.engine == "ngspice"


async def test_rc_step_response(run: Run) -> None:
    out = await succeed(run, "simulate_circuit", analysis="transient", stop_time="5 ms",
                        time_step="5 us", components=[
        {"type": "step_voltage_source", "id": "V1", "positive": "in", "negative": "0",
         "voltage": 5}, r("R1", "in", "out", 1000),
        {"type": "capacitor", "id": "C1", "positive": "out", "negative": "0",
         "capacitance": "1 uF"}])
    volts = next(s for s in out["signals"] if s["name"] == "v(out)")["samples"]
    assert len(volts) == len(out["time"]) > 300
    for t, volt in zip(out["time"], volts, strict=True):
        assert volt == pytest.approx(5 * (1 - math.exp(-t / 1e-3)), abs=0.01)


async def test_nodal_analysis_agrees_with_ngspice(run: Run) -> None:
    parts = [v("V1", "top", "0", 10), r("R1", "top", "a", 100), r("R2", "a", "0", 200),
             r("R3", "top", "b", 300), r("R4", "b", "0", 100), r("R5", "a", "b", 50),
             {"type": "current_source", "id": "I1", "positive": "b", "negative": "0",
              "current": 0.01}]
    ours = await succeed(run, "analyze_circuit", components=parts)
    theirs = await succeed(run, "simulate_circuit", components=parts)
    signals = {s["name"]: s["final"] for s in theirs["signals"]}
    for node, volts in ours["node_voltages"].items():
        if node != "0":
            assert signals[f"v({node})"] == pytest.approx(volts, rel=1e-5)
    source = next(e for e in ours["elements"] if e["id"] == "V1")
    assert signals["i(V1)"] == pytest.approx(source["current"], rel=1e-5)


async def test_too_many_points(run: Run) -> None:
    result = await run("simulate_circuit", analysis="transient", stop_time=1, time_step=1e-9,
                       components=[v("V1", "a", "0", 1), r("R1", "a", "0", 1)])
    assert result.error.code == "invalid_input"


async def test_a_circuit_ngspice_rejects(run: Run) -> None:
    result = await run("simulate_circuit", components=[v("V1", "a", "0", 1), v("V2", "a", "0", 2)])
    assert result.status == "error" and result.error.code == "engine_failed"


async def test_a_timeout_kills_ngspice(platform: Platform, run: Run) -> None:
    _, tool = platform.registry.find_tool("simulate_circuit")  # type: ignore[misc]
    object.__setattr__(tool, "timeout_seconds", 0.3)
    parts = [v("V1", "n0", "0", 1)]
    for i in range(90):
        parts += [r(f"R{i}", f"n{i}", f"n{i + 1}", 10),
                  {"type": "capacitor", "id": f"C{i}", "positive": f"n{i + 1}", "negative": "0",
                   "capacitance": 1e-6}]
    try:
        result = await run("simulate_circuit", analysis="transient", stop_time=1, time_step=1e-5,
                           components=parts)
    finally:
        object.__setattr__(tool, "timeout_seconds", 30.0)
    assert result.error.code == "timeout"
    found = await asyncio.create_subprocess_exec("pgrep", "-x", "ngspice",
                                                 stdout=asyncio.subprocess.DEVNULL)
    assert await found.wait() == 1


async def test_missing_ngspice_is_explained(home: Home) -> None:
    home.save(Config(ngspice_path="/nowhere/ngspice"))
    platform = Platform(home)
    result = await platform.executions.execute(
        "simulate_circuit", {"components": [v("V1", "a", "0", 1), r("R1", "a", "0", 1)]},
        project_id=platform.default_project_id, source="test")
    platform.close()
    assert result.error.code == "engine_unavailable" and "Install" in result.error.message


SINE = {"type": "sine_voltage_source", "id": "V1", "positive": "in", "negative": "0",
        "amplitude": 1, "frequency": 1000}


def peak(out: dict[str, Any], name: str) -> dict[str, Any]:
    return next(s for s in out["signals"] if s["name"] == name)


async def test_a_low_pass_filter_over_frequency(run: Run) -> None:
    out = await succeed(run, "simulate_circuit", analysis="frequency", start_frequency=1,
                        stop_frequency="1 MHz", components=[
                            SINE, r("R1", "in", "out", 1000),
                            {"type": "capacitor", "id": "C1", "positive": "out", "negative": "0",
                             "capacitance": 1e-6}])
    gain, phase = peak(out, "v(out) gain")["samples"], peak(out, "v(out) phase")["samples"]
    for f, g, p in zip(out["frequency"], gain, phase, strict=True):
        w = 2 * math.pi * f * 1e-3
        assert g == pytest.approx(-10 * math.log10(1 + w * w), abs=1e-4)
        assert p == pytest.approx(-math.degrees(math.atan(w)), abs=1e-3)


async def test_op_amp(run: Run) -> None:
    def amplifier(size: float) -> list[dict[str, Any]]:
        return [{**SINE, "amplitude": size}, r("R1", "in", "sum", 1000), r("R2", "sum", "out", 1e4),
                {"type": "op_amp", "id": "U1", "plus": "0", "minus": "sum", "output": "out"}]
    small = await succeed(run, "simulate_circuit", analysis="transient", stop_time="2 ms",
                          components=amplifier(0.5))
    assert peak(small, "v(out)")["maximum"] == pytest.approx(5, rel=2e-3)  # a gain of -10
    large = await succeed(run, "simulate_circuit", analysis="transient", stop_time="2 ms",
                          components=amplifier(3))
    assert peak(large, "v(out)")["maximum"] == pytest.approx(15, rel=2e-3)  # the supply


async def test_transistor_as_a_switch(run: Run) -> None:
    def lamp(base: float) -> list[dict[str, Any]]:
        return [v("VCC", "vcc", "0", 12), v("VIN", "in", "0", base), r("RB", "in", "b", 4700),
                r("RL", "vcc", "c", 240),
                {"type": "npn", "id": "Q1", "collector": "c", "base": "b", "emitter": "0"}]
    on = await succeed(run, "simulate_circuit", components=lamp(5))
    assert peak(on, "v(c)")["final"] < 0.3
    off = await succeed(run, "simulate_circuit", components=lamp(0.2))
    assert peak(off, "v(c)")["final"] == pytest.approx(12, abs=1e-3)
    some = await succeed(run, "simulate_circuit", components=lamp(1.5))
    base = (1.5 - peak(some, "v(b)")["final"]) / 4700
    collector = (12 - peak(some, "v(c)")["final"]) / 240
    assert collector / base == pytest.approx(100, rel=0.12)  # the gain, with the Early effect


async def test_rectifier_and_square_wave(run: Run) -> None:
    half = await succeed(run, "simulate_circuit", analysis="transient", stop_time="3 ms",
                         components=[{**SINE, "amplitude": 10},
                                     {"type": "diode", "id": "D1", "positive": "in",
                                      "negative": "out"}, r("R1", "out", "0", 1000)])
    assert peak(half, "v(out)")["maximum"] == pytest.approx(9.3, abs=0.05)
    assert peak(half, "v(out)")["minimum"] == pytest.approx(0, abs=1e-3)
    square = await succeed(run, "simulate_circuit", analysis="transient", stop_time="10 ms",
                           components=[{"type": "square_voltage_source", "id": "V1",
                                        "positive": "a", "negative": "0", "voltage": 5,
                                        "frequency": 500, "duty": 0.25}, r("R1", "a", "0", 100)])
    samples = peak(square, "v(a)")["samples"]
    assert sum(s > 2.5 for s in samples) / len(samples) == pytest.approx(0.25, abs=0.04)


@pytest.mark.parametrize(("extra", "message"), [
    ({"analysis": "frequency"}, "start_frequency"),
    ({"analysis": "transient", "stop_time": 10}, "10000 cycles"),
    ({"analysis": "frequency", "start_frequency": 100, "stop_frequency": 10}, "go up"),
])
async def test_simulation_mistakes(run: Run, extra: dict[str, Any], message: str) -> None:
    result = await run("simulate_circuit", components=[SINE, r("R1", "in", "0", 50)], **extra)
    assert result.error is not None
    assert message in result.error.message + str(result.error.details)
