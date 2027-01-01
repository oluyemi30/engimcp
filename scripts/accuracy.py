"""Compare the tools with published answers, and write the result for the accuracy page.

Run ``uv run python scripts/accuracy.py`` after a change to a tool. ``tests/unit/test_accuracy.py``
fails when the file is out of date or when an answer is outside its tolerance.
"""

from __future__ import annotations

import asyncio
import json
import math
import tempfile
from pathlib import Path
from typing import Any

from engimcp_core.config import Home
from engimcp_core.platform import Platform

FILE = Path(__file__).parents[1] / "apps/studio/src/lib/accuracy.json"
TIGHT = 1e-6  # for a closed formula. A printed table only has a few figures.

E, IZ, W, L, P = 200e9, 8e-5, 4000.0, 6.0, 10000.0
STEEL = {"elastic_modulus": E, "second_moment_of_area": IZ}
PINNED = [{"position": 0, "type": "pinned"}, {"position": L, "type": "roller"}]
FIXED = [{"position": 0, "type": "fixed"}, {"position": L, "type": "fixed"}]
SPREAD = [{"start": 0, "end": L, "start_value": W}]
NACA = "NACA Report 1135, tables for air"
FORMULA = "Standard beam formulas"

Case = tuple[str, str, dict[str, Any], str, str, str, float, float]
# Field, what is worked out, arguments, result to read, unit, source, published answer, tolerance
CASES: list[tuple[str, Case]] = [
    ("analyze_beam", ("Civil", "Simple beam with a spread load: largest moment",
     {"length": L, "supports": PINNED, "distributed_loads": SPREAD, **STEEL},
     "maximum_sagging_moment", "N*m", f"{FORMULA}: w L² / 8", W * L**2 / 8, TIGHT)),
    ("analyze_beam", ("Civil", "The same beam: largest deflection",
     {"length": L, "supports": PINNED, "distributed_loads": SPREAD, **STEEL},
     "maximum_deflection", "m", f"{FORMULA}: 5 w L⁴ / 384 E I", -5 * W * L**4 / (384 * E * IZ),
     TIGHT)),
    ("analyze_beam", ("Civil", "Cantilever with a load at the tip: deflection",
     {"length": L, "supports": FIXED[:1], "point_loads": [{"position": L, "force": P}], **STEEL},
     "maximum_deflection", "m", f"{FORMULA}: P L³ / 3 E I", -P * L**3 / (3 * E * IZ), TIGHT)),
    ("analyze_beam", ("Civil", "Beam fixed at both ends, load in the middle: end moment",
     {"length": L, "supports": FIXED, "point_loads": [{"position": L / 2, "force": P}]},
     "maximum_hogging_moment", "N*m", f"{FORMULA}: P L / 8", -P * L / 8, TIGHT)),
    ("analyze_beam", ("Civil", "Two equal spans with a spread load: middle support",
     {"length": 2 * L, "supports": [*PINNED, {"position": 2 * L, "type": "roller"}],
      "distributed_loads": [{"start": 0, "end": 2 * L, "start_value": W}]},
     "reactions.1.force", "N", f"{FORMULA}: 10 w L / 8", 1.25 * W * L, TIGHT)),
    ("calculate_column_buckling", ("Civil", "Pinned column: buckling load",
     {"length": 4, "area": 5e-3, **STEEL}, "elastic_buckling_load", "N", "Euler: π² E I / L²",
     math.pi**2 * E * IZ / 16, TIGHT)),
    ("calculate_bearing_capacity", ("Civil", "Soil with a friction angle of 30°: factor Nq",
     {"width": 1, "depth": 1, "cohesion": 0, "friction_angle": 30, "unit_weight": 18000},
     "factor_nq", "", "Vesić bearing capacity factors", 18.40, 1e-3)),
    ("calculate_bearing_capacity", ("Civil", "The same soil: factor Nγ",
     {"width": 1, "depth": 1, "cohesion": 0, "friction_angle": 30, "unit_weight": 18000},
     "factor_ngamma", "", "Vesić bearing capacity factors", 22.40, 1e-3)),
    ("calculate_bolt", ("Mechanical", "M12 bolt: tensile stress area", {"size": "M12"},
     "tensile_stress_area", "m^2", "ISO 898-1 table, 84.3 mm²", 84.3e-6, 1e-3)),
    ("calculate_bolt", ("Mechanical", "M20 bolt: tensile stress area", {"size": "M20"},
     "tensile_stress_area", "m^2", "ISO 898-1 table, 245 mm²", 245e-6, 2e-3)),
    ("calculate_pressure_vessel", ("Mechanical", "Thick cylinder, outside twice the inside: hoop "
     "stress", {"inner_diameter": 0.2, "wall_thickness": 0.1, "pressure": 3e6,
                "yield_strength": 250e6}, "hoop_stress", "Pa", "Lamé: 5 p / 3", 5e6, TIGHT)),
    ("analyze_vibration", ("Mechanical", "Damping ratio 0.1, pushed at its natural frequency: "
     "amplification", {"mass": 1, "stiffness": (2 * math.pi) ** 2, "damping": 0.4 * math.pi,
                       "force_amplitude": 1, "force_frequency": 1},
     "amplification", "", "Closed form: 1 / 2ζ", 5, TIGHT)),
    ("calculate_compressible_flow", ("Fluids", "Air at Mach 2: pressure over stagnation pressure",
     {"mach_number": 2}, "pressure_ratio", "", NACA, 0.1278, 5e-4)),
    ("calculate_compressible_flow", ("Fluids", "Shock at Mach 2: pressure jump",
     {"mach_number": 2}, "normal_shock.pressure_ratio", "", NACA, 4.500, 5e-4)),
    ("calculate_compressible_flow", ("Fluids", "Shock at Mach 2: Mach number after it",
     {"mach_number": 2}, "normal_shock.downstream_mach", "", NACA, 0.5774, 5e-4)),
    ("calculate_pipe_flow", ("Fluids", "Slow oil in a thin pipe: pressure drop",
     {"flow_rate": 1e-5, "diameter": 0.01, "length": 2, "density": 900, "viscosity": 0.1},
     "pressure_drop", "Pa", "Hagen-Poiseuille: 128 μ L Q / π D⁴",
     128 * 0.1 * 2 * 1e-5 / (math.pi * 0.01**4), TIGHT)),
    ("calculate_lens_image", ("Optics", "100 mm lens, object at 300 mm: image distance",
     {"focal_length": 0.1, "object_distance": 0.3}, "image_distance", "m",
     "Thin lens equation: 1/v = 1/f - 1/u", 0.15, TIGHT)),
    ("calculate_lens_image", ("Optics", "Two lenses a small gap apart: focal length",
     {"focal_length": 0.1, "object_distance": 0.5,
      "more_lenses": [{"distance": 0.02, "focal_length": 0.05}]}, "system_focal_length", "m",
     "Gullstrand: f1 f2 / (f1 + f2 - d)", 0.1 * 0.05 / 0.13, TIGHT)),
    ("calculate_heat_exchanger", ("Heat", "100 to 60 °C against 20 to 50 °C: mean difference",
     {"hot_inlet": 100, "hot_outlet": 60, "cold_inlet": 20, "cold_outlet": 50, "heat_duty": 1000,
      "overall_coefficient": 100}, "log_mean_temperature_difference", "K",
     "Log mean of 50 K and 40 K", 10 / math.log(50 / 40), TIGHT)),
    ("calculate_reactor", ("Chemical", "First-order plug flow, k t = 1: conversion",
     {"reactor": "plug_flow", "rate_constant": 0.01, "inlet_concentration": 1000,
      "residence_time": 100}, "conversion", "", "Closed form: 1 - e⁻¹", 1 - math.exp(-1), TIGHT)),
    ("calculate_reactor", ("Chemical", "First-order stirred tank, k t = 1: conversion",
     {"reactor": "stirred_tank", "rate_constant": 0.01, "inlet_concentration": 1000,
      "residence_time": 100}, "conversion", "", "Closed form: 1 / 2", 0.5, TIGHT)),
    ("calculate_rc_circuit", ("Electrical", "Capacitor after one time constant",
     {"resistance": 1000, "capacitance": 1e-6, "supply_voltage": 1, "time": 0.001},
     "capacitor_voltage", "V", "Closed form: 1 - e⁻¹", 1 - math.exp(-1), TIGHT)),
    ("analyze_circuit", ("Electrical", "Balanced Wheatstone bridge: current in the middle",
     {"components": [
         {"type": "voltage_source", "id": "V1", "positive": "a", "negative": "0", "voltage": 10},
         {"type": "resistor", "id": "R1", "positive": "a", "negative": "b", "resistance": 100},
         {"type": "resistor", "id": "R2", "positive": "b", "negative": "0", "resistance": 200},
         {"type": "resistor", "id": "R3", "positive": "a", "negative": "c", "resistance": 300},
         {"type": "resistor", "id": "R4", "positive": "c", "negative": "0", "resistance": 600},
         {"type": "resistor", "id": "R5", "positive": "b", "negative": "c", "resistance": 50}]},
     "elements.R5.current", "A", "R1 / R2 = R3 / R4, so it is zero", 0, TIGHT)),
    ("analyze_control_system", ("Control", "Second-order system, damping ratio 0.5: overshoot",
     {"numerator": [1], "denominator": [1, 1, 1]}, "overshoot_percent", "%",
     "Closed form: e^(-πζ / √(1 - ζ²))", 100 * math.exp(-math.pi * 0.5 / math.sqrt(0.75)), 1e-3)),
    ("calculate_numerical_integral", ("Mathematics", "Area under e^(-x²)",
     {"expression": "exp(-x**2)", "lower": -8, "upper": 8}, "value", "", "√π",
     math.sqrt(math.pi), TIGHT)),
    ("calculate_numerical_root", ("Mathematics", "Where cos x equals x",
     {"expression": "cos(x) - x", "lower": 0, "upper": 1}, "root", "",
     "Dottie number, 0.739085", 0.739085133, TIGHT)),
]


def read(result: Any, path: str) -> float:
    for part in path.split("."):
        if isinstance(result, list):
            result = (result[int(part)] if part.isdigit() else
                      next(r for r in result if part == r["id"]))
        else:
            result = result[part]
    return float(result)


async def measure() -> list[dict[str, Any]]:
    rows = []
    with tempfile.TemporaryDirectory() as folder:
        platform = Platform(Home(Path(folder)))
        for tool, (field, title, arguments, path, unit, source, wanted, tolerance) in CASES:
            out = await platform.executions.execute(
                tool, arguments, project_id=platform.default_project_id, source="accuracy")
            if out.result is None:
                raise RuntimeError(f"{tool}: {out.error}")
            got = read(out.result, path)
            off = abs(got - wanted) / abs(wanted) if wanted else abs(got)
            rows.append({"field": field, "tool": tool, "title": title, "source": source,
                         "unit": unit, "published": float(f"{wanted:.8g}"),
                         "engimcp": 0.0 if abs(got) < 1e-12 else float(f"{got:.8g}"),
                         "tolerance": tolerance, "agrees": off <= tolerance})
        platform.close()
    return rows


def main() -> None:
    rows = asyncio.run(measure())
    FILE.write_text(json.dumps(rows, indent=2, ensure_ascii=False) + "\n", "utf-8")
    bad = [r["title"] for r in rows if not r["agrees"]]
    print(f"{len(rows) - len(bad)} of {len(rows)} agree", *bad, sep="\n")


if __name__ == "__main__":
    main()
