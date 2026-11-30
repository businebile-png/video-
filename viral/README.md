# Viral Content Machine — Viral Video Intelligence Engine

Machine de production de **vraies vidéos verticales** (TikTok, Instagram Reels, YouTube Shorts) pour faire découvrir
**Systeme.io** avec le lien affilié du compte. Elle analyse les vidéos publiques de la niche, les classe et les note,
écrit des concepts originaux dans une **composition obligatoire en 6 temps** (l'accroche → donner envie de
continuer → apporter de la valeur → la révélation → présenter la solution → l'appel à l'action), les monte plan par plan (vidéos plein écran, caméra, transitions,
animations, démonstration du produit, sous-titres dynamiques, voix et musique), les contrôle, les teste en A/B,
détecte les gagnantes sur des statistiques réelles et mesure clics, ventes et commissions.
**Le générateur de carrousels est arrêté** depuis le 29/11/2026.

Moteur viral (ce qui marche, comment, et ce qui ne marche pas) : [docs/MOTEUR-VIRAL.md](docs/MOTEUR-VIRAL.md).
Usine vidéo et moteur audio : [docs/USINE-VIDEO.md](docs/USINE-VIDEO.md).

```
ANALYSER → CLASSER → CONCEVOIR (6 temps) → PRODUIRE → CONTRÔLER → TESTER → PUBLIER → MESURER → GAGNANTES → RÉPLIQUER
```

Tableau de bord du moteur viral (copie en lecture seule, privée) : https://claude.ai/artifact/XesbSZK9HCcmLGY3FvEsSR
(ancienne copie, avant le moteur viral : https://claude.ai/artifact/WX1m3a9TPo7qvSub7mjfX9)

## Ce que fait chaque partie

| Partie | Rôle | Où |
|---|---|---|
| Veille concurrentielle | Importe des publications publiques (API officielles, exports Firecrawl / Metricool / Zernio, CSV), repère les comptes et les sujets | `src/intel/` |
| Détecteur de mécanismes viraux | Lit l'accroche, la structure, l'appel à l'action, les émotions, le nombre de slides, l'heure ; note chaque publication sur 100 sans se fier aux seules vues ; compare, repère les formats partagés et les tendances | `src/intel/features.ts`, `scoring.ts`, `patterns.ts`, `trends.ts` |
| Composition en 6 temps | 184 concepts originaux (sujet × angle × 4 types d'accroche : question, surprise, affirmation intrigante, situation inattendue), script, storyboard, prompts visuels ; la solution nomme le besoin auquel Systeme.io répond (faits vérifiés) et l'appel à l'action invite à consulter le lien en bio ; jamais un concept refait sur le même compte ; refusé s'il manque une partie | `src/video/narrative.ts`, `concepts.ts` |
| Moteur cinéma | plans vidéo plein écran qui changent toutes les 1,5 à 3 s, mouvements de caméra, 8 transitions, schémas animés, démonstration de la vraie page des tarifs, titres animés, sous-titres dynamiques ; jamais une vidéo d'images fixes | `src/video/cinema.ts`, `cinema-page.ts` |
| Classement et scores | fiches vidéo, catégories A–G, 8 scores (mesurés ou estimés, données manquantes signalées), comparaisons compte / durée / plateforme / période / sujet | `src/intel/classify.ts` |
| Gagnantes et A/B | 6 statuts (jamais sur les vues seules), bibliothèque des gagnantes, réplication de leurs mécanismes, variantes A–E à une seule variable | `src/experiments/winners.ts`, `ab.ts` |
| Commerce | lien suivi par vidéo, clics, ventes, commissions confirmées, coûts et dépenses pub, 6 classements et classement net des coûts | `src/affiliate/rankings.ts` |
| Générateur de carrousels | **arrêté** (29/11/2026) : seules de vraies vidéos sont produites | `src/generate/`, `src/render/` |
| Contrôle qualité | Orthographe, grammaire, cohérence, faits vérifiés, lisibilité, contraste, dimensions, doublons (nos carrousels et ceux des concurrents), règles des plateformes, promesses interdites ; validation humaine réglable par compte | `src/qc/`, `src/review.ts` |
| Publication | Calendrier, plafonds par compte, créneaux vidéo réservés, file d'attente, Zernio / Meta / paquet manuel, reprises seulement sur erreur passagère, jamais de contournement d'une limite | `src/publish/` |
| Boucle d'apprentissage | Statistiques de nos publications → score → apprentissage par dimension (échantillonnage de Thompson) → choix des prochains sujets, accroches, modèles, nombres de slides, horaires | `src/analytics/` |
| Usine vidéo | lots de 1 à 1 000 vidéos (10, 25, 50, 100, 250…) avec reprise, coûts et quotas, toutes dans le moteur cinéma ; les 13 anciens formats ne servent plus qu'à remonter les vidéos programmées avant le 29/11/2026 | `src/video/` |
| Moteur audio | 16 voix (français, anglais US/UK, espagnol, italien, portugais ; femmes et hommes) avec aperçus, 13 musiques originales calées sur le montage, 14 effets sonores, mixage avec baisse automatique sous la voix et normalisation -14 LUFS, 6 styles de sous-titres personnalisables | `src/video/voice.ts`, `music.ts`, `sfx.ts`, `render.ts` |
| Tableau de bord | Moteur viral, Classements (général, commercial, créatif), Bibliothèque des gagnantes, Autopilote, Vidéos (lecteur, storyboard, scores, contrôle), Audio Studio, Comptes, Veille, Tendances, Campagnes, Suivi affilié, Tests A/B, Publication, Calendrier, Analytics, Intégrations, Paramètres | `src/dashboard/` |

## Démarrer

Node 22 ou plus récent. Le rendu utilise Chromium via Playwright (déjà présent dans les sessions cloud).

```bash
cd viral
npm ci
npm run viral -- init                      # base de données + comptes
npm run viral -- import var/imports/…      # publications à analyser (JSON, JSON lines, CSV)
npm run viral -- video:concept --account tiktok-12eure21 --produce   # une vidéo en 6 temps, de bout en bout
npm run viral -- factory:run --account tiktok-12eure21 --quantity 25  # un lot
npm run viral -- dashboard                 # http://127.0.0.1:8787
npm test                                   # 88 tests
```

`npm run viral -- help` liste toutes les commandes. Les comptes, limites, identités visuelles et modèles d'IA se
règlent dans `config/` (ou dans le tableau de bord pour la validation humaine et la publication automatique).

## Règles qui ne bougent pas

- « Publicité » visible pendant toute la vidéo et en tête de légende (loi n° 2023-451).
- Aucun prix, chiffre, pourcentage ou fonction de Systeme.io sans fait vérifié et récent (`data/facts/`, relus par
  `facts:verify` sur les pages officielles).
- Aucune promesse de revenus, de résultat garanti, d'argent facile, aucune image de richesse, aucun faux témoignage,
  aucune fausse urgence, aucune marque concurrente.
- Inspirés des mécanismes des concurrents, jamais de leurs textes : le contrôle qualité refuse tout passage trop
  proche d'une publication collectée.
- Pas de publication en masse identique sur plusieurs comptes : chaque compte a son identité, et le même carrousel
  ne peut pas partir sur deux comptes à moins de 24 h.
- Les limites des plateformes et de chaque compte sont des plafonds, jamais contournés : une publication refusée
  pour limite est reportée, une publication impossible devient un paquet à poster à la main.

Pour aller plus loin : [audit et plan](docs/AUDIT.md) · [mise en production et limites](docs/MISE-EN-PRODUCTION.md).
