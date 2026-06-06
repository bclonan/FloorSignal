import { defineStore } from 'pinia';
import type { PlatformBootstrapResponse } from '@floorsignal/contracts';
import { apiRequest, type BootstrapEnvelope } from '../services/api';

type SignupEnvelope = {
  response: {
    data: {
      userId: string;
      publicProfile: {
        id: string;
        displayHandle: string;
      };
      nextStep: string;
    };
    correlationId: string;
  };
  replayed?: boolean;
};

export const usePlatformStore = defineStore('platform', {
  state: () => ({
    userId: localStorage.getItem('floorsignal_user_id') ?? '',
    activeView: 'dashboard',
    loading: false,
    error: '',
    bootstrap: null as PlatformBootstrapResponse | null,
    handle: localStorage.getItem('floorsignal_handle') ?? ''
  }),
  getters: {
    signedIn: (state) => Boolean(state.userId),
    strategies: (state) => state.bootstrap?.strategies ?? [],
    approvals: (state) => state.bootstrap?.approvals ?? [],
    attribution: (state) => state.bootstrap?.attribution ?? [],
    brokerAccounts: (state) => state.bootstrap?.brokerAccounts ?? []
  },
  actions: {
    async createDemoAccount() {
      this.loading = true;
      this.error = '';
      try {
        const handle = `floor_member_${Math.random().toString(16).slice(2, 6)}`;
        const result = await apiRequest<SignupEnvelope>('/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ email: `${handle}@example.invalid`, displayHandle: handle })
        });
        this.userId = result.response.data.userId;
        this.handle = result.response.data.publicProfile.displayHandle;
        localStorage.setItem('floorsignal_user_id', this.userId);
        localStorage.setItem('floorsignal_handle', this.handle);
        await apiRequest('/disclosures/accept', {
          method: 'POST',
          userId: this.userId,
          body: JSON.stringify({ disclosureVersion: 'v1', accepted: true })
        });
        await apiRequest('/brokers/paper/connect', { method: 'POST', userId: this.userId });
        await this.refresh();
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Account setup failed';
      } finally {
        this.loading = false;
      }
    },
    async refresh() {
      if (!this.userId) return;
      this.loading = true;
      this.error = '';
      try {
        const response = await apiRequest<BootstrapEnvelope>('/bootstrap', { userId: this.userId });
        this.bootstrap = response.data;
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Refresh failed';
      } finally {
        this.loading = false;
      }
    },
    async paperFollowFirstStrategy() {
      const strategy = this.strategies[0];
      if (!strategy || !this.userId) return;
      await apiRequest('/subscriptions', {
        method: 'POST',
        userId: this.userId,
        body: JSON.stringify({
          strategyProfileId: strategy.id,
          mode: 'approval_required',
          allocatedCapitalCents: 25_000,
          maxPositionBps: 500,
          maxDailyLossBps: 200,
          maxTradeCountPerDay: 5,
          maxSingleTradeCents: 5_000,
          requireApprovalAboveCents: 100,
          excludedSymbols: []
        })
      });
      await this.refresh();
    },
    async approve(orderId: string) {
      await apiRequest(`/orders/${orderId}/approve`, {
        method: 'POST',
        userId: this.userId,
        body: JSON.stringify({ reason: 'self-directed paper approval' })
      });
      await this.refresh();
    },
    async reject(orderId: string) {
      await apiRequest(`/orders/${orderId}/reject`, {
        method: 'POST',
        userId: this.userId,
        body: JSON.stringify({ reason: 'not part of current paper controls' })
      });
      await this.refresh();
    },
    async pauseAll() {
      await apiRequest('/emergency/pause-all', {
        method: 'POST',
        userId: this.userId,
        body: JSON.stringify({ reason: 'user activated instant stop' })
      });
      await this.refresh();
    }
  }
});
