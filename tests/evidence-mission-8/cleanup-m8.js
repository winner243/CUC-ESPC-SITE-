// MISSION 8 — Nettoyage des fixtures de test (staging), avant rejeu des preuves.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const { Client } = require('pg');
const fs = require('fs');

const ENV = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\.env.local';
const txt = fs.readFileSync(ENV, 'utf8');
const g = (n) => txt.match(new RegExp('^\\s*' + n + '\\s*=\\s*(.+?)\\s*$', 'm'))[1].trim().replace(/^["']|["']$/g, '');
const u = g('SUPABASE_DB_URL').replace(/[?&]sslmode=[^&#]*/g, (m) => (m.startsWith('?') ? '?' : '')).replace(/\?&/g, '?').replace(/[?&]+$/, '');
const API = g('NEXT_PUBLIC_SUPABASE_URL');
const SERVICE = g('SUPABASE_SERVICE_ROLE_KEY');

/** Supprime les objets de test via l'API Storage (seule voie autorisée). */
async function purgeStorage() {
  const deleted = [];
  for (const bucket of ['ec_media', 'ec_public']) {
    for (const prefix of ['m8', 'ped', 'test']) {
      const listRes = await fetch(`${API}/storage/v1/object/list/${bucket}`, {
        method: 'POST',
        headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix, limit: 1000 }),
      });
      const items = listRes.status === 200 ? await listRes.json() : [];
      const paths = (items || []).filter((i) => i.id).map((i) => (prefix ? `${prefix}/${i.name}` : i.name));
      if (!paths.length) continue;
      const delRes = await fetch(`${API}/storage/v1/object/${bucket}`, {
        method: 'DELETE',
        headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: paths }),
      });
      deleted.push({ bucket, paths, status: delRes.status });
    }
  }
  return deleted;
}

const EMAIL_FILTER = "u.email like '%@test.co' or u.email like '%@ec8.test'";

(async () => {
  const c = new Client({ connectionString: u, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const before = (await c.query(`select
     (select count(*)::int from auth.users) users,
     (select count(*)::int from public.profiles) profiles,
     (select count(*)::int from public.courses) courses,
     (select count(*)::int from public.lessons) lessons,
     (select count(*)::int from public.exercises) exercises,
     (select count(*)::int from public.enrollments) enrollments,
     (select count(*)::int from public.submissions) submissions,
     (select count(*)::int from public.media_objects) media,
     (select count(*)::int from public.programs) programs,
     (select count(*)::int from public.levels) levels,
     (select count(*)::int from public.audit_logs) audit`)).rows[0];
  console.log('AVANT', JSON.stringify(before));

  await c.query('begin');
  try {
    const targetIds = `(select id from auth.users u where ${EMAIL_FILTER})`;
    // 1. Objets Storage de test via l'API Storage (interdiction SQL directe)
    const storage = await purgeStorage();
    // 2. Médias (uploaded_by RESTRICT)
    const mo = await c.query(`delete from public.media_objects where uploaded_by in ${targetIds} or course_id in (select id from public.courses where teacher_id in ${targetIds})`);
    // 3. Soumissions, inscriptions
    const sub = await c.query(`delete from public.submissions where student_id in ${targetIds} or corrected_by in ${targetIds}`);
    const enr = await c.query(`delete from public.enrollments where student_id in ${targetIds}`);
    // 4. Cours (teacher_id RESTRICT) → cascade leçons/exercices
    const cou = await c.query(`delete from public.courses where teacher_id in ${targetIds} or title like 'M8 %' or title like 'Ped %' or title = 'Cours illégitime'`);
    // 5. Programmes de test (après inscriptions : program_id RESTRICT)
    const pro = await c.query(`delete from public.programs where name like 'M8 %' or name like 'Ped %'`);
    // 6. Comptes auth (profiles CASCADE ; audit_logs.actor_id SET NULL)
    const usr = await c.query(`delete from auth.users u where ${EMAIL_FILTER}`);
    await c.query('commit');
    console.log('SUPPRIMÉ', JSON.stringify({ storage, media: mo.rowCount, submissions: sub.rowCount, enrollments: enr.rowCount, courses: cou.rowCount, programs: pro.rowCount, users: usr.rowCount }));
  } catch (e) {
    await c.query('rollback');
    console.error('ROLLBACK nettoyage:', e.message);
    process.exit(1);
  }

  const after = (await c.query(`select
     (select count(*)::int from auth.users) users,
     (select count(*)::int from public.profiles) profiles,
     (select count(*)::int from public.courses) courses,
     (select count(*)::int from public.lessons) lessons,
     (select count(*)::int from public.exercises) exercises,
     (select count(*)::int from public.enrollments) enrollments,
     (select count(*)::int from public.submissions) submissions,
     (select count(*)::int from public.media_objects) media,
     (select count(*)::int from public.programs) programs,
     (select count(*)::int from public.levels) levels,
     (select count(*)::int from public.audit_logs) audit,
     (select count(*)::int from public.profiles where role='super_admin') sa`)).rows[0];
  console.log('APRÈS', JSON.stringify(after));
  console.log('emails restants:', JSON.stringify((await c.query('select email from auth.users order by email')).rows.map(r => r.email)));
  console.log('audit actions:', JSON.stringify((await c.query('select action, count(*)::int n, count(*) filter (where actor_id is null)::int orphans from public.audit_logs group by action')).rows));
  console.log('storage restant:', JSON.stringify((await c.query(`select bucket_id, name from storage.objects order by bucket_id, name`)).rows));
  await c.end();
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
