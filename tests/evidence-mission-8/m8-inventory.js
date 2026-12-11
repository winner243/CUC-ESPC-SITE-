// MISSION 8 — Inventaire distant (lecture seule) + settings GoTrue publics.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const { Client } = require('pg');
const fs = require('fs');

const ENV = 'C:\\Users\\yanis\\Desktop\\SaaS\\PROJETS\\ANGLAIS CLUB\\ENGLISH-CLUB\\.env.local';
const txt = fs.readFileSync(ENV, 'utf8');
const g = (n) => { const m = txt.match(new RegExp('^\\s*' + n + '\\s*=\\s*(.+?)\\s*$', 'm')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : null; };
const url = g('SUPABASE_DB_URL').replace(/[?&]sslmode=[^&#]*/g, (m) => (m.startsWith('?') ? '?' : '')).replace(/\?&/g, '?').replace(/[?&]+$/, '');
const apiUrl = g('NEXT_PUBLIC_SUPABASE_URL');
const anon = g('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');

(async () => {
  const c = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const out = {};

  const q = async (sql) => (await c.query(sql)).rows;

  out.tables = await q(`select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1`);
  out.columns = await q(`select table_name, count(*)::int as n from information_schema.columns where table_schema='public' group by 1 order by 1`);
  out.constraints = await q(`select conrelid::regclass::text as tbl, contype, count(*)::int n from pg_constraint where connamespace='public'::regnamespace group by 1,2 order by 1,2`);
  out.indexes = await q(`select tablename, count(*)::int n from pg_indexes where schemaname='public' group by 1 order by 1`);
  out.functions = await q(`select p.proname, p.prosecdef as secdef, p.proconfig as config, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p where p.pronamespace='public'::regnamespace order by 1`);
  out.triggers = await q(`select event_object_table as tbl, trigger_name, event_manipulation as evt, action_timing as timing
    from information_schema.triggers where trigger_schema='public' order by 1,2`);
  out.extensions = await q(`select extname, extversion from pg_extension order by 1`);
  out.buckets = await q(`select id, name, public, file_size_limit, allowed_mime_types from storage.buckets order by id`);
  out.storage_policies = await q(`select policyname, cmd, roles::text as roles from pg_policies where schemaname='storage' and tablename='objects' order by 1`);
  out.storage_objects = await q(`select bucket_id, count(*)::int n from storage.objects group by 1 order by 1`);
  out.counts = await q(`select
      (select count(*)::int from public.profiles) as profiles,
      (select count(*)::int from auth.users) as auth_users,
      (select count(*)::int from public.audit_logs) as audit_logs,
      (select count(*)::int from public.programs) as programs,
      (select count(*)::int from public.levels) as levels,
      (select count(*)::int from public.courses) as courses,
      (select count(*)::int from public.lessons) as lessons,
      (select count(*)::int from public.exercises) as exercises,
      (select count(*)::int from public.enrollments) as enrollments,
      (select count(*)::int from public.submissions) as submissions,
      (select count(*)::int from public.media_objects) as media,
      (select count(*)::int from public.landing_content) as landing`);
  out.audit_actions = await q(`select action, status, count(*)::int n from public.audit_logs group by 1,2 order by 1`);
  out.profile_roles = await q(`select role, is_active, count(*)::int n from public.profiles group by 1,2 order by 1`);
  out.auth_users_meta = await q(`select
      count(*) filter (where raw_app_meta_data ? 'role')::int as with_app_role,
      count(*) filter (where raw_user_meta_data ? 'role')::int as with_user_role,
      count(*) filter (where banned_until is not null)::int as banned
    from auth.users`);
  out.rls_enabled = await q(`select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by 1`);
  out.settings_public = await q(`select key, value from public.settings order by 1`);

  // GoTrue public settings (non secret)
  try {
    const r = await fetch(apiUrl.replace(/\/$/, '') + '/auth/v1/settings', { headers: { apikey: anon } });
    out.gotrue = { status: r.status, body: await r.json() };
  } catch (e) { out.gotrue = { error: String(e.message) }; }

  console.log(JSON.stringify(out, null, 1));
  await c.end();
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
