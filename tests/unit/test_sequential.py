from typing import Any

import pytest

from ..conftest import Run, refused, succeed

CLOCK = [0, 1] * 16


def cell(name: str, kind: str, *inputs: str) -> dict[str, Any]:
    return {"id": name, "type": kind, "inputs": list(inputs)}


def trace(out: dict[str, Any], name: str) -> list[int]:
    return [int(v) for v in next(s for s in out["signals"] if s["name"] == name)["samples"]]


async def test_ripple_counter_counts(run: Run) -> None:
    out = await succeed(run, "simulate_logic", steps=32, inputs={"CLK": CLOCK, "ON": [1]}, cells=[
        cell("Q0", "TFF", "ON", "CLK"), cell("N0", "NOT", "Q0"), cell("Q1", "TFF", "ON", "N0"),
        cell("N1", "NOT", "Q1"), cell("Q2", "TFF", "ON", "N1")])
    # N0 rises when Q0 falls, so this counts up.
    count = [a + 2 * b + 4 * c for a, b, c in zip(*(trace(out, q) for q in ("Q0", "Q1", "Q2")),
                                                  strict=True)]
    assert count == [((i + 1) // 2) % 8 for i in range(32)]


async def test_synchronous_counter_agrees(run: Run) -> None:
    out = await succeed(run, "simulate_logic", steps=32, inputs={"CLK": CLOCK, "ON": [1]}, cells=[
        cell("Q0", "JKFF", "ON", "ON", "CLK"), cell("Q1", "JKFF", "Q0", "Q0", "CLK"),
        cell("G", "AND", "Q0", "Q1"), cell("Q2", "JKFF", "G", "G", "CLK")])
    count = [a + 2 * b + 4 * c for a, b, c in zip(*(trace(out, q) for q in ("Q0", "Q1", "Q2")),
                                                  strict=True)]
    assert count == [((i + 1) // 2) % 8 for i in range(32)]


async def test_shift_register(run: Run) -> None:
    out = await succeed(run, "simulate_logic", steps=12,
                        inputs={"CLK": CLOCK, "IN": [1, 1, 0]},
                        cells=[cell("A", "DFF", "IN", "CLK"), cell("B", "DFF", "A", "CLK"),
                               cell("C", "DFF", "B", "CLK")])
    # The 1 moves one place at each edge. It is not passed through all three at once.
    assert trace(out, "A") == [0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    assert trace(out, "B") == [0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0]
    assert trace(out, "C") == [0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0]


@pytest.mark.parametrize(("j", "k", "wanted"), [(0, 0, [0, 0]), (1, 0, [1, 1]), (0, 1, [0, 0]),
                                                (1, 1, [1, 0])])
async def test_jk(run: Run, j: int, k: int, wanted: list[int]) -> None:
    out = await succeed(run, "simulate_logic", steps=4, inputs={"CLK": CLOCK, "J": [j], "K": [k]},
                        cells=[cell("Q", "JKFF", "J", "K", "CLK")])
    assert [trace(out, "Q")[1], trace(out, "Q")[3]] == wanted


async def test_sequential_mistakes(run: Run) -> None:
    async def message(**arguments: Any) -> str:
        return await refused(run, "simulate_logic", **arguments)
    assert "without a flip-flop" in await message(
        inputs={"S": [0], "R": [0]}, cells=[cell("Q", "NOR", "R", "P"), cell("P", "NOR", "S", "Q")])
    assert "nothing is named" in await message(inputs={"A": [0]}, cells=[cell("Q", "NOT", "B")])
    assert "needs 3 inputs" in await message(inputs={"A": [0]}, cells=[cell("Q", "JKFF", "A")])
    assert "never settle" in await message(
        inputs={"GO": [0, 1], "ON": [1]}, steps=2,
        cells=[cell("A", "TFF", "ON", "X"), cell("B", "TFF", "ON", "Y"),
               cell("X", "XOR", "GO", "A", "B"), cell("Y", "NOT", "X")])
