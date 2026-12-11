-- Tests rôles + identifiants automatiques (EC-/ECT-) — English Club
-- Exécution : après supabase-auth-stubs.sql + toutes les migrations.
-- Chaque bloc lève une exception en cas d'échec (ON_ERROR_STOP=1 → CI rouge).

-- =============================================================================
-- 1. Contrainte CHECK des rôles
-- =============================================================================
do $$
begin
  begin
    insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'bad-role@test.co');
    -- Le trigger crée un profil 'student' : on tente une élévation illégale.
    update public.profiles set role = 'hacker' where id = '11111111-1111-1111-1111-111111111111';
    raise exception 'ECHEC : rôle illégale acceptée';
  exception when check_violation then
    null; -- attendu
  end;
end $$;

-- =============================================================================
-- 2. L'inscription (trigger) impose student + génère un code EC-
-- =============================================================================
do $$
declare
  v_role text;
  v_code text;
begin
  insert into auth.users (id, email, raw_user_meta_data)
    values ('22222222-2222-2222-2222-222222222222', 'student@test.co', '{"full_name":"Test Student"}');
  select role, member_code into v_role, v_code from public.profiles where id = '22222222-2222-2222-2222-222222222222';

  if v_role <> 'student' then
    raise exception 'ECHEC : rôle attendu student, obtenu %', v_role;
  end if;
  if v_code is null or v_code !~ '^EC-[0-9]{4}-[0-9]{6}$' then
    raise exception 'ECHEC : code apprenant invalide (%)', v_code;
  end if;
end $$;

-- =============================================================================
-- 3. Un teacher créé via app_metadata role=teacher reçoit ECT- (J-3)
--    (app_metadata = métadonnée serveur, écrite par service_role — Mission 8)
-- =============================================================================
do $$
declare
  v_role text;
  v_code text;
begin
  insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
    values ('33333333-3333-3333-3333-333333333333', 'teacher@test.co', '{"full_name":"Test Teacher"}', '{"role":"teacher"}');
  select role, member_code into v_role, v_code from public.profiles where id = '33333333-3333-3333-3333-333333333333';

  if v_role <> 'teacher' then
    raise exception 'ECHEC : rôle attendu teacher, obtenu %', v_role;
  end if;
  if v_code is null or v_code !~ '^ECT-[0-9]{4}-[0-9]{6}$' then
    raise exception 'ECHEC : code professeur invalide (%)', v_code;
  end if;
end $$;

-- =============================================================================
-- 3bis. D4 (Mission 8) : role=teacher dans raw_user_meta_data (contrôlée par
--       le client) est IGNORÉ — le compte reste student, sans privilège.
-- =============================================================================
do $$
declare
  v_role text;
  v_code text;
begin
  insert into auth.users (id, email, raw_user_meta_data)
    values ('33333334-3333-4333-8333-333333333333', 'evil-teacher@test.co',
            '{"full_name":"Evil","role":"teacher"}');
  select role, member_code into v_role, v_code from public.profiles
    where id = '33333334-3333-4333-8333-333333333333';

  if v_role <> 'student' then
    raise exception 'ECHEC D4 : metadata client a imposé le rôle %', v_role;
  end if;
  if v_code !~ '^EC-[0-9]{4}-[0-9]{6}$' then
    raise exception 'ECHEC D4 : code inattendu (%)', v_code;
  end if;
end $$;

-- =============================================================================
-- 4. Anti-élévation : un client ne peut PAS se déclarer super_admin (J-4)
-- =============================================================================
do $$
begin
  begin
    insert into auth.users (id, email, raw_user_meta_data)
      values ('44444444-4444-4444-4444-444444444444', 'evil@test.co', '{"role":"super_admin"}');
    raise exception 'ECHEC : inscription super_admin acceptée';
  exception when others then
    if sqlerrm like 'ECHEC%' then
      raise; -- notre propre échec
    end if;
    -- erreur attendue du trigger (42501)
  end;
  if exists (select 1 from public.profiles where id = '44444444-4444-4444-4444-444444444444') then
    raise exception 'ECHEC : profil super_admin créé via inscription';
  end if;
end $$;

-- =============================================================================
-- 5. Unicité des codes + séquence sans doublon (concurrence simulée)
-- =============================================================================
do $$
declare
  v_count int;
begin
  select count(*) into v_count from (
    select member_code from public.profiles
    where member_code is not null
    group by member_code having count(*) > 1
  ) dup;
  if v_count > 0 then
    raise exception 'ECHEC : % codes dupliqués', v_count;
  end if;

  -- 50 générations consécutives : tous uniques.
  with generated as (
    select public.generate_member_code('student') as code
    from generate_series(1, 50)
  )
  select count(*) into v_count from (
    select code from generated group by code having count(*) > 1
  ) dup;
  if v_count > 0 then
    raise exception 'ECHEC : doublon parmi 50 générations';
  end if;
end $$;

-- =============================================================================
-- 6. Le super_admin ne reçoit AUCUN identifiant (J-3) + contrainte SQL
-- =============================================================================
do $$
begin
  -- Un profil super_admin SANS member_code doit passer la contrainte…
  insert into auth.users (id, email, raw_user_meta_data)
    values ('55555555-5555-5555-5555-555555555555', 'sa@test.co', '{"role":"student"}');
  update public.profiles set role = 'super_admin', member_code = null
    where id = '55555555-5555-5555-5555-555555555555';

  -- …mais un student SANS member_code doit être refusé.
  begin
    insert into public.profiles (id, role, member_code)
      values ('66666666-6666-6666-6666-666666666666', 'student', null);
    raise exception 'ECHEC : student sans identifiant accepté';
  exception when check_violation then
    null; -- attendu
  end;
end $$;

-- =============================================================================
-- 7. Bootstrap : la fonction generate_member_code refuse super_admin
-- =============================================================================
do $$
begin
  begin
    perform public.generate_member_code('super_admin');
    raise exception 'ECHEC : code généré pour super_admin';
  exception when check_violation then
    null; -- attendu
  end;
end $$;

select 'ROLES & MEMBER CODES : TOUS LES TESTS PASSENT' as resultat;
