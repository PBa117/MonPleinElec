/**
 * Génération et simulation des scénarios de recharge — CDC v2 §6.4, §6.7, §14.
 * Module pur : aucune dépendance à Next.js, à la base ou au réseau.
 *
 * Heuristiques MVP documentées :
 * - fenêtre de charge efficace : on vise une arrivée aux bornes proche de la
 *   réserve (SOC minimal d'arrivée, 15 % par défaut) et un départ plafonné au
 *   « sweet spot » de la courbe de charge (maxChargeSoc, 75 % par défaut).
 *   rationale : la puissance de charge s'effondre au-delà de ~75 % de SOC ;
 *   charger par tranches 15 % -> 75 % garde chaque session dans la zone de
 *   forte puissance et minimise le temps de recharge total, au prix d'arrêts
 *   un peu plus nombreux (compensé par le temps fixe par arrêt de 3 min) ;
 * - réserve en route = SOC minimal d'arrivée (conservateur) ;
 * - scénario 1 opérateur : borne admissible la plus lointaine (prix uniforme,
 *   arrive proche de la réserve, minimise le nombre d'arrêts) ;
 * - scénarios 2 opérateurs et sans abonnement : borne admissible la moins chère ;
 * - cible de charge = min(plafond sweet spot, besoin pour atteindre la destination
 *   avec le SOC minimal) : on ne surcharge jamais au-delà du nécessaire ;
 * - frais à la minute non appliqués (voir cost.ts).
 */

import { chargingTimeMinutes } from "./charging";
import { sessionCostEur, subscriptionCostEur, thermalCostEur } from "./cost";
import {
  DEFAULT_SPEEDS,
  drivingTimeBetweenMin,
  energyBetweenKwh,
  mirrorRoute,
  roadBreakdownBetweenKm,
  type RoadBreakdownKm,
  type RouteIndex,
  type SpeedsKmh,
} from "./route";
import type { PricingPlan, Station, Vehicle } from "./schemas";

export interface CandidateStation {
  station: Station;
  positionKm: number;
  detourMin: number;
  /** Distance totale du détour aller-retour (km), optionnelle. */
  detourKm?: number;
}

export interface ScenarioOptions {
  arrivalMinSoc: number;
  maxChargeSoc: number;
  maxDetourMin: number;
  fixedStopMin: number;
  speeds: SpeedsKmh;
}

export const DEFAULT_OPTIONS: ScenarioOptions = {
  arrivalMinSoc: 15,
  // « Sweet spot » de la courbe de charge : au-delà de ~75 %, la puissance
  // s'effondre et le temps par kWh ajouté explose. Voir la stratégie en tête de fichier.
  maxChargeSoc: 75,
  maxDetourMin: 5,
  fixedStopMin: 3,
  speeds: DEFAULT_SPEEDS,
};

export interface StopDetail {
  leg: "outbound" | "return";
  stationId: string;
  stationName: string;
  operatorId: string;
  planId: string;
  positionKm: number;
  powerKw: number;
  detourMin: number;
  segmentDistanceKm: number;
  segmentEnergyKwh: number;
  segmentRoadBreakdownKm: RoadBreakdownKm;
  arrivalSoc: number;
  departureSoc: number;
  energyAddedKwh: number;
  chargingTimeMin: number;
  chargingCostEur: number;
}

export interface LegResult {
  feasible: boolean;
  stops: StopDetail[];
  energyRechargedKwh: number;
  chargingCostEur: number;
  chargingTimeMin: number;
  detourTimeMin: number;
  fixedStopTimeMin: number;
  drivingTimeMin: number;
  finalSoc: number;
}

const EPS = 1e-9;
const MAX_ITERATIONS = 200;

/** Simule un trajet simple avec un plan donné par opérateur (null = non autorisé). */
export function simulateLeg(
  route: RouteIndex,
  stations: CandidateStation[],
  vehicle: Vehicle,
  startSoc: number,
  options: ScenarioOptions,
  planForOperator: (operatorId: string) => PricingPlan | undefined,
  choice: "cheapest" | "farthest",
  leg: "outbound" | "return" = "outbound",
): LegResult {
  const battery = vehicle.battery_useful_kwh;
  const consumption = vehicle.consumption_kwh_100;
  const minArrivalKwh = (battery * options.arrivalMinSoc) / 100;
  const reserveKwh = minArrivalKwh;

  const result: LegResult = {
    feasible: false,
    stops: [],
    energyRechargedKwh: 0,
    chargingCostEur: 0,
    chargingTimeMin: 0,
    detourTimeMin: 0,
    fixedStopTimeMin: 0,
    drivingTimeMin: 0,
    finalSoc: startSoc,
  };

  if (options.maxChargeSoc <= options.arrivalMinSoc) {
    return result;
  }

  const admissible = stations
    .filter(
      (s) =>
        s.detourMin <= options.maxDetourMin &&
        s.station.operator_id !== null &&
        planForOperator(s.station.operator_id) !== undefined,
    )
    .sort((a, b) => a.positionKm - b.positionKm);

  let currentKm = 0;
  let socKwh = (battery * startSoc) / 100;

  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    const energyToDest = energyBetweenKwh(route, currentKm, route.totalKm, consumption);
    if (socKwh - energyToDest >= minArrivalKwh - EPS) {
      result.drivingTimeMin += drivingTimeBetweenMin(
        route,
        currentKm,
        route.totalKm,
        options.speeds,
      );
      result.finalSoc = ((socKwh - energyToDest) / battery) * 100;
      result.feasible = true;
      return result;
    }

    const availableKwh = socKwh - reserveKwh;
    if (availableKwh <= EPS) return result;

    const halfDetourKmOf = (s: CandidateStation) => (s.detourKm ?? 0) / 2;
    const halfDetourEnergyOf = (s: CandidateStation) =>
      (halfDetourKmOf(s) * consumption.road) / 100;

    const candidates = admissible.filter(
      (s) =>
        s.positionKm > currentKm + EPS &&
        energyBetweenKwh(route, currentKm, s.positionKm, consumption) + halfDetourEnergyOf(s) <=
          availableKwh + EPS,
    );
    if (candidates.length === 0) return result;

    const arrivalSocAt = (s: CandidateStation) =>
      ((socKwh -
        (energyBetweenKwh(route, currentKm, s.positionKm, consumption) + halfDetourEnergyOf(s))) /
        battery) *
      100;

    let chosen: CandidateStation;
    if (choice === "farthest") {
      chosen = candidates[candidates.length - 1]!;
    } else {
      // Évite de s'arrêter batterie presque pleine : on privilégie les bornes où
      // on arrive dans la zone basse (fenêtre [arrivalMinSoc, arrivalMinSoc + 25 %]),
      // avec repli sur toute borne permettant une charge utile sous maxChargeSoc.
      const useful = candidates.filter((s) => arrivalSocAt(s) < options.maxChargeSoc - 2);
      const lowWindowMax = Math.min(options.arrivalMinSoc + 25, options.maxChargeSoc - 10);
      const inLowWindow = useful.filter((s) => arrivalSocAt(s) <= lowWindowMax);
      const pool = inLowWindow.length > 0 ? inLowWindow : useful;

      if (pool.length === 0) {
        // Cas limite : toutes les bornes atteignables sont très proches du départ.
        // On avance le plus loin possible plutôt que de s'arrêter trop tôt.
        chosen = candidates[candidates.length - 1]!;
      } else {
        chosen = pool.reduce((best, s) => {
          const priceS = planForOperator(s.station.operator_id!)!.price_per_kwh_eur;
          const priceBest = planForOperator(best.station.operator_id!)!.price_per_kwh_eur;
          if (priceS < priceBest - EPS) return s;
          if (Math.abs(priceS - priceBest) <= EPS && s.positionKm > best.positionKm) return s;
          return best;
        });
      }
    }

    const plan = planForOperator(chosen.station.operator_id!)!;
    const halfDetourKm = halfDetourKmOf(chosen);
    const halfDetourEnergy = halfDetourEnergyOf(chosen);
    const segmentBreakdown = roadBreakdownBetweenKm(route, currentKm, chosen.positionKm);
    segmentBreakdown.road += halfDetourKm;
    const segmentDistanceKm = chosen.positionKm - currentKm + halfDetourKm;
    const energyDriven =
      energyBetweenKwh(route, currentKm, chosen.positionKm, consumption) + halfDetourEnergy;

    result.drivingTimeMin += drivingTimeBetweenMin(
      route,
      currentKm,
      chosen.positionKm,
      options.speeds,
    );
    socKwh -= energyDriven;
    const arrivalSoc = (socKwh / battery) * 100;
    currentKm = chosen.positionKm;

    // Cible de charge : besoin pour rejoindre l'axe (retour de détour) puis la
    // destination avec le SOC minimal, plafonné au sweet spot (75 %).
    const energyToDestFromHere =
      energyBetweenKwh(route, currentKm, route.totalKm, consumption) + halfDetourEnergy;
    const neededSoc = ((energyToDestFromHere + minArrivalKwh) / battery) * 100;
    let targetSoc = Math.min(options.maxChargeSoc, neededSoc);
    if (targetSoc <= arrivalSoc + EPS) {
      if (arrivalSoc >= 99.5) return result;
      targetSoc = Math.min(
        100,
        Math.max(options.maxChargeSoc, Math.min(neededSoc, arrivalSoc + 10)),
      );
      if (targetSoc <= arrivalSoc + EPS) {
        targetSoc = Math.min(100, arrivalSoc + 1);
      }
    }

    const chargingTimeMin = chargingTimeMinutes({
      curve: vehicle.charging_curve,
      batteryUsefulKwh: battery,
      startSocPercent: arrivalSoc,
      targetSocPercent: targetSoc,
      stationPowerKw: chosen.station.power_max_kw,
    });
    const energyAddedKwh = ((targetSoc - arrivalSoc) / 100) * battery;
    const chargingCostEur = sessionCostEur(energyAddedKwh, plan);

    // En repartant de la borne vers l'axe, on consomme l'autre moitié du détour.
    socKwh = (battery * targetSoc) / 100 - halfDetourEnergy;
    result.energyRechargedKwh += energyAddedKwh;
    result.chargingCostEur += chargingCostEur;
    result.chargingTimeMin += chargingTimeMin;
    result.detourTimeMin += chosen.detourMin;
    result.fixedStopTimeMin += options.fixedStopMin;
    result.stops.push({
      leg,
      stationId: chosen.station.id,
      stationName: chosen.station.name,
      operatorId: chosen.station.operator_id!,
      planId: plan.id,
      positionKm: chosen.positionKm,
      powerKw: chosen.station.power_max_kw,
      detourMin: chosen.detourMin,
      segmentDistanceKm,
      segmentEnergyKwh: energyDriven,
      segmentRoadBreakdownKm: segmentBreakdown,
      arrivalSoc,
      departureSoc: targetSoc,
      energyAddedKwh,
      chargingTimeMin,
      chargingCostEur,
    });
  }
  return result;
}

export interface ScenarioResult {
  title: string;
  operators: string[];
  plans: string[];
  feasible: boolean;
  totalCostEur: number;
  chargingCostEur: number;
  subscriptionCostEur: number;
  totalTimeMin: number;
  drivingTimeMin: number;
  chargingTimeMin: number;
  detourTimeMin: number;
  fixedStopTimeMin: number;
  numberOfStops: number;
  energyRechargedKwh: number;
  /** Énergie consommée sur tout le trajet (détours inclus), batterie de départ comprise. */ energyConsumedKwh: number;
  stops: StopDetail[];
}

export interface EstimateInput {
  vehicle: Vehicle;
  route: RouteIndex;
  stations: CandidateStation[];
  /** operatorId -> offres tarifaires. */
  pricing: Map<string, PricingPlan[]>;
  /** Restreint les calculs à une liste d'opérateurs (tous si omis). */
  allowedOperators?: string[];
  tripType: "one_way" | "round_trip";
  outboundStartSoc: number;
  returnStartSoc: number;
  options?: Partial<ScenarioOptions>;
  thermal?: { consumptionL100: number; fuelPriceEurL: number };
}

export interface EstimateResult {
  routeSummary: {
    distanceKm: number;
    drivingTimeMin: number;
    tripType: string;
    roadBreakdownKm: RoadBreakdownKm;
    averageConsumptionKwh100: number;
  };
  evScenarios: ScenarioResult[];
  noSubscriptionScenario: ScenarioResult | null;
  thermalReference: {
    fuelCostEur: number;
    drivingTimeMin: number;
    consumptionL100: number;
    fuelPriceEurL: number;
  } | null;
  feasibleScenarioCount: number;
}

interface ScenarioSpec {
  planForOperator: (operatorId: string) => PricingPlan | undefined;
  choice: "cheapest" | "farthest";
}

function cheapestPlan(plans: PricingPlan[], subscription: boolean): PricingPlan | undefined {
  return plans
    .filter((p) => p.requires_subscription === subscription)
    .sort((a, b) => a.price_per_kwh_eur - b.price_per_kwh_eur)[0];
}

function runSpec(
  input: EstimateInput,
  options: ScenarioOptions,
  spec: ScenarioSpec,
): ScenarioResult | null {
  const outbound = simulateLeg(
    input.route,
    input.stations,
    input.vehicle,
    input.outboundStartSoc,
    options,
    spec.planForOperator,
    spec.choice,
    "outbound",
  );
  if (!outbound.feasible) return null;

  let ret: LegResult | null = null;
  if (input.tripType === "round_trip") {
    const mirroredStations = input.stations.map((s) => ({
      ...s,
      positionKm: input.route.totalKm - s.positionKm,
    }));
    ret = simulateLeg(
      mirrorRoute(input.route),
      mirroredStations,
      input.vehicle,
      input.returnStartSoc,
      options,
      spec.planForOperator,
      spec.choice,
      "return",
    );
    if (!ret.feasible) return null;
  }

  const legs = ret ? [outbound, ret] : [outbound];
  const stops = legs.flatMap((l) => l.stops);
  const plansUsed = [
    ...new Map(
      stops.map((s) => [s.planId, input.pricing.get(s.operatorId)?.find((p) => p.id === s.planId)]),
    ).values(),
  ].filter((p): p is PricingPlan => p !== undefined);

  const chargingCostEur = legs.reduce((sum, l) => sum + l.chargingCostEur, 0);
  const subCostEur = subscriptionCostEur(plansUsed);
  const drivingTimeMin = legs.reduce((sum, l) => sum + l.drivingTimeMin, 0);
  const chargingTimeMin = legs.reduce((sum, l) => sum + l.chargingTimeMin, 0);
  const detourTimeMin = legs.reduce((sum, l) => sum + l.detourTimeMin, 0);
  const fixedStopTimeMin = legs.reduce((sum, l) => sum + l.fixedStopTimeMin, 0);

  return {
    title: "",
    operators: [...new Set(stops.map((s) => s.operatorId))].sort(),
    plans: [...new Set(stops.map((s) => s.planId))].sort(),
    feasible: true,
    totalCostEur: chargingCostEur + subCostEur,
    chargingCostEur,
    subscriptionCostEur: subCostEur,
    totalTimeMin: drivingTimeMin + chargingTimeMin + detourTimeMin + fixedStopTimeMin,
    drivingTimeMin,
    chargingTimeMin,
    detourTimeMin,
    fixedStopTimeMin,
    numberOfStops: stops.length,
    energyRechargedKwh: legs.reduce((sum, l) => sum + l.energyRechargedKwh, 0),
    energyConsumedKwh: legs.reduce(
      (sum, l, i) =>
        sum +
        (((i === 0 ? input.outboundStartSoc : input.returnStartSoc) - l.finalSoc) / 100) *
          input.vehicle.battery_useful_kwh +
        l.energyRechargedKwh,
      0,
    ),
    stops,
  };
}

/** Génère, simule et classe tous les scénarios (CDC §6.4, §6.7, RG-004, RG-008). */
export function estimate(input: EstimateInput): EstimateResult {
  const options: ScenarioOptions = { ...DEFAULT_OPTIONS, ...input.options };
  const allowedSet = input.allowedOperators ? new Set(input.allowedOperators) : null;
  const eligibleStations = allowedSet
    ? input.stations.filter(
        (s) => s.station.operator_id !== null && allowedSet.has(s.station.operator_id),
      )
    : input.stations;
  const scopedInput: EstimateInput =
    eligibleStations === input.stations ? input : { ...input, stations: eligibleStations };

  const operatorsPresent = [
    ...new Set(
      eligibleStations
        .map((s) => s.station.operator_id)
        .filter((id): id is string => id !== null && input.pricing.has(id)),
    ),
  ].sort();

  const specs: ScenarioSpec[] = [];

  // 1 opérateur : chaque offre de chaque opérateur présent.
  for (const op of operatorsPresent) {
    for (const plan of input.pricing.get(op) ?? []) {
      specs.push({
        planForOperator: (id) => (id === op ? plan : undefined),
        choice: "farthest",
      });
    }
  }

  // 2 opérateurs : offres représentatives (meilleure sans abo + meilleure avec abo).
  for (let i = 0; i < operatorsPresent.length; i++) {
    for (let j = i + 1; j < operatorsPresent.length; j++) {
      const a = operatorsPresent[i]!;
      const b = operatorsPresent[j]!;
      const repsA = representativePlans(input.pricing.get(a) ?? []);
      const repsB = representativePlans(input.pricing.get(b) ?? []);
      for (const pa of repsA) {
        for (const pb of repsB) {
          specs.push({
            planForOperator: (id) => (id === a ? pa : id === b ? pb : undefined),
            choice: "cheapest",
          });
        }
      }
    }
  }

  // Sans abonnement : meilleure offre sans abo de chaque opérateur, choix dynamique.
  const noSubMap = new Map<string, PricingPlan>();
  for (const op of operatorsPresent) {
    const plan = cheapestPlan(input.pricing.get(op) ?? [], false);
    if (plan) noSubMap.set(op, plan);
  }
  const noSubSpec: ScenarioSpec = {
    planForOperator: (id) => noSubMap.get(id),
    choice: "cheapest",
  };

  // Simulation + dédoublonnage (clé = ensemble des offres réellement utilisées).
  const byKey = new Map<string, ScenarioResult>();
  const keep = (scenario: ScenarioResult | null) => {
    if (!scenario) return;
    const key = scenario.plans.join("|");
    const existing = byKey.get(key);
    if (!existing || scenario.totalCostEur < existing.totalCostEur) {
      byKey.set(key, scenario);
    }
  };
  for (const spec of specs) keep(runSpec(scopedInput, options, spec));
  const noSubscription = runSpec(scopedInput, options, noSubSpec);

  // Élimine les scénarios multi-opérateurs strictement dominés par un scénario
  // à 1 opérateur (ex. Atlante + Lidl plus cher et plus lent que Lidl seul).
  const singleOpScenarios = [...byKey.values()].filter((s) => s.operators.length <= 1);
  const nonDominated = [...byKey.values()].filter((s) => {
    if (s.operators.length <= 1) return true;
    return !singleOpScenarios.some(
      (single) =>
        single.operators.every((op) => s.operators.includes(op)) &&
        single.totalCostEur <= s.totalCostEur + EPS &&
        single.totalTimeMin <= s.totalTimeMin + EPS,
    );
  });

  const ranked = nonDominated.sort(
    (a, b) =>
      a.totalCostEur - b.totalCostEur ||
      a.totalTimeMin - b.totalTimeMin ||
      a.numberOfStops - b.numberOfStops ||
      a.detourTimeMin - b.detourTimeMin,
  );

  // Sélectionne jusqu'à 2 scénarios recommandés distincts de `noSubscription`
  // et utilisant des combinaisons d'opérateurs différentes, pour garantir
  // 3 propositions réellement différentes à l'utilisateur.
  const noSubPlansKey = noSubscription ? noSubscription.plans.join("|") : null;
  const noSubOpsKey = noSubscription ? noSubscription.operators.join("|") : null;
  const picked: ScenarioResult[] = [];
  const usedOpsKeys = new Set<string>();
  if (noSubOpsKey !== null && noSubscription && noSubscription.numberOfStops > 0) {
    usedOpsKeys.add(noSubOpsKey);
  }

  for (const candidate of ranked) {
    if (picked.length >= 2) break;
    if (candidate.numberOfStops === 0 && noSubscription?.numberOfStops === 0) continue;
    if (noSubPlansKey !== null && candidate.plans.join("|") === noSubPlansKey) continue;
    const opsKey = candidate.operators.join("|");
    if (usedOpsKeys.has(opsKey)) continue;
    usedOpsKeys.add(opsKey);
    picked.push(candidate);
  }

  // Si aucune recharge n'est nécessaire (0 arrêt) ou s'il n'existe aucun autre
  // scénario distinct de `noSubscription`, on évite tout doublon.
  const onlyNoSubExists = noSubscription !== null && picked.length === 0;

  const evScenarios: ScenarioResult[] = onlyNoSubExists
    ? [
        {
          ...noSubscription,
          title:
            noSubscription.numberOfStops === 0 ? "Aucune recharge nécessaire" : "Sans abonnement",
        },
      ]
    : picked.map((s, i) => ({
        ...s,
        title:
          noSubscription && s.totalCostEur <= noSubscription.totalCostEur + EPS && i === 0
            ? "Le moins cher"
            : i === 0
              ? "Option opérateur"
              : "Alternative",
      }));

  const factor = input.tripType === "round_trip" ? 2 : 1;
  const distanceKm = input.route.totalKm * factor;
  const drivingTimeMin =
    drivingTimeBetweenMin(input.route, 0, input.route.totalKm, options.speeds) * factor;
  const oneWayBreakdown = roadBreakdownBetweenKm(input.route, 0, input.route.totalKm);
  const roadBreakdownKm: RoadBreakdownKm = {
    city: oneWayBreakdown.city * factor,
    road: oneWayBreakdown.road * factor,
    motorway: oneWayBreakdown.motorway * factor,
  };
  const totalRouteEnergyKwh =
    energyBetweenKwh(input.route, 0, input.route.totalKm, input.vehicle.consumption_kwh_100) *
    factor;
  const averageConsumptionKwh100 = distanceKm > 0 ? (totalRouteEnergyKwh / distanceKm) * 100 : 0;

  return {
    routeSummary: {
      distanceKm,
      drivingTimeMin,
      tripType: input.tripType,
      roadBreakdownKm,
      averageConsumptionKwh100,
    },
    evScenarios,
    noSubscriptionScenario:
      !onlyNoSubExists && noSubscription ? { ...noSubscription, title: "Sans abonnement" } : null,
    thermalReference: input.thermal
      ? {
          fuelCostEur: thermalCostEur(
            distanceKm,
            input.thermal.consumptionL100,
            input.thermal.fuelPriceEurL,
          ),
          drivingTimeMin,
          consumptionL100: input.thermal.consumptionL100,
          fuelPriceEurL: input.thermal.fuelPriceEurL,
        }
      : null,
    feasibleScenarioCount: ranked.length,
  };
}

function representativePlans(plans: PricingPlan[]): PricingPlan[] {
  const noSub = cheapestPlan(plans, false);
  const sub = cheapestPlan(plans, true);
  return [noSub, sub].filter((p): p is PricingPlan => p !== undefined);
}
