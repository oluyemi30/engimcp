"""Curves and laboratory data."""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Annotated, Literal

import numpy as np
from engimcp_sdk import (
    Check,
    InvalidInputError,
    Origin,
    Provenance,
    Series,
    ToolContext,
    ToolInput,
    ToolOutput,
    agree,
    step,
)
from pydantic import BaseModel, Field

from .expressions import evaluate, parse

CALCULATED = Provenance(origin=Origin.CALCULATED, engine="engimcp-mathematics", version="0.3.0")
Finite = Annotated[float, Field(allow_inf_nan=False, ge=-1e100, le=1e100)]
Expression = Annotated[str, Field(min_length=1, max_length=1000)]
Variable = Annotated[str, Field(pattern=r"^[A-Za-z][A-Za-z0-9_]{0,31}$")]
Name = Annotated[str, Field(max_length=40)]
SAMPLES = 401


class FunctionInput(ToolInput):
    expression: Expression = Field(examples=["x**3 - 3*x"])
    variable: Variable = "x"
    lower: Finite = -10
    upper: Finite = 10


class Point(BaseModel):
    at: float
    value: float


class FunctionResult(BaseModel):
    lowest: Point
    highest: Point
    roots: list[float]
    turning_points: list[Point]
    axis: list[float]
    signals: list[Series]


def _refine(f: Callable[[float], float], a: float, b: float, sign: float) -> float:
    """Bisect for the change of sign of ``f`` between a and b."""
    for _ in range(80):
        mid = (a + b) / 2
        if f(mid) * sign > 0:
            a = mid
        else:
            b = mid
    return (a + b) / 2


def analyze_function(data: FunctionInput, ctx: ToolContext) -> ToolOutput:
    if data.lower >= data.upper:
        raise InvalidInputError("lower must be below upper")
    tree = parse(data.expression)
    x = np.linspace(data.lower, data.upper, SAMPLES)

    def f(at: float) -> float:
        return evaluate(tree, {data.variable: at})

    y = []
    for at in x:
        try:
            y.append(f(float(at)))
        except InvalidInputError as exc:
            raise InvalidInputError(f"there is no value at {data.variable} = {at:.6g}: "
                                    f"{exc.message}. Choose another range") from exc
    gap = (data.upper - data.lower) / (SAMPLES - 1)
    size = max(map(abs, y)) or 1.0

    def slope(at: float) -> float:
        h = gap * 1e-3
        return (f(min(at + h, data.upper)) - f(max(at - h, data.lower))) / (
            min(at + h, data.upper) - max(at - h, data.lower))

    slopes = [slope(float(at)) for at in x]
    quiet = 1e-9 * size / gap  # rounding noise of a flat curve
    slopes = [0.0 if abs(v) < quiet else v for v in slopes]
    roots, turns = [float(a) for a, v in zip(x, y, strict=True) if v == 0], []
    for i in range(SAMPLES - 1):
        here, there = float(x[i]), float(x[i + 1])
        if y[i] * y[i + 1] < 0:
            found = _refine(f, here, there, math.copysign(1, y[i]))
            if abs(f(found)) < 1e-6 * size:  # otherwise the curve jumps here
                roots.append(found)
        if slopes[i] * slopes[i + 1] < 0:
            flat = _refine(slope, here, there, math.copysign(1, slopes[i]))
            if abs(slope(flat)) < 1e-3 * size / gap:
                turns.append(Point(at=flat, value=f(flat)))
        elif i and slopes[i] == 0 and slopes[i - 1] * slopes[i + 1] < 0:
            turns.append(Point(at=here, value=y[i]))
    roots = sorted(roots)[:50]
    every = [*turns, Point(at=data.lower, value=y[0]), Point(at=data.upper, value=y[-1])]
    every += [Point(at=float(a), value=v) for a, v in zip(x, y, strict=True)]
    low, high = min(every, key=lambda p: p.value), max(every, key=lambda p: p.value)
    return ToolOutput(
        result=FunctionResult(
            lowest=low, highest=high, roots=roots, turning_points=turns[:50], axis=x.tolist(),
            signals=[Series(name=data.expression, unit="", samples=y),
                     Series(name="Slope", unit="", samples=slopes)]),
        method=f"{SAMPLES} points along the range, with roots and turning points refined by "
               "bisection",
        assumptions=["Angles are in radians, and log is the natural logarithm"],
        warnings=["Features narrower than one part in 400 of the range can be missed."],
        checks=[Check(name="roots_give_zero", passed=all(abs(f(r)) < 1e-6 * size for r in roots)),
                Check(name="curve_is_flat_at_turning_points", passed=all(
                    abs(slope(p.at)) <= 1e-3 * size / gap for p in turns))],
        provenance=CALCULATED)


class DataInput(ToolInput):
    x: list[Finite] = Field(min_length=3, max_length=5000)
    y: list[Finite] = Field(min_length=3, max_length=5000)
    x_name: Name = "x"
    y_name: Name = "y"
    fit: Literal["line", "quadratic", "cubic", "exponential", "power"] = "line"
    theory: Expression | None = Field(default=None, examples=["2*x + 1"],
                                      description="What y should be, written with x")


class DataResult(BaseModel):
    equation: str
    r_squared: float
    mean: float
    standard_deviation: float
    lowest: float
    highest: float
    coefficients: list[float]
    typical_error: float = Field(description="Root mean square distance from the fitted curve")
    unusual_points: list[Point]
    typical_error_from_theory: float | None
    largest_error_from_theory: float | None
    axis: list[float]
    signals: list[Series]


def _written(kind: str, c: list[float]) -> str:
    if kind == "exponential":
        return f"y = {c[0]:.6g} × e^({c[1]:.6g} x)"
    if kind == "power":
        return f"y = {c[0]:.6g} × x^{c[1]:.6g}"
    top, out = len(c) - 1, ""
    for i, v in enumerate(c):
        term = f"{abs(v):.6g}" + ("" if i == top else " x" if i == top - 1 else
                                  " x" + {2: "²", 3: "³"}[top - i])
        out += (("-" if v < 0 else "") if not out else " - " if v < 0 else " + ") + term
    return f"y = {out}"


def analyze_data(data: DataInput, ctx: ToolContext) -> ToolOutput:
    if len(data.x) != len(data.y):
        raise InvalidInputError(f"x has {len(data.x)} values and y has {len(data.y)}: give pairs")
    order = np.argsort(data.x, kind="stable")
    x, y = np.array(data.x)[order], np.array(data.y)[order]
    degree = {"line": 1, "quadratic": 2, "cubic": 3}.get(data.fit)
    if len(np.unique(x)) <= (degree or 1):
        raise InvalidInputError("there are too few different x values for this curve")
    if degree:
        middle, half = float(x.mean()), float(np.ptp(x)) / 2
        near = np.polyfit((x - middle) / half, y, degree)  # scaled, so that it stays accurate
        fitted = np.polyval(near, (x - middle) / half)
        back = np.poly1d(near)(np.poly1d([1 / half, -middle / half]))
        coefficients = [0.0] * (degree + 1 - len(back.coeffs)) + [float(v) for v in back.coeffs]
    else:
        if (y <= 0).any() or (data.fit == "power" and (x <= 0).any()):
            raise InvalidInputError("this curve needs values above zero")
        along = np.log(x) if data.fit == "power" else x
        rate, start = np.polyfit(along, np.log(y), 1)
        coefficients = [float(np.exp(start)), float(rate)]
        fitted = coefficients[0] * np.exp(rate * along)
    off = y - fitted
    spread = float(((y - y.mean()) ** 2).sum())
    r2 = 1 - float((off**2).sum()) / spread if spread else 1.0
    rms = float(np.sqrt((off**2).mean()))
    noise = 1.4826 * float(np.median(np.abs(off - np.median(off))))
    size = float(np.abs(y).max()) or 1.0
    odd = [Point(at=float(a), value=float(b)) for a, b, o in zip(x, y, off, strict=True)
           if abs(o) > 3.5 * noise and abs(o) > 1e-9 * size][:50]
    signals = [Series(name=f"{data.y_name}, measured", unit="", samples=y.tolist()),
               Series(name="Fitted curve", unit="", samples=fitted.tolist())]
    theory_rms = theory_worst = None
    if data.theory:
        tree = parse(data.theory)
        wanted = np.array([evaluate(tree, {"x": float(a)}) for a in x])
        theory_rms = float(np.sqrt(((y - wanted) ** 2).mean()))
        theory_worst = float(np.abs(y - wanted).max())
        signals.append(Series(name="Theory", unit="", samples=wanted.tolist()))
    warnings = []
    if len(x) < 8:
        warnings.append("With so few points, a good fit can be luck.")
    if r2 < 0.9:
        warnings.append("The curve explains the data poorly. Try another kind, or look for a "
                        "problem in the measurement.")
    if odd:
        warnings.append("Some points lie far from the curve. Check them, but do not delete them "
                        "only because they do not fit.")
    checks = []
    if degree:
        checks.append(agree("differences_from_the_curve_cancel", float(off.sum()), 0,
                            scale=size * len(x)))
        checks.append(Check(name="equation_gives_the_fitted_curve", passed=bool(np.allclose(
            np.polyval(coefficients, x), fitted, rtol=1e-5, atol=1e-5 * size))))
    working = []
    if data.fit == "line":
        n, sx, sy = len(x), float(x.sum()), float(y.sum())
        sxy, sxx = float((x * y).sum()), float((x * x).sum())
        if abs(n * sxx - sx * sx) > 1e-6 * n * sxx:  # else the printed figures are too few
            working = [step("Slope", "(n × Sxy - Sx × Sy) / (n × Sxx - Sx^2)", coefficients[0],
                            "", n=n, Sxy=sxy, Sx=sx, Sy=sy, Sxx=sxx,
                            meaning="S means the sum over all the points."),
                       step("Where the line crosses x = 0", "(Sy - m × Sx) / n", coefficients[1],
                            "", Sy=sy, m=coefficients[0], Sx=sx, n=n)]
    return ToolOutput(
        result=DataResult(
            equation=_written(data.fit, coefficients), r_squared=r2, mean=float(y.mean()),
            standard_deviation=float(y.std(ddof=1)), lowest=float(y.min()),
            highest=float(y.max()), coefficients=coefficients, typical_error=rms,
            unusual_points=odd, typical_error_from_theory=theory_rms,
            largest_error_from_theory=theory_worst, axis=x.tolist(), signals=signals),
        method="Least squares" + ("" if degree else " on the logarithms"),
        assumptions=["The error is in y, not in x", "The points are independent",
                     "An unusual point is more than 3.5 robust standard deviations from the curve"],
        warnings=warnings, checks=checks, working=working, provenance=CALCULATED)
