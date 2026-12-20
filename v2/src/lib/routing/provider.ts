/**
 * Interface de routage — CDC v2 §5.1.
 * OpenRouteService au démarrage ; migration possible vers OSRM auto-hébergé.
 */

import type { LonLat } from "@/core/geometry";
import type { RouteLeg } from "@/core/route";

export interface Coordinates {
  lat: number;
  lon: number;
}

export interface GeocodedPlace {
  label: string;
  lat: number;
  lon: number;
}

export interface RoutedTrip {
  points: LonLat[];
  legs: RouteLeg[];
  distanceKm: number;
  durationMin: number;
}

export interface RoutingProvider {
  geocode(query: string): Promise<GeocodedPlace[]>;
  route(origin: Coordinates, destination: Coordinates): Promise<RoutedTrip>;
}
