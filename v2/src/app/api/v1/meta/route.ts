import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { loadPricing, loadStations, loadVehicles } from "@/lib/data";

export async function GET() {
  const reportPath = path.join(process.cwd(), "data/import-report.json");
  const report = fs.existsSync(reportPath)
    ? (JSON.parse(fs.readFileSync(reportPath, "utf8")) as { generated_at?: string })
    : {};
  const reviews = [...loadPricing().values()]
    .flat()
    .map((p) => p.last_reviewed_at)
    .sort();
  return NextResponse.json({
    engine_version: "0.1.0",
    stations: {
      count: loadStations().length,
      imported_at: report.generated_at ?? null,
      source: "ODRE consolidation IRVE statique v2.3.1",
    },
    vehicles_count: loadVehicles().length,
    pricing: {
      operators_count: loadPricing().size,
      oldest_review: reviews[0] ?? null,
      newest_review: reviews[reviews.length - 1] ?? null,
    },
  });
}
