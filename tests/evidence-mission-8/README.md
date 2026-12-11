# Preuves — Mission 8 (audit global, sécurité, production-ready)

Scripts Node + résultats JSON archivés par la mission. **Exécution locale uniquement**
(sur `staging`), chaque script lit `SUPABASE_DB_URL` depuis `../.env.local` : **aucune URL,
clé ou JWT n'est codé en dur dans ces fichiers.**

> Note : les scripts de comptes de test utilisent un mot de passe **de test staging**
> (`Ec8!Test!2026`) sur des comptes `@ec8.test` / `@test.co` **déjà supprimés** — aucun compte
> réel, aucune donnée de production.

## Contenu

| Fichier | Rôle | Résultat archivé |
|---|---|---|
| `m8-before.js` / `-output.json` | Matrice adversariale **AVANT** correction | 22/27 (les 5 échecs = failles confirmées : D4, E-24, forge d'audit) |
| `m8-extra.js` / `-output.json` | Contrôles complémentaires (IDOR, settings/landing, storage, profils) | 19/22 — les 3 « FAIL » = artefacts PostgREST `204` sur 0 ligne, valeurs en base inchangées |
| `m8-after.js` / `-output.json` | Matrice **APRÈS** correction (0011 + 0012 + code) | **25/25 PASS** |
| `m8-sa.js` / `-output.json` | Matrice Super Admin temporaire (créé puis supprimé) | **17/17 PASS**, 0 SA restant |
| `m8-r1-test.js` / `-output.json` | Validation du bootstrap R1 corrigé (transaction annulée) | **6/6 PASS** |
| `m8-inventory.js` | Inventaire distant (tables, colonnes, policies, RLS, migrations) | — |
| `cleanup-m8.js` | Purge des comptes/fixtures de test + état de sortie | état final : 0 compte, 0 contenu, 0 objet storage |
| `run-suite.js` | Rejeu des 4 suites SQL dans l'ordre CI (`admin → roles → rls → pedagogy`) | 4/4 PASS |
| `apply0011.js`, `apply0012.js` | Application des migrations (avec enregistrement `supabase_migrations`) | 0001→0012 |

## Prérequis de rejeu

- `.env.local` du projet (variable `SUPABASE_DB_URL`) ; les scripts définissent
  `NODE_TLS_REJECT_UNAUTHORIZED=0` (certificat staging) **sans jamais afficher la valeur**.
- L'ordre CI des suites est obligatoire : la suite `rls` dépend du fixture Super Admin créé
  par la suite `roles`.
