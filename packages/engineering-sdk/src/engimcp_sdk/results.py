"""The result envelope every EngiMCP tool returns."""

from __future__ import annotations

from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, SerializeAsAny

from .working import Step


class Origin(StrEnum):
    CALCULATED = "calculated"
    GENERATED = "generated"
    SIMULATED = "simulated"
    MEASURED = "measured"
    INSPECTED = "inspected"


class Provenance(BaseModel):
    origin: Origin
    engine: str
    version: str


class Check(BaseModel):
    """One check that really ran on this result."""

    name: str
    passed: bool
    detail: str = ""


def agree(name: str, a: float, b: float, *, scale: float | None = None,
          tolerance: float = 1e-6) -> Check:
    """Compare two independent results. ``scale`` is the size of the terms that should cancel."""
    size = max(abs(a), abs(b)) if scale is None else abs(scale)
    return Check(name=name, passed=abs(a - b) <= tolerance * size + 1e-12)


class Series(BaseModel):
    """One curve on the shared axis of a result (``time`` or ``position``)."""

    name: str
    unit: str
    samples: list[float]


class Validation(BaseModel):
    checks: list[Check] = Field(default_factory=list)
    physically_verified: Literal[False] = Field(
        default=False,
        description="Always false: EngiMCP never verifies a design on physical hardware.",
    )


class ToolOutput(BaseModel):
    """What a module's handler returns. The core adds status and identity."""

    result: SerializeAsAny[BaseModel]
    provenance: Provenance
    units: dict[str, str] = Field(default_factory=dict)
    method: str = ""
    assumptions: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    checks: list[Check] = Field(default_factory=list)
    working: list[Step] = Field(default_factory=list)


class ToolError(BaseModel):
    code: str
    message: str
    details: list[dict[str, Any]] = Field(default_factory=list)


class Status(StrEnum):
    SUCCESS = "success"
    ERROR = "error"
    APPROVAL_REQUIRED = "approval_required"


class ToolResult(BaseModel):
    """The envelope sent to MCP clients, the HTTP API and the database."""

    model_config = ConfigDict(use_enum_values=True)

    status: Status
    tool: str
    execution_id: str
    result: dict[str, Any] | None = None
    units: dict[str, str] = Field(default_factory=dict)
    method: str = ""
    assumptions: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    working: list[Step] = Field(default_factory=list)
    validation: Validation = Field(default_factory=Validation)
    provenance: Provenance | None = None
    error: ToolError | None = None
