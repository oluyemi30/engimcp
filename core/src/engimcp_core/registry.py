"""Finds modules through the ``engimcp.modules`` entry point group.

A module that cannot be loaded is reported and skipped. It never stops the platform.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from enum import StrEnum
from importlib.metadata import EntryPoint, entry_points

from engimcp_sdk import EngineeringModule, ModuleManifest, RequirementStatus, ToolSpec
from packaging.specifiers import InvalidSpecifier, SpecifierSet

from . import __version__

log = logging.getLogger(__name__)
GROUP = "engimcp.modules"
FIRST_PARTY = {
    "engimcp-mathematics:engimcp.mathematics",
    "engimcp-electronics:engimcp.electronics",
    "engimcp-electrical:engimcp.electrical",
    "engimcp-civil:engimcp.civil",
    "engimcp-mechanical:engimcp.mechanical",
    "engimcp-fluids:engimcp.fluids",
    "engimcp-optics:engimcp.optics",
    "engimcp-control:engimcp.control",
    "engimcp-design:engimcp.design",
    "engimcp-embedded:engimcp.embedded",
    "engimcp-openbench:engimcp.openbench",
}


class ModuleStatus(StrEnum):
    READY = "ready"
    DISABLED = "disabled"
    UNTRUSTED = "untrusted"
    FAILED = "failed"


@dataclass
class ModuleRecord:
    id: str
    distribution: str
    status: ModuleStatus
    reason: str = ""
    module: EngineeringModule | None = None
    tools: dict[str, ToolSpec] = field(default_factory=dict)

    @property
    def manifest(self) -> ModuleManifest | None:
        return self.module.manifest if self.module else None


def _load(entry: EntryPoint, record: ModuleRecord, taken: set[str]) -> None:
    module = entry.load()
    if not isinstance(module, EngineeringModule):
        raise TypeError("the entry point is not an EngineeringModule")
    manifest = module.manifest
    if manifest.id != entry.name:
        raise ValueError(f"the manifest says '{manifest.id}' but the entry point '{entry.name}'")
    try:
        compatible = SpecifierSet(manifest.requires_engimcp).contains(__version__, prereleases=True)
    except InvalidSpecifier as exc:
        raise ValueError(f"invalid version range '{manifest.requires_engimcp}'") from exc
    if not compatible:
        raise ValueError(f"needs EngiMCP {manifest.requires_engimcp}; this is {__version__}")
    tools: dict[str, ToolSpec] = {}
    for tool in module.tools():
        if tool.name in taken or tool.name in tools:
            raise ValueError(f"the tool name '{tool.name}' is already used")
        if extra := tool.permissions - set(manifest.permissions):
            raise ValueError(f"'{tool.name}' uses permissions that the manifest does not declare: "
                             + ", ".join(sorted(extra)))
        tools[tool.name] = tool
    record.module, record.tools = module, tools
    taken |= tools.keys()


class ModuleRegistry:
    def __init__(self, records: dict[str, ModuleRecord], enabled: Callable[[str], bool]) -> None:
        self._records = records
        self._enabled = enabled

    @classmethod
    def discover(cls, trusted: Iterable[str], enabled: Callable[[str], bool],
                 entries: Iterable[EntryPoint] | None = None,
                 reserved: Iterable[str] = ()) -> ModuleRegistry:
        allowed, taken = FIRST_PARTY | set(trusted), set(reserved)
        records: dict[str, ModuleRecord] = {}
        found = list(entry_points(group=GROUP) if entries is None else entries)
        # First-party modules load first, so nothing else can claim their ids or tool names.
        def order(entry: EntryPoint) -> tuple[bool, str]:
            return f"{entry.dist.name if entry.dist else ''}:{entry.name}" not in FIRST_PARTY, \
                entry.name
        for entry in sorted(found, key=order):
            distribution = entry.dist.name if entry.dist else "unknown"
            key = entry.name if entry.name not in records else f"{entry.name} ({distribution})"
            record = ModuleRecord(entry.name, distribution, ModuleStatus.READY)
            records[key] = record
            if f"{distribution}:{entry.name}" not in allowed:
                record.status = ModuleStatus.UNTRUSTED
                record.reason = ("Not loaded. Review the package, then run: engimcp modules trust "
                                 f"{distribution}:{entry.name}")
                continue
            if key != entry.name:
                record.status, record.reason = ModuleStatus.FAILED, "this module id is taken"
                continue
            try:
                _load(entry, record, taken)
            except Exception as exc:  # any failure in a module stays inside that module
                log.warning("module %s failed to load", entry.name, exc_info=True)
                record.status = ModuleStatus.FAILED
                record.reason = f"{type(exc).__name__}: {exc}"[:500]
        cls._check_dependencies(records)
        return cls(records, enabled)

    @staticmethod
    def _check_dependencies(records: dict[str, ModuleRecord]) -> None:
        changed = True
        while changed:
            changed = False
            for record in records.values():
                if record.status is not ModuleStatus.READY or record.manifest is None:
                    continue
                missing = [d for d in record.manifest.dependencies
                           if d not in records or records[d].status is not ModuleStatus.READY]
                if missing:
                    record.status, changed = ModuleStatus.FAILED, True
                    record.reason = f"missing dependencies: {', '.join(missing)}"

    def status(self, record: ModuleRecord) -> tuple[ModuleStatus, str]:
        """Status right now. Enabled state is read each time, as another process may change it."""
        if record.status is not ModuleStatus.READY:
            return record.status, record.reason
        if not self._enabled(record.id):
            return ModuleStatus.DISABLED, "turned off by the user"
        assert record.manifest is not None  # noqa: S101 - READY records always have a module
        for dependency in record.manifest.dependencies:
            if self.status(self._records[dependency])[0] is not ModuleStatus.READY:
                return ModuleStatus.DISABLED, f"its dependency {dependency} is off"
        return ModuleStatus.READY, ""

    def records(self) -> list[ModuleRecord]:
        return list(self._records.values())

    def get(self, module_id: str) -> ModuleRecord | None:
        return self._records.get(module_id)

    def ready(self) -> list[ModuleRecord]:
        return [r for r in self._records.values() if self.status(r)[0] is ModuleStatus.READY]

    def find_tool(self, name: str) -> tuple[ModuleRecord, ToolSpec] | None:
        for record in self._records.values():
            if name in record.tools:
                return record, record.tools[name]
        return None

    @staticmethod
    def requirements(record: ModuleRecord, settings: dict[str, str]) -> list[RequirementStatus]:
        if record.module is None:
            return []
        try:
            return record.module.check_requirements(settings)
        except Exception:
            log.warning("requirement check failed in %s", record.id, exc_info=True)
            return [RequirementStatus(name="requirements", available=False, detail="check failed")]
