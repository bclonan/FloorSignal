# Implementation Prompts for Codex

## Prompt 1 — Repository Scaffold

Create a monorepo for FloorSignal with frontend, backend, shared types, database migrations, and docs. Use pnpm workspaces. Include Docker Compose for PostgreSQL, Redis, and local API. Add README instructions.

## Prompt 2 — Backend Domain Models

Implement the backend domain models and migrations using the database schema in `schemas/database-schema.sql`. Add typed DTOs, validation, repositories, and service skeletons. Include unit tests for repositories and DTO validation.

## Prompt 3 — Broker Adapter Pattern

Implement BrokerAdapter, PaperTradingAdapter, RobinhoodMcpAdapter placeholder, AlpacaAdapter placeholder, and InteractiveBrokersAdapter placeholder. PaperTradingAdapter should support account snapshots, positions, order preview, submit, cancel, and reconciliation. Ensure idempotency keys prevent duplicate orders.

## Prompt 4 — Risk Engine

Implement RiskEngine with checks for disclosure acceptance, subscription status, broker account status, symbol restrictions, asset restrictions, cash available, max position size, max daily loss, max trades per day, margin disabled, duplicate orders, market session, and slippage guard. Add tests for pass, reject, and requires_approval outcomes.

## Prompt 5 — Copy Trade Engine

Implement RelativeSizingEngine and CopyTradeEngine. Given a trade signal and subscription rule, calculate scaled user order size, clamp by risk rules, write proposed order, and emit events. Add tests with source and subscriber account examples.

## Prompt 6 — FSM Workflows

Implement finite state machines for subscription, order, automation, and agent twin. Each transition must be explicit, validated, audit logged, and idempotent. Add workflow tests for all valid and invalid transitions.

## Prompt 7 — Frontend App Shell

Build the Vue 3 app shell with sidebar, top bar, broker status pill, automation status pill, notifications, profile menu, and global Pause All Automations button. Use Tailwind and Pinia.

## Prompt 8 — Guided Setup and Onboarding

Build signup onboarding and guided setup screens. Include experience choice, risk profile, broker connection, automation mode selection, safety rules, disclosure checklist, and recommended next step.

## Prompt 9 — Strategy Marketplace and Profile

Build strategy marketplace with filters, cards, compare, subscribe, and paper-follow actions. Build strategy profile page with overview, performance, trades, risk, reviews, and disclosures tabs.

## Prompt 10 — Subscribe Flow and Automation Rules

Build the subscribe flow with tier selection, allocation, automation behavior, preview, disclosure gate, and activation. Build automation rules editor and subscription management cards.

## Prompt 11 — Trade Approval Queue

Build trade approval queue and trade detail modal. Show original signal, user scaled trade, risk impact, rationale, and actions: approve, reject, modify, pause strategy, block symbol.

## Prompt 12 — Trading Floors and Leaderboards

Build trading floors list, floor detail live feed, top strategies, active signals, members, discussion placeholder, pinned disclosures, and floor leaderboard. Build global leaderboards with filters.

## Prompt 13 — Portfolio Attribution

Build portfolio overview, positions, attribution, history, and risk tabs. Show P/L attribution by manual trades, strategy subscriptions, and agent twins.

## Prompt 14 — Agent Twin Builder

Build agent twin builder with identity, strategy behavior, rules, review policy, activate privately, publish as strategy, and save draft. Generate an agent policy JSON preview.

## Prompt 15 — Creator Studio and Revenue

Build creator studio, create strategy flow, verification step, pricing, disclosures, revenue dashboard, payout connection placeholder, and strategy management table.

## Prompt 16 — Admin Compliance Console

Build admin console for users, strategies, signals, compliance reviews, reports, payouts, risk events, and audit logs. Include approve, request changes, reject, suspend, and flag for legal review.

## Prompt 17 — Security and Abuse Tests

Add tests for auth bypass, cross-user access, duplicate idempotency key, disclosure bypass, risk rule bypass, unauthorized broker access, and emergency pause.

## Prompt 18 — Production Hardening

Add observability, structured logging, request/correlation IDs, rate limits, error boundaries, environment config validation, deployment documentation, and backup/restore notes.
