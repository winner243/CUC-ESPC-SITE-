-- Tests RLS + contraintes des modules administratifs (PROMPT 3) — English Club
-- Exécution : après stubs + migrations (0001 → 0006).
-- Couvre : modules A (activation), B (inscriptions), C (programmes/niveaux),
--          G (landing), I (format des actions d'audit, migration 0006).
-- NOT VERIFIED localement : psql/docker absents — exécution en CI au 1er push.

-- Helpers (redéfinis : exécution possible en session isolée) -----------------
create or replace function pg_temp.set_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
end $$;

-- Préparation : super_admin, teacher, 2 apprenants, programme + niveau --------
-- Mission 8 / D4 : le rôle teacher vient de raw_app_meta_data (serveur),
-- jamais de raw_user_meta_data (contrôlée par le client).
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  ('55555555-5555-5555-5555-555555555555', 'am-admin@test.co', '{"full_name":"Admin"}', '{}'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'am-teacher@test.co', '{"full_name":"T"}', '{"role":"teacher"}'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'am-student1@test.co', '{"full_name":"S1"}', '{}'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'am-student2@test.co', '{"full_name":"S2"}', '{}');

update public.profiles set role = 'super_admin'
  where id = '55555555-5555-5555-5555-555555555555';

insert into public.programs (id, name, position) values
  ('11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Programme test', 1),
  ('44444444-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Programme autre', 2);

insert into public.levels (id, program_id, name, position) values
  ('22222222-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Niveau 1', 1),
  ('33333333-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Niveau 2', 2);

-- =============================================================================
-- A1. Un student ne peut PAS modifier is_active (ni son profil ni un autre)
--     Note RLS : un UPDATE sans policy applicable n'élève AUCUNE erreur,
--     il affecte 0 ligne → on vérifie la donnée inchangée.
-- =============================================================================
do $$
declare v_active boolean;
begin
  update public.profiles set is_active = false
    where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'; -- setup (postgres)

  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  update public.profiles set is_active = false
    where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  reset role;

  select is_active into v_active from public.profiles
    where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  if v_active is not false then
    raise exception 'ECHEC : le setup devrait avoir désactivé le compte';
  end if;

  -- tentative de réactivation par un student : doit rester false
  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  update public.profiles set is_active = true
    where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  reset role;

  select is_active into v_active from public.profiles
    where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  if v_active is not false then
    raise exception 'ECHEC : student a pu réactiver un compte (is_active=%)', v_active;
  end if;
end $$;

-- =============================================================================
-- A2. Le super_admin peut activer / désactiver un compte
-- =============================================================================
do $$
declare v_active boolean;
begin
  update public.profiles set is_active = false
    where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  perform pg_temp.set_user('55555555-5555-5555-5555-555555555555');
  set role authenticated;
  update public.profiles set is_active = true
    where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  reset role;
  select is_active into v_active from public.profiles
    where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  if v_active is not true then
    raise exception 'ECHEC : super_admin n a pas pu réactiver le compte';
  end if;
end $$;

-- =============================================================================
-- C1. Un student peut lire les programmes mais pas en créer
-- =============================================================================
do $$
declare v_count int;
begin
  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.programs;
  if v_count < 1 then
    reset role;
    raise exception 'ECHEC : student devrait lire les programmes (lignes=%)', v_count;
  end if;
  begin
    insert into public.programs (name) values ('Tentative student');
    reset role;
    raise exception 'ECHEC : student a pu créer un programme';
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu
  end;
end $$;

-- =============================================================================
-- C2. Un student ne peut PAS créer de niveau
-- =============================================================================
do $$
begin
  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  begin
    insert into public.levels (program_id, name)
      values ('11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Tentative');
    reset role;
    raise exception 'ECHEC : student a pu créer un niveau';
  exception when insufficient_privilege or check_violation then
    reset role;
  end;
end $$;

-- =============================================================================
-- B1. Cohérence niveau ↔ programme (trigger SQL, défense en profondeur)
-- =============================================================================
do $$
begin
  begin
    insert into public.enrollments (student_id, program_id, level_id)
      values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
              '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
              '33333333-aaaa-aaaa-aaaa-aaaaaaaaaaaa'); -- niveau rattaché au programme : OK
    delete from public.enrollments
      where student_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

    insert into public.enrollments (student_id, program_id, level_id)
      values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
              '44444444-aaaa-aaaa-aaaa-aaaaaaaaaaaa', -- programme existant mais non rattaché au niveau
              '33333333-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    raise exception 'ECHEC : inscription niveau/programme incohérente acceptée';
  exception when check_violation or foreign_key_violation then
    -- refus attendu (trigger check_enrollment_level_program)
    null;
  end;
end $$;

-- =============================================================================
-- B2. Unicité (apprenant, niveau) — pas d'inscription en double
-- =============================================================================
do $$
begin
  insert into public.enrollments (student_id, program_id, level_id, status)
    values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
            '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
            '22222222-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'active');
  begin
    insert into public.enrollments (student_id, program_id, level_id, status)
      values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
              '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
              '22222222-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'pending');
    raise exception 'ECHEC : double inscription au même niveau acceptée';
  exception when unique_violation then
    null; -- refus attendu (contrainte unique)
  end;
end $$;

-- =============================================================================
-- B3. Isolation : un apprenant ne voit QUE ses propres inscriptions
-- =============================================================================
do $$
declare v_count int;
begin
  insert into public.enrollments (student_id, program_id, level_id, status)
    values ('cccccccc-cccc-cccc-cccc-cccccccccccc',
            '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
            '33333333-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'active')
  on conflict (student_id, level_id) do nothing;

  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.enrollments;
  reset role;
  if v_count <> 1 then
    raise exception 'ECHEC : student devrait voir 1 inscription (la sienne), en voit %', v_count;
  end if;

  perform pg_temp.set_user('55555555-5555-5555-5555-555555555555');
  set role authenticated;
  select count(*) into v_count from public.enrollments;
  reset role;
  if v_count < 2 then
    raise exception 'ECHEC : super_admin devrait voir toutes les inscriptions (lignes=%)', v_count;
  end if;
end $$;

-- =============================================================================
-- B4. Un student ne peut PAS créer d'inscription lui-même
-- =============================================================================
do $$
begin
  perform pg_temp.set_user('cccccccc-cccc-cccc-cccc-cccccccccccc');
  set role authenticated;
  begin
    insert into public.enrollments (student_id, program_id, level_id)
      values ('cccccccc-cccc-cccc-cccc-cccccccccccc',
              '11111111-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
              '22222222-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    reset role;
    raise exception 'ECHEC : student a pu se créer une inscription';
  exception when insufficient_privilege or check_violation then
    reset role;
  end;
end $$;

-- =============================================================================
-- G1. Lecture publique du contenu landing (anon) + écriture refusée (anon)
-- =============================================================================
do $$
declare v_count int; v_title text;
begin
  -- lecture anon attendue
  perform pg_temp.set_user(null);
  set role anon;
  select count(*) into v_count from public.landing_content;
  reset role;
  if v_count < 1 then
    raise exception 'ECHEC : anon ne lit pas le contenu landing (lignes=%)', v_count;
  end if;

  -- écriture anon refusée
  set role anon;
  begin
    insert into public.landing_content (key, value)
      values ('evil_key', '"hacked"'::jsonb);
    reset role;
    raise exception 'ECHEC : anon a pu écrire le contenu landing';
  exception when insufficient_privilege or check_violation then
    reset role;
  end;

  -- écriture student refusée (UPDATE sans policy → 0 ligne, valeur inchangée)
  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  update public.landing_content set value = '"hacked"'::jsonb where key = 'hero_title';
  reset role;
  select value #>> '{}' into v_title from public.landing_content where key = 'hero_title';
  if v_title = 'hacked' then
    raise exception 'ECHEC : student a pu modifier la landing';
  end if;
end $$;

-- =============================================================================
-- G2. super_admin peut modifier le contenu landing
-- =============================================================================
do $$
declare v_title text;
begin
  perform pg_temp.set_user('55555555-5555-5555-5555-555555555555');
  set role authenticated;
  update public.landing_content set value = '"Titre admin"'::jsonb
    where key = 'hero_title';
  reset role;
  select value #>> '{}' into v_title from public.landing_content where key = 'hero_title';
  if v_title <> 'Titre admin' then
    raise exception 'ECHEC : super_admin n a pas pu modifier la landing (valeur=%)', v_title;
  end if;
end $$;

-- =============================================================================
-- I1. Migration 0006 : action d'audit avec soulignement acceptée
-- =============================================================================
do $$
begin
  insert into public.audit_logs (actor_id, action)
    values ('55555555-5555-5555-5555-555555555555', 'user.teacher_created');
exception when check_violation then
  raise exception 'ECHEC : action avec soulignement refusée (contrainte 0006 absente ?)';
end $$;

-- =============================================================================
-- I2. Format invalide toujours refusé (pas de journal fantôme)
-- =============================================================================
do $$
begin
  insert into public.audit_logs (actor_id, action)
    values ('55555555-5555-5555-5555-555555555555', 'ACTION INVALIDE');
  raise exception 'ECHEC : action mal formatée acceptée';
exception when check_violation then
  null; -- refus attendu
end $$;

-- =============================================================================
-- I3. Le journal reste append-only : ni student ni super_admin ne peuvent
--     modifier / supprimer un événement (aucune policy UPDATE/DELETE →
--     0 ligne affectée, aucune erreur, la donnée reste intacte)
-- =============================================================================
do $$
declare v_event_id uuid; v_status text; v_status_after text; v_n int; v_after uuid;
begin
  select id, status into v_event_id, v_status from public.audit_logs limit 1;

  -- tentative de modification par super_admin
  perform pg_temp.set_user('55555555-5555-5555-5555-555555555555');
  set role authenticated;
  update public.audit_logs set status = 'failed' where id = v_event_id;
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 0 then
    raise exception 'ECHEC : super_admin a modifié un événement d audit (lignes=%)', v_n;
  end if;
  select status into v_status_after from public.audit_logs where id = v_event_id;
  if v_status_after is distinct from v_status then
    raise exception 'ECHEC : le statut d un événement d audit a changé';
  end if;

  -- tentative de suppression par super_admin
  perform pg_temp.set_user('55555555-5555-5555-5555-555555555555');
  set role authenticated;
  delete from public.audit_logs where id = v_event_id;
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 0 then
    raise exception 'ECHEC : super_admin a supprimé un événement d audit (lignes=%)', v_n;
  end if;
  select id into v_after from public.audit_logs where id = v_event_id;
  if v_after is null then
    raise exception 'ECHEC : un événement d audit a disparu (append-only violé)';
  end if;
end $$;

-- =============================================================================
-- Fin : toutes les assertions sont passées (sinon une exception ECHEC
-- interrompt le script avec code non nul).
-- =============================================================================
select 'TOUS LES TESTS MODULES ADMIN PASSENT' as resultat;
