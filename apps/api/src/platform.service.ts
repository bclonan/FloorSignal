import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PaperBrokerAdapter } from '@floorsignal/adapters';
import { loadPlatformEnv } from '@floorsignal/config';
import type {
  AdminStateResponse,
  PlatformBootstrapResponse,
  SignalCreationResponse,
  SignupResponse
} from '@floorsignal/contracts';
import { idempotencyHeaderName, userHeaderName } from '@floorsignal/contracts';
import type {
  AuditEvent,
  BrokerAccountSnapshot,
  OrderIntent,
  OutboxEvent,
  PlatformHalt,
  PortfolioAttributionRow,
  PublicProfile,
  PublicStrategyCard,
  RiskCheckResult,
  SessionScope,
  StrategyProfile,
  StrategyPublicStats,
  StrategySubscription,
  TradeSignal
} from '@floorsignal/domain';
import { nowIso } from '@floorsignal/domain';
import {
  InvalidWorkflowTransitionError,
  UnsafeDevReplayError,
  WorkflowRuntime,
  exportMermaid,
  machineCatalog,
  type MachineName,
  type WorkflowEvent,
  type WorkflowEventFor,
  type WorkflowInspectorFilter
} from '@floorsignal/machines';
import { PlatformLogger, buildObservabilityReport } from '@floorsignal/observability';
import { InMemoryIdentityVaultAdapter } from '@floorsignal/privacy';
import { RelativeSizingEngine, RiskEngine } from '@floorsignal/risk';
import {
  AuthorizationPolicy,
  InMemoryIdempotencyStore,
  assertPublicPayloadSafe,
  createAuditEvent,
  createSessionScope,
  scanForbiddenLanguage,
  stableHash
} from '@floorsignal/security';

type HeaderBag = Record<string, string | string[] | undefined>;

interface UserRecord {
  id: string;
  tenantId: string;
  publicProfileId: string;
  createdAt: string;
}

@Injectable()
export class PlatformService {
  private readonly env = loadPlatformEnv();
  private readonly logger = new PlatformLogger(this.env.NODE_ENV === 'test' ? 'error' : this.env.FLOORSIGNAL_LOG_LEVEL);
  private readonly idempotency = new InMemoryIdempotencyStore();
  private readonly authz = new AuthorizationPolicy();
  private readonly vault = new InMemoryIdentityVaultAdapter();
  private readonly broker = new PaperBrokerAdapter();
  private readonly sizing = new RelativeSizingEngine();
  private readonly risk = new RiskEngine();
  private readonly workflows = new WorkflowRuntime();
  private workflowOutboxCursor = 0;

  private readonly users = new Map<string, UserRecord>();
  private readonly disclosureAcceptances = new Set<string>();
  private readonly strategies = new Map<string, StrategyProfile>();
  private readonly strategyStats = new Map<string, StrategyPublicStats>();
  private readonly subscriptions = new Map<string, StrategySubscription>();
  private readonly signals = new Map<string, TradeSignal>();
  private readonly orders = new Map<string, OrderIntent>();
  private readonly orderRisk = new Map<string, RiskCheckResult>();
  private readonly brokerAccountByUser = new Map<string, BrokerAccountSnapshot>();
  private readonly auditLogs: AuditEvent[] = [];
  private readonly outbox: OutboxEvent[] = [];
  private readonly riskEvents: RiskCheckResult[] = [];
  private readonly halts: PlatformHalt[] = [];
  private seeded = false;

  health() {
    return {
      service: 'floorsignal-api',
      ok: true,
      paperTradingDefault: true,
      realTradingEnabled: this.env.FLOORSIGNAL_REAL_TRADING_ENABLED,
      timestamp: nowIso()
    };
  }

  requestMetaFromHeaders(headers: HeaderBag) {
    return {
      idempotencyKey: header(headers, idempotencyHeaderName) ?? `auto:${randomUUID()}`,
      requestId: header(headers, 'x-request-id') ?? randomUUID(),
      correlationId: header(headers, 'x-correlation-id') ?? randomUUID()
    };
  }

  scopeFromHeaders(headers: HeaderBag): SessionScope {
    const userId = header(headers, userHeaderName);
    if (!userId) {
      throw new BadRequestException(`Missing ${userHeaderName} header`);
    }
    const user = this.users.get(userId);
    if (!user) {
      throw new ForbiddenException('Unknown user session');
    }
    const meta = this.requestMetaFromHeaders(headers);
    return createSessionScope({
      tenantId: user.tenantId,
      userId,
      publicProfileId: user.publicProfileId,
      permissions: header(headers, 'x-floorsignal-admin') === 'true' ? ['admin:*', 'user:*'] : ['user:*'],
      idempotencyKey: meta.idempotencyKey,
      requestId: meta.requestId,
      correlationId: meta.correlationId
    });
  }

  async signup(
    meta: { idempotencyKey: string; requestId: string; correlationId: string },
    input: { email: string; displayHandle?: string }
  ) {
    const anonymousScope = createSessionScope({
      tenantId: this.env.FLOORSIGNAL_TENANT_ID,
      userId: 'anonymous',
      idempotencyKey: meta.idempotencyKey,
      requestId: meta.requestId,
      correlationId: meta.correlationId,
      permissions: ['auth:signup']
    });

    return this.idempotency.run(anonymousScope, meta.idempotencyKey, input, async () => {
      const userId = randomUUID();
      const scope = createSessionScope({
        tenantId: this.env.FLOORSIGNAL_TENANT_ID,
        userId,
        idempotencyKey: meta.idempotencyKey,
        requestId: meta.requestId,
        correlationId: meta.correlationId,
        permissions: ['user:*']
      });
      const privateIdentity = await this.vault.createPrivateIdentity(scope, {
        tenantId: scope.tenantId,
        userId,
        email: input.email
      });
      const publicProfile = await this.vault.createPublicProfile(scope, {
        tenantId: scope.tenantId,
        displayHandle: input.displayHandle,
        profileKind: 'member'
      });
      await this.vault.linkPublicProfile(scope, privateIdentity.id, publicProfile.id, 'account_owner');
      this.users.set(userId, { id: userId, tenantId: scope.tenantId, publicProfileId: publicProfile.id, createdAt: nowIso() });
      const audit = createAuditEvent({ ...scope, publicProfileId: publicProfile.id }, 'user.created', 'user', userId, {
        publicProfileId: publicProfile.id
      });
      this.auditLogs.push(audit);
      this.outboxEvent(scope, 'user.created', 'user', userId, { publicProfileId: publicProfile.id });

      const response: SignupResponse = {
        userId,
        publicProfile,
        nextStep: 'accept_disclosures'
      };
      assertPublicPayloadSafe(response.publicProfile);
      return envelope(response, scope);
    });
  }

  async acceptDisclosure(scope: SessionScope, input: { disclosureVersion: string; accepted: true }) {
    return this.idempotency.run(scope, scope.idempotencyKey ?? `disclosure:${randomUUID()}`, input, async () => {
      this.disclosureAcceptances.add(disclosureKey(scope.userId, input.disclosureVersion));
      this.auditLogs.push(createAuditEvent(scope, 'disclosure.accepted', 'disclosure', input.disclosureVersion, {}));
      this.outboxEvent(scope, 'disclosure.accepted', 'disclosure', input.disclosureVersion, {});
      await this.sendWorkflow(scope, 'disclosure', 'disclosure', `${scope.userId}:${input.disclosureVersion}`, [
        { type: 'DISCLOSURE_VIEWED' },
        { type: 'DISCLOSURE_CHECKED' },
        { type: 'DISCLOSURE_ACCEPTED' }
      ]);
      return envelope({ accepted: true, disclosureVersion: input.disclosureVersion }, scope);
    });
  }

  async connectPaperBroker(scope: SessionScope) {
    this.requireLatestDisclosure(scope);
    return this.idempotency.run(scope, scope.idempotencyKey ?? `paper-connect:${scope.userId}`, {}, async () => {
      const account = await this.broker.connect(scope);
      this.brokerAccountByUser.set(scope.userId, account);
      this.auditLogs.push(createAuditEvent(scope, 'broker.paper_connected', 'broker_account', account.id, { paper: true }));
      this.outboxEvent(scope, 'broker.paper_connected', 'broker_account', account.id, { paper: true });
      await this.sendWorkflow(scope, 'brokerConnection', 'broker_connection', account.brokerConnectionId, [
        { type: 'CONNECT_REQUESTED' },
        { type: 'READ_ONLY_CONNECTED' }
      ]);
      return envelope(account, scope);
    });
  }

  async bootstrap(scope: SessionScope) {
    await this.ensureDemoSeed();
    const approvals = await this.approvals(scope);
    const response: PlatformBootstrapResponse = {
      publicProfiles: await this.vault.listPublicProfiles(),
      strategies: await this.publicStrategyCards(),
      subscriptions: [...this.subscriptions.values()].filter((subscription) => subscription.userId === scope.userId),
      brokerAccounts: this.brokerAccountByUser.get(scope.userId) ? [this.brokerAccountByUser.get(scope.userId)!] : [],
      approvals: approvals.data,
      attribution: this.portfolioAttributionRows(scope)
    };
    assertPublicPayloadSafe({
      publicProfiles: response.publicProfiles,
      strategies: response.strategies,
      approvals: response.approvals
    });
    return envelope(response, scope);
  }

  async publicProfiles() {
    await this.ensureDemoSeed();
    const profiles = await this.vault.listPublicProfiles();
    assertPublicPayloadSafe(profiles);
    return { data: profiles };
  }

  async publicStrategies() {
    await this.ensureDemoSeed();
    const strategies = await this.publicStrategyCards();
    assertPublicPayloadSafe(strategies);
    return { data: strategies };
  }

  async leaderboards() {
    await this.ensureDemoSeed();
    const cards = await this.publicStrategyCards();
    return {
      data: cards
        .slice()
        .sort((left, right) => (right.stats?.returnBps ?? 0) - (left.stats?.returnBps ?? 0))
        .map((strategy, index) => ({
          rank: index + 1,
          strategyId: strategy.id,
          strategyName: strategy.name,
          displayHandle: strategy.creatorHandle,
          verified: strategy.verified,
          riskLevel: strategy.riskLevel,
          returnBps: strategy.stats?.returnBps ?? 0,
          maxDrawdownBps: strategy.stats?.maxDrawdownBps ?? 0
        }))
    };
  }

  async createStrategy(scope: SessionScope, input: {
    name: string;
    description: string;
    kind: StrategyProfile['kind'];
    assetClasses: string[];
    riskLevel: StrategyProfile['riskLevel'];
    subscriptionPriceCents: number;
  }) {
    this.assertNoForbiddenLanguage(`${input.name} ${input.description}`);
    return this.idempotency.run(scope, scope.idempotencyKey ?? `strategy:${stableHash(input)}`, input, async () => {
      const strategyVersionId = randomUUID();
      const strategy: StrategyProfile = {
        id: randomUUID(),
        tenantId: scope.tenantId,
        creatorPublicProfileId: scope.publicProfileId!,
        name: input.name,
        slug: slugify(input.name),
        description: input.description,
        kind: input.kind,
        assetClasses: input.assetClasses,
        riskLevel: input.riskLevel,
        visibility: 'public',
        verified: false,
        currentVersionId: strategyVersionId,
        subscriptionPriceCents: input.subscriptionPriceCents,
        createdAt: nowIso(),
        updatedAt: nowIso()
      };
      const stats = this.defaultStats(strategy.id);
      this.strategies.set(strategy.id, { ...strategy, publicStatsId: stats.id });
      this.strategyStats.set(strategy.id, stats);
      this.auditLogs.push(createAuditEvent(scope, 'strategy.created', 'strategy_profile', strategy.id, { publicProfileId: scope.publicProfileId }));
      this.outboxEvent(scope, 'strategy.created', 'strategy_profile', strategy.id, {});
      await this.sendWorkflow(scope, 'creatorStrategyPublish', 'strategy_profile', strategy.id, [
        { type: 'SUBMIT_VERIFICATION' },
        { type: 'IMPORT_PERFORMANCE' },
        { type: 'METRICS_CALCULATED' },
        { type: 'DISCLOSURES_REQUIRED' },
        { type: 'COMPLIANCE_REVIEW_STARTED' }
      ]);
      return envelope(await this.publicStrategyCard(strategy), scope);
    });
  }

  async createSubscription(scope: SessionScope, input: {
    strategyProfileId: string;
    mode: StrategySubscription['rules']['mode'];
    allocatedCapitalCents: number;
    maxPositionBps: number;
    maxDailyLossBps: number;
    maxTradeCountPerDay: number;
    maxSingleTradeCents: number;
    requireApprovalAboveCents: number;
    excludedSymbols: string[];
  }) {
    this.requireLatestDisclosure(scope);
    const strategy = this.strategies.get(input.strategyProfileId);
    if (!strategy) throw new NotFoundException('Strategy not found');
    if (!this.brokerAccountByUser.has(scope.userId)) throw new BadRequestException('Connect a paper account before subscribing');

    return this.idempotency.run(scope, scope.idempotencyKey ?? `subscription:${stableHash(input)}`, input, async () => {
      const subscriptionId = randomUUID();
      const subscription: StrategySubscription = {
        id: subscriptionId,
        tenantId: scope.tenantId,
        userId: scope.userId,
        subscriberPublicProfileId: scope.publicProfileId!,
        strategyProfileId: strategy.id,
        strategyVersionId: strategy.currentVersionId,
        status: 'active',
        rules: {
          subscriptionId,
          mode: input.mode,
          allocatedCapitalCents: input.allocatedCapitalCents,
          riskMultiplier: 1,
          maxPositionBps: input.maxPositionBps,
          maxDailyLossBps: input.maxDailyLossBps,
          maxTradeCountPerDay: input.maxTradeCountPerDay,
          maxSingleTradeCents: input.maxSingleTradeCents,
          requireApprovalAboveCents: input.requireApprovalAboveCents,
          allowMargin: false,
          allowOptions: false,
          allowedAssetClasses: ['stocks'],
          excludedSymbols: input.excludedSymbols,
          excludedSectors: [],
          copyExitBehavior: 'mirror',
          version: 1
        },
        createdAt: nowIso(),
        updatedAt: nowIso()
      };
      this.subscriptions.set(subscription.id, subscription);
      this.auditLogs.push(createAuditEvent(scope, 'subscription.activated', 'subscription', subscription.id, { mode: input.mode }));
      this.outboxEvent(scope, 'subscription.activated', 'subscription', subscription.id, { strategyProfileId: strategy.id });
      await this.sendWorkflow(scope, 'subscription', 'subscription', subscription.id, [
        { type: 'TIER_SELECTED' },
        { type: 'ALLOCATION_CONFIGURED' },
        { type: 'RISK_RULES_CONFIGURED' },
        { type: 'SUBSCRIPTION_PREVIEWED' },
        { type: 'SUBSCRIPTION_ACTIVATED' }
      ]);
      return envelope(subscription, scope);
    });
  }

  async createSignal(scope: SessionScope, strategyId: string, input: {
    symbol: string;
    side: TradeSignal['side'];
    orderType: TradeSignal['orderType'];
    notionalCents: number;
    sourcePortfolioValueCents: number;
    assetClass: string;
    rationale?: string;
  }) {
    const strategy = this.strategies.get(strategyId);
    if (!strategy) throw new NotFoundException('Strategy not found');
    if (strategy.creatorPublicProfileId !== scope.publicProfileId && !scope.permissions.includes('admin:*')) {
      throw new ForbiddenException('Only the creator profile can emit signals for this strategy');
    }
    this.assertNoForbiddenLanguage(input.rationale ?? '');

    return this.idempotency.run(scope, scope.idempotencyKey ?? `signal:${stableHash({ strategyId, input })}`, input, async () => {
      const signal: TradeSignal = {
        id: randomUUID(),
        tenantId: scope.tenantId,
        strategyProfileId: strategy.id,
        strategyVersionId: strategy.currentVersionId,
        creatorPublicProfileId: strategy.creatorPublicProfileId,
        symbol: input.symbol.toUpperCase(),
        side: input.side,
        orderType: input.orderType,
        notionalCents: input.notionalCents,
        sourcePortfolioValueCents: input.sourcePortfolioValueCents,
        sourcePortfolioBps: Math.round((input.notionalCents / input.sourcePortfolioValueCents) * 10_000),
        assetClass: input.assetClass,
        rationale: input.rationale,
        publicReleaseAt: new Date(Date.now() + this.env.FLOORSIGNAL_PUBLIC_SIGNAL_DELAY_MINUTES * 60_000).toISOString(),
        createdAt: nowIso()
      };
      this.signals.set(signal.id, signal);
      this.auditLogs.push(createAuditEvent(scope, 'trade_signal.created', 'trade_signal', signal.id, { strategyProfileId: strategy.id }));
      this.outboxEvent(scope, 'trade_signal.created', 'trade_signal', signal.id, { strategyProfileId: strategy.id });
      await this.sendWorkflow(scope, 'tradeSignal', 'trade_signal', signal.id, [
        { type: 'SIGNAL_NORMALIZED' },
        { type: 'SIGNAL_DEDUPLICATED' },
        { type: 'SIGNAL_ENRICHED' },
        { type: 'RISK_PRECHECK_STARTED' },
        { type: 'MARK_ELIGIBLE' },
        { type: 'PUBLISH' }
      ]);

      const proposals = await this.fanOutSignal(scope, signal);
      const response: SignalCreationResponse = { signal, proposals };
      return envelope(response, scope);
    });
  }

  async approvals(scope: SessionScope) {
    const approvals = [...this.orders.values()]
      .filter((order) => order.userId === scope.userId && order.status === 'approval_required')
      .map((order) => {
        const strategy = this.strategies.get(order.strategyProfileId);
        return {
          orderId: order.id,
          symbol: order.symbol,
          side: order.side,
          scaledNotionalCents: order.notionalCents,
          sourceStrategy: strategy?.name ?? 'Unknown strategy profile',
          risk: this.orderRisk.get(order.id)!
        };
      });
    return envelope(approvals, scope);
  }

  async approveOrder(scope: SessionScope, orderId: string, _input: { reason?: string }) {
    const order = this.orders.get(orderId);
    if (!order) throw new NotFoundException('Order not found');
    this.authz.assertOwnsUserResource(scope, order.userId);
    if (order.status !== 'approval_required' && order.status !== 'approved') {
      throw new BadRequestException('Order is not awaiting approval');
    }
    const account = this.brokerAccountByUser.get(scope.userId);
    if (!account) throw new BadRequestException('Paper broker account missing');
    const [approvalTransition] = await this.sendWorkflow(scope, 'orderLifecycle', 'order_intent', order.id, [{ type: 'APPROVE' }]);
    if (approvalTransition.overrideApplied) {
      const canceled = { ...order, status: 'canceled' as const, updatedAt: nowIso() };
      this.orders.set(order.id, canceled);
      this.auditLogs.push(createAuditEvent(scope, 'order.kill_switch_override', 'order_intent', order.id, { reason: 'kill switch active' }));
      this.outboxEvent(scope, 'order.kill_switch_override', 'order_intent', order.id, {});
      return envelope({ order: canceled, overrideApplied: true }, scope);
    }
    const approved = { ...order, status: 'approved' as const, updatedAt: nowIso() };
    this.orders.set(order.id, approved);
    await this.sendWorkflow(scope, 'orderLifecycle', 'order_intent', order.id, [{ type: 'SUBMIT_REQUESTED' }]);
    await this.broker.previewOrder(scope, account.id, approved);
    const brokerOrder = await this.broker.createOrder(scope, account.id, approved);
    await this.sendWorkflow(scope, 'orderLifecycle', 'order_intent', order.id, [
      brokerOrder.status === 'rejected' ? { type: 'BROKER_REJECTED' } : { type: 'BROKER_ACCEPTED' }
    ]);
    if (brokerOrder.status === 'filled') {
      await this.sendWorkflow(scope, 'orderLifecycle', 'order_intent', order.id, [{ type: 'FILLED' }]);
    }
    const finalOrder = {
      ...approved,
      status: brokerOrder.status === 'filled' ? ('filled' as const) : brokerOrder.status === 'rejected' ? ('rejected_by_broker' as const) : ('accepted_by_broker' as const),
      updatedAt: nowIso()
    };
    this.orders.set(order.id, finalOrder);
    this.auditLogs.push(createAuditEvent(scope, 'order.approved_and_submitted_paper', 'order_intent', order.id, { brokerOrderId: brokerOrder.id }));
    this.outboxEvent(scope, 'order.paper_submitted', 'order_intent', order.id, { brokerOrderId: brokerOrder.id });
    return envelope({ order: finalOrder, brokerOrder }, scope);
  }

  async rejectOrder(scope: SessionScope, orderId: string, input: { reason?: string }) {
    const order = this.orders.get(orderId);
    if (!order) throw new NotFoundException('Order not found');
    this.authz.assertOwnsUserResource(scope, order.userId);
    await this.sendWorkflow(scope, 'orderLifecycle', 'order_intent', order.id, [{ type: 'CANCEL_REQUESTED' }, { type: 'CANCELED' }]);
    const rejected = { ...order, status: 'canceled' as const, updatedAt: nowIso() };
    this.orders.set(order.id, rejected);
    this.auditLogs.push(createAuditEvent(scope, 'order.user_rejected', 'order_intent', order.id, { reason: input.reason ?? 'user rejected' }));
    return envelope({ order: rejected }, scope);
  }

  async pauseAll(scope: SessionScope, input: { reason?: string }) {
    return this.idempotency.run(scope, scope.idempotencyKey ?? `kill:${scope.userId}`, input, async () => {
      const halt: PlatformHalt = {
        id: randomUUID(),
        tenantId: scope.tenantId,
        haltType: 'user',
        targetId: scope.userId,
        reason: input.reason ?? 'user activated pause all',
        active: true,
        createdAt: nowIso()
      };
      this.halts.push(halt);
      for (const subscription of this.subscriptions.values()) {
        if (subscription.userId === scope.userId && subscription.status === 'active') {
          this.subscriptions.set(subscription.id, { ...subscription, status: 'paused_by_user', updatedAt: nowIso() });
        }
      }
      this.auditLogs.push(createAuditEvent(scope, 'kill_switch.triggered', 'user', scope.userId, { reason: halt.reason }));
      this.outboxEvent(scope, 'kill_switch.triggered', 'user', scope.userId, {});
      await this.sendWorkflow(scope, 'killSwitch', 'user', scope.userId, [
        { type: 'KILL_REQUESTED', reason: halt.reason },
        { type: 'CANCEL_PENDING_ORDERS' },
        { type: 'PAUSE_AUTOMATIONS' },
        { type: 'KILL_ACTIVE' }
      ]);
      return envelope({ active: true, halt }, scope);
    });
  }

  async portfolioAttribution(scope: SessionScope) {
    return envelope(this.portfolioAttributionRows(scope), scope);
  }

  async adminState(scope: SessionScope) {
    this.authz.assertPermission(scope, 'admin:*');
    const response: AdminStateResponse = {
      auditLogs: this.auditLogs,
      machineSnapshots: this.workflows.getStore().listSnapshots(),
      machineTransitions: this.workflows.getStore().getTransitionLogs(),
      workflowFailures: this.workflows.getStore().getFailures(),
      workflowSpans: this.workflows.getStore().getSpans(),
      workflows: this.workflows.listInspectorRows(),
      riskEvents: this.riskEvents,
      activeHalts: this.activeHalts(),
      observability: await this.observabilityReport(),
      featureFlags: {
        realTradingEnabled: this.env.FLOORSIGNAL_REAL_TRADING_ENABLED,
        stripeLiveEnabled: this.env.FLOORSIGNAL_STRIPE_LIVE_ENABLED,
        alpacaEnabled: this.env.FLOORSIGNAL_ALPACA_ENABLED,
        devInspectorEnabled: this.env.FLOORSIGNAL_DEV_INSPECTOR_ENABLED
      }
    };
    return envelope(response, scope);
  }

  async adminObservability(scope: SessionScope) {
    this.authz.assertPermission(scope, 'admin:*');
    return envelope(await this.observabilityReport(), scope);
  }

  async adminActivateHalt(scope: SessionScope, input: { haltType: PlatformHalt['haltType']; targetId?: string; reason: string }) {
    this.authz.assertPermission(scope, 'admin:*');
    if (input.haltType !== 'global' && !input.targetId) {
      throw new BadRequestException('targetId is required for scoped halt controls');
    }
    return this.idempotency.run(scope, scope.idempotencyKey ?? `admin-halt:${stableHash(input)}`, input, async () => {
      const existing = this.halts.find(
        (halt) => halt.active && halt.haltType === input.haltType && String(halt.targetId ?? '') === String(input.targetId ?? '')
      );
      if (existing) {
        return envelope({ halt: existing, activeHalts: this.activeHalts() }, scope);
      }
      const halt: PlatformHalt = {
        id: randomUUID(),
        tenantId: scope.tenantId,
        haltType: input.haltType,
        targetId: input.targetId,
        reason: input.reason,
        active: true,
        createdAt: nowIso()
      };
      this.halts.push(halt);
      this.auditLogs.push(createAuditEvent(scope, 'admin.halt.activated', 'platform_halt', halt.id, {
        haltType: halt.haltType,
        targetId: halt.targetId,
        reason: halt.reason
      }));
      this.outboxEvent(scope, 'admin.halt.activated', 'platform_halt', halt.id, {
        haltType: halt.haltType,
        targetId: halt.targetId
      });
      this.logger.warn('Admin halt activated', scope, { haltType: halt.haltType, targetId: halt.targetId, reason: halt.reason });
      return envelope({ halt, activeHalts: this.activeHalts() }, scope);
    });
  }

  async adminResolveHalt(scope: SessionScope, haltId: string, input: { reason: string }) {
    this.authz.assertPermission(scope, 'admin:*');
    return this.idempotency.run(scope, scope.idempotencyKey ?? `admin-resolve-halt:${haltId}`, input, async () => {
      const index = this.halts.findIndex((halt) => halt.id === haltId);
      if (index < 0) throw new NotFoundException('Halt not found');
      const existing = this.halts[index];
      const resolved = { ...existing, active: false };
      this.halts[index] = resolved;
      this.auditLogs.push(createAuditEvent(scope, 'admin.halt.resolved', 'platform_halt', haltId, {
        haltType: existing.haltType,
        targetId: existing.targetId,
        reason: input.reason
      }));
      this.outboxEvent(scope, 'admin.halt.resolved', 'platform_halt', haltId, {
        haltType: existing.haltType,
        targetId: existing.targetId
      });
      this.logger.info('Admin halt resolved', scope, { haltType: existing.haltType, targetId: existing.targetId, reason: input.reason });
      return envelope({ halt: resolved, activeHalts: this.activeHalts() }, scope);
    });
  }

  async workflowsState(scope: SessionScope, filter: WorkflowInspectorFilter = {}) {
    this.authz.assertPermission(scope, 'admin:*');
    const rows = this.workflows.listInspectorRows(filter);
    return envelope(
      {
        workflows: rows,
        failedActors: this.workflows.getStore().getFailures(),
        transitionCount: rows.reduce((total, row) => total + row.transitionHistory.length, 0)
      },
      scope
    );
  }

  async replayWorkflow(scope: SessionScope, workflowId: string, input: { events?: WorkflowEvent[] }) {
    this.authz.assertPermission(scope, 'admin:*');
    if (this.env.NODE_ENV === 'production' || !this.env.FLOORSIGNAL_DEV_INSPECTOR_ENABLED) {
      throw new ForbiddenException('Dev-only workflow replay is unavailable in production');
    }
    let results: Awaited<ReturnType<WorkflowRuntime['replayDevOnly']>>;
    try {
      results = await this.workflows.replayDevOnly(scope, workflowId, input.events ?? []);
    } catch (error) {
      if (error instanceof InvalidWorkflowTransitionError || error instanceof UnsafeDevReplayError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
    return envelope(
      {
        workflowId,
        results: results.map((result) => ({
          fromState: result.fromState,
          toState: result.toState,
          eventType: result.transition.eventType,
          idempotencyKey: result.transition.idempotencyKey
        }))
      },
      scope
    );
  }

  async machineMermaid(scope: SessionScope, machineName: string) {
    this.authz.assertPermission(scope, 'admin:*');
    if (!(machineName in machineCatalog)) throw new NotFoundException('Machine not found');
    return envelope({ machineName, mermaid: exportMermaid(machineName as MachineName) }, scope);
  }

  private async fanOutSignal(scope: SessionScope, signal: TradeSignal) {
    const proposals: SignalCreationResponse['proposals'] = [];
    const subscriptions = [...this.subscriptions.values()].filter(
      (subscription) => subscription.strategyProfileId === signal.strategyProfileId && subscription.status === 'active'
    );

    for (const subscription of subscriptions) {
      const account = this.brokerAccountByUser.get(subscription.userId);
      if (!account) continue;
      const sizing = this.sizing.calculate(
        {
          sourceTradeNotionalCents: signal.notionalCents,
          sourcePortfolioValueCents: signal.sourcePortfolioValueCents,
          subscriberAllocatedCapitalCents: subscription.rules.allocatedCapitalCents,
          subscriberRiskMultiplier: subscription.rules.riskMultiplier,
          availableCashCents: account.cashCents,
          maxSingleTradeCents: subscription.rules.maxSingleTradeCents,
          maxPositionBps: subscription.rules.maxPositionBps,
          minimumOrderCents: 100
        },
        subscription.rules.requireApprovalAboveCents
      );

      const order: OrderIntent = {
        id: randomUUID(),
        tenantId: scope.tenantId,
        signalId: signal.id,
        subscriptionId: subscription.id,
        userId: subscription.userId,
        subscriberPublicProfileId: subscription.subscriberPublicProfileId,
        strategyProfileId: signal.strategyProfileId,
        brokerAccountId: account.id,
        symbol: signal.symbol,
        side: signal.side,
        orderType: signal.orderType,
        notionalCents: sizing.finalNotionalCents,
        status: 'risk_pending',
        idempotencyKey: `order.propose:${signal.id}:${subscription.id}`,
        createdAt: nowIso(),
        updatedAt: nowIso()
      };
      const risk = this.risk.evaluate({
        scope: { ...scope, userId: subscription.userId, publicProfileId: subscription.subscriberPublicProfileId },
        subscription,
        rules: subscription.rules,
        signal,
        order,
        account,
        disclosuresAccepted: this.hasLatestDisclosure(subscription.userId),
        activeHalts: this.halts,
        openOrderSymbols: [...this.orders.values()]
          .filter((candidate) => candidate.userId === subscription.userId && candidate.status !== 'filled' && candidate.status !== 'canceled')
          .map((candidate) => candidate.symbol.toUpperCase()),
        dailyLossCents: 0,
        tradesToday: 0,
        quoteAgeMs: 1000,
        marketOpen: true
      });

      order.status = risk.decision === 'PASS' && subscription.rules.mode === 'auto' ? 'approved' : risk.decision === 'REQUIRE_APPROVAL' ? 'approval_required' : 'blocked';
      this.orders.set(order.id, order);
      this.orderRisk.set(order.id, risk);
      this.riskEvents.push(risk);
      this.auditLogs.push(createAuditEvent(scope, 'copy_trade.proposed', 'order_intent', order.id, { riskDecision: risk.decision }));
      this.outboxEvent(scope, 'copy_trade.proposed', 'order_intent', order.id, { riskDecision: risk.decision });
      const subscriberScope = { ...scope, userId: subscription.userId, publicProfileId: subscription.subscriberPublicProfileId };
      await this.sendWorkflow(subscriberScope, 'copyTrade', 'order_intent', order.id, [
        { type: 'SUBSCRIPTION_LOADED' },
        { type: 'RELATIVE_SIZING_CALCULATED' },
        { type: 'RISK_CHECK_STARTED' },
        risk.decision === 'PASS' && subscription.rules.mode === 'auto'
          ? { type: 'APPROVE' }
          : risk.decision === 'REQUIRE_APPROVAL'
            ? { type: 'REQUIRE_USER_APPROVAL' }
            : { type: 'REJECT', reason: `risk decision ${risk.decision.toLowerCase()}` }
      ]);
      await this.sendWorkflow(
        subscriberScope,
        'orderLifecycle',
        'order_intent',
        order.id,
        [
          { type: 'RISK_STARTED' },
          risk.decision === 'PASS' && subscription.rules.mode === 'auto'
            ? { type: 'APPROVE' }
            : risk.decision === 'REQUIRE_APPROVAL'
              ? { type: 'APPROVAL_REQUIRED' }
              : { type: 'RISK_BLOCKED' }
        ]
      );
      proposals.push({ orderId: order.id, subscriptionId: subscription.id, risk });
    }
    return proposals;
  }

  private async publicStrategyCards(): Promise<PublicStrategyCard[]> {
    const cards = await Promise.all([...this.strategies.values()].map((strategy) => this.publicStrategyCard(strategy)));
    assertPublicPayloadSafe(cards);
    return cards;
  }

  private async publicStrategyCard(strategy: StrategyProfile): Promise<PublicStrategyCard> {
    const creator = await this.vault.getPublicProfile(strategy.creatorPublicProfileId);
    const card: PublicStrategyCard = {
      id: strategy.id,
      creatorPublicProfileId: strategy.creatorPublicProfileId,
      creatorHandle: creator?.displayHandle ?? 'pseudonymous_creator',
      name: strategy.name,
      slug: strategy.slug,
      description: strategy.description,
      kind: strategy.kind,
      assetClasses: strategy.assetClasses,
      riskLevel: strategy.riskLevel,
      verified: strategy.verified,
      subscriptionPriceCents: strategy.subscriptionPriceCents,
      stats: this.strategyStats.get(strategy.id)
    };
    assertPublicPayloadSafe(card);
    return card;
  }

  private portfolioAttributionRows(scope: SessionScope): PortfolioAttributionRow[] {
    const rows = [...this.subscriptions.values()]
      .filter((subscription) => subscription.userId === scope.userId)
      .map((subscription) => {
        const strategy = this.strategies.get(subscription.strategyProfileId);
        return {
          sourceType: 'strategy' as const,
          sourceName: strategy?.name ?? 'Strategy profile',
          sourcePublicId: strategy?.id,
          allocatedCents: subscription.rules.allocatedCapitalCents,
          realizedPnlCents: 0,
          unrealizedPnlCents: [...this.orders.values()]
            .filter((order) => order.subscriptionId === subscription.id && order.status === 'filled')
            .reduce((total, order) => total + Math.round(order.notionalCents * 0.001), 0),
          riskStatus: this.isUserHalted(scope.userId) ? ('KILL_SWITCH' as const) : ('PASS' as const)
        };
      });
    return rows;
  }

  private requireLatestDisclosure(scope: SessionScope) {
    if (!this.hasLatestDisclosure(scope.userId)) {
      throw new ForbiddenException('Latest disclosure acceptance is required');
    }
  }

  private hasLatestDisclosure(userId: string) {
    return this.disclosureAcceptances.has(disclosureKey(userId, 'v1'));
  }

  private isUserHalted(userId: string) {
    return this.halts.some((halt) => halt.active && halt.haltType === 'user' && halt.targetId === userId);
  }

  private activeHalts() {
    return this.halts.filter((halt) => halt.active);
  }

  private async observabilityReport() {
    return buildObservabilityReport({
      auditLogs: this.auditLogs,
      riskEvents: this.riskEvents,
      workflowFailures: this.workflows.getStore().getFailures(),
      workflowSpans: this.workflows.getStore().getSpans(),
      transitions: this.workflows.getStore().getTransitionLogs(),
      outboxEvents: this.outbox,
      halts: this.halts,
      brokerHealth: [await this.broker.healthCheck()]
    });
  }

  private outboxEvent(scope: SessionScope, eventType: string, aggregateType: string, aggregateId: string, payload: Record<string, unknown>) {
    const now = nowIso();
    this.outbox.push({
      id: randomUUID(),
      tenantId: scope.tenantId,
      eventType,
      aggregateType,
      aggregateId,
      idempotencyKey: scope.idempotencyKey,
      payload,
      status: 'pending',
      createdAt: now,
      updatedAt: now
    });
  }

  private async sendWorkflow<TMachineName extends MachineName>(
    scope: SessionScope,
    machineName: TMachineName,
    aggregateType: string,
    aggregateId: string,
    events: Array<WorkflowEventFor<TMachineName>>
  ) {
    const results = await this.workflows.sendMany(scope, machineName, aggregateType, aggregateId, events);
    for (const result of results) {
      this.auditLogs.push(
        createAuditEvent(scope, 'workflow.transition', aggregateType, aggregateId, {
          workflowId: result.workflowId,
          machineName,
          fromState: result.fromState,
          toState: result.toState,
          eventType: result.transition.eventType,
          actorName: result.transition.actorName,
          idempotencyKey: result.transition.idempotencyKey
        })
      );
    }
    this.flushWorkflowOutbox(scope);
    return results;
  }

  private flushWorkflowOutbox(scope: SessionScope) {
    const intents = this.workflows.getStore().getOutboxIntents();
    for (const intent of intents.slice(this.workflowOutboxCursor)) {
      this.outbox.push({
        id: intent.id,
        tenantId: scope.tenantId,
        eventType: intent.eventType,
        aggregateType: intent.aggregateType,
        aggregateId: intent.aggregateId,
        idempotencyKey: intent.idempotencyKey,
        payload: intent.payload,
        status: 'pending',
        createdAt: intent.createdAt,
        updatedAt: intent.createdAt
      });
    }
    this.workflowOutboxCursor = intents.length;
  }

  private defaultStats(strategyProfileId: string): StrategyPublicStats {
    return {
      id: randomUUID(),
      strategyProfileId,
      period: '90d',
      returnBps: 0,
      maxDrawdownBps: 0,
      winRateBps: 0,
      subscribers: 0,
      signalDelayMinutes: this.env.FLOORSIGNAL_PUBLIC_SIGNAL_DELAY_MINUTES,
      computedAt: nowIso()
    };
  }

  private assertNoForbiddenLanguage(text: string) {
    const matches = scanForbiddenLanguage(text);
    if (matches.length > 0) {
      throw new BadRequestException(`Non-advisory language violation: ${matches.join(', ')}`);
    }
  }

  private async ensureDemoSeed() {
    if (this.seeded) return;
    this.seeded = true;
    const userId = 'demo-creator';
    const scope = createSessionScope({
      tenantId: this.env.FLOORSIGNAL_TENANT_ID,
      userId,
      permissions: ['admin:*'],
      requestId: 'seed',
      correlationId: 'seed'
    });
    const identity = await this.vault.createPrivateIdentity(scope, {
      tenantId: scope.tenantId,
      userId,
      email: 'demo-creator@example.invalid'
    });
    const profile = await this.vault.createPublicProfile(scope, {
      tenantId: scope.tenantId,
      displayHandle: 'alpha_growth_twin',
      profileKind: 'creator',
      bio: 'Pseudonymous model profile with verified paper-performance data.'
    });
    await this.vault.linkPublicProfile(scope, identity.id, profile.id, 'creator');
    this.users.set(userId, { id: userId, tenantId: scope.tenantId, publicProfileId: profile.id, createdAt: nowIso() });
    const strategyVersionId = randomUUID();
    const strategy: StrategyProfile = {
      id: 'demo-strategy-alpha',
      tenantId: scope.tenantId,
      creatorPublicProfileId: profile.id,
      name: 'Alpha Growth Twin',
      slug: 'alpha_growth_twin',
      description: 'Public model profile for educational data, signal feeds, paper follow, and self-directed controls.',
      kind: 'hybrid',
      assetClasses: ['stocks'],
      riskLevel: 'medium',
      visibility: 'public',
      verified: true,
      currentVersionId: strategyVersionId,
      subscriptionPriceCents: 2900,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    this.strategies.set(strategy.id, strategy);
    this.strategyStats.set(strategy.id, {
      id: 'demo-stats-alpha',
      strategyProfileId: strategy.id,
      period: '90d',
      returnBps: 1873,
      maxDrawdownBps: 820,
      winRateBps: 5612,
      subscribers: 2400,
      signalDelayMinutes: this.env.FLOORSIGNAL_PUBLIC_SIGNAL_DELAY_MINUTES,
      computedAt: nowIso()
    });
  }
}

function envelope<T>(data: T, scope: Pick<SessionScope, 'correlationId'>) {
  return { data, correlationId: scope.correlationId };
}

function header(headers: HeaderBag, name: string): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function disclosureKey(userId: string, version: string) {
  return `${userId}:${version}`;
}

function slugify(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}
