# MonPleinElec v2 — État des développements (reprise)

Dernière mise à jour : **28 novembre 2026**
Dépôt de travail : `C:\IA\MonPleinElec\v2` (l'ancien MVP reste intact dans `webapp/`, le CDC technique est dans `docs/CDC_v2_technique.md`).

---

## 1. Avancement global

| Phase | Contenu | Statut |
|---|---|---|
| 0. Cadrage | CDC v2 validé, licence AGPL-3.0, Next.js 16 + TS strict, Vitest, CI | **Fait** |
| 1. Données | Import ODRE nettoyé (9 266 stations), 11 opérateurs, 2 véhicules, validation Zod | **Fait** |
| 2. Moteur | `src/core/` pur (énergie, courbe de charge, fenêtre 15→75 %, coûts, scénarios) | **Fait** |
| 3. Routage, API & UI | OpenRouteService (`api.heigit.org`), API v1, interface moderne + carte MapLibre | **Fait** |
| 4. Multilingue & A11y | i18n FR/EN (`next-intl`), pages Méthodologie / Mentions légales, audit RGAA complet | **À faire** |
| 5. Durcissement | Tests E2E Playwright, audit axe-core automatisé, logs structurés, rate limiting | **À faire** |
| 6. Déploiement & Communauté | Docker Compose, PostgreSQL + PostGIS, import planifié, `CONTRIBUTING.md`, repo Git | **À faire** |

---

## 2. Ce qui est implémenté et fonctionnel

### Moteur de calcul pur (`v2/src/core/`)
- `schemas.ts` : schémas Zod (`vehicleSchema`, `chargingCurveSchema`, `operatorSchema`, `pricingPlanSchema`, `stationSchema`).
- `energy.ts` : consommation segmentée ville / route / autoroute, énergie utilisable, besoin de recharge.
- `charging.ts` : intégration par tranches de 1 % de SOC sur courbe interpolée linéairement (`min(puissance_borne, puissance_véhicule)`).
- `cost.ts` : coût session, abonnements comptés une seule fois par trajet (RG-005), référence thermique.
- `geometry.ts` : Haversine, polyligne cumulée, projection perpendiculaire des bornes sur le tracé.
- `operators.ts` : normalisation des noms bruts ODRE.
- `route.ts` : itinéraire indexé 1D + miroir aller-retour.
- `scenarios.ts` : simulation aller / aller-retour, fenêtre efficace **15 % → 75 %** (`arrivalMinSoc = 15`, `maxChargeSoc = 75`, configurable), gestion de la fenêtre basse en mode multi-opérateurs, scénarios 1 opérateur, 2 opérateurs et sans abonnement, classement coût/temps.

### Données & scripts (`v2/data/`, `v2/scripts/`)
- **Véhicules** (`data/vehicles/`) : `renault-megane-e-tech-60.json`, `renault-scenic-e-tech-87.json` (sourcés EV Database + Renault).
- **Opérateurs & tarifs** (`data/operators/`, `data/pricing/`) : 11 opérateurs (Ionity, Fastned, Electra, Atlante, TotalEnergies, Allego, ENGIE Vianeo, Powerdot, IECharge, Lidl France, IZIVIA FAST / McDonald's).
- **Anomalies ODRE documentées** :
  - `access-overrides.json` : Electra marqué « Accès réservé » dans ODRE alors que public.
  - `enseigne-overrides.json` & `connector-overrides.json` : IZIVIA FAST (McDonald's) identifié par enseigne et CCS présumé (bornes Delta UFC 200).
- **Scripts** : `import-stations.ts` (génère `data/stations.json` et `data/import-report.json`, 9 266 stations valides), `validate-data.ts`, `scan-operators.ts`, `smoke-estimate.ts`, `smoke-route.ts`, `copy-worker.mjs`.

### Routage, API & Interface (`v2/src/`)
- **Routage (`src/lib/routing/ors.ts`)** : implémentation `RoutingProvider` sur **`https://api.heigit.org`** (`/openrouteservice/v2/directions` et `/pelias/v1/search`), car `api.openrouteservice.org` a fermé le 24/11/2026.
- **API v1 (`src/app/api/v1/`)** :
  - `POST /api/v1/routes/estimate` (supporte `arrival_min_soc`, `max_charge_soc`, `max_detour_minutes`, `thermal_consumption_l_100`, `fuel_price_eur_l`, validation Zod + erreurs RFC 9457).
  - `GET /api/v1/vehicles`, `GET /api/v1/vehicles/[id]`, `GET /api/v1/operators`, `GET /api/v1/meta`.
- **Interface (`src/app/`, `src/components/`)** :
  - Layout responsive 2 colonnes + mode sombre auto (`globals.css`), en-tête avec compteurs réels, pied de page avec sources.
  - `TripPlanner.tsx` : sélecteur aller simple / aller-retour, inversion villes, présets de charge (*Rapide 15→75 %*, *Confort 20→80 %*, *Longue portée 10→85 %*), jauge visuelle de fenêtre SOC, sliders batterie, réglages avancés (détour max, conso/prix thermique), cartes de scénarios cliquables, comparaison thermique, timeline détaillée des arrêts.
  - `RouteMap.tsx` : carte MapLibre GL avec worker copié dans `public/maplibre-gl-worker.js` via `scripts/copy-worker.mjs`, marqueurs A/B et arrêts numérotés Aller/Retour.

---

## 3. État des tests et vérifications (au 28/11/2026)

Toutes les vérifications passent sans erreur ni warning :
- `npm run format:check` : OK
- `npm run lint` : 0 erreur, 0 warning
- `npm run typecheck` : OK
- `npm run validate:data` : OK
- `npm test` : **77 / 77 tests unitaires passés** (11 fichiers dans `tests/unit/`)
- `npm run build` : build Next.js 16.2.10 (Turbopack) réussi
- Test navigateur sur `http://localhost:3000` (Paris → Biarritz A/R) : 64 scénarios évalués, carte affichée, **0 erreur console**.

---

## 4. Points d'attention & fichiers non commités

1. **Clé API ORS** : stockée dans `v2/.env.local` (ignoré par git). Penser à la régénérer avant publication publique du dépôt.
2. **Fichiers générés localement** (ignorés par git) :
   - `v2/data/stations.json` et `v2/data/import-report.json` → regénérer avec `npm run import:stations`
   - `v2/public/maplibre-gl-worker.js` → copié automatiquement par `npm run dev` et `npm run build`
3. **Dépôt Git** : `C:\IA\MonPleinElec` n'est pas encore initialisé en dépôt Git (`git init`).

---

## 5. Commandes pour reprendre

```bash
cd C:\IA\MonPleinElec\v2
npm run dev        # lance http://localhost:3000 (copie le worker MapLibre + next dev)
npm test           # lance les 77 tests Vitest
npm run smoke:route "Paris" "Biarritz"   # test bout-en-bout avec ORS réel
```

## 6. Prochaines étapes recommandées à la reprise

1. **Phase 4 (Multilingue & Accessibilité)** : intégrer `next-intl` (FR/EN), ajouter les pages `/methodologie` (explication fenêtre 15→75 %, hypothèses) et `/mentions-legales` (licences ODRE, OSM, AGPL-3.0), et signaler dans l'UI les tarifs vieux de > 3 mois.
2. **Phase 5 (Durcissement)** : installer Playwright + `@axe-core/playwright` pour les tests E2E et d'accessibilité, ajouter un rate limiter sur `/api/v1/routes/estimate` et des logs structurés.
3. **Phase 6 (Déploiement communautaire)** : créer `Dockerfile` + `docker-compose.yml` (Next.js + PostgreSQL/PostGIS), migrer `stationsAlongRoute` sur PostGIS, initialiser Git avec `CONTRIBUTING.md` et `CODE_OF_CONDUCT.md`.
