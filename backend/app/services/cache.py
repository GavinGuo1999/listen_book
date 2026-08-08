from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.audio import AudioAsset, AudioStatus
from app.models.book import Book, Chapter, Paragraph, Sentence
from app.models.job import Job, JobStatus, JobType
from app.models.operations import AdminAuditEvent
from app.models.user import User
from app.schemas.admin import (
    AudioCacheBookRead,
    AudioCacheCleanupRead,
    AudioCacheStatusRead,
)


@dataclass
class _BookCache:
    title: str
    asset_count: int = 0
    ready_count: int = 0
    file_count: int = 0
    size_bytes: int = 0
    last_accessed_at: datetime | None = None


def read_audio_cache_status(db: Session) -> AudioCacheStatusRead:
    rows = _audio_asset_rows(db)
    audio_root = settings.audio_dir.resolve()
    referenced_paths: set[Path] = set()
    books: dict[UUID, _BookCache] = defaultdict(lambda: _BookCache(title=""))
    ready_count = 0
    failed_count = 0
    file_count = 0
    total_size_bytes = 0
    missing_file_count = 0

    for asset, book_id, title in rows:
        book = books[book_id]
        book.title = title
        book.asset_count += 1
        if asset.status == AudioStatus.READY.value:
            ready_count += 1
            book.ready_count += 1
        elif asset.status == AudioStatus.FAILED.value:
            failed_count += 1

        accessed_at = asset.last_accessed_at or asset.updated_at
        if accessed_at and (
            book.last_accessed_at is None
            or _as_utc(accessed_at) > _as_utc(book.last_accessed_at)
        ):
            book.last_accessed_at = accessed_at

        path = _safe_audio_path(asset.storage_path, audio_root)
        if path is None:
            if asset.status == AudioStatus.READY.value:
                missing_file_count += 1
            continue
        referenced_paths.add(path)
        if not path.is_file():
            if asset.status == AudioStatus.READY.value:
                missing_file_count += 1
            continue
        size = path.stat().st_size
        file_count += 1
        total_size_bytes += size
        book.file_count += 1
        book.size_bytes += size

    orphan_files = [
        path
        for path in _cache_files(audio_root)
        if path.resolve() not in referenced_paths
    ]
    return AudioCacheStatusRead(
        asset_count=len(rows),
        ready_count=ready_count,
        failed_count=failed_count,
        file_count=file_count,
        total_size_bytes=total_size_bytes,
        missing_file_count=missing_file_count,
        orphan_file_count=len(orphan_files),
        orphan_size_bytes=sum(path.stat().st_size for path in orphan_files),
        retention_days=settings.audio_cache_retention_days,
        books=[
            AudioCacheBookRead(
                book_id=book_id,
                title=book.title,
                asset_count=book.asset_count,
                ready_count=book.ready_count,
                file_count=book.file_count,
                size_bytes=book.size_bytes,
                last_accessed_at=book.last_accessed_at,
            )
            for book_id, book in sorted(
                books.items(),
                key=lambda item: (-item[1].size_bytes, item[1].title.casefold()),
            )
        ],
    )


def clear_book_audio_cache(
    db: Session,
    book_id: UUID,
    *,
    actor: User,
) -> AudioCacheCleanupRead:
    book = db.get(Book, book_id)
    if book is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found")

    assets = list(
        db.scalars(
            select(AudioAsset)
            .join(Sentence, AudioAsset.sentence_id == Sentence.id)
            .join(Paragraph, Sentence.paragraph_id == Paragraph.id)
            .join(Chapter, Paragraph.chapter_id == Chapter.id)
            .where(Chapter.book_id == book_id)
        ).all()
    )
    chapter_ids = set(
        db.scalars(select(Chapter.id).where(Chapter.book_id == book_id)).all()
    )
    _remove_pending_cache_jobs(
        db,
        asset_ids={str(asset.id) for asset in assets},
        chapter_ids={str(chapter_id) for chapter_id in chapter_ids},
    )
    result = _delete_assets(db, assets)
    db.add(
        AdminAuditEvent(
            actor_id=actor.id,
            action="audio_cache_book_cleared",
            details={
                "book_id": str(book.id),
                "book_title": book.title,
                "removed_assets": result.removed_assets,
                "removed_files": result.removed_files,
                "reclaimed_bytes": result.reclaimed_bytes,
            },
        )
    )
    db.commit()
    return result


def cleanup_expired_audio_cache(
    db: Session,
    *,
    retention_days: int | None = None,
    now: datetime | None = None,
    actor: User | None = None,
) -> AudioCacheCleanupRead:
    retention_days = retention_days or settings.audio_cache_retention_days
    now = now or datetime.now(UTC)
    cutoff = now - timedelta(days=retention_days)
    assets = list(
        db.scalars(
            select(AudioAsset).where(
                AudioAsset.status.in_(
                    [AudioStatus.READY.value, AudioStatus.FAILED.value]
                ),
                func.coalesce(
                    AudioAsset.last_accessed_at,
                    AudioAsset.updated_at,
                )
                < cutoff,
            )
        ).all()
    )
    result = _delete_assets(db, assets, commit=False)
    db.flush()
    referenced_paths = {
        path
        for (storage_path,) in db.execute(
            select(AudioAsset.storage_path).where(AudioAsset.storage_path.is_not(None))
        )
        if (path := _safe_audio_path(storage_path, settings.audio_dir.resolve()))
    }
    for path in _cache_files(settings.audio_dir.resolve()):
        if path.resolve() in referenced_paths:
            continue
        modified_at = datetime.fromtimestamp(path.stat().st_mtime, tz=UTC)
        if modified_at >= cutoff:
            continue
        size = path.stat().st_size
        path.unlink(missing_ok=True)
        result.removed_files += 1
        result.reclaimed_bytes += size

    if actor is not None:
        db.add(
            AdminAuditEvent(
                actor_id=actor.id,
                action="audio_cache_expired_cleared",
                details={
                    "retention_days": retention_days,
                    "removed_assets": result.removed_assets,
                    "removed_files": result.removed_files,
                    "reclaimed_bytes": result.reclaimed_bytes,
                },
            )
        )
    db.commit()
    return result


def touch_audio_asset(db: Session, asset: AudioAsset) -> None:
    asset.last_accessed_at = datetime.now(UTC)
    db.commit()


def _audio_asset_rows(db: Session) -> list[tuple[AudioAsset, UUID, str]]:
    return list(
        db.execute(
            select(AudioAsset, Book.id, Book.title)
            .join(Sentence, AudioAsset.sentence_id == Sentence.id)
            .join(Paragraph, Sentence.paragraph_id == Paragraph.id)
            .join(Chapter, Paragraph.chapter_id == Chapter.id)
            .join(Book, Chapter.book_id == Book.id)
        ).all()
    )


def _delete_assets(
    db: Session,
    assets: list[AudioAsset],
    *,
    commit: bool = True,
) -> AudioCacheCleanupRead:
    removed_files = 0
    reclaimed_bytes = 0
    audio_root = settings.audio_dir.resolve()
    paths = {
        path
        for asset in assets
        if (path := _safe_audio_path(asset.storage_path, audio_root)) is not None
    }
    for path in paths:
        if not path.is_file():
            continue
        size = path.stat().st_size
        path.unlink()
        removed_files += 1
        reclaimed_bytes += size
    for asset in assets:
        db.delete(asset)
    if commit:
        db.commit()
    return AudioCacheCleanupRead(
        removed_assets=len(assets),
        removed_files=removed_files,
        reclaimed_bytes=reclaimed_bytes,
    )


def _remove_pending_cache_jobs(
    db: Session,
    *,
    asset_ids: set[str],
    chapter_ids: set[str],
) -> None:
    jobs = list(
        db.scalars(
            select(Job).where(
                Job.status.in_([JobStatus.PENDING.value, JobStatus.RUNNING.value]),
                Job.job_type.in_(
                    [
                        JobType.GENERATE_AUDIO.value,
                        JobType.PREFETCH_CHAPTER_AUDIO.value,
                    ]
                ),
            )
        ).all()
    )
    matching_jobs = [
        job
        for job in jobs
        if str(job.payload.get("audio_asset_id", "")) in asset_ids
        or str(job.payload.get("chapter_id", "")) in chapter_ids
    ]
    if any(job.status == JobStatus.RUNNING.value for job in matching_jobs):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="这本书仍有音频任务正在运行，请稍后重试",
        )
    for job in matching_jobs:
        db.delete(job)


def _safe_audio_path(storage_path: str | None, audio_root: Path) -> Path | None:
    if not storage_path:
        return None
    path = Path(storage_path).resolve()
    if not path.is_relative_to(audio_root):
        return None
    return path


def _cache_files(audio_root: Path) -> list[Path]:
    if not audio_root.is_dir():
        return []
    return [
        path
        for path in audio_root.iterdir()
        if path.is_file() and path.suffix.lower() in {".mp3", ".wav"}
    ]


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)
