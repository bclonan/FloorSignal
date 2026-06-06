# FloorSignal API Contract

Base path: `/api`

All mutating routes accept `Idempotency-Key`. Authenticated routes require `x-floorsignal-user-id`. Admin routes also require `x-floorsignal-admin: true`.

## Public Routes

- `GET /health` returns service status and confirms real trading feature state.
- `GET /public/profiles` returns pseudonymous public profiles only.
- `GET /public/strategies` returns public strategy/model cards with pseudonymous creator handles.
- `GET /public/leaderboards` returns public ranking rows with no private identity fields.

## User Routes

- `POST /auth/signup` creates a private identity vault record and a pseudonymous public profile.
- `POST /disclosures/accept` records disclosure acceptance through the disclosure workflow.
- `POST /brokers/paper/connect` creates a paper broker account after disclosure acceptance.
- `GET /bootstrap` returns the authenticated workspace state.
- `POST /subscriptions` activates a paper-mode subscription with user-configured risk rules.
- `GET /approvals` lists pending paper trade approvals.
- `POST /orders/:orderId/approve` submits an approved paper order through the broker adapter.
- `POST /orders/:orderId/reject` cancels an approval task.
- `POST /emergency/pause-all` activates the user kill switch and pauses active subscriptions.
- `GET /portfolio/attribution` returns source attribution rows for the authenticated user.

## Creator Routes

- `POST /strategies` creates a public strategy/model profile under the caller's public profile.
- `POST /strategies/:strategyId/signals` creates a delayed public signal and fans out paper proposals to active subscribers.

## Admin Routes

- `GET /admin/state` returns audit logs, risk events, machine snapshots, transition logs, workflow failures, workflow spans, workflow inspector rows, and feature flags.
- `GET /admin/observability` returns dashboard-ready broker health, trade latency, risk rejection, workflow failure, outbox, disclosure, kill-switch, and active halt-control metrics.
- `POST /admin/halts` activates a global, broker, symbol, strategy, user, subscription, or agent halt. A reason is required and the action is audited.
- `POST /admin/halts/:haltId/resolve` resolves an active halt. A reason is required and the action is audited.
- `GET /admin/workflows` returns filtered workflow inspector rows. Supported filters are `userId`, `profileId`, `publicProfileId`, `strategyId`, `subscriptionId`, `orderId`, and `machineName`.
- `POST /admin/workflows/:workflowId/replay` replays dev-only safe events declared by the machine. It is blocked in production and rejects money-moving events.
- `GET /admin/machines/:machineName/mermaid` returns a Mermaid state diagram for the selected XState machine.

Admin workflow responses expose redacted machine context only. They do not include private identity records, broker credentials, payout account data, tax identity, exact location, IP address, or device fingerprints.

## Privacy Contract

Public responses may include `publicProfileId`, display handle, public badges, public bio, public strategy stats, risk level, strategy age, and delayed or aggregated signal data.

Public responses must not include legal identity, email, phone, address, tax identity, broker tokens, payout references, private identity IDs, fraud scores, IP addresses, exact location, device fingerprint, raw brokerage statements, or unredacted confirmations.
