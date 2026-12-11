-- Migration 0005 — Contenu landing admin (module G) + organisation médias (F)
-- ---------------------------------------------------------------------------
-- Module G : la page publique lit un contenu administrable (séparation
-- claire : lecture publique, écriture super_admin uniquement).
-- Module F : colonne de classement des médias (organisation des ressources).
-- ---------------------------------------------------------------------------

-- 1. Contenu de la landing page (clé/valeur typé) --------------------------
create table if not exists public.landing_content (
  key        text primary key check (key ~ '^[a-z0-9_]+$'),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'set_landing_content_updated_at') then
    create trigger set_landing_content_updated_at
      before update on public.landing_content
      for each row execute function public.handle_updated_at();
  end if;
end $$;

comment on table public.landing_content is
  'Contenus administrables de la page publique (module G). Lecture publique, écriture super_admin.';

alter table public.landing_content enable row level security;

-- Lecture : publique (anon = visiteurs non connectés) + authentifiés.
drop policy if exists "landing_content_select_public" on public.landing_content;
create policy "landing_content_select_public"
  on public.landing_content for select
  to anon, authenticated
  using (true);

-- Écriture : super_admin uniquement (jamais via le client anon).
drop policy if exists "landing_content_write_super_admin" on public.landing_content;
create policy "landing_content_write_super_admin"
  on public.landing_content for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- 2. Organisation des médias (module F) ------------------------------------
alter table public.media_objects
  add column if not exists title text check (title is null or char_length(title) between 1 and 200),
  add column if not exists position int check (position is null or position >= 1);

create index if not exists media_objects_position_idx
  on public.media_objects (course_id, lesson_id, position);

-- 3. Graine de contenu landing (valeurs initiales éditables ensuite) -------
insert into public.landing_content (key, value) values
  ('hero_title', '"Apprenez l''anglais, à votre rythme"'::jsonb),
  ('hero_subtitle', '"Cours, leçons, médias et exercices corrigés par vos professeurs. Inscrivez-vous en quelques secondes et recevez votre identifiant personnel."'::jsonb),
  ('hero_cta_primary', '"Commencer maintenant"'::jsonb),
  ('hero_cta_secondary', '"J''ai déjà un compte"'::jsonb),
  ('footer_text', '"English Club Platform"'::jsonb)
on conflict (key) do nothing;
