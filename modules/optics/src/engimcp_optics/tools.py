"""Imaging with thin lenses, by ray transfer (ABCD) matrices."""

from __future__ import annotations

from typing import Annotated, Literal

import numpy as np
from engimcp_sdk import (
    SI,
    Check,
    InvalidInputError,
    Origin,
    Provenance,
    ToolContext,
    ToolInput,
    ToolOutput,
    ToolSpec,
    agree,
    step,
)
from pydantic import BaseModel, Field

CALCULATED = Provenance(origin=Origin.CALCULATED, engine="engimcp-optics", version="0.3.0")
Focal = Annotated[float, SI("metre", "100 mm")]
FLAT = 1e-9  # below this share of its terms, a matrix entry counts as zero


class NextLens(BaseModel):
    distance: Annotated[float, SI("metre", "50 mm", ge=0)] = Field(
        description="From the lens before it")
    focal_length: Focal = Field(description="Negative for a lens that spreads light")


class LensInput(ToolInput):
    focal_length: Focal = Field(description="Negative for a lens that spreads light")
    object_distance: Annotated[float, SI("metre", "300 mm", gt=0)] = Field(
        description="From the object to the first lens")
    object_height: Annotated[float, SI("metre", "20 mm", gt=0)] | None = None
    more_lenses: list[NextLens] = Field(
        default_factory=list, max_length=8,
        description='In order, such as [{"distance": "50 mm", "focal_length": "80 mm"}]')


class LensResult(BaseModel):
    image: Literal["real", "virtual", "at infinity"]
    image_distance: float | None
    magnification: float | None
    orientation: Literal["upright", "inverted"] | None
    image_height: float | None
    system_focal_length: float | None
    system_power: float


def _space(d: float) -> np.ndarray:
    return np.array([[1.0, d], [0.0, 1.0]])


def _lens(f: float) -> np.ndarray:
    return np.array([[1.0, 0.0], [-1 / f, 1.0]])


def _one_by_one(lenses: list[tuple[float, float]], start: float) -> tuple[float, float] | None:
    """Image distance and magnification from 1/v = 1/f - 1/u at each lens in turn."""
    u, v, size = start, 0.0, 1.0
    for index, (gap, f) in enumerate(lenses):
        if index:
            u = gap - v
        if abs(u - f) <= FLAT * (abs(u) + abs(f)):
            return None
        v, size = u * f / (u - f), size * f / (f - u)
    return v, size


def calculate_lens_image(data: LensInput, ctx: ToolContext) -> ToolOutput:
    lenses = [(0.0, data.focal_length)] + [(x.distance, x.focal_length) for x in data.more_lenses]
    if any(abs(f) < 1e-6 for _, f in lenses):
        raise InvalidInputError("a focal length must be at least 0.001 mm, and cannot be zero")
    u = data.object_distance
    system = np.eye(2)
    for gap, f in lenses:
        system = _lens(f) @ _space(gap) @ system
    a, b = (float(x) for x in system[0])
    c, d = (float(x) for x in system[1])
    power = -c
    # The light meets again where B of the whole path, from object to image, is zero.
    leaving = c * u + d
    infinite = abs(leaving) <= FLAT * (abs(c * u) + abs(d))
    distance = None if infinite else -(a * u + b) / leaving
    size = None if distance is None else a + distance * c
    focal = None if abs(power) <= FLAT * sum(abs(1 / f) for _, f in lenses) else 1 / power

    warnings, working = [], []
    checks = [Check(name="matrix_determinant_is_one", passed=abs(a * d - b * c - 1) <= 1e-6 * max(
        1.0, abs(a * d)))]
    again = _one_by_one(lenses, u)
    if distance is not None and size is not None and again is not None:
        checks += [agree("image_found_lens_by_lens", distance, again[0], scale=max(
                       abs(distance), u)),
                   agree("size_found_lens_by_lens", size, again[1], scale=max(abs(size), 1.0))]
    if infinite:
        warnings.append("The light leaves as parallel rays, so no image forms at any distance.")
    elif again is None:
        warnings.append("Light is parallel between two of the lenses, so the image could not be "
                        "checked lens by lens.")
    if again is not None:
        before = 0.0
        for index, (gap, f) in enumerate(lenses):
            name = f"lens {index + 1}" if len(lenses) > 1 else "the lens"
            if index:
                working.append(step(f"Object distance for {name}", "d - v", gap - before, "m",
                                    d=gap, v=before, meaning="The image from the lens before is "
                                    "the object for this one."))
            near = gap - before if index else u
            if near == 0:  # an image that lands on the lens stays where it is
                before = 0.0
                continue
            before = near * f / (near - f)
            working.append(step(f"Image distance from {name}", "1 / (1 / f - 1 / u)", before, "m",
                                f=f, u=near))
            working.append(step(f"Magnification by {name}", "-v / u", -before / near, "",
                                v=before, u=near))
    return ToolOutput(
        result=LensResult(
            image="at infinity" if distance is None else "real" if distance > 0 else "virtual",
            image_distance=distance, magnification=size,
            orientation=None if size is None else "upright" if size > 0 else "inverted",
            image_height=None if size is None or data.object_height is None
            else abs(size) * data.object_height,
            system_focal_length=focal, system_power=power),
        units={"image_distance": "m", "image_height": "m", "system_focal_length": "m",
               "system_power": "1/m"},
        method="Ray transfer (ABCD) matrices, checked with 1/f = 1/u + 1/v at each lens",
        assumptions=["Thin lenses in air", "Rays close to the axis, so lens errors such as blur "
                     "and colour fringes are left out",
                     "Image distance is from the last lens. It is negative on the side that the "
                     "light comes from"],
        warnings=warnings, checks=checks, working=working, provenance=CALCULATED)


TOOLS = (
    ToolSpec("calculate_lens_image", "Lens and image",
             "Position, size and orientation of the image from one or more thin lenses.",
             LensInput, LensResult, calculate_lens_image),
)
