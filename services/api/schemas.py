"""Request bodies pinned to contracts/openapi.yaml."""
from __future__ import annotations

import math
from typing import Annotated, Literal, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator

WasteCode = Literal[
    "food_waste", "fruit_peel", "plastic_bottle", "aluminum_can", "snack_wrapper", "plastic_bag",
    "battery_unknown", "battery_other_unknown", "battery_alkaline", "battery_rechargeable",
    "battery_lithium", "mobile_phone", "light_bulb", "medical_sharps",
]
MapKind = Literal["district_office", "material_site", "demo_dropoff", "operator", "hazardous_point"]
Condition = Literal["normal", "swollen", "broken", "clean_dry", "soiled"]


class SetType(BaseModel):
    action: Literal["set_type"]
    waste_type_code: WasteCode


class SetCondition(BaseModel):
    action: Literal["set_condition"]
    condition: Condition


ItemPatch = Annotated[Union[SetType, SetCondition], Field(discriminator="action")]


class ManualItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    waste_type_code: WasteCode
    bbox: Annotated[list[float], Field(min_length=4, max_length=4)]

    @field_validator("bbox")
    @classmethod
    def check_bbox(cls, v: list[float]) -> list[float]:
        if any(not math.isfinite(x) or x < 0 or x > 1 for x in v):
            raise ValueError("bbox values must be normalized numbers in [0,1]")
        if not (v[2] > v[0] and v[3] > v[1]):
            raise ValueError("bbox must be [left,top,right,bottom] with positive width and height")
        return [float(x) for x in v]
