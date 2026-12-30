"""Local passage selection for upload overviews and provisional retrieval checks."""

import re
from collections import Counter

from .engine import words
from .metrics import Example

STOP = set(
    "about after again against also always among because before being between both could does each even every first from have here into just more most must need only other over same should some such than that their them then there these they this those through under using very what when where which while will with would your".split()
)


def keywords(text: str) -> list[str]:
    return [
        w
        for w in words(text)
        if len(w) > 3 and w.isalpha() and w not in STOP and len(w) < 40
    ]


def overview(sections: list[dict]) -> dict:
    """Rank excerpts by subject coverage and select distinct sections for the summary."""
    counts: Counter[str] = Counter()
    candidates: list[tuple[int, str]] = []
    for n, section in enumerate(sections):
        heading = section.get("heading", "").lstrip("# ").strip()
        counts.update(keywords(heading) * 2)
        for line in re.split(r"(?<=[.!?])\s+|\n+", section["text"]):
            line = " ".join(line.split())
            if not line or line.startswith("#"):
                continue
            counts.update(keywords(line))
            if len(line) >= 12 and len(candidates) < 5000:
                candidates.append((n, line[:260]))
    topics = [k for k, _ in counts.most_common(6)]
    if not candidates:
        candidates = [(0, sections[0]["text"][:220])]

    def weight(row: tuple[int, str]) -> float:
        ws = set(keywords(row[1]))
        return sum(t in ws for t in topics) / (len(ws) + 3) ** 0.5

    ranked = sorted(candidates, key=weight, reverse=True)
    chosen: list[dict] = []
    seen: set[int] = set()
    for distinct in (True, False):
        for n, line in ranked:
            if len(chosen) >= 6:
                break
            if distinct and n in seen or any(c["text"] == line for c in chosen):
                continue
            section = sections[n]
            chosen.append(
                dict(
                    page=section["page"],
                    heading=section.get("heading", "").lstrip("# "),
                    text=line,
                    section=n,
                )
            )
            seen.add(n)
    return dict(topics=topics, excerpts=chosen)


def probes(doc_id: str, summary: dict) -> list[dict]:
    examples: list[dict] = []
    for item in summary["excerpts"]:
        text = item["text"]
        phrase = " ".join(text.split()[:14])[:170]
        terms = list(dict.fromkeys(keywords(text)))
        query = (item["heading"].strip() or " ".join(terms[:3]) or phrase[:60])[:800]
        if any(e["question"] == query for e in examples):
            query = " ".join(terms[:3]) or phrase[:60]
        if len(query.strip()) < 2 or any(e["question"] == query for e in examples):
            continue
        examples.append(
            Example(
                question=query,
                expected=text,
                evidence=phrase,
                relevant=[doc_id],
                category="synthetic",
            ).model_dump()
        )
    return examples
