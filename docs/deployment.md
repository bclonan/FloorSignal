# Deployment Notes

## Local

```bash
pnpm install
docker compose up -d postgres redis
pnpm db:migrate
pnpm db:seed
pnpm dev
```

## Required Environment

- `FLOORSIGNAL_DATABASE_URL`
- `FLOORSIGNAL_REDIS_URL`
- `FLOORSIGNAL_IDENTITY_VAULT_KEY_BASE64`
- `FLOORSIGNAL_REAL_TRADING_ENABLED=false`
- `FLOORSIGNAL_STRIPE_LIVE_ENABLED=false`

Production must source `FLOORSIGNAL_IDENTITY_VAULT_KEY_BASE64` from a secret manager. The key must decode to 32 bytes.

## Production Gates

- Real broker execution remains off until legal, compliance, broker-adapter, MFA, disclosure, risk, kill-switch, and observability reviews are complete.
- Live Stripe payouts remain off until payout identity vault controls, Connect onboarding, webhook idempotency, dispute handling, tax, and hold/clawback workflows are verified.
- `app_public`, `app_private`, and `identity_vault` must use separate database roles. Public read roles must not have access to `identity_vault`.
- Logs must route through a redaction layer before collection.
- Admin actions that halt trading, suspend strategies, force disclosure renewal, or touch identity-vault data require a reason and audit event.
- Durable workflow persistence must commit machine snapshots, transition logs, spans, failed actor events, kill-switch markers, and outbox intents in one database transaction.
- `machine_snapshots.context_json` must remain redacted unless a future encrypted workflow-vault store is introduced for sensitive context.
- `GET /api/admin/observability` should be wired to external dashboards before launch, including broker health, trade workflow latency, risk rejection rate, approval latency, copy-trade failures, subscription failures, payout failures, kill-switch activations, disclosure state, public profile reports, and outbox health.
- Admin halt controls must be exercised in staging for global, broker, symbol, strategy, user, subscription, and agent scopes.

## Release Checks

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm verify
```

Before launch, add persistent repository adapters for Postgres/Redis, OpenTelemetry exporter configuration, backup/restore jobs, incident runbooks, and external penetration testing.
