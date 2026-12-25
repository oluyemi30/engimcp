"""Errors a tool may raise on purpose. Their messages are safe to show to the caller."""

from __future__ import annotations


class EngineeringError(Exception):
    code = "engineering_error"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class InvalidInputError(EngineeringError):
    code = "invalid_input"


class EngineUnavailableError(EngineeringError):
    """An external engineering program is missing or not configured."""

    code = "engine_unavailable"


class EngineFailedError(EngineeringError):
    """An external engineering program ran and reported a failure."""

    code = "engine_failed"
