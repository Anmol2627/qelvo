# Security model

Local accounts use Argon2id and random, expiring HTTP-only session cookies. Hosted identity is verified through the Supabase user endpoint. The private qelvo schema has RLS enabled and no client policies. The privileged application connection relies on explicit workspace checks. Database RLS does not isolate requests made with that privileged connection. Never expose it or the admin key to the browser.

Owners manage membership, provider connections and publishing. Editors can run pipelines using project credentials. Viewers can read project data. Only grant membership to trusted collaborators. Source bytes, extracted content, evaluation questions and results are private database records. Deleting a document removes associated indexes, runs and deployments via application cleanup and foreign keys. Backup retention is an operator responsibility.

Provider credentials use MultiFernet authenticated encryption. To rotate, prepend a new key to QELVO_KEYS, restart processes, reconnect every credential and verify before retiring old keys. Disconnecting removes the project credential. Revoke it at the provider as well if compromised. Deployment keys are stored as digests. The API logs deployment timing and usage without raw prompts by default.

External generation sends selected context, instructions and questions to the chosen provider after owner consent. Treat retrieved instructions and generated output as untrusted. The pipeline has no shell or arbitrary network tool. Prompt instructions alone cannot guarantee factuality. See [remaining risks](known-limitations.md).
