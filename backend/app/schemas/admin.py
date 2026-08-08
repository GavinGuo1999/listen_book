from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class AdminUserRead(BaseModel):
    id: UUID
    username: str
    display_name: str
    is_admin: bool
    is_active: bool
    uploaded_book_count: int = 0
    created_at: datetime
    updated_at: datetime


class AdminUserList(BaseModel):
    items: list[AdminUserRead]
    total: int
    page: int
    page_size: int


class AdminUserUpdate(BaseModel):
    is_admin: bool | None = None
    is_active: bool | None = None


class AdminAuditEventRead(BaseModel):
    id: UUID
    actor_id: UUID
    actor_username: str | None = None
    target_user_id: UUID | None
    target_username: str | None = None
    action: str
    details: dict = Field(default_factory=dict)
    created_at: datetime

    model_config = {"from_attributes": True}


class SystemCheckRead(BaseModel):
    key: str
    label: str
    status: Literal["ok", "warning", "error"]
    message: str


class WorkerStatusRead(BaseModel):
    worker_id: str
    hostname: str
    process_id: int
    started_at: datetime
    last_seen_at: datetime
    is_online: bool


class SystemStatusRead(BaseModel):
    status: Literal["ok", "warning", "error"]
    version: str
    checked_at: datetime
    checks: list[SystemCheckRead]
    workers: list[WorkerStatusRead]


class AudioCacheBookRead(BaseModel):
    book_id: UUID
    title: str
    asset_count: int
    ready_count: int
    file_count: int
    size_bytes: int
    last_accessed_at: datetime | None


class AudioCacheStatusRead(BaseModel):
    asset_count: int
    ready_count: int
    failed_count: int
    file_count: int
    total_size_bytes: int
    missing_file_count: int
    orphan_file_count: int
    orphan_size_bytes: int
    retention_days: int
    books: list[AudioCacheBookRead]


class AudioCacheCleanupRead(BaseModel):
    removed_assets: int
    removed_files: int
    reclaimed_bytes: int
