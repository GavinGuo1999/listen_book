from __future__ import annotations

import argparse
import tempfile
import zipfile
from pathlib import Path

try:
    from .backup_common import read_and_verify_manifest, safe_archive_path
except ImportError:
    from backup_common import read_and_verify_manifest, safe_archive_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify a Listen Book backup archive")
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    archive = args.archive.resolve()
    if not archive.is_file() or archive.suffix.lower() != ".zip":
        raise SystemExit(f"Backup archive not found: {archive}")

    with tempfile.TemporaryDirectory(prefix="listen-book-verify-") as temporary:
        extracted = Path(temporary)
        with zipfile.ZipFile(archive) as source:
            for item in source.infolist():
                safe_archive_path(extracted, item.filename)
            source.extractall(extracted)
        manifest = read_and_verify_manifest(extracted)

    print(
        "Backup verified: "
        f"{archive.name}, app {manifest.get('app_version')}, "
        f"{len(manifest['files'])} files"
    )


if __name__ == "__main__":
    main()
