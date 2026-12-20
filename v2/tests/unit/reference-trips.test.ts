/**
 * Jeu de trajets de référence — CDC v2 §10.
 * Exercise le moteur complet avec les données réelles (véhicule Scénic EV87,
 * tarifs des 11 opérateurs) sur des corridors synthétiques réalistes.
 * La validation sur géométrie réelle (OpenRouteService) viendra en phase 3.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { indexRoute } from "@/core/route";
import { estimate, type CandidateStation, type EstimateInput } from "@/core/scenarios";
import {
  pricingPlanSchema,
  stationSchema,
  vehicleSchema,
  type PricingPlan,
  type Vehicle,
} from "@/core/schemas";

const DATA = path.resolve(import.meta.dirname, "../../data");

const scenic: Vehicle = vehicleSchema.parse(
  JSON.parse(fs.readFileSync(path.join(DATA, "vehicles/renault-scenic-e-tech-87.json"), "utf8")),
);

function loadPricing(): Map<string, PricingPlan[]> {
  const map = new Map<string, PricingPlan[]>();
  for (const file of fs
    .readdirSync(path.join(DATA, "pricing"))
    .filter((f) => f.endsWith(".json"))) {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA, "pricing", file), "utf8")) as {
      operator_id: string;
      plans: unknown[];
    };
    map.set(
      raw.operator_id,
      raw.plans.map((p) =>
        pricingPlanSchema.parse({ operator_id: raw.operator_id, ...(p as object) }),
      ),
    );
  }
  return map;
}

const pricing = loadPricing();

function station(operatorId: string, positionKm: number, powerKw = 150): CandidateStation {
  const id = `${operatorId}-${positionKm}`;
  return {
    station: stationSchema.parse({
      id,
      source_id: id,
      name: `Référence ${id}`,
      operator_id: operatorId,
      latitude: 45,
      longitude: 2,
      power_max_kw: powerKw,
      current_type: "DC",
      connector_types: ["CCS"],
      public_access: true,
      source: "fixture-référence",
      last_imported_at: "2026-11-28",
    }),
    positionKm,
    detourMin: 2,
  };
}

/** Corridor Paris → Biarritz (~780 km autoroute), maillage multi-opérateurs réaliste. */
const parisBiarritz: CandidateStation[] = [
  station("ionity", 180, 350),
  station("electra", 250, 300),
  station("ionity", 280, 350),
  station("iecharge", 320, 320),
  station("lidl", 350, 180),
  station("izivia-fast", 450, 150),
  station("ionity", 480, 350),
  station("totalenergies", 520, 300),
  station("fastned", 540, 300),
  station("lidl", 620, 180),
  station("allego", 650, 300),
];

function input(overrides: Partial<EstimateInput> = {}): EstimateInput {
  return {
    vehicle: scenic,
    route: indexRoute([{ distanceKm: 780, roadType: "motorway" }]),
    stations: parisBiarritz,
    pricing,
    tripType: "one_way",
    outboundStartSoc: 100,
    returnStartSoc: 100,
    thermal: { consumptionL100: 6.5, fuelPriceEurL: 1.85 },
    ...overrides,
  };
}

describe("Référence : Paris → Biarritz (Scénic EV87, aller simple)", () => {
  const result = estimate(input());

  it("produit des scénarios faisables", () => {
    expect(result.feasibleScenarioCount).toBeGreaterThan(0);
    expect(result.evScenarios.length).toBeGreaterThan(0);
  });

  it("les 3 propositions retournées sont toutes distinctes (aucun doublon)", () => {
    const all = [...result.evScenarios, result.noSubscriptionScenario].filter(Boolean);
    expect(all).toHaveLength(3);
    const planKeys = all.map((s) => s!.plans.join("|"));
    const opsKeys = all.map((s) => s!.operators.join("|"));
    expect(new Set(planKeys).size).toBe(3);
    expect(new Set(opsKeys).size).toBe(3);
  });

  it("le sans abonnement utilise plusieurs réseaux et au moins 2 arrêts", () => {
    const noSub = result.noSubscriptionScenario!;
    expect(noSub.numberOfStops).toBeGreaterThanOrEqual(2);
    expect(noSub.operators.length).toBeGreaterThanOrEqual(2);
    expect(noSub.subscriptionCostEur).toBe(0);
  });

  it("toutes les charges respectent le sweet spot de 75 %", () => {
    for (const scenario of result.evScenarios) {
      for (const stop of scenario.stops) {
        expect(stop.departureSoc).toBeLessThanOrEqual(75 + 1e-6);
      }
    }
  });

  it("le coût total VE reste inférieur au carburant thermique sur ce corridor", () => {
    const best = result.evScenarios[0]!;
    expect(best.totalCostEur).toBeLessThan(result.thermalReference!.fuelCostEur);
  });

  it("la distance et le temps de route sont cohérents", () => {
    expect(result.routeSummary.distanceKm).toBe(780);
    expect(result.routeSummary.drivingTimeMin).toBeCloseTo((780 / 110) * 60, 6);
  });
});

describe("Référence : aller-retour et cas limites", () => {
  it("aller-retour double la distance et compte l'abonnement une fois", () => {
    const oneWay = estimate(input());
    const roundTrip = estimate(input({ tripType: "round_trip" }));
    expect(roundTrip.routeSummary.distanceKm).toBe(1560);
    expect(roundTrip.evScenarios[0]!.numberOfStops).toBeGreaterThanOrEqual(
      oneWay.evScenarios[0]!.numberOfStops,
    );
    for (const scenario of roundTrip.evScenarios) {
      const subPlans = scenario.stops.filter((s) => {
        const plan = pricing.get(s.operatorId)?.find((p) => p.id === s.planId);
        return plan?.requires_subscription;
      });
      const distinctSubOperators = new Set(subPlans.map((s) => s.operatorId));
      expect(scenario.subscriptionCostEur).toBeGreaterThanOrEqual(0);
      // un abonnement par opérateur distinct au maximum
      const expectedMax = [...distinctSubOperators].reduce((sum, op) => {
        const plans = pricing.get(op) ?? [];
        return sum + Math.max(...plans.map((p) => p.subscription_cost_eur), 0);
      }, 0);
      expect(scenario.subscriptionCostEur).toBeLessThanOrEqual(expectedMax + 1e-6);
    }
  });

  it("trajet court (200 km) sans recharge", () => {
    const result = estimate(
      input({ route: indexRoute([{ distanceKm: 200, roadType: "motorway" }]), stations: [] }),
    );
    expect(result.evScenarios[0]?.numberOfStops).toBe(0);
    expect(result.evScenarios[0]?.totalCostEur).toBe(0);
  });

  it("corridor sans borne atteignable : aucun scénario fiable", () => {
    const result = estimate(
      input({
        route: indexRoute([{ distanceKm: 780, roadType: "motorway" }]),
        stations: [station("ionity", 700, 350)],
      }),
    );
    expect(result.feasibleScenarioCount).toBe(0);
    expect(result.evScenarios).toHaveLength(0);
    expect(result.noSubscriptionScenario).toBeNull();
  });
});
