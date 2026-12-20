/**
 * Règles de calcul d'énergie — CDC v2 §6.1 et §6.2.
 * Module pur : aucune dépendance à Next.js, à la base ou au réseau.
 */

export interface TripSegmentsKm {
  city: number;
  road: number;
  motorway: number;
}

export interface ConsumptionKwh100 {
  city: number;
  road: number;
  motorway: number;
}

/** Énergie (kWh) correspondant à un SOC (%) sur une batterie utile donnée. */
export function kwhAtSoc(batteryUsefulKwh: number, socPercent: number): number {
  assertSoc(socPercent);
  return (batteryUsefulKwh * socPercent) / 100;
}

/** SOC (%) correspondant à une énergie (kWh). */
export function socAtKwh(batteryUsefulKwh: number, energyKwh: number): number {
  return (energyKwh / batteryUsefulKwh) * 100;
}

/** Énergie consommée sur un segment (CDC v2 §6.1). */
export function segmentEnergyKwh(distanceKm: number, consumptionKwh100: number): number {
  if (distanceKm < 0) throw new RangeError("distance négative");
  return (distanceKm * consumptionKwh100) / 100;
}

/** Énergie totale d'un trajet, par type de route (CDC v2 §6.1). */
export function tripEnergyKwh(segments: TripSegmentsKm, consumption: ConsumptionKwh100): number {
  return (
    segmentEnergyKwh(segments.city, consumption.city) +
    segmentEnergyKwh(segments.road, consumption.road) +
    segmentEnergyKwh(segments.motorway, consumption.motorway)
  );
}

/** Énergie utilisable entre le départ et le SOC minimal d'arrivée (CDC v2 §6.2). */
export function usableEnergyKwh(
  batteryUsefulKwh: number,
  startSocPercent: number,
  arrivalMinSocPercent: number,
): number {
  assertSoc(startSocPercent);
  assertSoc(arrivalMinSocPercent);
  if (arrivalMinSocPercent > startSocPercent) {
    throw new RangeError("le SOC minimal d'arrivée dépasse le SOC de départ");
  }
  return kwhAtSoc(batteryUsefulKwh, startSocPercent - arrivalMinSocPercent);
}

/** Une recharge est-elle nécessaire pour ce trajet ? (CDC v2 §6.2). */
export function needsCharging(
  tripEnergy: number,
  batteryUsefulKwh: number,
  startSocPercent: number,
  arrivalMinSocPercent: number,
): boolean {
  return tripEnergy > usableEnergyKwh(batteryUsefulKwh, startSocPercent, arrivalMinSocPercent);
}

function assertSoc(socPercent: number): void {
  if (socPercent < 0 || socPercent > 100) {
    throw new RangeError(`SOC hors bornes [0, 100] : ${socPercent}`);
  }
}
