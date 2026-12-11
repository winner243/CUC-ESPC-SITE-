-- =============================================================================
-- 0008 — Correctifs RLS/Auth après validation fonctionnelle (Mission 7.3)
-- =============================================================================
-- Contexte : la Mission 7.3 a exécuté les suites de tests SQL réelles sur le
-- staging (première exécution de leur historique) et confirmé deux défauts :
--
--   D1 (objet issu de 0003) — « infinite recursion detected in policy for
--      relation profiles » (SQLSTATE 42P17) : le WITH CHECK de la policy
--      « profiles_update_own » contenait une sous-requête
--      `SELECT ... FROM public.profiles` à l'intérieur de la policy DE
--      profiles → TOUTE mise à jour de profil par un rôle authentifié
--      échouait (module A admin « activation », mise à jour de profil).
--      Correctif : helper SECURITY DEFINER (lit le rôle courant sans subir
--      la RLS, même pattern que is_super_admin/is_teacher_of) + policy
--      recréée à sémantique strictement identique (ligne propre + rôle figé).
--
--   D2 (objet issu de 0001) — dans handle_new_user, le contrôle
--      `if v_role = 'super_admin'` était du CODE MORT (v_role ne valait que
--      « student » ou « teacher ») : l'inscription avec metadata
--      role=super_admin créait un profil au lieu d'être rejetée (42501).
--      Aucune élévation réelle (rôle final = student), mais le rejet
--      documenté (J-4 / R2) n'était pas appliqué.
--      Correctif : test direct sur raw_user_meta_data + raise 42501 effectif.
--
-- Note de traçabilité Mission 7.3 : migration SÉPARÉE créée avec accord
-- explicite de l'utilisateur ; aucune migration antérieure (0001–0007) n'est
-- modifiée ; non destructive (aucune donnée supprimée).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- D1a. Helper SECURITY DEFINER : rôle du profil courant, sans boucle RLS.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_profile_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- D1b. Recréation de « profiles_update_own » à sémantique identique
--      (USING : propre ligne ; WITH CHECK : rôle inchangé), sans
--      sous-requête auto-référente sur la table elle-même.
-- ---------------------------------------------------------------------------
drop policy "profiles_update_own" on public.profiles;

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and role = public.get_my_profile_role());

-- ---------------------------------------------------------------------------
-- D2. handle_new_user : rejet effectif d'une tentative de création de
--     super_admin via les metadata d'inscription (J-4 / R2).
--     (CREATE OR REPLACE : trigger existant, ACL conservés.)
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
  -- Anti-élévation (J-4) : ni le client ni l'API Auth ne peuvent créer de
  -- super_admin par inscription. Contrôle direct sur la METADATA transmise
  -- (le contrôle sur v_role était inatteignable : v_role ne valait que
  -- student/teacher → code mort, défaut D2 de la Mission 7.3).
  if new.raw_user_meta_data ->> 'role' = 'super_admin' then
    raise exception 'Création de super_admin interdite via inscription'
      using errcode = '42501';
  end if;

  -- Un super_admin peut créer un professeur en passant par service_role :
  -- le role est alors transmis via raw_user_meta_data (écriture serveur only).
  if new.raw_user_meta_data ->> 'role' = 'teacher' then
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
