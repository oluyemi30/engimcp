"""EngiMCP parametric part module."""

from collections.abc import Sequence

from engimcp_sdk import Discipline, EngineeringModule, ModuleManifest, Permission, ToolSpec

from .tools import TOOLS


class DesignModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.design", name="Part design",
        description="Plates, flanges, brackets and gears as 3D models and outlines for cutting.",
        version="0.2.0", discipline=Discipline.DESIGN,
        permissions=(Permission.COMPUTE, Permission.ARTIFACT_WRITE),
        validation="The model's volume is compared with a formula where one exists.",
        test_suites=("tests/unit/test_design.py",),
        limitations=("Four kinds of part.", "Not a replacement for CAD software."))

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS


module = DesignModule()
