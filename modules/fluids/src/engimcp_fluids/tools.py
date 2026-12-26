"""Pipe flow, heat transfer, gas dynamics and reactors."""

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
    ToolSpec,
    agree,
    step,
)
from pydantic import BaseModel, ConfigDict, Field, model_validator
from scipy.optimize import brentq

G = 9.80665
CALCULATED = Provenance(origin=Origin.CALCULATED, engine="engimcp-fluids", version="0.3.0")
Celsius = Annotated[float, SI("degC", "20 degC")]
Coefficient = Annotated[float, SI("watt / metre**2 / delta_degC", "25", gt=0)]


class PipeInput(ToolInput):
    flow_rate: Annotated[float, SI("metre**3 / second", "10 L/s", gt=0)]
    diameter: Annotated[float, SI("metre", "100 mm", gt=0)] = Field(description="Inside")
    length: Annotated[float, SI("metre", "200 m", gt=0)]
    roughness: Annotated[float, SI("metre", "0.045 mm", ge=0)] = 4.5e-5
    density: Annotated[float, SI("kilogram / metre**3", "998 kg/m^3", gt=0)] = 998.2
    viscosity: Annotated[float, SI("pascal * second", "1 mPa*s", gt=0)] = 1.002e-3
    fittings_loss: float = Field(default=0, ge=0, le=1000, description="Sum of the K values")
    rise: Annotated[float, SI("metre", "12 m")] = Field(default=0, description="Outlet height "
                                                        "above the inlet")
    pump_efficiency: float = Field(default=0.7, gt=0, le=1)


class PipeResult(BaseModel):
    pressure_drop: float
    friction_head: float
    total_head: float
    pump_power: float
    velocity: float
    reynolds_number: float
    friction_factor: float
    regime: str


def _colebrook(reynolds: float, rough: float) -> float:
    def gap(y: float) -> float:  # y = 1 / sqrt(f)
        return y + 2 * math.log10(rough / 3.7 + 2.51 * y / reynolds)
    return float(brentq(gap, 0.5, 40, xtol=1e-13)) ** -2


def calculate_pipe_flow(data: PipeInput, ctx: ToolContext) -> ToolOutput:
    d = data.diameter
    if data.roughness > 0.05 * d:
        raise InvalidInputError("the roughness must not be above 5 percent of the diameter")
    speed = data.flow_rate / (math.pi * d**2 / 4)
    reynolds = data.density * speed * d / data.viscosity
    if reynolds > 1e9:
        raise InvalidInputError("the Reynolds number is above 1e9: check the values")
    warnings = []
    if reynolds < 2300:
        friction, regime = 64 / reynolds, "laminar"
        check = agree("hagen_poiseuille", friction * data.length / d * data.density * speed**2 / 2,
                      128 * data.viscosity * data.length * data.flow_rate / (math.pi * d**4))
    else:
        rough = data.roughness / d
        friction = _colebrook(reynolds, rough)
        regime = "transitional" if reynolds < 4000 else "turbulent"
        haaland = (-1.8 * math.log10((rough / 3.7) ** 1.11 + 6.9 / reynolds)) ** -2
        check = Check(name="within_5_percent_of_haaland",
                      passed=abs(friction / haaland - 1) < 0.05)
        if regime == "transitional":
            warnings.append("Between a Reynolds number of 2300 and 4000 the flow is unpredictable. "
                            "The turbulent value is used, which is the cautious choice.")
    velocity_head = speed**2 / (2 * G)
    lost = (friction * data.length / d + data.fittings_loss) * velocity_head
    total = lost + data.rise
    if speed > 3:
        warnings.append("The velocity is above 3 m/s. Look at noise, erosion and water hammer.")
    if total < 0:
        warnings.append("Gravity drives this flow, so it needs no pump.")
    return ToolOutput(
        result=PipeResult(
            pressure_drop=total * data.density * G, friction_head=lost, total_head=total,
            pump_power=max(0.0, data.density * G * data.flow_rate * total / data.pump_efficiency),
            velocity=speed, reynolds_number=reynolds, friction_factor=friction, regime=regime),
        units={"pressure_drop": "Pa", "friction_head": "m", "total_head": "m", "pump_power": "W",
               "velocity": "m/s"},
        method="Darcy-Weisbach with "
               + ("f = 64 / Re" if reynolds < 2300 else "the Colebrook friction factor"),
        assumptions=["A full round pipe with steady flow of a liquid, or a gas with a small "
                     "pressure change", "The defaults are water at 20 degC in a steel pipe",
                     "The pressure drop includes the rise"],
        warnings=warnings, checks=[check],
        working=[
            step("Speed", "Q / (π × D^2 / 4)", speed, "m/s", Q=data.flow_rate, D=d),
            step("Reynolds number", "ρ × V × D / μ", reynolds, "", ρ=data.density, V=speed, D=d,
                 μ=data.viscosity, meaning=f"The flow is {regime}."),
            *([step("Friction factor", "64 / Re", friction, "", Re=reynolds)]
              if reynolds < 2300 else
              [step("Friction factor", "(-2 × log10(e / (3.7 × D) + 2.51 / (Re × sqrt(f))))^(-2)",
                    friction, "", e=data.roughness, D=d, Re=reynolds, f=friction,
                    meaning="Colebrook: f is on both sides, so it is found by trying values.")]),
            step("Friction head", "(f × L / D + K) × V^2 / (2 × 9.80665)", lost, "m", f=friction,
                 L=data.length, D=d, K=data.fittings_loss, V=speed),
            step("Total head", "h + z", total, "m", h=lost, z=data.rise),
            step("Pressure drop", "ρ × 9.80665 × H", total * data.density * G, "Pa",
                 ρ=data.density, H=total)],
        provenance=CALCULATED)


class Layer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(default="", max_length=60)
    thickness: Annotated[float, SI("metre", "100 mm", gt=0)]
    conductivity: Annotated[float, SI("watt / metre / delta_degC", "0.04", gt=0)] = Field(
        description="In W/(m K)")


class WallInput(ToolInput):
    inside_temperature: Celsius
    outside_temperature: Celsius
    area: Annotated[float, SI("metre**2", "20 m^2", gt=0)] = 1
    layers: list[Layer] = Field(min_length=1, max_length=20, description="From inside to outside")
    inside_coefficient: Coefficient = 8
    outside_coefficient: Coefficient = 25


class WallResult(BaseModel):
    heat_flow: float
    u_value: float
    total_resistance: float
    surface_temperatures: list[float]


def calculate_wall_heat_loss(data: WallInput, ctx: ToolContext) -> ToolOutput:
    parts = [1 / data.inside_coefficient, *(n.thickness / n.conductivity for n in data.layers),
             1 / data.outside_coefficient]
    resistance = sum(parts)
    flux = (data.inside_temperature - data.outside_temperature) / resistance
    temperatures, now = [], data.inside_temperature
    for part in parts[:-1]:
        now -= flux * part
        temperatures.append(now)
    names = {f"R{i}": r for i, r in enumerate(parts, 1)}
    return ToolOutput(
        result=WallResult(heat_flow=flux * data.area, u_value=1 / resistance,
                          total_resistance=resistance, surface_temperatures=temperatures),
        units={"heat_flow": "W", "u_value": "W/(m^2*K)", "total_resistance": "m^2*K/W",
               "surface_temperatures": "degC"},
        method="Resistances in series: 1/U = 1/hi + sum(L/k) + 1/ho",
        assumptions=["Steady one-dimensional heat flow through a flat wall",
                     "The default film coefficients suit an inside wall and a windy outside wall"],
        warnings=["Studs, corners and gaps raise the real heat loss."],
        checks=[agree("outer_film_carries_the_same_heat", data.outside_coefficient
                      * (temperatures[-1] - data.outside_temperature), flux, scale=max(abs(flux),
                      1e-9 * abs(data.inside_temperature)))],
        working=[
            *(step(f"Resistance of layer {i}{f', {n.name}' if n.name else ''}", "L / k",
                   n.thickness / n.conductivity, "m^2*K/W", L=n.thickness, k=n.conductivity)
              for i, n in enumerate(data.layers, 1)),
            step("Total resistance", " + ".join(names), resistance, "m^2*K/W",
                 meaning="The first and last are the thin films of air on each side.", **names),
            step("Heat flow", "A × (Ti - To) / R", flux * data.area, "W", A=data.area,
                 Ti=data.inside_temperature, To=data.outside_temperature, R=resistance)],
        provenance=CALCULATED)


class ExchangerInput(ToolInput):
    hot_inlet: Celsius
    hot_outlet: Celsius
    cold_inlet: Celsius
    cold_outlet: Celsius
    heat_duty: Annotated[float, SI("watt", "50 kW", gt=0)]
    overall_coefficient: Annotated[float, SI("watt / metre**2 / delta_degC", "800", gt=0)] = \
        Field(description="U in W/(m^2 K)")
    arrangement: Literal["counterflow", "parallel_flow"] = "counterflow"


class ExchangerResult(BaseModel):
    area: float
    log_mean_temperature_difference: float
    effectiveness: float
    transfer_units: float


def calculate_heat_exchanger(data: ExchangerInput, ctx: ToolContext) -> ToolOutput:
    hot, cold = data.hot_inlet - data.hot_outlet, data.cold_outlet - data.cold_inlet
    if hot <= 0 or cold <= 0:
        raise InvalidInputError("the hot side must cool down and the cold side must warm up")
    counter = data.arrangement == "counterflow"
    one = data.hot_inlet - (data.cold_outlet if counter else data.cold_inlet)
    two = data.hot_outlet - (data.cold_inlet if counter else data.cold_outlet)
    if one <= 0 or two <= 0:
        raise InvalidInputError("the temperatures cross, which this arrangement cannot do")
    mean = (one + two) / 2 if abs(one / two - 1) < 1e-6 else (one - two) / math.log(one / two)
    area = data.heat_duty / (data.overall_coefficient * mean)
    # The effectiveness-NTU method is an independent route to the same answer.
    least, ratio = data.heat_duty / max(hot, cold), min(hot, cold) / max(hot, cold)
    units = data.overall_coefficient * area / least
    if counter:
        drop = math.exp(-units * (1 - ratio))
        predicted = units / (1 + units) if ratio > 1 - 1e-6 else (1 - drop) / (1 - ratio * drop)
    else:
        predicted = (1 - math.exp(-units * (1 + ratio))) / (1 + ratio)
    effect = max(hot, cold) / (data.hot_inlet - data.cold_inlet)
    return ToolOutput(
        result=ExchangerResult(area=area, log_mean_temperature_difference=mean,
                               effectiveness=effect, transfer_units=units),
        units={"area": "m^2", "log_mean_temperature_difference": "K"},
        method="Q = U A LMTD",
        assumptions=["Constant specific heats and U, with no loss to the surroundings",
                     "True counterflow or parallel flow. Shell-and-tube units need a correction "
                     "factor"],
        warnings=["Fouling lowers U over time. Use a fouled value to size the area."],
        checks=[agree("effectiveness_ntu_method", effect, predicted, tolerance=1e-5)],
        working=[
            step("Temperature difference at one end", "Th - Tc", one, "K", Th=data.hot_inlet,
                 Tc=data.cold_outlet if counter else data.cold_inlet),
            step("Temperature difference at the other end", "Th - Tc", two, "K",
                 Th=data.hot_outlet, Tc=data.cold_inlet if counter else data.cold_outlet),
            *([step("Log mean difference", "(D1 - D2) / ln(D1 / D2)", mean, "K", D1=one, D2=two)]
              if abs(one / two - 1) >= 1e-6 else []),
            step("Area", "Q / (U × D)", area, "m^2", Q=data.heat_duty,
                 U=data.overall_coefficient, D=mean)],
        provenance=CALCULATED)


class GasInput(ToolInput):
    mach_number: float = Field(gt=0, le=30)
    heat_capacity_ratio: float = Field(default=1.4, gt=1, le=1.67)


class ShockResult(BaseModel):
    downstream_mach: float
    pressure_ratio: float
    temperature_ratio: float
    density_ratio: float
    stagnation_pressure_ratio: float


class GasResult(BaseModel):
    temperature_ratio: float
    pressure_ratio: float
    density_ratio: float
    area_ratio: float
    normal_shock: ShockResult | None


def calculate_compressible_flow(data: GasInput, ctx: ToolContext) -> ToolOutput:
    m, k = data.mach_number, data.heat_capacity_ratio

    def total(mach: float) -> float:
        return 1 + (k - 1) / 2 * mach**2

    def area(mach: float) -> float:
        return (2 / (k + 1) * total(mach)) ** ((k + 1) / (2 * (k - 1))) / mach

    pressure = total(m) ** (-k / (k - 1))
    density = total(m) ** (-1 / (k - 1))
    checks = [agree("ideal_gas_law", pressure, density / total(m))]
    shock = None
    if m > 1:
        after = math.sqrt(total(m) / (k * m**2 - (k - 1) / 2))
        jump, dense = 1 + 2 * k / (k + 1) * (m**2 - 1), (k + 1) * m**2 / ((k - 1) * m**2 + 2)
        shock = ShockResult(downstream_mach=after, pressure_ratio=jump, density_ratio=dense,
                            temperature_ratio=jump / dense,
                            stagnation_pressure_ratio=jump * (total(after) / total(m))
                            ** (k / (k - 1)))
        # Mass flow is p M / sqrt(T): the ratio across the shock must be 1.
        checks += [agree("shock_keeps_mass_flow", jump * after / m / math.sqrt(jump / dense), 1),
                   agree("shock_keeps_total_temperature", jump / dense, total(m) / total(after))]
    return ToolOutput(
        result=GasResult(temperature_ratio=1 / total(m), pressure_ratio=pressure,
                         density_ratio=density, area_ratio=area(m), normal_shock=shock),
        method="Isentropic flow relations" + (", and the normal shock relations" if shock else ""),
        assumptions=["A perfect gas with constant heat capacities",
                     "Isentropic ratios are static over stagnation, and area over throat area",
                     "Shock ratios are downstream over upstream"],
        warnings=["Above about Mach 5 real air no longer behaves as a perfect gas."] if m > 5
        else [], checks=checks,
        working=[
            step("Stagnation over static temperature", "1 + (γ - 1) / 2 × M^2", total(m), "", γ=k,
                 M=m),
            step("Pressure ratio", "t^(-γ / (γ - 1))", pressure, "", t=total(m), γ=k),
            *([step("Pressure jump across the shock", "1 + 2 × γ / (γ + 1) × (M^2 - 1)",
                    shock.pressure_ratio, "", γ=k, M=m),
               step("Mach number after the shock",
                    "sqrt((1 + (γ - 1) / 2 × M^2) / (γ × M^2 - (γ - 1) / 2))",
                    shock.downstream_mach, "", γ=k, M=m, meaning="Always below 1.")]
              if shock else [])],
        provenance=CALCULATED)


class ReactorInput(ToolInput):
    reactor: Literal["batch", "stirred_tank", "plug_flow"]
    order: Literal[1, 2] = 1
    rate_constant: float = Field(gt=0, description="In 1/s for first order, or m^3/(mol s) for "
                                                   "second order")
    inlet_concentration: Annotated[float, SI("mole / metre**3", "1000 mol/m^3", gt=0)]
    conversion: float | None = Field(default=None, gt=0, lt=1, description="Between 0 and 1")
    residence_time: Annotated[float, SI("second", "10 min", gt=0)] | None = None
    flow_rate: Annotated[float, SI("metre**3 / second", "2 L/s", gt=0)] | None = None

    @model_validator(mode="after")
    def one_unknown(self) -> ReactorInput:
        if (self.conversion is None) == (self.residence_time is None):
            raise ValueError("give either conversion or residence_time")
        return self


class ReactorResult(BaseModel):
    conversion: float
    residence_time: float
    outlet_concentration: float
    volume: float | None


def calculate_reactor(data: ReactorInput, ctx: ToolContext) -> ToolOutput:
    mixed, start = data.reactor == "stirred_tank", data.inlet_concentration
    k = data.rate_constant * (start if data.order == 2 else 1)  # now 1/s for both orders

    def needed(x: float) -> float:
        if mixed:
            return x / (k * (1 - x) ** data.order)
        return -math.log1p(-x) / k if data.order == 1 else x / (k * (1 - x))

    if data.conversion is not None:
        x, time = data.conversion, needed(data.conversion)
    else:
        assert data.residence_time is not None  # noqa: S101 - guaranteed by the validator
        time = data.residence_time
        n = k * time
        if data.order == 1:
            x = n / (1 + n) if mixed else -math.expm1(-n)
        else:
            x = 1 - 2 / (1 + math.sqrt(1 + 4 * n)) if mixed else n / (1 + n)
        if x >= 1 - 1e-12:
            raise InvalidInputError("the reaction is complete long before this time")
    out = start * (1 - x)
    if mixed:
        rate = data.rate_constant * out**data.order
        check = agree("moles_in_less_out_equals_reaction", (start - out) / time, rate)
    else:
        check = agree("design_equation", needed(x), time)
    back = {("stirred_tank", 1): "X / (k × (1 - X))",
            ("stirred_tank", 2): "X / (k × C0 × (1 - X)^2)",
            ("other", 1): "-ln(1 - X) / k", ("other", 2): "X / (k × C0 × (1 - X))"}
    ahead = {("stirred_tank", 1): "k × t / (1 + k × t)",
             ("stirred_tank", 2): "1 - 2 / (1 + sqrt(1 + 4 × k × C0 × t))",
             ("other", 1): "1 - exp(-k × t)", ("other", 2): "k × C0 × t / (1 + k × C0 × t)"}
    kind = ("stirred_tank" if mixed else "other", data.order)
    rate_values = {"k": data.rate_constant} | ({"C0": start} if data.order == 2 else {})
    working = [step("Time needed for the conversion", back[kind], time, "s", meaning="",
                    X=x, **rate_values)
               if data.conversion is not None else
               step("Conversion after this time", ahead[kind], x, "", meaning="", t=time,
                    **rate_values),
               step("What is left at the outlet", "C0 × (1 - X)", out, "mol/m^3", C0=start, X=x)]
    if data.flow_rate:
        working.append(step("Volume", "Q × t", data.flow_rate * time, "m^3", Q=data.flow_rate,
                            t=time))
    return ToolOutput(
        result=ReactorResult(conversion=x, residence_time=time, outlet_concentration=out,
                             volume=data.flow_rate * time if data.flow_rate else None),
        units={"residence_time": "s", "outlet_concentration": "mol/m^3", "volume": "m^3"},
        method="Mole balance on an ideal reactor",
        assumptions=["Constant temperature and density, and one irreversible reaction",
                     "Perfect mixing in a tank, and no mixing along a plug-flow reactor"],
        warnings=["Heat release is not included. An exothermic reaction can run away: have a "
                  "process safety review."],
        checks=[check],
        working=working,
        provenance=CALCULATED)


TOOLS = (
    ToolSpec("calculate_pipe_flow", "Pipe flow and pumping",
             "Pressure drop, friction, head and pump power for flow in a pipe.",
             PipeInput, PipeResult, calculate_pipe_flow),
    ToolSpec("calculate_wall_heat_loss", "Heat loss through a wall",
             "U-value, heat flow and surface temperatures of a wall made of layers.",
             WallInput, WallResult, calculate_wall_heat_loss),
    ToolSpec("calculate_heat_exchanger", "Heat exchanger size",
             "Area, mean temperature difference and effectiveness of a heat exchanger.",
             ExchangerInput, ExchangerResult, calculate_heat_exchanger),
    ToolSpec("calculate_compressible_flow", "Compressible gas flow",
             "Isentropic ratios for a nozzle or wind tunnel, and the change across a normal shock.",
             GasInput, GasResult, calculate_compressible_flow),
    ToolSpec("calculate_reactor", "Chemical reactor",
             "Conversion, residence time and volume of a batch, stirred-tank or plug-flow reactor.",
             ReactorInput, ReactorResult, calculate_reactor),
)
