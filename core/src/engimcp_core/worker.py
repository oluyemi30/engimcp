"""Runs one isolated tool call in a child process: JSON on stdin, JSON on stdout.

The parent kills this process on timeout, which a thread would not allow.
"""

from __future__ import annotations

import asyncio
import inspect
import json
import os
import sys
from importlib.metadata import entry_points
from typing import Any

from engimcp_sdk import EngineeringError, ToolContext

from .registry import GROUP

OUT_OF_RANGE = ("these values are too large or too small to calculate with: check the numbers "
                "and their units")


def limit_resources(cpu_seconds: int) -> None:
    try:
        import resource
    except ImportError:  # Windows: the timeout still applies, the memory limit does not
        return
    for kind, value in ((resource.RLIMIT_AS, 2 << 30), (resource.RLIMIT_CPU, cpu_seconds),
                        (resource.RLIMIT_CORE, 0), (resource.RLIMIT_FSIZE, 16 << 20)):
        try:
            resource.setrlimit(kind, (value, value))
        except (ValueError, OSError):  # macOS refuses some limits
            continue


def run(request: dict[str, Any]) -> dict[str, Any]:
    entry = next((e for e in entry_points(group=GROUP, name=request["module"])
                  if e.dist and e.dist.name == request["distribution"]), None)
    if entry is None:
        return {"error": {"code": "internal_error", "message": "the module was not found"}}
    spec = next(t for t in entry.load().tools() if t.name == request["tool"])
    data = spec.input_model.model_validate(request["arguments"])
    try:
        out = spec.handler(data, ToolContext(request["execution_id"], request["settings"]))
        if inspect.isawaitable(out):
            async def wait() -> Any:
                return await out
            out = asyncio.run(wait())
    except EngineeringError as exc:
        return {"error": {"code": exc.code, "message": exc.message}}
    except (MemoryError, RecursionError):
        return {"error": {"code": "resource_limit", "message": "the calculation is too large"}}
    except (OverflowError, ZeroDivisionError):
        return {"error": {"code": "invalid_input", "message": OUT_OF_RANGE}}
    dumped = out.model_dump(mode="json")
    try:
        json.dumps(dumped, allow_nan=False)
    except ValueError:  # an infinity or a NaN
        return {"error": {"code": "invalid_input", "message": OUT_OF_RANGE}}
    return {"output": dumped}


def main() -> None:
    request = json.load(sys.stdin)
    # Keep the reply channel to ourselves: anything a library prints goes to stderr.
    reply = os.fdopen(os.dup(1), "w", encoding="utf-8")
    os.dup2(2, 1)
    limit_resources(int(request["timeout"]) + 5)
    json.dump(run(request), reply, allow_nan=False)
    reply.close()


if __name__ == "__main__":
    main()
