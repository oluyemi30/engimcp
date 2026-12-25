"""EngiMCP fluids, heat and process module."""

from collections.abc import Sequence

from engimcp_sdk import Discipline, EngineeringModule, ModuleManifest, ToolSpec

from .tools import TOOLS


class FluidsModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.fluids", name="Fluids, heat and process",
        description="Pipe flow, heat loss, heat exchangers, compressible gas flow and chemical "
                    "reactors.",
        version="0.3.0", discipline=Discipline.FLUIDS,
        validation="Each result is checked with a conservation law or a second method. The tests "
                   "compare results with published tables.",
        test_suites=("tests/unit/test_fluids.py",),
        limitations=("One-dimensional and steady: no CFD.",))

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS


module = FluidsModule()
