// Rejeu des 4 suites SQL du projet (tests/db) sur staging — ordre CI :
//   admin (BEGIN/ROLLBACK) -> roles (commit) -> rls (BEGIN/ROLLBACK) -> pedagogy (commit)
// Usage : node run-suite.js admin|roles|rls|pedagogy
// Jamais supabase-auth-stubs.sql (INTERDIT sur staging).
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const { Client } = require('pg');
const fs = require('fs');

const DIR = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\tests\\db';
const FILES = {
  admin: 'admin-modules-tests.sql',
  roles: 'roles-member-codes-tests.sql',
  rls: 'rls-tests.sql',
  pedagogy: 'pedagogy-tests.sql',
};
const ROLLBACK = { admin: true, roles: false, rls: true, pedagogy: false };

const name = process.argv[2];
if (!FILES[name]) { console.log('usage: node run-suite.js admin|roles|rls|pedagogy'); process.exit(2); }

function env(n) {
  const t = fs.readFileSync('C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\.env.local', 'utf8');
  const m = t.match(new RegExp('^\\s*' + n + '\\s*=\\s*(.+?)\\s*$', 'm'));
  if (!m) throw new Error('missing ' + n);
  return m[1].trim().replace(/^["']|["']$/g, '');
}

(async () => {
  let u = env('SUPABASE_DB_URL');
  u = u.replace(/[?&]sslmode=[^&#]*/g, m0 => (m0.startsWith('?') ? '?' : '')).replace(/\?&/g, '?').replace(/[?&]+$/, '');
  const body = fs.readFileSync(DIR + '\\' + FILES[name], 'utf8');
  const sql = (ROLLBACK[name] ? 'begin;\n' : '') + body + (ROLLBACK[name] ? '\nrollback;' : '');

  const c = new Client({ connectionString: u, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const t0 = Date.now();
  try {
    const res = await c.query(sql);
    const rows = Array.isArray(res) ? res.filter(r => r && r.rows && r.rows.length).map(r => r.rows) : (res && res.rows) || [];
    console.log(JSON.stringify({ suite: name, file: FILES[name], transaction: ROLLBACK[name] ? 'rollback' : 'commit', ms: Date.now() - t0, status: 'PASS', rows }, null, 1));
    await c.end();
    process.exit(0);
  } catch (e) {
    console.log(JSON.stringify({ suite: name, file: FILES[name], transaction: ROLLBACK[name] ? 'rollback' : 'commit', ms: Date.now() - t0, status: 'FAIL', error: String(e.message || e) }, null, 1));
    try { await c.end(); } catch {}
    process.exit(1);
  }
})();
