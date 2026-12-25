"""Create a migration from the difference between the models and an up-to-date scratch database."""

import sys
import tempfile
from pathlib import Path

from alembic import command
from engimcp_core.storage import Database
from engimcp_core.storage.database import MIGRATIONS, alembic_config

if len(sys.argv) != 2:
    sys.exit('usage: new_migration.py "what changed"')
with tempfile.TemporaryDirectory() as folder:
    database = Database(f"sqlite:///{Path(folder) / 'scratch.db'}")
    database.migrate()
    number = len(list((MIGRATIONS / "versions").glob("[0-9]*.py"))) + 1
    command.revision(alembic_config(database.engine), message=sys.argv[1], autogenerate=True,
                     rev_id=f"{number:04d}")
    database.close()
