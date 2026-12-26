"""Closed-form electronics calculations."""

from __future__ import annotations

import math
from typing import Annotated, Literal

from engimcp_sdk import (
    SI,
    Check,
    InvalidInputError,
    Origin,
    Provenance,
    ToolContext,
    ToolInput,
    ToolOutput,
    step,
)
from pydantic import BaseModel, Field, model_validator

Volts = Annotated[float, SI("volt", "12 V")]
PositiveVolts = Annotated[float, SI("volt", "12 V", gt=0)]
Amps = Annotated[float, SI("ampere", "20 mA")]
PositiveAmps = Annotated[float, SI("ampere", "20 mA", gt=0)]
Ohms = Annotated[float, SI("ohm", "4.7 kohm", gt=0)]
Farads = Annotated[float, SI("farad", "100 nF", gt=0)]
Seconds = Annotated[float, SI("second", "5 ms", ge=0)]
Hertz = Annotated[float, SI("hertz", "1 kHz", gt=0)]

CALCULATED = Provenance(origin=Origin.CALCULATED, engine="engimcp-electronics", version="0.3.0")

E_SERIES = {
    "E6": (10, 15, 22, 33, 47, 68),
    "E12": (10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82),
    "E24": (10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68,
            75, 82, 91),
}
POWER_RATINGS_W = (0.0625, 0.1, 0.125, 0.25, 0.5, 1.0, 2.0, 3.0, 5.0, 10.0)


def close(a: float, b: float) -> bool:
    return math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-15)


def finite(*values: float) -> None:
    if not all(map(math.isfinite, values)):
        raise InvalidInputError("these values give a result that is not finite")


def next_standard_value(resistance: float, series: str) -> float:
    """Smallest value in the series that is not below ``resistance``."""
    exponent = math.floor(math.log10(resistance)) - 1
    for power in (exponent, exponent + 1):
        for base in E_SERIES[series]:
            value = float(f"{base}e{power}")
            if value >= resistance * (1 - 1e-9):
                return value
    raise InvalidInputError("no standard value was found")  # pragma: no cover


# --- Ohm's law and power -------------------------------------------------------------------------


class TwoOfThreeInput(ToolInput):
    voltage: Volts | None = None
    current: Amps | None = None
    resistance: Ohms | None = None

    @model_validator(mode="after")
    def exactly_two(self) -> TwoOfThreeInput:
        given = [v for v in (self.voltage, self.current, self.resistance) if v is not None]
        if len(given) != 2:
            raise ValueError("give exactly two of voltage, current and resistance")
        return self


class OhmsLawResult(BaseModel):
    voltage: float
    current: float
    resistance: float
    power: float


def _solve_ohm(data: TwoOfThreeInput) -> tuple[OhmsLawResult, str]:
    v, i, r = data.voltage, data.current, data.resistance
    if r is None:
        assert v is not None and i is not None  # noqa: S101 - guaranteed by the validator
        if i == 0 or v / i <= 0:
            raise InvalidInputError("voltage and current must be non-zero and have the same sign")
        r, formula = v / i, "R = V / I"
    elif i is None:
        assert v is not None  # noqa: S101
        i, formula = v / r, "I = V / R"
    else:
        v, formula = i * r, "V = I x R"
    finite(v, i, r, v * i)
    return OhmsLawResult(voltage=v, current=i, resistance=r, power=v * i), formula


_OHM_UNITS = {"voltage": "V", "current": "A", "resistance": "ohm", "power": "W"}


def calculate_ohms_law(data: TwoOfThreeInput, ctx: ToolContext) -> ToolOutput:
    out, formula = _solve_ohm(data)
    given = data.model_dump()
    ohm = (step("Resistance", "V / I", out.resistance, "ohm", V=out.voltage, I=out.current)
           if given["resistance"] is None else
           step("Current", "V / R", out.current, "A", V=out.voltage, R=out.resistance)
           if given["current"] is None else
           step("Voltage", "I × R", out.voltage, "V", I=out.current, R=out.resistance))
    return ToolOutput(
        result=out, units=_OHM_UNITS, method=f"Ohm's law: {formula}",
        assumptions=["The resistance is linear and constant", "DC, or RMS values in phase"],
        checks=[Check(name="v_equals_i_times_r",
                      passed=close(out.voltage, out.current * out.resistance))],
        working=[ohm, step("Power", "V × I", out.power, "W", V=out.voltage, I=out.current,
                       meaning="This much heat leaves the resistor.")],
        provenance=CALCULATED)


class PowerResult(BaseModel):
    power: float
    voltage: float
    current: float
    resistance: float


def calculate_electrical_power(data: TwoOfThreeInput, ctx: ToolContext) -> ToolOutput:
    out, _ = _solve_ohm(data)
    alternative = out.current**2 * out.resistance
    return ToolOutput(
        result=PowerResult(**out.model_dump()), units=_OHM_UNITS, method="P = V x I",
        assumptions=["A purely resistive load", "DC, or RMS values in phase"],
        checks=[Check(name="equals_i_squared_r", passed=close(out.power, alternative))],
        working=[step("Power", "V × I", out.power, "W", V=out.voltage, I=out.current),
                 step("The same power from the current", "I^2 × R", alternative, "W",
                      I=out.current, R=out.resistance)],
        provenance=CALCULATED)


# --- Voltage divider -----------------------------------------------------------------------------


class DividerInput(ToolInput):
    input_voltage: Volts
    r1: Ohms = Field(description="Resistor from the input to the output")
    r2: Ohms = Field(description="Resistor from the output to ground")
    load_resistance: Ohms | None = Field(default=None, description="Load from output to ground")


class DividerResult(BaseModel):
    output_voltage: float
    unloaded_output_voltage: float
    source_current: float
    r1_power: float
    r2_power: float


def calculate_voltage_divider(data: DividerInput, ctx: ToolContext) -> ToolOutput:
    lower = data.r2
    if data.load_resistance is not None:
        lower = data.r2 * data.load_resistance / (data.r2 + data.load_resistance)
    current = data.input_voltage / (data.r1 + lower)
    out = current * lower
    unloaded = data.input_voltage * data.r2 / (data.r1 + data.r2)
    finite(current, out, unloaded)
    warnings = []
    if data.load_resistance is None:
        warnings.append("No load was given. A real load lowers the output voltage.")
    elif unloaded and abs(out - unloaded) > 0.05 * abs(unloaded):
        warnings.append(f"The load lowers the output by {100 * (1 - out / unloaded):.1f}%. "
                        "Consider lower resistances, a buffer or a regulator.")
    return ToolOutput(
        result=DividerResult(output_voltage=out, unloaded_output_voltage=unloaded,
                             source_current=current, r1_power=current**2 * data.r1,
                             r2_power=out**2 / data.r2),
        units={"output_voltage": "V", "unloaded_output_voltage": "V", "source_current": "A",
               "r1_power": "W", "r2_power": "W"},
        method="Vout = Vin x R2' / (R1 + R2'), where R2' is R2 in parallel with the load",
        assumptions=["An ideal voltage source", "Exact resistor values; tolerance is not included"],
        warnings=warnings,
        checks=[Check(name="kirchhoff_voltage_law",
                      passed=close(data.input_voltage, current * data.r1 + out))],
        working=[
            *([step("R2 and the load in parallel", "R2 × RL / (R2 + RL)", lower, "ohm", R2=data.r2,
                    RL=data.load_resistance,
                    meaning="The load gives the current a second way to ground.")]
              if data.load_resistance is not None else []),
            step("Current from the source", "Vin / (R1 + R)", current, "A", Vin=data.input_voltage,
                 R1=data.r1, R=lower),
            step("Output voltage", "I × R", out, "V", I=current, R=lower)],
        provenance=CALCULATED)


# --- LED series resistor -------------------------------------------------------------------------


class LedResistorInput(ToolInput):
    supply_voltage: PositiveVolts
    led_forward_voltage: PositiveVolts
    led_current: PositiveAmps
    leds_in_series: int = Field(default=1, ge=1, le=100)
    series: Literal["E6", "E12", "E24"] = Field(default="E24",
                                                description="Standard resistor value series")


class LedResistorResult(BaseModel):
    resistance: float = Field(description="Exact calculated resistance")
    resistor_power: float = Field(description="Dissipation at the exact resistance")
    standard_resistance: float = Field(description="Next standard value, never below the exact one")
    current_with_standard_resistance: float
    power_with_standard_resistance: float
    suggested_minimum_power_rating: float | None


def calculate_resistor_value(data: LedResistorInput, ctx: ToolContext) -> ToolOutput:
    drop = data.led_forward_voltage * data.leds_in_series
    headroom = data.supply_voltage - drop
    if headroom <= 0:
        raise InvalidInputError(
            f"the supply ({data.supply_voltage:g} V) must be above the total LED voltage "
            f"({drop:g} V)")
    resistance = headroom / data.led_current
    finite(resistance)
    standard = next_standard_value(resistance, data.series)
    actual = headroom / standard
    power = headroom * actual
    rating = next((r for r in POWER_RATINGS_W if r >= 2 * power), None)
    warnings = ["Check the LED datasheet for the forward voltage range and the maximum current.",
                "Resistor tolerance and supply variation change the real current."]
    if headroom < 0.2 * data.supply_voltage:
        warnings.append("Little voltage is left across the resistor, so the current will vary "
                        "strongly with supply and LED spread. Consider a constant-current driver.")
    if data.led_current > 0.1:
        warnings.append("At this current a constant-current driver is normally a better choice.")
    if rating is None:
        warnings.append("The resistor dissipates too much power for a common part.")
    return ToolOutput(
        result=LedResistorResult(
            resistance=resistance, resistor_power=headroom * data.led_current,
            standard_resistance=standard, current_with_standard_resistance=actual,
            power_with_standard_resistance=power, suggested_minimum_power_rating=rating),
        units={"resistance": "ohm", "resistor_power": "W", "standard_resistance": "ohm",
               "current_with_standard_resistance": "A", "power_with_standard_resistance": "W",
               "suggested_minimum_power_rating": "W"},
        method=f"R = (Vsupply - n x Vf) / I = ({data.supply_voltage:g} - {drop:g}) / "
               f"{data.led_current:g} = {resistance:.6g} ohm",
        assumptions=["The LED forward voltage is constant at this current",
                     "A steady DC supply",
                     "The suggested power rating allows a factor of two"],
        warnings=warnings,
        checks=[Check(name="kirchhoff_voltage_law",
                      passed=close(data.supply_voltage, drop + resistance * data.led_current)),
                Check(name="standard_value_does_not_exceed_target_current",
                      passed=actual <= data.led_current * (1 + 1e-9))],
        working=[
            step("Voltage left for the resistor", "Vs - n × Vf", headroom, "V",
                 Vs=data.supply_voltage, n=data.leds_in_series, Vf=data.led_forward_voltage,
                 meaning="The LEDs take their forward voltage. The resistor takes the rest."),
            step("Resistance for the wanted current", "VR / I", resistance, "ohm", VR=headroom,
                 I=data.led_current),
            step("Current with the standard value", "VR / R", actual, "A", VR=headroom, R=standard,
                 meaning="The next standard value up, so the current stays below the target."),
            step("Heat in the resistor", "VR × I", power, "W", VR=headroom, I=actual)],
        provenance=CALCULATED)


# --- Networks ------------------------------------------------------------------------------------


class ResistorNetworkInput(ToolInput):
    connection: Literal["series", "parallel"]
    resistances: Annotated[list[Ohms], Field(min_length=2, max_length=100)]


class ResistanceResult(BaseModel):
    equivalent_resistance: float


def calculate_resistor_network(data: ResistorNetworkInput, ctx: ToolContext) -> ToolOutput:
    values = data.resistances
    if data.connection == "series":
        out, method = math.fsum(values), "R = R1 + R2 + ..."
        passed = out >= max(values)
    else:
        out, method = 1 / math.fsum(1 / r for r in values), "1/R = 1/R1 + 1/R2 + ..."
        passed = out <= min(values)
    finite(out)
    names = {f"R{i}": r for i, r in enumerate(values, 1)}
    line = (step("Add the resistances", " + ".join(names), out, "ohm", meaning="", **names)
            if data.connection == "series" else
            step("Add the inverses, then invert", f"1 / ({' + '.join(f'1/{n}' for n in names)})",
                 out, "ohm", meaning="Always less than the smallest resistor.", **names))
    return ToolOutput(
        result=ResistanceResult(equivalent_resistance=out),
        units={"equivalent_resistance": "ohm"}, method=method,
        assumptions=["Exact resistor values; tolerance is not included"],
        checks=[Check(name="within_physical_bounds", passed=passed)],
        working=[line] if len(values) <= 8 else [],
        provenance=CALCULATED)


class CapacitorInput(ToolInput):
    capacitance: Farads
    voltage: Volts | None = None
    frequency: Hertz | None = None

    @model_validator(mode="after")
    def something_to_do(self) -> CapacitorInput:
        if self.voltage is None and self.frequency is None:
            raise ValueError("give a voltage (charge and energy), a frequency (reactance) or both")
        return self


class CapacitorResult(BaseModel):
    charge: float | None = None
    energy: float | None = None
    reactance: float | None = None


def calculate_capacitor(data: CapacitorInput, ctx: ToolContext) -> ToolOutput:
    out = CapacitorResult()
    methods: list[str] = []
    checks: list[Check] = []
    if data.voltage is not None:
        out.charge = data.capacitance * data.voltage
        out.energy = 0.5 * data.capacitance * data.voltage**2
        finite(out.charge, out.energy)
        methods.append("Q = C x V, E = C x V^2 / 2")
        checks.append(Check(name="energy_equals_half_qv",
                            passed=close(out.energy, out.charge * data.voltage / 2)))
    if data.frequency is not None:
        out.reactance = 1 / (2 * math.pi * data.frequency * data.capacitance)
        finite(out.reactance)
        methods.append("Xc = 1 / (2 x pi x f x C)")
    working = []
    if out.charge is not None and out.energy is not None and data.voltage is not None:
        working = [step("Charge", "C × V", out.charge, "C", C=data.capacitance, V=data.voltage),
                   step("Stored energy", "C × V^2 / 2", out.energy, "J", C=data.capacitance,
                        V=data.voltage)]
    if out.reactance is not None and data.frequency is not None:
        working.append(step("Reactance", "1 / (2 × π × f × C)", out.reactance, "ohm",
                            f=data.frequency, C=data.capacitance,
                            meaning="It falls as the frequency rises."))
    return ToolOutput(
        result=out, units={"charge": "C", "energy": "J", "reactance": "ohm"},
        method="; ".join(methods),
        assumptions=["An ideal capacitor: no ESR, leakage or voltage dependence"], checks=checks,
        warnings=["Ceramic capacitors can lose much of their capacitance under DC bias."]
        if data.voltage else [],
        working=working,
        provenance=CALCULATED)


class RcInput(ToolInput):
    resistance: Ohms
    capacitance: Farads
    supply_voltage: Volts | None = None
    time: Seconds | None = Field(default=None, description="Time since the step")
    mode: Literal["charging", "discharging"] = "charging"

    @model_validator(mode="after")
    def both_or_neither(self) -> RcInput:
        if (self.supply_voltage is None) != (self.time is None):
            raise ValueError("give supply_voltage and time together, or neither")
        return self


class RcResult(BaseModel):
    time_constant: float
    cutoff_frequency: float
    settling_time_1_percent: float
    capacitor_voltage: float | None = None


def calculate_rc_circuit(data: RcInput, ctx: ToolContext) -> ToolOutput:
    tau = data.resistance * data.capacitance
    if tau == 0:
        raise InvalidInputError("the time constant is too small to represent")
    cutoff = 1 / (2 * math.pi * tau)
    finite(tau, cutoff)
    voltage = None
    if data.supply_voltage is not None and data.time is not None:
        decay = math.exp(-data.time / tau)
        voltage = data.supply_voltage * (decay if data.mode == "discharging" else 1 - decay)
    working = [step("Time constant", "R × C", tau, "s", R=data.resistance, C=data.capacitance,
                    meaning="After this long, a charging capacitor is 63% full."),
               step("Cutoff frequency", "1 / (2 × π × τ)", cutoff, "Hz", τ=tau)]
    if voltage is not None and data.supply_voltage is not None and data.time is not None:
        working.append(step(
            "Capacitor voltage at that time",
            "V × exp(-t / τ)" if data.mode == "discharging" else "V × (1 - exp(-t / τ))",
            voltage, "V", V=data.supply_voltage, t=data.time, τ=tau))
    return ToolOutput(
        result=RcResult(time_constant=tau, cutoff_frequency=cutoff,
                        settling_time_1_percent=tau * math.log(100), capacitor_voltage=voltage),
        units={"time_constant": "s", "cutoff_frequency": "Hz", "settling_time_1_percent": "s",
               "capacitor_voltage": "V"},
        method="tau = R x C, fc = 1 / (2 x pi x tau), "
               + ("v(t) = V x exp(-t/tau)" if data.mode == "discharging"
                  else "v(t) = V x (1 - exp(-t/tau))"),
        assumptions=["Ideal components and an ideal step",
                     "The capacitor starts at the supply voltage" if data.mode == "discharging"
                     else "The capacitor starts at 0 V"],
        working=working,
        provenance=CALCULATED)
