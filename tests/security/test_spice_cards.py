import pytest
from engimcp_ngspice import check_card
from engimcp_sdk import InvalidInputError


@pytest.mark.parametrize("card", [
    ".control", ".include /etc/passwd", ".lib x", ".inc x", "shell id", "* comment", "+ 1k",
    "R1 a b 1k\n.control\nshell id\n.endc", "A1 a b file", '.model f filesource(file="/etc/x")',
    "V1 a 0 pwl file='/etc/passwd' \"x\"", "R1 a b `id`", "R1 a b $x", ".end", ".save all",
    ".model x D_FILE()", "R1 a b [1]", "R1 a b \\n", ".csparam x=1", "R" + "1" * 1000 + " a b 1",
])
def test_dangerous_cards_are_refused(card: str) -> None:
    with pytest.raises(InvalidInputError):
        check_card(card)


@pytest.mark.parametrize("card", [
    "R1 1 2 1k", "C1 1 0 1e-06", "V1 1 0 PULSE(0 5 0 1e-6 1e-6 4e-4 1e-3)", "D1 1 0 DLED",
    ".model DLED D(IS=1e-14 N=2.0)", ".model MOSN NMOS(VTO=2.1 KP=0.05)",
    ".subckt NOT7404 a y\nBy y 0 V = (V(a) > 2.5) ? 0 : 5\n.ends NOT7404", "X1 1 2 3 OPAMP",
])
def test_ordinary_cards_pass(card: str) -> None:
    assert check_card(card) == card.splitlines()
