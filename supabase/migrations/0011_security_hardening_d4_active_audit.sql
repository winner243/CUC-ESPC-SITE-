-- =============================================================================
-- 0011 — Durcissement sécurité (Mission 8)
-- =============================================================================
-- Accord explicite de l'utilisateur obtenu avant application (Mission 8).
-- Aucune migration antérieure (0001–0010) n'est modifiée. Non destructif.
--
-- Corrige trois défauts prouvés sur staging avec de vraies sessions :
--
--   D4 (CRITIQUE) — Élévation de privilèges :
--     handle_new_user() lisait `raw_user_meta_data->>'role'`. Or
--     raw_user_meta_data est écrit par GoTrue à partir du champ `data` fourni
--     par le CLIENT (signup public ET updateUser). Un compte créé avec
--     data.role='teacher' obtenait donc le rôle professeur (code ECT-) et
--     pouvait créer des cours (HTTP 201) sans aucune autorisation admin.
--     Correctif : la seule source d'autorité pour le rôle est désormais
--     `raw_app_meta_data` (métadonnée serveur, non modifiable par le client,
--     écrite uniquement via service_role). `raw_user_meta_data.role` n'est
--     JAMAIS lu. super_admin reste refusé dans les deux sources.
--
--   E-24 (HIGH) — Auto-réactivation d'un compte désactivé :
--     profiles_update_own (0009) gelait role et member_code mais pas
--     is_active : un utilisateur désactivé, dont le JWT restait valide,
--     pouvait faire `PATCH /rest/v1/profiles {is_active:true}` (204, prouvé).
--     Correctif : is_active est gelé dans le WITH CHECK (helper dédié).
--     (Le bannissement GoTrue + le correctif de boucle UX sont côté code.)
--
--   AUDIT (MEDIUM) — Faux journaux côté client :
--     audit_logs_insert_own permettait à tout authentifié d'insérer des
--     lignes (action arbitraire, actor_id = soi). Correctif : l'insertion
--     d'audit est désormais réservée au serveur (service_role, bypass RLS) ;
--     la policy client est supprimée. recordAuditLog utilise le client
--     service_role (code).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. D4 — Source d'autorité du rôle : app_metadata (serveur) uniquement.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := 'student';
  v_code text;
begin
  -- Rejet explicite : aucun super_admin ne se crée par inscription, quelle
  -- que soit la métadonnée utilisée (J-4 / R2).
  if new.raw_app_meta_data ->> 'role' = 'super_admin'
     or new.raw_user_meta_data ->> 'role' = 'super_admin' then
    raise exception 'Création de super_admin interdite via inscription'
      using errcode = '42501';
  end if;

  -- Seule source d'autorité : raw_app_meta_data, écrite par service_role
  -- (création de professeur par le Super Admin). raw_user_meta_data étant
  -- contrôlée par le client, sa clé `role` est volontairement IGNORÉE.
  if new.raw_app_meta_data ->> 'role' = 'teacher' then
    v_role := 'teacher';
  end if;

  v_code := public.generate_member_code(v_role);

  insert into public.profiles (id, full_name, role, member_code)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    v_role,
    v_code
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. E-24 — Gel de is_active sur la mise à jour de son propre profil.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select is_active from public.profiles where id = (select auth.uid());
$$;

comment on function public.get_my_is_active() is
  'Mission 8 : état d''activation du profil courant, lu hors RLS (gel de is_active).';

drop policy "profiles_update_own" on public.profiles;

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and role = public.get_my_profile_role()
    and member_code is not distinct from public.get_my_member_code()
    and is_active = public.get_my_is_active()
  );

-- ---------------------------------------------------------------------------
-- 3. AUDIT — Écriture serveur uniquement (service_role), plus de forge client.
-- ---------------------------------------------------------------------------
drop policy if exists "audit_logs_insert_own" on public.audit_logs;

comment on table public.audit_logs is
  'Journal d''activité append-only. Écriture : service_role uniquement (Mission 8).';
