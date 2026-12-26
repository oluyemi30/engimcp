"""Closed-form mechanical engineering calculations."""

from __future__ import annotations

import math
from typing import Annotated, Literal

import numpy as np
from engimcp_sdk import (
    SI,
    Check,
    InvalidInputError,
    Origin,
    Provenance,
    Series,
    ToolContext,
    ToolInput,
    ToolOutput,
    ToolSpec,
    agree,
    step,
)
from pydantic import BaseModel, Field, model_validator

CALCULATED = Provenance(origin=Origin.CALCULATED, engine="engimcp-mechanical", version="0.3.0")
Stress = Annotated[float, SI("pascal", "120 MPa")]
Strength = Annotated[float, SI("pascal", "350 MPa", gt=0)]
Size = Annotated[float, SI("metre", "40 mm", gt=0)]
Torque = Annotated[float, SI("newton * metre", "300 N*m", ge=0)]
Force = Annotated[float, SI("newton", "500 N", gt=0)]


class StressInput(ToolInput):
    normal_x: Stress
    normal_y: Stress = 0
    normal_z: Stress = 0
    shear_xy: Stress = 0
    shear_yz: Stress = 0
    shear_zx: Stress = 0
    yield_strength: Strength | None = None


class StressResult(BaseModel):
    von_mises_stress: float
    principal_1: float
    principal_2: float
    principal_3: float
    maximum_shear: float
    safety_factor_von_mises: float | None
    safety_factor_tresca: float | None


def calculate_stress_state(data: StressInput, ctx: ToolContext) -> ToolOutput:
    x, y, z = data.normal_x, data.normal_y, data.normal_z
    xy, yz, zx = data.shear_xy, data.shear_yz, data.shear_zx
    low, mid, high = (float(v) for v in np.linalg.eigvalsh([[x, xy, zx], [xy, y, yz], [zx, yz, z]]))
    mises = math.sqrt(((high - mid) ** 2 + (mid - low) ** 2 + (high - low) ** 2) / 2)
    shear, fy = (high - low) / 2, data.yield_strength
    size = max(abs(v) for v in (x, y, z, xy, yz, zx))
    working = []
    if yz == zx == z == 0:  # plane stress, which Mohr's circle covers
        centre, radius = (x + y) / 2, math.hypot((x - y) / 2, xy)
        working = [
            step("Centre of Mohr's circle", "(σx + σy) / 2", centre, "Pa", σx=x, σy=y),
            step("Radius of Mohr's circle", "sqrt(((σx - σy) / 2)^2 + τ^2)", radius, "Pa", σx=x,
                 σy=y, τ=xy),
            step("Largest stress in the plane", "C + R", centre + radius, "Pa", C=centre, R=radius),
            step("Smallest stress in the plane", "C - R", centre - radius, "Pa", C=centre,
                 R=radius)]
    working.append(step(
        "Von Mises stress", "sqrt(((σ1 - σ2)^2 + (σ2 - σ3)^2 + (σ1 - σ3)^2) / 2)", mises, "Pa",
        σ1=high, σ2=mid, σ3=low, meaning="One number to compare with the yield strength."))
    if fy and mises > 1e-9 * size:
        working.append(step("Safety factor", "Sy / σv", fy / mises, "", Sy=fy, σv=mises))
    return ToolOutput(
        result=StressResult(
            von_mises_stress=mises, principal_1=high, principal_2=mid, principal_3=low,
            maximum_shear=shear,
            safety_factor_von_mises=fy / mises if fy and mises > 1e-9 * size else None,
            safety_factor_tresca=fy / (2 * shear) if fy and shear > 1e-9 * size else None),
        units=dict.fromkeys(("von_mises_stress", "principal_1", "principal_2", "principal_3",
                             "maximum_shear"), "Pa"),
        method="Eigenvalues of the stress tensor",
        assumptions=["The safety factors are for yielding of a ductile, isotropic material"],
        warnings=["Fatigue and stress concentrations are not included."],
        checks=[agree("sum_of_principal_stresses", high + mid + low, x + y + z, scale=size),
                agree("von_mises_from_components", mises, math.sqrt(
                    ((x - y) ** 2 + (y - z) ** 2 + (z - x) ** 2) / 2
                    + 3 * (xy**2 + yz**2 + zx**2)), scale=size)],
        working=working,
        provenance=CALCULATED)


class ShaftInput(ToolInput):
    torque: Torque
    bending_moment: Torque = 0
    yield_strength: Strength
    diameter: Size | None = Field(default=None, description="Leave out to size a solid shaft")
    inner_diameter: Annotated[float, SI("metre", "20 mm", ge=0)] = 0
    safety_factor: float = Field(default=2, ge=1, le=20, description="Used to size the shaft")
    shear_modulus: Annotated[float, SI("pascal", "79 GPa", gt=0)] = 79e9
    bending_stress_concentration: float = Field(default=1, ge=1, le=6)
    torsion_stress_concentration: float = Field(default=1, ge=1, le=6)


class ShaftResult(BaseModel):
    diameter: float
    von_mises_stress: float
    bending_stress: float
    shear_stress: float
    safety_factor: float
    twist_per_metre: float


def calculate_shaft(data: ShaftInput, ctx: ToolContext) -> ToolOutput:
    bend = data.bending_moment * data.bending_stress_concentration
    turn = data.torque * data.torsion_stress_concentration
    if bend == 0 and turn == 0:
        raise InvalidInputError("the shaft has no load")
    sized = data.diameter is None
    if sized and data.inner_diameter:
        raise InvalidInputError("sizing works for a solid shaft: give the diameter of a hollow one")
    load = math.sqrt(4 * bend**2 + 3 * turn**2)
    d = data.diameter or (16 * data.safety_factor * load / (math.pi * data.yield_strength)) ** (1/3)
    if data.inner_diameter >= d:
        raise InvalidInputError("the inner diameter must be below the outer diameter")
    polar = math.pi * (d**4 - data.inner_diameter**4) / 32
    sigma, tau = bend * d / polar, turn * d / (2 * polar)
    mises = math.sqrt(sigma**2 + 3 * tau**2)
    return ToolOutput(
        result=ShaftResult(diameter=d, von_mises_stress=mises, bending_stress=sigma,
                           shear_stress=tau, safety_factor=data.yield_strength / mises,
                           twist_per_metre=math.degrees(data.torque / (data.shear_modulus*polar))),
        units={"diameter": "m", "von_mises_stress": "Pa", "bending_stress": "Pa",
               "shear_stress": "Pa", "twist_per_metre": "deg/m"},
        method="Bending and torsion combined with the von Mises criterion"
               + (". d = (16 n sqrt(4 M^2 + 3 T^2) / (pi Sy))^(1/3)" if sized else ""),
        assumptions=["Steady load on a round, ductile shaft"],
        warnings=["A rotating shaft in bending sees a reversing stress: check fatigue as well.",
                  "Keyways, shoulders and critical speed are not included unless you give stress "
                  "concentration factors."],
        checks=[agree("stress_from_the_combined_load", mises,
                      load * d / (2 * polar))],
        working=[
            *([step("Diameter that gives the safety factor",
                    "(16 × n × sqrt(4 × M^2 + 3 × T^2) / (π × Sy))^(1/3)", d, "m",
                    n=data.safety_factor, M=bend, T=turn, Sy=data.yield_strength)]
              if sized else []),
            step("Polar second moment", "π × (D^4 - d^4) / 32", polar, "m^4", D=d,
                 d=data.inner_diameter),
            step("Bending stress at the surface", "M × D / J", sigma, "Pa", M=bend, D=d, J=polar),
            step("Shear stress at the surface", "T × D / (2 × J)", tau, "Pa", T=turn, D=d, J=polar),
            step("Combined stress", "sqrt(σ^2 + 3 × τ^2)", mises, "Pa", σ=sigma, τ=tau),
            step("Safety factor", "Sy / σv", data.yield_strength / mises, "",
                 Sy=data.yield_strength, σv=mises,
                 meaning="How many times the load could grow before the shaft yields.")],
        provenance=CALCULATED)


class FatigueInput(ToolInput):
    maximum_stress: Stress
    minimum_stress: Stress
    endurance_limit: Strength = Field(description="Of the finished part, with surface, size and "
                                                  "reliability factors applied")
    ultimate_strength: Strength
    yield_strength: Strength


class FatigueResult(BaseModel):
    safety_factor_goodman: float
    safety_factor_soderberg: float
    safety_factor_yield: float
    stress_amplitude: float
    mean_stress: float
    infinite_life_expected: bool


def calculate_fatigue(data: FatigueInput, ctx: ToolContext) -> ToolOutput:
    if data.maximum_stress <= data.minimum_stress:
        raise InvalidInputError("maximum_stress must be above minimum_stress")
    if data.yield_strength > data.ultimate_strength:
        raise InvalidInputError("the yield strength cannot be above the ultimate strength")
    if data.endurance_limit > data.ultimate_strength:
        raise InvalidInputError("the endurance limit cannot be above the ultimate strength")
    swing = (data.maximum_stress - data.minimum_stress) / 2
    mean = (data.maximum_stress + data.minimum_stress) / 2
    pull = max(mean, 0.0)  # a compressive mean is not counted as a benefit
    goodman = 1 / (swing / data.endurance_limit + pull / data.ultimate_strength)
    soderberg = 1 / (swing / data.endurance_limit + pull / data.yield_strength)
    first = data.yield_strength / max(abs(data.maximum_stress), abs(data.minimum_stress))
    return ToolOutput(
        result=FatigueResult(safety_factor_goodman=goodman, safety_factor_soderberg=soderberg,
                             safety_factor_yield=first, stress_amplitude=swing, mean_stress=mean,
                             infinite_life_expected=goodman > 1 and first > 1),
        units={"stress_amplitude": "Pa", "mean_stress": "Pa"},
        method="Goodman: 1/n = Sa/Se + Sm/Su. Soderberg uses Sy in place of Su",
        assumptions=["Constant-amplitude uniaxial stress, with notch effects already included",
                     "A compressive mean stress gives no benefit"],
        warnings=["Fatigue data scatters widely. Test the part when a failure could hurt someone.",
                  "Aluminium has no true endurance limit."],
        checks=[Check(name="soderberg_is_not_above_goodman", passed=soderberg <= goodman),
                agree("amplitude_and_mean", mean + swing, data.maximum_stress,
                      scale=abs(mean) + swing)],
        working=[
            step("Amplitude", "(σmax - σmin) / 2", swing, "Pa", σmax=data.maximum_stress,
                 σmin=data.minimum_stress, meaning="The swing is what drives a fatigue crack."),
            step("Mean stress", "(σmax + σmin) / 2", mean, "Pa", σmax=data.maximum_stress,
                 σmin=data.minimum_stress),
            step("Goodman safety factor", "1 / (σa / Se + σm / Su)", goodman, "", σa=swing,
                 Se=data.endurance_limit, σm=pull, Su=data.ultimate_strength),
            step("Safety factor against yielding", "Sy / σ", first, "", Sy=data.yield_strength,
                 σ=max(abs(data.maximum_stress), abs(data.minimum_stress)))],
        provenance=CALCULATED)


class SpringInput(ToolInput):
    wire_diameter: Annotated[float, SI("metre", "3 mm", gt=0)]
    mean_coil_diameter: Annotated[float, SI("metre", "25 mm", gt=0)]
    active_coils: float = Field(ge=1, le=500)
    force: Force
    shear_modulus: Annotated[float, SI("pascal", "79 GPa", gt=0)] = 79e9


class SpringResult(BaseModel):
    spring_rate: float
    deflection: float
    shear_stress: float
    spring_index: float
    solid_length: float
    stored_energy: float


def calculate_helical_spring(data: SpringInput, ctx: ToolContext) -> ToolOutput:
    d, big = data.wire_diameter, data.mean_coil_diameter
    index = big / d
    if index <= 1.5:
        raise InvalidInputError("the coil is too small for this wire")
    rate = data.shear_modulus * d**4 / (8 * big**3 * data.active_coils)
    wahl = (4 * index - 1) / (4 * index - 4) + 0.615 / index
    stress = wahl * 8 * data.force * big / (math.pi * d**3)
    move = data.force / rate
    warnings = ["Compare the shear stress with the allowable value for your wire and life."]
    if not 4 <= index <= 12:
        warnings.append("The spring index is outside 4 to 12, which is hard to manufacture.")
    wire = math.pi * big * data.active_coils
    return ToolOutput(
        result=SpringResult(spring_rate=rate, deflection=move, shear_stress=stress,
                            spring_index=index, solid_length=(data.active_coils + 2) * d,
                            stored_energy=data.force * move / 2),
        units={"spring_rate": "N/m", "deflection": "m", "shear_stress": "Pa", "solid_length": "m",
               "stored_energy": "J"},
        method="k = G d^4 / (8 D^3 N), with the Wahl factor on shear stress",
        assumptions=["Round wire, and squared and ground ends that add two coils"],
        warnings=warnings,
        checks=[agree("deflection_from_wire_twist", move, data.force * big / 2 * wire * big / 2
                      / (data.shear_modulus * math.pi * d**4 / 32))],
        working=[
            step("Spring rate", "G × d^4 / (8 × D^3 × N)", rate, "N/m", G=data.shear_modulus, d=d,
                 D=big, N=data.active_coils,
                 meaning="Double the wire and the spring is 16 times stiffer."),
            step("Deflection", "F / k", move, "m", F=data.force, k=rate),
            step("Spring index", "D / d", index, "", D=big, d=d),
            step("Wahl factor", "(4 × C - 1) / (4 × C - 4) + 0.615 / C", wahl, "", C=index,
                 meaning="The inside of the coil is stressed more than the outside."),
            step("Shear stress", "Kw × 8 × F × D / (π × d^3)", stress, "Pa", Kw=wahl, F=data.force,
                 D=big, d=d)],
        provenance=CALCULATED)


class GearInput(ToolInput):
    gear_module: Annotated[float, SI("metre", "2 mm", gt=0)]
    pinion_teeth: int = Field(ge=6, le=400)
    gear_teeth: int = Field(ge=6, le=1000)
    pinion_speed: Annotated[float, SI("rpm", "1450 rpm", gt=0)]
    power: Annotated[float, SI("watt", "4 kW", gt=0)]
    pressure_angle: float = Field(default=20, ge=14.5, le=30, description="In degrees")
    efficiency: float = Field(default=0.98, gt=0, le=1)


class GearResult(BaseModel):
    ratio: float
    output_speed: float
    input_torque: float
    output_torque: float
    pinion_pitch_diameter: float
    gear_pitch_diameter: float
    centre_distance: float
    tangential_force: float
    radial_force: float
    pitch_line_velocity: float
    contact_ratio: float


def calculate_gear_pair(data: GearInput, ctx: ToolContext) -> ToolOutput:
    m, z1, z2 = data.gear_module, data.pinion_teeth, data.gear_teeth
    angle, turning = math.radians(data.pressure_angle), data.pinion_speed * 2 * math.pi / 60
    d1, d2, ratio = m * z1, m * z2, z2 / z1
    torque = data.power / turning
    push, centre = 2 * torque / d1, (d1 + d2) / 2
    reach = sum(math.sqrt((d / 2 + m) ** 2 - (d / 2 * math.cos(angle)) ** 2) for d in (d1, d2))
    contact = (reach - centre * math.sin(angle)) / (math.pi * m * math.cos(angle))
    out = torque * ratio * data.efficiency
    fewest = 2 / math.sin(angle) ** 2
    warnings = ["Tooth bending and surface strength are not checked. Use AGMA 2001 or ISO 6336."]
    if min(z1, z2) < fewest:
        warnings.append(f"Below {math.ceil(fewest)} teeth a standard tooth is undercut. Use a "
                        "profile shift or more teeth.")
    if contact < 1.2:
        warnings.append("The contact ratio is below 1.2, so the drive will be rough.")
    return ToolOutput(
        result=GearResult(ratio=ratio, output_speed=data.pinion_speed / ratio, input_torque=torque,
                          output_torque=out, pinion_pitch_diameter=d1, gear_pitch_diameter=d2,
                          centre_distance=centre, tangential_force=push,
                          radial_force=push * math.tan(angle), pitch_line_velocity=turning*d1/2,
                          contact_ratio=contact),
        units={"output_speed": "rpm", "input_torque": "N*m", "output_torque": "N*m",
               "pinion_pitch_diameter": "m", "gear_pitch_diameter": "m", "centre_distance": "m",
               "tangential_force": "N", "radial_force": "N", "pitch_line_velocity": "m/s"},
        method="Standard spur gear geometry, with tangential force = 2 T / d",
        assumptions=["External spur gears with standard full-depth involute teeth"],
        warnings=warnings,
        checks=[agree("power_from_force_and_velocity", push * turning * d1 / 2, data.power),
                agree("output_power", out * turning / ratio, data.power * data.efficiency)],
        working=[
            step("Ratio", "z2 / z1", ratio, "", z1=z1, z2=z2),
            step("Output speed", "n / i", data.pinion_speed / ratio, "rpm", n=data.pinion_speed,
                 i=ratio),
            step("Pinion torque", "P / (2 × π × n / 60)", torque, "N*m", P=data.power,
                 n=data.pinion_speed),
            step("Output torque", "T × i × η", out, "N*m", T=torque, i=ratio, η=data.efficiency,
                 meaning="Slower, but stronger."),
            step("Pitch diameter of the pinion", "m × z", d1, "m", m=m, z=z1),
            step("Force between the teeth", "2 × T / d", push, "N", T=torque, d=d1)],
        provenance=CALCULATED)


PITCH = {3: 0.5, 4: 0.7, 5: 0.8, 6: 1.0, 8: 1.25, 10: 1.5, 12: 1.75, 14: 2.0, 16: 2.0, 18: 2.5,
         20: 2.5, 22: 2.5, 24: 3.0, 27: 3.0, 30: 3.5, 33: 3.5, 36: 4.0}
PROOF = {"4.6": 225e6, "5.8": 380e6, "8.8": 600e6, "10.9": 830e6, "12.9": 970e6}


class BoltInput(ToolInput):
    size: Literal["M3", "M4", "M5", "M6", "M8", "M10", "M12", "M14", "M16", "M18", "M20", "M22",
                  "M24", "M27", "M30", "M33", "M36"]
    property_class: Literal["4.6", "5.8", "8.8", "10.9", "12.9"] = "8.8"
    preload_fraction: float = Field(default=0.75, gt=0, le=0.9, description="Of the proof load")
    nut_factor: float = Field(default=0.2, ge=0.08, le=0.4, description="0.2 dry, about 0.15 "
                                                                        "lubricated")
    tension_per_bolt: Annotated[float, SI("newton", "5 kN", ge=0)] = 0


class BoltResult(BaseModel):
    tightening_torque: float
    preload: float
    proof_load: float
    tensile_stress_area: float
    separation_safety_factor: float | None


def calculate_bolt(data: BoltInput, ctx: ToolContext) -> ToolOutput:
    d = int(data.size[1:])
    area = math.pi / 4 * (d - 0.9382 * PITCH[d]) ** 2 * 1e-6
    strength = 580e6 if data.property_class == "8.8" and d <= 16 else PROOF[data.property_class]
    proof = area * strength
    preload = proof * data.preload_fraction
    warnings = ["Preload from a torque wrench varies by about 25 to 35 percent. Use a better "
                "method for critical joints."]
    if data.tension_per_bolt > preload:
        warnings.append("The external load is above the preload, so the joint opens.")
    return ToolOutput(
        result=BoltResult(tightening_torque=data.nut_factor * preload * d / 1000, preload=preload,
                          proof_load=proof, tensile_stress_area=area,
                          separation_safety_factor=preload / data.tension_per_bolt
                          if data.tension_per_bolt else None),
        units={"tightening_torque": "N*m", "preload": "N", "proof_load": "N",
               "tensile_stress_area": "m^2"},
        method="T = K F d, with the ISO 898-1 proof strength and tensile stress area",
        assumptions=["Coarse metric thread", "The separation factor assumes the members carry "
                     "the whole external load, which is conservative"],
        warnings=warnings,
        checks=[agree("bolt_stress_from_preload", preload / area,
                      strength * data.preload_fraction)],
        working=[
            step("Tensile stress area", "π / 4 × ((d - 0.9382 × p) / 1000)^2", area, "m^2", d=d,
                 p=PITCH[d], meaning="d and the pitch p are in millimetres."),
            step("Proof load", "A × Sp", proof, "N", A=area, Sp=strength),
            step("Preload", "f × Fp", preload, "N", f=data.preload_fraction, Fp=proof),
            step("Tightening torque", "K × F × d", data.nut_factor * preload * d / 1000, "N*m",
                 K=data.nut_factor, F=preload, d=d / 1000,
                 meaning="Most of the torque only fights friction.")],
        provenance=CALCULATED)


class VesselInput(ToolInput):
    inner_diameter: Annotated[float, SI("metre", "500 mm", gt=0)]
    wall_thickness: Annotated[float, SI("metre", "8 mm", gt=0)]
    pressure: Annotated[float, SI("pascal", "20 bar", gt=0)] = Field(description="Inside, above "
                                                                     "the outside pressure")
    yield_strength: Strength


class VesselResult(BaseModel):
    safety_factor: float
    von_mises_stress: float
    hoop_stress: float
    axial_stress: float
    radial_stress: float
    thin_wall_hoop_stress: float


def calculate_pressure_vessel(data: VesselInput, ctx: ToolContext) -> ToolOutput:
    ri, p = data.inner_diameter / 2, data.pressure
    ro = ri + data.wall_thickness
    gap = ro**2 - ri**2
    hoop, axial, radial = p * (ro**2 + ri**2) / gap, p * ri**2 / gap, -p
    mises = math.sqrt(((hoop - axial)**2 + (axial - radial)**2 + (radial - hoop)**2) / 2)
    return ToolOutput(
        result=VesselResult(safety_factor=data.yield_strength / mises, von_mises_stress=mises,
                            hoop_stress=hoop, axial_stress=axial, radial_stress=radial,
                            thin_wall_hoop_stress=p * ri / data.wall_thickness),
        units=dict.fromkeys(("von_mises_stress", "hoop_stress", "axial_stress", "radial_stress",
                             "thin_wall_hoop_stress"), "Pa"),
        method="Lame equations at the inner surface of a closed cylinder",
        assumptions=["A long, closed cylinder away from its ends, nozzles and welds"],
        warnings=["Pressure vessels are regulated because they can kill. Design and inspect them "
                  "to a code such as ASME VIII or EN 13445, with a qualified engineer.",
                  "Weld efficiency, corrosion allowance and end caps are not included."],
        checks=[agree("force_balance_along_the_axis", axial * math.pi * gap, p * math.pi * ri**2),
                agree("hoop_and_radial_sum", hoop + radial, 2 * axial, scale=hoop)],
        working=[
            step("Hoop stress inside", "p × (ro^2 + ri^2) / (ro^2 - ri^2)", hoop, "Pa", p=p, ro=ro,
                 ri=ri, meaning="It tries to split the cylinder along its length."),
            step("Axial stress", "p × ri^2 / (ro^2 - ri^2)", axial, "Pa", p=p, ro=ro, ri=ri),
            step("Von Mises stress", "sqrt(((σh - σa)^2 + (σa - σr)^2 + (σr - σh)^2) / 2)", mises,
                 "Pa", σh=hoop, σa=axial, σr=radial,
                 meaning="The radial stress σr is minus the pressure."),
            step("Safety factor", "Sy / σv", data.yield_strength / mises, "",
                 Sy=data.yield_strength, σv=mises)],
        provenance=CALCULATED)


class VibrationInput(ToolInput):
    mass: Annotated[float, SI("kilogram", "10 kg", gt=0)]
    stiffness: Annotated[float, SI("newton / metre", "4000 N/m", gt=0)]
    damping: Annotated[float, SI("newton * second / metre", "40 N*s/m", ge=0)] = 0
    initial_displacement: Annotated[float, SI("metre", "10 mm")] = 0.01
    force_amplitude: Annotated[float, SI("newton", "50 N", gt=0)] | None = None
    force_frequency: Annotated[float, SI("hertz", "3 Hz", gt=0)] | None = None

    @model_validator(mode="after")
    def both_or_neither(self) -> VibrationInput:
        if (self.force_amplitude is None) != (self.force_frequency is None):
            raise ValueError("give both force_amplitude and force_frequency, or neither")
        return self


class VibrationResult(BaseModel):
    natural_frequency: float
    damping_ratio: float
    damped_frequency: float | None
    steady_amplitude: float | None
    amplification: float | None
    time: list[float]
    signals: list[Series]


def analyze_vibration(data: VibrationInput, ctx: ToolContext) -> ToolOutput:
    wn = math.sqrt(data.stiffness / data.mass)
    zeta = data.damping / (2 * math.sqrt(data.stiffness * data.mass))
    decay, x0 = zeta * wn, data.initial_displacement
    t = np.linspace(0, 6 * 2 * math.pi / wn, 400)
    if abs(zeta - 1) < 1e-6:
        x = np.exp(-wn * t) * x0 * (1 + wn * t)
    elif zeta < 1:
        wd = wn * math.sqrt(1 - zeta**2)
        x = np.exp(-decay * t) * x0 * (np.cos(wd * t) + decay / wd * np.sin(wd * t))
    else:
        root = wn * math.sqrt(zeta**2 - 1)
        slow, fast = -data.stiffness / data.mass / (decay + root), -(decay + root)
        x = x0 * (slow * np.exp(fast * t) - fast * np.exp(slow * t)) / (slow - fast)
    steady = gain = None
    warnings = ["A real machine has several natural frequencies. This model has one."]
    checks = [agree("static_deflection_gives_the_same_frequency", wn,
                    math.sqrt(9.80665 / (data.mass * 9.80665 / data.stiffness)))]
    if data.force_amplitude and data.force_frequency:
        w = 2 * math.pi * data.force_frequency
        stiff, drag = data.stiffness - data.mass * w * w, data.damping * w
        if math.hypot(stiff, drag) < 1e-9 * data.stiffness:
            raise InvalidInputError("an undamped system driven at its natural frequency grows "
                                    "without limit: add damping or change the frequency")
        steady = data.force_amplitude / math.hypot(stiff, drag)
        gain = steady * data.stiffness / data.force_amplitude
        if 0.8 < w / wn < 1.25:
            warnings.append("The force is close to the natural frequency, so expect resonance.")
        ratio = w / wn
        checks.append(agree("amplification_from_the_frequency_ratio", gain,
                            1 / math.hypot(1 - ratio**2, 2 * zeta * ratio)))
    working = [
        step("Natural frequency", "sqrt(k / m) / (2 × π)", wn / (2 * math.pi), "Hz",
             k=data.stiffness, m=data.mass, meaning="How often it swings when left alone."),
        step("Damping ratio", "c / (2 × sqrt(k × m))", zeta, "", c=data.damping, k=data.stiffness,
             m=data.mass, meaning="Below 1 it swings. At 1 or more it only creeps back.")]
    if steady is not None and data.force_amplitude and data.force_frequency:
        working.append(step(
            "Size of the forced swing", "F / sqrt((k - m × w^2)^2 + (c × w)^2)", steady, "m",
            F=data.force_amplitude, k=data.stiffness, m=data.mass, c=data.damping,
            w=2 * math.pi * data.force_frequency, meaning="w is 2 × π × the force frequency."))
    return ToolOutput(
        result=VibrationResult(
            natural_frequency=wn / (2 * math.pi), damping_ratio=zeta,
            damped_frequency=wn * math.sqrt(1 - zeta**2) / (2 * math.pi) if zeta < 1 else None,
            steady_amplitude=steady, amplification=gain, time=t.tolist(),
            signals=[Series(name="Free vibration", unit="m", samples=x.tolist())]),
        units={"natural_frequency": "Hz", "damped_frequency": "Hz", "steady_amplitude": "m",
               "time": "s"},
        method="One mass, spring and damper: m x'' + c x' + k x = F cos(w t)",
        assumptions=["One direction of motion, a linear spring and viscous damping",
                     "The plot shows free vibration after release from the initial displacement"],
        warnings=warnings, checks=checks,
        working=working,
        provenance=CALCULATED)


TOOLS = (
    ToolSpec("calculate_stress_state", "Stress state and yielding",
             "Principal stresses, von Mises stress and safety factors from stress components.",
             StressInput, StressResult, calculate_stress_state),
    ToolSpec("calculate_shaft", "Shaft in bending and torsion",
             "Size a shaft, or find its stress, safety factor and twist.",
             ShaftInput, ShaftResult, calculate_shaft),
    ToolSpec("calculate_fatigue", "Fatigue safety factor",
             "Goodman, Soderberg and yield safety factors for a repeating stress.",
             FatigueInput, FatigueResult, calculate_fatigue),
    ToolSpec("calculate_helical_spring", "Helical spring",
             "Rate, deflection and shear stress of a compression or extension spring.",
             SpringInput, SpringResult, calculate_helical_spring),
    ToolSpec("calculate_gear_pair", "Spur gear pair",
             "Ratio, geometry, torque, tooth forces and contact ratio of two spur gears.",
             GearInput, GearResult, calculate_gear_pair),
    ToolSpec("calculate_bolt", "Bolt preload and torque",
             "Tightening torque, preload and proof load of a metric bolt.",
             BoltInput, BoltResult, calculate_bolt),
    ToolSpec("calculate_pressure_vessel", "Pressure vessel wall",
             "Stresses and safety factor in a cylinder under internal pressure.",
             VesselInput, VesselResult, calculate_pressure_vessel),
    ToolSpec("analyze_vibration", "Vibration",
             "Natural frequency, damping, resonance and response of a mass on a spring.",
             VibrationInput, VibrationResult, analyze_vibration),
)
