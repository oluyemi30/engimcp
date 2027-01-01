"""The working must be arithmetic that really gives the value it shows."""

import json
import math
import re
from typing import Any

import pytest
from engimcp_sdk import step

from ..conftest import Run

CASES: list[tuple[str, dict[str, Any], str | None]] = [
    ("calculate_ohms_law", {"voltage": 5, "current": 0.01}, "resistance"),
    ("calculate_ohms_law", {"voltage": 5, "resistance": 500}, "current"),
    ("calculate_ohms_law", {"resistance": 500, "current": 0.01}, "voltage"),
    ("calculate_electrical_power", {"voltage": 230, "resistance": 529}, "power"),
    ("calculate_voltage_divider", {"input_voltage": 12, "r1": 1e4, "r2": 4700,
                                   "load_resistance": 1e5}, "output_voltage"),
    ("calculate_voltage_divider", {"input_voltage": -12, "r1": 1e4, "r2": 4700}, "output_voltage"),
    ("calculate_resistor_value", {"supply_voltage": 12, "led_forward_voltage": 2,
                                  "led_current": 0.02}, "resistance"),
    ("calculate_resistor_network", {"connection": "parallel", "resistances": [1000, 2200, 4700]},
     "equivalent_resistance"),
    ("calculate_resistor_network", {"connection": "series", "resistances": [1000, 2200]},
     "equivalent_resistance"),
    ("calculate_capacitor", {"capacitance": 1e-7, "voltage": 5, "frequency": 1000}, "reactance"),
    ("calculate_rc_circuit", {"resistance": 1000, "capacitance": 1e-6, "supply_voltage": 5,
                              "time": 0.001}, "capacitor_voltage"),
    ("calculate_rc_circuit", {"resistance": 1000, "capacitance": 1e-6, "supply_voltage": 5,
                              "time": 0.001, "mode": "discharging"}, "capacitor_voltage"),
    ("analyze_beam", {"length": 6, "supports": [{"position": 0, "type": "pinned"},
                                                {"position": 4.5, "type": "roller"}],
                      "distributed_loads": [{"start": 0, "end": 6, "start_value": 4000}],
                      "point_loads": [{"position": 2, "force": 10000}],
                      "moments": [{"position": 3, "moment": 2500}]}, None),
    ("analyze_beam", {"length": 3, "supports": [{"position": 0, "type": "fixed"}],
                      "distributed_loads": [{"start": 1, "end": 3, "start_value": 0,
                                             "end_value": 4000}],
                      "point_loads": [{"position": 3, "force": 1000}]}, "maximum_hogging_moment"),
    ("analyze_beam", {"length": 3, "supports": [{"position": 3, "type": "fixed"}],
                      "point_loads": [{"position": 0, "force": 1000}]}, "maximum_hogging_moment"),
    ("calculate_column_buckling", {"length": 3.5, "elastic_modulus": 2e11, "area": 5.38e-3,
                                   "second_moment_of_area": 6.04e-6, "yield_strength": 3.55e8},
     "nominal_strength"),
    ("calculate_column_buckling", {"length": 9, "elastic_modulus": 2e11, "area": 5.38e-3,
                                   "second_moment_of_area": 6.04e-6, "yield_strength": 3.55e8},
     "nominal_strength"),
    ("calculate_concrete_beam", {"width": 0.3, "effective_depth": 0.5, "steel_area": 1.5e-3,
                                 "concrete_strength": 28e6, "steel_yield_strength": 420e6},
     "design_moment"),
    ("calculate_concrete_beam", {"width": 0.3, "effective_depth": 0.4, "steel_area": 6e-3,
                                 "concrete_strength": 28e6, "steel_yield_strength": 420e6},
     "design_moment"),  # the steel does not yield
    ("calculate_bearing_capacity", {"width": 2, "length": 3, "depth": 1.5, "cohesion": 1e4,
                                    "friction_angle": 28, "unit_weight": 18000},
     "allowable_pressure"),
    ("calculate_open_channel", {"bottom_width": 2, "side_slope": 1.5, "bed_slope": 0.001,
                                "roughness": 0.013, "flow_rate": 5}, "froude_number"),
    ("calculate_stress_state", {"normal_x": 80e6, "normal_y": -20e6, "shear_xy": 40e6,
                                "yield_strength": 250e6}, "von_mises_stress"),
    ("calculate_stress_state", {"normal_x": 80e6, "normal_z": 5e6, "shear_yz": 40e6},
     "von_mises_stress"),
    ("calculate_shaft", {"torque": 300, "bending_moment": 200, "yield_strength": 350e6},
     "diameter"),
    ("calculate_shaft", {"torque": 300, "yield_strength": 350e6, "diameter": 0.04,
                         "inner_diameter": 0.02}, "safety_factor"),
    ("calculate_fatigue", {"maximum_stress": 150e6, "minimum_stress": -50e6,
                           "endurance_limit": 200e6, "ultimate_strength": 600e6,
                           "yield_strength": 400e6}, "safety_factor_goodman"),
    ("calculate_helical_spring", {"wire_diameter": 0.003, "mean_coil_diameter": 0.024,
                                  "active_coils": 10, "force": 100}, "shear_stress"),
    ("calculate_gear_pair", {"gear_module": 0.002, "pinion_teeth": 20, "gear_teeth": 60,
                             "pinion_speed": 1450, "power": 3000}, "output_torque"),
    ("calculate_bolt", {"size": "M12"}, "tightening_torque"),
    ("calculate_pressure_vessel", {"inner_diameter": 0.5, "wall_thickness": 0.008,
                                   "pressure": 2e6, "yield_strength": 250e6}, "safety_factor"),
    ("analyze_vibration", {"mass": 10, "stiffness": 4000, "damping": 20, "force_amplitude": 50,
                           "force_frequency": 2.8}, "steady_amplitude"),
    ("calculate_pipe_flow", {"flow_rate": 0.01, "diameter": 0.1, "length": 200,
                             "fittings_loss": 4, "rise": 12}, "pressure_drop"),
    ("calculate_pipe_flow", {"flow_rate": 1e-5, "diameter": 0.02, "length": 5}, "pressure_drop"),
    ("calculate_wall_heat_loss", {"inside_temperature": 20, "outside_temperature": -5, "area": 20,
                                  "layers": [{"thickness": 0.1, "conductivity": 0.77},
                                             {"thickness": 0.1, "conductivity": 0.035}]},
     "heat_flow"),
    *(("calculate_heat_exchanger", {"hot_inlet": 100, "hot_outlet": 60, "cold_inlet": 20,
                                    "cold_outlet": 50, "heat_duty": 5e4, "arrangement": a,
                                    "overall_coefficient": 800}, "area")
      for a in ("counterflow", "parallel_flow")),
    ("calculate_compressible_flow", {"mach_number": 2}, "pressure_ratio"),
    *(("calculate_reactor", {"reactor": r, "order": o, "inlet_concentration": 1000,
                             "rate_constant": 0.005 if o == 1 else 5e-6, "flow_rate": 0.002,
                             **aim}, "outlet_concentration")
      for r in ("batch", "stirred_tank", "plug_flow") for o in (1, 2)
      for aim in ({"conversion": 0.8}, {"residence_time": 600})),
    ("calculate_lens_image", {"focal_length": 0.1, "object_distance": 0.3}, "image_distance"),
    ("calculate_lens_image", {"focal_length": -0.1, "object_distance": 0.3}, "magnification"),
    ("calculate_lens_image", {"focal_length": 0.1, "object_distance": 0.3, "more_lenses": [
        {"distance": 0.05, "focal_length": 0.08}]}, "image_distance"),
    ("calculate_arm_angles", {"first_link": 0.3, "second_link": 0.25, "x": 0.35, "y": 0.2},
     "distance"),
    ("calculate_solar_system", {"loads": [{"name": "Lamp", "power": 10, "quantity": 6, "hours": 5},
                                          {"power": 150, "hours": 8}], "sun_hours": 4.5,
                                "prices": {"panel": 1000, "battery": 2000, "inverter": 3000}},
     "total_price"),
    *(("calculate_cable", {"current": 32, "length": 40, "system": s, **more}, "voltage_drop")
      for s in ("single_phase", "three_phase", "dc")
      for more in ({}, {"conductor": "aluminium", "size": 25})),
    *(("calculate_ac_power", {"voltage": 400, "system": s, "target_power_factor": 0.95, **g}, w)
      for s in ("single_phase", "three_phase")
      for g, w in (({"current": 20}, "real_power"), ({"power": 9000}, "corrected_current"))),
    ("calculate_transformer", {"rating": 1e5, "primary_voltage": 11000, "secondary_voltage": 415,
                               "iron_loss": 300, "copper_loss": 1500, "impedance_percent": 4},
     "short_circuit_current"),
    ("calculate_transformer", {"rating": 1000, "primary_voltage": 230, "secondary_voltage": 24,
                               "system": "single_phase"}, "secondary_current"),
    ("calculate_concrete_quantities", {"length": 5, "width": 4, "thickness": 0.15,
                                       "prices": {"cement_bag": 10, "sand": 20, "gravel": 30}},
     "cost"),
    ("calculate_block_wall", {"length": 10, "height": 3, "openings_area": 3,
                              "prices": {"block": 5, "cement_bag": 10, "sand": 20}}, "cost"),
    ("analyze_data", {"x": [0, 1, 2, 3, 4], "y": [1.1, 2.9, 5.2, 6.8, 9.1]}, None),
]


def work_out(numbers: str) -> float:
    """Do the sum that the page shows."""
    text = re.sub(r"[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+", lambda m: "**" + m[0].translate(
        str.maketrans("⁻⁰¹²³⁴⁵⁶⁷⁸⁹", "-0123456789")), numbers)
    for shown, meant in (("×", "*"), ("^", "**"), ("π", "pi")):
        text = text.replace(shown, meant)
    names = {"pi": math.pi, "sqrt": math.sqrt, "ln": math.log, "log10": math.log10,
             "exp": math.exp, "__builtins__": {}}
    return float(eval(text, names))  # noqa: S307 - our own tools wrote this text


@pytest.mark.parametrize(("tool", "arguments", "field"), CASES)
async def test_every_line_adds_up(run: Run, tool: str, arguments: dict[str, Any],
                                  field: str | None) -> None:
    out = await run(tool, **arguments)
    assert out.status == "success" and out.result is not None, out.error
    assert out.working
    for line in out.working:
        if line.formula:
            assert line.value is not None
            assert work_out(line.numbers) == pytest.approx(line.value, rel=2e-3, abs=1e-9), line
    if field:
        wanted = out.result[field]
        assert any(line.value == pytest.approx(wanted, rel=1e-9) for line in out.working), field


async def test_beam_working_gives_the_reactions(run: Run) -> None:
    arguments = next(a for t, a, _ in CASES if t == "analyze_beam")
    out = await run("analyze_beam", **arguments)
    assert out.result is not None
    for reaction in out.result["reactions"]:
        assert any(line.value == pytest.approx(reaction["force"], rel=1e-6)
                   for line in out.working)


def test_a_step_needs_exactly_its_symbols() -> None:
    with pytest.raises(ValueError, match="do not match"):
        step("Force", "m × a", 6, "N", m=2)
    assert step("Force", "m × a", -6e9, "N", m=2e9, a=-3).numbers == "(2×10⁹) × (-3)"


def test_older_results_still_load() -> None:
    from engimcp_sdk import ToolResult

    old = {"status": "success", "tool": "t", "execution_id": "x", "result": {}}
    assert ToolResult.model_validate_json(json.dumps(old)).working == []
