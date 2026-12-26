"""Write the tool list that the tests of Studio's Ask box use."""

import json
import tempfile
from pathlib import Path

from engimcp_core.config import Home
from engimcp_core.platform import Platform

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        platform = Platform(Home(Path(folder)))
        tools = json.loads(json.dumps(platform.ready_tools(), default=str))
        platform.close()
    rows = [{k: t[k] for k in ("name", "title", "description", "input_schema")} for t in tools]
    file = Path(__file__).parents[1] / "apps/studio/src/lib/tools.fixture.json"
    file.write_text(json.dumps(rows, ensure_ascii=False) + "\n", "utf-8")
