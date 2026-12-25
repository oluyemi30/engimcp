"""Up from the first release's schema with data in it, and down again."""

from __future__ import annotations

from pathlib import Path

from alembic import command
from engimcp_core.storage import Database, Workspace
from engimcp_core.storage.database import alembic_config
from sqlalchemy import inspect, text


def test_up_and_down(tmp_path: Path) -> None:
    database = Database(f"sqlite:///{tmp_path / 'x.db'}")
    config = alembic_config(database.engine)
    command.upgrade(config, "0001")
    with database.session() as session:
        session.add(Workspace(name="Kept"))
    database.migrate()
    assert {"mcp_connections", "workflow_runs"} <= set(inspect(database.engine).get_table_names())
    command.check(config)  # the models and the migrations agree
    command.downgrade(config, "0001")
    assert "mcp_connections" not in inspect(database.engine).get_table_names()
    with database.engine.connect() as connection:
        assert connection.execute(text("select name from workspaces")).scalar() == "Kept"
    database.close()
