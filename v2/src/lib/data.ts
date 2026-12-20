/**
 * Accès aux données versionnées côté serveur : véhicules, tarifs, stations.
 * Les stations proviennent de l'import ODRE nettoyé (data/stations.json).
 * Le chargement PostgreSQL/PostGIS remplacera ce module en production (CDC §5.1).
 */

import fs from "node:fs";
import path from "node:path";
import { buildPolyline, projectPoint, type LonLat } from "@/core/geometry";
import type { CandidateStation } from "@/core/scenarios";
import {
  operatorSchema,
  pricingPlanSchema,
  vehicleSchema,
  type Operator,
  type PricingPlan,
  type Station,
  type Vehicle,
} from "@/core/schemas";

const DATA_DIR = path.join(process.cwd(), "data");
const OPERATOR_CONFIG_FILES = new Set([
  "aliases.json",
  "access-overrides.json",
  "enseigne-overrides.json",
  "connector-overrides.json",
]);

let stationsCache: Station[] | null = null;
let vehiclesCache: Vehicle[] | null = null;
let operatorsCache: Map<string, Operator> | null = null;
let pricingCache: Map<string, PricingPlan[]> | null = null;

export function loadStations(): Station[] {
  if (!stationsCache) {
    stationsCache = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "stations.json"), "utf8"));
  }
  return stationsCache!;
}

export function loadVehicles(): Vehicle[] {
  if (!vehiclesCache) {
    const dir = path.join(DATA_DIR, "vehicles");
    vehiclesCache = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => vehicleSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))));
  }
  return vehiclesCache!;
}

export function loadOperators(): Map<string, Operator> {
  if (!operatorsCache) {
    operatorsCache = new Map();
    const dir = path.join(DATA_DIR, "operators");
    for (const file of fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json") && !OPERATOR_CONFIG_FILES.has(f))) {
      const op = operatorSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")));
      operatorsCache.set(op.id, op);
    }
  }
  return operatorsCache;
}

export function loadPricing(): Map<string, PricingPlan[]> {
  if (!pricingCache) {
    pricingCache = new Map();
    const dir = path.join(DATA_DIR, "pricing");
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as {
        operator_id: string;
        plans: unknown[];
      };
      pricingCache.set(
        raw.operator_id,
        raw.plans.map((p) =>
          pricingPlanSchema.parse({ operator_id: raw.operator_id, ...(p as object) }),
        ),
      );
    }
  }
  return pricingCache;
}

export function loadImportDate(): string | null {
  const reportPath = path.join(DATA_DIR, "import-report.json");
  if (!fs.existsSync(reportPath)) return null;
  const report = JSON.parse(fs.readFileSync(reportPath, "utf8")) as { generated_at?: string };
  return report.generated_at ?? null;
}

export interface AlongRouteOptions {
  /** Largeur du corridor de part et d'autre de l'itinéraire (km). */
  corridorKm?: number;
  /** Vitesse moyenne (km/h) pour estimer le temps de détour aller-retour. */
  detourSpeedKmh?: number;
}

/**
 * Bornes candidates le long d'un itinéraire réel.
 * positionKm = projection sur la polyligne ; détour ≈ 2 × distance perpendiculaire.
 * Approximation documentée en attendant PostGIS + pgRouting (phase 3bis).
 */
export function stationsAlongRoute(
  points: LonLat[],
  options: AlongRouteOptions = {},
): CandidateStation[] {
  const corridorKm = options.corridorKm ?? 10;
  const detourSpeedKmh = options.detourSpeedKmh ?? 50;
  const polyline = buildPolyline(points);

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of points) {
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  const latPad = corridorKm / 111;
  const lonPad = corridorKm / (111 * Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180)) || 1);

  const candidates: CandidateStation[] = [];
  for (const station of loadStations()) {
    if (
      station.latitude < minLat - latPad ||
      station.latitude > maxLat + latPad ||
      station.longitude < minLon - lonPad ||
      station.longitude > maxLon + lonPad
    ) {
      continue;
    }
    const projection = projectPoint(polyline, [station.longitude, station.latitude]);
    if (projection.distanceKm > corridorKm) continue;
    candidates.push({
      station,
      positionKm: projection.positionKm,
      detourKm: 2 * projection.distanceKm,
      detourMin: ((2 * projection.distanceKm) / detourSpeedKmh) * 60,
    });
  }
  return candidates;
}
