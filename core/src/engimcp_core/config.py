"""Local configuration. Everything lives in one data folder, ``~/.engimcp`` by default."""

from __future__ import annotations

import json
import os
import secrets
import tempfile
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path

from engimcp_sdk import Permission
from pydantic import BaseModel, ConfigDict, Field, field_validator


class Decision(StrEnum):
    ALLOW = "allow"
    ASK = "ask"
    DENY = "deny"


DEFAULT_POLICY = {
    Permission.COMPUTE: Decision.ALLOW,
    Permission.ENGINE_RUN: Decision.ALLOW,
    Permission.ARTIFACT_WRITE: Decision.ASK,
    Permission.PROJECT_READ: Decision.ALLOW,
    Permission.PROJECT_BUILD: Decision.ASK,
    Permission.NETWORK: Decision.DENY,
    Permission.HARDWARE_READ: Decision.ASK,
    Permission.HARDWARE_WRITE: Decision.ASK,
}


class Config(BaseModel):
    model_config = ConfigDict(extra="forbid", validate_assignment=True)

    ngspice_path: str = ""
    openbench_path: str = ""
    platformio_path: str = ""
    firmware_projects: dict[str, str] = Field(
        default_factory=dict, description="Folders that the embedded tools may read, by name")
    permissions: dict[Permission, Decision] = Field(default_factory=lambda: dict(DEFAULT_POLICY))
    trusted_modules: list[str] = Field(
        default_factory=list, description="Third-party modules, as '<distribution>:<module id>'")

    @field_validator("permissions")
    @classmethod
    def safe(cls, value: dict[Permission, Decision]) -> dict[Permission, Decision]:
        if value.get(Permission.HARDWARE_WRITE) is Decision.ALLOW:
            raise ValueError("hardware:write can be 'ask' or 'deny', never 'allow'")
        return {**DEFAULT_POLICY, **value}

    def module_settings(self) -> dict[str, str]:
        """The settings that modules may read. Never put a secret here."""
        return {"ngspice_path": self.ngspice_path, "openbench_path": self.openbench_path,
                "platformio_path": self.platformio_path,
                "firmware_projects": json.dumps(self.firmware_projects)}


def _write_private(path: Path, text: str) -> None:
    handle, name = tempfile.mkstemp(dir=path.parent)  # mkstemp creates the file as 0600
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as file:
            file.write(text)
        os.replace(name, path)
    except BaseException:
        Path(name).unlink(missing_ok=True)
        raise


@dataclass(frozen=True)
class Home:
    path: Path

    @classmethod
    def default(cls) -> Home:
        return cls(Path(os.environ.get("ENGIMCP_HOME") or Path.home() / ".engimcp").expanduser())

    @property
    def database(self) -> Path:
        return self.path / "engimcp.db"

    @property
    def artifacts(self) -> Path:
        return self.path / "artifacts"

    @property
    def log(self) -> Path:
        return self.path / "engimcp.log"

    def create(self) -> None:
        self.path.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.artifacts.mkdir(exist_ok=True, mode=0o700)

    def load(self) -> Config:
        file = self.path / "config.json"
        config = Config.model_validate_json(file.read_text("utf-8")) if file.exists() else Config()
        for key in ("ngspice_path", "openbench_path", "platformio_path"):
            if value := os.environ.get(f"ENGIMCP_{key.upper()}"):
                setattr(config, key, value)
        return config

    def stored(self) -> Config:
        """The file's contents without environment overrides, for editing."""
        file = self.path / "config.json"
        return Config.model_validate_json(file.read_text("utf-8")) if file.exists() else Config()

    def save(self, config: Config) -> None:
        self.create()
        _write_private(self.path / "config.json",
                       json.dumps(config.model_dump(mode="json"), indent=2) + "\n")

    def api_token(self) -> str:
        """The local API's bearer token, created on first use and readable by this user only."""
        file = self.path / "api_token"
        if not file.exists():
            self.create()
            _write_private(file, secrets.token_urlsafe(32))
        return file.read_text("utf-8").strip()
