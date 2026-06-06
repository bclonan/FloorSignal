import type { AdminStateResponse, PlatformBootstrapResponse } from '@floorsignal/contracts';
import { idempotencyHeaderName } from '@floorsignal/contracts';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4300/api';

export async function apiRequest<T>(path: string, options: RequestInit & { userId?: string; admin?: boolean } = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && options.body !== null && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  if (!headers.has(idempotencyHeaderName)) {
    headers.set(idempotencyHeaderName, crypto.randomUUID());
  }
  if (options.userId) headers.set('x-floorsignal-user-id', options.userId);
  if (options.admin) headers.set('x-floorsignal-admin', 'true');

  const { userId: _userId, admin: _admin, ...requestOptions } = options;
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...requestOptions,
    headers
  });

  if (!response.ok) {
    throw new Error(await response.text());
  }

  return response.json() as Promise<T>;
}

export type BootstrapEnvelope = { data: PlatformBootstrapResponse; correlationId: string };
export type AdminEnvelope = { data: AdminStateResponse; correlationId: string };
