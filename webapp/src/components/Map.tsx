'use client';

import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Fix for default Leaflet marker icons in Next.js
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

interface MapProps {
  routeGeoJSON?: any;
  stops?: any[];
}

export default function Map({ routeGeoJSON, stops }: MapProps) {
  // Extract coordinates from GeoJSON LineString (which are [lng, lat])
  const routePositions: [number, number][] = routeGeoJSON?.coordinates 
    ? routeGeoJSON.coordinates.map((coord: [number, number]) => [coord[1], coord[0]]) // Leaflet uses [lat, lng]
    : [];

  // Default center (France)
  const center: [number, number] = routePositions.length > 0 
    ? routePositions[Math.floor(routePositions.length / 2)] 
    : [46.603354, 1.888334];

  const zoom = routePositions.length > 0 ? 6 : 5;

  return (
    <div style={{ height: '650px', width: '100%', borderRadius: '16px', overflow: 'hidden', border: '1px solid var(--border)' }}>
      <MapContainer center={center} zoom={zoom} style={{ height: '100%', width: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        
        {routePositions.length > 0 && (
          <Polyline positions={routePositions} pathOptions={{ color: 'var(--primary-color)', weight: 5 }} />
        )}

        {stops && stops.map((stop: any, idx: number) => (
          <Marker key={idx} position={[stop.lat, stop.lon]}>
            <Popup>
              <div style={{ fontSize: '0.9rem' }}>
                <strong>{stop.name}</strong><br />
                <span style={{ color: 'var(--text-secondary)' }}>Opérateur: {stop.operator}</span><br />
                <hr style={{ margin: '8px 0', borderTop: '1px solid #eee' }} />
                🔋 Arrivée : <strong>{stop.arrival_soc}%</strong><br />
                ⚡ Départ : <strong>{stop.departure_soc}%</strong><br />
                {stop.energy_added_kwh !== undefined && (
                  <>🔌 Énergie : <strong>{Number(stop.energy_added_kwh).toFixed(1)} kWh</strong><br /></>
                )}
                ⏱️ Temps : <strong>{stop.charge_time_minutes} min</strong><br />
                {stop.cost_eur !== undefined && (
                  <>💶 Coût : <strong>{Number(stop.cost_eur).toFixed(2)} €</strong></>
                )}
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
