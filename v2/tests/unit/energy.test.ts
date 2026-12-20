import { describe, expect, it } from "vitest";
import {
  kwhAtSoc,
  needsCharging,
  segmentEnergyKwh,
  socAtKwh,
  tripEnergyKwh,
  usableEnergyKwh,
} from "@/core/energy";

describe("kwhAtSoc / socAtKwh", () => {
  it("convertit SOC et énergie (exemple CDC : 77 kWh à 100 %)", () => {
    expect(kwhAtSoc(77, 100)).toBe(77);
    expect(kwhAtSoc(77, 15)).toBeCloseTo(11.55, 10);
    expect(socAtKwh(77, 11.55)).toBeCloseTo(15, 10);
  });

  it("rejette un SOC hors bornes", () => {
    expect(() => kwhAtSoc(77, -1)).toThrow(RangeError);
    expect(() => kwhAtSoc(77, 101)).toThrow(RangeError);
  });
});

describe("segmentEnergyKwh / tripEnergyKwh", () => {
  it("calcule l'énergie d'un segment", () => {
    expect(segmentEnergyKwh(100, 21)).toBeCloseTo(21, 10);
    expect(segmentEnergyKwh(0, 21)).toBe(0);
  });

  it("additionne ville, route et autoroute (CDC v2 §6.1)", () => {
    const energy = tripEnergyKwh(
      { city: 10, road: 50, motorway: 700 },
      { city: 14.5, road: 16.5, motorway: 21 },
    );
    // 1,45 + 8,25 + 147 = 156,7 kWh
    expect(energy).toBeCloseTo(156.7, 10);
  });

  it("rejette une distance négative", () => {
    expect(() => segmentEnergyKwh(-1, 21)).toThrow(RangeError);
  });
});

describe("usableEnergyKwh / needsCharging", () => {
  it("calcule l'énergie utilisable (exemple CDC : 77 kWh, 100 % -> 15 %)", () => {
    expect(usableEnergyKwh(77, 100, 15)).toBeCloseTo(65.45, 10);
  });

  it("rejette un SOC minimal supérieur au SOC de départ", () => {
    expect(() => usableEnergyKwh(77, 10, 15)).toThrow(RangeError);
  });

  it("détecte le besoin de recharge à la frontière exacte", () => {
    const usable = usableEnergyKwh(77, 100, 15);
    expect(needsCharging(usable, 77, 100, 15)).toBe(false);
    expect(needsCharging(usable + 0.001, 77, 100, 15)).toBe(true);
    expect(needsCharging(usable - 1, 77, 100, 15)).toBe(false);
  });
});
