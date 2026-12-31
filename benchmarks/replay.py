"""Recover Ragas inputs from the public benchmark without committing passages."""

import json
from pathlib import Path

from benchmarks.paired import OUT, split_data
from qelvo.engine import Config, Index


def replay():
    dev, test = split_data()
    sections = [
        dict(document=str(i), name=str(i), page=1, text=text)
        for i, (_, text, _) in enumerate(dev + test)
    ]
    cfg = Config(
        **json.loads((OUT / "selection.json").read_text())["configs"]["lab_at_3"]
    )
    idx = Index.build(sections, cfg)
    traces = (OUT / "lab_at_3.jsonl").read_text().splitlines()
    for (_, text, qa), line in zip(test, traces, strict=True):
        record = json.loads(line)
        result = idx.query(qa["question"], cfg)
        if (
            record["id"] != qa["id"]
            or [int(x["document"]) for x in result["sources"]] != record["hits"]
        ):
            raise ValueError("Retrieval differs from the stored benchmark")
        yield dict(
            user_input=qa["question"],
            response=result["answer"],
            retrieved_contexts=[s["text"] for s in result["sources"]],
            reference=qa["answers"][0]["text"],
            reference_contexts=[text],
        )


if __name__ == "__main__":
    path = Path(".data/ragas-squad.jsonl")
    data = list(replay())
    path.write_text("".join(json.dumps(x) + "\n" for x in data), encoding="utf-8")
    print(len(data), "replayed and verified", path)
