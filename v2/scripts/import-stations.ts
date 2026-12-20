/**
 * Import des bornes depuis le CSV consolidé IRVE (ODRE) — CDC v2 §7.1.
 *
 * Nettoyage appliqué :
 * - puissance nominale >= 100 kW et connecteur CCS (RG-001) ;
 * - accès public uniquement ("Accès libre", variantes d'encodage incluses) ;
 * - bornes gratuites exclues (comptées dans le rapport, décision documentée) ;
 * - coordonnées valides et en France métropolitaine ;
 * - dédoublonnage des points de charge (id_pdc_itinerance, puissance max conservée) ;
 * - regroupement en stations (id_station_itinerance) ;
 * - normalisation des opérateurs via data/operators/aliases.json ;
 * - validation Zod de chaque station.
 *
 * Sorties : data/stations.json et data/import-report.json.
 * Le chargement PostgreSQL/PostGIS sera ajouté en phase 3 ; ce script produit
 * le jeu de données nettoyé qui l'alimentera.
 *
 * Usage : npx tsx scripts/import-stations.ts [chemin_csv]
 */
import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse";
import {
  normalizeOperatorName,
  resolveOperator,
  type OperatorAliases,
} from "../src/core/operators";
import { stationSchema, type Station } from "../src/core/schemas";

const ROOT = path.resolve(import.meta.dirname, "..");
const csvPath =
  process.argv[2] ??
  path.resolve(ROOT, "../consolidation-etalab-schema-irve-statique-v-2.3.1-20260709.csv");
const aliases: OperatorAliases = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/operators/aliases.json"), "utf8"),
);
const accessOverrides: Record<string, { accept_reserved_access: boolean }> = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/operators/access-overrides.json"), "utf8"),
);
const enseigneOverrides: Array<{
  operator_id: string;
  match: string;
  mode: "equals" | "contains";
}> = JSON.parse(fs.readFileSync(path.join(ROOT, "data/operators/enseigne-overrides.json"), "utf8"));
const connectorOverrides: Record<string, { assume_ccs_min_power_kw: number }> = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/operators/connector-overrides.json"), "utf8"),
);

/** Règle d'enseigne : appliquée seulement si l'opérateur n'est pas résolu par nom. */
function resolveByEnseigne(enseigne: string): string | null {
  const n = normalizeOperatorName(enseigne);
  if (!n) return null;
  for (const rule of enseigneOverrides) {
    const target = normalizeOperatorName(rule.match);
    if (rule.mode === "equals" ? n === target : n.includes(target)) {
      return rule.operator_id;
    }
  }
  return null;
}

const SOURCE = "ODRE consolidation-etalab-schema-irve-statique-v-2.3.1-20260709";
const TODAY = new Date().toISOString().slice(0, 10);

// France métropolitaine (Corse incluse).
const FRANCE_BOUNDS = { latMin: 41.3, latMax: 51.2, lonMin: -5.2, lonMax: 9.6 };

interface RawPoint {
  stationKey: string;
  pointId: string;
  name: string;
  operatorRaw: string;
  enseigne: string;
  address: string;
  city: string;
  power: number;
  lat: number;
  lon: number;
  chademo: boolean;
}

const counters = {
  total_rows: 0,
  excluded_power_or_connector: 0,
  connector_override_applied: 0,
  excluded_restricted_access: 0,
  access_override_applied: 0,
  excluded_free: 0,
  excluded_invalid_coordinates: 0,
  excluded_out_of_france: 0,
  duplicate_points_removed: 0,
  stations_invalid: 0,
};
const unknownOperators = new Map<string, number>();
const points = new Map<string, RawPoint>();

function isPublicAccess(raw: string): boolean {
  const n = normalizeOperatorName(raw);
  return n.startsWith("acc") && n.includes("libre");
}

function parseCoordinates(record: Record<string, string>): { lat: number; lon: number } | null {
  let lat = Number.parseFloat(record.consolidated_latitude ?? "");
  let lon = Number.parseFloat(record.consolidated_longitude ?? "");
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    // Repli : coordonneesXY au format "[lon,lat]".
    const match = (record.coordonneesXY ?? "").match(/\[\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\]/);
    if (match) {
      lon = Number.parseFloat(match[1] ?? "");
      lat = Number.parseFloat(match[2] ?? "");
    }
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

const parser = parse({ columns: true, skip_empty_lines: true, relax_column_count: true });

parser.on("readable", () => {
  let record: Record<string, string>;
  while ((record = parser.read()) !== null) {
    counters.total_rows++;

    const power = Number.parseFloat(record.puissance_nominale ?? "");
    if (!Number.isFinite(power) || power < 100) {
      counters.excluded_power_or_connector++;
      continue;
    }
    const operatorRaw = (record.nom_operateur ?? "").trim();
    const operatorId =
      resolveOperator(operatorRaw, aliases) ?? resolveByEnseigne(record.nom_enseigne ?? "");
    const ccs = (record.prise_type_combo_ccs ?? "").toLowerCase() === "true";
    if (!ccs) {
      const override = operatorId ? connectorOverrides[operatorId] : undefined;
      if (override && power >= override.assume_ccs_min_power_kw) {
        counters.connector_override_applied++;
      } else {
        counters.excluded_power_or_connector++;
        continue;
      }
    }
    const publicAccess =
      isPublicAccess(record.condition_acces ?? "") ||
      (operatorId !== null && accessOverrides[operatorId]?.accept_reserved_access === true);
    if (!publicAccess) {
      counters.excluded_restricted_access++;
      continue;
    }
    if (!isPublicAccess(record.condition_acces ?? "")) {
      counters.access_override_applied++;
    }
    if ((record.gratuit ?? "").toLowerCase() === "true") {
      counters.excluded_free++;
      continue;
    }
    const coords = parseCoordinates(record);
    if (!coords) {
      counters.excluded_invalid_coordinates++;
      continue;
    }
    if (
      coords.lat < FRANCE_BOUNDS.latMin ||
      coords.lat > FRANCE_BOUNDS.latMax ||
      coords.lon < FRANCE_BOUNDS.lonMin ||
      coords.lon > FRANCE_BOUNDS.lonMax
    ) {
      counters.excluded_out_of_france++;
      continue;
    }

    const pointId = (record.id_pdc_itinerance ?? "").trim();
    if (!pointId) {
      counters.excluded_invalid_coordinates++;
      continue;
    }
    const existing = points.get(pointId);
    if (existing) {
      counters.duplicate_points_removed++;
      if (power > existing.power) existing.power = power;
      continue;
    }

    points.set(pointId, {
      stationKey: (record.id_station_itinerance ?? "").trim() || pointId,
      pointId,
      name: (record.nom_station ?? "").trim() || pointId,
      operatorRaw: (record.nom_operateur ?? "").trim(),
      enseigne: (record.nom_enseigne ?? "").trim(),
      address: (record.adresse_station ?? "").trim(),
      city: (record.consolidated_commune ?? "").trim(),
      power,
      lat: coords.lat,
      lon: coords.lon,
      chademo: (record.prise_type_chademo ?? "").toLowerCase() === "true",
    });
  }
});

parser.on("error", (err) => {
  console.error(`Erreur de lecture CSV : ${err.message}`);
  process.exitCode = 1;
});

parser.on("end", () => {
  // Regroupement des points en stations.
  const stationGroups = new Map<string, RawPoint[]>();
  for (const point of points.values()) {
    const group = stationGroups.get(point.stationKey);
    if (group) group.push(point);
    else stationGroups.set(point.stationKey, [point]);
  }

  const stations: Station[] = [];
  const invalidSamples: Array<{ id: string; error: string }> = [];
  const byOperator = new Map<string, number>();

  for (const [stationKey, group] of stationGroups) {
    const first = group[0];
    if (!first) continue;
    const operatorRaw = group.find((p) => p.operatorRaw)?.operatorRaw ?? "";
    const enseigne = group.find((p) => p.enseigne)?.enseigne ?? "";
    const operatorId = resolveOperator(operatorRaw, aliases) ?? resolveByEnseigne(enseigne);
    if (!operatorId && operatorRaw) {
      unknownOperators.set(operatorRaw, (unknownOperators.get(operatorRaw) ?? 0) + 1);
    }

    const candidate = {
      id: stationKey,
      source_id: stationKey,
      name: first.name,
      operator_id: operatorId,
      latitude: first.lat,
      longitude: first.lon,
      address: first.address || undefined,
      city: first.city || undefined,
      power_max_kw: Math.max(...group.map((p) => p.power)),
      current_type: "DC",
      connector_types: group.some((p) => p.chademo) ? ["CCS", "CHAdeMO"] : ["CCS"],
      public_access: true,
      source: SOURCE,
      last_imported_at: TODAY,
    };

    const result = stationSchema.safeParse(candidate);
    if (!result.success) {
      counters.stations_invalid++;
      if (invalidSamples.length < 20) {
        invalidSamples.push({ id: stationKey, error: result.error.message });
      }
      continue;
    }
    stations.push(result.data);
    const key = operatorId ?? "(non normalisé)";
    byOperator.set(key, (byOperator.get(key) ?? 0) + 1);
  }

  const report = {
    source_file: path.basename(csvPath),
    generated_at: new Date().toISOString(),
    ...counters,
    unique_points_kept: points.size,
    stations_kept: stations.length,
    stations_by_operator: Object.fromEntries([...byOperator.entries()].sort((a, b) => b[1] - a[1])),
    unknown_operators_top: Object.fromEntries(
      [...unknownOperators.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30),
    ),
    invalid_samples: invalidSamples,
  };

  fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "data/stations.json"), JSON.stringify(stations));
  fs.writeFileSync(path.join(ROOT, "data/import-report.json"), JSON.stringify(report, null, 2));

  console.log(`Lignes lues : ${counters.total_rows}`);
  console.log(`Points uniques conservés : ${points.size}`);
  console.log(`Stations valides : ${stations.length} (invalides : ${counters.stations_invalid})`);
  console.log("Rapport : data/import-report.json");
});

fs.createReadStream(csvPath).pipe(parser);
