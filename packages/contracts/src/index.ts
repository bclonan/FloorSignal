import { z } from 'zod';
import type {
  AuditEvent,
  BrokerAccountSnapshot,
  MachineSnapshotRecord,
  MachineTransitionRecord,
  PortfolioAttributionRow,
  PlatformHalt,
  PublicProfile,
  PublicStrategyCard,
  RiskCheckResult,
  StrategySubscription,
  TradeSignal
} from '@floorsignal/domain';
import type { ObservableFailureEvent, WorkflowInspectorRow, WorkflowSpan } from '@floorsignal/machines';
import type { ObservabilityReport } from '@floorsignal/observability';

export const idempotencyHeaderName = 'idempotency-key';
export const userHeaderName = 'x-floorsignal-user-id';

export const signupRequestSchema = z.object({
  email: z.string().email(),
  displayHandle: z.string().min(3).max(32).optional()
});

export const acceptDisclosureRequestSchema = z.object({
  disclosureVersion: z.string().min(1),
  accepted: z.literal(true)
});

export const createStrategyRequestSchema = z.object({
  name: z.string().min(3).max(80),
  description: z.string().min(12).max(500),
  kind: z.enum(['human', 'ai', 'hybrid']),
  assetClasses: z.array(z.string()).min(1),
  riskLevel: z.enum(['low', 'medium', 'high', 'experimental']),
  subscriptionPriceCents: z.number().int().min(0).default(0)
});

export const createSubscriptionRequestSchema = z.object({
  strategyProfileId: z.string(),
  mode: z.enum(['observe', 'alert', 'approval_required', 'auto']).default('approval_required'),
  allocatedCapitalCents: z.number().int().min(0),
  maxPositionBps: z.number().int().min(1).max(10_000).default(500),
  maxDailyLossBps: z.number().int().min(1).max(10_000).default(200),
  maxTradeCountPerDay: z.number().int().min(1).max(500).default(10),
  maxSingleTradeCents: z.number().int().min(100).default(10_000),
  requireApprovalAboveCents: z.number().int().min(0).default(0),
  excludedSymbols: z.array(z.string()).default([])
});

export const createTradeSignalRequestSchema = z.object({
  symbol: z.string().min(1).max(12),
  side: z.enum(['buy', 'sell']),
  orderType: z.enum(['market', 'limit']).default('market'),
  notionalCents: z.number().int().min(100),
  sourcePortfolioValueCents: z.number().int().min(1),
  assetClass: z.string().default('stocks'),
  rationale: z.string().max(500).optional()
});

export const orderDecisionRequestSchema = z.object({
  reason: z.string().max(300).optional()
});

export const machineNameSchema = z.enum([
  'onboarding',
  'brokerConnection',
  'disclosure',
  'subscription',
  'tradeSignal',
  'copyTrade',
  'orderLifecycle',
  'automation',
  'agentTwin',
  'creatorStrategyPublish',
  'payout',
  'moderation',
  'killSwitch'
]);

export const adminWorkflowFilterSchema = z.object({
  userId: z.string().optional(),
  publicProfileId: z.string().optional(),
  profileId: z.string().optional(),
  strategyId: z.string().optional(),
  subscriptionId: z.string().optional(),
  orderId: z.string().optional(),
  machineName: machineNameSchema.optional()
});

export const replayWorkflowRequestSchema = z.object({
  events: z
    .array(
      z
        .object({
          type: z.string().min(1).max(80)
        })
        .passthrough()
    )
    .max(10)
    .default([])
});

export const platformHaltTypeSchema = z.enum(['global', 'broker', 'symbol', 'strategy', 'user', 'subscription', 'agent']);

export const adminHaltRequestSchema = z.object({
  haltType: platformHaltTypeSchema,
  targetId: z.string().min(1).max(120).optional(),
  reason: z.string().min(8).max(500)
});

export const adminResolveHaltRequestSchema = z.object({
  reason: z.string().min(8).max(500)
});

export interface ApiEnvelope<T> {
  data: T;
  correlationId: string;
  replayed?: boolean;
}

export interface SignupResponse {
  userId: string;
  publicProfile: PublicProfile;
  nextStep: 'accept_disclosures';
}

export interface PlatformBootstrapResponse {
  publicProfiles: PublicProfile[];
  strategies: PublicStrategyCard[];
  subscriptions: StrategySubscription[];
  brokerAccounts: BrokerAccountSnapshot[];
  approvals: Array<{
    orderId: string;
    symbol: string;
    side: string;
    scaledNotionalCents: number;
    sourceStrategy: string;
    risk: RiskCheckResult;
  }>;
  attribution: PortfolioAttributionRow[];
}

export interface SignalCreationResponse {
  signal: TradeSignal;
  proposals: Array<{
    orderId: string;
    subscriptionId: string;
    risk: RiskCheckResult;
  }>;
}

export interface AdminStateResponse {
  auditLogs: AuditEvent[];
  machineSnapshots: MachineSnapshotRecord[];
  machineTransitions: MachineTransitionRecord[];
  workflowFailures: ObservableFailureEvent[];
  workflowSpans: WorkflowSpan[];
  workflows: WorkflowInspectorRow[];
  riskEvents: RiskCheckResult[];
  activeHalts: PlatformHalt[];
  observability: ObservabilityReport;
  featureFlags: Record<string, boolean>;
}
