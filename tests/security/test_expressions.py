import pytest
from engimcp_mathematics.expressions import evaluate, parse, to_sympy
from engimcp_sdk import InvalidInputError

HOSTILE = [
    "__import__('os').system('id')", "().__class__", "x.__class__", "[1][0]", "lambda: 1",
    "(1).real", "f'{1}'", "x if x else x", "[i for i in (1,2)]", "open('/etc/passwd')",
    "exec('1')", "sin(*[1])", "sin(x=1)", "sin.__globals__", "x := 1", "{1: 2}", "1 if 1 else 2",
    "x\x00", "1;2", "(" * 500 + "1" + ")" * 500, "+".join(["x"] * 400),
]


@pytest.mark.parametrize("text", HOSTILE)
def test_neither_evaluator_accepts_python(text: str) -> None:
    with pytest.raises(InvalidInputError):
        evaluate(parse(text), {"x": 1.0})
    with pytest.raises(InvalidInputError):
        to_sympy(parse(text), {"x": 1})


@pytest.mark.parametrize("text", ["9**9**9**9", "10**400", "exp(1000)"])
def test_huge_numbers_fail_fast(text: str) -> None:
    with pytest.raises(InvalidInputError):
        evaluate(parse(text), {})
