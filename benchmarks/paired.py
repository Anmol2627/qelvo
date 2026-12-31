"""Fresh SQuAD retrieval comparison. Run from the repo root with python -m benchmarks.paired."""

import hashlib
import json
import os
import platform
import random
import time
import urllib.request
from functools import lru_cache
from importlib.metadata import version
from pathlib import Path

from qelvo.engine import Config, Index, tokenizer
from qelvo.metrics import Example, aggregate, score

SHA = "95aa6a52d5d6a735563366753ca50492a658031da74f301ac5238b03966972c9"
SOURCE = "https://rajpurkar.github.io/SQuAD-explorer/dataset/dev-v1.1.json"
OUT = Path("benchmarks/paired")
SEED = 2026
PASSES = 3


def split_data():
    path = Path(".data/squad.json")
    if not path.exists():
        path.parent.mkdir(exist_ok=True)
        urllib.request.urlretrieve(SOURCE, path)
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError("Unexpected SQuAD dev-v1.1 file. Check the input hash.")
    articles = json.loads(raw)["data"]
    original = [p for a in articles for p in a["paragraphs"]]
    prior = random.Random(42).sample(original, 500)
    contexts = {p["context"] for p in prior}
    questions = {p["qas"][0]["question"].strip().casefold() for p in prior}
    rng = random.Random(SEED)
    ids = list(range(len(articles)))
    rng.shuffle(ids)

    def sample(group, size):
        pool = [(i, p) for i in group for p in articles[i]["paragraphs"]]
        rng.shuffle(pool)
        result = []
        for article, p in pool:
            qa = p["qas"][0]
            key = qa["question"].strip().casefold()
            if p["context"] in contexts or key in questions:
                continue
            contexts.add(p["context"])
            questions.add(key)
            result.append((article, p["context"], qa))
            if len(result) == size:
                return result
        raise ValueError("Insufficient unique examples")

    return sample(ids[:10], 100), sample(ids[10:], 400)


def measure(idx, cfg, item, doc):
    article, _, qa = item
    start = time.perf_counter_ns()
    result = idx.query(qa["question"], cfg)
    ms = (time.perf_counter_ns() - start) / 1e6
    ex = Example(
        question=qa["question"], expected=qa["answers"][0]["text"], relevant=[str(doc)]
    )
    scores = score(result, ex, cfg.k)
    sources = result["sources"][: cfg.k]
    ranks = [int(s["document"]) for s in sources]
    # Each section is one unmodified paragraph. Use character offsets, not a text match in a distractor.
    span = any(
        s["document"] == str(doc)
        and s["start"] <= a["answer_start"]
        and s["end"] >= a["answer_start"] + len(a["text"])
        for s in sources
        for a in qa["answers"]
    )
    scores.update(ms=ms, span=int(span), top1=int(ranks[:1] == [doc]))
    return dict(id=qa["id"], article=article, doc=doc, hits=ranks, scores=scores)


def tune(train, index, tokens):
    # Import only after pinning the lab's unused database to an isolated in-memory URL.
    from qelvo.lab import Run, plan

    settings = Run(
        name="Paired",
        dataset="SQuAD",
        configs=[Config()],
        method="autopilot",
        trials=6,
        seconds=1800,
    ).model_dump()
    trials = []
    data = dict(tokens=tokens, structured=False, settings=settings, trials=trials)
    best = None
    begin = time.perf_counter()
    for i in range(settings["trials"]):
        cfg, reason = plan(data)
        idx = index(cfg)
        idx.query(train[0][2]["question"], cfg)
        rows = [measure(idx, cfg, x, j) for j, x in enumerate(train)]
        metrics = aggregate(rows)
        trials.append(
            dict(config=cfg.model_dump(), metrics=metrics, rows=rows, reason=reason)
        )
        if metrics["p95"] <= settings["max_ms"] and (
            best is None
            or (metrics["mrr"], -metrics["p95"])
            > (trials[best]["metrics"]["mrr"], -trials[best]["metrics"]["p95"])
        ):
            best = i
        print(
            "Dev",
            i + 1,
            cfg.model,
            cfg.retrieval,
            cfg.k,
            round(metrics["mrr"], 4),
            flush=True,
        )
        if time.perf_counter() - begin >= settings["seconds"] or (
            best is not None
            and i >= 1
            and (trials[best]["metrics"]["mrr"] >= settings["target"] or i - best >= 5)
        ):
            break
    if best is None:
        raise ValueError("No eligible trial")
    return dict(settings=settings, chosen=best, trials=trials)


def main():
    os.environ.update(
        PYTHON_DOTENV_DISABLED="1",
        DATABASE_URL="sqlite:///:memory:",
        HOSTED="false",
        SUPABASE_URL="",
        SUPABASE_PUBLISHABLE_KEY="",
        QELVO_KEYS="",
    )
    from models import MODELS

    started = time.perf_counter()
    dev, test = split_data()
    sections = [
        dict(document=str(i), name=str(i), page=1, text=text)
        for i, (_, text, _) in enumerate(dev + test)
    ]
    tokens = sum(
        len(tokenizer("MiniLM").encode(s["text"], add_special_tokens=False).ids)
        for s in sections
    )
    builds = []

    @lru_cache(maxsize=None)
    def build(model, chunk, size, overlap):
        start = time.perf_counter()
        idx = Index.build(
            sections, Config(model=model, chunk=chunk, size=size, overlap=overlap)
        )
        build_s = time.perf_counter() - start
        builds.append(
            dict(
                model=model,
                chunk=chunk,
                size=size,
                overlap=overlap,
                chunks=len(idx.chunks),
                seconds=build_s,
            )
        )
        print(builds[-1], flush=True)
        return idx

    def index(cfg):
        return build(cfg.model, cfg.chunk, cfg.size, cfg.overlap)

    OUT.mkdir(exist_ok=True)
    tune_report = tune(dev, index, tokens)
    winner = Config(**tune_report["trials"][tune_report["chosen"]]["config"])
    baseline = Config()
    previous = Config(
        chunk="fixed", size=80, overlap=16, retrieval="dense", rerank=True
    )
    configs = {
        "default": baseline,
        "dense": Config(retrieval="dense"),
        "bm25": Config(retrieval="BM25"),
        "previous": previous,
        "agentic": previous.model_copy(update={"mode": "agentic"}),
        "lab_at_3": winner.model_copy(update={"k": 3}),
    }
    if winner.k != 3:
        configs["lab_native"] = winner
    # Freeze choices before the first test query.
    selection = dict(
        dataset=SOURCE,
        sha256=SHA,
        seed=SEED,
        passes=PASSES,
        models=MODELS,
        platform=platform.platform(),
        processor=platform.processor(),
        python=platform.python_version(),
        packages={
            p: version(p)
            for p in ("onnxruntime", "numpy", "scikit-learn", "tokenizers")
        },
        threads={
            k: os.getenv(k)
            for k in (
                "OPENBLAS_NUM_THREADS",
                "OMP_NUM_THREADS",
                "MKL_NUM_THREADS",
                "PYTHONHASHSEED",
            )
        },
        dev=100,
        test=400,
        tokens=tokens,
        configs={k: v.model_dump() for k, v in configs.items()},
        **tune_report,
    )
    (OUT / "selection.json").write_text(json.dumps(selection, indent=1) + "\n")
    for cfg in configs.values():
        idx = index(cfg)
        for item in dev[:5]:
            idx.query(item[2]["question"], cfg)
    rng = random.Random(SEED)
    results = {name: {} for name in configs}
    for repeat in range(PASSES):
        order = list(range(len(test)))
        rng.shuffle(order)
        for j in order:
            names = list(configs)
            rng.shuffle(names)
            for name in names:
                cfg = configs[name]
                row = measure(index(cfg), cfg, test[j], len(dev) + j)
                scores = row["scores"]
                ms = scores.pop("ms")
                if not repeat:
                    results[name][j] = dict(**row, times=[])
                elif row != {k: v for k, v in results[name][j].items() if k != "times"}:
                    raise RuntimeError("Ranks or quality changed across timing passes")
                results[name][j]["times"].append(ms)
        print("Completed test pass", repeat + 1, flush=True)
    for name, rows in results.items():
        lines = [json.dumps(rows[i], separators=(",", ":")) for i in sorted(rows)]
        (OUT / (name + ".jsonl")).write_text("\n".join(lines) + "\n")
    (OUT / "runtime.json").write_text(
        json.dumps(
            dict(indexes=builds, seconds=time.perf_counter() - started), indent=2
        )
        + "\n"
    )
    from benchmarks.analyze import analyze

    analyze(OUT)


if __name__ == "__main__":
    main()
