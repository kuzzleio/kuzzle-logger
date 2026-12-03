import { hostname } from 'node:os';
import { pino } from 'pino';

import { errorSerializers } from './serializeError';
import { KuzzleLoggerConfig } from './types/KuzzleLoggerConfig';

/**
 * Options of the root Pino instance of a logger. `serviceName` is written in every entry
 * (`service_name`), whatever the transport: on stdout, it is the only way to tell which service
 * an entry comes from. The default Pino bindings (`pid`, `hostname`) are kept.
 */
export function pinoOptions({
  level,
  serviceName,
}: Pick<KuzzleLoggerConfig, 'level' | 'serviceName'>): pino.LoggerOptions {
  return {
    level: level ?? 'info',
    serializers: errorSerializers,
    ...(serviceName !== undefined
      ? { base: { hostname: hostname(), pid: process.pid, service_name: serviceName } }
      : {}),
  };
}
