# System Architecture

## Recommended Stack

### Frontend
- Vue 3
- Vite
- Pinia
- Tailwind CSS
- TypeScript
- TradingView Lightweight Charts
- WebSocket client for live updates
- XState v5 for frontend presentation workflows only

### Backend
- NestJS on Node.js/TypeScript
- PostgreSQL
- TimescaleDB extension for time-series snapshots
- Redis for queues/cache/rate limits
- Redpanda or Kafka for event streaming
- Transactional outbox for durable side effects
- Stripe Connect for creator payouts
- XState v5 for deterministic finite state machines and actor orchestration

### Broker Layer
- BrokerAdapter interface
- PaperTradingAdapter default
- RobinhoodMcpAdapter feature-flagged
- AlpacaAdapter placeholder
- InteractiveBrokersAdapter placeholder
- XState v5 workflow snapshots and transition audit logs

## Key Services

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
- IdentityVaultService
- PrivacyBoundaryService
- IdempotencyService
- OutboxService
- WorkflowSnapshotService

## Adapter Pattern

All broker actions must go through a stable adapter interface.

```ts
interface BrokerAdapter {
  getAccount(scope: SessionScope): Promise<BrokerAccountSnapshot>
  getPositions(scope: SessionScope): Promise<Position[]>
  getOrders(scope: SessionScope): Promise<Order[]>
  previewOrder(scope: SessionScope, order: OrderIntent): Promise<OrderPreview>
  submitOrder(scope: SessionScope, order: ApprovedOrder): Promise<OrderSubmissionResult>
  cancelOrder(scope: SessionScope, brokerOrderId: string): Promise<CancelResult>
}
```

Rules:
- UI never calls broker directly.
- Broker credentials are encrypted and scoped.
- Real execution requires feature flag, accepted disclosures, active broker connection, and risk approval.
- Paper adapter is always available.

## Canonical Event Ledger

Every important action writes an append-only event.

Examples:
- user.created
- broker.connected
- disclosure.accepted
- strategy.published
- subscription.activated
- trade_signal.created
- order.proposed
- risk_check.passed
- risk_check.failed
- order.submitted
- order.filled
- automation.paused
- kill_switch.triggered

## Scoped Sessions

Every workflow receives a SessionScope object:

```ts
type SessionScope = {
  userId: string
  sessionId: string
  accountId?: string
  subscriptionId?: string
  strategyId?: string
  permissions: string[]
  disclosureVersion: string
  requestId: string
  correlationId: string
}
```

No service should act without scope.

## Idempotency

Every mutation requires an idempotency key.

Examples:
- `subscription.activate:{userId}:{strategyId}:{version}`
- `order.propose:{signalId}:{subscriptionId}`
- `order.submit:{approvedOrderId}`

Retries must not duplicate orders.

## Atomic Data Sets

Use atomic write boundaries:

### Subscription Activation Transaction
- subscription row
- rules row
- disclosure acceptance row
- audit event

### Trade Proposal Transaction
- trade signal read
- subscription read
- scaled order write
- risk check write
- notification write
- audit event

### Order Submission Transaction
- approval read
- risk recheck
- broker preview snapshot
- submission intent
- audit event

Actual broker submit may happen outside DB transaction but must update through idempotent workflow.

## Environments

- local
- dev
- staging
- production

Real broker execution is disabled outside production. In production, it still requires explicit secure feature flags, accepted disclosures, broker permission, active risk rules, XState workflow approval, RiskEngine approval, idempotency, atomic persistence, and audit logging.

## Privacy Boundary

Public-facing reads use `app_public` projections and expose pseudonymous profile IDs, display handles, public badges, strategy/model stats, and delayed public signal data only.

Private identity exists only in `identity_vault` for broker connection, payout, tax, fraud, account recovery, compliance, legal requests, and security. Normal app roles cannot join `app_public` data to `identity_vault` tables.
