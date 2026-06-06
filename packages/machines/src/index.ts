import { randomUUID } from 'node:crypto';
import { assign, createActor, fromPromise, setup, type Actor, type AnyStateMachine, type SnapshotFrom } from 'xstate';
import { nowIso } from '@floorsignal/domain';
import type { MachineSnapshotRecord, MachineTransitionRecord, SessionScope } from '@floorsignal/domain';
import { redactSensitive } from '@floorsignal/security';

export type MachineName =
  | 'onboarding'
  | 'brokerConnection'
  | 'disclosure'
  | 'subscription'
  | 'tradeSignal'
  | 'copyTrade'
  | 'orderLifecycle'
  | 'automation'
  | 'agentTwin'
  | 'creatorStrategyPublish'
  | 'payout'
  | 'moderation'
  | 'killSwitch';

export type WorkflowActorName =
  | 'workflowService'
  | 'authorizationPolicy'
  | 'disclosureGate'
  | 'riskEngine'
  | 'relativeSizingEngine'
  | 'brokerAdapter'
  | 'paperBrokerAdapter'
  | 'paymentAdapter'
  | 'identityVaultAdapter'
  | 'moderationService'
  | 'auditActor'
  | 'outboxActor'
  | 'notificationActor'
  | 'adminActor'
  | 'devInspector';

type GuardName = 'hasIdempotencyKey' | 'canRetry' | 'killSwitchInactive' | 'devReplayAllowed';

export interface WorkflowContext {
  workflowId: string;
  tenantId: string;
  aggregateType: string;
  aggregateId: string;
  userId?: string;
  publicProfileId?: string;
  correlationId?: string;
  causationId?: string;
  idempotencyKey?: string;
  retryCount: number;
  failureReason?: string;
  lastEventType?: string;
  lastActorName?: WorkflowActorName;
  lastMoneyMovingAuditAt?: string;
  killSwitchActive: boolean;
  failedActors: Array<{ actorName: WorkflowActorName; reason: string; at: string }>;
  auditTrail: string[];
  outboxIntents: WorkflowOutboxIntent[];
  observableFailures: ObservableFailureEvent[];
  devInspector: {
    enabled: boolean;
    safeReplayEvents: string[];
  };
  sensitive?: Record<string, unknown>;
}

export interface WorkflowInput
  extends Partial<Omit<WorkflowContext, 'retryCount' | 'auditTrail' | 'failedActors' | 'outboxIntents' | 'observableFailures' | 'devInspector'>> {
  tenantId: string;
  aggregateType: string;
  aggregateId: string;
  retryCount?: number;
  auditTrail?: string[];
  failedActors?: WorkflowContext['failedActors'];
  outboxIntents?: WorkflowOutboxIntent[];
  observableFailures?: ObservableFailureEvent[];
  devInspector?: Partial<WorkflowContext['devInspector']>;
}

export interface WorkflowEventBase {
  actorName?: WorkflowActorName;
  causationId?: string;
  idempotencyKey?: string;
  note?: string;
  reason?: string;
  payload?: Record<string, unknown>;
  sensitive?: Record<string, unknown>;
  devReplay?: boolean;
}

type EventOf<TType extends string> = WorkflowEventBase & { type: TType };

export type OnboardingEvent =
  | EventOf<'ACCOUNT_CREATED'>
  | EventOf<'EXPERIENCE_SELECTED'>
  | EventOf<'RISK_PROFILE_STARTED'>
  | EventOf<'RISK_PROFILE_COMPLETED'>
  | EventOf<'BROKER_CHOICE_STARTED'>
  | EventOf<'BROKER_CONNECTED'>
  | EventOf<'DISCLOSURES_REQUIRED'>
  | EventOf<'DISCLOSURES_ACCEPTED'>
  | EventOf<'SETUP_COMPLETED'>;

export type BrokerConnectionEvent =
  | EventOf<'CONNECT_REQUESTED'>
  | EventOf<'OAUTH_PENDING'>
  | EventOf<'READ_ONLY_CONNECTED'>
  | EventOf<'TRADING_PERMISSION_REQUESTED'>
  | EventOf<'TRADING_ENABLED'>
  | EventOf<'DEGRADED'>
  | EventOf<'REVOKED'>;

export type DisclosureEvent =
  | EventOf<'DISCLOSURE_VIEWED'>
  | EventOf<'DISCLOSURE_CHECKED'>
  | EventOf<'DISCLOSURE_ACCEPTED'>
  | EventOf<'DISCLOSURE_EXPIRED'>
  | EventOf<'DISCLOSURE_REVOKED'>;

export type SubscriptionEvent =
  | EventOf<'TIER_SELECTED'>
  | EventOf<'ALLOCATION_CONFIGURED'>
  | EventOf<'RISK_RULES_CONFIGURED'>
  | EventOf<'SUBSCRIPTION_PREVIEWED'>
  | EventOf<'PAYMENT_PENDING'>
  | EventOf<'PAYMENT_CONFIRMED'>
  | EventOf<'SUBSCRIPTION_ACTIVATED'>
  | EventOf<'PAUSE_BY_USER'>
  | EventOf<'PAUSE_BY_RISK'>
  | EventOf<'PAUSE_BY_BROKER'>
  | EventOf<'RESUME'>
  | EventOf<'CANCEL'>
  | EventOf<'EXPIRE'>;

export type TradeSignalEvent =
  | EventOf<'SIGNAL_NORMALIZED'>
  | EventOf<'SIGNAL_DEDUPLICATED'>
  | EventOf<'SIGNAL_ENRICHED'>
  | EventOf<'RISK_PRECHECK_STARTED'>
  | EventOf<'MARK_ELIGIBLE'>
  | EventOf<'MARK_INELIGIBLE'>
  | EventOf<'PUBLISH'>
  | EventOf<'SUPPRESS'>
  | EventOf<'ARCHIVE'>;

export type CopyTradeEvent =
  | EventOf<'SUBSCRIPTION_LOADED'>
  | EventOf<'RELATIVE_SIZING_CALCULATED'>
  | EventOf<'RISK_CHECK_STARTED'>
  | EventOf<'REQUIRE_USER_APPROVAL'>
  | EventOf<'APPROVE'>
  | EventOf<'REJECT'>
  | EventOf<'ORDER_DRAFTED'>
  | EventOf<'BROKER_SUBMIT_REQUESTED'>
  | EventOf<'SUBMITTED'>
  | EventOf<'PARTIALLY_FILLED'>
  | EventOf<'FILLED'>
  | EventOf<'CANCEL'>
  | EventOf<'RECONCILE'>;

export type OrderLifecycleEvent =
  | EventOf<'RISK_STARTED'>
  | EventOf<'RISK_BLOCKED'>
  | EventOf<'APPROVAL_REQUIRED'>
  | EventOf<'APPROVE'>
  | EventOf<'SUBMIT_REQUESTED'>
  | EventOf<'BROKER_ACCEPTED'>
  | EventOf<'BROKER_REJECTED'>
  | EventOf<'PARTIALLY_FILLED'>
  | EventOf<'FILLED'>
  | EventOf<'CANCEL_REQUESTED'>
  | EventOf<'CANCELED'>
  | EventOf<'EXPIRE'>
  | EventOf<'RECONCILE_REQUIRED'>
  | EventOf<'RECONCILED'>;

export type AutomationEvent =
  | EventOf<'ENABLE'>
  | EventOf<'MONITOR'>
  | EventOf<'PAUSE_BY_USER'>
  | EventOf<'PAUSE_BY_RISK'>
  | EventOf<'PAUSE_BY_BROKER'>
  | EventOf<'KILL_SWITCH_OVERRIDE'>
  | EventOf<'DEGRADE'>
  | EventOf<'RESUME'>
  | EventOf<'DISABLE'>;

export type AgentTwinEvent =
  | EventOf<'GENERATE_POLICY'>
  | EventOf<'POLICY_GENERATED'>
  | EventOf<'SIMULATION_READY'>
  | EventOf<'ACTIVATE_PRIVATE'>
  | EventOf<'REQUEST_PUBLISH'>
  | EventOf<'COMPLIANCE_REVIEW_STARTED'>
  | EventOf<'APPROVE'>
  | EventOf<'PAUSE'>
  | EventOf<'RETIRE'>
  | EventOf<'REJECT'>;

export type CreatorStrategyPublishEvent =
  | EventOf<'SUBMIT_VERIFICATION'>
  | EventOf<'IMPORT_PERFORMANCE'>
  | EventOf<'METRICS_CALCULATED'>
  | EventOf<'DISCLOSURES_REQUIRED'>
  | EventOf<'COMPLIANCE_REVIEW_STARTED'>
  | EventOf<'REQUEST_CHANGES'>
  | EventOf<'APPROVE'>
  | EventOf<'PUBLISH_PUBLIC'>
  | EventOf<'ENABLE_PAID'>
  | EventOf<'PAUSE'>
  | EventOf<'SUSPEND'>
  | EventOf<'RETIRE'>;

export type PayoutEvent =
  | EventOf<'START_ONBOARDING'>
  | EventOf<'PAYOUT_ACCOUNT_CONNECTED'>
  | EventOf<'EARNINGS_ACCRUED'>
  | EventOf<'REQUEST_PAYOUT'>
  | EventOf<'PROCESS_PAYOUT'>
  | EventOf<'PAYOUT_PAID'>
  | EventOf<'HOLD'>
  | EventOf<'CLAWBACK'>
  | EventOf<'PAYOUT_FAILED'>;

export type ModerationEvent =
  | EventOf<'FLAG'>
  | EventOf<'START_REVIEW'>
  | EventOf<'REQUEST_CHANGES'>
  | EventOf<'RESTRICT'>
  | EventOf<'SUSPEND'>
  | EventOf<'REMOVE'>
  | EventOf<'APPEAL'>
  | EventOf<'RESTORE'>;

export type KillSwitchEvent =
  | EventOf<'KILL_REQUESTED'>
  | EventOf<'CANCEL_PENDING_ORDERS'>
  | EventOf<'PAUSE_AUTOMATIONS'>
  | EventOf<'BROKER_DISCONNECT_OPTIONAL'>
  | EventOf<'KILL_ACTIVE'>
  | EventOf<'KILL_RESOLVED'>;

export type CommonWorkflowEvent =
  | EventOf<'ACTOR_FAILED'>
  | EventOf<'RETRY'>
  | EventOf<'FAIL'>
  | EventOf<'KILL_SWITCH_OVERRIDE'>;

export type WorkflowEvent =
  | OnboardingEvent
  | BrokerConnectionEvent
  | DisclosureEvent
  | SubscriptionEvent
  | TradeSignalEvent
  | CopyTradeEvent
  | OrderLifecycleEvent
  | AutomationEvent
  | AgentTwinEvent
  | CreatorStrategyPublishEvent
  | PayoutEvent
  | ModerationEvent
  | KillSwitchEvent
  | CommonWorkflowEvent;

export type WorkflowEventFor<TMachineName extends MachineName> = TMachineName extends 'onboarding'
  ? OnboardingEvent | CommonWorkflowEvent
  : TMachineName extends 'brokerConnection'
    ? BrokerConnectionEvent | CommonWorkflowEvent
    : TMachineName extends 'disclosure'
      ? DisclosureEvent | CommonWorkflowEvent
      : TMachineName extends 'subscription'
        ? SubscriptionEvent | CommonWorkflowEvent
        : TMachineName extends 'tradeSignal'
          ? TradeSignalEvent | CommonWorkflowEvent
          : TMachineName extends 'copyTrade'
            ? CopyTradeEvent | CommonWorkflowEvent
            : TMachineName extends 'orderLifecycle'
              ? OrderLifecycleEvent | CommonWorkflowEvent
              : TMachineName extends 'automation'
                ? AutomationEvent | CommonWorkflowEvent
                : TMachineName extends 'agentTwin'
                  ? AgentTwinEvent | CommonWorkflowEvent
                  : TMachineName extends 'creatorStrategyPublish'
                    ? CreatorStrategyPublishEvent | CommonWorkflowEvent
                    : TMachineName extends 'payout'
                      ? PayoutEvent | CommonWorkflowEvent
                      : TMachineName extends 'moderation'
                        ? ModerationEvent | CommonWorkflowEvent
                        : TMachineName extends 'killSwitch'
                          ? KillSwitchEvent | CommonWorkflowEvent
                          : WorkflowEvent;

export interface WorkflowOutboxIntent {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  idempotencyKey?: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ObservableFailureEvent {
  id: string;
  workflowId: string;
  machineName: MachineName;
  actorName: WorkflowActorName;
  state: string;
  eventType: string;
  reason: string;
  correlationId?: string;
  createdAt: string;
}

export interface WorkflowSpan {
  id: string;
  workflowId: string;
  machineName: MachineName;
  fromState: string;
  toState: string;
  eventType: string;
  actorName: WorkflowActorName;
  correlationId?: string;
  idempotencyKey?: string;
  status: 'ok' | 'error';
  startedAt: string;
  endedAt: string;
  attributes: Record<string, unknown>;
}

export interface TransitionDefinition {
  target: string;
  actorName: WorkflowActorName;
  guard?: GuardName;
  moneyMoving?: boolean;
  sideEffect?: boolean;
  description?: string;
}

export interface WorkflowMachineDefinition<TEvent extends WorkflowEvent = WorkflowEvent> {
  name: MachineName;
  machine: AnyStateMachine;
  initialState: string;
  states: string[];
  pauseStates: string[];
  failureStates: string[];
  finalStates: string[];
  transitions: Record<string, Partial<Record<TEvent['type'], TransitionDefinition>>>;
  actorNames: WorkflowActorName[];
  moneyMovingEvents: string[];
  devReplayEvents: string[];
  mermaid: string;
}

export interface WorkflowSendRequest<TMachineName extends MachineName = MachineName> {
  machineName: TMachineName;
  aggregateType: string;
  aggregateId: string;
  event: WorkflowEventFor<TMachineName>;
  workflowId?: string;
  actorName?: WorkflowActorName;
  sensitive?: Record<string, unknown>;
}

export interface WorkflowSendResult {
  workflowId: string;
  machineName: MachineName;
  fromState: string;
  toState: string;
  snapshot: MachineSnapshotRecord;
  transition: MachineTransitionRecord;
  span: WorkflowSpan;
  persistedSnapshot: unknown;
  overrideApplied: boolean;
}

export interface WorkflowInspectorFilter {
  userId?: string;
  publicProfileId?: string;
  profileId?: string;
  strategyId?: string;
  subscriptionId?: string;
  orderId?: string;
  machineName?: MachineName;
}

export interface WorkflowInspectorRow {
  workflowId: string;
  machineName: MachineName;
  aggregateType: string;
  aggregateId: string;
  currentState: string;
  redactedContext: Record<string, unknown>;
  retryCount: number;
  failedActors: WorkflowContext['failedActors'];
  idempotencyKey?: string;
  transitionHistory: MachineTransitionRecord[];
  spans: WorkflowSpan[];
  mermaid: string;
  devReplayEvents: string[];
}

export class InvalidWorkflowTransitionError extends Error {
  constructor(machineName: MachineName, fromState: string, eventType: string) {
    super(`Invalid ${machineName} transition from ${fromState} with ${eventType}`);
  }
}

export class UnsafeDevReplayError extends Error {
  constructor(eventType: string) {
    super(`Event ${eventType} is not safe for dev replay`);
  }
}

export class KillSwitchOverrideError extends Error {
  constructor(machineName: MachineName, eventType: string) {
    super(`Kill switch overrides ${machineName}.${eventType}`);
  }
}

const workflowSetup = setup({
  types: {} as {
    context: WorkflowContext;
    events: WorkflowEvent;
    input: WorkflowInput;
  },
  guards: {
    hasIdempotencyKey: ({ context, event }) => Boolean(event.idempotencyKey ?? context.idempotencyKey),
    canRetry: ({ context }) => context.retryCount < 3,
    killSwitchInactive: ({ context }) => !context.killSwitchActive,
    devReplayAllowed: ({ context, event }) => Boolean(event.devReplay && context.devInspector.safeReplayEvents.includes(event.type))
  },
  actions: {
    stampTransition: assign({
      lastEventType: ({ event }) => event.type,
      lastActorName: ({ event }) => event.actorName ?? 'workflowService',
      causationId: ({ context, event }) => event.causationId ?? context.causationId,
      idempotencyKey: ({ context, event }) => event.idempotencyKey ?? context.idempotencyKey,
      auditTrail: ({ context, event }) => [...context.auditTrail, `${nowIso()}:${event.type}:${event.actorName ?? 'workflowService'}`],
      sensitive: ({ context, event }) => ({ ...(context.sensitive ?? {}), ...(event.sensitive ?? {}) })
    }),
    markMoneyMovementAudited: assign({
      lastMoneyMovingAuditAt: () => nowIso()
    }),
    queueOutboxIntent: assign({
      outboxIntents: ({ context, event }) => [
        ...context.outboxIntents,
        {
          id: randomUUID(),
          eventType: `workflow.${event.type.toLowerCase()}`,
          aggregateType: context.aggregateType,
          aggregateId: context.aggregateId,
          idempotencyKey: event.idempotencyKey ?? context.idempotencyKey,
          payload: redactSensitive(event.payload ?? {}),
          createdAt: nowIso()
        }
      ]
    }),
    recordFailure: assign({
      lastEventType: ({ event }) => event.type,
      lastActorName: ({ event }) => event.actorName ?? 'workflowService',
      failureReason: ({ event }) => event.reason ?? 'workflow actor failure',
      retryCount: ({ context }) => context.retryCount + 1,
      failedActors: ({ context, event }) => [
        ...context.failedActors,
        {
          actorName: event.actorName ?? 'workflowService',
          reason: event.reason ?? 'workflow actor failure',
          at: nowIso()
        }
      ],
      observableFailures: ({ context, event, self }) => [
        ...context.observableFailures,
        {
          id: randomUUID(),
          workflowId: context.workflowId,
          machineName: self.id as MachineName,
          actorName: event.actorName ?? 'workflowService',
          state: String(self.getSnapshot().value),
          eventType: event.type,
          reason: event.reason ?? 'workflow actor failure',
          correlationId: context.correlationId,
          createdAt: nowIso()
        }
      ],
      auditTrail: ({ context, event }) => [...context.auditTrail, `${nowIso()}:${event.type}:failed`]
    }),
    activateKillSwitch: assign({
      killSwitchActive: () => true
    })
  },
  actors: {
    workflowService: fromPromise(async () => ({ ok: true })),
    authorizationPolicy: fromPromise(async () => ({ ok: true })),
    disclosureGate: fromPromise(async () => ({ ok: true })),
    riskEngine: fromPromise(async () => ({ ok: true })),
    relativeSizingEngine: fromPromise(async () => ({ ok: true })),
    brokerAdapter: fromPromise(async () => ({ ok: true })),
    paperBrokerAdapter: fromPromise(async () => ({ ok: true })),
    paymentAdapter: fromPromise(async () => ({ ok: true })),
    identityVaultAdapter: fromPromise(async () => ({ ok: true })),
    moderationService: fromPromise(async () => ({ ok: true })),
    auditActor: fromPromise(async () => ({ ok: true })),
    outboxActor: fromPromise(async () => ({ ok: true })),
    notificationActor: fromPromise(async () => ({ ok: true })),
    adminActor: fromPromise(async () => ({ ok: true })),
    devInspector: fromPromise(async () => ({ ok: true }))
  }
});

function initialContext(input: WorkflowInput, safeReplayEvents: string[]): WorkflowContext {
  return {
    workflowId: input.workflowId ?? randomUUID(),
    tenantId: input.tenantId,
    aggregateType: input.aggregateType,
    aggregateId: input.aggregateId,
    userId: input.userId,
    publicProfileId: input.publicProfileId,
    correlationId: input.correlationId,
    causationId: input.causationId,
    idempotencyKey: input.idempotencyKey,
    retryCount: input.retryCount ?? 0,
    failureReason: input.failureReason,
    lastEventType: input.lastEventType,
    lastActorName: input.lastActorName,
    lastMoneyMovingAuditAt: input.lastMoneyMovingAuditAt,
    killSwitchActive: input.killSwitchActive ?? false,
    failedActors: input.failedActors ?? [],
    auditTrail: input.auditTrail ?? [],
    outboxIntents: input.outboxIntents ?? [],
    observableFailures: input.observableFailures ?? [],
    devInspector: {
      enabled: input.devInspector?.enabled ?? true,
      safeReplayEvents: input.devInspector?.safeReplayEvents ?? safeReplayEvents
    },
    sensitive: input.sensitive
  };
}

function transition(
  target: string,
  actorName: WorkflowActorName,
  options: Omit<TransitionDefinition, 'target' | 'actorName'> = {}
): TransitionDefinition {
  return { target, actorName, ...options };
}

function createWorkflowMachine(
  name: MachineName,
  initialState: string,
  states: string[],
  transitions: Record<string, Partial<Record<WorkflowEvent['type'], TransitionDefinition>>>,
  options: {
    pauseStates?: string[];
    failureStates?: string[];
    finalStates?: string[];
    devReplayEvents?: string[];
  } = {}
): WorkflowMachineDefinition {
  const failureStates = options.failureStates ?? ['failed'];
  const pauseStates = options.pauseStates ?? states.filter((state) => state.toLowerCase().includes('paused') || state === 'hold');
  const finalStates = options.finalStates ?? [];
  const allStates = [...new Set([...states, ...failureStates])];
  const devReplayEvents = options.devReplayEvents ?? [];

  const stateConfig = Object.fromEntries(
    allStates.map((state) => {
      const configuredTransitions = { ...(transitions[state] ?? {}) };
      if (!finalStates.includes(state)) {
        configuredTransitions.ACTOR_FAILED = transition(failureStates[0] ?? state, 'workflowService');
        configuredTransitions.FAIL = transition(failureStates[0] ?? state, 'workflowService');
        configuredTransitions.RETRY = transition(state, 'workflowService', { guard: 'canRetry' });
      }

      const on = Object.fromEntries(
        Object.entries(configuredTransitions).map(([eventType, definition]) => [
          eventType,
          {
            target: definition.target,
            guard: definition.guard,
            actions: [
              definition.moneyMoving ? 'markMoneyMovementAudited' : undefined,
              definition.sideEffect ? 'queueOutboxIntent' : undefined,
              eventType === 'ACTOR_FAILED' || eventType === 'FAIL' ? 'recordFailure' : 'stampTransition',
              eventType === 'KILL_ACTIVE' || eventType === 'KILL_SWITCH_OVERRIDE' ? 'activateKillSwitch' : undefined
            ].filter(Boolean)
          }
        ])
      );

      return [state, finalStates.includes(state) ? { type: 'final' as const, on } : { on }];
    })
  );

  const actorNames = [...new Set(Object.values(transitions).flatMap((stateTransitions) => Object.values(stateTransitions).map((item) => item.actorName)))];
  const moneyMovingEvents = [
    ...new Set(Object.values(transitions).flatMap((stateTransitions) => Object.entries(stateTransitions).filter(([, item]) => item.moneyMoving).map(([eventType]) => eventType)))
  ];

  const machine = workflowSetup.createMachine({
    id: name,
    initial: initialState,
    context: ({ input }) => initialContext(input, devReplayEvents),
    states: stateConfig
  }) as AnyStateMachine;

  return {
    name,
    machine,
    initialState,
    states: allStates,
    pauseStates,
    failureStates,
    finalStates,
    transitions,
    actorNames,
    moneyMovingEvents,
    devReplayEvents,
    mermaid: buildMermaid(name, initialState, transitions, finalStates)
  };
}

const anyOrderStateTransitions = {
  KILL_SWITCH_OVERRIDE: transition('canceled', 'riskEngine', { moneyMoving: true, sideEffect: true })
} satisfies Partial<Record<WorkflowEvent['type'], TransitionDefinition>>;

export const machineCatalog: Record<MachineName, WorkflowMachineDefinition> = {
  onboarding: createWorkflowMachine(
    'onboarding',
    'anonymous',
    [
      'anonymous',
      'accountCreated',
      'experienceSelected',
      'riskProfileStarted',
      'riskProfileCompleted',
      'brokerChoiceStarted',
      'brokerConnected',
      'disclosuresRequired',
      'disclosuresAccepted',
      'setupComplete'
    ],
    {
      anonymous: { ACCOUNT_CREATED: transition('accountCreated', 'identityVaultAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      accountCreated: { EXPERIENCE_SELECTED: transition('experienceSelected', 'workflowService') },
      experienceSelected: { RISK_PROFILE_STARTED: transition('riskProfileStarted', 'workflowService') },
      riskProfileStarted: { RISK_PROFILE_COMPLETED: transition('riskProfileCompleted', 'riskEngine') },
      riskProfileCompleted: { BROKER_CHOICE_STARTED: transition('brokerChoiceStarted', 'workflowService') },
      brokerChoiceStarted: { BROKER_CONNECTED: transition('brokerConnected', 'paperBrokerAdapter', { sideEffect: true }) },
      brokerConnected: { DISCLOSURES_REQUIRED: transition('disclosuresRequired', 'disclosureGate') },
      disclosuresRequired: { DISCLOSURES_ACCEPTED: transition('disclosuresAccepted', 'disclosureGate', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      disclosuresAccepted: { SETUP_COMPLETED: transition('setupComplete', 'workflowService') }
    },
    { finalStates: ['setupComplete'], devReplayEvents: ['EXPERIENCE_SELECTED', 'RISK_PROFILE_STARTED'] }
  ),
  brokerConnection: createWorkflowMachine(
    'brokerConnection',
    'disconnected',
    ['disconnected', 'connecting', 'oauthPending', 'readOnlyConnected', 'tradingPermissionRequested', 'tradingEnabled', 'degraded', 'revoked', 'failed'],
    {
      disconnected: { CONNECT_REQUESTED: transition('connecting', 'brokerAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      connecting: {
        OAUTH_PENDING: transition('oauthPending', 'brokerAdapter', { sideEffect: true }),
        READ_ONLY_CONNECTED: transition('readOnlyConnected', 'brokerAdapter', { sideEffect: true }),
        DEGRADED: transition('degraded', 'brokerAdapter')
      },
      oauthPending: { READ_ONLY_CONNECTED: transition('readOnlyConnected', 'brokerAdapter', { sideEffect: true }) },
      readOnlyConnected: {
        TRADING_PERMISSION_REQUESTED: transition('tradingPermissionRequested', 'brokerAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }),
        REVOKED: transition('revoked', 'brokerAdapter', { sideEffect: true })
      },
      tradingPermissionRequested: { TRADING_ENABLED: transition('tradingEnabled', 'brokerAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      tradingEnabled: {
        DEGRADED: transition('degraded', 'brokerAdapter'),
        REVOKED: transition('revoked', 'brokerAdapter', { sideEffect: true })
      },
      degraded: { RETRY: transition('readOnlyConnected', 'brokerAdapter', { guard: 'canRetry' }), REVOKED: transition('revoked', 'brokerAdapter', { sideEffect: true }) }
    },
    { pauseStates: ['degraded'], failureStates: ['failed'], finalStates: ['revoked', 'failed'], devReplayEvents: ['RETRY'] }
  ),
  disclosure: createWorkflowMachine(
    'disclosure',
    'required',
    ['required', 'viewed', 'checked', 'accepted', 'expired', 'revoked'],
    {
      required: { DISCLOSURE_VIEWED: transition('viewed', 'disclosureGate') },
      viewed: { DISCLOSURE_CHECKED: transition('checked', 'disclosureGate') },
      checked: { DISCLOSURE_ACCEPTED: transition('accepted', 'disclosureGate', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      accepted: { DISCLOSURE_EXPIRED: transition('expired', 'disclosureGate', { sideEffect: true }), DISCLOSURE_REVOKED: transition('revoked', 'adminActor', { sideEffect: true }) }
    },
    { failureStates: ['expired'], finalStates: ['accepted', 'revoked'], devReplayEvents: ['DISCLOSURE_VIEWED', 'DISCLOSURE_CHECKED'] }
  ),
  subscription: createWorkflowMachine(
    'subscription',
    'draft',
    ['draft', 'tierSelected', 'allocationConfigured', 'riskRulesConfigured', 'previewed', 'paymentPending', 'active', 'pausedByUser', 'pausedByRisk', 'pausedByBroker', 'canceled', 'expired', 'failed'],
    {
      draft: { TIER_SELECTED: transition('tierSelected', 'workflowService', { guard: 'hasIdempotencyKey' }) },
      tierSelected: { ALLOCATION_CONFIGURED: transition('allocationConfigured', 'riskEngine') },
      allocationConfigured: { RISK_RULES_CONFIGURED: transition('riskRulesConfigured', 'riskEngine') },
      riskRulesConfigured: { SUBSCRIPTION_PREVIEWED: transition('previewed', 'workflowService') },
      previewed: {
        PAYMENT_PENDING: transition('paymentPending', 'paymentAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }),
        SUBSCRIPTION_ACTIVATED: transition('active', 'disclosureGate', { guard: 'hasIdempotencyKey', sideEffect: true })
      },
      paymentPending: { PAYMENT_CONFIRMED: transition('active', 'paymentAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      active: {
        PAUSE_BY_USER: transition('pausedByUser', 'workflowService', { sideEffect: true }),
        PAUSE_BY_RISK: transition('pausedByRisk', 'riskEngine', { sideEffect: true }),
        PAUSE_BY_BROKER: transition('pausedByBroker', 'brokerAdapter', { sideEffect: true }),
        CANCEL: transition('canceled', 'workflowService', { guard: 'hasIdempotencyKey', sideEffect: true }),
        EXPIRE: transition('expired', 'workflowService', { sideEffect: true })
      },
      pausedByUser: { RESUME: transition('active', 'riskEngine', { guard: 'hasIdempotencyKey', sideEffect: true }), CANCEL: transition('canceled', 'workflowService', { sideEffect: true }) },
      pausedByRisk: { RESUME: transition('active', 'riskEngine', { guard: 'hasIdempotencyKey', sideEffect: true }), CANCEL: transition('canceled', 'workflowService', { sideEffect: true }) },
      pausedByBroker: { RESUME: transition('active', 'brokerAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }), CANCEL: transition('canceled', 'workflowService', { sideEffect: true }) }
    },
    { pauseStates: ['pausedByUser', 'pausedByRisk', 'pausedByBroker'], failureStates: ['failed'], finalStates: ['canceled', 'expired', 'failed'], devReplayEvents: ['SUBSCRIPTION_PREVIEWED'] }
  ),
  tradeSignal: createWorkflowMachine(
    'tradeSignal',
    'received',
    ['received', 'normalized', 'deduplicated', 'enriched', 'riskPrecheckPending', 'eligible', 'ineligible', 'published', 'suppressed', 'archived'],
    {
      received: { SIGNAL_NORMALIZED: transition('normalized', 'workflowService') },
      normalized: { SIGNAL_DEDUPLICATED: transition('deduplicated', 'workflowService', { guard: 'hasIdempotencyKey' }) },
      deduplicated: { SIGNAL_ENRICHED: transition('enriched', 'workflowService') },
      enriched: { RISK_PRECHECK_STARTED: transition('riskPrecheckPending', 'riskEngine') },
      riskPrecheckPending: { MARK_ELIGIBLE: transition('eligible', 'riskEngine'), MARK_INELIGIBLE: transition('ineligible', 'riskEngine') },
      eligible: { PUBLISH: transition('published', 'outboxActor', { guard: 'hasIdempotencyKey', sideEffect: true }), SUPPRESS: transition('suppressed', 'moderationService', { sideEffect: true }) },
      ineligible: { SUPPRESS: transition('suppressed', 'riskEngine', { sideEffect: true }), ARCHIVE: transition('archived', 'workflowService') },
      published: { ARCHIVE: transition('archived', 'workflowService', { sideEffect: true }) }
    },
    { failureStates: ['suppressed'], finalStates: ['published', 'suppressed', 'archived'], devReplayEvents: ['SIGNAL_NORMALIZED', 'SIGNAL_ENRICHED'] }
  ),
  copyTrade: createWorkflowMachine(
    'copyTrade',
    'signalReceived',
    ['signalReceived', 'subscriptionLoaded', 'relativeSizingCalculated', 'riskCheckPending', 'requiresUserApproval', 'approved', 'rejected', 'orderDrafted', 'brokerSubmitPending', 'submitted', 'partiallyFilled', 'filled', 'canceled', 'failed', 'reconciled'],
    {
      signalReceived: { SUBSCRIPTION_LOADED: transition('subscriptionLoaded', 'workflowService') },
      subscriptionLoaded: { RELATIVE_SIZING_CALCULATED: transition('relativeSizingCalculated', 'relativeSizingEngine') },
      relativeSizingCalculated: { RISK_CHECK_STARTED: transition('riskCheckPending', 'riskEngine') },
      riskCheckPending: {
        REQUIRE_USER_APPROVAL: transition('requiresUserApproval', 'riskEngine', { sideEffect: true }),
        APPROVE: transition('approved', 'riskEngine', { guard: 'hasIdempotencyKey', sideEffect: true }),
        REJECT: transition('rejected', 'riskEngine', { sideEffect: true }),
        KILL_SWITCH_OVERRIDE: transition('canceled', 'riskEngine', { moneyMoving: true, sideEffect: true })
      },
      requiresUserApproval: { APPROVE: transition('approved', 'workflowService', { guard: 'hasIdempotencyKey', moneyMoving: true, sideEffect: true }), REJECT: transition('rejected', 'workflowService', { sideEffect: true }), CANCEL: transition('canceled', 'workflowService', { sideEffect: true }), KILL_SWITCH_OVERRIDE: transition('canceled', 'riskEngine', { moneyMoving: true, sideEffect: true }) },
      approved: { ORDER_DRAFTED: transition('orderDrafted', 'workflowService', { moneyMoving: true, sideEffect: true }), KILL_SWITCH_OVERRIDE: transition('canceled', 'riskEngine', { moneyMoving: true, sideEffect: true }) },
      orderDrafted: { BROKER_SUBMIT_REQUESTED: transition('brokerSubmitPending', 'brokerAdapter', { guard: 'hasIdempotencyKey', moneyMoving: true, sideEffect: true }), KILL_SWITCH_OVERRIDE: transition('canceled', 'riskEngine', { moneyMoving: true, sideEffect: true }) },
      brokerSubmitPending: { SUBMITTED: transition('submitted', 'brokerAdapter', { moneyMoving: true, sideEffect: true }), KILL_SWITCH_OVERRIDE: transition('canceled', 'riskEngine', { moneyMoving: true, sideEffect: true }) },
      submitted: { PARTIALLY_FILLED: transition('partiallyFilled', 'brokerAdapter', { moneyMoving: true, sideEffect: true }), FILLED: transition('filled', 'brokerAdapter', { moneyMoving: true, sideEffect: true }), RECONCILE: transition('reconciled', 'brokerAdapter', { sideEffect: true }) },
      partiallyFilled: { FILLED: transition('filled', 'brokerAdapter', { moneyMoving: true, sideEffect: true }), CANCEL: transition('canceled', 'brokerAdapter', { moneyMoving: true, sideEffect: true }) }
    },
    { failureStates: ['failed'], finalStates: ['rejected', 'filled', 'canceled', 'failed', 'reconciled'], devReplayEvents: ['SUBSCRIPTION_LOADED', 'RELATIVE_SIZING_CALCULATED'] }
  ),
  orderLifecycle: createWorkflowMachine(
    'orderLifecycle',
    'draft',
    ['draft', 'riskPending', 'blocked', 'approvalRequired', 'approved', 'submitting', 'acceptedByBroker', 'rejectedByBroker', 'partiallyFilled', 'filled', 'cancelRequested', 'canceled', 'expired', 'reconcileRequired', 'reconciled'],
    {
      draft: { RISK_STARTED: transition('riskPending', 'riskEngine'), KILL_SWITCH_OVERRIDE: transition('canceled', 'riskEngine', { moneyMoving: true, sideEffect: true }) },
      riskPending: {
        RISK_BLOCKED: transition('blocked', 'riskEngine', { sideEffect: true }),
        APPROVAL_REQUIRED: transition('approvalRequired', 'riskEngine', { sideEffect: true }),
        APPROVE: transition('approved', 'riskEngine', { guard: 'hasIdempotencyKey', moneyMoving: true, sideEffect: true }),
        KILL_SWITCH_OVERRIDE: transition('canceled', 'riskEngine', { moneyMoving: true, sideEffect: true })
      },
      approvalRequired: { APPROVE: transition('approved', 'workflowService', { guard: 'hasIdempotencyKey', moneyMoving: true, sideEffect: true }), CANCEL_REQUESTED: transition('cancelRequested', 'workflowService', { sideEffect: true }), KILL_SWITCH_OVERRIDE: transition('canceled', 'riskEngine', { moneyMoving: true, sideEffect: true }) },
      approved: { SUBMIT_REQUESTED: transition('submitting', 'brokerAdapter', { guard: 'hasIdempotencyKey', moneyMoving: true, sideEffect: true }), ...anyOrderStateTransitions },
      submitting: { BROKER_ACCEPTED: transition('acceptedByBroker', 'brokerAdapter', { moneyMoving: true, sideEffect: true }), BROKER_REJECTED: transition('rejectedByBroker', 'brokerAdapter', { sideEffect: true }), ...anyOrderStateTransitions },
      acceptedByBroker: { PARTIALLY_FILLED: transition('partiallyFilled', 'brokerAdapter', { moneyMoving: true, sideEffect: true }), FILLED: transition('filled', 'brokerAdapter', { moneyMoving: true, sideEffect: true }), CANCEL_REQUESTED: transition('cancelRequested', 'brokerAdapter', { moneyMoving: true, sideEffect: true }), RECONCILE_REQUIRED: transition('reconcileRequired', 'brokerAdapter', { sideEffect: true }) },
      partiallyFilled: { FILLED: transition('filled', 'brokerAdapter', { moneyMoving: true, sideEffect: true }), CANCEL_REQUESTED: transition('cancelRequested', 'brokerAdapter', { moneyMoving: true, sideEffect: true }), RECONCILE_REQUIRED: transition('reconcileRequired', 'brokerAdapter', { sideEffect: true }) },
      cancelRequested: { CANCELED: transition('canceled', 'brokerAdapter', { moneyMoving: true, sideEffect: true }) },
      reconcileRequired: { RECONCILED: transition('reconciled', 'brokerAdapter', { sideEffect: true }) }
    },
    { failureStates: ['blocked', 'reconcileRequired', 'rejectedByBroker'], finalStates: ['blocked', 'rejectedByBroker', 'filled', 'canceled', 'expired', 'reconciled'], devReplayEvents: ['RISK_STARTED'] }
  ),
  automation: createWorkflowMachine(
    'automation',
    'disabled',
    ['disabled', 'enabled', 'monitoring', 'pausedByUser', 'pausedByRisk', 'pausedByBroker', 'killSwitchActive', 'degraded', 'error'],
    {
      disabled: { ENABLE: transition('enabled', 'workflowService', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      enabled: { MONITOR: transition('monitoring', 'workflowService') },
      monitoring: {
        PAUSE_BY_USER: transition('pausedByUser', 'workflowService', { sideEffect: true }),
        PAUSE_BY_RISK: transition('pausedByRisk', 'riskEngine', { sideEffect: true }),
        PAUSE_BY_BROKER: transition('pausedByBroker', 'brokerAdapter', { sideEffect: true }),
        KILL_SWITCH_OVERRIDE: transition('killSwitchActive', 'riskEngine', { moneyMoving: true, sideEffect: true }),
        DEGRADE: transition('degraded', 'workflowService')
      },
      pausedByUser: { RESUME: transition('monitoring', 'riskEngine', { guard: 'hasIdempotencyKey', sideEffect: true }), DISABLE: transition('disabled', 'workflowService', { sideEffect: true }) },
      pausedByRisk: { RESUME: transition('monitoring', 'riskEngine', { guard: 'hasIdempotencyKey', sideEffect: true }), DISABLE: transition('disabled', 'workflowService', { sideEffect: true }) },
      pausedByBroker: { RESUME: transition('monitoring', 'brokerAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }), DISABLE: transition('disabled', 'workflowService', { sideEffect: true }) },
      degraded: { RESUME: transition('monitoring', 'workflowService', { guard: 'canRetry' }), DISABLE: transition('disabled', 'workflowService', { sideEffect: true }) }
    },
    { pauseStates: ['pausedByUser', 'pausedByRisk', 'pausedByBroker'], failureStates: ['error'], finalStates: ['killSwitchActive', 'error'], devReplayEvents: ['MONITOR'] }
  ),
  agentTwin: createWorkflowMachine(
    'agentTwin',
    'draft',
    ['draft', 'policyGenerating', 'policyGenerated', 'simulationReady', 'privateActive', 'publishRequested', 'complianceReview', 'publicActive', 'paused', 'retired', 'rejected'],
    {
      draft: { GENERATE_POLICY: transition('policyGenerating', 'workflowService', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      policyGenerating: { POLICY_GENERATED: transition('policyGenerated', 'workflowService', { sideEffect: true }) },
      policyGenerated: { SIMULATION_READY: transition('simulationReady', 'riskEngine') },
      simulationReady: { ACTIVATE_PRIVATE: transition('privateActive', 'workflowService', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      privateActive: { REQUEST_PUBLISH: transition('publishRequested', 'workflowService', { guard: 'hasIdempotencyKey', sideEffect: true }), PAUSE: transition('paused', 'workflowService', { sideEffect: true }), RETIRE: transition('retired', 'workflowService', { sideEffect: true }) },
      publishRequested: { COMPLIANCE_REVIEW_STARTED: transition('complianceReview', 'moderationService', { sideEffect: true }) },
      complianceReview: { APPROVE: transition('publicActive', 'moderationService', { guard: 'hasIdempotencyKey', sideEffect: true }), REJECT: transition('rejected', 'moderationService', { sideEffect: true }) },
      publicActive: { PAUSE: transition('paused', 'workflowService', { sideEffect: true }), RETIRE: transition('retired', 'workflowService', { sideEffect: true }) },
      paused: { RESUME: transition('privateActive', 'workflowService', { guard: 'hasIdempotencyKey', sideEffect: true }), RETIRE: transition('retired', 'workflowService', { sideEffect: true }) }
    },
    { pauseStates: ['paused'], finalStates: ['retired', 'rejected'], devReplayEvents: ['SIMULATION_READY'] }
  ),
  creatorStrategyPublish: createWorkflowMachine(
    'creatorStrategyPublish',
    'draft',
    ['draft', 'verificationPending', 'performanceImporting', 'metricsCalculated', 'disclosuresRequired', 'complianceReview', 'changesRequested', 'approved', 'public', 'paid', 'paused', 'suspended', 'retired'],
    {
      draft: { SUBMIT_VERIFICATION: transition('verificationPending', 'workflowService', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      verificationPending: { IMPORT_PERFORMANCE: transition('performanceImporting', 'workflowService', { sideEffect: true }) },
      performanceImporting: { METRICS_CALCULATED: transition('metricsCalculated', 'workflowService', { sideEffect: true }) },
      metricsCalculated: { DISCLOSURES_REQUIRED: transition('disclosuresRequired', 'disclosureGate') },
      disclosuresRequired: { COMPLIANCE_REVIEW_STARTED: transition('complianceReview', 'moderationService', { sideEffect: true }) },
      complianceReview: { REQUEST_CHANGES: transition('changesRequested', 'moderationService', { sideEffect: true }), APPROVE: transition('approved', 'moderationService', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      changesRequested: { SUBMIT_VERIFICATION: transition('verificationPending', 'workflowService', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      approved: { PUBLISH_PUBLIC: transition('public', 'workflowService', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      public: { ENABLE_PAID: transition('paid', 'paymentAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }), PAUSE: transition('paused', 'workflowService', { sideEffect: true }), SUSPEND: transition('suspended', 'adminActor', { sideEffect: true }), RETIRE: transition('retired', 'workflowService', { sideEffect: true }) },
      paid: { PAUSE: transition('paused', 'workflowService', { sideEffect: true }), SUSPEND: transition('suspended', 'adminActor', { sideEffect: true }), RETIRE: transition('retired', 'workflowService', { sideEffect: true }) },
      paused: { RESUME: transition('public', 'workflowService', { guard: 'hasIdempotencyKey', sideEffect: true }), SUSPEND: transition('suspended', 'adminActor', { sideEffect: true }), RETIRE: transition('retired', 'workflowService', { sideEffect: true }) }
    },
    { pauseStates: ['paused'], finalStates: ['suspended', 'retired'], devReplayEvents: ['IMPORT_PERFORMANCE', 'METRICS_CALCULATED'] }
  ),
  payout: createWorkflowMachine(
    'payout',
    'unavailable',
    ['unavailable', 'onboardingRequired', 'payoutAccountConnected', 'earningsAccruing', 'payoutPending', 'payoutProcessing', 'paid', 'hold', 'clawback', 'failed'],
    {
      unavailable: { START_ONBOARDING: transition('onboardingRequired', 'paymentAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      onboardingRequired: { PAYOUT_ACCOUNT_CONNECTED: transition('payoutAccountConnected', 'paymentAdapter', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      payoutAccountConnected: { EARNINGS_ACCRUED: transition('earningsAccruing', 'paymentAdapter', { sideEffect: true }) },
      earningsAccruing: { REQUEST_PAYOUT: transition('payoutPending', 'paymentAdapter', { guard: 'hasIdempotencyKey', moneyMoving: true, sideEffect: true }), HOLD: transition('hold', 'adminActor', { sideEffect: true }) },
      payoutPending: { PROCESS_PAYOUT: transition('payoutProcessing', 'paymentAdapter', { guard: 'hasIdempotencyKey', moneyMoving: true, sideEffect: true }), HOLD: transition('hold', 'adminActor', { sideEffect: true }) },
      payoutProcessing: { PAYOUT_PAID: transition('paid', 'paymentAdapter', { moneyMoving: true, sideEffect: true }), PAYOUT_FAILED: transition('failed', 'paymentAdapter', { sideEffect: true }) },
      hold: { RESUME: transition('earningsAccruing', 'adminActor', { guard: 'hasIdempotencyKey', sideEffect: true }), CLAWBACK: transition('clawback', 'adminActor', { moneyMoving: true, sideEffect: true }) }
    },
    { pauseStates: ['hold'], failureStates: ['failed'], finalStates: ['paid', 'clawback', 'failed'], devReplayEvents: ['EARNINGS_ACCRUED'] }
  ),
  moderation: createWorkflowMachine(
    'moderation',
    'clean',
    ['clean', 'flagged', 'underReview', 'changesRequested', 'restricted', 'suspended', 'removed', 'appealed', 'restored'],
    {
      clean: { FLAG: transition('flagged', 'moderationService', { guard: 'hasIdempotencyKey', sideEffect: true }) },
      flagged: { START_REVIEW: transition('underReview', 'moderationService', { sideEffect: true }) },
      underReview: { REQUEST_CHANGES: transition('changesRequested', 'moderationService', { sideEffect: true }), RESTRICT: transition('restricted', 'moderationService', { sideEffect: true }), SUSPEND: transition('suspended', 'adminActor', { sideEffect: true }), REMOVE: transition('removed', 'adminActor', { sideEffect: true }), RESTORE: transition('restored', 'moderationService', { sideEffect: true }) },
      changesRequested: { START_REVIEW: transition('underReview', 'moderationService', { sideEffect: true }) },
      restricted: { RESTORE: transition('restored', 'moderationService', { sideEffect: true }), SUSPEND: transition('suspended', 'adminActor', { sideEffect: true }) },
      suspended: { APPEAL: transition('appealed', 'moderationService', { sideEffect: true }), REMOVE: transition('removed', 'adminActor', { sideEffect: true }) },
      appealed: { START_REVIEW: transition('underReview', 'moderationService', { sideEffect: true }) }
    },
    { pauseStates: ['restricted', 'suspended'], finalStates: ['removed', 'restored'], devReplayEvents: ['START_REVIEW'] }
  ),
  killSwitch: createWorkflowMachine(
    'killSwitch',
    'inactive',
    ['inactive', 'requested', 'cancelPendingOrders', 'pauseAutomations', 'brokerDisconnectOptional', 'active', 'resolved'],
    {
      inactive: { KILL_REQUESTED: transition('requested', 'riskEngine', { guard: 'hasIdempotencyKey', moneyMoving: true, sideEffect: true }) },
      requested: { CANCEL_PENDING_ORDERS: transition('cancelPendingOrders', 'brokerAdapter', { moneyMoving: true, sideEffect: true }) },
      cancelPendingOrders: { PAUSE_AUTOMATIONS: transition('pauseAutomations', 'workflowService', { moneyMoving: true, sideEffect: true }) },
      pauseAutomations: { BROKER_DISCONNECT_OPTIONAL: transition('brokerDisconnectOptional', 'brokerAdapter', { sideEffect: true }), KILL_ACTIVE: transition('active', 'riskEngine', { moneyMoving: true, sideEffect: true }) },
      brokerDisconnectOptional: { KILL_ACTIVE: transition('active', 'riskEngine', { moneyMoving: true, sideEffect: true }) },
      active: { KILL_RESOLVED: transition('resolved', 'adminActor', { guard: 'hasIdempotencyKey', sideEffect: true }) }
    },
    { failureStates: ['active'], finalStates: ['resolved'], devReplayEvents: [] }
  )
};

export function createWorkflowActor<TMachineName extends MachineName>(
  name: TMachineName,
  input: WorkflowInput,
  persistedSnapshot?: unknown
): Actor<AnyStateMachine> {
  return createActor(machineCatalog[name].machine, persistedSnapshot ? { snapshot: persistedSnapshot as never } : { input });
}

export function runWorkflowEvents<TMachineName extends MachineName>(
  name: TMachineName,
  input: WorkflowInput,
  events: Array<WorkflowEventFor<TMachineName>>
) {
  const actor = createWorkflowActor(name, input);
  actor.start();
  for (const event of events) {
    actor.send(withActorName(name, String(actor.getSnapshot().value), event) as never);
  }
  const snapshot = actor.getSnapshot();
  const persisted = actor.getPersistedSnapshot();
  actor.stop();
  return {
    value: String(snapshot.value),
    context: snapshot.context as WorkflowContext,
    persisted
  };
}

export class InMemoryWorkflowStore {
  private readonly snapshotsByWorkflowId = new Map<string, MachineSnapshotRecord>();
  private readonly workflowIdByAggregate = new Map<string, string>();
  private readonly persistedSnapshots = new Map<string, unknown>();
  private readonly transitionLogs: MachineTransitionRecord[] = [];
  private readonly failureEvents: ObservableFailureEvent[] = [];
  private readonly spanRecords: WorkflowSpan[] = [];
  private readonly outboxIntents: WorkflowOutboxIntent[] = [];
  private readonly killSwitchUsers = new Set<string>();
  private committedTransactions = 0;

  async transaction<T>(handler: () => Promise<T> | T): Promise<T> {
    const rollback = {
      snapshotsByWorkflowId: new Map(this.snapshotsByWorkflowId),
      workflowIdByAggregate: new Map(this.workflowIdByAggregate),
      persistedSnapshots: new Map(this.persistedSnapshots),
      transitionLogs: [...this.transitionLogs],
      failureEvents: [...this.failureEvents],
      spanRecords: [...this.spanRecords],
      outboxIntents: [...this.outboxIntents],
      killSwitchUsers: new Set(this.killSwitchUsers)
    };
    try {
      const result = await handler();
      this.committedTransactions += 1;
      return result;
    } catch (error) {
      this.snapshotsByWorkflowId.clear();
      rollback.snapshotsByWorkflowId.forEach((value, key) => this.snapshotsByWorkflowId.set(key, value));
      this.workflowIdByAggregate.clear();
      rollback.workflowIdByAggregate.forEach((value, key) => this.workflowIdByAggregate.set(key, value));
      this.persistedSnapshots.clear();
      rollback.persistedSnapshots.forEach((value, key) => this.persistedSnapshots.set(key, value));
      this.transitionLogs.splice(0, this.transitionLogs.length, ...rollback.transitionLogs);
      this.failureEvents.splice(0, this.failureEvents.length, ...rollback.failureEvents);
      this.spanRecords.splice(0, this.spanRecords.length, ...rollback.spanRecords);
      this.outboxIntents.splice(0, this.outboxIntents.length, ...rollback.outboxIntents);
      this.killSwitchUsers.clear();
      rollback.killSwitchUsers.forEach((value) => this.killSwitchUsers.add(value));
      throw error;
    }
  }

  getTransactionCount(): number {
    return this.committedTransactions;
  }

  getSnapshot(workflowId: string): MachineSnapshotRecord | undefined {
    return this.snapshotsByWorkflowId.get(workflowId);
  }

  findSnapshot(machineName: MachineName, aggregateType: string, aggregateId: string): MachineSnapshotRecord | undefined {
    const workflowId = this.workflowIdByAggregate.get(aggregateKey(machineName, aggregateType, aggregateId));
    return workflowId ? this.snapshotsByWorkflowId.get(workflowId) : undefined;
  }

  getPersistedSnapshot(workflowId: string): unknown {
    return this.persistedSnapshots.get(workflowId);
  }

  upsertSnapshot(snapshot: MachineSnapshotRecord, persistedSnapshot: unknown): void {
    const existing = this.snapshotsByWorkflowId.get(snapshot.workflowId);
    const next = existing ? { ...snapshot, id: existing.id, createdAt: existing.createdAt } : snapshot;
    this.snapshotsByWorkflowId.set(next.workflowId, next);
    this.workflowIdByAggregate.set(aggregateKey(next.machineName as MachineName, next.aggregateType, next.aggregateId), next.workflowId);
    this.persistedSnapshots.set(next.workflowId, persistedSnapshot);
  }

  appendTransition(record: MachineTransitionRecord): void {
    this.transitionLogs.push(record);
  }

  appendFailure(record: ObservableFailureEvent): void {
    this.failureEvents.push(record);
  }

  appendSpan(record: WorkflowSpan): void {
    this.spanRecords.push(record);
  }

  appendOutbox(intent: WorkflowOutboxIntent): void {
    this.outboxIntents.push(intent);
  }

  getTransitionLogs(filter: { workflowId?: string } = {}): MachineTransitionRecord[] {
    return this.transitionLogs.filter((record) => !filter.workflowId || record.workflowId === filter.workflowId);
  }

  findTransitionByIdempotency(input: {
    machineName: MachineName;
    aggregateType: string;
    aggregateId: string;
    eventType: string;
    idempotencyKey?: string;
  }): MachineTransitionRecord | undefined {
    if (!input.idempotencyKey) return undefined;
    const workflowId = this.workflowIdByAggregate.get(aggregateKey(input.machineName, input.aggregateType, input.aggregateId));
    if (!workflowId) return undefined;
    return this.transitionLogs.find(
      (record) =>
        record.workflowId === workflowId &&
        record.machineName === input.machineName &&
        record.eventType === input.eventType &&
        record.idempotencyKey === input.idempotencyKey
    );
  }

  getFailures(filter: { workflowId?: string } = {}): ObservableFailureEvent[] {
    return this.failureEvents.filter((record) => !filter.workflowId || record.workflowId === filter.workflowId);
  }

  getSpans(filter: { workflowId?: string } = {}): WorkflowSpan[] {
    return this.spanRecords.filter((record) => !filter.workflowId || record.workflowId === filter.workflowId);
  }

  findSpanForTransition(transition: MachineTransitionRecord): WorkflowSpan | undefined {
    return this.spanRecords.find(
      (span) =>
        span.workflowId === transition.workflowId &&
        span.fromState === transition.fromState &&
        span.toState === transition.toState &&
        span.eventType === transition.eventType &&
        span.idempotencyKey === transition.idempotencyKey
    );
  }

  getOutboxIntents(): WorkflowOutboxIntent[] {
    return [...this.outboxIntents];
  }

  listSnapshots(): MachineSnapshotRecord[] {
    return [...this.snapshotsByWorkflowId.values()];
  }

  activateKillSwitchForUser(userId: string): void {
    this.killSwitchUsers.add(userId);
  }

  isKillSwitchActiveForUser(userId?: string): boolean {
    return Boolean(userId && this.killSwitchUsers.has(userId));
  }
}

export type WorkflowActorHandler = (input: {
  scope: SessionScope;
  machineName: MachineName;
  fromState: string;
  event: WorkflowEvent;
  transition: TransitionDefinition;
  context: WorkflowContext;
}) => Promise<void> | void;

export class WorkflowRuntime {
  constructor(
    private readonly store = new InMemoryWorkflowStore(),
    private readonly actorHandlers: Partial<Record<WorkflowActorName, WorkflowActorHandler>> = {}
  ) {}

  getStore(): InMemoryWorkflowStore {
    return this.store;
  }

  async send<TMachineName extends MachineName>(scope: SessionScope, request: WorkflowSendRequest<TMachineName>): Promise<WorkflowSendResult> {
    const definition = machineCatalog[request.machineName];
    const existing = request.workflowId
      ? this.store.getSnapshot(request.workflowId)
      : this.store.findSnapshot(request.machineName, request.aggregateType, request.aggregateId);
    const idempotencyKey = request.event.idempotencyKey ?? scope.idempotencyKey;
    const replayedTransition = this.store.findTransitionByIdempotency({
      machineName: request.machineName,
      aggregateType: request.aggregateType,
      aggregateId: request.aggregateId,
      eventType: request.event.type,
      idempotencyKey
    });
    if (existing && replayedTransition) {
      const replayedSpan = this.store.findSpanForTransition(replayedTransition) ?? createReplaySpan(scope, request.machineName, replayedTransition);
      return {
        workflowId: existing.workflowId,
        machineName: request.machineName,
        fromState: replayedTransition.fromState,
        toState: replayedTransition.toState,
        snapshot: existing,
        transition: replayedTransition,
        span: replayedSpan,
        persistedSnapshot: this.store.getPersistedSnapshot(existing.workflowId),
        overrideApplied: replayedTransition.eventType === 'KILL_SWITCH_OVERRIDE'
      };
    }
    const persistedSnapshot = existing ? this.store.getPersistedSnapshot(existing.workflowId) : undefined;
    const actor = createWorkflowActor(request.machineName, {
      workflowId: existing?.workflowId,
      tenantId: scope.tenantId,
      aggregateType: request.aggregateType,
      aggregateId: request.aggregateId,
      userId: scope.userId,
      publicProfileId: scope.publicProfileId,
      correlationId: scope.correlationId,
      causationId: scope.causationId,
      idempotencyKey: scope.idempotencyKey,
      killSwitchActive: this.store.isKillSwitchActiveForUser(scope.userId),
      sensitive: request.sensitive
    }, persistedSnapshot);

    actor.start();
    const beforeSnapshot = actor.getSnapshot();
    const fromState = String(beforeSnapshot.value);
    const event = this.resolveKillSwitchOverride(scope, request.machineName, fromState, request.event);
    const transitionDefinition = getTransitionDefinition(definition, fromState, event.type);
    if (!transitionDefinition) {
      actor.stop();
      const failure = this.createObservableFailure(scope, request.machineName, existing?.workflowId ?? randomUUID(), fromState, event, event.reason ?? 'invalid transition');
      await this.store.transaction(() => {
        this.store.appendFailure(failure);
      });
      throw new InvalidWorkflowTransitionError(request.machineName, fromState, event.type);
    }

    const eventWithActor = withActorName(request.machineName, fromState, {
      ...event,
      actorName: request.actorName ?? event.actorName ?? transitionDefinition.actorName,
      causationId: event.causationId ?? scope.causationId,
      idempotencyKey: event.idempotencyKey ?? scope.idempotencyKey
    }) as WorkflowEvent;
    const startedAt = nowIso();
    let status: WorkflowSpan['status'] = 'ok';
    const beforeContext = beforeSnapshot.context as WorkflowContext;
    const beforeOutboxIds = new Set(beforeContext.outboxIntents.map((intent) => intent.id));

    try {
      await this.actorHandlers[transitionDefinition.actorName]?.({
        scope,
        machineName: request.machineName,
        fromState,
        event: eventWithActor,
        transition: transitionDefinition,
        context: beforeSnapshot.context as WorkflowContext
      });
      actor.send(eventWithActor as never);
    } catch (error) {
      status = 'error';
      const reason = error instanceof Error ? error.message : 'workflow actor failed';
      const failedEvent: CommonWorkflowEvent = {
        type: 'ACTOR_FAILED',
        actorName: transitionDefinition.actorName,
        reason,
        causationId: scope.causationId,
        idempotencyKey: scope.idempotencyKey
      };
      actor.send(failedEvent as never);
    }

    const afterSnapshot = actor.getSnapshot();
    const afterContext = afterSnapshot.context as WorkflowContext;
    const toState = String(afterSnapshot.value);
    const snapshotRecord = toMachineSnapshotRecord(scope, request.machineName, request.aggregateType, request.aggregateId, afterSnapshot, existing ? existing.version + 1 : 1);
    const transitionRecord = createTransitionRecord({
      scope,
      workflowId: afterContext.workflowId,
      machineName: request.machineName,
      fromState,
      toState,
      eventType: eventWithActor.type,
      actorName: eventWithActor.actorName ?? transitionDefinition.actorName
    });
    const span = createWorkflowSpan(scope, request.machineName, afterContext.workflowId, fromState, toState, eventWithActor, transitionDefinition.actorName, startedAt, status);
    const outboxIntents = afterContext.outboxIntents.filter((intent) => !beforeOutboxIds.has(intent.id));

    await this.store.transaction(() => {
      this.store.upsertSnapshot(snapshotRecord, actor.getPersistedSnapshot());
      this.store.appendTransition(transitionRecord);
      this.store.appendSpan(span);
      for (const failure of afterContext.observableFailures) {
        this.store.appendFailure(failure);
      }
      for (const intent of outboxIntents) {
        this.store.appendOutbox(intent);
      }
      if (request.machineName === 'killSwitch' && toState === 'active') {
        this.store.activateKillSwitchForUser(scope.userId);
      }
    });
    const persistedSnapshotRecord = this.store.getSnapshot(afterContext.workflowId) ?? snapshotRecord;
    actor.stop();

    return {
      workflowId: afterContext.workflowId,
      machineName: request.machineName,
      fromState,
      toState,
      snapshot: persistedSnapshotRecord,
      transition: transitionRecord,
      span,
      persistedSnapshot: actor.getPersistedSnapshot(),
      overrideApplied: event.type === 'KILL_SWITCH_OVERRIDE'
    };
  }

  async sendMany<TMachineName extends MachineName>(
    scope: SessionScope,
    machineName: TMachineName,
    aggregateType: string,
    aggregateId: string,
    events: Array<WorkflowEventFor<TMachineName>>
  ): Promise<WorkflowSendResult[]> {
    const results: WorkflowSendResult[] = [];
    for (const event of events) {
      results.push(await this.send(scope, { machineName, aggregateType, aggregateId, event }));
    }
    return results;
  }

  listInspectorRows(filter: WorkflowInspectorFilter = {}): WorkflowInspectorRow[] {
    return this.store
      .listSnapshots()
      .filter((snapshot) => matchesInspectorFilter(snapshot, filter))
      .map((snapshot) => {
        const context = snapshot.contextJsonRedacted as unknown as Partial<WorkflowContext>;
        return {
          workflowId: snapshot.workflowId,
          machineName: snapshot.machineName as MachineName,
          aggregateType: snapshot.aggregateType,
          aggregateId: snapshot.aggregateId,
          currentState: snapshot.currentState,
          redactedContext: snapshot.contextJsonRedacted,
          retryCount: context.retryCount ?? 0,
          failedActors: (context.failedActors ?? []) as WorkflowContext['failedActors'],
          idempotencyKey: context.idempotencyKey,
          transitionHistory: this.store.getTransitionLogs({ workflowId: snapshot.workflowId }),
          spans: this.store.getSpans({ workflowId: snapshot.workflowId }),
          mermaid: exportMermaid(snapshot.machineName as MachineName),
          devReplayEvents: machineCatalog[snapshot.machineName as MachineName].devReplayEvents
        };
      });
  }

  async replayDevOnly(scope: SessionScope, workflowId: string, events: WorkflowEvent[]): Promise<WorkflowSendResult[]> {
    const snapshot = this.store.getSnapshot(workflowId);
    if (!snapshot) {
      throw new Error('Workflow not found');
    }
    const definition = machineCatalog[snapshot.machineName as MachineName];
    for (const event of events) {
      if (!definition.devReplayEvents.includes(event.type) || definition.moneyMovingEvents.includes(event.type)) {
        throw new UnsafeDevReplayError(event.type);
      }
    }
    const results: WorkflowSendResult[] = [];
    for (const event of events) {
      results.push(
        await this.send(scope, {
          machineName: snapshot.machineName as MachineName,
          aggregateType: snapshot.aggregateType,
          aggregateId: snapshot.aggregateId,
          workflowId,
          event: { ...event, devReplay: true } as never,
          actorName: 'devInspector'
        })
      );
    }
    return results;
  }

  private resolveKillSwitchOverride<TMachineName extends MachineName>(
    scope: SessionScope,
    machineName: TMachineName,
    fromState: string,
    event: WorkflowEventFor<TMachineName>
  ): WorkflowEvent {
    if (!this.store.isKillSwitchActiveForUser(scope.userId) || !isTradeSubmissionEvent(machineName, event.type)) {
      return event;
    }
    if (!getTransitionDefinition(machineCatalog[machineName], fromState, 'KILL_SWITCH_OVERRIDE')) {
      throw new KillSwitchOverrideError(machineName, event.type);
    }
    return {
      type: 'KILL_SWITCH_OVERRIDE',
      actorName: 'riskEngine',
      reason: 'kill switch active',
      causationId: event.causationId ?? scope.causationId,
      idempotencyKey: event.idempotencyKey ?? scope.idempotencyKey
    };
  }

  private createObservableFailure(
    scope: SessionScope,
    machineName: MachineName,
    workflowId: string,
    state: string,
    event: WorkflowEvent,
    reason: string
  ): ObservableFailureEvent {
    return {
      id: randomUUID(),
      workflowId,
      machineName,
      actorName: event.actorName ?? 'workflowService',
      state,
      eventType: event.type,
      reason,
      correlationId: scope.correlationId,
      createdAt: nowIso()
    };
  }
}

export function toMachineSnapshotRecord(
  scope: Pick<SessionScope, 'tenantId'>,
  machineName: MachineName,
  aggregateType: string,
  aggregateId: string,
  snapshot: SnapshotFrom<AnyStateMachine>,
  version = 1
): MachineSnapshotRecord {
  const context = redactMachineContext(snapshot.context as WorkflowContext);
  const now = nowIso();
  return {
    id: randomUUID(),
    tenantId: scope.tenantId,
    workflowId: context.workflowId,
    machineName,
    aggregateType,
    aggregateId,
    currentState: String(snapshot.value),
    contextJson: context as unknown as Record<string, unknown>,
    contextJsonRedacted: context as unknown as Record<string, unknown>,
    stateValue: String(snapshot.value),
    context: context as unknown as Record<string, unknown>,
    version,
    createdAt: now,
    updatedAt: now
  };
}

export function createTransitionRecord(input: {
  scope: Pick<SessionScope, 'tenantId' | 'userId' | 'publicProfileId' | 'correlationId' | 'causationId' | 'idempotencyKey'>;
  workflowId: string;
  machineName: MachineName;
  fromState: string;
  toState: string;
  eventType: string;
  actorName: WorkflowActorName;
}): MachineTransitionRecord {
  return {
    id: randomUUID(),
    tenantId: input.scope.tenantId,
    workflowId: input.workflowId,
    machineName: input.machineName,
    fromState: input.fromState,
    toState: input.toState,
    eventType: input.eventType,
    actor: input.actorName,
    actorName: input.actorName,
    userId: input.scope.userId,
    publicProfileId: input.scope.publicProfileId,
    actorUserId: input.scope.userId,
    correlationId: input.scope.correlationId,
    causationId: input.scope.causationId,
    idempotencyKey: input.scope.idempotencyKey,
    createdAt: nowIso()
  };
}

export function redactMachineContext(context: WorkflowContext): Omit<WorkflowContext, 'sensitive'> & { sensitive?: string } {
  return {
    ...redactSensitive(context),
    sensitive: context.sensitive ? '[REDACTED]' : undefined
  };
}

export function exportMermaid(machineName: MachineName): string {
  return machineCatalog[machineName].mermaid;
}

export function getTransitionDefinition(
  definition: WorkflowMachineDefinition,
  fromState: string,
  eventType: string
): TransitionDefinition | undefined {
  return definition.transitions[fromState]?.[eventType as WorkflowEvent['type']];
}

export function withActorName<TEvent extends WorkflowEvent>(machineName: MachineName, state: string, event: TEvent): TEvent {
  const transitionDefinition = getTransitionDefinition(machineCatalog[machineName], state, event.type);
  return {
    ...event,
    actorName: event.actorName ?? transitionDefinition?.actorName ?? 'workflowService'
  };
}

function createWorkflowSpan(
  scope: SessionScope,
  machineName: MachineName,
  workflowId: string,
  fromState: string,
  toState: string,
  event: WorkflowEvent,
  actorName: WorkflowActorName,
  startedAt: string,
  status: WorkflowSpan['status']
): WorkflowSpan {
  return {
    id: randomUUID(),
    workflowId,
    machineName,
    fromState,
    toState,
    eventType: event.type,
    actorName,
    correlationId: scope.correlationId,
    idempotencyKey: event.idempotencyKey ?? scope.idempotencyKey,
    status,
    startedAt,
    endedAt: nowIso(),
    attributes: redactSensitive({
      tenantId: scope.tenantId,
      userId: scope.userId,
      publicProfileId: scope.publicProfileId,
      causationId: event.causationId ?? scope.causationId,
      moneyMoving: machineCatalog[machineName].moneyMovingEvents.includes(event.type)
    })
  };
}

function createReplaySpan(scope: SessionScope, machineName: MachineName, transition: MachineTransitionRecord): WorkflowSpan {
  const now = nowIso();
  return {
    id: randomUUID(),
    workflowId: transition.workflowId,
    machineName,
    fromState: transition.fromState,
    toState: transition.toState,
    eventType: transition.eventType,
    actorName: transition.actorName as WorkflowActorName,
    correlationId: scope.correlationId,
    idempotencyKey: transition.idempotencyKey,
    status: 'ok',
    startedAt: now,
    endedAt: now,
    attributes: redactSensitive({
      replayed: true,
      tenantId: scope.tenantId,
      userId: scope.userId,
      publicProfileId: scope.publicProfileId
    })
  };
}

function buildMermaid(
  machineName: MachineName,
  initialState: string,
  transitions: Record<string, Partial<Record<WorkflowEvent['type'], TransitionDefinition>>>,
  finalStates: string[]
): string {
  const lines = ['stateDiagram-v2', `  [*] --> ${initialState}`];
  for (const [fromState, stateTransitions] of Object.entries(transitions)) {
    for (const [eventType, definition] of Object.entries(stateTransitions)) {
      lines.push(`  ${fromState} --> ${definition.target}: ${eventType}`);
    }
  }
  for (const finalState of finalStates) {
    lines.push(`  ${finalState} --> [*]`);
  }
  lines.push(`  note right of ${initialState}: ${machineName} authoritative backend workflow`);
  return lines.join('\n');
}

function aggregateKey(machineName: MachineName, aggregateType: string, aggregateId: string): string {
  return `${machineName}:${aggregateType}:${aggregateId}`;
}

function matchesInspectorFilter(snapshot: MachineSnapshotRecord, filter: WorkflowInspectorFilter): boolean {
  const context = snapshot.contextJsonRedacted as Partial<WorkflowContext>;
  if (filter.machineName && snapshot.machineName !== filter.machineName) return false;
  if (filter.userId && context.userId !== filter.userId) return false;
  if (filter.publicProfileId && context.publicProfileId !== filter.publicProfileId) return false;
  if (filter.profileId && context.publicProfileId !== filter.profileId) return false;
  if (filter.strategyId && snapshot.aggregateId !== filter.strategyId && context.aggregateId !== filter.strategyId) return false;
  if (filter.subscriptionId && snapshot.aggregateId !== filter.subscriptionId && context.aggregateId !== filter.subscriptionId) return false;
  if (filter.orderId && snapshot.aggregateId !== filter.orderId && context.aggregateId !== filter.orderId) return false;
  return true;
}

function isTradeSubmissionEvent(machineName: MachineName, eventType: string): boolean {
  return (
    ['copyTrade', 'orderLifecycle', 'automation'].includes(machineName) &&
    ['APPROVE', 'ORDER_DRAFTED', 'BROKER_SUBMIT_REQUESTED', 'SUBMIT_REQUESTED', 'BROKER_ACCEPTED', 'SUBMITTED', 'PARTIALLY_FILLED', 'FILLED'].includes(eventType)
  );
}
