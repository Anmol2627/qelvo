# Comparing retrieval pipelines

Use the left sidebar to change projects or open a section. Collapse the sidebar for a wider canvas. On smaller screens, open the menu beside the project name.

## Search several documents without writing code

For a support project, try the [sample product manual, shipping guide and returns policy](../examples/support). Give each file a different name. Qelvo treats another upload with the same name as a new version.

1. In **Knowledge**, drop all three files together or select them with **Browse files**. Wait until each file is ready. Switch between files in **Document overview** to check the extracted passages.
2. Under **Autopilot**, check the files and choose a goal. The overview selector changes only the preview. Choose **Find a pipeline** to test the collection.
3. Look at the counts beside each file. Enter a name and select **Save recommended pipeline**. Choose **Ask a question** after indexing. To adjust the recommendation first, use **Review in Studio** and **Save & index** instead.
4. In **Playground**, choose the saved version and ask a question from each document. Check the cited file and passage against the original. For example, ask how long express shipping takes and check that the answer cites the shipping guide.

## Edit and test a draft

Choose **Studio → Open canvas** to open the [visual editor](screens/canvas.png). Select Documents to choose file versions. The upper path splits and embeds the documents. The question enters Retrieval on the lower path, where it meets the index. Select a stage to change its settings. Drag the background to pan, drag individual nodes to reposition them, or reset the view with the fit control. Connections reflect the engine's execution order.

The preview builds a temporary index of up to 12,000 tokens. Connect a project key in **Settings** to enable model answers. A fresh canvas selects the first available project model. Loaded versions and existing drafts retain their configuration. Check **Answer with** or select the **Generation** node to change the provider, model or prompt. The choice also updates the Studio draft.

With local extraction selected, **Test draft** uses only the local engine. With a connected model selected, **Ask** sends your prompt, question and retrieved passages to that provider. Charges may apply. An empty retrieval skips generation. The result shows the answer, passages, scores and timing. Changing the question, source selection or configuration hides stale results. Choose **Done** to keep editing the same draft in Studio. Use **Save & index** for larger inputs and persistent versions.

The sun and moon buttons switch the default dark theme and the light theme. Qelvo stores the choice in this browser.

## See the embeddings

In Studio choose **Save & index**, wait for a ready version, then choose **Versions → Inspect chunks**. Select a dot on the PCA projection or choose a chunk by number. The chart uses the first two principal components and reports the fraction of variation they capture. A single chunk has no spread to plot. Two-dimensional distances can be misleading, especially when the projection captures little of the variation.

The [vector inspector](screens/vectors.png) displays all 384 stored values for a chunk. Move the slider, hover or tap to read a dimension. Blue indicates negative values and orange indicates positive values. Each row continues from the preceding row. The colors share a scale across the pair. The position of a cell in the grid does not indicate a topic or spatial relationship.

With multiple chunks, the inspector starts with the nearest other chunk by cosine similarity. Choose a different chunk to compare text, cosine similarity and Euclidean distance in the original embedding space. These values describe the vectors independently of any retrieval filters, keyword scores or reranking.

## Explore a collection with Autopilot

After ingestion, [Document overview](screens/overview.png) in Knowledge shows topics, key excerpts with page references, and extraction statistics. Qelvo selects sentences locally using word frequency and section coverage. For formats without printed pages, page numbers refer to parser output. Use **Inspect** to check the full text.

[Autopilot](screens/guided.png) starts with the latest ready version of each file. Choose up to 20 files, one version per name. **Find a pipeline** builds up to six searches per file using headings and keywords. It takes one search per file before taking a second, up to 24 in total. Each search runs against the full selection. A hit requires the target passage in the correct file. Per-file counts show the winning trial's hits out of its checks for each file.

The local index limit is 1,500 chunks. The worker tries a MiniLM hybrid baseline, compares BGE dense search, adjusts splitting and retrieval based on misses, then uses a small Extra Trees model fitted to the measured trials to suggest a fourth configuration. The worker checks a 180-second budget after each trial. No provider key is needed.

**Best match first** rewards placing the right passage higher using mean reciprocal rank (MRR). **Wider coverage** optimizes recall, counting a hit anywhere among the requested results. Only configurations within the latency budget can win. When scores tie, Qelvo favors lower P95 latency. A short document can fit entirely into one chunk and give every configuration the same score. Synthetic queries can overlap heavily with the passage wording. Treat this as a starting point and test with independent questions in Lab.

Open **Why this result?** for decisions and target passages. **Review in Studio** pins the tested file versions and loads the selected configuration into the editor. **Save & index** creates a pipeline version. Publication is a separate action.

## Draft evaluation questions

In **Lab → Evaluation assistant**, choose one processed file version and request 1–12 questions. The [assistant](screens/dataset-assistant.png) combines the document overview with a sample of sections. It embeds up to 48 candidate passages using local MiniLM. Each selection prioritizes uncovered sections and passages dissimilar to those already chosen. Very short or repetitive inputs may yield fewer questions.

Choose a connected project model and confirm sharing to have it write questions. One request sends only numbered passages to the selected provider. The model sees up to 420 characters per passage. Its answer must be an exact span of the corresponding passage. Invalid or missing rows use labeled local templates. A provider request failure is displayed for review. Local templates also work without any API key and use English question patterns.

Check the proposed question, answer, page and evidence. An exact quote can still be an incorrect answer to the question. Select the rows you want, then **Add to draft**. Repeat with another document if needed. Qelvo skips duplicate questions already in the editor. Edit the labels and splits before **Save dataset**. Synthetic examples start in development. Keep independent human-written examples for the final test when possible.

## Export a trial for Ragas

Choose **Inspect questions** on a Lab run, expand a trial and choose **Export Ragas JSONL**. Each line uses the [Ragas single-turn schema](https://docs.ragas.io/en/latest/references/evaluation_schema/) with `user_input`, `response`, `retrieved_contexts`, `reference` and `reference_contexts`. Missing reference labels are null. The file includes document text. Keep it private. Development and validation rows are included. Held-out test rows are excluded. Replay older runs to capture the passage indices required for this export.

Lab uses its own local metrics to select a pipeline. Ragas runs separately on the saved answers. A trial contains extractive responses even when the canvas has a connected generation model.

1. In a local Qelvo checkout, put the original JSONL in the Git-ignored `.data` folder. Keep its bytes unchanged. Install the local model files with `uv run python models.py` if needed.
2. From the repository root run `uv run --group ragas python -m benchmarks.ragas_eval .data/ragas-trial-1.jsonl` with the downloaded filename. The optional group installs Ragas without adding it to the web server. The default run needs no API key.
3. In the same trial, choose **Open Ragas scores** and select `.data/ragas-trial-1.scores.json`. The browser checks the input SHA-256 against a fresh export and recomputes means from the score rows. Only open reports you trust. This check matches the input bytes, it cannot authenticate the scores. The report stays in the tab. Use a new `--out` filename for each rerun.

The default metrics are Ragas StringPresence (case-sensitive substring) and SemanticSimilarity (cosine using Qelvo's local MiniLM embeddings) against the expected answer after removing numeric citations. Missing references have no score. Qelvo separately checks whether at least one numbered citation is present and all numbers point within the retrieved list, and whether a cited passage contains the complete answer verbatim. A valid pointer can still refer to the wrong passage. Paraphrases can be correct without matching a quote.

### Optional local generation and judging

Use installed Ollama model tags from `ollama list`. With Ollama running locally, substitute your tags in this example and keep review files private.

```sh
uv run --group ragas python -m benchmarks.ragas_eval .data/ragas-trial-1.jsonl --limit 5 --generate GENERATOR_TAG --judge JUDGE_TAG --out .data/pilot.scores.json --review .data/pilot.answers.json
```

- `--generate` answers from the exported passages using a separate evaluation prompt. Omit it to score the original responses. `--review` writes actual answers for manual review. The scores file contains numeric rows and metadata only.
- `--judge` sends questions, answers, passages and references to loopback Ollama (port 11434 by default) for Ragas Faithfulness and AnswerAccuracy. No project API key is used. Check that your local installation uses local models. A small model may fail to follow the scoring instructions. Two extra control questions test whether a supported answer outranks a contradiction. A warning means the ratings are unreliable. Passing one pair is only a basic check.
- `--limit` takes the first N rows. Null values do not count toward means. Inspect coverage and individual answers before drawing conclusions. The [public example](benchmarking.md#answer-evaluation-with-ragas) includes a failed judge check.

## From document to trial

1. Add documents under Knowledge and inspect the extracted sections. Check OCR text against the original. Document metadata is available on new uploads. PDF heading detection uses font size and table detection uses repeated column gaps. These are estimates. DOCX paragraphs and tables retain reading order. Image counts do not imply visual understanding.
2. In Studio, open Sources to pin a specific version of each file or keep the latest ready versions. **Suggested settings** uses completed Autopilot measurements for a matching single file. Otherwise it uses structure and token count. Use **Preview chunks** to see the first 6,000 characters or 64 sections, whichever comes first. Select bars to check the actual overlap.
3. Click each stage to configure it. Drag desktop cards to rearrange the view and use the controls to zoom or reset. The engine uses a fixed execution order. The JSON editor and file importer use server-side configuration validation. Apply changes before leaving the editor. Saving creates a new version. Do not include credentials in JSON.
4. Run a query in Playground. Compare up to four saved versions. Expand **Compare settings** to check parameter differences and which document versions each pipeline searched. Open **Retrieval trace** to see search passes, rank changes, included chunks and timing. Only select a connected external model if you agree to send it the question and retrieved context. Use **Review in Lab** to turn the question into an evaluation example. Verify its preselected source.
5. Save labeled questions in Lab. Select **Sweep** and one setting to compare against your baseline. Use **Manual** to evaluate multiple configurations on the first selected version's source files. **Autopilot** and **Random** use trial and time limits. All Lab methods run extractive answers locally, even for configurations copied from provider-backed pipelines.
6. Review per-question scores, changes from the baseline and P95 latency. A quality tie goes to the fastest eligible P95. Small differences can be noise. **Review selection in Studio** restores the winning configuration with the study's original document versions. Publishing always requires a separate approval.
7. **Replay experiment** runs the measured trial configurations in their original order with the stored labels and source versions. It never re-runs the proposal algorithm. Time budgets and machine conditions can change timing or stop a replay early. The JSON report includes source hashes, pinned model revisions and configuration details. Treat report files as private. Removing a dataset leaves existing experiment snapshots intact. Deleting a referenced document also removes dependent experiments.

## Evaluation data

Enter rows manually or import a UTF-8 CSV or JSON array of up to 100 examples and 500 KiB. The CSV header is available in Lab. The relevant column holds project document IDs, separated with a vertical bar for multiple sources. Leave it blank to choose the file after importing. JSON uses an array of IDs. Use the exact version included in the baseline.

```csv
question,expected,evidence,relevant,split,answerable
How long is the warranty?,Two years,two years,,dev,true
```

Use **Required passage** with one document to require the retrieved chunk to contain the target excerpt, ignoring case and whitespace. This can reveal missed answers when every chunk comes from a single file. Without a passage, a document match suffices. The citation metric checks labeled sources and any required passage. It cannot prove that a claim follows from the evidence. The answer F1 metric uses word overlap.

Development and validation rows both inform the search. Reserve independent test rows for the selected configuration. Do not reuse test results to tune the same benchmark.

## Local search choices

NumPy and FAISS Flat search the same 384-dimensional normalized float32 vectors. SQL stores the vector snapshot and the local adapter builds its search structure in memory. No external vector service is required. Both paths respect the 1,500 chunk limit. The embedding cache is shared across metric and search backend changes within the same project and document snapshot.

Cosine uses the dot product. Euclidean and Manhattan convert distances to similarity with `1 / (1 + distance)`. On unit vectors cosine and Euclidean give the same dense order, up to rounding and ties. Score thresholds and hybrid weights can still change results. MMR uses cosine to penalize redundancy. BM25 ranks by keywords, so prefer dense retrieval for a metric comparison.

The expand query transform retrieves once, chooses up to three additional terms from high-scoring chunks, and searches again locally. Inspect both passes to detect topic drift.
