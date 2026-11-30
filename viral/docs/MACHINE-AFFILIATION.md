# Machine d'affiliation autonome — cerveau, agents, suivi Systeme.io, tests A/B

Complète `USINE-VIDEO.md` (fabrication des vidéos) et `AUDIT.md` (connexions). Tout ce qui est décrit ici est
dans le code et testé (`tests/machine.test.ts`, `tests/remote.test.ts`).

## Le cerveau central et ses 12 agents

Un passage (`npm run viral -- brain:run`) lit le journal commun (table `agent_runs`) et la base, puis fait
travailler les agents dans cet ordre :

| Agent | Ce qu'il fait | Écrit dans |
|---|---|---|
| Analytics | relit chez Zernio les vidéos parties (lien réel, heure, ou raison d'un échec) et leurs statistiques | `schedule`, `posts` |
| Affiliate Marketing | lien de bio de chaque compte et identifiant de chaque vidéo (sub-ID), clics des liens Zernio | `affiliate_links`, `affiliate_events` |
| Competitor Research | importe les exports déposés dans `var/imports` (Firecrawl, Metricool, Zernio) | `posts`, motifs |
| Viral Trend | sujets, accroches et hashtags qui montent | `trends` |
| Optimization | classe les vidéos, décide les tests A/B mûrs, met à jour l'apprentissage | `slideshows.perf_tier`, `experiments` |
| Script Writer · Video Director · Voice Generation · Music Selection · Video Editor · Quality Control | les six étapes de la fabrication, chacune notée dans le journal | projet vidéo, MP4, contrôle |
| Publishing | programme les vidéos approuvées et les confie aux réseaux | `schedule` |

La tâche planifiée de chaque matin (`scripts/daily.sh`) lance un passage complet. Elle parle avec la voix du compte
(Estelle) ou ne fabrique rien : si la voix ne s'installe pas ce matin-là, aucune autre voix ne la remplace
(`VIRAL_VOICE_STRICT=1`), la tâche finit en `RESULTAT=ECHEC` et dit pourquoi.

## Autopilote et STOP global

- `autopilot:set --enabled true --per-day 1 [--accounts …] [--formats …] [--durations 30,45] [--budget-day 0] [--budget-month 0] [--ab true] [--winners true] [--objective ventes]`
- Budget 0 € = fournisseurs gratuits uniquement (voix locales, banques sous licence, moteur 3D local). Les dépenses viennent des appels enregistrés, jamais d'une estimation.
- Aucune vidéo n'est fabriquée pour un compte dont le calendrier est plein sur 14 jours (plafonds du compte : par jour, sur 7 jours glissants, écart minimal).
- `control:stop [--reason …]` : plus aucune nouvelle tâche (usine, envois, cerveau) ; les posts déjà confiés à Zernio et pas encore partis sont annulés chez Zernio (quota d'envoi remboursé) et gardés ici, prêts à repartir. Les posts confiés à Metricool sont listés : une session Claude avec le connecteur Metricool les passe en brouillon.
- `control:resume` : les publications suspendues reviennent à leur heure si elle est encore libre, sinon au prochain créneau.
- Les mêmes boutons sont sur la page **Autopilote** du tableau de bord.

## Suivi affilié Systeme.io (60 % sur les commandes éligibles)

Vérifié sur les pages officielles le 28/11/2026 :

- le lien affilié porte `sa=…` et doit rester sans « www » (help.systeme.io/article/162) ;
- un sub-ID `&sub=…` sépare clics et conversions par source dans le tableau de bord affilié (systeme.io/glossary/affiliate-link) ;
- les affiliés lisent clics, filleuls, ventes et commissions dans ce tableau de bord : il n'y a pas d'API publique pour eux (l'API publique et ses webhooks « New sale » / « Sale canceled » ne couvrent que les produits de ton propre compte) ;
- contrat d'affiliation : un filleul n'existe que s'il crée un compte gratuit par ton lien ; une commission n'est acquise qu'après 30 jours sans remboursement ; tes propres achats ne comptent pas.

Ce que fait la machine :

1. **Liens** : `affiliate:links` donne le lien à mettre dans la bio de chaque compte (`sub=tt-12eure21`, `yt-zzetu`, `ig-12eu125`, `th-12eu125`). Chaque vidéo reçoit aussi son identifiant (`sub=v-…`), utilisable là où un lien est cliquable dans la publication (Threads, page de lien en bio).
2. **Chiffres réels** : import d'un export CSV du tableau de bord (`affiliate:import`), saisie (`affiliate:record` ou la page **Suivi affilié**), clics des boutons SmartLink Metricool (`affiliate:smartlinks`), clics des liens suivis Zernio (`affiliate:zernio-links --site <url>` puis `affiliate:sync`). Une même source de clics n'est jamais additionnée à une autre.
3. **Rapport** (`affiliate:report`) par plateforme, compte, vidéo et campagne, avec le niveau d'attribution réel : « compte » pour un lien de bio, « vidéo » seulement quand le lien propre de la vidéo a servi. Sans donnée importée, le tableau de bord affiche « — », jamais 0.

## Tests A/B

- `ab:create <vidéo validée> [--dims hook,narration,montage,musique,cta]` crée une variante par critère (A accroche, B narration, C montage, D musique, E appel à l'action). Chaque variante est une nouvelle vidéo : nouvelle voix, nouveau rendu, nouveau contrôle, programmée comme les autres.
- Décision (`ab:evaluate`) seulement quand chaque variante est publiée depuis 48 h et a 300 vues : comparaison bayésienne du taux de visionnage complet (ou des interactions par vue), gagnante si P(meilleure) ≥ 95 %. Après 21 jours sans écart net : « sans gagnant ».
- L'autopilote lance un test (accroche et appel à l'action) quand un compte a de la place pour ses variantes.

## Vidéos gagnantes

`tiers:classify` classe chaque vidéo publiée face aux autres vidéos **du même compte** (vues relatives, rétention, interactions, clics de son lien) : en test (moins de 48 h ou 100 vues), faible, moyenne, prometteuse, élevée, meilleure. `winners` donne ce qui fait leur force (accroche, storytelling, montage, musique, voix, durée) ; l'autopilote produit de nouvelles vidéos originales dans ces formats. Aucune vidéo n'est republiée telle quelle. Un score n'est jamais une garantie de viralité.

## Campagnes

`campaign:create --name … --objective ventes|clics|vues|abonnes [--category educatif|decouverte|probleme|demonstration|comparatif|explicatif|conversion]`, `campaign:assign <campagne> <vidéo…>`, `campaign:list`, `campaign:categories` (quel type de contenu amène réellement des clics et des ventes).

## Tableau de bord

Vue d'ensemble · Autopilote · Comptes connectés · Veille concurrentielle · Tendances virales · Générateur vidéo · Bibliothèque vidéo · Audio Studio · Campagnes · Suivi affilié · Tests A/B · Vidéos gagnantes · Publication automatique · Calendrier · Analytics · Modèles IA · Intégrations · Paramètres (et les pages carrousels).

## Limites connues

- Clics et ventes par vidéo : TikTok, Instagram et les Shorts n'ont pas de lien cliquable dans la publication ; l'attribution y est par compte (lien de bio), sauf page de lien en bio par publication (SmartLink Metricool, à créer dans Metricool).
- Les bios ne se modifient pas par API : les liens de `affiliate:links` sont à coller une fois dans chaque bio.
- Aucune intégration nommée « Tricore » ou « Stoleez » n'existe dans cet environnement (voir `AUDIT.md`).
