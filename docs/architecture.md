# Architecture
The React workspace and FastAPI share an origin. The API validates sessions and resolves membership before accessing projects. SQL holds private source bytes, extracted pages, immutable versions, experiment snapshots, job leases and deployment counters. The worker polls independently of browser sessions. The CPU engine is shared by the worker, API and standalone export.
