import { NextResponse } from "next/server";
import { loadVehicles } from "@/lib/data";

export async function GET(_req: Request, ctx: RouteContext<"/api/v1/vehicles/[id]">) {
  const { id } = await ctx.params;
  const vehicle = loadVehicles().find((v) => v.id === id);
  if (!vehicle) {
    return NextResponse.json(
      { type: "about:blank", title: "Véhicule inconnu", status: 404, detail: id },
      { status: 404 },
    );
  }
  return NextResponse.json(vehicle);
}
