import math

import pytest

from ..conftest import Run, refused, succeed


async def test_turbulent_pipe_flow_matches_the_moody_chart(run: Run) -> None:
    # Re = 1e5 and e/D = 0.001 read 0.0222 on the Moody chart.
    out = await succeed(run, "calculate_pipe_flow", diameter=0.1, length=100, roughness=1e-4,
                        density=1000, viscosity=1e-3, flow_rate=math.pi * 0.01 / 4 * 1.0)
    assert out["reynolds_number"] == pytest.approx(1e5)
    assert out["friction_factor"] == pytest.approx(0.0222, abs=1e-4)
    assert out["pressure_drop"] == pytest.approx(out["friction_factor"] * 1000 * 500)
    assert out["pump_power"] == pytest.approx(out["pressure_drop"] * math.pi * 0.01 / 4 / 0.7)


async def test_laminar_pipe_flow(run: Run) -> None:
    out = await succeed(run, "calculate_pipe_flow", diameter="10 mm", length=1, viscosity=0.1,
                        density=900, flow_rate="10 mL/s", rise=2)
    assert out["regime"] == "laminar"
    assert out["friction_head"] * 900 * 9.80665 == pytest.approx(
        128 * 0.1 * 1e-5 / (math.pi * 1e-8))
    assert out["total_head"] == pytest.approx(out["friction_head"] + 2)


async def test_wall(run: Run) -> None:
    out = await succeed(run, "calculate_wall_heat_loss", inside_temperature="20 degC",
                        outside_temperature=0, area=10, inside_coefficient=10,
                        outside_coefficient=20, layers=[
                            {"name": "brick", "thickness": "100 mm", "conductivity": 0.5},
                            {"name": "insulation", "thickness": "100 mm", "conductivity": 0.04}])
    assert out["total_resistance"] == pytest.approx(0.1 + 0.2 + 2.5 + 0.05)
    assert out["heat_flow"] == pytest.approx(200 / 2.85)
    assert out["surface_temperatures"][-1] == pytest.approx(20 / 2.85 * 0.05)
    warm = await succeed(run, "calculate_wall_heat_loss", inside_temperature="293.15 kelvin",
                         outside_temperature="32 degF", layers=[{"thickness": 1,
                                                                 "conductivity": 1}])
    assert warm["surface_temperatures"][0] < 20


async def test_heat_exchanger(run: Run) -> None:
    given = {"hot_inlet": 100, "hot_outlet": 60, "cold_inlet": 20, "cold_outlet": 50,
             "heat_duty": "50 kW", "overall_coefficient": 800}
    out = await succeed(run, "calculate_heat_exchanger", **given)
    assert out["log_mean_temperature_difference"] == pytest.approx(10 / math.log(5 / 4))
    assert out["area"] == pytest.approx(50000 / 800 / 44.814, rel=1e-4)
    other = await succeed(run, "calculate_heat_exchanger", arrangement="parallel_flow", **given)
    assert other["area"] > out["area"]
    even = await succeed(run, "calculate_heat_exchanger", **{**given, "cold_outlet": 60})
    assert even["log_mean_temperature_difference"] == pytest.approx(40)
    assert "cross" in await refused(run, "calculate_heat_exchanger", arrangement="parallel_flow",
                                    **{**given, "cold_outlet": 70})


async def test_mach_2_matches_the_naca_tables(run: Run) -> None:
    out = await succeed(run, "calculate_compressible_flow", mach_number=2)
    assert (out["pressure_ratio"], out["temperature_ratio"], out["area_ratio"]) == pytest.approx(
        (0.1278, 0.5556, 1.6875), rel=1e-3)
    shock = out["normal_shock"]
    assert (shock["downstream_mach"], shock["pressure_ratio"], shock["temperature_ratio"],
            shock["stagnation_pressure_ratio"]) == pytest.approx(
                (0.5774, 4.5, 1.6875, 0.7209), rel=1e-3)
    assert (await succeed(run, "calculate_compressible_flow", mach_number=0.5))[
        "normal_shock"] is None


@pytest.mark.parametrize(("reactor", "order", "expected"), [
    ("stirred_tank", 1, 0.5), ("plug_flow", 1, 1 - math.exp(-1)), ("batch", 1, 1 - math.exp(-1)),
    ("stirred_tank", 2, (3 - math.sqrt(5)) / 2), ("plug_flow", 2, 0.5)])
async def test_reactors(run: Run, reactor: str, order: int, expected: float) -> None:
    given = {"reactor": reactor, "order": order, "inlet_concentration": 100,
             "rate_constant": 0.01 if order == 1 else 1e-4}
    out = await succeed(run, "calculate_reactor", residence_time=100, flow_rate=0.002, **given)
    assert out["conversion"] == pytest.approx(expected)
    assert out["volume"] == pytest.approx(0.2)
    back = await succeed(run, "calculate_reactor", conversion=out["conversion"], **given)
    assert back["residence_time"] == pytest.approx(100)
