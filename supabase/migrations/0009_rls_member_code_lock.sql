-- =============================================================================
-- 0009 — Verrou member_code côté apprenant (écart F1, Mission 7.3)
-- =============================================================================
-- Contexte : la Mission 7.3 a PROUVÉ (scénario SA-06, vraies sessions) qu'un
-- apprenant pouvait modifier son propre member_code en PATCH :
--   PATCH /rest/v1/profiles?id=eq.<soi>  {"member_code":"EC-2099-999999"}
--   → 204 accepté, code réellement modifié en base.
-- Or le mandat §6.2 (Parcours 2) impose « l'impossibilité de choisir
-- arbitrairement son identifiant » : seul le système génère les codes
-- (generate_member_code, service_role côté serveur).
--
-- Correctif (même motif que le fix D1 de 0008 — helper SECURITY DEFINER pour
-- éviter la récursion auto-référente d'une sous-requête sur profiles) :
--   * helper get_my_member_code() : lit le member_code ACTUEL du profil
--     courant hors RLS ;
--   * policy profiles_update_own : WITH CHECK exige que le member_code de la
--     ligne APRÈS mise à jour reste identique à celui d'avant
--     (IS NOT DISTINCT FROM gère le NULL autorisé pour les super_admin).
--
-- Effets de bord vérifiés par conception :
--   * service_role (bypass RLS) : inchangé — le serveur peut toujours générer
--     ou corriger des codes (création de profils, génération de codes) ;
--   * mises à jour légitimes du client (full_name, avatar_url, ...) : le
--     member_code de la ligne reste inchangé → WITH CHECK satisfait ;
--   * aucune donnée supprimée, aucune migration antérieure modifiée.
--
-- Note de traçabilité Mission 7.3 : migration SÉPARÉE créée avec accord
-- explicite de l'utilisateur ; appliquée sur staging uniquement.
-- =================================================================-----------

-- ---------------------------------------------------------------------------
-- 1. Helper SECURITY DEFINER : member_code actuel du profil courant.
-- ---------------------------------------------------------------------------
create or replace function public.get_my_member_code()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select member_code from public.profiles where id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- 2. Recréation de « profiles_update_own » : les gardes 0008 (propriétaire +
--    rôle figé) PLUS le verrou member_code inchangé.
-- ---------------------------------------------------------------------------
drop policy "profiles_update_own" on public.profiles;

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (
    id = (select auth.uid())
    and role = public.get_my_profile_role()
    and member_code is not distinct from public.get_my_member_code()
  );
