"""The contract every EngiMCP module implements."""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field

from .permissions import WRITE_PERMISSIONS, Permission
from .results import ToolOutput

MANIFEST_SCHEMA_VERSION: Literal["1"] = "1"
TOOL_VERBS = ("calculate", "analyze", "simulate", "generate", "validate", "inspect", "convert",
              "troubleshoot")
_TOOL_NAME = re.compile(rf"^(?:{'|'.join(TOOL_VERBS)})_[a-z0-9]+(?:_[a-z0-9]+)*$")


class Discipline(StrEnum):
    MATHEMATICS = "mathematics"
    ELECTRONICS = "electronics"
    ELECTRICAL = "electrical"
    EMBEDDED = "embedded"
    MECHANICAL = "mechanical"
    ROBOTICS = "robotics"
    CIVIL = "civil"
    FLUIDS = "fluids"
    OPTICS = "optics"
    CONTROL = "control"
    DESIGN = "design"
    CHEMICAL = "chemical"
    AEROSPACE = "aerospace"
    INDUSTRIAL = "industrial"
    ENVIRONMENTAL = "environmental"


class ExternalRequirement(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    purpose: str
    optional: bool = True
    install_url: str = ""


class ModuleManifest(BaseModel):
    """Versioned description of a module. ``schema_version`` changes on a breaking change."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    schema_version: Literal["1"] = MANIFEST_SCHEMA_VERSION
    id: str = Field(pattern=r"^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9_]*)+$", max_length=80)
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(min_length=1, max_length=500)
    version: str = Field(pattern=r"^\d+\.\d+\.\d+(?:[-+.][0-9A-Za-z.-]+)?$")
    discipline: Discipline
    requires_engimcp: str = Field(default=">=0.3,<0.4", description="PEP 440 version range")
    dependencies: tuple[str, ...] = Field(default=(), description="IDs of modules this one needs")
    permissions: tuple[Permission, ...] = (Permission.COMPUTE,)
    requirements: tuple[ExternalRequirement, ...] = ()
    validation: str = Field(default="", description="How the module's results are checked")
    test_suites: tuple[str, ...] = ()
    limitations: tuple[str, ...] = ()


class ArtifactWriter(Protocol):
    def write(self, filename: str, content: bytes, media_type: str) -> dict[str, Any]: ...


@dataclass(frozen=True)
class ToolContext:
    """What the core hands to a running tool. ``artifacts`` is None without ARTIFACT_WRITE."""

    execution_id: str
    settings: dict[str, str] = field(default_factory=dict)
    artifacts: ArtifactWriter | None = None


Handler = Callable[[Any, ToolContext], ToolOutput | Awaitable[ToolOutput]]


@dataclass(frozen=True)
class ToolSpec:
    name: str
    title: str
    description: str
    input_model: type[BaseModel]
    result_model: type[BaseModel]
    handler: Handler
    permissions: frozenset[Permission] = frozenset({Permission.COMPUTE})
    timeout_seconds: float = 10.0
    isolated: bool = False
    """Run in a killable child process. Use it when input can make the work unbounded."""
    limitations: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        if not _TOOL_NAME.match(self.name):
            raise ValueError(f"tool name '{self.name}' must start with one of {TOOL_VERBS}")
        if not self.description.strip():
            raise ValueError(f"tool '{self.name}' needs a description")
        if not 0 < self.timeout_seconds <= 600:
            raise ValueError(f"tool '{self.name}' needs a timeout between 0 and 600 seconds")
        if self.isolated and Permission.ARTIFACT_WRITE in self.permissions:
            raise ValueError(f"tool '{self.name}': isolated tools cannot write artifacts")
        if self.input_model.model_config.get("extra") != "forbid":
            raise ValueError(f"tool '{self.name}': the input model must forbid unknown fields")

    @property
    def read_only(self) -> bool:
        return not (self.permissions & WRITE_PERMISSIONS)


@dataclass(frozen=True)
class ResourceSpec:
    uri: str
    name: str
    description: str
    read: Callable[[], str]
    mime_type: str = "text/markdown"


@dataclass(frozen=True)
class PromptSpec:
    name: str
    description: str
    arguments: tuple[tuple[str, str], ...]
    render: Callable[[dict[str, str]], str]


class RequirementStatus(BaseModel):
    name: str
    available: bool
    detail: str = ""


class ToolInput(BaseModel):
    """Base class for tool inputs: unknown fields are errors, not silently ignored."""

    model_config = ConfigDict(extra="forbid")


class EngineeringModule(ABC):
    manifest: ModuleManifest

    @abstractmethod
    def tools(self) -> Sequence[ToolSpec]: ...

    def resources(self) -> Sequence[ResourceSpec]:
        return ()

    def prompts(self) -> Sequence[PromptSpec]:
        return ()

    def check_requirements(self, settings: dict[str, str]) -> list[RequirementStatus]:
        """Report whether external programs are present. Must be quick and free of side effects."""
        return []

