"""Uses the real OpenBench MCP servers and real ngspice. Nothing here is mocked."""

import math
import uuid

import pytest
from engimcp_core.platform import Platform

from ..conftest import Run, succeed

pytestmark = [pytest.mark.openbench, pytest.mark.ngspice]

RC = {
    "name": "RC low-pass",
    "parts": [
        {"ref": "V1", "component_id": "cmp_vsource_pulse",
         "parameters": {"vlow": 0, "vhigh": 5, "tdelay": 0, "trise": 1e-9, "tfall": 1e-9,
                        "ton": 1, "tperiod": 2}},
        {"ref": "R1", "component_id": "cmp_resistor_generic", "parameters": {"resistance": 1000}},
        {"ref": "C1", "component_id": "cmp_capacitor_generic",
         "parameters": {"capacitance": 1e-6}},
        {"ref": "G1", "component_id": "cmp_ground"}],
    "connections": [
        [{"ref": "V1", "pin": "pos"}, {"ref": "R1", "pin": "p1"}],
        [{"ref": "R1", "pin": "p2"}, {"ref": "C1", "pin": "p1"}],
        [{"ref": "V1", "pin": "neg"}, {"ref": "C1", "pin": "p2"}, {"ref": "G1", "pin": "gnd"}]],
}


async def test_connection(run: Run) -> None:
    out = await succeed(run, "inspect_openbench")
    assert "compile_netlist" in out["servers"]["openbench"]


async def test_registry_search(run: Run) -> None:
    out = await succeed(run, "inspect_openbench_components", query="resistor")
    assert "cmp_resistor_generic" in {c["id"] for c in out["components"]}


async def test_schematic_to_real_simulation(run: Run) -> None:
    made = await succeed(run, "generate_openbench_schematic", **RC)
    assert set(made["instance_ids"]) == {"V1", "R1", "C1", "G1"}
    result = await run("simulate_openbench_schematic", schematic=made["schematic"],
                       stop_time="5 ms", time_step="5 us")
    assert result.status == "success", result.error
    assert result.provenance.engine == "ngspice"
    capacitor = next(n["netId"] for n in made["schematic"]["nets"] if any(
        c == {"instanceId": made["instance_ids"]["C1"], "pinId": "p1"} for c in n["connections"]))
    net = next(n for n in result.result["nets"] if n["net_id"] == capacitor)
    for t, volt in zip(result.result["time"], net["samples"], strict=True):
        assert volt == pytest.approx(5 * (1 - math.exp(-t / 1e-3)), abs=0.01)


async def test_rule_violations_are_reported(run: Run) -> None:
    result = await run("generate_openbench_schematic", name="No ground", parts=RC["parts"][:2],
                       connections=RC["connections"][:1])
    assert result.status == "success"
    assert result.result["rule_violations"]
    assert any("Do not rely" in w for w in result.warnings)


async def test_unknown_component(run: Run) -> None:
    result = await run("generate_openbench_schematic", name="x",
                       parts=[{"ref": "X1", "component_id": "cmp_flux_capacitor"}])
    assert result.error.code == "invalid_input" and "unknown componentId" in result.error.message


async def test_kicad_export_needs_approval_then_writes_a_file(platform: Platform, run: Run) -> None:
    made = await succeed(run, "generate_openbench_schematic", **RC)
    waiting = await run("generate_kicad_schematic", schematic=made["schematic"],
                        filename="rc.kicad_sch")
    assert waiting.status == "approval_required"
    assert platform.list_artifacts(platform.default_project_id) == []
    done = await platform.executions.approve(uuid.UUID(waiting.execution_id), "test")
    assert done.status == "success", done.error
    artifact = platform.list_artifacts(platform.default_project_id)[0]
    assert artifact.filename == "rc.kicad_sch"
    assert platform.artifacts.path(artifact.id).read_text().startswith("(kicad_sch")
