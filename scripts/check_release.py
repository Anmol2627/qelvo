"""Check names and actual configured secret values in the Git index without printing them."""

import subprocess
from pathlib import Path

from dotenv import dotenv_values

paths = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")
private = [
    v
    for k, v in dotenv_values(".env").items()
    if v and len(v) > 12 and any(t in k for t in ["KEY", "DATABASE", "PASSWORD"])
]
for path in filter(None, paths):
    if (
        Path(path).name.startswith(".env")
        and path != ".env.example"
        or path.startswith((".data/", ".venv/", "node_modules/"))
    ):
        raise SystemExit("Private file in Git index")
    if any(v.encode() in Path(path).read_bytes() for v in private):
        raise SystemExit("Private credential detected in " + path)
print("No configured private value found in tracked files")
