# SAUVEGARDES ET RÉCUPÉRATION — ENGLISH CLUB (Mission 9, Phase D)

> Règle `RESSOURCES/00-CORE/sauvegardes-recuperation.md` : une sauvegarde dont la
> restauration n'a jamais été testée n'est pas une sauvegarde fiable. Les statuts
> ci-dessous sont explicites : `TESTÉ`, `NON TESTÉ`, `BLOQUÉ`.

## 1. État des lieux (11/12/2026)

| Élément | État | Preuve |
| --- | --- | --- |
| Sauvegarde des **données** (staging) | **TESTÉE** — export REST complet des 14 tables + manifest SHA-256 | `backups/data-<ISO>/manifest.json`, contrôle 14/14 OK |
| Sauvegarde du **schéma** | **TESTÉ** — migrations versionnées `supabase/migrations/0001→0012` (rejeu = schéma reconstitué) | dossier `supabase/migrations/` |
| **pg_dump** (backup physique) | **BLOQUÉ** — `pg_dump`/`psql`/`docker` absents de la machine ; port PG direct (6543/5432) répond du HTTP (middlebox) | `where.exe pg_dump` vide ; test TLS « wrong version number » |
| Sauvegarde **Storage** | Sans objet aujourd'hui — 0 objet dans `ec_media`/`ec_public` (audit Phase A + purge P-D2) | comptages Phase A/B |
| **Restauration** sur environnement séparé | **NON TESTÉ** — pas d'environnement de restauration disponible (cf. ci-dessus) | — |
| Backup automatique Supabase | **ABSENT** — plan gratuit : pas de backup quotidien ni PITR | plan d'hébergement Supabase |

## 2. Procédure de sauvegarde (à exécuter)

**Fréquence cible** : avant toute migration ou écriture sensible, puis au minimum
hebdomadaaire en staging ; **quotidienne en production** (dès création du projet prod).

```bash
node scripts/backup-data.mjs        # export REST → backups/data-<ISO>/
```

- Lecture seule (GET), clé service utilisée **côté local uniquement**, jamais imprimée.
- `manifest.json` : horodatage, source, nb de lignes + SHA-256 par table.
- `backups/` est ignoré par Git (données jamais commitées).

Contrôle d'intégrité après chaque sauvegarde : recomparer le SHA-256 du fichier
rechargé avec le manifest (script de contrôle utilisé en Phase D : 14/14 OK).

## 3. Procédure de restauration (point de récupération)

**Point de récupération visé** : dernier `backups/data-<ISO>/` validé (horodatage
dans le nom du dossier + `manifest.json`).

Ordre obligatoire — **toute restauration réelle exige l'accord explicite de
l'utilisateur, jamais sur production sans validation** :

1. **Confronter** : `manifest.json` du backup cible (date, tables, SHA-256).
2. **Sauvegarde de l'état actuel** avant écrasement (`node scripts/backup-data.mjs`).
3. **Restaurer table par table** (ordre des clés étrangères) :
   - sans clé étrangère d'abord (`settings`, `landing_content`, `levels`, `programs`, `member_code_counters`) ;
   - puis `profiles` → `courses` → `lessons` → `exercises` → `exercise_answer_keys` → `enrollments` → `submissions` → `media_objects` → `audit_logs`.
4. **Vérifier** : comptages lignes = manifest ; SHA-256 recalculé ; smoke test
   (landing affiche le bon hero, login/logout, page admin).
5. **Consolider** : ré-exporter une sauvegarde post-restauration.
6. **Rollback** : si l'étape 4 échoue, revenir à l'export de l'étape 2 (même procédure).

## 4. Restauration « physique » (pg_dump) — quand elle deviendra possible

Prérequis : installer les outils PostgreSQL client (`winget install PostgreSQL.PostgreSQL.16`
ou utiliser le SQL Tools/psql fourni par le dashboard Supabase → « Connect » →
`Session pooler`), et rétablir la connectivité directe (aujourd'hui bloquée).

```bash
# dump complet (schéma + données)
pg_dump "$SUPABASE_DB_URL" --no-owner --no-privileges -Fc -f backups/db-<ISO>.dump
# restauration sur un NOUVELLE projet (jamais en écrasant l'existant sans accord)
pg_restore --clean --if-exists <nouvelle-url> backups/db-<ISO>.dump
```

**Test de restauration obligatoire** sur environnement séparé avant de considérer
ce dump comme fiable (règle permanente §3) — aujourd'hui **BLOQUÉ** (aucun environnement).

## 5. Après incident — qui fait quoi

1. **Stabiliser** : couper l'écriture (désactiver le feature concerné / rollback code via Git — *Git absent, Phase E*).
2. **Diagnostiquer** : logs serveur + `audit_logs` (table d'audit préservée).
3. **Restaurer** : procédure §3 avec point de récupération explicite.
4. **Vérifier** : smoke test + comptages.
5. **Rapporter** : incident, point de récupération utilisé, actions correctives.

Aucune opération destructive (reset, DROP, purge) sans accord explicite —
`securite-operations-destructives.md`.
