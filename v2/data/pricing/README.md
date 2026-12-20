# Tarifs opérateurs — règles de saisie

Un fichier JSON par opérateur, validé par Zod (`npm run validate:data`).
Champs obligatoires par offre : voir `src/core/schemas.ts` (`pricingPlanSchema`).

## Règles

1. **Source obligatoire** : `source_url` + `last_reviewed_at`. Statut `confirmed`
   (source officielle opérateur) ou `estimated` (source secondaire ou prix variable).
2. **Prix variables par station** : retenir le plancher officiel « à partir de »
   s'il est publié, sinon la médiane d'un relevé sourcé (status `estimated`).
3. **Tarification horaire** (heures creuses / Happy Hour / dynamique) : le MVP n'a
   pas de dimension horaire. Retenir l'hypothèse conservatrice **heures pleines /
   plafond**, et documenter le créneau réduit dans `notes`.
4. **Frais à la minute conditionnels** : renseigner `minute_fee_eur` et
   `minute_fee_after_minutes` si publiés ; sinon 0 avec note. Les frais non publiés
   ou conditionnés à la saturation (Electra) ne sont pas appliqués par le moteur MVP.
5. **Promotions** : utiliser le prix en vigueur à la date de revue, noter la date
   de fin et le tarif normal dans `notes` pour la révision suivante.
6. **Abonnements** : comptés une seule fois par trajet (RG-005). Les offres
   annuelles ne sont pas modélisées en MVP (paiement unique, hypothèse mensuelle).

## Offres exclues du MVP (documentées)

- **Powerdot via badge Atlante Go** (0,42 €/kWh) : tarif inter-opérateurs via badge
  tiers ; le MVP limite les scénarios aux réseaux directs (RG-004).
- **Octopus Drive Pack x Powerdot** (49,99 €/30 jours, illimité) : forfait lié à un
  contrat d'électricité domicile, hors périmètre « coût de recharge au kWh ».
- **ENGIE Vianeo Super Heures Creuses** (0,29 €/kWh, 22h-8h, promo jusqu'au
  31/12/2026) : créneau nocturne non modélisable sans dimension horaire.
- **Electra+ Smart / Atlante Go sur réseaux partenaires ChargeLeague** : remises
  inter-opérateurs non modélisées en MVP.

## Révision

Revue manuelle périodique (cible : mensuelle). Une offre dont `last_reviewed_at`
a plus de 3 mois doit être signalée dans l'interface (CDC v2 §7.3).
