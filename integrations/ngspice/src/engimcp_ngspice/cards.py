"""Allow-list for SPICE cards that come from outside EngiMCP.

ngspice decks can run shell commands (``.control``) and read files (``.include``, XSPICE
``filesource``). Only passive, source and semiconductor cards are let through.
"""

from __future__ import annotations

import re

from engimcp_sdk import InvalidInputError

_DEVICE = re.compile(r"^[RCLKVIDQMJEFGHBSWX][A-Za-z0-9_]*(?:\s+\S+){3,}$", re.I)
_MODEL = re.compile(r"^\.model\s+[A-Za-z][\w-]*\s+(?:R|C|L|SW|CSW|D|NPN|PNP|NMOS|PMOS|NJF|PJF)\b",
                    re.I)
_SUBCKT = re.compile(r"^\.(?:subckt\s+[A-Za-z]\w*(?:\s+\w+)+|ends(?:\s+\w+)?)\s*$", re.I)
_TEXT = re.compile(r"^[A-Za-z0-9_ \t.,+\-*/=()<>?:{}^|&!']*$")


def check_card(card: str) -> list[str]:
    """Return the card's lines, or raise if any line is not on the allow-list."""
    lines = [line.strip() for line in card.splitlines() if line.strip()]
    for line in lines:
        allowed = _DEVICE.match(line) or _MODEL.match(line) or _SUBCKT.match(line)
        if len(line) > 1000 or not allowed or not _TEXT.match(line):
            raise InvalidInputError(f"SPICE card is not allowed: '{line[:80]}'")
    return lines
