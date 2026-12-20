/**
 * Temps de recharge — CDC v2 §6.3.
 * Puissance effective = min(puissance borne, puissance véhicule au SOC courant).
 * Intégration par tranches de 1 % de SOC sur la courbe interpolée linéairement.
 * Module pur : aucune dépendance à Next.js, à la base ou au réseau.
 */

import type { ChargingCurve } from "./schemas";

/** Puissance (kW) acceptée par le véhicule à un SOC donné, interpolation linéaire. */
export function vehiclePowerAtSoc(curve: ChargingCurve, socPercent: number): number {
  if (socPercent < 0 || socPercent > 100) {
    throw new RangeError(`SOC hors bornes [0, 100] : ${socPercent}`);
  }
  const first = curve[0];
  const last = curve[curve.length - 1];
  if (!first || !last) throw new Error("courbe de charge vide");
  if (socPercent <= first.soc) return first.power_kw;
  if (socPercent >= last.soc) return last.power_kw;

  for (let i = 1; i < curve.length; i++) {
    const lower = curve[i - 1];
    const upper = curve[i];
    if (!lower || !upper) continue;
    if (socPercent <= upper.soc) {
      const ratio = (socPercent - lower.soc) / (upper.soc - lower.soc);
      return lower.power_kw + ratio * (upper.power_kw - lower.power_kw);
    }
  }
  return last.power_kw;
}

export interface ChargingTimeInput {
  curve: ChargingCurve;
  batteryUsefulKwh: number;
  startSocPercent: number;
  targetSocPercent: number;
  stationPowerKw: number;
}

/**
 * Temps de recharge (minutes) entre deux SOC.
 * La puissance effective est évaluée au milieu de chaque tranche de 1 % de SOC.
 */
export function chargingTimeMinutes(input: ChargingTimeInput): number {
  const { curve, batteryUsefulKwh, startSocPercent, targetSocPercent, stationPowerKw } = input;
  if (startSocPercent < 0 || targetSocPercent > 100) {
    throw new RangeError("SOC hors bornes [0, 100]");
  }
  if (targetSocPercent < startSocPercent) {
    throw new RangeError("le SOC cible est inférieur au SOC de départ");
  }
  if (stationPowerKw <= 0) throw new RangeError("puissance de borne invalide");
  if (targetSocPercent === startSocPercent) return 0;

  const kwhPerPercent = batteryUsefulKwh / 100;
  let timeHours = 0;

  for (let soc = startSocPercent; soc < targetSocPercent; soc += 1) {
    const sliceEnd = Math.min(soc + 1, targetSocPercent);
    const slicePercent = sliceEnd - soc;
    const midSoc = soc + slicePercent / 2;
    const effectivePower = Math.max(1, Math.min(stationPowerKw, vehiclePowerAtSoc(curve, midSoc)));
    timeHours += (kwhPerPercent * slicePercent) / effectivePower;
  }

  return timeHours * 60;
}
