-- =============================================================================
-- 0012 — D4 : synchronisation du rôle professeur depuis app_metadata
-- =============================================================================
-- Contexte (prouvé sur staging) : GoTrue (createUser admin) insère d'abord la
-- ligne auth.users (déclencheur handle_new_user), PUIS écrit
-- `raw_app_meta_data` dans un UPDATE. Au moment de l'INSERT, app_metadata ne
-- contient donc que provider/providers : le rôle teacher n'est jamais visible
-- par handle_new_user. Conséquence observée : un professeur créé par le
-- serveur avec app_metadata.role='teacher' obtenait un profil student.
--
-- Correctif complémentaire (non destructif, additif) : à chaque modification
-- de `raw_app_meta_data`, on synchronise le profil SI (et seulement si) le
-- rôle serveur devient 'teacher'. `raw_app_meta_data` n'est modifiable que par
-- service_role / GoTrue admin (jamais par le client via PUT /auth/v1/user),
-- ce qui préserve la propriété D4 : aucune métadonnée client ne donne de rôle.
--
-- Sécurité : super_admin reste refusé. Les rôles existants (dont super_admin)
-- ne sont jamais rétrogradés. Aucune migration 0001–0010 modifiée.
-- =============================================================================

create or replace function public.sync_profile_role_from_app_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_current text;
  v_code text;
begin
  -- Uniquement sur changement effectif de la métadonnée serveur.
  if new.raw_app_meta_data is not distinct from old.raw_app_meta_data then
    return new;
  end if;

  v_role := new.raw_app_meta_data ->> 'role';
  if v_role is null or v_role = '' then
    return new;
  end if;

  if v_role = 'super_admin' then
    raise exception 'Attribution de super_admin interdite via app_metadata'
      using errcode = '42501';
  end if;

  if v_role <> 'teacher' then
    return new;
  end if;

  select role into v_current from public.profiles where id = new.id;
  if v_current is null or v_current <> 'student' then
    return new;
  end if;

  v_code := public.generate_member_code('teacher');

  update public.profiles
     set role = 'teacher',
         member_code = v_code
   where id = new.id
     and role = 'student';

  return new;
end;
$$;

drop trigger if exists on_auth_user_app_metadata_role on auth.users;
create trigger on_auth_user_app_metadata_role
  after update of raw_app_meta_data on auth.users
  for each row
  execute function public.sync_profile_role_from_app_metadata();

comment on function public.sync_profile_role_from_app_metadata() is
  'Mission 8 / D4 : promotion teacher depuis app_metadata (serveur) après insertion GoTrue.';
