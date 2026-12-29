# Exported Qelvo pipeline
Install Python 3.12 and uv. Use the original versions named in sources.json under documents/. Models and indexes are rebuilt. Set SERVING_KEY to a fresh random secret in .env. For external generation also set PROVIDER_KEY. Keep both files and all documents private.
Run uv sync --frozen, uv run python models.py, uv run python ingest.py, then uv run python smoke.py "What is the return policy?" or uv run uvicorn server:app. POST /query with Authorization Bearer and a JSON query string field.
For Docker, build before adding private files, then mount sections.json at /app/sections.json and use --env-file .env. Use TLS and rate limits before exposing this service. Scanned PDFs need Tesseract during ingestion.
