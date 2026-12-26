"""Materials for concrete and block walls, as they are bought on site."""

from __future__ import annotations

import math
from typing import Annotated

from engimcp_sdk import (
    SI,
    InvalidInputError,
    Step,
    ToolContext,
    ToolInput,
    ToolOutput,
    agree,
    step,
)
from pydantic import BaseModel, ConfigDict, Field

from .beams import SOLVED

Size = Annotated[float, SI("metre", "150 mm", gt=0)]
Span = Annotated[float, SI("metre", "5 m", gt=0)]
Price = Annotated[float, Field(ge=0, le=1e12)]
Currency = Annotated[str, Field(pattern="^[A-Z]{3}$")]
CEMENT = 1440.0  # kg in a loose cubic metre
QUOTED = "Prices change by place and by week. The cost uses only the prices you typed in."


class ConcretePrices(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cement_bag: Price = 0
    sand: Price = Field(default=0, description="For one cubic metre")
    gravel: Price = Field(default=0, description="For one cubic metre")


class ConcreteInput(ToolInput):
    length: Span
    width: Span
    thickness: Size
    count: int = Field(default=1, ge=1, le=100_000, description="How many of the same")
    cement_parts: float = Field(default=1, gt=0, le=10)
    sand_parts: float = Field(default=2, ge=0, le=20)
    gravel_parts: float = Field(default=4, ge=0, le=40)
    water_cement_ratio: float = Field(default=0.5, ge=0.3, le=0.8, description="By weight")
    waste_percent: float = Field(default=5, ge=0, le=50)
    dry_factor: float = Field(default=1.54, ge=1, le=2, description="Dry volume for one of wet "
                                                                    "concrete")
    bag: Annotated[float, SI("kilogram", "50 kg", gt=0)] = 50
    prices: ConcretePrices | None = None
    currency: Currency = "NGN"


class ConcreteResult(BaseModel):
    concrete_volume: float
    cement_bags: float
    cement: float
    sand: float
    gravel: float
    water: float
    cost: float | None


def calculate_concrete_quantities(data: ConcreteInput, ctx: ToolContext) -> ToolOutput:
    net = data.length * data.width * data.thickness * data.count
    volume = net * (1 + data.waste_percent / 100)
    dry, parts = volume * data.dry_factor, data.cement_parts + data.sand_parts + data.gravel_parts
    cement_volume, sand, gravel = (dry * p / parts for p in (
        data.cement_parts, data.sand_parts, data.gravel_parts))
    cement = cement_volume * CEMENT
    bags, water = cement / data.bag, cement * data.water_cement_ratio
    price = data.prices
    cost = bags * price.cement_bag + sand * price.sand + gravel * price.gravel if price else None
    working: list[Step] = [
        step("Volume in the drawing", "L × B × T × n", net, "m^3", L=data.length, B=data.width,
             T=data.thickness, n=data.count),
        step("With waste", "V × (1 + w / 100)", volume, "m^3", V=net, w=data.waste_percent),
        step("Dry materials", "V × k", dry, "m^3", V=volume, k=data.dry_factor,
             meaning="Loose sand and stone have air between them, so more goes in than comes out."),
        step("Cement", "D × c / (c + s + g) × 1440", cement, "kg", D=dry, c=data.cement_parts,
             s=data.sand_parts, g=data.gravel_parts, meaning="A cubic metre weighs 1440 kg."),
        step("Bags of cement", "C / b", bags, "bags", C=cement, b=data.bag),
        step("Sand", "D × s / (c + s + g)", sand, "m^3", D=dry, c=data.cement_parts,
             s=data.sand_parts, g=data.gravel_parts),
        step("Gravel", "D × g / (c + s + g)", gravel, "m^3", D=dry, c=data.cement_parts,
             s=data.sand_parts, g=data.gravel_parts),
        step("Water", "C × r", water, "L", C=cement, r=data.water_cement_ratio)]
    if price and cost is not None:
        working.append(step("Cost of materials", "b × Pc + s × Ps + g × Pg", cost, data.currency,
                            b=bags, Pc=price.cement_bag, s=sand, Ps=price.sand, g=gravel,
                            Pg=price.gravel))
    return ToolOutput(
        result=ConcreteResult(concrete_volume=volume, cement_bags=bags, cement=cement, sand=sand,
                              gravel=gravel, water=water, cost=cost),
        units={"concrete_volume": "m^3", "cement_bags": "bags", "cement": "kg", "sand": "m^3",
               "gravel": "m^3", "water": "L", "cost": data.currency},
        method="Dry volume method, with the mix by volume",
        assumptions=["Loose cement weighs 1440 kg/m³", "Dry sand and gravel",
                     "Steel, formwork and work are not included"],
        warnings=["A mix by volume does not promise a strength. Test cubes, or order a mix by its "
                  "strength, for anything that carries load."] + ([QUOTED] if price else []),
        checks=[agree("parts_add_up_to_the_dry_volume", cement_volume + sand + gravel, dry)],
        working=working, provenance=SOLVED)


class WallPrices(BaseModel):
    model_config = ConfigDict(extra="forbid")

    block: Price = 0
    cement_bag: Price = 0
    sand: Price = Field(default=0, description="For one cubic metre")


class BlockWallInput(ToolInput):
    length: Span
    height: Annotated[float, SI("metre", "3 m", gt=0)]
    openings_area: Annotated[float, SI("metre**2", "4 m^2", ge=0)] = Field(
        default=0, description="Doors and windows together")
    block_length: Annotated[float, SI("metre", "450 mm", gt=0)] = 0.45
    block_height: Annotated[float, SI("metre", "225 mm", gt=0)] = 0.225
    block_thickness: Annotated[float, SI("metre", "225 mm", gt=0)] = 0.225
    joint: Annotated[float, SI("metre", "25 mm", ge=0)] = 0.025
    sand_parts: float = Field(default=6, gt=0, le=20, description="For 1 part of cement in the "
                                                                  "mortar")
    waste_percent: float = Field(default=5, ge=0, le=50)
    bag: Annotated[float, SI("kilogram", "50 kg", gt=0)] = 50
    prices: WallPrices | None = None
    currency: Currency = "NGN"


class BlockWallResult(BaseModel):
    blocks: int
    wall_area: float
    cement_bags: float
    sand: float
    mortar: float
    cost: float | None


def calculate_block_wall(data: BlockWallInput, ctx: ToolContext) -> ToolOutput:
    area = data.length * data.height - data.openings_area
    if area <= 0:
        raise InvalidInputError("the openings are as large as the wall")
    if data.joint >= min(data.block_length, data.block_height):
        raise InvalidInputError("the joint must be thinner than a block")
    face = (data.block_length + data.joint) * (data.block_height + data.joint)
    exact, more = area / face, 1 + data.waste_percent / 100
    blocks = math.ceil(exact * more * (1 - 1e-12))
    mortar = (area - exact * data.block_length * data.block_height) * data.block_thickness * more
    dry = mortar * 1.33
    cement = dry / (1 + data.sand_parts) * CEMENT / data.bag
    sand = dry * data.sand_parts / (1 + data.sand_parts)
    price = data.prices
    cost = (blocks * price.block + cement * price.cement_bag + sand * price.sand) if price else None
    working: list[Step] = [
        step("Wall without openings", "L × H - A", area, "m^2", L=data.length, H=data.height,
             A=data.openings_area),
        step("Space of one block with its joint", "(l + j) × (h + j)", face, "m^2",
             l=data.block_length, h=data.block_height, j=data.joint),
        step("Blocks with waste", "A / a × (1 + w / 100)", exact * more, "blocks", A=area, a=face,
             w=data.waste_percent, meaning=f"Buy {blocks}."),
        step("Mortar in the joints", "(A - A / a × l × h) × t × (1 + w / 100)", mortar, "m^3",
             A=area, a=face, l=data.block_length, h=data.block_height, t=data.block_thickness,
             w=data.waste_percent),
        step("Bags of cement", "M × 1.33 / (1 + s) × 1440 / b", cement, "bags", M=mortar,
             s=data.sand_parts, b=data.bag, meaning="Dry mortar takes a third more space."),
        step("Sand", "M × 1.33 × s / (1 + s)", sand, "m^3", M=mortar, s=data.sand_parts)]
    if price and cost is not None:
        working.append(step("Cost of materials", "n × Pb + c × Pc + s × Ps", cost, data.currency,
                            n=blocks, Pb=price.block, c=cement, Pc=price.cement_bag, s=sand,
                            Ps=price.sand))
    return ToolOutput(
        result=BlockWallResult(blocks=blocks, wall_area=area, cement_bags=cement, sand=sand,
                               mortar=mortar, cost=cost),
        units={"wall_area": "m^2", "cement_bags": "bags", "sand": "m^3", "mortar": "m^3",
               "cost": data.currency},
        method="Wall area divided by the space of one block with its joint",
        assumptions=["The joints are full, and the blocks are laid flat in one layer",
                     "Mortar for hollow blocks and plaster are not included"],
        warnings=["A wall that carries load, or stands free, needs a structural check."]
        + ([QUOTED] if price else []),
        checks=[agree("blocks_and_joints_fill_the_wall", exact * face, area)],
        working=working, provenance=SOLVED)
