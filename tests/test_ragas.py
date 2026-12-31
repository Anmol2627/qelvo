"""The base suite stays offline. Run with --group ragas to exercise the library."""

import asyncio
import json

import pytest

from benchmarks import ragas_eval as ev


def test_samples_and_scoring_denominators():
    sample = dict(
        user_input="When?",
        response="Today. [1]",
        retrieved_contexts=["Today."],
        reference=None,
    )
    assert ev.parse(json.dumps(sample).encode())[0].reference is None
    with pytest.raises(ValueError, match="line 2"):
        ev.parse((json.dumps(sample) + "\n{}").encode())
    with pytest.raises(ValueError, match="No evaluation"):
        ev.parse(b"")
    assert ev.aggregate(
        [{"score": 0.0, "other": None}, {"score": None, "other": None}]
    ) == {"score": {"mean": 0.0, "count": 1}, "other": {"mean": None, "count": 0}}


def test_citation_numbers_and_quotes_are_distinct():
    plain, values = ev.citation_scores("Paris. [2]", ["Paris.", "London."])
    assert plain == "Paris." and values == {"valid_citation": 1, "quoted_evidence": 0}
    assert ev.citation_scores("Paris. [1]", ["Paris."])[1]["quoted_evidence"] == 1
    for text in ("Paris.", "Paris. [0]", "Paris. [2]", "Paris. [1] [2]"):
        assert not ev.citation_scores(text, ["Paris."])[1]["valid_citation"]


def test_failed_control_pair(monkeypatch):
    async def mock_score(samples, judge, port):
        assert "30 days" in samples[0].response and "90 days" in samples[1].response
        return [
            dict(faithfulness=0.5, answer_accuracy=None),
            dict(faithfulness=0.5, answer_accuracy=0),
        ]

    monkeypatch.setattr(ev, "score", mock_score)
    checks = asyncio.run(ev.check_judge("local", 11434))
    assert not any(c["passed"] for c in checks.values())


def test_real_ragas_metrics_without_external_models(monkeypatch):
    monkeypatch.setenv("RAGAS_DO_NOT_TRACK", "true")
    pytest.importorskip("ragas")
    row = ev.Sample(
        user_input="When?",
        response="Today. [1]",
        retrieved_contexts=["Today."],
        reference="Today.",
    )
    scores = asyncio.run(ev.score([row, row.model_copy(update={"reference": None})]))
    assert scores[0]["semantic_similarity"] == pytest.approx(1)
    assert scores[0]["string_presence"] == 1
    assert (
        scores[1]["semantic_similarity"] is None
        and scores[1]["string_presence"] is None
    )
    assert "faithfulness" not in scores[0]
