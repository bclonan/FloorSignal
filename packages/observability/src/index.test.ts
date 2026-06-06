import { describe, expect, it } from 'vitest';
import { buildObservabilityReport } from './index.js';

describe('observability report', () => {
  it('summarizes dashboards, active controls, and workflow failures', () => {
    const report = buildObservabilityReport({
      auditLogs: [
        {
          id: 'audit-1',
          tenantId: 'tenant',
          action: 'kill_switch.triggered',
          subjectType: 'user',
          subjectId: 'user-1',
          requestId: 'req-1',
          correlationId: 'corr-1',
          metadata: {},
          createdAt: '2026-01-01T00:00:00.000Z'
        }
      ],
      riskEvents: [
        {
          id: 'risk-1',
          decision: 'PAUSE_SUBSCRIPTION',
          reasons: ['symbol_halt_active'],
          warnings: [],
          computedExposureCents: 0,
          clampsApplied: [],
          ruleVersion: 1,
          createdAt: '2026-01-01T00:00:00.000Z'
        }
      ],
      workflowFailures: [
        {
          workflowId: 'wf-1',
          machineName: 'copyTrade',
          actorName: 'riskEngine',
          eventType: 'ACTOR_FAILED',
          reason: 'test failure',
          createdAt: '2026-01-01T00:00:00.000Z'
        }
      ],
      workflowSpans: [
        {
          workflowId: 'wf-2',
          machineName: 'orderLifecycle',
          eventType: 'APPROVE',
          actorName: 'workflowService',
          status: 'ok',
          startedAt: '2026-01-01T00:00:00.000Z',
          endedAt: '2026-01-01T00:00:00.250Z'
        }
      ],
      transitions: [],
      outboxEvents: [],
      halts: [
        {
          id: 'halt-1',
          tenantId: 'tenant',
          haltType: 'symbol',
          targetId: 'AAPL',
          reason: 'test halt',
          active: true,
          createdAt: '2026-01-01T00:00:00.000Z'
        }
      ],
      brokerHealth: [{ provider: 'paper', ok: true, mode: 'paper', message: 'Paper broker is available' }]
    });

    expect(report.dashboards.map((dashboard) => dashboard.id)).toContain('broker-health');
    expect(report.dashboards.find((dashboard) => dashboard.id === 'copy-trade-failures')?.status).toBe('critical');
    expect(report.controls).toEqual([
      {
        id: 'halt-1',
        label: 'symbol',
        active: true,
        targetId: 'AAPL',
        reason: 'test halt'
      }
    ]);
  });
});
