# Qelvo

**Build better retrieval.** Compare pipelines on your documents, inspect the evidence behind each answer and export a version as a Python script, Jupyter notebook or FastAPI service.

![Qelvo landing page with interactive retrieval stack](docs/screens/home-1440.png)

## Run locally

Use Python 3.12, uv, Node 22.12+ and npm. Run from the repository root. A fresh checkout uses SQLite, local email/password accounts and extractive answers. The model download needs network access. Scanned PDFs need Tesseract on PATH.

```sh
uv sync --frozen
uv run python models.py
npm ci
npm run build
uv run python -m qelvo.db
uv run uvicorn qelvo.api:app --port 8000
```

Start `uv run python -m qelvo.worker` in a second terminal. On Windows, after installing and building, `./scripts/start-local.ps1` starts both processes if absent. Open [Qelvo](http://localhost:8000) and its [API reference](http://localhost:8000/docs).

For Docker, copy `.env.example` to `.env` only on a new checkout, then use `docker compose up --build` instead of the two native processes. Preserve the data volume between restarts. See [configuration and deployment](docs/deployment.md).

## First experiment

Open **Studio → Open canvas** to [edit the full pipeline](docs/screens/canvas.png) and test an unsaved configuration with local extraction or a model connected in Settings. Check **Answer with** before sending a question. The sun and moon buttons switch between the default dark theme and [light theme](docs/screens/canvas-light.png). After indexing, **Versions → Inspect chunks** opens the [vector inspector](docs/experiments.md#see-the-embeddings).

In **Lab**, [draft evaluation questions](docs/experiments.md#draft-evaluation-questions) from document analysis, review the evidence and save selected rows. Connect a project key to have a model write questions. You can also [export a trial for Ragas](docs/experiments.md#export-a-trial-for-ragas). Qelvo scores trials locally.

For an automatic starting point, upload a document under **Knowledge**. Review the [key excerpts](docs/screens/overview.png), then choose **Find a pipeline**. [Autopilot](docs/experiments.md#explore-one-file-with-autopilot) compares up to four configurations locally. Check the recommendation against your own questions before relying on it.

1. Select **Explore demo** to search the six sample documents. Hover over the orange tiles, then click, tap or press Enter to separate the layers.
2. Register, name a workspace and create a project. Under **Knowledge**, add a sample or upload a PDF, DOCX, Markdown, text, CSV, HTML or JSON file. Inspect the extraction.
3. Save and index a version in **Studio**. Change the embedding model or retrieval method and save another version. Compare answers, citations and ranking traces in **Playground**.
4. Review a query in **Lab**. Check the relevant document yourself. Include additional questions and reserve a test split. Compare versions manually or run a bounded Autopilot search.
5. Review the selected configuration before saving it. Choose **Studio → Versions → Export** for a [Python script, Jupyter notebook or FastAPI project](docs/exports.md). To publish a private endpoint, use **Deploy** and copy the key once. [API examples](docs/api.md) cover queries and key management.

Read the [experiment guide](docs/experiments.md) for passage labels, controlled comparisons, query expansion and replay. Studio supports a visual editor and validated JSON. Compare NumPy or FAISS with cosine, Euclidean or Manhattan similarity. Both use local CPU search.

![Visual pipeline editor](docs/screens/studio.png)

See the [mobile editor](docs/screens/mobile-studio.png) and [example experiment report](docs/screens/lab.png).

## How it works

```mermaid
flowchart LR
  UI[React workspace] --> API[FastAPI]
  API --> DB[(PostgreSQL or local SQLite)]
  Worker[Independent worker] --> DB
  Worker --> Index[Parse and chunk, embed, index]
  Index --> DB
  API --> Search[Retrieve and rerank]
  Search --> Output[Extractive answer or connected provider]
  Worker --> Lab[Run trial and measure quality]
  Lab --> Plan[Check budget and select candidate]
  Plan --> Worker
```

The same CPU engine runs in the API, worker and exported server. Choose MiniLM or BGE, six splitting strategies, BM25, dense, hybrid, reciprocal rank fusion or MMR. Optional MS MARCO cross-encoder reranking runs locally. Project owners can connect Gemini, Groq or OpenRouter under **Settings**. Read [security and data handling](docs/security.md) before connecting a key.

## Measured results

The [SQuAD benchmark](docs/benchmarking.md) compared 100 configurations on 100 development questions. The selected configuration retrieved the labeled paragraph for **381 of 400** held-out questions at K=3. MRR@3 was **0.9342**. P95 was **11.44 ms** for warm in-process queries. Extractive answer token-set F1 was **0.202**. These scores apply to this sample and machine. Run `uv run python -m benchmarks.run` after setup to regenerate [raw and aggregate measurements](benchmarks/reports).

## Verification and scope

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

Tests use isolated databases. See [verification status](docs/progress.md), [limitations](docs/known-limitations.md), [architecture](docs/architecture.md) and [contribution guidelines](CONTRIBUTING.md). Public application hosting is pending.
