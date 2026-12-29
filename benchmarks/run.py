"""Pinned SQuAD v1.1 paragraph retrieval benchmark. Run from the repository root."""

import gzip
import hashlib
import itertools
import json
import platform
import random
import time
import urllib.request
from importlib.metadata import version
from pathlib import Path

from models import MODELS
from qelvo.engine import Config, Index
from qelvo.metrics import Example, aggregate, score

source = Path(".data/squad.json")
if not source.exists():
    urllib.request.urlretrieve(
        "https://rajpurkar.github.io/SQuAD-explorer/dataset/dev-v1.1.json", source
    )
rng = random.Random(42)
corpus = [
    p
    for article in json.loads(source.read_bytes())["data"]
    for p in article["paragraphs"]
]
paras = rng.sample(corpus, 500)
sections = [
    dict(document=str(i), name=str(i), page=1, text=p["context"])
    for i, p in enumerate(paras)
]
examples = [
    Example(
        question=p["qas"][0]["question"],
        expected=p["qas"][0]["answers"][0]["text"],
        relevant=[str(i)],
    )
    for i, p in enumerate(paras)
]
reports = Path("benchmarks/reports")
reports.mkdir(exist_ok=True)
summary = dict(
    dataset="SQuAD v1.1 dev",
    sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
    seed=42,
    models=MODELS,
    platform=platform.platform(),
    cpu=platform.processor(),
    python=platform.python_version(),
    onnxruntime=version("onnxruntime"),
    dev=100,
    test=400,
    trials=[],
    failures=[],
)
start = time.perf_counter()


def test(idx: Index, cfg: Config, questions: list[Example], label: str) -> dict:
    rows = []
    for ex in questions:
        r = idx.query(ex.question, cfg)
        rows.append(
            dict(
                doc=ex.relevant[0],
                scores=score(r, ex, cfg.k),
                hits=[s["document"] for s in r["sources"]],
            )
        )
    with gzip.open(reports / (label + ".json.gz"), "wt") as f:
        json.dump(rows, f)
    return dict(config=cfg.model_dump(), metrics=aggregate(rows), file=label)


for model, (chunk, size, overlap) in itertools.product(
    ["MiniLM", "BGE"],
    [
        ("fixed", 80, 0),
        ("fixed", 80, 16),
        ("fixed", 160, 16),
        ("sentence", 160, 16),
        ("recursive", 120, 12),
    ],
):
    base = dict(model=model, chunk=chunk, size=size, overlap=overlap)
    t = time.perf_counter()
    idx = Index.build(sections, Config(**base))
    indexing = time.perf_counter() - t
    for retrieval, rerank in itertools.product(
        ["BM25", "dense", "hybrid", "RRF", "MMR"], [False, True]
    ):
        cfg = Config(**base, retrieval=retrieval, rerank=rerank)
        try:
            trial = test(idx, cfg, examples[:100], str(len(summary["trials"])))
            trial["index_seconds"] = indexing
            summary["trials"].append(trial)
        except Exception as e:
            summary["failures"].append([cfg.model_dump(), str(e)])
    print(base, len(summary["trials"]), time.perf_counter() - start, flush=True)
    (reports / "summary.json").write_text(json.dumps(summary, indent=2))
winner = max(summary["trials"], key=lambda t: t["metrics"]["mrr"])
cfg = Config(**winner["config"])
index = Index.build(sections, cfg)
summary["held_out"] = test(index, cfg, examples[100:], "test")
summary["agentic"] = test(
    index, cfg.model_copy(update={"mode": "agentic"}), examples[100:], "agentic"
)
summary["seconds"] = time.perf_counter() - start
(reports / "summary.json").write_text(json.dumps(summary, indent=2))
print(summary["held_out"])
