"""Stores generated files under the data folder. Client-supplied names never become paths."""

from __future__ import annotations

import hashlib
import re
import uuid
from pathlib import Path
from typing import Any

from engimcp_sdk import InvalidInputError

from .audit import record_audit
from .storage import Artifact, Database

MAX_BYTES = 20 << 20
_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._ -]{0,118}$")


class ArtifactStore:
    def __init__(self, folder: Path, database: Database) -> None:
        self._folder = folder
        self._db = database

    def path(self, artifact_id: uuid.UUID) -> Path:
        return self._folder / artifact_id.hex

    def writer(self, project_id: uuid.UUID, execution_id: uuid.UUID) -> _Writer:
        return _Writer(self, project_id, execution_id)

    def save(self, project_id: uuid.UUID, execution_id: uuid.UUID, filename: str, content: bytes,
             media_type: str) -> dict[str, Any]:
        if not _NAME.match(filename):
            raise InvalidInputError("the file name has characters that are not allowed")
        if len(content) > MAX_BYTES:
            raise InvalidInputError(f"the file is larger than {MAX_BYTES >> 20} MB")
        artifact = Artifact(id=uuid.uuid4(), project_id=project_id, execution_id=execution_id,
                            filename=filename, media_type=media_type, size=len(content),
                            sha256=hashlib.sha256(content).hexdigest())
        path = self.path(artifact.id)
        path.write_bytes(content)
        try:
            with self._db.session() as session:
                session.add(artifact)
                record_audit(session, "artifact_written", "tool", filename,
                             {"artifact_id": str(artifact.id), "execution_id": str(execution_id)})
        except BaseException:
            path.unlink(missing_ok=True)
            raise
        return {"id": str(artifact.id), "filename": filename, "size": artifact.size,
                "sha256": artifact.sha256}


class _Writer:
    def __init__(self, store: ArtifactStore, project_id: uuid.UUID, execution_id: uuid.UUID,
                 ) -> None:
        self._store, self._project, self._execution = store, project_id, execution_id

    def write(self, filename: str, content: bytes, media_type: str) -> dict[str, Any]:
        return self._store.save(self._project, self._execution, filename, content, media_type)
