# Codex Master Build Prompt

Build a production-grade platform named FloorSignal.

FloorSignal is a verified social trading and AI broker-twin marketplace. Users can sign up free, browse verified trading profiles, join virtual trading floors, create private/public agent twins, subscribe to strategy profiles, and optionally copy trades using relative bankroll sizing with strict risk controls.

## Stack

Frontend:
- Vue 3
- Vite
- TypeScript
- Pinia
- Tailwind CSS
- TradingView Lightweight Charts

Backend:
- FastAPI or NestJS
- PostgreSQL
- TimescaleDB extension
- Redis
- WebSockets
- Temporal-compatible workflow abstraction
- Stripe Connect-ready payout model

Broker:
- BrokerAdapter interface
- PaperTradingAdapter default
- RobinhoodMcpAdapter feature-flagged
- AlpacaAdapter placeholder
- InteractiveBrokersAdapter placeholder

## Required Screens

1. Landing page
2. Signup and onboarding
3. Guided setup wizard
4. Dashboard
5. Strategy marketplace
6. Strategy profile
7. Subscribe flow
8. Automation/risk rules setup
9. Trade approval queue
10. Trade detail modal
11. Trading floors list
12. Floor detail live feed
13. Leaderboards
14. Portfolio overview
15. Portfolio attribution
16. Agent twin builder
17. Creator studio
18. Create strategy flow
19. Creator revenue page
20. Admin compliance console
21. Broker settings
22. Disclosures screen
23. Emergency pause modal

## Required Services

- UserService
- AuthService
- SessionScopeService
- BrokerConnectionService
- StrategyProfileService
- SubscriptionService
- TradeSignalService
- CopyTradeEngine
- RelativeSizingEngine
- RiskEngine
- OrderWorkflowService
- PerformanceMetricsService
- LeaderboardService
- ComplianceReviewService
- AuditLogService
- PayoutService
- NotificationService
- AgentPolicyService
- TradingFloorService

## Required Behavior

- Free signup
- Free browse/paper follow
- Paid subscription tiers
- Creator/platform revenue split
- Strategy versioning
- Verified performance metrics
- Trading floor communities
- Human, AI, and hybrid strategy profiles
- Agent twin builder
- Relative copy sizing
- Risk engine
- Approval-required mode
- Auto-copy simulation
- Live activity feed
- Emergency pause all
- Per-strategy pause
- Admin moderation
- Audit logging
- Disclosure gates

## Safety Requirements

Do not execute real trades by default. Implement paper trading first.

Real broker execution must require:
- Feature flag enabled
- Broker connection active
- Latest disclosure accepted
- Subscription active
- Risk engine passed
- Idempotency key generated
- Broker preview completed
- Audit event written

## Architecture Requirements

- Use adapter pattern for broker integrations.
- Use finite state machines for subscriptions, orders, automations, and agent twins.
- Use idempotency keys for all mutations.
- Use scoped sessions for all service calls.
- Use append-only event ledger.
- Use atomic DB transactions for state changes.
- Use typed DTOs and domain models.
- Include seed data.
- Include tests.
- Include README setup instructions.

## UI Design Requirements

Follow the included design guide:
- Limited actions per screen
- Always guide the next safe action
- Clear risk and money context
- Pause button visible on trading screens
- Clean enterprise fintech look
- Accessible and responsive

## Deliverables

Generate:
- Monorepo structure
- Backend app
- Frontend app
- Database migrations
- Seed data
- Tests
- Docker compose for local dev
- README
- Architecture notes
- Example environment files
- Broker adapter mocks
- Workflow tests
