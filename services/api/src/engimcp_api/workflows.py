"""Workflow routes. A run goes on by itself until a step fails or needs a person."""

from __future__ import annotations

import uuid
from typing import Any

from engimcp_core.platform import Platform
from engimcp_core.storage import WorkflowRun
from engimcp_core.workflows import Workflow, WorkflowError
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field


class StartBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    arguments: dict[str, Any] = Field(default={}, max_length=60)
    project_id: uuid.UUID | None = None


def workflow_json(w: Workflow) -> dict[str, Any]:
    return {"id": w.id, "name": w.name, "discipline": w.discipline, "description": w.description,
            "steps": [{"id": s.id, "title": s.title, "tool": s.tool, "optional": s.optional}
                      for s in w.steps],
            "basis": w.basis, "limits": w.limits, "example": w.example,
            "input_schema": w.input_model.model_json_schema()}


def run_json(row: WorkflowRun) -> dict[str, Any]:
    return {"id": str(row.id), "project_id": str(row.project_id), "workflow_id": row.workflow_id,
            "status": row.status, "inputs": row.inputs, "steps": row.steps,
            "conclusions": row.conclusions, "created_at": row.created_at.isoformat(),
            "finished_at": row.finished_at.isoformat() if row.finished_at else None}


def workflow_router(platform: Platform) -> APIRouter:
    router = APIRouter(prefix="/api")
    workflows = platform.workflows

    def missing(what: str) -> HTTPException:
        return HTTPException(404, f"{what} was not found")

    @router.get("/workflows")
    def listed() -> list[dict[str, Any]]:
        return [workflow_json(w) for w in workflows.known.values()]

    @router.post("/workflows/{workflow_id}/run", status_code=201)
    async def start(workflow_id: str, body: StartBody) -> dict[str, Any]:
        project_id = body.project_id or platform.default_project_id
        if workflow_id not in workflows.known:
            raise missing("that workflow")
        if platform.project(project_id) is None:
            raise missing("that project")
        try:
            return {"run": run_json(await workflows.start(workflow_id, body.arguments, project_id,
                                                          "api")), "details": []}
        except WorkflowError as exc:
            if exc.details:
                return {"run": None, "details": exc.details}
            raise HTTPException(409, str(exc)) from exc

    @router.get("/workflow-runs")
    def runs(project_id: uuid.UUID | None = None) -> list[dict[str, Any]]:
        return [run_json(r) for r in workflows.all(project_id)]

    @router.get("/workflow-runs/{run_id}")
    def one(run_id: uuid.UUID) -> dict[str, Any]:
        try:
            row = workflows.get(run_id)
        except KeyError as exc:
            raise missing("that run") from exc
        return run_json(row) | {"results": {
            k: e.result for k, e in workflows.executions(row).items()}}

    @router.post("/workflow-runs/{run_id}/continue")
    async def go_on(run_id: uuid.UUID) -> dict[str, Any]:
        try:
            return run_json(await workflows.advance(run_id, "api"))
        except KeyError as exc:
            raise missing("that run") from exc

    return router
