# Preuves — Mission 9, Phase C (landing publique CUC-ESPC)

Générées le 11/12/2026 sur le **build de production** (`pnpm build` + `pnpm start`, Next.js 16.4.6, port 3000).

## Méthode

| Outil | Usage |
| --- | --- |
| Chrome DevTools Protocol (Edge headless, `Emulation.setDeviceMetricsOverride`) | métriques de viewport garanties, captures, interactions |
| axe-core 4.10.2 (CDN, injecté dans la page) | audit d'accessibilité complet |
| `curl` + parseur Node | structure HTML / métadonnées |

Scripts dans `C:\Users\yanis\AppData\Local\Temp\opencode\ec-pg-verify\` : `m9-shots.js`, `m9-axe2.js`, `m9-interact.js`, `m9-menu.js`, `m9-htmlcheck.js`.

## Résultats

| Contrôle | Résultat | Preuve |
| --- | --- | --- |
| axe-core desktop 1440×900 | **0 violation** | `axe-desktop.txt` |
| axe-core mobile 390×844 | **0 violation** | `axe-mobile.txt` |
| Débordement horizontal (scrollW vs vw) | 390 / 600 / 768 / 834 / 1024 / 1280 / 1440 px : **OK** | `m-mobile-*`, `m-tablet-*`, `m-desktop-*` (log scrollW = vw) |
| Menu mobile (aria-expanded, 7 liens, fermeture lien/Échap, cible 44 px) | OK | `interactions-mobile-menu.txt` |
| FAQ (`<details>` natif), ancres (5/5 existent), offset ancre 80 px > header 64 px | OK | `interactions-desktop.txt` |
| Skip link focusable, 10 liens `/register` + `/login` | OK | `interactions-desktop.txt` |
| HTML : 1 `<main id="contenu">`, 1 header, 1 footer, viewport standard, title + description + OG | OK | `html-meta-structure.txt` |
| 11 sections, h1 unique, hiérarchie h2/h3 | OK | captures + structure |

## Captures

- `screenshots/01-desktop-1440.png` — viewport desktop
- `screenshots/02-desktop-full-1440x5943.png` — page entière (11 sections)
- `screenshots/03-tablet-834.png` — tablette (nav hamburger < 1024 px)
- `screenshots/04-mobile-390.png` — mobile (menu hamburger)
- `screenshots/05-mobile-full-390x10210.png` — mobile complet

## Corrections apportées pendant la validation (avec preuve du défaut initial)

1. **Débordement header 768–1024 px** : mesuré `scrollW 847/851 > vw 819` → nav desktop déplacée au breakpoint `lg`, sous-titre du logo masqué sous `lg`, liens `whitespace-nowrap`. Re-mesuré : `scrollW = vw` sur 7 largeurs.
2. **Contraste WCAG AA** : axe mesurait 37 échecs (`#5a6a85bf` → 3.26:1, `#5d87ff` → 3.29:1) → jetons scopeés `.landing-scope` (`--muted-foreground: #5a6a85`, accent `#3f63d6`), sans impact sur les espaces connectés. Re-audit : 0 violation.
3. **Ancres sous le header sticky** : offset mesuré 8 px → `scroll-margin-top: 5rem`. Re-mesuré : 80 px.

## Mise à jour `landing_content` (approuvée par l'utilisateur)

5 clés PATCHées via l'API REST (clé service lue dans `.env.local`, script local, jamais exposée) :

| Clé | Avant | Après |
| --- | --- | --- |
| hero_title | Apprenez l'anglais, à votre rythme | Speak English. Build Confidence. Unlock Opportunities. |
| hero_subtitle | Cours, leçons, médias et exercices… | Développez vos compétences en anglais grâce à un encadrement progressif… |
| hero_cta_primary | Commencer maintenant | Rejoindre le club |
| hero_cta_secondary | J'ai déjà un compte | Découvrir le programme |
| footer_text | English Club Platform | CUC-ESPC — Catholic University of the Congo English Specific Club |

Preuves : `landing-content-before.json` / `landing-content-after.json` (PATCH 200 ×5, contrôle 5/5 conformes) + H1 rendu vérifié dans le HTML servi (`Speak English. Build Confidence. Unlock Opportunities.`).

## Limites connues

- Contrôle « toucher réel » non automatisé (cible ≥ 44 px mesurée, pas de test tactile physique).
- Lignes `MOBILE MENU` avec `links: []` dans `interactions-desktop.txt` = lecture synchrone avant re-render React dans ce script ; le test dédié `interactions-mobile-menu.txt` (avec attente) fait foi.
