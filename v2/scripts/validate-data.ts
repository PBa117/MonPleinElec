/**
 * Validation des fichiers de données versionnés — CDC v2 §7.
 * Vérifie les véhicules, la table d'alias et les offres tarifaires avec Zod.
 * Bloque (exit 1) si un fichier est invalide.
 * Usage : npx tsx scripts/validate-data.ts
 */
import fs from "node:fs";
import path from "node:path";
import { operatorSchema, pricingPlanSchema, vehicleSchema } from "../src/core/schemas";

const ROOT = path.resolve(import.meta.dirname, "..");
let errors = 0;

function fail(file: string, message: string): void {
  errors++;
  console.error(`INVALIDE ${file}\n  ${message}`);
}

function readJsonFiles(dir: string): Array<{ file: string; data: unknown }> {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => ({
      file: path.join(dir, f),
      data: JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")),
    }));
}

// Véhicules : un fichier par modèle.
for (const { file, data } of readJsonFiles(path.join(ROOT, "data/vehicles"))) {
  const result = vehicleSchema.safeParse(data);
  if (!result.success) fail(file, result.error.message);
}

// Opérateurs : un fichier par opérateur (métadonnées), plus la table d'alias.
const aliasesPath = path.join(ROOT, "data/operators/aliases.json");
const aliases: Record<string, string[]> = JSON.parse(fs.readFileSync(aliasesPath, "utf8"));
const operatorIds = new Set(Object.keys(aliases));

const OPERATOR_CONFIG_FILES = new Set([
  "aliases.json",
  "access-overrides.json",
  "enseigne-overrides.json",
  "connector-overrides.json",
]);

for (const { file, data } of readJsonFiles(path.join(ROOT, "data/operators"))) {
  if (OPERATOR_CONFIG_FILES.has(path.basename(file))) continue;
  const result = operatorSchema.safeParse(data);
  if (!result.success) {
    fail(file, result.error.message);
    continue;
  }
  if (!operatorIds.has(result.data.id)) {
    fail(file, `opérateur ${result.data.id} absent de aliases.json`);
  }
}

// Tarifs : un fichier par opérateur, contenant ses offres.
for (const { file, data } of readJsonFiles(path.join(ROOT, "data/pricing"))) {
  const parsed = data as { operator_id?: string; plans?: unknown[] };
  if (!parsed.operator_id || !operatorIds.has(parsed.operator_id)) {
    fail(file, `operator_id inconnu : ${parsed.operator_id}`);
    continue;
  }
  if (!Array.isArray(parsed.plans) || parsed.plans.length === 0) {
    fail(file, "aucune offre tarifaire");
    continue;
  }
  for (const plan of parsed.plans) {
    // L'operator_id est porté par le fichier ; on l'injecte dans chaque offre.
    const result = pricingPlanSchema.safeParse({
      operator_id: parsed.operator_id,
      ...(plan as object),
    });
    if (!result.success) {
      fail(file, result.error.message);
      continue;
    }
    if (result.data.operator_id !== parsed.operator_id) {
      fail(file, `offre ${result.data.id} : operator_id incohérent`);
    }
    if (result.data.requires_subscription && result.data.subscription_cost_eur <= 0) {
      fail(file, `offre ${result.data.id} : abonnement payant attendu`);
    }
    if (!result.data.requires_subscription && result.data.subscription_cost_eur !== 0) {
      fail(file, `offre ${result.data.id} : offre sans abonnement mais coût non nul`);
    }
  }
}

if (errors > 0) {
  console.error(`\n${errors} erreur(s) de validation.`);
  process.exit(1);
}
console.log("Données valides : véhicules, opérateurs, tarifs.");
