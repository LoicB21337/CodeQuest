# CodeQuest API Phase 1

Phase 1 challenge execution requires the following environment variables:

- `RUNNER_URL`: base URL of the external isolated runner. The API calls
  `POST <RUNNER_URL>/v1/executions`.
- `RUNNER_SECRET`: dedicated bearer secret sent by the API as `Authorization:
  Bearer <secret>`.
- `RUNNER_TIMEOUT_MS`: optional request timeout, from 100 ms to 120000 ms
  (default 10000).
- `HIDDEN_TESTS_ENCRYPTION_KEY`: required AES-256-GCM key. Use exactly 32 raw
  bytes encoded as base64 or exactly 64 hexadecimal characters.
- `AUTH_FINGERPRINT_SECRET`: required for submission and existing auth
  idempotency fingerprints.

Hidden tests are encrypted before Prisma persistence and are decrypted only
inside the API to build the runner request. Public, admin-list, and submission
responses never return hidden tests or reference solutions. If runner
configuration is missing, the runner errors, times out, or returns invalid
data, submission routes return HTTP 503 and never execute code locally.

For an all-tests-passing submission, the score is `basePoints + round(perfMax *
factor)`, where the CPU median is the median of five runner measurements and
the ±5% tolerance is applied to the optimal and maximum bounds:
`effectiveOptimal = optimalCpuMs * 0.95`,
`effectiveMax = maxCpuMs * 1.05`, and
`factor = 1 - (median - effectiveOptimal) / (effectiveMax -
effectiveOptimal)` clamped to `[0,1]`. Values at or below the optimal bound
receive the full performance bonus; values at or above the maximum bound
receive zero performance bonus. If any test fails, the score is 0.

## Account deletion and score retention

When deletion is requested, leaderboard names immediately become
`Joueur supprimé` and score rows remain linked to an opaque player ID rather
than an account UUID. After the 30-day grace period, the scheduled purge
anonymizes the account identity, revokes credentials and sessions, removes
submission/source data, and rekeys preserved best-score rows to a fresh opaque
player ID. The purge uses a database transaction and never deletes score history
through a user foreign-key cascade.
