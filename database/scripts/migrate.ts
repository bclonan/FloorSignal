import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import postgres from 'postgres';

const databaseUrl = process.env.FLOORSIGNAL_DATABASE_URL ?? 'postgres://floorsignal:floorsignal@localhost:5432/floorsignal';
const sql = postgres(databaseUrl, { max: 1 });

try {
  const migrationPath = resolve('database/migrations/001_initial_privacy_first.sql');
  const migration = await readFile(migrationPath, 'utf8');
  await sql.unsafe(migration);
  console.log('Applied database/migrations/001_initial_privacy_first.sql');
} finally {
  await sql.end();
}
