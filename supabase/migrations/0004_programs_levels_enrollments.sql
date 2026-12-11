-- Migration 0004 — Programmes, niveaux, inscriptions, activation (PROMPT 3)
-- ---------------------------------------------------------------------------
-- Modules B (inscriptions), C (programmes/niveaux), A (activation users).
-- Single-club : aucune colonne organization_id (décision J-8, un seul club).
-- Idempotent : rejouable sur un environnement propre.
-- ---------------------------------------------------------------------------

-- 1. Activation / désactivation des comptes (module A) ---------------------
alter table public.profiles
  add column if not exists is_active boolean not null default true;

comment on column public.profiles.is_active is
  'Compte actif. false = désactivé : login bloqué + accès serveur refusé (deny).';

-- 2. Programmes (module C) -------------------------------------------------
create table if not exists public.programs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 120),
  description text,
  status      text not null default 'active' check (status in ('active', 'archived')),
  position    int not null default 1 check (position >= 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (name)
);

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'set_programs_updated_at') then
    create trigger set_programs_updated_at
      before update on public.programs
      for each row execute function public.handle_updated_at();
  end if;
end $$;

comment on table public.programs is 'Programme d''enseignement du club (module C).';

-- 3. Niveaux (module C) ----------------------------------------------------
create table if not exists public.levels (
  id          uuid primary key default gen_random_uuid(),
  program_id  uuid not null references public.programs (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  description text,
  position    int not null default 1 check (position >= 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (program_id, position)
);

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'set_levels_updated_at') then
    create trigger set_levels_updated_at
      before update on public.levels
      for each row execute function public.handle_updated_at();
  end if;
end $$;

comment on table public.levels is 'Niveaux rattachés à un programme (module C).';

-- 4. Lien cours ↔ programme/niveau (module C : relations) ------------------
alter table public.courses
  add column if not exists program_id uuid references public.programs (id) on delete set null,
  add column if not exists level_id   uuid references public.levels (id)   on delete set null;

comment on column public.courses.program_id is 'Programme parent (nullable).';
comment on column public.courses.level_id is 'Niveau parent (nullable).';

-- 5. Inscriptions (module B) ----------------------------------------------
create table if not exists public.enrollments (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.profiles (id) on delete cascade,
  program_id  uuid not null references public.programs (id) on delete restrict,
  level_id    uuid not null references public.levels (id)   on delete restrict,
  status      text not null default 'pending'
              check (status in ('pending', 'active', 'completed', 'cancelled')),
  enrolled_at timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- un apprenant ne peut être inscrit qu'une fois au même niveau
  unique (student_id, level_id)
);

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'set_enrollments_updated_at') then
    create trigger set_enrollments_updated_at
      before update on public.enrollments
      for each row execute function public.handle_updated_at();
  end if;
end $$;

create index if not exists enrollments_student_idx on public.enrollments (student_id);
create index if not exists enrollments_program_idx on public.enrollments (program_id, level_id);

comment on table public.enrollments is
  'Inscriptions apprenant ↔ programme/niveau. L historique = lignes + audit_logs (module B).';

-- Cohérence : le niveau doit appartenir au programme de l inscription.
-- Vérification applicative ET base (défense en profondeur).
create or replace function public.check_enrollment_level_program()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_level_program uuid;
begin
  select program_id into v_level_program from public.levels where id = new.level_id;
  if v_level_program is null or v_level_program <> new.program_id then
    raise exception 'Niveau non rattaché au programme'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists enrollment_level_program on public.enrollments;
create trigger enrollment_level_program
  before insert or update on public.enrollments
  for each row execute function public.check_enrollment_level_program();

-- 6. RLS (deny-by-default) -------------------------------------------------
alter table public.programs enable row level security;
alter table public.levels enable row level security;
alter table public.enrollments enable row level security;

-- Programs : lecture tous les authentifiés (naviguer), écriture super_admin.
drop policy if exists "programs_select_authenticated" on public.programs;
create policy "programs_select_authenticated"
  on public.programs for select
  to authenticated
  using (true);

drop policy if exists "programs_write_super_admin" on public.programs;
create policy "programs_write_super_admin"
  on public.programs for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- Levels : même modèle.
drop policy if exists "levels_select_authenticated" on public.levels;
create policy "levels_select_authenticated"
  on public.levels for select
  to authenticated
  using (true);

drop policy if exists "levels_write_super_admin" on public.levels;
create policy "levels_write_super_admin"
  on public.levels for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- Enrollments : lecture = super_admin ou l apprenant concerné ;
-- écriture = super_admin uniquement (gestion des inscriptions).
drop policy if exists "enrollments_select_super_admin" on public.enrollments;
create policy "enrollments_select_super_admin"
  on public.enrollments for select
  to authenticated
  using (public.is_super_admin());

drop policy if exists "enrollments_select_own" on public.enrollments;
create policy "enrollments_select_own"
  on public.enrollments for select
  to authenticated
  using (student_id = (select auth.uid()));

drop policy if exists "enrollments_write_super_admin" on public.enrollments;
create policy "enrollments_write_super_admin"
  on public.enrollments for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- 7. Profils : le super_admin gère rôle/activation (module A) ---------------
drop policy if exists "profiles_manage_super_admin" on public.profiles;
create policy "profiles_manage_super_admin"
  on public.profiles for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- 8. Journalise l activation (append-only) ---------------------------------
insert into public.settings (key, value) values
  ('enrollment_status_history', '"audit_logs"'::jsonb)
on conflict (key) do nothing;
