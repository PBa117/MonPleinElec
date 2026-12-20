import { describe, expect, it } from "vitest";
import { classifyRoadType, readExtrasRanges, roadTypePerSegment } from "@/lib/routing/waytypes";

describe("classifyRoadType", () => {
  it("sans vitesse : bit Highway de waycategory → autoroute", () => {
    expect(classifyRoadType(1, 1)).toBe("motorway");
    expect(classifyRoadType(1, 3)).toBe("motorway"); // highway + tollway
  });

  it("sans vitesse : waytype 3 (Street) → ville, sinon route", () => {
    expect(classifyRoadType(3, 0)).toBe("city");
    expect(classifyRoadType(1, 0)).toBe("road");
    expect(classifyRoadType(2, 2)).toBe("road");
    expect(classifyRoadType(0, 0)).toBe("road");
  });

  it("avec vitesse réelle ORS : classe ville (<55), route (55-95) et voie express/autoroute (>=95)", () => {
    // Grand boulevard urbain (waytype=1) à 30 km/h → ville
    expect(classifyRoadType(1, 0, 30)).toBe("city");
    // Voie express RN12 à 110 km/h (waycategory=0) → motorway
    expect(classifyRoadType(1, 0, 110)).toBe("motorway");
    // Périphérique tagué motorway (waycategory=1) à 70 km/h → road
    expect(classifyRoadType(1, 1, 70)).toBe("road");
    // Autoroute à 125 km/h → motorway
    expect(classifyRoadType(1, 3, 125)).toBe("motorway");
  });
});

describe("readExtrasRanges / roadTypePerSegment", () => {
  const extras = {
    waytypes: {
      values: [
        [0, 2, 3],
        [2, 5, 1],
      ],
    },
    waycategories: {
      values: [
        [0, 2, 0],
        [2, 5, 1],
      ],
    },
  };

  it("accepte les clés pluriel et singulier", () => {
    expect(readExtrasRanges(extras, "waytypes")).toHaveLength(2);
    expect(readExtrasRanges({ waytype: { values: [[0, 1, 2]] } }, "waytypes")).toHaveLength(1);
    expect(readExtrasRanges(undefined, "waytypes")).toHaveLength(0);
  });

  it("respecte les intervalles semi-ouverts [start, end) sur les segments", () => {
    const types = roadTypePerSegment(
      5,
      readExtrasRanges(extras, "waytypes"),
      readExtrasRanges(extras, "waycategories"),
    );
    expect(types).toEqual(["city", "city", "motorway", "motorway", "motorway"]);
  });

  it("intègre la vitesse des steps ORS par tronçon", () => {
    const types = roadTypePerSegment(
      5,
      [{ start: 0, end: 5, value: 1 }],
      [{ start: 0, end: 5, value: 0 }],
      [
        { distance: 3000, duration: 360, way_points: [0, 2] }, // 30 km/h → city
        { distance: 10000, duration: 450, way_points: [2, 3] }, // 80 km/h → road
        { distance: 22000, duration: 720, way_points: [3, 5] }, // 110 km/h → motorway
      ],
    );
    expect(types).toEqual(["city", "city", "road", "motorway", "motorway"]);
  });
});
