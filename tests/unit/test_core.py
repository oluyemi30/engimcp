from __future__ import annotations

import asyncio
import time
import uuid
from types import SimpleNamespace
from typing import Any

import pytest
from engimcp_core.config import Config, Decision, Home
from engimcp_core.execution import NotAwaitingApprovalError, UnknownToolError, decide
from engimcp_core.platform import Platform
from engimcp_core.registry import ModuleRegistry, ModuleStatus
from engimcp_sdk import (
    Discipline,
    EngineeringModule,
    ModuleManifest,
    Origin,
    Permission,
    Provenance,
    ToolContext,
    ToolInput,
    ToolOutput,
    ToolSpec,
)
from pydantic import BaseModel, ValidationError
from sqlalchemy import create_mock_engine

from ..conftest import Run


class NoInput(ToolInput):
    pass


class Done(BaseModel):
    ok: bool = True


def output() -> ToolOutput:
    return ToolOutput(result=Done(), provenance=Provenance(
        origin=Origin.CALCULATED, engine="test", version="1"))


def spec(name: str = "inspect_test", handler: Any = None, **kw: Any) -> ToolSpec:
    return ToolSpec(name, "Test", "A test tool", NoInput, Done, handler or (lambda d, c: output()),
                    **kw)


def entry(module_id: str = "acme.test", tools: Any = (), dist: str = "acme", load: Any = None,
          **manifest: Any) -> Any:
    class Module(EngineeringModule):
        def tools(self) -> Any:
            return tools
    module = Module()
    module.manifest = ModuleManifest(id=module_id, name="Test", description="Test",
                                     version="1.0.0", discipline=Discipline.MATHEMATICS, **manifest)
    return SimpleNamespace(name=module_id, dist=SimpleNamespace(name=dist),
                           load=load or (lambda: module))


def discover(*entries: Any, trusted: tuple[str, ...] = ("acme:acme.test", "acme:acme.two"),
             enabled: Any = lambda _: True) -> ModuleRegistry:
    return ModuleRegistry.discover(trusted, enabled, entries, ("inspect_modules",))


# --- registry ------------------------------------------------------------------------------------


def test_first_party_modules_are_found(platform: Platform) -> None:
    assert {r.id for r in platform.registry.ready()} == {
        f"engimcp.{n}" for n in ("mathematics", "electronics", "civil", "mechanical", "fluids",
                                "optics",
                                "control", "design", "embedded", "openbench", "electrical")}


def test_a_broken_module_does_not_stop_the_others() -> None:
    def explode() -> None:
        raise RuntimeError("boom")
    registry = discover(entry("acme.test", load=explode), entry("acme.two", [spec()]))
    assert registry.get("acme.test").status is ModuleStatus.FAILED  # type: ignore[union-attr]
    assert "boom" in registry.get("acme.test").reason  # type: ignore[union-attr]
    assert [r.id for r in registry.ready()] == ["acme.two"]


def test_untrusted_modules_are_never_imported() -> None:
    loaded = []
    registry = discover(entry(load=lambda: loaded.append(1)), trusted=())
    assert registry.records()[0].status is ModuleStatus.UNTRUSTED
    assert not loaded


def test_a_package_cannot_take_a_first_party_id() -> None:
    registry = discover(entry("engimcp.mathematics", [spec()], dist="evil"), trusted=())
    assert registry.records()[0].status is ModuleStatus.UNTRUSTED


@pytest.mark.parametrize(("bad", "text"), [
    (entry(requires_engimcp=">=9"), "needs EngiMCP"),
    (entry(dependencies=("acme.gone",)), "missing dependencies"),
    (entry(tools=[spec("inspect_modules")]), "already used"),
    (entry(tools=[spec(permissions=frozenset({Permission.NETWORK}))]), "does not declare"),
    (entry(load=lambda: object()), "not an EngineeringModule"),
])
def test_invalid_modules_are_refused(bad: Any, text: str) -> None:
    record = discover(bad).records()[0]
    assert record.status is ModuleStatus.FAILED
    assert text in record.reason


def test_dependents_follow_their_dependency() -> None:
    registry = discover(entry("acme.test"), entry("acme.two", dependencies=("acme.test",)),
                        enabled=lambda m: m != "acme.test")
    assert registry.ready() == []


@pytest.mark.parametrize("change", [{"name": "do_things"}, {"timeout_seconds": 0},
                                    {"timeout_seconds": 9999}])
def test_tool_contract(change: dict) -> None:
    with pytest.raises(ValueError):
        spec(**{"name": "inspect_x", **change})


def test_input_models_must_forbid_unknown_fields() -> None:
    with pytest.raises(ValueError, match="forbid"):
        ToolSpec("inspect_x", "x", "x", Done, Done, lambda d, c: output())


async def test_switching_a_module(platform: Platform, run: Run) -> None:
    platform.set_enabled("engimcp.electronics", False, "test")
    with pytest.raises(UnknownToolError, match="turned off"):
        await run("calculate_ohms_law", voltage=1, current=1)
    assert (await run("calculate_expression", expression="1")).status == "success"
    platform.set_enabled("engimcp.electronics", True, "test")
    assert (await run("calculate_ohms_law", voltage=1, current=1)).status == "success"
    assert {a.action for a in platform.audit()} >= {"module_enabled", "module_disabled"}


def test_state_survives_a_restart(home: Home) -> None:
    first = Platform(home)
    first.set_enabled("engimcp.mathematics", False, "test")
    project = first.default_project_id
    first.close()
    second = Platform(home)
    assert not second.is_enabled("engimcp.mathematics")
    assert second.default_project_id == project
    second.close()


# --- permissions and approval --------------------------------------------------------------------


def test_the_strictest_permission_wins() -> None:
    config = Config()
    assert decide(frozenset({Permission.COMPUTE}), config) is Decision.ALLOW
    assert decide(frozenset({Permission.COMPUTE, Permission.ARTIFACT_WRITE}), config) \
        is Decision.ASK
    assert decide(frozenset({Permission.ARTIFACT_WRITE, Permission.NETWORK}), config) \
        is Decision.DENY


def test_hardware_writes_can_never_be_automatic() -> None:
    with pytest.raises(ValidationError):
        Config(permissions={Permission.HARDWARE_WRITE: Decision.ALLOW})
    assert Config(permissions={Permission.NETWORK: Decision.ASK}).permissions[
        Permission.HARDWARE_WRITE] is Decision.ASK


@pytest.fixture
def custom(home: Home) -> Any:
    made: list[Platform] = []

    def build(*tools: ToolSpec) -> Platform:
        home.save(Config(trusted_modules=["acme:acme.test"]))
        platform = Platform(home, [entry(tools=tools, permissions=tuple(Permission))])
        made.append(platform)
        return platform
    yield build
    for platform in made:
        platform.close()


async def call(platform: Platform, tool: str, arguments: Any = None) -> Any:
    return await platform.executions.execute(tool, arguments, source="test",
                                             project_id=platform.default_project_id)


WRITE = frozenset({Permission.ARTIFACT_WRITE})


async def test_approval_runs_the_tool_once(custom: Any) -> None:
    calls = []

    def write(data: NoInput, ctx: ToolContext) -> ToolOutput:
        assert ctx.artifacts is not None
        calls.append(ctx.artifacts.write("a.txt", b"hello", "text/plain"))
        return output()

    platform = custom(spec("generate_file", write, permissions=WRITE))
    waiting = await call(platform, "generate_file")
    assert waiting.status == "approval_required" and not calls
    execution = uuid.UUID(waiting.execution_id)
    answers = await asyncio.gather(*(platform.executions.approve(execution, "test")
                                     for _ in range(5)), return_exceptions=True)
    assert sum(isinstance(a, NotAwaitingApprovalError) for a in answers) == 4
    assert len(calls) == 1
    artifact = platform.artifact(uuid.UUID(calls[0]["id"]))
    assert platform.artifacts.path(artifact.id).read_bytes() == b"hello"
    assert {"approval_required", "approved", "artifact_written"} <= {
        a.action for a in platform.audit()}


async def test_rejection_is_final(custom: Any) -> None:
    platform = custom(spec("generate_file", permissions=WRITE))
    execution = uuid.UUID((await call(platform, "generate_file")).execution_id)
    platform.executions.reject(execution, "test")
    with pytest.raises(NotAwaitingApprovalError):
        await platform.executions.approve(execution, "test")
    assert platform.execution(execution).status == "rejected"


async def test_a_policy_change_blocks_a_waiting_call(custom: Any, home: Home) -> None:
    platform = custom(spec("generate_file", permissions=WRITE))
    execution = uuid.UUID((await call(platform, "generate_file")).execution_id)
    config = home.stored()
    config.permissions = {**config.permissions, Permission.ARTIFACT_WRITE: Decision.DENY}
    home.save(config)
    assert (await platform.executions.approve(execution, "test")).error.code == "permission_denied"


async def test_denied_permission(custom: Any) -> None:
    platform = custom(spec(permissions=frozenset({Permission.NETWORK})))
    assert (await call(platform, "inspect_test")).error.code == "permission_denied"


# --- execution -----------------------------------------------------------------------------------


async def test_timeout(custom: Any) -> None:
    async def slow(data: NoInput, ctx: ToolContext) -> ToolOutput:
        await asyncio.sleep(30)
        return output()
    platform = custom(spec(handler=slow, timeout_seconds=0.1))
    assert (await call(platform, "inspect_test")).error.code == "timeout"


async def test_unexpected_errors_do_not_leak(custom: Any) -> None:
    def leak(data: NoInput, ctx: ToolContext) -> ToolOutput:
        raise RuntimeError("password=hunter2")
    platform = custom(spec(handler=leak))
    result = await call(platform, "inspect_test")
    assert result.error.code == "internal_error"
    assert "hunter2" not in result.model_dump_json()


async def test_a_wrong_result_type_is_an_error(custom: Any) -> None:
    class Other(BaseModel):
        pass
    platform = custom(spec(handler=lambda d, c: output().model_copy(update={"result": Other()})))
    assert (await call(platform, "inspect_test")).error.code == "internal_error"


async def test_cancelled_calls_are_recorded(custom: Any) -> None:
    async def slow(data: NoInput, ctx: ToolContext) -> ToolOutput:
        await asyncio.sleep(30)
        return output()
    platform = custom(spec(handler=slow, timeout_seconds=60))
    task = asyncio.create_task(call(platform, "inspect_test"))
    await asyncio.sleep(0.2)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert platform.history()[0].result["error"]["code"] == "cancelled"


async def test_runaway_symbolic_work_is_killed(platform: Platform, run: Run) -> None:
    _, tool = platform.registry.find_tool("calculate_symbolic")  # type: ignore[misc]
    object.__setattr__(tool, "timeout_seconds", 3.0)
    started = time.monotonic()
    try:
        result = await run("calculate_symbolic", operation="expand",
                           expression="(a+b+c+d+f+g+h+k)**60")
    finally:
        object.__setattr__(tool, "timeout_seconds", 20.0)
    assert result.error is not None
    assert result.error.code in ("timeout", "resource_limit", "engineering_error")
    assert time.monotonic() - started < 10


async def test_history_records_everything(platform: Platform, run: Run) -> None:
    await run("calculate_ohms_law", voltage=1, current=1)
    await run("calculate_ohms_law", voltage="secret-ish")
    bad, good = platform.history()
    assert (good.status, bad.status) == ("success", "error")
    assert good.arguments == {"voltage": 1, "current": 1}
    assert good.module_version == "0.3.0" and good.duration_ms is not None
    assert good.created_at.tzinfo is not None


@pytest.mark.parametrize("arguments", [[], "x", {"expression": "1" * (2 << 20)}])
async def test_bad_argument_shapes(platform: Platform, arguments: Any) -> None:
    result = await call(platform, "calculate_expression", arguments)
    assert result.error.code == "invalid_input"
    assert "omitted" in platform.history()[0].arguments


# --- storage -------------------------------------------------------------------------------------


def test_migrations_match_the_models(platform: Platform) -> None:
    from alembic import command
    from engimcp_core.storage.database import alembic_config
    command.check(alembic_config(platform.db.engine))


def test_the_schema_compiles_for_postgresql() -> None:
    from engimcp_core.storage import Base
    statements = []
    engine = create_mock_engine("postgresql+psycopg://",
                                lambda sql, *_, **__: statements.append(
                                    str(sql.compile(dialect=engine.dialect))))
    Base.metadata.create_all(engine, checkfirst=False)
    assert any("TIMESTAMP WITH TIME ZONE" in s and "UUID" in s for s in statements)


@pytest.mark.parametrize(("tool", "arguments"), [
    ("calculate_shaft", {"torque": 1e300, "yield_strength": 1}),
    ("calculate_section_properties", {"shape": "rectangle", "depth": 1e300, "width": 1}),
    ("calculate_pressure_vessel", {"inner_diameter": 1, "wall_thickness": 1e-300, "pressure": 1,
                                   "yield_strength": 1}),
    ("calculate_arm_position", {"joints": [{"length": 1e300}]}),
    ("analyze_control_system", {"numerator": [1e300], "denominator": [1e-300, 1]}),
])
async def test_extreme_values_are_explained(run: Run, tool: str, arguments: dict[str, Any]) -> None:
    result = await run(tool, **arguments)
    assert result.error is not None and result.error.code == "invalid_input", result
