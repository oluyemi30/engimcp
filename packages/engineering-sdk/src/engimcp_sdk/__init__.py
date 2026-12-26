"""Public contract for EngiMCP modules."""

from .contracts import (
    MANIFEST_SCHEMA_VERSION,
    TOOL_VERBS,
    ArtifactWriter,
    Discipline,
    EngineeringModule,
    ExternalRequirement,
    ModuleManifest,
    PromptSpec,
    RequirementStatus,
    ResourceSpec,
    ToolContext,
    ToolInput,
    ToolSpec,
)
from .errors import (
    EngineeringError,
    EngineFailedError,
    EngineUnavailableError,
    InvalidInputError,
)
from .permissions import WRITE_PERMISSIONS, Permission
from .results import (
    Check,
    Origin,
    Provenance,
    Series,
    Status,
    ToolError,
    ToolOutput,
    ToolResult,
    Validation,
    agree,
)
from .units import SI, convert, parse_unit, to_si
from .working import Step, step

__version__ = "0.3.0"

__all__ = [
    "MANIFEST_SCHEMA_VERSION", "SI", "TOOL_VERBS", "WRITE_PERMISSIONS", "ArtifactWriter", "Check",
    "Discipline", "EngineFailedError", "EngineUnavailableError", "EngineeringError",
    "EngineeringModule", "ExternalRequirement", "InvalidInputError", "ModuleManifest", "Origin",
    "Permission", "PromptSpec", "Provenance", "RequirementStatus", "ResourceSpec",
    "Series", "Status", "Step", "ToolContext", "ToolError", "ToolInput", "ToolOutput", "ToolResult",
    "ToolSpec", "Validation", "agree", "convert", "parse_unit", "step",
    "to_si",
]
