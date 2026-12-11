-- Migration 0002 — Contenu pédagogique (single-club)
-- ---------------------------------------------------------------------------
-- Tables métier du MVP : cours → leçons → médias / exercices → soumissions.
-- Toutes les tables sont rattachées au club unique (pas de multi-tenant).
-- ---------------------------------------------------------------------------

-- Helpers de rôle (security definer, search_path borné) -------------------
create or replace function public.current_role_of(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = p_user_id;
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and role = 'super_admin'
  );
$$;

-- Cours -------------------------------------------------------------------
create table public.courses (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 2 and 200),
  description text,
  status      text not null default 'draft' check (status in ('draft', 'published')),
  teacher_id  uuid not null references public.profiles (id) on delete restrict,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger set_courses_updated_at
  before update on public.courses
  for each row execute function public.handle_updated_at();

create index courses_teacher_idx on public.courses (teacher_id);
create index courses_status_idx on public.courses (status);

comment on table public.courses is 'Cours créé par un professeur (ou le super_admin).';

create or replace function public.is_teacher_of(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.courses
    where id = p_course_id
      and teacher_id = (select auth.uid())
  );
$$;

-- Leçons ------------------------------------------------------------------
create table public.lessons (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses (id) on delete cascade,
  title       text not null check (char_length(title) between 2 and 200),
  content     text,
  position    int not null check (position >= 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (course_id, position)
);

create trigger set_lessons_updated_at
  before update on public.lessons
  for each row execute function public.handle_updated_at();

create index lessons_course_idx on public.lessons (course_id, position);

-- Médias ------------------------------------------------------------------
create table public.media_objects (
  id           uuid primary key default gen_random_uuid(),
  lesson_id    uuid references public.lessons (id) on delete cascade,
  course_id    uuid references public.courses (id) on delete cascade,
  bucket       text not null,
  storage_path text not null,
  kind         text not null check (kind in ('video', 'audio', 'image', 'document')),
  uploaded_by  uuid not null references public.profiles (id) on delete restrict,
  created_at   timestamptz not null default now(),
  -- un média est rattaché à une leçon OU un cours, jamais les deux, jamais aucun
  constraint media_target_one check (
    (lesson_id is not null)::int + (course_id is not null)::int = 1
  ),
  unique (bucket, storage_path)
);

create index media_lesson_idx on public.media_objects (lesson_id);
create index media_course_idx on public.media_objects (course_id);

comment on table public.media_objects is
  'Métadonnées des fichiers Storage. Écriture serveur uniquement (service_role).';

-- Exercices ---------------------------------------------------------------
create table public.exercises (
  id          uuid primary key default gen_random_uuid(),
  lesson_id   uuid not null references public.lessons (id) on delete cascade,
  title       text not null check (char_length(title) between 2 and 200),
  statement   jsonb not null default '{}'::jsonb,
  position    int not null check (position >= 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (lesson_id, position),
  constraint exercises_statement_object check (jsonb_typeof(statement) = 'object')
);

create trigger set_exercises_updated_at
  before update on public.exercises
  for each row execute function public.handle_updated_at();

create index exercises_lesson_idx on public.exercises (lesson_id, position);

-- Corrigés : table SÉPARÉE (cloisonnement réel).
-- La RLS est par ligne : si le corrigé vivait dans `exercises`, un apprenant
-- (qui doit lire l'énoncé) lirait aussi la colonne answer_key. Ici, seuls le
-- professeur du cours et le super_admin ont une policy de lecture.
create table public.exercise_answer_keys (
  exercise_id uuid primary key references public.exercises (id) on delete cascade,
  answer_key  jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  constraint answer_key_object check (jsonb_typeof(answer_key) = 'object')
);

create trigger set_answer_keys_updated_at
  before update on public.exercise_answer_keys
  for each row execute function public.handle_updated_at();

comment on table public.exercise_answer_keys is
  'Corrigés des exercices. Lecture : professeur du cours + super_admin UNIQUEMENT.';

-- Soumissions -------------------------------------------------------------
create table public.submissions (
  id           uuid primary key default gen_random_uuid(),
  exercise_id  uuid not null references public.exercises (id) on delete cascade,
  student_id   uuid not null references public.profiles (id) on delete cascade,
  answer       jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null default now(),
  score        numeric(5, 2) check (score is null or (score >= 0 and score <= 100)),
  feedback     text,
  corrected_by uuid references public.profiles (id) on delete set null,
  corrected_at timestamptz,
  -- une soumission par apprenant et par exercice
  unique (exercise_id, student_id),
  constraint submissions_answer_object check (jsonb_typeof(answer) = 'object'),
  constraint submissions_correction_coherence check (
    (score is null and corrected_at is null and corrected_by is null)
    or (score is not null and corrected_at is not null and corrected_by is not null)
  )
);

create index submissions_student_idx on public.submissions (student_id);
create index submissions_exercise_idx on public.submissions (exercise_id);

comment on table public.submissions is
  'Réponse d''un apprenant à un exercice, corrigée par le professeur ou le super_admin.';
