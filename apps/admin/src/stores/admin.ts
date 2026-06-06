import { defineStore } from 'pinia';
import type { AdminStateResponse } from '@floorsignal/contracts';

type MachineName =
  | 'onboarding'
  | 'brokerConnection'
  | 'disclosure'
  | 'subscription'
  | 'tradeSignal'
  | 'copyTrade'
  | 'orderLifecycle'
  | 'automation'
  | 'agentTwin'
  | 'creatorStrategyPublish'
  | 'payout'
  | 'moderation'
  | 'killSwitch';

type WorkflowRow = AdminStateResponse['workflows'][number];
type HaltType = AdminStateResponse['activeHalts'][number]['haltType'];

interface AdminWorkflowResponse {
  workflows: WorkflowRow[];
  failedActors: AdminStateResponse['workflowFailures'];
  transitionCount: number;
}

const machineNames: MachineName[] = [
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
];

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4300/api';

async function request<T>(path: string, userId: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && options.body !== null && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  headers.set('idempotency-key', crypto.randomUUID());
  headers.set('x-floorsignal-user-id', userId);
  headers.set('x-floorsignal-admin', 'true');
  const response = await fetch(`${apiBaseUrl}${path}`, { ...options, headers });
  if (!response.ok) throw new Error(await response.text());
  return response.json() as Promise<T>;
}

export const useAdminStore = defineStore('admin', {
  state: () => ({
    userId: localStorage.getItem('floorsignal_user_id') ?? '',
    activeMachine: 'subscription' as MachineName,
    selectedWorkflowId: '',
    workflowFilters: {
      userId: '',
      profileId: '',
      strategyId: '',
      subscriptionId: '',
      orderId: '',
      machineName: ''
    },
    workflowState: null as AdminWorkflowResponse | null,
    state: null as AdminStateResponse | null,
    haltForm: {
      haltType: 'symbol' as HaltType,
      targetId: '',
      reason: ''
    },
    mermaid: '',
    replayEventType: '',
    loading: false,
    error: ''
  }),
  getters: {
    machineNames: () => machineNames,
    workflows: (state) => state.workflowState?.workflows ?? state.state?.workflows ?? [],
    haltTypes: (): HaltType[] => ['global', 'broker', 'symbol', 'strategy', 'user', 'subscription', 'agent'],
    observabilityDashboards: (state) => state.state?.observability.dashboards ?? [],
    selectedWorkflow: (state): WorkflowRow | undefined => {
      const rows = state.workflowState?.workflows ?? state.state?.workflows ?? [];
      return rows.find((row) => row.workflowId === state.selectedWorkflowId) ?? rows[0];
    }
  },
  actions: {
    async refresh() {
      if (!this.userId) {
        this.error = 'Set an admin user id from a local FloorSignal session.';
        return;
      }
      this.loading = true;
      this.error = '';
      try {
        const response = await request<{ data: AdminStateResponse }>('/admin/state', this.userId);
        this.state = response.data;
        this.workflowState = {
          workflows: response.data.workflows,
          failedActors: response.data.workflowFailures,
          transitionCount: response.data.machineTransitions.length
        };
        if (!this.selectedWorkflowId && response.data.workflows.length > 0) {
          this.selectedWorkflowId = response.data.workflows[0].workflowId;
        }
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Admin refresh failed';
      } finally {
        this.loading = false;
      }
    },
    async loadMachine(machineName: MachineName) {
      this.activeMachine = machineName;
      if (!this.userId) return;
      const response = await request<{ data: { mermaid: string } }>(`/admin/machines/${machineName}/mermaid`, this.userId);
      this.mermaid = response.data.mermaid;
    },
    async refreshWorkflows() {
      if (!this.userId) {
        this.error = 'Set an admin user id from a local FloorSignal session.';
        return;
      }
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(this.workflowFilters)) {
        if (value) params.set(key, value);
      }
      const query = params.toString();
      const response = await request<{ data: AdminWorkflowResponse }>(`/admin/workflows${query ? `?${query}` : ''}`, this.userId);
      this.workflowState = response.data;
      if (response.data.workflows.length > 0 && !response.data.workflows.some((row) => row.workflowId === this.selectedWorkflowId)) {
        this.selectedWorkflowId = response.data.workflows[0].workflowId;
      }
    },
    async replaySelected() {
      if (!this.selectedWorkflowId || !this.replayEventType) return;
      await request<{ data: unknown }>(`/admin/workflows/${this.selectedWorkflowId}/replay`, this.userId, {
        method: 'POST',
        body: JSON.stringify({ events: [{ type: this.replayEventType }] })
      });
      await this.refresh();
      await this.refreshWorkflows();
    },
    async activateHalt() {
      if (!this.userId || !this.haltForm.reason) return;
      await request<{ data: unknown }>('/admin/halts', this.userId, {
        method: 'POST',
        body: JSON.stringify({
          haltType: this.haltForm.haltType,
          targetId: this.haltForm.haltType === 'global' ? undefined : this.haltForm.targetId,
          reason: this.haltForm.reason
        })
      });
      this.haltForm.reason = '';
      await this.refresh();
    },
    async resolveHalt(haltId: string) {
      if (!this.userId) return;
      await request<{ data: unknown }>(`/admin/halts/${haltId}/resolve`, this.userId, {
        method: 'POST',
        body: JSON.stringify({ reason: 'operator resolved control after review' })
      });
      await this.refresh();
    },
    setUserId(userId: string) {
      this.userId = userId;
      localStorage.setItem('floorsignal_user_id', userId);
    }
  }
});
