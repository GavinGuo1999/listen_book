from __future__ import annotations

import json
from pathlib import Path

FEEDBACK_PATH = (
    Path(__file__).resolve().parents[1] / "samples" / "tts_feedback" / "issues.json"
)
REQUIRED_FIELDS = {
    "id",
    "status",
    "category",
    "text",
    "actual",
    "expected",
    "language",
    "voice",
    "speed",
    "regression_refs",
}
VALID_STATUSES = {"open", "resolved", "wont_fix"}


def validate_feedback(path: Path = FEEDBACK_PATH) -> list[dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if payload.get("schema_version") != 1:
        raise ValueError("Unsupported TTS feedback schema version")
    issues = payload.get("issues")
    if not isinstance(issues, list):
        raise ValueError("TTS feedback issues must be a list")

    seen_ids: set[str] = set()
    for issue in issues:
        missing = REQUIRED_FIELDS - set(issue)
        if missing:
            raise ValueError(f"TTS feedback issue is missing: {sorted(missing)}")
        issue_id = issue["id"]
        if not isinstance(issue_id, str) or not issue_id:
            raise ValueError("TTS feedback issue id must be a non-empty string")
        if issue_id in seen_ids:
            raise ValueError(f"Duplicate TTS feedback issue id: {issue_id}")
        seen_ids.add(issue_id)
        if issue["status"] not in VALID_STATUSES:
            raise ValueError(f"Invalid TTS feedback status: {issue['status']}")
        if not 80 <= int(issue["speed"]) <= 120:
            raise ValueError(f"Invalid TTS feedback speed: {issue['speed']}")
        if not isinstance(issue["regression_refs"], list):
            raise ValueError("TTS feedback regression_refs must be a list")
    return issues


def main() -> None:
    issues = validate_feedback()
    open_count = sum(issue["status"] == "open" for issue in issues)
    print(f"TTS feedback valid: {len(issues)} total, {open_count} open")


if __name__ == "__main__":
    main()
