# MonPleinElec (v2)

Comparateur de coût de recharge pour grands trajets en véhicule électrique (France).

Promesse : « Avant mon grand trajet, je sais quels opérateurs ou abonnements choisir pour payer mes recharges le moins cher possible. »

## Statut

Refonte complète. Phases 0 à 3 livrées (cadrage, données, moteur, routage + carte + API).
Voir le cahier des charges : `../docs/CDC_v2_technique.md`.
L'ancienne application (`../webapp`) est conservée pour référence uniquement.

## Stack

- Next.js 16 (App Router, Turbopack) + TypeScript strict
- Zod (validation des données et des entrées API)
- Vitest (tests unitaires du moteur `src/core/`)
- OpenRouteService (routage réel) via `api.heigit.org`
- MapLibre GL (carte, tuiles OpenStreetMap)
- PostgreSQL + PostGIS : à venir (remplacera le chargement JSON des stations)

## Démarrage

```bash
npm install
cp .env.example .env.local   # renseigner ORS_API_KEY
npm run import:stations      # génère data/stations.json depuis le CSV ODRE
npm run dev
```

Ouvrir http://localhost:3000.

> **Important — URL ORS** : `api.openrouteservice.org` a été fermé le 24/11/2026.
> Le service est désormais sur `api.heigit.org` (directions `/openrouteservice/v2`,
> géocodage `/pelias/v1`). La clé API reste la même. Voir `ORS_BASE_URL`.

## Scripts

| Script                    | Rôle                                                 |
| ------------------------- | ---------------------------------------------------- |
| `npm run dev`             | Serveur de développement                             |
| `npm run build`           | Build de production                                  |
| `npm run lint`            | ESLint                                               |
| `npm run format`          | Prettier (écriture)                                  |
| `npm run typecheck`       | Vérification TypeScript                              |
| `npm test`                | Tests unitaires (Vitest)                             |
| `npm run validate:data`   | Validation Zod des données versionnées               |
| `npm run import:stations` | Import ODRE nettoyé → `data/stations.json` + rapport |
| `npm run scan:operators`  | Analyse des opérateurs bruts du CSV                  |
| `npm run smoke:estimate`  | Fumée moteur sur corridor synthétique                |
| `npm run smoke:route`     | Fumée bout-en-bout avec ORS réel (clé requise)       |

## API v1

| Méthode | Route                     | Rôle                                     |
| ------- | ------------------------- | ---------------------------------------- |
| POST    | `/api/v1/routes/estimate` | Calcul des scénarios pour un trajet      |
| GET     | `/api/v1/vehicles`        | Liste des véhicules                      |
| GET     | `/api/v1/vehicles/{id}`   | Détail d'un véhicule (courbe de charge)  |
| GET     | `/api/v1/operators`       | Opérateurs et offres tarifaires          |
| GET     | `/api/v1/meta`            | Fraîcheur des données, version du moteur |

Erreurs au format `application/problem+json` (RFC 9457).

## Structure

```
src/
  app/          pages et API Next.js
  core/         moteur de calcul pur (énergie, charge, coûts, scénarios, géométrie)
  lib/          accès données, routage (provider + ORS)
  components/   UI (TripPlanner, RouteMap)
data/
  vehicles/     fiches véhicules sourcées
  pricing/      tarifs opérateurs sourcés + règles de saisie
  operators/    fiches, alias, exceptions documentées
scripts/        import, validation, fumée
tests/unit/     tests du moteur et des données
```

Le moteur `src/core/` n'a aucune dépendance à Next.js, à la base de données ou au réseau : il est testable seul.

## Données

- Bornes : consolidation ODRE IRVE statique, importée et nettoyée (9 266 stations DC ≥ 100 kW CCS).
- Deux anomalies de la source corrigées via des exceptions documentées : Electra (accès),
  IZIVIA FAST / McDonald's (connecteur). Voir `data/operators/*-overrides.json`.
- Tarifs : saisie manuelle sourcée, statut `confirmed` / `estimated`. Voir `data/pricing/README.md`.

## Licence

AGPL-3.0-only. Voir `LICENSE`.
