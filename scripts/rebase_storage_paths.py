from __future__ import annotations

import argparse
import json
from pathlib import Path, PurePath, PurePosixPath, PureWindowsPath

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.audio import AudioAsset
from app.models.book import BookFile
from app.models.job import Job
from sqlalchemy import select


def pure_path(value: str) -> PurePath:
    if len(value) >= 2 and value[1] == ":" or "\\" in value:
        return PureWindowsPath(value)
    return PurePosixPath(value)


def rebased_path(
    value: str,
    *,
    source_root: str,
    destination_root: Path,
    expected_directory: str,
) -> Path | None:
    source = pure_path(value)
    root = pure_path(source_root)
    try:
        relative = source.relative_to(root)
    except ValueError:
        return None
    if not relative.parts or relative.parts[0].casefold() != expected_directory.casefold():
        raise ValueError(f"Unexpected storage path: {value}")
    return destination_root.joinpath(*relative.parts)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Rewrite persisted storage paths after moving data to another root",
    )
    parser.add_argument("--from-root", required=True)
    parser.add_argument("--to-root", type=Path, default=settings.storage_root)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--require-files", action="store_true")
    args = parser.parse_args()

    destination_root = args.to_root.resolve()
    counts = {"book_files": 0, "audio_assets": 0, "jobs": 0, "missing_files": 0}
    with SessionLocal() as db:
        for book_file in db.scalars(select(BookFile)).all():
            target = rebased_path(
                book_file.storage_path,
                source_root=args.from_root,
                destination_root=destination_root,
                expected_directory="uploads",
            )
            if target is None:
                continue
            counts["book_files"] += 1
            counts["missing_files"] += _missing_file_count(target)
            book_file.storage_path = str(target)

        for asset in db.scalars(
            select(AudioAsset).where(AudioAsset.storage_path.is_not(None))
        ).all():
            target = rebased_path(
                asset.storage_path or "",
                source_root=args.from_root,
                destination_root=destination_root,
                expected_directory="audio",
            )
            if target is None:
                continue
            counts["audio_assets"] += 1
            counts["missing_files"] += _missing_file_count(target)
            asset.storage_path = str(target)

        for job in db.scalars(select(Job)).all():
            storage_path = job.payload.get("storage_path")
            if not isinstance(storage_path, str):
                continue
            target = rebased_path(
                storage_path,
                source_root=args.from_root,
                destination_root=destination_root,
                expected_directory="uploads",
            )
            if target is None:
                continue
            payload = dict(job.payload)
            payload["storage_path"] = str(target)
            job.payload = payload
            counts["jobs"] += 1

        if args.require_files and counts["missing_files"]:
            raise RuntimeError(
                f"Rebased paths contain {counts['missing_files']} missing files; no changes applied"
            )
        if args.apply:
            db.commit()
        else:
            db.rollback()

    print(json.dumps({"applied": args.apply, **counts}, ensure_ascii=False))


def _missing_file_count(path: Path) -> int:
    return 0 if path.is_file() else 1


if __name__ == "__main__":
    main()
