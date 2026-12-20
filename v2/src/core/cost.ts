/**
 * Coûts — CDC v2 §6.5.
 * Module pur.
 */

import type { PricingPlan } from "./schemas";

/**
 * Coût d'une session de recharge (€).
 * MVP : énergie × prix au kWh. Les frais à la minute sont présents dans le
 * modèle de données mais non appliqués (conditions de saturation inconnues,
 * pas de temps réel — voir data/pricing/README.md et CDC §10.5).
 */
export function sessionCostEur(energyAddedKwh: number, plan: PricingPlan): number {
  if (energyAddedKwh < 0) throw new RangeError("énergie ajoutée négative");
  return energyAddedKwh * plan.price_per_kwh_eur;
}

/** Coût des abonnements des opérateurs réellement utilisés, compté une seule fois (RG-005). */
export function subscriptionCostEur(plansUsed: PricingPlan[]): number {
  const seen = new Set<string>();
  let total = 0;
  for (const plan of plansUsed) {
    if (plan.requires_subscription && !seen.has(plan.id)) {
      seen.add(plan.id);
      total += plan.subscription_cost_eur;
    }
  }
  return total;
}

/** Coût carburant de la référence thermique (CDC §6.5). */
export function thermalCostEur(
  distanceKm: number,
  consumptionL100: number,
  fuelPriceEurL: number,
): number {
  return (distanceKm * consumptionL100 * fuelPriceEurL) / 100;
}
