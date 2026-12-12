"""Video collaboration API contracts."""
from __future__ import annotations

from typing import Literal

from pydantic import AnyHttpUrl, BaseModel, Field, field_validator

ProjectState = Literal["brief", "in_progress", "in_review", "changes_requested", "approved", "archived"]
MemberRole = Literal["editor", "reviewer"]


class PortfolioLink(BaseModel):
    title: str = Field(min_length=2, max_length=80)
    url: AnyHttpUrl

    @field_validator("url")
    @classmethod
    def require_https(cls, value: AnyHttpUrl) -> AnyHttpUrl:
        if value.scheme != "https":
            raise ValueError("Portfolio links must use HTTPS")
        return value


class EditorProfileUpsert(BaseModel):
    headline: str = Field(min_length=3, max_length=140)
    bio: str = Field(default="", max_length=2000)
    skills: list[str] = Field(default_factory=list, max_length=20)
    portfolio: list[PortfolioLink] = Field(default_factory=list, max_length=8)
    rate_from: int | None = Field(default=None, ge=0, le=10_000_000)
    currency: Literal["INR", "USD", "EUR", "GBP"] = "INR"
    is_available: bool = True
    is_listed: bool = False


class ProjectCreate(BaseModel):
    title: str = Field(min_length=3, max_length=140)
    brief: dict = Field(default_factory=dict)


class ProjectUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=140)
    brief: dict | None = None
    status: ProjectState | None = None


class ProjectInvite(BaseModel):
    handle: str = Field(min_length=3, max_length=50)
    role: MemberRole = "editor"


class ReviewNoteCreate(BaseModel):
    time_seconds: float = Field(ge=0, le=86_400)
    body: str = Field(min_length=1, max_length=3000)


class ReviewNoteUpdate(BaseModel):
    resolved: bool


class ProjectOut(BaseModel):
    id: int
    title: str
    brief: dict
    status: ProjectState
    role: str
    members: list[dict]
    created_at: str
    updated_at: str


class ReviewNoteOut(BaseModel):
    id: int
    project_id: int
    time_seconds: float
    body: str
    resolved: bool
    author: dict
    created_at: str


class ProjectAssetOut(BaseModel):
    id: int
    media_id: str
    filename: str
    content_type: str
    byte_size: int
    sha256: str
    url: str
    uploaded_by: int
    created_at: str
