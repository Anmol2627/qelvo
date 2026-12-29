import itertools
import platform
import random
import time
from typing import Literal

import numpy as np
from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy.orm import Session

from models import MODELS

from .auth import Name, project, session
from .db import Entry, Project
from .metrics import Example, aggregate, score
from .service import Config, build, corpus, load_index, resource, save

router = APIRouter(prefix="/api/projects/{pid}")


class Dataset(Name):
    examples: list[Example] = Field(min_length=1, max_length=100)


@router.post("/datasets")
def dataset(
    body: Dataset, p: Project = Depends(project), db: Session = Depends(session)
) -> str:
    ids = sorted({eid for ex in body.examples for eid in ex.relevant})
    for eid in ids:
        resource(db, p.id, eid, "document")
    item = save(
        db,
        p.id,
        "dataset",
        body.name,
        dict(examples=[x.model_dump() for x in body.examples], documents=ids),
    )
    db.commit()
    return item.id


class Run(Name):
    dataset: str
    configs: list[Config] = Field(min_length=1, max_length=24)
    method: Literal["manual", "random", "autopilot"] = "manual"
    objective: Literal["mrr", "ndcg", "recall", "precision", "answer_f1"] = "mrr"
    trials: int = Field(6, ge=1, le=24)
    seconds: int = Field(180, ge=5, le=1800)
    target: float = Field(1, ge=0, le=1)
    max_ms: float = Field(3000, gt=0, le=60000)
    seed: int = 42


@router.post("/runs")
def start(
    body: Run, p: Project = Depends(project), db: Session = Depends(session)
) -> str:
    data = resource(db, p.id, body.dataset, "dataset")
    ids = corpus(db, p.id)
    if set(data.data["documents"]) - set(ids):
        raise HTTPException(422, "Dataset references an old document version")
    if any(c.provider != "Extractive" for c in body.configs):
        raise HTTPException(422, "Lab runs require local extractive generation")
    dev = [e for e in data.data["examples"] if e["split"] != "test"]
    if not dev or not all(
        e["expected"].strip() if body.objective == "answer_f1" else e["relevant"]
        for e in dev
    ):
        raise HTTPException(
            422, "Provide development labels for the selected objective"
        )
    if body.method == "manual":
        body.trials = len(body.configs)
    if body.trials * len(dev) > 600:
        raise HTTPException(422, "Limit trials × development questions to 600")
    stats = [resource(db, p.id, i, "document").data["profile"] for i in ids]
    total = sum(d["tokens"] for d in stats)
    metadata = dict(
        documents=ids,
        dataset=data.data["examples"],
        settings=body.model_dump(),
        trials=[],
        events=[f"Profiled {len(ids)} documents and {total} tokens"],
        tokens=total,
        environment=platform.python_version(),
        models=MODELS,
        metric_version=1,
        elapsed=0.0,
    )
    item = save(db, p.id, "run", body.name, metadata, queue=True)
    db.commit()
    return item.id


def plan(data: dict) -> tuple[Config, str]:
    settings = data["settings"]
    past = data["trials"]
    if settings["method"] == "manual" or not past:
        return Config(
            **settings["configs"][len(past)]
        ), "User configuration" if past else "Baseline"
    base = settings["configs"][0]
    sizes = [48, 96, 160] if data["tokens"] < 20000 else [120, 180, 240]
    grid: list[dict] = [
        dict(
            base,
            size=size,
            overlap=overlap,
            k=k,
            retrieval=method,
            model=model,
            rerank=rerank,
        )
        for size, overlap, k, method, model, rerank in itertools.product(
            sizes,
            [0, 16],
            [1, 3, 5],
            ["dense", "BM25", "hybrid", "RRF", "MMR"],
            ["MiniLM", "BGE"],
            [False, True],
        )
        if k <= base["candidates"]
    ]
    grid = [c for c in grid if all(t["config"] != c for t in past)]
    rng = random.Random(settings["seed"] + len(past))
    rng.shuffle(grid)
    if settings["method"] == "random":
        return Config(**grid[0]), "Seeded random search"
    if len(past) < 3:
        misses = sum(row["scores"].get("hit") == 0 for row in past[-1]["rows"])
        choice = min(
            grid,
            key=lambda c: (
                c["model"] == past[-1]["config"]["model"],
                c["retrieval"] == past[-1]["config"]["retrieval"],
                -c["k"] if misses else c["k"],
            ),
        )
        return Config(
            **choice
        ), f"{misses} missed sources. Compare a different encoder and ranking method."
    from sklearn.ensemble import ExtraTreesRegressor
    from sklearn.feature_extraction import DictVectorizer

    features = DictVectorizer(sparse=False).fit_transform(
        [t["config"] for t in past] + grid
    )
    model = ExtraTreesRegressor(n_estimators=32, random_state=settings["seed"]).fit(
        features[: len(past)],
        [
            t["metrics"][settings["objective"]]
            if t["metrics"]["p95"] <= settings["max_ms"]
            else 0
            for t in past
        ],
    )
    predictions = np.array(
        [tree.predict(features[len(past) :]) for tree in model.estimators_]
    )
    pick = int((predictions.mean(0) + predictions.std(0)).argmax())
    return (
        Config(**grid[pick]),
        "Extra Trees search on measured trials, maximizing predicted quality plus one standard deviation within latency constraint",
    )


def evaluate(db: Session, item: Entry, cfg: Config, test: bool = False) -> dict:
    data = item.data
    idx = build(db, item.project, data["documents"], cfg)
    index = load_index(idx)
    rows = []
    for sample in data["dataset"]:
        if (sample["split"] == "test") != test:
            continue
        ex = Example(**sample)
        result = index.query(ex.question, cfg)
        rows.append(
            dict(
                question=ex.question,
                answer=result["answer"],
                sources=[s["document"] for s in result["sources"]],
                scores=score(result, ex, cfg.k),
            )
        )
    return dict(
        config=cfg.model_dump(),
        index=idx.id,
        index_ms=idx.data["index_ms"],
        rows=rows,
        metrics=aggregate(rows),
    )


def step(db: Session, item: Entry) -> bool:
    start = time.monotonic()
    data = item.data.copy()
    settings = data["settings"]
    objective = settings["objective"]
    trials = data["trials"]
    config, reason = plan(data)
    trial = evaluate(db, item, config)
    trials = [*trials, trial]
    eligible = [
        i for i, t in enumerate(trials) if t["metrics"]["p95"] <= settings["max_ms"]
    ]
    best = max(
        eligible,
        key=lambda i: (trials[i]["metrics"][objective], -trials[i]["metrics"]["p95"]),
        default=None,
    )
    events = [
        *data["events"],
        f"Trial {len(trials)} · {reason} · {objective} {trial['metrics'][objective]:.3f}",
    ]
    data.update(
        trials=trials,
        best=best,
        events=events,
        elapsed=data["elapsed"] + time.monotonic() - start,
    )
    stop = ""
    if data["elapsed"] >= settings["seconds"]:
        stop = "Runtime budget reached"
    elif len(trials) >= settings["trials"]:
        stop = "Trial limit reached"
    elif settings["method"] == "autopilot" and best is not None and len(trials) >= 2:
        if trials[best]["metrics"][objective] >= settings["target"]:
            stop = "Target reached"
        elif len(trials) - 1 - best >= 5:
            stop = "No improvement in five trials"
    if stop:
        data["stop"] = stop
        if (
            best is not None
            and any(e["split"] == "test" for e in data["dataset"])
            and data["elapsed"] < settings["seconds"]
        ):
            data["held_out"] = evaluate(
                db, item, Config(**trials[best]["config"]), True
            )
    item.data = data
    return bool(stop)
