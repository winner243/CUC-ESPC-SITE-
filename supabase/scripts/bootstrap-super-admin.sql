-- =============================================================================
-- BOOTSTRAP SUPER ADMIN — exécution UNIQUE (décision J-4)
-- =============================================================================
-- Usage (SQL Editor Supabase, une seule fois) :
--   1. Inscris d'abord le compte via l'application (ou auth.users existe déjà) ;
--   2. Remplace ci-dessous la valeur de :target_email ;
--   3. Exécute CE script une seule fois ;
--   4. Vérifie la sortie attendue : "BOOTSTRAP OK".
--
-- Garde-fous :
--   * ne crée JAMAIS un utilisateur (aucune élévation depuis l'inscription) ;
--   * refuse si le compte n'existe pas dans auth.users ;
--   * n'attribue super_admin QUE si aucun super_admin n'existe déjà
--     (script idempotent one-shot : un second passage est refusé) ;
--   * n'attribue AUCUN member_code au super_admin (J-3) ;
--   * transactionnel : tout ou rien.
-- =============================================================================

do $$
declare
  -- >>> MODIFIER CETTE VALEUR AVANT EXÉCUTION <<<
  target_email constant text := 'admin@example.com';

  v_user_id     uuid;
  v_existing_sa int;
  v_current_role text;
begin
  -- 1. Le compte doit déjà exister (aucune création d'utilisateur ici).
  select id into v_user_id from auth.users where email = lower(target_email);
  if v_user_id is null then
    raise exception 'BOOTSTRAP REFUSÉ : aucun compte auth.users avec cet email (%). Inscris-le d''abord via l''application.', target_email;
  end if;

  -- 2. Un seul super_admin : refus si déjà présent.
  select count(*) into v_existing_sa from public.profiles where role = 'super_admin';
  if v_existing_sa > 0 then
    -- Idempotence : si CEST utilisateur est déjà le super_admin, on l'annonce.
    select role into v_current_role from public.profiles where id = v_user_id;
    if v_current_role = 'super_admin' then
      raise notice 'BOOTSTRAP DÉJÀ FAIT : cet utilisateur est déjà le super_admin.';
    else
      raise exception 'BOOTSTRAP REFUSÉ : un super_admin existe déjà (%). L''élévation multiple est interdite.', v_existing_sa;
    end if;
    return;
  end if;

  -- 3. Élévation contrôlée : role = super_admin, member_code = NULL (J-3).
  update public.profiles
    set role = 'super_admin',
        member_code = null
    where id = v_user_id;

  if not found then
    raise exception 'BOOTSTRAP REFUSÉ : profil introuvable pour % (le trigger d''inscription doit avoir tourné).', target_email;
  end if;

  -- 4. Journalise l'opération (append-only).
  insert into public.audit_logs (actor_id, action, resource_type, resource_id, status, metadata)
  values (v_user_id, 'system.bootstrap_super_admin', 'profile', v_user_id::text, 'success',
          jsonb_build_object('email_hash', md5(target_email)));

  raise notice 'BOOTSTRAP OK : % est désormais super_admin (sans identifiant membre).', target_email;
end;
$$;
