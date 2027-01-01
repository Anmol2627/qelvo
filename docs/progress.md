# Verification ledger

## Local checks · 2027-01-01 · Scheduled API health check

Parsed the ten-minute schedule, manual trigger and empty token permissions. Ran the embedded script with simulated success, a loading page followed by recovery, a timeout followed by missing configuration, and malformed responses. Verified a maximum of two attempts. All 30 Python tests and eight browser tests passed against isolated databases. Ruff, mypy, frontend lint and the production build passed.

## Hosted checks · 2027-01-01 · Public settings endpoint

The workflow script executed locally against the public custom domain and received valid settings with HTTP 200 in 0.50 s. This checks the public API only. See [GitHub Actions](https://github.com/Anmol2627/qelvo/actions/workflows/health.yml) for runner results and schedule history.

## Local checks · 2027-01-01 · Ragas answer evaluation

Replayed all 400 held-out questions against the frozen Lab selection and verified every paragraph ranking. The second replay and Ragas 0.4.4 run reproduced the input bytes and all saved scores. Extracted answers included the first reference verbatim on 319/400 questions. Mean MiniLM similarity was 0.4020. Qelvo separately verified that each quoted answer appeared in its cited passage.

On the first 25 questions, locally generated Qwen2.5 0.5B responses included the reference 17 times and supplied valid citation numbers four times. Llama 3.2 1B scored three responses but rated a known contradiction and a supported answer identically on both judge metrics. Its ratings are unreliable. See the [protocol and scores](benchmarking.md#answer-evaluation-with-ragas).

Isolated Python 3.12 and Node 22 checks passed with 30 pytest tests including the optional Ragas dependency, Ruff formatting and lint, mypy, frontend lint, production build and eight Playwright tests. The Lab test initially targeted a hidden trial. The corrected test used the selected trial's file picker and verified mismatched input rejection, score display, the judge warning and mobile width.

## Hosted checks · 2027-01-01 · Ragas scope

No hosted deployment, third-party inference calls or production database access. Ragas runs on the user's machine. The browser displays a local scores file and does not persist the imported report.

## Local checks · 2027-01-01 · Paired retrieval benchmark

Measured on December 31 and verified on January 1. The [paired benchmark](benchmarking.md) used 100 tuning questions and 400 held-out questions from disjoint article groups. Six configurations completed 7,200 timed local queries over 500 SQuAD paragraphs. Ranks and quality scores repeated across three passes. Default hybrid Hit@3 was 389/400 versus 369/400 for dense search. Lab Autopilot covered complete annotated answers for 390/400 at a warm P95 of 45.75 ms. The paired 95% interval for its one-hit lead includes zero. No default changed.

Independently checked IDs, rankings, span counts and latency percentiles against the traces. Regeneration reproduced the summary and offline report byte for byte. Chromium exercised 36 metric and configuration combinations plus desktop, 390 px and 320 px layouts. Isolated checks passed on Python 3.12 and Node 22 with 26 pytest tests, Ruff format and lint, mypy, frontend lint, production build and eight Playwright tests.

## Hosted checks · 2027-01-01 · Benchmark scope

No hosted checks or provider calls were made for this benchmark. The timings exclude network and database access. Generated answer quality remains unmeasured.

## Hosted checks · 2026-12-31 · Custom domain

Render verified [qelvo.anmol2627.in](https://qelvo.anmol2627.in/) and reported revision 7a1602c live with the new public origin. Google and Cloudflare resolved the CNAME to the existing Render service. After certificate issuance and startup, Chromium confirmed TLS 1.3 and opened the registration and sign-in forms without page errors. HTTP redirected with 301. HTTPS returned 200 for the home page, assets and cited sample query. Anonymous account access returned 401. Supabase redirect settings and email confirmation remain unverified.

## Local checks · 2026-12-31 · Custom domain

Only documentation links and this ledger changed in the repository. No application code or local database changes were needed.

## Local checks · 2026-12-31 · Render release

- At revision 7a1602c all 24 pytest tests and eight Chromium tests passed using isolated SQLite databases. Ruff, mypy, npm lint and production build passed. With sample-only mode enabled, the only API paths were settings and demo. A direct visit to the sign-up hash exposed the sample landing page and the demo returned the 30-day policy.
- Restarted the local SQLite preview and worker. Verified the release assets and chat routes on localhost port 8000.

## Hosted checks · 2026-12-31 · Render release

- GitHub Verify succeeded at 7a1602c. Render validated a single free web service. Deployed the sample preview and then enabled the full app on the same [Render service](https://qelvo-tbnr.onrender.com/). The first hosted database connection failed authentication. After correcting the connection, Render reported a live release with the embedded worker enabled.
- Confirmed HTTPS 200 for the homepage, both scripts, CSS, settings and sample query. Sample-only mode was off. The public demo cited the 30-day policy. Chromium reached the registration and sign-in forms without page errors. Supabase reported email auth enabled. Unauthenticated account and project chat requests returned 401.
- No hosted user records or documents were created for testing. Email confirmation, signed-in project operations, live model generation, custom domain setup and load testing remain unverified.

## Local checks · 2026-12-31 · Chat and preview preparation

- All 24 Python tests and eight Chromium tests passed on isolated SQLite databases with Python 3.12 and Node 22. Ruff formatting and lint, mypy, npm lint and the production build passed.
- Checked cross-project denial, private history between editors, revision conflicts, answer feedback and cleanup on document deletion. The [three-file chat](screens/chat.png) returned two business days for express shipping and five for the standard follow-up. Checked highlighted source text, history after reload, deletion and the 390 px layout.
- Simulated provider streaming, consent, excerpt summaries and an interrupted response. Confirmed incomplete text did not enter history. Verified that the embedded worker processed a queued upload without a separate worker process.
- Refreshed the SQLite preview on localhost port 8000. The homepage, scripts and stylesheet returned HTTP 200. OpenAPI listed chat, question and feedback routes.

## Hosted checks · 2026-12-31 · Chat and preview preparation

Render deployment, container resource usage, the new hosted conversations table, auth redirects, live model streams and the manual preview workflow remain unverified. The Render Blueprint requests a single free web service.

## Local checks · 2026-12-31 · Guided multi-document builder

- Python 3.12.10 and Node 22.19.0. All 21 pytest tests and eight Chromium tests passed with isolated SQLite databases. Ruff, mypy, npm lint and the production build passed.
- Checked project isolation, repeated requests, conflicting versions, pending files, deletion and per-file scores. With 20 documents the first 20 of 24 generated checks covered all files. This checked sample selection only. The full four-trial browser run used the [three support files](screens/guided.png) and found the target passage in all 11 synthetic checks. That result measures retrieval on this example only.
- Confirmed a duplicate upload allows the remaining files to queue. Checked source selection through Studio, direct saving, reload, a shipping question with the first passage visible, keyboard collapse and clearing stale results. Reviewed desktop dark and 390 px light layouts.
- Restarted the idle local SQLite preview and worker. The page, both scripts and stylesheet returned HTTP 200 at localhost port 8000. OpenAPI listed both recommendation routes.

## Hosted checks · 2026-12-31 · Guided multi-document builder

No hosted database, hosted sign-in, live provider or deployment checks ran. Browser provider tests used a fixture.

## Local checks · 2026-12-31 · README walkthrough

- Python 3.12.10 and Node 22.19.0. Ruff lint, formatting, mypy, npm lint and the production build passed. All 19 Python tests and seven Chromium tests passed on isolated SQLite databases.
- A separate Chromium run uploaded the three [support examples](../examples/support) in one selection and checked each overview. Both MiniLM hybrid with NumPy and BGE dense with FAISS returned the expected answer and first citation for each of the three questions. The [comparison](screens/support-comparison.png) shows the recorder query. Timings vary between runs.
- Started the API and worker on a local SQLite preview database. The homepage, its two JavaScript assets and stylesheet returned HTTP 200 on port 8000. The demo returned the 30-day policy with a citation.

## Hosted checks · 2026-12-31 · README walkthrough

No hosted account, production database or live provider tests ran during this documentation update. Public deployment remains pending.

## Local checks · 2026-12-30 · Model answers and evaluation drafts

- Python 3.12 and Node 22. All 19 pytest tests and seven Chromium tests passed on isolated SQLite databases. Ruff lint, formatting, mypy, npm lint and the production build passed.
- A simulated project provider exercised key connection, model selection, grounded canvas generation and switching back to local extraction. Empty retrieval made no provider call. Request checks covered missing consent, an unavailable model and cross-project access.
- Generated three local questions from the sample guide. Checked the [evaluation assistant](screens/dataset-assistant.png), review and append, split editing, saving, a simulated model-written question, and fallback for invalid quotes. The browser test also checked the provider flow at 390 pixels.
- Downloaded and parsed a three-row Ragas JSONL trial export. API tests checked the captured response, reference evidence, retrieved passages, invalid trial number and another project's access. No Ragas score was calculated.
- Restarted the API and worker. The updated OpenAPI schema included draft consent, evaluation drafting and trial export. The homepage, scripts and stylesheet returned HTTP 200 at localhost port 8000. This supersedes the earlier local-only canvas behavior.

## Hosted checks · 2026-12-30 · Model answers and evaluation drafts

No live model calls, hosted user flows or public deployment checks were performed. Provider tests used isolated simulated responses. No user key or document was used for generation.

## Local checks · 2026-12-30 · Document studies, canvas and vectors

- Python 3.12.10 and Node 22.19.0. All 18 pytest tests and six Chromium tests passed against isolated SQLite databases. Ruff lint and formatting, mypy, npm lint and the production build passed.
- Tested upload excerpts, project isolation, duplicate study requests, four measured local configurations, cleanup and promotion to an unsaved Studio draft. On the short sample guide all four trials found the required passages at rank one. P95 latency decided the recommendation. This is a synthetic check with three queries.
- Checked dark and light themes at 390 and 1440 pixels and confirmed the selection survived reload. Corrected a mobile layout issue where the compact diagram collapsed. The browser test now checks the height and number of cards. Checked zoom, reset, a Top K change and a local cited answer in the [expanded editor](screens/canvas.png). Verified the [light editor](screens/canvas-light.png) and closing it with Escape.
- Checked single-chunk inspection and a [two-vector comparison](screens/vectors.png) including selection of dimension 384 by keyboard. Verified cosine similarity against the stored values, invalid comparison indices and cross-project denial. Preview queries run in memory. Tests covered document access checks and no newly saved pipeline after preview.
- Restarted the local API and worker. Confirmed the recommendation, draft query and vector endpoints in OpenAPI. The homepage, current scripts and stylesheet returned HTTP 200 on localhost port 8000.

## Hosted checks · 2026-12-30 · Document studies, canvas and vectors

No hosted account, hosted document study, external generation or deployment checks in this pass. Public deployment remains deferred.

## Local checks · 2026-12-30

### Navigation, pipeline comparison and downloads

- All 17 Python tests and six Chromium tests passed using isolated databases. Ruff, formatting, mypy, npm lint and the production build passed. The browser suite checked sidebar collapse and expansion, the mobile drawer, comparison of configuration differences, visual search passes and the three download choices.
- Executed an exported Python script and notebook cells in an isolated folder. Checked that the Python script rejects modified source files, both formats exclude a simulated provider credential, and an unrelated tenant cannot download either format.
- Used nbformat and nbclient to validate a generated notebook and execute it in a fresh Python kernel. Ran the standalone script with uv using its inline dependencies. Both returned the expected answer with BGE, FAISS, query expansion and local cross-encoder reranking. This test used one generated sample file and existing local model weights.
- Restarted the local API and confirmed the export parameter exposes zip, py and ipynb. The workspace page and its scripts and stylesheet returned HTTP 200. The checks above did not call an external generation service or deploy the application.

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
