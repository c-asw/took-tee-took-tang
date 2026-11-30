#!/usr/bin/env python3
"""Export a Kiro CLI session (session.json + messages.jsonl) into one JSON activity log inside the repo.

Usage: python3 tools/export_kiro_activity_log.py <session-id> <role>
Writes kiro-activity-log/<role>-<session-id>.json and redacts token-like strings.
"""
from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

SECRET_PATTERNS = [
    re.compile(r"gh[opsur]_[A-Za-z0-9]{20,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"sk-[A-Za-z0-9]{20,}"),
    re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----"),
]


def redact(text: str) -> str:
    for pattern in SECRET_PATTERNS:
        text = pattern.sub("[REDACTED]", text)
    return text


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    session_id, role = sys.argv[1], sys.argv[2]
    roots = list((Path.home() / ".kiro" / "sessions").glob(f"*/{session_id}"))
    if not roots:
        print(f"session {session_id} not found under ~/.kiro/sessions", file=sys.stderr)
        return 1
    src = roots[0]
    session = json.loads(redact((src / "session.json").read_text(encoding="utf-8")))
    messages = []
    for line in (src / "messages.jsonl").read_text(encoding="utf-8").splitlines():
        if line.strip():
            messages.append(json.loads(redact(line)))
    out_dir = Path(__file__).resolve().parent.parent / "kiro-activity-log"
    out_dir.mkdir(exist_ok=True)
    out = out_dir / f"{role}-{session_id}.json"
    payload = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "role": role,
        "session_id": session_id,
        "session": session,
        "message_count": len(messages),
        "messages": messages,
    }
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote {out} ({len(messages)} messages)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
