"""Clocked logic: flip-flops, counters and shift registers, one step at a time."""

from __future__ import annotations

from typing import Annotated, Literal

from engimcp_sdk import Check, InvalidInputError, Series, ToolContext, ToolInput, ToolOutput
from pydantic import BaseModel, ConfigDict, Field

from .logic import SOLVED, GateType, Name, _gate

FLIP_FLOPS = {"DFF": 2, "TFF": 2, "JKFF": 3}
Level = Literal[0, 1]


class Cell(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: Name
    type: GateType | Literal["DFF", "TFF", "JKFF"]
    inputs: list[Name] = Field(min_length=1, max_length=8, description="For a flip-flop, the "
                               "clock is last: D CLK, T CLK, or J K CLK")
    start: Level = Field(default=0, description="What a flip-flop holds at the start")


class SequentialInput(ToolInput):
    cells: list[Cell] = Field(min_length=1, max_length=60)
    inputs: dict[Name, Annotated[list[Level], Field(min_length=1, max_length=256)]] = Field(
        min_length=1, max_length=12, description="Each input's level in every step. The last one "
                                                 "holds when the list is short")
    steps: int = Field(default=16, ge=1, le=256)
    outputs: list[Name] | None = Field(default=None, min_length=1, max_length=16)


class SequentialResult(BaseModel):
    final: dict[str, int]
    axis: list[float]
    signals: list[Series]


def simulate_logic(data: SequentialInput, ctx: ToolContext) -> ToolOutput:
    cells = {c.id: c for c in data.cells}
    if len(cells) != len(data.cells) or set(cells) & set(data.inputs):
        raise InvalidInputError("every gate and input needs a name of its own")
    for c in data.cells:
        need = FLIP_FLOPS.get(c.type) or (1 if c.type in ("NOT", "BUFFER") else None)
        if (need and len(c.inputs) != need) or (not need and len(c.inputs) < 2):
            raise InvalidInputError(f"{c.id}: a {c.type} needs {need or 'two or more'} inputs")
        if missing := [n for n in c.inputs if n not in cells and n not in data.inputs]:
            raise InvalidInputError(f"{c.id}: nothing is named {missing[0]}")
    flops = [c for c in data.cells if c.type in FLIP_FLOPS]
    order: list[Cell] = []
    known = {*data.inputs, *(f.id for f in flops)}
    left = [c for c in data.cells if c.type not in FLIP_FLOPS]
    while left:
        ready = [c for c in left if known.issuperset(c.inputs)]
        if not ready:
            raise InvalidInputError("some gates feed back into themselves without a flip-flop")
        order += ready
        known |= {c.id for c in ready}
        left = [c for c in left if c.id not in known]
    wanted = data.outputs or [*data.inputs, *(c.id for c in data.cells)][:16]
    if unknown := [n for n in wanted if n not in known]:
        raise InvalidInputError(f"nothing is named {unknown[0]}")
    held = {f.id: int(f.start) for f in flops}

    def settle(step: int) -> dict[str, int]:
        now = {n: int(v[min(step, len(v) - 1)]) for n, v in data.inputs.items()} | held
        for c in order:
            now[c.id] = _gate(c.type, [now[n] for n in c.inputs])
        return now

    before = settle(0)
    history = [before]
    for step in range(1, data.steps):
        now = settle(step)
        # A flip-flop can drive the clock of another, so look for new edges until it is quiet.
        for _ in range(4 * len(flops) + 1):
            edges = [f for f in flops if now[f.inputs[-1]] > before[f.inputs[-1]]]
            if not edges:
                break
            for f in edges:  # what stood at the inputs just before the edge counts
                q, first = held[f.id], before[f.inputs[0]]
                held[f.id] = (first if f.type == "DFF" else q ^ first if f.type == "TFF"
                              else int((first and not q) or (not before[f.inputs[1]] and q)))
            before, now = now, settle(step)
        else:
            raise InvalidInputError("the clocks chase each other and never settle")
        before = now
        history.append(now)
    quiet = all(settle(data.steps - 1)[n] == history[-1][n] for n in known)
    return ToolOutput(
        result=SequentialResult(
            final={n: history[-1][n] for n in wanted},
            axis=[float(i) for i in range(data.steps)],
            signals=[Series(name=n, unit="", samples=[float(h[n]) for h in history])
                     for n in wanted]),
        method="One step at a time. A flip-flop changes when its clock goes from 0 to 1",
        assumptions=["Ideal logic: no gate delay, set-up time or hold time",
                     "An input that changes together with the clock counts from the next edge",
                     "Step 0 is the starting state, so it has no clock edge"],
        warnings=["Real ripple counters show wrong values for a moment while the change passes "
                  "through."] if any(n in {f.id for f in flops} or n in {c.id for c in order}
                                     for f in flops for n in f.inputs[-1:]) else [],
        checks=[Check(name="settled_at_the_last_step", passed=quiet)], provenance=SOLVED)
