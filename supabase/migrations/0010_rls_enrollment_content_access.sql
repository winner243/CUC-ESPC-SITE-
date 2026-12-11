-- Migration 0010 — F2 : contenu pédagogique conditionné par l'inscription
-- ---------------------------------------------------------------------------
-- MISSION 7.4, correction F2 (accord explicite de l'utilisateur).
--
-- Cause racine (reproduite 4× : SA-10, A-22, E-15, E-16 + exercices, médias,
-- insertion de soumission, apprenant inscrit ailleurs) : les policies de la
-- migration 0007 n'exigeaient que la PUBLICATION — tout apprenant
-- authentifié lisait le contenu publié d'un cours auquel il n'était pas
-- inscrit, et pouvait même y soumettre une réponse.
--
-- Règle métier (mandat 7.4 §5/§6.2) :
--   « La publication d'un cours ne doit jamais donner automatiquement accès
--     à son contenu pédagogique complet. L'accès aux ressources
--     pédagogiques doit être conditionné par une inscription valide. »
--
-- Sémantique validée (arbitrages soumis et approuvés) :
--   - Lien inscription ↔ cours via PROGRAMME + NIVEAU (modèle 0004 : la
--     table enrollments n'a pas de course_id). Un cours sans programme ou
--     sans niveau est inaccessible aux apprenants (échec fermé).
--   - Statuts ouvrant l'accès : 'active' et 'completed'. 'pending' (en
--     attente de validation) et 'cancelled' (révoqué) = refus.
--   - Le catalogue des cours publiés reste visible (D1) :
--     courses_select_published inchangé.
--   - Le professeur non propriétaire et le super_admin gardent la lecture du
--     contenu publié (comportement documenté par P2 — SQL — et E-22).
--   - Soumissions : CRÉATION réservée aux inscrits ; lecture de ses propres
--     soumissions inchangée (donnée personnelle de l'apprenant).
--
-- Aucune colonne ajoutée, aucun statut créé, RLS jamais désactivée.
-- Idempotent : create or replace + drop policy if exists (rejouable).
-- Ne modifie aucune migration 0001-0009.
-- ---------------------------------------------------------------------------

-- 1. Helper : « l'apprenant connecté détient une inscription valide pour ce
--    programme + niveau ». SECURITY DEFINER (même motif que is_super_admin /
--    is_teacher_of) : la règle est évaluée indépendamment de la RLS de la
--    table enrollments, sans cycle de policies. Échec fermé : programme ou
--    niveau nul → jamais d'accès.
create or replace function public.has_valid_enrollment(
  p_program_id uuid,
  p_level_id   uuid
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_program_id is not null
     and p_level_id   is not null
     and exists (
       select 1
       from public.enrollments e
       where e.student_id = (select auth.uid())
         and e.program_id = p_program_id
         and e.level_id   = p_level_id
         and e.status in ('active', 'completed')
     );
$$;

comment on function public.has_valid_enrollment(uuid, uuid) is
  'F2 : true si l''utilisateur connecté a une inscription active/completed au
   programme+niveau du cours. Échec fermé (nuls = false).';

-- 2. Leçons : la branche « publié » exige désormais une inscription valide
--    pour un apprenant (role = student). Propriétaire / super_admin /
--    professeur non propriétaire inchangés.
drop policy if exists "lessons_select" on public.lessons;
create policy "lessons_select"
  on public.lessons for select
  to authenticated
  using (
    exists (
      select 1 from public.courses c
      where c.id = lessons.course_id
        and (
          (c.status = 'published' and lessons.status = 'published'
           and (
             coalesce(
               (select p.role from public.profiles p
                 where p.id = (select auth.uid())),
               'student'
             ) <> 'student'
             or public.has_valid_enrollment(c.program_id, c.level_id)
           ))
          or c.teacher_id = (select auth.uid())
          or public.is_super_admin()
        )
    )
  );

-- 3. Exercices : même condition sur la branche « publication complète ».
drop policy if exists "exercises_select" on public.exercises;
create policy "exercises_select"
  on public.exercises for select
  to authenticated
  using (
    exists (
      select 1 from public.lessons l
      join public.courses c on c.id = l.course_id
      where l.id = exercises.lesson_id
        and (
          (c.status = 'published'
            and l.status = 'published'
            and exercises.status = 'published'
            and (
              coalesce(
                (select p.role from public.profiles p
                  where p.id = (select auth.uid())),
                'student'
              ) <> 'student'
              or public.has_valid_enrollment(c.program_id, c.level_id)
            ))
          or c.teacher_id = (select auth.uid())
          or public.is_super_admin()
        )
    )
  );

-- 4. Médias : les DEUX branches rattachées (leçon et cours) exigent
--    l'inscription pour un apprenant.
drop policy if exists "media_select" on public.media_objects;
create policy "media_select"
  on public.media_objects for select
  to authenticated
  using (
    exists (
      select 1 from public.lessons l
      join public.courses c on c.id = l.course_id
      where l.id = media_objects.lesson_id
        and (
          (c.status = 'published' and l.status = 'published'
           and (
             coalesce(
               (select p.role from public.profiles p
                 where p.id = (select auth.uid())),
               'student'
             ) <> 'student'
             or public.has_valid_enrollment(c.program_id, c.level_id)
           ))
          or c.teacher_id = (select auth.uid())
          or public.is_super_admin()
        )
    )
    or exists (
      select 1 from public.courses c
      where c.id = media_objects.course_id
        and (
          (c.status = 'published'
           and (
             coalesce(
               (select p.role from public.profiles p
                 where p.id = (select auth.uid())),
               'student'
             ) <> 'student'
             or public.has_valid_enrollment(c.program_id, c.level_id)
           ))
          or c.teacher_id = (select auth.uid())
          or public.is_super_admin()
        )
    )
    or public.is_super_admin()
  );

-- 5. Soumission : la création exige en plus une inscription valide dans le
--    cours de l'exercice (la policy est déjà réservée au role student —
--    le rôle est donc ici directement « apprenant inscrit »).
drop policy if exists "submissions_insert_own" on public.submissions;
create policy "submissions_insert_own"
  on public.submissions for insert
  to authenticated
  with check (
    student_id = (select auth.uid())
    and (select role from public.profiles where id = (select auth.uid())) = 'student'
    and exists (
      select 1 from public.exercises e
      join public.lessons l on l.id = e.lesson_id
      join public.courses c on c.id = l.course_id
      where e.id = submissions.exercise_id
        and c.status = 'published'
        and l.status = 'published'
        and e.status = 'published'
        and public.has_valid_enrollment(c.program_id, c.level_id)
    )
    -- Jamais de correction auto-injectée par l'apprenant : la soumission est
    -- créée NON corrigée (score/feedback/corrected_* nuls). Seul le professeur
    -- du cours ou le super_admin peut écrire ces colonnes (policy UPDATE).
    and submissions.score is null
    and submissions.feedback is null
    and submissions.corrected_at is null
    and submissions.corrected_by is null
  );
