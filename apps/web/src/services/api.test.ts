import { afterEach, describe, expect, it, vi } from 'vitest';
import { idempotencyHeaderName } from '@floorsignal/contracts';
import { apiRequest } from './api';

function mockJsonResponse(body: unknown) {
  return {
    ok: true,
    json: async () => body
  } as Response;
}

describe('apiRequest', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not send json content type for bodyless workflow events', async () => {
    const fetchMock = vi.fn(async () => mockJsonResponse({ data: { connected: true } }));
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/brokers/paper/connect', {
      method: 'POST',
      userId: 'user_123'
    });

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit & { userId?: string }];
    const headers = init.headers as Headers;

    expect(headers.get('content-type')).toBeNull();
    expect(headers.get('x-floorsignal-user-id')).toBe('user_123');
    expect(headers.get(idempotencyHeaderName)).toBeTruthy();
    expect('userId' in init).toBe(false);
  });

  it('sends json content type when a request body is present', async () => {
    const fetchMock = vi.fn(async () => mockJsonResponse({ data: { accepted: true } }));
    vi.stubGlobal('fetch', fetchMock);

    await apiRequest('/disclosures/accept', {
      method: 'POST',
      userId: 'user_123',
      body: JSON.stringify({ disclosureVersion: 'v1', accepted: true })
    });

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Headers;

    expect(headers.get('content-type')).toBe('application/json');
    expect(init.body).toBe(JSON.stringify({ disclosureVersion: 'v1', accepted: true }));
  });
});
