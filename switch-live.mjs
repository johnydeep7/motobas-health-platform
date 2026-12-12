import pg from 'pg';
import { readFileSync } from 'node:fs';
const url = readFileSync('/home/sandbox/.vault/neon-database-url-motobas-7e167d/password','utf8').trim();
const set = process.argv[2];
const c = new pg.Client({ connectionString: url });
await c.connect();
for (const pair of set.split(',')) {
  const [key, state] = pair.split('=');
  const r = await c.query(`update feature_switches set is_enabled=$1, updated_at=now() where key=$2 returning key, is_enabled`, [state === 'on', key]);
  console.log(key, r.rowCount ? r.rows[0].is_enabled : 'MISSING ROW');
}
const f = await c.query(`select key, is_enabled from feature_switches order by key`);
console.log(f.rows.map(x=>x.key+'='+x.is_enabled).join(' '));
await c.end();
