"""First sizing of small electrical power systems."""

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

CALCULATED = Provenance(origin=Origin.CALCULATED, engine="engimcp-electrical", version="0.3.0")
Volts = Annotated[float, SI("volt", "230 V", gt=0)]
Watts = Annotated[float, SI("watt", "60 W", gt=0)]
Price = Annotated[float, Field(ge=0, le=1e12)]
Phases = Literal["single_phase", "three_phase"]
REGULATIONS = ("Have a licensed electrician check the design against your wiring regulations "
               "before it is installed.")


class Load(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(default="", max_length=60)
    power: Watts = Field(description="Of one")
    quantity: int = Field(default=1, ge=1, le=10_000)
    hours: float = Field(gt=0, le=24, description="Used each day")


class Prices(BaseModel):
    """What the person was quoted. Nothing is assumed."""

    model_config = ConfigDict(extra="forbid")

    panel: Price = 0
    battery: Price = 0
    inverter: Price = 0
    controller: Price = 0
    other: Price = Field(default=0, description="Cables, mounting and work")


class SolarInput(ToolInput):
    loads: list[Load] = Field(min_length=1, max_length=60)
    sun_hours: float = Field(gt=0, le=10, description="Peak sun hours a day in the worst month, "
                             "from a solar map of the site")
    days_without_sun: float = Field(default=1, gt=0, le=14)
    system_voltage: Literal[12, 24, 48] = 24
    panel_power: Watts = 400
    battery_capacity: float = Field(default=200, gt=0, le=10_000, description="Of one battery, "
                                    "in ampere hours")
    battery_voltage: Literal[2, 6, 12, 24, 48] = 12
    battery_use: float = Field(default=0.5, gt=0, le=1, description="Share of the battery used "
                               "each time: about 0.5 for lead-acid and 0.8 for lithium")
    inverter_efficiency: float = Field(default=0.9, gt=0, le=1)
    system_efficiency: float = Field(default=0.75, gt=0, le=1, description="Of the panels, for "
                                     "heat, dust, cables and charging")
    prices: Prices | None = None
    currency: str = Field(default="NGN", pattern="^[A-Z]{3}$")


class SolarResult(BaseModel):
    panels: int
    batteries: int
    inverter_power: float
    controller_current: float
    daily_energy: float
    panel_power_needed: float
    battery_capacity_needed: float
    batteries_in_series: int
    battery_strings: int
    total_price: float | None


def _whole(value: float) -> int:
    """Round up, but not because of the last digit of the arithmetic."""
    return max(1, math.ceil(value - 1e-9 * abs(value)))


def calculate_solar_system(data: SolarInput, ctx: ToolContext) -> ToolOutput:
    if data.system_voltage % data.battery_voltage or data.battery_voltage > data.system_voltage:
        raise InvalidInputError("the batteries in series must add up to the system voltage")
    used = [n.power * n.quantity * n.hours for n in data.loads]
    energy, together = math.fsum(used), math.fsum(n.power * n.quantity for n in data.loads)
    drawn = energy / data.inverter_efficiency
    array = drawn / (data.sun_hours * data.system_efficiency)
    panels = _whole(array / data.panel_power)
    amp_hours = drawn * data.days_without_sun / (data.battery_use * data.system_voltage)
    series = data.system_voltage // data.battery_voltage
    strings = _whole(amp_hours / data.battery_capacity)
    inverter, current = 1.25 * together, 1.25 * panels * data.panel_power / data.system_voltage
    price = data.prices
    total = (panels * price.panel + series * strings * price.battery + price.inverter
             + price.controller + price.other) if price else None
    names = {f"E{i}": e for i, e in enumerate(used, 1)}
    working = [step(f"Energy of {n.name or f'load {i}'}", "P × n × h", e, "Wh", P=n.power,
                    n=n.quantity, h=n.hours)
               for i, (n, e) in enumerate(zip(data.loads, used, strict=True), 1)]
    working = [
        *(working if len(used) <= 12 else []),
        *([step("Energy each day", " + ".join(names), energy, "Wh", meaning="", **names)]
          if 1 < len(used) <= 12 else []),
        step("Drawn from the battery", "E / η", drawn, "Wh", E=energy,
             η=data.inverter_efficiency, meaning="The inverter wastes some."),
        step("Panels needed", "E / (H × η)", array, "W", E=drawn, H=data.sun_hours,
             η=data.system_efficiency, meaning=f"{panels} panels of {data.panel_power:g} W."),
        step("Battery needed", "E × D / (U × V)", amp_hours, "Ah", E=drawn,
             D=data.days_without_sun, U=data.battery_use, V=data.system_voltage,
             meaning=f"{strings} {'string' if strings == 1 else 'strings'} of {series}, so "
                     f"{series * strings} batteries."),
        step("Inverter", "1.25 × P", inverter, "W", P=together,
             meaning="Everything on at once, with a quarter to spare."),
        step("Charge controller", "1.25 × n × W / V", current, "A", n=panels, W=data.panel_power,
             V=data.system_voltage)]
    if price and total is not None:
        working.append(step(
            "Price", "n × Pp + b × Pb + Pi + Pc + Po", total, data.currency, n=panels,
            Pp=price.panel, b=series * strings, Pb=price.battery, Pi=price.inverter,
            Pc=price.controller, Po=price.other, meaning="With the prices you gave."))
    warnings = [REGULATIONS, "Motors, fridges and pumps draw several times their power when they "
                "start. Check the surge rating of the inverter."]
    if strings > 4:
        warnings.append("More than 4 battery strings in parallel share the load badly. Use a "
                        "higher system voltage or larger batteries.")
    if current > 100:
        warnings.append("The charging current is above 100 A. Use a higher system voltage, or "
                        "several controllers.")
    return ToolOutput(
        result=SolarResult(
            panels=panels, batteries=series * strings, inverter_power=inverter,
            controller_current=current, daily_energy=energy, panel_power_needed=array,
            battery_capacity_needed=amp_hours, batteries_in_series=series,
            battery_strings=strings, total_price=total),
        units={"inverter_power": "W", "controller_current": "A", "daily_energy": "Wh",
               "panel_power_needed": "W", "battery_capacity_needed": "Ah",
               "total_price": data.currency},
        method="Energy balance over one day in the worst month",
        assumptions=["Every load runs on the battery through the inverter, which is cautious",
                     "The power factor of the loads is 1",
                     "The panels suit the voltage range of the controller"],
        warnings=warnings,
        checks=[Check(name="panels_refill_a_day_of_use", passed=panels * data.panel_power
                      * data.sun_hours * data.system_efficiency >= drawn * (1 - 1e-9)),
                Check(name="battery_lasts_the_days_without_sun", passed=strings
                      * data.battery_capacity * data.system_voltage * data.battery_use
                      >= drawn * data.days_without_sun * (1 - 1e-9))],
        working=working, provenance=CALCULATED)


# Resistivity at 20 degC in ohm mm^2 / m (IEC 60228 conductors), and its rise for each degree.
METALS = {"copper": (0.017241, 0.00393), "aluminium": (0.028264, 0.00403)}
SIZES = (1.0, 1.5, 2.5, 4.0, 6.0, 10.0, 16.0, 25.0, 35.0, 50.0, 70.0, 95.0, 120.0)


class CableInput(ToolInput):
    current: Annotated[float, SI("ampere", "32 A", gt=0)]
    length: Annotated[float, SI("metre", "40 m", gt=0)] = Field(description="One way")
    voltage: Volts = 230
    system: Literal["single_phase", "three_phase", "dc"] = "single_phase"
    maximum_drop_percent: float = Field(default=3, gt=0, le=20)
    conductor: Literal["copper", "aluminium"] = "copper"
    conductor_temperature: float = Field(default=70, ge=0, le=90, description="In °C, at full "
                                                                              "load")
    size: float | None = Field(default=None, gt=0, le=1000,
                               description="In mm², to check a cable. Left out, a size is chosen")


class CableResult(BaseModel):
    size: float
    voltage_drop: float
    drop_percent: float
    voltage_at_load: float
    power_lost: float
    smallest_size: float


def calculate_cable(data: CableInput, ctx: ToolContext) -> ToolOutput:
    cold, rise = METALS[data.conductor]
    rho = cold * (1 + rise * (data.conductor_temperature - 20))
    three = data.system == "three_phase"
    ways = math.sqrt(3) if three else 2.0
    allowed = data.voltage * data.maximum_drop_percent / 100
    least = ways * data.current * data.length * rho / allowed
    size = data.size or next((s for s in SIZES if s >= least * (1 - 1e-9)), None)
    if size is None:
        raise InvalidInputError(f"the drop needs {least:.0f} mm², above the 120 mm² that this "
                                "method suits. Use a higher voltage or more cables in parallel")
    drop = ways * data.current * data.length * rho / size
    if drop >= data.voltage:
        raise InvalidInputError("the cable is far too thin: it would lose all the voltage")
    lost = (3 if three else 2) * data.current**2 * rho * data.length / size
    percent = 100 * drop / data.voltage
    warnings = ["This checks voltage drop only. The cable must also carry the current without "
                "overheating: check the current rating for your cable type, grouping, temperature "
                "and way of laying it.", REGULATIONS]
    if percent > data.maximum_drop_percent * (1 + 1e-9):
        warnings.append(f"The drop of {percent:.1f}% is above your limit of "
                        f"{data.maximum_drop_percent:g}%.")
    if size > 120:
        warnings.append("Above 120 mm² the reactance matters, and it is not included.")
    formula = "sqrt(3) × I × L × ρ / A" if three else "2 × I × L × ρ / A"
    return ToolOutput(
        result=CableResult(size=size, voltage_drop=drop, drop_percent=percent,
                           voltage_at_load=data.voltage - drop, power_lost=lost,
                           smallest_size=least),
        units={"size": "mm^2", "voltage_drop": "V", "drop_percent": "%", "voltage_at_load": "V",
               "power_lost": "W", "smallest_size": "mm^2"},
        method="Resistance of the conductors at their working temperature",
        assumptions=["The reactance of the cable is ignored, which suits sizes up to 120 mm²",
                     "A balanced load" if three else "The current flows out and back"],
        warnings=warnings,
        checks=[agree("lost_power_from_the_drop", lost,
                      (math.sqrt(3) if three else 1) * drop * data.current)],
        working=[
            step("Resistivity when warm", "ρ20 × (1 + α × (t - 20))", rho, "ohm*mm^2/m", ρ20=cold,
                 α=rise, t=data.conductor_temperature),
            step("Drop that you allow", "V × p / 100", allowed, "V", V=data.voltage,
                 p=data.maximum_drop_percent),
            step("Smallest area", formula.replace("/ A", "/ Vd"), least, "mm^2", I=data.current,
                 L=data.length, ρ=rho, Vd=allowed),
            step("Drop with this cable", formula, drop, "V", I=data.current, L=data.length, ρ=rho,
                 A=size)],
        provenance=CALCULATED)


class AcPowerInput(ToolInput):
    voltage: Volts = Field(description="Between lines for three phases")
    current: Annotated[float, SI("ampere", "20 A", gt=0)] | None = None
    power: Watts | None = Field(default=None, description="Real power")
    power_factor: float = Field(default=0.8, gt=0, le=1, description="Lagging")
    system: Phases = "single_phase"
    target_power_factor: float | None = Field(default=None, gt=0, le=1)
    frequency: Annotated[float, SI("hertz", "50 Hz", gt=0)] = 50

    @model_validator(mode="after")
    def one_of_them(self) -> AcPowerInput:
        if (self.current is None) == (self.power is None):
            raise ValueError("give either current or power, and the other is calculated")
        return self


class AcPowerResult(BaseModel):
    real_power: float
    current: float
    apparent_power: float
    reactive_power: float
    correction_power: float | None
    correction_capacitance: float | None
    corrected_current: float | None


def calculate_ac_power(data: AcPowerInput, ctx: ToolContext) -> ToolOutput:
    three = data.system == "three_phase"
    k, pf, v = math.sqrt(3) if three else 1.0, data.power_factor, data.voltage
    lead = "sqrt(3) × " if three else ""
    if data.current is not None:
        current, real = data.current, k * v * data.current * pf
        first = step("Real power", f"{lead}V × I × pf", real, "W", V=v, I=current, pf=pf)
    else:
        assert data.power is not None  # noqa: S101 - guaranteed by the validator
        real = data.power
        current = real / (k * v * pf)
        first = step("Current", f"P / ({lead}V × pf)", current, "A", P=real, V=v, pf=pf)
    apparent = real / pf
    reactive = math.sqrt(max(0.0, apparent**2 - real**2))
    working = [first, step("Apparent power", "P / pf", apparent, "VA", P=real, pf=pf,
                           meaning="What the cables and the transformer have to carry."),
               step("Reactive power", "sqrt(S^2 - P^2)", reactive, "var", S=apparent, P=real,
                    meaning="It moves back and forth and does no work.")]
    correction = farads = after = None
    if data.target_power_factor is not None:
        aim = data.target_power_factor
        if aim <= pf:
            raise InvalidInputError("the target power factor must be above the present one")
        correction = real * (math.tan(math.acos(pf)) - math.tan(math.acos(aim)))
        farads = correction / ((3 if three else 1) * 2 * math.pi * data.frequency * v**2)
        after = real / (k * v * aim)
        working += [
            step("Capacitors for the better power factor",
                 "P × (sqrt(1 / p1^2 - 1) - sqrt(1 / p2^2 - 1))", correction, "var", P=real, p1=pf,
                 p2=aim),
            step("Capacitance of each" if three else "Capacitance",
                 f"Q / ({'3 × ' if three else ''}2 × π × f × V^2)", farads, "F", Q=correction,
                 f=data.frequency, V=v),
            step("Current afterwards", f"P / ({lead}V × p2)", after, "A", P=real, V=v, p2=aim)]
    return ToolOutput(
        result=AcPowerResult(real_power=real, current=current, apparent_power=apparent,
                             reactive_power=reactive, correction_power=correction,
                             correction_capacitance=farads, corrected_current=after),
        units={"real_power": "W", "current": "A", "apparent_power": "VA", "reactive_power": "var",
               "correction_power": "var", "correction_capacitance": "F", "corrected_current": "A"},
        method="Power triangle: S^2 = P^2 + Q^2",
        assumptions=["Steady sine waves", *(["A balanced load, with capacitors in delta"]
                                            if three else [])],
        warnings=["Harmonics from drives and electronics raise the current, and can damage "
                  "capacitors."] if data.target_power_factor else [],
        checks=[agree("apparent_power_from_the_current", apparent, k * v * current)],
        working=working, provenance=CALCULATED)


class TransformerInput(ToolInput):
    rating: Annotated[float, SI("volt_ampere", "100 kVA", gt=0)]
    primary_voltage: Annotated[float, SI("volt", "11 kV", gt=0)]
    secondary_voltage: Annotated[float, SI("volt", "415 V", gt=0)]
    system: Phases = "three_phase"
    load_share: float = Field(default=1, gt=0, le=1.5, description="Load divided by the rating")
    power_factor: float = Field(default=0.8, gt=0, le=1)
    iron_loss: Watts | None = Field(default=None, description="No-load loss from the nameplate or "
                                                              "test sheet")
    copper_loss: Watts | None = Field(default=None, description="Load loss at the full rating")
    impedance_percent: float | None = Field(default=None, gt=0, le=30)

    @model_validator(mode="after")
    def both_losses(self) -> TransformerInput:
        if (self.iron_loss is None) != (self.copper_loss is None):
            raise ValueError("give both iron_loss and copper_loss, or neither")
        return self


class TransformerResult(BaseModel):
    primary_current: float
    secondary_current: float
    voltage_ratio: float
    efficiency_percent: float | None
    best_load_share: float | None
    short_circuit_current: float | None


def calculate_transformer(data: TransformerInput, ctx: ToolContext) -> ToolOutput:
    three = data.system == "three_phase"
    k, lead = (math.sqrt(3), "sqrt(3) × ") if three else (1.0, "")
    one, two = (data.rating / (k * v) for v in (data.primary_voltage, data.secondary_voltage))
    ratio = data.primary_voltage / data.secondary_voltage
    working = [step("Primary current", f"S / ({lead}V1)", one, "A", S=data.rating,
                    V1=data.primary_voltage),
               step("Secondary current", f"S / ({lead}V2)", two, "A", S=data.rating,
                    V2=data.secondary_voltage)]
    checks = [agree("currents_follow_the_voltage_ratio", two / one, ratio)]
    efficiency = best = fault = None
    if data.iron_loss and data.copper_loss:
        share, out = data.load_share, data.load_share * data.rating * data.power_factor
        lost = data.iron_loss + share**2 * data.copper_loss
        efficiency, best = 100 * out / (out + lost), math.sqrt(data.iron_loss / data.copper_loss)
        working += [
            step("Losses at this load", "Pi + x^2 × Pc", lost, "W", Pi=data.iron_loss, x=share,
                 Pc=data.copper_loss),
            step("Efficiency", "100 × P / (P + L)", efficiency, "%", P=out, L=lost),
            step("Load with the best efficiency", "sqrt(Pi / Pc)", best, "", Pi=data.iron_loss,
                 Pc=data.copper_loss, meaning="Where the two losses are equal.")]
        checks.append(Check(name="efficiency_is_below_100_percent", passed=0 < efficiency < 100))
    if data.impedance_percent:
        fault = two * 100 / data.impedance_percent
        working.append(step("Short circuit at the secondary", "I2 × 100 / Z", fault, "A", I2=two,
                            Z=data.impedance_percent))
    return ToolOutput(
        result=TransformerResult(primary_current=one, secondary_current=two, voltage_ratio=ratio,
                                 efficiency_percent=efficiency, best_load_share=best,
                                 short_circuit_current=fault),
        units={"primary_current": "A", "secondary_current": "A", "efficiency_percent": "%",
               "short_circuit_current": "A"},
        method="Rated apparent power, with the losses of the no-load and short-circuit tests",
        assumptions=["Currents are for the full rating", "Voltages are between lines"
                     if three else "Voltages are across the windings",
                     *(["The network behind the transformer is infinitely strong, so the real "
                        "short circuit is a little smaller"] if fault else [])],
        warnings=[REGULATIONS]
        + (["The load is above the rating."] if data.load_share > 1 else []),
        checks=checks, working=working, provenance=CALCULATED)


TOOLS = (
    ToolSpec("calculate_solar_system", "Solar and battery system",
             "Panels, batteries, inverter and charge controller for a list of loads, and the cost "
             "with your prices.", SolarInput, SolarResult, calculate_solar_system),
    ToolSpec("calculate_cable", "Cable size and voltage drop",
             "Choose or check a cable by its voltage drop, for DC, one phase or three phases.",
             CableInput, CableResult, calculate_cable,
             limitations=("It does not check the current rating of the cable.",)),
    ToolSpec("calculate_ac_power", "AC power and power factor",
             "Real, reactive and apparent power, current, and capacitors that correct the power "
             "factor.", AcPowerInput, AcPowerResult, calculate_ac_power),
    ToolSpec("calculate_transformer", "Transformer",
             "Currents, ratio, efficiency and short-circuit current of a transformer.",
             TransformerInput, TransformerResult, calculate_transformer),
)
