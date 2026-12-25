"""Expression parsing without ``eval``.

SymPy's own string parser evaluates Python, so text from an MCP client must never reach it.
Both evaluators below walk Python's syntax tree and accept only the node types listed here.
"""

from __future__ import annotations

import ast
import math
from collections.abc import Callable, Mapping
from typing import Any

from engimcp_sdk import InvalidInputError

MAX_LENGTH = 1000
MAX_NODES = 300
CONSTANTS = {"pi": math.pi, "e": math.e}
FUNCTIONS: dict[str, Callable[..., float]] = {
    "sin": math.sin, "cos": math.cos, "tan": math.tan,
    "asin": math.asin, "acos": math.acos, "atan": math.atan, "atan2": math.atan2,
    "sinh": math.sinh, "cosh": math.cosh, "tanh": math.tanh,
    "sqrt": math.sqrt, "exp": math.exp, "log": math.log, "log10": math.log10, "abs": abs,
}
_TAKES_ANGLE = {"sin", "cos", "tan"}
_GIVES_ANGLE = {"asin", "acos", "atan", "atan2"}


def parse(text: str) -> ast.expr:
    if len(text) > MAX_LENGTH:
        raise InvalidInputError(f"the expression is longer than {MAX_LENGTH} characters")
    try:
        body = ast.parse(text.strip().replace("^", "**"), mode="eval").body
    except (SyntaxError, ValueError, RecursionError, MemoryError) as exc:
        raise InvalidInputError(f"'{text[:80]}' is not a valid expression") from exc
    if sum(1 for _ in ast.walk(body)) > MAX_NODES:
        raise InvalidInputError("the expression is too complex")
    return body


def names(tree: ast.expr) -> set[str]:
    called = {id(n.func) for n in ast.walk(tree) if isinstance(n, ast.Call)}
    found = {n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and id(n) not in called}
    return found - CONSTANTS.keys()


def _number(node: ast.Constant) -> int | float:
    if isinstance(node.value, bool) or not isinstance(node.value, int | float):
        raise InvalidInputError("only numbers are allowed as constants")
    return node.value


def _call(node: ast.Call) -> tuple[str, list[ast.expr]]:
    if not isinstance(node.func, ast.Name) or node.func.id not in FUNCTIONS:
        raise InvalidInputError(f"unknown function; allowed: {', '.join(sorted(FUNCTIONS))}")
    if node.keywords or any(isinstance(a, ast.Starred) for a in node.args):
        raise InvalidInputError("functions take plain arguments only")
    allowed = {"atan2": (2,), "log": (1, 2)}.get(node.func.id, (1,))
    if len(node.args) not in allowed:
        raise InvalidInputError(f"{node.func.id} was given {len(node.args)} arguments")
    return node.func.id, node.args


def evaluate(tree: ast.expr, variables: Mapping[str, float], degrees: bool = False) -> float:
    def walk(node: ast.expr) -> float:
        match node:
            case ast.Constant():
                return float(_number(node))
            case ast.Name(id=name):
                if name in variables:
                    return float(variables[name])
                if name in CONSTANTS:
                    return CONSTANTS[name]
                raise InvalidInputError(f"no value was given for '{name}'")
            case ast.UnaryOp(op=ast.USub(), operand=operand):
                return -walk(operand)
            case ast.UnaryOp(op=ast.UAdd(), operand=operand):
                return walk(operand)
            case ast.BinOp(left=left, op=op, right=right):
                a, b = walk(left), walk(right)
                match op:
                    case ast.Add():
                        return a + b
                    case ast.Sub():
                        return a - b
                    case ast.Mult():
                        return a * b
                    case ast.Div():
                        return a / b
                    case ast.Mod():
                        return math.fmod(a, b) if (a < 0) == (b < 0) else a - b * math.floor(a / b)
                    case ast.Pow():
                        return math.pow(a, b)
            case ast.Call():
                name, args = _call(node)
                values = [walk(a) for a in args]
                if degrees and name in _TAKES_ANGLE:
                    values = [math.radians(v) for v in values]
                out = float(FUNCTIONS[name](*values))
                return math.degrees(out) if degrees and name in _GIVES_ANGLE else out
        raise InvalidInputError(f"'{type(node).__name__}' is not allowed in an expression")

    try:
        value = walk(tree)
    except ZeroDivisionError as exc:
        raise InvalidInputError("division by zero") from exc
    except OverflowError as exc:
        raise InvalidInputError("the result is too large") from exc
    except ValueError as exc:
        raise InvalidInputError("the expression is undefined for these values") from exc
    if not math.isfinite(value):
        raise InvalidInputError("the result is not a finite number")
    return value


def to_sympy(tree: ast.expr, symbols: Mapping[str, Any]) -> Any:
    import sympy as sp

    functions = {
        "sin": sp.sin, "cos": sp.cos, "tan": sp.tan, "asin": sp.asin, "acos": sp.acos,
        "atan": sp.atan, "atan2": sp.atan2, "sinh": sp.sinh, "cosh": sp.cosh, "tanh": sp.tanh,
        "sqrt": sp.sqrt, "exp": sp.exp, "log": sp.log, "abs": sp.Abs,
        "log10": lambda x: sp.log(x, 10),
    }

    def walk(node: ast.expr) -> Any:
        match node:
            case ast.Constant():
                value = _number(node)
                # A decimal the user typed is exact: 0.1 means 1/10.
                return sp.Integer(value) if isinstance(value, int) else sp.Rational(repr(value))
            case ast.Name(id=name):
                if name in symbols:
                    return symbols[name]
                return {"pi": sp.pi, "e": sp.E}[name]
            case ast.UnaryOp(op=ast.USub(), operand=operand):
                return -walk(operand)
            case ast.UnaryOp(op=ast.UAdd(), operand=operand):
                return walk(operand)
            case ast.BinOp(left=left, op=op, right=right):
                a, b = walk(left), walk(right)
                match op:
                    case ast.Add():
                        return a + b
                    case ast.Sub():
                        return a - b
                    case ast.Mult():
                        return a * b
                    case ast.Div():
                        if b == 0:
                            raise InvalidInputError("division by zero")
                        return a / b
                    case ast.Pow():
                        if b.is_number and abs(b) > 1000:
                            raise InvalidInputError("exponents above 1000 are not supported")
                        return a**b
            case ast.Call():
                name, args = _call(node)
                return functions[name](*[walk(a) for a in args])
        raise InvalidInputError(f"'{type(node).__name__}' is not allowed in an expression")

    return walk(tree)
