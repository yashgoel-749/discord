# Respond to a request flood

1. Open the Relay project in Vercel and select **Firewall**. Review blocked traffic, request volume, and affected paths.
2. If traffic is an attack, open **⋯** and select **Enable Attack Mode**. Choose 1, 6, or 24 hours. Attack Mode is available on all plans and challenges visitors. Check that normal users can still sign in.
3. Review Neon connection usage and compute, Vercel function errors and usage, and LiveKit usage. Set usage alerts and spending controls where your plans support them.
4. If `429` responses affect legitimate users, inspect shared networks and proxy configuration before raising quotas. Follow `Retry-After` rather than retrying continuously.
5. If `503` responses persist, investigate database capacity, lock waits, and upstream failures. Do not disable admission limits to mask overload.
6. After traffic settles, disable Attack Mode if needed and verify login, chat, presence, and voice with a small number of requests.

Do not flood-test production. Run `npm run build`, then `npm run test:integration` for isolated quota and recovery checks. Run `npm run test:voice` with test-appropriate LiveKit credentials for real media checks.

Apply `db/004_request_limits.sql` before deploying request protection. The migration is additive and rerunnable. Preserve the table when rolling back application code.

Attack Mode and custom firewall rules were not enabled by the application deployment. Review [Vercel Attack Mode](https://vercel.com/docs/vercel-firewall/attack-mode) before an incident. Keep passwords, session cookies, message content, and service secrets out of incident logs.
