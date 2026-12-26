"""Beams and plane frames, solved with the direct stiffness method."""

from __future__ import annotations

from collections.abc import Callable
from itertools import pairwise
from typing import Annotated, Literal

import numpy as np
from engimcp_sdk import (
    SI,
    InvalidInputError,
    Origin,
    Provenance,
    Series,
    Step,
    ToolContext,
    ToolInput,
    ToolOutput,
    agree,
    step,
)
from pydantic import BaseModel, ConfigDict, Field
from scipy.optimize import brentq

SOLVED = Provenance(origin=Origin.CALCULATED, engine="engimcp-civil", version="0.3.0")
Metres = Annotated[float, SI("metre", "2 m", ge=0)]
Length = Annotated[float, SI("metre", "6 m", gt=0)]
Newtons = Annotated[float, SI("newton", "10 kN")]
Moment = Annotated[float, SI("newton * metre", "5 kN*m")]
LineLoad = Annotated[float, SI("newton / metre", "4 kN/m")]
Pascals = Annotated[float, SI("pascal", "200 GPa", gt=0)]
Inertia = Annotated[float, SI("metre**4", "8.36e-5 m^4", gt=0)]
Area = Annotated[float, SI("metre**2", "5380 mm^2", gt=0)]


class Part(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Support(Part):
    position: Metres
    type: Literal["pinned", "roller", "fixed"]


class PointLoad(Part):
    position: Metres
    force: Newtons = Field(description="Positive downwards")


class AppliedMoment(Part):
    position: Metres
    moment: Moment = Field(description="Positive anticlockwise")


class DistributedLoad(Part):
    start: Metres
    end: Metres
    start_value: LineLoad = Field(description="Positive downwards")
    end_value: LineLoad | None = Field(default=None, description="Same as start_value if absent")


class BeamInput(ToolInput):
    length: Length
    supports: list[Support] = Field(min_length=1, max_length=20)
    point_loads: list[PointLoad] = Field(default=[], max_length=50)
    distributed_loads: list[DistributedLoad] = Field(default=[], max_length=50)
    moments: list[AppliedMoment] = Field(default=[], max_length=50)
    elastic_modulus: Pascals | None = None
    second_moment_of_area: Inertia | None = None


class Reaction(BaseModel):
    position: float
    force: float
    moment: float


class BeamResult(BaseModel):
    maximum_sagging_moment: float
    maximum_sagging_position: float
    maximum_hogging_moment: float
    maximum_hogging_position: float
    maximum_shear: float
    maximum_deflection: float | None
    maximum_deflection_position: float | None
    reactions: list[Reaction]
    position: list[float]
    signals: list[Series]


def _within(data: BeamInput) -> None:
    end = data.length * (1 + 1e-12)
    spots = [s.position for s in data.supports] + [p.position for p in data.point_loads]
    spots += [m.position for m in data.moments] + [d.end for d in data.distributed_loads]
    if any(s > end for s in spots):
        raise InvalidInputError("every support and load must lie on the beam")
    if any(d.end <= d.start for d in data.distributed_loads):
        raise InvalidInputError("a distributed load must end after it starts")
    places = sorted(s.position for s in data.supports)
    if any(b - a < 1e-6 * data.length for a, b in pairwise(places)):
        raise InvalidInputError("two supports are at the same position")
    if len(places) < 2 and data.supports[0].type != "fixed":
        raise InvalidInputError("the beam can rotate freely: add a support or fix one end")
    if not (data.point_loads or data.distributed_loads or data.moments):
        raise InvalidInputError("the beam has no load")


def _mesh(data: BeamInput) -> np.ndarray:
    marks = {0.0, data.length, *(s.position for s in data.supports)}
    marks |= {p.position for p in data.point_loads} | {m.position for m in data.moments}
    marks |= {x for d in data.distributed_loads for x in (d.start, d.end)}
    points = [0.0]
    for x in sorted(min(m, data.length) for m in marks):
        if x - points[-1] > 1e-7 * data.length:
            points.append(x)
    points[-1] = data.length
    fine = [np.linspace(a, b, max(2, round(120 * (b - a) / data.length)) + 1)[:-1]
            for a, b in pairwise(points)]
    return np.append(np.concatenate(fine), data.length)


def _working(data: BeamInput, reactions: list[Reaction], down: float, about: float,
             peak: tuple[float, float]) -> list[Step]:
    """What a person would write down. Only a statically determinate beam has it all."""
    loads = {f"F{i}": p.force for i, p in enumerate(data.point_loads, 1)}
    out: list[Step] = []
    for i, d in enumerate(data.distributed_loads, 1):
        last = d.start_value if d.end_value is None else d.end_value
        loads[f"W{i}"] = (d.start_value + last) * (d.end - d.start) / 2
        out.append(step(f"Total of distributed load {i}", "(w1 + w2) / 2 × (b - a)",
                        loads[f"W{i}"], "N", w1=d.start_value, w2=last, b=d.end, a=d.start))
    if len(loads) > 8:
        return []
    if loads:
        out.append(step("All the load", " + ".join(loads), down, "N", meaning="", **loads))
    out.append(Step(title="Turning effect of the loads about the left end", formula="",
                    numbers="each load times its distance from the left end", value=about,
                    unit="N*m"))
    if len(reactions) == 2 and all(s.type != "fixed" for s in data.supports):
        left, right = reactions
        out += [step("Right support, from the turning effect about the left one",
                     "(M - W × x1) / (x2 - x1)", right.force, "N", M=about, W=down,
                     x1=left.position, x2=right.position,
                     meaning="The beam does not spin, so the turning effects cancel."),
                step("Left support, from the vertical forces", "W - R2", left.force, "N", W=down,
                     R2=right.force, meaning="The beam does not move, so up equals down.")]
    elif len(reactions) == 1:
        only = reactions[0]
        out += [step("Force at the fixed end", "W", only.force, "N", W=down),
                step("Moment at the fixed end", "M - W × x1", only.moment, "N*m", M=about, W=down,
                     x1=only.position)]
    else:
        out.append(Step(
            title="Support forces", formula="", numbers="from the stiffness matrix of the beam",
            meaning="There are more supports than the two balance equations can solve, so the "
                    "bending of the beam decides how they share the load."))
    out.append(Step(
        title="Largest bending moment", formula="", value=peak[1], unit="N*m",
        numbers=f"every force left of x = {peak[0]:.4g} m times its distance to x",
        meaning="It is at a point where the shear force passes through zero, or at a support or "
                "a load."))
    return out


def analyze_beam(data: BeamInput, ctx: ToolContext) -> ToolOutput:
    _within(data)
    x = _mesh(data)
    span, count = data.length, len(x)
    # Work with lengths divided by the span and EI = 1: forces in a uniform beam do not need EI.
    k, f = np.zeros((2 * count, 2 * count)), np.zeros(2 * count)

    def nearest(position: float) -> int:
        return int(np.argmin(np.abs(x - position)))

    for i in range(count - 1):
        h = (x[i + 1] - x[i]) / span
        at = slice(2 * i, 2 * i + 4)
        k[at, at] += np.array([[12, 6 * h, -12, 6 * h], [6 * h, 4 * h * h, -6 * h, 2 * h * h],
                               [-12, -6 * h, 12, -6 * h],
                               [6 * h, 2 * h * h, -6 * h, 4 * h * h]]) / h**3
        for load in data.distributed_loads:
            if load.start <= x[i] + 1e-9 * span and x[i + 1] <= load.end + 1e-9 * span:
                last = load.start_value if load.end_value is None else load.end_value
                slope = (last - load.start_value) / (load.end - load.start)
                a, b = (-(load.start_value + slope * (p - load.start)) * span
                        for p in (x[i], x[i + 1]))
                f[at] += [h * (7 * a + 3 * b) / 20, h * h * (3 * a + 2 * b) / 60,
                          h * (3 * a + 7 * b) / 20, -h * h * (2 * a + 3 * b) / 60]
    for p in data.point_loads:
        f[2 * nearest(p.position)] -= p.force
    for m in data.moments:
        f[2 * nearest(m.position) + 1] += m.moment / span
    held = sorted({2 * nearest(s.position) for s in data.supports}
                  | {2 * nearest(s.position) + 1 for s in data.supports if s.type == "fixed"})
    free = np.setdiff1d(np.arange(2 * count), held)
    u = np.zeros(2 * count)
    u[free] = np.linalg.solve(k[np.ix_(free, free)], f[free])
    r = k @ u - f
    reactions = [Reaction(position=s.position, force=float(r[2 * nearest(s.position)]),
                          moment=float(r[2 * nearest(s.position) + 1] * span)
                          if s.type == "fixed" else 0.0)
                 for s in sorted(data.supports, key=lambda s: s.position)]

    # Shear and moment come from statics to the left of a cut, not from the element forces.
    ups = [(q.position, q.force) for q in reactions]
    ups += [(p.position, -p.force) for p in data.point_loads]
    turns = [(q.position, q.moment) for q in reactions if q.moment]
    turns += [(m.position, m.moment) for m in data.moments]

    def cut(at: float) -> tuple[float, float]:
        shear = sum(force for a, force in ups if a < at)
        bending = sum(force * (at - a) for a, force in ups if a < at)
        bending -= sum(turn for a, turn in turns if a < at)
        for load in data.distributed_loads:
            t = min(at, load.end) - load.start
            if t > 0:
                last = load.start_value if load.end_value is None else load.end_value
                slope = (last - load.start_value) / (load.end - load.start)
                weight = load.start_value * t + slope * t * t / 2
                shear -= weight
                bending -= ((at - load.start) * weight
                            - load.start_value * t * t / 2 - slope * t**3 / 3)
        return shear, bending

    tiny = 1e-9 * span
    cuts: list[float] = []
    for a, b in pairwise(x):
        cuts += [a + tiny, b - tiny]
        if cut(a + tiny)[0] * cut(b - tiny)[0] < 0:
            cuts.append(float(brentq(lambda p: cut(p)[0], a + tiny, b - tiny)))
    forces = [(c, *cut(c)) for c in sorted(cuts)]
    sag, hog = max(forces, key=lambda c: c[2]), min(forces, key=lambda c: c[2])

    down = sum(p.force for p in data.point_loads)
    about = sum(p.force * p.position for p in data.point_loads) - sum(
        m.moment for m in data.moments)
    for d in data.distributed_loads:
        last, width = d.start_value if d.end_value is None else d.end_value, d.end - d.start
        down += (d.start_value + last) * width / 2
        about += (d.start_value + last) * width / 2 * d.start
        about += width**2 * (d.start_value + 2 * last) / 6
    size = sum(abs(q.force) for q in reactions) + abs(down) + abs(about) / span
    end_shear, end_moment = cut(span * (1 + 1e-9))

    deflect: list[float] | None = None
    if data.elastic_modulus and data.second_moment_of_area:
        scale = span**3 / (data.elastic_modulus * data.second_moment_of_area)
        deflect = [float(v) for v in u[::2] * scale]
    worst = int(np.argmax(np.abs(deflect))) if deflect else 0
    # Two points at each node keep the jumps under point loads and supports sharp.
    twice = [float(p) for p in np.repeat(x, 2)][1:-1]
    drawn = [cut(p + (tiny if i % 2 == 0 else -tiny)) for i, p in enumerate(twice)]
    signals = [Series(name="Shear force", unit="N", samples=[d[0] for d in drawn]),
               Series(name="Bending moment", unit="N*m", samples=[d[1] for d in drawn])]
    if deflect:
        signals.append(Series(name="Deflection", unit="m",
                              samples=[float(v) for v in np.repeat(deflect, 2)][1:-1]))
    peak = (sag[0], sag[2]) if sag[2] >= -hog[2] else (hog[0], hog[2])
    return ToolOutput(
        result=BeamResult(
            maximum_sagging_moment=max(0.0, sag[2]), maximum_sagging_position=sag[0],
            maximum_hogging_moment=min(0.0, hog[2]), maximum_hogging_position=hog[0],
            maximum_shear=max((c[1] for c in forces), key=abs),
            maximum_deflection=deflect[worst] if deflect else None,
            maximum_deflection_position=float(x[worst]) if deflect else None,
            reactions=reactions, position=twice, signals=signals),
        units={"maximum_sagging_moment": "N*m", "maximum_sagging_position": "m",
               "maximum_hogging_moment": "N*m", "maximum_hogging_position": "m",
               "maximum_shear": "N", "maximum_deflection": "m",
               "maximum_deflection_position": "m", "position": "m",
               "reactions.position": "m", "reactions.force": "N", "reactions.moment": "N*m"},
        method="Direct stiffness method with Euler-Bernoulli elements for the reactions and "
               "deflection, then statics for shear and moment",
        assumptions=["A straight beam with the same section throughout", "Small deflections in a "
                     "linear elastic material", "Shear deformation and self-weight are ignored",
                     "Sagging moment, upward force and upward deflection are positive"],
        warnings=["These are load effects only. Compare them with the resistances in your design "
                  "code, with its load factors."]
        + ([] if deflect else ["Give elastic_modulus and second_moment_of_area for deflection."]),
        checks=[agree("vertical_forces_balance", sum(q.force for q in reactions), down,
                      scale=size),
                agree("moments_balance",
                      sum(q.force * q.position + q.moment for q in reactions) / span,
                      about / span, scale=size),
                agree("shear_and_moment_close_at_the_far_end",
                      abs(end_shear) + abs(end_moment) / span, 0, scale=size)],
        working=_working(data, reactions, down, about, peak), provenance=SOLVED)


# --- frames and trusses --------------------------------------------------------------------------


class Node(Part):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,24}$")
    x: Annotated[float, SI("metre", "4 m")]
    y: Annotated[float, SI("metre", "3 m")]
    support: Literal["free", "pinned", "roller_x", "roller_y", "fixed"] = Field(
        default="free", description="roller_x slides along x, roller_y slides along y")
    force_x: Newtons = 0
    force_y: Newtons = Field(default=0, description="Positive upwards")
    moment: Moment = 0


class Member(Part):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,24}$")
    start: str
    end: str
    type: Literal["truss", "frame"] = "truss"
    elastic_modulus: Pascals = 200e9
    area: Area
    second_moment_of_area: Inertia | None = Field(default=None, description="For frame members")
    distributed_load: LineLoad = Field(
        default=0, description="Per metre of member, positive downwards. Frame members only")


class FrameInput(ToolInput):
    nodes: list[Node] = Field(min_length=2, max_length=100)
    members: list[Member] = Field(min_length=1, max_length=250)


class MemberForce(BaseModel):
    id: str
    axial_force: float
    axial_stress: float
    start_shear: float
    start_moment: float
    end_shear: float
    end_moment: float


class NodeResult(BaseModel):
    id: str
    displacement_x: float
    displacement_y: float
    rotation: float
    reaction_x: float
    reaction_y: float
    reaction_moment: float


class FrameResult(BaseModel):
    largest_tension: float
    largest_compression: float
    largest_displacement: float
    members: list[MemberForce]
    nodes: list[NodeResult]


HELD = {"free": (), "pinned": (0, 1), "roller_x": (1,), "roller_y": (0,), "fixed": (0, 1, 2)}


def analyze_frame(data: FrameInput, ctx: ToolContext) -> ToolOutput:
    index = {n.id: i for i, n in enumerate(data.nodes)}
    if len(index) != len(data.nodes):
        raise InvalidInputError("two nodes have the same id")
    if len({m.id for m in data.members}) != len(data.members):
        raise InvalidInputError("two members have the same id")
    size = 3 * len(data.nodes)
    k, f = np.zeros((size, size)), np.zeros(size)
    applied = np.array([v for n in data.nodes for v in (n.force_x, n.force_y, n.moment)])
    f += applied
    local: list[tuple[Member, list[int], np.ndarray, np.ndarray, np.ndarray]] = []
    span = 0.0
    for m in data.members:
        if m.start not in index or m.end not in index:
            raise InvalidInputError(f"member '{m.id}' uses a node that does not exist")
        a, b = data.nodes[index[m.start]], data.nodes[index[m.end]]
        length = float(np.hypot(b.x - a.x, b.y - a.y))
        if length <= 0:
            raise InvalidInputError(f"member '{m.id}' has no length")
        span = max(span, length)
        c, s = (b.x - a.x) / length, (b.y - a.y) / length
        axial = m.elastic_modulus * m.area / length
        ke = np.zeros((6, 6))
        ke[np.ix_([0, 3], [0, 3])] = axial * np.array([[1, -1], [-1, 1]])
        fe = np.zeros(6)
        if m.type == "frame":
            if m.second_moment_of_area is None:
                raise InvalidInputError(f"frame member '{m.id}' needs second_moment_of_area")
            ei, n = m.elastic_modulus * m.second_moment_of_area, length
            ke[np.ix_([1, 2, 4, 5], [1, 2, 4, 5])] = ei / n**3 * np.array(
                [[12, 6 * n, -12, 6 * n], [6 * n, 4 * n * n, -6 * n, 2 * n * n],
                 [-12, -6 * n, 12, -6 * n], [6 * n, 2 * n * n, -6 * n, 4 * n * n]])
            along, across = -m.distributed_load * s, -m.distributed_load * c
            fe[:] = [along * n / 2, across * n / 2, across * n * n / 12,
                     along * n / 2, across * n / 2, -across * n * n / 12]
        elif m.distributed_load:
            raise InvalidInputError(f"truss member '{m.id}' cannot carry a distributed load")
        t = np.zeros((6, 6))
        for o in (0, 3):
            t[o:o + 3, o:o + 3] = np.array([[c, s, 0.0], [-s, c, 0.0], [0.0, 0.0, 1.0]])
        at = [3 * index[m.start] + j for j in range(3)] + [3 * index[m.end] + j for j in range(3)]
        k[np.ix_(at, at)] += t.T @ ke @ t
        f[at] += t.T @ fe
        local.append((m, at, t, ke, fe))
    if not f.any():
        raise InvalidInputError("the structure has no load")
    held = {3 * i + j for i, n in enumerate(data.nodes) for j in HELD[n.support]}
    # A joint that only truss members meet has no rotation to solve for.
    loose = {i for i in range(2, size, 3) if k[i, i] == 0}
    if any(applied[i] for i in loose):
        raise InvalidInputError("a moment acts on a joint that only truss members meet")
    free = [i for i in range(size) if i not in held | loose]
    u = np.zeros(size)
    if free:
        kff = k[np.ix_(free, free)]
        weight = np.sqrt(np.diag(kff))
        if not (weight > 0).all():
            raise InvalidInputError("a node is not connected to anything")
        scaled = kff / np.outer(weight, weight)
        if np.linalg.cond(scaled) > 1e13:
            raise InvalidInputError("the structure is unstable: it can move without resistance. "
                                    "Add supports or bracing")
        u[free] = np.linalg.solve(scaled, f[free] / weight) / weight
    r = k @ u - f
    forces = []
    for m, at, t, ke, fe in local:
        q = ke @ (t @ u[at]) - fe
        pull = float(q[3] - q[0]) / 2 if m.type == "truss" else float(
            q[3] if abs(q[3]) > abs(q[0]) else -q[0])
        forces.append(MemberForce(id=m.id, axial_force=pull, axial_stress=pull / m.area,
                                  start_shear=float(q[1]), start_moment=float(q[2]),
                                  end_shear=float(q[4]), end_moment=float(q[5])))
    out = [NodeResult(id=n.id, displacement_x=float(u[3 * i]), displacement_y=float(u[3 * i + 1]),
                      rotation=float(u[3 * i + 2]),
                      reaction_x=float(r[3 * i]) if 3 * i in held else 0.0,
                      reaction_y=float(r[3 * i + 1]) if 3 * i + 1 in held else 0.0,
                      reaction_moment=float(r[3 * i + 2]) if 3 * i + 2 in held else 0.0)
           for i, n in enumerate(data.nodes)]
    # Balance the reactions against the loads as given, without the stiffness matrix.
    fx = sum(n.force_x + o.reaction_x for n, o in zip(data.nodes, out, strict=True))
    fy = sum(n.force_y + o.reaction_y for n, o in zip(data.nodes, out, strict=True))
    turn = sum(n.moment + o.reaction_moment + n.x * (n.force_y + o.reaction_y)
               - n.y * (n.force_x + o.reaction_x) for n, o in zip(data.nodes, out, strict=True))
    total = sum(abs(n.force_x) + abs(n.force_y) + abs(n.moment) / span
                + abs(o.reaction_x) + abs(o.reaction_y)
                for n, o in zip(data.nodes, out, strict=True))
    for m in data.members:
        a, b = data.nodes[index[m.start]], data.nodes[index[m.end]]
        weight_down = m.distributed_load * float(np.hypot(b.x - a.x, b.y - a.y))
        fy -= weight_down
        turn -= weight_down * (a.x + b.x) / 2
    reach = max(max(abs(n.x), abs(n.y)) for n in data.nodes) + span
    move: Callable[[NodeResult], float] = lambda o: float(  # noqa: E731
        np.hypot(o.displacement_x, o.displacement_y))
    compressed = [m.id for m in forces if m.axial_force < -1e-9 * total]
    return ToolOutput(
        result=FrameResult(largest_tension=max(0.0, *(m.axial_force for m in forces)),
                           largest_compression=min(0.0, *(m.axial_force for m in forces)),
                           largest_displacement=max(map(move, out)), members=forces, nodes=out),
        units={"largest_tension": "N", "largest_compression": "N", "largest_displacement": "m",
               "members.axial_force": "N", "members.axial_stress": "Pa",
               "members.start_shear": "N", "members.end_shear": "N",
               "members.start_moment": "N*m", "members.end_moment": "N*m",
               "nodes.displacement_x": "m", "nodes.displacement_y": "m", "nodes.rotation": "rad",
               "nodes.reaction_x": "N", "nodes.reaction_y": "N", "nodes.reaction_moment": "N*m"},
        method="Direct stiffness method for a plane frame or truss",
        assumptions=["Small displacements in a linear elastic material",
                     "Truss members carry axial force only. Frame joints are rigid",
                     "Tension is positive. Forces are in newtons and moments in newton metres",
                     "Self-weight is ignored"],
        warnings=["These are load effects only. Check strength and connections with your design "
                  "code."]
        + (["Buckling is not checked. Members in compression: "
            + ", ".join(compressed[:20])] if compressed else []),
        checks=[agree("horizontal_forces_balance", fx, 0, scale=total),
                agree("vertical_forces_balance", fy, 0, scale=total),
                agree("moments_balance", turn, 0, scale=total * reach)],
        provenance=SOLVED)
