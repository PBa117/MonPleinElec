/**
 * Essai de fumée bout-en-bout avec OpenRouteService réel.
 * Usage : node --env-file=.env.local --import tsx scripts/smoke-route.ts "Paris" "Biarritz"
 */
import { indexRoute } from "../src/core/route";
import { estimate } from "../src/core/scenarios";
import { loadPricing, loadVehicles, stationsAlongRoute } from "../src/lib/data";
import { getRoutingProvider } from "../src/lib/routing/ors";

const originQuery = process.argv[2] ?? "Paris";
const destinationQuery = process.argv[3] ?? "Biarritz";

async function main() {
  const provider = getRoutingProvider();
  const vehicle = loadVehicles().find((v) => v.id === "renault-scenic-e-tech-87")!;

  console.log(`Géocodage : ${originQuery} → ${destinationQuery}`);
  const [origins, destinations] = await Promise.all([
    provider.geocode(originQuery),
    provider.geocode(destinationQuery),
  ]);
  const origin = origins[0]!;
  const destination = destinations[0]!;
  console.log(`  ${origin.label} (${origin.lat.toFixed(4)}, ${origin.lon.toFixed(4)})`);
  console.log(
    `  ${destination.label} (${destination.lat.toFixed(4)}, ${destination.lon.toFixed(4)})`,
  );

  console.log("Calcul de l'itinéraire ORS…");
  const routed = await provider.route(origin, destination);
  const counts = routed.legs.reduce<Record<string, number>>((acc, leg) => {
    acc[leg.roadType] = (acc[leg.roadType] ?? 0) + leg.distanceKm;
    return acc;
  }, {});
  console.log(
    `  ${routed.distanceKm.toFixed(1)} km, ${Math.round(routed.durationMin)} min, ` +
      `${routed.points.length} points, ${routed.legs.length} legs`,
  );
  console.log(
    `  Répartition : ville ${counts.city?.toFixed(1) ?? 0} km, route ${counts.road?.toFixed(1) ?? 0} km, autoroute ${counts.motorway?.toFixed(1) ?? 0} km`,
  );

  const candidates = stationsAlongRoute(routed.points);
  console.log(`Bornes candidates le long du trajet : ${candidates.length}`);

  const start = Date.now();
  const result = estimate({
    vehicle,
    route: indexRoute(routed.legs),
    stations: candidates,
    pricing: loadPricing(),
    tripType: "round_trip",
    outboundStartSoc: 100,
    returnStartSoc: 100,
    thermal: { consumptionL100: 6.5, fuelPriceEurL: 1.85 },
  });
  console.log(
    `Moteur : ${Date.now() - start} ms, ${result.feasibleScenarioCount} scénarios faisables`,
  );

  for (const s of result.evScenarios) {
    console.log(
      `  [${s.title}] ${s.operators.join("+")} — ${s.totalCostEur.toFixed(2)} € ` +
        `(recharge ${s.chargingCostEur.toFixed(2)} + abo ${s.subscriptionCostEur.toFixed(2)}), ` +
        `${s.numberOfStops} arrêts, recharge ${Math.round(s.chargingTimeMin)} min`,
    );
  }
  if (result.noSubscriptionScenario) {
    const s = result.noSubscriptionScenario;
    console.log(
      `  [Sans abonnement] ${s.operators.join("+")} — ${s.totalCostEur.toFixed(2)} €, ${s.numberOfStops} arrêts`,
    );
  }
  console.log(`  Thermique : ${result.thermalReference?.fuelCostEur.toFixed(2)} €`);
}

main().catch((err) => {
  console.error("Échec :", err);
  process.exit(1);
});
