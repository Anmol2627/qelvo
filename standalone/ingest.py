import json
from pathlib import Path

from qelvo.parse import extract


def ingest() -> None:
    sections = []
    for name in json.loads(Path("sources.json").read_text()):
        if Path(name).name != name:
            raise ValueError("Invalid source name")
        parts = extract(name, (Path("documents") / name).read_bytes())
        parts[0].pop("metadata", None)
        sections.extend(parts)
    Path("sections.json").write_text(json.dumps(sections))


if __name__ == "__main__":
    ingest()
