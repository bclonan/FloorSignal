# FloorSignal Build Plan

## Current Repo Understanding

The repository is a product and architecture build pack, not an implemented application. It contains product specs, UX guidance, architecture notes, starter SQL/types, workflow notes, and Codex prompts. There is no monorepo package structure, API, frontend, worker, migrations directory, tests, or local runtime configuration yet.

The existing specs already establish the right direction: paper trading first, broker adapters, relative sizing, idempotent workflows, audit logs, disclosure gates, and visible pause controls. The main gaps are implementation, pseudonymous identity segregation, deterministic XState v5 machines, production-style security boundaries, tests, and runnable local developer workflow.

## Final Target Architecture

- Use a TypeScript-first monorepo with `apps/api`, `apps/web`, `apps/worker`, `apps/admin`, and shared packages under `packages/*`.
- Use NestJS for the API, Vue 3/Vite/Pinia/Tailwind for web and admin, XState v5 for lifecycle control, PostgreSQL/Timescale-compatible migrations, Redis-ready idempotency/rate-limit abstractions, and OpenTelemetry-ready observability hooks.
- Keep routes thin: route -> session scope -> authorization -> service -> XState workflow -> risk/disclosure/privacy controls -> adapter/outbox/audit.
- Use hexagonal boundaries for broker, payment, identity vault, market data, notification, and LLM adapters. Paper broker is the only enabled broker by default.
- Real trading is disabled by default and requires feature flags, accepted disclosures, broker permission, risk approval, persisted workflow intent, idempotency, and audit logging.

## Data Model, Privacy, and Security Gaps

- Split public and private identity data. Public APIs use `publicProfileId`, display handle, avatar, profile stats, badges, and delayed or aggregated performance data only.
- Move email, legal identity, broker tokens, payout references, tax/KYC references, device/IP fingerprints, and profile-to-identity mappings into private vault tables and modules.
- Prevent normal application queries from joining public profiles to private identity. Identity access must go through a vault adapter and write identity access audit logs.
- Add idempotency keys, machine snapshots, transition logs, outbox events, feature flags, disclosure documents, risk events, moderation reports, and admin actions.
- Add forbidden-language checks for UI/product strings and docs to avoid personalized advice or performance guarantees.

## XState Machine Inventory

Implement typed XState v5 machines in `packages/machines`:

- onboarding, brokerConnection, disclosure, subscription, tradeSignal, copyTrade, orderLifecycle, automation, agentTwin, creatorStrategyPublish, payout, moderation, killSwitch.
- Each machine has typed context/events, guards, pause/failure/final states, sensitive-context redaction helpers, snapshot serialization, transition audit helpers, and tests for valid/invalid transitions.
- Backend workflow state is authoritative. Frontend machines may manage presentation state only.

## API and UI Gaps to Build

- API routes: health, signup/session bootstrap, public profiles, disclosure acceptance, paper broker connection, strategy creation/listing, subscription activation/rules, trade signal creation, copy-trade proposal, trade approval/reject, paper order lifecycle, portfolio attribution, kill switch, admin audit/risk/machine explorer.
- UI screens: landing, signup/login, onboarding/guided setup, dashboard, marketplace, strategy profile, subscribe/rules, approval queue, floors/leaderboards, portfolio attribution, automations, agent twin, creator studio/revenue, settings/privacy/billing/brokers, admin controls, audit logs, XState machine explorer, emergency kill switch modal.
- Every trading or automation screen must show money impact, source actor/profile, risk rule, and instant stop control.

## Test Plan

- Unit: relative sizing, risk engine PASS/BLOCK/REQUIRE_APPROVAL, idempotency replay, privacy redaction, authorization policy, forbidden wording checks.
- Machine: valid/invalid transitions for required XState workflows, snapshot redaction, transition audit events.
- API/contract: public APIs do not expose private identity fields; broker tokens never reach frontend; kill switch blocks order submission; duplicate idempotency keys replay safely.
- UI: Playwright smoke for landing, dashboard, marketplace, approvals, admin risk controls, and no forbidden language.

## Local Run Instructions

- Install dependencies with `pnpm install`.
- Start local infrastructure with `docker compose up -d postgres redis`.
- Run migrations/seeds with `pnpm db:migrate` and `pnpm db:seed` after a persistent database adapter is wired; the first vertical slice also supports in-memory demo state for fast local API/UI checks.
- Run `pnpm dev` for API, web, worker, and admin development servers.
- Run `pnpm test`, `pnpm typecheck`, and `pnpm build` before shipping.

## Ordered Implementation Phases

1. Create the monorepo, package configs, environment examples, Docker Compose, and initial build scripts.
2. Implement shared domain types, contracts, config, security/privacy helpers, observability, idempotency, audit, outbox, risk, adapters, payments, and XState machines.
3. Implement NestJS API vertical slices for signup, pseudonymous profiles, disclosures, paper broker, strategies, subscriptions, signals, copy-trade/risk/order flow, kill switch, and admin explorer.
4. Implement Vue web/admin screens and components that exercise the core workflows with privacy-safe DTOs and non-advisory language.
5. Add migrations, seed data, docs, tests, and verification scripts.

## Acceptance Criteria

- The app runs locally with API, web, worker, and admin packages.
- A user can sign up, receive a pseudonymous public profile, accept disclosures, connect a paper account, subscribe in paper mode, receive a strategy signal, calculate a relative order, run risk checks, approve/reject, and see a paper order lifecycle and portfolio attribution.
- Creator and strategy flows use pseudonymous public profiles only.
- Private identity data is stored behind a vault boundary and never appears in public APIs, creator dashboards, leaderboards, analytics exports, or normal logs.
- XState workflow snapshots and transitions are persisted or persistable through typed abstractions and covered by tests.
- All critical mutations use idempotency keys, audit logs, and outbox events.
- Real broker execution and live payouts remain disabled unless explicit production feature flags and control checks are present.
