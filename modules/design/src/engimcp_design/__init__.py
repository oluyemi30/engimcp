"""EngiMCP parametric part module."""

from collections.abc import Sequence

from engimcp_sdk import Discipline, EngineeringModule, ModuleManifest, Permission, ToolSpec

from .plans import PlanInput, PlanResult, generate_floor_plan
from .tools import TOOLS

FLOOR_PLAN = ToolSpec(
    "generate_floor_plan", "Floor plan",
    "Turn rooms, doors and windows into a DXF plan with elevations, a 3D model, and a schedule of "
    "areas and walls.", PlanInput, PlanResult, generate_floor_plan,
    permissions=frozenset({Permission.COMPUTE, Permission.ARTIFACT_WRITE}), timeout_seconds=30,
    limitations=("Rectangular rooms on one floor. A concept, not a construction drawing.",))


class DesignModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.design", name="Parts and floor plans",
        description="Plates, flanges, brackets and gears as 3D models and outlines, and "
                    "preliminary floor plans.",
        version="0.3.0", discipline=Discipline.DESIGN,
        permissions=(Permission.COMPUTE, Permission.ARTIFACT_WRITE),
        validation="The model's volume is compared with a formula where one exists.",
        test_suites=("tests/unit/test_design.py", "tests/unit/test_plans.py"),
        limitations=("Four kinds of part, and rectangular rooms on one floor.",
                     "Not a replacement for CAD software."))

    def tools(self) -> Sequence[ToolSpec]:
        return (*TOOLS, FLOOR_PLAN)


module = DesignModule()
