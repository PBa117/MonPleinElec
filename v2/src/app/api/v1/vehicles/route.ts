import { NextResponse } from "next/server";
import { loadVehicles } from "@/lib/data";

export async function GET() {
  const vehicles = loadVehicles().map((v) => ({
    id: v.id,
    brand: v.brand,
    model: v.model,
    variant: v.variant ?? null,
    battery_useful_kwh: v.battery_useful_kwh,
    max_dc_power_kw: v.max_dc_power_kw,
    consumption_kwh_100: v.consumption_kwh_100,
  }));
  return NextResponse.json({ vehicles });
}
