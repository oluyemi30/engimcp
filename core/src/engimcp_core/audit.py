from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from .storage import AuditLog


def record_audit(session: Session, action: str, actor: str, subject: str,
                 detail: dict[str, Any] | None = None) -> None:
    session.add(AuditLog(action=action, actor=actor, subject=subject, detail=detail or {}))
