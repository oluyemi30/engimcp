"""EngiMCP electrical power module."""

from collections.abc import Sequence

from engimcp_sdk import Discipline, EngineeringModule, ModuleManifest, ToolSpec

from .tools import TOOLS


class ElectricalModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.electrical", name="Electrical power",
        description="Solar and battery systems, cables, AC power and transformers.",
        version="0.3.0", discipline=Discipline.ELECTRICAL,
        validation="Each result is checked with an energy balance or a second formula.",
        test_suites=("tests/unit/test_electrical.py", "tests/unit/test_working.py"),
        limitations=("First sizing only. It does not check your wiring regulations.",
                     "Prices are the ones you type in: EngiMCP has no price list."))

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS


module = ElectricalModule()
