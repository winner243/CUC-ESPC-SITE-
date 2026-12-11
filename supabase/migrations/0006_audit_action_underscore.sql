-- Migration 0006 — Contrainte d'action d'audit : underscores autorisés
-- ---------------------------------------------------------------------------
-- Bug détecté en test unitaire (PROMPT 3) : la contrainte initiale
--   action ~ '^[a-z0-9]+(\.[a-z0-9]+)+$'
-- n'autorise pas les underscores alors que les actions du domaine
-- (ex. 'user.teacher_created', 'enrollment.status_changed') en contiennent.
-- Sans cette correction, TOUTE écriture d'audit échouerait en base.
-- ---------------------------------------------------------------------------

alter table public.audit_logs
  drop constraint audit_logs_action_format;

alter table public.audit_logs
  add constraint audit_logs_action_format
  check (action ~ '^[a-z0-9]+(\.[a-z0-9_]+)+$');

comment on constraint audit_logs_action_format on public.audit_logs is
  'Format domaine.action (soulignements autorisés depuis la migration 0006).';
