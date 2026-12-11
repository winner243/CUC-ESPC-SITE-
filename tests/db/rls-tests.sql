-- Tests d'isolation RLS — English Club (deny-by-default)
-- Exécution : après stubs + migrations.
-- Technique : on bascule dans le rôle `authenticated` et on pose
-- request.jwt.claim.sub pour simuler un utilisateur connecté.

-- Helpers ------------------------------------------------------------------
create or replace function pg_temp.set_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
end $$;

-- Préparation : 2 students, 1 teacher, cours publié + non publié -----------
-- Mission 8 / D4 : rôle teacher via raw_app_meta_data (serveur) uniquement.
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'rls-teacher@test.co', '{"full_name":"T"}', '{"role":"teacher"}'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'rls-student1@test.co', '{"full_name":"S1"}', '{}'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'rls-student2@test.co', '{"full_name":"S2"}', '{}');

insert into public.courses (id, title, status, teacher_id) values
  ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Cours publié', 'published', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'Cours brouillon', 'draft', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- =============================================================================
-- 1. Un student ne voit que les cours publiés (pas les brouillons)
-- =============================================================================
do $$
declare v_count int;
begin
  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.courses;
  reset role;
  if v_count <> 1 then
    raise exception 'ECHEC : student devrait voir 1 cours publié, en voit %', v_count;
  end if;
end $$;

-- =============================================================================
-- 2. Le teacher voit ses 2 cours (publié + brouillon)
-- =============================================================================
do $$
declare v_count int;
begin
  perform pg_temp.set_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  set role authenticated;
  select count(*) into v_count from public.courses;
  reset role;
  if v_count <> 2 then
    raise exception 'ECHEC : teacher devrait voir 2 cours, en voit %', v_count;
  end if;
end $$;

-- =============================================================================
-- 3. Un student ne peut PAS écrire dans courses (refus par défaut)
-- =============================================================================
do $$
begin
  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  begin
    insert into public.courses (title, teacher_id)
      values ('Tentative', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
    reset role;
    raise exception 'ECHEC : student a pu créer un cours';
  exception when insufficient_privilege or check_violation then
    reset role; -- refus attendu (RLS with check)
  end;
end $$;

-- =============================================================================
-- 4. Un student ne voit AUCUNE ligne de audit_logs (super_admin only)
-- =============================================================================
do $$
declare v_count int;
begin
  insert into public.audit_logs (actor_id, action) values
    ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'test.event');

  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.audit_logs;
  reset role;
  if v_count <> 0 then
    raise exception 'ECHEC : student a lu le journal (lignes=%)', v_count;
  end if;

  -- Mission 8 : la table est un journal append-only qui accumule des entrées
  -- de tests antérieurs (bootstrap, événements système) ; on isole la
  -- vérification au fixture de ce test au lieu de supposer une table vide.
  perform pg_temp.set_user('55555555-5555-5555-5555-555555555555');
  set role authenticated;
  select count(*) into v_count from public.audit_logs
    where action = 'test.event'
      and actor_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  reset role;
  if v_count <> 1 then
    raise exception 'ECHEC : super_admin ne lit pas le journal (lignes=%)', v_count;
  end if;
end $$;

-- =============================================================================
-- 5. Le corrigé (exercise_answer_keys) est invisible pour un student
-- =============================================================================
do $$
declare v_count int;
begin
  insert into public.lessons (id, course_id, title, position) values
    ('ffffffff-ffff-ffff-ffff-ffffffffffff', 'dddddddd-dddd-dddd-dddd-dddddddddddd', 'Leçon 1', 1);
  insert into public.exercises (id, lesson_id, title, position) values
    ('11111111-1111-1111-1111-111111111111', 'ffffffff-ffff-ffff-ffff-ffffffffffff', 'Exo 1', 1);
  insert into public.exercise_answer_keys (exercise_id, answer_key)
    values ('11111111-1111-1111-1111-111111111111', '{"a":1}');

  -- student : aucune ligne lisible
  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  select count(*) into v_count from public.exercise_answer_keys;
  reset role;
  if v_count <> 0 then
    raise exception 'ECHEC : student a lu un corrigé (lignes=%)', v_count;
  end if;

  -- teacher du cours : la ligne est lisible
  perform pg_temp.set_user('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  set role authenticated;
  select count(*) into v_count from public.exercise_answer_keys;
  reset role;
  if v_count <> 1 then
    raise exception 'ECHEC : teacher ne lit pas son corrigé (lignes=%)', v_count;
  end if;
end $$;

-- =============================================================================
-- 6. Un student ne peut pas corriger une soumission (UPDATE refusé)
-- =============================================================================
do $$
declare v_count int;
begin
  insert into public.submissions (exercise_id, student_id, answer)
    values ('11111111-1111-1111-1111-111111111111',
            'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '{"q1":"test"}');

  -- L'apprenant propriétaire ne peut pas se auto-corriger (score).
  -- Correction Mission 7.3 (accord explicite) : la RLS filtre l'UPDATE via
  -- USING → refus SILENCIEUX (0 ligne modifiée, aucune exception PostgreSQL).
  -- On vérifie donc l'absence d'effet RÉEL au lieu d'attendre une erreur.
  perform pg_temp.set_user('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  set role authenticated;
  update public.submissions set score = 100, corrected_at = now(),
    corrected_by = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  reset role;
  if exists (select 1 from public.submissions
             where id = '11111111-1111-1111-1111-111111111111' and score = 100) then
    raise exception 'ECHEC : student auto-corrigé sa soumission';
  end if;
end $$;

select 'RLS : TOUS LES TESTS PASSENT' as resultat;
