import { describe, expect, it } from "vitest";
import { chargingCurveSchema, pricingPlanSchema, vehicleSchema } from "@/core/schemas";

const validVehicle = {
  id: "renault-scenic-e-tech-87",
  brand: "Renault",
  model: "Scenic E-Tech",
  variant: "87 kWh",
  battery_useful_kwh: 87,
  dc_connector: "CCS",
  consumption_kwh_100: { city: 14.5, road: 16.5, motorway: 21 },
  max_dc_power_kw: 150,
  charging_curve: [
    { soc: 0, power_kw: 145 },
    { soc: 50, power_kw: 110 },
    { soc: 100, power_kw: 20 },
  ],
  source: "Fiche constructeur",
  last_reviewed_at: "2026-11-28",
};

describe("vehicleSchema", () => {
  it("accepte un véhicule valide", () => {
    expect(vehicleSchema.safeParse(validVehicle).success).toBe(true);
  });

  it("rejette une capacité de batterie négative", () => {
    expect(vehicleSchema.safeParse({ ...validVehicle, battery_useful_kwh: -1 }).success).toBe(
      false,
    );
  });

  it("rejette un identifiant non kebab-case", () => {
    expect(vehicleSchema.safeParse({ ...validVehicle, id: "Renault Scenic" }).success).toBe(false);
  });
});

describe("chargingCurveSchema", () => {
  it("rejette une courbe qui ne couvre pas 0 à 100 %", () => {
    expect(
      chargingCurveSchema.safeParse([
        { soc: 10, power_kw: 150 },
        { soc: 100, power_kw: 20 },
      ]).success,
    ).toBe(false);
  });

  it("rejette des SOC non croissants", () => {
    expect(
      chargingCurveSchema.safeParse([
        { soc: 0, power_kw: 150 },
        { soc: 80, power_kw: 60 },
        { soc: 50, power_kw: 110 },
        { soc: 100, power_kw: 20 },
      ]).success,
    ).toBe(false);
  });
});

describe("pricingPlanSchema", () => {
  const validPlan = {
    id: "ionity-passport-power",
    operator_id: "ionity",
    name: "Passport Power",
    requires_subscription: true,
    subscription_cost_eur: 11.99,
    price_per_kwh_eur: 0.39,
    dc_min_power_kw: 100,
    status: "estimated",
    valid_from: "2026-01-01",
    source_url: "https://ionity.eu/en/charging-tariffs",
    last_reviewed_at: "2026-11-28",
  };

  it("accepte une offre valide et applique le défaut minute_fee_eur", () => {
    const parsed = pricingPlanSchema.parse(validPlan);
    expect(parsed.minute_fee_eur).toBe(0);
  });

  it("rejette un prix au kWh nul ou négatif", () => {
    expect(pricingPlanSchema.safeParse({ ...validPlan, price_per_kwh_eur: 0 }).success).toBe(false);
  });

  it("rejette un statut inconnu", () => {
    expect(pricingPlanSchema.safeParse({ ...validPlan, status: "guess" }).success).toBe(false);
  });
});
