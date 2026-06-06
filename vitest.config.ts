import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['packages/**/*.test.ts', 'apps/**/*.test.ts'],
    coverage: {
      reporter: ['text', 'json-summary']
    }
  },
  resolve: {
    alias: {
      '@floorsignal/adapters': '/packages/adapters/src/index.ts',
      '@floorsignal/config': '/packages/config/src/index.ts',
      '@floorsignal/contracts': '/packages/contracts/src/index.ts',
      '@floorsignal/db': '/packages/db/src/index.ts',
      '@floorsignal/domain': '/packages/domain/src/index.ts',
      '@floorsignal/machines': '/packages/machines/src/index.ts',
      '@floorsignal/observability': '/packages/observability/src/index.ts',
      '@floorsignal/payments': '/packages/payments/src/index.ts',
      '@floorsignal/privacy': '/packages/privacy/src/index.ts',
      '@floorsignal/risk': '/packages/risk/src/index.ts',
      '@floorsignal/security': '/packages/security/src/index.ts',
      '@floorsignal/ui': '/packages/ui/src/index.ts'
    }
  }
});
