import math

import pytest
from engimcp_sdk import convert, to_si


@pytest.mark.parametrize(("raw", "unit", "expected"), [
    (0.02, "ampere", 0.02), ("0.02", "ampere", 0.02), ("20 mA", "ampere", 0.02),
    ("20mA", "ampere", 0.02), ("4.7 kohm", "ohm", 4700), ("4.7 kΩ", "ohm", 4700),
    ("100nF", "farad", 1e-7), ("10 µF", "farad", 1e-5), ("10 μF", "farad", 1e-5),
    ("1e3 mV", "volt", 1), ("-5 V", "volt", -5), ("2 MHz", "hertz", 2e6),
])
def test_to_si(raw: object, unit: str, expected: float) -> None:
    assert to_si(raw, unit) == pytest.approx(expected, rel=1e-12)


@pytest.mark.parametrize("raw", [
    "20 V", "abc", "", True, None, [], float("nan"), float("inf"), "1e999", 10**400,
    "5 mA; import os", "5 __class__.__mro__", "5 A" + "*A" * 40, "5 A**99999999",
])
def test_to_si_rejects(raw: object) -> None:
    with pytest.raises(ValueError):
        to_si(raw, "ampere")


@pytest.mark.parametrize(("value", "a", "b", "expected"), [
    (1, "psi", "kPa", 6.894757293), (100, "degC", "degF", 212), (-40, "°C", "°F", -40),
    (0, "degC", "kelvin", 273.15), (1, "inch", "mm", 25.4), (1, "N*m", "J", 1),
    (60, "km/hour", "m/s", 50 / 3), (1, "hp", "W", 745.6998716), (1, "m^2", "cm^2", 1e4),
])
def test_convert(value: float, a: str, b: str, expected: float) -> None:
    assert math.isclose(convert(value, a, b), expected, rel_tol=1e-9)


@pytest.mark.parametrize(("a", "b"), [("metre", "second"), ("volt", "ampere"), ("nope", "m")])
def test_convert_rejects(a: str, b: str) -> None:
    with pytest.raises(ValueError):
        convert(1, a, b)
