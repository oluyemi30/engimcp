"""Validates, authorises, runs and records every tool call."""

from __future__ import annotations

import asyncio
import contextlib
import inspect
import json
import logging
import os
import sys
import time
import uuid
from collections.abc import Callable
from typing import Any

from engimcp_sdk import (
    EngineeringError,
    InvalidInputError,
    Permission,
    Provenance,
    Status,
    ToolContext,
    ToolError,
    ToolResult,
    ToolSpec,
    Validation,
)
from pydantic import BaseModel, ValidationError
from sqlalchemy import update

from .artifacts import ArtifactStore
from .audit import record_audit
from .config import Config, Decision
from .registry import ModuleRecord, ModuleRegistry, ModuleStatus
from .storage import Database, ToolExecution
from .storage.models import now
from .worker import OUT_OF_RANGE

log = logging.getLogger(__name__)
MAX_ARGUMENT_BYTES = 1 << 20
MAX_RESULT_BYTES = 4 << 20
MAX_CONCURRENT = 4


class UnknownToolError(Exception):
    pass


class NotAwaitingApprovalError(Exception):
    pass


def decide(permissions: frozenset[Permission], config: Config) -> Decision:
    """The strictest decision wins."""
    decisions = {config.permissions[p] for p in permissions}
    return next((d for d in (Decision.DENY, Decision.ASK) if d in decisions), Decision.ALLOW)


def describe(exc: ValidationError) -> list[dict[str, Any]]:
    """Validation problems without the rejected values, which could be private."""
    return [{"field": ".".join(map(str, e["loc"])) or "input",
             "message": e["msg"].removeprefix("Value error, ")}
            for e in exc.errors(include_url=False, include_input=False, include_context=False)][:20]


class ExecutionManager:
    def __init__(self, database: Database, registry: ModuleRegistry, artifacts: ArtifactStore,
                 config: Callable[[], Config], record: bool = True) -> None:
        self._db = database
        self._registry = registry
        self._artifacts = artifacts
        self._config = config
        self._record = record
        self._slots = asyncio.Semaphore(MAX_CONCURRENT)

    # -- entry points ---------------------------------------------------------------------------

    async def look(self, tool: str, arguments: dict[str, Any]) -> ToolResult:
        """Run a tool that only reads, for a page that shows its result. History stays as it was.

        The permission policy still applies. A tool that needs approval does not run.
        """
        record, spec = self._find(tool)
        execution_id = uuid.uuid4()
        if not spec.read_only or decide(
                spec.permissions, self._config()) is not Decision.ALLOW:
            return ToolResult(
                status=Status.ERROR, tool=tool, execution_id=str(execution_id),
                error=ToolError(code="permission_denied",
                                message="the permission policy does not allow this without asking"))
        data = spec.input_model.model_validate(arguments)
        return await self._run(execution_id, uuid.UUID(int=0), record, spec, data, arguments)

    async def execute(self, tool: str, arguments: Any, *, project_id: uuid.UUID, source: str,
                      ) -> ToolResult:
        record, spec = self._find(tool)
        execution_id = uuid.uuid4()
        arguments = {} if arguments is None else arguments
        size = len(json.dumps(arguments, default=str))
        if not isinstance(arguments, dict) or size > MAX_ARGUMENT_BYTES:
            stored: dict[str, Any] = {"omitted": f"{size} bytes"}
        else:
            stored = arguments

        def reply(status: Status, code: str, message: str,
                  details: list[dict[str, Any]] | None = None) -> ToolResult:
            return ToolResult(status=status, tool=tool, execution_id=str(execution_id),
                              error=ToolError(code=code, message=message, details=details or []))

        early: ToolResult | None = None
        data: BaseModel | None = None
        if stored is not arguments:
            early = reply(Status.ERROR, "invalid_input", "the arguments are too large, or are not "
                                                         "an object")
        else:
            try:
                data = spec.input_model.model_validate(arguments)
            except ValidationError as exc:
                problems = describe(exc)
                summary = "; ".join(f"{p['field']}: {p['message']}" for p in problems[:3])
                early = reply(Status.ERROR, "invalid_input", summary, problems)
        if early is None:
            decision = decide(spec.permissions, self._config())
            if decision is Decision.DENY:
                early = reply(Status.ERROR, "permission_denied",
                              "the permission policy does not allow this tool")
            elif decision is Decision.ASK:
                early = reply(
                    Status.APPROVAL_REQUIRED, "approval_required",
                    "A person must approve this before it runs. They can do so in EngiMCP Studio, "
                    f"or with: engimcp approvals approve {execution_id}. Afterwards, read the "
                    "result with inspect_execution.")

        row = ToolExecution(id=execution_id, project_id=project_id, module_id=record.id,
                            module_version=record.manifest.version if record.manifest else "",
                            tool=tool, source=source, arguments=stored,
                            status=early.status if early else "running",
                            result=early.model_dump(mode="json") if early else None,
                            started_at=None if early else now(),
                            finished_at=now() if early and early.status == "error" else None)
        if self._record:
            self._store(row, early, source)
        if early:
            return early
        assert data is not None  # noqa: S101 - set whenever 'early' is not
        return await self._run(execution_id, project_id, record, spec, data, arguments)

    def _store(self, row: ToolExecution, early: ToolResult | None, source: str) -> None:
        with self._db.session() as session:
            session.add(row)
            if early and early.error and early.error.code in ("permission_denied",
                                                              "approval_required"):
                record_audit(session, early.error.code, source, row.tool,
                             {"execution_id": str(row.id)})

    async def approve(self, execution_id: uuid.UUID, actor: str) -> ToolResult:
        with self._db.session() as session:
            row = session.get(ToolExecution, execution_id)
            if row is None:
                raise NotAwaitingApprovalError
        record, spec = self._find(row.tool)
        data = spec.input_model.model_validate(row.arguments)
        denied = decide(spec.permissions, self._config()) is Decision.DENY
        # A single conditional update, so a double click cannot run the tool twice.
        self._claim(execution_id, "error" if denied else "running", actor,
                    "approval_blocked" if denied else "approved", row.tool)
        if denied:
            blocked = ToolResult(status=Status.ERROR, tool=row.tool, execution_id=str(execution_id),
                                 error=ToolError(code="permission_denied",
                                                 message="the permission policy now blocks this"))
            self._finish(execution_id, blocked, 0)
            return blocked
        return await self._run(execution_id, row.project_id, record, spec, data, row.arguments)

    def reject(self, execution_id: uuid.UUID, actor: str) -> ToolResult:
        with self._db.session() as session:
            row = session.get(ToolExecution, execution_id)
            if row is None:
                raise NotAwaitingApprovalError
        self._claim(execution_id, "rejected", actor, "rejected", row.tool)
        result = ToolResult(status=Status.ERROR, tool=row.tool, execution_id=str(execution_id),
                            error=ToolError(code="rejected", message="a person rejected this call"))
        self._finish(execution_id, result, 0, "rejected")
        return result

    # -- internals ------------------------------------------------------------------------------

    def _find(self, tool: str) -> tuple[ModuleRecord, ToolSpec]:
        found = self._registry.find_tool(tool)
        if found is None:
            raise UnknownToolError(f"there is no tool named '{tool}'")
        status, reason = self._registry.status(found[0])
        if status is not ModuleStatus.READY:
            raise UnknownToolError(f"'{tool}' is unavailable: {reason}")
        return found

    def _claim(self, execution_id: uuid.UUID, status: str, actor: str, action: str,
               tool: str) -> None:
        with self._db.session() as session:
            changed = session.execute(
                update(ToolExecution)
                .where(ToolExecution.id == execution_id,
                       ToolExecution.status == Status.APPROVAL_REQUIRED.value)
                .values(status=status, started_at=now()))
            if changed.rowcount != 1:  # type: ignore[attr-defined]
                raise NotAwaitingApprovalError
            record_audit(session, action, actor, tool, {"execution_id": str(execution_id)})

    async def _run(self, execution_id: uuid.UUID, project_id: uuid.UUID, record: ModuleRecord,
                   spec: ToolSpec, data: BaseModel, arguments: dict[str, Any]) -> ToolResult:
        started = time.monotonic()
        error: ToolError | None = None
        output: dict[str, Any] | None = None
        writer = (self._artifacts.writer(project_id, execution_id)
                  if Permission.ARTIFACT_WRITE in spec.permissions else None)
        context = ToolContext(str(execution_id), self._config().module_settings(), writer)
        try:
            async with self._slots:
                async with asyncio.timeout(spec.timeout_seconds):
                    if spec.isolated:
                        reply = await self._in_child(record, spec, arguments, context)
                        if "error" in reply:
                            error = ToolError.model_validate(reply["error"])
                        else:
                            output = reply["output"]
                    else:
                        output = await self._inline(spec, data, context)
        except EngineeringError as exc:
            error = ToolError(code=exc.code, message=exc.message)
        except TimeoutError:
            error = ToolError(code="timeout",
                              message=f"stopped after {spec.timeout_seconds:g} seconds")
        except (OverflowError, ZeroDivisionError):
            log.info("tool %s: values out of range (execution %s)", spec.name, execution_id,
                     exc_info=True)
            error = ToolError(code="invalid_input", message=OUT_OF_RANGE)
        except asyncio.CancelledError:
            cancelled = ToolError(code="cancelled", message="the caller went away")
            self._finish(execution_id, self._error(spec, execution_id, cancelled),
                         self._elapsed(started))
            raise
        except Exception:
            log.exception("tool %s failed (execution %s)", spec.name, execution_id)
            error = ToolError(code="internal_error", message="the tool failed unexpectedly; "
                                                             "see the EngiMCP log")
        if error is None and output is not None:
            result = ToolResult(
                status=Status.SUCCESS, tool=spec.name, execution_id=str(execution_id),
                result=output["result"], units=output["units"], method=output["method"],
                assumptions=output["assumptions"],
                warnings=[*output["warnings"],
                          *(f"Check failed: {c['name']}. Do not rely on this result."
                            for c in output["checks"] if not c["passed"])],
                working=output["working"], validation=Validation(checks=output["checks"]),
                provenance=Provenance.model_validate(output["provenance"]))
        else:
            result = self._error(spec, execution_id, error)
        self._finish(execution_id, result, self._elapsed(started))
        return result

    @staticmethod
    async def _inline(spec: ToolSpec, data: BaseModel, context: ToolContext) -> dict[str, Any]:
        if inspect.iscoroutinefunction(spec.handler):
            out = await spec.handler(data, context)
        else:
            out = await asyncio.to_thread(spec.handler, data, context)
        if not isinstance(out.result, spec.result_model):
            raise TypeError(f"{spec.name} returned {type(out.result).__name__}")
        dumped: dict[str, Any] = out.model_dump(mode="json")
        try:
            size = len(json.dumps(dumped, allow_nan=False))
        except ValueError as exc:  # an infinity or a NaN
            raise InvalidInputError(OUT_OF_RANGE) from exc
        if size > MAX_RESULT_BYTES:
            raise EngineeringError("the result is too large to return")
        return dumped

    @staticmethod
    async def _in_child(record: ModuleRecord, spec: ToolSpec, arguments: dict[str, Any],
                        context: ToolContext) -> dict[str, Any]:
        keep = ("PATH", "HOME", "LANG", "SYSTEMROOT", "TEMP", "TMP", "VIRTUAL_ENV")
        child = await asyncio.create_subprocess_exec(
            sys.executable, "-I", "-m", "engimcp_core.worker",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL, limit=MAX_RESULT_BYTES,
            env={**{k: os.environ[k] for k in keep if k in os.environ},
                 "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1"})
        request = {"module": record.id, "distribution": record.distribution, "tool": spec.name,
                   "arguments": arguments, "settings": context.settings,
                   "execution_id": context.execution_id, "timeout": spec.timeout_seconds}
        try:
            stdout, _ = await child.communicate(json.dumps(request).encode())
        finally:
            if child.returncode is None:
                with contextlib.suppress(ProcessLookupError):
                    child.kill()
                await child.wait()
        if child.returncode != 0 or len(stdout) > MAX_RESULT_BYTES:
            raise EngineeringError("the calculation used too much time or memory and was stopped")
        reply: dict[str, Any] = json.loads(stdout)
        return reply

    @staticmethod
    def _elapsed(started: float) -> int:
        return round((time.monotonic() - started) * 1000)

    @staticmethod
    def _error(spec: ToolSpec, execution_id: uuid.UUID, error: ToolError | None) -> ToolResult:
        return ToolResult(status=Status.ERROR, tool=spec.name, execution_id=str(execution_id),
                          error=error or ToolError(code="internal_error", message="no result"))

    def _finish(self, execution_id: uuid.UUID, result: ToolResult, duration: int,
                status: str | None = None) -> None:
        if not self._record:
            return
        with self._db.session() as session:
            session.execute(update(ToolExecution).where(ToolExecution.id == execution_id).values(
                status=status or result.status, result=result.model_dump(mode="json"),
                duration_ms=duration, finished_at=now()))
