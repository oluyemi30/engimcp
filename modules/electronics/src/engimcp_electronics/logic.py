"""Ideal combinational logic: truth tables and simplification.

Expressions go through the small parser below. Nothing the caller writes is ever evaluated as code.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Mapping
from typing import Annotated, Literal

from engimcp_sdk import (
    Check,
    InvalidInputError,
    Origin,
    Provenance,
    Step,
    ToolContext,
    ToolInput,
    ToolOutput,
)
from pydantic import BaseModel, ConfigDict, Field, model_validator

SOLVED = Provenance(origin=Origin.CALCULATED, engine="engimcp-electronics", version="0.3.0")
MAX_INPUTS = 8
MAX_DEPTH = 60
SEARCH_LIMIT = 20_000

GateType = Literal["AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR", "BUFFER"]
Name = Annotated[str, Field(pattern=r"^[A-Za-z][A-Za-z0-9_]{0,19}$")]
Bits = Mapping[str, int]
Term = tuple[int, int]  # the inputs that are free, and the values of the others

_WORDS = {"AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR"}
_SYMBOLS = {"&": "AND", "*": "AND", "·": "AND", "|": "OR", "+": "OR", "^": "XOR", "⊕": "XOR",
            "!": "NOT", "~": "NOT", "¬": "NOT"}
_TOKEN = re.compile(r"\s*(?:([A-Za-z][A-Za-z0-9_]*)|([01](?![0-9A-Za-z_]))"
                    r"|(&&|\|\||[&*·|+^⊕!~¬'’()]))")
# From the loosest to the tightest.
_LEVELS = (("OR", "NOR"), ("XOR", "XNOR"), ("AND", "NAND"))


def _gate(kind: str, bits: list[int]) -> int:
    if kind in ("NOT", "BUFFER"):
        return bits[0] ^ (kind == "NOT")
    core = {"AND": min, "NAND": min, "OR": max, "NOR": max}.get(kind)
    out = core(bits) if core else sum(bits) % 2
    return int(out) ^ (kind in ("NAND", "NOR", "XNOR"))


class _Parser:
    """Recursive descent over a bounded text. Builds closures, and never calls ``eval``."""

    def __init__(self, text: str) -> None:
        self.names: list[str] = []
        self._tokens: list[tuple[str, str]] = []
        self._at = self._depth = 0
        spot, text = 0, text.strip()
        while spot < len(text):
            found = _TOKEN.match(text, spot)
            if not found:
                raise InvalidInputError(f"'{text[spot:].strip()[0]}' is not part of a logic "
                                        "expression")
            word, digit, mark = found.groups()
            if word and word.upper() in _WORDS:
                self._tokens.append(("op", word.upper()))
            elif word:
                self._tokens.append(("name", word))
            elif digit:
                self._tokens.append(("digit", digit))
            elif mark in "()'’":
                self._tokens.append(("mark", mark.replace("’", "'")))
            else:
                self._tokens.append(("op", _SYMBOLS[mark[0]]))
            spot = found.end()

    def parse(self) -> Callable[[Bits], int]:
        out = self._level(0)
        if self._at < len(self._tokens):
            raise InvalidInputError(f"there is no operator before '{self._tokens[self._at][1]}'. "
                                    "Write A AND B, not A B")
        return out

    def _peek(self) -> tuple[str, str]:
        return self._tokens[self._at] if self._at < len(self._tokens) else ("end", "the end")

    def _level(self, level: int) -> Callable[[Bits], int]:
        if level == len(_LEVELS):
            return self._unary()
        left = self._level(level + 1)
        while (token := self._peek())[0] == "op" and token[1] in _LEVELS[level]:
            self._at += 1
            left = self._join(token[1], left, self._level(level + 1))
        return left

    @staticmethod
    def _join(kind: str, a: Callable[[Bits], int], b: Callable[[Bits], int],
              ) -> Callable[[Bits], int]:
        return lambda bits: _gate(kind, [a(bits), b(bits)])

    def _unary(self) -> Callable[[Bits], int]:
        self._depth += 1
        if self._depth > MAX_DEPTH:
            raise InvalidInputError("the expression has too many levels")
        kind, text = self._peek()
        self._at += 1
        if (kind, text) == ("op", "NOT"):
            inner = self._unary()
            out: Callable[[Bits], int] = lambda bits: 1 - inner(bits)  # noqa: E731
        else:
            if kind == "name":
                if text not in self.names:
                    self.names.append(text)
                out = lambda bits: bits[text]  # noqa: E731
            elif kind == "digit":
                fixed = int(text)
                out = lambda bits: fixed  # noqa: E731
            elif (kind, text) == ("mark", "("):
                out = self._level(0)
                if self._peek() != ("mark", ")"):
                    raise InvalidInputError("a bracket is not closed")
                self._at += 1
            else:
                raise InvalidInputError(f"an input is missing before {text}")
            flips = 0
            while self._peek() == ("mark", "'"):
                self._at += 1
                flips += 1
            if flips % 2:
                plain = out
                out = lambda bits: 1 - plain(bits)  # noqa: E731
        self._depth -= 1
        return out


class Gate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: Name
    type: GateType
    inputs: list[Name] = Field(min_length=1, max_length=8,
                               description="Names of inputs or of other gates")


class LogicInput(ToolInput):
    expression: str | None = Field(
        default=None, min_length=1, max_length=400, examples=["A AND (B OR NOT C)"],
        description="AND, OR, NOT, NAND, NOR, XOR and XNOR, or the symbols & | ! ^, A' for NOT")
    gates: list[Gate] | None = Field(default=None, min_length=1, max_length=60,
                                     description="A circuit, instead of an expression")
    outputs: list[Name] | None = Field(
        default=None, min_length=1, max_length=8,
        description="Gates to read. Left out, every gate that drives no other gate")

    @model_validator(mode="after")
    def one_of_them(self) -> LogicInput:
        if (self.expression is None) == (self.gates is None):
            raise ValueError("give either an expression or gates")
        if self.outputs and self.gates is None:
            raise ValueError("outputs are for a circuit of gates")
        return self


class LogicOutput(BaseModel):
    name: str
    simplified: str = Field(description="Sum of products: · is AND, + is OR, ' is NOT")
    rows_that_give_1: list[int]
    exclusive_or: str | None = Field(description="The same output with only XOR, if there is one")
    shortest: bool = Field(description="True when no shorter sum of products exists")


class LogicRow(BaseModel):
    inputs: list[int]
    outputs: list[int]


class LogicResult(BaseModel):
    outputs: list[LogicOutput]
    inputs: list[str]
    truth_table: list[LogicRow]
    gate_levels: int | None = Field(description="Most gates in a row between an "
                                                "input and an output. Buffers do not count")


def _circuit(gates: list[Gate], wanted: list[str] | None,
             ) -> tuple[list[str], list[str], Callable[[Bits], list[int]], int]:
    table = {g.id: g for g in gates}
    if len(table) != len(gates):
        raise InvalidInputError("two gates have the same name")
    for g in gates:
        if (g.type in ("NOT", "BUFFER")) != (len(g.inputs) == 1):
            raise InvalidInputError(f"gate {g.id}: a {g.type} gate needs "
                                    + ("one input" if g.type in ("NOT", "BUFFER")
                                       else "two or more inputs"))
    names = sorted({n for g in gates for n in g.inputs if n not in table})
    order: list[Gate] = []
    level = dict.fromkeys(names, 0)
    left = list(gates)
    while left:
        ready = [g for g in left if all(n in level for n in g.inputs)]
        if not ready:
            raise InvalidInputError("the wires form a loop. Circuits with memory, such as "
                                    "flip-flops, are not supported yet")
        for g in ready:
            level[g.id] = (g.type != "BUFFER") + max(level[n] for n in g.inputs)
        order += ready
        left = [g for g in left if g.id not in level]
    used = {n for g in gates for n in g.inputs}
    ends = wanted or [g.id for g in gates if g.id not in used]
    if missing := [n for n in ends if n not in table]:
        raise InvalidInputError(f"there is no gate named {missing[0]}")
    if len(ends) > 8:
        raise InvalidInputError("the circuit has more than 8 outputs. Name the ones to read")

    def run(bits: Bits) -> list[int]:
        now = dict(bits)
        for g in order:
            now[g.id] = _gate(g.type, [now[n] for n in g.inputs])
        return [now[n] for n in ends]

    return names, ends, run, max(level[n] for n in ends)


def _product(term: Term, names: list[str]) -> str:
    free, value = term
    top = len(names) - 1
    parts = [n + ("" if value >> (top - i) & 1 else "'") for i, n in enumerate(names)
             if not free >> (top - i) & 1]
    return "·".join(parts) or "1"


def _primes(ones: list[int]) -> tuple[set[Term], list[tuple[Term, Term, Term]]]:
    """Merge rows that differ in one input until nothing merges (Quine-McCluskey)."""
    now: set[Term] = {(0, r) for r in ones}
    primes: set[Term] = set()
    merges: list[tuple[Term, Term, Term]] = []
    while now:
        merged: set[Term] = set()
        used: set[Term] = set()
        for free, value in sorted(now):
            for bit in (1 << i for i in range(MAX_INPUTS)):
                if free & bit or value & bit or (free, value | bit) not in now:
                    continue
                out = (free | bit, value)
                if out not in merged:
                    merges.append(((free, value), (free, value | bit), out))
                merged.add(out)
                used |= {(free, value), (free, value | bit)}
        primes |= now - used
        now = merged
    return primes, merges


def _cover(ones: list[int], primes: set[Term], width: int) -> tuple[list[Term], bool]:
    """The fewest terms that cover every row, then the fewest inputs. False if not proven."""
    rows = {p: frozenset(r for r in ones if r & ~p[0] == p[1]) for p in primes}

    def cost(terms: list[Term]) -> tuple[int, int]:
        return len(terms), sum(width - t[0].bit_count() for t in terms)

    best: list[Term] = []
    todo = set(ones)
    while todo:  # a greedy answer first, so there is always one
        pick = max(sorted(primes), key=lambda p: (len(rows[p] & todo), p[0].bit_count()))
        best.append(pick)
        todo -= rows[pick]
    ways = {r: [p for p in sorted(primes) if r in rows[p]] for r in ones}
    tries = 0

    def search(todo: frozenset[int], chosen: list[Term]) -> None:
        nonlocal best, tries
        tries += 1
        if not todo:
            if cost(chosen) < cost(best):
                best = list(chosen)
            return
        if tries > SEARCH_LIMIT or len(chosen) + 1 > len(best):
            return
        row = min(todo, key=lambda r: (len(ways[r]), r))
        for p in sorted(ways[row], key=lambda p: -len(rows[p] & todo)):
            search(todo - rows[p], [*chosen, p])

    search(frozenset(ones), [])
    return sorted(best, key=lambda t: (-t[0].bit_count(), -t[1])), tries <= SEARCH_LIMIT


def _exclusive_or(ones: list[int], names: list[str]) -> str | None:
    """Two or more inputs joined by XOR, if that is what the rows say."""
    top, rows = len(names) - 1, set(ones)
    matters = [i for i in range(len(names))
               if any((r in rows) != (r ^ (1 << (top - i)) in rows) for r in range(2 << top))]
    mask = sum(1 << (top - i) for i in matters)
    flip = 0 in rows
    if len(matters) < 2 or any((r in rows) != ((r & mask).bit_count() % 2 == 1) ^ flip
                               for r in range(2 << top)):
        return None
    text = " ⊕ ".join(names[i] for i in matters)
    return f"({text})'" if flip else text


def _simplify(ones: list[int], names: list[str]) -> tuple[str, bool, list[Step]]:
    total = 2 ** len(names)
    if not ones or len(ones) == total:
        fixed = "1" if ones else "0"
        return fixed, True, [Step(
            title="Read the truth table", formula="", value=len(ones),
            numbers=f"the output is {fixed} in every row", unit="rows",
            meaning=f"The inputs make no difference: the output is always {fixed}.")]
    primes, merges = _primes(ones)
    chosen, shortest = _cover(ones, primes, len(names))
    text = " + ".join(_product(t, names) for t in chosen)
    full = " + ".join(_product((0, r), names) for r in ones[:16])
    steps = [Step(title="Write one product for each row that gives 1", formula="",
                  numbers=full + (" + ..." if len(ones) > 16 else ""), value=len(ones), unit="rows",
                  meaning="An input that is 0 in the row is written with a ' for NOT.")]
    kept = [m for m in merges if any(m[2][0] & ~c[0] == 0 and m[2][1] & ~c[0] == c[1]
                                     for c in chosen)][:12]
    steps += [Step(title="Combine two products that differ in one input", formula="X·Y + X·Y' = X",
                   numbers=f"{_product(b, names)} + {_product(a, names)} = {_product(out, names)}",
                   meaning="The input that changes does not matter, so it goes.")
              for a, b, out in kept]
    steps.append(Step(title="Keep the fewest products that cover every row", formula="",
                      numbers=text, value=len(chosen), unit="products",
                      meaning="This gives the same output as the original in every row."))
    return text, shortest, steps


def analyze_logic(data: LogicInput, ctx: ToolContext) -> ToolOutput:
    levels: int | None = None
    if data.gates is not None:
        names, ends, run, levels = _circuit(data.gates, data.outputs)
    else:
        assert data.expression is not None  # noqa: S101 - guaranteed by the validator
        parser = _Parser(data.expression)
        solve = parser.parse()
        names, ends = sorted(parser.names), ["output"]

        def run(bits: Bits) -> list[int]:
            return [solve(bits)]
    if not names:
        raise InvalidInputError("there is no input: use a letter such as A")
    if len(names) > MAX_INPUTS:
        raise InvalidInputError(f"use at most {MAX_INPUTS} inputs. This has {len(names)}")
    top = len(names) - 1
    rows = [[r >> (top - i) & 1 for i in range(len(names))] for r in range(2 ** len(names))]
    table = [LogicRow(inputs=row, outputs=run(dict(zip(names, row, strict=True)))) for row in rows]
    outputs: list[LogicOutput] = []
    checks: list[Check] = []
    working: list[Step] = []
    for i, name in enumerate(ends):
        ones = [r for r, row in enumerate(table) if row.outputs[i]]
        text, shortest, steps = _simplify(ones, names)
        outputs.append(LogicOutput(name=name, simplified=text, rows_that_give_1=ones,
                                   exclusive_or=_exclusive_or(ones, names), shortest=shortest))
        # Read the simplified text back in and try every row.
        again = _Parser(text).parse()
        checks.append(Check(name=f"simplified_{name}_matches_every_row", passed=all(
            again(dict(zip(names, row.inputs, strict=True))) == row.outputs[i] for row in table)))
        if len(ends) > 1:
            steps = [s.model_copy(update={"title": f"{name}: {s.title}"}) for s in steps]
        working += steps
    unsure = [o.name for o in outputs if not o.shortest]
    return ToolOutput(
        result=LogicResult(outputs=outputs, inputs=names, truth_table=table, gate_levels=levels),
        method="Every combination of the inputs, then the Quine-McCluskey method",
        assumptions=["Ideal logic: no gate delay, voltage levels, fan-out or noise",
                     "The simplified form is a sum of products. A form with XOR can use fewer "
                     "gates"],
        warnings=[f"A shorter form of {', '.join(unsure)} may exist: the search was stopped."]
        if unsure else [],
        checks=checks, working=working, provenance=SOLVED)
