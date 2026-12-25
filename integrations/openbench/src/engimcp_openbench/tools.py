"""OpenBench tools.

OpenBench authors, checks and compiles the schematic. The simulation runs in EngiMCP's own
ngspice adapter, because the upstream MCP servers always use a mock simulator (see
docs/research/openbench-audit.md).
"""

from __future__ import annotations

from typing import Annotated, Any

from engimcp_ngspice import Transient, check_card, run
from engimcp_sdk import (
    SI,
    Check,
    InvalidInputError,
    Origin,
    Permission,
    Provenance,
    ToolContext,
    ToolInput,
    ToolOutput,
    ToolSpec,
)
from pydantic import BaseModel, ConfigDict, Field

from .client import REQUIRED_TOOLS, TESTED_COMMIT, connect

ENGINE = frozenset({Permission.COMPUTE, Permission.ENGINE_RUN})
MAX_SAMPLES = 400


def _from_openbench(origin: Origin) -> Provenance:
    return Provenance(origin=origin, engine="openbench", version="0.3.0")


class EmptyInput(ToolInput):
    pass


class StatusResult(BaseModel):
    servers: dict[str, list[str]]
    tested_commit: str


async def inspect_openbench(data: EmptyInput, ctx: ToolContext) -> ToolOutput:
    found = {}
    for server in REQUIRED_TOOLS:
        async with connect(ctx.settings, server) as bench:
            found[server] = sorted(await bench.tools())
    return ToolOutput(
        result=StatusResult(servers=found, tested_commit=TESTED_COMMIT),
        method="Started each OpenBench MCP server and listed its tools",
        warnings=["OpenBench's own run_simulation tool uses a mock simulator. EngiMCP does not "
                  "call it."],
        checks=[Check(name="required_tools_present", passed=True)],
        provenance=_from_openbench(Origin.INSPECTED))


class SearchInput(ToolInput):
    query: str = Field(default="", max_length=100, examples=["resistor"])


class RegistryResult(BaseModel):
    components: list[dict[str, Any]]


async def inspect_openbench_components(data: SearchInput, ctx: ToolContext) -> ToolOutput:
    async with connect(ctx.settings) as bench:
        reply = await bench.call("list_registry", {"query": data.query})
    return ToolOutput(
        result=RegistryResult(components=reply["data"]["components"]),
        method="Read from the OpenBench component registry",
        provenance=_from_openbench(Origin.INSPECTED))


class Part(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ref: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_]{0,31}$", examples=["R1"])
    component_id: str = Field(pattern=r"^cmp_[a-z0-9_]+$", examples=["cmp_resistor_generic"])
    parameters: dict[str, float | str | bool] = Field(default_factory=dict, max_length=20)


class Pin(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ref: str = Field(max_length=32)
    pin: str = Field(min_length=1, max_length=32, examples=["p1"])


class SchematicInput(ToolInput):
    name: str = Field(min_length=1, max_length=80)
    parts: list[Part] = Field(min_length=1, max_length=50)
    connections: list[Annotated[list[Pin], Field(min_length=2, max_length=50)]] = Field(
        default_factory=list, max_length=100, description="Each entry joins its pins into one net")


class SchematicResult(BaseModel):
    schematic: dict[str, Any] = Field(description="OpenBench schematic document")
    instance_ids: dict[str, str] = Field(description="Your ref mapped to the OpenBench id")
    rule_violations: list[dict[str, Any]]


def _rules(report: dict[str, Any]) -> tuple[list[Check], list[dict[str, Any]], list[str]]:
    problems = [*report["irErrors"], *report["ercViolations"]]
    checks = [Check(name="openbench_schema", passed=not report["irErrors"]),
              Check(name="openbench_electrical_rules", passed=bool(report["valid"]))]
    return checks, problems, [str(p.get("message", p)) for p in problems[:10]]


async def generate_openbench_schematic(data: SchematicInput, ctx: ToolContext) -> ToolOutput:
    refs = [p.ref for p in data.parts]
    if len(set(refs)) != len(refs):
        raise InvalidInputError("part refs must be unique")
    unknown = {p.ref for net in data.connections for p in net} - set(refs)
    if unknown:
        raise InvalidInputError(f"connections use unknown parts: {', '.join(sorted(unknown))}")
    async with connect(ctx.settings) as bench:
        reply = await bench.call("create_project", {"name": data.name})
        schematic, ids = reply["data"]["schematic"], {}
        for part in data.parts:
            reply = await bench.call("add_instance", {
                "schematic": schematic, "componentId": part.component_id,
                "params": part.parameters})
            schematic, ids[part.ref] = reply["data"]["schematic"], reply["data"]["instanceId"]
        for net in data.connections:
            reply = await bench.call("connect", {"schematic": schematic, "pinRefs": [
                {"instanceId": ids[p.ref], "pinId": p.pin} for p in net]})
            schematic = reply["data"]["schematic"]
        report = (await bench.call("validate_schematic", {"schematic": schematic}))["data"]
    checks, problems, messages = _rules(report)
    return ToolOutput(
        result=SchematicResult(schematic=schematic, instance_ids=ids, rule_violations=problems),
        method="Placed and wired with the OpenBench MCP server, then checked with its rules",
        warnings=[*messages, "A generated schematic is not a verified design."], checks=checks,
        provenance=_from_openbench(Origin.GENERATED))


class DocumentInput(ToolInput):
    schematic: dict[str, Any] = Field(description="OpenBench schematic document")


class RulesResult(BaseModel):
    valid: bool
    rule_violations: list[dict[str, Any]]


async def validate_openbench_schematic(data: DocumentInput, ctx: ToolContext) -> ToolOutput:
    async with connect(ctx.settings) as bench:
        report = (await bench.call("validate_schematic", {"schematic": data.schematic}))["data"]
    checks, problems, messages = _rules(report)
    return ToolOutput(
        result=RulesResult(valid=report["valid"], rule_violations=problems),
        method="OpenBench schema validation and electrical rule check", warnings=messages,
        checks=checks, provenance=_from_openbench(Origin.INSPECTED))


class SimulateInput(DocumentInput):
    stop_time: Annotated[float, SI("second", "20 ms", gt=0)]
    time_step: Annotated[float, SI("second", "20 us", gt=0)] | None = Field(
        default=None, description="Defaults to a thousandth of the stop time")


class NetSignal(BaseModel):
    net_id: str
    minimum: float
    maximum: float
    final: float
    samples: list[float]


class SimulateResult(BaseModel):
    time: list[float]
    nets: list[NetSignal]
    simulated_points: int


async def simulate_openbench_schematic(data: SimulateInput, ctx: ToolContext) -> ToolOutput:
    async with connect(ctx.settings) as bench:
        report = (await bench.call("validate_schematic", {"schematic": data.schematic}))["data"]
        reply = await bench.call("compile_netlist", {"schematic": data.schematic})
    netlist = reply["data"]["netlist"]
    cards = [line for e in netlist["elements"] for line in check_card(e["spiceCard"])]
    raw = await run(cards, Transient(data.stop_time, data.time_step or data.stop_time / 1000),
                    ctx.settings)
    time = raw.vectors["time"]
    stride = max(1, -(-len(time) // MAX_SAMPLES))
    keep = sorted({*range(0, len(time), stride), len(time) - 1})
    nets, missing = [], []
    for item in netlist["nodes"]:
        spice = str(item["spiceNode"]).lower()
        if spice == "0":
            continue
        values = raw.vectors.get(f"v({spice})", raw.vectors.get(spice))
        if values is None:
            missing.append(item["netId"])
            continue
        nets.append(NetSignal(net_id=item["netId"], minimum=min(values), maximum=max(values),
                              final=values[-1], samples=[values[i] for i in keep]))
    checks, _, messages = _rules(report)
    return ToolOutput(
        result=SimulateResult(time=[time[i] for i in keep], nets=nets,
                              simulated_points=len(time)),
        units={"time": "s", "nets": "V"},
        method="Netlist compiled by OpenBench, transient analysis run by EngiMCP in ngspice",
        assumptions=["OpenBench's component models", "27 degC, no parasitics or tolerance"],
        warnings=[*messages, *reply.get("warnings", []), *raw.warnings,
                  "A simulation is not a test on physical hardware."],
        checks=[*checks, Check(name="all_nets_returned", passed=not missing,
                               detail=", ".join(missing))],
        provenance=Provenance(origin=Origin.SIMULATED, engine="ngspice",
                              version=raw.engine_version))


class KicadInput(DocumentInput):
    filename: str = Field(default="schematic.kicad_sch", max_length=80,
                          pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]*\.kicad_sch$")


class ArtifactResult(BaseModel):
    artifact: dict[str, Any]


async def generate_kicad_schematic(data: KicadInput, ctx: ToolContext) -> ToolOutput:
    async with connect(ctx.settings, "kicad") as bench:
        reply = await bench.call("export_schematic", {"schematic": data.schematic})
    assert ctx.artifacts is not None  # noqa: S101 - the core always passes it with this permission
    saved = ctx.artifacts.write(data.filename, reply["kicadSch"].encode(),
                                "application/x-kicad-schematic")
    return ToolOutput(
        result=ArtifactResult(artifact=saved),
        method="Exported by the OpenBench KiCad server",
        warnings=["Open the file in KiCad and run its rule check. EngiMCP has not done so."],
        provenance=_from_openbench(Origin.GENERATED))


TOOLS = (
    ToolSpec("inspect_openbench", "Check the OpenBench connection",
             "Start the connected OpenBench servers and list what they offer.",
             EmptyInput, StatusResult, inspect_openbench, ENGINE, 60),
    ToolSpec("inspect_openbench_components", "Search OpenBench components",
             "List components that can be placed, with their pins and parameters.",
             SearchInput, RegistryResult, inspect_openbench_components, ENGINE, 60),
    ToolSpec("generate_openbench_schematic", "Generate a schematic",
             "Create an OpenBench schematic from parts and connections, and check it. Find "
             "component ids, pins and parameters with inspect_openbench_components first.",
             SchematicInput, SchematicResult, generate_openbench_schematic, ENGINE, 90),
    ToolSpec("validate_openbench_schematic", "Check a schematic",
             "Run OpenBench's schema validation and electrical rule check.",
             DocumentInput, RulesResult, validate_openbench_schematic, ENGINE, 60),
    ToolSpec("simulate_openbench_schematic", "Simulate a schematic",
             "Compile an OpenBench schematic and run a real ngspice transient simulation.",
             SimulateInput, SimulateResult, simulate_openbench_schematic, ENGINE, 90,
             limitations=("Transient analysis only.",)),
    ToolSpec("generate_kicad_schematic", "Export to KiCad",
             "Write an OpenBench schematic to a .kicad_sch file in the project. Needs approval "
             "because it creates a file.",
             KicadInput, ArtifactResult, generate_kicad_schematic,
             ENGINE | {Permission.ARTIFACT_WRITE}, 60,
             limitations=("Flat, single-sheet schematics only.",)),
)
