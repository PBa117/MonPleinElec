"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import type { MapStop } from "./RouteMap";

const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => <div className="map-skeleton">Chargement de la carte…</div>,
});

export interface OperatorOption {
  id: string;
  name: string;
}

export interface VehicleOption {
  id: string;
  brand: string;
  model: string;
  variant: string | null;
  battery_useful_kwh: number;
  max_dc_power_kw: number;
  consumption_kwh_100: {
    city: number;
    road: number;
    motorway: number;
  };
}

interface StopDetail {
  sequence: number;
  leg: "outbound" | "return";
  station_id: string;
  name: string;
  operator_id: string;
  operator_name: string;
  plan_id: string;
  plan_name: string;
  price_per_kwh_eur: number | null;
  pricing_status: "confirmed" | "estimated";
  latitude: number | null;
  longitude: number | null;
  position_km: number;
  power_kw: number;
  detour_minutes: number;
  segment_distance_km: number;
  segment_energy_kwh: number;
  segment_road_breakdown_km: {
    city: number;
    road: number;
    motorway: number;
  };
  arrival_soc: number;
  departure_soc: number;
  energy_added_kwh: number;
  charging_time_minutes: number;
  charging_cost_eur: number;
}

interface Scenario {
  rank: number;
  title: string;
  operators: string[];
  operator_names: string[];
  plans: string[];
  plan_names: string[];
  plan_prices_per_kwh_eur: number[];
  effective_price_per_kwh_eur: number | null;
  has_estimated_pricing: boolean;
  total_cost_eur: number;
  charging_cost_eur: number;
  subscription_cost_eur: number;
  total_time_minutes: number;
  driving_time_minutes: number;
  charging_time_minutes: number;
  detour_time_minutes: number;
  fixed_stop_time_minutes: number;
  number_of_stops: number;
  energy_recharged_kwh: number;
  energy_consumed_kwh: number;
  stops_details: StopDetail[];
}

interface EstimateResponse {
  route_summary: {
    origin: string;
    destination: string;
    trip_type: "one_way" | "round_trip";
    distance_km: number;
    driving_time_minutes: number;
    road_breakdown_km: {
      city: number;
      road: number;
      motorway: number;
    };
    average_consumption_kwh_100: number;
    vehicle_label: string;
    battery_useful_kwh: number;
    max_dc_power_kw: number;
  };
  geometry: { coordinates: [number, number][] };
  ev_scenarios: Scenario[];
  no_subscription_scenario: Scenario | null;
  thermal_reference: {
    fuel_cost_eur: number;
    driving_time_minutes: number;
    consumption_l_100: number;
    fuel_price_eur_l: number;
  } | null;
  feasible_scenario_count: number;
  applied_settings: {
    outbound_start_soc: number;
    return_start_soc: number;
    arrival_min_soc: number;
    max_charge_soc: number;
    max_detour_minutes: number;
    allowed_operators: string[] | null;
  };
  data_freshness: {
    routing: string;
    stations_source: string;
    stations_imported_at: string | null;
    pricing_reviewed_at: string | null;
  };
}

interface TripPlannerProps {
  initialVehicles: VehicleOption[];
  initialOperators: OperatorOption[];
}

const OPERATORS_STORAGE_KEY = "monpleinelec:preferred-operators";
const OPERATORS_EVENT = "monpleinelec:operators-change";

function subscribeOperators(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(OPERATORS_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(OPERATORS_EVENT, callback);
  };
}

type SectionKey = "route" | "vehicle" | "battery" | "operators";

const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribeDesktop(callback: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getDesktopSnapshot() {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

function getDesktopServerSnapshot() {
  return false;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function buildMapStops(result: EstimateResponse | null, scenarioKey: string): MapStop[] {
  if (!result) return [];
  const entries = [
    ...result.ev_scenarios.map((s) => ({ key: `rank-${s.rank}`, scenario: s })),
    ...(result.no_subscription_scenario
      ? [{ key: "no-sub", scenario: result.no_subscription_scenario }]
      : []),
  ].sort((a, b) => a.scenario.total_cost_eur - b.scenario.total_cost_eur);
  const scenario = entries.find((e) => e.key === scenarioKey)?.scenario ?? entries[0]?.scenario;
  if (!scenario) return [];
  return scenario.stops_details
    .filter(
      (s): s is StopDetail & { latitude: number; longitude: number } =>
        s.latitude !== null && s.longitude !== null,
    )
    .map((s) => ({
      sequence: s.sequence,
      leg: s.leg,
      latitude: s.latitude,
      longitude: s.longitude,
      name: s.name,
      operator_name: s.operator_name,
      power_kw: s.power_kw,
      arrival_soc: s.arrival_soc,
      departure_soc: s.departure_soc,
      charging_time_minutes: s.charging_time_minutes,
      charging_cost_eur: s.charging_cost_eur,
      detour_minutes: s.detour_minutes,
    }));
}

const SAMPLE_TRIPS = [
  { origin: "Paris", destination: "Biarritz", label: "Paris → Biarritz" },
  { origin: "Paris", destination: "Lyon", label: "Paris → Lyon" },
  { origin: "Lille", destination: "Nice", label: "Lille → Nice" },
  { origin: "Lyon", destination: "Bordeaux", label: "Lyon → Bordeaux" },
];

const CHARGE_PRESETS = [
  { id: "fast", label: "Rapide", hint: "15 → 75 %", minSoc: 15, maxSoc: 75 },
  { id: "comfort", label: "Confort", hint: "20 → 80 %", minSoc: 20, maxSoc: 80 },
  { id: "range", label: "Longue portée", hint: "10 → 85 %", minSoc: 10, maxSoc: 85 },
];

const DEFAULTS = {
  outboundSoc: 100,
  returnSoc: 100,
  arrivalMinSoc: 15,
  maxChargeSoc: 75,
  maxDetourMin: 5,
  thermalConsumption: 6.5,
  fuelPrice: 1.85,
};

function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return h > 0 ? `${h} h ${m.toString().padStart(2, "0")}` : `${m} min`;
}

function formatEur(amount: number): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatKwhPrice(price: number): string {
  const hasThirdDecimal = Math.round(price * 1000) % 10 !== 0;
  return `${new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: hasThirdDecimal ? 3 : 2,
    maximumFractionDigits: 3,
  }).format(price)} €/kWh`;
}

function formatScenarioKwhPrices(scenario: Scenario): string {
  if (scenario.plan_prices_per_kwh_eur.length === 0) return "—";
  if (scenario.plan_prices_per_kwh_eur.length === 1) {
    return formatKwhPrice(scenario.plan_prices_per_kwh_eur[0]!);
  }
  const unique = [...new Set(scenario.plan_prices_per_kwh_eur)];
  if (unique.length === 1) return formatKwhPrice(unique[0]!);
  return scenario.plan_prices_per_kwh_eur.map(formatKwhPrice).join(" · ");
}

export default function TripPlanner({ initialVehicles, initialOperators }: TripPlannerProps) {
  const [origin, setOrigin] = useState("Paris");
  const [destination, setDestination] = useState("Biarritz");
  const [tripType, setTripType] = useState<"one_way" | "round_trip">("round_trip");
  const [vehicleId, setVehicleId] = useState(
    initialVehicles.find((v) => v.id === "renault-scenic-e-tech-87")?.id ??
      initialVehicles[0]?.id ??
      "",
  );
  const initialSelected =
    initialVehicles.find((v) => v.id === "renault-scenic-e-tech-87") ?? initialVehicles[0];
  const [consoCity, setConsoCity] = useState(initialSelected?.consumption_kwh_100.city ?? 14);
  const [consoRoad, setConsoRoad] = useState(initialSelected?.consumption_kwh_100.road ?? 16.8);
  const [consoMotorway, setConsoMotorway] = useState(
    initialSelected?.consumption_kwh_100.motorway ?? 22.5,
  );
  const [outboundSoc, setOutboundSoc] = useState(DEFAULTS.outboundSoc);
  const [returnSoc, setReturnSoc] = useState(DEFAULTS.returnSoc);
  const [arrivalMinSoc, setArrivalMinSoc] = useState(DEFAULTS.arrivalMinSoc);
  const [maxChargeSoc, setMaxChargeSoc] = useState(DEFAULTS.maxChargeSoc);
  const [maxDetourMin, setMaxDetourMin] = useState(DEFAULTS.maxDetourMin);
  const [thermalConsumption, setThermalConsumption] = useState(DEFAULTS.thermalConsumption);
  const [fuelPrice, setFuelPrice] = useState(DEFAULTS.fuelPrice);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EstimateResponse | null>(null);
  const [selectedScenarioKey, setSelectedScenarioKey] = useState<string>("rank-1");
  const [collapsedSections, setCollapsedSections] = useState<Record<SectionKey, boolean>>({
    route: false,
    vehicle: false,
    battery: true,
    operators: true,
  });

  const isDesktop = useSyncExternalStore(
    subscribeDesktop,
    getDesktopSnapshot,
    getDesktopServerSnapshot,
  );
  const sidebarRef = useRef<HTMLElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollToResultsRef = useRef(false);

  function isSectionCollapsed(key: SectionKey): boolean {
    return !isDesktop && collapsedSections[key];
  }

  function toggleSection(key: SectionKey) {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function scrollToForm() {
    sidebarRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  }

  // Après un calcul réussi, amène l'utilisateur (notamment sur mobile) directement aux résultats
  // et déplace le focus pour les lecteurs d'écran.
  useEffect(() => {
    if (loading || !result || !shouldScrollToResultsRef.current) return;
    shouldScrollToResultsRef.current = false;
    const el = resultsRef.current;
    if (!el) return;
    el.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
    el.focus({ preventScroll: true });
  }, [loading, result]);

  const allOperatorIds = useMemo(() => initialOperators.map((op) => op.id), [initialOperators]);
  const validOperatorIds = useMemo(() => new Set(allOperatorIds), [allOperatorIds]);
  const snapshotCache = useRef<{ raw: string | null; value: string[] }>({
    raw: null,
    value: allOperatorIds,
  });

  const getOperatorsSnapshot = useCallback(() => {
    try {
      const raw = window.localStorage.getItem(OPERATORS_STORAGE_KEY);
      if (raw === snapshotCache.current.raw) {
        return snapshotCache.current.value;
      }
      if (raw === null) {
        snapshotCache.current = { raw: null, value: allOperatorIds };
        return allOperatorIds;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        snapshotCache.current = { raw, value: allOperatorIds };
        return allOperatorIds;
      }
      const filtered = parsed.filter(
        (id): id is string => typeof id === "string" && validOperatorIds.has(id),
      );
      snapshotCache.current = { raw, value: filtered };
      return filtered;
    } catch {
      return allOperatorIds;
    }
  }, [allOperatorIds, validOperatorIds]);

  const getOperatorsServerSnapshot = useCallback(() => allOperatorIds, [allOperatorIds]);

  const selectedOperators = useSyncExternalStore(
    subscribeOperators,
    getOperatorsSnapshot,
    getOperatorsServerSnapshot,
  );

  function updateSelectedOperators(next: string[]) {
    try {
      if (next.length === initialOperators.length) {
        window.localStorage.removeItem(OPERATORS_STORAGE_KEY);
      } else {
        window.localStorage.setItem(OPERATORS_STORAGE_KEY, JSON.stringify(next));
      }
      window.dispatchEvent(new Event(OPERATORS_EVENT));
    } catch {
      // Ignore localStorage write errors
    }
  }

  function toggleOperator(operatorId: string) {
    if (selectedOperators.includes(operatorId)) {
      updateSelectedOperators(selectedOperators.filter((id) => id !== operatorId));
    } else {
      updateSelectedOperators([...selectedOperators, operatorId]);
    }
  }

  const selectedVehicle = initialVehicles.find((v) => v.id === vehicleId) ?? null;

  const isCustomConsumption =
    selectedVehicle !== null &&
    (Math.abs(consoCity - selectedVehicle.consumption_kwh_100.city) > 0.01 ||
      Math.abs(consoRoad - selectedVehicle.consumption_kwh_100.road) > 0.01 ||
      Math.abs(consoMotorway - selectedVehicle.consumption_kwh_100.motorway) > 0.01);

  function handleVehicleChange(nextId: string) {
    setVehicleId(nextId);
    const v = initialVehicles.find((item) => item.id === nextId);
    if (v) {
      setConsoCity(v.consumption_kwh_100.city);
      setConsoRoad(v.consumption_kwh_100.road);
      setConsoMotorway(v.consumption_kwh_100.motorway);
    }
  }

  function resetConsumption() {
    if (!selectedVehicle) return;
    setConsoCity(selectedVehicle.consumption_kwh_100.city);
    setConsoRoad(selectedVehicle.consumption_kwh_100.road);
    setConsoMotorway(selectedVehicle.consumption_kwh_100.motorway);
  }

  const settingsWarning =
    selectedOperators.length === 0
      ? "Sélectionnez au moins un réseau de charge."
      : consoCity < 5 || consoRoad < 5 || consoMotorway < 5
        ? "Les consommations doivent être d’au moins 5 kWh/100 km."
        : maxChargeSoc < arrivalMinSoc + 10
          ? "Le plafond de recharge doit dépasser le seuil minimal d’au moins 10 %."
          : outboundSoc <= arrivalMinSoc
            ? "La batterie au départ aller doit être supérieure au seuil minimal à l’arrivée."
            : tripType === "round_trip" && returnSoc <= arrivalMinSoc
              ? "La batterie au départ retour doit être supérieure au seuil minimal à l’arrivée."
              : null;

  function swapCities() {
    setOrigin(destination);
    setDestination(origin);
  }

  function resetSettings() {
    setOutboundSoc(DEFAULTS.outboundSoc);
    setReturnSoc(DEFAULTS.returnSoc);
    setArrivalMinSoc(DEFAULTS.arrivalMinSoc);
    setMaxChargeSoc(DEFAULTS.maxChargeSoc);
    setMaxDetourMin(DEFAULTS.maxDetourMin);
    setThermalConsumption(DEFAULTS.thermalConsumption);
    setFuelPrice(DEFAULTS.fuelPrice);
  }

  async function runEstimate(customOrigin?: string, customDestination?: string) {
    if (settingsWarning) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/routes/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: customOrigin ?? origin,
          destination: customDestination ?? destination,
          trip_type: tripType,
          vehicle_id: vehicleId,
          outbound_start_soc: outboundSoc,
          return_start_soc: returnSoc,
          arrival_min_soc: arrivalMinSoc,
          max_charge_soc: maxChargeSoc,
          max_detour_minutes: maxDetourMin,
          allowed_operators:
            selectedOperators.length < initialOperators.length ? selectedOperators : undefined,
          consumption_kwh_100: {
            city: consoCity,
            road: consoRoad,
            motorway: consoMotorway,
          },
          thermal_consumption_l_100: thermalConsumption,
          fuel_price_eur_l: fuelPrice,
        }),
      });
      if (!res.ok) {
        const problem = (await res.json()) as { detail?: string; title?: string };
        throw new Error(problem.detail ?? problem.title ?? `Erreur ${res.status}`);
      }
      const data = (await res.json()) as EstimateResponse;
      setResult(data);
      const entries = [
        ...data.ev_scenarios.map((s) => ({ key: `rank-${s.rank}`, cost: s.total_cost_eur })),
        ...(data.no_subscription_scenario
          ? [{ key: "no-sub", cost: data.no_subscription_scenario.total_cost_eur }]
          : []),
      ].sort((a, b) => a.cost - b.cost);
      setSelectedScenarioKey(entries[0]?.key ?? "rank-1");
      shouldScrollToResultsRef.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue");
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void runEstimate();
  }

  const allDisplayScenarios: Array<{ key: string; scenario: Scenario; isNoSub: boolean }> = result
    ? [
        ...result.ev_scenarios.map((s) => ({
          key: `rank-${s.rank}`,
          scenario: s,
          isNoSub: false,
        })),
        ...(result.no_subscription_scenario
          ? [{ key: "no-sub", scenario: result.no_subscription_scenario, isNoSub: true }]
          : []),
      ].sort((a, b) => a.scenario.total_cost_eur - b.scenario.total_cost_eur)
    : [];

  const cheapestEntry = allDisplayScenarios[0] ?? null;

  const activeEntry =
    allDisplayScenarios.find((item) => item.key === selectedScenarioKey) ?? cheapestEntry;

  const mapStops = useMemo<MapStop[]>(
    () => buildMapStops(result, selectedScenarioKey),
    [result, selectedScenarioKey],
  );

  const noSubCost = result?.no_subscription_scenario?.total_cost_eur ?? null;

  return (
    <div className="planner-layout">
      <aside className="planner-sidebar" id="parametres" ref={sidebarRef}>
        <form className="form-panel" onSubmit={onSubmit} aria-label="Paramètres du trajet">
          <div className="zone-head">
            <h2 className="zone-title">Préparez votre trajet</h2>
            <p className="zone-subtitle">4 étapes, préremplies et modifiables.</p>
          </div>
          <FormSection
            id="route"
            index="1"
            title="Itinéraire"
            preview={`${origin || "Départ"} → ${destination || "Destination"}`}
            collapsible={!isDesktop}
            collapsed={isSectionCollapsed("route")}
            onToggle={() => toggleSection("route")}
            extras={
              <div className="segmented" role="group" aria-label="Type de trajet">
                <button
                  type="button"
                  className={tripType === "one_way" ? "seg-btn active" : "seg-btn"}
                  aria-pressed={tripType === "one_way"}
                  onClick={() => setTripType("one_way")}
                >
                  Aller simple
                </button>
                <button
                  type="button"
                  className={tripType === "round_trip" ? "seg-btn active" : "seg-btn"}
                  aria-pressed={tripType === "round_trip"}
                  onClick={() => setTripType("round_trip")}
                >
                  Aller-retour
                </button>
              </div>
            }
          >
            <div className="route-inputs">
              <div className="field">
                <label htmlFor="origin">Départ</label>
                <input
                  id="origin"
                  maxLength={100}
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="Ex. Paris, Lyon, Nantes…"
                  autoComplete="address-level2"
                  enterKeyHint="search"
                  required
                />
              </div>

              <div className="route-swap-row">
                <span className="route-swap-line" aria-hidden="true" />
                <button
                  type="button"
                  className="swap-btn"
                  onClick={swapCities}
                  title="Inverser départ et destination"
                  aria-label="Inverser départ et destination"
                >
                  <svg viewBox="0 0 20 20" width="18" height="18" fill="none" aria-hidden="true">
                    <path
                      d="M6.5 3.5v13M6.5 3.5 3.5 6.5M6.5 3.5l3 3M13.5 16.5v-13M13.5 16.5l3-3M13.5 16.5l-3-3"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                <span className="route-swap-line" aria-hidden="true" />
              </div>

              <div className="field">
                <label htmlFor="destination">Destination</label>
                <input
                  id="destination"
                  maxLength={100}
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Ex. Biarritz, Nice, Marseille…"
                  autoComplete="address-level2"
                  enterKeyHint="search"
                  required
                />
              </div>
            </div>

            <div className="quick-chips" aria-label="Trajets d’exemple">
              {SAMPLE_TRIPS.map((trip) => (
                <button
                  key={trip.label}
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    setOrigin(trip.origin);
                    setDestination(trip.destination);
                  }}
                >
                  {trip.label}
                </button>
              ))}
            </div>
          </FormSection>

          <FormSection
            id="vehicle"
            index="2"
            title="Véhicule électrique"
            preview={
              selectedVehicle
                ? `${selectedVehicle.model} · ${consoCity} / ${consoRoad} / ${consoMotorway} kWh/100 km`
                : "Choisir un véhicule"
            }
            collapsible={!isDesktop}
            collapsed={isSectionCollapsed("vehicle")}
            onToggle={() => toggleSection("vehicle")}
            extras={
              isCustomConsumption ? (
                <button type="button" className="link-reset" onClick={resetConsumption}>
                  Réinitialiser conso
                </button>
              ) : undefined
            }
          >
            <div className="field">
              <label htmlFor="vehicle" className="sr-only">
                Modèle de véhicule
              </label>
              <select
                id="vehicle"
                value={vehicleId}
                onChange={(e) => handleVehicleChange(e.target.value)}
              >
                {initialVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.brand} {v.model} {v.variant ?? ""}
                  </option>
                ))}
              </select>
            </div>
            {selectedVehicle && (
              <>
                <dl className="vehicle-specs two-items" aria-label="Caractéristiques du véhicule">
                  <div>
                    <dt>Batterie utile</dt>
                    <dd>{selectedVehicle.battery_useful_kwh} kWh</dd>
                  </div>
                  <div>
                    <dt>Puissance DC max</dt>
                    <dd>{selectedVehicle.max_dc_power_kw} kW</dd>
                  </div>
                </dl>

                <div className="conso-editor">
                  <div className="conso-editor-head">
                    <span>Consommations (kWh/100 km)</span>
                    {isCustomConsumption && <span className="tag tag-warn">Modifiée</span>}
                  </div>
                  <div className="conso-inputs">
                    <div className="field">
                      <label htmlFor="conso-city">Ville</label>
                      <input
                        id="conso-city"
                        type="number"
                        inputMode="decimal"
                        min={5}
                        max={50}
                        step={0.1}
                        value={consoCity}
                        onChange={(e) => setConsoCity(Number(e.target.value))}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="conso-road">Route</label>
                      <input
                        id="conso-road"
                        type="number"
                        inputMode="decimal"
                        min={5}
                        max={50}
                        step={0.1}
                        value={consoRoad}
                        onChange={(e) => setConsoRoad(Number(e.target.value))}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="conso-motorway">Autoroute</label>
                      <input
                        id="conso-motorway"
                        type="number"
                        inputMode="decimal"
                        min={5}
                        max={60}
                        step={0.1}
                        value={consoMotorway}
                        onChange={(e) => setConsoMotorway(Number(e.target.value))}
                      />
                    </div>
                  </div>
                </div>
              </>
            )}
          </FormSection>

          <FormSection
            id="battery"
            index="3"
            title="Batterie & fenêtre de charge"
            preview={`${arrivalMinSoc} → ${maxChargeSoc} % · départs ${outboundSoc} %${tripType === "round_trip" ? ` / ${returnSoc} %` : ""}`}
            collapsible={!isDesktop}
            collapsed={isSectionCollapsed("battery")}
            onToggle={() => toggleSection("battery")}
          >
            <div className="preset-grid" role="group" aria-label="Stratégies de recharge rapides">
              {CHARGE_PRESETS.map((preset) => {
                const isActive = arrivalMinSoc === preset.minSoc && maxChargeSoc === preset.maxSoc;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={isActive ? "preset-btn active" : "preset-btn"}
                    aria-pressed={isActive}
                    onClick={() => {
                      setArrivalMinSoc(preset.minSoc);
                      setMaxChargeSoc(preset.maxSoc);
                    }}
                  >
                    <span className="preset-name">{preset.label}</span>
                    <span className="preset-hint">{preset.hint}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="soc-window-visual"
              aria-label={`Fenêtre de recharge optimale de ${arrivalMinSoc} % à ${maxChargeSoc} %`}
            >
              <div className="soc-track">
                <div className="soc-zone-reserve" style={{ width: `${arrivalMinSoc}%` }} />
                <div
                  className="soc-zone-optimal"
                  style={{
                    left: `${arrivalMinSoc}%`,
                    width: `${Math.max(0, maxChargeSoc - arrivalMinSoc)}%`,
                  }}
                />
              </div>
              <div className="soc-track-labels">
                <span>Réserve ≤ {arrivalMinSoc} %</span>
                <span className="soc-optimal-label">
                  Zone rapide {arrivalMinSoc} → {maxChargeSoc} %
                </span>
                <span>Zone lente</span>
              </div>
            </div>

            <div className="slider-grid">
              <div className="slider-field">
                <div className="slider-header">
                  <label htmlFor="outbound-soc">Départ aller</label>
                  <output htmlFor="outbound-soc" className="value-badge">
                    {outboundSoc} %
                  </output>
                </div>
                <input
                  id="outbound-soc"
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={outboundSoc}
                  onChange={(e) => setOutboundSoc(Number(e.target.value))}
                />
              </div>

              {tripType === "round_trip" && (
                <div className="slider-field">
                  <div className="slider-header">
                    <label htmlFor="return-soc">Départ retour</label>
                    <output htmlFor="return-soc" className="value-badge">
                      {returnSoc} %
                    </output>
                  </div>
                  <input
                    id="return-soc"
                    type="range"
                    min={20}
                    max={100}
                    step={5}
                    value={returnSoc}
                    onChange={(e) => setReturnSoc(Number(e.target.value))}
                  />
                </div>
              )}

              <div className="slider-field">
                <div className="slider-header">
                  <label htmlFor="arrival-soc">SOC minimal (arrêt &amp; arrivée)</label>
                  <output htmlFor="arrival-soc" className="value-badge">
                    {arrivalMinSoc} %
                  </output>
                </div>
                <input
                  id="arrival-soc"
                  type="range"
                  min={5}
                  max={40}
                  step={1}
                  value={arrivalMinSoc}
                  onChange={(e) => setArrivalMinSoc(Number(e.target.value))}
                />
              </div>

              <div className="slider-field">
                <div className="slider-header">
                  <label htmlFor="max-charge-soc">Plafond de recharge aux bornes</label>
                  <output htmlFor="max-charge-soc" className="value-badge accent">
                    {maxChargeSoc} %
                  </output>
                </div>
                <input
                  id="max-charge-soc"
                  type="range"
                  min={55}
                  max={95}
                  step={5}
                  value={maxChargeSoc}
                  onChange={(e) => setMaxChargeSoc(Number(e.target.value))}
                />
              </div>
            </div>
          </FormSection>

          <FormSection
            id="operators"
            index="4"
            title={`Réseaux de charge (${selectedOperators.length}/${initialOperators.length})`}
            preview={`${selectedOperators.length} réseau${selectedOperators.length > 1 ? "x" : ""} sélectionné${selectedOperators.length > 1 ? "s" : ""} sur ${initialOperators.length}`}
            collapsible={!isDesktop}
            collapsed={isSectionCollapsed("operators")}
            onToggle={() => toggleSection("operators")}
            extras={
              <div className="operator-actions">
                {selectedOperators.length < initialOperators.length && (
                  <button
                    type="button"
                    className="link-reset"
                    onClick={() => updateSelectedOperators(initialOperators.map((op) => op.id))}
                  >
                    Tous
                  </button>
                )}
                {selectedOperators.length > 0 && (
                  <button
                    type="button"
                    className="link-reset"
                    onClick={() => updateSelectedOperators([])}
                  >
                    Aucun
                  </button>
                )}
              </div>
            }
          >
            <div className="operator-grid" role="group" aria-label="Réseaux de charge autorisés">
              {initialOperators.map((op) => {
                const isSelected = selectedOperators.includes(op.id);
                return (
                  <button
                    key={op.id}
                    type="button"
                    className={isSelected ? "operator-chip active" : "operator-chip"}
                    aria-pressed={isSelected}
                    onClick={() => toggleOperator(op.id)}
                  >
                    <span className="operator-check" aria-hidden="true">
                      {isSelected ? "✓" : ""}
                    </span>
                    <span>{op.name}</span>
                  </button>
                );
              })}
            </div>
            <p className="field-hint">
              Seuls les réseaux cochés sont utilisés pour le calcul (mémorisé sur cet appareil).
            </p>
          </FormSection>

          <details className="advanced-panel">
            <summary className="advanced-summary">
              <span>Réglages avancés</span>
              <span className="advanced-preview">
                Détour ≤ {maxDetourMin} min · {thermalConsumption.toFixed(1)} L/100 ·{" "}
                {fuelPrice.toFixed(2)} €/L
              </span>
            </summary>

            <div className="advanced-content">
              <div className="slider-field">
                <div className="slider-header">
                  <label htmlFor="max-detour">Détour maximal par arrêt</label>
                  <output htmlFor="max-detour" className="value-badge">
                    {maxDetourMin} min
                  </output>
                </div>
                <input
                  id="max-detour"
                  type="range"
                  min={2}
                  max={15}
                  step={1}
                  value={maxDetourMin}
                  onChange={(e) => setMaxDetourMin(Number(e.target.value))}
                />
              </div>

              <div className="two-cols">
                <div className="field">
                  <label htmlFor="thermal-conso">Conso thermique (L/100 km)</label>
                  <input
                    id="thermal-conso"
                    type="number"
                    inputMode="decimal"
                    min={3}
                    max={20}
                    step={0.1}
                    value={thermalConsumption}
                    onChange={(e) => setThermalConsumption(Number(e.target.value))}
                  />
                </div>
                <div className="field">
                  <label htmlFor="fuel-price">Prix carburant (€/L)</label>
                  <input
                    id="fuel-price"
                    type="number"
                    inputMode="decimal"
                    min={0.5}
                    max={5}
                    step={0.05}
                    value={fuelPrice}
                    onChange={(e) => setFuelPrice(Number(e.target.value))}
                  />
                </div>
              </div>

              <button type="button" className="link-reset" onClick={resetSettings}>
                Réinitialiser tous les réglages par défaut
              </button>
            </div>
          </details>

          {settingsWarning && (
            <p className="inline-warning" role="alert">
              {settingsWarning}
            </p>
          )}

          <button
            type="submit"
            className="submit-btn desktop-submit"
            disabled={loading || !vehicleId || Boolean(settingsWarning)}
          >
            {loading ? (
              <>
                <span className="spinner" aria-hidden="true" /> Calcul en cours…
              </>
            ) : (
              "Comparer les scénarios de recharge"
            )}
          </button>
        </form>
      </aside>

      <section className="planner-workspace" aria-label="Résultats de la simulation">
        <div aria-live="polite" className="sr-only">
          {loading && "Calcul de l’itinéraire et comparaison des opérateurs en cours."}
          {result &&
            `Résultats prêts : ${result.feasible_scenario_count} scénarios faisables pour ${result.route_summary.distance_km} kilomètres.`}
        </div>

        {error && (
          <div className="alert-box alert-error" role="alert">
            <strong>Calcul impossible</strong>
            <p>{error}</p>
          </div>
        )}

        {loading && (
          <div className="panel loading-panel" aria-busy="true">
            <div className="loading-steps">
              <span className="spinner spinner-lg" aria-hidden="true" />
              <div>
                <h3>Simulation en cours…</h3>
                <p>
                  Calcul de l’itinéraire routier, filtrage des bornes DC ≥ 100 kW et comparaison des
                  abonnements.
                </p>
              </div>
            </div>
            <div className="skeleton-grid">
              <div className="skeleton-card" />
              <div className="skeleton-card" />
              <div className="skeleton-card" />
            </div>
          </div>
        )}

        {!loading && !result && !error && (
          <div className="panel empty-state">
            <span className="eyebrow">Vos résultats</span>
            <h2>Quel opérateur choisir pour votre prochain grand trajet ?</h2>
            <p className="empty-lead">
              Renseignez votre itinéraire et ajustez votre fenêtre de recharge. MonPleinElec simule
              vos arrêts réels le long de la route et compare le coût complet (kWh + abonnements)
              sur 11 grands réseaux français.
            </p>

            <div className="feature-grid">
              <div className="feature-card">
                <span className="feature-kpi">15 → 75 %</span>
                <h3>Optimisé pour la courbe de charge</h3>
                <p>
                  Évite la zone lente au-dessus de 75 % pour réduire le temps passé aux bornes sans
                  sacrifier le budget.
                </p>
              </div>
              <div className="feature-card">
                <span className="feature-kpi">1 ou 2 réseaux</span>
                <h3>Abonnements amortis sur le trajet</h3>
                <p>
                  Compare automatiquement un opérateur seul, un duo d’opérateurs et le meilleur
                  scénario sans abonnement.
                </p>
              </div>
              <div className="feature-card">
                <span className="feature-kpi">VE vs Thermique</span>
                <h3>Écart de coût et de temps lisible</h3>
                <p>
                  Mesurez immédiatement vos économies face à une voiture thermique avec vos propres
                  hypothèses de carburant.
                </p>
              </div>
            </div>

            <div className="empty-actions">
              <span>Essayer rapidement :</span>
              {SAMPLE_TRIPS.slice(0, 3).map((trip) => (
                <button
                  key={trip.label}
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    setOrigin(trip.origin);
                    setDestination(trip.destination);
                    void runEstimate(trip.origin, trip.destination);
                  }}
                >
                  Simuler {trip.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {!loading && result && (
          <div className="results-stack" id="resultats" ref={resultsRef} tabIndex={-1}>
            <div className="zone-head">
              <h2 className="zone-title">Vos résultats</h2>
              <p className="zone-subtitle">Comparez, puis choisissez un scénario.</p>
            </div>
            <div className="panel summary-banner">
              <div className="summary-top">
                <div>
                  <span className="eyebrow">
                    {result.route_summary.trip_type === "round_trip"
                      ? "Aller-retour"
                      : "Aller simple"}{" "}
                    · {result.route_summary.vehicle_label}
                  </span>
                  <h2 className="summary-route">
                    {result.route_summary.origin} → {result.route_summary.destination}
                  </h2>
                </div>
                <span className="count-pill">
                  {result.feasible_scenario_count} scénarios évalués
                </span>
              </div>

              <dl className="summary-metrics">
                <div>
                  <dt>Distance totale</dt>
                  <dd>{Math.round(result.route_summary.distance_km).toLocaleString("fr-FR")} km</dd>
                </div>
                <div>
                  <dt>Route hors recharge</dt>
                  <dd>{formatDuration(result.route_summary.driving_time_minutes)}</dd>
                </div>
                <div>
                  <dt>Fenêtre batterie</dt>
                  <dd>
                    {result.applied_settings.arrival_min_soc} % →{" "}
                    {result.applied_settings.max_charge_soc} %
                  </dd>
                </div>
                <div>
                  <dt>Détour max</dt>
                  <dd>≤ {result.applied_settings.max_detour_minutes} min</dd>
                </div>
              </dl>

              <div className="road-breakdown" aria-label="Répartition par type de route">
                <span>
                  <strong>Répartition routes :</strong> Ville{" "}
                  {Math.round(result.route_summary.road_breakdown_km.city)} km · Route{" "}
                  {Math.round(result.route_summary.road_breakdown_km.road)} km · Autoroute / voie
                  express {Math.round(result.route_summary.road_breakdown_km.motorway)} km
                </span>
                <span className="conso-pill">
                  Conso moyenne estimée :{" "}
                  <strong>{result.route_summary.average_consumption_kwh_100.toFixed(1)}</strong>{" "}
                  kWh/100 km
                </span>
              </div>

              {result.applied_settings.allowed_operators && (
                <div className="filtered-operators-note">
                  <strong>
                    Réseaux utilisés ({result.applied_settings.allowed_operators.length}) :
                  </strong>{" "}
                  {result.applied_settings.allowed_operators
                    .map((id) => initialOperators.find((o) => o.id === id)?.name ?? id)
                    .join(", ")}
                </div>
              )}
            </div>

            {result.ev_scenarios.length === 0 ? (
              <div className="alert-box alert-warning" role="alert">
                <strong>Aucun scénario fiable trouvé avec les contraintes actuelles</strong>
                <p>
                  Aucune séquence de bornes DC ≥ 100 kW ne permet de boucler le trajet avec un
                  détour ≤ {result.applied_settings.max_detour_minutes} min et une réserve ≥{" "}
                  {result.applied_settings.arrival_min_soc} %.
                </p>
                <ul>
                  {result.applied_settings.allowed_operators && (
                    <li>
                      Élargissez la sélection des réseaux de charge (actuellement{" "}
                      {result.applied_settings.allowed_operators.length} réseau
                      {result.applied_settings.allowed_operators.length > 1 ? "x" : ""}).
                    </li>
                  )}
                  <li>Augmentez le détour maximal dans les réglages avancés (ex. 8–10 min).</li>
                  <li>Réduisez le seuil minimal de batterie à l’arrivée (ex. 10 %).</li>
                  <li>Augmentez le plafond de recharge aux bornes (ex. 80–85 %).</li>
                </ul>
              </div>
            ) : (
              <>
                <p className="scenarios-swipe-hint">Glissez pour comparer · touchez un scénario</p>
                <div className="scenarios-grid" role="group" aria-label="Scénarios recommandés">
                  {allDisplayScenarios.map(({ key, scenario, isNoSub }) => {
                    const isBest = cheapestEntry?.key === key;
                    const isSelected = activeEntry?.key === key;
                    const savingsVsNoSub =
                      !isNoSub && noSubCost !== null ? noSubCost - scenario.total_cost_eur : null;
                    return (
                      <article
                        key={key}
                        className={`scenario-card ${isBest ? "scenario-best" : ""} ${
                          isSelected ? "scenario-selected" : ""
                        }`}
                      >
                        <button
                          type="button"
                          className="scenario-select-btn"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedScenarioKey(key)}
                        >
                          <div className="scenario-badges">
                            <span
                              className={`tag ${
                                isBest ? "tag-primary" : isNoSub ? "tag-neutral" : "tag-secondary"
                              }`}
                            >
                              {isBest
                                ? isNoSub
                                  ? "★ Recommandé · Sans abo"
                                  : "★ Recommandé"
                                : scenario.title}
                            </span>
                            {scenario.has_estimated_pricing && (
                              <span
                                className="tag tag-warn"
                                title="Au moins un tarif provient d’une source secondaire ou est variable par station"
                              >
                                Tarif estimé
                              </span>
                            )}
                          </div>

                          <div className="scenario-price-row">
                            <span className="scenario-price">
                              {formatEur(scenario.total_cost_eur)}
                            </span>
                            {savingsVsNoSub !== null && savingsVsNoSub >= 0.5 && (
                              <span className="savings-pill">
                                −{formatEur(savingsVsNoSub)} vs sans abo
                              </span>
                            )}
                          </div>

                          <p className="scenario-operators">
                            {scenario.number_of_stops === 0
                              ? "Aucune recharge nécessaire"
                              : scenario.operator_names.join(" + ")}
                          </p>
                          {scenario.plan_names.length > 0 && (
                            <p className="scenario-plans">{scenario.plan_names.join(" · ")}</p>
                          )}

                          <dl className="scenario-kpis">
                            <div className="scenario-kpi-total">
                              <dt>Consommation totale</dt>
                              <dd>
                                {scenario.energy_consumed_kwh.toFixed(1).replace(".", ",")} kWh
                              </dd>
                            </div>
                            <div>
                              <dt>Tarif appliqué</dt>
                              <dd>{formatScenarioKwhPrices(scenario)}</dd>
                            </div>
                            <div>
                              <dt>Recharge</dt>
                              <dd>{formatEur(scenario.charging_cost_eur)}</dd>
                            </div>
                            <div>
                              <dt>Abonnement</dt>
                              <dd>{formatEur(scenario.subscription_cost_eur)}</dd>
                            </div>
                            <div>
                              <dt>Arrêts · Temps total</dt>
                              <dd>
                                {scenario.number_of_stops}{" "}
                                {scenario.number_of_stops > 1 ? "arrêts" : "arrêt"} ·{" "}
                                <span className="nowrap">
                                  {formatDuration(scenario.total_time_minutes)}
                                </span>
                              </dd>
                            </div>
                          </dl>

                          <div className="scenario-foot">
                            <span>
                              Charge : {formatDuration(scenario.charging_time_minutes)} ·{" "}
                              {scenario.energy_recharged_kwh.toFixed(1).replace(".", ",")} kWh
                              rechargés
                            </span>
                            <span className="select-hint">
                              {isSelected ? "Affiché sur la carte ✓" : "Voir les arrêts →"}
                            </span>
                          </div>
                        </button>
                      </article>
                    );
                  })}
                </div>

                {activeEntry && (
                  <div className="panel detail-panel">
                    <div className="detail-header">
                      <div>
                        <span className="eyebrow">Itinéraire &amp; plan d’arrêts</span>
                        <h3>
                          {activeEntry.scenario.title}
                          {activeEntry.scenario.operator_names.length > 0
                            ? ` — ${activeEntry.scenario.operator_names.join(" + ")}`
                            : ""}
                        </h3>
                      </div>
                      <span className="detail-summary-pill">
                        {activeEntry.scenario.number_of_stops}{" "}
                        {activeEntry.scenario.number_of_stops > 1 ? "arrêts" : "arrêt"} ·{" "}
                        {formatDuration(activeEntry.scenario.charging_time_minutes)} de charge ·{" "}
                        {formatEur(activeEntry.scenario.total_cost_eur)}
                      </span>
                    </div>

                    {result.geometry.coordinates.length >= 2 && (
                      <RouteMap
                        coordinates={result.geometry.coordinates}
                        stops={mapStops}
                        originLabel={result.route_summary.origin}
                        destinationLabel={result.route_summary.destination}
                      />
                    )}

                    {activeEntry.scenario.stops_details.length === 0 ? (
                      <p className="no-stops-note">
                        Votre batterie de départ suffit pour rejoindre la destination tout en
                        conservant au moins {result.applied_settings.arrival_min_soc} % à l’arrivée.
                      </p>
                    ) : (
                      <ol className="stops-timeline" aria-label="Liste chronologique des arrêts">
                        {activeEntry.scenario.stops_details.map((stop) => (
                          <li key={`${stop.leg}-${stop.sequence}`} className="stop-item">
                            <div
                              className={`stop-index ${
                                stop.leg === "return" ? "stop-index-return" : "stop-index-outbound"
                              }`}
                            >
                              {stop.sequence}
                            </div>

                            <div className="stop-body">
                              <div className="stop-top">
                                <div className="stop-identity">
                                  <strong className="stop-name">{stop.name}</strong>
                                  <div className="stop-sub">
                                    <span>{stop.operator_name}</span>
                                    <span>{stop.plan_name}</span>
                                    {stop.price_per_kwh_eur !== null && (
                                      <strong className="stop-price">
                                        {formatKwhPrice(stop.price_per_kwh_eur)}
                                      </strong>
                                    )}
                                    <span>{stop.power_kw} kW DC</span>
                                    <span>Détour ~{stop.detour_minutes} min</span>
                                  </div>
                                </div>
                                <div className="stop-top-right">
                                  <span
                                    className={`leg-pill ${
                                      stop.leg === "return" ? "leg-return" : "leg-outbound"
                                    }`}
                                  >
                                    {stop.leg === "outbound" ? "Aller" : "Retour"} · km{" "}
                                    {Math.round(stop.position_km)}
                                  </span>
                                  <strong className="stop-cost">
                                    {formatEur(stop.charging_cost_eur)}
                                  </strong>
                                </div>
                              </div>

                              <div className="stop-bottom">
                                <div className="soc-bar-wrap">
                                  <span className="soc-numbers">
                                    <span className="soc-label">SOC</span>
                                    {stop.arrival_soc} % → <strong>{stop.departure_soc} %</strong>
                                  </span>
                                  <div className="soc-mini-track" aria-hidden="true">
                                    <div
                                      className="soc-mini-arrival"
                                      style={{ width: `${stop.arrival_soc}%` }}
                                    />
                                    <div
                                      className="soc-mini-added"
                                      style={{
                                        left: `${stop.arrival_soc}%`,
                                        width: `${Math.max(0, stop.departure_soc - stop.arrival_soc)}%`,
                                      }}
                                    />
                                  </div>
                                </div>

                                <div className="stop-kpis">
                                  <div
                                    className="stop-kpi"
                                    title={`Tronçon : ville ${Math.round(stop.segment_road_breakdown_km.city)} km, route ${Math.round(stop.segment_road_breakdown_km.road)} km, autoroute ${Math.round(stop.segment_road_breakdown_km.motorway)} km`}
                                  >
                                    <span className="stop-kpi-label">Tronçon</span>
                                    <strong>{Math.round(stop.segment_distance_km)} km</strong>
                                    <span className="stop-kpi-sub">
                                      {stop.segment_energy_kwh.toFixed(1)} kWh
                                    </span>
                                  </div>
                                  <div className="stop-kpi">
                                    <span className="stop-kpi-label">Ajouté</span>
                                    <strong>+{stop.energy_added_kwh.toFixed(1)} kWh</strong>
                                    <span className="stop-kpi-sub">
                                      {stop.energy_added_kwh > 0
                                        ? `${(stop.charging_cost_eur / stop.energy_added_kwh).toFixed(2).replace(".", ",")} €/kWh effectif`
                                        : "—"}
                                    </span>
                                  </div>
                                  <div className="stop-kpi">
                                    <span className="stop-kpi-label">Temps</span>
                                    <strong>{stop.charging_time_minutes} min</strong>
                                    <span className="stop-kpi-sub">de recharge</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}

                {result.thermal_reference && cheapestEntry && (
                  <ThermalComparisonCard
                    thermal={result.thermal_reference}
                    bestEv={cheapestEntry.scenario}
                  />
                )}
              </>
            )}

            <div className="freshness-note" role="note">
              <strong>Hypothèses &amp; prudence :</strong> temps fixe de 3 min/arrêt, bornes DC ≥
              100 kW publiques ({result.data_freshness.stations_source}
              {result.data_freshness.stations_imported_at
                ? `, import du ${result.data_freshness.stations_imported_at.slice(0, 10)}`
                : ""}
              ), tarifs vérifiés jusqu’au{" "}
              {result.data_freshness.pricing_reviewed_at ?? "non renseigné"}. Les résultats sont des
              estimations hors météo, dénivelé, trafic et disponibilité temps réel.
            </div>
          </div>
        )}
      </section>

      <div className="mobile-cta-bar" role="region" aria-label="Actions de calcul">
        {result && !loading ? (
          <>
            <div className="cta-bar-info">
              <span className="cta-bar-label">Meilleur scénario</span>
              <strong className="cta-bar-price">
                {cheapestEntry ? formatEur(cheapestEntry.scenario.total_cost_eur) : "—"}
              </strong>
            </div>
            <button type="button" className="ghost-btn cta-bar-edit" onClick={scrollToForm}>
              Modifier
            </button>
            <button
              type="button"
              className="submit-btn cta-bar-run"
              onClick={() => void runEstimate()}
              disabled={!vehicleId || Boolean(settingsWarning)}
            >
              Relancer
            </button>
          </>
        ) : (
          <button
            type="button"
            className="submit-btn"
            onClick={() => void runEstimate()}
            disabled={loading || !vehicleId || Boolean(settingsWarning)}
          >
            {loading ? (
              <>
                <span className="spinner" aria-hidden="true" /> Calcul en cours…
              </>
            ) : (
              "Comparer les scénarios"
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function FormSection({
  id,
  index,
  title,
  preview,
  collapsible,
  collapsed,
  onToggle,
  extras,
  children,
}: {
  id: string;
  index: string;
  title: ReactNode;
  preview?: string;
  collapsible: boolean;
  collapsed: boolean;
  onToggle: () => void;
  extras?: ReactNode;
  children: ReactNode;
}) {
  const headingContent = (
    <>
      <span className="section-num" aria-hidden="true">
        {index}
      </span>
      <span className="section-title-group">
        <span className="section-title">{title}</span>
        {collapsible && preview && <span className="section-preview">{preview}</span>}
      </span>
      {collapsible && (
        <span className="section-chevron" aria-hidden="true">
          ▾
        </span>
      )}
    </>
  );

  return (
    <section className={`panel-section${collapsed ? " is-collapsed" : ""}`}>
      <div className="section-head">
        <h2 className="section-heading">
          {collapsible ? (
            <button
              type="button"
              className="section-toggle"
              aria-expanded={!collapsed}
              aria-controls={`section-${id}`}
              onClick={onToggle}
            >
              {headingContent}
            </button>
          ) : (
            <span className="section-toggle section-toggle-static">{headingContent}</span>
          )}
        </h2>
        {extras && <div className="section-extras">{extras}</div>}
      </div>
      <div id={`section-${id}`} className="section-body" hidden={collapsed}>
        {children}
      </div>
    </section>
  );
}

function ThermalComparisonCard({
  thermal,
  bestEv,
}: {
  thermal: NonNullable<EstimateResponse["thermal_reference"]>;
  bestEv: Scenario;
}) {
  const costDelta = thermal.fuel_cost_eur - bestEv.total_cost_eur;
  const timeDelta = bestEv.total_time_minutes - thermal.driving_time_minutes;
  const isCheaper = costDelta >= 0;

  return (
    <div className="panel thermal-card">
      <div className="thermal-head">
        <div>
          <span className="eyebrow">Comparaison voiture thermique</span>
          <h3>
            {isCheaper ? (
              <>
                Économie estimée de{" "}
                <span className="text-positive">{formatEur(Math.abs(costDelta))}</span> en
                électrique
              </>
            ) : (
              <>
                Surcoût estimé de{" "}
                <span className="text-negative">{formatEur(Math.abs(costDelta))}</span> par rapport
                au thermique
              </>
            )}
          </h3>
        </div>
        <span className="thermal-assumption">
          Base : {thermal.consumption_l_100.toFixed(1)} L/100 km à{" "}
          {thermal.fuel_price_eur_l.toFixed(2)} €/L
        </span>
      </div>

      <dl className="thermal-grid">
        <div>
          <dt>Carburant thermique</dt>
          <dd>{formatEur(thermal.fuel_cost_eur)}</dd>
        </div>
        <div>
          <dt>Meilleur scénario VE</dt>
          <dd>{formatEur(bestEv.total_cost_eur)}</dd>
        </div>
        <div>
          <dt>Temps thermique (sans pause)</dt>
          <dd>{formatDuration(thermal.driving_time_minutes)}</dd>
        </div>
        <div>
          <dt>Temps supplémentaire VE</dt>
          <dd>{timeDelta <= 0 ? "Aucun" : `+${formatDuration(timeDelta)}`}</dd>
        </div>
      </dl>
    </div>
  );
}
