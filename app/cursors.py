"""Opaque page cursors: base64url("<offset>.<filter hash>")."""

import base64
import binascii
import hashlib
import json
import re

_CURSOR = re.compile(r"^[A-Za-z0-9_-]{1,200}$")


class CursorError(ValueError):
    pass


def filter_key(project: str | None, status: str | None, q: str | None) -> str:
    raw = json.dumps([project, status, q], separators=(",", ":"))
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def encode_cursor(offset: int, key: str) -> str:
    return base64.urlsafe_b64encode(f"{offset}.{key}".encode()).rstrip(b"=").decode()


def decode_cursor(cursor: str, key: str) -> int:
    if not _CURSOR.match(cursor):
        raise CursorError("Malformed cursor.")
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode("ascii")
    except (binascii.Error, UnicodeDecodeError) as exc:
        raise CursorError("Malformed cursor.") from exc
    offset, sep, cursor_key = raw.partition(".")
    if not sep or not offset.isdigit():
        raise CursorError("Malformed cursor.")
    if cursor_key != key:
        raise CursorError("This cursor belongs to different filters. Start again without a cursor.")
    return int(offset)
