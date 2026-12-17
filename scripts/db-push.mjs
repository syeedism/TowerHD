import { spawnSync } from 'node:child_process';

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);
const hasSqlCredentials = Boolean(
  process.env.SQL_HOST &&
  process.env.SQL_DB_NAME &&
  process.env.SQL_ADMIN_USER &&
  process.env.SQL_ADMIN_PASSWORD
);

if (!hasDatabaseUrl && !hasSqlCredentials) {
  console.log('Skipping db:push: no database configuration');
  process.exit(0);
}

const result = spawnSync(
  process.execPath,
  ['node_modules/drizzle-kit/bin.cjs', 'push', '--config=src/db/drizzle.config.ts'],
  { stdio: 'inherit', env: process.env }
);

if (result.error) {
  throw result.error;
}

process.exit(result.status ?? 1);
