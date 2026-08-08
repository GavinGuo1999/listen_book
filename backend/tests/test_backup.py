import json

import pytest
from scripts.backup_common import (
    build_file_manifest,
    read_and_verify_manifest,
    safe_archive_path,
    write_json,
)
from scripts.create_backup import copy_storage


def test_backup_manifest_verifies_files_and_rejects_tampering(tmp_path) -> None:
    root = tmp_path / "backup"
    root.mkdir()
    (root / "database.dump").write_bytes(b"database")
    storage = root / "storage"
    storage.mkdir()
    (storage / "book.txt").write_text("book", encoding="utf-8")
    write_json(
        root / "manifest.json",
        {
            "format": "listen-book-backup",
            "files": build_file_manifest(root),
        },
    )

    manifest = read_and_verify_manifest(root)

    assert manifest["format"] == "listen-book-backup"
    assert set(manifest["files"]) == {"database.dump", "storage/book.txt"}

    (storage / "book.txt").write_text("changed", encoding="utf-8")
    with pytest.raises(RuntimeError, match="size mismatch|checksum mismatch"):
        read_and_verify_manifest(root)


def test_copy_storage_excludes_test_data_and_optional_audio(tmp_path) -> None:
    source = tmp_path / "storage"
    for name in ("uploads", "parsed", "audio", "e2e"):
        directory = source / name
        directory.mkdir(parents=True)
        (directory / f"{name}.dat").write_text(name, encoding="utf-8")

    destination = tmp_path / "backup-storage"
    copy_storage(source, destination, exclude_audio=True)

    assert (destination / "uploads" / "uploads.dat").is_file()
    assert (destination / "parsed" / "parsed.dat").is_file()
    assert not (destination / "audio").exists()
    assert not (destination / "e2e").exists()


def test_safe_archive_path_rejects_parent_traversal(tmp_path) -> None:
    root = tmp_path / "backup"
    root.mkdir()

    assert safe_archive_path(root, "storage/book.txt") == (
        root / "storage" / "book.txt"
    ).resolve()
    with pytest.raises(RuntimeError, match="Unsafe backup path"):
        safe_archive_path(root, "../outside.txt")


def test_manifest_is_readable_json(tmp_path) -> None:
    path = tmp_path / "manifest.json"
    write_json(path, {"created_at": "2026-08-09T00:00:00Z"})

    assert json.loads(path.read_text(encoding="utf-8"))["created_at"].startswith("2026")
