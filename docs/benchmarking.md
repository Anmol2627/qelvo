# SQuAD paragraph retrieval

Run `uv run python models.py` and `uv run python -m benchmarks.run` from the repository root after dependency installation. Use OPENBLAS_NUM_THREADS=1 for consistency. Public [SQuAD v1.1](https://rajpurkar.github.io/SQuAD-explorer/) by Rajpurkar et al., [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The script samples 500 development paragraphs with Python seed 42, takes the first question per paragraph and treats the containing paragraph as its single relevant source. No original text is redistributed. Other relevant paragraphs may exist. This is a subset benchmark, not the full SQuAD task.

The first 100 questions select the maximum MRR@3 among 100 configurations (first tie wins). The other 400 evaluate this winner and a prespecified agentic variant once. Ten indexes cross two quantized encoders and five chunk settings. Each compares five rankers with and without lexical overlap reranking. The BM25 path also computes the dense trace, so latency is not that of a standalone lexical search service.

A relevant source earns credit only once. Precision divides unique hits by K, recall by the count of labeled sources, hit tests any match, MRR averages reciprocal first-hit rank and nDCG uses binary gain with log2 discount against ideal ranking. Missing labels omit the metric. Answer F1 uses sets of case-folded non-stopwords and is omitted for empty reference term sets. Citation correctness uses cited document IDs and does not measure entailment. Timings cover warm in-process search, reranking and extractive selection, excluding indexing, network and database access.

## Measurements
The full sweep completed in 379.33 s with no failed trials on this Windows Intel CPU. Best development MRR was 0.9233. The selected configuration used MiniLM, fixed 80-token chunks with 16-token overlap, dense cosine and lexical reranking.

| Held-out variant | Hit@3 | MRR@3 | nDCG@3 | P50 ms | P95 ms |
|---|---:|---:|---:|---:|---:|
| Standard | 95.25% | 0.9342 | 0.9389 | 8.79 | 11.44 |
| Agentic | 95.00% | 0.9308 | 0.9358 | 14.36 | 22.57 |

The standard variant retrieved the labeled paragraph for 381 of 400 queries. Its lexical answer F1 was only 0.202. Retrieval success is distinct from answer quality. Small differences here do not establish a general advantage. See [aggregate data](../benchmarks/reports/summary.json) and adjacent compressed per-question JSON for document indices, source ranks and measurements. External generation cost and quality were not measured.
