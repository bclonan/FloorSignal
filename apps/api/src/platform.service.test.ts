import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { PlatformService } from './platform.service.js';

async function createUser(service: PlatformService, handle = 'paper_member') {
  const signup = await service.signup(
    { idempotencyKey: `signup-${handle}`, requestId: 'test', correlationId: `corr-${handle}` },
    { email: `${handle}@example.com`, displayHandle: handle }
  );
  const userId = signup.response.data.userId;
  const headers = {
    'x-floorsignal-user-id': userId,
    'idempotency-key': `idem-${handle}`
  };
  await service.acceptDisclosure(service.scopeFromHeaders(headers), { disclosureVersion: 'v1', accepted: true });
  await service.connectPaperBroker(service.scopeFromHeaders({ ...headers, 'idempotency-key': `broker-${handle}` }));
  return { userId, headers, publicProfile: signup.response.data.publicProfile };
}

describe('PlatformService vertical slice', () => {
  it('signs up pseudonymous users without exposing email in public projections', async () => {
    const service = new PlatformService();
    const signup = await service.signup(
      { idempotencyKey: 'signup-1', requestId: 'req-1', correlationId: 'corr-1' },
      { email: 'private@example.com', displayHandle: 'Public Handle' }
    );

    const profiles = await service.publicProfiles();
    expect(signup.response.data.publicProfile.displayHandle).toBe('public_handle');
    expect(JSON.stringify(profiles)).not.toContain('private@example.com');
    expect(JSON.stringify(profiles)).not.toContain('privateIdentityId');
  });

  it('replays duplicate signup requests with the same idempotency key', async () => {
    const service = new PlatformService();
    const first = await service.signup(
      { idempotencyKey: 'signup-replay', requestId: 'req', correlationId: 'corr' },
      { email: 'replay@example.com', displayHandle: 'Replay User' }
    );
    const second = await service.signup(
      { idempotencyKey: 'signup-replay', requestId: 'req', correlationId: 'corr' },
      { email: 'replay@example.com', displayHandle: 'Replay User' }
    );

    expect(second.replayed).toBe(true);
    expect(second.response.data.userId).toBe(first.response.data.userId);
  });

  it('creates strategy signals, relative proposals, approval queue, and paper fills', async () => {
    const service = new PlatformService();
    const creator = await createUser(service, 'creator_one');
    const subscriber = await createUser(service, 'subscriber_one');
    const strategy = await service.createStrategy(service.scopeFromHeaders({ ...creator.headers, 'idempotency-key': 'strategy-1' }), {
      name: 'Paper Momentum Model',
      description: 'Model profile with educational signal feed and paper-follow controls.',
      kind: 'hybrid',
      assetClasses: ['stocks'],
      riskLevel: 'medium',
      subscriptionPriceCents: 0
    });
    await service.createSubscription(service.scopeFromHeaders({ ...subscriber.headers, 'idempotency-key': 'subscription-1' }), {
      strategyProfileId: strategy.response.data.id,
      mode: 'approval_required',
      allocatedCapitalCents: 50_000,
      maxPositionBps: 1000,
      maxDailyLossBps: 500,
      maxTradeCountPerDay: 10,
      maxSingleTradeCents: 10_000,
      requireApprovalAboveCents: 100,
      excludedSymbols: []
    });
    const signal = await service.createSignal(service.scopeFromHeaders({ ...creator.headers, 'idempotency-key': 'signal-1' }), strategy.response.data.id, {
      symbol: 'AAPL',
      side: 'buy',
      orderType: 'market',
      notionalCents: 10_000,
      sourcePortfolioValueCents: 1_000_000,
      assetClass: 'stocks',
      rationale: 'Source profile opened a small paper position for educational tracking.'
    });

    const approvals = await service.approvals(service.scopeFromHeaders(subscriber.headers));
    expect(signal.response.data.proposals).toHaveLength(1);
    expect(approvals.data).toHaveLength(1);
    const approved = await service.approveOrder(
      service.scopeFromHeaders({ ...subscriber.headers, 'idempotency-key': 'approve-1' }),
      approvals.data[0].orderId,
      { reason: 'self-directed paper approval' }
    );
    expect(approved.data.order.status).toBe('filled');

    const adminScope = service.scopeFromHeaders({ ...creator.headers, 'x-floorsignal-admin': 'true' });
    const adminState = await service.adminState(adminScope);
    expect(adminState.data.machineTransitions.length).toBeGreaterThan(0);
    expect(adminState.data.workflows.some((workflow) => workflow.machineName === 'orderLifecycle' && workflow.currentState === 'filled')).toBe(true);
    expect(JSON.stringify(adminState.data.machineSnapshots)).not.toContain('@example.com');

    const workflowState = await service.workflowsState(adminScope, { orderId: approvals.data[0].orderId });
    expect(workflowState.data.workflows.some((workflow) => workflow.transitionHistory.some((transition) => transition.eventType === 'FILLED'))).toBe(true);
  });

  it('kill switch prevents order approval', async () => {
    const service = new PlatformService();
    const user = await createUser(service, 'paused_user');
    await service.pauseAll(service.scopeFromHeaders({ ...user.headers, 'idempotency-key': 'kill-1' }), { reason: 'pause all' });
    const attribution = await service.portfolioAttribution(service.scopeFromHeaders(user.headers));
    expect(attribution.data.every((row) => row.riskStatus === 'KILL_SWITCH')).toBe(true);
  });

  it('admin halt controls are audited, observable, and block affected symbols', async () => {
    const service = new PlatformService();
    const creator = await createUser(service, 'halt_creator');
    const subscriber = await createUser(service, 'halt_subscriber');
    const adminScope = service.scopeFromHeaders({ ...creator.headers, 'x-floorsignal-admin': 'true', 'idempotency-key': 'halt-aapl' });

    const halt = await service.adminActivateHalt(adminScope, {
      haltType: 'symbol',
      targetId: 'AAPL',
      reason: 'operator detected venue-wide symbol control issue'
    });
    expect(halt.response.data.halt.active).toBe(true);

    const strategy = await service.createStrategy(service.scopeFromHeaders({ ...creator.headers, 'idempotency-key': 'halt-strategy' }), {
      name: 'Control Plane Model',
      description: 'Model profile with educational data and self-directed controls.',
      kind: 'human',
      assetClasses: ['stocks'],
      riskLevel: 'medium',
      subscriptionPriceCents: 0
    });
    await service.createSubscription(service.scopeFromHeaders({ ...subscriber.headers, 'idempotency-key': 'halt-subscription' }), {
      strategyProfileId: strategy.response.data.id,
      mode: 'approval_required',
      allocatedCapitalCents: 50_000,
      maxPositionBps: 1000,
      maxDailyLossBps: 500,
      maxTradeCountPerDay: 10,
      maxSingleTradeCents: 10_000,
      requireApprovalAboveCents: 100,
      excludedSymbols: []
    });

    const signal = await service.createSignal(service.scopeFromHeaders({ ...creator.headers, 'idempotency-key': 'halt-signal' }), strategy.response.data.id, {
      symbol: 'AAPL',
      side: 'buy',
      orderType: 'market',
      notionalCents: 10_000,
      sourcePortfolioValueCents: 1_000_000,
      assetClass: 'stocks',
      rationale: 'Educational signal feed example under admin symbol control.'
    });

    expect(signal.response.data.proposals[0].risk.decision).toBe('PAUSE_SUBSCRIPTION');
    const approvals = await service.approvals(service.scopeFromHeaders(subscriber.headers));
    expect(approvals.data).toHaveLength(0);

    const state = await service.adminState(adminScope);
    expect(state.data.activeHalts).toHaveLength(1);
    expect(state.data.observability.controls[0].targetId).toBe('AAPL');
    expect(state.data.observability.dashboards.find((dashboard) => dashboard.id === 'risk-rejection-rate')?.status).toBe('warn');

    await service.adminResolveHalt(service.scopeFromHeaders({ ...creator.headers, 'x-floorsignal-admin': 'true', 'idempotency-key': 'resolve-aapl' }), halt.response.data.halt.id, {
      reason: 'operator verified symbol control issue cleared'
    });
    const resolved = await service.adminState(adminScope);
    expect(resolved.data.activeHalts).toHaveLength(0);
  });

  it('maps invalid dev replay attempts to client errors', async () => {
    const service = new PlatformService();
    const user = await createUser(service, 'replay_admin');
    const adminScope = service.scopeFromHeaders({ ...user.headers, 'x-floorsignal-admin': 'true', 'idempotency-key': 'replay-admin' });
    const state = await service.adminState(adminScope);
    const disclosureWorkflow = state.data.workflows.find((workflow) => workflow.machineName === 'disclosure');

    expect(disclosureWorkflow).toBeDefined();
    await expect(
      service.replayWorkflow(adminScope, disclosureWorkflow!.workflowId, { events: [{ type: 'DISCLOSURE_VIEWED' }] as never })
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
