import { describe, expect, it } from 'vitest';
import { createSessionScope } from '@floorsignal/security';
import { nowIso } from '@floorsignal/domain';
import { FeatureFlaggedBrokerAdapter, PaperBrokerAdapter } from './index.js';

describe('broker adapters', () => {
  it('executes idempotent paper orders', async () => {
    const scope = createSessionScope({ tenantId: 'tenant', userId: 'user-1' });
    const adapter = new PaperBrokerAdapter();
    const account = await adapter.connect(scope);
    const order = {
      id: 'order-1',
      tenantId: 'tenant',
      signalId: 'signal-1',
      subscriptionId: 'sub-1',
      userId: 'user-1',
      subscriberPublicProfileId: 'pub-1',
      strategyProfileId: 'strategy-1',
      symbol: 'AAPL',
      side: 'buy' as const,
      orderType: 'market' as const,
      notionalCents: 10_000,
      status: 'approved' as const,
      idempotencyKey: 'order-submit-1',
      createdAt: nowIso(),
      updatedAt: nowIso()
    };

    const first = await adapter.createOrder(scope, account.id, order);
    const replay = await adapter.createOrder(scope, account.id, order);
    expect(first.id).toBe(replay.id);
    expect(await adapter.getFills(scope, account.id)).toHaveLength(1);
  });

  it('keeps real broker placeholders disabled', async () => {
    const adapter = new FeatureFlaggedBrokerAdapter('alpaca', false);
    await expect(adapter.connect()).rejects.toThrow('disabled by feature flag');
    expect(await adapter.healthCheck()).toMatchObject({ ok: false, mode: 'real' });
  });
});
