/**
 * Analyse du CSV consolidé IRVE (ODRE) : liste les opérateurs bruts,
 * les valeurs de condition_acces et les volumes filtrables.
 * Usage : npx tsx scripts/scan-operators.ts [chemin_csv]
 */
import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse";

const csvPath =
  process.argv[2] ??
  path.resolve(
    import.meta.dirname,
    "../../consolidation-etalab-schema-irve-statique-v-2.3.1-20260709.csv",
  );

const operators = new Map<string, number>();
const access = new Map<string, number>();
let total = 0;
let dc100ccs = 0;
let free = 0;

const parser = parse({ columns: true, skip_empty_lines: true, relax_column_count: true });

parser.on("readable", () => {
  let record: Record<string, string>;
  while ((record = parser.read()) !== null) {
    total++;
    const op = (record.nom_operateur ?? "").trim() || "(vide)";
    operators.set(op, (operators.get(op) ?? 0) + 1);
    const acc = (record.condition_acces ?? "").trim() || "(vide)";
    access.set(acc, (access.get(acc) ?? 0) + 1);
    const power = Number.parseFloat(record.puissance_nominale ?? "");
    const ccs = (record.prise_type_combo_ccs ?? "").toLowerCase() === "true";
    if (power >= 100 && ccs) {
      dc100ccs++;
      if ((record.gratuit ?? "").toLowerCase() === "true") free++;
    }
  }
});

parser.on("error", (err) => {
  console.error(err.message);
  process.exitCode = 1;
});

parser.on("end", () => {
  const sorted = [...operators.entries()].sort((a, b) => b[1] - a[1]);
  const report = {
    total_rows: total,
    dc_100kw_ccs_rows: dc100ccs,
    dc_100kw_ccs_free_rows: free,
    condition_acces: Object.fromEntries([...access.entries()].sort((a, b) => b[1] - a[1])),
    operators: Object.fromEntries(sorted),
  };
  const outPath = path.resolve(import.meta.dirname, "../data/scan-report.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(`Lignes : ${total}, DC >= 100 kW CCS : ${dc100ccs} (dont gratuites : ${free})`);
  console.log(`Opérateurs distincts : ${operators.size}`);
  console.log("Rapport : data/scan-report.json");
});

fs.createReadStream(csvPath).pipe(parser);
