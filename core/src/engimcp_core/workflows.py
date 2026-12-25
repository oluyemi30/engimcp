"""Engineering tasks that take several tools, in order.

A workflow is code in this file, not data from outside. Each step is an ordinary tool call, so the
permission policy, the approval of sensitive steps, the checks and the history all apply to it. A
run stops at the first step that fails or whose own checks fail: a later step must not build on it.
"""

from __future__ import annotations

import math
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated, Any

from engimcp_sdk import SI, InvalidInputError, Status, ToolInput, ToolResult
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select

from .audit import record_audit
from .execution import ExecutionManager, UnknownToolError, describe
from .storage import Database, ToolExecution, WorkflowRun
from .storage.models import now

Results = dict[str, dict[str, Any]]


class Conclusion(BaseModel):
    """One question that the workflow answers. ``passed`` is None for a plain fact."""

    text: str
    detail: str
    passed: bool | None = None


@dataclass(frozen=True)
class Step:
    id: str
    title: str
    tool: str
    arguments: Callable[[Any, Results], dict[str, Any]]
    #: An optional step is skipped when its engine is missing. The run then says so.
    optional: bool = False
    #: For a plain expression, whose tool cannot know what its number means.
    unit: str = ""


@dataclass(frozen=True)
class Workflow:
    id: str
    name: str
    discipline: str
    description: str
    input_model: type[ToolInput]
    steps: tuple[Step, ...]
    conclude: Callable[[Any, Results], list[Conclusion]]
    basis: tuple[str, ...]
    limits: tuple[str, ...]
    example: dict[str, Any]


class WorkflowError(ValueError):
    """The message is for the person."""

    def __init__(self, message: str, details: list[dict[str, Any]] | None = None) -> None:
        super().__init__(message)
        self.details = details or []


Length = Annotated[float, SI("metre", "6 m", gt=0)]
Size = Annotated[float, SI("metre", "300 mm", gt=0)]
Stress = Annotated[float, SI("pascal", "28 MPa", gt=0)]
LineLoad = Annotated[float, SI("newton / metre", "10 kN/m", ge=0)]


# --- reinforced concrete beam --------------------------------------------------------------------


class ConcreteBeamInput(ToolInput):
    span: Length
    width: Size
    depth: Annotated[float, SI("metre", "550 mm", gt=0)] = Field(
        description="Full depth of the section, used for its own weight")
    effective_depth: Annotated[float, SI("metre", "500 mm", gt=0)] = Field(
        description="From the top face to the middle of the bottom steel")
    steel_area: Annotated[float, SI("metre**2", "1500 mm^2", gt=0)]
    concrete_strength: Stress
    steel_yield_strength: Annotated[float, SI("pascal", "420 MPa", gt=0)]
    dead_load: LineLoad = Field(description="Without the beam's own weight, which is added")
    live_load: LineLoad


def _simple_beam(span: float, load: float) -> dict[str, Any]:
    return {"length": span, "supports": [{"position": 0, "type": "pinned"},
                                         {"position": span, "type": "roller"}],
            "distributed_loads": [{"start": 0, "end": span, "start_value": load}]}


def _concrete_load(d: ConcreteBeamInput, _: Results) -> dict[str, Any]:
    if d.effective_depth >= d.depth:
        raise WorkflowError("the effective depth must be smaller than the full depth")
    # ACI 318-19 table 5.3.1: 1.4 D governs only when the live load is small.
    permanent = d.dead_load + 24000 * d.width * d.depth
    small = 1.4 * permanent > 1.2 * permanent + 1.6 * d.live_load
    return {"expression": "1.4*(g + 24000*b*h)" if small else "1.2*(g + 24000*b*h) + 1.6*q",
            "variables": {"g": d.dead_load, "b": d.width, "h": d.depth}
            | ({} if small else {"q": d.live_load})}


def _concrete_conclusions(d: ConcreteBeamInput, r: Results) -> list[Conclusion]:
    moment, capacity = r["effects"]["maximum_sagging_moment"], r["bending"]["design_moment"]
    shear, resistance = abs(r["effects"]["maximum_shear"]), r["shear"]["value"]
    least = r["bending"]["minimum_steel_area"]
    return [
        Conclusion(text="Bending strength is enough", passed=moment <= capacity,
                   detail=f"needs {moment / 1e3:.1f} kN m, has {capacity / 1e3:.1f} kN m "
                          f"({100 * moment / capacity:.0f}% used)"),
        Conclusion(text="Steel is above the minimum", passed=d.steel_area >= least,
                   detail=f"needs {least * 1e6:.0f} mm², has {d.steel_area * 1e6:.0f} mm²"),
        Conclusion(text="Concrete carries the shear with minimum stirrups",
                   passed=shear <= resistance,
                   detail=f"{shear / 1e3:.1f} kN at the support, against "
                          f"{resistance / 1e3:.1f} kN. "
                          + ("Provide at least minimum stirrups" if shear <= resistance
                             else "Stirrups must be designed for the rest")),
    ]


CONCRETE_BEAM = Workflow(
    id="concrete-beam", name="Reinforced concrete beam", discipline="civil",
    description="Loads, bending moment and shear diagrams, and a first check of a simply "
                "supported beam.",
    input_model=ConcreteBeamInput,
    steps=(
        Step("load", "Factored load", "calculate_expression", _concrete_load,
             unit="N/m"),
        Step("effects", "Bending moment and shear", "analyze_beam",
             lambda d, r: _simple_beam(d.span, r["load"]["value"])),
        Step("bending", "Bending strength", "calculate_concrete_beam",
             lambda d, r: {k: getattr(d, k) for k in (
                 "width", "effective_depth", "steel_area", "concrete_strength",
                 "steel_yield_strength")}),
        Step("shear", "Shear strength of the concrete", "calculate_expression",
             lambda d, r: {"expression": "0.75*0.17*sqrt(f/1e6)*(b*1000)*(d*1000)",
                           "variables": {"f": d.concrete_strength, "b": d.width,
                                         "d": d.effective_depth}}, unit="N"),
    ),
    conclude=_concrete_conclusions,
    basis=("ACI 318-19: load factors from section 5.3.1, bending from chapter 22, and shear "
           "strength of the concrete from table 22.5.5.1, for normal weight concrete",
           "The beam's own weight at 24 kN/m³", "Shear is taken at the support, which is safe"),
    limits=("Deflection, cracking, stirrups, anchorage, bar spacing, cover and fire are not "
            "checked.",
            "One span on simple supports, with a uniform load and one layer of bottom steel.",
            "This is a preliminary check in one design code. It has not been certified."),
    example={"span": "6 m", "width": "300 mm", "depth": "550 mm", "effective_depth": "500 mm",
             "steel_area": "1500 mm^2", "concrete_strength": "28 MPa",
             "steel_yield_strength": "420 MPa", "dead_load": "12 kN/m", "live_load": "8 kN/m"})


# --- motor shaft ---------------------------------------------------------------------------------


class MotorShaftInput(ToolInput):
    power: Annotated[float, SI("watt", "3 kW", gt=0)]
    speed: Annotated[float, SI("rpm", "1450 rpm", gt=0)]
    bearing_distance: Annotated[float, SI("metre", "200 mm", gt=0)]
    radial_force: Annotated[float, SI("newton", "800 N", gt=0)] = Field(
        description="From the belt or gear, halfway between the bearings")
    yield_strength: Annotated[float, SI("pascal", "350 MPa", gt=0)]
    ultimate_strength: Annotated[float, SI("pascal", "600 MPa", gt=0)]
    endurance_limit: Annotated[float, SI("pascal", "180 MPa", gt=0)] = Field(
        description="Of the finished part, with surface, size and reliability factors applied")
    safety_factor: float = Field(default=2, ge=1, le=10)


#: Common sizes in millimetres, from the R20 and R40 preferred numbers and bearing bores.
DIAMETERS = (6, 8, 10, 12, 15, 17, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95,
             100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200)


def _shaft_moment(r: Results) -> float:
    return max(float(r["bending"]["maximum_sagging_moment"]), 0.0)


def _next_diameter(needed: float) -> float:
    for size in DIAMETERS:
        if size / 1000 >= needed * (1 - 1e-9):
            return size / 1000
    raise WorkflowError(f"the shaft needs {needed * 1000:.0f} mm, and this workflow stops at "
                        f"{DIAMETERS[-1]} mm")


def _shaft_fatigue(d: MotorShaftInput, r: Results) -> dict[str, Any]:
    swing, steady = r["check"]["bending_stress"], math.sqrt(3) * r["check"]["shear_stress"]
    return {"maximum_stress": steady + swing, "minimum_stress": steady - swing,
            **{k: getattr(d, k) for k in ("endurance_limit", "ultimate_strength",
                                          "yield_strength")}}


def _shaft_conclusions(d: MotorShaftInput, r: Results) -> list[Conclusion]:
    size = _next_diameter(r["size"]["diameter"])
    static, fatigue = r["check"]["safety_factor"], r["fatigue"]["safety_factor_goodman"]
    return [
        Conclusion(text=f"Use a {size * 1000:.0f} mm shaft",
                   detail=f"calculated {r['size']['diameter'] * 1000:.1f} mm, then the next common "
                          "size"),
        Conclusion(text="Safe against yielding", passed=static >= d.safety_factor * (1 - 1e-9),
                   detail=f"factor {static:.2f}, and you asked for {d.safety_factor:g}"),
        Conclusion(text="Safe against fatigue", passed=fatigue >= d.safety_factor,
                   detail=f"factor {fatigue:.2f} by Goodman, and you asked for {d.safety_factor:g}"
                          + ("" if fatigue >= d.safety_factor else
                             ". Raise the safety factor to get a larger shaft, or use a better "
                             "material")),
    ]


MOTOR_SHAFT = Workflow(
    id="motor-shaft", name="Motor shaft", discipline="mechanical",
    description="Torque from power and speed, bending from a belt or gear, a first diameter, and a "
                "fatigue check.",
    input_model=MotorShaftInput,
    steps=(
        Step("torque", "Torque", "calculate_expression",
             lambda d, r: {"expression": "P/(2*pi*n/60)",
                           "variables": {"P": d.power, "n": d.speed}}, unit="N*m"),
        Step("bending", "Bending between the bearings", "analyze_beam", lambda d, r: {
            "length": d.bearing_distance,
            "supports": [{"position": 0, "type": "pinned"},
                         {"position": d.bearing_distance, "type": "roller"}],
            "point_loads": [{"position": d.bearing_distance / 2, "force": d.radial_force}]}),
        Step("size", "Smallest diameter", "calculate_shaft", lambda d, r: {
            "torque": r["torque"]["value"], "bending_moment": _shaft_moment(r),
            "yield_strength": d.yield_strength, "safety_factor": d.safety_factor}),
        Step("check", "Stress at the chosen diameter", "calculate_shaft", lambda d, r: {
            "torque": r["torque"]["value"], "bending_moment": _shaft_moment(r),
            "yield_strength": d.yield_strength,
            "diameter": _next_diameter(r["size"]["diameter"])}),
        Step("fatigue", "Fatigue", "calculate_fatigue", _shaft_fatigue),
    ),
    conclude=_shaft_conclusions,
    basis=("Von Mises stress for combined bending and torsion",
           "Bending reverses with each turn and the torque is steady, as the Goodman line expects"),
    limits=("Keyways, shoulders, grooves and press fits raise the stress and are not included.",
            "Critical speed, deflection at the bearings, start-up torque and shocks are not "
            "checked.",
            "This is a preliminary size, not a finished design."),
    example={"power": "3 kW", "speed": "1450 rpm", "bearing_distance": "200 mm",
             "radial_force": "800 N", "yield_strength": "350 MPa", "ultimate_strength": "600 MPa",
             "endurance_limit": "180 MPa", "safety_factor": 2})


# --- LED circuit ---------------------------------------------------------------------------------


class LedInput(ToolInput):
    supply_voltage: Annotated[float, SI("volt", "12 V", gt=0)]
    led_forward_voltage: Annotated[float, SI("volt", "2 V", gt=0)]
    led_current: Annotated[float, SI("ampere", "20 mA", gt=0)]


def _led_simulation(d: LedInput, r: Results) -> dict[str, Any]:
    return {"analysis": "operating_point", "components": [
        {"type": "voltage_source", "id": "V1", "positive": "in", "negative": "0",
         "voltage": d.supply_voltage},
        {"type": "resistor", "id": "R1", "positive": "in", "negative": "led",
         "resistance": r["resistor"]["standard_resistance"]},
        {"type": "voltage_source", "id": "VLED", "positive": "led", "negative": "0",
         "voltage": d.led_forward_voltage}]}


def _led_schematic(d: LedInput, r: Results) -> dict[str, Any]:
    return {"name": "LED circuit", "parts": [
        {"ref": "V1", "component_id": "cmp_vsource_dc",
         "parameters": {"voltage": d.supply_voltage}},
        {"ref": "R1", "component_id": "cmp_resistor_generic",
         "parameters": {"resistance": r["resistor"]["standard_resistance"]}},
        {"ref": "D1", "component_id": "cmp_led_generic"},
        {"ref": "G1", "component_id": "cmp_ground"}],
        "connections": [
            [{"ref": "V1", "pin": "pos"}, {"ref": "R1", "pin": "p1"}],
            [{"ref": "R1", "pin": "p2"}, {"ref": "D1", "pin": "anode"}],
            [{"ref": "V1", "pin": "neg"}, {"ref": "D1", "pin": "cathode"},
             {"ref": "G1", "pin": "gnd"}]]}


def _led_conclusions(d: LedInput, r: Results) -> list[Conclusion]:
    chosen = r["resistor"]
    current = chosen["current_with_standard_resistance"]
    found = [
        Conclusion(text=f"Use a {chosen['standard_resistance']:g} Ω resistor",
                   detail=f"rated for at least {chosen['suggested_minimum_power_rating']:g} W"),
        Conclusion(text="The LED current stays within your target",
                   passed=current <= d.led_current * (1 + 1e-9),
                   detail=f"{current * 1000:.1f} mA, and you asked for "
                          f"{d.led_current * 1000:g} mA"),
    ]
    if "simulation" in r:
        measured = abs(next(s["final"] for s in r["simulation"]["signals"] if s["name"] == "i(V1)"))
        found.append(Conclusion(
            text="The simulation agrees with the calculation",
            passed=math.isclose(measured, current, rel_tol=0.01),
            detail=f"ngspice gives {measured * 1000:.2f} mA"))
    return found


LED_CIRCUIT = Workflow(
    id="led-circuit", name="LED circuit", discipline="electronics",
    description="The resistor for an LED, its power, a simulation of the circuit, and a schematic.",
    input_model=LedInput,
    steps=(
        Step("resistor", "Resistor", "calculate_resistor_value",
             lambda d, r: {"supply_voltage": d.supply_voltage, "led_current": d.led_current,
                           "led_forward_voltage": d.led_forward_voltage}),
        Step("simulation", "Simulation in ngspice", "simulate_circuit", _led_simulation,
             optional=True),
        Step("schematic", "Schematic in OpenBench", "generate_openbench_schematic", _led_schematic,
             optional=True),
    ),
    conclude=_led_conclusions,
    basis=("Ohm's law, and the next E24 resistor that does not exceed your current",
           "The simulation treats the LED as a constant voltage"),
    limits=("The forward voltage of an LED changes with temperature and from part to part.",),
    example={"supply_voltage": "12 V", "led_forward_voltage": "2 V", "led_current": "20 mA"})


WORKFLOWS = {w.id: w for w in (CONCRETE_BEAM, MOTOR_SHAFT, LED_CIRCUIT)}
_UNAVAILABLE = ("engine_unavailable", "permission_denied", "rejected")


class Workflows:
    def __init__(self, database: Database, executions: ExecutionManager,
                 known: dict[str, Workflow] | None = None) -> None:
        self._db = database
        self._executions = executions
        self.known = WORKFLOWS if known is None else known

    async def start(self, workflow_id: str, arguments: dict[str, Any], project_id: uuid.UUID,
                    actor: str) -> WorkflowRun:
        workflow = self.known[workflow_id]
        try:
            data = workflow.input_model.model_validate(arguments)
        except ValidationError as exc:
            problems = describe(exc)
            raise WorkflowError("; ".join(f"{p['field']}: {p['message']}" for p in problems[:3]),
                                problems) from exc
        row = WorkflowRun(id=uuid.uuid4(), project_id=project_id, workflow_id=workflow_id,
                          inputs=arguments, values=data.model_dump(mode="json"), status="running",
                          steps=[], conclusions=[], created_at=now())
        with self._db.session() as session:
            session.add(row)
            record_audit(session, "workflow_started", actor, workflow_id, {"run_id": str(row.id)})
        return await self.advance(row.id, actor)

    def get(self, run_id: uuid.UUID) -> WorkflowRun:
        with self._db.session() as session:
            row = session.get(WorkflowRun, run_id)
        if row is None:
            raise KeyError(run_id)
        return row

    def all(self, project_id: uuid.UUID | None = None, limit: int = 50) -> list[WorkflowRun]:
        query = select(WorkflowRun).order_by(WorkflowRun.created_at.desc()).limit(limit)
        if project_id:
            query = query.where(WorkflowRun.project_id == project_id)
        with self._db.session() as session:
            return list(session.scalars(query))

    def executions(self, row: WorkflowRun) -> dict[str, ToolExecution]:
        ids = {s["id"]: uuid.UUID(s["execution_id"]) for s in row.steps if s.get("execution_id")}
        with self._db.session() as session:
            return {k: found for k, v in ids.items() if (found := session.get(ToolExecution, v))}

    async def advance(self, run_id: uuid.UUID, actor: str) -> WorkflowRun:
        """Go on from where the run stopped. A step that has run is never run again."""
        row = self.get(run_id)
        if row.status in ("success", "error") or row.workflow_id not in self.known:
            return row
        workflow = self.known[row.workflow_id]
        data = workflow.input_model.model_validate(row.values)
        finished = self.executions(row)
        steps: list[dict[str, Any]] = []
        results: Results = {}
        for step in workflow.steps:
            state: dict[str, Any] = {"id": step.id, "title": step.title, "tool": step.tool,
                                     "status": "running", "execution_id": None, "note": "",
                                     "unit": step.unit}
            steps.append(state)
            earlier = finished.get(step.id)
            before = next((s for s in row.steps if s["id"] == step.id), None)
            if earlier is None and before and before["status"] == "skipped":
                state |= before
                continue
            try:
                if earlier is not None:
                    if earlier.status in ("approval_required", "running") or not earlier.result:
                        state |= {"status": earlier.status, "execution_id": str(earlier.id)}
                        return self._save(row, "waiting", steps)
                    result = ToolResult.model_validate(earlier.result)
                else:
                    result = await self._executions.execute(
                        step.tool, step.arguments(data, results), project_id=row.project_id,
                        source="workflow")
            except UnknownToolError as exc:
                result = None
                state["note"] = str(exc)
            except (WorkflowError, InvalidInputError) as exc:
                state |= {"status": "error", "note": str(exc)}
                return self._save(row, "error", steps)
            if result is not None:
                state["execution_id"] = result.execution_id
                if result.status == Status.APPROVAL_REQUIRED:
                    state["status"] = "approval_required"
                    return self._save(row, "waiting", steps)
                if result.error:
                    state["note"] = result.error.message
            if result is None or result.error:
                if step.optional and (result is None or (result.error is not None
                                                         and result.error.code in _UNAVAILABLE)):
                    state["status"] = "skipped"
                    continue
                state["status"] = "error"
                return self._save(row, "error", steps)
            if failed := [c.name for c in result.validation.checks if not c.passed]:
                state |= {"status": "error", "note": "Its own check failed: "
                                                     + ", ".join(failed).replace("_", " ")}
                return self._save(row, "error", steps)
            state["status"] = "success"
            results[step.id] = result.result or {}
            self._save(row, "running", steps)
        conclusions = [c.model_dump() for c in workflow.conclude(data, results)]
        return self._save(row, "success", steps, conclusions)

    def _save(self, row: WorkflowRun, status: str, steps: list[dict[str, Any]],
              conclusions: list[dict[str, Any]] | None = None) -> WorkflowRun:
        with self._db.session() as session:
            kept = session.get_one(WorkflowRun, row.id)
            # New objects, because the database compares JSON columns by value.
            kept.status, kept.steps = status, [dict(s) for s in steps]
            kept.conclusions = conclusions or []
            kept.finished_at = now() if status in ("success", "error") else None
        return self.get(row.id)
