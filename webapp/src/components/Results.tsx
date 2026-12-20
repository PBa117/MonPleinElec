import React, { useState } from 'react';
import dynamic from 'next/dynamic';

const Map = dynamic(() => import('./Map'), { ssr: false, loading: () => <div style={{ height: '650px', background: 'var(--surface)', borderRadius: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Chargement de la carte...</div> });

export default function Results({ data }: { data: any }) {
  const [selectedScenarioIndex, setSelectedScenarioIndex] = useState<number>(0);
  
  if (!data) return null;

  const scenarios = [
    ...data.ev_scenarios,
    data.no_subscription_scenario
  ];

  const selectedScenario = scenarios[selectedScenarioIndex];

  return (
    <div className="animate-fade-in" style={{ marginTop: '2rem' }}>
      <h2 style={{ fontSize: '1.8rem', marginBottom: '1.5rem', textAlign: 'center' }}>
        Résultats de votre trajet
      </h2>
      <p style={{ textAlign: 'center', color: 'var(--text-secondary)', marginBottom: '2rem' }}>
        {data.route_summary.origin} → {data.route_summary.destination} ({data.route_summary.trip_type === 'round_trip' ? 'Aller-retour' : 'Aller simple'})<br/>
        Distance totale : {Math.round(data.route_summary.distance_km * (data.route_summary.trip_type === 'round_trip' ? 2 : 1))} km
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '2rem', marginBottom: '2rem', alignItems: 'start' }}>
        
        {/* Scenarios List (Left Column) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {scenarios.map((scenario: any, idx: number) => {
            const isSelected = selectedScenarioIndex === idx;
            return (
              <div 
                key={idx} 
                className="glass" 
                onClick={() => setSelectedScenarioIndex(idx)}
                style={{ 
                  padding: '1.5rem', 
                  borderLeft: isSelected ? '4px solid var(--primary-color)' : '1px solid var(--border)',
                  cursor: 'pointer',
                  transform: isSelected ? 'translateX(5px)' : 'none',
                  transition: 'all 0.2s ease',
                  boxShadow: isSelected ? '0 8px 30px rgba(0,0,0,0.12)' : 'none'
                }}
              >
                <h3 style={{ fontSize: '1.2rem', color: isSelected ? 'var(--primary-color)' : 'var(--text-primary)', marginBottom: '1rem' }}>
                  {scenario.title} {scenario.operators ? `— ${scenario.operators.join(', ')}` : ''}
                </h3>
                <div style={{ fontSize: '2rem', fontWeight: 'bold', marginBottom: '1rem' }}>{scenario.total_cost_eur} €</div>
                <ul style={{ listStyle: 'none', padding: 0, fontSize: '0.95rem', color: 'var(--text-secondary)' }}>
                  <li><strong>Recharge :</strong> {scenario.charging_cost_eur || scenario.total_cost_eur} €</li>
                  <li><strong>Abonnement :</strong> {scenario.subscription_cost_eur || 0} € {scenario.plans ? `(${scenario.plans.join(', ')})` : ''}</li>
                  <li style={{ marginTop: '0.5rem' }}><strong>Arrêts :</strong> {scenario.number_of_stops}</li>
                  <li><strong>Temps de recharge :</strong> {scenario.charging_time_minutes} min</li>
                  <li><strong>Temps total VE :</strong> {Math.floor(scenario.total_time_minutes / 60)}h{scenario.total_time_minutes % 60}</li>
                </ul>
                
                {isSelected && scenario.stops_details && scenario.stops_details.length > 0 && (
                  <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                    <h4 style={{ fontSize: '1rem', marginBottom: '0.5rem' }}>Détail des arrêts :</h4>
                    <ul style={{ listStyle: 'none', padding: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {scenario.stops_details.map((stop: any, sIdx: number) => (
                        <li key={sIdx} style={{ background: 'rgba(0,0,0,0.03)', padding: '0.5rem', borderRadius: '8px' }}>
                          <strong>{stop.name}</strong> ({stop.operator})<br/>
                          Batterie : {stop.arrival_soc}% → {stop.departure_soc}%<br/>
                          {stop.energy_added_kwh !== undefined && (
                            <>Énergie récupérée : <strong>{Number(stop.energy_added_kwh).toFixed(1)} kWh</strong><br/></>
                          )}
                          Temps estimé : {stop.charge_time_minutes} min<br/>
                          {stop.cost_eur !== undefined && (
                            <>Coût de la recharge : <strong>{Number(stop.cost_eur).toFixed(2)} €</strong></>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Map and Info (Right Column) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', position: 'sticky', top: '2rem' }}>
          {/* Map Display */}
          {data.route_summary && (
            <div style={{ flexGrow: 1, minHeight: '650px' }}>
              <Map routeGeoJSON={data.route_summary.geometry} stops={selectedScenario?.stops_details || []} />
            </div>
          )}

          {/* Thermal Reference */}
          <div className="glass" style={{ padding: '1.5rem', background: 'rgba(255, 255, 255, 0.02)', textAlign: 'center' }}>
            <h3 style={{ fontSize: '1.2rem', marginBottom: '1rem', color: 'var(--text-secondary)' }}>Référence voiture thermique</h3>
            <p style={{ fontSize: '1.5rem', fontWeight: 'bold', marginBottom: '0.5rem' }}>Coût carburant : {data.thermal_reference.fuel_cost_eur} €</p>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              Temps de route estimé : {Math.floor(data.thermal_reference.driving_time_minutes / 60)}h{data.thermal_reference.driving_time_minutes % 60}<br/>
              Hypothèses : {data.thermal_reference.consumption_l_100} L/100 km à {data.thermal_reference.fuel_price_eur_l} €/L
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
