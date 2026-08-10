from pathlib import Path

import pytest
from scripts.rebase_storage_paths import pure_path, rebased_path


def test_rebases_windows_storage_path_for_linux_container() -> None:
    result = rebased_path(
        r"D:\listen_book\storage\audio\sample.mp3",
        source_root=r"D:\listen_book\storage",
        destination_root=Path("/data/storage"),
        expected_directory="audio",
    )

    assert result == Path("/data/storage/audio/sample.mp3")
    assert pure_path(str(result)).as_posix() == "/data/storage/audio/sample.mp3"


def test_rebase_ignores_other_roots_and_rejects_wrong_directory() -> None:
    assert (
        rebased_path(
            r"D:\other\audio\sample.mp3",
            source_root=r"D:\listen_book\storage",
            destination_root=Path("/data/storage"),
            expected_directory="audio",
        )
        is None
    )
    with pytest.raises(ValueError, match="Unexpected storage path"):
        rebased_path(
            r"D:\listen_book\storage\uploads\sample.mp3",
            source_root=r"D:\listen_book\storage",
            destination_root=Path("/data/storage"),
            expected_directory="audio",
        )
