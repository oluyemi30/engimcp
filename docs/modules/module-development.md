# Writing a module

```python
from typing import Annotated

from engimcp_sdk import (SI, Check, Discipline, EngineeringModule, ModuleManifest, Origin,
                         Provenance, ToolContext, ToolInput, ToolOutput, ToolSpec)
from pydantic import BaseModel


class BeamInput(ToolInput):
    force: Annotated[float, SI("newton", "2 kN", gt=0)]
    length: Annotated[float, SI("metre", "1.5 m", gt=0)]


class BeamResult(BaseModel):
    maximum_moment: float


def calculate_cantilever_moment(data: BeamInput, ctx: ToolContext) -> ToolOutput:
    return ToolOutput(
        result=BeamResult(maximum_moment=data.force * data.length),
        units={"maximum_moment": "N*m"},
        method="M = F x L",
        assumptions=["A point load at the free end", "Self-weight is ignored"],
        provenance=Provenance(origin=Origin.CALCULATED, engine="acme-beams", version="1.0.0"),
    )


class Beams(EngineeringModule):
    manifest = ModuleManifest(id="acme.beams", name="Beams", description="Simple beam formulas.",
                              version="1.0.0", discipline=Discipline.CIVIL)

    def tools(self):
        return [ToolSpec("calculate_cantilever_moment", "Cantilever moment",
                         "Largest bending moment of a cantilever with a load at its end.",
                         BeamInput, BeamResult, calculate_cantilever_moment)]


module = Beams()
```

Register it in the package's `pyproject.toml`:

```toml
[project.entry-points."engimcp.modules"]
"acme.beams" = "acme_beams:module"
```

Install the package next to EngiMCP, then run `engimcp modules trust acme-beams:acme.beams`.

## What a good tool does

- Its name starts with calculate, analyze, simulate, generate, validate, inspect, convert or troubleshoot.
- It raises `InvalidInputError` with a message that says how to fix the input.
- It lists its assumptions, and warns when the answer is easy to misuse.
- Its checks are independent: another formula, a conservation law, or a residual.
- It asks only for the permissions it needs, and declares them in the manifest.
- It sets `isolated=True` if some input could make it run for a very long time.

To run an external program, start it with an argument list and never a shell. Build its input from
validated values, use a temporary folder, and stop the process in a `finally` block. See
`integrations/ngspice`.
