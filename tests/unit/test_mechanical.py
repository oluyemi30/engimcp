import math

import pytest

from ..conftest import Run, refused, succeed


async def test_stress_state(run: Run) -> None:
    out = await succeed(run, "calculate_stress_state", normal_x="80 MPa", normal_y="20 MPa",
                        shear_xy="40 MPa", yield_strength="250 MPa")
    # Mohr's circle: centre 50, radius 50.
    assert (out["principal_1"], out["principal_3"]) == pytest.approx((100e6, 0), abs=1)
    assert out["von_mises_stress"] == pytest.approx(100e6)
    shear = await succeed(run, "calculate_stress_state", normal_x=0, shear_xy="10 MPa",
                          yield_strength="100 MPa")
    assert shear["safety_factor_von_mises"] == pytest.approx(10 / math.sqrt(3))
    assert shear["safety_factor_tresca"] == pytest.approx(5)


async def test_shaft_sizing_round_trip(run: Run) -> None:
    load = {"torque": 300, "bending_moment": 200, "yield_strength": "350 MPa"}
    sized = await succeed(run, "calculate_shaft", safety_factor=2.5, **load)
    assert sized["diameter"] == pytest.approx(
        (16 * 2.5 / (math.pi * 350e6) * math.sqrt(4 * 200**2 + 3 * 300**2)) ** (1 / 3))
    back = await succeed(run, "calculate_shaft", diameter=sized["diameter"], **load)
    assert back["safety_factor"] == pytest.approx(2.5)
    pure = await succeed(run, "calculate_shaft", torque=1000, diameter="50 mm",
                         yield_strength="350 MPa", shear_modulus="80 GPa")
    assert pure["shear_stress"] == pytest.approx(16 * 1000 / (math.pi * 0.05**3))
    assert pure["twist_per_metre"] == pytest.approx(1.167, rel=1e-3)
    assert "solid shaft" in await refused(run, "calculate_shaft", inner_diameter=0.01, **load)


async def test_fatigue(run: Run) -> None:
    out = await succeed(run, "calculate_fatigue", maximum_stress="150 MPa", minimum_stress="50 MPa",
                        endurance_limit="200 MPa", ultimate_strength="500 MPa",
                        yield_strength="400 MPa")
    assert out["safety_factor_goodman"] == pytest.approx(1 / (50 / 200 + 100 / 500))
    assert out["safety_factor_soderberg"] == pytest.approx(2)
    assert out["infinite_life_expected"]


async def test_spring(run: Run) -> None:
    out = await succeed(run, "calculate_helical_spring", wire_diameter="3 mm",
                        mean_coil_diameter="24 mm", active_coils=10, force=100,
                        shear_modulus="80 GPa")
    assert out["spring_rate"] == pytest.approx(80e9 * 0.003**4 / (8 * 0.024**3 * 10))
    assert out["shear_stress"] == pytest.approx(1.184 * 8 * 100 * 0.024 / (math.pi * 0.003**3),
                                                rel=1e-3)


async def test_gears(run: Run) -> None:
    out = await succeed(run, "calculate_gear_pair", gear_module="2 mm", pinion_teeth=20,
                        gear_teeth=60, pinion_speed="1500 rpm", power="3 kW", efficiency=1)
    assert out["input_torque"] == pytest.approx(3000 / (1500 * 2 * math.pi / 60))
    assert out["output_torque"] == pytest.approx(3 * out["input_torque"])
    assert out["centre_distance"] == pytest.approx(0.08)
    assert out["output_speed"] == pytest.approx(500)
    assert out["contact_ratio"] == pytest.approx(1.67, abs=0.01)
    small = await run("calculate_gear_pair", gear_module="2 mm", pinion_teeth=12, gear_teeth=60,
                      pinion_speed="1500 rpm", power="3 kW")
    assert any("undercut" in w for w in small.warnings)


async def test_bolts_match_iso_898(run: Run) -> None:
    out = await succeed(run, "calculate_bolt", size="M12")
    assert out["tensile_stress_area"] == pytest.approx(84.3e-6, rel=1e-3)
    assert out["proof_load"] == pytest.approx(48.9e3, rel=2e-3)
    assert out["tightening_torque"] == pytest.approx(88, rel=2e-3)
    out = await succeed(run, "calculate_bolt", size="M20", property_class="10.9")
    assert out["proof_load"] == pytest.approx(203e3, rel=2e-3)


async def test_pressure_vessel(run: Run) -> None:
    thin = await succeed(run, "calculate_pressure_vessel", inner_diameter=2, wall_thickness=0.005,
                         pressure="5 bar", yield_strength="250 MPa")
    assert thin["hoop_stress"] == pytest.approx(thin["thin_wall_hoop_stress"], rel=0.005)
    thick = await succeed(run, "calculate_pressure_vessel", inner_diameter=0.2, wall_thickness=0.1,
                          pressure="60 MPa", yield_strength="400 MPa")
    assert thick["hoop_stress"] == pytest.approx(100e6)  # ro / ri = 2 gives 5/3 p
    assert thick["axial_stress"] == pytest.approx(20e6)


@pytest.mark.parametrize("damping", [0, 40, 400, 1000])
async def test_vibration(run: Run, damping: float) -> None:
    out = await succeed(run, "analyze_vibration", mass=10, stiffness=4000, damping=damping,
                        force_amplitude=50, force_frequency=1)
    assert out["natural_frequency"] == pytest.approx(20 / (2 * math.pi))
    assert out["damping_ratio"] == pytest.approx(damping / 400)
    t, x = out["time"], out["signals"][0]["samples"]
    assert x[0] == pytest.approx(0.01)
    # The plotted curve must satisfy the equation of motion.
    h, i = t[1] - t[0], 60
    speed, push = (x[i + 1] - x[i - 1]) / (2 * h), (x[i + 1] - 2 * x[i] + x[i - 1]) / h**2
    assert 10 * push + damping * speed + 4000 * x[i] == pytest.approx(0, abs=1.5)


async def test_undamped_resonance_is_refused(run: Run) -> None:
    message = await refused(run, "analyze_vibration", mass=1, stiffness=(2 * math.pi) ** 2,
                            force_amplitude=1, force_frequency=1)
    assert "without limit" in message
