/**
 * Classification des tronçons ORS en ville / route / autoroute — CDC v2 §6.1.
 *
 * ORS encode `waytype` et `waycategory` sur des intervalles de segments [start, end)
 * (segment i = arête entre points[i] et points[i + 1]).
 *
 * Limite constatée des seuls tags OSM/ORS en France :
 * - Les voies express à 110 km/h (RN12, RN165…) sont taguées `highway=trunk`
 *   (waycategory=0, waytype=1), donc non marquées comme autoroute.
 * - Les grands boulevards urbains sont tagués `highway=primary` (waytype=1)
 *   alors qu'on y roule à 25-45 km/h.
 * - Les périphériques (70 km/h) sont tagués `highway=motorway` mais consomment
 *   comme de la route, pas comme de l'autoroute à 130 km/h.
 *
 * Pour corriger ces biais, on combine la vitesse réelle des `steps` ORS
 * (`distance / duration`) avec `waytype` et `waycategory` :
 * - vitesse < 55 km/h → "city"
 * - vitesse >= 95 km/h → "motorway" (autoroute 130 & voie express 110)
 * - 55 <= vitesse < 95 km/h → "city" si waytype === 3 (rue), sinon "road"
 * Sans `steps` (repli), on s'appuie sur `waycategory` (bit 1) et `waytype`.
 */

import type { RoadType } from "../../core/route";

export interface ExtrasRange {
  start: number;
  end: number;
  value: number;
}

export interface RouteStep {
  distance: number; // mètres
  duration: number; // secondes
  way_points: [number, number]; // [startIdx, endIdx]
}

export function classifyRoadType(
  waytype: number,
  waycategory: number,
  speedKmh?: number | null,
): RoadType {
  if (typeof speedKmh === "number" && Number.isFinite(speedKmh) && speedKmh > 0) {
    if (speedKmh < 55) return "city";
    if (speedKmh >= 95) return "motorway";
    return waytype === 3 ? "city" : "road";
  }
  if ((waycategory & 1) !== 0) return "motorway";
  if (waytype === 3) return "city";
  return "road";
}

/** Extrait les plages [début, fin, valeur] d'un extra ORS (clé pluriel ou singulier). */
export function readExtrasRanges(
  extras: Record<string, { values?: number[][] }> | undefined,
  name: "waytypes" | "waycategories",
): ExtrasRange[] {
  const singular = name === "waytypes" ? "waytype" : "waycategory";
  const block = extras?.[name] ?? extras?.[singular];
  if (!block?.values) return [];
  return block.values
    .filter((v) => v.length >= 3)
    .map((v) => ({ start: v[0]!, end: v[1]!, value: v[2]! }));
}

/**
 * Type de route pour chaque segment `i` (arête entre points[i] et points[i + 1]).
 * `segmentCount` vaut `points.length - 1`.
 */
export function roadTypePerSegment(
  segmentCount: number,
  waytypes: ExtrasRange[],
  waycategories: ExtrasRange[],
  steps: RouteStep[] = [],
): RoadType[] {
  if (segmentCount <= 0) return [];
  const waytypeAt = new Array<number>(segmentCount).fill(0);
  const waycategoryAt = new Array<number>(segmentCount).fill(0);
  const speedAt = new Array<number | null>(segmentCount).fill(null);

  for (const r of waytypes) {
    const end = Math.min(r.end, segmentCount);
    for (let i = Math.max(0, r.start); i < end; i++) waytypeAt[i] = r.value;
  }
  for (const r of waycategories) {
    const end = Math.min(r.end, segmentCount);
    for (let i = Math.max(0, r.start); i < end; i++) waycategoryAt[i] = r.value;
  }
  for (const step of steps) {
    if (step.duration <= 0 || step.distance <= 0) continue;
    const speedKmh = step.distance / 1000 / (step.duration / 3600);
    const [start, rawEnd] = step.way_points;
    const end = Math.min(rawEnd, segmentCount);
    for (let i = Math.max(0, start); i < end; i++) speedAt[i] = speedKmh;
  }

  const types = new Array<RoadType>(segmentCount);
  for (let i = 0; i < segmentCount; i++) {
    types[i] = classifyRoadType(waytypeAt[i]!, waycategoryAt[i]!, speedAt[i]);
  }
  return types;
}
