import type { AuditEvent, MachineTransitionRecord, OutboxEvent, PlatformHalt, RiskCheckResult, SessionScope } from '@floorsignal/domain';
import { redactSensitive } from '@floorsignal/security';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLog {
  level: LogLevel;
  message: string;
  timestamp: string;
  correlationId?: string;
  requestId?: string;
  userId?: string;
  publicProfileId?: string;
  workflowId?: string;
  machineName?: string;
  machineState?: string;
  metadata?: Record<string, unknown>;
}

export class PlatformLogger {
  constructor(private readonly level: LogLevel = 'info') {}

  info(message: string, scope?: Partial<SessionScope>, metadata: Record<string, unknown> = {}): StructuredLog {
    return this.write('info', message, scope, metadata);
  }

  warn(message: string, scope?: Partial<SessionScope>, metadata: Record<string, unknown> = {}): StructuredLog {
    return this.write('warn', message, scope, metadata);
  }

  error(message: string, scope?: Partial<SessionScope>, metadata: Record<string, unknown> = {}): StructuredLog {
    return this.write('error', message, scope, metadata);
  }

  private write(level: LogLevel, message: string, scope?: Partial<SessionScope>, metadata: Record<string, unknown> = {}): StructuredLog {
    const entry: StructuredLog = {
      level,
      message,
      timestamp: new Date().toISOString(),
      correlationId: scope?.correlationId,
      requestId: scope?.requestId,
      userId: scope?.userId,
      publicProfileId: scope?.publicProfileId,
      metadata: redactSensitive(metadata)
    };
    if (shouldWrite(this.level, level)) {
      // Production deployments should route this JSON to an OpenTelemetry collector.
      console.log(JSON.stringify(entry));
    }
    return entry;
  }
}

export function createSpanAttributes(scope: Partial<SessionScope>, extras: Record<string, unknown> = {}) {
  return redactSensitive({
    tenantId: scope.tenantId,
    userId: scope.userId,
    publicProfileId: scope.publicProfileId,
    requestId: scope.requestId,
    correlationId: scope.correlationId,
    idempotencyKey: scope.idempotencyKey,
    ...extras
  });
}

export interface WorkflowFailureLike {
  workflowId: string;
  machineName: string;
  actorName: string;
  eventType: string;
  reason: string;
  createdAt: string;
}

export interface WorkflowSpanLike {
  workflowId: string;
  machineName: string;
  eventType: string;
  actorName: string;
  status: 'ok' | 'error';
  startedAt: string;
  endedAt: string;
}

export interface BrokerHealthLike {
  provider: string;
  ok: boolean;
  mode: 'paper' | 'real';
  message: string;
}

export interface ObservabilityMetric {
  key: string;
  label: string;
  value: number;
  unit: 'count' | 'ms' | 'percent' | 'ratio';
  status: 'ok' | 'warn' | 'critical';
}

export interface ObservabilityDashboard {
  id: string;
  title: string;
  status: 'ok' | 'warn' | 'critical';
  metrics: ObservabilityMetric[];
  notes: string[];
}

export interface ObservabilityReport {
  generatedAt: string;
  dashboards: ObservabilityDashboard[];
  controls: Array<{
    id: string;
    label: string;
    active: boolean;
    targetId?: string;
    reason?: string;
  }>;
}

export interface ObservabilityReportInput {
  auditLogs: AuditEvent[];
  riskEvents: RiskCheckResult[];
  workflowFailures: WorkflowFailureLike[];
  workflowSpans: WorkflowSpanLike[];
  transitions: MachineTransitionRecord[];
  outboxEvents: OutboxEvent[];
  halts: PlatformHalt[];
  brokerHealth: BrokerHealthLike[];
}

export function buildObservabilityReport(input: ObservabilityReportInput): ObservabilityReport {
  const activeHalts = input.halts.filter((halt) => halt.active);
  const failedOutbox = input.outboxEvents.filter((event) => event.status === 'failed').length;
  const brokerFailures = input.brokerHealth.filter((health) => !health.ok).length;
  const moneyTransitions = input.transitions.filter((transition) =>
    ['APPROVE', 'SUBMIT_REQUESTED', 'BROKER_ACCEPTED', 'FILLED', 'PAYOUT_PAID', 'KILL_SWITCH_OVERRIDE'].includes(transition.eventType)
  );
  const riskBlocks = input.riskEvents.filter((event) => ['BLOCK', 'PAUSE_SUBSCRIPTION', 'KILL_SWITCH'].includes(event.decision)).length;
  const approvalRequired = input.riskEvents.filter((event) => event.decision === 'REQUIRE_APPROVAL').length;
  const killSwitchActivations = input.auditLogs.filter((event) => event.action === 'kill_switch.triggered').length;
  const disclosuresAccepted = input.auditLogs.filter((event) => event.action === 'disclosure.accepted').length;
  const subscriptionFailures = input.workflowFailures.filter((failure) => failure.machineName === 'subscription').length;
  const copyTradeFailures = input.workflowFailures.filter((failure) => failure.machineName === 'copyTrade' || failure.machineName === 'orderLifecycle').length;
  const payoutFailures = input.workflowFailures.filter((failure) => failure.machineName === 'payout').length;
  const tradeLatencyMs = averageDurationMs(input.workflowSpans.filter((span) => span.machineName === 'orderLifecycle'));
  const approvalLatencyMs = averageDurationMs(input.workflowSpans.filter((span) => span.eventType === 'APPROVE'));
  const totalRisk = input.riskEvents.length || 1;

  return {
    generatedAt: new Date().toISOString(),
    dashboards: [
      dashboard('broker-health', 'Broker Adapter Health', brokerFailures > 0 ? 'critical' : 'ok', [
        metric('brokers_total', 'Broker adapters', input.brokerHealth.length, 'count', 'ok'),
        metric('brokers_failed', 'Failed adapters', brokerFailures, 'count', brokerFailures > 0 ? 'critical' : 'ok')
      ], input.brokerHealth.map((health) => `${health.provider}: ${health.message}`)),
      dashboard('trade-submission-latency', 'Trade Submission Latency', tradeLatencyMs > 2_000 ? 'warn' : 'ok', [
        metric('money_transitions', 'Money-moving transitions', moneyTransitions.length, 'count', 'ok'),
        metric('avg_order_workflow_ms', 'Avg order workflow span', tradeLatencyMs, 'ms', tradeLatencyMs > 2_000 ? 'warn' : 'ok')
      ]),
      dashboard('risk-rejection-rate', 'Risk Rejection Rate', riskBlocks > 0 ? 'warn' : 'ok', [
        metric('risk_events', 'Risk events', input.riskEvents.length, 'count', 'ok'),
        metric('risk_block_rate', 'Block/pause rate', Math.round((riskBlocks / totalRisk) * 100), 'percent', riskBlocks > 0 ? 'warn' : 'ok'),
        metric('approval_required', 'Approval required', approvalRequired, 'count', 'ok')
      ]),
      dashboard('approval-queue-latency', 'Approval Queue Latency', approvalLatencyMs > 2_000 ? 'warn' : 'ok', [
        metric('approval_spans', 'Approval spans', input.workflowSpans.filter((span) => span.eventType === 'APPROVE').length, 'count', 'ok'),
        metric('avg_approval_ms', 'Avg approval span', approvalLatencyMs, 'ms', approvalLatencyMs > 2_000 ? 'warn' : 'ok')
      ]),
      dashboard('copy-trade-failures', 'Copy-Trade Workflow Failures', copyTradeFailures > 0 ? 'critical' : 'ok', [
        metric('copy_trade_failures', 'Copy/order failures', copyTradeFailures, 'count', copyTradeFailures > 0 ? 'critical' : 'ok')
      ]),
      dashboard('subscription-failures', 'Subscription Activation Failures', subscriptionFailures > 0 ? 'critical' : 'ok', [
        metric('subscription_failures', 'Subscription failures', subscriptionFailures, 'count', subscriptionFailures > 0 ? 'critical' : 'ok')
      ]),
      dashboard('payment-payout-failures', 'Payment/Payout Failures', payoutFailures > 0 ? 'critical' : 'ok', [
        metric('payout_failures', 'Payout failures', payoutFailures, 'count', payoutFailures > 0 ? 'critical' : 'ok')
      ]),
      dashboard('kill-switch-activations', 'Kill Switch Activations', killSwitchActivations > 0 || activeHalts.length > 0 ? 'warn' : 'ok', [
        metric('kill_switch_events', 'Kill-switch events', killSwitchActivations, 'count', killSwitchActivations > 0 ? 'warn' : 'ok'),
        metric('active_halts', 'Active halt controls', activeHalts.length, 'count', activeHalts.length > 0 ? 'warn' : 'ok')
      ]),
      dashboard('disclosures', 'Disclosures Accepted/Expired', 'ok', [
        metric('disclosures_accepted', 'Accepted disclosures', disclosuresAccepted, 'count', 'ok'),
        metric('disclosure_expired_transitions', 'Expired transitions', input.transitions.filter((transition) => transition.eventType === 'DISCLOSURE_EXPIRED').length, 'count', 'ok')
      ]),
      dashboard('suspicious-creator-activity', 'Suspicious Creator Activity', 'ok', [
        metric('creator_moderation_events', 'Creator moderation events', input.auditLogs.filter((event) => event.action.includes('moderation') || event.action.includes('suspend')).length, 'count', 'ok')
      ]),
      dashboard('public-profile-report-volume', 'Public Profile Report Volume', 'ok', [
        metric('profile_reports', 'Public profile reports', input.auditLogs.filter((event) => event.action === 'public_profile.reported').length, 'count', 'ok')
      ]),
      dashboard('outbox-health', 'Transactional Outbox Health', failedOutbox > 0 ? 'critical' : 'ok', [
        metric('outbox_pending', 'Pending events', input.outboxEvents.filter((event) => event.status === 'pending').length, 'count', 'ok'),
        metric('outbox_failed', 'Failed events', failedOutbox, 'count', failedOutbox > 0 ? 'critical' : 'ok')
      ])
    ],
    controls: activeHalts.map((halt) => ({
      id: halt.id,
      label: halt.haltType,
      active: halt.active,
      targetId: halt.targetId ? String(halt.targetId) : undefined,
      reason: halt.reason
    }))
  };
}

function dashboard(
  id: string,
  title: string,
  status: ObservabilityDashboard['status'],
  metrics: ObservabilityMetric[],
  notes: string[] = []
): ObservabilityDashboard {
  return { id, title, status, metrics, notes };
}

function metric(
  key: string,
  label: string,
  value: number,
  unit: ObservabilityMetric['unit'],
  status: ObservabilityMetric['status']
): ObservabilityMetric {
  return { key, label, value, unit, status };
}

function averageDurationMs(spans: WorkflowSpanLike[]): number {
  if (spans.length === 0) return 0;
  const total = spans.reduce((sum, span) => sum + Math.max(0, Date.parse(span.endedAt) - Date.parse(span.startedAt)), 0);
  return Math.round(total / spans.length);
}

function shouldWrite(configured: LogLevel, actual: LogLevel): boolean {
  const order: LogLevel[] = ['debug', 'info', 'warn', 'error'];
  return order.indexOf(actual) >= order.indexOf(configured);
}
