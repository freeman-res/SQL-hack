from __future__ import annotations

from datetime import date, datetime, timezone
from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator
from typing import Annotated

NonBlank = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class Page(BaseModel):
    items: list[dict]
    total: int
    limit: int
    offset: int


class FlightStatus(str, Enum):
    completed = "completed"
    cancelled = "cancelled"


class FlightCreate(BaseModel):
    field_id: int
    drone_code: NonBlank
    pilot_name: NonBlank
    started_at: datetime
    ended_at: datetime | None = None
    status: FlightStatus
    route_code: str | None = None

    @model_validator(mode="after")
    def valid_times(self):
        if self.started_at.tzinfo is None or (self.ended_at and self.ended_at.tzinfo is None):
            raise ValueError("Время должно содержать часовой пояс")
        if self.status == FlightStatus.completed and self.ended_at is None:
            raise ValueError("Завершённому рейсу требуется ended_at")
        if self.status == FlightStatus.cancelled and self.ended_at is not None:
            raise ValueError("Отменённый рейс не имеет ended_at")
        if self.ended_at and self.ended_at <= self.started_at:
            raise ValueError("Конец рейса должен быть позже начала")
        self.started_at = self.started_at.astimezone(timezone.utc)
        if self.ended_at is not None:
            self.ended_at = self.ended_at.astimezone(timezone.utc)
        return self


class ImageCreate(BaseModel):
    file_path: NonBlank
    captured_at: datetime
    archive_folder: str | None = None

    @model_validator(mode="after")
    def valid_time(self):
        if self.captured_at.tzinfo is None:
            raise ValueError("Время должно содержать часовой пояс")
        self.captured_at = self.captured_at.astimezone(timezone.utc)
        return self


class ObservationCreate(BaseModel):
    image_id: int
    fragment_code: NonBlank
    ndvi: float | None = Field(default=None, ge=-1, le=1)
    area_ha: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    quality: Literal["usable", "cloudy", "retake"]
    control_priority: Literal["none", "check", "urgent", "resurvey"] = "none"
    issue_types: list[str] = Field(default_factory=list)


class TaskCreate(BaseModel):
    field_id: int
    issue_ids: list[int] = Field(min_length=1)
    action: NonBlank
    priority: Literal["normal", "high"] = "normal"
    due_date: date

    @model_validator(mode="after")
    def valid_due_date(self):
        if self.due_date < datetime.now(timezone.utc).date():
            raise ValueError("Срок новой задачи не может быть раньше текущей UTC-даты")
        return self


class StatusChange(BaseModel):
    status: Literal["in_progress", "closed", "cancelled"]
    result: str | None = None
    reason: str | None = None

    @model_validator(mode="after")
    def closure_requires_result(self):
        if self.status == "closed" and not (self.result and self.result.strip()):
            raise ValueError("Для закрытия нужен результат")
        return self


class InspectionCreate(BaseModel):
    field_id: int
    flight_id: int | None = None
    inspected_on: date
    agronomist_name: NonBlank
    moisture_pct: float | None = Field(default=None, ge=0, le=100)
    assessment: NonBlank
    recommendation: str | None = None


class LoginRequest(BaseModel):
    login: str
    password: str
