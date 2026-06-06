import { z } from 'zod';

export const platformEnvSchema = z.object({
  NODE_ENV: z.enum(['local', 'test', 'development', 'staging', 'production']).default('local'),
  FLOORSIGNAL_TENANT_ID: z.string().default('tenant_demo'),
  FLOORSIGNAL_API_PORT: z.coerce.number().default(4300),
  FLOORSIGNAL_WEB_PORT: z.coerce.number().default(5173),
  FLOORSIGNAL_ADMIN_PORT: z.coerce.number().default(5174),
  FLOORSIGNAL_DATABASE_URL: z.string().default('postgres://floorsignal:floorsignal@localhost:5432/floorsignal'),
  FLOORSIGNAL_REDIS_URL: z.string().default('redis://localhost:6379'),
  FLOORSIGNAL_IDENTITY_VAULT_KEY_BASE64: z.string().default(Buffer.alloc(32, 7).toString('base64')),
  FLOORSIGNAL_REAL_TRADING_ENABLED: z.coerce.boolean().default(false),
  FLOORSIGNAL_STRIPE_LIVE_ENABLED: z.coerce.boolean().default(false),
  FLOORSIGNAL_ALPACA_ENABLED: z.coerce.boolean().default(false),
  FLOORSIGNAL_ROBINHOOD_AGENTIC_ENABLED: z.coerce.boolean().default(false),
  FLOORSIGNAL_INTERACTIVE_BROKERS_ENABLED: z.coerce.boolean().default(false),
  FLOORSIGNAL_PUBLIC_SIGNAL_DELAY_MINUTES: z.coerce.number().default(15),
  FLOORSIGNAL_DEV_INSPECTOR_ENABLED: z.coerce.boolean().default(true),
  FLOORSIGNAL_LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info')
});

export type PlatformEnv = z.infer<typeof platformEnvSchema>;

export function loadPlatformEnv(env: NodeJS.ProcessEnv = process.env): PlatformEnv {
  return platformEnvSchema.parse(env);
}

export function assertRealTradingAllowed(env: PlatformEnv): void {
  if (!env.FLOORSIGNAL_REAL_TRADING_ENABLED || env.NODE_ENV !== 'production') {
    throw new Error('Real broker execution is disabled by default');
  }
}
