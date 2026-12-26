import importlib.util
import json
from pathlib import Path

import pytest
from engimcp_core.platform import Platform

SCRIPT = Path(__file__).parents[2] / "scripts/accuracy.py"


async def test_the_accuracy_page_is_true_and_up_to_date() -> None:
    spec = importlib.util.spec_from_file_location("accuracy", SCRIPT)
    assert spec and spec.loader
    accuracy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(accuracy)
    now = await accuracy.measure()
    assert [r["title"] for r in now if not r["agrees"]] == []
    shown = json.loads(accuracy.FILE.read_text("utf-8"))
    assert [r["title"] for r in shown] == [r["title"] for r in now]
    for old, new in zip(shown, now, strict=True):
        assert old["engimcp"] == pytest.approx(new["engimcp"], rel=1e-6, abs=1e-12), old["title"]
        assert {**old, "engimcp": 0} == {**new, "engimcp": 0}


def test_the_ask_box_is_tested_against_the_real_tools(platform: Platform) -> None:
    """Refresh the file with scripts/tools_fixture.py."""
    file = SCRIPT.parents[1] / "apps/studio/src/lib/tools.fixture.json"
    shown = json.loads(file.read_text("utf-8"))
    real = json.loads(json.dumps(platform.ready_tools(), default=str))
    assert shown == [{k: t[k] for k in ("name", "title", "description", "input_schema")}
                     for t in real]
