import { describe, expect, it } from "vitest";
import { chargingTimeMinutes, vehiclePowerAtSoc } from "@/core/charging";
import type { ChargingCurve } from "@/core/schemas";

/** Courbe plate : 150 kW sur toute la plage. */
const flatCurve: ChargingCurve = [
  { soc: 0, power_kw: 150 },
  { soc: 100, power_kw: 150 },
];

/** Courbe décroissante simplifiée. */
const taperedCurve: ChargingCurve = [
  { soc: 0, power_kw: 150 },
  { soc: 50, power_kw: 150 },
  { soc: 80, power_kw: 60 },
  { soc: 100, power_kw: 20 },
];

describe("vehiclePowerAtSoc", () => {
  it("interpole linéairement entre deux points", () => {
    expect(vehiclePowerAtSoc(taperedCurve, 65)).toBeCloseTo(105, 10);
  });

  it("borne aux extrémités de la courbe", () => {
    expect(vehiclePowerAtSoc(taperedCurve, 0)).toBe(150);
    expect(vehiclePowerAtSoc(taperedCurve, 100)).toBe(20);
  });

  it("rejette un SOC hors bornes", () => {
    expect(() => vehiclePowerAtSoc(flatCurve, 101)).toThrow(RangeError);
  });
});

describe("chargingTimeMinutes", () => {
  it("courbe plate, borne plus puissante : 50 kWh à 150 kW = 20 min", () => {
    const minutes = chargingTimeMinutes({
      curve: flatCurve,
      batteryUsefulKwh: 100,
      startSocPercent: 10,
      targetSocPercent: 60,
      stationPowerKw: 350,
    });
    expect(minutes).toBeCloseTo(20, 6);
  });

  it("la puissance de la borne limite la charge : 50 kWh à 50 kW = 60 min", () => {
    const minutes = chargingTimeMinutes({
      curve: flatCurve,
      batteryUsefulKwh: 100,
      startSocPercent: 10,
      targetSocPercent: 60,
      stationPowerKw: 50,
    });
    expect(minutes).toBeCloseTo(60, 6);
  });

  it("gère les tranches fractionnaires (10,5 % -> 12 %)", () => {
    const minutes = chargingTimeMinutes({
      curve: flatCurve,
      batteryUsefulKwh: 100,
      startSocPercent: 10.5,
      targetSocPercent: 12,
      stationPowerKw: 150,
    });
    // 1,5 kWh à 150 kW = 0,6 min
    expect(minutes).toBeCloseTo(0.6, 6);
  });

  it("retourne 0 pour une charge nulle", () => {
    expect(
      chargingTimeMinutes({
        curve: flatCurve,
        batteryUsefulKwh: 100,
        startSocPercent: 50,
        targetSocPercent: 50,
        stationPowerKw: 150,
      }),
    ).toBe(0);
  });

  it("le temps croît avec le SOC cible (courbe décroissante)", () => {
    const base = { curve: taperedCurve, batteryUsefulKwh: 87, stationPowerKw: 350 };
    const t1 = chargingTimeMinutes({ ...base, startSocPercent: 10, targetSocPercent: 50 });
    const t2 = chargingTimeMinutes({ ...base, startSocPercent: 10, targetSocPercent: 80 });
    expect(t2).toBeGreaterThan(t1);
  });

  it("rejette des entrées invalides", () => {
    const base = { curve: flatCurve, batteryUsefulKwh: 100, stationPowerKw: 150 };
    expect(() =>
      chargingTimeMinutes({ ...base, startSocPercent: 60, targetSocPercent: 50 }),
    ).toThrow(RangeError);
    expect(() =>
      chargingTimeMinutes({ ...base, startSocPercent: 10, targetSocPercent: 101 }),
    ).toThrow(RangeError);
    expect(() =>
      chargingTimeMinutes({
        ...base,
        startSocPercent: 10,
        targetSocPercent: 60,
        stationPowerKw: 0,
      }),
    ).toThrow(RangeError);
  });
});
