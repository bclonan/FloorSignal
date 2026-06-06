<script setup lang="ts">
import { computed, onMounted } from 'vue';
import {
  Activity,
  Bell,
  Bot,
  ChartLine,
  CirclePause,
  ClipboardCheck,
  Gauge,
  Landmark,
  LockKeyhole,
  ShieldCheck,
  SlidersHorizontal,
  Users
} from 'lucide-vue-next';
import { usePlatformStore } from './stores/platform';

const store = usePlatformStore();

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: Gauge },
  { id: 'strategies', label: 'Strategies', icon: ChartLine },
  { id: 'approvals', label: 'Trade Approvals', icon: ClipboardCheck },
  { id: 'portfolio', label: 'Portfolio', icon: Activity },
  { id: 'automations', label: 'Automations', icon: SlidersHorizontal },
  { id: 'floors', label: 'Trading Floors', icon: Users },
  { id: 'agent', label: 'Agent Twin', icon: Bot },
  { id: 'creator', label: 'Creator Studio', icon: Landmark },
  { id: 'settings', label: 'Settings', icon: LockKeyhole }
];

const moneyStatus = computed(() => (store.brokerAccounts.length ? 'Paper account connected' : 'Paper account not connected'));

onMounted(() => {
  void store.refresh();
});
</script>

<template>
  <div class="min-h-screen bg-slate-100 text-slate-950">
    <aside class="fixed inset-y-0 left-0 hidden w-64 bg-signal-navy text-white lg:block">
      <div class="flex h-16 items-center gap-3 border-b border-white/10 px-5">
        <div class="grid h-9 w-9 place-items-center rounded-md bg-signal-orange">
          <ShieldCheck class="h-5 w-5" />
        </div>
        <div>
          <div class="text-lg font-semibold">FloorSignal</div>
          <div class="text-xs text-slate-300">Self-directed controls</div>
        </div>
      </div>
      <nav class="space-y-1 p-3">
        <button
          v-for="item in navItems"
          :key="item.id"
          class="nav-item"
          :class="{ 'bg-white/10 text-white': store.activeView === item.id }"
          @click="store.activeView = item.id"
        >
          <component :is="item.icon" class="h-4 w-4" />
          <span>{{ item.label }}</span>
        </button>
      </nav>
      <div class="absolute bottom-0 left-0 right-0 border-t border-white/10 p-4 text-sm text-slate-300">
        <div class="font-medium text-white">{{ store.handle || 'Pseudonymous profile' }}</div>
        <div>Public identity by default</div>
      </div>
    </aside>

    <main class="lg:pl-64">
      <header class="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-8">
        <div>
          <div class="text-sm text-slate-500">{{ moneyStatus }}</div>
          <h1 class="text-xl font-semibold">What is happening with my money?</h1>
        </div>
        <div class="flex items-center gap-2">
          <span class="status-pill bg-blue-50 text-blue-700">Paper default</span>
          <span class="status-pill bg-emerald-50 text-emerald-700">Identity shield</span>
          <button class="icon-button" title="Notifications">
            <Bell class="h-4 w-4" />
          </button>
          <button class="danger-button" :disabled="!store.signedIn" @click="store.pauseAll">
            <CirclePause class="h-4 w-4" />
            Pause All
          </button>
        </div>
      </header>

      <nav class="mobile-nav lg:hidden" aria-label="Primary navigation">
        <button
          v-for="item in navItems"
          :key="item.id"
          class="mobile-nav-item"
          :class="{ active: store.activeView === item.id }"
          @click="store.activeView = item.id"
        >
          <component :is="item.icon" class="h-4 w-4" />
          <span>{{ item.label }}</span>
        </button>
      </nav>

      <section v-if="!store.signedIn" class="hero-band">
        <div class="hero-panel">
          <div class="eyebrow">Pseudonymous social trading workspace</div>
          <h2>Browse model profiles, observe signal feeds, and paper-follow with self-directed risk controls.</h2>
          <p>
            Public profiles use handles by default. Private identity is reserved for broker connection, payout, recovery, security,
            and legal workflows.
          </p>
          <div class="flex flex-wrap gap-3">
            <button class="primary-button" :disabled="store.loading" @click="store.createDemoAccount">Create Free Account</button>
            <button class="secondary-button" @click="store.activeView = 'strategies'">Explore Profiles</button>
          </div>
        </div>
      </section>

      <section class="content-grid">
        <div v-if="store.error" class="notice error">{{ store.error }}</div>

        <template v-if="store.activeView === 'dashboard'">
          <div class="metric-row">
            <div class="metric"><span>Portfolio Mode</span><strong>Paper</strong></div>
            <div class="metric"><span>Pending Approvals</span><strong>{{ store.approvals.length }}</strong></div>
            <div class="metric"><span>Broker Execution</span><strong>Off</strong></div>
            <div class="metric"><span>Risk Status</span><strong>Controls active</strong></div>
          </div>
          <div class="workspace-grid">
            <section class="panel">
              <div class="panel-header">
                <h2>Money Control</h2>
                <span class="status-pill bg-emerald-50 text-emerald-700">Visible</span>
              </div>
              <ul class="control-list">
                <li><span>What is happening?</span><strong>Paper-follow proposals only</strong></li>
                <li><span>Who caused it?</span><strong>Source strategy or model profile</strong></li>
                <li><span>Risk rule</span><strong>Allocation, daily loss, position size</strong></li>
                <li><span>Instant stop</span><strong>Pause All and per-strategy pause</strong></li>
              </ul>
            </section>
            <section class="panel">
              <div class="panel-header">
                <h2>Setup Path</h2>
                <span class="status-pill bg-blue-50 text-blue-700">Self-directed</span>
              </div>
              <div class="step-list">
                <div class="step done">Pseudonymous profile</div>
                <div class="step done">Disclosure acknowledgement</div>
                <div class="step done">Paper broker account</div>
                <div class="step">Choose paper-follow profile</div>
              </div>
              <button class="primary-button mt-5" :disabled="!store.strategies.length" @click="store.paperFollowFirstStrategy">
                Paper Follow First Profile
              </button>
            </section>
          </div>
        </template>

        <template v-if="store.activeView === 'strategies'">
          <div class="toolbar">
            <h2>Strategy and Model Profiles</h2>
            <button class="secondary-button" @click="store.refresh">Refresh</button>
          </div>
          <div class="strategy-grid">
            <article v-for="strategy in store.strategies" :key="strategy.id" class="strategy-card">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <div class="eyebrow">{{ strategy.creatorHandle }}</div>
                  <h3>{{ strategy.name }}</h3>
                </div>
                <span class="status-pill bg-emerald-50 text-emerald-700" v-if="strategy.verified">Verified data</span>
              </div>
              <p>{{ strategy.description }}</p>
              <div class="metric-row compact">
                <div class="metric"><span>90d return</span><strong>{{ ((strategy.stats?.returnBps || 0) / 100).toFixed(2) }}%</strong></div>
                <div class="metric"><span>Drawdown</span><strong>{{ ((strategy.stats?.maxDrawdownBps || 0) / 100).toFixed(2) }}%</strong></div>
              </div>
              <div class="card-actions">
                <button class="primary-button" :disabled="!store.signedIn" @click="store.paperFollowFirstStrategy">Paper Follow</button>
                <button class="secondary-button">Observe</button>
              </div>
            </article>
          </div>
        </template>

        <template v-if="store.activeView === 'approvals'">
          <div class="toolbar">
            <h2>Approval Queue</h2>
            <span class="status-pill bg-amber-50 text-amber-700">Approval required</span>
          </div>
          <div v-if="!store.approvals.length" class="empty-state">No pending paper trade approvals.</div>
          <article v-for="approval in store.approvals" :key="approval.orderId" class="panel">
            <div class="panel-header">
              <h3>{{ approval.side.toUpperCase() }} {{ approval.symbol }}</h3>
              <span class="status-pill bg-amber-50 text-amber-700">{{ approval.risk.decision }}</span>
            </div>
            <ul class="control-list">
              <li><span>Source</span><strong>{{ approval.sourceStrategy }}</strong></li>
              <li><span>Scaled paper notional</span><strong>${{ (approval.scaledNotionalCents / 100).toFixed(2) }}</strong></li>
              <li><span>Risk rule</span><strong>{{ approval.risk.warnings.join(', ') || 'Within configured controls' }}</strong></li>
              <li><span>Stop control</span><strong>Pause All or reject this proposal</strong></li>
            </ul>
            <div class="card-actions">
              <button class="primary-button" @click="store.approve(approval.orderId)">Approve Paper Order</button>
              <button class="secondary-button" @click="store.reject(approval.orderId)">Reject</button>
              <button class="danger-button" @click="store.pauseAll">Pause All</button>
            </div>
          </article>
        </template>

        <template v-if="store.activeView === 'portfolio'">
          <div class="toolbar">
            <h2>Portfolio Attribution</h2>
            <button class="secondary-button">Export Public-Safe View</button>
          </div>
          <table class="data-table">
            <thead>
              <tr>
                <th>Source</th>
                <th>Allocated</th>
                <th>Paper P/L</th>
                <th>Risk</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in store.attribution" :key="row.sourcePublicId || row.sourceName">
                <td>{{ row.sourceName }}</td>
                <td>${{ (row.allocatedCents / 100).toFixed(2) }}</td>
                <td>${{ ((row.realizedPnlCents + row.unrealizedPnlCents) / 100).toFixed(2) }}</td>
                <td>{{ row.riskStatus }}</td>
              </tr>
            </tbody>
          </table>
        </template>

        <template v-if="['automations', 'floors', 'agent', 'creator', 'settings'].includes(store.activeView)">
          <section class="panel">
            <div class="panel-header">
              <h2>{{ navItems.find((item) => item.id === store.activeView)?.label }}</h2>
              <span class="status-pill bg-slate-100 text-slate-700">Production skeleton</span>
            </div>
            <div class="screen-grid">
              <div class="screen-tile">Public handles and profile settings</div>
              <div class="screen-tile">Disclosure and audit timeline</div>
              <div class="screen-tile">Risk rule editor and pause states</div>
              <div class="screen-tile">Machine state and workflow history</div>
            </div>
          </section>
        </template>
      </section>
    </main>
  </div>
</template>
