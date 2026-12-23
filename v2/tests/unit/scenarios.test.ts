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

/** Véhicule synthétique : 100 kWh utiles, 20 kWh/100 km partout, courbe plate 150 kW. */
const vehicle: Vehicle = vehicleSchema.parse({
  id: "test-vehicle",
  brand: "Test",
  model: "Synthétique",
  battery_useful_kwh: 100,
  dc_connector: "CCS",
  consumption_kwh_100: { city: 20, road: 20, motorway: 20 },
  max_dc_power_kw: 150,
  charging_curve: [
    { soc: 0, power_kw: 150 },
    { soc: 100, power_kw: 150 },
  ],
  source: "fixture",
  last_reviewed_at: "2026-11-28",
});

function station(
  id: string,
  operatorId: string,
  positionKm: number,
  detourMin = 2,
): CandidateStation {
  return {
    station: stationSchema.parse({
      id,
      source_id: id,
      name: `Station ${id}`,
      operator_id: operatorId,
      latitude: 45,
      longitude: 2,
      power_max_kw: 150,
      current_type: "DC",
      connector_types: ["CCS"],
      public_access: true,
      source: "fixture",
      last_imported_at: "2026-11-28",
    }),
    positionKm,
    detourMin,
  };
}

function plan(operatorId: string, id: string, price: number, subscription = 0): PricingPlan {
  return pricingPlanSchema.parse({
    id,
    operator_id: operatorId,
    name: id,
    requires_subscription: subscription > 0,
    subscription_cost_eur: subscription,
    price_per_kwh_eur: price,
    dc_min_power_kw: 100,
    status: "confirmed",
    valid_from: "2026-01-01",
    source_url: "https://example.com/tarifs",
    last_reviewed_at: "2026-11-28",
  });
}

function baseInput(overrides: Partial<EstimateInput> = {}): EstimateInput {
  return {
    vehicle,
    route: indexRoute([{ distanceKm: 600, roadType: "motorway" }]),
    stations: [station("a1", "a", 200), station("a2", "a", 400)],
    pricing: new Map([["a", [plan("a", "a-direct", 0.3)]]]),
    tripType: "one_way",
    outboundStartSoc: 100,
    returnStartSoc: 100,
    ...overrides,
  };
}

describe("estimate — cas nominaux", () => {
  it("trajet court sans recharge nécessaire", () => {
    const result = estimate(
      baseInput({ route: indexRoute([{ distanceKm: 300, roadType: "motorway" }]) }),
    );
    expect(result.evScenarios[0]?.numberOfStops).toBe(0);
    expect(result.evScenarios[0]?.totalCostEur).toBe(0);
  });

  it("classe les scénarios par coût croissant sans dupliquer le sans-abonnement", () => {
    const result = estimate(
      baseInput({
        stations: [
          station("a1", "a", 200),
          station("a2", "a", 400),
          station("b1", "b", 200),
          station("b2", "b", 400),
        ],
        pricing: new Map([
          ["a", [plan("a", "a-direct", 0.3)]],
          ["b", [plan("b", "b-sub", 0.45, 5)]],
        ]),
      }),
    );
    // "a" (0,30 sans abo) est dans noSubscriptionScenario ; "b" est dans evScenarios[0]
    expect(result.noSubscriptionScenario?.operators).toEqual(["a"]);
    expect(result.evScenarios[0]?.operators).toEqual(["b"]);
    expect(result.noSubscriptionScenario!.totalCostEur).toBeLessThan(
      result.evScenarios[0]!.totalCostEur,
    );
  });

  it("retourne 3 propositions réellement différentes quand au moins 3 opérateurs sont présents", () => {
    const result = estimate(
      baseInput({
        stations: [
          station("a1", "a", 200),
          station("a2", "a", 400),
          station("b1", "b", 200),
          station("b2", "b", 400),
          station("c1", "c", 200),
          station("c2", "c", 400),
        ],
        pricing: new Map([
          ["a", [plan("a", "a-direct", 0.3)]],
          ["b", [plan("b", "b-sub", 0.35, 5)]],
          ["c", [plan("c", "c-sub", 0.4, 8)]],
        ]),
      }),
    );
    const all = [...result.evScenarios, result.noSubscriptionScenario].filter(Boolean);
    expect(all).toHaveLength(3);
    const opsKeys = all.map((s) => s!.operators.join("|"));
    expect(new Set(opsKeys).size).toBe(3);
  });

  it("scénario 2 opérateurs quand aucun opérateur seul ne couvre le trajet", () => {
    // 700 km : autonomie départ = 425 km (atteint a1 à 350 km, mais pas b1 à 550 km).
    // Après charge à 75 % à a1, portée = 300 km (atteint b1 à 550 km, mais pas 700 km).
    const result = estimate(
      baseInput({
        route: indexRoute([{ distanceKm: 700, roadType: "motorway" }]),
        stations: [station("a1", "a", 350), station("b1", "b", 550)],
        pricing: new Map([
          ["a", [plan("a", "a-direct", 0.3)]],
          ["b", [plan("b", "b-direct", 0.6)]],
        ]),
      }),
    );
    expect(result.evScenarios[0]?.operators).toEqual(["a", "b"]);
  });

  it("compte l'abonnement une seule fois sur un aller-retour (RG-005)", () => {
    const result = estimate(
      baseInput({
        tripType: "round_trip",
        pricing: new Map([["a", [plan("a", "a-sub", 0.3, 10)]]]),
      }),
    );
    expect(result.evScenarios[0]?.subscriptionCostEur).toBeCloseTo(10, 9);
    expect(result.routeSummary.distanceKm).toBe(1200);
  });

  it("plafonne la charge au sweet spot de 75 %", () => {
    const result = estimate(
      baseInput({
        route: indexRoute([{ distanceKm: 1000, roadType: "motorway" }]),
        stations: [
          station("a1", "a", 200),
          station("a2", "a", 400),
          station("a3", "a", 600),
          station("a4", "a", 800),
        ],
      }),
    );
    const stops = result.evScenarios[0]?.stops ?? [];
    expect(stops.length).toBeGreaterThan(0);
    for (const stop of stops) {
      expect(stop.departureSoc).toBeLessThanOrEqual(75 + 1e-6);
    }
  });

  it("arrive aux bornes proche de la réserve (stratégie fenêtre 15 % -> 75 %)", () => {
    const result = estimate(
      baseInput({
        route: indexRoute([{ distanceKm: 1000, roadType: "motorway" }]),
        stations: [
          station("a1", "a", 150),
          station("a2", "a", 300),
          station("a3", "a", 450),
          station("a4", "a", 600),
          station("a5", "a", 750),
          station("a6", "a", 900),
        ],
      }),
    );
    const stops = result.evScenarios[0]?.stops ?? [];
    expect(stops.length).toBeGreaterThan(1);
    // choix « plus lointaine atteignable » : on arrive proche de la réserve (15 %),
    // jamais très au-dessus (sauf contrainte de maillage).
    for (const stop of stops) {
      expect(stop.arrivalSoc).toBeGreaterThanOrEqual(15 - 1e-6);
      expect(stop.arrivalSoc).toBeLessThanOrEqual(40);
      expect(stop.departureSoc).toBeLessThanOrEqual(75 + 1e-6);
    }
  });

  it("calcule la référence thermique", () => {
    const result = estimate(baseInput({ thermal: { consumptionL100: 6.5, fuelPriceEurL: 1.85 } }));
    expect(result.thermalReference?.fuelCostEur).toBeCloseTo(72.15, 9);
  });
});

describe("estimate — cas infaisables et contraintes", () => {
  it("trajet infaisable si aucune borne atteignable", () => {
    const result = estimate(baseInput({ stations: [station("a1", "a", 500)] }));
    expect(result.evScenarios).toHaveLength(0);
    expect(result.noSubscriptionScenario).toBeNull();
    expect(result.feasibleScenarioCount).toBe(0);
  });

  it("exclut les bornes au-delà du détour maximal (RG-002)", () => {
    const stations = [station("a1", "a", 200, 6), station("a2", "a", 400, 6)];
    const result = estimate(baseInput({ stations }));
    expect(result.feasibleScenarioCount).toBe(0);

    const ok = estimate(
      baseInput({ stations: [station("a1", "a", 200, 5), station("a2", "a", 400, 5)] }),
    );
    expect(ok.feasibleScenarioCount).toBeGreaterThan(0);
  });

  it("respecte le SOC minimal d'arrivée en fin de trajet", () => {
    const result = estimate(baseInput());
    const stops = result.evScenarios[0]?.stops ?? [];
    const last = stops[stops.length - 1];
    // énergie restante après le dernier arrêt = besoin jusqu'à destination + réserve
    expect(last).toBeDefined();
    expect(last!.departureSoc).toBeGreaterThanOrEqual(15);
  });

  it("ne plante pas et évite de s'arrêter batterie presque pleine en mode sans abonnement", () => {
    // Borne 'a' très peu chère à 20 km du départ (SOC arrivée = 96 % > maxChargeSoc 75 %)
    // et borne 'b' à 350 km (SOC arrivée = 30 %, dans la fenêtre basse).
    const result = estimate(
      baseInput({
        stations: [station("a-early", "a", 20), station("b-mid", "b", 350)],
        pricing: new Map([
          ["a", [plan("a", "a-direct", 0.2)]],
          ["b", [plan("b", "b-direct", 0.35)]],
        ]),
      }),
    );
    const chosen = result.noSubscriptionScenario ?? result.evScenarios[0];
    expect(chosen).toBeDefined();
    // Doit ignorer la borne au km 20 (batterie à 96 %) et s'arrêter au km 350 (batterie à 30 %).
    expect(chosen!.stops).toHaveLength(1);
    expect(chosen!.stops[0]?.stationId).toBe("b-mid");
    expect(chosen!.stops[0]?.arrivalSoc).toBeCloseTo(30, 6);
    expect(chosen!.stops[0]!.departureSoc).toBeGreaterThan(chosen!.stops[0]!.arrivalSoc);
  });

  it("retourne infaisable proprement si maxChargeSoc <= arrivalMinSoc", () => {
    const result = estimate(baseInput({ options: { arrivalMinSoc: 50, maxChargeSoc: 50 } }));
    expect(result.feasibleScenarioCount).toBe(0);
    expect(result.evScenarios).toHaveLength(0);
  });

  it("ajuste la consommation entre les bornes selon le type de route (ville/route/autoroute)", () => {
    const realisticVehicle: Vehicle = {
      ...vehicle,
      consumption_kwh_100: { city: 12, road: 15, motorway: 22 },
    };
    const roadRoute = indexRoute([
      { distanceKm: 50, roadType: "city" },
      { distanceKm: 550, roadType: "road" },
    ]);
    const motorwayRoute = indexRoute([{ distanceKm: 600, roadType: "motorway" }]);

    const onRoad = estimate(baseInput({ vehicle: realisticVehicle, route: roadRoute }));
    const onMotorway = estimate(baseInput({ vehicle: realisticVehicle, route: motorwayRoute }));

    expect(onRoad.routeSummary.averageConsumptionKwh100).toBeLessThan(
      onMotorway.routeSummary.averageConsumptionKwh100,
    );
    const roadScenario = onRoad.noSubscriptionScenario ?? onRoad.evScenarios[0]!;
    const mwScenario = onMotorway.noSubscriptionScenario ?? onMotorway.evScenarios[0]!;
    expect(roadScenario.energyRechargedKwh).toBeLessThan(mwScenario.energyRechargedKwh);
    expect(roadScenario.totalCostEur).toBeLessThan(mwScenario.totalCostEur);
  });

  it("compte l'énergie du détour aller-retour dans la consommation de chaque arrêt", () => {
    const noDetour = estimate(
      baseInput({
        stations: [
          { ...station("a1", "a", 200), detourKm: 0 },
          { ...station("a2", "a", 400), detourKm: 0 },
        ],
      }),
    );
    const withDetour = estimate(
      baseInput({
        stations: [
          { ...station("a1", "a", 200), detourKm: 4 },
          { ...station("a2", "a", 400), detourKm: 4 },
        ],
      }),
    );
    const s0 = noDetour.noSubscriptionScenario ?? noDetour.evScenarios[0]!;
    const s1 = withDetour.noSubscriptionScenario ?? withDetour.evScenarios[0]!;
    expect(s1.energyRechargedKwh).toBeGreaterThan(s0.energyRechargedKwh);
  });

  it("restreint strictement les calculs aux réseaux sélectionnés (allowedOperators)", () => {
    const result = estimate(
      baseInput({
        stations: [
          station("a1", "a", 200),
          station("a2", "a", 400),
          station("b1", "b", 210),
          station("b2", "b", 410),
        ],
        pricing: new Map([
          ["a", [plan("a", "a-direct", 0.25)]],
          ["b", [plan("b", "b-direct", 0.4)]],
        ]),
        allowedOperators: ["b"],
      }),
    );
    expect(result.feasibleScenarioCount).toBeGreaterThan(0);
    for (const s of result.evScenarios) {
      expect(s.operators).toEqual(["b"]);
    }
    if (result.noSubscriptionScenario) {
      expect(result.noSubscriptionScenario.operators).toEqual(["b"]);
    }
  });

  it("retourne 0 scénario faisable si aucun des réseaux sélectionnés n'est présent", () => {
    const result = estimate(
      baseInput({
        allowedOperators: ["reseau-absent"],
      }),
    );
    expect(result.feasibleScenarioCount).toBe(0);
    expect(result.evScenarios).toHaveLength(0);
    expect(result.noSubscriptionScenario).toBeNull();
  });
});

describe("estimate — consommation totale", () => {
  it("vaut distance × consommation, avec ou sans recharge", () => {
    for (const distanceKm of [300, 600]) {
      const result = estimate(
        baseInput({ route: indexRoute([{ distanceKm, roadType: "motorway" }]) }),
      );
      expect(result.evScenarios[0]!.energyConsumedKwh).toBeCloseTo(
        (distanceKm * vehicle.consumption_kwh_100.motorway) / 100,
        6,
      );
    }
  });
});
