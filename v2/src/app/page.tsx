import ThemeToggle from "@/components/ThemeToggle";
import TripPlanner, { type OperatorOption, type VehicleOption } from "@/components/TripPlanner";
import { loadImportDate, loadOperators, loadVehicles } from "@/lib/data";

export default function HomePage() {
  const initialVehicles: VehicleOption[] = loadVehicles().map((v) => ({
    id: v.id,
    brand: v.brand,
    model: v.model,
    variant: v.variant ?? null,
    battery_useful_kwh: v.battery_useful_kwh,
    max_dc_power_kw: v.max_dc_power_kw,
    consumption_kwh_100: v.consumption_kwh_100,
  }));

  const operators = [...loadOperators().values()].filter((op) => op.active);
  const initialOperators: OperatorOption[] = operators
    .sort((a, b) => a.name.localeCompare(b.name, "fr"))
    .map((op) => ({
      id: op.id,
      name: op.name,
    }));

  const importedAt = loadImportDate();

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="container header-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 28 28" width="20" height="20" fill="none">
                <path d="M15.8 3L6.5 15.2h6.8L11.8 25l9.7-12.5h-6.8L15.8 3z" fill="currentColor" />
              </svg>
            </span>
            <div>
              <h1 className="brand-title">MonPleinElec</h1>
              <p className="brand-subtitle">Comparateur de recharge rapide VE</p>
            </div>
          </div>

          <div className="header-right">
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="main-content" className="container main-content">
        <TripPlanner initialVehicles={initialVehicles} initialOperators={initialOperators} />
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <a className="kofi-link" href="https://ko-fi.com/polo78" target="_blank" rel="noreferrer">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
              <path
                d="M4 9h13v5.5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Zm13 1.5h1.2a2.8 2.8 0 0 1 0 5.6H16.6M8 3.5c-1 1.2 1 1.8 0 3.2M12 3.5c-1 1.2 1 1.8 0 3.2"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Offrez-moi un café
            <span className="sr-only"> sur Ko-fi (nouvel onglet)</span>
          </a>
          <p>
            <strong>MonPleinElec</strong> — Outil open source (AGPL-3.0). Simulations indicatives
            hors trafic, météo et disponibilité temps réel des bornes.
          </p>
          <p className="footer-sources">
            Sources : bornes{" "}
            <a
              href="https://www.data.gouv.fr/fr/datasets/fichier-consolide-des-bornes-de-recharge-pour-vehicules-electriques/"
              target="_blank"
              rel="noreferrer"
            >
              ODRE / Etalab
            </a>
            {importedAt ? ` (import ${importedAt.slice(0, 10)})` : ""} · routage OpenRouteService ·
            cartes © OpenStreetMap contributors.
          </p>
        </div>
      </footer>
    </div>
  );
}
