"""The listing format, version 1. One JSON file describes one MCP server.

A listing is data that a person reads and a client copies. Nothing here runs. A field that would
let a listing start any program it likes does not exist: a local server names a package and an exact
version, and the runner is one of two that we know.
"""

from __future__ import annotations

import re
from datetime import date
from enum import StrEnum
from ipaddress import ip_address
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

SCHEMA_VERSION = 1
OFFICIAL_REPOSITORY = "https://github.com/oluyemi30/engimcp"
_PLACE = re.compile(r"\{([a-z][a-z0-9_]*)\}")
_NPM = re.compile(r"^(?:@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*$")
_PYPI = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
_VERSION = re.compile(r"^\d[A-Za-z0-9.+_-]*$")
#: The address goes into commands that people copy, so nothing that a shell acts on.
_ENDPOINT = re.compile(r"^https?://[A-Za-z0-9.\[\]:-]+(?:/[A-Za-z0-9._~/@%+-]*)?(?:\?[A-Za-z0-9._~%=+-]*)?$")
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


class Category(StrEnum):
    CIVIL = "civil"
    MECHANICAL = "mechanical"
    ELECTRICAL = "electrical"
    ELECTRONICS = "electronics"
    ROBOTICS = "robotics"
    EMBEDDED = "embedded"
    AEROSPACE = "aerospace"
    CHEMICAL = "chemical"
    ENVIRONMENTAL = "environmental"
    INDUSTRIAL = "industrial"
    MATHEMATICS = "mathematics"
    CAD = "cad"
    SIMULATION = "simulation"
    SOFTWARE = "software"
    DATABASES = "databases"
    APIS = "apis"
    CLOUD = "cloud"
    DEVOPS = "devops"
    TESTING = "testing"
    DOCUMENTATION = "documentation"
    DATA = "data"
    PRODUCTIVITY = "productivity"
    RESEARCH = "research"
    EDUCATION = "education"
    FILES = "files"
    AUTOMATION = "automation"


class Access(StrEnum):
    """What a server can reach. The publisher's own words are not enough: a reviewer sets these."""

    FILES_READ = "files:read"
    FILES_WRITE = "files:write"
    RUNS_CODE = "code:run"
    NETWORK = "network"
    BROWSER = "browser"
    HARDWARE = "hardware"
    ACCOUNT = "account"
    DATABASE = "database"


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, frozen=True)


Text = Annotated[str, Field(min_length=1, max_length=200)]


def web_address(value: str) -> str:
    parts = urlsplit(value)
    if parts.scheme != "https" or not parts.hostname or parts.username or parts.password:
        raise ValueError("use a plain https:// address")
    if _CONTROL.search(value) or " " in value:
        raise ValueError("the address contains characters that are not allowed")
    return value


def is_local(host: str) -> bool:
    try:
        return ip_address(host).is_loopback
    except ValueError:
        return host == "localhost"


Web = Annotated[str, Field(max_length=400)]


class Setting(Strict):
    """A value that the person gives. A secret one is never stored by EngiMCP."""

    name: str = Field(pattern=r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
    description: Text
    example: str = Field(default="", max_length=200)
    required: bool = True
    secret: bool = False


class Stdio(Strict):
    """A program that the AI client starts on the person's computer."""

    type: Literal["stdio"]
    runner: Literal["npx", "uvx"]
    package: str = Field(max_length=214)
    version: str = Field(max_length=60, description="Exact, so that a later release cannot change "
                                                    "what people run")
    arguments: list[Annotated[str, Field(max_length=300)]] = Field(default=[], max_length=30)
    inputs: list[Setting] = Field(default=[], max_length=10,
                                  description="Values for {name} in the arguments")
    environment: list[Setting] = Field(default=[], max_length=20)

    @model_validator(mode="after")
    def sound(self) -> Stdio:
        if not (_NPM if self.runner == "npx" else _PYPI).fullmatch(self.package):
            raise ValueError("the package name is not valid for this runner")
        if not _VERSION.fullmatch(self.version):
            raise ValueError("give one exact version, not a range or 'latest'")
        if any(_CONTROL.search(a) for a in self.arguments):
            raise ValueError("arguments cannot contain control characters")
        used = {n for a in self.arguments for n in _PLACE.findall(a)}
        if used != {i.name for i in self.inputs}:
            raise ValueError("the inputs must be the {names} in the arguments")
        return self

    def command(self) -> list[str]:
        name = (f"{self.package}@{self.version}" if self.runner == "npx"
                else f"{self.package}=={self.version}")
        return [self.runner, *(["-y"] if self.runner == "npx" else []), name, *self.arguments]


class Remote(Strict):
    """A server at an address, over the Streamable HTTP transport."""

    type: Literal["http"]
    url: Web
    sign_in: Literal["none", "token", "oauth"] = "none"
    token: Setting | None = None

    @field_validator("url")
    @classmethod
    def address(cls, value: str) -> str:
        if not _ENDPOINT.fullmatch(value):
            raise ValueError("the server address contains characters that are not allowed")
        parts = urlsplit(value)
        if parts.scheme == "http" and parts.hostname and is_local(parts.hostname):
            return value
        return web_address(value)

    @model_validator(mode="after")
    def sound(self) -> Remote:
        if (self.sign_in == "token") != (self.token is not None):
            raise ValueError("describe the token when, and only when, sign_in is 'token'")
        return self


class Manual(Strict):
    """Installed some other way. The steps are for a person."""

    type: Literal["manual"]
    steps: list[Annotated[str, Field(min_length=1, max_length=400)]] = Field(min_length=1,
                                                                             max_length=10)


Launch = Annotated[Stdio | Remote | Manual, Field(discriminator="type")]


class Publisher(Strict):
    name: Text
    url: Web | None = None


class Review(Strict):
    by: Text
    date: date
    version: str = Field(max_length=60)


class Listing(Strict):
    schema_version: Literal[1]
    id: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{1,60}$")
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(min_length=1, max_length=400)
    publisher: Publisher
    repository: Web | None = None
    documentation: Web | None = None
    registry_name: str | None = Field(default=None, max_length=200, description="Its name in the "
                                      "official MCP Registry, when it is there")
    license: str = Field(max_length=60, description="An SPDX name, or 'Unknown'")
    version: str = Field(max_length=60)
    released: date | None = None
    checked: date | None = Field(default=None, description="When a person last compared this "
                                                           "listing with its source")
    categories: list[Category] = Field(default=[], max_length=5)
    tags: list[Annotated[str, Field(max_length=40)]] = Field(default=[], max_length=15)
    connect: list[Launch] = Field(min_length=1, max_length=3)
    tools: list[Annotated[str, Field(max_length=120)]] = Field(default=[], max_length=300)
    resources: list[Annotated[str, Field(max_length=120)]] = Field(default=[], max_length=100)
    prompts: list[Annotated[str, Field(max_length=120)]] = Field(default=[], max_length=100)
    tools_from: Literal["tested", "publisher", "unknown"] = "unknown"
    needs: list[Text] = Field(default=[], max_length=10)
    systems: list[Literal["windows", "macos", "linux"]] = []
    access: list[Access] = []
    warnings: list[Annotated[str, Field(max_length=400)]] = Field(default=[], max_length=8)
    trust: Literal["official", "verified", "unverified"] = "unverified"
    review: Review | None = None
    status: Literal["active", "unmaintained", "suspended"] = "active"
    status_reason: str = Field(default="", max_length=400)

    @field_validator("repository", "documentation")
    @classmethod
    def links(cls, value: str | None) -> str | None:
        return web_address(value) if value else None

    @model_validator(mode="after")
    def honest(self) -> Listing:
        if self.trust == "official" and self.repository != OFFICIAL_REPOSITORY:
            raise ValueError("only servers from the EngiMCP repository are official")
        if self.trust == "verified" and (self.review is None
                                         or self.review.version != self.version):
            raise ValueError("a verified server needs a review of this exact version")
        if self.status == "suspended" and not self.status_reason:
            raise ValueError("say why the server is suspended")
        if (self.tools_from == "unknown") != (not self.tools):
            raise ValueError("say where the tool list comes from")
        for way in self.connect:
            if isinstance(way, Stdio) and way.version != self.version:
                raise ValueError("the package version and the listing version differ")
        return self


def fill(way: Stdio, values: dict[str, str]) -> list[str]:
    """The command, with the person's values in place. Each value stays one argument."""
    known = {i.name: i for i in way.inputs}
    if extra := set(values) - set(known):
        raise ValueError(f"unknown input: {sorted(extra)[0]}")
    for name, setting in known.items():
        value = values.get(name, "").strip()
        if not value and setting.required:
            raise ValueError(f"{name} is needed: {setting.description}")
        if _CONTROL.search(value) or len(value) > 1000:
            raise ValueError(f"{name} contains characters that are not allowed, or is too long")
        if value.startswith("-"):
            raise ValueError(f"{name} cannot start with a hyphen")
    return [_PLACE.sub(lambda m: values[m[1]].strip(), part) for part in way.command()]
