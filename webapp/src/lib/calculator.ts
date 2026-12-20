import fs from 'fs';
import path from 'path';
import { mergeOperatorsWithOverrides } from './tariffsStorage';

const HARD_MAX_SOC = 85; // RG-009: never exceed 85% at a charging stop

function normalizeStationPowerKw(rawPower: unknown): number {
  const value = Number(rawPower);
  if (!Number.isFinite(value) || value <= 0) return Infinity;
  // Some IRVE entries mistakenly store watts instead of kW (e.g. 160000 instead of 160)
  return value > 1000 ? value / 1000 : value;
}

function getVehiclePowerAtSoc(
  curve: { soc: number; power_kw: number }[],
  soc: number,
  maxDcPowerKw?: number,
  stationPowerKw?: number
): number {
  const sorted = [...curve].sort((a, b) => a.soc - b.soc);
  if (sorted.length === 0) return Math.max(1, Math.min(maxDcPowerKw || 100, normalizeStationPowerKw(stationPowerKw)));

  let vehiclePower = sorted[0].power_kw;
  if (soc <= sorted[0].soc) {
    vehiclePower = sorted[0].power_kw;
  } else if (soc >= sorted[sorted.length - 1].soc) {
    vehiclePower = sorted[sorted.length - 1].power_kw;
  } else {
    for (let i = 0; i < sorted.length - 1; i++) {
      const lower = sorted[i];
      const upper = sorted[i + 1];
      if (soc >= lower.soc && soc <= upper.soc) {
        const ratio = upper.soc === lower.soc ? 0 : (soc - lower.soc) / (upper.soc - lower.soc);
        vehiclePower = lower.power_kw + ratio * (upper.power_kw - lower.power_kw);
        break;
      }
    }
  }

  const vehicleCap = Number.isFinite(maxDcPowerKw) && (maxDcPowerKw as number) > 0 ? (maxDcPowerKw as number) : Infinity;
  const stationCap = normalizeStationPowerKw(stationPowerKw);
  return Math.max(1, Math.min(vehiclePower, vehicleCap, stationCap));
}

function calculateChargingTime(
  curve: { soc: number; power_kw: number }[],
  startSoc: number,
  targetSoc: number,
  batterySize: number,
  maxDcPowerKw?: number,
  stationPowerKw?: number
): number {
  if (targetSoc <= startSoc) return 0;

  let s = startSoc;
  let timeHours = 0;

  while (s < targetSoc) {
    const nextS = Math.min(targetSoc, Math.floor(s) + 1);
    const midSoc = (s + nextS) / 2;
    const power = getVehiclePowerAtSoc(curve, midSoc, maxDcPowerKw, stationPowerKw);
    const energyKwh = ((nextS - s) / 100) * batterySize;
    timeHours += energyKwh / power;
    s = nextS;
  }

  return timeHours * 60; // minutes
}

/**
 * Determine the optimal upper SOC limit for intermediate stops from the vehicle's
 * optimal_charge metadata, falling back to the charging-curve power drop-off knee.
 */
function getOptimalMaxSoc(vehicle: any): number {
  const configured = Number(vehicle?.optimal_charge?.max_soc);
  if (Number.isFinite(configured) && configured > 0) {
    return Math.min(HARD_MAX_SOC, configured);
  }

  const curve: { soc: number; power_kw: number }[] = Array.isArray(vehicle?.charging_curve)
    ? [...vehicle.charging_curve].sort((a, b) => a.soc - b.soc)
    : [];
  if (curve.length === 0) return 80;

  const peakPower = Math.max(...curve.map(c => c.power_kw));
  const threshold = peakPower * 0.55;
  let knee = 80;
  for (const point of curve) {
    if (point.soc >= 50 && point.soc <= HARD_MAX_SOC && point.power_kw >= threshold) {
      knee = point.soc;
    }
  }
  return Math.min(HARD_MAX_SOC, knee);
}

function findMatchingOperator(station: any, operatorsData: any[]) {
  const opName = (station?.operator || '').toLowerCase();
  if (!opName) return null;
  for (const op of operatorsData) {
    if (opName.includes(op.operator_name.toLowerCase())) {
      return op;
    }
  }
  return null;
}

function getBasePriceForStation(station: any, operatorsData: any[]) {
  const op = findMatchingOperator(station, operatorsData);
  if (op) {
    const basePlan = op.plans.find((p: any) => !p.requires_subscription);
    if (basePlan) return basePlan.price_per_kwh_eur;
  }
  return 0.60; // fallback price
}

function pickBestStation(
  candidates: any[],
  distanceCovered: number,
  usableRangeKm: number,
  plan: any | null,
  targetOperator: any | null,
  operatorsData: any[]
) {
  if (candidates.length === 0) return null;

  if (plan === null) {
    // Dynamic cheapest without subscription:
    // 1. Prefer stations from the allowed/selected operators list
    const allowedCandidates = candidates.filter(s => findMatchingOperator(s, operatorsData) !== null);
    const pool = allowedCandidates.length > 0 ? allowedCandidates : candidates;

    // 2. Drive into the lower part of the battery (prefer last 30% of usable range,
    //    falling back to last 45%, then all candidates) to arrive on the fast part
    //    of the charging curve and minimize the total number of stops.
    const latePool = pool.filter(s => s.distance_from_origin_km >= distanceCovered + usableRangeKm * 0.70);
    const midPool = pool.filter(s => s.distance_from_origin_km >= distanceCovered + usableRangeKm * 0.55);
    const finalPool = latePool.length > 0 ? latePool : (midPool.length > 0 ? midPool : pool);

    return finalPool.reduce((best, s) => {
      const priceS = getBasePriceForStation(s, operatorsData);
      const priceBest = getBasePriceForStation(best, operatorsData);
      if (priceS < priceBest) return s;
      // Tie-break by furthest station to minimize stops
      if (priceS === priceBest && s.distance_from_origin_km > best.distance_from_origin_km) return s;
      return best;
    }, finalPool[0]);
  }

  // Operator-specific plan: prefer target operator, furthest reachable
  const opName = targetOperator.operator_name.toLowerCase();
  const opCandidates = candidates.filter(s => (s.operator || '').toLowerCase().includes(opName));
  if (opCandidates.length > 0) {
    return opCandidates[opCandidates.length - 1];
  }

  // Fallback to furthest reachable station (preferring allowed operators)
  const allowedFallback = candidates.filter(s => findMatchingOperator(s, operatorsData) !== null);
  const fallbackPool = allowedFallback.length > 0 ? allowedFallback : candidates;
  return fallbackPool[fallbackPool.length - 1];
}

export async function simulateRoute(params: any) {
  const { route, stations, vehicle_id, outbound_start_soc, return_start_soc, arrival_min_soc, trip_type } = params;

  const vehiclesData = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/data/donnees_vehicules.json'), 'utf8'));
  const defaultOperatorsData = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/data/tarif_operateurs.json'), 'utf8'));
  const allOperatorsData = Array.isArray(params.custom_operators)
    ? mergeOperatorsWithOverrides(defaultOperatorsData, params.custom_operators)
    : defaultOperatorsData;
  let operatorsData = allOperatorsData;

  if (params.selected_operators && params.selected_operators.length > 0) {
    operatorsData = allOperatorsData.filter((op: any) => params.selected_operators.includes(op.operator_id));
  }

  const vehicle = vehiclesData.find((v: any) => v.id === vehicle_id);
  if (!vehicle) throw new Error('Vehicle not found');

  const legDistance = route.distance_km;
  const totalDistance = trip_type === 'round_trip' ? legDistance * 2 : legDistance;
  const consumptionKwhPerKm = vehicle.consumption_kwh_100.motorway / 100;
  const battery = vehicle.battery_useful_kwh;
  const maxDcPowerKw = vehicle.max_dc_power_kw;
  const chargingCurve = vehicle.charging_curve || [];
  const optimalMaxSoc = getOptimalMaxSoc(vehicle);

  const kmPerSocPercent = battery / (100 * consumptionKwhPerKm);

  // Ensure stations are sorted by distance along outbound leg
  const outboundStations = [...stations].sort((a, b) => a.distance_from_origin_km - b.distance_from_origin_km);
  const returnStations = trip_type === 'round_trip'
    ? [...stations]
        .map(s => ({ ...s, distance_from_origin_km: Math.max(0, legDistance - s.distance_from_origin_km) }))
        .sort((a, b) => a.distance_from_origin_km - b.distance_from_origin_km)
    : [];

  function simulateLeg(
    startSoc: number,
    legLen: number,
    legStations: any[],
    plan: any | null,
    targetOperator: any | null
  ) {
    let currentSoc = startSoc;
    let distanceCovered = 0;
    let totalChargingTimeMins = 0;
    let totalChargingCost = 0;
    let stops = 0;
    const stopsDetails: any[] = [];
    const maxIterations = 50;
    let iterations = 0;

    while (distanceCovered < legLen && iterations < maxIterations) {
      iterations++;
      const distanceToDest = legLen - distanceCovered;
      const socNeededToDest = distanceToDest / kmPerSocPercent;

      if (currentSoc - socNeededToDest >= arrival_min_soc - 0.1) {
        distanceCovered = legLen;
        currentSoc -= socNeededToDest;
        break;
      }

      const usableSoc = Math.max(0, currentSoc - arrival_min_soc);
      const usableRangeKm = usableSoc * kmPerSocPercent;
      const maxReachDistance = distanceCovered + usableRangeKm;

      // Prefer stations strictly within arrival_min_soc range
      let candidates = legStations.filter(
        s => s.distance_from_origin_km > distanceCovered + 1 && s.distance_from_origin_km <= maxReachDistance
      );

      // Small stretch allowance only if strictly no station exists within arrival_min_soc
      if (candidates.length === 0) {
        candidates = legStations.filter(
          s => s.distance_from_origin_km > distanceCovered + 1 && s.distance_from_origin_km <= maxReachDistance + 10
        );
      }

      let bestStation = pickBestStation(
        candidates,
        distanceCovered,
        usableRangeKm,
        plan,
        targetOperator,
        operatorsData
      );

      if (!bestStation) {
        // Fallback to closest station ahead to avoid stalling
        bestStation = legStations.find(s => s.distance_from_origin_km > distanceCovered + 1) || null;
        if (!bestStation) break;
      }

      const distanceDriven = bestStation.distance_from_origin_km - distanceCovered;
      let arrivalSoc = currentSoc - distanceDriven / kmPerSocPercent;
      if (arrivalSoc < 0) arrivalSoc = 2;

      distanceCovered = bestStation.distance_from_origin_km;

      const remainingDistance = legLen - distanceCovered;
      const remainingSocNeeded = remainingDistance / kmPerSocPercent;
      // Exact departure SOC required to reach the leg destination with arrival_min_soc
      const exactSocToFinish = remainingSocNeeded + arrival_min_soc;

      let targetSoc: number;
      const isFinalStop = exactSocToFinish <= HARD_MAX_SOC;

      if (isFinalStop) {
        // Final stop for this leg: charge ONLY what's needed to finish cleanly at arrival_min_soc
        targetSoc = Math.max(arrivalSoc, exactSocToFinish);
      } else {
        // Intermediate stop: stay within the vehicle's optimal charging curve window (<= optimalMaxSoc)
        const fastZoneMax = Math.min(HARD_MAX_SOC, Math.max(arrivalSoc, optimalMaxSoc));
        const fastRangeKm = Math.max(0, fastZoneMax - arrival_min_soc) * kmPerSocPercent;
        const reachableFromFastZone = legStations.filter(
          s =>
            s.distance_from_origin_km > distanceCovered + 1 &&
            s.distance_from_origin_km <= distanceCovered + fastRangeKm
        );

        if (reachableFromFastZone.length > 0) {
          // Look ahead to the next best station reachable inside the optimal curve window
          // so we charge only what's necessary instead of blindly hitting 85%.
          const nextStation = pickBestStation(
            reachableFromFastZone,
            distanceCovered,
            fastRangeKm,
            plan,
            targetOperator,
            operatorsData
          );

          if (nextStation) {
            const distToNext = nextStation.distance_from_origin_km - distanceCovered;
            const socNeededForNext = distToNext / kmPerSocPercent + arrival_min_soc;
            targetSoc = Math.min(fastZoneMax, Math.max(arrivalSoc, socNeededForNext));
          } else {
            targetSoc = fastZoneMax;
          }
        } else {
          // No station reachable within optimalMaxSoc: bridge just far enough to reach the closest station ahead (up to 85%)
          const nextAnyStation = legStations.find(s => s.distance_from_origin_km > distanceCovered + 1);
          if (nextAnyStation) {
            const distToNext = nextAnyStation.distance_from_origin_km - distanceCovered;
            const socNeededForNext = distToNext / kmPerSocPercent + arrival_min_soc;
            targetSoc = Math.min(HARD_MAX_SOC, Math.max(fastZoneMax, socNeededForNext));
          } else {
            targetSoc = fastZoneMax;
          }
        }
      }

      // Hard safety ceiling (RG-009: never exceed 85%)
      targetSoc = Math.min(HARD_MAX_SOC, Math.max(arrivalSoc, targetSoc));

      // Skip zero/negligible stops (e.g. rounding edge near arrival_min_soc)
      if (targetSoc <= arrivalSoc + 0.5) {
        if (exactSocToFinish <= arrivalSoc + 0.5) {
          distanceCovered = legLen;
          break;
        }
        continue;
      }

      // Compute realistic charging time using the vehicle's charging curve & station power
      const stationPowerKw = normalizeStationPowerKw(bestStation.power_kw);
      let chargeTime = calculateChargingTime(
        chargingCurve,
        arrivalSoc,
        targetSoc,
        battery,
        maxDcPowerKw,
        stationPowerKw
      );

      // On intermediate stops, if a charge would be very short (< 15 min), charge up toward
      // the vehicle's optimal max SOC (still respecting the curve!) to help minimize total stops.
      if (!isFinalStop && chargeTime < 15 && targetSoc < optimalMaxSoc) {
        const cappedOptimal = Math.min(HARD_MAX_SOC, optimalMaxSoc);
        let extendedSoc = targetSoc;
        while (chargeTime < 15 && extendedSoc < cappedOptimal) {
          extendedSoc = Math.min(cappedOptimal, extendedSoc + 1);
          chargeTime = calculateChargingTime(
            chargingCurve,
            arrivalSoc,
            extendedSoc,
            battery,
            maxDcPowerKw,
            stationPowerKw
          );
        }
        targetSoc = extendedSoc;
      }
      const energyCharged = ((targetSoc - arrivalSoc) / 100) * battery;

      const stationMatchesTargetOp =
        targetOperator &&
        (bestStation.operator || '').toLowerCase().includes(targetOperator.operator_name.toLowerCase());
      const pricePerKwh =
        plan && stationMatchesTargetOp
          ? plan.price_per_kwh_eur
          : getBasePriceForStation(bestStation, allOperatorsData);
      const cost = energyCharged * pricePerKwh;

      totalChargingTimeMins += chargeTime;
      totalChargingCost += cost;
      stops++;

      stopsDetails.push({
        name: bestStation.name,
        operator: bestStation.operator,
        arrival_soc: Math.round(arrivalSoc),
        departure_soc: Math.round(targetSoc),
        energy_added_kwh: parseFloat(energyCharged.toFixed(1)),
        cost_eur: parseFloat(cost.toFixed(2)),
        charge_time_minutes: Math.round(chargeTime),
        lat: bestStation.latitude,
        lon: bestStation.longitude
      });

      currentSoc = targetSoc;
    }

    // If loop broke without reaching leg end (no stations at all), add hypothetical finish penalty
    if (distanceCovered < legLen) {
      const remainingDistance = legLen - distanceCovered;
      const extraTime = (remainingDistance / 100) * 30;
      totalChargingTimeMins += extraTime;
      stops++;
    }

    return { totalChargingCost, totalChargingTimeMins, stops, stopsDetails };
  }

  function runSimulation(plan: any | null, targetOperator: any | null) {
    const outbound = simulateLeg(outbound_start_soc, legDistance, outboundStations, plan, targetOperator);
    if (trip_type !== 'round_trip') {
      return outbound;
    }

    const retStartSoc = return_start_soc !== null && return_start_soc !== undefined
      ? return_start_soc
      : outbound_start_soc;
    const ret = simulateLeg(retStartSoc, legDistance, returnStations, plan, targetOperator);

    return {
      totalChargingCost: outbound.totalChargingCost + ret.totalChargingCost,
      totalChargingTimeMins: outbound.totalChargingTimeMins + ret.totalChargingTimeMins,
      stops: outbound.stops + ret.stops,
      stopsDetails: [...outbound.stopsDetails, ...ret.stopsDetails]
    };
  }

  const allScenarios: any[] = [];

  operatorsData.forEach((operator: any) => {
    operator.plans.forEach((plan: any) => {
      const sim = runSimulation(plan, operator);
      const subscriptionCost = plan.subscription_cost_eur;
      const totalCost = sim.totalChargingCost + subscriptionCost;

      allScenarios.push({
        operator_name: operator.operator_name,
        plan_name: plan.name,
        requires_subscription: plan.requires_subscription,
        total_cost_eur: totalCost,
        charging_cost_eur: sim.totalChargingCost,
        subscription_cost_eur: subscriptionCost,
        total_time_minutes: route.duration_min * (trip_type === 'round_trip' ? 2 : 1) + sim.totalChargingTimeMins + (sim.stops * 5),
        charging_time_minutes: sim.totalChargingTimeMins,
        number_of_stops: sim.stops,
        stops_details: sim.stopsDetails
      });
    });
  });

  allScenarios.sort((a, b) => a.total_cost_eur - b.total_cost_eur);

  const recommendedScenarios = allScenarios.slice(0, 2).map((s, i) => ({
    rank: i + 1,
    title: i === 0 ? "Le moins cher" : "Alternative",
    operators: [s.operator_name],
    plans: [s.plan_name],
    total_cost_eur: parseFloat(s.total_cost_eur.toFixed(2)),
    charging_cost_eur: parseFloat(s.charging_cost_eur.toFixed(2)),
    subscription_cost_eur: parseFloat(s.subscription_cost_eur.toFixed(2)),
    total_time_minutes: Math.round(s.total_time_minutes),
    charging_time_minutes: Math.round(s.charging_time_minutes),
    number_of_stops: s.number_of_stops,
    stops_details: s.stops_details
  }));

  // Dynamic Cheapest No Subscription Scenario
  const dynamicNoSubSim = runSimulation(null, null);
  const noSubscriptionScenario = {
    title: "Sans abonnement (Optimisé par prix)",
    total_cost_eur: parseFloat(dynamicNoSubSim.totalChargingCost.toFixed(2)),
    subscription_cost_eur: 0,
    total_time_minutes: Math.round(route.duration_min * (trip_type === 'round_trip' ? 2 : 1) + dynamicNoSubSim.totalChargingTimeMins + (dynamicNoSubSim.stops * 5)),
    charging_time_minutes: Math.round(dynamicNoSubSim.totalChargingTimeMins),
    number_of_stops: dynamicNoSubSim.stops,
    stops_details: dynamicNoSubSim.stopsDetails
  };

  const thermalConsumption = 6.5;
  const fuelPrice = 1.85;
  const fuelCost = totalDistance * (thermalConsumption / 100) * fuelPrice;

  return {
    ev_scenarios: recommendedScenarios,
    no_subscription_scenario: noSubscriptionScenario,
    thermal_reference: {
      fuel_cost_eur: parseFloat(fuelCost.toFixed(2)),
      driving_time_minutes: Math.round(route.duration_min * (trip_type === 'round_trip' ? 2 : 1)),
      consumption_l_100: thermalConsumption,
      fuel_price_eur_l: fuelPrice
    }
  };
}
