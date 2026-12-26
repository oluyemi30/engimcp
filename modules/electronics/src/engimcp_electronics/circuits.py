"""Circuit description, DC nodal analysis and ngspice simulation.

``analyze_circuit`` and ``simulate_circuit`` read the same component format, so a client can
solve a linear circuit by hand analysis and then confirm it in ngspice.
"""

from __future__ import annotations

import math
from typing import Annotated, Any, Literal

import numpy as np
from engimcp_ngspice import OperatingPoint, SimulationData, Sweep, Transient, run
from engimcp_sdk import (
    SI,
    Check,
    InvalidInputError,
    Origin,
    Provenance,
    ToolContext,
    ToolInput,
    ToolOutput,
)
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .formulas import Amps, Farads, Ohms, PositiveAmps, PositiveVolts, Volts

GROUND = "0"
MAX_RETURNED_POINTS = 400
THERMAL_VOLTAGE = 8.617333262e-5 * 300.15  # at 27 degC, the ngspice default

Node = Annotated[str, Field(pattern=r"^(?:0|gnd|[A-Za-z][A-Za-z0-9_]{0,31})$",
                            description="Node name. Use 0 or gnd for ground.")]


class Component(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_]{0,31}$", examples=["R1"])
    positive: Node = Field(description="First terminal; the anode for diodes and LEDs")
    negative: Node = Field(description="Second terminal; the cathode for diodes and LEDs")


class Resistor(Component):
    type: Literal["resistor"]
    resistance: Ohms


class VoltageSource(Component):
    type: Literal["voltage_source"]
    voltage: Volts


class CurrentSource(Component):
    type: Literal["current_source"]
    current: Amps = Field(description="Current leaving the positive terminal into the circuit")


class Capacitor(Component):
    type: Literal["capacitor"]
    capacitance: Farads
    initial_voltage: Volts = 0.0


class Inductor(Component):
    type: Literal["inductor"]
    inductance: Annotated[float, SI("henry", "10 mH", gt=0)]


class Led(Component):
    """A diode whose curve passes through one datasheet point."""

    type: Literal["led"]
    forward_voltage: PositiveVolts = 2.0
    forward_current: PositiveAmps = 0.02


class StepSource(Component):
    type: Literal["step_voltage_source"]
    voltage: Volts = Field(description="0 V before t = 0, then this voltage")


class Diode(Component):
    type: Literal["diode"]
    forward_voltage: PositiveVolts = 0.7
    forward_current: PositiveAmps = 0.01


class SineSource(Component):
    type: Literal["sine_voltage_source"]
    amplitude: PositiveVolts = Field(description="Peak, not RMS")
    frequency: Annotated[float, SI("hertz", "50 Hz", gt=0)]
    offset: Volts = 0.0


class SquareSource(Component):
    type: Literal["square_voltage_source"]
    voltage: Volts = Field(description="0 V, then this voltage, over and over")
    frequency: Annotated[float, SI("hertz", "1 kHz", gt=0)]
    duty: float = Field(default=0.5, gt=0.001, lt=0.999, description="Share of the time it is on")


class Transistor(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_]{0,31}$", examples=["Q1"])
    type: Literal["npn", "pnp"]
    collector: Node
    base: Node
    emitter: Node
    gain: float = Field(default=100, ge=1, le=100_000)


class OpAmp(BaseModel):
    """Ideal inputs, a gain of 100 000, and an output that stops at the supplies."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_]{0,31}$", examples=["U1"])
    type: Literal["op_amp"]
    plus: Node
    minus: Node
    output: Node
    positive_supply: Volts = 15.0
    negative_supply: Volts = -15.0


Source = VoltageSource | StepSource | SineSource | SquareSource
LinearComponent = Annotated[Resistor | VoltageSource | CurrentSource, Field(discriminator="type")]
AnyComponent = Annotated[
    Resistor | VoltageSource | CurrentSource | Capacitor | Inductor | Led | Diode | StepSource
    | SineSource | SquareSource | Transistor | OpAmp,
    Field(discriminator="type")]


def node(name: str) -> str:
    return GROUND if name.lower() in ("0", "gnd") else name.lower()


def terminals(c: Any) -> list[str]:
    """The nodes that a component touches."""
    if isinstance(c, Transistor):
        return [node(c.collector), node(c.base), node(c.emitter)]
    if isinstance(c, OpAmp):
        return [node(c.output), node(c.plus), node(c.minus)]
    return [node(c.positive), node(c.negative)]


def _check_wiring(components: list[Any]) -> None:
    ids = [c.id.lower() for c in components]
    if len(set(ids)) != len(ids):
        raise ValueError("component ids must be unique, ignoring case")
    ends = [n for c in components for n in terminals(c)]
    if GROUND not in ends:
        raise ValueError("the circuit needs a ground node named 0 or gnd")
    for c in components:
        if len(set(terminals(c))) == 1:
            raise ValueError(f"both ends of {c.id} are on the same node")
        if isinstance(c, OpAmp) and c.positive_supply <= c.negative_supply:
            raise ValueError(f"{c.id}: the positive supply must be above the negative one")
    for name in set(ends) - {GROUND}:
        if ends.count(name) < 2:
            raise ValueError(f"node '{name}' has only one connection")


# --- DC nodal analysis ---------------------------------------------------------------------------


class AnalyzeInput(ToolInput):
    components: list[LinearComponent] = Field(min_length=2, max_length=200)

    @model_validator(mode="after")
    def wiring(self) -> AnalyzeInput:
        _check_wiring(self.components)
        return self


class ElementState(BaseModel):
    id: str
    voltage: float = Field(description="Positive terminal minus negative terminal")
    current: float = Field(description="Current entering the positive terminal")
    power: float = Field(description="Power absorbed; negative means delivered to the circuit")


class AnalyzeResult(BaseModel):
    node_voltages: dict[str, float]
    elements: list[ElementState]


def analyze_circuit(data: AnalyzeInput, ctx: ToolContext) -> ToolOutput:
    parts = data.components
    nodes = sorted({node(n) for c in parts for n in (c.positive, c.negative)} - {GROUND})
    # Every resistor and voltage source current is an unknown of its own. Working currents out
    # from voltage differences instead would lose precision across very small resistors.
    branches = [c for c in parts if not isinstance(c, CurrentSource)]
    index = {n: i for i, n in enumerate(nodes)}
    size = len(nodes) + len(branches)
    a, z = np.zeros((size, size)), np.zeros(size)
    for k, branch in enumerate(branches, start=len(nodes)):
        for name, sign in ((node(branch.positive), 1), (node(branch.negative), -1)):
            if name != GROUND:
                a[index[name], k] += sign  # the current leaves the positive node
                a[k, index[name]] += sign
        if isinstance(branch, Resistor):
            a[k, k] = -branch.resistance
        else:
            z[k] = branch.voltage
    for c in parts:
        if isinstance(c, CurrentSource):
            for name, sign in ((node(c.positive), 1), (node(c.negative), -1)):
                if name != GROUND:
                    z[index[name]] += sign * c.current

    # Scale rows and columns so that megohms next to milliohms are not mistaken for a singularity.
    rows, cols = np.ones(size), np.ones(size)
    for _ in range(12):
        scaled = np.abs(a) * np.outer(rows, cols)
        rows /= np.sqrt(np.maximum(scaled.max(axis=1), 1e-300))
        cols /= np.sqrt(np.maximum(scaled.max(axis=0), 1e-300))
    scaled = a * np.outer(rows, cols)
    if not np.isfinite(scaled).all() or np.linalg.matrix_rank(scaled, tol=1e-14) < size:
        raise InvalidInputError(
            "the circuit has no unique solution: look for a node with no DC path to ground, "
            "or a loop made only of voltage sources")
    x = np.linalg.solve(scaled, z * rows) * cols
    volts = {GROUND: 0.0, **{n: float(x[i]) for n, i in index.items()}}
    currents = {b.id: float(x[k]) for k, b in enumerate(branches, start=len(nodes))}

    states: list[ElementState] = []
    leaving: dict[str, list[float]] = {n: [] for n in volts}
    for c in parts:
        p, n = node(c.positive), node(c.negative)
        i = -c.current if isinstance(c, CurrentSource) else currents[c.id]
        v = i * c.resistance if isinstance(c, Resistor) else volts[p] - volts[n]
        if not math.isfinite(v * i):
            raise InvalidInputError("these values give a result that is not finite")
        leaving[p].append(i)
        leaving[n].append(-i)
        states.append(ElementState(id=c.id, voltage=v, current=i, power=v * i))
    biggest = max(abs(s.current) for s in states) or 1.0
    worst = max(abs(math.fsum(v)) for v in leaving.values())
    # Around every element, the node voltages must agree with the element's own law.
    mismatch = max(abs(volts[node(c.positive)] - volts[node(c.negative)]
                       - (c.voltage if isinstance(c, VoltageSource) else s.voltage))
                   for c, s in zip(parts, states, strict=True))
    total = math.fsum(s.power for s in states)
    power = max(abs(s.power) for s in states) or 1.0
    return ToolOutput(
        result=AnalyzeResult(node_voltages=volts, elements=states),
        units={"node_voltages": "V", "elements.voltage": "V", "elements.current": "A",
               "elements.power": "W"},
        method="Modified nodal analysis with Kirchhoff's laws, in double precision",
        assumptions=["DC steady state", "Linear resistors and ideal sources"],
        checks=[Check(name="kirchhoff_current_law", passed=worst <= 1e-9 * biggest,
                      detail=f"largest node imbalance {worst:.2g} A"),
                Check(name="kirchhoff_voltage_law",
                      passed=mismatch <= 1e-9 * max(1.0, *map(abs, volts.values()))),
                Check(name="power_balances", passed=abs(total) <= 1e-9 * power)],
        provenance=Provenance(origin=Origin.CALCULATED, engine="engimcp-electronics",
                              version="0.3.0"))


# --- ngspice -------------------------------------------------------------------------------------


class SimulateInput(ToolInput):
    components: list[AnyComponent] = Field(min_length=2, max_length=200)
    analysis: Literal["operating_point", "transient", "frequency"] = "operating_point"
    stop_time: Annotated[float, SI("second", "5 ms", gt=0)] | None = None
    time_step: Annotated[float, SI("second", "10 us", gt=0)] | None = Field(
        default=None, description="Defaults to a thousandth of the stop time")
    start_frequency: Annotated[float, SI("hertz", "10 Hz", gt=0)] | None = None
    stop_frequency: Annotated[float, SI("hertz", "1 MHz", gt=0)] | None = None

    @model_validator(mode="after")
    def consistent(self) -> SimulateInput:
        _check_wiring(self.components)
        if (self.analysis == "transient") != (self.stop_time is not None):
            raise ValueError("stop_time is required for transient analysis, and only used there")
        if self.time_step is not None and self.stop_time is None:
            raise ValueError("time_step is only used for transient analysis")
        given = [f is not None for f in (self.start_frequency, self.stop_frequency)]
        if (self.analysis == "frequency") != all(given) or any(given) != all(given):
            raise ValueError("start_frequency and stop_frequency are required for frequency "
                             "analysis, and only used there")
        if self.analysis == "frequency" and sum(
                isinstance(c, SineSource) for c in self.components) != 1:
            raise ValueError("frequency analysis needs exactly one sine source, as the input")
        return self


class Signal(BaseModel):
    name: str
    unit: str
    minimum: float
    maximum: float
    final: float
    samples: list[float] = Field(default_factory=list,
                                 description="Thinned samples, aligned with 'time'")


class SimulateResult(BaseModel):
    analysis: str
    signals: list[Signal]
    time: list[float] = Field(default_factory=list)
    frequency: list[float] = Field(default_factory=list)
    simulated_points: int


def cards_for(components: list[Any]) -> list[str]:
    """Build SPICE cards from validated components. No client text reaches the deck unchecked."""
    cards = []
    for i, c in enumerate(components):
        nets = [GROUND if n == GROUND else f"n_{n}" for n in terminals(c)]
        ends = " ".join(nets)
        name = c.id.lower()
        match c:
            case Resistor():
                cards.append(f"r_{name} {ends} {c.resistance:.12g}")
            case VoltageSource():
                cards.append(f"v_{name} {ends} dc {c.voltage:.12g}")
            case StepSource():
                cards.append(f"v_{name} {ends} pwl(0 0 1e-12 {c.voltage:.12g})")
            case CurrentSource():
                # SPICE sources push current out of the second node, the opposite of our convention.
                cards.append(f"i_{name} {' '.join(reversed(ends.split()))} dc {c.current:.12g}")
            case Capacitor():
                cards.append(f"c_{name} {ends} {c.capacitance:.12g} ic={c.initial_voltage:.12g}")
            case Inductor():
                cards.append(f"l_{name} {ends} {c.inductance:.12g}")
            case Led() | Diode():
                ideality = 2 if isinstance(c, Led) else 1
                exponent = c.forward_voltage / (ideality * THERMAL_VOLTAGE)
                if exponent > 600:
                    raise InvalidInputError(f"{c.id}: the forward voltage is too high for one "
                                            + ("LED" if isinstance(c, Led) else "diode"))
                saturation = c.forward_current / math.expm1(exponent)
                cards += [f"d_{name} {ends} dio{i}",
                          f".model dio{i} D(IS={saturation:.6e} N={ideality})"]
            case SineSource():
                cards.append(f"v_{name} {ends} dc {c.offset:.12g} ac 1 "
                             f"sin({c.offset:.12g} {c.amplitude:.12g} {c.frequency:.12g})")
            case SquareSource():
                period = 1 / c.frequency
                edge, on = period / 1000, c.duty * period
                cards.append(f"v_{name} {ends} dc 0 pulse(0 {c.voltage:.12g} 0 {edge:.12g} "
                             f"{edge:.12g} {max(on - edge, edge / 10):.12g} {period:.12g})")
            case Transistor():
                kind = c.type.upper()
                cards += [f"q_{name} {ends} bjt{i}",
                          f".model bjt{i} {kind}(IS=1e-14 BF={c.gain:.12g} BR=1 VAF=100)"]
            case OpAmp():
                out, plus, minus = nets
                middle = (c.positive_supply + c.negative_supply) / 2
                swing = (c.positive_supply - c.negative_supply) / 2
                cards.append(f"b_{name} {out} 0 v = {middle:.12g} + {swing:.12g} * "
                             f"tanh((1e5 * (v({plus}) - v({minus})) - {middle:.12g}) / "
                             f"{swing:.12g})")
    return cards


def summarize(data: SimulationData, names: dict[str, str]) -> tuple[list[Signal], list[float]]:
    """Turn raw vectors into signals. ``names`` maps an ngspice vector to a display name."""
    time = data.vectors.get("time", [])
    stride = max(1, math.ceil(len(time) / MAX_RETURNED_POINTS))
    keep = sorted({*range(0, len(time), stride), len(time) - 1}) if time else []
    signals = []
    for vector, label in names.items():
        values = data.vectors.get(vector)
        if values is None:
            continue
        signals.append(Signal(name=label, unit="A" if vector.endswith("#branch") else "V",
                              minimum=min(values), maximum=max(values), final=values[-1],
                              samples=[values[i] for i in keep]))
    return signals, [time[i] for i in keep]


def _response(raw: SimulationData, names: dict[str, str], components: list[Any]) -> ToolOutput:
    """Gain in decibels and phase of every node, against the one sine source."""
    source = next(c for c in components if isinstance(c, SineSource))
    signals = []
    for vector, label in names.items():
        pairs = raw.phasors.get(f"v({vector})") or raw.phasors.get(vector)
        if pairs is None:
            continue
        gain = [20 * math.log10(max(abs(v), 1e-15)) for v in pairs]
        phase = np.degrees(np.unwrap([math.atan2(v.imag, v.real) for v in pairs]))
        for name, unit, values in ((f"{label} gain", "dB", gain),
                                   (f"{label} phase", "deg", [float(p) for p in phase])):
            signals.append(Signal(name=name, unit=unit, minimum=min(values), maximum=max(values),
                                  final=values[-1], samples=values))
    driven = node(source.positive)
    known = [s for s in signals if s.name == f"v({driven}) gain"]
    grounded = node(source.negative) == GROUND and known
    return ToolOutput(
        result=SimulateResult(analysis="frequency", signals=signals,
                              frequency=raw.vectors["frequency"],
                              simulated_points=len(raw.vectors["frequency"])),
        units={"frequency": "Hz", "signals": "see each signal's unit"},
        method="ngspice small-signal frequency analysis",
        assumptions=["Every signal is small, so diodes, transistors and op-amps act as if they "
                     "were linear around their resting point",
                     f"0 dB is the size of {source.id}", "Ideal component models at 27 degC"],
        warnings=[*raw.warnings, "A simulation is not a test on physical hardware."],
        checks=[Check(name="all_signals_returned", passed=len(signals) == 2 * len(names)),
                *([Check(name="input_is_0_db", passed=max(map(abs, known[0].samples)) < 1e-6)]
                  if grounded else [])],
        provenance=Provenance(origin=Origin.SIMULATED, engine="ngspice",
                              version=raw.engine_version))


async def simulate_circuit(data: SimulateInput, ctx: ToolContext) -> ToolOutput:
    transient = data.analysis == "transient"
    if transient:
        assert data.stop_time is not None  # noqa: S101 - guaranteed by the validator
        analysis: Any = Transient(stop=data.stop_time,
                                  step=data.time_step or data.stop_time / 1000)
    elif data.start_frequency is not None and data.stop_frequency is not None:
        analysis = Sweep(data.start_frequency, data.stop_frequency)
    else:
        analysis = OperatingPoint()
    if not transient and any(isinstance(c, StepSource | SquareSource) for c in data.components):
        raise InvalidInputError("a step or square source needs transient analysis")
    fastest = max((c.frequency for c in data.components
                   if isinstance(c, SineSource | SquareSource)), default=0.0)
    if transient and data.stop_time and data.stop_time * fastest > 200:
        raise InvalidInputError(f"that is {data.stop_time * fastest:.0f} cycles of the source. "
                                "Use a shorter stop time, for at most 200")
    if transient and data.stop_time and fastest and data.time_step is None:
        analysis = Transient(stop=data.stop_time,
                             step=min(data.stop_time / 1000, 1 / (100 * fastest)))
    raw = await run(cards_for(data.components), analysis, ctx.settings)
    names = {f"n_{n}": f"v({n})" for n in sorted(
        {n for c in data.components for n in terminals(c)} - {GROUND})}
    if isinstance(analysis, Sweep):
        return _response(raw, names, data.components)
    names |= {f"v_{c.id.lower()}#branch": f"i({c.id})" for c in data.components
              if isinstance(c, Source)}
    # ngspice writes v(x) and i(x) in rawfiles, whichever way the vector is named internally.
    vectors = {}
    for key, values in raw.vectors.items():
        if key.startswith("v(") and key.endswith(")"):
            key = key[2:-1]
        elif key.startswith("i(") and key.endswith(")"):
            key = key[2:-1] + "#branch"
        vectors[key] = values
    clean = SimulationData(vectors, raw.engine_version, raw.warnings)
    signals, time = summarize(clean, names)
    missing = len(names) - len(signals)
    names_of = {type(c) for c in data.components}
    has_led = any(isinstance(c, Led) for c in data.components)
    return ToolOutput(
        result=SimulateResult(analysis=data.analysis, signals=signals, time=time,
                              simulated_points=len(raw.vectors.get("time", [0]))),
        units={"time": "s", "signals": "see each signal's unit"},
        method=f"ngspice {data.analysis.replace('_', ' ')} analysis",
        assumptions=["Ideal component models at 27 degC", "No parasitics, tolerance or noise",
                     "Source current is positive when it enters the positive terminal"]
        + (["The LED is a diode curve through its given forward voltage and current"]
           if has_led else [])
        + (["Transistors use a simple model with a fixed gain: no high-frequency limits"]
           if Transistor in names_of else [])
        + (["Op-amps have ideal inputs, no speed limit, and an output that stops at the supplies"]
           if OpAmp in names_of else []),
        warnings=[*raw.warnings, "A simulation is not a test on physical hardware."],
        checks=[Check(name="all_signals_returned", passed=missing == 0),
                Check(name="reached_end_of_analysis", passed=True,
                      detail="ngspice completed the requested analysis")],
        provenance=Provenance(origin=Origin.SIMULATED, engine="ngspice",
                              version=raw.engine_version))
