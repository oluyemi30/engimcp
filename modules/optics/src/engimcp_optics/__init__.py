"""EngiMCP optics module."""

from collections.abc import Sequence

from engimcp_sdk import Discipline, EngineeringModule, ModuleManifest, ToolSpec

from .tools import TOOLS


class OpticsModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.optics", name="Optics",
        description="Where thin lenses form an image, how large it is, and which way up.",
        version="0.3.0", discipline=Discipline.OPTICS,
        validation="Each result is worked out with ray matrices and checked lens by lens. The "
                   "tests compare it with worked examples and answers from the RayTracing library.",
        test_suites=("tests/unit/test_optics.py",),
        limitations=("Thin lenses in air and rays close to the axis: no lens errors, no "
                     "thickness, no colour.",))

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS


module = OpticsModule()
