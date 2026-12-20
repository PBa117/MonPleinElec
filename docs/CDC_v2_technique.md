# MonPleinElec — Cahier des charges v2 (technique)

Version : 2.0 (brouillon)
Statut : à valider avant développement
Base fonctionnelle : `MonPleinElec_CDC_Professionnel.md` (MVP v1)

---

## 1. Objet

Refonte complète de MonPleinElec en un outil web professionnel, open source, déployable et utilisable par une large communauté de conducteurs de véhicules électriques (VE) en France.

Promesse produit (inchangée) : « Avant mon grand trajet, je sais quels opérateurs ou abonnements choisir pour payer mes recharges le moins cher possible. »

## 2. Priorités validées

1. **Accessibilité et mobile** : responsive, conforme RGAA / WCAG 2.1 AA, utilisable sur smartphone en bord de route.
2. **Données ouvertes à jour** : import automatique et versionné des bornes (ODRE) et des tarifs.
3. **Multilingue** : français et anglais au minimum, architecture i18n dès le départ.
4. **Réimport propre** : toutes les données sont reconstruites depuis les sources, avec nettoyage ; la base SQLite actuelle et les JSON existants ne sont pas réutilisés tels quels.

## 3. Constats sur l'existant (à corriger dans la refonte)

Analyse du code actuel (`webapp/src/lib/calculator.ts`, routes API) :

| Constat | Impact | Correction v2 |
|---|---|---|
| Consommation calculée sur la seule consommation autoroute | Surestimation de l'énergie en ville / route | Répartition ville / route / autoroute par segment (§6.2) |
| `duration_min` de l'itinéraire pris comme base de temps, sans modèle de vitesse | Temps de trajet peu fiable | Temps par segment selon le type de route |
| Détour non calculé (seule la distance le long de la route est utilisée) | Règle RG-002 non respectée | Calcul de détour réel (aller-retour sur la route vers la borne) |
| Filtre des bornes par `operator` textuel (`includes`) | Opérateurs mal rattachés | Table de normalisation des opérateurs (§7.3) |
| Puissance de borne et connecteur non filtrés | Bornes AC ou < 100 kW possibles | Filtre strict RG-001 |
| Charge forcée à 15 min minimum et plafond 85 % sans cohérence avec la courbe | Coûts et temps biaisés | Moteur de charge par tranches de SOC (§6.5) |
| Temps fixe par arrêt à 5 min en dur | Non conforme à 10.8 (3 min) | Paramètre configurable, 3 min par défaut |
| Fallback de prix à 0,60 €/kWh en dur, « temps de pénalité » arbitraire | Résultats non fiables | Données manquantes signalées, pas de valeur inventée |
| Scénarios « un opérateur » seulement, pas de scénarios à deux opérateurs | Non conforme à RG-004 | Génération des combinaisons (§6.4) |
| Pas de tests, pas de jeu de trajets de référence | Non vérifiable | Tests unitaires et jeu de référence (§10) |
| Clés et chemins de fichiers en dur (`process.cwd()`) | Déploiement fragile | Configuration par variables d'environnement |

## 4. Périmètre

### 4.1 Inclus (MVP v2)
- Trajet aller simple ou aller-retour en France métropolitaine (Corse incluse, DOM exclus en v2).
- Sélection véhicule (marque / modèle / variante) avec courbe de charge.
- Batteries de départ aller et retour, SOC minimal d'arrivée.
- Calcul d'itinéraire, distance par type de route, temps hors recharge.
- Bornes DC ≥ 100 kW, connecteur CCS, ouvertes au public, détour ≤ 5 min.
- Scénarios 1 opérateur, 2 opérateurs, sans abonnement.
- Coût total avec abonnements comptés une seule fois.
- Temps de recharge via courbe véhicule, temps total VE.
- Référence thermique (6,5 L/100 km, 1,85 €/L par défaut, paramétrables).
- Détail par arrêt, carte, mentions de prudence et hypothèses visibles.
- Interface FR / EN, responsive, accessible.
- Import automatique ODRE et tarifs versionnés.

### 4.2 Exclu
Identique au CDC v1 (§5.2) : temps réel, réservation, paiement, comptes utilisateurs, historique, météo, trafic, péages, application native, recharge AC, recharge à domicile.

## 5. Architecture

### 5.1 Stack
- **Framework** : Next.js (version actuelle, App Router) + TypeScript en mode strict.
- **Validation** : Zod (schémas partagés entrée API / données).
- **Base** : PostgreSQL avec PostGIS (requêtes géographiques le long d'un itinéraire). SQLite reste envisageable pour le développement local uniquement.
- **Cartes** : MapLibre GL + tuiles OpenStreetMap / fournisseur libre configurable.
- **Itinéraire** : OpenRouteService au démarrage, abstrait derrière une interface `RoutingProvider` (migration possible vers OSRM auto-hébergé).
- **i18n** : next-intl (ou équivalent), messages en `fr` et `en`, aucune chaîne en dur dans les composants.
- **Tests** : Vitest (unitaires du moteur), Playwright (parcours E2E et accessibilité via axe-core).
- **Qualité** : ESLint, Prettier, TypeScript `strict`, CI sur chaque pull request.
- **Déploiement** : VPS européen, Docker Compose (application, PostgreSQL/PostGIS, import planifié, proxy HTTPS), configuration par variables d'environnement.

### 5.2 Découpage logique
```
src/
  app/[locale]/...        pages (accueil, résultats, détail, à propos, mentions)
  app/api/...             API versionnée (/api/v1/...)
  core/                   moteur de calcul pur (aucune dépendance Next/DB)
    energy/               énergie, SOC, courbes de charge
    routing/              détour, segmentation ville/route/autoroute
    scenarios/            génération et classement des scénarios
    cost/                 coûts recharge, abonnements, thermique
  data/                   accès base, repositories
  ingest/                 imports ODRE, tarifs, véhicules (scripts + job)
  i18n/                   messages fr / en
  components/             UI accessible
tests/
  unit/, e2e/, fixtures/  jeux de trajets de référence
```

Principe : le moteur `core/` est une bibliothèque pure, testable sans réseau ni base.

## 6. Règles de calcul (reprises et précisées)

### 6.1 Énergie
`E = Σ (d_segment × conso_segment / 100)` avec `segment ∈ {ville, route, autoroute}`.
Les distances par type de route sont estimées à partir des attributs de l'itinéraire (classes de routes). Une estimation par défaut est documentée si l'attribut manque.

### 6.2 SOC et besoin de recharge
- Énergie disponible = capacité utile × SOC départ.
- Énergie minimale d'arrivée = capacité utile × SOC minimal.
- Une recharge est nécessaire si l'énergie du trajet dépasse l'énergie utilisable.

### 6.3 Temps de recharge et fenêtre de charge efficace
- Puissance effective = min(puissance borne, puissance véhicule au SOC courant).
- Intégration par tranches de SOC (pas de 1 %) sur la courbe interpolée linéairement.
- **Stratégie « sweet spot » (décision utilisateur)** : on vise une arrivée aux bornes proche de la réserve (SOC minimal d'arrivée, 15 % par défaut) et un départ plafonné à **75 %** (`maxChargeSoc`, paramétrable). La puissance de charge s'effondre au-delà de ~75 % de SOC ; charger par tranches 15 % → 75 % garde chaque session dans la zone de forte puissance et minimise le temps de recharge total, au prix d'arrêts un peu plus nombreux. Remplace le plafond de 85 % de RG-009 (CDC v1).
- Cible de charge = min(plafond 75 %, besoin pour atteindre la destination avec le SOC minimal) : jamais de surcharge au-delà du nécessaire.
- Compromis mesuré (Paris–Biarritz A/R, Scénic) : plafond 75 % vs 85 % → environ −14 min de recharge, +1,6 € (SOC final légèrement plus élevé). Le temps est prioritaire.

### 6.4 Scénarios
- Scénarios 1 opérateur, 2 opérateurs (combinaisons de deux opérateurs présents sur le trajet), sans abonnement (opérateurs sans abonnement uniquement, présentés séparément).
- Choix de borne : scénario 1 opérateur → borne admissible la plus lointaine (prix uniforme, arrive proche de la réserve) ; scénarios 2 opérateurs et sans abonnement → borne admissible la moins chère.
- Un scénario est **infaisable** s'il n'existe pas de séquence de bornes respectant le SOC minimal.

### 6.5 Coûts
- Coût session = énergie ajoutée (kWh) × prix (€/kWh) + frais à la minute si applicables.
- Coût total VE = Σ recharges + Σ abonnements des opérateurs utilisés (un abonnement compté une seule fois).
- Référence thermique = distance × conso (L/100 km) / 100 × prix carburant.

### 6.6 Temps
`Temps total VE = temps route + temps recharge + temps détour + 3 min × nombre d'arrêts`.

### 6.7 Classement (RG-008)
Tri principal : coût total croissant. Départage : temps total, nombre d'arrêts, détour total, simplicité.

### 6.8 Mentions de prudence
Chaque résultat affiche : date des tarifs, date d'import des bornes, avertissement sur la disponibilité et sur l'estimation.

## 7. Données

### 7.1 Bornes (ODRE)
- Import programmé (quotidien ou hebdomadaire), journalisé.
- Nettoyage : suppression des doublons (identifiant station + point de charge), exclusion des points sans puissance connue, exclusion des points non DC ou < 100 kW, exclusion des points non publics.
- Enregistrement de `source_id`, `last_imported_at`, `import_batch_id`.
- Exceptions d'accès documentées : certains opérateurs publics sont mal qualifiés « Accès réservé » dans la source (cas constaté : Electra, 100 % de ses stations). Une table `data/operators/access-overrides.json` liste les exceptions, avec justification, source et date de revue. Aucune exception sans justification.
- Exceptions de connecteur documentées : les points IZIVIA FAST (McDonald's) sont déclarés « Type 2 uniquement » dans la source alors qu'ils sont équipés de CCS (bornes Delta UFC 200, confirmé par communiqué constructeur). Table `data/operators/connector-overrides.json`, même exigence de justification. Les exceptions appliquées sont comptées dans le rapport d'import.
- En cas d'échec d'import, la dernière version valide reste active et une alerte est levée.

### 7.2 Opérateurs
- Table de normalisation : nom brut → identifiant canonique (ex. « IONITY », « Ionity SAS » → `ionity`).
- Opérateurs non reconnus : classés « autre », exclus des scénarios recommandés, visibles dans un rapport d'import.

### 7.3 Tarifs
- Fichiers JSON versionnés dans le dépôt (un par opérateur) avec `valid_from`, `source_url`, `last_reviewed_at`.
- Statut par offre : `confirmed` (vérifié) ou `estimated` (estimé). Les offres `estimated` sont signalées dans l'UI.
- Validation Zod à chaque build de données ; un tarif invalide bloque la publication.

### 7.4 Véhicules
- Un fichier JSON par modèle/variante, validé par schéma Zod.
- Champs : id, marque, modèle, variante, capacité utile, consommations ville/route/autoroute, connecteur DC, puissance max, courbe de charge, `source`, `last_reviewed_at`.
- Premier lot : Renault Mégane E-Tech 60 kWh, Renault Scénic E-Tech 87 kWh (CDC v1 §16.1).

## 8. API publique (v1)

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/api/v1/routes/estimate` | Calcul des scénarios (paramètres du CDC v1 §13.1) |
| GET | `/api/v1/vehicles` | Liste des véhicules |
| GET | `/api/v1/vehicles/{id}` | Détail avec courbe de charge |
| GET | `/api/v1/operators` | Opérateurs |
| GET | `/api/v1/operators/{id}/plans` | Offres tarifaires |
| GET | `/api/v1/stations/near-route` | Bornes candidates le long d'un itinéraire |
| GET | `/api/v1/meta` | Dates de mise à jour des données, version du moteur |

Exigences : réponses JSON documentées (OpenAPI), erreurs au format RFC 9457, limitation de débit, cache HTTP sur les ressources statiques, version du moteur dans chaque résultat pour la reproductibilité.

## 9. Interface et accessibilité

- Mobile first ; points de rupture testés (360, 768, 1280 px).
- Conformité RGAA / WCAG 2.1 AA : contrastes, focus visible, navigation clavier, libellés de formulaires, rôles ARIA sur la carte, alternative textuelle à la carte (liste des arrêts).
- Ne pas dépendre de la couleur seule pour distinguer les scénarios.
- Écrans : accueil / saisie, calcul (états de progression annoncés aux lecteurs d'écran), résultats synthétiques, détail d'un scénario, référence thermique, à propos / méthodologie / mentions légales.
- Mode d'emploi court et page « Méthodologie » détaillant les hypothèses.
- Messages d'erreur explicites, dont le cas « trajet infaisable » (CDC v1 §7.2).

## 10. Qualité et tests

- Couverture : 100 % des règles de calcul de §6 couvertes par des tests unitaires.
- Jeu de trajets de référence (au moins 10 : Paris–Biarritz, Lille–Nice, aller simple court, trajet infaisable, etc.) avec résultats attendus validés à la main.
- Tests de non-régression sur le moteur à chaque modification.
- Tests E2E Playwright sur le parcours nominal et le parcours d'erreur.
- Audit axe-core automatisé en CI.
- Tests de performance : calcul d'un aller-retour France complet en moins de 5 s (cible).

## 11. Observabilité et exploitation

- Logs structurés, identifiant de requête.
- Métriques : temps de calcul, taux d'erreur routage, taux d'erreur import, nombre de bornes après filtrage (indicateurs CDC v1 §18).
- Health check et page de statut des données.
- Sauvegarde de la base et procédure de restauration documentée.

## 12. Open source et communauté

- Licence : AGPL-3.0 (décision retenue, voir §16).
- Fichiers : README (FR/EN), CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, CHANGELOG, modèle d'issue et de pull request.
- Documentation des hypothèses de calcul et des sources de données, avec leurs licences (ODRE, OpenStreetMap : mentions obligatoires).
- Processus de contribution des tarifs et des véhicules (fichier JSON + source obligatoire + revue).
- Versionnage sémantique.

## 13. Sécurité et conformité

- Aucune donnée personnelle collectée en v2 (pas de compte, pas de géolocalisation enregistrée).
- Si analytics : outil respectueux de la vie privée, consentement conforme RGPD, ou aucun.
- En-têtes de sécurité (CSP, HSTS), dépendances auditées en CI.
- Validation stricte de toutes les entrées API (coordonnées, SOC bornés 0–100, limites de distance).
- Mentions légales et politique de confidentialité.

## 14. Feuille de route

| Phase | Contenu | Livrable | Statut |
|---|---|---|---|
| 0. Cadrage | Validation de ce document, choix de licence, choix du routeur | CDC v2 validé | Fait |
| 1. Données | Schémas Zod, import ODRE nettoyé, premiers véhicules et tarifs | Base reconstruite + rapport d'import | Fait (9 266 stations, 11 opérateurs, 2 véhicules) |
| 2. Moteur | `core/` : énergie, charge, coûts, scénarios, tests de référence | Moteur testé à 100 % sur les règles | Fait (62 tests, fumée 27 ms sur bornes réelles) |
| 3. Routage et carte | Intégration itinéraire, bornes le long du trajet, carte MapLibre | Parcours trajet → carte | Fait (ORS réel, API v1, carte ; PostGIS à venir) |
| 4. Interface | Écrans FR/EN, responsive, accessibilité | Parcours nominal complet | À faire |
| 5. Durcissement | E2E, audit a11y, performance, observabilité | Bêta publique | À faire |
| 6. Publication | Docker, CI/CD, documentation, dépôt public | Version 1.0 | À faire |

## 15. Backlog technique initial (Phase 0 et 1)

- [x] Valider ce CDC.
- [ ] Créer un compte OpenRouteService et vérifier les quotas.
- [ ] Vérifier la compatibilité ODbL / Licence Ouverte 2.0 avec l'AGPL-3.0.
- [ ] Choisir le VPS et le nom de domaine.
- [x] Initialiser le projet Next.js + TypeScript strict, ESLint, Prettier, Vitest, Playwright. (Playwright à installer en phase 5)
- [x] Définir les schémas Zod : Vehicle, ChargingCurve, Station, Operator, PricingPlan.
- [x] Écrire le script d'import ODRE (téléchargement, nettoyage, rapport, transaction). (Sortie JSON nettoyée ; chargement PostgreSQL/PostGIS en phase 3)
- [x] Créer la table de normalisation des opérateurs. (alias + exceptions d'accès Electra + règle d'enseigne IZIVIA FAST/McDonald's)
- [x] Créer les fichiers véhicules (2) et tarifs (11 opérateurs de CDC v1 §16.2) avec sources. (McDonald's = réseau IZIVIA FAST, opérateur réel identifié)
- [x] Mettre en place la CI (lint, types, tests, build).
- [x] Constituer le jeu de trajets de référence avec résultats validés. (corridors synthétiques sur données réelles ; géométrie réelle ORS en phase 3)

## 16. Décisions

| Sujet | Décision | Conséquences |
|---|---|---|
| Licence | **AGPL-3.0** | Code public obligatoire pour toute version modifiée hébergée. Vérifier la compatibilité ODbL (OpenStreetMap) et Licence Ouverte 2.0 (ODRE) avant publication des données dérivées. |
| Routage | **OpenRouteService** au démarrage, derrière l'interface `RoutingProvider` | **URL migrée** : `api.openrouteservice.org` fermé le 24/11/2026 → `api.heigit.org` (directions `/openrouteservice/v2`, géocodage `/pelias/v1`). Même clé. Migration OSRM auto-hébergé possible selon la charge. |
| Hébergement | **VPS européen avec Docker Compose** (application, PostgreSQL/PostGIS, import planifié, proxy HTTPS) | Coût estimé de 10 à 20 € par mois au démarrage. Déploiement reproductible par la communauté. |
| Tarifs | **Saisie manuelle** dans des fichiers JSON versionnés, avec source, `last_reviewed_at` et alerte au-delà de 3 mois | Pas de scraping. Les contributions externes restent possibles via pull request avec source obligatoire. |

### Points restant à traiter
1. Vérifier les quotas et conditions d'OpenRouteService.
2. Vérifier la compatibilité des licences de données (ODbL, Licence Ouverte 2.0) avec l'AGPL-3.0.
3. Choisir le fournisseur VPS et le nom de domaine.
4. Définir le calendrier de revue des tarifs (ex. mensuel).
5. Langues au-delà de FR/EN, à décider après le lancement.
