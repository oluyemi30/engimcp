import itertools
import random
import time
from typing import Any

import pytest

from ..conftest import Run, refused, succeed

HALF_ADDER = [{"id": "SUM", "type": "XOR", "inputs": ["A", "B"]},
              {"id": "CARRY", "type": "AND", "inputs": ["A", "B"]}]
FULL_ADDER = [{"id": "X1", "type": "XOR", "inputs": ["A", "B"]},
              {"id": "SUM", "type": "XOR", "inputs": ["X1", "CIN"]},
              {"id": "N1", "type": "AND", "inputs": ["X1", "CIN"]},
              {"id": "N2", "type": "AND", "inputs": ["A", "B"]},
              {"id": "CARRY", "type": "OR", "inputs": ["N1", "N2"]}]


def column(out: dict[str, Any], name: str = "output") -> list[int]:
    i = [o["name"] for o in out["outputs"]].index(name)
    return [row["outputs"][i] for row in out["truth_table"]]


@pytest.mark.parametrize(("kind", "wanted"), [
    ("AND", [0, 0, 0, 1]), ("OR", [0, 1, 1, 1]), ("NAND", [1, 1, 1, 0]), ("NOR", [1, 0, 0, 0]),
    ("XOR", [0, 1, 1, 0]), ("XNOR", [1, 0, 0, 1])])
async def test_every_gate(run: Run, kind: str, wanted: list[int]) -> None:
    assert column(await succeed(run, "analyze_logic", expression=f"A {kind} B")) == wanted
    gate = [{"id": "OUT", "type": kind, "inputs": ["A", "B"]}]
    assert column(await succeed(run, "analyze_logic", gates=gate), "OUT") == wanted


@pytest.mark.parametrize(("text", "simple"), [
    ("A AND B OR A AND NOT B", "A"),
    ("A OR A AND B", "A"),
    ("NOT (A AND B)", "A' + B'"),
    ("A·B + A'·C + B·C", "A·B + A'·C"),  # the consensus term goes
    ("A AND NOT A", "0"),
    ("A OR 1", "1"),
    ("a''", "a"),
    ("A | B & C", "A + B·C"),  # AND binds tighter than OR
    ("!(A ^ B)", "A·B + A'·B'"),
])
async def test_simplification(run: Run, text: str, simple: str) -> None:
    out = await succeed(run, "analyze_logic", expression=text)
    assert out["outputs"][0]["simplified"] == simple


async def test_adders_add(run: Run) -> None:
    half = await succeed(run, "analyze_logic", gates=HALF_ADDER)
    assert half["outputs"][0]["exclusive_or"] == "A ⊕ B"
    full = await succeed(run, "analyze_logic", gates=FULL_ADDER)
    assert [o["name"] for o in full["outputs"]] == ["SUM", "CARRY"]
    for row in full["truth_table"]:
        assert row["outputs"][0] + 2 * row["outputs"][1] == sum(row["inputs"])
    assert full["outputs"][0]["exclusive_or"] == "A ⊕ B ⊕ CIN"
    assert full["outputs"][1]["simplified"] == "A·B + A·CIN + B·CIN"
    assert full["gate_levels"] == 3


async def test_random_functions_are_the_same_and_minimal(run: Run) -> None:
    """Compare the number of products with an exhaustive search over every product."""
    pick = random.Random(7)  # noqa: S311
    for _ in range(25):
        ones = sorted(pick.sample(range(8), pick.randint(1, 7)))
        text = " + ".join("·".join(n if r >> (2 - i) & 1 else f"{n}'" for i, n in enumerate("ABC"))
                          for r in ones)
        out = await succeed(run, "analyze_logic", expression=text)
        assert column(out) == [int(r in ones) for r in range(8)]
        products = []
        for signs in itertools.product((0, 1, None), repeat=3):
            rows = {r for r in range(8) if all(s is None or r >> (2 - i) & 1 == s
                                               for i, s in enumerate(signs))}
            if rows <= set(ones):
                products.append(rows)
        fewest = next(n for n in range(1, 9) if any(
            set().union(*c) == set(ones) for c in itertools.combinations(products, n)))
        assert len(out["outputs"][0]["simplified"].split(" + ")) == fewest
        assert out["outputs"][0]["shortest"]


async def test_working_reads_like_a_lesson(run: Run) -> None:
    result = await run("analyze_logic", expression="A AND B OR A AND NOT B")
    lines = [s.numbers for s in result.working]
    assert lines == ["A·B' + A·B", "A·B + A·B' = A", "A"]


async def test_the_largest_input_stays_quick(run: Run) -> None:
    names = "ABCDEFGH"
    started = time.monotonic()
    parity = await succeed(run, "analyze_logic", expression=" XOR ".join(names))
    assert sum(column(parity)) == 128
    pick = random.Random(3)  # noqa: S311
    for _ in range(3):  # tangled circuits of many gates
        gates = [{"id": f"G{i}", "type": pick.choice(["AND", "OR", "XOR", "NAND"]),
                  "inputs": pick.sample([*names, *(f"G{j}" for j in range(i))], 3)}
                 for i in range(60)]
        await succeed(run, "analyze_logic", gates=gates, outputs=["G57", "G58", "G59"])
    assert time.monotonic() - started < 15


@pytest.mark.parametrize(("arguments", "message"), [
    ({"expression": "A B"}, "no operator"),
    ({"expression": "A AND"}, "missing"),
    ({"expression": "(A"}, "bracket"),
    ({"expression": "A)"}, "no operator"),
    ({"expression": "A = B"}, "'='"),
    ({"expression": "__import__"}, "'_'"),
    ({"expression": "1"}, "no input"),
    ({"expression": "(" * 200 + "A" + ")" * 199}, "levels"),
    ({"expression": " + ".join("ABCDEFGHI")}, "at most 8"),
    ({"gates": [{"id": "Q", "type": "NOR", "inputs": ["R", "P"]},
                {"id": "P", "type": "NOR", "inputs": ["S", "Q"]}]}, "loop"),
    ({"gates": [{"id": "Q", "type": "NOT", "inputs": ["A", "B"]}]}, "one input"),
    ({"gates": [{"id": "Q", "type": "AND", "inputs": ["A"]}]}, "two or more"),
    ({"gates": HALF_ADDER, "outputs": ["NO"]}, "no gate named"),
])
async def test_mistakes_are_explained(run: Run, arguments: dict[str, Any], message: str) -> None:
    assert message in await refused(run, "analyze_logic", **arguments)
