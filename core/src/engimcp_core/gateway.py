"""The MCP server: exposes enabled modules' tools, resources and prompts to any MCP client."""

from __future__ import annotations

import json
import uuid
from typing import Any

import mcp_types as types
from engimcp_sdk import Status, ToolResult, ToolSpec
from mcp import MCPError
from mcp.server.lowlevel import Server
from mcp.server.stdio import stdio_server
from pydantic import create_model

from . import __version__
from .execution import UnknownToolError
from .platform import Platform

INSTRUCTIONS = """EngiMCP provides engineering tools that return structured results.
- Prefer these tools to mental arithmetic, and report units, assumptions and warnings.
- 'provenance.origin' says if a result was calculated, generated, simulated or inspected.
- 'physically_verified' is always false: never describe a design as tested on hardware.
- If the status is 'approval_required', tell the user. Only a person can approve it."""
WEBSITE = "https://engimcp.vercel.app"

_BUILT_IN = [
    types.Tool(
        name="inspect_modules", title="List EngiMCP modules",
        description="List engineering modules, their status, tools and external requirements.",
        input_schema={"type": "object", "properties": {}, "additionalProperties": False},
        annotations=types.ToolAnnotations(read_only_hint=True, open_world_hint=False)),
    types.Tool(
        name="inspect_execution", title="Read an earlier result",
        description="Read a tool call's stored result by execution_id, for example after a person "
                    "approved it.",
        input_schema={"type": "object", "properties": {
            "execution_id": {"type": "string", "format": "uuid"}},
            "required": ["execution_id"], "additionalProperties": False},
        annotations=types.ToolAnnotations(read_only_hint=True, open_world_hint=False)),
]


def output_schema(spec: ToolSpec) -> dict[str, Any]:
    fields: Any = {"result": (spec.result_model | None, None)}
    model = create_model(f"{spec.result_model.__name__}Envelope", __base__=ToolResult, **fields)
    return model.model_json_schema(mode="serialization")


def to_mcp(spec: ToolSpec) -> types.Tool:
    limits = f" Limitations: {' '.join(spec.limitations)}" if spec.limitations else ""
    return types.Tool(
        name=spec.name, title=spec.title, description=spec.description + limits,
        input_schema=spec.input_model.model_json_schema(), output_schema=output_schema(spec),
        annotations=types.ToolAnnotations(
            read_only_hint=spec.read_only, destructive_hint=False,
            idempotent_hint=spec.read_only, open_world_hint=False))


def _reply(body: dict[str, Any], error: bool = False, structured: bool = True,
           ) -> types.CallToolResult:
    return types.CallToolResult(
        content=[types.TextContent(type="text", text=json.dumps(body, ensure_ascii=False))],
        structured_content=body if structured else None, is_error=error)


def build_server(platform: Platform, project_id: uuid.UUID | None = None,
                 history: bool = True) -> Server[Any]:
    """Build the server. ``history=False`` leaves out the tool that reads earlier results."""
    project = project_id or platform.default_project_id

    async def list_tools(ctx: Any, params: Any) -> types.ListToolsResult:
        # Read on every request, so a module that was just turned off disappears at once.
        return types.ListToolsResult(tools=[
            *(to_mcp(s) for r in platform.registry.ready() for s in r.tools.values()), 
            *(t for t in _BUILT_IN if history or t.name != "inspect_execution")])

    async def call_tool(ctx: Any, params: types.CallToolRequestParams) -> types.CallToolResult:
        arguments = params.arguments or {}
        if params.name == "inspect_modules":
            return _reply({"modules": [platform.describe_module(r)
                                       for r in platform.registry.records()]})
        if params.name == "inspect_execution" and history:
            try:
                row = platform.execution(uuid.UUID(str(arguments.get("execution_id"))))
            except ValueError:
                row = None
            if row is None or row.project_id != project:
                return _reply({"error": "no such execution in this project"}, error=True)
            return _reply({"execution_id": str(row.id), "status": row.status, "result": row.result})
        try:
            result = await platform.executions.execute(
                params.name, arguments, project_id=project, source="mcp")
        except UnknownToolError as exc:
            raise MCPError(types.INVALID_PARAMS, str(exc)) from exc
        return _reply(result.model_dump(mode="json"), error=result.status == Status.ERROR)

    async def list_resources(ctx: Any, params: Any) -> types.ListResourcesResult:
        return types.ListResourcesResult(resources=[
            types.Resource(uri=s.uri, name=s.name, description=s.description,
                           mime_type=s.mime_type)
            for r in platform.registry.ready() if r.module for s in r.module.resources()])

    async def read_resource(ctx: Any, params: Any) -> types.ReadResourceResult:
        for record in platform.registry.ready():
            for spec in record.module.resources() if record.module else ():
                if spec.uri == str(params.uri):
                    return types.ReadResourceResult(contents=[types.TextResourceContents(
                        uri=spec.uri, mime_type=spec.mime_type, text=spec.read())])
        raise MCPError(types.INVALID_PARAMS, "there is no such resource")

    async def list_prompts(ctx: Any, params: Any) -> types.ListPromptsResult:
        return types.ListPromptsResult(prompts=[
            types.Prompt(name=s.name, description=s.description, arguments=[
                types.PromptArgument(name=n, description=d, required=False)
                for n, d in s.arguments])
            for r in platform.registry.ready() if r.module for s in r.module.prompts()])

    async def get_prompt(ctx: Any, params: Any) -> types.GetPromptResult:
        for record in platform.registry.ready():
            for spec in record.module.prompts() if record.module else ():
                if spec.name == params.name:
                    text = spec.render(dict(params.arguments or {}))
                    return types.GetPromptResult(description=spec.description, messages=[
                        types.PromptMessage(role="user",
                                            content=types.TextContent(type="text", text=text))])
        raise MCPError(types.INVALID_PARAMS, "there is no such prompt")

    return Server("engimcp", version=__version__, title="EngiMCP", instructions=INSTRUCTIONS,
                  description="Engineering calculations, circuit analysis and simulation",
                  website_url=WEBSITE,
                  icons=[types.Icon(src=f"{WEBSITE}/icon.png", mime_type="image/png",
                                    sizes=["256x256"])],
                  on_list_tools=list_tools, on_call_tool=call_tool,
                  on_list_resources=list_resources, on_read_resource=read_resource,
                  on_list_prompts=list_prompts, on_get_prompt=get_prompt)


async def serve_stdio(platform: Platform, project_id: uuid.UUID | None = None) -> None:
    server = build_server(platform, project_id)
    async with stdio_server() as (read, write):
        await server.run(read, write, server.create_initialization_options())
