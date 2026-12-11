-- Migration 0003 — RLS & Storage (deny-by-default)
-- ---------------------------------------------------------------------------
-- Principes (RESSOURCES NIVEAU 0 + décisions J-2) :
--   * RLS activée sur TOUTE la table métier ;
--   * aucune policy = refus par défaut ;
--   * le rôle est lu en base (profiles.role), jamais côté client ;
--   * écriture Storage : serveur (service_role) uniquement.
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.audit_logs enable row level security;
alter table public.courses enable row level security;
alter table public.lessons enable row level security;
alter table public.media_objects enable row level security;
alter table public.exercises enable row level security;
alter table public.submissions enable row level security;

-- ---------------------------------------------------------------------------
-- PROFILES
-- ---------------------------------------------------------------------------
-- Lecture : chacun le sien + les professeurs visibles (choix du cours).
-- Le super_admin lit tous les profils (gestion du club).
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()));

create policy "profiles_select_teachers"
  on public.profiles for select
  to authenticated
  using (role = 'teacher');

create policy "profiles_select_super_admin"
  on public.profiles for select
  to authenticated
  using (public.is_super_admin());

-- Écriture profil : uniquement son propre nom/avatar (jamais le rôle).
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and role = (select role from public.profiles where id = (select auth.uid())));

-- Aucune policy INSERT/DELETE client : création via trigger / service_role.
-- Le super_admin gère les comptes via service_role (server actions dédiées).

-- ---------------------------------------------------------------------------
-- SETTINGS (paramètres globaux du club)
-- ---------------------------------------------------------------------------
create policy "settings_select_authenticated"
  on public.settings for select
  to authenticated
  using (true);

create policy "settings_update_super_admin"
  on public.settings for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- Insert/delete : super_admin uniquement.
create policy "settings_insert_super_admin"
  on public.settings for insert
  to authenticated
  with check (public.is_super_admin());

create policy "settings_delete_super_admin"
  on public.settings for delete
  to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- AUDIT LOGS (append-only : pas de policy UPDATE/DELETE)
-- ---------------------------------------------------------------------------
create policy "audit_logs_insert_own"
  on public.audit_logs for insert
  to authenticated
  with check (actor_id = (select auth.uid()));

create policy "audit_logs_select_super_admin"
  on public.audit_logs for select
  to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- COURSES
-- ---------------------------------------------------------------------------
-- Lecture : cours publiés pour tous les authentifiés ;
-- ses propres cours pour le professeur ; tout pour le super_admin.
create policy "courses_select_published"
  on public.courses for select
  to authenticated
  using (status = 'published');

create policy "courses_select_own"
  on public.courses for select
  to authenticated
  using (teacher_id = (select auth.uid()));

create policy "courses_select_super_admin"
  on public.courses for select
  to authenticated
  using (public.is_super_admin());

-- Écriture : professeur (les siens) ou super_admin.
create policy "courses_insert_teacher"
  on public.courses for insert
  to authenticated
  with check (
    teacher_id = (select auth.uid())
    and (select role from public.profiles where id = (select auth.uid())) = 'teacher'
  );

create policy "courses_update_owner"
  on public.courses for update
  to authenticated
  using (teacher_id = (select auth.uid()) or public.is_super_admin())
  with check (teacher_id = (select auth.uid()) or public.is_super_admin());

create policy "courses_delete_owner"
  on public.courses for delete
  to authenticated
  using (teacher_id = (select auth.uid()) or public.is_super_admin());

-- ---------------------------------------------------------------------------
-- LESSONS (héritent du droit sur le cours parent)
-- ---------------------------------------------------------------------------
create policy "lessons_select"
  on public.lessons for select
  to authenticated
  using (
    exists (
      select 1 from public.courses c
      where c.id = course_id
        and (c.status = 'published' or c.teacher_id = (select auth.uid()) or public.is_super_admin())
    )
  );

create policy "lessons_insert"
  on public.lessons for insert
  to authenticated
  with check (public.is_teacher_of(course_id) or public.is_super_admin());

create policy "lessons_update"
  on public.lessons for update
  to authenticated
  using (public.is_teacher_of(course_id) or public.is_super_admin())
  with check (public.is_teacher_of(course_id) or public.is_super_admin());

create policy "lessons_delete"
  on public.lessons for delete
  to authenticated
  using (public.is_teacher_of(course_id) or public.is_super_admin());

-- ---------------------------------------------------------------------------
-- MEDIA OBJECTS (métadonnées ; écriture objet = serveur uniquement)
-- ---------------------------------------------------------------------------
create policy "media_select"
  on public.media_objects for select
  to authenticated
  using (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id
        and exists (
          select 1 from public.courses c
          where c.id = l.course_id
            and (c.status = 'published' or c.teacher_id = (select auth.uid()) or public.is_super_admin())
        )
    )
    or exists (
      select 1 from public.courses c
      where c.id = media_objects.course_id
        and (c.status = 'published' or c.teacher_id = (select auth.uid()) or public.is_super_admin())
    )
    or public.is_super_admin()
  );

-- Aucune policy INSERT/UPDATE/DELETE client : le stockage passe par le
-- serveur (service_role), conformément à la fondation Storage du Starter.

-- ---------------------------------------------------------------------------
-- EXERCISES
-- ---------------------------------------------------------------------------
-- Lecture : contenu visible selon le cours ; le corrigé (answer_key) est
-- couvert par la même policy mais n'est jamais exposé aux apprenants via
-- l'API (colonne filtrée côté serveur dans les server actions).

create policy "exercises_select"
  on public.exercises for select
  to authenticated
  using (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id
        and exists (
          select 1 from public.courses c
          where c.id = l.course_id
            and (c.status = 'published' or c.teacher_id = (select auth.uid()) or public.is_super_admin())
        )
    )
    or public.is_super_admin()
  );

create policy "exercises_insert"
  on public.exercises for insert
  to authenticated
  with check (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and public.is_teacher_of(l.course_id)
    )
    or public.is_super_admin()
  );

create policy "exercises_update"
  on public.exercises for update
  to authenticated
  using (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and public.is_teacher_of(l.course_id)
    )
    or public.is_super_admin()
  )
  with check (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and public.is_teacher_of(l.course_id)
    )
    or public.is_super_admin()
  );

create policy "exercises_delete"
  on public.exercises for delete
  to authenticated
  using (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and public.is_teacher_of(l.course_id)
    )
    or public.is_super_admin()
  );

-- ---------------------------------------------------------------------------
-- SUBMISSIONS
-- ---------------------------------------------------------------------------
-- Lecture : ses soumissions (apprenant) ; celles de SES cours (professeur) ;
-- tout (super_admin).
create policy "submissions_select_own"
  on public.submissions for select
  to authenticated
  using (student_id = (select auth.uid()));

create policy "submissions_select_teacher"
  on public.submissions for select
  to authenticated
  using (
    exists (
      select 1 from public.exercises e
      join public.lessons l on l.id = e.lesson_id
      where e.id = submissions.exercise_id
        and public.is_teacher_of(l.course_id)
    )
    or public.is_super_admin()
  );

-- Soumission : uniquement par l'apprenant lui-même, sur un exercice publié.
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
    )
  );

-- Correction : professeur du cours ou super_admin.
create policy "submissions_update_correction"
  on public.submissions for update
  to authenticated
  using (
    exists (
      select 1 from public.exercises e
      join public.lessons l on l.id = e.lesson_id
      where e.id = submissions.exercise_id
        and public.is_teacher_of(l.course_id)
    )
    or public.is_super_admin()
  )
  with check (
    exists (
      select 1 from public.exercises e
      join public.lessons l on l.id = e.lesson_id
      where e.id = submissions.exercise_id
        and (public.is_teacher_of(l.course_id) or public.is_super_admin())
    )
  );

-- Pas de policy DELETE : les soumissions ne sont pas supprimables par client.

-- ---------------------------------------------------------------------------
-- EXERCISE ANSWER KEYS (corrigés) — professeur du cours + super_admin
-- ---------------------------------------------------------------------------
alter table public.exercise_answer_keys enable row level security;

create policy "answer_keys_select_teacher"
  on public.exercise_answer_keys for select
  to authenticated
  using (
    exists (
      select 1 from public.exercises e
      join public.lessons l on l.id = e.lesson_id
      where e.id = exercise_answer_keys.exercise_id
        and public.is_teacher_of(l.course_id)
    )
    or public.is_super_admin()
  );

create policy "answer_keys_insert_teacher"
  on public.exercise_answer_keys for insert
  to authenticated
  with check (
    exists (
      select 1 from public.exercises e
      join public.lessons l on l.id = e.lesson_id
      where e.id = exercise_answer_keys.exercise_id
        and public.is_teacher_of(l.course_id)
    )
    or public.is_super_admin()
  );

create policy "answer_keys_update_teacher"
  on public.exercise_answer_keys for update
  to authenticated
  using (
    exists (
      select 1 from public.exercises e
      join public.lessons l on l.id = e.lesson_id
      where e.id = exercise_answer_keys.exercise_id
        and public.is_teacher_of(l.course_id)
    )
    or public.is_super_admin()
  )
  with check (
    exists (
      select 1 from public.exercises e
      join public.lessons l on l.id = e.lesson_id
      where e.id = exercise_answer_keys.exercise_id
        and (public.is_teacher_of(l.course_id) or public.is_super_admin())
    )
  );

create policy "answer_keys_delete_teacher"
  on public.exercise_answer_keys for delete
  to authenticated
  using (
    exists (
      select 1 from public.exercises e
      join public.lessons l on l.id = e.lesson_id
      where e.id = exercise_answer_keys.exercise_id
        and public.is_teacher_of(l.course_id)
    )
    or public.is_super_admin()
  );

-- Aucun accès aux apprenants : ni policy, et la table n'a pas de policy
-- INSERT/SELECT pour student → refus par défaut.

-- ---------------------------------------------------------------------------
-- STORAGE (buckets) — écriture serveur uniquement (service_role)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values
  ('ec_media', 'ec_media', false),
  ('ec_public', 'ec_public', true)
on conflict (id) do nothing;

-- NB (mission 7.2) : deux statements retirés — propriété = supabase_storage_admin,
-- inaccessible au rôle de connexion (SQLSTATE 42501 « must be owner ») :
--   1) « comment on table storage.buckets » (cosmétique) ;
--   2) « revoke all on storage.objects from anon » (grantor = supabase_storage_admin).
-- Double verrou préservé : storage.objects a la RLS activée + 0 policy → anon bloqué.

-- Lecture : bucket public = lecture directe ; bucket privé = accès uniquement
-- par signed URL générée côté serveur → pas de policy SELECT client nécessaire.
-- Écriture : AUCUNE policy client sur storage.objects (décision : service_role).
grant select on storage.objects to authenticated;
