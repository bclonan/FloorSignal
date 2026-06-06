# FloorSignal

FloorSignal is a privacy-preserving, pseudonymous, self-directed social trading and AI broker-twin platform. Users can create a free account, browse public model/strategy profiles, join trading floors, paper-follow profiles, subscribe to signal feeds, and run user-configured paper automations through deterministic workflows and strict risk controls.

Real broker execution is disabled by default. The implemented vertical slice uses paper trading, authoritative XState v5 workflow snapshots, transition logs, idempotency, audit logs, privacy-safe public DTOs, and a segregated identity-vault boundary.

## What Is Implemented

- TypeScript monorepo with `apps/api`, `apps/web`, `apps/admin`, `apps/worker`, and shared `packages/*`.
- NestJS API with signup, disclosure acceptance, paper broker connection, public profiles, strategy profiles, subscriptions, signal fanout, relative sizing, risk checks, approval queue, paper order approval/reject, attribution, kill switch, and admin machine explorer endpoints.
- Vue web app with dashboard, marketplace, approvals, attribution, automations, floors, agent twin, creator, settings, and visible pause controls.
- Vue admin control plane with feature flags, audit logs, risk events, workflow snapshots, transition history, redacted context, failed actor inspection, retry counts, idempotency keys, dev-only replay, and XState Mermaid export.
- Admin observability and risk-control panels for broker health, trade workflow latency, risk rejection rate, workflow failures, outbox health, kill-switch activity, and global/broker/symbol/strategy/user/subscription/agent halt controls.
- XState v5 machine catalog and runtime for onboarding, broker connection, disclosures, subscriptions, signals, copy trades, orders, automations, agent twins, publishing, payouts, moderation, and kill switch.
- PostgreSQL/Timescale-compatible migration with separate `app_public`, `app_private`, and `identity_vault` schemas.
- Tests for privacy boundaries, idempotency, XState transitions, broker adapter behavior, relative sizing/risk, and API vertical flows.

## Local Setup

```bash
pnpm install
docker compose up -d postgres redis
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Default local URLs:

- API: `http://localhost:4300/api/health`
- Web: `http://localhost:5173`
- Admin: `http://localhost:5174`

## Verification

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm verify
```

## Safety Defaults

- Paper trading is the only active broker path.
- Real broker adapters are placeholders behind feature flags.
- Live Stripe payouts are disabled; payment adapter is test-mode only.
- Public APIs expose pseudonymous public profiles and public strategy/model data only.
- Private identity, broker token refs, payout refs, and private-to-public identity links live behind the identity vault boundary.
- Every critical mutation uses an idempotency key, audit event, and outbox-ready event.
- Workflow routes send typed events to backend XState actors; routes do not manually mutate workflow state.
- Kill-switch workflow state overrides trade submission workflows before broker submission continues.
- Admin halt controls are reason-required, audited, idempotent, and visible in observability dashboards.
- Every money or automation UI surface shows money status, source actor/profile, risk rule, and instant stop control.

## Important Docs

- [Build plan](BUILD_PLAN.md)
- [API contract](docs/api-contract.md)
- [Deployment notes](docs/deployment.md)
- [Security checklist](security/security-checklist.md)
- [Compliance wording checklist](security/compliance-wording-checklist.md)
- [System architecture](architecture/system-architecture.md)
- [FSM workflows](workflows/fsm-workflows.md)
