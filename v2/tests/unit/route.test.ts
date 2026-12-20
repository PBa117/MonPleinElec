import { describe, expect, it } from "vitest";
import { drivingTimeBetweenMin, energyBetweenKwh, indexRoute, mirrorRoute } from "@/core/route";

const consumption = { city: 15, road: 18, motorway: 22 };

describe("indexRoute / energyBetweenKwh", () => {
  it("intègre l'énergie sur des legs mixtes", () => {
    const route = indexRoute([
      { distanceKm: 10, roadType: "city" },
      { distanceKm: 50, roadType: "road" },
      { distanceKm: 200, roadType: "motorway" },
    ]);
    expect(route.totalKm).toBe(260);
    // 10×0,15 + 50×0,18 + 200×0,22 = 1,5 + 9 + 44 = 54,5
    expect(energyBetweenKwh(route, 0, 260, consumption)).toBeCloseTo(54.5, 9);
    // tronçon autoroute seul : 100 km × 0,22 = 22
    expect(energyBetweenKwh(route, 100, 200, consumption)).toBeCloseTo(22, 9);
  });

  it("rejette une distance négative ou un intervalle inversé", () => {
    expect(() => indexRoute([{ distanceKm: -1, roadType: "city" }])).toThrow(RangeError);
    const route = indexRoute([{ distanceKm: 10, roadType: "city" }]);
    expect(() => energyBetweenKwh(route, 5, 2, consumption)).toThrow(RangeError);
  });
});

describe("drivingTimeBetweenMin", () => {
  it("utilise les vitesses par type de route", () => {
    const route = indexRoute([
      { distanceKm: 30, roadType: "city" },
      { distanceKm: 110, roadType: "motorway" },
    ]);
    // 30/30×60 + 110/110×60 = 60 + 60 = 120 min
    expect(drivingTimeBetweenMin(route, 0, 140)).toBeCloseTo(120, 9);
  });
});

describe("mirrorRoute", () => {
  it("inverse l'ordre des legs pour le retour", () => {
    const route = indexRoute([
      { distanceKm: 10, roadType: "city" },
      { distanceKm: 200, roadType: "motorway" },
    ]);
    const mirrored = mirrorRoute(route);
    expect(mirrored.totalKm).toBe(210);
    expect(mirrored.legs[0]?.roadType).toBe("motorway");
    expect(mirrored.legs[1]?.roadType).toBe("city");
    // même énergie totale
    expect(energyBetweenKwh(mirrored, 0, 210, consumption)).toBeCloseTo(
      energyBetweenKwh(route, 0, 210, consumption),
      9,
    );
  });
});
