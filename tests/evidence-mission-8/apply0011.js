// MISSION 8 — Application contrôlée de la migration 0011 sur le staging.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const { Client } = require('pg');
const fs = require('fs');

const ENV = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\.env.local';
const MIG = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\supabase\\migrations\\0011_security_hardening_d4_active_audit.sql';
const txt = fs.readFileSync(ENV, 'utf8');
const g = (n) => txt.match(new RegExp('^\\s*' + n + '\\s*=\\s*(.+?)\\s*$', 'm'))[1].trim().replace(/^["']|["']$/g, '');
const u = g('SUPABASE_DB_URL').replace(/[?&]sslmode=[^&#]*/g, (m) => (m.startsWith('?') ? '?' : '')).replace(/\?&/g, '?').replace(/[?&]+$/, '');
const sql = fs.readFileSync(MIG, 'utf8');

(async () => {
  const c = new Client({ connectionString: u, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const cols = await c.query(`select column_name, data_type, is_nullable from information_schema.columns where table_schema='supabase_migrations' and table_name='schema_migrations' order by ordinal_position`);
  console.log('schema_migrations columns:', JSON.stringify(cols.rows));
  const before = await c.query(`select version, name from supabase_migrations.schema_migrations order by version`);
  console.log('versions AVANT:', before.rows.map(r => r.version).join(','));

  await c.query('begin');
  try {
    await c.query(sql);
    const p = await c.query(`select policyname, cmd from pg_policies where schemaname='public' and tablename='audit_logs' order by policyname`);
    const pol = await c.query(`select pg_get_expr(polqual, polrelid) using_expr, pg_get_expr(polwithcheck, polrelid) check_expr from pg_policy where polname='profiles_update_own'`);
    const fn = await c.query(`select pg_get_functiondef('public.handle_new_user()'::regprocedure) def`);
    console.log('audit_logs policies:', JSON.stringify(p.rows));
    console.log('profiles_update_own CHECK contient get_my_is_active:', /get_my_is_active/.test(pol.rows[0]?.check_expr || ''));
    console.log('handle_new_user lit app_metadata:', /raw_app_meta_data/.test(fn.rows[0].def), '| lit user_metadata role:', /raw_user_meta_data\s*->>\s*'role'/.test(fn.rows[0].def));

    const c2 = cols.rows.map(r => r.column_name);
    const vals = [];
    const fields = [];
    if (c2.includes('version')) { fields.push('version'); vals.push('0011'); }
    if (c2.includes('name')) { fields.push('name'); vals.push('security_hardening_d4_active_audit'); }
    if (c2.includes('statements')) { fields.push('statements'); vals.push([sql]); }
    const ph = vals.map((_, i) => '$' + (i + 1)).join(',');
    await c.query(`insert into supabase_migrations.schema_migrations (${fields.join(',')}) values (${ph})`, vals);
    await c.query('commit');
    console.log('COMMIT OK');
  } catch (e) {
    await c.query('rollback');
    console.error('ROLLBACK — migration NON appliquée:', e.message);
    process.exit(1);
  }

  const after = await c.query(`select version, name from supabase_migrations.schema_migrations order by version`);
  console.log('versions APRÈS:', after.rows.map(r => r.version + ':' + (r.name || '')).join(','));
  const pol2 = await c.query(`select policyname from pg_policies where schemaname='public' and tablename='audit_logs' order by policyname`);
  console.log('audit_logs policies finales:', pol2.rows.map(r => r.policyname).join(',') || '(aucune)');
  const frozen = await c.query(`select pg_get_expr(polwithcheck, polrelid) check_expr from pg_policy where polname='profiles_update_own'`);
  console.log('gel is_active effectif:', /is_active\s*=\s*public\.get_my_is_active\(\)/.test(frozen.rows[0]?.check_expr || ''));
  await c.end();
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
