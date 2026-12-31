<h1 align="center"><img src="apps/web/public/q.svg" width="30" alt="Q">elvo</h1>

<p align="center">Build a retrieval-augmented generation (RAG) pipeline without writing code.<br>Ask questions across your files, follow each citation and compare different ways to search.</p>

<p align="center">
  <a href="https://qelvo.anmol2627.in/">Live app</a> ·
  <a href="#run-locally">Quickstart</a> ·
  <a href="#try-three-documents">Sample project</a> ·
  <a href="docs/experiments.md">Experiments</a> ·
  <a href="docs/exports.md">Exports</a> ·
  <a href="docs/api.md">API</a>
</p>

![Qelvo’s dark landing page with the orange retrieval stack and a sample search](docs/screens/home-1440.png)

**[Try the live demo](https://qelvo.anmol2627.in/#demo)** with six sample documents and no account. The free server may take about a minute to wake up. Use sample data while the hosted workspace is in preview.

**Start locally without an API key.** Qelvo can answer by quoting a passage directly. For generated answers, a project owner can connect Gemini, Groq or OpenRouter in **Settings**. Check the [data handling guide](docs/security.md) before sending document excerpts to a provider.

## Run locally

Install Python 3.12, uv, Node.js 22.12+ and npm. The initial model download requires internet access. For scanned PDFs, install Tesseract and put it on your PATH.

```sh
git clone https://github.com/Anmol2627/qelvo.git
cd qelvo
uv sync --frozen
uv run python models.py
npm ci
npm run build
uv run python -m qelvo.db
```

On a fresh checkout, Qelvo uses SQLite and local accounts. No environment file is required. If you already have a checkout, review `.env` and `.env.supabase` before starting. Both processes must use the same database.

| Process | Command from the repository root |
| --- | --- |
| API and web app | `uv run uvicorn qelvo.api:app --port 8000` |
| Background worker | `uv run python -m qelvo.worker` |

Run each command in its own terminal. On Windows, `.\scripts\start-local.ps1` starts both after setup. If documents stay queued, check that the worker is running.

Open [localhost:8000](http://localhost:8000). Choose **Explore demo** to search six built-in documents without an account. Try *What is the return policy?* and open **Sources** to see the passage from `returns.md`.

[Local API reference](http://localhost:8000/docs) · [Docker and configuration](docs/deployment.md) · [Desktop](docs/screens/home-1440.png) · [Mobile](docs/screens/home-390.png)

## Try three documents

The [sample support folder](examples/support) contains a fictional recorder manual, a returns policy and a shipping guide. It is separate from the built-in demo.

1. **Knowledge** — Create a local account, workspace and [project](docs/screens/setup.png). Upload the three files together. Switch between them in **Document overview** to review key excerpts, topics and page references.
2. **[Autopilot](docs/screens/guided.png)** — Check that all three files are selected. Choose **Best match first** or **Wider coverage**, then **Find a pipeline**. Review how often each file’s target passage was found and choose **Save recommended pipeline**.
3. **Chat** — Choose **Ask a question** when indexing finishes. Try the questions below and select a numbered citation to see the highlighted passage. **Compare versions** opens Playground.
4. **Compare** — In [Studio](docs/screens/studio.png), load your saved version and check the [source list](docs/screens/support-sources.png). In **Embedding**, try a different model or vector store. In **Retrieval**, choose dense search. Save a second version, select both in Playground and run the same question. Compare the evidence and open **Retrieval trace** to see why passages ranked differently.

| Ask | Expected answer | First source |
| --- | --- | --- |
| How much audio is saved before I press Record? | Eight seconds | [Recorder.md](examples/support/Recorder.md#pre-roll) |
| How long does express shipping take? | Two business days | [Shipping.txt](examples/support/Shipping.txt) |
| Can customers return unused equipment? | Yes, within thirty days of delivery | [Returns.md](examples/support/Returns.md#returns) |

![Two saved pipelines both cite the Pre-roll section, but rank different passages third](docs/screens/support-comparison.png)

In this run both versions put the right passage first. Their third choices differed. To measure the effect of one setting, keep everything else fixed and test more questions in **Lab**.

## Chat with your files

Ask *How long does express shipping take?* followed by *What about standard?* Leave **Use context** checked for the second question. Use **New chat** to change pipelines. **Private history** reopens earlier conversations for your account in this project.

![A two-turn shipping conversation with clickable sources and answer feedback](docs/screens/chat.png)

Choose **Key excerpts** for a local overview. With a model connected in Settings, select it under **Answer model** and allow the transfer to stream answers or summarize selected excerpts. Flag unsupported answers and use **Review in Lab** to draft an evaluation question. Nothing is added to a shared dataset until you save it.

## Find and test a configuration

Open **Studio → Open canvas** to follow a question through the pipeline. Select **Retrieval** to change how passages are ranked, then choose **Test draft** to try the new settings before saving.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/screens/canvas-light.png">
  <img alt="Qelvo Studio showing how documents and a question flow through chunking, embedding, retrieval and answer generation" src="docs/screens/canvas.png" width="100%">
</picture>

| [Document overview and Autopilot](docs/experiments.md#explore-a-collection-with-autopilot) | [Lab evaluation assistant](docs/experiments.md#draft-evaluation-questions) |
| --- | --- |
| [![Local trial results beside extracted passages](docs/screens/overview.png)](docs/screens/overview.png) | [![Draft evaluation questions with supporting passages](docs/screens/dataset-assistant.png)](docs/screens/dataset-assistant.png) |
| **Find a pipeline** compares up to four configurations across the selected files. **Review in Studio** keeps the exact versions tested. | Draft questions locally or with a connected model. Check each answer against the evidence, edit the labels and reserve independent questions for testing. |

- **Inspect** — Open **Studio → Versions → Inspect chunks** to compare [all 384 embedding values](docs/screens/vectors.png). Test an unsaved configuration in the [canvas](docs/experiments.md#edit-and-test-a-draft) or edit validated JSON.
- **Measure** — Compare up to four saved versions in [Playground](docs/screens/comparison.png). Run a sweep in [Lab](docs/screens/lab.png) and replay trials. [Score a trial with Ragas](docs/experiments.md#export-a-trial-for-ragas) locally and open the per-question results in Lab.
- **Export** — Choose **Versions → Export** for a [Python script, Jupyter notebook or FastAPI project](docs/exports.md). Downloads exclude source documents, provider keys and model weights. Supply the original files when running an export.
- **Publish** — Use **Deploy** to expose a reviewed version through a [scoped API key](docs/api.md) on your Qelvo instance. Public hosting of Qelvo itself is still pending.

<details>
<summary><strong>Supported formats, search options and architecture</strong></summary>

| Stage | Choices |
| --- | --- |
| Upload | PDF, DOCX, Markdown, TXT, CSV, JSON and HTML. The default limit is 5 MB per file. |
| Chunk | Fixed, sentence, recursive, structure-aware, semantic and parent-child |
| Embed and index | MiniLM or BGE on CPU with NumPy or FAISS Flat. Each index is limited to 1,500 chunks. |
| Retrieve | BM25, dense, hybrid, reciprocal rank fusion or maximal marginal relevance. Optional lexical or cross-encoder reranking. |
| Answer | Local extraction or a connected project model |

```mermaid
flowchart LR
  UI[React workspace] --> API[FastAPI]
  API --> DB[(SQLite or PostgreSQL)]
  Worker[Background worker] --> DB
  Worker --> Build[Parse, split, embed and index]
  Build --> DB
  Worker --> Lab[Evaluate and compare trials]
  Lab --> DB
  API --> Search[Retrieve and rerank]
  Search --> Answer[Answer with citations]
```

[Architecture](docs/architecture.md) · [Experiment guide](docs/experiments.md) · [Security](docs/security.md) · [Limitations](docs/known-limitations.md)

</details>

## What the benchmark measures

Qelvo's default hybrid search found the labeled paragraph in the top three for **389 of 400 held-out SQuAD questions** (97.25%). Dense search found it for 369 (92.25%) with the same embedding model and chunking. Hybrid search improved Hit@3 by **5 percentage points**.

Lab Autopilot used 100 separate tuning questions and selected a configuration that retrieved a complete annotated answer in **390 of 400** cases. Its one-question lead over the default is too small to establish a reliable advantage. The six configurations ran through 7,200 timed local searches. These results measure retrieval, with no external LLM or hosted API calls.

[Read the results and methodology](docs/benchmarking.md) · [Download the interactive report](benchmarks/paired/report.html) using GitHub's **Download raw file** button and open it locally.

**What made it into the answer?** The selected pipeline found a complete annotated answer in 390 cases. In a [separate Ragas evaluation](docs/benchmarking.md#answer-evaluation-with-ragas), its extractive response included the first reference answer verbatim in **319 of 400** cases. These checks use different criteria. Neither establishes factual accuracy.

## Development

Run checks against isolated test databases after the local setup.

```sh
uv run ruff check .
uv run ruff format --check .
uv run mypy qelvo
uv run pytest
npm run lint
npm run build
npx playwright install chromium
npm test
```

[Verification history](docs/progress.md) · [Contributing](CONTRIBUTING.md) · [Report a vulnerability](SECURITY.md)
