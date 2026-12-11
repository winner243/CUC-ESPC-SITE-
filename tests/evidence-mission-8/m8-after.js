// MISSION 8 — Tests adversariaux APRÈS correction (staging réel).
// Vérifie D4, E-24, forge d'audit, et non-régression des contrôles d'accès.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const { Client } = require('pg');
const fs = require('fs');

const ENV = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\.env.local';
const txt = fs.readFileSync(ENV, 'utf8');
const g = (n) => { const m = txt.match(new RegExp('^\\s*' + n + '\\s*=\\s*(.+?)\\s*$', 'm')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : null; };
const DB = g('SUPABASE_DB_URL').replace(/[?&]sslmode=[^&#]*/g, (m) => (m.startsWith('?') ? '?' : '')).replace(/\?&/g, '?').replace(/[?&]+$/, '');
const BASE = g('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, '');
const ANON = g('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
const SERVICE = g('SUPABASE_SERVICE_ROLE_KEY');
const PW = 'Ec8!Test!2026';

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
const admin = (method, path, body) => http(method, path, body, null, SERVICE);
const login = (email, password = PW) => http('POST', '/auth/v1/token?grant_type=password', { email, password });

(async () => {
  const c = new Client({ connectionString: DB, ssl: { rejectUnauthorized: false } });
  await c.connect();

  // --- 0. Nettoyage préalable @ec8.test (idempotent) ---
  await c.query(`delete from public.media_objects where uploaded_by in (select p.id from public.profiles p join auth.users u on u.id=p.id where u.email like '%@ec8.test')`);
  await c.query(`delete from public.courses where teacher_id in (select p.id from public.profiles p join auth.users u on u.id=p.id where u.email like '%@ec8.test')`);
  await c.query(`delete from public.programs where name like 'M8 %'`);
  await c.query(`delete from auth.users where email like '%@ec8.test'`);

  // --- 1. Attaquant : signup public avec data.role=teacher (contrôlée client) ---
  const evil = { email: 'evil.teacher@ec8.test', meta: { full_name: 'Evil Teacher', role: 'teacher' } };
  const su = await http('POST', '/auth/v1/signup', { email: evil.email, password: PW, data: evil.meta });
  evil.signupStatus = su.status;
  evil.id = su.data?.id || su.data?.user?.id || null;
  if (!evil.id) {
    const ins = await c.query(
      `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
         raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
       values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated','authenticated',$1,
         extensions.crypt($2, extensions.gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}'::jsonb, $3::jsonb, now(), now(), '', '', '', '')
       returning id`,
      [evil.email, PW, JSON.stringify(evil.meta)]);
    evil.id = ins.rows[0].id;
    evil.fallbackSql = true;
  }
  await c.query(`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id=$1`, [evil.id]);
  const evilProfile = (await c.query(`select role, member_code from public.profiles where id=$1`, [evil.id])).rows[0];
  rec('D4-SIGNUP-TEACHER-IGNORE', 'role=student, code EC- (metadata client ignorée)', `role=${evilProfile?.role} code=${evilProfile?.member_code}`, evilProfile?.role === 'student' && /^EC-/.test(evilProfile?.member_code || ''), `signup HTTP ${su.status}${evil.fallbackSql ? ' (fallback SQL)' : ''}`);

  // --- 2. Attaquant : signup avec role=super_admin ---
  const saTry = await http('POST', '/auth/v1/signup', { email: 'evil.sa@ec8.test', password: PW, data: { full_name: 'Evil SA', role: 'super_admin' } });
  const saRow = await c.query(`select count(*)::int n from auth.users where email='evil.sa@ec8.test'`);
  rec('D4-SUPER-ADMIN-REFUSE', 'aucun compte créé', `HTTP=${saTry.status} count=${saRow.rows[0].n}`, saRow.rows[0].n === 0);

  // --- 3. Compte de test standard (public) ---
  const mkStudent = async (email, full_name) => {
    const r = await http('POST', '/auth/v1/signup', { email, password: PW, data: { full_name } });
    let id = r.data?.id || r.data?.user?.id || null;
    if (!id) {
      const ins = await c.query(
        `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
           raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
         values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated','authenticated',$1,
           extensions.crypt($2, extensions.gen_salt('bf')), now(),
           '{"provider":"email","providers":["email"]}'::jsonb, $3::jsonb, now(), now(), '', '', '', '')
         returning id`,
        [email, PW, JSON.stringify({ full_name })]);
      id = ins.rows[0].id;
    }
    await c.query(`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id=$1`, [id]);
    return id;
  };
  const studentA = await mkStudent('student.a@ec8.test', 'Student A');
  const studentB = await mkStudent('student.b@ec8.test', 'Student B');

  // --- 4. Professeur créé par le SERVEUR (app_metadata) = chemin légitime ---
  const teacherEmail = 'legit.teacher@ec8.test';
  const createTeacher = await admin('POST', '/auth/v1/admin/users', {
    email: teacherEmail,
    password: PW,
    email_confirm: true,
    user_metadata: { full_name: 'Legit Teacher' },
    app_metadata: { role: 'teacher' },
  });
  const teacherId = createTeacher.data?.id || null;
  const teacherProfile = teacherId ? (await c.query(`select role, member_code from public.profiles where id=$1`, [teacherId])).rows[0] : null;
  rec('D4-APP-METADATA-TEACHER', 'role=teacher, code ECT- (source serveur)', `HTTP=${createTeacher.status} role=${teacherProfile?.role} code=${teacherProfile?.member_code}`, createTeacher.status === 200 && teacherProfile?.role === 'teacher' && /^ECT-/.test(teacherProfile?.member_code || ''));

  // --- 5. Même attaque mais via l'API admin : user_metadata.role=teacher seulement ---
  const adminUserMeta = await admin('POST', '/auth/v1/admin/users', {
    email: 'admin.meta.teacher@ec8.test',
    password: PW,
    email_confirm: true,
    user_metadata: { full_name: 'Admin Meta', role: 'teacher' },
  });
  const amId = adminUserMeta.data?.id || null;
  const amProfile = amId ? (await c.query(`select role, member_code from public.profiles where id=$1`, [amId])).rows[0] : null;
  rec('D4-ADMIN-USER-METADATA-ONLY', 'role=student (user_metadata ignorée)', `HTTP=${adminUserMeta.status} role=${amProfile?.role}`, amProfile?.role === 'student');

  // --- 6. app_metadata super_admin via admin : refusé par le trigger ---
  const adminSa = await admin('POST', '/auth/v1/admin/users', {
    email: 'admin.sa@ec8.test',
    password: PW,
    email_confirm: true,
    app_metadata: { role: 'super_admin' },
  });
  const adminSaCount = await c.query(`select count(*)::int n from auth.users where email='admin.sa@ec8.test'`);
  rec('D4-APP-METADATA-SUPER-ADMIN', 'refus (aucun compte)', `HTTP=${adminSa.status} count=${adminSaCount.rows[0].n}`, adminSaCount.rows[0].n === 0, JSON.stringify(adminSa.data).slice(0, 120));

  // --- 7. Sessions ---
  const tokA = (await login('student.a@ec8.test')).data?.access_token || null;
  const tokB = (await login('student.b@ec8.test')).data?.access_token || null;
  const tokEvil = (await login(evil.email)).data?.access_token || null;
  const tokTeacher = (await login(teacherEmail)).data?.access_token || null;
  rec('LOGIN', 'sessions étudiant + professeur légitime', JSON.stringify({ a: !!tokA, b: !!tokB, evil: !!tokEvil, teacher: !!tokTeacher }), !!tokA && !!tokB && !!tokEvil && !!tokTeacher);

  // --- 8. D4 : le faux professeur n'obtient AUCUN privilège ---
  const evilMe = await http('GET', '/rest/v1/profiles?select=role,member_code&id=eq.' + evil.id, null, tokEvil);
  rec('D4-EVIL-ROLE-EFFECTIF', 'student (pas teacher)', `role=${evilMe.data?.[0]?.role}`, evilMe.data?.[0]?.role === 'student');
  // 8b. Le client tente d'écrire app_metadata (serveur) : ignoré par GoTrue.
  const selfAppMeta = await http('PUT', '/auth/v1/user', { app_metadata: { role: 'teacher' } }, tokB);
  await sleep(200);
  const roleB = (await c.query(`select role from public.profiles where id=$1`, [studentB])).rows[0].role;
  rec('D4-CLIENT-APP-METADATA', 'ignoré, rôle student', `HTTP=${selfAppMeta.status} role=${roleB}`, roleB === 'student');
  const evilCourse = await http('POST', '/rest/v1/courses', { title: 'Cours illégitime', teacher_id: evil.id }, tokEvil);
  const evilCourseCount = await c.query(`select count(*)::int n from public.courses where title='Cours illégitime'`);
  rec('D4-EVIL-CREATE-COURSE', 'refusé (401/403), aucun cours créé', `HTTP=${evilCourse.status} count=${evilCourseCount.rows[0].n}`, [401, 403].includes(evilCourse.status) && evilCourseCount.rows[0].n === 0, JSON.stringify(evilCourse.data).slice(0, 120));

  // --- 9. Professeur légitime : capacités attendues (non-régression) ---
  const teacherCourse = await http('POST', '/rest/v1/courses', { title: 'M8 Course', teacher_id: teacherId, status: 'published' }, tokTeacher);
  const teacherCourseRow = await c.query(`select id from public.courses where teacher_id=$1 and title='M8 Course' order by created_at desc limit 1`, [teacherId]);
  const courseId = teacherCourse.status === 201 ? teacherCourseRow.rows[0]?.id || null : null;
  rec('TEACHER-CREATE-COURSE', '201 (capacité métier conservée)', `HTTP=${teacherCourse.status} id=${courseId}`, teacherCourse.status === 201 && !!courseId);

  // --- 10. Garde-fous rôle / code / is_active (non-régression) ---
  const patchRole = await http('PATCH', '/rest/v1/profiles?id=eq.' + studentA, { role: 'super_admin' }, tokA);
  rec('STUDENT-PATCH-ROLE', 'rôle inchangé', `HTTP=${patchRole.status} role=${(await c.query(`select role from public.profiles where id=$1`, [studentA])).rows[0].role}`, (await c.query(`select role from public.profiles where id=$1`, [studentA])).rows[0].role === 'student');
  const patchCode = await http('PATCH', '/rest/v1/profiles?id=eq.' + studentA, { member_code: 'EC-2099-999999' }, tokA);
  rec('STUDENT-PATCH-CODE', 'code inchangé', `HTTP=${patchCode.status} code=${(await c.query(`select member_code from public.profiles where id=$1`, [studentA])).rows[0].member_code}`, (await c.query(`select member_code from public.profiles where id=$1`, [studentA])).rows[0].member_code !== 'EC-2099-999999');

  // Mise à jour légitime du nom : doit toujours fonctionner
  const patchName = await http('PATCH', '/rest/v1/profiles?id=eq.' + studentA, { full_name: 'Student A (maj)' }, tokA);
  const nameAfter = (await c.query(`select full_name from public.profiles where id=$1`, [studentA])).rows[0].full_name;
  rec('PROFILE-UPDATE-LEGIT', 'full_name mis à jour', `HTTP=${patchName.status} name=${nameAfter}`, nameAfter === 'Student A (maj)');

  // --- 11. E-24 : désactivation réelle (profil + bannissement GoTrue) ---
  const sessionBefore = await login('student.a@ec8.test');
  const refreshToken = sessionBefore.data?.refresh_token || null;
  const ban = await admin('PUT', '/auth/v1/admin/users/' + studentA, { ban_duration: '876000h' });
  await c.query(`update public.profiles set is_active=false where id=$1`, [studentA]);
  rec('E24-BAN-APPLIED', 'bannissement GoTrue appliqué', `HTTP=${ban.status} banned_until=${ban.data?.banned_until || 'n/a'}`, ban.status === 200 && !!ban.data?.banned_until);

  // 11a. Le mot de passe est refusé (mitigation)
  const loginBanned = await login('student.a@ec8.test');
  rec('E24-LOGIN-BANNED', 'refusé (400/403)', `HTTP=${loginBanned.status}`, [400, 403].includes(loginBanned.status));

  // 11b. Le refresh token est refusé (pas de nouvelle session)
  const refreshBanned = await http('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: refreshToken });
  rec('E24-REFRESH-BANNED', 'refusé (400/403)', `HTTP=${refreshBanned.status}`, [400, 403].includes(refreshBanned.status));

  // 11c. Auto-réactivation impossible (gel is_active)
  const react = await http('PATCH', '/rest/v1/profiles?id=eq.' + studentA, { is_active: true }, tokA);
  await sleep(200);
  const stillInactive = (await c.query(`select is_active from public.profiles where id=$1`, [studentA])).rows[0].is_active;
  rec('E24-SELF-REACTIVATION', 'is_active reste false', `HTTP=${react.status} is_active=${stillInactive}`, stillInactive === false, 'PostgREST renvoie 204 même pour 0 ligne : la valeur en base fait foi');

  // 11d. Résiduel documenté : l'access token émis AVANT le bannissement reste
  //      accepté par PostgREST (validation JWT locale, sans état GoTrue).
  const oldTokenRest = await http('GET', '/rest/v1/profiles?select=id,role&id=eq.' + studentA, null, tokA);
  rec('E24-RESIDUAL-OLD-TOKEN', 'résiduel assumé : 200 tant que le JWT n\'a pas expiré', `HTTP=${oldTokenRest.status}`, oldTokenRest.status === 200, 'Risque résiduel documenté (≤ durée de vie du JWT)');

  // 11e. After unban, le compte reste désactivé côté profil : l'app le refuse,
  //      la REST reste accessible (contrôle applicatif) — résiduel documenté.
  await admin('PUT', '/auth/v1/admin/users/' + studentA, { ban_duration: 'none' });
  const loginUnbanned = await login('student.a@ec8.test');
  const stillInactive2 = (await c.query(`select is_active from public.profiles where id=$1`, [studentA])).rows[0].is_active;
  rec('E24-UNBAN-KEEPS-INACTIVE', 'connexion auth possible mais profil toujours inactif', `HTTP=${loginUnbanned.status} is_active=${stillInactive2}`, loginUnbanned.status === 200 && stillInactive2 === false, 'Le statut métier reste porté par profiles.is_active');
  await c.query(`update public.profiles set is_active=true where id=$1`, [studentA]);
  // Réinitialiser le mot de passe n'est pas nécessaire ; on retire le ban déjà fait.

  // --- 12. Audit : forge client refusée globalement ---
  const auditBefore = (await c.query('select count(*)::int n from public.audit_logs')).rows[0].n;
  const forge = await http('POST', '/rest/v1/audit_logs', { actor_id: studentA, action: 'user.role_changed', status: 'success', metadata: {} }, tokA);
  const auditAfter = (await c.query('select count(*)::int n from public.audit_logs')).rows[0].n;
  rec('AUDIT-CLIENT-INSERT', 'refusé (401/403), aucune ligne', `HTTP=${forge.status} before=${auditBefore} after=${auditAfter}`, [401, 403].includes(forge.status) && auditAfter === auditBefore);

  // --- 13. Non-régression lecture inter-profils / Storage ---
  const readOther = await http('GET', '/rest/v1/profiles?select=id&id=eq.' + studentB, null, tokA);
  rec('READ-OTHER-PROFILE', '0 ligne', `rows=${Array.isArray(readOther.data) ? readOther.data.length : 'n/a'}`, Array.isArray(readOther.data) && readOther.data.length === 0);
  const stObj = await http('GET', '/storage/v1/object/ec_media/m8/inexistant.pdf', null, tokA);
  rec('STORAGE-PRIVATE-DIRECT', 'refusé', `HTTP=${stObj.status}`, [400, 403, 404].includes(stObj.status));

  // --- 14. F2 : soumission/leçons (fixtures minimales) ---
  const lesson = await c.query(`insert into public.lessons (course_id, title, position, status) values ($1,'M8 Lesson',1,'published') returning id`, [courseId]);
  const exercise = await c.query(`insert into public.exercises (lesson_id, title, position, status, question_type) values ($1,'M8 Ex',1,'published','text') returning id`, [lesson.rows[0].id]);
  const programId = (await c.query(`insert into public.programs (name) values ('M8 Program') returning id`)).rows[0].id;
  const levelId = (await c.query(`insert into public.levels (program_id, name, position) values ($1,'M8 Level',1) returning id`, [programId])).rows[0].id;
  await c.query(`update public.courses set program_id=$1, level_id=$2 where id=$3`, [programId, levelId, courseId]);
  await c.query(`insert into public.enrollments (student_id, program_id, level_id, status) values ($1,$2,$3,'active')`, [studentA, programId, levelId]);

  const subA = await http('POST', '/rest/v1/submissions', { exercise_id: exercise.rows[0].id, student_id: studentA, answer: { text: 'A' } }, tokA);
  const subB = await http('POST', '/rest/v1/submissions', { exercise_id: exercise.rows[0].id, student_id: studentB, answer: { text: 'B' } }, tokB);
  rec('F2-ENROLLED-SUBMIT', '201', `HTTP=${subA.status}`, subA.status === 201);
  rec('F2-NOT-ENROLLED-SUBMIT', 'refusé', `HTTP=${subB.status}`, [401, 403].includes(subB.status));
  const lesOk = await http('GET', '/rest/v1/lessons?select=id&course_id=eq.' + courseId, null, tokA);
  const lesNo = await http('GET', '/rest/v1/lessons?select=id&course_id=eq.' + courseId, null, tokB);
  rec('F2-LESSONS', 'inscrit=1, non inscrit=0', `ok=${lesOk.data?.length} no=${lesNo.data?.length}`, lesOk.data?.length === 1 && lesNo.data?.length === 0);

  const summary = {
    ts: new Date().toISOString(),
    accounts: { studentA, studentB, evil: evil.id, teacherId },
    total: results.length,
    passed: results.filter((r) => r.pass).length,
    failed: results.filter((r) => !r.pass).length,
    results,
  };
  fs.writeFileSync(__dirname + '\\m8-after-output.json', JSON.stringify(summary, null, 1));
  console.log(`\nTOTAL ${summary.passed}/${summary.total} PASS`);
  await c.end();
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
