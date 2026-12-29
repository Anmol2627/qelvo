import json
from pathlib import Path

from qelvo.parse import extract


def ingest() -> None:
    sections = []
    for name in json.loads(Path("sources.json").read_text()):
        if Path(name).name != name:
            raise ValueError("Invalid source name")
        sections.extend(extract(name, (Path("documents") / name).read_bytes()))
    Path("sections.json").write_text(json.dumps(sections))


if __name__ == "__main__":
    ingest()
