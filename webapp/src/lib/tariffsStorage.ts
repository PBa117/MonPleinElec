export interface OperatorPlan {
  id: string;
  name: string;
  subscription_cost_eur: number;
  price_per_kwh_eur: number;
  minute_fee_eur: number;
  requires_subscription: boolean;
  dc_min_power_kw: number;
}

export interface OperatorData {
  operator_id: string;
  operator_name: string;
  plans: OperatorPlan[];
}

export interface TariffOverridePlan {
  id: string;
  price_per_kwh_eur: number;
  subscription_cost_eur: number;
  minute_fee_eur: number;
}

export interface TariffOverrideOperator {
  operator_id: string;
  plans: TariffOverridePlan[];
}

const STORAGE_KEY = 'monpleinelec_custom_tariffs_v1';

export function loadCustomTariffs(): TariffOverrideOperator[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCustomTariffs(operators: OperatorData[]): void {
  if (typeof window === 'undefined') return;
  const compact: TariffOverrideOperator[] = operators.map((op) => ({
    operator_id: op.operator_id,
    plans: op.plans.map((p) => ({
      id: p.id,
      price_per_kwh_eur: Number(p.price_per_kwh_eur.toFixed(4)),
      subscription_cost_eur: Number((p.requires_subscription ? p.subscription_cost_eur : 0).toFixed(2)),
      minute_fee_eur: Number(p.minute_fee_eur.toFixed(4)),
    })),
  }));
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
}

export function clearCustomTariffs(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(STORAGE_KEY);
}

export function mergeOperatorsWithOverrides(
  defaults: OperatorData[],
  overrides: TariffOverrideOperator[] | null
): OperatorData[] {
  if (!overrides || overrides.length === 0) {
    return defaults.map((op) => ({ ...op, plans: op.plans.map((p) => ({ ...p })) }));
  }

  const overridesByOp = new Map(overrides.map((o) => [o.operator_id, o]));

  return defaults.map((op) => {
    const opOverride = overridesByOp.get(op.operator_id);
    if (!opOverride || !Array.isArray(opOverride.plans)) {
      return { ...op, plans: op.plans.map((p) => ({ ...p })) };
    }

    const plansById = new Map(opOverride.plans.map((p) => [p.id, p]));
    return {
      ...op,
      plans: op.plans.map((plan) => {
        const override = plansById.get(plan.id);
        if (!override) return { ...plan };

        const price = Number(override.price_per_kwh_eur);
        const sub = plan.requires_subscription ? Number(override.subscription_cost_eur) : 0;
        const minute = Number(override.minute_fee_eur);

        return {
          ...plan,
          price_per_kwh_eur: Number.isFinite(price) && price >= 0 ? price : plan.price_per_kwh_eur,
          subscription_cost_eur: Number.isFinite(sub) && sub >= 0 ? sub : plan.subscription_cost_eur,
          minute_fee_eur: Number.isFinite(minute) && minute >= 0 ? minute : plan.minute_fee_eur,
        };
      }),
    };
  });
}
