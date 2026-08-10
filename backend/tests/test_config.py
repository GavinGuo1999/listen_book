from pathlib import Path

from app.core.config import PROJECT_ROOT, Settings


def test_relative_storage_root_is_independent_of_working_directory() -> None:
    settings = Settings(
        storage_root=Path("../storage"),
        backups_dir=Path("../backups"),
    )

    assert settings.storage_root == (PROJECT_ROOT / "storage").resolve()
    assert settings.backups_dir == (PROJECT_ROOT / "backups").resolve()
