// MISSION 8 — Phase H : test du FICHIER SOURCE R1 corrigé, en transaction annulée.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const { Client } = require('pg');
const fs = require('fs');

const ENV = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\.env.local';
const SRC = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\supabase\\scripts\\bootstrap-super-admin.sql';
const txt = fs.readFileSync(ENV, 'utf8');
const g = (n) => txt.match(new RegExp('^\\s*' + n + '\\s*=\\s*(.+?)\\s*$', 'm'))[1].trim().replace(/^["']|["']$/g, '');
let u = g('SUPABASE_DB_URL').replace(/[?&]sslmode=[^&#]*/g, (m) => (m.startsWith('?') ? '?' : '')).replace(/\?&/g, '?').replace(/[?&]+$/, '');
const source = fs.readFileSync(SRC, 'utf8');
const SWAP = (email) => source.split("'admin@example.com'").join("'" + email + "'");
const FORCED = (email) => SWAP(email).replace("  raise notice 'BOOTSTRAP OK", "  raise exception 'FORCED FAILURE';\n  raise notice 'BOOTSTRAP OK");

const results = [];
const rec = (id, expected, actual, pass, detail) => { results.push({ id, expected, actual, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} | attendu=${expected} obtenu=${actual}${detail ? ' | ' + detail : ''}`); };
const PW = 'Ec8!Test!2026';
const insertUser = (email, role) => `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated','authenticated','${email}', extensions.crypt('${PW}', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"R1 Test ${role}","role":"${role}"}'::jsonb, now(), now(), '', '', '', '')`;

(async () => {
  const c = new Client({ connectionString: u, ssl: { rejectUnauthorized: false } });
  await c.connect();
  await c.query('begin');
  try { await c.query(insertUser('r1.test@ec8.test', 'student')); } catch (e) { if (!/duplicate/i.test(e.message)) throw e; }
  const before = await c.query(`select p.role, p.member_code from public.profiles p join auth.users u on u.id=p.id where u.email='r1.test@ec8.test'`);
  rec('R1-FIXTURE', 'profil student AVANT bootstrap', JSON.stringify(before.rows[0]), before.rows[0]?.role === 'student');

  // 1. Échec forcé : aucun état administratif partiel
  await c.query('savepoint s1');
  let forcedErr = null;
  try { await c.query(FORCED('r1.test@ec8.test')); } catch (e) { forcedErr = e; }
  await c.query('rollback to savepoint s1');
  const afterForced = await c.query(`select p.role, p.member_code from public.profiles p join auth.users u on u.id=p.id where u.email='r1.test@ec8.test'`);
  rec('R1-ATOMICITE', 'erreur + rôle resté student', `err=${forcedErr ? forcedErr.code : 'none'} role=${afterForced.rows[0]?.role}`, !!forcedErr && afterForced.rows[0]?.role === 'student');

  // 2. Exécution du fichier source corrigé : succès
  let okErr = null;
  try { await c.query(SWAP('r1.test@ec8.test')); } catch (e) { okErr = e; }
  const after = await c.query(`select p.role, p.member_code, (select count(*)::int from public.audit_logs where action='system.bootstrap_super_admin' and resource_id=p.id::text) audits from public.profiles p join auth.users u on u.id=p.id where u.email='r1.test@ec8.test'`);
  rec('R1-SOURCE-CORRIGE', 'super_admin, member_code NULL, audit 1', `err=${okErr ? okErr.message : 'none'} ${JSON.stringify(after.rows[0])}`, !okErr && after.rows[0]?.role === 'super_admin' && after.rows[0]?.member_code === null && after.rows[0]?.audits === 1);

  // 3. Idempotence : second passage = notice, pas d'erreur ni double audit
  let secondErr = null;
  try { await c.query(SWAP('r1.test@ec8.test')); } catch (e) { secondErr = e; }
  const audits = await c.query(`select count(*)::int n from public.audit_logs where action='system.bootstrap_super_admin' and resource_id=(select p.id::text from public.profiles p join auth.users u on u.id=p.id where u.email='r1.test@ec8.test')`);
  rec('R1-IDEMPOTENCE', 'aucune erreur, audit toujours 1', `err=${secondErr ? secondErr.message : 'none'} audits=${audits.rows[0].n}`, !secondErr && audits.rows[0].n === 1);

  // 4. Compte inexistant : refus explicite
  await c.query('savepoint s2');
  let ghostErr = null;
  try { await c.query(SWAP('ghost.inexistant@ec8.test')); } catch (e) { ghostErr = e; }
  await c.query('rollback to savepoint s2');
  rec('R1-COMPTE-INEXISTANT', 'exception BOOTSTRAP REFUSÉ', `err=${ghostErr ? ghostErr.message.slice(0, 80) : 'none'}`, !!ghostErr && /aucun compte/.test(ghostErr.message));

  await c.query('rollback');

  // 5. Vérification post-rollback : aucune trace
  const leak = await c.query(`select count(*)::int n from auth.users where email in ('r1.test@ec8.test','ghost.inexistant@ec8.test')`);
  rec('R1-ROLLBACK-PROPRE', '0 utilisateur résiduel', `count=${leak.rows[0].n}`, leak.rows[0].n === 0);

  fs.writeFileSync(__dirname + '\\m8-r1-output.json', JSON.stringify({ total: results.length, passed: results.filter(r => r.pass).length, results }, null, 1));
  console.log(`\nTOTAL ${results.filter(r => r.pass).length}/${results.length} PASS`);
  await c.end();
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
