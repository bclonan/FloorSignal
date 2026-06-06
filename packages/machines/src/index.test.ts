import { describe, expect, it, vi } from 'vitest';
import { createSessionScope } from '@floorsignal/security';
import {
  InMemoryWorkflowStore,
  InvalidWorkflowTransitionError,
  UnsafeDevReplayError,
  WorkflowRuntime,
  exportMermaid,
  machineCatalog,
  redactMachineContext,
  runWorkflowEvents
} from './index.js';

function scope(extra: Partial<ReturnType<typeof createSessionScope>> = {}) {
  return createSessionScope({
    tenantId: 'tenant',
    userId: 'user-1',
    publicProfileId: 'pub-1',
    idempotencyKey: 'idem-1',
    requestId: 'req-1',
    correlationId: 'corr-1',
    ...extra
  });
}

describe('workflow machine catalog', () => {
  it('contains every required authoritative backend workflow', () => {
    expect(Object.keys(machineCatalog).sort()).toEqual(
      [
        'agentTwin',
        'automation',
        'brokerConnection',
        'copyTrade',
        'creatorStrategyPublish',
        'disclosure',
        'killSwitch',
        'moderation',
        'onboarding',
        'orderLifecycle',
        'payout',
        'subscription',
        'tradeSignal'
      ].sort()
    );
    for (const definition of Object.values(machineCatalog)) {
      expect(definition.actorNames.length).toBeGreaterThan(0);
      expect(definition.mermaid).toContain('stateDiagram-v2');
    }
  });

  it('runs valid typed subscription transitions and redacts sensitive context', () => {
    const result = runWorkflowEvents(
      'subscription',
      {
        tenantId: 'tenant',
        aggregateType: 'subscription',
        aggregateId: 'sub-1',
        userId: 'user-1',
        idempotencyKey: 'idem-sub',
        sensitive: { brokerToken: 'secret' }
      },
      [
        { type: 'TIER_SELECTED' },
        { type: 'ALLOCATION_CONFIGURED' },
        { type: 'RISK_RULES_CONFIGURED' },
        { type: 'SUBSCRIPTION_PREVIEWED' },
        { type: 'SUBSCRIPTION_ACTIVATED' }
      ]
    );

    expect(result.value).toBe('active');
    expect(redactMachineContext(result.context).sensitive).toBe('[REDACTED]');
  });

  it('persists snapshots, transition logs, spans, and outbox intents', async () => {
    const runtime = new WorkflowRuntime();
    const result = await runtime.send(scope(), {
      machineName: 'disclosure',
      aggregateType: 'disclosure',
      aggregateId: 'v1',
      event: { type: 'DISCLOSURE_VIEWED' }
    });
    await runtime.send(scope(), {
      machineName: 'disclosure',
      aggregateType: 'disclosure',
      aggregateId: 'v1',
      event: { type: 'DISCLOSURE_CHECKED' }
    });
    const accepted = await runtime.send(scope(), {
      machineName: 'disclosure',
      aggregateType: 'disclosure',
      aggregateId: 'v1',
      event: { type: 'DISCLOSURE_ACCEPTED', sensitive: { email: 'hidden@example.com' } }
    });

    expect(result.fromState).toBe('required');
    expect(accepted.toState).toBe('accepted');
    expect(accepted.snapshot.version).toBe(3);
    expect(accepted.snapshot.contextJson.sensitive).toBe('[REDACTED]');
    expect(accepted.snapshot.contextJsonRedacted.sensitive).toBe('[REDACTED]');
    expect(accepted.transition.actor).toBe('disclosureGate');
    expect(runtime.getStore().getTransitionLogs({ workflowId: accepted.workflowId })).toHaveLength(3);
    expect(runtime.getStore().getSpans({ workflowId: accepted.workflowId })).toHaveLength(3);
    expect(runtime.getStore().getOutboxIntents().some((event) => event.eventType === 'workflow.disclosure_accepted')).toBe(true);
    expect(runtime.getStore().getTransactionCount()).toBe(3);
  });

  it('replays a retried workflow event by idempotency key without reapplying the transition', async () => {
    const store = new InMemoryWorkflowStore();
    const runtime = new WorkflowRuntime(store);
    const scoped = scope({ idempotencyKey: 'idem-view-disclosure' });
    const first = await runtime.send(scoped, {
      machineName: 'disclosure',
      aggregateType: 'disclosure',
      aggregateId: 'v1',
      event: { type: 'DISCLOSURE_VIEWED' }
    });
    const replayed = await runtime.send(scoped, {
      machineName: 'disclosure',
      aggregateType: 'disclosure',
      aggregateId: 'v1',
      event: { type: 'DISCLOSURE_VIEWED' }
    });

    expect(replayed.transition.id).toBe(first.transition.id);
    expect(store.getTransitionLogs({ workflowId: first.workflowId })).toHaveLength(1);
    expect(store.getTransactionCount()).toBe(1);
  });

  it('rolls back partial workflow persistence when a transaction fails', async () => {
    const store = new InMemoryWorkflowStore();
    await expect(
      store.transaction(() => {
        store.appendFailure({
          id: 'failure-1',
          workflowId: 'workflow-1',
          machineName: 'orderLifecycle',
          actorName: 'riskEngine',
          state: 'riskPending',
          eventType: 'ACTOR_FAILED',
          reason: 'forced rollback',
          correlationId: 'corr-1',
          createdAt: new Date().toISOString()
        });
        throw new Error('rollback');
      })
    ).rejects.toThrow('rollback');

    expect(store.getFailures()).toHaveLength(0);
    expect(store.getTransactionCount()).toBe(0);
  });

  it('rejects invalid transitions and records observable failures', async () => {
    const runtime = new WorkflowRuntime();

    await expect(
      runtime.send(scope(), {
        machineName: 'orderLifecycle',
        aggregateType: 'order',
        aggregateId: 'ord-1',
        event: { type: 'SUBMIT_REQUESTED' }
      })
    ).rejects.toBeInstanceOf(InvalidWorkflowTransitionError);

    expect(runtime.getStore().getFailures()).toHaveLength(1);
  });

  it('records failed actor events and retry count', async () => {
    const failingActor = vi.fn(async () => {
      throw new Error('risk provider unavailable');
    });
    const runtime = new WorkflowRuntime(new InMemoryWorkflowStore(), {
      riskEngine: failingActor
    });

    const result = await runtime.send(scope(), {
      machineName: 'orderLifecycle',
      aggregateType: 'order',
      aggregateId: 'ord-2',
      event: { type: 'RISK_STARTED' }
    });

    expect(result.toState).toBe('blocked');
    expect(failingActor).toHaveBeenCalledOnce();
    const inspector = runtime.listInspectorRows({ orderId: 'ord-2' })[0];
    expect(inspector.failedActors[0].actorName).toBe('riskEngine');
    expect(inspector.retryCount).toBe(1);
  });

  it('prevents money-moving dev replay and allows safe replay events only', async () => {
    const runtime = new WorkflowRuntime();
    const result = await runtime.send(scope(), {
      machineName: 'tradeSignal',
      aggregateType: 'trade_signal',
      aggregateId: 'sig-1',
      event: { type: 'SIGNAL_NORMALIZED' }
    });

    await expect(runtime.replayDevOnly(scope(), result.workflowId, [{ type: 'PUBLISH' }])).rejects.toBeInstanceOf(UnsafeDevReplayError);
    await expect(runtime.replayDevOnly(scope(), result.workflowId, [{ type: 'SIGNAL_ENRICHED' }])).rejects.toBeInstanceOf(
      InvalidWorkflowTransitionError
    );
  });

  it('applies kill-switch override before trade submission states', async () => {
    const runtime = new WorkflowRuntime();
    await runtime.send(scope({ idempotencyKey: 'kill-1' }), {
      machineName: 'killSwitch',
      aggregateType: 'user',
      aggregateId: 'user-1',
      event: { type: 'KILL_REQUESTED' }
    });
    await runtime.send(scope(), {
      machineName: 'killSwitch',
      aggregateType: 'user',
      aggregateId: 'user-1',
      event: { type: 'CANCEL_PENDING_ORDERS' }
    });
    await runtime.send(scope(), {
      machineName: 'killSwitch',
      aggregateType: 'user',
      aggregateId: 'user-1',
      event: { type: 'PAUSE_AUTOMATIONS' }
    });
    await runtime.send(scope(), {
      machineName: 'killSwitch',
      aggregateType: 'user',
      aggregateId: 'user-1',
      event: { type: 'KILL_ACTIVE' }
    });

    await runtime.send(scope(), {
      machineName: 'orderLifecycle',
      aggregateType: 'order',
      aggregateId: 'ord-3',
      event: { type: 'RISK_STARTED' }
    });
    await runtime.send(scope(), {
      machineName: 'orderLifecycle',
      aggregateType: 'order',
      aggregateId: 'ord-3',
      event: { type: 'APPROVAL_REQUIRED' }
    });
    const overridden = await runtime.send(scope(), {
      machineName: 'orderLifecycle',
      aggregateType: 'order',
      aggregateId: 'ord-3',
      event: { type: 'APPROVE' }
    });

    expect(overridden.overrideApplied).toBe(true);
    expect(overridden.toState).toBe('canceled');
    expect(overridden.transition.eventType).toBe('KILL_SWITCH_OVERRIDE');
  });

  it('exports Mermaid diagrams for the admin explorer', () => {
    expect(exportMermaid('copyTrade')).toContain('BROKER_SUBMIT_REQUESTED');
  });
});
