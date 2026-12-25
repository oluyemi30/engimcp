"""EngiMCP adapter for OpenBench (https://github.com/shuvamk/openbench, Apache-2.0)."""

from __future__ import annotations

from collections.abc import Sequence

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

from .client import SERVERS, locate
from .tools import TOOLS


class OpenBenchModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.openbench",
        name="OpenBench",
        description="Schematic authoring, rule checks and KiCad export through a separate "
                    "OpenBench checkout, with simulation in ngspice.",
        version="0.3.0",
        discipline=Discipline.ELECTRONICS,
        permissions=(Permission.COMPUTE, Permission.ENGINE_RUN, Permission.ARTIFACT_WRITE),
        requirements=(
            ExternalRequirement(name="openbench", purpose="Every tool in this module",
                                optional=False, install_url="https://github.com/shuvamk/openbench"),
            ExternalRequirement(name="ngspice", purpose="simulate_openbench_schematic",
                                install_url="https://ngspice.sourceforge.io/download.html")),
        validation="Schematics are checked by OpenBench's rules. Simulations run in real ngspice, "
                   "never in OpenBench's mock.",
        test_suites=("tests/integration/test_openbench.py",
                     "tests/contract/test_openbench_mock.py"),
        limitations=("OpenBench must be cloned and built separately.",),
    )

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS

    def check_requirements(self, settings: dict[str, str]) -> list[RequirementStatus]:
        try:
            for server in SERVERS:
                locate(settings, server)
        except EngineeringError as exc:
            return [RequirementStatus(name="openbench", available=False, detail=exc.message)]
        return [RequirementStatus(name="openbench", available=True, detail="built and found")]


module = OpenBenchModule()
