# Request protection limits

Relay limits API work before database admission, then applies shared PostgreSQL quotas across server instances. These controls reduce abuse. They do not guarantee availability during a distributed attack.

## Shared quotas

Each quota uses a one-minute window. Rejected requests return HTTP `429` and `Retry-After`.

| Work                                      | Limit | Shared by     |
| ----------------------------------------- | ----: | ------------- |
| API requests                              | 1,200 | Client IP     |
| Login and signup submissions combined     |    30 | Client IP     |
| Login submissions                         |    10 | Email address |
| Chat snapshots and voice rosters combined |   240 | Account       |
| Username availability checks              |    60 | Account       |
| Voice joins                               |    10 | Account       |

Better Auth also enforces its existing per-path limits, including five logins and three signups per minute per IP. Existing chat-command, friendship, and presence quotas remain independent of the new account quotas. All requests still share the network quota.

Quota keys use HMAC-SHA256 with `BETTER_AUTH_SECRET`, rather than storing raw IP addresses or emails in `api_request_limits`. Better Auth's own storage is separate. Cleanup removes at most 1,000 expired quota rows per minute per instance. Secret rotation starts new quota buckets.

## Early bounds

Each process admits at most 32 concurrent protected requests and eight per IP. Each IP has 120 burst tokens, refilling at 20 per second. The in-memory limiter tracks at most 4,096 addresses. Instance or tracking capacity returns retryable `503`. These bounds are per process, not deployment-wide.

Protected routes reject URLs over 2,048 characters, cookies over 8,192 characters, aggregate headers over 16,384 bytes, and bodies over 20,000 bytes. POST requests require JSON and the configured `APP_URL` origin. Encoded API paths are rejected. Body reads have a five-second deadline and release their reader on disconnect.

Database statements and idle transactions time out after ten seconds. Lock waits time out after three seconds. PostgreSQL cancellation, lock timeout, and connection-capacity errors return retryable `503`. Responses from protected handlers are private and not cached.

Voice rosters reuse completed results for 1.5 seconds and share concurrent lookups. The cache holds at most 128 communities. Every caller passes the current community-membership check before cache reuse. Remote lookups have a ten-second budget, with at most four participant lookups at once and SDK failover disabled. Unavailable channels remain marked unavailable rather than reporting invented members.

## Client IP trust

On Vercel (`VERCEL=1`), Relay uses `x-vercel-forwarded-for`. It ignores client-provided `x-forwarded-for`, `x-real-ip`, and `x-relay-client-ip`. Relay overwrites Better Auth's internal `x-relay-client-ip` header with the verified address.

Outside Vercel, forwarding headers are ignored unless `TRUST_REVERSE_PROXY=1`. That option trusts a single valid IP in `x-forwarded-for`. The reverse proxy must overwrite that header, and clients must not reach the application directly. Missing or invalid addresses share the `unidentified` bucket. Do not enable proxy trust on a directly exposed server.

People on a shared network can consume the same IP quotas. An additional proxy in front of Vercel can also combine users behind one observed address. See [Vercel request headers](https://vercel.com/docs/headers/request-headers).

## Remaining limits

Requests admitted to shared quotas still perform database work. Serverless instances multiply local capacity. Distributed bots, signup abuse, unbounded stored resources, and infrastructure costs need additional controls. Email verification, resource quotas, pagination, moderation, backups, and monitoring remain launch requirements.

Vercel provides [automatic DDoS mitigation](https://vercel.com/docs/vercel-firewall/ddos-mitigation) on all plans. Relay cannot confirm the project's current firewall settings. See [the attack runbook](attack-response.md) for dashboard actions.
