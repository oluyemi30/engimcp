"""Parametric parts, made as solid models and saved as STL and DXF files."""

from __future__ import annotations

import math
import struct
from importlib.metadata import version
from typing import Annotated, Any, Literal

import manifold3d as solid
import numpy as np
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

Size = Annotated[float, SI("metre", "80 mm", gt=0)]
Bore = Annotated[float, SI("metre", "8 mm", ge=0)]
SEGMENTS = 128
MM = 1000.0
VERSION = version("manifold3d")


class Shape(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Hole(Shape):
    x: Annotated[float, SI("metre", "15 mm")] = Field(description="From the left edge")
    y: Annotated[float, SI("metre", "15 mm")] = Field(description="From the bottom edge")
    diameter: Size


class Plate(Shape):
    type: Literal["plate"]
    width: Size
    height: Size
    thickness: Size
    corner_radius: Bore = 0
    holes: list[Hole] = Field(default=[], max_length=100)


class Flange(Shape):
    type: Literal["flange"]
    outer_diameter: Size
    bore: Bore = 0
    thickness: Size
    bolt_circle: Size
    bolts: int = Field(ge=2, le=64)
    bolt_hole: Size


class Bracket(Shape):
    type: Literal["bracket"]
    width: Size
    leg: Size
    height: Size
    thickness: Size
    hole: Bore = Field(default=0, description="One hole in the middle of each leg")


class Gear(Shape):
    type: Literal["spur_gear"]
    gear_module: Size
    teeth: int = Field(ge=8, le=200)
    thickness: Size
    bore: Bore = 0
    pressure_angle: float = Field(default=20, ge=14.5, le=30)


class PartInput(ToolInput):
    part: Annotated[Plate | Flange | Bracket | Gear, Field(discriminator="type")]
    density: Annotated[float, SI("kilogram / metre**3", "7850 kg/m^3", gt=0)] = 7850
    name: str = Field(default="part", pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$")


class PartResult(BaseModel):
    mass: float
    volume: float
    surface_area: float
    bounding_box: list[float]
    files: list[dict[str, Any]]


Outline = list[np.ndarray]


def _circle(x: float, y: float, diameter: float) -> np.ndarray:
    a = np.linspace(0, 2 * math.pi, SEGMENTS, endpoint=False)
    return np.column_stack([x + diameter / 2 * np.cos(a), y + diameter / 2 * np.sin(a)])


def _flat(rings: Outline, thickness: float) -> solid.Manifold:
    # The outside ring runs anticlockwise and the holes run clockwise.
    loops = [rings[0], *(r[::-1] for r in rings[1:])]
    return solid.Manifold.extrude(solid.CrossSection(loops), thickness)


def _plate(p: Plate) -> tuple[Outline, float]:
    w, h, r = p.width * MM, p.height * MM, p.corner_radius * MM
    if 2 * r > min(w, h):
        raise InvalidInputError("the corner radius is too large for the plate")
    if r:
        a = np.linspace(0, math.pi / 2, SEGMENTS // 4 + 1)
        corners = [(w - r, r, -math.pi / 2), (w - r, h - r, 0), (r, h - r, math.pi / 2),
                   (r, r, math.pi)]
        edge = np.vstack([np.column_stack([x + r * np.cos(a + s), y + r * np.sin(a + s)])
                          for x, y, s in corners])
    else:
        edge = np.array([[0, 0], [w, 0], [w, h], [0, h]], dtype=float)
    rings = [edge]
    for i, o in enumerate(p.holes):
        x, y, d = o.x * MM, o.y * MM, o.diameter * MM
        if not (d / 2 < x < w - d / 2 and d / 2 < y < h - d / 2):
            raise InvalidInputError(f"hole {i + 1} crosses the edge of the plate")
        for other in p.holes[:i]:
            if math.hypot(x - other.x * MM, y - other.y * MM) <= (d + other.diameter * MM) / 2:
                raise InvalidInputError(f"hole {i + 1} overlaps another hole")
        rings.append(_circle(x, y, d))
    area = w * h - (4 - math.pi) * r * r - sum(math.pi / 4 * (o.diameter * MM) ** 2
                                               for o in p.holes)
    return rings, area


def _flange(p: Flange) -> tuple[Outline, float]:
    d, bore, circle, hole = (v * MM for v in (p.outer_diameter, p.bore, p.bolt_circle, p.bolt_hole))
    if circle + hole >= d or circle - hole <= bore:
        raise InvalidInputError("the bolt holes must fit between the bore and the outer edge")
    if circle * math.sin(math.pi / p.bolts) <= hole:
        raise InvalidInputError("the bolt holes overlap: use fewer or smaller holes")
    rings = [_circle(0, 0, d)] + ([_circle(0, 0, bore)] if bore else [])
    for i in range(p.bolts):
        a = 2 * math.pi * i / p.bolts
        rings.append(_circle(circle / 2 * math.cos(a), circle / 2 * math.sin(a), hole))
    return rings, math.pi / 4 * (d**2 - bore**2 - p.bolts * hole**2)


def _gear(p: Gear) -> tuple[Outline, float | None]:
    m, z, angle = p.gear_module * MM, p.teeth, math.radians(p.pressure_angle)
    pitch = m * z / 2
    base, tip, root = pitch * math.cos(angle), pitch + m, pitch - 1.25 * m
    if p.bore * MM >= 2 * root:
        raise InvalidInputError("the bore is larger than the root of the teeth")

    def involute(radius: float) -> float:
        a = math.acos(min(1.0, base / radius))
        return math.tan(a) - a

    half = math.pi / (2 * z) + involute(pitch)  # half a tooth, measured on the base circle
    if half - involute(tip) <= 0:
        raise InvalidInputError("the teeth would be pointed: use more teeth")
    radii = np.linspace(max(base, root), tip, 14)
    tooth = [(root, -half)] if root < base else []
    tooth += [(r, -(half - involute(r))) for r in radii]
    tooth += [(r, -a) for r, a in reversed(tooth)]
    points = [(r * math.cos(a + 2 * math.pi * i / z), r * math.sin(a + 2 * math.pi * i / z))
              for i in range(z) for r, a in tooth]
    return [np.array(points)] + ([_circle(0, 0, p.bore * MM)] if p.bore else []), None


def _bracket(p: Bracket) -> tuple[solid.Manifold, Outline, float]:
    w, leg, h, t, hole = (v * MM for v in (p.width, p.leg, p.height, p.thickness, p.hole))
    if t >= min(leg, h):
        raise InvalidInputError("the thickness is too large for the bracket")
    if hole and hole >= min(w, leg - t, h - t):
        raise InvalidInputError("the holes do not fit in the legs")
    edge = np.array([[0, 0], [leg, 0], [leg, t], [t, t], [t, h], [0, h]], dtype=float)
    body = solid.Manifold.extrude(solid.CrossSection([edge]), w)
    if hole:
        drill = solid.Manifold.cylinder(3 * t, hole / 2, hole / 2, SEGMENTS)
        body -= drill.rotate([-90, 0, 0]).translate([(leg + t) / 2, -t, w / 2])
        body -= drill.rotate([0, 90, 0]).translate([-t, (h + t) / 2, w / 2])
    return body, [edge], ((leg + h - t) * w - 2 * math.pi / 4 * hole**2) * t


def _stl(body: solid.Manifold) -> bytes:
    mesh = body.to_mesh()
    corners = np.asarray(mesh.vert_properties)[:, :3][np.asarray(mesh.tri_verts)]
    normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-30)
    rows = np.zeros(len(corners), dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
    rows["n"], rows["v"] = normal, corners
    return b"EngiMCP, units are millimetres".ljust(80, b" ") + struct.pack(
        "<I", len(rows)) + rows.tobytes()


def _dxf(rings: Outline) -> bytes:
    lines = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70",
             "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"]
    for ring in rings:
        lines += ["0", "POLYLINE", "8", "0", "66", "1", "70", "1", "10", "0", "20", "0", "30", "0"]
        for x, y in ring:
            lines += ["0", "VERTEX", "8", "0", "10", f"{x:.6f}", "20", f"{y:.6f}", "30", "0"]
        lines += ["0", "SEQEND", "8", "0"]
    return ("\n".join([*lines, "0", "ENDSEC", "0", "EOF"]) + "\n").encode()


def generate_part(data: PartInput, ctx: ToolContext) -> ToolOutput:
    part, expected = data.part, None
    if isinstance(part, Bracket):
        body, rings, expected = _bracket(part)
    else:
        rings, area = _plate(part) if isinstance(part, Plate) else _flange(part) \
            if isinstance(part, Flange) else _gear(part)
        body = _flat(rings, part.thickness * MM)
        expected = area * part.thickness * MM if area is not None else None
    if body.status() != solid.Error.NoError or body.is_empty():
        raise InvalidInputError("these sizes do not make a solid part")
    volume = float(body.volume())
    box = [float(v) for v in body.bounding_box()]
    checks = [Check(name="one_solid_body", passed=len(body.decompose()) == 1)]
    if expected is not None:
        checks.append(Check(name="volume_matches_the_formula",
                            passed=abs(volume / expected - 1) < 0.005))
    assert ctx.artifacts is not None  # noqa: S101 - the core always passes it with this permission
    files = [ctx.artifacts.write(f"{data.name}.stl", _stl(body), "model/stl"),
             ctx.artifacts.write(f"{data.name}.dxf", _dxf(rings), "image/vnd.dxf")]
    return ToolOutput(
        result=PartResult(mass=volume * 1e-9 * data.density, volume=volume * 1e-9,
                          surface_area=float(body.surface_area()) * 1e-6,
                          bounding_box=[(box[i + 3] - box[i]) / MM for i in range(3)],
                          files=files),
        units={"mass": "kg", "volume": "m^3", "surface_area": "m^2", "bounding_box": "m"},
        method="Solid model built with Manifold. The STL holds the part and the DXF its outline, "
               "both in millimetres",
        assumptions=[f"Curves are drawn with {SEGMENTS} straight segments per circle",
                     "The default density is steel"],
        warnings=["Check the files in your CAD or slicing software before you make the part. "
                  "Tolerances, fillets and strength are not included.",
                  *(["The gear has no root fillet or backlash."] if isinstance(part, Gear)
                    else [])],
        checks=checks,
        provenance=Provenance(origin=Origin.GENERATED, engine="manifold3d", version=VERSION))



TOOLS = (
    ToolSpec("generate_part", "3D part",
             "Make a plate with holes, a flange, an L bracket or a spur gear as an STL model and a "
             "DXF outline, with its mass.", PartInput, PartResult, generate_part,
             permissions=frozenset({Permission.COMPUTE, Permission.ARTIFACT_WRITE}),
             timeout_seconds=30,
             limitations=("STL and DXF only, not STEP.",)),
)
