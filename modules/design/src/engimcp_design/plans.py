"""Preliminary floor plans: rooms, walls, doors and windows as a drawing and a 3D model."""

from __future__ import annotations

import math
from collections.abc import Iterable
from itertools import pairwise
from typing import Annotated, Any, Literal

import manifold3d as solid
import numpy as np
from engimcp_sdk import (
    SI,
    Check,
    InvalidInputError,
    Origin,
    Provenance,
    ToolContext,
    ToolInput,
    ToolOutput,
    agree,
)
from pydantic import BaseModel, ConfigDict, Field

from .tools import MM, VERSION, _stl

Place = Annotated[float, SI("metre", "3 m", ge=0)]
Side = Annotated[float, SI("metre", "4 m", gt=0)]
Thin = Annotated[float, SI("metre", "225 mm", gt=0)]
Wall = Literal["north", "south", "east", "west"]
EPS = 1e-6
Box = tuple[float, float, float, float]  # x0, y0, x1, y1


class Room(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9][A-Za-z0-9 ,.&'/()-]*$")
    x: Place = Field(description="West wall, from the west edge of the site")
    y: Place = Field(description="South wall, from the south edge of the site")
    width: Side = Field(description="West to east, between the middles of the walls")
    depth: Side = Field(description="South to north, between the middles of the walls")


class Opening(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["door", "window"]
    room: str = Field(max_length=40)
    wall: Wall
    offset: Place = Field(description="From the west or south end of that wall to the opening")
    width: Side
    height: Side | None = Field(default=None, description="2.1 m for a door and 1.2 m for a "
                                                          "window, if left out")
    sill: Place | None = Field(default=None, description="Height of the bottom: 0 for a door and "
                                                         "0.9 m for a window, if left out")


class PlanInput(ToolInput):
    name: str = Field(default="floor-plan", pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$")
    rooms: list[Room] = Field(min_length=1, max_length=60)
    openings: list[Opening] = Field(default=[], max_length=200)
    outside_wall: Thin = 0.225
    inside_wall: Thin = 0.15
    wall_height: Annotated[float, SI("metre", "3 m", gt=0)] = 3.0


class RoomRow(BaseModel):
    name: str
    clear_width: float
    clear_depth: float
    floor_area: float
    doors: int
    windows: int
    glass_share_percent: float


class PlanResult(BaseModel):
    floor_area: float
    footprint: float
    rooms: list[RoomRow]
    outside_wall_length: float
    inside_wall_length: float
    outside_wall_area: float
    inside_wall_area: float
    files: list[dict[str, Any]]


def _segments(rooms: list[Room]) -> list[tuple[bool, float, float, float, bool]]:
    """Every piece of wall once: upright or not, its line, from, to, and if it is outside."""
    edges: dict[tuple[bool, float], list[tuple[float, float]]] = {}
    for r in rooms:
        x1, y1 = r.x + r.width, r.y + r.depth
        for side, span in (((False, r.y), (r.x, x1)), ((False, y1), (r.x, x1)),
                           ((True, r.x), (r.y, y1)), ((True, x1), (r.y, y1))):
            key = next((k for k in edges if k[0] == side[0] and abs(k[1] - side[1]) < 1e-4), side)
            edges.setdefault(key, []).append(span)
    out = []
    for (upright, line), spans in edges.items():
        cuts: list[float] = []
        for c in sorted(v for s in spans for v in s):
            if not cuts or c - cuts[-1] > 1e-4:
                cuts.append(c)
        for a, b in pairwise(cuts):
            sides = sum(s[0] < (a + b) / 2 < s[1] for s in spans)
            if sides:
                out.append((upright, line, a, b, sides == 1))
    return out


def _rect(box: Box) -> np.ndarray:
    x0, y0, x1, y1 = (v * MM for v in box)
    return np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])


def _shape(boxes: Iterable[Box]) -> solid.CrossSection:
    """The union. Anticlockwise loops that overlap count as filled."""
    return solid.CrossSection([_rect(b) for b in boxes])


def _prism(box: Box, low: float, high: float) -> solid.Manifold:
    return solid.Manifold.extrude(solid.CrossSection([_rect(box)]),
                                  (high - low) * MM).translate([0, 0, low * MM])


def _band(upright: bool, line: float, a: float, b: float, thick: float) -> Box:
    t = thick / 2
    return (line - t, a, line + t, b) if upright else (a, line - t, b, line + t)


class _Dxf:
    """A small R12 drawing in millimetres. Every CAD program reads it."""

    def __init__(self) -> None:
        self._lines: list[str] = []

    def loop(self, layer: str, points: np.ndarray, closed: bool = True) -> None:
        self._lines += ["0", "POLYLINE", "8", layer, "66", "1", "70", "1" if closed else "0",
                        "10", "0", "20", "0", "30", "0"]
        for x, y in points:
            self._lines += ["0", "VERTEX", "8", layer, "10", f"{x:.3f}", "20", f"{y:.3f}",
                            "30", "0"]
        self._lines += ["0", "SEQEND", "8", layer]

    def text(self, x: float, y: float, height: float, value: str) -> None:
        # Code 72 = 1 with a second point centres the text on it.
        self._lines += ["0", "TEXT", "8", "TEXT", "10", f"{x:.3f}", "20", f"{y:.3f}", "30", "0",
                        "40", f"{height:.3f}", "1", value, "72", "1", "11", f"{x:.3f}", "21",
                        f"{y:.3f}", "31", "0"]

    def done(self) -> bytes:
        colours = {"WALLS": 7, "DOORS": 1, "WINDOWS": 5, "TEXT": 3, "ELEVATIONS": 8}
        layers = [v for n, c in colours.items() for v in (
            "0", "LAYER", "2", n, "70", "0", "62", str(c), "6", "CONTINUOUS")]
        head = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS",
                "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "TABLES", "0", "TABLE", "2",
                "LTYPE", "70", "1", "0", "LTYPE", "2", "CONTINUOUS", "70", "0", "3", "Solid line",
                "72", "65", "73", "0", "40", "0.0", "0", "ENDTAB", "0", "TABLE", "2", "LAYER",
                "70", str(len(colours)), *layers, "0", "ENDTAB", "0", "ENDSEC", "0", "SECTION",
                "2", "ENTITIES"]
        return ("\n".join([*head, *self._lines, "0", "ENDSEC", "0", "EOF"]) + "\n").encode("ascii")


def _swing(upright: bool, line: float, a: float, b: float, inward: float) -> np.ndarray:
    """A door drawn open, with the quarter circle that it sweeps."""
    arc = [(a + (b - a) * math.cos(t), line + inward * (b - a) * math.sin(t))
           for t in np.linspace(0, math.pi / 2, 13)]
    points = [*arc, (a, line)]
    return np.array([(q, p) if upright else (p, q) for p, q in points]) * MM


def generate_floor_plan(data: PlanInput, ctx: ToolContext) -> ToolOutput:
    rooms = {r.name: r for r in data.rooms}
    if len(rooms) != len(data.rooms):
        raise InvalidInputError("two rooms have the same name")
    for i, r in enumerate(data.rooms):
        if min(r.width, r.depth) < 0.6 or max(r.x + r.width, r.y + r.depth) > 200:
            raise InvalidInputError(f"{r.name}: use sides from 0.6 m, inside a site of 200 m")
        for p in data.rooms[:i]:
            if (min(r.x + r.width, p.x + p.width) - max(r.x, p.x) > 1e-4
                    and min(r.y + r.depth, p.y + p.depth) - max(r.y, p.y) > 1e-4):
                raise InvalidInputError(f"{r.name} and {p.name} overlap")
    out_t, in_t, high = data.outside_wall, data.inside_wall, data.wall_height
    if max(out_t, in_t) > 0.5 or not 1.8 <= high <= 10:
        raise InvalidInputError("use walls of up to 500 mm, from 1.8 to 10 m high")
    walls = _segments(data.rooms)

    def grown(piece: tuple[bool, float, float, float, bool]) -> Box:
        upright, line, a, b, outside = piece
        t = out_t if outside else in_t
        return _band(upright, line, a - t / 2, b + t / 2, t)  # so that corners are filled

    plan = _shape(grown(w) for w in walls)
    body = solid.Manifold.extrude(plan, high * MM)
    drawing = _Dxf()
    cut: list[Box] = []
    taken: dict[tuple[bool, float], list[tuple[float, float]]] = {}
    gone = {True: 0.0, False: 0.0}
    count: dict[str, list[float]] = {n: [0, 0, 0.0] for n in rooms}
    faces: dict[str, list[tuple[float, float, float, float, str]]] = {
        "south": [], "east": [], "north": [], "west": []}
    for i, o in enumerate(data.openings, 1):
        label = f"{o.type} {i}"
        room = rooms.get(o.room)
        if room is None:
            raise InvalidInputError(f"{label}: there is no room named {o.room}")
        upright = o.wall in ("east", "west")
        line = {"south": room.y, "north": room.y + room.depth, "west": room.x,
                "east": room.x + room.width}[o.wall]
        start, long = (room.y, room.depth) if upright else (room.x, room.width)
        a, b = start + o.offset, start + o.offset + o.width
        margin = max(out_t, in_t) / 2
        if o.offset < margin - EPS or o.offset + o.width > long - margin + EPS:
            raise InvalidInputError(f"{label}: it does not fit in the {o.wall} wall of {o.room}")
        tall = o.height or (2.1 if o.type == "door" else 1.2)
        sill = o.sill if o.sill is not None else (0.0 if o.type == "door" else 0.9)
        if sill + tall > high - EPS:
            raise InvalidInputError(f"{label}: it is taller than the wall")
        pieces = [w for w in walls if w[0] == upright and abs(w[1] - line) < 1e-4
                  and w[2] < b - 1e-4 and w[3] > a + 1e-4]
        kinds = {w[4] for w in pieces}
        if len(kinds) != 1:
            raise InvalidInputError(f"{label}: it runs from an outside wall into an inside wall")
        outside = kinds.pop()
        key = next((k for k in taken if k[0] == upright and abs(k[1] - line) < 1e-4),
                   (upright, line))
        if any(a < q - EPS and b > p + EPS for p, q in taken.setdefault(key, [])):
            raise InvalidInputError(f"{label}: it overlaps another opening")
        taken[key].append((a, b))
        thick = out_t if outside else in_t
        gone[outside] += o.width * tall
        body -= _prism(_band(upright, line, a, b, 3 * thick), sill, sill + tall)
        band = _band(upright, line, a, b, thick)
        cut.append(band)
        layer = "DOORS" if o.type == "door" else "WINDOWS"
        middle = room.x + room.width / 2 if upright else room.y + room.depth / 2
        if o.type == "door":
            drawing.loop(layer, _swing(upright, line, a, b, 1 if middle > line else -1))
        else:
            drawing.loop(layer, _rect(band))
        for name, other in rooms.items():  # an inside opening belongs to both of its rooms
            low, deep = (other.x, other.width) if upright else (other.y, other.depth)
            begin, span = (other.y, other.depth) if upright else (other.x, other.width)
            if min(abs(low - line), abs(low + deep - line)) < 1e-4 and begin < (a + b) / 2 < (
                    begin + span):
                count[name][0 if o.type == "door" else 1] += 1
                count[name][2] += o.width * tall if o.type == "window" else 0
        if outside:
            faces[o.wall].append((a, b, sill, sill + tall, layer))
    holes = _shape(cut) if cut else None
    for ring in (plan - holes if holes else plan).to_polygons():
        drawing.loop("WALLS", ring)

    rows, clear = [], 0.0
    for r in data.rooms:
        inside = _shape([(r.x, r.y, r.x + r.width, r.y + r.depth)]) - plan
        x0, y0, x1, y1 = inside.bounds()
        area = float(inside.area()) / MM**2
        clear += area
        doors, windows, glass = count[r.name]
        rows.append(RoomRow(name=r.name, clear_width=(x1 - x0) / MM, clear_depth=(y1 - y0) / MM,
                            floor_area=area, doors=int(doors), windows=int(windows),
                            glass_share_percent=100 * glass / area))
        size = min(250.0, r.width * MM / max(6, len(r.name)))
        cx, cy = (r.x + r.width / 2) * MM, (r.y + r.depth / 2) * MM
        drawing.text(cx, cy, size, r.name)
        drawing.text(cx, cy - 1.6 * size, size * 0.8, f"{area:.1f} m2")

    left, bottom_edge, right, top = (float(v) / MM for v in plan.bounds())
    base = bottom_edge - high - 2
    along = 0.0
    for wall, (first, last) in (("south", (left, right)), ("east", (bottom_edge, top)),
                                ("north", (left, right)), ("west", (bottom_edge, top))):
        wide = last - first
        back = wall in ("north", "west")  # seen from outside, these run the other way
        origin = np.array([left + along, base]) * MM
        drawing.loop("ELEVATIONS", _rect((0, 0, wide, high)) + origin)
        for a, b, bottom, head, layer in faces[wall]:
            near, far = (last - b, last - a) if back else (a - first, b - first)
            drawing.loop(layer, _rect((near, bottom, far, head)) + origin)
        drawing.text((left + along + wide / 2) * MM, (base - 0.6) * MM, 250,
                     f"{wall.capitalize()} elevation")
        along += wide + 2

    lengths = {o: sum(w[3] - w[2] for w in walls if w[4] == o) for o in (True, False)}
    solid_plan = float(plan.area()) / MM**2
    footprint = float(_shape([*(grown(w) for w in walls),
                              *((r.x, r.y, r.x + r.width, r.y + r.depth) for r in data.rooms)])
                      .area()) / MM**2
    slab = solid.Manifold.extrude(_shape(
        [*(grown(w) for w in walls), *((r.x, r.y, r.x + r.width, r.y + r.depth)
                                       for r in data.rooms)]), 150).translate([0, 0, -150])
    wall_volume = float(body.volume()) / MM**3
    model = body + slab
    if model.status() != solid.Error.NoError or model.is_empty():
        raise InvalidInputError("these rooms do not make a building")
    missing = [f"{r.name} has no door." for r in rows if not r.doors]
    dark = [f"{r.name} has no window." for r in rows if not r.windows]
    assert ctx.artifacts is not None  # noqa: S101 - the core always passes it with this permission
    files = [ctx.artifacts.write(f"{data.name}.stl", _stl(model), "model/stl"),
             ctx.artifacts.write(f"{data.name}.dxf", drawing.done(), "image/vnd.dxf")]
    expected = solid_plan * high - gone[True] * out_t - gone[False] * in_t
    return ToolOutput(
        result=PlanResult(
            floor_area=clear, footprint=footprint, rooms=rows, outside_wall_length=lengths[True],
            inside_wall_length=lengths[False],
            outside_wall_area=lengths[True] * high - gone[True],
            inside_wall_area=lengths[False] * high - gone[False], files=files),
        units={"floor_area": "m^2", "footprint": "m^2", "rooms.clear_width": "m",
               "rooms.clear_depth": "m", "rooms.floor_area": "m^2",
               "rooms.glass_share_percent": "%", "outside_wall_length": "m",
               "inside_wall_length": "m", "outside_wall_area": "m^2", "inside_wall_area": "m^2"},
        method="Walls drawn on the lines between rooms, with openings cut out. The DXF holds the "
               "plan and four elevations, and the STL a model without a roof, in millimetres",
        assumptions=["Sizes that you give run between the middles of the walls. Floor areas are "
                     "between the wall faces",
                     "Wall lengths run along the middle of each wall, and wall areas leave out the "
                     "openings", "A flat site with north at the top"],
        warnings=["This is a concept to discuss, not a construction drawing. An architect and a "
                  "structural engineer must design the building, and it needs planning approval.",
                  *missing, *dark],
        checks=[Check(name="one_connected_building", passed=len(model.decompose()) == 1,
                      detail="" if len(model.decompose()) == 1 else "some rooms stand apart"),
                agree("rooms_and_walls_fill_the_footprint", clear + solid_plan, footprint,
                      tolerance=1e-4),
                agree("wall_volume_from_the_plan", wall_volume, expected, tolerance=1e-4)],
        provenance=Provenance(origin=Origin.GENERATED, engine="manifold3d", version=VERSION))
