from __future__ import annotations

import hashlib
import json
import os
import shutil
import socket
import subprocess
from pathlib import Path

from sqlalchemy.engine import URL, make_url


def find_postgres_tool(name: str) -> Path:
    executable = f"{name}.exe" if os.name == "nt" else name
    from_path = shutil.which(executable)
    if from_path:
        return Path(from_path)

    if os.name == "nt":
        program_files = Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        install_root = program_files / "PostgreSQL"
        candidates = sorted(
            install_root.glob(f"*/bin/{executable}"),
            reverse=True,
        )
        if candidates:
            return candidates[0]

    raise RuntimeError(
        f"{executable} not found; install PostgreSQL client tools or add them to PATH"
    )


def postgres_command_env(database_url: str) -> tuple[URL, dict[str, str]]:
    url = make_url(database_url)
    if not url.drivername.startswith("postgresql"):
        raise RuntimeError("Backup and restore currently require PostgreSQL")
    env = os.environ.copy()
    if url.password:
        env["PGPASSWORD"] = url.password
    return url, env


def postgres_connection_args(url: URL) -> list[str]:
    args = []
    if url.host:
        args.extend(["--host", url.host])
    if url.port:
        args.extend(["--port", str(url.port)])
    if url.username:
        args.extend(["--username", url.username])
    if url.database:
        args.extend(["--dbname", url.database])
    return args


def run_checked(command: list[str], *, env: dict[str, str]) -> None:
    try:
        subprocess.run(
            command,
            check=True,
            env=env,
            capture_output=True,
            text=True,
            timeout=3600,
        )
    except subprocess.CalledProcessError as exc:
        message = (exc.stderr or exc.stdout or type(exc).__name__).strip()
        raise RuntimeError(message) from exc


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_file_manifest(root: Path) -> dict[str, dict[str, int | str]]:
    return {
        path.relative_to(root).as_posix(): {
            "size_bytes": path.stat().st_size,
            "sha256": file_sha256(path),
        }
        for path in sorted(root.rglob("*"))
        if path.is_file()
    }


def write_json(path: Path, payload: dict) -> None:
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def read_and_verify_manifest(root: Path) -> dict:
    manifest_path = root / "manifest.json"
    if not manifest_path.is_file():
        raise RuntimeError("Backup manifest is missing")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    files = manifest.get("files")
    if not isinstance(files, dict):
        raise RuntimeError("Backup manifest file list is invalid")
    for relative_name, expected in files.items():
        path = safe_archive_path(root, relative_name)
        if not path.is_file():
            raise RuntimeError(f"Backup file is missing: {relative_name}")
        if path.stat().st_size != expected.get("size_bytes"):
            raise RuntimeError(f"Backup file size mismatch: {relative_name}")
        if file_sha256(path) != expected.get("sha256"):
            raise RuntimeError(f"Backup file checksum mismatch: {relative_name}")
    return manifest


def safe_archive_path(root: Path, relative_name: str) -> Path:
    path = (root / relative_name).resolve()
    if not path.is_relative_to(root.resolve()):
        raise RuntimeError(f"Unsafe backup path: {relative_name}")
    return path


def ensure_web_services_stopped(ports: tuple[int, ...] = (8000, 5173)) -> None:
    active_ports = []
    for port in ports:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as connection:
            connection.settimeout(0.25)
            if connection.connect_ex(("127.0.0.1", port)) == 0:
                active_ports.append(port)
    if active_ports:
        ports_label = ", ".join(str(port) for port in active_ports)
        raise RuntimeError(
            f"Listen Book services are still running on ports {ports_label}; "
            "stop them before backup or restore"
        )
