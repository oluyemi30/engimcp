import math

import pytest

from ..conftest import Run, refused, succeed


async def test_first_order_response(run: Run) -> None:
    out = await succeed(run, "analyze_control_system", numerator=[3], denominator=[2, 1])
    assert out["stable"] and out["steady_state"] == pytest.approx(3)
    assert out["rise_time"] == pytest.approx(2 * math.log(9), rel=0.01)
    assert out["settling_time"] == pytest.approx(2 * math.log(50), rel=0.01)


async def test_second_order_overshoot(run: Run) -> None:
    out = await succeed(run, "analyze_control_system", numerator=[1], denominator=[1, 0.4, 1])
    assert out["overshoot_percent"] == pytest.approx(
        100 * math.exp(-math.pi * 0.2 / math.sqrt(1 - 0.04)), rel=0.005)


async def test_margins_of_a_textbook_loop(run: Run) -> None:
    # L = K / (s (s + 1)(s + 2)) reaches instability at K = 6.
    plant = {"numerator": [1], "denominator": [1, 3, 2, 0], "feedback": True}
    out = await succeed(run, "analyze_control_system", **plant)
    assert out["gain_margin_db"] == pytest.approx(20 * math.log10(6), rel=1e-6)
    assert out["phase_margin"] == pytest.approx(53.4, abs=0.1)
    assert out["steady_state"] == pytest.approx(1)
    unstable = await succeed(run, "analyze_control_system", proportional_gain=10, **plant)
    assert not unstable["stable"] and unstable["steady_state"] is None


async def test_integral_action_removes_the_error(run: Run) -> None:
    plant = {"numerator": [1], "denominator": [1, 1], "feedback": True, "proportional_gain": 2}
    assert (await succeed(run, "analyze_control_system", **plant))["steady_state"] == \
        pytest.approx(2 / 3)
    out = await succeed(run, "analyze_control_system", integral_gain=1, **plant)
    assert out["steady_state"] == pytest.approx(1)


async def test_control_errors(run: Run) -> None:
    assert "higher power" in await refused(run, "analyze_control_system", numerator=[1, 0, 0],
                                           denominator=[1, 1])
    assert "not zero" in await refused(run, "analyze_control_system", numerator=[1],
                                       denominator=[0])


async def test_arm_forward_and_back(run: Run) -> None:
    angles = await succeed(run, "calculate_arm_angles", first_link=0.3, second_link=0.25, x=0.35,
                           y=0.2)
    for pose in (angles["elbow_up"], angles["elbow_down"]):
        out = await succeed(run, "calculate_arm_position", joints=[
            {"angle": pose["shoulder"], "length": 0.3}, {"angle": pose["elbow"], "length": 0.25}])
        assert (out["x"], out["y"]) == pytest.approx((0.35, 0.2))
        assert out["yaw"] == pytest.approx(pose["shoulder"] + pose["elbow"])
    assert "cannot reach" in await refused(run, "calculate_arm_angles", first_link=0.3,
                                           second_link=0.25, x=1, y=0)


async def test_arm_in_three_dimensions(run: Run) -> None:
    out = await succeed(run, "calculate_arm_position", joints=[
        {"angle": 90, "offset": 0.4, "twist": 90}, {"angle": 0, "length": 0.3}])
    assert (out["x"], out["y"], out["z"]) == pytest.approx((0, 0.3, 0.4), abs=1e-12)
