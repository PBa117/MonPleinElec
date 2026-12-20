/**
 * Validation des fichiers véhicules : schéma Zod + cohérence des courbes
 * de charge avec les temps de recharge annoncés par les sources.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { chargingTimeMinutes } from "@/core/charging";
import { vehicleSchema, type Vehicle } from "@/core/schemas";

const vehiclesDir = path.resolve(import.meta.dirname, "../../data/vehicles");

function loadVehicle(file: string): Vehicle {
  const raw = JSON.parse(fs.readFileSync(path.join(vehiclesDir, file), "utf8"));
  return vehicleSchema.parse(raw);
}

describe("fichiers véhicules", () => {
  it("tous les fichiers du répertoire sont valides selon le schéma", () => {
    const files = fs.readdirSync(vehiclesDir).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(() => loadVehicle(file), file).not.toThrow();
    }
  });

  it("Mégane EV60 : 15->80 % proche des 32 min annoncées par Renault (±15 %)", () => {
    const v = loadVehicle("renault-megane-e-tech-60.json");
    const minutes = chargingTimeMinutes({
      curve: v.charging_curve,
      batteryUsefulKwh: v.battery_useful_kwh,
      startSocPercent: 15,
      targetSocPercent: 80,
      stationPowerKw: 350,
    });
    expect(minutes).toBeGreaterThan(32 * 0.85);
    expect(minutes).toBeLessThan(32 * 1.15);
  });

  it("Scénic EV87 : 15->80 % proche des 37 min annoncées par Renault (±15 %)", () => {
    const v = loadVehicle("renault-scenic-e-tech-87.json");
    const minutes = chargingTimeMinutes({
      curve: v.charging_curve,
      batteryUsefulKwh: v.battery_useful_kwh,
      startSocPercent: 15,
      targetSocPercent: 80,
      stationPowerKw: 350,
    });
    expect(minutes).toBeGreaterThan(37 * 0.85);
    expect(minutes).toBeLessThan(37 * 1.15);
  });

  it("la puissance de la courbe ne dépasse jamais la puissance DC max du véhicule", () => {
    for (const file of ["renault-megane-e-tech-60.json", "renault-scenic-e-tech-87.json"]) {
      const v = loadVehicle(file);
      for (const point of v.charging_curve) {
        expect(point.power_kw, file).toBeLessThanOrEqual(v.max_dc_power_kw);
      }
    }
  });
});
