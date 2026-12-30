# Remaining limitations

- Public hosting, production email and OAuth callbacks, hosted account deletion, load testing and live provider generation require separate verification.
- SQLite is for local development. The initial idempotent schema bootstrap does not support arbitrary future schema changes. PostgreSQL tenant isolation depends on backend authorization. Original bytes and vectors use SQL storage. There is no separate object store or pgvector index.
- NumPy and FAISS Flat search are bounded to 1,500 chunks per index. Vectors are persisted in SQL. There are no external pgvector, Qdrant or Chroma connections. Source extraction has format-specific limits. OCR needs Tesseract and was smoke-tested with an English synthetic scan. PDF layout hints are heuristic and images are counted without visual interpretation. Only new uploads receive the additional metadata. No URL crawling is enabled.
- Studio provides a fixed-stage visual editor. Arbitrary graph editing and streaming generation are unavailable. Autopilot uses local extractive evaluation, deterministic proposals and an Extra Trees surrogate. Runtime stops are checked between trials. It does not optimize live provider cost. Lexical metrics do not validate semantic faithfulness.
- The worker polls SQL and may keep a sleeping host active. Request limits are process-local. Parser isolation, distributed quotas, backup and recovery drills and independent security review remain production work.
- No compliance, uptime or general accuracy guarantee is implied.
