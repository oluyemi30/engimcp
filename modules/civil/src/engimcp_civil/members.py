"""Sections, columns, reinforced concrete, foundations and open channels."""

from __future__ import annotations

import math
from typing import Annotated, Literal

from engimcp_sdk import (
    SI,
    Check,
    InvalidInputError,
    ToolContext,
    ToolInput,
    ToolOutput,
    agree,
    step,
)
from pydantic import BaseModel, Field, model_validator
from scipy.optimize import brentq

from .beams import SOLVED, Area, Inertia, Length, Pascals

G = 9.80665
Size = Annotated[float, SI("metre", "300 mm", gt=0)]


class SectionInput(ToolInput):
    shape: Literal["rectangle", "hollow_rectangle", "circle", "tube", "i_section", "t_section"]
    depth: Size = Field(description="Overall depth, or the outside diameter")
    width: Size | None = None
    web_thickness: Size | None = Field(default=None, description="Wall of a hollow shape, or web")
    flange_thickness: Size | None = None


class SectionResult(BaseModel):
    area: float
    second_moment_strong_axis: float
    second_moment_weak_axis: float
    elastic_modulus_strong_axis: float
    plastic_modulus_strong_axis: float
    radius_of_gyration_strong_axis: float
    radius_of_gyration_weak_axis: float
    centroid_from_bottom: float


def _strips(d: SectionInput) -> list[tuple[float, float, float]]:
    """The section as horizontal strips: bottom, top, solid width."""
    assert d.width is not None  # noqa: S101 - the caller checks the fields first
    if d.shape == "rectangle":
        return [(0, d.depth, d.width)]
    web = d.web_thickness or 0.0
    if d.shape == "hollow_rectangle":
        return [(0, web, d.width), (web, d.depth - web, 2 * web), (d.depth - web, d.depth, d.width)]
    flange = d.flange_thickness or 0.0
    top = (d.depth - flange, d.depth, d.width)
    if d.shape == "t_section":
        return [(0, d.depth - flange, web), top]
    return [(0, flange, d.width), (flange, d.depth - flange, web), top]


def calculate_section_properties(data: SectionInput, ctx: ToolContext) -> ToolOutput:
    walls = ("width", "web_thickness", "flange_thickness")
    needs = {"rectangle": walls[:1], "hollow_rectangle": walls[:2], "circle": (),
             "tube": walls[1:2], "i_section": walls, "t_section": walls}[data.shape]
    if missing := [n for n in needs if getattr(data, n) is None]:
        raise InvalidInputError(f"a {data.shape} needs {' and '.join(missing)}")
    h, web, flange = data.depth, data.web_thickness or 0.0, data.flange_thickness or 0.0
    if (data.shape in ("tube", "hollow_rectangle") and 2 * web >= min(h, data.width or h)) or (
            data.shape == "i_section" and 2 * flange >= h) or (
            data.shape == "t_section" and flange >= h) or (
            data.shape in ("i_section", "t_section") and web > (data.width or 0)):
        raise InvalidInputError("the thickness is too large for the section")
    if data.shape in ("circle", "tube"):
        inner = h - 2 * web if data.shape == "tube" else 0.0
        area = math.pi * (h**2 - inner**2) / 4
        strong = weak = math.pi * (h**4 - inner**4) / 64
        plastic, centre = (h**3 - inner**3) / 6, h / 2
        check = agree("polar_second_moment", strong + weak, math.pi * (h**4 - inner**4) / 32)
    else:
        strips = _strips(data)
        area = sum((t - b) * w for b, t, w in strips)
        centre = sum((t**2 - b**2) / 2 * w for b, t, w in strips) / area
        about_base = sum((t**3 - b**3) / 3 * w for b, t, w in strips)
        strong = about_base - area * centre**2
        weak = sum((t - b) * w**3 / 12 for b, t, w in strips)
        if data.shape == "hollow_rectangle":
            assert data.width is not None  # noqa: S101
            weak = (h * data.width**3 - (h - 2 * web) * (data.width - 2 * web) ** 3) / 12

        def below(y: float) -> float:
            return sum(max(0.0, min(t, y) - b) * w for b, t, w in strips)

        neutral = float(brentq(lambda y: below(y) - area / 2, 0, h, xtol=1e-14 * h))
        plastic = sum(abs((t - neutral) * abs(t - neutral) - (b - neutral) * abs(b - neutral))
                      / 2 * w for b, t, w in strips)
        check = agree("second_moment_by_parallel_axes", strong, sum(
            (t - b) ** 3 * w / 12 + (t - b) * w * ((t + b) / 2 - centre) ** 2
            for b, t, w in strips))
    return ToolOutput(
        result=SectionResult(
            area=area, second_moment_strong_axis=strong, second_moment_weak_axis=weak,
            elastic_modulus_strong_axis=strong / max(centre, h - centre),
            plastic_modulus_strong_axis=plastic,
            radius_of_gyration_strong_axis=math.sqrt(strong / area),
            radius_of_gyration_weak_axis=math.sqrt(weak / area), centroid_from_bottom=centre),
        units={"area": "m^2", "second_moment_strong_axis": "m^4", "second_moment_weak_axis": "m^4",
               "elastic_modulus_strong_axis": "m^3", "plastic_modulus_strong_axis": "m^3",
               "radius_of_gyration_strong_axis": "m", "radius_of_gyration_weak_axis": "m",
               "centroid_from_bottom": "m"},
        method="Area integrals over the shape",
        assumptions=["Sharp corners: root radii and corner radii are ignored, so a rolled section "
                     "table gives slightly larger values",
                     "The strong axis is horizontal, for bending under vertical load"],
        checks=[check, Check(name="plastic_modulus_is_not_below_elastic",
                             passed=plastic >= strong / max(centre, h - centre) * (1 - 1e-9))],
        provenance=SOLVED)


class ColumnInput(ToolInput):
    length: Length
    elastic_modulus: Pascals
    second_moment_of_area: Inertia = Field(description="About the axis it buckles around, "
                                                       "normally the weak axis")
    area: Area
    effective_length_factor: float = Field(default=1.0, ge=0.5, le=3, description="1 for pinned "
                                           "ends, 0.5 for both fixed, 2 for a free top")
    yield_strength: Pascals | None = None


class ColumnResult(BaseModel):
    elastic_buckling_load: float
    slenderness: float
    elastic_buckling_stress: float
    nominal_strength: float | None


def calculate_column_buckling(data: ColumnInput, ctx: ToolContext) -> ToolOutput:
    effective = data.length * data.effective_length_factor
    load = math.pi**2 * data.elastic_modulus * data.second_moment_of_area / effective**2
    slender = effective / math.sqrt(data.second_moment_of_area / data.area)
    stress = load / data.area
    nominal, warnings = None, ["Local buckling, torsional buckling and eccentric load are not "
                               "checked."]
    if data.yield_strength:
        fy = data.yield_strength
        limit = 4.71 * math.sqrt(data.elastic_modulus / fy)
        critical = 0.658 ** (fy / stress) * fy if slender <= limit else 0.877 * stress
        nominal = critical * data.area
        warnings.append("The nominal strength uses the AISC 360 column curve for steel, without a "
                        "resistance factor.")
        if stress > fy:
            warnings.append("The Euler stress is above yield, so the Euler load alone is unsafe. "
                            "Use the nominal strength.")
    else:
        warnings.append("Give yield_strength to allow for yielding. The Euler load is unsafe for "
                        "a stocky column.")
    if slender > 200:
        warnings.append("The slenderness is above 200, which many steel codes discourage.")
    working = [
        step("Effective length", "K × L", effective, "m", K=data.effective_length_factor,
             L=data.length, meaning="The length that bends in one half wave."),
        step("Euler buckling load", "π^2 × E × I / Le^2", load, "N", E=data.elastic_modulus,
             I=data.second_moment_of_area, Le=effective,
             meaning="A perfect elastic column bows sideways at this load."),
        step("Buckling stress", "P / A", stress, "Pa", P=load, A=data.area),
        step("Slenderness", "Le / sqrt(I / A)", slender, "", Le=effective,
             I=data.second_moment_of_area, A=data.area)]
    if nominal and data.yield_strength:
        working.append(
            step("Strength with yielding", "0.658^(Fy / Fe) × Fy × A", nominal, "N",
                 Fy=data.yield_strength, Fe=stress, A=data.area)
            if slender <= 4.71 * math.sqrt(data.elastic_modulus / data.yield_strength) else
            step("Strength of a slender column", "0.877 × Fe × A", nominal, "N", Fe=stress,
                 A=data.area))
    return ToolOutput(
        result=ColumnResult(elastic_buckling_load=load, slenderness=slender,
                            elastic_buckling_stress=stress, nominal_strength=nominal),
        units={"elastic_buckling_load": "N", "elastic_buckling_stress": "Pa",
               "nominal_strength": "N"},
        method="Euler: P = pi^2 E I / (K L)^2"
               + (", then AISC 360 equations E3-2 to E3-4" if nominal else ""),
        assumptions=["A straight, uniform column loaded through its centre"], warnings=warnings,
        checks=[agree("euler_stress_from_slenderness", stress,
                      math.pi**2 * data.elastic_modulus / slender**2)],
        working=working,
        provenance=SOLVED)


class ConcreteBeamInput(ToolInput):
    width: Size
    effective_depth: Annotated[float, SI("metre", "450 mm", gt=0)] = Field(
        description="From the compressed face to the centre of the bars")
    steel_area: Annotated[float, SI("metre**2", "1470 mm^2", gt=0)]
    concrete_strength: Annotated[float, SI("pascal", "30 MPa", gt=0)] = Field(
        description="Specified cylinder strength")
    steel_yield_strength: Annotated[float, SI("pascal", "420 MPa", gt=0)]


class ConcreteBeamResult(BaseModel):
    design_moment: float
    nominal_moment: float
    strength_reduction_factor: float
    neutral_axis_depth: float
    steel_strain: float
    minimum_steel_area: float


def calculate_concrete_beam(data: ConcreteBeamInput, ctx: ToolContext) -> ToolOutput:
    fc, fy, b, d, steel = (data.concrete_strength, data.steel_yield_strength, data.width,
                           data.effective_depth, data.steel_area)
    if not 17e6 <= fc <= 100e6 or not 200e6 <= fy <= 700e6:
        raise InvalidInputError("use a concrete strength of 17 to 100 MPa and a steel yield "
                                "strength of 200 to 700 MPa")
    modulus, crush = 200e9, 0.003
    beta = min(0.85, max(0.65, 0.85 - 0.05 * (fc - 28e6) / 7e6))
    block = 0.85 * fc * beta * b
    depth = steel * fy / block
    yields = depth < d and crush * (d - depth) / depth >= fy / modulus
    if not yields:
        q = steel * modulus * crush
        depth = (-q + math.sqrt(q * q + 4 * block * q * d)) / (2 * block)
    strain = crush * (d - depth) / depth
    tension = steel * min(fy, modulus * strain)
    nominal = tension * (d - beta * depth / 2)
    start = fy / modulus
    factor = min(0.9, max(0.65, 0.65 + 0.25 * (strain - start) / 0.003))
    least = max(0.25 * math.sqrt(fc / 1e6), 1.4) / (fy / 1e6) * b * d
    warnings = ["Shear, deflection, crack width, bar spacing and anchorage are not checked."]
    if strain < start + 0.003:
        warnings.append("The section is not tension controlled. ACI 318 does not allow this for a "
                        "beam: use less steel or a deeper section.")
    if steel < least:
        warnings.append("The steel is below the ACI 318 minimum.")
    return ToolOutput(
        result=ConcreteBeamResult(design_moment=factor * nominal, nominal_moment=nominal,
                                  strength_reduction_factor=factor, neutral_axis_depth=depth,
                                  steel_strain=strain, minimum_steel_area=least),
        units={"design_moment": "N*m", "nominal_moment": "N*m", "neutral_axis_depth": "m",
               "minimum_steel_area": "m^2"},
        method="ACI 318-19 rectangular stress block: Mn = As fs (d - a / 2)",
        assumptions=["A rectangular section with one layer of tension steel and no compression "
                     "steel", "Normal-weight concrete that crushes at a strain of 0.003",
                     "Other codes, Eurocode 2 included, use different factors"],
        warnings=warnings,
        checks=[agree("tension_equals_compression", tension, block * depth)],
        working=[
            step("Force in the steel", "As × fs", tension, "N", As=steel,
                 fs=min(fy, modulus * strain)),
            step("Depth of the compressed block", "T / (0.85 × fc × b)", beta * depth, "m",
                 T=tension, fc=fc, b=b, meaning="The concrete has to push as hard as the steel "
                                                "pulls."),
            step("Nominal moment", "T × (d - a / 2)", nominal, "N*m", T=tension, d=d,
                 a=beta * depth),
            step("Design moment", "φ × Mn", factor * nominal, "N*m", φ=factor, Mn=nominal,
                 meaning="The code lowers the strength to allow for uncertainty.")],
        provenance=SOLVED)


class BearingInput(ToolInput):
    width: Annotated[float, SI("metre", "2 m", gt=0)]
    length: Length | None = Field(default=None, description="Leave out for a long strip footing")
    depth: Annotated[float, SI("metre", "1.5 m", ge=0)] = Field(description="Of the underside")
    cohesion: Annotated[float, SI("pascal", "10 kPa", ge=0)]
    friction_angle: float = Field(ge=0, le=50, description="In degrees")
    unit_weight: Annotated[float, SI("newton / metre**3", "18 kN/m^3", gt=0)]
    safety_factor: float = Field(default=3, ge=1, le=10)


class BearingResult(BaseModel):
    allowable_pressure: float
    ultimate_pressure: float
    factor_nc: float
    factor_nq: float
    factor_ngamma: float


def calculate_bearing_capacity(data: BearingInput, ctx: ToolContext) -> ToolOutput:
    if data.length is not None and data.length < data.width:
        raise InvalidInputError("the length must not be below the width")
    if data.friction_angle == 0 and data.cohesion == 0:
        raise InvalidInputError("the soil has no strength: give a cohesion or a friction angle")
    tan = math.tan(math.radians(data.friction_angle))
    nq = math.exp(math.pi * tan) * math.tan(math.radians(45 + data.friction_angle / 2)) ** 2
    nc = (nq - 1) / tan if tan > 1e-6 else 2 + math.pi
    ng = 2 * (nq + 1) * tan
    ratio = data.width / data.length if data.length else 0.0
    over = data.unit_weight * data.depth
    parts = (data.cohesion * nc * (1 + ratio * nq / nc), over * nq * (1 + ratio * tan),
             0.5 * data.unit_weight * data.width * ng * (1 - 0.4 * ratio))
    ultimate = sum(parts)
    return ToolOutput(
        result=BearingResult(allowable_pressure=ultimate / data.safety_factor,
                             ultimate_pressure=ultimate, factor_nc=nc, factor_nq=nq,
                             factor_ngamma=ng),
        units={"allowable_pressure": "Pa", "ultimate_pressure": "Pa"},
        method="General bearing capacity equation with Vesic factors: "
               "q = c Nc sc + q0 Nq sq + 0.5 gamma B Ng sg",
        assumptions=["A vertical load through the centre of a level, rigid footing",
                     "One uniform soil with the water table well below the footing",
                     "Depth factors are left out, which is conservative"],
        warnings=["Settlement often governs, and it is not checked.",
                  "Soil values must come from a site investigation. Have a geotechnical engineer "
                  "review the result."],
        checks=[agree("nc_and_nq_are_consistent", nc * tan + 1, nq)],
        working=[
            step("Pressure of the soil beside the footing", "γ × D", over, "Pa",
                 γ=data.unit_weight, D=data.depth),
            step("From cohesion", "c × Nc × sc", parts[0], "Pa", c=data.cohesion, Nc=nc,
                 sc=1 + ratio * nq / nc),
            step("From depth", "q × Nq × sq", parts[1], "Pa", q=over, Nq=nq, sq=1 + ratio * tan),
            step("From width", "0.5 × γ × B × Nγ × sγ", parts[2], "Pa", γ=data.unit_weight,
                 B=data.width, Nγ=ng, sγ=1 - 0.4 * ratio),
            step("Ultimate pressure", "qc + qd + qb", ultimate, "Pa", qc=parts[0], qd=parts[1],
                 qb=parts[2]),
            step("Allowable pressure", "qu / FS", ultimate / data.safety_factor, "Pa", qu=ultimate,
                 FS=data.safety_factor)],
        provenance=SOLVED)


class ChannelInput(ToolInput):
    bottom_width: Annotated[float, SI("metre", "2 m", ge=0)]
    side_slope: float = Field(default=0, ge=0, le=20, description="Horizontal run for a rise of 1. "
                              "0 is a rectangular channel")
    bed_slope: float = Field(gt=0, le=0.2, description="Fall divided by length, such as 0.001")
    roughness: float = Field(gt=0.005, le=0.2, description="Manning's n, such as 0.013 for "
                             "smooth concrete")
    flow_rate: Annotated[float, SI("metre**3 / second", "3 m^3/s", gt=0)] | None = None
    depth: Annotated[float, SI("metre", "0.8 m", gt=0)] | None = None

    @model_validator(mode="after")
    def one_unknown(self) -> ChannelInput:
        if (self.flow_rate is None) == (self.depth is None):
            raise ValueError("give either flow_rate or depth, and the other is calculated")
        if self.bottom_width == 0 and self.side_slope == 0:
            raise ValueError("the channel has no width")
        return self


class ChannelResult(BaseModel):
    depth: float
    flow_rate: float
    velocity: float
    hydraulic_radius: float
    froude_number: float
    regime: str


def calculate_open_channel(data: ChannelInput, ctx: ToolContext) -> ToolOutput:
    def shape(y: float) -> tuple[float, float, float]:
        return ((data.bottom_width + data.side_slope * y) * y,
                data.bottom_width + 2 * y * math.hypot(1, data.side_slope),
                data.bottom_width + 2 * data.side_slope * y)

    def flow(y: float) -> float:
        area, wet, _ = shape(y)
        if not wet:  # a V-shaped channel that is empty
            return 0.0
        return area ** (5 / 3) / wet ** (2 / 3) * math.sqrt(data.bed_slope) / data.roughness

    if data.depth is not None:
        y, q = data.depth, flow(data.depth)
    else:
        assert data.flow_rate is not None  # noqa: S101 - guaranteed by the validator
        q, high = data.flow_rate, 1.0
        while flow(high) < q:
            high *= 2
            if high > 1e4:
                raise InvalidInputError("the flow is too large for this channel")
        y = float(brentq(lambda v: flow(v) - data.flow_rate, 0, high, xtol=1e-12, rtol=1e-12))
    area, wet, top = shape(y)
    speed = q / area
    froude = speed / math.sqrt(G * area / top)
    regime = "critical" if abs(froude - 1) < 0.01 else "subcritical" if froude < 1 \
        else "supercritical"
    return ToolOutput(
        result=ChannelResult(depth=y, flow_rate=q, velocity=speed, hydraulic_radius=area / wet,
                             froude_number=froude, regime=regime),
        units={"depth": "m", "flow_rate": "m^3/s", "velocity": "m/s", "hydraulic_radius": "m"},
        method="Manning: V = R^(2/3) S^(1/2) / n",
        assumptions=["Steady uniform flow in a long, straight channel"],
        warnings=["Add freeboard above this depth."]
        + (["Flow close to critical depth is unstable. Change the slope or shape."]
           if 0.8 < froude < 1.2 else []),
        checks=[agree("manning_equation", speed, (area / wet) ** (2 / 3)
                      * math.sqrt(data.bed_slope) / data.roughness)],
        working=[
            step("Area of the water", "(b + z × y) × y", area, "m^2", b=data.bottom_width,
                 z=data.side_slope, y=y, meaning="" if data.depth is not None else
                 "The depth was found by trying values until the flow matched."),
            step("Wetted edge", "b + 2 × y × sqrt(1 + z^2)", wet, "m", b=data.bottom_width, y=y,
                 z=data.side_slope),
            step("Hydraulic radius", "A / P", area / wet, "m", A=area, P=wet),
            step("Speed from Manning", "R^(2/3) × sqrt(S) / n", speed, "m/s", R=area / wet,
                 S=data.bed_slope, n=data.roughness),
            step("Flow", "V × A", q, "m^3/s", V=speed, A=area),
            step("Froude number", "V / sqrt(9.80665 × A / T)", froude, "", V=speed, A=area, T=top,
                 meaning="Below 1 the water is calm. Above 1 it rushes.")],
        provenance=SOLVED)
