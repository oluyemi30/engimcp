"""Compared with standard beam tables, statics and published design values."""

import math

import pytest

from ..conftest import Run, refused, succeed

UDL = [{"start": 0, "end": 6, "start_value": "4 kN/m"}]
ENDS = [{"position": 0, "type": "pinned"}, {"position": 6, "type": "roller"}]
EI = {"elastic_modulus": "200 GPa", "second_moment_of_area": 8e-5}


async def test_simply_supported_beam_with_a_uniform_load(run: Run) -> None:
    out = await succeed(run, "analyze_beam", length=6, supports=ENDS, distributed_loads=UDL, **EI)
    assert out["maximum_sagging_moment"] == pytest.approx(4000 * 36 / 8)
    assert out["maximum_sagging_position"] == pytest.approx(3)
    assert out["maximum_hogging_moment"] == pytest.approx(0, abs=1e-3)
    assert abs(out["maximum_shear"]) == pytest.approx(12000)
    assert out["maximum_deflection"] == pytest.approx(-5 * 4000 * 6**4 / (384 * 200e9 * 8e-5))
    assert [r["force"] for r in out["reactions"]] == pytest.approx([12000, 12000])


async def test_point_load_off_centre(run: Run) -> None:
    out = await succeed(run, "analyze_beam", length=6, supports=ENDS,
                        point_loads=[{"position": 2, "force": "9 kN"}], **EI)
    assert out["maximum_sagging_moment"] == pytest.approx(9000 * 2 * 4 / 6)
    assert out["maximum_sagging_position"] == pytest.approx(2)
    b, span = 2, 6
    assert out["maximum_deflection"] == pytest.approx(
        -9000 * b * (span**2 - b**2) ** 1.5 / (9 * math.sqrt(3) * span * 200e9 * 8e-5), rel=1e-4)


async def test_cantilever(run: Run) -> None:
    out = await succeed(run, "analyze_beam", length=2, supports=[{"position": 0, "type": "fixed"}],
                        point_loads=[{"position": 2, "force": 1000}], **EI)
    assert out["maximum_hogging_moment"] == pytest.approx(-2000)
    assert out["reactions"][0]["moment"] == pytest.approx(2000)
    assert out["maximum_deflection"] == pytest.approx(-1000 * 8 / (3 * 200e9 * 8e-5))
    assert out["maximum_deflection_position"] == pytest.approx(2)


async def test_fixed_ends(run: Run) -> None:
    out = await succeed(run, "analyze_beam", length=6, distributed_loads=UDL, supports=[
        {"position": 0, "type": "fixed"}, {"position": 6, "type": "fixed"}])
    assert out["maximum_hogging_moment"] == pytest.approx(-4000 * 36 / 12)
    assert out["maximum_sagging_moment"] == pytest.approx(4000 * 36 / 24)
    assert out["maximum_deflection"] is None


async def test_two_span_beam(run: Run) -> None:
    out = await succeed(run, "analyze_beam", length=10, supports=[
        {"position": p, "type": "roller"} for p in (0, 5, 10)],
        distributed_loads=[{"start": 0, "end": 10, "start_value": 1000}])
    assert [r["force"] for r in out["reactions"]] == pytest.approx([1875, 6250, 1875])
    assert out["maximum_hogging_moment"] == pytest.approx(-1000 * 25 / 8)
    assert out["maximum_sagging_moment"] == pytest.approx(9 * 1000 * 25 / 128)


async def test_triangular_load(run: Run) -> None:
    out = await succeed(run, "analyze_beam", length=6, supports=ENDS, distributed_loads=[
        {"start": 0, "end": 6, "start_value": 0, "end_value": 3000}])
    assert out["maximum_sagging_moment"] == pytest.approx(3000 * 36 / (9 * math.sqrt(3)))
    assert out["maximum_sagging_position"] == pytest.approx(6 / math.sqrt(3))
    assert [r["force"] for r in out["reactions"]] == pytest.approx([3000, 6000])


async def test_applied_moment_and_overhang(run: Run) -> None:
    out = await succeed(run, "analyze_beam", length=6, supports=ENDS,
                        moments=[{"position": 3, "moment": 6000}])
    assert [r["force"] for r in out["reactions"]] == pytest.approx([1000, -1000])
    out = await succeed(run, "analyze_beam", length=8, supports=ENDS,
                        point_loads=[{"position": 8, "force": 3000}])
    assert [r["force"] for r in out["reactions"]] == pytest.approx([-1000, 4000])
    assert out["maximum_hogging_moment"] == pytest.approx(-6000)


async def test_beam_errors(run: Run) -> None:
    async def message(**kw: object) -> str:
        base = {"length": 6, "supports": ENDS, "distributed_loads": UDL}
        return await refused(run, "analyze_beam", **{**base, **kw})
    assert "rotate freely" in await message(supports=ENDS[:1])
    assert "on the beam" in await message(length=5)
    assert "no load" in await message(distributed_loads=[])
    assert "same position" in await message(supports=[ENDS[0], ENDS[0]])


async def test_truss_by_method_of_joints(run: Run) -> None:
    # A 3-4-5 triangle: 12 kN at the apex splits 6/6, so each rafter carries 6 / (3/5) = 10 kN.
    out = await succeed(run, "analyze_frame", nodes=[
        {"id": "A", "x": 0, "y": 0, "support": "pinned"},
        {"id": "B", "x": 8, "y": 0, "support": "roller_x"},
        {"id": "C", "x": 4, "y": 3, "force_y": "-12 kN"}],
        members=[{"id": "AC", "start": "A", "end": "C", "area": 1e-3},
                 {"id": "BC", "start": "B", "end": "C", "area": 1e-3},
                 {"id": "AB", "start": "A", "end": "B", "area": 1e-3}])
    force = {m["id"]: m["axial_force"] for m in out["members"]}
    assert force == pytest.approx({"AC": -10000, "BC": -10000, "AB": 8000})
    assert out["nodes"][0]["reaction_y"] == pytest.approx(6000)


async def test_frame_agrees_with_the_beam_solver(run: Run) -> None:
    member = {"type": "frame", "area": 5e-3, "second_moment_of_area": 8e-5,
              "distributed_load": "4 kN/m"}
    out = await succeed(run, "analyze_frame", nodes=[
        {"id": "A", "x": 0, "y": 0, "support": "fixed"}, {"id": "M", "x": 3, "y": 0},
        {"id": "B", "x": 6, "y": 0, "support": "fixed"}],
        members=[{"id": "1", "start": "A", "end": "M", **member},
                 {"id": "2", "start": "M", "end": "B", **member}])
    assert out["nodes"][0]["reaction_moment"] == pytest.approx(4000 * 36 / 12)
    assert out["nodes"][1]["displacement_y"] == pytest.approx(
        -4000 * 6**4 / (384 * 200e9 * 8e-5))
    # The same cantilever standing up, pushed sideways.
    out = await succeed(run, "analyze_frame", nodes=[
        {"id": "A", "x": 0, "y": 0, "support": "fixed"}, {"id": "B", "x": 0, "y": 3,
                                                          "force_x": 1000}],
        members=[{"id": "1", "start": "A", "end": "B", "type": "frame", "area": 5e-3,
                  "second_moment_of_area": 8e-5}])
    assert out["nodes"][1]["displacement_x"] == pytest.approx(1000 * 27 / (3 * 200e9 * 8e-5))
    assert out["nodes"][0]["reaction_moment"] == pytest.approx(3000)


async def test_unstable_frame(run: Run) -> None:
    nodes = [{"id": "A", "x": 0, "y": 0, "support": "pinned"},
             {"id": "B", "x": 4, "y": 0, "support": "pinned"},
             {"id": "C", "x": 0, "y": 3, "force_x": 1000}, {"id": "D", "x": 4, "y": 3}]
    members = [{"id": i + j, "start": i, "end": j, "area": 1e-3} for i, j in ("AC", "BD", "CD")]
    assert "unstable" in await refused(run, "analyze_frame", nodes=nodes, members=members)
    braced = [*members, {"id": "AD", "start": "A", "end": "D", "area": 1e-3}]
    await succeed(run, "analyze_frame", nodes=nodes, members=braced)


async def test_sections(run: Run) -> None:
    out = await succeed(run, "calculate_section_properties", shape="rectangle", depth="300 mm",
                        width="100 mm")
    assert out["second_moment_strong_axis"] == pytest.approx(0.1 * 0.3**3 / 12)
    assert out["plastic_modulus_strong_axis"] == pytest.approx(0.1 * 0.3**2 / 4)
    # IPE 300 tables give 8356 cm4 and 628 cm3 with the root fillets this tool leaves out.
    out = await succeed(run, "calculate_section_properties", shape="i_section", depth="300 mm",
                        width="150 mm", web_thickness="7.1 mm", flange_thickness="10.7 mm")
    assert 0.94 < out["second_moment_strong_axis"] / 8356e-8 < 1
    assert 0.94 < out["plastic_modulus_strong_axis"] / 628e-6 < 1
    assert out["second_moment_weak_axis"] == pytest.approx(604e-8, rel=0.01)
    out = await succeed(run, "calculate_section_properties", shape="t_section", depth="120 mm",
                        width="100 mm", web_thickness="20 mm", flange_thickness="20 mm")
    assert out["centroid_from_bottom"] == pytest.approx(0.080)
    assert out["second_moment_strong_axis"] == pytest.approx(5.3333e-6, rel=1e-4)
    out = await succeed(run, "calculate_section_properties", shape="tube", depth="100 mm",
                        web_thickness="5 mm")
    assert out["second_moment_weak_axis"] == pytest.approx(math.pi * (0.1**4 - 0.09**4) / 64)
    out = await succeed(run, "calculate_section_properties", shape="hollow_rectangle",
                        depth="200 mm", width="100 mm", web_thickness="10 mm")
    assert out["second_moment_weak_axis"] == pytest.approx((0.2 * 0.1**3 - 0.18 * 0.08**3) / 12)
    assert "needs width" in await refused(run, "calculate_section_properties", shape="rectangle",
                                          depth=1)


async def test_column(run: Run) -> None:
    out = await succeed(run, "calculate_column_buckling", length=3, elastic_modulus="200 GPa",
                        second_moment_of_area=2.5e-6, area=1e-3, yield_strength="345 MPa")
    assert out["slenderness"] == pytest.approx(60)
    assert out["elastic_buckling_load"] == pytest.approx(math.pi**2 * 200e9 * 2.5e-6 / 9)
    assert out["nominal_strength"] / 1e-3 == pytest.approx(265e6, rel=0.003)


async def test_concrete_beam(run: Run) -> None:
    # As fy = 630 kN, a = 630000 / (0.85 x 28 x 300) = 88.24 mm, Mn = 630 x (0.5 - 0.04412)
    out = await succeed(run, "calculate_concrete_beam", width="300 mm", effective_depth="500 mm",
                        steel_area="1500 mm^2", concrete_strength="28 MPa",
                        steel_yield_strength="420 MPa")
    assert out["nominal_moment"] == pytest.approx(287.2e3, rel=1e-3)
    assert out["strength_reduction_factor"] == 0.9
    heavy = await run("calculate_concrete_beam", width="300 mm", effective_depth="500 mm",
                      steel_area="6000 mm^2", concrete_strength="28 MPa",
                      steel_yield_strength="420 MPa")
    assert heavy.validation.checks[0].passed
    assert any("tension controlled" in w for w in heavy.warnings)


async def test_bearing_capacity_factors(run: Run) -> None:
    out = await succeed(run, "calculate_bearing_capacity", width=2, depth=1.5, cohesion=0,
                        friction_angle=30, unit_weight="18 kN/m^3")
    assert (out["factor_nc"], out["factor_nq"], out["factor_ngamma"]) == pytest.approx(
        (30.14, 18.40, 22.40), rel=1e-3)
    assert out["ultimate_pressure"] == pytest.approx(27e3 * 18.401 + 18e3 * 22.402, rel=1e-3)
    clay = await succeed(run, "calculate_bearing_capacity", width=2, length=2, depth=0,
                         cohesion="50 kPa", friction_angle=0, unit_weight="18 kN/m^3")
    assert clay["ultimate_pressure"] == pytest.approx(50e3 * 5.1416 * (1 + 1 / 5.1416), rel=1e-3)


async def test_open_channel(run: Run) -> None:
    base = {"bottom_width": 3, "bed_slope": 0.001, "roughness": 0.013}
    out = await succeed(run, "calculate_open_channel", depth=1.2, **base)
    assert out["flow_rate"] == pytest.approx(6.683, rel=1e-3)
    back = await succeed(run, "calculate_open_channel", flow_rate=out["flow_rate"], **base)
    assert back["depth"] == pytest.approx(1.2)
    assert back["regime"] == "subcritical"


async def test_v_shaped_channel(run: Run) -> None:
    given = {"bottom_width": 0, "side_slope": 1, "bed_slope": 0.01, "roughness": 0.015}
    out = await succeed(run, "calculate_open_channel", depth=0.5, **given)
    # A = 0.25, P = 2 x 0.5 x sqrt 2, R = 0.17678
    assert out["velocity"] == pytest.approx(0.1767767 ** (2 / 3) * 0.1 / 0.015)
    back = await succeed(run, "calculate_open_channel", flow_rate=out["flow_rate"], **given)
    assert back["depth"] == pytest.approx(0.5)
