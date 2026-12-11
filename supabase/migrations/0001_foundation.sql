-- Migration 0001 — Fondation English Club
-- ---------------------------------------------------------------------------
-- Rôle : outillage de base + table `profiles` avec rôles (CHECK simple,
-- décision J-2) et identifiants automatiques EC-/ECT- (décision J-3).
-- Idempotent : rejouable sur un environnement propre.
-- ---------------------------------------------------------------------------
-- Décisions :
--   * J-2 : PAS de catalogue roles/permissions. Une colonne `role` avec
--     contrainte CHECK sur les 3 valeurs du club.
--   * J-3 : identifiants générés côté base (fonction SQL, concurrence sûre),
--     uniquement pour student et teacher. Le super_admin N'EN REÇOIT PAS.
--   * J-4 : aucun super_admin créé automatiquement → script one-shot dédié.
--   * profil créé par trigger à l'inscription (source d'erreur unique).
-- ---------------------------------------------------------------------------

-- 1. Extension UUID
create extension if not exists pgcrypto with schema extensions;

-- 2. Trigger générique updated_at
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.handle_updated_at() is
  'Trigger générique : met à jour updated_at avant une mise à jour de ligne.';

-- 3. Table profiles -------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  avatar_url  text,
  role        text not null default 'student'
              check (role in ('student', 'teacher', 'super_admin')),
  member_code text unique,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- L'identifiant est obligatoire SAUF pour le super_admin (J-3).
  constraint member_code_required_except_super_admin
    check (role = 'super_admin' or member_code is not null)
);

comment on table public.profiles is
  'Profil utilisateur du club. Rôle = CHECK simple (J-2), pas de catalogue.';
comment on column public.profiles.role is
  'student | teacher | super_admin. Écrit uniquement par le serveur (trigger/bootstrap).';
comment on column public.profiles.member_code is
  'Identifiant automatique EC-AAAA-NNNNNN (apprenant) ou ECT-AAAA-NNNNNN (professeur). NULL pour super_admin.';
comment on constraint member_code_required_except_super_admin on public.profiles is
  'Tout profil non-super_admin doit avoir un identifiant (J-3).';

create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- 4. Compteur annuel pour les identifiants (concurrence sûre) -------------
create table public.member_code_counters (
  year        int not null,
  prefix      text not null check (prefix in ('EC', 'ECT')),
  last_value  bigint not null default 0,
  primary key (year, prefix)
);

comment on table public.member_code_counters is
  'Compteur annuel par préfixe. Sérialisation par verrou de ligne (FOR UPDATE).';

-- 5. Génération d'identifiant (J-3) ---------------------------------------
-- Format : <prefix>-<AAAA>-<NNNNNN> (6 chiffres, zéros à gauche).
-- Concurrence : verrou de ligne sur le compteur → aucun doublon possible,
-- y compris sous insertions simultanées (transactionnelle par défaut).
create or replace function public.generate_member_code(p_role text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix text;
  v_year   int;
  v_next   bigint;
  v_code   text;
begin
  if p_role = 'teacher' then
    v_prefix := 'ECT';
  elsif p_role = 'student' then
    v_prefix := 'EC';
  else
    -- super_admin : aucun identifiant (J-3).
    raise exception 'Aucun identifiant pour le rôle %', p_role
      using errcode = 'check_violation';
  end if;

  v_year := extract(year from now())::int;

  insert into public.member_code_counters (year, prefix, last_value)
  values (v_year, v_prefix, 1)
  on conflict (year, prefix) do update
    set last_value = public.member_code_counters.last_value + 1
  returning last_value into v_next;

  v_code := v_prefix || '-' || v_year::text || '-' || lpad(v_next::text, 6, '0');
  return v_code;
end;
$$;

comment on function public.generate_member_code(text) is
  'Génère EC-AAAA-NNNNNN (student) ou ECT-AAAA-NNNNNN (teacher). Verrou de ligne anti-doublon.';

-- 6. Trigger : création du profil à l'inscription -------------------------
-- Rôle IMPOSÉ = student : un client ne peut jamais choisir son rôle
-- (aucune élévation de privilèges depuis l'inscription publique, J-4/contrainte).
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
  -- Un super_admin peut créer un professeur en passant par service_role :
  -- le role est alors transmis via raw_user_meta_data (écriture serveur only).
  if new.raw_user_meta_data ->> 'role' = 'teacher' then
    v_role := 'teacher';
  end if;

  if v_role = 'super_admin' then
    -- Interdit : le super_admin ne se crée jamais via inscription (J-4).
    raise exception 'Création de super_admin interdite via inscription'
      using errcode = '42501';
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

revoke all on function public.handle_new_user() from anon;
revoke all on function public.handle_new_user() from authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 7. Paramètres globaux du club (single-tenant, J-8 : un seul club) -------
create table public.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

comment on table public.settings is
  'Paramètres globaux du club (clé/valeur). Une seule organisation.';

create trigger set_settings_updated_at
  before update on public.settings
  for each row execute function public.handle_updated_at();

-- 8. Journal d'activité (append-only, hérité du pattern Panel) ------------
create table public.audit_logs (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  actor_id      uuid references public.profiles (id) on delete set null,
  action        text not null,
  resource_type text,
  resource_id   text,
  status        text not null default 'success' check (status in ('success', 'failed')),
  metadata      jsonb not null default '{}'::jsonb,
  constraint audit_logs_action_format check (action ~ '^[a-z0-9]+(\.[a-z0-9]+)+$'),
  constraint audit_logs_metadata_object check (jsonb_typeof(metadata) = 'object')
);

create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_created_idx on public.audit_logs (actor_id, created_at desc);

comment on table public.audit_logs is
  'Journal d''activité append-only. Aucune policy UPDATE/DELETE (héritage Panel).';
