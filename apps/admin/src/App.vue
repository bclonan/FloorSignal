<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  Activity,
  AlertTriangle,
  Ban,
  Binary,
  Download,
  Flag,
  Gauge,
  History,
  KeyRound,
  Play,
  RefreshCcw,
  ShieldCheck
} from 'lucide-vue-next';
import { useAdminStore } from './stores/admin';

const admin = useAdminStore();
const pendingUserId = ref(admin.userId);
const selectedWorkflow = computed(() => admin.selectedWorkflow);
const replayEvents = computed(() => selectedWorkflow.value?.devReplayEvents ?? []);
const selectedContext = computed(() => JSON.stringify(selectedWorkflow.value?.redactedContext ?? {}, null, 2));

function exportSelectedMermaid() {
  const mermaid = selectedWorkflow.value?.mermaid ?? admin.mermaid;
  if (mermaid) void navigator.clipboard.writeText(mermaid);
}

onMounted(() => {
  void admin.refresh();
  void admin.loadMachine(admin.activeMachine);
});
</script>

<template>
  <main class="min-h-screen bg-slate-100 text-slate-950">
    <header class="border-b border-slate-200 bg-signal-navy px-6 py-5 text-white">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div class="text-sm text-slate-300">Control plane</div>
          <h1 class="text-2xl font-semibold">FloorSignal Admin</h1>
        </div>
        <button class="primary-button" @click="admin.refresh">
          <RefreshCcw class="h-4 w-4" />
          Refresh
        </button>
      </div>
    </header>

    <section class="grid gap-6 p-6 xl:grid-cols-[320px_1fr]">
      <aside class="panel">
        <h2>Scoped Admin Session</h2>
        <label class="field-label" for="admin-user">User id</label>
        <input id="admin-user" v-model="pendingUserId" class="input" placeholder="Paste local user id" />
        <button class="secondary-button mt-3 w-full" @click="admin.setUserId(pendingUserId); admin.refresh()">
          Use Session
        </button>
        <div class="mt-6 space-y-3">
          <div class="control-tile">
            <ShieldCheck class="h-4 w-4 text-emerald-600" />
            Private vault is internal only
          </div>
          <div class="control-tile">
            <AlertTriangle class="h-4 w-4 text-red-600" />
            State changes require scoped audit
          </div>
          <div class="control-tile">
            <Flag class="h-4 w-4 text-amber-600" />
            Real broker execution remains off
          </div>
        </div>
      </aside>

      <div class="space-y-6">
        <div v-if="admin.error" class="notice error">{{ admin.error }}</div>

        <div class="metric-grid">
          <div class="metric">
            <span>Workflows</span>
            <strong>{{ admin.workflows.length }}</strong>
          </div>
          <div class="metric">
            <span>Transitions</span>
            <strong>{{ admin.workflowState?.transitionCount ?? admin.state?.machineTransitions.length ?? 0 }}</strong>
          </div>
          <div class="metric">
            <span>Failed Actors</span>
            <strong>{{ admin.workflowState?.failedActors.length ?? admin.state?.workflowFailures.length ?? 0 }}</strong>
          </div>
          <div class="metric">
            <span>Real Broker Execution</span>
            <strong>{{ admin.state?.featureFlags.realTradingEnabled ? 'On' : 'Off' }}</strong>
          </div>
        </div>

        <section class="panel">
          <div class="panel-header">
            <div>
              <div class="eyebrow">Control state</div>
              <h2>Observability & Risk Controls</h2>
            </div>
            <Activity class="h-5 w-5 text-slate-500" />
          </div>

          <div class="dashboard-grid">
            <div
              v-for="dashboard in admin.observabilityDashboards.slice(0, 8)"
              :key="dashboard.id"
              class="dashboard-tile"
              :class="dashboard.status"
            >
              <div class="flex items-start justify-between gap-3">
                <strong>{{ dashboard.title }}</strong>
                <span class="status-chip" :class="dashboard.status">{{ dashboard.status }}</span>
              </div>
              <div class="mt-3 grid gap-2">
                <div v-for="metric in dashboard.metrics" :key="metric.key" class="metric-line">
                  <span>{{ metric.label }}</span>
                  <b>{{ metric.value }}{{ metric.unit === 'percent' ? '%' : '' }}</b>
                </div>
              </div>
            </div>
          </div>

          <div class="halt-grid">
            <div>
              <div class="subhead">
                <Ban class="h-4 w-4" />
                Activate Halt
              </div>
              <div class="grid gap-3 md:grid-cols-[180px_1fr]">
                <select v-model="admin.haltForm.haltType" class="input compact">
                  <option v-for="haltType in admin.haltTypes" :key="haltType" :value="haltType">{{ haltType }}</option>
                </select>
                <input
                  v-model="admin.haltForm.targetId"
                  class="input compact"
                  :disabled="admin.haltForm.haltType === 'global'"
                  placeholder="Target id, broker id, symbol, strategy, user, subscription, or agent"
                />
              </div>
              <textarea v-model="admin.haltForm.reason" class="input min-h-20" placeholder="Reason required for audit"></textarea>
              <button class="secondary-button mt-3" :disabled="!admin.haltForm.reason" @click="admin.activateHalt">
                <Ban class="h-4 w-4" />
                Activate Control
              </button>
            </div>

            <div>
              <div class="subhead">Active Halt Controls</div>
              <table class="data-table compact-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Target</th>
                    <th>Reason</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="halt in admin.state?.activeHalts" :key="halt.id">
                    <td>{{ halt.haltType }}</td>
                    <td class="mono-cell">{{ halt.targetId ?? 'global' }}</td>
                    <td>{{ halt.reason }}</td>
                    <td>
                      <button class="secondary-button" @click="admin.resolveHalt(halt.id)">Resolve</button>
                    </td>
                  </tr>
                  <tr v-if="!admin.state?.activeHalts.length">
                    <td colspan="4">No active halt controls.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <div class="eyebrow">XState v5</div>
              <h2>Machine Explorer</h2>
            </div>
            <Binary class="h-5 w-5 text-slate-500" />
          </div>
          <div class="machine-tabs">
            <button
              v-for="machine in admin.machineNames"
              :key="machine"
              class="tab-button"
              :class="{ active: admin.activeMachine === machine }"
              @click="admin.loadMachine(machine)"
            >
              {{ machine }}
            </button>
          </div>
          <div class="mt-4 flex justify-end">
            <button class="secondary-button" @click="exportSelectedMermaid">
              <Download class="h-4 w-4" />
              Export Mermaid
            </button>
          </div>
          <pre class="mermaid-box">{{ admin.mermaid }}</pre>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <div class="eyebrow">Deterministic runtime</div>
              <h2>Workflow Instances</h2>
            </div>
            <History class="h-5 w-5 text-slate-500" />
          </div>

          <div class="filter-grid">
            <label>
              <span>User</span>
              <input v-model="admin.workflowFilters.userId" class="input compact" />
            </label>
            <label>
              <span>Profile</span>
              <input v-model="admin.workflowFilters.profileId" class="input compact" />
            </label>
            <label>
              <span>Strategy</span>
              <input v-model="admin.workflowFilters.strategyId" class="input compact" />
            </label>
            <label>
              <span>Subscription</span>
              <input v-model="admin.workflowFilters.subscriptionId" class="input compact" />
            </label>
            <label>
              <span>Order</span>
              <input v-model="admin.workflowFilters.orderId" class="input compact" />
            </label>
            <label>
              <span>Machine</span>
              <select v-model="admin.workflowFilters.machineName" class="input compact">
                <option value="">All</option>
                <option v-for="machine in admin.machineNames" :key="machine" :value="machine">{{ machine }}</option>
              </select>
            </label>
            <button class="secondary-button self-end" @click="admin.refreshWorkflows">
              <RefreshCcw class="h-4 w-4" />
              Apply
            </button>
          </div>

          <div class="explorer-grid">
            <div class="overflow-auto">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Machine</th>
                    <th>State</th>
                    <th>Aggregate</th>
                    <th>Retry</th>
                    <th>Idempotency</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="workflow in admin.workflows"
                    :key="workflow.workflowId"
                    :class="{ active: selectedWorkflow?.workflowId === workflow.workflowId }"
                    @click="admin.selectedWorkflowId = workflow.workflowId"
                  >
                    <td>{{ workflow.machineName }}</td>
                    <td>{{ workflow.currentState }}</td>
                    <td>{{ workflow.aggregateType }}</td>
                    <td>{{ workflow.retryCount }}</td>
                    <td class="mono-cell">{{ workflow.idempotencyKey }}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div v-if="selectedWorkflow" class="workflow-detail">
              <div class="detail-grid">
                <div>
                  <span>Current State</span>
                  <strong>{{ selectedWorkflow.currentState }}</strong>
                </div>
                <div>
                  <span>Retry Count</span>
                  <strong>{{ selectedWorkflow.retryCount }}</strong>
                </div>
                <div>
                  <span>Failed Actors</span>
                  <strong>{{ selectedWorkflow.failedActors.length }}</strong>
                </div>
                <div>
                  <span>Idempotency Key</span>
                  <strong class="break-all">{{ selectedWorkflow.idempotencyKey }}</strong>
                </div>
              </div>

              <div class="mt-5">
                <div class="subhead">
                  <KeyRound class="h-4 w-4" />
                  Redacted Context
                </div>
                <pre class="context-box">{{ selectedContext }}</pre>
              </div>

              <div class="mt-5">
                <div class="subhead">Transition History</div>
                <table class="data-table compact-table">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>From</th>
                      <th>To</th>
                      <th>Actor</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="transition in selectedWorkflow.transitionHistory" :key="transition.id">
                      <td>{{ transition.eventType }}</td>
                      <td>{{ transition.fromState }}</td>
                      <td>{{ transition.toState }}</td>
                      <td>{{ transition.actorName }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div class="mt-5">
                <div class="subhead">Dev Replay</div>
                <div class="flex flex-wrap items-center gap-3">
                  <select v-model="admin.replayEventType" class="input replay-select">
                    <option value="">Safe event</option>
                    <option v-for="event in replayEvents" :key="event" :value="event">{{ event }}</option>
                  </select>
                  <button class="secondary-button" :disabled="!admin.replayEventType" @click="admin.replaySelected">
                    <Play class="h-4 w-4" />
                    Replay
                  </button>
                  <button class="secondary-button" @click="exportSelectedMermaid">
                    <Download class="h-4 w-4" />
                    Mermaid
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div>
              <div class="eyebrow">Audit trail</div>
              <h2>Recent State Changes</h2>
            </div>
            <Gauge class="h-5 w-5 text-slate-500" />
          </div>
          <table class="data-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Subject</th>
                <th>Correlation</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="event in admin.state?.auditLogs.slice(-8).reverse()" :key="event.id">
                <td>{{ event.action }}</td>
                <td>{{ event.subjectType }}</td>
                <td>{{ event.correlationId }}</td>
                <td>{{ new Date(event.createdAt).toLocaleString() }}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </section>
  </main>
</template>
