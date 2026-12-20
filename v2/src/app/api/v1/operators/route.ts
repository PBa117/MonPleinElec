import { NextResponse } from "next/server";
import { loadOperators, loadPricing } from "@/lib/data";

export async function GET() {
  const pricing = loadPricing();
  const operators = [...loadOperators().values()].map((op) => ({
    ...op,
    plans: (pricing.get(op.id) ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      requires_subscription: p.requires_subscription,
      subscription_cost_eur: p.subscription_cost_eur,
      price_per_kwh_eur: p.price_per_kwh_eur,
      status: p.status,
      valid_from: p.valid_from,
      last_reviewed_at: p.last_reviewed_at,
      source_url: p.source_url,
    })),
  }));
  return NextResponse.json({ operators });
}
