// MISSION 8 — Matrice Super Admin avec compte TEMPORAIRE (autorisé), supprimé à la fin.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const { Client } = require('pg');
const fs = require('fs');

const ENV = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\.env.local';
const BOOT = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\supabase\\scripts\\bootstrap-super-admin.sql';
const txt = fs.readFileSync(ENV, 'utf8');
const g = (n) => { const m = txt.match(new RegExp('^\\s*' + n + '\\s*=\\s*(.+?)\\s*$', 'm')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : null; };
const DB = g('SUPABASE_DB_URL').replace(/[?&]sslmode=[^&#]*/g, (m) => (m.startsWith('?') ? '?' : '')).replace(/\?&/g, '?').replace(/[?&]+$/, '');
const BASE = g('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, '');
const ANON = g('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
const SERVICE = g('SUPABASE_SERVICE_ROLE_KEY');
const PW = 'Ec8!Test!2026';
const EMAIL = 'sa.temp@ec8.test';

const results = [];
const rec = (id, expected, actual, pass, detail) => {
  results.push({ id, expected, actual, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id} | attendu=${expected} obtenu=${actual}${detail ? ' | ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function http(method, path, body, token, key = ANON) {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  else if (key === SERVICE) headers.Authorization = 'Bearer ' + SERVICE;
  const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null; const t = await r.text();
  try { data = t ? JSON.parse(t) : null; } catch { data = t.slice(0, 200); }
  return { status: r.status, data };
}
const admin = (m, p, b) => http(m, p, b, null, SERVICE);

(async () => {
  const c = new Client({ connectionString: DB, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // 0. Préparation : compte cible + nettoyage d'un reliquat
  await c.query(`delete from auth.users where email=$1`, [EMAIL]);
  const created = await admin('POST', '/auth/v1/admin/users', {
    email: EMAIL, password: PW, email_confirm: true, user_metadata: { full_name: 'SA Temporaire' },
  });
  const saId = created.data?.id || null;
  rec('SA-FIXTURE', 'compte de test créé (student)', `HTTP=${created.status} id=${saId}`, created.status === 200 && !!saId);

  // 1. Bootstrap corrigé (fichier source réel), appliqué puis vérifié
  const bootSql = fs.readFileSync(BOOT, 'utf8').split("'admin@example.com'").join("'" + EMAIL + "'");
  await c.query(bootSql);
  const saProfile = (await c.query(`select role, member_code, is_active from public.profiles where id=$1`, [saId])).rows[0];
  rec('SA-BOOTSTRAP', 'role=super_admin, member_code NULL', `role=${saProfile?.role} code=${saProfile?.member_code}`, saProfile?.role === 'super_admin' && saProfile?.member_code === null);
  const saAudit = (await c.query(`select count(*)::int n from public.audit_logs where action='system.bootstrap_super_admin' and resource_id=$1`, [saId])).rows[0].n;
  rec('SA-BOOTSTRAP-AUDIT', '1 ligne audit', `n=${saAudit}`, saAudit === 1);

  // 2. Session réelle
  const loginSa = await http('POST', '/auth/v1/token?grant_type=password', { email: EMAIL, password: PW });
  const tok = loginSa.data?.access_token || null;
  rec('SA-LOGIN', '200 + token', `HTTP=${loginSa.status} token=${!!tok}`, loginSa.status === 200 && !!tok);

  // 3. Lectures larges
  const profiles = await http('GET', '/rest/v1/profiles?select=id,role', null, tok);
  const totalProfiles = (await c.query(`select count(*)::int n from public.profiles`)).rows[0].n;
  rec('SA-READ-ALL-PROFILES', `tous les profils (${totalProfiles})`, `rows=${Array.isArray(profiles.data) ? profiles.data.length : 'n/a'}`, profiles.data?.length === totalProfiles);
  const audits = await http('GET', '/rest/v1/audit_logs?select=action&limit=10', null, tok);
  rec('SA-READ-AUDIT', 'lignes visibles', `HTTP=${audits.status} rows=${audits.data?.length}`, audits.status === 200 && Array.isArray(audits.data) && audits.data.length > 0);
  // Cours brouillon visible pour SA seulement
  const teacherRow = await c.query(`select p.id from public.profiles p where p.role='teacher' limit 1`);
  const teacherId = teacherRow.rows[0]?.id;
  const draft = await c.query(`insert into public.courses (title, teacher_id, status) values ('M8 Draft SA', $1, 'draft') returning id`, [teacherId]);
  const draftId = draft.rows[0].id;
  const saDraft = await http('GET', `/rest/v1/courses?select=id,status&id=eq.${draftId}`, null, tok);
  rec('SA-READ-DRAFT-COURSE', '1 ligne visible', `rows=${saDraft.data?.length}`, saDraft.data?.length === 1);

  // 4. Écriture programmes (policy ALL SA)
  const prog = await http('POST', '/rest/v1/programs', { name: 'M8 SA Program', position: 99 }, tok);
  const progRow = (await c.query(`select id from public.programs where name='M8 SA Program'`)).rows[0];
  rec('SA-WRITE-PROGRAM', 'création 201', `HTTP=${prog.status} id=${progRow?.id || 'aucun'}`, prog.status === 201 && !!progRow);
  if (progRow) {
    const del = await http('DELETE', `/rest/v1/programs?id=eq.${progRow.id}`, null, tok);
    rec('SA-DELETE-PROGRAM', 'suppression 204', `HTTP=${del.status}`, del.status === 204);
  }

  // 5. Écriture landing (avec restauration)
  const beforeLanding = (await c.query(`select value from public.landing_content where key='hero_title'`)).rows[0].value;
  const patchLanding = await http('PATCH', `/rest/v1/landing_content?key=eq.hero_title`, { value: 'M8 probe' }, tok);
  await sleep(150);
  const afterLanding = (await c.query(`select value from public.landing_content where key='hero_title'`)).rows[0].value;
  rec('SA-WRITE-LANDING', 'valeur modifiée', `HTTP=${patchLanding.status} value=${afterLanding}`, afterLanding === 'M8 probe');
  await http('PATCH', `/rest/v1/landing_content?key=eq.hero_title`, { value: beforeLanding }, tok);
  await sleep(150);
  const restoredLanding = (await c.query(`select value from public.landing_content where key='hero_title'`)).rows[0].value;
  rec('SA-LANDING-RESTORED', 'valeur initiale restaurée', `value=${restoredLanding}`, restoredLanding === beforeLanding);

  // 6. Écriture settings (insert + delete)
  const insSetting = await http('POST', '/rest/v1/settings', { key: 'm8_probe', value: 'ok' }, tok);
  const settingRow = (await c.query(`select value from public.settings where key='m8_probe'`)).rows[0];
  rec('SA-WRITE-SETTINGS', 'insertion 201', `HTTP=${insSetting.status} value=${settingRow?.value}`, insSetting.status === 201 && settingRow?.value === 'ok');
  const delSetting = await http('DELETE', `/rest/v1/settings?key=eq.m8_probe`, null, tok);
  rec('SA-DELETE-SETTINGS', 'suppression 204', `HTTP=${delSetting.status}`, delSetting.status === 204);

  // 7. Constat : SA ne peut pas CRÉER de cours (policy insert réservée teacher)
  const saCourse = await http('POST', '/rest/v1/courses', { title: 'M8 SA Course', teacher_id: teacherId, status: 'draft' }, tok);
  const saCourseCount = (await c.query(`select count(*)::int n from public.courses where title='M8 SA Course'`)).rows[0].n;
  rec('SA-CREATE-COURSE-LIMITATION', 'constat : 403 (policy insert teacher uniquement)', `HTTP=${saCourse.status} count=${saCourseCount}`, saCourse.status === 403 && saCourseCount === 0, 'MANQUE FONCTIONNEL (non-sécurité) : aucune policy INSERT SA sur courses');

  // 8. SA ne peut pas forger d'audit (aucune policy insert, même SA)
  const beforeAudit = (await c.query('select count(*)::int n from public.audit_logs')).rows[0].n;
  const saForge = await http('POST', '/rest/v1/audit_logs', { actor_id: saId, action: 'user.role_changed', status: 'success' }, tok);
  const afterAudit = (await c.query('select count(*)::int n from public.audit_logs')).rows[0].n;
  rec('SA-AUDIT-INSERT', 'refusé, aucune ligne', `HTTP=${saForge.status} before=${beforeAudit} after=${afterAudit}`, [401, 403].includes(saForge.status) && afterAudit === beforeAudit);

  // 9. Le statut SA n'est pas obtenable avec la clé anon
  const anonProfiles = await http('GET', '/rest/v1/profiles?select=id', null, null);
  rec('SA-ANON-PROFILES', '0 ligne', `rows=${Array.isArray(anonProfiles.data) ? anonProfiles.data.length : 'n/a'}`, Array.isArray(anonProfiles.data) && anonProfiles.data.length === 0);

  // 10. Nettoyage : cours brouillon + compte SA temporaire
  await c.query(`delete from public.courses where id=$1`, [draftId]);
  await c.query(`delete from auth.users where id=$1`, [saId]);
  const saGone = (await c.query(`select count(*)::int n from auth.users where email=$1`, [EMAIL])).rows[0].n;
  const saLeft = (await c.query(`select count(*)::int n from public.profiles where role='super_admin'`)).rows[0].n;
  rec('SA-CLEANUP', 'compte supprimé, 0 super_admin restant', `auth=${saGone} sa=${saLeft}`, saGone === 0 && saLeft === 0);

  const summary = { ts: new Date().toISOString(), tempSaId: saId, total: results.length, passed: results.filter((r) => r.pass).length, results };
  fs.writeFileSync(__dirname + '\\m8-sa-output.json', JSON.stringify(summary, null, 1));
  console.log(`\nTOTAL ${summary.passed}/${summary.total} PASS`);
  await c.end();
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
