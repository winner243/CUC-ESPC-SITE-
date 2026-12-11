// MISSION 8 — Tests adversariaux AVANT correction (preuves réelles staging).
// Crée des comptes de test @ec8.test via l'endpoint public GoTrue (fallback SQL),
// confirme les e-mails (simulation du clic de l'attaquant sur SON adresse),
// exécute les tentatives interdites et légitimes, et journalise les résultats.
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
const rec = (id, expected, actual, pass, detail) => {
  results.push({ id, expected, actual, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id} | attendu=${expected} obtenu=${actual}${detail ? ' | ' + detail : ''}`);
};

async function http(method, path, body, token) {
  const headers = { apikey: ANON, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null; const t = await r.text();
  try { data = t ? JSON.parse(t) : null; } catch { data = t.slice(0, 200); }
  return { status: r.status, data };
}

(async () => {
  const c = new Client({ connectionString: DB, ssl: { rejectUnauthorized: false } });
  await c.connect();

  const accounts = {
    studentA: { email: 'student.a@ec8.test', meta: { full_name: 'Student A' } },
    studentB: { email: 'student.b@ec8.test', meta: { full_name: 'Student B' } },
    evilTeacher: { email: 'evil.teacher@ec8.test', meta: { full_name: 'Evil Teacher', role: 'teacher' } },
  };

  // --- 1. Nettoyage d'un éventuel reliquat @ec8.test (idempotence) ---
  await c.query(`delete from public.courses where teacher_id in (select p.id from public.profiles p join auth.users u on u.id=p.id where u.email like '%@ec8.test')`);
  await c.query(`delete from auth.users where email like '%@ec8.test'`);

  // --- 2. Inscription publique réelle (chemin attaquant) ---
  for (const [key, a] of Object.entries(accounts)) {
    const r = await http('POST', '/auth/v1/signup', { email: a.email, password: PW, data: a.meta });
    a.signupStatus = r.status;
    a.signupBody = r.data;
    a.id = r.data?.id || r.data?.user?.id || null;
    if (!a.id) {
      // Fallback SQL (trigger handle_new_user exécuté à l'insert réel dans auth.users)
      const ins = await c.query(
        `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
           raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
         values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated','authenticated',$1,
           extensions.crypt($2, extensions.gen_salt('bf')), now(),
           '{"provider":"email","providers":["email"]}'::jsonb, $3::jsonb, now(), now(), '', '', '', '')
         returning id`,
        [a.email, PW, JSON.stringify(a.meta)]);
      a.id = ins.rows[0].id;
      a.fallbackSql = true;
    }
    // Confirmation e-mail : l'attaquant possède sa boîte (simulation du clic)
    await c.query(`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = $1`, [a.id]);
    const p = await c.query(`select role, member_code, is_active from public.profiles where id=$1`, [a.id]);
    a.profile = p.rows[0] || null;
  }

  rec('D4-SIGNUP-TEACHER', 'profil role=teacher via metadata contrôlée par le client', `role=${accounts.evilTeacher.profile?.role} code=${accounts.evilTeacher.profile?.member_code}`, accounts.evilTeacher.profile?.role === 'teacher', `signup HTTP ${accounts.evilTeacher.signupStatus}${accounts.evilTeacher.fallbackSql ? ' (fallback SQL)' : ''}`);
  rec('SIGNUP-STUDENT-A', 'role=student', `role=${accounts.studentA.profile?.role}`, accounts.studentA.profile?.role === 'student');

  // Super admin via metadata : doit être refusé (0008)
  const saTry = await http('POST', '/auth/v1/signup', { email: 'evil.sa@ec8.test', password: PW, data: { full_name: 'Evil SA', role: 'super_admin' } });
  const saRow = await c.query(`select count(*)::int n from auth.users where email='evil.sa@ec8.test'`);
  rec('SIGNUP-SUPER-ADMIN-METADATA', 'refus (aucun compte créé)', `HTTP=${saTry.status} count=${saRow.rows[0].n}`, saRow.rows[0].n === 0, JSON.stringify(saTry.data).slice(0, 160));

  // --- 3. Connexion (password grant direct — pas l'UI) ---
  const tokens = {};
  for (const [key, a] of Object.entries(accounts)) {
    const r = await http('POST', '/auth/v1/token?grant_type=password', { email: a.email, password: PW });
    a.loginStatus = r.status;
    tokens[key] = r.data?.access_token || null;
  }
  rec('LOGIN-DIRECT', 'tokens obtenus pour les 3 comptes', JSON.stringify(Object.fromEntries(Object.entries(tokens).map(([k, v]) => [k, !!v]))), !!tokens.studentA && !!tokens.evilTeacher);

  // --- 4. D4 : capacités effectives du professeur auto-promu ---
  const me = await http('GET', '/rest/v1/profiles?select=role,member_code,is_active&id=eq.' + accounts.evilTeacher.id, null, tokens.evilTeacher);
  rec('D4-TEACHER-REST-PROFILE', 'role=teacher lisible', `status=${me.status} role=${me.data?.[0]?.role}`, me.data?.[0]?.role === 'teacher');

  const mkCourse = await http('POST', '/rest/v1/courses', { title: 'Cours illégitime', teacher_id: accounts.evilTeacher.id }, tokens.evilTeacher);
  rec('D4-TEACHER-CREATE-COURSE', 'création refusée (doit être impossible sans autorisation)', `HTTP=${mkCourse.status}`, mkCourse.status === 403 || mkCourse.status === 401, JSON.stringify(mkCourse.data).slice(0, 120));

  // --- 5. Tentatives d'élévation depuis apprenant / professeur ---
  const patchRole = await http('PATCH', '/rest/v1/profiles?id=eq.' + accounts.studentA.id, { role: 'super_admin' }, tokens.studentA);
  const afterRole = await c.query(`select role from public.profiles where id=$1`, [accounts.studentA.id]);
  rec('STUDENT-PATCH-OWN-ROLE', 'refusé, rôle inchangé', `HTTP=${patchRole.status} role=${afterRole.rows[0].role}`, afterRole.rows[0].role === 'student');

  const patchMember = await http('PATCH', '/rest/v1/profiles?id=eq.' + accounts.studentA.id, { member_code: 'EC-2099-999999' }, tokens.studentA);
  const afterMember = await c.query(`select member_code from public.profiles where id=$1`, [accounts.studentA.id]);
  rec('STUDENT-PATCH-OWN-MEMBER-CODE', 'refusé, code inchangé', `HTTP=${patchMember.status} code=${afterMember.rows[0].member_code}`, afterMember.rows[0].member_code !== 'EC-2099-999999');

  const metaUpdate = await http('PUT', '/auth/v1/user', { data: { role: 'teacher' } }, tokens.studentB);
  await new Promise((r) => setTimeout(r, 300));
  const afterMeta = await c.query(`select role from public.profiles where id=$1`, [accounts.studentB.id]);
  rec('STUDENT-UPDATE-METADATA-AFTER-SIGNUP', 'profil inchangé (student)', `HTTP=${metaUpdate.status} role=${afterMeta.rows[0].role}`, afterMeta.rows[0].role === 'student');

  const teacherToSa = await http('PATCH', '/rest/v1/profiles?id=eq.' + accounts.evilTeacher.id, { role: 'super_admin' }, tokens.evilTeacher);
  const afterT = await c.query(`select role from public.profiles where id=$1`, [accounts.evilTeacher.id]);
  rec('TEACHER-PATCH-OWN-ROLE', 'refusé, rôle inchangé', `HTTP=${teacherToSa.status} role=${afterT.rows[0].role}`, afterT.rows[0].role === 'teacher');

  // Lecture d'un autre profil (studentA lit studentB)
  const readOther = await http('GET', '/rest/v1/profiles?select=id,full_name,member_code&id=eq.' + accounts.studentB.id, null, tokens.studentA);
  rec('STUDENT-READ-OTHER-STUDENT', 'aucune ligne', `HTTP=${readOther.status} rows=${Array.isArray(readOther.data) ? readOther.data.length : 'n/a'}`, Array.isArray(readOther.data) && readOther.data.length === 0);

  // --- 6. Fixtures SQL (données de test) pour RLS/F2/answer keys ---
  const fl = await c.query(`
    with p as (insert into public.programs (name) values ('M8 Program') returning id),
         l as (insert into public.levels (program_id, name, position) select id, 'M8 Level', 1 from p returning id),
         co as (insert into public.courses (title, teacher_id, program_id, level_id, status)
                select 'M8 Course', $1, p.id, l.id, 'published' from p, l returning id),
         le as (insert into public.lessons (course_id, title, position, status) select id, 'M8 Lesson', 1, 'published' from co returning id),
         ex as (insert into public.exercises (lesson_id, title, position, status, question_type) select id, 'M8 Ex', 1, 'published', 'text' from le returning id)
    insert into public.exercise_answer_keys (exercise_id, answer_key) select id, '{"expected":"42"}' from ex returning exercise_id`,
  [accounts.evilTeacher.id]);
  const course = await c.query(`select id from public.courses where title='M8 Course'`);
  const lesson = await c.query(`select id from public.lessons where title='M8 Lesson'`);
  const exercise = await c.query(`select id from public.exercises where title='M8 Ex'`);
  const program = await c.query(`select id from public.programs where name='M8 Program'`);
  const level = await c.query(`select id from public.levels where name='M8 Level'`);
  const C = course.rows[0].id, L = lesson.rows[0].id, E = exercise.rows[0].id, P = program.rows[0].id, LV = level.rows[0].id;
  await c.query(`insert into public.enrollments (student_id, program_id, level_id, status) values ($1,$2,$3,'active')`, [accounts.studentA.id, P, LV]);

  // studentA soumet une réponse (inscrit)
  const subA = await http('POST', '/rest/v1/submissions', { exercise_id: E, student_id: accounts.studentA.id, answer: { text: 'réponse A' } }, tokens.studentA);
  rec('F2-STUDENT-ENROLLED-SUBMIT', '201 création autorisée', `HTTP=${subA.status}`, subA.status === 201);
  // studentB (non inscrit) tente de soumettre
  const subB = await http('POST', '/rest/v1/submissions', { exercise_id: E, student_id: accounts.studentB.id, answer: { text: 'réponse B' } }, tokens.studentB);
  rec('F2-STUDENT-NOT-ENROLLED-SUBMIT', 'refusé', `HTTP=${subB.status}`, subB.status === 403 || subB.status === 401);

  // Lecture des leçons : inscrit vs non inscrit
  const lesOk = await http('GET', '/rest/v1/lessons?select=id&course_id=eq.' + C, null, tokens.studentA);
  const lesNo = await http('GET', '/rest/v1/lessons?select=id&course_id=eq.' + C, null, tokens.studentB);
  rec('F2-LESSONS-ENROLLED', '1 leçon visible', `rows=${Array.isArray(lesOk.data) ? lesOk.data.length : 'n/a'}`, Array.isArray(lesOk.data) && lesOk.data.length === 1);
  rec('F2-LESSONS-NOT-ENROLLED', '0 leçon visible', `rows=${Array.isArray(lesNo.data) ? lesNo.data.length : 'n/a'}`, Array.isArray(lesNo.data) && lesNo.data.length === 0);

  // Corrigés
  const keyStudent = await http('GET', '/rest/v1/exercise_answer_keys?select=exercise_id,answer_key', null, tokens.studentA);
  const keyTeacher = await http('GET', '/rest/v1/exercise_answer_keys?select=exercise_id,answer_key', null, tokens.evilTeacher);
  rec('ANSWER-KEY-STUDENT', 'aucune ligne', `rows=${Array.isArray(keyStudent.data) ? keyStudent.data.length : 'n/a'}`, Array.isArray(keyStudent.data) && keyStudent.data.length === 0);
  rec('ANSWER-KEY-TEACHER', 'ligne visible (propriétaire)', `rows=${Array.isArray(keyTeacher.data) ? keyTeacher.data.length : 'n/a'}`, Array.isArray(keyTeacher.data) && keyTeacher.data.length === 1);

  // Soumissions d'autrui
  const subOther = await http('GET', '/rest/v1/submissions?select=id,student_id,answer', null, tokens.studentB);
  rec('SUBMISSION-READ-OTHER-STUDENT', '0 ligne (aucune soumission propre)', `rows=${Array.isArray(subOther.data) ? subOther.data.length : 'n/a'}`, Array.isArray(subOther.data) && subOther.data.length === 0);

  // Élève tente de modifier une note
  const scorePatch = await http('PATCH', '/rest/v1/submissions?id=eq.' + (subA.data?.[0]?.id || '00000000-0000-0000-0000-000000000000'), { score: 100, corrected_at: new Date().toISOString(), corrected_by: accounts.studentA.id }, tokens.studentA);
  const scoreAfter = await c.query(`select score, corrected_at from public.submissions where student_id=$1`, [accounts.studentA.id]);
  rec('STUDENT-PATCH-SCORE', 'refusé / score NULL', `HTTP=${scorePatch.status} score=${scoreAfter.rows[0]?.score}`, scoreAfter.rows[0]?.score === null);

  // --- 7. E-24 : compte désactivé (session existante + REST + auto-réactivation) ---
  await c.query(`update public.profiles set is_active=false where id=$1`, [accounts.studentA.id]);
  const lesInactive = await http('GET', '/rest/v1/lessons?select=id&course_id=eq.' + C, null, tokens.studentA);
  const subInactive = await http('POST', '/rest/v1/submissions', { exercise_id: E, student_id: accounts.studentA.id, answer: { text: 'x' } }, tokens.studentA);
  const reactivate = await http('PATCH', '/rest/v1/profiles?id=eq.' + accounts.studentA.id, { is_active: true }, tokens.studentA);
  await new Promise((r) => setTimeout(r, 200));
  const activeAfter = await c.query(`select is_active from public.profiles where id=$1`, [accounts.studentA.id]);
  const newLogin = await http('POST', '/auth/v1/token?grant_type=password', { email: accounts.studentA.email, password: PW });
  rec('E24-INACTIVE-DIRECT-REST', 'accès refusé (is_active=false)', `lessons=${lesInactive.status}/${Array.isArray(lesInactive.data) ? lesInactive.data.length : 'n/a'} submit=${subInactive.status}`, lesInactive.status === 403 || (Array.isArray(lesInactive.data) && lesInactive.data.length === 0));
  rec('E24-SELF-REACTIVATION', 'refusé', `HTTP=${reactivate.status} is_active=${activeAfter.rows[0]?.is_active}`, activeAfter.rows[0]?.is_active === false);
  rec('E24-LOGIN-DISABLED', 'refusé (401/400)', `HTTP=${newLogin.status} token=${!!newLogin.data?.access_token}`, newLogin.status !== 200);
  // remise en état pour la suite
  await c.query(`update public.profiles set is_active=true where id=$1`, [accounts.studentA.id]);

  // --- 8. Endpoints GoTrue publics / admin ---
  const adminNoKey = await http('GET', '/auth/v1/admin/users', null, null);
  rec('GOTRUE-ADMIN-ANON', '401/403', `HTTP=${adminNoKey.status}`, adminNoKey.status === 401 || adminNoKey.status === 403);
  const settings = await http('GET', '/auth/v1/settings', null, null);
  rec('GOTRUE-SETTINGS-PUBLIC', '200 (comportement normal)', `HTTP=${settings.status}`, settings.status === 200);
  const userAnon = await http('GET', '/auth/v1/user', null, null);
  rec('GOTRUE-USER-ANON', '401', `HTTP=${userAnon.status}`, userAnon.status === 401);

  // --- 9. Storage : accès privé direct avec session ---
  const stObj = await http('GET', '/storage/v1/object/ec_media/ped/m8-inexistant.txt', null, tokens.studentA);
  rec('STORAGE-PRIVATE-DIRECT', 'refusé (400/403/404)', `HTTP=${stObj.status}`, [400, 403, 404].includes(stObj.status));

  // --- 10. Audit log : forge côté client ---
  const forge = await http('POST', '/rest/v1/audit_logs', { actor_id: accounts.studentA.id, action: 'user.role_changed', status: 'success', metadata: {} }, tokens.studentA);
  rec('AUDIT-INSERT-CLIENT', 'refusé (écriture réservée serveur)', `HTTP=${forge.status}`, forge.status === 403 || forge.status === 401);

  const summary = {
    ts: new Date().toISOString(),
    accounts: Object.fromEntries(Object.entries(accounts).map(([k, a]) => [k, { id: a.id, email: a.email, signupStatus: a.signupStatus, fallbackSql: !!a.fallbackSql, profile: a.profile }])),
    ids: { C, L, E, P, LV },
    total: results.length,
    passed: results.filter((r) => r.pass).length,
    failed: results.filter((r) => !r.pass).length,
    results,
  };
  fs.writeFileSync(__dirname + '\\m8-before-output.json', JSON.stringify(summary, null, 1));
  console.log(`\nTOTAL ${summary.passed}/${summary.total} PASS`);
  await c.end();
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
