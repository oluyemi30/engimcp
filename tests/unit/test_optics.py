from typing import Any

import pytest

from ..conftest import Run, refused, succeed


async def test_a_real_image(run: Run) -> None:
    # 1/v = 1/100 - 1/300, so v = 150 mm, at half size and upside down.
    out = await succeed(run, "calculate_lens_image", focal_length="100 mm",
                        object_distance="300 mm", object_height="20 mm")
    assert out["image_distance"] == pytest.approx(0.15)
    assert out["magnification"] == pytest.approx(-0.5)
    assert out["image_height"] == pytest.approx(0.01)
    assert (out["image"], out["orientation"]) == ("real", "inverted")
    assert out["system_focal_length"] == pytest.approx(0.1)
    assert out["system_power"] == pytest.approx(10)


async def test_a_magnifying_glass(run: Run) -> None:
    out = await succeed(run, "calculate_lens_image", focal_length=0.1, object_distance=0.05)
    assert out["image_distance"] == pytest.approx(-0.1)
    assert out["magnification"] == pytest.approx(2)
    assert (out["image"], out["orientation"]) == ("virtual", "upright")
    assert out["image_height"] is None


async def test_a_lens_that_spreads_light(run: Run) -> None:
    out = await succeed(run, "calculate_lens_image", focal_length="-100 mm", object_distance=0.1)
    assert out["image_distance"] == pytest.approx(-0.05)
    assert out["magnification"] == pytest.approx(0.5)


async def test_an_object_at_the_focus_has_no_image(run: Run) -> None:
    out = await run("calculate_lens_image", focal_length=0.1, object_distance=0.1)
    assert out.status == "success" and out.result is not None
    assert out.result["image"] == "at infinity"
    assert out.result["image_distance"] is None and out.result["magnification"] is None
    assert any("parallel" in w for w in out.warnings)


async def test_a_telescope_has_no_focal_length(run: Run) -> None:
    out = await succeed(run, "calculate_lens_image", focal_length=0.2, object_distance=0.5,
                        more_lenses=[{"distance": 0.25, "focal_length": 0.05}])
    assert out["system_focal_length"] is None
    assert out["magnification"] == pytest.approx(-0.05 / 0.2)


async def test_parallel_light_between_two_lenses(run: Run) -> None:
    # The object is at the first focus, so the image is at the second: size -f2/f1.
    out = await run("calculate_lens_image", focal_length=0.1, object_distance=0.1,
                    more_lenses=[{"distance": 0.07, "focal_length": 0.2}])
    assert out.result is not None
    assert out.result["image_distance"] == pytest.approx(0.2)
    assert out.result["magnification"] == pytest.approx(-2)
    assert any("could not be" in w for w in out.warnings)


async def test_an_image_that_lands_on_the_next_lens(run: Run) -> None:
    out = await succeed(run, "calculate_lens_image", focal_length=0.1, object_distance=0.3,
                        more_lenses=[{"distance": 0.15, "focal_length": 0.05}])
    assert out["image_distance"] == pytest.approx(0, abs=1e-9)
    assert out["magnification"] == pytest.approx(-0.5)


# Answers from RayTracing 1.4.7 (DCC-Lab, MIT), written down so that the tests do not install it:
# ImagingPath().append(Space(d=...)) and Lens(f=...) for each part, then forwardConjugate().
@pytest.mark.parametrize(("u", "lenses", "distance", "size"), [
    (0.3, [(0, 0.1)], 0.15, -0.5),
    (0.05, [(0, 0.1)], -0.1, 2.0),
    (0.4, [(0, -0.15)], -0.10909090909090909, 0.2727272727272727),
    (0.3, [(0, 0.1), (0.05, 0.08)], 0.04444444444444444, -0.2222222222222221),
    (0.3, [(0, 0.1), (0.4, 0.05)], 0.0625, 0.125),
    (0.5, [(0, 0.05), (0.02, -0.04), (0.02, 0.05)], 0.04285714285714286, -0.1428571428571429),
    (0.012, [(0, 0.01), (0.16, 0.025)], 0.03333333333333333, 1.6666666666666679),
])
async def test_agrees_with_the_raytracing_library(
        run: Run, u: float, lenses: list[tuple[float, float]], distance: float,
        size: float) -> None:
    more: list[dict[str, Any]] = [{"distance": g, "focal_length": f} for g, f in lenses[1:]]
    out = await succeed(run, "calculate_lens_image", focal_length=lenses[0][1], object_distance=u,
                        more_lenses=more)
    assert out["image_distance"] == pytest.approx(distance, rel=1e-9)
    assert out["magnification"] == pytest.approx(size, rel=1e-9)


async def test_bad_input(run: Run) -> None:
    await refused(run, "calculate_lens_image", focal_length=0, object_distance=0.3)
    await refused(run, "calculate_lens_image", focal_length=0.1, object_distance=0)
    await refused(run, "calculate_lens_image", focal_length="10 kg", object_distance=0.3)
