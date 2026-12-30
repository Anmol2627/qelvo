# Verification ledger

## Local checks · 2026-12-30

### Experiment Studio update

- 17 pytest tests and six Chromium tests passed on isolated databases. Ruff checks, formatting, mypy, npm lint and the production build passed.
- Compared a MiniLM hybrid pipeline and a BGE dense FAISS pipeline on the same sample in Playground. Both answered the shipping question correctly. The downloaded report retained both configurations, matching source versions and the expanded query trace. Checked the comparison at 390 pixels.
- Restarted the local server and worker. Confirmed the local settings endpoint reported the new vector settings and that all three JavaScript and CSS assets returned HTTP 200.
- Parsed generated PDF and DOCX examples, checked heading and table order, and ran local Tesseract on an image-only English PDF. Verified normalized vector scores across FAISS and NumPy for three metrics, local query expansion, passage-level labels, CSV imports and independent FAISS export execution.
- Changed a document after a run and replayed its original version. Confirmed unrelated accounts cannot preview another project's source, reference its labels or replay its experiments. Verified deployment aggregates without query text and exercised generation and disconnection with a simulated provider.
- Chromium exercised the editor on desktop and a 390-pixel viewport, rejected an invalid JSON configuration, ran a three-metric sweep and replayed the saved trial configurations. [Studio](screens/studio.png) and [Lab](screens/lab.png) show test data. The single-question browser scenario verifies workflow only.

### Earlier local checks

- Python 3.12 and Node 22. All eight pytest tests passed. Ruff lint and format checks, mypy, npm lint and the production build passed. Automated tests used isolated databases.
- The API checks covered two accounts, project isolation, worker lease recovery, ingestion, CPU embeddings, cited answers, project cleanup, credential permissions and standalone export. The provider permission test used a simulated model list. Disabled model padding and truncation after the first short-document test exposed empty chunks.
- All five Playwright tests passed in Chromium. The suite exercised the sample query and sources at 1440 and 390 pixels, hover and keyboard controls, touch with reduced motion, local registration, indexing, querying, evaluation, deployment, revocation and returning to a saved project after signing in again.
- A previous build requested a missing workspace script after login. The workspace now loads with the main bundle and local builds retain previous assets. Confirmed all six mobile tabs fit in the [390-pixel view](screens/mobile-settings.png). The local page returned HTTP 200 on port 8000 with the worker running.
- Docker Compose configuration validated. An earlier local image build passed an English scanned PDF and sample inference check. The latest interface was tested with the native build.
- [Benchmark results](benchmarking.md) cover local retrieval and extractive answers only.

## Hosted checks

- Supabase reported email authentication enabled with confirmation required. Applied the initial schema twice, confirmed row-level security on all nine tables and checked anonymous access restrictions. A signed-in session reached the account and workspaces endpoints. Automated tenant checks used local test accounts.
- Gemini and Groq returned model listings. No live generation was attempted.

## Next verification

Public deployment is deferred. Before publishing, measure API and worker memory on the chosen host and address continuous worker polling for sleeping services. Verify email confirmation and any enabled OAuth callbacks end to end, then run the [deployment checks](deployment.md). Live generation and hosted account deletion remain unverified.
