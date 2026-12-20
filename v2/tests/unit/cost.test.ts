import { describe, expect, it } from "vitest";
import { sessionCostEur, subscriptionCostEur, thermalCostEur } from "@/core/cost";
import { pricingPlanSchema, type PricingPlan } from "@/core/schemas";

function makePlan(overrides: Partial<PricingPlan> & { id: string }): PricingPlan {
  return pricingPlanSchema.parse({
    operator_id: "op",
    name: "Offre",
    requires_subscription: false,
    subscription_cost_eur: 0,
    price_per_kwh_eur: 0.5,
    dc_min_power_kw: 100,
    status: "confirmed",
    valid_from: "2026-01-01",
    source_url: "https://example.com/tarifs",
    last_reviewed_at: "2026-11-28",
    ...overrides,
  });
}

describe("sessionCostEur", () => {
  it("calcule énergie × prix", () => {
    expect(sessionCostEur(40, makePlan({ id: "p", price_per_kwh_eur: 0.39 }))).toBeCloseTo(15.6, 9);
  });

  it("rejette une énergie négative", () => {
    expect(() => sessionCostEur(-1, makePlan({ id: "p" }))).toThrow(RangeError);
  });
});

describe("subscriptionCostEur", () => {
  it("compte un abonnement une seule fois même si l'offre est utilisée deux fois (RG-005)", () => {
    const sub = makePlan({
      id: "sub",
      requires_subscription: true,
      subscription_cost_eur: 11.99,
    });
    expect(subscriptionCostEur([sub, sub])).toBeCloseTo(11.99, 9);
  });

  it("additionne deux abonnements distincts", () => {
    const a = makePlan({ id: "a", requires_subscription: true, subscription_cost_eur: 5 });
    const b = makePlan({ id: "b", requires_subscription: true, subscription_cost_eur: 10 });
    expect(subscriptionCostEur([a, b])).toBeCloseTo(15, 9);
  });

  it("ignore les offres sans abonnement", () => {
    expect(subscriptionCostEur([makePlan({ id: "free" })])).toBe(0);
  });
});

describe("thermalCostEur", () => {
  it("applique la formule du CDC (1 560 km, 6,5 L/100, 1,85 €/L)", () => {
    expect(thermalCostEur(1560, 6.5, 1.85)).toBeCloseTo(187.59, 9);
  });
});
