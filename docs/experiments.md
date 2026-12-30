# Comparing retrieval pipelines

Use the left sidebar to change projects or open a section. Collapse the sidebar for a wider canvas. On smaller screens, open the menu beside the project name.

## From document to trial

1. Add documents under Knowledge and inspect the extracted sections. Check OCR text against the original. Document metadata is available on new uploads. PDF heading detection uses font size and table detection uses repeated column gaps. These are estimates. DOCX paragraphs and tables retain reading order. Image counts do not imply visual understanding.
2. In Studio, open Sources to pin a specific version of each file or keep the latest ready versions. Open **Suggested settings** to see a rule-based starting point. Structure and token count drive the suggestion. Use **Preview chunks** to see the first 6,000 characters or 64 sections, whichever comes first. Select bars to check the actual overlap.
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
