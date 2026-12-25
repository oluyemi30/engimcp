"""EngiMCP mathematics module."""

from collections.abc import Sequence

from engimcp_sdk import Discipline, EngineeringModule, ModuleManifest, ToolSpec

from .tools import TOOLS


class MathematicsModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.mathematics",
        name="Mathematics",
        description="Unit conversion, algebra, trigonometry, calculus, matrices and numerical "
                    "methods.",
        version="0.2.0",
        discipline=Discipline.MATHEMATICS,
        validation="Most results are checked independently: substitution, residuals, finite "
                   "differences or a round trip. Each result lists the checks that ran.",
        test_suites=("tests/unit/test_mathematics.py", "tests/security/test_expressions.py"),
        limitations=("Double precision for numeric tools.", "One equation at a time."),
    )

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS


module = MathematicsModule()
