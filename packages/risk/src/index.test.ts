import { describe, expect, it } from 'vitest';
import type { BrokerAccountSnapshot, RiskCheckInput, StrategySubscription, TradeSignal } from '@floorsignal/domain';
import { nowIso } from '@floorsignal/domain';
import { createSessionScope } from '@floorsignal/security';
import { RelativeSizingEngine, RiskEngine } from './index.js';

const subscription: StrategySubscription = {
  id: 'sub-1',
  tenantId: 'tenant',
  userId: 'user-1',
  subscriberPublicProfileId: 'pub-1',
  strategyProfileId: 'strategy-1',
  strategyVersionId: 'version-1',
  status: 'active',
  rules: {
    subscriptionId: 'sub-1',
    mode: 'approval_required',
    allocatedCapitalCents: 100_000,
    riskMultiplier: 1,
    maxPositionBps: 1000,
    maxDailyLossBps: 500,
    maxTradeCountPerDay: 10,
    maxSingleTradeCents: 20_000,
    requireApprovalAboveCents: 5_000,
    allowMargin: false,
    allowOptions: false,
    allowedAssetClasses: ['stocks'],
    excludedSymbols: [],
    excludedSectors: [],
    copyExitBehavior: 'mirror',
    version: 1
  },
  createdAt: nowIso(),
  updatedAt: nowIso()
};

const signal: TradeSignal = {
  id: 'sig-1',
  tenantId: 'tenant',
  strategyProfileId: 'strategy-1',
  strategyVersionId: 'version-1',
  creatorPublicProfileId: 'pub-creator',
  symbol: 'NVDA',
  side: 'buy',
  orderType: 'market',
  notionalCents: 10_000,
  sourcePortfolioValueCents: 1_000_000,
  sourcePortfolioBps: 100,
  assetClass: 'stocks',
  publicReleaseAt: nowIso(),
  createdAt: nowIso()
};

const account: BrokerAccountSnapshot = {
  id: 'acct-1',
  brokerConnectionId: 'broker-1',
  accountLabel: 'Paper',
  totalValueCents: 100_000,
  cashCents: 50_000,
  buyingPowerCents: 50_000,
  tradingEnabled: true,
  paper: true,
  snapshotAt: nowIso()
};

function riskInput(overrides: Partial<RiskCheckInput> = {}): RiskCheckInput {
  const order = {
    id: 'order-1',
    tenantId: 'tenant',
    signalId: signal.id,
    subscriptionId: subscription.id,
    userId: 'user-1',
    subscriberPublicProfileId: 'pub-1',
    strategyProfileId: signal.strategyProfileId,
    symbol: signal.symbol,
    side: signal.side,
    orderType: signal.orderType,
    notionalCents: 6_000,
    status: 'risk_pending' as const,
    idempotencyKey: 'order-1',
    createdAt: nowIso(),
    updatedAt: nowIso()
  };

  return {
    scope: createSessionScope({ tenantId: 'tenant', userId: 'user-1' }),
    subscription,
    rules: subscription.rules,
    signal,
    order,
    account,
    disclosuresAccepted: true,
    activeHalts: [],
    openOrderSymbols: [],
    dailyLossCents: 0,
    tradesToday: 0,
    quoteAgeMs: 1000,
    marketOpen: true,
    ...overrides
  };
}

describe('relative sizing', () => {
  it('calculates proportional notional and clamps by risk controls', () => {
    const result = new RelativeSizingEngine().calculate({
      sourceTradeNotionalCents: 50_000,
      sourcePortfolioValueCents: 1_000_000,
      subscriberAllocatedCapitalCents: 200_000,
      subscriberRiskMultiplier: 1,
      availableCashCents: 4_000,
      maxSingleTradeCents: 20_000,
      maxPositionBps: 1000,
      minimumOrderCents: 100
    });

    expect(result.sourcePositionBps).toBe(500);
    expect(result.unclampedNotionalCents).toBe(10_000);
    expect(result.finalNotionalCents).toBe(4_000);
    expect(result.clampsApplied).toContain('available_cash');
  });
});

describe('risk engine', () => {
  it('requires approval when the user configured approval mode', () => {
    const result = new RiskEngine().evaluate(riskInput());
    expect(result.decision).toBe('REQUIRE_APPROVAL');
    expect(result.warnings).toContain('approval_threshold_reached');
  });

  it('blocks when disclosures are missing', () => {
    const result = new RiskEngine().evaluate(riskInput({ disclosuresAccepted: false }));
    expect(result.decision).toBe('BLOCK');
    expect(result.reasons).toContain('disclosure_required');
  });

  it('pauses when a symbol halt is active', () => {
    const result = new RiskEngine().evaluate(
      riskInput({
        activeHalts: [
          {
            id: 'halt-1',
            tenantId: 'tenant',
            haltType: 'symbol',
            targetId: 'NVDA',
            reason: 'manual risk control',
            active: true,
            createdAt: nowIso()
          }
        ]
      })
    );
    expect(result.decision).toBe('PAUSE_SUBSCRIPTION');
    expect(result.reasons).toContain('symbol_halt_active');
  });
});
