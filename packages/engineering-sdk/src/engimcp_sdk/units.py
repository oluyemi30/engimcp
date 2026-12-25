"""Quantities: accept a plain SI number or a string with a unit, and store SI.

A field marked ``SI("ampere")`` turns ``0.02``, ``"0.02"`` and ``"20 mA"`` into ``0.02``.
A string with the wrong dimension is rejected, which catches the most common
mistake an AI client makes with engineering tools.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import pint
from pydantic_core import core_schema

_NUMBER = re.compile(r"^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d{1,3})?)\s*(.*?)\s*$", re.S)
# Unit names, products, quotients and small integer powers. Nothing else reaches pint's parser.
_UNIT = re.compile(r"^[A-Za-zµμΩΩ°%_]+(?:\^-?\d|\*\*-?\d)?"
                   r"(?:\s*[*/·]\s*[A-Za-zµμΩΩ°%_]+(?:\^-?\d|\*\*-?\d)?){0,7}$")


@lru_cache(maxsize=1)
def registry() -> pint.UnitRegistry:
    return pint.UnitRegistry(autoconvert_offset_to_baseunit=False)


def parse_unit(text: str) -> pint.Unit:
    text = text.strip()
    if len(text) > 64 or not _UNIT.match(text):
        raise ValueError(f"'{text[:64]}' is not a supported unit expression")
    clean = text.replace("Ω", "ohm").replace("Ω", "ohm").replace("μ", "µ").replace("·", "*")
    clean = clean.replace("°C", "degC").replace("°F", "degF")
    try:
        return registry().parse_units(clean)
    except (pint.errors.PintError, AttributeError, KeyError, TypeError, ValueError) as exc:
        raise ValueError(f"unknown unit '{text}'") from exc


def convert(value: float, source: str, target: str) -> float:
    source_unit, target_unit = parse_unit(source), parse_unit(target)
    try:
        result = float(registry().Quantity(value, source_unit).to(target_unit).magnitude)
    except pint.errors.DimensionalityError as exc:
        raise ValueError(
            f"cannot convert '{source}' ({exc.dim1 or 'dimensionless'}) "
            f"to '{target}' ({exc.dim2 or 'dimensionless'})"
        ) from exc
    except pint.errors.PintError as exc:
        raise ValueError(f"cannot convert '{source}' to '{target}': {exc}") from exc
    except OverflowError as exc:
        raise ValueError("the converted value is too large") from exc
    if not math.isfinite(result):
        raise ValueError("the converted value is not finite")
    return result


def to_si(raw: Any, unit: str) -> float:
    if isinstance(raw, bool) or not isinstance(raw, int | float | str):
        raise ValueError(f"expected a number in {unit}, or a string with a unit")
    if isinstance(raw, str):
        match = _NUMBER.match(raw[:128])
        if not match:
            raise ValueError(f"'{raw[:64]}' is not a number with an optional unit")
        value = float(match.group(1))
        if match.group(2):
            value = convert(value, match.group(2), unit)
    else:
        try:
            value = float(raw)
        except OverflowError as exc:
            raise ValueError("the value is too large") from exc
    if not math.isfinite(value):
        raise ValueError("the value must be finite")
    return value


@dataclass(frozen=True)
class SI:
    """Marks a float as a quantity: ``Annotated[float, SI("ampere", "20 mA", gt=0)]``.

    The field accepts a plain number in ``unit`` or a string such as ``"20 mA"``.
    """

    unit: str
    example: str = ""
    gt: float | None = None
    ge: float | None = None

    def __get_pydantic_core_schema__(self, source: Any, handler: Any) -> core_schema.CoreSchema:
        return core_schema.no_info_before_validator_function(
            lambda raw: to_si(raw, self.unit),
            core_schema.float_schema(gt=self.gt, ge=self.ge, allow_inf_nan=False))

    def __get_pydantic_json_schema__(self, schema: Any, handler: Any) -> dict[str, Any]:
        hint = f"Number in {self.unit}, or a string with a unit"
        number: dict[str, Any] = {"type": "number"}
        if self.gt is not None:
            number["exclusiveMinimum"] = self.gt
        if self.ge is not None:
            number["minimum"] = self.ge
        return {"anyOf": [number, {"type": "string", "maxLength": 128}],
                "description": f'{hint} such as "{self.example}"' if self.example else hint,
                "x-unit": self.unit}
