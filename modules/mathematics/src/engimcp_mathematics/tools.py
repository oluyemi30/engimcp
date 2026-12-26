"""Mathematics tools."""

from __future__ import annotations

import math
from typing import Annotated, Any, Literal

import numpy as np
from engimcp_sdk import (
    Check,
    InvalidInputError,
    Origin,
    Provenance,
    ToolContext,
    ToolInput,
    ToolOutput,
    ToolSpec,
    convert,
)
from pydantic import BaseModel, Field

from . import data as d
from .expressions import evaluate, names, parse, to_sympy

Finite = Annotated[float, Field(allow_inf_nan=False)]
Expression = Annotated[str, Field(min_length=1, max_length=1000)]
Variable = Annotated[str, Field(pattern=r"^[A-Za-z][A-Za-z0-9_]{0,31}$")]
Row = Annotated[list[Finite], Field(min_length=1, max_length=50)]
Matrix = Annotated[list[Row], Field(min_length=1, max_length=50)]


def _calculated(engine: str = "engimcp-mathematics", version: str = "0.3.0") -> Provenance:
    return Provenance(origin=Origin.CALCULATED, engine=engine, version=version)


# --- units -------------------------------------------------------------------------------------


class ConvertInput(ToolInput):
    value: Finite
    from_unit: str = Field(min_length=1, max_length=64, examples=["psi"])
    to_unit: str = Field(min_length=1, max_length=64, examples=["kPa"])


class ConvertResult(BaseModel):
    value: float
    unit: str


def convert_units(data: ConvertInput, ctx: ToolContext) -> ToolOutput:
    import pint

    try:
        value = convert(data.value, data.from_unit, data.to_unit)
        back = convert(value, data.to_unit, data.from_unit)
    except ValueError as exc:
        raise InvalidInputError(str(exc)) from exc
    return ToolOutput(
        result=ConvertResult(value=value, unit=data.to_unit),
        units={"value": data.to_unit},
        method=f"{data.from_unit} converted to {data.to_unit} using the Pint unit registry",
        checks=[Check(name="round_trip", detail="converting back gives the input",
                      passed=math.isclose(back, data.value, rel_tol=1e-9, abs_tol=1e-9))],
        provenance=_calculated("pint", pint.__version__),
    )


# --- numeric expressions -----------------------------------------------------------------------


class ExpressionInput(ToolInput):
    expression: Expression = Field(examples=["sqrt(a**2 + b**2)"])
    variables: dict[str, Finite] = Field(default_factory=dict, max_length=50)
    angle_unit: Literal["radian", "degree"] = "radian"


class NumberResult(BaseModel):
    value: float


def calculate_expression(data: ExpressionInput, ctx: ToolContext) -> ToolOutput:
    value = evaluate(parse(data.expression), data.variables, data.angle_unit == "degree")
    return ToolOutput(
        result=NumberResult(value=value),
        method=f"Double-precision evaluation of {data.expression}",
        assumptions=[f"Angles are in {data.angle_unit}s", "log is the natural logarithm"],
        provenance=_calculated(),
    )


# --- symbolic ----------------------------------------------------------------------------------


class SymbolicInput(ToolInput):
    operation: Literal["simplify", "expand", "factor", "differentiate", "integrate"]
    expression: Expression = Field(examples=["x**2 * sin(x)"])
    variable: Variable = "x"
    lower: Expression | None = Field(default=None, description="Lower limit, for integrate only")
    upper: Expression | None = Field(default=None, description="Upper limit, for integrate only")


class SymbolicResult(BaseModel):
    expression: str
    latex: str
    numeric_value: float | None = None


def _symbols(*trees: Any) -> dict[str, Any]:
    import sympy as sp

    # Symbols are real: engineering quantities are, and it keeps results in the expected form.
    return {n: sp.Symbol(n, real=True) for t in trees for n in names(t)}


def _agree(a: Any, b: Any, symbols: dict[str, Any]) -> bool | None:
    """Compare two expressions at fixed sample points. None means no point was usable."""
    used = 0
    for shift in (0.37, 0.81, 1.43, 2.19, 3.07):
        point = {s: shift + 0.29 * i for i, s in enumerate(symbols.values())}
        try:
            x, y = complex(a.evalf(30, subs=point)), complex(b.evalf(30, subs=point))
        except (TypeError, ValueError, OverflowError):
            continue
        if not all(map(math.isfinite, (x.real, x.imag, y.real, y.imag))):
            continue
        used += 1
        if abs(x - y) > 1e-7 * max(1.0, abs(x), abs(y)):
            return False
    return True if used else None


def calculate_symbolic(data: SymbolicInput, ctx: ToolContext) -> ToolOutput:
    import sympy as sp

    tree = parse(data.expression)
    symbols = _symbols(tree)
    x = symbols.setdefault(data.variable, sp.Symbol(data.variable, real=True))
    source = to_sympy(tree, symbols)
    checks: list[Check] = []
    assumptions = ["All symbols are real"]
    numeric: float | None = None
    limits = (data.lower, data.upper)
    if any(limits) and (data.operation != "integrate" or not all(limits)):
        raise InvalidInputError("give both 'lower' and 'upper', and only with 'integrate'")

    if data.operation == "integrate":
        if data.lower and data.upper:
            low, high = (to_sympy(parse(t), _symbols(parse(t))) for t in (data.lower, data.upper))
            out = sp.integrate(source, (x, low, high))
        else:
            out = sp.integrate(source, x)
            assumptions.append("The constant of integration is omitted")
        if out.has(sp.Integral):
            raise InvalidInputError(
                "no closed form was found; use calculate_numerical_integral instead")
        if not data.lower:
            same, name = _agree(sp.diff(out, x), source, symbols), "derivative_matches_integrand"
        else:
            same, name = None, ""
            if out.is_number and source.free_symbols <= {x}:
                from scipy.integrate import quad

                value, error = quad(sp.lambdify(x, source, "math"), float(low), float(high))
                same = abs(value - float(out)) <= max(1e-6 * max(1, abs(value)), 10 * error)
                name = "numerical_integration_agrees"
    else:
        out = {"simplify": sp.simplify, "expand": sp.expand, "factor": sp.factor,
               "differentiate": lambda s: sp.diff(s, x)}[data.operation](source)
        if data.operation == "differentiate":
            h = sp.Rational(1, 10**8)
            same = _agree(out, (source.subs(x, x + h) - source.subs(x, x - h)) / (2 * h), symbols)
            name = "finite_difference_agrees"
        else:
            same, name = _agree(out, source, symbols), "equal_at_sample_points"
    warnings = []
    if same is None:
        warnings.append("No independent numerical check was possible for this expression")
    else:
        checks.append(Check(name=name, passed=same))
    if out.is_number and out.is_real:
        numeric = float(out)
        if not math.isfinite(numeric):
            numeric = None
            warnings.append("The result is not finite")
    return ToolOutput(
        result=SymbolicResult(expression=str(out), latex=sp.latex(out), numeric_value=numeric),
        method=f"Symbolic {data.operation} with SymPy", assumptions=assumptions, checks=checks,
        warnings=warnings, provenance=_calculated("sympy", sp.__version__),
    )


class SolveInput(ToolInput):
    equation: Expression = Field(examples=["x**2 - 5*x + 6 = 0"])
    variable: Variable = "x"


class Solution(BaseModel):
    exact: str
    numeric: str


class SolveResult(BaseModel):
    solutions: list[Solution]


def calculate_equation_solution(data: SolveInput, ctx: ToolContext) -> ToolOutput:
    import sympy as sp

    sides = data.equation.split("=")
    if len(sides) > 2:
        raise InvalidInputError("write one equation with a single '='")
    trees = [parse(s) for s in sides]
    if data.variable not in set().union(*map(names, trees)):
        raise InvalidInputError(f"'{data.variable}' does not appear in the equation")
    symbols = {n: sp.Symbol(n) for t in trees for n in names(t)}
    left, *rest = [to_sympy(t, symbols) for t in trees]
    equation = left - (rest[0] if rest else 0)
    try:
        found = sp.solve(equation, symbols[data.variable])
    except NotImplementedError as exc:
        raise InvalidInputError("SymPy cannot solve this equation; try calculate_numerical_root"
                                ) from exc
    if len(found) > 100:
        raise InvalidInputError("the equation has too many solutions to list")
    results = [_agree(equation.subs(symbols[data.variable], s), sp.Integer(0),
                      {k: v for k, v in symbols.items() if k != data.variable}) for s in found]
    return ToolOutput(
        result=SolveResult(solutions=[Solution(exact=str(s), numeric=str(s.evalf(12)))
                                      for s in found]),
        method=f"Solved for {data.variable} with SymPy",
        assumptions=["Solutions may be complex"],
        warnings=[] if found else ["No solution was found. This is not proof that none exists."],
        checks=[Check(name=f"substitution_{i + 1}", passed=r)
                for i, r in enumerate(results) if r is not None],
        provenance=_calculated("sympy", sp.__version__),
    )


# --- numerical methods -------------------------------------------------------------------------


class RootInput(ToolInput):
    expression: Expression = Field(description="f(x), whose root is wanted",
                                   examples=["cos(x) - x"])
    variable: Variable = "x"
    lower: Finite
    upper: Finite


class RootResult(BaseModel):
    root: float
    residual: float
    iterations: int


def calculate_numerical_root(data: RootInput, ctx: ToolContext) -> ToolOutput:
    import scipy
    from scipy.optimize import brentq

    tree = parse(data.expression)

    def f(x: float) -> float:
        return evaluate(tree, {data.variable: x})

    a, b = f(data.lower), f(data.upper)
    if data.lower >= data.upper or a * b > 0:
        raise InvalidInputError("lower must be below upper, and f must change sign between them")
    root, info = brentq(f, data.lower, data.upper, full_output=True, xtol=1e-12, maxiter=200)
    residual = f(root)
    step = max(abs(root), 1.0) * 1e-9
    try:
        jump = abs(f(root + step) - f(root - step))
    except InvalidInputError:
        jump = math.inf
    scale = max(abs(a), abs(b), 1e-300)
    good = abs(residual) <= 1e-6 * scale and jump < scale
    return ToolOutput(
        result=RootResult(root=float(root), residual=residual, iterations=int(info.iterations)),
        method="Brent's method", assumptions=["f is continuous on the interval"],
        warnings=[] if good else ["f is not close to zero here: this is likely a discontinuity, "
                                  "not a root"],
        checks=[Check(name="residual_near_zero", passed=good, detail=f"f(root) = {residual:.3g}")],
        provenance=_calculated("scipy", scipy.__version__),
    )


class IntegralInput(ToolInput):
    expression: Expression = Field(examples=["exp(-x**2)"])
    variable: Variable = "x"
    lower: Finite
    upper: Finite


class IntegralResult(BaseModel):
    value: float
    estimated_error: float


def calculate_numerical_integral(data: IntegralInput, ctx: ToolContext) -> ToolOutput:
    import scipy
    from scipy.integrate import quad

    tree = parse(data.expression)
    out = quad(lambda x: evaluate(tree, {data.variable: x}), data.lower, data.upper,
               limit=200, full_output=1)
    value, error = float(out[0]), float(out[1])
    good = len(out) == 3 and error <= 1e-6 * max(1.0, abs(value))
    return ToolOutput(
        result=IntegralResult(value=value, estimated_error=error),
        method="Adaptive Gauss-Kronrod quadrature (QUADPACK)",
        warnings=[] if good else ["The integral did not converge well. Treat it as approximate."],
        checks=[Check(name="converged", passed=good, detail=f"error estimate {error:.3g}")],
        provenance=_calculated("scipy", scipy.__version__),
    )


# --- matrices ----------------------------------------------------------------------------------


class MatrixInput(ToolInput):
    operation: Literal["determinant", "inverse", "transpose", "rank", "eigenvalues", "multiply",
                       "solve"]
    a: Matrix
    b: Matrix | None = Field(default=None, description="Second matrix, for multiply (A x B) and "
                                                       "solve (A x X = B)")


class ComplexNumber(BaseModel):
    real: float
    imaginary: float


class MatrixResult(BaseModel):
    matrix: list[list[float]] | None = None
    scalar: float | None = None
    eigenvalues: list[ComplexNumber] | None = None


def calculate_matrix(data: MatrixInput, ctx: ToolContext) -> ToolOutput:
    def load(rows: list[list[float]], label: str) -> Any:
        if len({len(r) for r in rows}) != 1:
            raise InvalidInputError(f"the rows of {label} have different lengths")
        return np.array(rows, dtype=float)

    a, op = load(data.a, "a"), data.operation
    two = op in ("multiply", "solve")
    if two != (data.b is not None):
        raise InvalidInputError(f"'{op}' needs {'both a and b' if two else 'only a'}")
    if op not in ("transpose", "rank", "multiply") and a.shape[0] != a.shape[1]:
        raise InvalidInputError(f"'{op}' needs a square matrix")
    warnings: list[str] = []
    checks: list[Check] = []
    result = MatrixResult()

    def as_rows(m: Any) -> list[list[float]]:
        if not np.isfinite(m).all():
            raise InvalidInputError("the result is not finite")
        return [[float(v) for v in row] for row in m]

    if op in ("inverse", "solve"):
        condition = float(np.linalg.cond(a))
        if not math.isfinite(condition) or condition > 1e15:
            raise InvalidInputError("the matrix is singular, so there is no unique answer")
        if condition > 1e10:
            warnings.append(f"The matrix is ill-conditioned ({condition:.2g}). "
                            "Expect reduced accuracy.")
    with np.errstate(all="ignore"):
        if op == "determinant":
            result.scalar = float(np.linalg.det(a))
            if not math.isfinite(result.scalar):
                raise InvalidInputError("the determinant is too large")
        elif op == "rank":
            result.scalar = float(np.linalg.matrix_rank(a))
        elif op == "transpose":
            result.matrix = as_rows(a.T)
        elif op == "eigenvalues":
            values = np.linalg.eigvals(a)
            result.eigenvalues = [ComplexNumber(real=float(v.real), imaginary=float(v.imag))
                                  for v in values]
            checks.append(Check(name="sum_equals_trace", passed=bool(
                abs(values.sum() - np.trace(a)) <= 1e-8 * max(1.0, float(np.abs(a).max())
                                                              * len(a)))))
        else:
            b = np.eye(len(a)) if op == "inverse" else load(data.b or [], "b")
            if op == "multiply":
                if a.shape[1] != b.shape[0]:
                    raise InvalidInputError("the columns of a must match the rows of b")
                result.matrix = as_rows(a @ b)
            else:
                if a.shape[0] != b.shape[0]:
                    raise InvalidInputError("a and b must have the same number of rows")
                x = np.linalg.solve(a, b)
                result.matrix = as_rows(x)
                error = float(np.abs(a @ x - b).max())
                scale = float(np.abs(a).max() * np.abs(x).max() + np.abs(b).max()) or 1.0
                checks.append(Check(name="residual_near_zero", passed=error <= 1e-9 * scale,
                                    detail=f"largest residual {error:.3g}"))
    return ToolOutput(
        result=result, method=f"NumPy double-precision {op}", warnings=warnings, checks=checks,
        provenance=_calculated("numpy", np.__version__),
    )


TOOLS = (
    ToolSpec("convert_units", "Convert units",
             "Convert a value between units, for example psi to kPa or degC to degF. "
             "Rejects conversions between different dimensions.",
             ConvertInput, ConvertResult, convert_units,
             limitations=("Temperatures convert as absolute readings, not as differences.",)),
    ToolSpec("calculate_expression", "Evaluate an expression",
             "Evaluate an arithmetic or trigonometric expression numerically with named variables.",
             ExpressionInput, NumberResult, calculate_expression),
    ToolSpec("calculate_symbolic", "Symbolic algebra and calculus",
             "Simplify, expand, factor, differentiate or integrate an expression exactly. "
             "Give lower and upper for a definite integral.",
             SymbolicInput, SymbolicResult, calculate_symbolic, timeout_seconds=20, isolated=True),
    ToolSpec("calculate_equation_solution", "Solve an equation",
             "Solve one equation exactly for one variable, for example 'x**2 - 5*x + 6 = 0'.",
             SolveInput, SolveResult, calculate_equation_solution, timeout_seconds=20,
             isolated=True),
    ToolSpec("calculate_numerical_root", "Find a root numerically",
             "Find where f(x) = 0 inside an interval on which f changes sign.",
             RootInput, RootResult, calculate_numerical_root,
             limitations=("Finds one root, even when the interval holds several.",)),
    ToolSpec("calculate_numerical_integral", "Integrate numerically",
             "Integrate f(x) between two finite limits, with an error estimate.",
             IntegralInput, IntegralResult, calculate_numerical_integral),
    ToolSpec("calculate_matrix", "Matrix operations",
             "Determinant, inverse, transpose, rank, eigenvalues, product, or solve A X = B. "
             "Up to 50 by 50.",
             MatrixInput, MatrixResult, calculate_matrix),
    ToolSpec("analyze_function", "Plot a function",
             "Curve and slope of a function over a range, with its roots and turning points.",
             d.FunctionInput, d.FunctionResult, d.analyze_function),
    ToolSpec("analyze_data", "Analyse measurements",
             "Fit a curve to laboratory data, find unusual points, and compare with theory.",
             d.DataInput, d.DataResult, d.analyze_data),
)
