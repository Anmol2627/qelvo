import os
import tempfile
from pathlib import Path

folder = tempfile.TemporaryDirectory()
os.environ.update(
    DATABASE_URL="sqlite:///" + (Path(folder.name) / "test.db").as_posix(),
    SUPABASE_URL="",
    SUPABASE_PUBLISHABLE_KEY="",
    HOSTED="false",
    QELVO_KEYS="",
)


def pytest_sessionfinish():
    from qelvo.db import engine

    engine.dispose()
