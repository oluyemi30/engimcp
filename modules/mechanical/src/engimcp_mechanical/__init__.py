"""EngiMCP mechanical module."""

from collections.abc import Sequence

from engimcp_sdk import Discipline, EngineeringModule, ModuleManifest, ToolSpec

from .tools import TOOLS


class MechanicalModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.mechanical", name="Mechanical",
        description="Stress, shafts, fatigue, springs, gears, bolts, pressure vessels and "
                    "vibration.",
        version="0.3.0", discipline=Discipline.MECHANICAL,
        validation="Each result is checked with a second formula or a force balance. The tests "
                   "compare results with worked examples.",
        test_suites=("tests/unit/test_mechanical.py",),
        limitations=("Closed-form theory only: no finite element analysis.",))

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS


module = MechanicalModule()
