'use client';

import React, { useState, useEffect } from 'react';
import Results from './Results';
import { loadCustomTariffs } from '@/lib/tariffsStorage';

export default function SearchForm() {
  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicle, setSelectedVehicle] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [tripType, setTripType] = useState('round_trip');
  const [startSoc, setStartSoc] = useState(100);
  const [returnSoc, setReturnSoc] = useState(100);
  const [minSoc, setMinSoc] = useState(15);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState<any>(null);
  const [operators, setOperators] = useState<any[]>([]);
  const [selectedOperators, setSelectedOperators] = useState<string[]>([]);

  useEffect(() => {
    // Load vehicles from static data
    // We can fetch it from an API route or just import it directly since it's in public or we can create an API.
    // For now, let's assume we have an API or we fetch it from a static JSON in public.
    // Actually, Next.js can serve static JSON from the public directory. 
    // Wait, we placed it in src/data. We can import it directly if this is a server component, but for client, we need an API.
    // Let's create an API route /api/vehicles later, or just fetch it if we move it to public.
    fetch('/api/vehicles')
      .then(res => res.json())
      .then(data => {
        setVehicles(data);
        if (data.length > 0) setSelectedVehicle(data[0].id);
      })
      .catch(err => console.error(err));

    fetch('/api/operators')
      .then(res => res.json())
      .then(data => {
        setOperators(data);
        setSelectedOperators(data.map((op: any) => op.id));
      })
      .catch(err => console.error(err));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setResults(null);

    try {
      const customOperators = loadCustomTariffs();
      const res = await fetch('/api/routes/estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          origin,
          destination,
          trip_type: tripType,
          vehicle_id: selectedVehicle,
          outbound_start_soc: startSoc,
          return_start_soc: returnSoc,
          arrival_min_soc: minSoc,
          selected_operators: selectedOperators,
          custom_operators: customOperators
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erreur lors du calcul');
      
      setResults(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass" style={{ padding: '2rem', maxWidth: '1400px', margin: '0 auto', textAlign: 'left' }}>
      <h2 style={{ fontSize: '1.5rem', marginBottom: '1.5rem' }}>Où allez-vous ?</h2>
      
      <form onSubmit={handleSubmit}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.5rem' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Point de départ</label>
            <input 
              type="text" 
              placeholder="Ex: Paris" 
              value={origin} 
              onChange={e => setOrigin(e.target.value)} 
              required
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Destination</label>
            <input 
              type="text" 
              placeholder="Ex: Biarritz" 
              value={destination} 
              onChange={e => setDestination(e.target.value)} 
              required
            />
          </div>
        </div>

        <div style={{ marginBottom: '1.5rem' }}>
          <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Type de trajet</label>
          <select value={tripType} onChange={e => setTripType(e.target.value)}>
            <option value="one_way">Aller simple</option>
            <option value="round_trip">Aller-retour</option>
          </select>
        </div>

        <div style={{ marginBottom: '1.5rem' }}>
          <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Véhicule</label>
          <select value={selectedVehicle} onChange={e => setSelectedVehicle(e.target.value)}>
            {vehicles.map((v: any) => (
              <option key={v.id} value={v.id}>{v.brand} {v.model}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Batterie au départ (%)</label>
            <input type="range" min="10" max="100" value={startSoc} onChange={e => setStartSoc(Number(e.target.value))} />
            <div style={{ textAlign: 'center', marginTop: '0.5rem' }}>{startSoc}%</div>
          </div>
          
          {tripType === 'round_trip' && (
            <div>
              <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Batterie départ retour (%)</label>
              <input type="range" min="10" max="100" value={returnSoc} onChange={e => setReturnSoc(Number(e.target.value))} />
              <div style={{ textAlign: 'center', marginTop: '0.5rem' }}>{returnSoc}%</div>
            </div>
          )}

          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Batterie min. arrivée (%)</label>
            <input type="range" min="5" max="50" value={minSoc} onChange={e => setMinSoc(Number(e.target.value))} />
            <div style={{ textAlign: 'center', marginTop: '0.5rem' }}>{minSoc}%</div>
          </div>
        </div>

        <div style={{ marginBottom: '2rem' }}>
          <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Opérateurs autorisés (scénarios d'abonnement)</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', background: 'rgba(255,255,255,0.4)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border)' }}>
            {operators.map((op: any) => (
              <label key={op.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem' }}>
                <input 
                  type="checkbox" 
                  checked={selectedOperators.includes(op.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedOperators([...selectedOperators, op.id]);
                    } else {
                      setSelectedOperators(selectedOperators.filter(id => id !== op.id));
                    }
                  }}
                  style={{ width: 'auto' }}
                />
                {op.name}
              </label>
            ))}
          </div>
        </div>

        <button type="submit" disabled={loading} style={{ width: '100%', fontSize: '1.1rem', opacity: loading ? 0.7 : 1 }}>
          {loading ? 'Calcul en cours...' : 'Comparer les itinéraires de recharge'}
        </button>
      </form>
      
      {error && <div style={{ color: 'var(--danger)', marginTop: '1rem', textAlign: 'center' }}>{error}</div>}
      
      {results && <Results data={results} />}
    </div>
  );
}
