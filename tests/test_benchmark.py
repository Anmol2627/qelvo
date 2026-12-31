"""Small synthetic fixtures, no benchmark download required."""

import pytest

from benchmarks.analyze import paired_intervals, summarize
from benchmarks.paired import measure


def row(doc, rank, article):
    score = 1 / rank if rank else 0
    hits = ([-1] * (rank - 1) + [doc]) if rank else []
    return dict(
        doc=doc,
        id=str(doc),
        article=article,
        hits=hits,
        times=[1, 2, 3],
        scores=dict(
            mrr=score,
            ndcg=score,
            hit=int(bool(rank)),
            span=int(bool(rank)),
            tokens=12,
            top1=int(rank == 1),
        ),
    )


def test_cluster_bootstrap_and_paired_ranks():
    base = [row(i, 2, i // 2) for i in range(6)]
    better = [row(i, 1, i // 2) for i in range(6)]
    report = summarize(better, base, 3, 3)
    assert report["paired_vs_default"]["mrr"] == dict(delta=0.5, lo=0.5, hi=0.5)
    assert report["improved"] == 6 and report["hits"] == 6
    assert report["p50"] == 2 and report["p95"] == 3
    with pytest.raises(ValueError, match="Unpaired"):
        paired_intervals(better, list(reversed(base)))
    better[0]["hits"] = []
    with pytest.raises(ValueError, match="disagree"):
        summarize(better, base, 3, 3)


def test_answer_span_must_fit_within_one_chunk_of_correct_paragraph():
    from qelvo.engine import Config

    class FakeIndex:
        def query(self, q, cfg):
            return dict(
                answer="Insufficient evidence.",
                latency_ms=1,
                context_tokens=2,
                sources=[
                    dict(document="1", start=0, end=20, text="full"),
                    dict(document="0", start=0, end=8, text="short"),
                ],
            )

    qa = dict(
        id="example", question="Where?", answers=[dict(answer_start=5, text="Paris")]
    )
    scores = measure(FakeIndex(), Config(), (1, "", qa), 0)["scores"]
    assert scores["mrr"] == 0.5 and not scores["span"]
    qa["answers"].append(dict(answer_start=3, text="Paris"))
    assert measure(FakeIndex(), Config(), (1, "", qa), 0)["scores"]["span"] == 1
