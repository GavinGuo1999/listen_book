from __future__ import annotations

import argparse
import shutil
import tempfile
from datetime import UTC, datetime
from pathlib import Path

from app.core.config import settings
from app.version import __version__

try:
    from .backup_common import (
        build_file_manifest,
        ensure_web_services_stopped,
        find_postgres_tool,
        postgres_command_env,
        postgres_connection_args,
        run_checked,
        write_json,
    )
except ImportError:
    from backup_common import (
        build_file_manifest,
        ensure_web_services_stopped,
        find_postgres_tool,
        postgres_command_env,
        postgres_connection_args,
        run_checked,
        write_json,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a Listen Book backup archive")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=settings.backups_dir,
        help="Directory for the backup zip",
    )
    parser.add_argument(
        "--exclude-audio",
        action="store_true",
        help="Exclude regenerable audio cache files",
    )
    args = parser.parse_args()

    output_dir = args.output_dir.resolve()
    ensure_web_services_stopped()
    output_dir.mkdir(parents=True, exist_ok=True)
    created_at = datetime.now(UTC)
    local_created_at = datetime.now().astimezone()
    archive_name = f"listen-book-{local_created_at.strftime('%Y%m%d-%H%M%S')}"

    with tempfile.TemporaryDirectory(prefix="listen-book-backup-") as temporary:
        stage = Path(temporary) / archive_name
        stage.mkdir()
        database_dump = stage / "database.dump"
        url, env = postgres_command_env(settings.database_url)
        pg_dump = find_postgres_tool("pg_dump")
        run_checked(
            [
                str(pg_dump),
                "--format=custom",
                "--no-owner",
                "--no-privileges",
                "--file",
                str(database_dump),
                *postgres_connection_args(url),
            ],
            env=env,
        )

        storage_stage = stage / "storage"
        copy_storage(settings.storage_root.resolve(), storage_stage, args.exclude_audio)
        files = build_file_manifest(stage)
        manifest = {
            "format": "listen-book-backup",
            "format_version": 1,
            "app_version": __version__,
            "created_at": created_at.isoformat(),
            "database_format": "postgresql-custom",
            "audio_included": not args.exclude_audio,
            "files": files,
        }
        write_json(stage / "manifest.json", manifest)
        archive_path = Path(
            shutil.make_archive(
                str(output_dir / archive_name),
                "zip",
                root_dir=stage,
            )
        )

    print(f"Backup created: {archive_path}")
    print(f"Archive size: {archive_path.stat().st_size} bytes")


def copy_storage(source: Path, destination: Path, exclude_audio: bool) -> None:
    destination.mkdir(parents=True)
    for child in source.iterdir():
        if child.name == "e2e" or (exclude_audio and child.name == "audio"):
            continue
        target = destination / child.name
        if child.is_dir():
            shutil.copytree(child, target)
        elif child.is_file():
            shutil.copy2(child, target)


if __name__ == "__main__":
    main()
