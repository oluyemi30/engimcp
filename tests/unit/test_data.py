import math

import pytest

from ..conftest import Run, refused, succeed


async def test_a_cubic(run: Run) -> None:
    out = await succeed(run, "analyze_function", expression="x**3 - 3*x", lower=-3, upper=3)
    assert out["roots"] == pytest.approx([-math.sqrt(3), 0, math.sqrt(3)], abs=1e-6)
    assert [p["at"] for p in out["turning_points"]] == pytest.approx([-1, 1], abs=1e-4)
    assert [p["value"] for p in out["turning_points"]] == pytest.approx([2, -2], abs=1e-6)
    assert out["highest"] == {"at": 3, "value": pytest.approx(18)}


async def test_curves_that_are_awkward(run: Run) -> None:
    flat = await succeed(run, "analyze_function", expression="sin(x)**2 + cos(x)**2")
    assert flat["turning_points"] == [] and flat["roots"] == []
    wave = await succeed(run, "analyze_function", expression="sin(x)", lower=0.1, upper=9)
    assert wave["roots"] == pytest.approx([math.pi, 2 * math.pi], abs=1e-6)
    assert len(wave["turning_points"]) == 3
    jump = await succeed(run, "analyze_function", expression="1/x", lower=-1.01, upper=1)
    assert jump["roots"] == []  # it changes sign without passing zero
    assert "no value at" in await refused(run, "analyze_function", expression="sqrt(x)")
    assert "below" in await refused(run, "analyze_function", expression="x", lower=1, upper=1)


async def test_fits_find_the_curve(run: Run) -> None:
    x = [0.5 * i for i in range(1, 13)]
    cases = {"line": ([3, -2], lambda v: 3 * v - 2),
             "quadratic": ([2, 0, 1], lambda v: 2 * v * v + 1),
             "cubic": ([1, -1, 0, 4], lambda v: v**3 - v * v + 4),
             "exponential": ([5, -0.4], lambda v: 5 * math.exp(-0.4 * v)),
             "power": ([2, 1.5], lambda v: 2 * v**1.5)}
    for fit, (wanted, curve) in cases.items():
        out = await succeed(run, "analyze_data", x=x, y=[curve(v) for v in x], fit=fit)
        assert out["coefficients"] == pytest.approx(wanted, abs=1e-6), fit
        assert out["r_squared"] == pytest.approx(1)
        assert out["unusual_points"] == []


async def test_a_bad_reading_is_found(run: Run) -> None:
    x = [float(i) for i in range(12)]
    y = [2 * v + 1 + (0.05 if v % 2 else -0.05) for v in x]
    y[7] = 30
    out = await succeed(run, "analyze_data", x=x[::-1], y=y[::-1], theory="2*x + 1")
    assert [p["at"] for p in out["unusual_points"]] == [7]
    assert out["largest_error_from_theory"] == pytest.approx(15)
    assert out["axis"] == x


async def test_large_offsets_stay_accurate(run: Run) -> None:
    x = [2000.0 + i for i in range(30)]
    out = await succeed(run, "analyze_data", x=x, y=[(v - 2010) ** 2 for v in x], fit="quadratic")
    assert out["typical_error"] < 1e-6


async def test_data_mistakes(run: Run) -> None:
    assert "give pairs" in await refused(run, "analyze_data", x=[1, 2, 3], y=[1, 2, 3, 4])
    assert "too few" in await refused(run, "analyze_data", x=[1, 1, 1], y=[1, 2, 3])
    assert "above zero" in await refused(run, "analyze_data", x=[1, 2, 3], y=[1, -2, 3],
                                         fit="exponential")
