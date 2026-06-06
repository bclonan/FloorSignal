export type UUID = string;
export type ISODateTime = string;
export type Cents = number;
export type BasisPoints = number;

export type AutomationMode = 'observe' | 'alert' | 'approval_required' | 'auto';
export type RiskLevel = 'low' | 'medium' | 'high' | 'experimental';
export type StrategyVisibility = 'private' | 'public' | 'paid' | 'suspended';
export type StrategyKind = 'human' | 'ai' | 'hybrid';
export type OrderSide = 'buy' | 'sell';
export type OrderType = 'market' | 'limit';
export type RiskDecision = 'PASS' | 'REQUIRE_APPROVAL' | 'BLOCK' | 'PAUSE_SUBSCRIPTION' | 'KILL_SWITCH';
export type OrderStatus =
  | 'draft'
  | 'risk_pending'
  | 'blocked'
  | 'approval_required'
  | 'approved'
  | 'submitting'
  | 'accepted_by_broker'
  | 'rejected_by_broker'
  | 'partially_filled'
  | 'filled'
  | 'cancel_requested'
  | 'canceled'
  | 'expired'
  | 'reconcile_required'
  | 'reconciled';

export interface SessionScope {
  tenantId: string;
  userId: UUID;
  sessionId: string;
  publicProfileId?: UUID;
  accountId?: UUID;
  subscriptionId?: UUID;
  strategyId?: UUID;
  permissions: string[];
  disclosureVersion?: string;
  requestId: string;
  correlationId: string;
  causationId?: string;
  idempotencyKey?: string;
}

export interface PublicProfile {
  id: UUID;
  tenantId: string;
  displayHandle: string;
  avatarUrl?: string;
  bio?: string;
  badges: string[];
  profileKind: 'member' | 'creator' | 'agent' | 'admin';
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface PrivateIdentityVaultRecord {
  id: UUID;
  tenantId: string;
  userId: UUID;
  encryptedEmail?: string;
  encryptedLegalName?: string;
  encryptedPhone?: string;
  encryptedAddress?: string;
  encryptedTaxRef?: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface IdentityProfileLink {
  id: UUID;
  tenantId: string;
  privateIdentityId: UUID;
  publicProfileId: UUID;
  linkPurpose: 'account_owner' | 'creator' | 'agent_owner' | 'payout_owner';
  createdAt: ISODateTime;
}

export interface DisclosureDocument {
  id: UUID;
  version: string;
  title: string;
  body: string;
  active: boolean;
  createdAt: ISODateTime;
}

export interface DisclosureAcceptance {
  id: UUID;
  tenantId: string;
  userId: UUID;
  disclosureDocumentId: UUID;
  disclosureVersion: string;
  acceptedAt: ISODateTime;
  evidenceHash: string;
}

export interface BrokerConnection {
  id: UUID;
  tenantId: string;
  userId: UUID;
  publicProfileId: UUID;
  provider: 'paper' | 'robinhood_agentic' | 'alpaca' | 'interactive_brokers';
  status: 'disconnected' | 'connecting' | 'read_only_connected' | 'trading_enabled' | 'degraded' | 'revoked' | 'failed';
  readOnly: boolean;
  tradingEnabled: boolean;
  tokenRef?: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface BrokerAccountSnapshot {
  id: UUID;
  brokerConnectionId: UUID;
  accountLabel: string;
  totalValueCents: Cents;
  cashCents: Cents;
  buyingPowerCents: Cents;
  tradingEnabled: boolean;
  paper: boolean;
  snapshotAt: ISODateTime;
}

export interface StrategyProfile {
  id: UUID;
  tenantId: string;
  creatorPublicProfileId: UUID;
  name: string;
  slug: string;
  description: string;
  kind: StrategyKind;
  assetClasses: string[];
  riskLevel: RiskLevel;
  visibility: StrategyVisibility;
  verified: boolean;
  currentVersionId: UUID;
  subscriptionPriceCents: Cents;
  publicStatsId?: UUID;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface StrategyPublicStats {
  id: UUID;
  strategyProfileId: UUID;
  period: string;
  returnBps: BasisPoints;
  maxDrawdownBps: BasisPoints;
  winRateBps: BasisPoints;
  subscribers: number;
  signalDelayMinutes: number;
  computedAt: ISODateTime;
}

export interface SubscriptionRule {
  subscriptionId: UUID;
  mode: AutomationMode;
  allocatedCapitalCents: Cents;
  riskMultiplier: number;
  maxPositionBps: BasisPoints;
  maxDailyLossBps: BasisPoints;
  maxTradeCountPerDay: number;
  maxSingleTradeCents: Cents;
  requireApprovalAboveCents: Cents;
  allowMargin: boolean;
  allowOptions: boolean;
  allowedAssetClasses: string[];
  excludedSymbols: string[];
  excludedSectors: string[];
  copyExitBehavior: 'mirror' | 'manual' | 'trailing_stop';
  version: number;
}

export interface StrategySubscription {
  id: UUID;
  tenantId: string;
  userId: UUID;
  subscriberPublicProfileId: UUID;
  strategyProfileId: UUID;
  strategyVersionId: UUID;
  status: 'draft' | 'active' | 'paused_by_user' | 'paused_by_risk' | 'paused_by_broker' | 'canceled' | 'failed';
  rules: SubscriptionRule;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface TradeSignal {
  id: UUID;
  tenantId: string;
  strategyProfileId: UUID;
  strategyVersionId: UUID;
  creatorPublicProfileId: UUID;
  symbol: string;
  side: OrderSide;
  orderType: OrderType;
  quantity?: number;
  notionalCents: Cents;
  sourcePortfolioValueCents: Cents;
  sourcePortfolioBps: BasisPoints;
  assetClass: string;
  rationale?: string;
  publicReleaseAt: ISODateTime;
  createdAt: ISODateTime;
}

export interface OrderIntent {
  id: UUID;
  tenantId: string;
  signalId: UUID;
  subscriptionId: UUID;
  userId: UUID;
  subscriberPublicProfileId: UUID;
  strategyProfileId: UUID;
  brokerAccountId?: UUID;
  symbol: string;
  side: OrderSide;
  orderType: OrderType;
  notionalCents: Cents;
  quantity?: number;
  limitPriceCents?: Cents;
  status: OrderStatus;
  idempotencyKey: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface RiskCheckInput {
  scope: SessionScope;
  subscription: StrategySubscription;
  rules: SubscriptionRule;
  signal: TradeSignal;
  order: OrderIntent;
  account: BrokerAccountSnapshot;
  disclosuresAccepted: boolean;
  activeHalts: PlatformHalt[];
  openOrderSymbols: string[];
  dailyLossCents: Cents;
  tradesToday: number;
  quoteAgeMs: number;
  marketOpen: boolean;
}

export interface RiskCheckResult {
  id: UUID;
  decision: RiskDecision;
  reasons: string[];
  warnings: string[];
  computedExposureCents: Cents;
  clampsApplied: string[];
  ruleVersion: number;
  createdAt: ISODateTime;
}

export interface RelativeSizingInput {
  sourceTradeNotionalCents: Cents;
  sourcePortfolioValueCents: Cents;
  subscriberAllocatedCapitalCents: Cents;
  subscriberRiskMultiplier: number;
  availableCashCents: Cents;
  maxSingleTradeCents: Cents;
  maxPositionBps: BasisPoints;
  minimumOrderCents: Cents;
}

export interface RelativeSizingResult {
  sourcePositionBps: BasisPoints;
  unclampedNotionalCents: Cents;
  finalNotionalCents: Cents;
  clampsApplied: string[];
  requiresApproval: boolean;
}

export interface AuditEvent {
  id: UUID;
  tenantId: string;
  actorUserId?: UUID;
  actorPublicProfileId?: UUID;
  action: string;
  subjectType: string;
  subjectId?: UUID;
  requestId: string;
  correlationId: string;
  idempotencyKey?: string;
  metadata: Record<string, unknown>;
  createdAt: ISODateTime;
}

export interface OutboxEvent {
  id: UUID;
  tenantId: string;
  eventType: string;
  aggregateType: string;
  aggregateId: UUID;
  idempotencyKey?: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'processing' | 'published' | 'failed';
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface MachineSnapshotRecord {
  id: UUID;
  tenantId: string;
  workflowId: UUID;
  machineName: string;
  aggregateType: string;
  aggregateId: UUID;
  currentState: string;
  contextJson: Record<string, unknown>;
  contextJsonRedacted: Record<string, unknown>;
  stateValue: string;
  context: Record<string, unknown>;
  version: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface MachineTransitionRecord {
  id: UUID;
  tenantId: string;
  workflowId: UUID;
  machineName: string;
  fromState: string;
  toState: string;
  eventType: string;
  actor: string;
  actorName: string;
  userId?: UUID;
  publicProfileId?: UUID;
  actorUserId?: UUID;
  correlationId: string;
  causationId?: string;
  idempotencyKey?: string;
  createdAt: ISODateTime;
}

export interface PlatformHalt {
  id: UUID;
  tenantId: string;
  haltType: 'global' | 'broker' | 'symbol' | 'strategy' | 'user' | 'subscription' | 'agent';
  targetId?: UUID | string;
  reason: string;
  active: boolean;
  createdAt: ISODateTime;
}

export interface PortfolioAttributionRow {
  sourceType: 'manual' | 'strategy' | 'agent';
  sourceName: string;
  sourcePublicId?: UUID;
  allocatedCents: Cents;
  realizedPnlCents: Cents;
  unrealizedPnlCents: Cents;
  riskStatus: RiskDecision;
}

export interface PublicStrategyCard {
  id: UUID;
  creatorPublicProfileId: UUID;
  creatorHandle: string;
  name: string;
  slug: string;
  description: string;
  kind: StrategyKind;
  assetClasses: string[];
  riskLevel: RiskLevel;
  verified: boolean;
  subscriptionPriceCents: Cents;
  stats?: StrategyPublicStats;
}

export const PUBLIC_ID_PREFIXES = {
  profile: 'pub',
  strategy: 'str',
  subscription: 'sub',
  signal: 'sig',
  order: 'ord',
  workflow: 'wf'
} as const;

export function nowIso(): ISODateTime {
  return new Date().toISOString();
}
