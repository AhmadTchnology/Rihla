import { readFileSync } from 'fs';
import { join } from 'path';
import { pool, ensureBootstrapAdmin } from './users';

async function main() {
  if (!pool) {
    console.error('Set DATABASE_URL in server/.env first.');
    process.exit(1);
  }
  await pool.query(readFileSync(join(__dirname, 'schema.sql'), 'utf8'));
  await ensureBootstrapAdmin();
  console.log('Schema applied.');
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
