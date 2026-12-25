"""Permission vocabulary shared by modules and the core policy engine."""

from __future__ import annotations

from enum import StrEnum


class Permission(StrEnum):
    COMPUTE = "compute"
    """Pure computation. No side effects."""
    ENGINE_RUN = "engine:run"
    """Run one fixed, known engineering program with input built by EngiMCP."""
    ARTIFACT_WRITE = "artifact:write"
    """Write a file into the project artifact store."""
    PROJECT_READ = "project:read"
    """Read files inside a project folder that a person has added to EngiMCP."""
    PROJECT_BUILD = "project:build"
    """Compile such a project. Its build scripts run as this user and may download packages."""
    NETWORK = "network"
    HARDWARE_READ = "hardware:read"
    HARDWARE_WRITE = "hardware:write"


#: Permissions that change something outside the calculation itself.
WRITE_PERMISSIONS = frozenset({
    Permission.ARTIFACT_WRITE, Permission.PROJECT_BUILD, Permission.HARDWARE_WRITE})
