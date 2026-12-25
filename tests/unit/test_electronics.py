import math

import pytest

from ..conftest import Run, refused, succeed


async def test_the_led_example_from_the_specification(run: Run) -> None:
    out = await succeed(run, "calculate_resistor_value", supply_voltage=12,
                        led_forward_voltage=2, led_current="20 mA")
    assert out["resistance"] == pytest.approx(500)
    assert out["resistor_power"] == pytest.approx(0.2)
    assert out["standard_resistance"] == 510
    assert out["current_with_standard_resistance"] == pytest.approx(10 / 510)
    assert out["suggested_minimum_power_rating"] == 0.5


@pytest.mark.parametrize(("series", "expected"), [("E6", 680), ("E12", 560), ("E24", 510)])
async def test_standard_series(run: Run, series: str, expected: float) -> None:
    out = await succeed(run, "calculate_resistor_value", supply_voltage=12, led_forward_voltage=2,
                        led_current=0.02, series=series)
    assert out["standard_resistance"] == expected


@pytest.mark.parametrize(("supply", "current", "expected"), [
    (12, 0.01, 1000), (3, 0.01, 100), (2.95, 0.01, 100), (12, 1, 10), (2.5, 1, 0.51),
])
async def test_standard_value_at_decade_edges(run: Run, supply: float, current: float,
                                              expected: float) -> None:
    out = await succeed(run, "calculate_resistor_value", supply_voltage=supply,
                        led_forward_voltage=2, led_current=current)
    assert out["standard_resistance"] == pytest.approx(expected)


async def test_led_errors(run: Run) -> None:
    async def message(**kw: object) -> str:
        base = {"supply_voltage": 12, "led_forward_voltage": 2, "led_current": 0.02}
        return await refused(run, "calculate_resistor_value", **{**base, **kw})
    assert "above the total LED voltage" in await message(supply_voltage=2)
    assert "above the total LED voltage" in await message(leds_in_series=6)
    assert "led_current" in await message(led_current=0)
    assert "cannot convert" in await message(led_current="20 V")
    assert "colour" in await message(colour="red")


async def test_ohms_law(run: Run) -> None:
    for given in ({"voltage": 10, "current": 2}, {"voltage": 10, "resistance": 5},
                  {"current": 2, "resistance": 5}):
        out = await succeed(run, "calculate_ohms_law", **given)
        assert out == {"voltage": 10, "current": 2, "resistance": 5, "power": 20}
        assert (await succeed(run, "calculate_electrical_power", **given))["power"] == 20
    await refused(run, "calculate_ohms_law", voltage=1)
    await refused(run, "calculate_ohms_law", voltage=1, current=1, resistance=1)
    await refused(run, "calculate_ohms_law", voltage=1, current=0)
    await refused(run, "calculate_ohms_law", voltage=1, resistance=0)
    await refused(run, "calculate_ohms_law", voltage=1e300, resistance=1e-300)


async def test_divider(run: Run) -> None:
    out = await succeed(run, "calculate_voltage_divider", input_voltage=12, r1=1000, r2=1000)
    assert out["output_voltage"] == 6
    result = await run("calculate_voltage_divider", input_voltage=12, r1=1000, r2=1000,
                       load_resistance=1000)
    assert result.result and result.result["output_voltage"] == pytest.approx(4)
    assert "33.3%" in result.warnings[0]


async def test_networks_and_capacitors(run: Run) -> None:
    out = await succeed(run, "calculate_resistor_network", connection="parallel",
                        resistances=[100, "100 ohm", 50])
    assert out["equivalent_resistance"] == pytest.approx(25)
    out = await succeed(run, "calculate_resistor_network", connection="series",
                        resistances=[100, 50])
    assert out["equivalent_resistance"] == 150
    out = await succeed(run, "calculate_capacitor", capacitance="1 uF", voltage=10,
                        frequency="1 kHz")
    assert out["charge"] == pytest.approx(1e-5)
    assert out["energy"] == pytest.approx(5e-5)
    assert out["reactance"] == pytest.approx(159.15494309)


async def test_rc(run: Run) -> None:
    out = await succeed(run, "calculate_rc_circuit", resistance="1 kohm", capacitance="1 uF",
                        supply_voltage=5, time="1 ms")
    assert out["time_constant"] == pytest.approx(1e-3)
    assert out["cutoff_frequency"] == pytest.approx(159.15494309)
    assert out["capacitor_voltage"] == pytest.approx(5 * (1 - math.exp(-1)))
    out = await succeed(run, "calculate_rc_circuit", resistance=1000, capacitance=1e-6,
                        supply_voltage=5, time=1e-3, mode="discharging")
    assert out["capacitor_voltage"] == pytest.approx(5 * math.exp(-1))
    await refused(run, "calculate_rc_circuit", resistance=1000, capacitance=1e-6, time=1)


def r(name: str, a: str, b: str, ohms: float) -> dict:
    return {"type": "resistor", "id": name, "positive": a, "negative": b, "resistance": ohms}


def v(name: str, a: str, b: str, volts: float) -> dict:
    return {"type": "voltage_source", "id": name, "positive": a, "negative": b, "voltage": volts}


async def test_wheatstone_bridge(run: Run) -> None:
    out = await succeed(run, "analyze_circuit", components=[
        v("V1", "top", "gnd", 10), r("R1", "top", "a", 100), r("R2", "a", "0", 200),
        r("R3", "top", "b", 300), r("R4", "b", "0", 100), r("R5", "a", "b", 50)])
    a, b = out["node_voltages"]["a"], out["node_voltages"]["b"]
    # Kirchhoff's current law at both middle nodes, written out by hand.
    assert (10 - a) / 100 == pytest.approx(a / 200 + (a - b) / 50)
    assert (10 - b) / 300 == pytest.approx(b / 100 + (b - a) / 50)


async def test_superposition_of_sources(run: Run) -> None:
    source = {"type": "current_source", "id": "I1", "positive": "a", "negative": "0",
              "current": "10 mA"}
    out = await succeed(run, "analyze_circuit", components=[
        v("V1", "in", "0", 5), r("R1", "in", "a", 1000), r("R2", "a", "0", 1000), source])
    assert out["node_voltages"]["a"] == pytest.approx(2.5 + 5)
    states = {e["id"]: e for e in out["elements"]}
    assert states["I1"]["power"] == pytest.approx(-0.075)
    assert states["V1"]["current"] == pytest.approx(2.5e-3)


async def test_widely_spread_values(run: Run) -> None:
    out = await succeed(run, "analyze_circuit", components=[
        v("V1", "in", "0", 1), r("R1", "in", "a", 1e9), r("R2", "a", "b", 1e-3),
        r("R3", "b", "0", 1e9)])
    assert out["node_voltages"]["a"] == pytest.approx(0.5)


@pytest.mark.parametrize(("parts", "text"), [
    ([v("V1", "a", "b", 1), r("R1", "a", "b", 1)], "ground"),
    ([v("V1", "a", "0", 1), r("R1", "a", "b", 1)], "only one connection"),
    ([v("V1", "a", "0", 1), r("v1", "a", "0", 1)], "unique"),
    ([v("V1", "a", "0", 1), v("V2", "a", "0", 2)], "no unique solution"),
    ([v("V1", "a", "0", 1), r("R1", "a", "0", 1), r("R2", "c", "d", 1), r("R3", "c", "d", 1)],
     "no unique solution"),
    ([v("V1", "a", "0", 1), r("R1", "a", "a", 1)], "same node"),
])
async def test_bad_circuits(run: Run, parts: list, text: str) -> None:
    assert text in await refused(run, "analyze_circuit", components=parts)
