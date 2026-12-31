import csv
import io
import itertools
import json
import platform
import random
import time
from collections import Counter
from copy import deepcopy
from typing import Literal

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from models import MODELS

from .auth import Name, project, session
from .db import Entry, Project
from .engine import IndexTooLarge, terms
from .evaluation_draft import DraftRequest, prepare
from .insights import keywords, overview, probes
from .metrics import Example, aggregate, normalized, score
from .service import (
    Config,
    build,
    corpus,
    entries,
    load_index,
    resource,
    save,
    selected_documents,
)

router = APIRouter(prefix="/api/projects/{pid}")


class Dataset(Name):
    examples: list[Example] = Field(min_length=1, max_length=100)


@router.post("/datasets/draft")
def draft_examples(
    body: DraftRequest, p: Project = Depends(project), db: Session = Depends(session)
) -> dict:
    doc = resource(db, p.id, body.document, "document")
    if doc.state != "ready":
        raise HTTPException(409, "Wait for document processing to finish")
    return prepare(db, doc, body)


@router.post("/datasets/preview")
def import_examples(
    file: UploadFile, p: Project = Depends(project), db: Session = Depends(session)
) -> list[Example]:
    data = file.file.read(512001)
    if len(data) > 512000:
        raise HTTPException(413, "Dataset imports are limited to 500 KiB")
    try:
        raw = data.decode("utf-8-sig")
        if (file.filename or "").lower().endswith(".csv"):
            rows: list[dict] = []
            for record in csv.DictReader(io.StringIO(raw), strict=True):
                if len(rows) >= 100 or None in record or None in record.values():
                    raise ValueError
                row: dict = {k: v for k, v in record.items() if v.strip()}
                row["relevant"] = [
                    i.strip() for i in row.get("relevant", "").split("|") if i.strip()
                ]
                rows.append(row)
        else:
            rows = json.loads(raw)
        draft = Dataset.model_validate(dict(name="Preview", examples=rows))
    except (ValueError, RecursionError, csv.Error, ValidationError):
        raise HTTPException(
            422, "Use 1–100 rows with a question, valid split and optional labels"
        ) from None
    for ex in draft.examples:
        for eid in ex.relevant:
            resource(db, p.id, eid, "document")
    return draft.examples


@router.post("/datasets")
def dataset(
    body: Dataset, p: Project = Depends(project), db: Session = Depends(session)
) -> str:
    ids = sorted({eid for ex in body.examples for eid in ex.relevant})
    docs = {eid: resource(db, p.id, eid, "document") for eid in ids}
    if any(d.state != "ready" for d in docs.values()):
        raise HTTPException(409, "Wait for labeled documents to finish processing")
    for n, ex in enumerate(body.examples, 1):
        if normalized(ex.evidence):
            if len(ex.relevant) != 1 or not any(
                normalized(ex.evidence) in normalized(s["text"])
                for s in docs[ex.relevant[0]].data["sections"]
            ):
                raise HTTPException(
                    422,
                    f"Question {n} needs an exact passage from one selected document",
                )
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
    baseline: str | None = None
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
    if body.baseline:
        baseline = resource(db, p.id, body.baseline, "pipeline")
        if baseline.state != "ready":
            raise HTTPException(409, "Wait for the baseline to finish indexing")
        ids = baseline.data["documents"]
    else:
        ids = corpus(db, p.id)
    if set(data.data["documents"]) - set(ids):
        raise HTTPException(
            422, "Use a baseline that includes all labeled document versions"
        )
    names = {resource(db, p.id, eid, "document").name for eid in ids}
    if any(c.source and c.source not in names for c in body.configs):
        raise HTTPException(
            422, "A source filter refers to a document missing from the baseline"
        )
    if any(c.provider != "Extractive" for c in body.configs):
        raise HTTPException(422, "Lab runs require local extractive generation")
    dev = [e for e in data.data["examples"] if e["split"] != "test"]
    if not dev or not all(
        terms(e["expected"]) if body.objective == "answer_f1" else e["relevant"]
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
        sources=[
            dict(
                id=eid,
                name=(doc := resource(db, p.id, eid, "document")).name,
                version=doc.data["version"],
                sha256=doc.fingerprint,
            )
            for eid in ids
        ],
        structured=any(d.get("headings") or d.get("tables") for d in stats),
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


class Study(BaseModel):
    documents: list[str] = Field(min_length=1, max_length=20)
    objective: Literal["mrr", "recall"] = "mrr"


@router.post("/recommend/{eid}")
def recommend(
    eid: str, p: Project = Depends(project), db: Session = Depends(session)
) -> str:
    return recommend_collection(Study(documents=[eid]), p, db)


@router.post("/recommend")
def recommend_collection(
    body: Study, p: Project = Depends(project), db: Session = Depends(session)
) -> str:
    """Pin one version of each source and test all searches against the whole set."""
    ids = sorted(body.documents)
    docs = selected_documents(ids, Config(), p, db)
    for job in entries(db, p.id, "run"):
        if (
            job.state in ("running", "queued")
            and job.data.get("recommendation")
            and job.data["documents"] == ids
            and job.data["settings"]["method"] == "autopilot"
            and job.data["settings"]["objective"] == body.objective
        ):
            return job.id
    profiles = [doc.data["profile"] for doc in docs]
    tokens = sum(stats["tokens"] for stats in profiles)
    structured = any(stats.get("headings") or stats.get("tables") for stats in profiles)
    if tokens > 240 * 1500 or sum(len(doc.data["sections"]) for doc in docs) > 1500:
        raise HTTPException(
            422, "This selection exceeds the 1,500 chunk limit. Choose fewer files."
        )
    groups = []
    for doc in docs:
        group = probes(
            doc.id, doc.data.get("overview") or overview(doc.data["sections"])
        )
        if not group:
            raise HTTPException(
                422,
                f"Not enough searchable text in {doc.name}. Deselect it or use labeled questions in Lab.",
            )
        groups.append(group)
    # Round-robin prevents a long document from exhausting the trial budget.
    examples = [ex for row in itertools.zip_longest(*groups) for ex in row if ex][:24]
    counts = Counter(normalized(ex["question"]) for ex in examples)
    for ex in examples:
        if counts[normalized(ex["question"])] > 1:
            # Repeated headings like "Overview" do not identify a target passage.
            ex["question"] = (
                " ".join(list(dict.fromkeys(keywords(ex["evidence"])))[:4])
                or ex["evidence"]
            )
    first = Config.model_validate(
        dict(
            chunk="structure" if structured else "recursive",
            size=240 if tokens > 180000 else 192 if tokens > 20000 else 112,
            overlap=0 if tokens > 180000 else 12,
        )
    )
    name = (
        "Document study / " + docs[0].name[:58]
        if len(ids) == 1
        else f"Collection study / {len(ids)} files"
    )
    settings = Run.model_validate(
        dict(
            name=name,
            objective=body.objective,
            dataset="generated",
            method="autopilot",
            configs=[first.model_dump()],
            trials=4,
            seconds=180,
        )
    )
    data = dict(
        recommendation=ids[0] if len(ids) == 1 else "collection",
        documents=ids,
        sources=[
            dict(
                id=doc.id,
                name=doc.name,
                version=doc.data["version"],
                sha256=doc.fingerprint,
            )
            for doc in docs
        ],
        structured=structured,
        dataset=examples,
        probes=len(examples),
        settings=settings.model_dump(),
        trials=[],
        events=[
            f"Generated {len(examples)} local passage probes. Results are provisional.",
            f"Started with {first.chunk} splitting for {tokens} tokens across {len(ids)} source(s).",
        ],
        tokens=tokens,
        environment=platform.python_version(),
        models=MODELS,
        metric_version=1,
        elapsed=0.0,
    )
    item = save(db, p.id, "run", name, data, queue=True)
    db.commit()
    return item.id


@router.post("/runs/{eid}/replay")
def replay(
    eid: str, p: Project = Depends(project), db: Session = Depends(session)
) -> str:
    """Replay the measured configurations in order against the original snapshot."""
    original = resource(db, p.id, eid, "run")
    if original.state != "ready" or not original.data["trials"]:
        raise HTTPException(409, "Wait for a completed experiment")
    old = original.data
    if (
        old["models"] != {k: list(v) for k, v in MODELS.items()}
        or old["metric_version"] != 1
    ):
        raise HTTPException(409, "The original model or metric revision is unavailable")
    for doc_id in old["documents"]:
        resource(db, p.id, doc_id, "document")
    configs = [Config(**row["config"]).model_dump() for row in old["trials"]]
    settings = Run.model_validate(
        {
            **old["settings"],
            "method": "manual",
            "trials": len(configs),
            "configs": configs,
        }
    )
    metadata = {
        k: deepcopy(v)
        for k, v in old.items()
        if k not in {"held_out", "best", "stop", "trials", "events", "settings"}
    }
    metadata.update(
        replay_of=eid,
        trials=[],
        settings=settings.model_dump(),
        events=["Replaying original documents, questions and trial configurations"],
        elapsed=0.0,
        environment=platform.python_version(),
    )
    item = save(db, p.id, "run", original.name[:70] + " / replay", metadata, queue=True)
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
    strategies = list(
        dict.fromkeys(
            [
                base["chunk"],
                "structure" if data.get("structured") else "sentence",
                "recursive",
                "fixed",
            ]
        )
    )
    grid: list[dict] = [
        dict(
            base,
            chunk=chunk,
            size=size,
            overlap=overlap,
            k=k,
            retrieval=method,
            model=model,
            rerank=rerank,
        )
        for chunk, size, overlap, k, method, model, rerank in itertools.product(
            strategies,
            sizes,
            [0, 16],
            [1, 3, 5],
            ["dense", "BM25", "hybrid", "RRF", "MMR"],
            ["MiniLM", "BGE"],
            [False, True],
        )
        if k <= base["candidates"] and data["tokens"] / (size - overlap) <= 1500
    ]
    grid = [c for c in grid if all(t["config"] != c for t in past)]
    rng = random.Random(settings["seed"] + len(past))
    if not grid:
        raise ValueError(
            "Search space exceeds the local index limit. Reduce the document set."
        )
    rng.shuffle(grid)
    if settings["method"] == "random":
        return Config(**grid[0]), "Seeded random search"
    if data.get("recommendation") and len(past) < 3:
        missed = sum(row["scores"].get("hit") == 0 for row in past[-1]["rows"])
        if len(past) == 1:
            return Config(
                **dict(base, model="BGE", retrieval="dense")
            ), "Compare BGE dense search with the MiniLM hybrid baseline."
        choice: dict = dict(
            base,
            retrieval="RRF" if missed else "hybrid",
            k=5 if missed else 2,
            size=sizes[-1] if missed else sizes[1],
            chunk="recursive" if base["chunk"] == "structure" else "sentence",
        )
        if data["tokens"] > 1500 * (choice["size"] - choice["overlap"]):
            choice.update(size=base["size"], overlap=base["overlap"])
        return Config(**choice), (
            f"{missed} misses. Test broader context with rank fusion."
            if missed
            else "All target passages found. Test a smaller context budget with two results."
        )
    if len(past) < 3:
        misses = sum(row["scores"].get("hit") == 0 for row in past[-1]["rows"])
        choice = min(
            grid,
            key=lambda c: (
                c["chunk"] != ("structure" if data.get("structured") else "recursive"),
                c["model"] == past[-1]["config"]["model"],
                c["retrieval"] == past[-1]["config"]["retrieval"],
                -c["k"] if misses else c["k"],
            ),
        )
        return (
            Config(**choice),
            f"{misses} missed sources. Try {choice['chunk']} chunks, {choice['model']} and {choice['retrieval']}.",
        )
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
                context_indices=[s["index"] for s in result["sources"]],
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


@router.get("/runs/{eid}/ragas/{number}")
def ragas_rows(
    eid: str, number: int, p: Project = Depends(project), db: Session = Depends(session)
) -> list[dict]:
    """Reconstruct the actual contexts, including parent text, from the trial snapshot."""
    run = resource(db, p.id, eid, "run").data
    if not 1 <= number <= len(run["trials"]):
        raise HTTPException(404, "Trial not found")
    trial = run["trials"][number - 1]
    if any("context_indices" not in row for row in trial["rows"]):
        raise HTTPException(
            409, "Replay this older experiment to capture retrieved contexts."
        )
    chunks = resource(db, p.id, trial["index"], "index").data["chunks"]
    examples = [e for e in run["dataset"] if e["split"] != "test"]
    samples = []
    for ex, row in zip(examples, trial["rows"], strict=True):
        contexts = [
            chunks[i].get("parent", chunks[i]["text"]) for i in row["context_indices"]
        ]
        samples.append(
            dict(
                user_input=row["question"],
                response=row["answer"],
                retrieved_contexts=contexts,
                reference=ex["expected"] or None,
                reference_contexts=[ex["evidence"]] if ex.get("evidence") else None,
            )
        )
    return samples


def step(db: Session, item: Entry) -> bool:
    start = time.monotonic()
    data = item.data.copy()
    settings = data["settings"]
    objective = settings["objective"]
    trials = data["trials"]
    config, reason = plan(data)
    try:
        trial = evaluate(db, item, config)
    except IndexTooLarge:
        if not data.get("recommendation") or settings["method"] != "autopilot":
            raise
        # Section boundaries can push the actual count over the token estimate.
        config = config.model_copy(update=dict(chunk="fixed", size=240, overlap=0))
        reason = "The proposed index exceeded 1,500 chunks. Retried with 240-token windows and no overlap."
        trial = evaluate(db, item, config)
    if data.get("recommendation"):
        checks = {eid: dict(tested=0, found=0) for eid in data["documents"]}
        for ex, row in zip(data["dataset"], trial["rows"], strict=True):
            check = checks[ex["relevant"][0]]
            check["tested"] += 1
            check["found"] += int(row["scores"]["hit"])
        trial["checks"] = checks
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
        if (
            not data.get("recommendation")
            and trials[best]["metrics"][objective] >= settings["target"]
        ):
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
