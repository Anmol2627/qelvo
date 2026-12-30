import math
import re
from typing import Literal

import numpy as np
from pydantic import BaseModel, Field

from .engine import terms


class Example(BaseModel):
    question: str = Field(min_length=1, max_length=800, pattern=r"\S")
    evidence: str = Field("", max_length=500)
    expected: str = Field("", max_length=1500)
    relevant: list[str] = Field(default_factory=list, max_length=20)
    split: Literal["dev", "validation", "test"] = "dev"
    answerable: bool = True
    category: str = Field("", max_length=100)


def normalized(text: str) -> str:
    return " ".join(text.casefold().split())


def score(result: dict, example: Example, k: int) -> dict:
    truth = set(example.relevant)
    target = normalized(example.evidence)

    def relevant(source: dict) -> bool:
        return source["document"] in truth and (
            not target or target in normalized(source["text"])
        )

    seen: set[str] = set()
    positions = []
    for i, s in enumerate(result["sources"][:k], 1):
        doc = s["document"]
        if relevant(s) and doc not in seen:
            positions.append(i)
            seen.add(doc)
    output = result["answer"]
    answer = re.sub(r"\[\d+\]", "", output).strip()
    expected = terms(example.expected)
    predicted = terms(answer)
    values: dict[str, float] = {
        "ms": result["latency_ms"],
        "tokens": result["context_tokens"],
        "abstention_correct": float(
            (answer == "Insufficient evidence.") != example.answerable
        ),
    }
    if truth:
        ideal = sum(1 / math.log2(i + 2) for i in range(min(k, len(truth))))
        values.update(
            precision=len(positions) / k,
            recall=len(positions) / len(truth),
            hit=float(bool(positions)),
            mrr=1 / positions[0] if positions else 0.0,
            ndcg=sum(1 / math.log2(i + 1) for i in positions) / ideal,
        )
    if expected:
        values["answer_f1"] = (
            2 * len(predicted & expected) / (len(predicted) + len(expected))
        )
    if answer != "Insufficient evidence.":
        cites = [int(c) for c in re.findall(r"\[(\d+)\]", output)]
        values["citation_coverage"] = float(bool(cites))
        if cites and truth:
            values["citation_correctness"] = sum(
                0 < c <= len(result["sources"]) and relevant(result["sources"][c - 1])
                for c in cites
            ) / len(cites)
    return values


def aggregate(rows: list[dict]) -> dict:
    metrics = [r["scores"] for r in rows]
    values = {
        key: float(np.mean([s[key] for s in metrics if key in s]))
        for key in sorted(set().union(*metrics))
    }
    return dict(
        values,
        n=len(rows),
        p50=float(np.percentile([s["ms"] for s in metrics], 50)),
        p95=float(np.percentile([s["ms"] for s in metrics], 95)),
    )
