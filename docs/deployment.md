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

### Render with Supabase

For a sample-only preview, set `QELVO_DEMO_ONLY=1` on a single free Docker web service. No database or provider credentials are needed in this mode. Only the built-in sample search and public settings are registered. Sign-in, uploads and project APIs are disabled. To upgrade that same service, add the secrets below, set `HOSTED=true` and `QELVO_EMBED_WORKER=1`, and set `QELVO_DEMO_ONLY=0` in the same deployment. The Blueprint link creates a new service, so skip it if one already exists.

[Deploy Qelvo to Render](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2FAnmol2627%2Fqelvo)

1. Sign in to Render with GitHub. Select the Hobby workspace and confirm the Blueprint lists one **Free** Docker web service. Leave billing upgrades off. The default region is Singapore. Use a region near your database where possible.
2. Under **Connect** in Supabase, choose **Session pooler** on port 5432. Set Render's `DATABASE_URL` to `postgresql+psycopg://postgres.PROJECT_REF:ENCODED_PASSWORD@POOLER_HOST:5432/postgres?sslmode=require`. Use the exact username and host Supabase shows. URL-encode the password once. [Render's Supabase guide](https://render.com/articles/how-to-connect-a-render-service-to-supabase-postgres) explains the IPv4 requirement.
3. Supply `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and a stable private `QELVO_KEYS` for this database. Keep these values in Render's secret settings. Never supply a Render API key, personal LLM keys or local database files to the running service.
4. After creation, add the actual HTTPS service URL to Supabase Authentication → URL Configuration → Redirect URLs. Check the Site URL used for confirmation mail. Keep local redirect URLs for development. Qelvo uses Render's external URL by default. Set `PUBLIC_ORIGIN` explicitly when switching to a custom domain.
5. Run **Verify Render preview** manually under GitHub Actions with the assigned hostname. This checks the landing page, hosted configuration and chat route. Then verify sign-in, upload, indexing, citations and deletion with sample data. New releases require a manual deploy.

The API starts a worker thread with `QELVO_EMBED_WORKER=1`. Use one server process and no separate worker for this preview. Database jobs survive restarts. A job interrupted during processing can wait for its five-minute lease to expire. [Render Free](https://render.com/docs/free) can sleep when inactive. Allow for a cold start and watch memory during indexing, OCR and optimization.

### Scheduled health check

[Qelvo health check](https://github.com/Anmol2627/qelvo/actions/workflows/health.yml) requests the public `/api/settings` route every ten minutes, starting four minutes past the hour. It also runs when its workflow file changes on main or when started manually. It checks for HTTP 200 and a JSON configuration, retries once after 15 seconds and fails if the API remains unavailable. It needs no credentials and does not run a model or check the database, login or worker.

This can reduce cold starts and consume most of a free workspace's monthly instance hours. Monitor usage in Render and disable the workflow in Actions if needed. [GitHub scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) can be delayed or skipped and public repositories can have schedules disabled after 60 days without activity. Allow for wake-up time before a demo.

[Railway Free](https://docs.railway.com/pricing/free-plan) and its new-account trial have distinct usage limits. Check the plan page again before deployment. A continuously polling worker may keep a free service awake. Measure peak memory for the actual workload, including OCR and optimization. A local single-query memory check cannot establish capacity under concurrency. Keep the public deployment pending until the host, limits and authentication callbacks have been verified.
