# Viral Video Intelligence Engine

Depuis le 29/11/2026, la machine ne fabrique plus de carrousels ni de « diaporamas » : **chaque nouvelle vidéo est
une vraie vidéo verticale**, montée plan par plan, dans une **composition obligatoire en 6 temps** (depuis le
30/11/2026 ; elle remplace les 7 temps du 29/11). Ce document dit ce qui est réellement opérationnel, comment s'en
servir, et ce qui ne l'est pas (et pourquoi).

## 1. La composition obligatoire (toutes les nouvelles vidéos)

| # | Partie | Rôle | Exemple produit par la machine | Durée indicative |
|---|---|---|---|---|
| 1 | L'accroche | attirer immédiatement l'attention : une **question**, une **surprise** (fait vérifié), une **affirmation intrigante** ou une **situation inattendue** | « Imagine : des visiteurs tous les jours, et aucune vente. » | 0 à 3 s |
| 2 | Donner envie de continuer | une information qui donne envie de connaître la suite, souvent en contraste « Et pourtant… » | « Et pourtant, ça se corrige. Je te montre comment. » | 3 à 6 s |
| 3 | Apporter de la valeur | expliquer, raconter (personnage fictif **annoncé comme tel** ou situation « Imagine… »), démontrer ou présenter : étapes, erreurs et corrections, idées reçues, avant / après, faits vérifiés ; un nouveau plan toutes les 1,5 à 3 s | « Erreur 1 : … » | selon le contenu |
| 4 | La révélation | l'information la plus intéressante : la réponse à l'accroche, avec la **démonstration animée** du sujet (tunnel, flux d'automatisation, boîte de réception, modules…) quand il en a une | « La clé : on achète plus facilement à quelqu'un qu'on connaît déjà. » | selon le contenu |
| 5 | Présenter la solution | Systeme.io introduit naturellement, **avec le besoin auquel il répond**, seulement avec des faits vérifiés (`data/facts/`) | « Pour construire ton tunnel de vente, tu peux utiliser Systeme.io : tu crées tes tunnels à partir de modèles. » | selon le contenu |
| 6 | L'appel à l'action | inviter clairement à consulter le lien en bio pour découvrir le produit (« sur ma chaîne » pour YouTube) ; mention « Publicité » à l'écran | « Pour découvrir Systeme.io, consulte le lien dans ma bio. » | fin |

Le contrôle qualité **refuse** une vidéo à qui il manque une partie, dont les parties sont dans le désordre, dont la
solution ne s'appuie sur aucun fait vérifié ou ne nomme pas le produit, dont l'appel à l'action n'invite pas à
consulter le lien, ou qui serait faite uniquement d'images fixes.

**Accroches honnêtes.** L'exemple « Personne ne te parle de cette méthode… » affirme quelque chose que personne n'a
mesuré : la machine garde le style (accroche intrigante, puis « Et pourtant… ») sans l'affirmation invérifiable.
Les tournures « personne ne te parle de… », « la plupart des gens… », « tout le monde… », « ça change tout »,
« complètement » sont refusées dans l'accroche et dans la partie 2.

Les textes viennent de la bibliothèque vérifiée (15 sujets) et de tournures originales écrites pour cette
composition : **184 concepts honnêtes** (sujet × angle × type d'accroche) à 45 s. Aucun chiffre inventé, aucun texte de
concurrent. Un concept déjà fait par un compte n'y est jamais refait. Les vidéos écrites en 7 temps restent lisibles
(l'histoire compte dans la valeur, la réponse dans la révélation, le passage au produit dans la solution) ; le
contrôle qualité les signale pour qu'elles soient recomposées avant toute nouvelle publication.

## 2. Le moteur cinéma (montage)

- **Plusieurs plans par partie** : un nouveau plan toutes les 1,5 à 3 s selon la partie et le rythme (calme,
  normal, dynamique), coupes posées sur le début d'un mot.
- **Plans vidéo plein écran** (Pixabay, licence vérifiée, usage commercial) : il faut d'abord que *tous* les mots de
  la recherche soient dans les étiquettes du plan ; armes, armée, religion, drapeaux, fonds verts, logos de réseaux,
  images de richesse sont exclus ; aucune personne filmée pendant la solution ni l'appel à l'action.
- **Mouvements de caméra** sur chaque plan : avancée, recul, panoramiques, bascules, dérive.
- **Transitions** : coupe sur le mot, filé (whip), zoom traversant, flash, glitch, poussée, fondu, flare de lumière,
  chacune avec son effet sonore.
- **Animations (motion design)** : tunnel de vente, flux d'automatisation, boîte de réception, liste qui se coche,
  avant / après en écran partagé, page qui se construit, modules de formation, réseau des fonctions.
- **Démonstration du produit** : la vraie page des tarifs (capture officielle datée) dans une fenêtre de navigateur,
  défilement, zoom sur la formule, cadre rouge sur le prix, curseur qui clique.
- **Titres animés** pour l'accroche, la révélation et l'appel à l'action, **sous-titres dynamiques** (le mot dit s'allume en blanc), mention
  « Publicité » et pseudo à l'écran tout le temps, grain, vignette, étalonnage par ambiance (nuit, chaud, clair,
  froid, contraste).
- **Son** : voix Estelle (Pocket TTS, licence commerciale), musique originale composée sur les coupes, effets
  synthétisés, baisse automatique sous la voix, -14 LUFS.

Mesures relevées sur chaque vidéo : nombre de plans, plans par 10 s, part de vidéo filmée, part d'animation, part de
capture, plan le plus long. Il faut au moins 60 % du temps en vidéo ou en animation, et 25 % au plus de capture.

## 3. Analyse, catégories et scores

`engine:classify` fait une fiche par vidéo analysée (les nôtres et les vidéos publiques des concurrents) :
URL, plateforme, compte, date, durée, vues, likes, commentaires, partages, enregistrements, engagement, sujet, accroche,
structure, montage, musique, voix, appel à l'action.

- **Catégories** (plusieurs possibles) : A virale (≥ 3 fois la médiane de son propre compte, il faut au moins 3
  vidéos de ce compte), B forte rétention, C fort engagement, D commerciale (clics ou ventes sur son propre lien),
  E prometteuse, F faible, G à reproduire créativement (ses **mécanismes**, jamais ses textes ni ses images).
- **8 scores sur 100** : Hook, Rétention, Engagement, Storytelling, Qualité visuelle, Qualité audio, Conversion,
  Potentiel commercial. Chacun dit sur quoi il repose : « mesuré » (statistiques des réseaux, contrôle qualité,
  événements affiliés) ou « estimé » (script, transcription, motifs de la niche). Une donnée absente reste absente :
  la rétention des concurrents n'est pas publique, leurs vidéos ne sont jamais téléchargées.
- **Score global** : moyenne pondérée des scores existants, avec sa confiance et la liste de ce qui manque.
- **Comparaisons** : même compte, durée comparable, même plateforme, même période (±15 jours), même sujet.

Volume : la collecte passe par des sources autorisées (Firecrawl / ScrapeCreators, exports Metricool et Zernio).
À ce jour **149 vidéos** sont analysées (60 de concurrents). Les 50 000 visées demandent davantage de crédits
Firecrawl ou des clés officielles (YouTube Data API), voir `MISE-EN-PRODUCTION.md`.

## 4. Gagnantes, réplication, tests A/B

- `winners:detect` : WINNER, HIGH POTENTIAL, PROMISING, TESTING, LOW PERFORMANCE, INSUFFICIENT DATA. **Jamais sur
  les vues seules** : rétention, visionnage moyen et complet, partages, commentaires, clics, conversions et
  commissions, comparés aux autres vidéos du même compte ; au moins 100 vues et 24 h, décision au volume habituel
  du compte (100 à 300 vues) et 72 h, ou après 14 jours. Une gagnante doit avoir au moins deux signaux autres que
  les vues dans le meilleur quart.
- **Bibliothèque des gagnantes** : toute vidéo passée WINNER ou HIGH POTENTIAL y reste, avec son historique.
- `winners:replicate <vidéo>` : nouveaux concepts originaux qui reprennent ses mécanismes (type d'accroche, angle)
  sur d'autres sujets, produits comme de nouvelles vidéos. Jamais une vidéo de concurrent republiée.
- **Tests A/B** (`ab:create <vidéo>`) : A accroche directe, B accroche en question, C information surprenante,
  D montage plus dynamique, E autre narration. **Une seule chose change** par variante ; les versions d'un même test
  partent à au moins 48 h d'écart ; décision seulement avec assez de vues et de temps (probabilité ≥ 95 %).

## 5. Commerce (Systeme.io)

Chaque vidéo a son identifiant, son compte, sa plateforme, sa campagne, son lien suivi (`sub=v-…`), ses clics,
inscriptions, ventes et commissions confirmées, son coût de production (appels payants enregistrés, 0 € aujourd'hui)
et ses dépenses publicitaires (`ads:spend`). `commerce:rankings` donne les 6 classements (vues, rétention,
engagement, clics, ventes, commissions) et le classement commercial **net des coûts**, avec le coût par conversion.
Sans données importées du tableau de bord affilié, tout reste « — » : rien n'est jamais mis à 0 ni inventé.

## 6. Autopilote (13 étapes) et publication

`brain:run` (lancé chaque matin par la tâche planifiée) : 1 concurrents, 2 tendances, 3 opportunités, 4 concepts,
5 production, 6 qualité, 7 tests, 8 publication selon les autorisations, 9 statistiques, 10 classement,
11 gagnantes, 12 nouvelles variantes, 13 optimisation commerciale.

Garde-fous : STOP global (`control:stop` / `control:resume`), budget (0 € = moteurs gratuits seulement),
**plafond de générations** (6 par jour, 120 par mois par défaut), **plafond de publications** (8 par jour au total,
plus les plafonds de chaque compte), **validation manuelle** possible pour toutes les vidéos
(`autopilot:set --validation true`) ou compte par compte, historique complet (journal des agents) et **alertes**
(`alerts`, page Moteur viral) à chaque erreur.

## 7. Commandes

```bash
npm run viral -- composition                      # les 6 temps
npm run viral -- concepts --account tiktok-12eure21 --quantity 10      # aperçu des prochains concepts
npm run viral -- video:concept --account tiktok-12eure21 --produce     # une vidéo complète
npm run viral -- factory:run --account tiktok-12eure21 --quantity 25   # un lot (10, 25, 50, 100, 250…)
npm run viral -- storyboard <vidéo>               # concept, script, plans, prompts visuels, son
npm run viral -- engines --live                   # moteurs vidéo et voix réellement opérationnels
npm run viral -- engine:classify                  # fiches, catégories, scores
npm run viral -- winners:detect · winners:library · winners:replicate <vidéo>
npm run viral -- ab:create <vidéo>                # variantes A à E
npm run viral -- commerce:rankings · ads:spend --video <id> --amount 5 --day 2026-12-01 --source "facture"
npm run viral -- alerts · alerts:ack all
```

Tableau de bord : pages **Moteur viral**, **Classements** (général, commercial, créatif) et **Bibliothèque des
gagnantes** (lecteur, script, storyboard, statistiques, historique, variantes, tests).

## 8. Test réel de bout en bout (29/11/2026, refait en 6 temps le 30/11/2026)

| Étape | Résultat |
|---|---|
| Référence analysée | TikTok public de la niche (tunnel de vente, 40,6 s, 7 673 vues, 215 commentaires, 386 enregistrements, 22 interactions pondérées pour 100 vues) lu par Firecrawl / ScrapeCreators, jamais téléchargé ; catégories C (fort engagement) et G (à reproduire) ; mécanismes : promesse de tutoriel, appel à commenter, voix dès la première image |
| 3 concepts originaux en 6 temps | **Automatisation · méthode · situation inattendue** : « Imagine : chaque inscrit attend son cadeau, envoyé à la main. » → « Et pourtant, ça se corrige. Je te montre comment. » → 3 étapes → « La clé : automatise d'abord ce que tu répètes chaque jour… » (animation du flux d'inscription) → « Pour automatiser tout ça, tu peux utiliser Systeme.io : il propose des règles d'automatisation et des workflows. » → « Pour découvrir Systeme.io, consulte le lien dans ma bio. » ; **Liste e-mail · erreurs · affirmation intrigante** : « Une liste, ça s'entretient. » → « Ça paraît évident. Et pourtant, ça peut changer ta façon d'écrire à ta liste. » → exemple fictif annoncé (Sarah) et 2 erreurs → révélation avec l'animation de la boîte de réception → besoin « écrire à ta liste » ; **Plan gratuit · faits vérifiés · surprise** : « Systeme.io a un plan à 0 €, sans carte bancaire. » → « Ça paraît trop beau. Et pourtant, c'est vérifié sur le site officiel. » → 2 faits vérifiés → besoin « vendre en ligne » |
| Recomposition sur place | les 3 projets du 29/11 gardent leurs identifiants et leurs liens suivis (`sub=v-…`) ; rien n'était programmé ni publié |
| 3 vidéos MP4 | 37,6 s, 35,3 s et 28,9 s ; 1080×1920, 30 images/s, H.264 / AAC, -14 LUFS ; 12 à 15 plans (3,7 à 4,3 par 10 s), 67 à 77 % de vidéo filmée, 9 à 19 % d'animation, 9 à 17 % de démonstration du produit, plan le plus long 5,1 s ; voix Estelle, musique originale, effets |
| Contrôle qualité | réussi : 100, 96 et 96 sur 100 (composition en 6 temps, mouvement, synchronisation, droits, mention « Publicité ») ; remarques : 3 à 4 sous-titres affichés moins de 0,25 s |
| Relecture image par image | au premier passage, des plans d'archive hors sujet (écran « Encrypting », écran de BIOS, horloge « Made in China », logo Apple, bougie, écriture en anglais sur des chiens) : le choix des plans exclut désormais l'imagerie de piratage, les écrans de code et les marques, exige les mots de la recherche parmi les étiquettes principales du plan et essaie la recherche du storyboard avant les plans génériques ; les 3 vidéos ont été refaites |
| Classement | qualité avant publication 99, 90 et 99 ; storytelling 6/6 parties ; aucun score global ni catégorie de performance tant qu'aucune statistique réelle n'existe |
| Publication préparée | vidéos approuvées, rien n'a été programmé ni publié pendant le test |
| Intégrations (29/11) | Zernio : 2 comptes sains (TikTok, YouTube) ; Metricool : marque connectée (Instagram, Threads, TikTok, YouTube) ; Pixabay et 20 voix locales opérationnels |
| Suivi commercial | un lien suivi par vidéo (`sub=v-…`), lignes commerciales créées, « aucune donnée » tant que l'export du tableau de bord affilié n'est pas importé |

## 8 bis. Diagnostic du 30/11/2026 : pourquoi les vidéos plafonnaient à 300 vues

Mesures réelles de Zernio sur 19 vidéos TikTok (courbe de rétention seconde par seconde) :

| Mesure | Valeur |
|---|---|
| Vues | 17 vidéos entre 205 et 284 (le groupe test de TikTok), une à 5, une en cours |
| Spectateurs partis dès la 1re seconde | 29 à 57 % |
| Partis avant la 3e seconde | 74 à 90 % |
| Temps moyen regardé | 1,8 à 3,4 s pour des vidéos de 20 à 42 s |
| Commentaires, partages | 0 |
| Origine des vues | 90 à 100 % fil « Pour toi » ; abonnés 2 à 9 % des vues (8 956 abonnés, en légère baisse) |

Causes vues dans les vidéos publiées : première image noire ou presque (badge « Publicité » seul), puis texte fixe
sur fond noir ; une vidéo publiée le 28/11 montrait un véhicule militaire armé (plan d'archive mal étiqueté) et n'a
fait que 5 vues — supprimée de TikTok par l'utilisatrice ; 29 vidéos en attente avaient des plans hors ton (marques,
écrans de code, château). Les sujets « tarifs / formules » ne retiennent ni mieux ni moins bien que les autres (10 à
26 % encore là à 3 s partout) : le problème est la première seconde, pas le sujet. La déclaration commerciale n'est pas
en cause (réglage « partenariat de marque » de TikTok actif ; TikTok indique qu'il ne change pas la recommandation).

Concurrents (60 vidéos, 50 comptes de la niche) : médiane 492 vues pour les vidéos publiées depuis octobre 2026, 513
pour les comptes de moins de 2 000 abonnés ; « lien en bio » dans la légende : médiane 243 vues (un compte de 359 000
abonnés y plafonne aussi) ; « commente X » : médiane 7 673 vues (4 vidéos) ; comparaisons : médiane 7 742 (3 vidéos)
— de petits échantillons, des pistes à tester.

Mesures prises le 30/11/2026 (accord de l'utilisatrice) : ancienne file retirée (37 publications Zernio annulées, dont 1
créée le matin même par la tâche automatique ; 19 Instagram en brouillon chez Metricool) ; accroche lisible dès l'image 0 ; 1 vidéo TikTok par jour ; relecture image
par image de chaque vidéo avant programmation, avec `data/assets/plans-refuses.json` (plans refusés), exclusion des
marques, des enfants (étiquettes « devoirs » et « salle de classe » comprises), de l'imagerie de piratage et des
images brouillées (VHS, glitch) ; cartes comparatives qui montrent chacune leur propre texte et
listes d'erreurs ou d'idées reçues marquées ✕ (jamais ✓) ; démonstration du produit sans prix entouré quand la vidéo parle
d'une formule payante. Indicateur à suivre : la part de spectateurs encore là à 3 s (objectif : plus de 40 %).

## 9. Ce qui n'est pas opérationnel (et pourquoi)

| Élément | État | Raison |
|---|---|---|
| Plans générés par IA (Veo, Runway) | non configuré | payants, aucune clé ; le budget est à 0 € : jamais appelés, les prompts visuels du storyboard restent prêts |
| Voix ElevenLabs | non utilisée | le plan gratuit interdit l'usage commercial |
| Voix Google | non utilisée | facturation Google requise |
| Rétention des concurrents | impossible | non publique ; leurs vidéos ne sont jamais téléchargées |
| Clics par vidéo sur TikTok / Reels / Shorts | partiel | pas de lien cliquable dans ces publications : attribution au compte (lien de bio) sauf lien propre à la vidéo (SmartLink, page de lien) |
| Ventes et commissions Systeme.io | import manuel | pas d'API publique pour les affiliés : export CSV du tableau de bord ou saisie |
| 50 000 vidéos analysées | partiel | limité par les crédits Firecrawl et l'absence de clé YouTube Data API |
| Vidéos programmées avant le 29/11 | ancien moteur | les 60 publications déjà programmées (27 TikTok, 14 YouTube, 19 Instagram) gardent leur montage ; les nouvelles suivent la composition en 6 temps |
