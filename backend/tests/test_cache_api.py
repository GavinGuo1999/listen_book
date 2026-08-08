import os
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.audio import AudioAsset, AudioStatus
from app.models.book import Book, BookStatus, Chapter, Paragraph, Sentence
from app.models.job import Job, JobStatus, JobType
from app.models.operations import AdminAuditEvent
from app.services.auth import bootstrap_admin_user
from app.services.text_splitter import text_hash


def test_admin_can_inspect_and_clear_book_audio_cache(
    client: TestClient,
    db_session: Session,
) -> None:
    admin_headers = auth_headers(create_admin(client, db_session))
    regular_headers = auth_headers(register(client, "cache-reader"))
    book, sentence = create_ready_book(db_session, "Cache Book")
    audio_path = settings.audio_dir / "cache-book.mp3"
    audio_path.write_bytes(b"book audio")
    ready_asset = create_asset(
        db_session,
        sentence,
        status=AudioStatus.READY.value,
        storage_path=str(audio_path),
    )
    create_asset(
        db_session,
        sentence,
        status=AudioStatus.FAILED.value,
        speed=105,
    )
    audio_job = Job(
        job_type=JobType.GENERATE_AUDIO.value,
        status=JobStatus.PENDING.value,
        payload={
            "sentence_id": str(sentence.id),
            "audio_asset_id": str(ready_asset.id),
        },
        dedupe_key=f"audio:{ready_asset.id}",
    )
    db_session.add(audio_job)
    orphan_path = settings.audio_dir / "orphan.mp3"
    orphan_path.write_bytes(b"orphan")
    db_session.commit()

    forbidden = client.get("/api/admin/cache/audio", headers=regular_headers)
    response = client.get("/api/admin/cache/audio", headers=admin_headers)

    assert forbidden.status_code == 403
    assert response.status_code == 200
    payload = response.json()
    assert payload["asset_count"] == 2
    assert payload["ready_count"] == 1
    assert payload["failed_count"] == 1
    assert payload["file_count"] == 1
    assert payload["total_size_bytes"] == len(b"book audio")
    assert payload["orphan_file_count"] == 1
    assert payload["books"][0]["book_id"] == str(book.id)

    audio_job.status = JobStatus.RUNNING.value
    db_session.commit()
    conflict_response = client.delete(
        f"/api/admin/cache/audio/books/{book.id}",
        headers=admin_headers,
    )
    assert conflict_response.status_code == 409
    assert audio_path.exists()
    assert db_session.get(AudioAsset, ready_asset.id) is not None

    audio_job.status = JobStatus.PENDING.value
    db_session.commit()
    clear_response = client.delete(
        f"/api/admin/cache/audio/books/{book.id}",
        headers=admin_headers,
    )

    assert clear_response.status_code == 200
    assert clear_response.json() == {
        "removed_assets": 2,
        "removed_files": 1,
        "reclaimed_bytes": len(b"book audio"),
    }
    assert db_session.get(Book, book.id) is not None
    assert db_session.get(Sentence, sentence.id) is not None
    assert list(db_session.scalars(select(AudioAsset)).all()) == []
    assert list(db_session.scalars(select(Job)).all()) == []
    assert not audio_path.exists()
    assert orphan_path.exists()
    [event] = list(db_session.scalars(select(AdminAuditEvent)).all())
    assert event.action == "audio_cache_book_cleared"


def test_admin_and_worker_cleanup_expired_audio_and_orphans(
    client: TestClient,
    db_session: Session,
) -> None:
    admin_headers = auth_headers(create_admin(client, db_session, "cleanup-admin"))
    _book, sentence = create_ready_book(db_session, "Expired Cache")
    now = datetime.now(UTC)
    old_path = settings.audio_dir / "expired.mp3"
    old_path.write_bytes(b"expired audio")
    old_asset = create_asset(
        db_session,
        sentence,
        status=AudioStatus.READY.value,
        storage_path=str(old_path),
    )
    old_asset.last_accessed_at = now - timedelta(days=31)
    recent_path = settings.audio_dir / "recent.mp3"
    recent_path.write_bytes(b"recent audio")
    recent_asset = create_asset(
        db_session,
        sentence,
        status=AudioStatus.READY.value,
        storage_path=str(recent_path),
        speed=105,
    )
    recent_asset.last_accessed_at = now
    orphan_path = settings.audio_dir / "expired-orphan.mp3"
    orphan_path.write_bytes(b"old orphan")
    old_timestamp = (now - timedelta(days=31)).timestamp()
    os.utime(orphan_path, (old_timestamp, old_timestamp))
    db_session.commit()

    response = client.post("/api/admin/cache/audio/cleanup", headers=admin_headers)

    assert response.status_code == 200
    assert response.json()["removed_assets"] == 1
    assert response.json()["removed_files"] == 2
    assert response.json()["reclaimed_bytes"] == len(b"expired audio") + len(b"old orphan")
    assert db_session.get(AudioAsset, old_asset.id) is None
    assert db_session.get(AudioAsset, recent_asset.id) is not None
    assert not old_path.exists()
    assert not orphan_path.exists()
    assert recent_path.exists()


def create_ready_book(db: Session, title: str) -> tuple[Book, Sentence]:
    book = Book(title=title, status=BookStatus.READY.value)
    db.add(book)
    db.flush()
    chapter = Chapter(book_id=book.id, title="正文", chapter_index=0)
    db.add(chapter)
    db.flush()
    paragraph = Paragraph(chapter_id=chapter.id, paragraph_index=0, text="第一句。")
    db.add(paragraph)
    db.flush()
    sentence = Sentence(
        paragraph_id=paragraph.id,
        sentence_index=0,
        text="第一句。",
        text_hash=text_hash("第一句。"),
    )
    db.add(sentence)
    db.commit()
    return book, sentence


def create_asset(
    db: Session,
    sentence: Sentence,
    *,
    status: str,
    storage_path: str | None = None,
    speed: int = 100,
) -> AudioAsset:
    asset = AudioAsset(
        sentence_id=sentence.id,
        model_name="test",
        model_version="1",
        voice="zh-CN-XiaoxiaoNeural",
        secondary_voice="en-US-JennyNeural",
        speed=speed,
        text_hash=sentence.text_hash,
        status=status,
        storage_path=storage_path,
    )
    db.add(asset)
    db.commit()
    return asset


def create_admin(
    client: TestClient,
    db: Session,
    username: str = "cache-admin",
) -> str:
    bootstrap_admin_user(db, username=username, password="secret123")
    response = client.post(
        "/api/auth/login",
        json={"username": username, "password": "secret123"},
    )
    return response.json()["access_token"]


def register(client: TestClient, username: str) -> str:
    response = client.post(
        "/api/auth/register",
        json={"username": username, "password": "secret123"},
    )
    return response.json()["access_token"]


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
