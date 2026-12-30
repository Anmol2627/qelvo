# Configuration and deployment

For local use, keep the defaults or create a Git-ignored `.env` using the example. The API and worker must share the same database. A local optional `.env.supabase` is loaded after `.env` without overriding existing variables. Compose reads only `.env`. Never supply local test-provider credentials to a deployment.

## Shared environment

- Set HOSTED=true on an internet-facing server. Use a dedicated PostgreSQL database with TLS, DATABASE_URL in postgresql+psycopg format, an HTTPS PUBLIC_ORIGIN, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Encode special characters in the password. The Supabase direct host may require IPv6. Check the network before connecting.
- Configure email confirmation and allowed redirects in Supabase for the exact origin. Enable GOOGLE_OAUTH=true only with the Google provider configured. SUPABASE_SERVICE_ROLE_KEY is optional and used server-side for account deletion.
- Set QELVO_KEYS to a private Fernet key generated using `uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`. Keep backups outside the database. See [key rotation](security.md).
- Set UPLOAD_MB for the individual upload cap. The default is 5. Back up the database and encryption key before updates.

## Docker host

Install Docker Compose, clone the repository, configure secrets outside Git and run `docker compose up -d --build --wait`. The API listens on loopback port 8000. Terminate HTTPS at a trusted reverse proxy and enforce body and request limits there. Run a single worker initially. Verify `docker compose ps`, review logs, then test registration, confirmation, upload, indexing and a cited query. Verify a deployment with its key, revoke it and confirm rejection. Keep the previous Git revision and a database backup for rollback.

The optional manual GitHub workflow expects the repository on the server at /srv/qelvo. Configure a protected production environment with SSH_TARGET, SSH_PRIVATE_KEY and SSH_KNOWN_HOSTS secrets and PUBLIC_ORIGIN as a variable. Only dispatch for a verified main revision. This workflow has not been exercised on a public host.

## Free preview limits

[Railway Free](https://docs.railway.com/pricing/free-plan) and its new-account trial have distinct usage limits. Check the plan page again before deployment. A continuously polling worker may keep a free service awake. Measure peak memory for the actual workload, including OCR and optimization. A local single-query memory check cannot establish capacity under concurrency. Keep the public deployment pending until the host, limits and authentication callbacks have been verified.
