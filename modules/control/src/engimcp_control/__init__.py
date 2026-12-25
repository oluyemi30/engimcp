"""EngiMCP control and robotics module."""

from collections.abc import Sequence

from engimcp_sdk import Discipline, EngineeringModule, ModuleManifest, ToolSpec

from .tools import TOOLS


class ControlModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.control", name="Control and robotics",
        description="Transfer functions, PID feedback, stability, and robot arm kinematics.",
        version="0.2.0", discipline=Discipline.CONTROL,
        validation="Poles, final values and arm positions are put back into the equations.",
        test_suites=("tests/unit/test_control.py",),
        limitations=("Linear, continuous-time systems.", "Kinematics only: no arm dynamics."))

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS


module = ControlModule()
