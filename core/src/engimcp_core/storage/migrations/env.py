import os

from alembic import context
from engimcp_core.storage.models import Base
from sqlalchemy import create_engine, text

engine = context.config.attributes.get("engine") or create_engine(os.environ["DATABASE_URL"])

with engine.connect() as connection:
    if engine.dialect.name == "sqlite":
        # Take the write lock first, so two processes starting together do not both migrate.
        connection.execute(text("BEGIN IMMEDIATE"))
    context.configure(connection=connection, target_metadata=Base.metadata, render_as_batch=True,
                      compare_type=True)
    with context.begin_transaction():
        context.run_migrations()
    connection.commit()
