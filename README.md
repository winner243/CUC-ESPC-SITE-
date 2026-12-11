# English Club Platform

Plateforme d'un seul club d'anglais : cours, leçons, médias, exercices,
soumissions et corrections. Monolithe modulaire — Next.js 16 (App Router),
TypeScript strict, Supabase (Auth / PostgreSQL / RLS / Storage).

## Fondations réutilisées

| Source | Ce qui a été repris |
|---|---|
| **Starter SaaS V3** | Socle Next/TS/Tailwind, auth server actions + Zod, clients Supabase (browser/server/admin), proxy session, rate-limit, validation/erreurs, CI + tests SQL |
| **Super Admin Panel V2** | UI shadcn/**Radix** (J-1), route-guard deny-by-default, safe-redirect, `rate-limit`, tokens CSS, journal `audit_logs` append-only, architecture des 4 pages admin (J-5) |

Décisions validées : **J-1** Radix · **J-2** rôles = `role CHECK` (pas de
catalogue) · **J-3** identifiants générés en SQL · **J-4** bootstrap
one-shot · **J-5** 4 modules admin · **J-6** pas de Sentry/PostHog/Resend ·
**J-7** Playwright reporté · **J-8** emplacement unique.

## Prérequis

- Node.js ≥ 20 (testé : 24), pnpm ≥ 11 (installé : 12)
- Un projet Supabase dédié (jamais celui d'une autre fondation)

## Installation

```bash
pnpm install
cp .env.example .env.local   # puis renseigner les variables
```

Variables (noms uniquement dans `.env.example`, jamais de valeurs réelles) :

| Variable | Rôle |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | clé publique (navigateur) |
| `SUPABASE_SERVICE_ROLE_KEY` | **serveur uniquement** — bootstrap, comptes, Storage |
| `NEXT_PUBLIC_APP_URL` | URL publique (liens email) |

## Base de données

Migrations, dans l'ordre (`supabase/migrations/`) :

1. `0001_foundation.sql` — `profiles` (role CHECK, `member_code`),
   compteur annuel, `generate_member_code()`, trigger d'inscription,
   `settings`, `audit_logs`.
2. `0002_content.sql` — `courses`, `lessons`, `media_objects`,
   `exercises` + `exercise_answer_keys` (corrigés cloisonnés),
   `submissions`.
3. `0003_rls_storage.sql` — RLS complet (refus par défaut), buckets
   `ec_media` (privé) et `ec_public` (public).
4. `0004_programs_levels_enrollments.sql` — `programs`, `levels`,
   `enrollments` (avec trigger de cohérence niveau↔programme),
   `profiles.is_active` + policies modules A/B/C.
5. `0005_landing_media.sql` — `landing_content` (lecture publique,
   écriture super_admin), titre/position des médias (module F).
6. `0006_audit_action_underscore.sql` — contrainte d'action d'audit
   élargie aux soulignements (`user.teacher_created`).
7. `0007_publication.sql` (PROMPT 4) — `lessons.status` /
   `exercises.status` (`draft` par défaut = publication délibérée),
   `exercises.question_type` (4 types simples), RLS resserrée de bout en
   bout (cours → leçon → exercice → média publiés), soumission refusée
   hors publication complète et sans correction auto-injectable.

Application locale : `supabase db push` (CLI Supabase) ou exécution séquentielle.

### Identifiants automatiques (J-3)

- Apprenant : `EC-AAAA-NNNNNN` (ex. `EC-2026-000042`)
- Professeur : `ECT-AAAA-NNNNNN`
- Super Admin : **aucun** identifiant.
- Générés **en base** (verrou de ligne → zéro doublon sous concurrence).

### Bootstrap du Super Admin (J-4)

```sql
-- 1. Inscrire le compte via l'application (ou créer l'utilisateur)
-- 2. Éditer supabase/scripts/bootstrap-super-admin.sql (target_email)
-- 3. Exécuter CE script une seule fois (SQL Editor)
```

Refus automatique si : compte inexistant ou super_admin déjà présent.
**Aucun super_admin n'est jamais créé automatiquement.**

## Espaces

| Route | Rôle requis | Accès |
|---|---|---|
| `/` | public | landing |
| `/login` `/register` `/forgot-password` `/reset-password` | public | auth |
| `/learn` | `student` | profil, inscriptions, catalogue publié, soumission, résultats |
| `/learn/courses/[id]`, `/learn/lessons/[id]`, `/learn/results` | `student` | contenu accessible + soumission unique + historique des corrections |
| `/teach` | `teacher` | profil, accès aux cours et travaux |
| `/teach/courses`, `/teach/courses/[id]` | `teacher` | mes cours : publication, leçons, exercices, médias |
| `/teach/submissions` | `teacher` | travaux de SES cours + saisie des corrections |
| `/admin` | `super_admin` | tableau de bord + 10 pages (voir ci-dessous) |

### Modules d'administration (PROMPT 3)

| Module | Route | Contenu |
|---|---|---|
| A — Utilisateurs | `/admin/users`, `/admin/users/[id]` | liste + filtres, activation/désactivation, promotion super_admin, création de professeur (`service_role`) |
| B — Inscriptions | `/admin/enrollments` | création apprenant↔programme↔niveau, statuts, historique (lignes + audit) |
| C — Programmes | `/admin/programs` | CRUD programmes et niveaux, statut actif/archivé |
| D — Cours & leçons | `/admin/courses` | création/édition, affectation professeur, publication, leçons |
| E — Exercices & corrections | `/admin/exercises`, `/admin/submissions` | exercices + corrigés cloisonnés, notes 0-100 |
| F — Médias | `/admin/media` | upload validé (MIME + 50 Mo), rattachement unique, suppression |
| G — Landing | `/admin/landing` | contenu de la page publique (liste blanche de clés) |
| H — Paramètres | `/admin/settings` | clé/valeur JSON, écriture super_admin |
| I — Audit | `/admin/audit` | journal append-only, filtres action/statut |
| — Rôles | `/admin/roles` | consultation des rôles (PROMPT 2) |

Chaque opération sensible passe par `requireRole("super_admin")` +
validation Zod + journalisation `audit_logs` (jamais de faux succès).

### Moteur pédagogique (PROMPT 4) — règles métier

| Module | Règle appliquée | Garde-fou |
|---|---|---|
| STUDENTS | L'apprenant voit **son** profil (nom, identifiant `EC-`, statut) et **ses** inscriptions | `requireRole("student")` + filtres `student_id = acteur` rejoués en service |
| TEACHERS | Le prof voit son profil (`ECT-`), **ses** cours et les travaux de **ses** cours ; il ne change **jamais** les rôles | `requireRole("teacher")` + `eq("teacher_id", acteur)` ; aucune écriture sur `profiles.role` (`profiles_update_own` 0003) |
| PROGRAMS | Catalogue programmes/niveaux en lecture ; écriture réservée au super_admin | RLS 0004 (inchangé) |
| COURSES | Le prof crée/modifie/publie **ses** cours (`teacher_id` forcé à l'acteur) ; brouillon = invisible des apprenants | contrôle ownership + `.select("id")` anti faux-succès ; publication = action audit `*.updated` |
| LESSONS | Leçons ordonnées de **ses** cours ; `status` `draft` par défaut (publication délibérée) ; l'apprenant ne voit que les leçons publiées d'un cours publié | ownership + RLS 0007 (`lessons_select`) |
| MEDIA | Upload prof + super_admin (D3) : ownership du cours/leçon **avant** toute écriture `service_role` ; lecture = contenu publié | `is_teacher_of` avant upload ; MIME + 50 Mo validés |
| EXERCISES | 4 types de questions (D4 : `text`, `choice`, `multiple`, `true_false`) ; énoncé JSON avec `statement.question` toujours exigé ; corrigé **cloisonné** (R2) ; brouillon par défaut | Zod `createExerciseSchema` ; aucune jointure vers `exercise_answer_keys` côté apprenant |
| SUBMISSIONS | Soumission **unique et définitive** (D2) : réponse figée dès l'envoi, aucun UPDATE élève, aucune colonne de correction injectable | contrainte unique + RLS `submissions_insert_own` (0007) sans policy UPDATE élève |
| CORRECTIONS | Le prof note (0-100) et commente **uniquement les travaux de ses cours** ; l'apprenant lit sa correction en lecture seule | `is_teacher_of` + contrôle ownership en service ; audit `submission.corrected` |

**D1 — accès contenu élève (« les 2 modèles »)** : catalogue des cours
publiés **+** parcours par inscription, sans durcir la RLS existante —
*à confirmer explicitement dans le rapport final*.

Les redirections post-login sont pilotées par le rôle lu **en base**
(`src/lib/permissions`). Toute route non listée comme publique exige une
session (proxy `src/proxy.ts`, deny-by-default).

## Qualité

```bash
pnpm lint        # ESLint
pnpm typecheck   # tsc --noEmit (strict)
pnpm test        # Vitest (unitaires)
pnpm build       # Next build
```

Tests SQL (CI, job `db-migrations`, sur Postgres 15 frais) :

- `tests/db/supabase-auth-stubs.sql` — stubs Supabase (test uniquement)
- `tests/db/roles-member-codes-tests.sql` — CHECK rôles, codes EC-/ECT-,
  anti-élévation, unicité
- `tests/db/rls-tests.sql` — isolation par rôle, corrigés cachés,
  journal réservé au super_admin
- `tests/db/admin-modules-tests.sql` — modules A/B/C/G/I (activation,
  inscriptions, programmes, landing, append-only, migration 0006)
- `tests/db/pedagogy-tests.sql` (PROMPT 4) — publication de bout en bout,
  défauts `draft`, 4 types de questions, soumission unique + figée (D2),
  pas d'auto-correction, correction réservée au prof du cours, prof sans
  droits sur les rôles, médias publiés, isolation des soumissions

> **NOT VERIFIED** : `psql` et `docker` sont absents de l'environnement de
> développement — ces fichiers SQL ne sont exécutés qu'en CI au premier
> push. Les tests Vitest (unitaires) tournent en local.

## Structure

```
src/
├── app/                # routes : /, (auth)/, learn/, teach/, admin/, auth/callback
│   └── admin/          # dashboard + users/enrollments/programs/courses/
│                       # exercises/submissions/media/landing/settings/audit/roles
├── components/
│   ├── ui/             # shadcn Radix
│   ├── auth/, layout/
│   ├── admin/          # AdminActionForm / AdminEffectButton (formulaires serveur)
│   └── learn/          # ExerciseSubmitForm (4 types de questions)
├── lib/
│   ├── admin/          # services métier (users, enrollments, programs,
│   │                   # pedagogy, media, content-settings) + validation Zod
│   │                   # + audit + actions serveur
│   ├── learn/          # PROMPT 4 : services apprenant + server actions
│   ├── teach/          # PROMPT 4 : services professeur + server actions
│   ├── auth/           # actions serveur, schemas Zod, session
│   ├── permissions/    # requireRole / requireAnyRole (deny-by-default)
│   ├── roles.ts        # student | teacher | super_admin
│   ├── supabase/       # env, client, server, admin (service_role)
│   ├── validation/     # erreurs sûres
│   └── rate-limit.ts, safe-redirect.ts, route-guard.ts
└── proxy.ts            # session + garde de routes (Next 16)
supabase/migrations/    # 7 migrations reproductibles
supabase/scripts/       # bootstrap-super-admin.sql (one-shot)
tests/db/               # tests SQL (CI)
.github/workflows/ci.yml
```

## Points d'attention documentés

- **R1 — Bootstrap super_admin** : script one-shot, **jamais exécuté** dans
  cet environnement (aucun projet Supabase configuré). À lancer manuellement
  lors de la mise en production, jamais automatiquement.
- **R2 — Corrigés** : `exercise_answer_keys` reste une table séparée ;
  aucune policy de lecture `student` (deny-by-default), et les listes
  admin n'exposent que `has_answer_key`. Testé en unitaire + SQL (CI).
- **R3 — Visibilité des profils enseignants** : policy
  `profiles_select_teachers` (0003) permet à tout membre authentifié de
  lire les **lignes** `role = 'teacher'` de `profiles` (nom, rôle,
  `member_code`, `is_active`, dates). C'est un choix assumé — nécessaire
  pour lister les professeurs affectables — à relire si le club souhaite
  restreindre la visibilité. L'e-mail n'est pas concerné (il vit dans
  `auth.users`, non lisible via RLS `profiles`). Documenté, non modifié
  silencieusement.

## Sécurité

- Aucun secret dans le code ; `.env.example` ne contient que des noms.
- `service_role` : serveur uniquement, jamais importé côté client.
- Inscription : rôle imposé `student` en base, aucun champ de rôle public.
- Corrigés (`exercise_answer_keys`) : table séparée, policies
  professeur/super_admin uniquement.
- Journal `audit_logs` : append-only (aucune policy UPDATE/DELETE).
- Rate-limit login/signup/forgot par IP (15 min / 5 tentatives).
