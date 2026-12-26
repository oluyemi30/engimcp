"""The working behind a result: each formula, the numbers put into it, and what comes out."""

from __future__ import annotations

import re
from math import floor, isfinite, log10

from pydantic import BaseModel, Field

_NAME = re.compile(r"[^\W\d]\w*")
_FUNCTIONS = {"sqrt", "ln", "log10", "exp", "sin", "cos", "tan"}
_RAISED = str.maketrans("-0123456789", "⁻⁰¹²³⁴⁵⁶⁷⁸⁹")


class Step(BaseModel):
    """One line of working. All the numbers are in SI base units."""

    title: str
    formula: str
    numbers: str = Field(description="The formula with the values put in")
    value: float | None = None
    unit: str = ""
    meaning: str = ""


def _text(value: float) -> str:
    """Six figures, with a power of ten when the number is very large or very small."""
    if abs(value) < 1e-300 or 1e-3 <= abs(value) < 1e6 or not isfinite(value):
        out = f"{value:.6g}"
    else:
        power = floor(log10(abs(value)) / 3) * 3
        out = f"{value / 10**power:.6g}×10{str(power).translate(_RAISED)}"
        out = f"({out})"
    return f"({out})" if value < 0 and not out.startswith("(") else out


def step(title: str, formula: str, value: float, unit: str = "", *, meaning: str = "",
         **symbols: float) -> Step:
    """Write one step. The numbers line comes from the formula, so the two cannot disagree."""
    names = set(_NAME.findall(formula)) - _FUNCTIONS - {"π"}
    if names != set(symbols):
        raise ValueError(f"the symbols of '{formula}' do not match: {names ^ set(symbols)}")
    numbers = _NAME.sub(lambda m: _text(symbols[m[0]]) if m[0] in symbols else m[0], formula)
    return Step(title=title, formula=formula, numbers=numbers, value=value, unit=unit,
                meaning=meaning)
