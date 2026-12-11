-- Migration 0007 — Publication des leçons/exercices + types de questions
-- -----------------------------------------------------------------------
-- MISSION 4, modules LESSONS (5), EXERCISES (7), MEDIA (6), SUBMISSIONS (8).
--
-- 1. `lessons.status`      : draft | published (défaut draft = publication
--                            délibérée, comme `courses` en 0002).
-- 2. `exercises.status`    : draft | published.
-- 3. `exercises.question_type` : liste fermée 4 types simples (décision D4).
-- 4. RLS resserrée : un apprenant ne voit que le contenu publié de bout en
--    bout (cours publié → leçon publiée → exercice publié → média publié),
--    le professeur reste propriétaire de son contenu, le super_admin voit tout.
-- 5. `submissions_insert_own` exige désormais la publication complète.
--
-- Règles métier associées :
--   - « Un apprenant ne consulte que les contenus auxquels il a accès »
--     (D1 : catalogue des cours publiés + parcours par inscription).
--   - « Un apprenant ne modifie jamais une correction » : aucune policy
--     UPDATE élève sur submissions (inchangé).
--   - « Un professeur ne corrige que les travaux autorisés » : inchangé
--     (`is_teacher_of` sur select/update des soumissions).
-- ---------------------------------------------------------------------------

-- 1. Publication des leçons ----------------------------------------------
alter table public.lessons
  add column if not exists status text not null default 'draft';

alter table public.lessons
  drop constraint if exists lessons_status_check;

alter table public.lessons
  add constraint lessons_status_check
  check (status in ('draft', 'published'));

comment on column public.lessons.status is
  'Publication : draft (invisible apprenants) | published. Défaut draft.';

create index if not exists lessons_status_idx on public.lessons (status);

-- 2. Publication + type de question des exercices -------------------------
alter table public.exercises
  add column if not exists status text not null default 'draft';

alter table public.exercises
  drop constraint if exists exercises_status_check;

alter table public.exercises
  add constraint exercises_status_check
  check (status in ('draft', 'published'));

alter table public.exercises
  add column if not exists question_type text not null default 'text';

alter table public.exercises
  drop constraint if exists exercises_question_type_check;

alter table public.exercises
  add constraint exercises_question_type_check
  check (question_type in ('text', 'choice', 'multiple', 'true_false'));

comment on column public.exercises.status is
  'Publication : draft | published. Défaut draft.';
comment on column public.exercises.question_type is
  'Type simple : text (réponse libre), choice (choix unique), '
  'multiple (choix multiples), true_false (vrai/faux). Décision D4.';

create index if not exists exercises_status_idx on public.exercises (status);

-- 3. RLS : lecture apprenant limitée au contenu publié de bout en bout ----

-- Leçons : publiées si le cours est publié ; sinon réservées au propriétaire
-- et au super_admin.
drop policy if exists "lessons_select" on public.lessons;
create policy "lessons_select"
  on public.lessons for select
  to authenticated
  using (
    exists (
      select 1 from public.courses c
      where c.id = lessons.course_id
        and (
          (c.status = 'published' and lessons.status = 'published')
          or c.teacher_id = (select auth.uid())
          or public.is_super_admin()
        )
    )
  );

-- Exercices : publiés si cours + leçon publiés ; sinon propriétaire / SA.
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
            and exercises.status = 'published')
          or c.teacher_id = (select auth.uid())
          or public.is_super_admin()
        )
    )
  );

-- Médias rattachés à une leçon : même exigence de publication.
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
          (c.status = 'published' and l.status = 'published')
          or c.teacher_id = (select auth.uid())
          or public.is_super_admin()
        )
    )
    or exists (
      select 1 from public.courses c
      where c.id = media_objects.course_id
        and (
          c.status = 'published'
          or c.teacher_id = (select auth.uid())
          or public.is_super_admin()
        )
    )
    or public.is_super_admin()
  );

-- Soumission : uniquement sur un exercice entièrement publié
-- (cours + leçon + exercice) — un brouillon n'accepte pas de réponse.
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
    )
    -- Jamais de correction auto-injectée par l'apprenant : la soumission est
    -- créée NON corrigée (score/feedback/corrected_* nuls). Seul le professeur
    -- du cours ou le super_admin peut écrire ces colonnes (policy UPDATE).
    and submissions.score is null
    and submissions.feedback is null
    and submissions.corrected_at is null
    and submissions.corrected_by is null
  );

-- Pas de policy UPDATE élève sur submissions : « un apprenant ne modifie
-- jamais une correction » ET « soumission unique définitive » (D2) —
-- la réponse est figée dès l'envoi, seule la correction (prof/SA) évolue.
