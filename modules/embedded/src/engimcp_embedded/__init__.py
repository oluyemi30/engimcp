"""EngiMCP embedded systems module."""

from __future__ import annotations

from collections.abc import Sequence

from engimcp_platformio import find_platformio
from engimcp_sdk import (
    Discipline,
    EngineeringError,
    EngineeringModule,
    ExternalRequirement,
    ModuleManifest,
    Permission,
    RequirementStatus,
    ToolSpec,
)

from .tools import TOOLS


class EmbeddedModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.embedded", name="Embedded systems",
        description="Inspect, check and compile PlatformIO firmware projects, and list connected "
                    "devices. It cannot flash a board.",
        version="0.3.0", discipline=Discipline.EMBEDDED, requires_engimcp=">=0.3,<0.4",
        permissions=(Permission.PROJECT_READ, Permission.PROJECT_BUILD, Permission.ARTIFACT_WRITE,
                     Permission.ENGINE_RUN, Permission.HARDWARE_READ),
        requirements=(ExternalRequirement(
            name="platformio", purpose="Every firmware tool",
            install_url="https://docs.platformio.org/en/latest/core/installation/"),),
        validation="A build counts as successful only if PlatformIO reports success and a firmware "
                   "file exists.",
        test_suites=("tests/unit/test_embedded.py", "tests/contract/test_platformio_mock.py",
                     "tests/integration/test_platformio.py", "tests/security/test_firmware.py"),
        limitations=("PlatformIO projects only.", "No upload, serial monitor or debugging."))

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS

    def check_requirements(self, settings: dict[str, str]) -> list[RequirementStatus]:
        try:
            path = find_platformio(settings)
        except EngineeringError as exc:
            return [RequirementStatus(name="platformio", available=False, detail=exc.message)]
        return [RequirementStatus(name="platformio", available=True, detail=path)]


module = EmbeddedModule()
