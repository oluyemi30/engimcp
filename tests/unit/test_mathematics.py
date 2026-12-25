import math

import pytest

from ..conftest import Run, refused, succeed


async def test_unit_conversion(run: Run) -> None:
    out = await succeed(run, "convert_units", value=1, from_unit="atm", to_unit="Pa")
    assert out["value"] == pytest.approx(101325)
    assert "cannot convert" in await refused(run, "convert_units", value=1, from_unit="kg",
                                             to_unit="m")


@pytest.mark.parametrize(("expression", "expected"), [
    ("2 + 3 * 4", 14), ("2^10", 1024), ("-2**2", -4), ("sqrt(3**2 + 4**2)", 5),
    ("log(e)", 1), ("log(8, 2)", 3), ("atan2(1, 1)", math.pi / 4), ("-7 % 3", 2), ("7 % -3", -2),
])
async def test_expression(run: Run, expression: str, expected: float) -> None:
    out = await succeed(run, "calculate_expression", expression=expression)
    assert out["value"] == pytest.approx(expected)


async def test_degrees(run: Run) -> None:
    for expression, expected in (("sin(30)", 0.5), ("asin(0.5)", 30), ("atan2(1, 1)", 45)):
        out = await succeed(run, "calculate_expression", expression=expression,
                            angle_unit="degree")
        assert out["value"] == pytest.approx(expected)


@pytest.mark.parametrize("expression", ["1/0", "sqrt(-1)", "x + 1", "exp(9999)", "(-8)**(1/3)",
                                        "1 +", "sin()", "'a'", "True"])
async def test_expression_errors(run: Run, expression: str) -> None:
    await refused(run, "calculate_expression", expression=expression)


@pytest.mark.parametrize(("operation", "expression", "expected"), [
    ("expand", "(x + 1)**2", "x**2 + 2*x + 1"), ("factor", "x**2 - 1", "(x - 1)*(x + 1)"),
    ("simplify", "sin(x)**2 + cos(x)**2", "1"), ("differentiate", "x**3 + a*x", "a + 3*x**2"),
    ("integrate", "2*x", "x**2"),
])
async def test_symbolic(run: Run, operation: str, expression: str, expected: str) -> None:
    out = await succeed(run, "calculate_symbolic", operation=operation, expression=expression)
    assert out["expression"] == expected


async def test_definite_integral(run: Run) -> None:
    out = await succeed(run, "calculate_symbolic", operation="integrate", expression="sin(x)",
                        lower="0", upper="pi")
    assert out["numeric_value"] == 2
    await refused(run, "calculate_symbolic", operation="integrate", expression="x", lower="0")
    message = await refused(run, "calculate_symbolic", operation="integrate",
                            expression="exp(sin(x)*x)")
    assert "calculate_numerical_integral" in message


async def test_solve(run: Run) -> None:
    out = await succeed(run, "calculate_equation_solution", equation="x**2 - 5*x + 6 = 0")
    assert [s["exact"] for s in out["solutions"]] == ["2", "3"]
    out = await succeed(run, "calculate_equation_solution", equation="v = i*r", variable="r")
    assert out["solutions"][0]["exact"] == "v/i"
    out = await succeed(run, "calculate_equation_solution", equation="x**2 + 1 = 0")
    assert len(out["solutions"]) == 2
    await refused(run, "calculate_equation_solution", equation="a = b = c", variable="a")


async def test_root(run: Run) -> None:
    out = await succeed(run, "calculate_numerical_root", expression="cos(x) - x", lower=0, upper=1)
    assert out["root"] == pytest.approx(0.7390851332151607)
    await refused(run, "calculate_numerical_root", expression="x**2 + 1", lower=-1, upper=1)


async def test_a_discontinuity_is_not_reported_as_a_root(run: Run) -> None:
    result = await run("calculate_numerical_root", expression="1/(x - 0.3)", lower=0, upper=1)
    assert result.status == "success"
    assert not result.validation.checks[0].passed
    assert any("Do not rely" in w for w in result.warnings)


async def test_numerical_integral(run: Run) -> None:
    out = await succeed(run, "calculate_numerical_integral", expression="exp(-x**2)", lower=-6,
                        upper=6)
    assert out["value"] == pytest.approx(math.sqrt(math.pi))


async def test_matrices(run: Run) -> None:
    async def matrix(**kw: object) -> dict:
        return await succeed(run, "calculate_matrix", **kw)
    out = await matrix(operation="determinant", a=[[1, 2], [3, 4]])
    assert out["scalar"] == pytest.approx(-2)
    assert (await matrix(operation="solve", a=[[2, 0], [0, 4]], b=[[2], [8]]))["matrix"] == [[1],
                                                                                            [2]]
    assert (await matrix(operation="multiply", a=[[1, 2]], b=[[3], [4]]))["matrix"] == [[11]]
    assert (await matrix(operation="transpose", a=[[1, 2]]))["matrix"] == [[1], [2]]
    assert (await matrix(operation="rank", a=[[1, 2], [2, 4]]))["scalar"] == 1
    inverse = (await matrix(operation="inverse", a=[[4, 7], [2, 6]]))["matrix"]
    assert inverse[0] == pytest.approx([0.6, -0.7])
    values = (await matrix(operation="eigenvalues", a=[[0, -1], [1, 0]]))["eigenvalues"]
    assert sorted(v["imaginary"] for v in values) == pytest.approx([-1, 1])


@pytest.mark.parametrize("arguments", [
    {"operation": "inverse", "a": [[1, 2], [2, 4]]}, {"operation": "inverse", "a": [[1, 2]]},
    {"operation": "multiply", "a": [[1]]}, {"operation": "determinant", "a": [[1, 2], [3]]},
    {"operation": "multiply", "a": [[1, 2]], "b": [[1, 2]]},
    {"operation": "determinant", "a": [[1.0] * 51] * 51},
])
async def test_matrix_errors(run: Run, arguments: dict) -> None:
    await refused(run, "calculate_matrix", **arguments)
