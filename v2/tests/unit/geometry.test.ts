import { describe, expect, it } from "vitest";
import { buildPolyline, haversineKm, projectPoint, type LonLat } from "@/core/geometry";

describe("haversineKm", () => {
  it("Paris → Lyon ≈ 391 km", () => {
    const paris: LonLat = [2.3522, 48.8566];
    const lyon: LonLat = [4.8357, 45.764];
    expect(haversineKm(paris, lyon)).toBeCloseTo(391, 0);
  });

  it("distance nulle entre un point et lui-même", () => {
    expect(haversineKm([2, 48], [2, 48])).toBe(0);
  });
});

describe("buildPolyline / projectPoint", () => {
  // Itinéraire simplifié : 3 points alignés en longitude à latitude 45.
  const points: LonLat[] = [
    [2, 45],
    [3, 45],
    [4, 45],
  ];
  const polyline = buildPolyline(points);

  it("calcule la distance cumulée (à quelques mètres près, non-additivité haversine)", () => {
    expect(polyline.totalKm).toBeCloseTo(haversineKm([2, 45], [4, 45]), 1);
    expect(polyline.cumulativeKm[1]).toBeCloseTo(haversineKm([2, 45], [3, 45]), 6);
  });

  it("projette un point sur l'axe au bon kilométrage", () => {
    const p = projectPoint(polyline, [3, 45.001]);
    expect(p.positionKm).toBeCloseTo(polyline.totalKm / 2, 1);
    expect(p.distanceKm).toBeLessThan(0.2);
  });

  it("mesure la distance perpendiculaire d'un point hors axe", () => {
    const p = projectPoint(polyline, [3, 45.1]);
    expect(p.distanceKm).toBeCloseTo(11.1, 0);
  });

  it("borne la projection aux extrémités", () => {
    const before = projectPoint(polyline, [1, 45]);
    expect(before.positionKm).toBe(0);
    const after = projectPoint(polyline, [5, 45]);
    expect(after.positionKm).toBeCloseTo(polyline.totalKm, 6);
  });
});
