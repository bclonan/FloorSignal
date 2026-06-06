import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import postgres from 'postgres';

const databaseUrl = process.env.FLOORSIGNAL_DATABASE_URL ?? 'postgres://floorsignal:floorsignal@localhost:5432/floorsignal';
const sql = postgres(databaseUrl, { max: 1 });

try {
  const seedPath = resolve('database/seeds/001_demo_seed.sql');
  const seed = await readFile(seedPath, 'utf8');
  await sql.unsafe(seed);
  console.log('Applied database/seeds/001_demo_seed.sql');
} finally {
  await sql.end();
}
