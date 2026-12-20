import { z } from "zod";

/** Identifiant interne en kebab-case (ex. "renault-scenic-e-tech-87"). */
const slugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "identifiant kebab-case attendu");

/** Date ISO 8601 (YYYY-MM-DD). */
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date ISO YYYY-MM-DD attendue");

const positiveNumber = z.number().positive();
const nonNegativeNumber = z.number().nonnegative();

/** Point de la courbe de charge : puissance acceptée par le véhicule à un SOC donné. */
export const chargingCurvePointSchema = z.object({
  soc: z.number().min(0).max(100),
  power_kw: positiveNumber,
});

/** Courbe de charge : points triés par SOC croissant, de 0 à 100 %. */
export const chargingCurveSchema = z
  .array(chargingCurvePointSchema)
  .min(2)
  .refine(
    (points) =>
      points[0]?.soc === 0 &&
      points[points.length - 1]?.soc === 100 &&
      points.every((p, i) => i === 0 || p.soc > (points[i - 1]?.soc ?? -1)),
    "la courbe doit couvrir 0 à 100 % avec des SOC strictement croissants",
  );

export const vehicleSchema = z.object({
  id: slugSchema,
  brand: z.string().min(1),
  model: z.string().min(1),
  variant: z.string().min(1).optional(),
  battery_useful_kwh: positiveNumber,
  dc_connector: z.enum(["CCS", "CHAdeMO", "NACS"]),
  consumption_kwh_100: z.object({
    city: positiveNumber,
    road: positiveNumber,
    motorway: positiveNumber,
  }),
  max_dc_power_kw: positiveNumber,
  charging_curve: chargingCurveSchema,
  source: z.string().min(1),
  last_reviewed_at: isoDateSchema,
});

export const operatorSchema = z.object({
  id: slugSchema,
  name: z.string().min(1),
  normalized_name: z.string().min(1),
  website: z.url().optional(),
  active: z.boolean(),
});

export const pricingPlanSchema = z.object({
  id: slugSchema,
  operator_id: slugSchema,
  name: z.string().min(1),
  requires_subscription: z.boolean(),
  subscription_cost_eur: nonNegativeNumber,
  price_per_kwh_eur: positiveNumber,
  minute_fee_eur: nonNegativeNumber.default(0),
  /** Durée (min) avant application des frais à la minute (0 = dès la 1re minute). */
  minute_fee_after_minutes: nonNegativeNumber.default(0),
  dc_min_power_kw: nonNegativeNumber,
  status: z.enum(["confirmed", "estimated"]),
  valid_from: isoDateSchema,
  source_url: z.url(),
  last_reviewed_at: isoDateSchema,
  notes: z.string().optional(),
});

export const stationSchema = z.object({
  id: z.string().min(1),
  source_id: z.string().min(1),
  name: z.string().min(1),
  /** null si l'opérateur n'a pas pu être normalisé (rapport d'import). */
  operator_id: slugSchema.nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  address: z.string().optional(),
  city: z.string().optional(),
  power_max_kw: positiveNumber,
  current_type: z.enum(["DC", "AC"]),
  connector_types: z.array(z.enum(["CCS", "CHAdeMO", "NACS", "TYPE2", "OTHER"])).min(1),
  public_access: z.boolean(),
  source: z.string().min(1),
  last_imported_at: isoDateSchema,
});

export type ChargingCurvePoint = z.infer<typeof chargingCurvePointSchema>;
export type ChargingCurve = z.infer<typeof chargingCurveSchema>;
export type Vehicle = z.infer<typeof vehicleSchema>;
export type Operator = z.infer<typeof operatorSchema>;
export type PricingPlan = z.infer<typeof pricingPlanSchema>;
export type Station = z.infer<typeof stationSchema>;
