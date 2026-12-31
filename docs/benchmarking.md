# SQuAD paragraph retrieval

## Paired comparison

This local experiment evaluates retrieval from a shared corpus of 500 public paragraphs. The questions and answer offsets come from [SQuAD v1.1](https://rajpurkar.github.io/SQuAD-explorer/) by Rajpurkar et al. ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). Qelvo treats the paragraph containing each question's reference answer as the single relevant source. Other paragraphs might also answer the question. This is a retrieval adaptation of the development set. It does not measure the official SQuAD task.

### Results on 400 held-out questions

**Default hybrid search found 20 more labeled paragraphs than dense search** with the same MiniLM embeddings and chunk boundaries. Hit@3 rose from 92.25% to 97.25%, a 5.00 percentage point difference (paired 95% interval +2.79 to +7.21 points). Coverage of complete answer spans increased by 6.50 points (+3.83 to +9.22).

| Configuration | Hit@3 | Answer span@3 | MRR@3 | Extractive F1 | P50 (ms) | P95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Default hybrid | 389/400 | 389/400 | 0.9321 | 0.2055 | 32.12 | 45.76 |
| Dense | 369/400 | 363/400 | 0.8542 | 0.2047 | 31.70 | 46.11 |
| BM25 | 376/400 | 375/400 | 0.8933 | 0.1996 | 31.03 | 46.48 |
| Earlier sweep winner | 389/400 | 385/400 | 0.9354 | 0.2073 | 31.42 | 47.26 |
| Earlier winner in agentic mode | 387/400 | 383/400 | 0.9338 | 0.2088 | 48.78 | 75.86 |
| Lab Autopilot selection | 390/400 | 390/400 | 0.9346 | 0.2049 | 31.32 | 45.75 |

**Keep hybrid as the starting point.** Lab Autopilot selected trial five of six, reducing the recursive chunk size from 128 to 120 tokens while retaining 16 tokens of overlap and K = 3. The first relevant result moved up on nine questions, stayed tied on 384 and moved down on seven. The net gain of one hit has a 95% interval of −1.11 to +1.44 percentage points. This sample cannot establish a consistent gain from tuning. Agentic mode increased P95 from 47.26 to 75.86 ms relative to its matching baseline and missed two more labeled paragraphs.

The 7,200 timed searches ran locally on an Intel Core i5-13420H CPU under Windows 11 with Python 3.12.10. Each of the six configurations saw the same 400 questions three times. Compare latency within this run only. The earlier sweep below used different questions and timing conditions.

Open the [interactive report](../benchmarks/paired/report.html) locally to compare configurations and inspect uncertainty. On GitHub, choose **Download raw file** and open the saved HTML in a browser. It works offline. The [summary](../benchmarks/paired/summary.json), [trial history and environment](../benchmarks/paired/selection.json) and [per-question traces](../benchmarks/paired/) support independent checks.

<details>
<summary>Preview the interactive report with dense and hybrid search selected</summary>

![Qelvo benchmark showing 92.25% Hit@3 for dense retrieval and 97.25% for default hybrid search](screens/benchmark.png)

</details>

### Protocol

1. Verify the cached input against its SHA-256 digest. Reconstruct the earlier seed-42 sample and exclude its paragraphs and first questions. With seed 2026, shuffle the 48 articles, sample 100 distinct paragraphs from the first 10 articles for configuration selection and 400 from the remaining 38 for testing. Use each paragraph’s first question. The two groups share no paragraphs, question strings or article IDs. The old experiment may have seen other paragraphs from these articles.
2. Index all 500 paragraphs for every configuration. A paragraph is a source ID for scoring. This bypasses the upload UI, project file limits and database. No question or answer label is indexed.
3. Start with Qelvo’s unmodified default. Use Lab’s local Autopilot planner with a six-trial budget, seed 42 and 100 labeled development examples. Rank trials by MRR at their proposed K, breaking ties by lower P95 among eligible trials. The time allowance is 1,800 seconds, with a 3,000 ms P95 ceiling. This tests the Lab planner, separate from the four-trial Knowledge guide that generates synthetic questions.
4. Freeze all configurations before scoring test questions. Compare the default with dense and BM25 variants that change only the retrieval method, the earlier sweep winner, that winner in agentic mode and the Lab selection. For fair rank comparisons set K to three. If Lab chose another K, retain a separate row with its original limit.
5. Warm up with five development queries per configuration, then run three passes. Shuffle question order per pass and configuration order within each question. Verify identical retrieval ranks and quality scores across repeats. Each question counts once for quality. P50 and P95 pool all 1,200 timings per configuration. They cover wall time around `Index.query`, including retrieval, reranking and extractive selection. They exclude startup, indexing, database, network, external models and metric calculations. Qelvo computes both dense and lexical scores even in single-method modes.

**Hit@3** means at least one of the first three retrieved chunks came from the labeled paragraph. **Answer span@3** additionally requires one such chunk to contain a complete annotated answer at the correct character offsets. **MRR@3** scores the first correct rank as 1, ½ or ⅓, and a miss as zero. **Extractive F1** compares content-word sets with the first reference and skips references that have no remaining terms. These metrics do not establish whether an LLM's answer is correct.

Paired 95% intervals use 5,000 bootstrap draws of whole test articles with replacement, retaining the same questions for both configurations and weighting each sampled question equally. The intervals describe variation across this set of articles, conditional on the selected configurations. They exclude tuning uncertainty and do not correct for multiple comparisons. Timings are descriptive. Treat small differences cautiously.

### Reproduce

From the repository root with Python 3.12, install the locked dependencies and model files. On PowerShell:

```powershell
uv sync --frozen
uv run python models.py
$env:OPENBLAS_NUM_THREADS = "1"
$env:OMP_NUM_THREADS = "1"
$env:MKL_NUM_THREADS = "1"
$env:PYTHONHASHSEED = "0"
$env:TOKENIZERS_PARALLELISM = "false"
uv run python -m benchmarks.paired
```

The runner uses an isolated in-memory database URL and cached public data under `.data`. Its first run downloads SQuAD if needed. Run `uv run python -m benchmarks.analyze` to regenerate the summary and interactive report from the stored traces without downloading data or running the models. Reports contain IDs, ranks, configuration data, scores and timings. Source passages and question text stay out of Git.

## Answer evaluation with Ragas

We replayed the frozen Autopilot configuration on all 400 held-out questions. Every question ID and retrieved paragraph ranking matched the saved trace. With numeric citation markers removed, Ragas 0.4.4 found the **first reference answer verbatim in 319 of 400 extractive answers (79.75%)**. Mean MiniLM cosine similarity was 0.4020. Every extracted sentence appeared in its cited passage. Extraction guarantees a quote when successful, but a quote may answer the wrong question.

The 390/400 retrieval result above accepts any annotated span in a top-three chunk of the labeled paragraph. StringPresence checks a single reference anywhere in the selected answer. Alternative phrasings can miss and coincidental substrings can match. The difference between the two counts cannot be attributed solely to sentence selection.

Two smaller runs tested the local Ollama path. Qwen2.5 0.5B included the first reference in 17 of the first 25 responses and supplied valid citation numbers in only 4. This used a separate evaluation prompt. Llama 3.2 1B judged three generated responses but **failed the control pair**. A supported 30-day policy and an unsupported 90-day claim both scored 0.5 for faithfulness and 0 for answer accuracy. Discard these judge ratings for quality comparisons. The samples do not establish generated-answer accuracy or a hallucination rate.

[Extractive scores](../benchmarks/answers/extractive.json) · [Generation pilot](../benchmarks/answers/generation.json) · [Judge diagnostics](../benchmarks/answers/judge-control.json)

After the model setup above, use the same thread settings and a fresh output path. The replay regenerates private input files in `.data`. Only the first two commands are needed for the 400-question evaluation. The last two use installed Ollama models, whose outputs can vary across machines.

```sh
uv run python -m benchmarks.replay
uv run --group ragas python -m benchmarks.ragas_eval .data/ragas-squad.jsonl --out .data/extractive.json
uv run --group ragas python -m benchmarks.ragas_eval .data/ragas-squad.jsonl --limit 25 --generate qwen2.5:0.5b --out .data/generation.json
uv run --group ragas python -m benchmarks.ragas_eval .data/ragas-squad.jsonl --limit 3 --generate qwen2.5:0.5b --judge llama3.2:1b --out .data/diagnostics.json
```

## Earlier 100-configuration sweep

Run `uv run python models.py` and `uv run python -m benchmarks.run` from the repository root after dependency installation. Use OPENBLAS_NUM_THREADS=1 for consistency. Public [SQuAD v1.1](https://rajpurkar.github.io/SQuAD-explorer/) by Rajpurkar et al., [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The script samples 500 development paragraphs with Python seed 42, takes the first question per paragraph and treats the containing paragraph as its single relevant source. No original text is redistributed. Other relevant paragraphs may exist. This is a subset benchmark, not the full SQuAD task.

The first 100 questions select the maximum MRR@3 among 100 configurations (first tie wins). The other 400 evaluate this winner and a prespecified agentic variant once. Ten indexes cross two quantized encoders and five chunk settings. Each compares five rankers with and without lexical overlap reranking. The BM25 path also computes the dense trace, so latency is not that of a standalone lexical search service.

A relevant source earns credit only once. Precision divides unique hits by K, recall by the count of labeled sources, hit tests any match, MRR averages reciprocal first-hit rank and nDCG uses binary gain with log2 discount against ideal ranking. Missing labels omit the metric. Answer F1 uses sets of case-folded non-stopwords and is omitted for empty reference term sets. Citation correctness uses cited document IDs and does not measure entailment. Timings cover warm in-process search, reranking and extractive selection, excluding indexing, network and database access.

### Measurements
The full sweep completed in 379.33 s with no failed trials on this Windows Intel CPU. Best development MRR was 0.9233. The selected configuration used MiniLM, fixed 80-token chunks with 16-token overlap, dense cosine and lexical reranking.

| Held-out variant | Hit@3 | MRR@3 | nDCG@3 | P50 ms | P95 ms |
|---|---:|---:|---:|---:|---:|
| Standard | 95.25% | 0.9342 | 0.9389 | 8.79 | 11.44 |
| Agentic | 95.00% | 0.9308 | 0.9358 | 14.36 | 22.57 |

The standard variant retrieved the labeled paragraph for 381 of 400 queries. Its lexical answer F1 was only 0.202. Retrieval success is distinct from answer quality. Small differences here do not establish a general advantage. See [aggregate data](../benchmarks/reports/summary.json) and adjacent compressed per-question JSON for document indices, source ranks and measurements. External generation cost and quality were not measured.
