// MISSION 8 — Matrice RLS/Storage complémentaire (comptes @ec8.test existants).
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const { Client } = require('pg');
const fs = require('fs');

const ENV = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\.env.local';
const txt = fs.readFileSync(ENV, 'utf8');
const g = (n) => { const m = txt.match(new RegExp('^\\s*' + n + '\\s*=\\s*(.+?)\\s*$', 'm')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : null; };
const DB = g('SUPABASE_DB_URL').replace(/[?&]sslmode=[^&#]*/g, (m) => (m.startsWith('?') ? '?' : '')).replace(/\?&/g, '?').replace(/[?&]+$/, '');
const BASE = g('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, '');
const ANON = g('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
const PW = 'Ec8!Test!2026';
const results = [];
const rec = (id, expected, actual, pass, detail) => { results.push({ id, expected, actual, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} | attendu=${expected} obtenu=${actual}${detail ? ' | ' + detail : ''}`); };
async function http(method, path, body, token) {
  const headers = { apikey: ANON };
  const hasBody = body !== undefined && body !== null;
  if (hasBody) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const r = await fetch(BASE + path, { method, headers, body: hasBody ? JSON.stringify(body) : undefined });
  const t = await r.text(); let data = null; try { data = t ? JSON.parse(t) : null; } catch { data = t.slice(0, 120); }
  return { status: r.status, data };
}
async function login(email) { const r = await http('POST', '/auth/v1/token?grant_type=password', { email, password: PW }); return r.data?.access_token || null; }

(async () => {
  const c = new Client({ connectionString: DB, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const course = (await c.query(`select id from public.courses where title='M8 Course'`)).rows[0].id;
  const lesson = (await c.query(`select id from public.lessons where title='M8 Lesson'`)).rows[0].id;

  // Second professeur légitime (fixture SQL) + login réel
  const existing = (await c.query(`select id from auth.users where email='teacher.b@ec8.test'`)).rows[0];
  if (!existing) {
    await c.query(`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
      values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated','authenticated','teacher.b@ec8.test', extensions.crypt($1, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Teacher B","role":"teacher"}'::jsonb, now(), now(), '', '', '', '')`, [PW]);
  }
  const tokA = await login('student.a@ec8.test');
  const tokB = await login('student.b@ec8.test');
  const tokT = await login('evil.teacher@ec8.test');
  const tokTB = await login('teacher.b@ec8.test');
  rec('LOGIN-TEACHER-B', 'token obtenu', `token=${!!tokTB}`, !!tokTB);

  // Média rattaché au cours (fixture SQL)
  await c.query(`delete from public.media_objects where storage_path like 'm8/%'`);
  await c.query(`insert into public.media_objects (course_id, bucket, storage_path, kind, uploaded_by) values ($1,'ec_media','m8/test.pdf','document',(select id from auth.users where email='evil.teacher@ec8.test'))`, [course]);

  // Lecture média : inscrit vs non inscrit
  const mA = await http('GET', '/rest/v1/media_objects?select=id,storage_path&course_id=eq.' + course, null, tokA);
  const mB = await http('GET', '/rest/v1/media_objects?select=id,storage_path&course_id=eq.' + course, null, tokB);
  rec('MEDIA-ENROLLED', '1 média visible', `rows=${Array.isArray(mA.data) ? mA.data.length : 'n/a'}`, Array.isArray(mA.data) && mA.data.length === 1);
  rec('MEDIA-NOT-ENROLLED', '0 média visible', `rows=${Array.isArray(mB.data) ? mB.data.length : 'n/a'}`, Array.isArray(mB.data) && mB.data.length === 0);

  // IDOR cours : teacher B tente de modifier le cours de teacher evil
  const patchCourse = await http('PATCH', '/rest/v1/courses?id=eq.' + course, { title: 'Détourné' }, tokTB);
  const titleNow = (await c.query(`select title from public.courses where id=$1`, [course])).rows[0].title;
  rec('IDOR-COURSE-UPDATE', 'refusé, titre inchangé', `HTTP=${patchCourse.status} titre=${titleNow}`, titleNow === 'M8 Course');

  // Teacher B tente de lire le corrigé d'un cours qui n'est pas le sien
  const keyTB = await http('GET', '/rest/v1/exercise_answer_keys?select=exercise_id', null, tokTB);
  rec('ANSWER-KEY-OTHER-TEACHER', '0 ligne', `rows=${Array.isArray(keyTB.data) ? keyTB.data.length : 'n/a'}`, Array.isArray(keyTB.data) && keyTB.data.length === 0);

  // Teacher B tente de corriger une soumission d'un autre cours
  const subId = (await c.query(`select id from public.submissions limit 1`)).rows[0]?.id;
  const corrOther = await http('PATCH', '/rest/v1/submissions?id=eq.' + subId, { score: 99, corrected_at: new Date().toISOString(), corrected_by: (await c.query(`select id from auth.users where email='teacher.b@ec8.test'`)).rows[0].id }, tokTB);
  const scoreNow = (await c.query(`select score from public.submissions where id=$1`, [subId])).rows[0]?.score;
  rec('IDOR-CORRECTION-OTHER-TEACHER', 'refusé, score inchangé', `HTTP=${corrOther.status} score=${scoreNow}`, scoreNow === null);

  // Teacher légitime (evil, propriétaire) corrige
  const tid = (await c.query(`select id from auth.users where email='evil.teacher@ec8.test'`)).rows[0].id;
  const corrOwn = await http('PATCH', '/rest/v1/submissions?id=eq.' + subId, { score: 80, corrected_at: new Date().toISOString(), corrected_by: tid }, tokT);
  const scoreOwn = (await c.query(`select score from public.submissions where id=$1`, [subId])).rows[0]?.score;
  rec('CORRECTION-OWNER-TEACHER', 'autorisé (204), score=80', `HTTP=${corrOwn.status} score=${scoreOwn}`, corrOwn.status === 204 && Number(scoreOwn) === 80);

  // Tables système / divers
  const systemChecks = [
    ['AUDIT-SELECT-STUDENT', '/rest/v1/audit_logs?select=id', tokA, 0],
    ['AUDIT-SELECT-ANON', '/rest/v1/audit_logs?select=id', null, 0],
    ['COUNTERS-SELECT-STUDENT', '/rest/v1/member_code_counters?select=*', tokA, 0],
    ['ANON-COURSES', '/rest/v1/courses?select=id', null, 0],
    ['ANON-PROFILES', '/rest/v1/profiles?select=id', null, 0],
    ['STUDENT-SETTINGS-READ', '/rest/v1/settings?select=key', tokA, 1],
    ['STUDENT-LANDING-READ', '/rest/v1/landing_content?select=key', tokA, 1],
    ['ANON-LANDING-READ', '/rest/v1/landing_content?select=key', null, 1],
  ];
  for (const [id, path, tok, min] of systemChecks) {
    const r = await http('GET', path, undefined, tok);
    const n = Array.isArray(r.data) ? r.data.length : -1;
    rec(id, `HTTP 200, rows>=${min}`, `HTTP=${r.status} rows=${n}`, r.status === 200 && n >= min);
  }

  // Écritures interdites (settings / landing / programmes / audit / inscriptions)
  const writes = [
    ['STUDENT-WRITE-SETTINGS', 'PATCH', '/rest/v1/settings?key=eq.enrollment_status_history', { value: '"x"' }, tokA, [403, 401, 404]],
    ['STUDENT-WRITE-LANDING', 'PATCH', '/rest/v1/landing_content?key=eq.hero_title', { value: '"hack"' }, tokA, [403, 401, 404]],
    ['STUDENT-WRITE-PROGRAMS', 'POST', '/rest/v1/programs', { name: 'Hack Program' }, tokA, [403, 401]],
    ['STUDENT-WRITE-ENROLLMENTS', 'POST', '/rest/v1/enrollments', { student_id: null }, tokA, [400, 403, 401]],
    ['ANON-WRITE-LANDING', 'PATCH', '/rest/v1/landing_content?key=eq.hero_title', { value: '"hack"' }, null, [401, 403, 404]],
  ];
  for (const [id, method, path, body, tok, ok] of writes) {
    const r = await http(method, path, body, tok);
    rec(id, `refusé (${ok.join('/')})`, `HTTP=${r.status}`, ok.includes(r.status));
  }

  // Storage : upload direct (aucune policy d'écriture client)
  const up = await fetch(BASE + '/storage/v1/object/ec_media/m8/hack.txt', { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + tokA, 'Content-Type': 'text/plain', 'x-upsert': 'false' }, body: 'x' });
  rec('STORAGE-DIRECT-UPLOAD', 'refusé', `HTTP=${up.status}`, [400, 401, 403].includes(up.status));
  const sign = await http('POST', '/storage/v1/object/sign/ec_media/m8/test.pdf', { expiresIn: 60 }, tokA);
  rec('STORAGE-SIGN-CLIENT', 'refusé', `HTTP=${sign.status}`, [400, 401, 403].includes(sign.status));

  const summary = { ts: new Date().toISOString(), total: results.length, passed: results.filter(r => r.pass).length, failed: results.filter(r => !r.pass).length, results };
  fs.writeFileSync(__dirname + '\\m8-extra-output.json', JSON.stringify(summary, null, 1));
  console.log(`\nTOTAL ${summary.passed}/${summary.total} PASS`);
  await c.end();
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
