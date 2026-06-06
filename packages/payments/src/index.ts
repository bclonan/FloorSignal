import { randomUUID } from 'node:crypto';

export interface RevenueSplit {
  grossCents: number;
  creatorNetCents: number;
  platformFeeCents: number;
  reserveCents: number;
}

export interface PaymentAdapter {
  createCheckoutSession(input: { userId: string; strategyProfileId: string; amountCents: number }): Promise<{ checkoutUrl: string }>;
  createCustomerPortal(input: { userId: string }): Promise<{ portalUrl: string }>;
  createConnectedAccount(input: { publicProfileId: string }): Promise<{ onboardingUrl: string; accountRef: string }>;
  calculateRevenueSplit(grossCents: number): RevenueSplit;
  createPayout(input: { publicProfileId: string; grossCents: number }): Promise<{ payoutRef: string; status: 'test_mode' }>;
  handleWebhook(input: { idempotencyKey: string; payload: unknown }): Promise<{ received: true }>;
}

export class StripeTestModePaymentAdapter implements PaymentAdapter {
  async createCheckoutSession(input: { userId: string; strategyProfileId: string; amountCents: number }): Promise<{ checkoutUrl: string }> {
    return {
      checkoutUrl: `https://payments.test.floorsignal.local/checkout/${encodeURIComponent(input.strategyProfileId)}?u=${encodeURIComponent(input.userId)}&amount=${input.amountCents}`
    };
  }

  async createCustomerPortal(input: { userId: string }): Promise<{ portalUrl: string }> {
    return { portalUrl: `https://payments.test.floorsignal.local/portal/${encodeURIComponent(input.userId)}` };
  }

  async createConnectedAccount(input: { publicProfileId: string }): Promise<{ onboardingUrl: string; accountRef: string }> {
    const accountRef = `acct_test_${randomUUID().slice(0, 12)}`;
    return {
      accountRef,
      onboardingUrl: `https://payments.test.floorsignal.local/connect/${encodeURIComponent(input.publicProfileId)}`
    };
  }

  calculateRevenueSplit(grossCents: number): RevenueSplit {
    return {
      grossCents,
      creatorNetCents: Math.round(grossCents * 0.7),
      platformFeeCents: Math.round(grossCents * 0.2),
      reserveCents: grossCents - Math.round(grossCents * 0.7) - Math.round(grossCents * 0.2)
    };
  }

  async createPayout(): Promise<{ payoutRef: string; status: 'test_mode' }> {
    return { payoutRef: `po_test_${randomUUID().slice(0, 12)}`, status: 'test_mode' };
  }

  async handleWebhook(): Promise<{ received: true }> {
    return { received: true };
  }
}
