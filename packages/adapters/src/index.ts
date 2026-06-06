import { randomUUID } from 'node:crypto';
import type { BrokerAccountSnapshot, OrderIntent, SessionScope } from '@floorsignal/domain';
import { nowIso } from '@floorsignal/domain';

export interface BrokerPosition {
  id: string;
  accountId: string;
  symbol: string;
  quantity: number;
  marketValueCents: number;
  avgCostCents: number;
  sourceOrderId?: string;
}

export interface BrokerOrder {
  id: string;
  accountId: string;
  orderIntentId: string;
  symbol: string;
  side: OrderIntent['side'];
  orderType: OrderIntent['orderType'];
  notionalCents: number;
  status: 'previewed' | 'submitted' | 'filled' | 'canceled' | 'rejected';
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderPreview {
  id: string;
  accountId: string;
  orderIntentId: string;
  estimatedCostCents: number;
  estimatedFeesCents: number;
  warnings: string[];
  createdAt: string;
}

export interface BrokerAdapter {
  connect(scope: SessionScope): Promise<BrokerAccountSnapshot>;
  disconnect(scope: SessionScope, accountId: string): Promise<void>;
  getAccounts(scope: SessionScope): Promise<BrokerAccountSnapshot[]>;
  getBalances(scope: SessionScope, accountId: string): Promise<BrokerAccountSnapshot>;
  getPositions(scope: SessionScope, accountId: string): Promise<BrokerPosition[]>;
  getOrders(scope: SessionScope, accountId: string): Promise<BrokerOrder[]>;
  createOrder(scope: SessionScope, accountId: string, order: OrderIntent): Promise<BrokerOrder>;
  previewOrder(scope: SessionScope, accountId: string, order: OrderIntent): Promise<OrderPreview>;
  cancelOrder(scope: SessionScope, accountId: string, brokerOrderId: string): Promise<BrokerOrder>;
  getFills(scope: SessionScope, accountId: string): Promise<BrokerOrder[]>;
  healthCheck(): Promise<{ provider: string; ok: boolean; mode: 'paper' | 'real'; message: string }>;
}

export class PaperBrokerAdapter implements BrokerAdapter {
  private readonly accountsByUser = new Map<string, BrokerAccountSnapshot>();
  private readonly ordersByAccount = new Map<string, BrokerOrder[]>();
  private readonly positionsByAccount = new Map<string, BrokerPosition[]>();

  async connect(scope: SessionScope): Promise<BrokerAccountSnapshot> {
    const existing = this.accountsByUser.get(scope.userId);
    if (existing) {
      return existing;
    }

    const account: BrokerAccountSnapshot = {
      id: randomUUID(),
      brokerConnectionId: randomUUID(),
      accountLabel: 'Paper Trading',
      totalValueCents: 100_000_00,
      cashCents: 100_000_00,
      buyingPowerCents: 100_000_00,
      tradingEnabled: true,
      paper: true,
      snapshotAt: nowIso()
    };

    this.accountsByUser.set(scope.userId, account);
    this.ordersByAccount.set(account.id, []);
    this.positionsByAccount.set(account.id, []);
    return account;
  }

  async disconnect(_scope: SessionScope, accountId: string): Promise<void> {
    this.ordersByAccount.delete(accountId);
    this.positionsByAccount.delete(accountId);
  }

  async getAccounts(scope: SessionScope): Promise<BrokerAccountSnapshot[]> {
    const account = this.accountsByUser.get(scope.userId);
    return account ? [account] : [];
  }

  async getBalances(_scope: SessionScope, accountId: string): Promise<BrokerAccountSnapshot> {
    return this.requireAccount(accountId);
  }

  async getPositions(_scope: SessionScope, accountId: string): Promise<BrokerPosition[]> {
    this.requireAccount(accountId);
    return [...(this.positionsByAccount.get(accountId) ?? [])];
  }

  async getOrders(_scope: SessionScope, accountId: string): Promise<BrokerOrder[]> {
    this.requireAccount(accountId);
    return [...(this.ordersByAccount.get(accountId) ?? [])];
  }

  async previewOrder(_scope: SessionScope, accountId: string, order: OrderIntent): Promise<OrderPreview> {
    const account = this.requireAccount(accountId);
    const warnings: string[] = [];
    if (order.notionalCents > account.cashCents) {
      warnings.push('paper_cash_shortfall_preview');
    }
    return {
      id: randomUUID(),
      accountId,
      orderIntentId: order.id,
      estimatedCostCents: order.notionalCents,
      estimatedFeesCents: 0,
      warnings,
      createdAt: nowIso()
    };
  }

  async createOrder(_scope: SessionScope, accountId: string, order: OrderIntent): Promise<BrokerOrder> {
    const account = this.requireAccount(accountId);
    const orders = this.ordersByAccount.get(accountId) ?? [];
    const existing = orders.find((brokerOrder) => brokerOrder.idempotencyKey === order.idempotencyKey);
    if (existing) {
      return existing;
    }

    if (order.notionalCents > account.cashCents && order.side === 'buy') {
      const rejected = this.buildOrder(accountId, order, 'rejected');
      orders.push(rejected);
      this.ordersByAccount.set(accountId, orders);
      return rejected;
    }

    const brokerOrder = this.buildOrder(accountId, order, 'filled');
    orders.push(brokerOrder);
    this.ordersByAccount.set(accountId, orders);

    if (order.side === 'buy') {
      const nextCash = account.cashCents - order.notionalCents;
      this.accountsByUser.set(_scope.userId, {
        ...account,
        cashCents: nextCash,
        buyingPowerCents: nextCash,
        snapshotAt: nowIso()
      });
      const positions = this.positionsByAccount.get(accountId) ?? [];
      positions.push({
        id: randomUUID(),
        accountId,
        symbol: order.symbol,
        quantity: order.quantity ?? Math.max(1, Math.floor(order.notionalCents / 10_000)),
        marketValueCents: order.notionalCents,
        avgCostCents: order.notionalCents,
        sourceOrderId: order.id
      });
      this.positionsByAccount.set(accountId, positions);
    }

    return brokerOrder;
  }

  async cancelOrder(_scope: SessionScope, accountId: string, brokerOrderId: string): Promise<BrokerOrder> {
    const orders = this.ordersByAccount.get(accountId) ?? [];
    const existing = orders.find((order) => order.id === brokerOrderId);
    if (!existing) {
      throw new Error('Broker order not found');
    }
    const canceled = { ...existing, status: 'canceled' as const, updatedAt: nowIso() };
    this.ordersByAccount.set(
      accountId,
      orders.map((order) => (order.id === brokerOrderId ? canceled : order))
    );
    return canceled;
  }

  async getFills(_scope: SessionScope, accountId: string): Promise<BrokerOrder[]> {
    return (this.ordersByAccount.get(accountId) ?? []).filter((order) => order.status === 'filled');
  }

  async healthCheck(): Promise<{ provider: string; ok: boolean; mode: 'paper'; message: string }> {
    return {
      provider: 'paper',
      ok: true,
      mode: 'paper',
      message: 'Paper broker is available'
    };
  }

  private buildOrder(accountId: string, order: OrderIntent, status: BrokerOrder['status']): BrokerOrder {
    const now = nowIso();
    return {
      id: randomUUID(),
      accountId,
      orderIntentId: order.id,
      symbol: order.symbol,
      side: order.side,
      orderType: order.orderType,
      notionalCents: order.notionalCents,
      status,
      idempotencyKey: order.idempotencyKey,
      createdAt: now,
      updatedAt: now
    };
  }

  private requireAccount(accountId: string): BrokerAccountSnapshot {
    const account = [...this.accountsByUser.values()].find((candidate) => candidate.id === accountId);
    if (!account) {
      throw new Error('Paper account not found');
    }
    return account;
  }
}

export class FeatureFlaggedBrokerAdapter implements BrokerAdapter {
  constructor(
    private readonly provider: 'robinhood_agentic' | 'alpaca' | 'interactive_brokers',
    private readonly enabled: boolean
  ) {}

  async connect(): Promise<BrokerAccountSnapshot> {
    this.assertEnabled();
  }
  async disconnect(): Promise<void> {
    this.assertEnabled();
  }
  async getAccounts(): Promise<BrokerAccountSnapshot[]> {
    this.assertEnabled();
  }
  async getBalances(): Promise<BrokerAccountSnapshot> {
    this.assertEnabled();
  }
  async getPositions(): Promise<BrokerPosition[]> {
    this.assertEnabled();
  }
  async getOrders(): Promise<BrokerOrder[]> {
    this.assertEnabled();
  }
  async createOrder(): Promise<BrokerOrder> {
    this.assertEnabled();
  }
  async previewOrder(): Promise<OrderPreview> {
    this.assertEnabled();
  }
  async cancelOrder(): Promise<BrokerOrder> {
    this.assertEnabled();
  }
  async getFills(): Promise<BrokerOrder[]> {
    this.assertEnabled();
  }
  async healthCheck(): Promise<{ provider: string; ok: boolean; mode: 'real'; message: string }> {
    return {
      provider: this.provider,
      ok: this.enabled,
      mode: 'real',
      message: this.enabled ? 'Adapter feature flag enabled; credentials still required' : 'Adapter disabled by feature flag'
    };
  }

  private assertEnabled(): never {
    throw new Error(`${this.provider} broker adapter is disabled by feature flag`);
  }
}
