/**
 * Implémentation OpenRouteService du RoutingProvider.
 * Clé API lue côté serveur uniquement (ORS_API_KEY, jamais exposée au client).
 *
 * NB : api.openrouteservice.org a été fermé le 24/11/2026 au profit de
 * api.heigit.org (mêmes services, même clé, seuls les URL changent).
 */

import { buildPolyline, type LonLat } from "@/core/geometry";
import type { RouteLeg } from "@/core/route";
import { withCache } from "./cache";
import type { Coordinates, GeocodedPlace, RoutedTrip, RoutingProvider } from "./provider";
import { readExtrasRanges, roadTypePerSegment, type RouteStep } from "./waytypes";

const BASE_URL = process.env.ORS_BASE_URL ?? "https://api.heigit.org";
/** Structure HeiGIT : api.heigit.org/<service>/<version>/ */
const DIRECTIONS_URL = `${BASE_URL}/openrouteservice/v2/directions`;
const GEOCODE_URL = `${BASE_URL}/pelias/v1/search`;

export class OrsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "OrsError";
  }
}

export class OrsProvider implements RoutingProvider {
  constructor(private readonly apiKey: string) {
    if (!apiKey) throw new Error("ORS_API_KEY manquante");
  }

  async geocode(query: string): Promise<GeocodedPlace[]> {
    const url = new URL(GEOCODE_URL);
    url.searchParams.set("text", query);
    url.searchParams.set("boundary.country", "FR");
    url.searchParams.set("size", "5");
    const res = await fetch(url, { headers: { Authorization: this.apiKey } });
    if (!res.ok) throw new OrsError(`Géocodage impossible (${res.status})`, res.status);
    const body = (await res.json()) as {
      features?: Array<{ properties?: { label?: string }; geometry?: { coordinates?: number[] } }>;
    };
    return (body.features ?? [])
      .map((f) => {
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) return null;
        return { label: f.properties?.label ?? query, lon: coords[0]!, lat: coords[1]! };
      })
      .filter((p): p is GeocodedPlace => p !== null);
  }

  async route(origin: Coordinates, destination: Coordinates): Promise<RoutedTrip> {
    const res = await fetch(`${DIRECTIONS_URL}/driving-car/geojson`, {
      method: "POST",
      headers: {
        Authorization: this.apiKey,
        "Content-Type": "application/json",
        Accept: "application/geo+json, application/json",
      },
      body: JSON.stringify({
        coordinates: [
          [origin.lon, origin.lat],
          [destination.lon, destination.lat],
        ],
        extra_info: ["waytype", "waycategory"],
        instructions: true,
        preference: "fastest",
      }),
    });
    if (!res.ok) {
      throw new OrsError(`Calcul d'itinéraire impossible (${res.status})`, res.status);
    }
    const body = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: LonLat[] };
        properties?: {
          summary?: { distance?: number; duration?: number };
          segments?: Array<{ steps?: RouteStep[] }>;
          extras?: Record<string, { values?: number[][] }>;
        };
      }>;
    };
    const feature = body.features?.[0];
    const points = feature?.geometry?.coordinates;
    const summary = feature?.properties?.summary;
    if (!points || points.length < 2 || !summary?.distance || !summary.duration) {
      throw new OrsError("Réponse d'itinéraire incomplète", 502);
    }

    const polyline = buildPolyline(points);
    const waytypes = readExtrasRanges(feature?.properties?.extras, "waytypes");
    const waycategories = readExtrasRanges(feature?.properties?.extras, "waycategories");
    const steps = (feature?.properties?.segments ?? []).flatMap((seg) => seg.steps ?? []);
    const types = roadTypePerSegment(points.length - 1, waytypes, waycategories, steps);

    // Regroupe les segments consécutifs de même type en legs.
    const legs: RouteLeg[] = [];
    for (let i = 1; i < points.length; i++) {
      const distanceKm = polyline.cumulativeKm[i]! - polyline.cumulativeKm[i - 1]!;
      if (distanceKm <= 0) continue;
      const roadType = types[i - 1]!;
      const prev = legs[legs.length - 1];
      if (prev && prev.roadType === roadType) {
        prev.distanceKm += distanceKm;
      } else {
        legs.push({ distanceKm, roadType });
      }
    }

    return {
      points,
      legs,
      distanceKm: summary.distance / 1000,
      durationMin: summary.duration / 60,
    };
  }
}

let cached: RoutingProvider | null = null;

/** Provider serveur avec cache, instancié à la demande depuis l'environnement. */
export function getRoutingProvider(): RoutingProvider {
  if (cached) return cached;
  const key = process.env.ORS_API_KEY;
  if (!key) throw new Error("ORS_API_KEY manquante (voir .env.example)");
  cached = withCache(new OrsProvider(key));
  return cached;
}
