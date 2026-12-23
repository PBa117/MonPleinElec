import { NextResponse } from "next/server";
import { z } from "zod";
import { indexRoute } from "@/core/route";
import { estimate, type ScenarioResult } from "@/core/scenarios";
import type { Operator, PricingPlan, Station } from "@/core/schemas";
import {
  loadImportDate,
  loadOperators,
  loadPricing,
  loadVehicles,
  stationsAlongRoute,
} from "@/lib/data";
import { checkEstimateRate } from "@/lib/rate-limit";
import { getRoutingProvider } from "@/lib/routing/ors";

export const dynamic = "force-dynamic";

const requestSchema = z
  .object({
    origin: z.string().trim().min(1).max(100, "Le départ est limité à 100 caractères."),
    destination: z.string().trim().min(1).max(100, "La destination est limitée à 100 caractères."),
    trip_type: z.enum(["one_way", "round_trip"]).default("one_way"),
    vehicle_id: z.string().min(1),
    outbound_start_soc: z.number().min(5).max(100).default(100),
    return_start_soc: z.number().min(5).max(100).default(100),
    arrival_min_soc: z.number().min(5).max(50).default(15),
    max_charge_soc: z.number().min(50).max(100).default(75),
    max_detour_minutes: z.number().min(1).max(30).default(5),
    allowed_operators: z
      .array(z.string().min(1))
      .min(1, "Sélectionnez au moins un réseau de charge.")
      .optional(),
    consumption_kwh_100: z
      .object({
        city: z.number().min(5).max(50),
        road: z.number().min(5).max(50),
        motorway: z.number().min(5).max(60),
      })
      .optional(),
    thermal_consumption_l_100: z.number().positive().max(30).default(6.5),
    fuel_price_eur_l: z.number().positive().max(10).default(1.85),
  })
  .refine((d) => d.max_charge_soc >= d.arrival_min_soc + 10, {
    message: "Le plafond de recharge doit être supérieur d’au moins 10 % au seuil minimal.",
    path: ["max_charge_soc"],
  })
  .refine((d) => d.outbound_start_soc > d.arrival_min_soc, {
    message: "La batterie de départ aller doit dépasser le seuil minimal à l’arrivée.",
    path: ["outbound_start_soc"],
  })
  .refine((d) => d.trip_type !== "round_trip" || d.return_start_soc > d.arrival_min_soc, {
    message: "La batterie de départ retour doit dépasser le seuil minimal à l’arrivée.",
    path: ["return_start_soc"],
  });

function problem(status: number, title: string, detail: string) {
  return NextResponse.json(
    { type: "about:blank", title, status, detail },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function mapScenario(
  scenario: ScenarioResult,
  rank: number,
  stationById: Map<string, Station>,
  operatorsMap: Map<string, Operator>,
  planById: Map<string, PricingPlan>,
  drivingTimeMin: number,
) {
  const totalTimeMin =
    drivingTimeMin + scenario.chargingTimeMin + scenario.detourTimeMin + scenario.fixedStopTimeMin;
  const usedPlans = scenario.plans
    .map((id) => planById.get(id))
    .filter((p): p is PricingPlan => p !== undefined);

  return {
    rank,
    title: scenario.title,
    operators: scenario.operators,
    operator_names: scenario.operators.map((id) => operatorsMap.get(id)?.name ?? id),
    plans: scenario.plans,
    plan_names: scenario.plans.map((id) => planById.get(id)?.name ?? id),
    plan_prices_per_kwh_eur: usedPlans.map((p) => round3(p.price_per_kwh_eur)),
    effective_price_per_kwh_eur:
      scenario.energyRechargedKwh > 0
        ? round3(scenario.chargingCostEur / scenario.energyRechargedKwh)
        : null,
    has_estimated_pricing: usedPlans.some((p) => p.status === "estimated"),
    total_cost_eur: round2(scenario.totalCostEur),
    charging_cost_eur: round2(scenario.chargingCostEur),
    subscription_cost_eur: round2(scenario.subscriptionCostEur),
    total_time_minutes: Math.round(totalTimeMin),
    driving_time_minutes: Math.round(drivingTimeMin),
    charging_time_minutes: Math.round(scenario.chargingTimeMin),
    detour_time_minutes: Math.round(scenario.detourTimeMin),
    fixed_stop_time_minutes: Math.round(scenario.fixedStopTimeMin),
    number_of_stops: scenario.numberOfStops,
    energy_recharged_kwh: round2(scenario.energyRechargedKwh),
    energy_consumed_kwh: round2(scenario.energyConsumedKwh),
    stops_details: scenario.stops.map((stop, i) => {
      const station = stationById.get(stop.stationId);
      const plan = planById.get(stop.planId);
      return {
        sequence: i + 1,
        leg: stop.leg,
        station_id: stop.stationId,
        name: stop.stationName,
        operator_id: stop.operatorId,
        operator_name: operatorsMap.get(stop.operatorId)?.name ?? stop.operatorId,
        plan_id: stop.planId,
        plan_name: plan?.name ?? stop.planId,
        price_per_kwh_eur: plan ? round3(plan.price_per_kwh_eur) : null,
        pricing_status: plan?.status ?? "estimated",
        latitude: station?.latitude ?? null,
        longitude: station?.longitude ?? null,
        position_km: round2(stop.positionKm),
        power_kw: stop.powerKw,
        detour_minutes: round2(stop.detourMin),
        segment_distance_km: round2(stop.segmentDistanceKm),
        segment_energy_kwh: round2(stop.segmentEnergyKwh),
        segment_road_breakdown_km: {
          city: round2(stop.segmentRoadBreakdownKm.city),
          road: round2(stop.segmentRoadBreakdownKm.road),
          motorway: round2(stop.segmentRoadBreakdownKm.motorway),
        },
        arrival_soc: Math.round(stop.arrivalSoc),
        departure_soc: Math.round(stop.departureSoc),
        energy_added_kwh: round2(stop.energyAddedKwh),
        charging_time_minutes: Math.round(stop.chargingTimeMin),
        charging_cost_eur: round2(stop.chargingCostEur),
      };
    }),
  };
}

export async function POST(request: Request) {
  const retryAfter = checkEstimateRate(request.headers);
  if (retryAfter > 0) {
    const response = problem(
      429,
      "Trop de requêtes",
      `Limite de calculs atteinte. Réessayez dans ${retryAfter} secondes.`,
    );
    response.headers.set("Retry-After", String(retryAfter));
    return response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problem(400, "Requête invalide", "Corps JSON attendu.");
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return problem(400, "Paramètres invalides", firstIssue?.message ?? parsed.error.message);
  }
  const params = parsed.data;

  const baseVehicle = loadVehicles().find((v) => v.id === params.vehicle_id);
  if (!baseVehicle) {
    return problem(404, "Véhicule inconnu", `vehicle_id introuvable : ${params.vehicle_id}`);
  }
  const vehicle = params.consumption_kwh_100
    ? { ...baseVehicle, consumption_kwh_100: params.consumption_kwh_100 }
    : baseVehicle;

  try {
    const provider = getRoutingProvider();
    const [originPlaces, destinationPlaces] = await Promise.all([
      provider.geocode(params.origin),
      provider.geocode(params.destination),
    ]);
    const origin = originPlaces[0];
    const destination = destinationPlaces[0];
    if (!origin || !destination) {
      return problem(
        422,
        "Adresse introuvable",
        !origin
          ? `Départ introuvable : ${params.origin}`
          : `Destination introuvable : ${params.destination}`,
      );
    }

    const routed = await provider.route(origin, destination);
    // Corridor adapté au détour maximal demandé (vitesse détour = 50 km/h aller-retour).
    const corridorKm = Math.max(10, ((params.max_detour_minutes / 60) * 50) / 2 + 2);
    const candidates = stationsAlongRoute(routed.points, { corridorKm });
    const stationById = new Map(candidates.map((c) => [c.station.id, c.station]));

    const pricing = loadPricing();
    const operatorsMap = loadOperators();
    const allowedOperators = params.allowed_operators
      ? [...new Set(params.allowed_operators)].filter((id) => operatorsMap.has(id))
      : undefined;
    if (allowedOperators && allowedOperators.length === 0) {
      return problem(400, "Réseaux invalides", "Aucun des réseaux sélectionnés n’est reconnu.");
    }

    const planById = new Map<string, PricingPlan>();
    for (const plans of pricing.values()) {
      for (const p of plans) planById.set(p.id, p);
    }

    const result = estimate({
      vehicle,
      route: indexRoute(routed.legs),
      stations: candidates,
      pricing,
      allowedOperators,
      tripType: params.trip_type,
      outboundStartSoc: params.outbound_start_soc,
      returnStartSoc: params.return_start_soc,
      options: {
        arrivalMinSoc: params.arrival_min_soc,
        maxChargeSoc: params.max_charge_soc,
        maxDetourMin: params.max_detour_minutes,
      },
      thermal: {
        consumptionL100: params.thermal_consumption_l_100,
        fuelPriceEurL: params.fuel_price_eur_l,
      },
    });

    const factor = params.trip_type === "round_trip" ? 2 : 1;
    const drivingTimeMin = routed.durationMin * factor;
    const reviewDates = [...planById.values()].map((p) => p.last_reviewed_at).sort();

    return NextResponse.json({
      route_summary: {
        origin: origin.label,
        destination: destination.label,
        trip_type: params.trip_type,
        distance_km: round2(routed.distanceKm * factor),
        driving_time_minutes: Math.round(drivingTimeMin),
        road_breakdown_km: {
          city: round2(result.routeSummary.roadBreakdownKm.city),
          road: round2(result.routeSummary.roadBreakdownKm.road),
          motorway: round2(result.routeSummary.roadBreakdownKm.motorway),
        },
        average_consumption_kwh_100: round2(result.routeSummary.averageConsumptionKwh100),
        vehicle_label: `${vehicle.brand} ${vehicle.model}${vehicle.variant ? ` ${vehicle.variant}` : ""}`,
        battery_useful_kwh: vehicle.battery_useful_kwh,
        max_dc_power_kw: vehicle.max_dc_power_kw,
      },
      geometry: { type: "LineString", coordinates: routed.points },
      ev_scenarios: result.evScenarios.map((s, i) =>
        mapScenario(s, i + 1, stationById, operatorsMap, planById, drivingTimeMin),
      ),
      no_subscription_scenario: result.noSubscriptionScenario
        ? mapScenario(
            result.noSubscriptionScenario,
            0,
            stationById,
            operatorsMap,
            planById,
            drivingTimeMin,
          )
        : null,
      thermal_reference: result.thermalReference
        ? {
            fuel_cost_eur: round2(result.thermalReference.fuelCostEur),
            driving_time_minutes: Math.round(drivingTimeMin),
            consumption_l_100: params.thermal_consumption_l_100,
            fuel_price_eur_l: params.fuel_price_eur_l,
          }
        : null,
      feasible_scenario_count: result.feasibleScenarioCount,
      applied_settings: {
        outbound_start_soc: params.outbound_start_soc,
        return_start_soc: params.return_start_soc,
        arrival_min_soc: params.arrival_min_soc,
        max_charge_soc: params.max_charge_soc,
        max_detour_minutes: params.max_detour_minutes,
        allowed_operators: allowedOperators ?? null,
        consumption_kwh_100: vehicle.consumption_kwh_100,
      },
      data_freshness: {
        routing: "OpenRouteService",
        stations_source: "ODRE consolidation IRVE statique v2.3.1",
        stations_imported_at: loadImportDate(),
        pricing_reviewed_at: reviewDates[reviewDates.length - 1] ?? null,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    return problem(502, "Erreur de calcul d'itinéraire", message);
  }
}
