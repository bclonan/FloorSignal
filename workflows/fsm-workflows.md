# Finite State Machines and Idempotent Workflows

The implemented machine catalog lives in `packages/machines`. Backend XState v5 machines are the authoritative source of lifecycle truth for broker connection, disclosure status, subscription activation, signal fanout, copy-trade proposals, order lifecycle, automation, payout state, moderation state, agent twins, creator publishing, and kill switch state. Frontend machines may manage presentation state only.

Routes do not mutate workflow state directly. A route calls a backend service, the service sends typed events to `WorkflowRuntime`, the runtime sends the event to the XState actor, and actors call services/adapters or emit outbox intents. Domain rows are updated around the accepted workflow transition, not as a replacement for it.

Implemented XState v5 machines:

- onboarding
- brokerConnection
- disclosure
- subscription
- tradeSignal
- copyTrade
- orderLifecycle
- automation
- agentTwin
- creatorStrategyPublish
- payout
- moderation
- killSwitch

Each machine has:

- Typed context and typed events.
- Guards for idempotency, retry allowance, kill-switch checks, and dev replay allowance.
- Actions for transition stamping, money movement audit marks, outbox intent creation, failure recording, and kill-switch activation.
- Actor names for workflow service, authorization, disclosure, risk, sizing, broker, paper broker, payment, identity vault, moderation, audit, outbox, notification, admin, and dev inspector work.
- Persisted XState snapshots and redacted snapshot records.
- Transition logs, observable failure events, and OpenTelemetry-shaped span records.
- Invalid and valid transition tests in `packages/machines/src/index.test.ts`.
- Mermaid state diagrams via `exportMermaid(machineName)` and `GET /api/admin/machines/:machineName/mermaid`.
- Sensitive context redaction before logging or admin display.
- Dev-only visual inspector/replay hooks gated by `FLOORSIGNAL_DEV_INSPECTOR_ENABLED` and disabled in production.

## Persistence Contract

`app_private.machine_snapshots`

- `workflow_id`
- `machine_name`
- `current_state`
- `context_json`
- `context_json_redacted`
- `version`
- `created_at`
- `updated_at`

`app_private.machine_transition_log`

- `id`
- `workflow_id`
- `machine_name`
- `from_state`
- `to_state`
- `event_type`
- `actor`
- `actor_name`
- `user_id`
- `public_profile_id`
- `correlation_id`
- `causation_id`
- `idempotency_key`
- `created_at`

The in-memory vertical slice stores the same record shape through `InMemoryWorkflowStore`; the SQL migration mirrors it for durable environments. `context_json` and `context_json_redacted` contain the redacted machine context in the current vertical slice, so sensitive fields are not written to normal workflow persistence.

## Atomicity and Retry Contract

`WorkflowRuntime.send` is the only backend entry point for critical lifecycle transitions. It evaluates the typed event against the XState machine, then commits the persisted snapshot, transition log, OpenTelemetry-shaped span, failed actor events, kill-switch markers, and transactional outbox intents inside a workflow-store transaction. The in-memory store supports rollback semantics for tests; a durable Postgres store must map the same operations to one database transaction.

Workflow retries are idempotent at two layers:

- Route/service mutations use request idempotency keys.
- The workflow runtime detects a previously committed transition for the same workflow event and idempotency key and returns that committed transition instead of reapplying it from the later state.

## Runtime Rules

- Critical routes send typed events to workflow services.
- Workflow services send typed events to XState actors.
- Actors call services/adapters through named actor handlers.
- External side effects use outbox intents before delivery.
- Retries preserve idempotency keys.
- Actor failures append observable failure events.
- Sensitive fields are redacted before snapshots, transition logs, spans, and admin output.
- Money-moving transitions carry actor name, user, public profile, correlation, causation, and idempotency metadata.
- Kill-switch override transitions cancel trade submission states before broker submission can continue.

## Admin Machine State Explorer

The admin app lists workflow instances, filters by user/profile/strategy/subscription/order/machine, shows current state, transition history, redacted context, failed actors, retry count, idempotency key, and copies Mermaid diagrams. Dev replay accepts only machine-declared replay events and rejects money-moving events.

## Subscription FSM

States:
- draft
- configured
- disclosure_required
- payment_required
- ready
- active
- paused
- risk_locked
- disconnected
- cancelled

Transitions:
- draft -> configured: user selects strategy and mode
- configured -> disclosure_required: user must accept latest disclosure
- disclosure_required -> payment_required: paid strategy selected
- payment_required -> ready: payment active
- ready -> active: broker or paper account ready
- active -> paused: user/admin pauses
- active -> risk_locked: risk engine blocks automation
- active -> disconnected: broker disconnects
- paused -> active: user resumes and checks pass
- any -> cancelled: user cancels

Idempotency key:
`subscription.transition:{subscriptionId}:{from}:{to}:{requestId}`

## Trade Signal Workflow

1. Creator or agent emits trade signal.
2. Validate strategy version is active.
3. Write trade_signal row.
4. Write event_ledger trade_signal.created.
5. Fan out to active subscriptions.

Idempotency key:
`trade_signal.create:{strategyId}:{sourceOrderRef || clientSignalId}`

## Copy Trade Workflow

1. Load subscription and rules.
2. Load user account snapshot.
3. Calculate relative order size.
4. Write proposed order.
5. Run risk checks.
6. If observe: record only.
7. If alert: send alert only.
8. If approval_required: create approval task.
9. If auto: start order workflow.

Idempotency key:
`copy_trade.propose:{signalId}:{subscriptionId}`

## Relative Sizing Algorithm

Input:
- source trade notional
- source portfolio value
- subscriber allocated capital
- subscriber risk multiplier

Formula:
`sourcePositionBps = sourceTradeNotional / sourcePortfolioValue * 10000`

`subscriberNotional = allocatedCapital * sourcePositionBps / 10000 * riskMultiplier`

Clamp by:
- max position bps
- cash available
- minimum order size
- excluded symbols
- asset restrictions
- daily loss limit

## Risk Check Workflow

Checks:
- user active
- disclosures accepted
- broker account valid
- trading enabled or paper mode
- subscription active
- strategy active
- asset allowed
- symbol not blocked
- enough cash
- max position size
- max daily loss
- max trades per day
- no duplicate open order
- market session valid
- slippage guard
- margin disabled unless enabled

Outputs:
- passed
- requires_approval
- rejected

Idempotency key:
`risk_check:{orderId}:{rulesVersion}`

## Order Workflow

States:
- proposed
- awaiting_approval
- approved
- risk_recheck
- previewed
- submitted
- partially_filled
- filled
- broker_rejected
- risk_rejected
- user_rejected
- cancelled

Rules:
- Recheck risk immediately before broker submission.
- Preview order before submit.
- Store broker response snapshot.
- Never submit same idempotency key twice.
- If network error occurs, reconcile using broker order status before retry.

Idempotency key:
`order.submit:{orderId}`

## Emergency Pause Workflow

1. User clicks Pause All.
2. Set all user automations to paused.
3. Optionally cancel pending unsubmitted orders.
4. Write kill_switch event.
5. Notify user.
6. Show resume checklist.

Idempotency key:
`kill_switch:{userId}:{requestId}`

## Agent Twin FSM

States:
- draft
- policy_generated
- private_active
- review_pending
- published
- suspended
- retired

Transitions:
- draft -> policy_generated
- policy_generated -> private_active
- private_active -> review_pending
- review_pending -> published
- published -> suspended
- published -> retired

## Atomicity Rules

Every workflow must write:
- domain row changes
- event ledger entry
- audit log entry

No direct broker action without prior persisted intent.
