/**
 * Essai de fumée : exécute le moteur sur les vraies stations importées,
 * projetées sur un corridor simplifié (en attendant le routage phase 3).
 * Usage : npx tsx scripts/smoke-estimate.ts
 */
import fs from "node:fs";
import path from "node:path";
import { indexRoute } from "../src/core/route";
import { estimate, type CandidateStation } from "../src/core/scenarios";
import {
  pricingPlanSchema,
  vehicleSchema,
  type PricingPlan,
  type Station,
} from "../src/core/schemas";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA = path.join(ROOT, "data");

const vehicle = vehicleSchema.parse(
  JSON.parse(fs.readFileSync(path.join(DATA, "vehicles/renault-scenic-e-tech-87.json"), "utf8")),
);

const pricing = new Map<string, PricingPlan[]>();
for (const file of fs.readdirSync(path.join(DATA, "pricing")).filter((f) => f.endsWith(".json"))) {
  const raw = JSON.parse(fs.readFileSync(path.join(DATA, "pricing", file), "utf8")) as {
    operator_id: string;
    plans: unknown[];
  };
  pricing.set(
    raw.operator_id,
    raw.plans.map((p) =>
      pricingPlanSchema.parse({ operator_id: raw.operator_id, ...(p as object) }),
    ),
  );
}

const stations: Station[] = JSON.parse(fs.readFileSync(path.join(DATA, "stations.json"), "utf8"));

// Corridor Paris → Lyon (axe nord-sud simplifié) : on projette les bornes
// proches de l'axe sur la distance cumulée. Approximation en attendant ORS.
const ORIGIN = { lat: 48.8566, lon: 2.3522 };
const DEST = { lat: 45.764, lon: 4.8357 };
const axisLenKm = haversine(ORIGIN, DEST);

function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const candidates: CandidateStation[] = [];
for (const s of stations) {
  if (s.operator_id === null || !pricing.has(s.operator_id)) continue;
  const dOrigin = haversine(ORIGIN, { lat: s.latitude, lon: s.longitude });
  const dDest = haversine(DEST, { lat: s.latitude, lon: s.longitude });
  // borne proche de l'axe si la somme des distances ≈ distance axe (détour faible)
  const detourKm = dOrigin + dDest - axisLenKm;
  if (detourKm > 15) continue;
  const positionKm = dOrigin;
  if (positionKm < 0 || positionKm > axisLenKm) continue;
  candidates.push({ station: s, positionKm, detourMin: (detourKm / 80) * 60 });
}

const route = indexRoute([{ distanceKm: axisLenKm, roadType: "motorway" }]);
const start = Date.now();
const result = estimate({
  vehicle,
  route,
  stations: candidates,
  pricing,
  tripType: "round_trip",
  outboundStartSoc: 100,
  returnStartSoc: 100,
  thermal: { consumptionL100: 6.5, fuelPriceEurL: 1.85 },
});
const elapsed = Date.now() - start;

console.log(
  `Corridor Paris → Lyon : ${axisLenKm.toFixed(0)} km, ${candidates.length} bornes candidates`,
);
console.log(`Calcul : ${elapsed} ms, scénarios faisables : ${result.feasibleScenarioCount}`);
for (const s of result.evScenarios) {
  console.log(
    `  [${s.title}] ${s.operators.join("+")} — ${s.totalCostEur.toFixed(2)} € ` +
      `(recharge ${s.chargingCostEur.toFixed(2)} + abo ${s.subscriptionCostEur.toFixed(2)}), ` +
      `${s.numberOfStops} arrêts, ${Math.round(s.totalTimeMin)} min`,
  );
}
if (result.noSubscriptionScenario) {
  const s = result.noSubscriptionScenario;
  console.log(
    `  [Sans abonnement] ${s.operators.join("+")} — ${s.totalCostEur.toFixed(2)} €, ${s.numberOfStops} arrêts`,
  );
}
console.log(`  Thermique : ${result.thermalReference?.fuelCostEur.toFixed(2)} €`);
