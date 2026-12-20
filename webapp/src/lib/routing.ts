export async function geocode(address: string) {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'MonPleinElec/1.0'
    }
  });
  const data = await res.json();
  if (!data || data.length === 0) {
    throw new Error(`Location not found: ${address}`);
  }
  return {
    lat: parseFloat(data[0].lat),
    lon: parseFloat(data[0].lon)
  };
}

export async function getRoute(originLon: number, originLat: number, destLon: number, destLat: number) {
  const url = `https://router.project-osrm.org/route/v1/driving/${originLon},${originLat};${destLon},${destLat}?overview=full&geometries=geojson`;
  const res = await fetch(url);
  const data = await res.json();
  
  if (data.code !== 'Ok') {
    throw new Error('Routing failed');
  }

  const route = data.routes[0];
  return {
    distance_km: route.distance / 1000,
    duration_min: route.duration / 60,
    geometry: route.geometry // GeoJSON LineString
  };
}
