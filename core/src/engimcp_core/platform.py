"""One object that wires the core together. The CLI, API and MCP servers all start here."""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import func, select

from .artifacts import ArtifactStore
from .audit import record_audit
from .config import Config, Home
from .execution import ExecutionManager
from .registry import ModuleRecord, ModuleRegistry, ModuleStatus
from .storage import (
    Artifact,
    AuditLog,
    Database,
    ModuleState,
    Project,
    ToolExecution,
    Workspace,
)
from .storage.models import now

DEFAULT_WORKSPACE = "Local"
DEFAULT_PROJECT = "Default project"
RESERVED_TOOLS = ("inspect_modules", "inspect_execution")


class NameTakenError(Exception):
    pass


class Platform:
    def __init__(self, home: Home | None = None, entries: Any = None, record: bool = True,
                 ) -> None:
        """With ``record=False``, inputs and results are never written to the database."""
        self.home = home or Home.default()
        self.home.create()
        self.db = Database(f"sqlite:///{self.home.database}")
        self.db.migrate()
        self.registry = ModuleRegistry.discover(self.config().trusted_modules, self.is_enabled,
                                                entries, RESERVED_TOOLS)
        self.artifacts = ArtifactStore(self.home.artifacts, self.db)
        self.executions = ExecutionManager(self.db, self.registry, self.artifacts, self.config,
                                           record)
        self._recover()
        self.default_project_id = self._default_project()

    def config(self) -> Config:
        return self.home.load()

    def close(self) -> None:
        self.db.close()

    def _recover(self) -> None:
        """Close executions whose process died. No tool may run for longer than ten minutes."""
        error = {"code": "interrupted", "message": "EngiMCP stopped while this was running"}
        with self.db.session() as session:
            stale = session.scalars(select(ToolExecution).where(
                ToolExecution.status == "running",
                ToolExecution.started_at < now() - timedelta(minutes=15)))
            for row in stale:
                row.status, row.finished_at = "error", now()
                row.result = {"status": "error", "tool": row.tool, "execution_id": str(row.id),
                              "error": {**error, "details": []}}

    def _default_project(self) -> uuid.UUID:
        with self.db.session() as session:
            workspace = session.scalar(select(Workspace).where(Workspace.name == DEFAULT_WORKSPACE))
            if workspace is None:
                workspace = Workspace(id=uuid.uuid4(), name=DEFAULT_WORKSPACE)
                session.add(workspace)
                session.flush()
            self._workspace_id = workspace.id
            project = session.scalar(select(Project).where(
                Project.workspace_id == workspace.id).order_by(Project.created_at).limit(1))
            if project is None:
                project = Project(id=uuid.uuid4(), workspace_id=workspace.id, name=DEFAULT_PROJECT)
                session.add(project)
            return project.id

    # -- modules ----------------------------------------------------------------------------------

    def is_enabled(self, module_id: str) -> bool:
        with self.db.session() as session:
            state = session.get(ModuleState, module_id)
            return state is None or state.enabled

    def set_enabled(self, module_id: str, enabled: bool, actor: str) -> None:
        if self.registry.get(module_id) is None:
            raise KeyError(module_id)
        with self.db.session() as session:
            session.merge(ModuleState(module_id=module_id, enabled=enabled, updated_at=now()))
            record_audit(session, "module_enabled" if enabled else "module_disabled", actor,
                         module_id)

    def describe_module(self, record: ModuleRecord, requirements: bool = True) -> dict[str, Any]:
        status, reason = self.registry.status(record)
        manifest = record.manifest
        return {
            "id": record.id, "distribution": record.distribution, "status": status.value,
            "reason": reason,
            "manifest": manifest.model_dump(mode="json") if manifest else None,
            "tools": [self.describe_tool(record, name) for name in record.tools],
            "requirements": [r.model_dump() for r in self.registry.requirements(
                record, self.config().module_settings())] if requirements else [],
        }

    @staticmethod
    def describe_tool(record: ModuleRecord, name: str, schema: bool = False) -> dict[str, Any]:
        spec = record.tools[name]
        out: dict[str, Any] = {
            "name": name, "title": spec.title, "description": spec.description,
            "module_id": record.id, "permissions": sorted(spec.permissions),
            "timeout_seconds": spec.timeout_seconds, "read_only": spec.read_only,
            "limitations": list(spec.limitations)}
        if schema:
            out["input_schema"] = spec.input_model.model_json_schema()
        return out

    def ready_tools(self) -> list[dict[str, Any]]:
        return [self.describe_tool(r, n, schema=True) for r in self.registry.ready()
                for n in r.tools]

    # -- projects ---------------------------------------------------------------------------------

    def create_project(self, name: str, description: str, actor: str) -> Project:
        with self.db.session() as session:
            if session.scalar(select(Project.id).where(Project.workspace_id == self._workspace_id,
                                                       Project.name == name)):
                raise NameTakenError(name)
            project = Project(id=uuid.uuid4(), workspace_id=self._workspace_id, name=name,
                              description=description)
            session.add(project)
            record_audit(session, "project_created", actor, name)
            return project

    def projects(self) -> list[tuple[Project, int]]:
        with self.db.session() as session:
            counts = (select(ToolExecution.project_id, func.count().label("total"))
                      .group_by(ToolExecution.project_id).subquery())
            rows = session.execute(
                select(Project, func.coalesce(counts.c.total, 0))
                .outerjoin(counts, counts.c.project_id == Project.id)
                .order_by(Project.updated_at.desc()))
            return [(project, int(total)) for project, total in rows]

    def project(self, project_id: uuid.UUID) -> Project | None:
        with self.db.session() as session:
            return session.get(Project, project_id)

    # -- history ----------------------------------------------------------------------------------

    def history(self, *, project_id: uuid.UUID | None = None, status: str | None = None,
                limit: int = 50, offset: int = 0) -> list[ToolExecution]:
        query = select(ToolExecution).order_by(ToolExecution.created_at.desc())
        if project_id:
            query = query.where(ToolExecution.project_id == project_id)
        if status:
            query = query.where(ToolExecution.status == status)
        with self.db.session() as session:
            return list(session.scalars(query.limit(limit).offset(offset)))

    def execution(self, execution_id: uuid.UUID) -> ToolExecution | None:
        with self.db.session() as session:
            return session.get(ToolExecution, execution_id)

    def list_artifacts(self, project_id: uuid.UUID) -> list[Artifact]:
        with self.db.session() as session:
            return list(session.scalars(select(Artifact).where(Artifact.project_id == project_id)
                                        .order_by(Artifact.created_at.desc())))

    def artifact(self, artifact_id: uuid.UUID) -> Artifact | None:
        with self.db.session() as session:
            return session.get(Artifact, artifact_id)

    def audit(self, limit: int = 100) -> list[AuditLog]:
        with self.db.session() as session:
            return list(session.scalars(
                select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)))


__all__ = ["ModuleStatus", "NameTakenError", "Platform"]
