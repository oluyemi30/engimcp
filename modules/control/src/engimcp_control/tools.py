"""Transfer functions, feedback and robot arms."""

from __future__ import annotations

import math
from typing import Annotated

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
from pydantic import BaseModel, ConfigDict, Field
from scipy import signal
from scipy.optimize import brentq

CALCULATED = Provenance(origin=Origin.CALCULATED, engine="engimcp-control", version="0.3.0")
Coefficients = Annotated[list[float], Field(min_length=1, max_length=11)]


class LoopInput(ToolInput):
    numerator: Coefficients = Field(description="Of the plant, highest power of s first",
                                    examples=["[1]"])
    denominator: Coefficients = Field(description="Of the plant, highest power of s first",
                                      examples=["[1, 3, 2]"])
    feedback: bool = Field(default=False, description="Close the loop with unity feedback")
    proportional_gain: float = 1
    integral_gain: float = 0
    derivative_gain: float = 0
    duration: Annotated[float, SI("second", "10 s", gt=0)] | None = None


class Pole(BaseModel):
    real: float
    imaginary: float


class LoopResult(BaseModel):
    stable: bool
    steady_state: float | None
    overshoot_percent: float | None
    rise_time: float | None
    settling_time: float | None
    gain_margin_db: float | None
    phase_margin: float | None
    poles: list[Pole]
    zeros: list[Pole]
    time: list[float]
    signals: list[Series]


def _trim(values: list[float], name: str) -> np.ndarray:
    out = np.trim_zeros(np.array(values, dtype=float), "f")
    if not out.size or not np.isfinite(out).all():
        raise InvalidInputError(f"the {name} needs a coefficient that is not zero")
    return out


def _margins(num: np.ndarray, den: np.ndarray) -> tuple[float | None, float | None]:
    """Gain margin in dB and phase margin in degrees, from the open loop."""
    corners = np.abs(np.concatenate([np.roots(num), np.roots(den)]))
    corners = corners[corners > 1e-9]
    low, high = (corners.min(), corners.max()) if corners.size else (1.0, 1.0)
    w = np.logspace(math.log10(low) - 4, math.log10(high) + 4, 6000)

    def at(x: float) -> complex:
        return complex(np.polyval(num, 1j * x) / np.polyval(den, 1j * x))

    values = np.polyval(num, 1j * w) / np.polyval(den, 1j * w)
    gains, phases = [], []
    imag, size = values.imag, np.abs(values)
    for i in np.nonzero(imag[:-1] * imag[1:] < 0)[0]:
        x = float(brentq(lambda v: at(v).imag, w[i], w[i + 1]))
        if at(x).real < 0:
            gains.append(-20 * math.log10(abs(at(x).real)))
    for i in np.nonzero((size[:-1] - 1) * (size[1:] - 1) < 0)[0]:
        x = float(brentq(lambda v: abs(at(v)) - 1, w[i], w[i + 1]))
        phases.append((math.degrees(np.angle(at(x))) + 360) % 360 - 180)
    return min(gains, key=abs, default=None), min(phases, key=abs, default=None)


def analyze_control_system(data: LoopInput, ctx: ToolContext) -> ToolOutput:
    num, den = _trim(data.numerator, "numerator"), _trim(data.denominator, "denominator")
    if data.integral_gain or data.derivative_gain:
        num = np.polymul(num, [data.derivative_gain, data.proportional_gain, data.integral_gain])
        den = np.polymul(den, [1, 0])
    else:
        num = num * data.proportional_gain
    num = _trim(num.tolist(), "numerator")
    if len(num) > len(den):
        raise InvalidInputError("the numerator must not have a higher power of s than the "
                                "denominator")
    open_num, open_den = num, den
    if data.feedback:
        den = _trim(np.polyadd(den, num).tolist(), "closed loop")
    try:
        poles, zeros = np.roots(den), np.roots(num)
    except np.linalg.LinAlgError as exc:
        raise InvalidInputError("the coefficients are too far apart in size") from exc
    reach = float(np.abs(poles).max()) if poles.size else 1.0
    if reach > 1e30:  # beyond this the step response exhausts memory instead of failing
        raise InvalidInputError("the coefficients are too far apart in size")
    stable = bool((poles.real < -1e-9 * max(reach, 1e-12)).all())
    slowest = float(np.abs(poles.real).min()) if stable and poles.size else 0.0
    length = data.duration or (8 / slowest if slowest else 20 / max(reach, 1e-9))
    if length * reach > 1e5:
        raise InvalidInputError("the system has very fast and very slow parts. Give a shorter "
                                "duration")
    t = np.linspace(0, length, 1500)
    try:
        _, y = signal.step((num, den), T=t)
    except (ValueError, np.linalg.LinAlgError) as exc:
        raise InvalidInputError("the response could not be calculated") from exc
    keep = np.abs(y) < 1e12 if np.isfinite(y).all() else np.isfinite(y) & (np.abs(y) < 1e12)
    if not keep.all():
        t, y = t[: int(np.argmin(keep))], y[: int(np.argmin(keep))]
    final = over = rise = settle = None
    checks = [Check(name="poles_satisfy_the_characteristic_equation", passed=bool(
        (np.abs(np.polyval(den, poles)) <= 1e-6 * np.polyval(np.abs(den), np.abs(poles))).all()))]
    warnings = []
    if stable:
        final = float(num[-1] / den[-1]) if len(num) and den[-1] else 0.0
        if final:
            scaled = y / final
            over = max(0.0, float(scaled.max() - 1) * 100)
            outside = np.nonzero(np.abs(scaled - 1) > 0.02)[0]
            if outside.size and outside[-1] + 1 < len(t):
                settle = float(t[outside[-1] + 1])
            above = scaled >= 0.9
            if above.any() and (scaled >= 0.1).any():
                rise = float(t[int(np.argmax(above))] - t[int(np.argmax(scaled >= 0.1))])
            if data.duration is None:
                checks.append(agree("response_reaches_the_dc_gain", float(y[-1]), final,
                                    tolerance=0.01))
    else:
        warnings.append("The system is not stable, so its output does not settle.")
    gain_margin = phase_margin = None
    if data.feedback:
        gain_margin, phase_margin = _margins(open_num, open_den)
        if stable and phase_margin is not None and phase_margin < 30:
            warnings.append("The phase margin is below 30 degrees: expect ringing.")
    thin = slice(None, None, max(1, len(t) // 400))
    return ToolOutput(
        result=LoopResult(
            stable=stable, steady_state=final, overshoot_percent=over, rise_time=rise,
            settling_time=settle, gain_margin_db=gain_margin, phase_margin=phase_margin,
            poles=[Pole(real=float(p.real), imaginary=float(p.imag)) for p in poles],
            zeros=[Pole(real=float(p.real), imaginary=float(p.imag)) for p in zeros],
            time=t[thin].tolist(),
            signals=[Series(name="Step response", unit="", samples=y[thin].tolist())]),
        units={"rise_time": "s", "settling_time": "s", "phase_margin": "deg", "time": "s",
               "overshoot_percent": "%", "gain_margin_db": "dB"},
        method="Poles of the transfer function, and the response to a unit step"
               + (", with unity feedback" if data.feedback else ""),
        assumptions=["A linear system that does not change with time",
                     "Rise time is from 10 to 90 percent, and settling is to within 2 percent",
                     *(["The derivative has no filter"] if data.derivative_gain else [])],
        warnings=[*warnings, "Actuator limits, delay and noise are not included."], checks=checks,
        provenance=CALCULATED)


class Joint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    angle: float = Field(default=0, description="Joint angle theta in degrees")
    offset: Annotated[float, SI("metre", "0 m")] = Field(default=0, description="Offset d")
    length: Annotated[float, SI("metre", "300 mm")] = Field(default=0, description="Length a")
    twist: float = Field(default=0, description="Link twist alpha in degrees")


class ArmInput(ToolInput):
    joints: list[Joint] = Field(min_length=1, max_length=12)


class ArmResult(BaseModel):
    x: float
    y: float
    z: float
    reach: float
    roll: float
    pitch: float
    yaw: float
    transform: list[list[float]]


def calculate_arm_position(data: ArmInput, ctx: ToolContext) -> ToolOutput:
    pose = np.eye(4)
    for j in data.joints:
        ct, st = math.cos(math.radians(j.angle)), math.sin(math.radians(j.angle))
        ca, sa = math.cos(math.radians(j.twist)), math.sin(math.radians(j.twist))
        pose = pose @ np.array([[ct, -st * ca, st * sa, j.length * ct],
                                [st, ct * ca, -ct * sa, j.length * st],
                                [0, sa, ca, j.offset], [0, 0, 0, 1]])
    turn, spot = pose[:3, :3], pose[:3, 3]
    pitch = math.atan2(-turn[2, 0], math.hypot(turn[0, 0], turn[1, 0]))
    locked = abs(math.cos(pitch)) < 1e-9
    roll = 0.0 if locked else math.atan2(turn[2, 1], turn[2, 2])
    yaw = math.atan2(-turn[0, 1], turn[1, 1]) if locked else math.atan2(turn[1, 0], turn[0, 0])
    return ToolOutput(
        result=ArmResult(x=float(spot[0]), y=float(spot[1]), z=float(spot[2]),
                         reach=float(np.linalg.norm(spot)), roll=math.degrees(roll),
                         pitch=math.degrees(pitch), yaw=math.degrees(yaw),
                         transform=pose.tolist()),
        units={"x": "m", "y": "m", "z": "m", "reach": "m", "roll": "deg", "pitch": "deg",
               "yaw": "deg"},
        method="Product of the standard Denavit-Hartenberg transforms",
        assumptions=["Rigid links. Angles are yaw, then pitch, then roll"],
        warnings=["Roll and yaw cannot be told apart in this pose, so roll is set to 0."]
        if locked else [],
        checks=[agree("rotation_is_orthogonal", float(np.linalg.det(turn)), 1),
                Check(name="reach_is_within_the_links", passed=float(np.linalg.norm(spot))
                      <= sum(math.hypot(j.length, j.offset) for j in data.joints) + 1e-9)],
        provenance=CALCULATED)


class PlanarInput(ToolInput):
    first_link: Annotated[float, SI("metre", "300 mm", gt=0)]
    second_link: Annotated[float, SI("metre", "250 mm", gt=0)]
    x: Annotated[float, SI("metre", "350 mm")]
    y: Annotated[float, SI("metre", "200 mm")]


class Angles(BaseModel):
    shoulder: float
    elbow: float


class PlanarResult(BaseModel):
    elbow_down: Angles
    elbow_up: Angles
    distance: float


def calculate_arm_angles(data: PlanarInput, ctx: ToolContext) -> ToolOutput:
    a, b, far = data.first_link, data.second_link, math.hypot(data.x, data.y)
    if far > (a + b) * (1 + 1e-12) or far < abs(a - b) * (1 - 1e-12) or far == 0:
        raise InvalidInputError(f"the arm cannot reach that point: it must be {abs(a - b):.4g} to "
                                f"{a + b:.4g} m from the shoulder")
    bend = math.acos(max(-1.0, min(1.0, (far**2 - a**2 - b**2) / (2 * a * b))))

    def solve(elbow: float) -> Angles:
        shoulder = math.atan2(data.y, data.x) - math.atan2(b * math.sin(elbow),
                                                          a + b * math.cos(elbow))
        return Angles(shoulder=math.degrees(shoulder), elbow=math.degrees(elbow))

    def miss(angles: Angles) -> float:
        s, e = math.radians(angles.shoulder), math.radians(angles.elbow)
        return math.hypot(a * math.cos(s) + b * math.cos(s + e) - data.x,
                          a * math.sin(s) + b * math.sin(s + e) - data.y)

    down, up = solve(bend), solve(-bend)
    return ToolOutput(
        result=PlanarResult(elbow_down=down, elbow_up=up, distance=far),
        units={"elbow_down": "deg", "elbow_up": "deg", "distance": "m"},
        method="Cosine rule for a two-link planar arm",
        assumptions=["The elbow angle is measured from the first link"],
        warnings=["The arm is almost straight or folded, where small moves need fast joints."]
        if abs(math.sin(bend)) < 0.05 else [],
        checks=[Check(name=f"{n}_reaches_the_point", passed=miss(s) <= 1e-7 * (a + b))
                for n, s in (("elbow_down", down), ("elbow_up", up))],
        working=[
            step("Distance to the point", "sqrt(x^2 + y^2)", far, "m", x=data.x, y=data.y),
            step("Cosine of the elbow angle", "(r^2 - a^2 - b^2) / (2 × a × b)",
                 (far**2 - a**2 - b**2) / (2 * a * b), "", r=far, a=a, b=b,
                 meaning="The cosine rule for the triangle of shoulder, elbow and hand. The elbow "
                         "can bend either way, so there are two answers.")],
        provenance=CALCULATED)


TOOLS = (
    ToolSpec("analyze_control_system", "Control system",
             "Stability, poles, margins and step response of a transfer function, with an optional "
             "PID controller and feedback.",
             LoopInput, LoopResult, analyze_control_system, isolated=True, timeout_seconds=20),
    ToolSpec("calculate_arm_position", "Robot arm position",
             "Position and orientation of a robot arm from its joint angles.",
             ArmInput, ArmResult, calculate_arm_position),
    ToolSpec("calculate_arm_angles", "Robot arm joint angles",
             "Both joint solutions that bring a two-link arm to a point.",
             PlanarInput, PlanarResult, calculate_arm_angles),
)
