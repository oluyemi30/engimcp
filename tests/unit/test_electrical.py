import math

import pytest

from ..conftest import Run, refused, succeed

HOME = [{"name": "Lights", "power": "10 W", "quantity": 6, "hours": 5},
        {"name": "Fridge", "power": "150 W", "hours": 8},
        {"name": "Fans", "power": "60 W", "quantity": 2, "hours": 10}]


async def test_solar_by_hand(run: Run) -> None:
    out = await succeed(run, "calculate_solar_system", loads=HOME, sun_hours=4.5)
    assert out["daily_energy"] == 300 + 1200 + 1200
    # 2700 / 0.9 = 3000 Wh from the battery; 3000 / (4.5 x 0.75) = 889 W of panels.
    assert out["panel_power_needed"] == pytest.approx(3000 / 3.375)
    assert out["panels"] == 3
    # 3000 / (0.5 x 24) = 250 Ah: two strings of two 12 V, 200 Ah batteries.
    assert out["battery_capacity_needed"] == pytest.approx(250)
    assert (out["battery_strings"], out["batteries_in_series"], out["batteries"]) == (2, 2, 4)
    assert out["inverter_power"] == pytest.approx(1.25 * (60 + 150 + 120))
    assert out["controller_current"] == pytest.approx(1.25 * 1200 / 24)
    assert out["total_price"] is None


async def test_solar_uses_only_the_given_prices(run: Run) -> None:
    result = await run("calculate_solar_system", loads=HOME, sun_hours=4.5,
                       prices={"panel": 100, "battery": 200, "inverter": 300, "controller": 40,
                               "other": 5})
    assert result.result is not None
    assert result.result["total_price"] == 3 * 100 + 4 * 200 + 345
    assert result.units["total_price"] == "NGN"
    assert "add up to the system voltage" in await refused(
        run, "calculate_solar_system", loads=HOME, sun_hours=4, system_voltage=12,
        battery_voltage=24)
    exact = await succeed(run, "calculate_solar_system", sun_hours=5, system_efficiency=0.8,
                          inverter_efficiency=1, panel_power=100,
                          loads=[{"power": 100, "hours": 12}])
    assert exact["panels"] == 3  # 1200 / 4 = 300 W exactly, not one panel more


async def test_cable(run: Run) -> None:
    out = await succeed(run, "calculate_cable", current=32, length=40,
                        conductor_temperature=20)
    least = 2 * 32 * 40 * 0.017241 / (0.03 * 230)
    assert out["smallest_size"] == pytest.approx(least)  # 6.4 mm2
    assert out["size"] == 10
    assert out["voltage_drop"] == pytest.approx(2 * 32 * 40 * 0.017241 / 10)
    three = await succeed(run, "calculate_cable", current=32, length=40, voltage=400,
                          system="three_phase", size=6, conductor_temperature=20)
    assert three["voltage_drop"] == pytest.approx(math.sqrt(3) * 32 * 40 * 0.017241 / 6)
    assert three["power_lost"] == pytest.approx(3 * 32**2 * 40 * 0.017241 / 6)
    thin = await run("calculate_cable", current=32, length=40, size=2.5)
    assert any("above your limit" in w for w in thin.warnings)
    assert any("overheating" in w for w in thin.warnings)
    assert "higher voltage" in await refused(run, "calculate_cable", current=400, length=500)
    assert "too thin" in await refused(run, "calculate_cable", current=400, length=500, size=1)


async def test_ac_power(run: Run) -> None:
    out = await succeed(run, "calculate_ac_power", voltage=400, power="30 kW", power_factor=0.75,
                        system="three_phase", target_power_factor=0.95)
    assert out["current"] == pytest.approx(30000 / (math.sqrt(3) * 400 * 0.75))
    assert out["apparent_power"] == pytest.approx(40000)
    assert out["reactive_power"] == pytest.approx(math.sqrt(40000**2 - 30000**2))
    assert out["correction_power"] == pytest.approx(16597, rel=1e-3)
    assert out["corrected_current"] < out["current"]
    pure = await succeed(run, "calculate_ac_power", voltage=230, current=10, power_factor=1)
    assert pure["reactive_power"] == pytest.approx(0, abs=1e-3)
    assert "above the present one" in await refused(
        run, "calculate_ac_power", voltage=230, current=10, target_power_factor=0.5)


async def test_transformer(run: Run) -> None:
    out = await succeed(run, "calculate_transformer", rating="100 kVA", primary_voltage="11 kV",
                        secondary_voltage="415 V", iron_loss=300, copper_loss=1500,
                        impedance_percent=4)
    assert out["primary_current"] == pytest.approx(5.249, abs=1e-3)
    assert out["secondary_current"] == pytest.approx(139.1, abs=0.05)
    assert out["efficiency_percent"] == pytest.approx(100 * 80000 / 81800)
    assert out["best_load_share"] == pytest.approx(math.sqrt(0.2))
    assert out["short_circuit_current"] == pytest.approx(25 * out["secondary_current"])
