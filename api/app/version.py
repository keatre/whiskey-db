"""Display immutable release metadata, or identify a local source checkout."""
from __future__ import annotations

import os
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path

_VERSION_FILE = Path(__file__).with_name("version.txt")


def _source_version() -> str:
    root = Path(__file__).resolve().parents[2]
    try:
        revision, timestamp = subprocess.check_output(
            ["git", "-c", f"safe.directory={root}", "show", "-s", "--format=%h %ct", "HEAD"],
            cwd=root,
            text=True,
            stderr=subprocess.DEVNULL,
        ).split()
    except (OSError, subprocess.CalledProcessError, ValueError):
        return "Local build"
    committed = datetime.fromtimestamp(int(timestamp), timezone.utc).date()
    return f"Source {revision} ({committed})"


def resolve_version_display() -> str:
    if _VERSION_FILE.is_file():
        return _VERSION_FILE.read_text(encoding="utf-8").strip()
    return _source_version()


def build_version(tag: str, published_at: str) -> str:
    if not tag and not published_at:
        return _source_version()
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?", tag):
        raise ValueError("Expected a release tag such as v1.6.8")
    published = datetime.fromisoformat(published_at)
    if published.tzinfo is None:
        raise ValueError("Release timestamp must include a time zone")
    return f"{tag} ({published.astimezone(timezone.utc).date()})"


if __name__ == "__main__":
    print(build_version(os.getenv("RELEASE_TAG", ""), os.getenv("RELEASE_PUBLISHED_AT", "")))
