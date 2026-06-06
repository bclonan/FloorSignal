import { loadPlatformEnv } from '@floorsignal/config';
import { PlatformLogger } from '@floorsignal/observability';

const env = loadPlatformEnv();
const logger = new PlatformLogger(env.FLOORSIGNAL_LOG_LEVEL);

logger.info('FloorSignal worker started', undefined, {
  worker: 'outbox-dispatcher',
  mode: 'local',
  realTradingEnabled: env.FLOORSIGNAL_REAL_TRADING_ENABLED
});

setInterval(() => {
  logger.info('Worker heartbeat', undefined, {
    checks: ['outbox_events', 'machine_snapshots', 'broker_health', 'risk_halts']
  });
}, 30_000);
