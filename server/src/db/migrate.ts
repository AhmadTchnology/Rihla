import { readFileSync } from 'fs';
import { join } from 'path';
import { pool, seedUsers } from './users';

async function main() {
  if (!pool) {
    console.error('Set DATABASE_URL in server/.env first.');
    process.exit(1);
  }
  await pool.query(readFileSync(join(__dirname, 'schema.sql'), 'utf8'));
  await seedUsers();
  console.log('Schema applied and demo users seeded.');
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
