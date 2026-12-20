/**
 * Géométrie pure : polyligne, distances, projection de points.
 * Utilisée pour positionner les bornes le long d'un itinéraire réel.
 * Aucune dépendance externe.
 */

export type LonLat = [number, number];

export interface Polyline {
  points: LonLat[];
  /** Distance cumulée (km) à chaque point. */
  cumulativeKm: number[];
  totalKm: number;
}

const EARTH_RADIUS_KM = 6371;

export function haversineKm(a: LonLat, b: LonLat): number {
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLon = ((b[0] - a[0]) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a[1] * Math.PI) / 180) * Math.cos((b[1] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function buildPolyline(points: LonLat[]): Polyline {
  const cumulativeKm: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const cur = points[i]!;
    cumulativeKm.push(cumulativeKm[i - 1]! + haversineKm(prev, cur));
  }
  return { points, cumulativeKm, totalKm: cumulativeKm[cumulativeKm.length - 1] ?? 0 };
}

export interface Projection {
  /** Position (km) le long de la polyligne du point projeté. */
  positionKm: number;
  /** Distance perpendiculaire (km) entre le point et la polyligne. */
  distanceKm: number;
}

/**
 * Projette un point sur la polyligne (approximation équirectangulaire locale,
 * suffisante à l'échelle d'un corridor de quelques km).
 */
export function projectPoint(polyline: Polyline, point: LonLat): Projection {
  let best: Projection = { positionKm: 0, distanceKm: Number.POSITIVE_INFINITY };
  const latRef = (point[1] * Math.PI) / 180;
  const kmPerDegLon = (Math.PI / 180) * EARTH_RADIUS_KM * Math.cos(latRef);
  const kmPerDegLat = (Math.PI / 180) * EARTH_RADIUS_KM;

  for (let i = 1; i < polyline.points.length; i++) {
    const a = polyline.points[i - 1]!;
    const b = polyline.points[i]!;
    // coordonnées locales en km
    const ax = a[0] * kmPerDegLon;
    const ay = a[1] * kmPerDegLat;
    const bx = b[0] * kmPerDegLon;
    const by = b[1] * kmPerDegLat;
    const px = point[0] * kmPerDegLon;
    const py = point[1] * kmPerDegLat;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const dist = Math.hypot(px - cx, py - cy);
    if (dist < best.distanceKm) {
      const segKm = polyline.cumulativeKm[i]! - polyline.cumulativeKm[i - 1]!;
      best = {
        positionKm: polyline.cumulativeKm[i - 1]! + t * segKm,
        distanceKm: dist,
      };
    }
  }
  return best;
}
