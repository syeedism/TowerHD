import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env['VERCEL'] ||
      process.env['VERCEL_ENV'] ||
      process.env['AWS_LAMBDA_FUNCTION_NAME']
  );
}

export function getPostgresConnectionString(): string | null {
  const url =
    process.env['DATABASE_URL'] ||
    process.env['POSTGRES_URL'] ||
    process.env['POSTGRES_PRISMA_URL'] ||
    process.env['POSTGRES_URL_NON_POOLING'];
  return url && url.trim() ? url.trim() : null;
}

export function isPostgresConfigured(): boolean {
  return Boolean(
    getPostgresConnectionString() ||
      (process.env['SQL_HOST'] &&
        process.env['SQL_DB_NAME'] &&
        process.env['SQL_USER'])
  );
}

export const createPool = () => {
  if (!isPostgresConfigured()) {
    return null;
  }
  if (!global._postgresPool) {
    const connectionString = getPostgresConnectionString();
    global._postgresPool = connectionString
      ? new Pool({
          connectionString,
          ssl: /localhost|127\.0\.0\.1/i.test(connectionString)
            ? undefined
            : { rejectUnauthorized: false },
          max: isServerlessRuntime() ? 5 : 10,
          idleTimeoutMillis: 20_000,
          connectionTimeoutMillis: 15_000,
          allowExitOnIdle: true,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10_000,
        })
      : new Pool({
          host: process.env['SQL_HOST'],
          user: process.env['SQL_USER'],
          password: process.env['SQL_PASSWORD'],
          database: process.env['SQL_DB_NAME'],
          max: isServerlessRuntime() ? 5 : 10,
          idleTimeoutMillis: 20_000,
          connectionTimeoutMillis: 15_000,
          allowExitOnIdle: true,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10_000,
        });

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      const code = String(err?.code || '');
      const msg = String(err?.message || err || '');
      const isExpectedIdleDisconnect =
        code === '57P01' || // admin_shutdown: terminating connection due to administrator command
        code === '57P02' || // crash_shutdown
        code === '57P03' || // cannot_connect_now (scale-to-zero waking up)
        code === '08006' || // connection_failure
        code === '08003' || // connection_does_not_exist
        code === '08000' || // connection_exception
        code === 'ECONNRESET' ||
        code === 'EPIPE' ||
        code === 'ETIMEDOUT' ||
        /terminating connection due to administrator command|connection terminated/i.test(msg);

      if (isExpectedIdleDisconnect) {
        // pg.Pool automatically evicts the closed idle client and reconnects on the next query.
        console.warn(`[DB] Idle SQL pool client closed (${code || 'disconnect'}); pool will reconnect automatically.`);
        return;
      }

      console.error(`[DB] SQL pool client error (${code || 'unknown'}): ${msg}`);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export function getPostgresPool(): Pool | null {
  return createPool();
}
export const db = pool
  ? drizzle(pool, { schema })
  : (null as unknown as ReturnType<typeof drizzle<typeof schema>>);
