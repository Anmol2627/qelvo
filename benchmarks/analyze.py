"""Aggregate anonymous rank traces and bootstrap paired differences by article."""

import json
from pathlib import Path

import numpy as np

OUT = Path("benchmarks/paired")
BOOTSTRAPS = 5000


def paired_intervals(rows, baseline):
    if (
        not rows
        or len(rows) != len(baseline)
        or any(
            (a["article"], a["id"], a["doc"]) != (b["article"], b["id"], b["doc"])
            for a, b in zip(rows, baseline, strict=True)
        )
    ):
        raise ValueError("Unpaired questions")
    metrics = ["mrr", "hit", "span", "top1", "ndcg"]
    _, groups = np.unique([r["article"] for r in rows], return_inverse=True)
    sizes = np.bincount(groups)
    sums = np.zeros((len(sizes), len(metrics)))
    delta = np.array(
        [
            [r["scores"][m] - b["scores"][m] for m in metrics]
            for r, b in zip(rows, baseline, strict=True)
        ]
    )
    np.add.at(sums, groups, delta)
    draw = np.random.default_rng(2026).integers(
        0, len(sizes), size=(BOOTSTRAPS, len(sizes))
    )
    samples = sums[draw].sum(axis=1) / sizes[draw].sum(axis=1)[:, None]
    low, high = np.percentile(samples, [2.5, 97.5], axis=0)
    return {
        m: dict(delta=float(delta[:, i].mean()), lo=float(low[i]), hi=float(high[i]))
        for i, m in enumerate(metrics)
    }


def summarize(rows, base, passes, k):
    times = np.asarray([r["times"] for r in rows])
    if times.shape != (len(rows), passes) or not np.all(
        np.isfinite(times) & (times > 0)
    ):
        raise ValueError("Incomplete timing data")
    if len(set(row["id"] for row in rows)) != len(rows):
        raise ValueError("Duplicate question")
    for r in rows:
        rank = r["hits"].index(r["doc"]) + 1 if r["doc"] in r["hits"] else 0
        scores = r["scores"]
        if (
            len(r["hits"]) > k
            or scores["mrr"] != (1 / rank if rank else 0)
            or scores["hit"] != int(bool(rank))
            or scores["span"] > scores["hit"]
        ):
            raise ValueError("Rank trace and score disagree")
    avg = {
        m: float(np.mean([r["scores"][m] for r in rows]))
        for m in ("mrr", "hit", "top1", "ndcg", "span", "tokens")
    }
    f1 = [r["scores"]["answer_f1"] for r in rows if "answer_f1" in r["scores"]]
    gain = [
        r["scores"]["mrr"] - b["scores"]["mrr"] for r, b in zip(rows, base, strict=True)
    ]
    return dict(
        **avg,
        k=k,
        hits=sum(int(r["scores"]["hit"]) for r in rows),
        spans=sum(r["scores"]["span"] for r in rows),
        f1_n=len(f1),
        answer_f1=float(np.mean(f1)) if f1 else None,
        p50=float(np.median(times)),
        p95=float(np.percentile(times, 95)),
        pass_p95=np.percentile(times, 95, axis=0).tolist(),
        improved=sum(g > 0 for g in gain),
        regressed=sum(g < 0 for g in gain),
        tied=gain.count(0),
        paired_vs_default=paired_intervals(rows, base),
    )


def analyze(folder):
    selection = json.loads((folder / "selection.json").read_text())
    traces = {
        name: [
            json.loads(s) for s in (folder / (name + ".jsonl")).read_text().splitlines()
        ]
        for name in selection["configs"]
    }
    baseline = traces["default"]
    if len(baseline) != selection["test"]:
        raise ValueError("Missing test questions")
    articles = {r["article"] for r in baseline}
    train = selection["trials"][0]["rows"]
    for field in ("id", "article", "doc"):
        if {r[field] for r in baseline} & {r[field] for r in train}:
            raise ValueError("Development and test overlap")
    results = {}
    for name, rows in traces.items():
        data = summarize(
            rows, baseline, selection["passes"], selection["configs"][name]["k"]
        )
        results[name] = data
        print(
            name,
            data["hits"],
            data["spans"],
            round(data["mrr"], 5),
            round(data["p95"], 2),
            flush=True,
        )
    report = dict(
        questions=len(baseline),
        articles=len(articles),
        passes=selection["passes"],
        bootstraps=BOOTSTRAPS,
        results=results,
    )
    (folder / "summary.json").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n"
    )
    template = Path(__file__).with_name("report.html").read_text(encoding="utf-8")
    fields = ("model", "chunk", "size", "overlap", "retrieval", "rerank", "mode")
    configs = {
        name: {k: c[k] for k in fields} for name, c in selection["configs"].items()
    }
    payload = json.dumps(dict(**report, configs=configs), allow_nan=False).replace(
        "<", r"\u003c"
    )
    (folder / "report.html").write_text(
        template.replace("__REPORT__", payload), encoding="utf-8"
    )
    return report


if __name__ == "__main__":
    analyze(OUT)
