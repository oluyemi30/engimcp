import pytest

from ..conftest import Run, refused, succeed


async def test_slab_by_hand(run: Run) -> None:
    out = await succeed(run, "calculate_concrete_quantities", length=5, width=4,
                        thickness="150 mm", waste_percent=0)
    assert out["concrete_volume"] == pytest.approx(3)
    # 3 x 1.54 = 4.62 m3 dry. One part in seven is cement: 0.66 m3, 950.4 kg, 19 bags.
    assert out["cement_bags"] == pytest.approx(19.008)
    assert out["sand"] == pytest.approx(1.32)
    assert out["gravel"] == pytest.approx(2.64)
    assert out["water"] == pytest.approx(475.2)
    assert out["cost"] is None
    many = await succeed(run, "calculate_concrete_quantities", length=5, width=4, thickness=0.15,
                         waste_percent=0, count=3, prices={"cement_bag": 1000})
    assert many["cost"] == pytest.approx(3 * 19008)


async def test_wall_by_hand(run: Run) -> None:
    out = await succeed(run, "calculate_block_wall", length=9.5, height=2.5, waste_percent=0)
    assert out["blocks"] == 200  # 20 along and 10 high
    assert out["mortar"] == pytest.approx((23.75 - 200 * 0.45 * 0.225) * 0.225)
    thin = await succeed(run, "calculate_block_wall", length=9.5, height=2.5, waste_percent=0,
                         block_thickness="150 mm", openings_area=11.875)
    assert thin["blocks"] == 100
    dry = await succeed(run, "calculate_block_wall", length=9, height=2.25, joint=0,
                        waste_percent=0)
    assert (dry["blocks"], dry["mortar"]) == (200, pytest.approx(0, abs=1e-12))
    assert "openings" in await refused(run, "calculate_block_wall", length=2, height=2,
                                       openings_area=4)
