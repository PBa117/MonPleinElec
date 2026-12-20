/**
 * Modèle d'itinéraire abstrait — CDC v2 §6.1.
 * Le moteur travaille sur un itinéraire 1D (legs typés + bornes positionnées).
 * L'alimentation réelle (OpenRouteService + PostGIS) est la phase 3 ;
 * ce module reste pur et testable sans réseau.
 */

export type RoadType = "city" | "road" | "motorway";

export interface RouteLeg {
  distanceKm: number;
  roadType: RoadType;
}

export interface IndexedLeg {
  startKm: number;
  endKm: number;
  roadType: RoadType;
}

export interface RouteIndex {
  legs: IndexedLeg[];
  totalKm: number;
}

export interface ConsumptionKwh100 {
  city: number;
  road: number;
  motorway: number;
}

/** Vitesses moyennes par défaut (km/h), en attendant les temps réels du routeur. */
export interface SpeedsKmh {
  city: number;
  road: number;
  motorway: number;
}

export const DEFAULT_SPEEDS: SpeedsKmh = { city: 30, road: 80, motorway: 110 };

export function indexRoute(legs: RouteLeg[]): RouteIndex {
  const indexed: IndexedLeg[] = [];
  let cursor = 0;
  for (const leg of legs) {
    if (leg.distanceKm < 0) throw new RangeError("distance de leg négative");
    indexed.push({ startKm: cursor, endKm: cursor + leg.distanceKm, roadType: leg.roadType });
    cursor += leg.distanceKm;
  }
  return { legs: indexed, totalKm: cursor };
}

export interface RoadBreakdownKm {
  city: number;
  road: number;
  motorway: number;
}

/** Distance (km) par type de route entre deux positions kilométriques. */
export function roadBreakdownBetweenKm(
  route: RouteIndex,
  fromKm: number,
  toKm: number,
): RoadBreakdownKm {
  if (toKm < fromKm) throw new RangeError("toKm < fromKm");
  const breakdown: RoadBreakdownKm = { city: 0, road: 0, motorway: 0 };
  for (const leg of route.legs) {
    const overlap = Math.min(toKm, leg.endKm) - Math.max(fromKm, leg.startKm);
    if (overlap > 0) {
      breakdown[leg.roadType] += overlap;
    }
  }
  return breakdown;
}

/** Énergie (kWh) consommée entre deux positions kilométriques. */
export function energyBetweenKwh(
  route: RouteIndex,
  fromKm: number,
  toKm: number,
  consumption: ConsumptionKwh100,
): number {
  const breakdown = roadBreakdownBetweenKm(route, fromKm, toKm);
  return (
    (breakdown.city * consumption.city +
      breakdown.road * consumption.road +
      breakdown.motorway * consumption.motorway) /
    100
  );
}

/** Temps de conduite (min) entre deux positions, selon les vitesses par type. */
export function drivingTimeBetweenMin(
  route: RouteIndex,
  fromKm: number,
  toKm: number,
  speeds: SpeedsKmh = DEFAULT_SPEEDS,
): number {
  if (toKm < fromKm) throw new RangeError("toKm < fromKm");
  let minutes = 0;
  for (const leg of route.legs) {
    const overlap = Math.min(toKm, leg.endKm) - Math.max(fromKm, leg.startKm);
    if (overlap > 0) {
      minutes += (overlap / speeds[leg.roadType]) * 60;
    }
  }
  return minutes;
}

/** Miroir d'un itinéraire pour le trajet retour (les positions sont inversées). */
export function mirrorRoute(route: RouteIndex): RouteIndex {
  const legs: RouteLeg[] = route.legs
    .slice()
    .reverse()
    .map((leg) => ({ distanceKm: leg.endKm - leg.startKm, roadType: leg.roadType }));
  return indexRoute(legs);
}
