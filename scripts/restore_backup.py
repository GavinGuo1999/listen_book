from __future__ import annotations

import argparse
import shutil
import tempfile
import uuid
import zipfile
from pathlib import Path

from app.core.config import settings

try:
    from .backup_common import (
        ensure_web_services_stopped,
        find_postgres_tool,
        postgres_command_env,
        postgres_connection_args,
        read_and_verify_manifest,
        run_checked,
        safe_archive_path,
    )
except ImportError:
    from backup_common import (
        ensure_web_services_stopped,
        find_postgres_tool,
        postgres_command_env,
        postgres_connection_args,
        read_and_verify_manifest,
        run_checked,
        safe_archive_path,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Restore a Listen Book backup archive")
    parser.add_argument("archive", type=Path)
    parser.add_argument(
        "--confirm",
        required=True,
        help="Must be exactly RESTORE",
    )
    args = parser.parse_args()
    if args.confirm != "RESTORE":
        raise SystemExit("--confirm must be exactly RESTORE")

    archive = args.archive.resolve()
    if not archive.is_file() or archive.suffix.lower() != ".zip":
        raise SystemExit(f"Backup archive not found: {archive}")
    ensure_web_services_stopped()

    with tempfile.TemporaryDirectory(prefix="listen-book-restore-") as temporary:
        extracted = Path(temporary) / "backup"
        extracted.mkdir()
        extract_verified_zip(archive, extracted)
        manifest = read_and_verify_manifest(extracted)
        if manifest.get("format") != "listen-book-backup":
            raise RuntimeError("Unsupported backup format")

        database_dump = extracted / "database.dump"
        storage_source = extracted / "storage"
        storage_stage = settings.storage_root.parent / (
            f".{settings.storage_root.name}-restore-stage-{uuid.uuid4().hex[:8]}"
        )
        previous_storage = settings.storage_root.parent / (
            f".{settings.storage_root.name}-restore-previous-{uuid.uuid4().hex[:8]}"
        )
        if storage_stage.exists() or previous_storage.exists():
            raise RuntimeError("Restore staging path already exists")
        shutil.copytree(storage_source, storage_stage)

        url, env = postgres_command_env(settings.database_url)
        pg_restore = find_postgres_tool("pg_restore")
        storage_swapped = False
        try:
            if settings.storage_root.exists():
                settings.storage_root.rename(previous_storage)
            storage_stage.rename(settings.storage_root)
            storage_swapped = True
            run_checked(
                [
                    str(pg_restore),
                    "--clean",
                    "--if-exists",
                    "--single-transaction",
                    "--no-owner",
                    "--no-privileges",
                    "--exit-on-error",
                    *postgres_connection_args(url),
                    str(database_dump),
                ],
                env=env,
            )
        except Exception:
            if storage_swapped and settings.storage_root.exists():
                shutil.rmtree(settings.storage_root)
            if previous_storage.exists():
                previous_storage.rename(settings.storage_root)
            if storage_stage.exists():
                shutil.rmtree(storage_stage)
            raise
        else:
            if previous_storage.exists():
                shutil.rmtree(previous_storage)

    print(f"Backup restored: {archive}")
    print("Run Alembic upgrade head before starting the services.")


def extract_verified_zip(archive: Path, destination: Path) -> None:
    with zipfile.ZipFile(archive) as source:
        for item in source.infolist():
            safe_archive_path(destination, item.filename)
        source.extractall(destination)


if __name__ == "__main__":
    main()
