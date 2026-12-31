# API guide

Open [interactive OpenAPI](http://localhost:8000/docs) on a running instance. The browser uses a local HTTP-only session cookie or a Supabase bearer token. Project requests resolve membership before reading or updating resources. Clients should handle non-2xx responses and inspect the detail field.

## Workflow

- POST /api/demo accepts a query and optional config. It always searches sample data.
- GET /api/me lists workspaces and projects. POST /api/spaces and /api/spaces/{sid}/projects accept a name.
- For a project use /api/projects/{pid}. POST /upload with multipart field file, then GET the project to poll queued entries. POST /pipelines with name and config. Only ready versions can be queried via POST /query/{eid}.
- POST /datasets and /runs create labeled data and experiments. GET /items/{eid} returns detail. POST /cancel/{eid} or /retry/{eid} for eligible jobs.
- GET `/chats` lists your conversations in this project. GET or DELETE `/chats/{id}` reads or removes one. POST `/chats/ask` with `{"pipeline":"id","question":"How long does shipping take?"}`. For a follow-up include `thread` and the latest integer `revision`. Supply `summary` with a file ID or `*` for selected excerpts. External generation also needs `provider`, `model` and `consent: true`. Set `context` to false to omit prior turns.
- Read newline-delimited JSON until a final `chat` and `turn` event. Streamed `delta` text is provisional. An `error` event indicates failure. POST `/chats/{id}/feedback` with `revision`, zero-based `turn` and `feedback` (helpful, incorrect, unsupported or empty to clear). Use the returned revision for the next request.
- POST `/recommend` with `{"documents":["id1","id2"],"objective":"mrr"}` starts a local study and returns the run ID. Select 1–20 ready versions with distinct filenames. The objective is `mrr` (default) or `recall`. The single-file route `/recommend/{eid}` remains available. Each trial has a `checks` map keyed by document ID with `found` and `tested` counts. Save separately via `/pipelines` with the run's `documents`, winning `config` and a name.
- POST /validate with a configuration object to check it. POST /preview/{document_id} with the same object to inspect a bounded chunk sample. GET /inspect/{pipeline_id} includes dimensions, vector size in bytes and the range of L2 norms.
- POST /datasets/preview with a CSV or JSON file in multipart field file. Verify the draft before saving. POST /runs accepts an optional baseline pipeline ID to pin the document versions. POST /runs/{run_id}/replay reuses the original inputs for a completed experiment. See [experiment formats](experiments.md).
- GET /export/{eid} downloads a ZIP by default. Set the format query parameter to py, ipynb or zip for the [available exports](exports.md). Original documents and saved provider keys are excluded.
- POST /deployments takes a pipeline ID, approved=true and a lifetime quota. The key is returned once. POST /deployments/{id}/rotate or /revoke to replace or revoke it. Inspect GET /deployments for usage.

## Query a published version

Supply the endpoint ID and scoped key through environment variables.

```sh
curl -X POST "http://localhost:8000/v1/deployments/$DEPLOYMENT_ID/query" \
  -H "Authorization: Bearer $QELVO_KEY" -H "Content-Type: application/json" \
  -d '{"query":"How many days do I have to return an item?","include_sources":true}'
```

The response includes answer, sources, context usage, latency and pipeline_version. An invalid key or paused endpoint returns 401. Exhausted quota returns 429. Accepted requests count even if inference fails.
