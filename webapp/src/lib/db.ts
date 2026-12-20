// @ts-ignore
import Database from 'better-sqlite3';
import path from 'path';

// Haversine formula in JS
function getDistanceFromLatLonInKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371; // Radius of the earth in km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2)
    ;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c; // Distance in km
  return d;
}

function deg2rad(deg: number) {
  return deg * (Math.PI / 180);
}

// Check if a point is within maxDistanceKm of any point in the route
function isNearRoute(lat: number, lon: number, routeCoords: [number, number][], maxDistanceKm: number) {
  // routeCoords are [lon, lat] from GeoJSON
  for (let i = 0; i < routeCoords.length; i += 10) { // Sample every 10th point to speed up
    const rLon = routeCoords[i][0];
    const rLat = routeCoords[i][1];
    if (getDistanceFromLatLonInKm(lat, lon, rLat, rLon) <= maxDistanceKm) {
      return true;
    }
  }
  return false;
}

export function getStationsAlongRoute(routeGeometry: any, maxDistanceKm = 5) {
  const dbPath = path.join(process.cwd(), 'data/monpleinelec.db');
  const db = new Database(dbPath, { readonly: true });

  const coords = routeGeometry.coordinates; // [[lon, lat], ...]
  if (!coords || coords.length === 0) return [];

  // Calculate cumulative distances along the route
  const cumulativeDistances: number[] = [0];
  let totalDist = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = getDistanceFromLatLonInKm(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
    totalDist += d;
    cumulativeDistances.push(totalDist);
  }

  let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
  for (const [lon, lat] of coords) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }

  // Expand bbox slightly (~5km)
  const latExpand = maxDistanceKm / 111;
  const lonExpand = maxDistanceKm / (111 * Math.cos(deg2rad(minLat)));

  const stmt = db.prepare(`
    SELECT * FROM charging_stations 
    WHERE latitude BETWEEN ? AND ? 
    AND longitude BETWEEN ? AND ?
  `);

  const bboxStations = stmt.all(minLat - latExpand, maxLat + latExpand, minLon - lonExpand, maxLon + lonExpand);
  db.close();

  // Filter stations strictly near the route and assign distance_from_origin_km
  const stationsNearRoute = bboxStations.map((s: any) => {
    let minD = Infinity;
    let closestIndex = 0;
    // Sample every 10th point to speed up, but check all for the closest if we want accuracy
    for (let i = 0; i < coords.length; i += 10) {
      const d = getDistanceFromLatLonInKm(s.latitude, s.longitude, coords[i][1], coords[i][0]);
      if (d < minD) {
        minD = d;
        closestIndex = i;
      }
    }
    
    // refinement step around the closest index for better accuracy
    const start = Math.max(0, closestIndex - 10);
    const end = Math.min(coords.length - 1, closestIndex + 10);
    for (let i = start; i <= end; i++) {
      const d = getDistanceFromLatLonInKm(s.latitude, s.longitude, coords[i][1], coords[i][0]);
      if (d < minD) {
        minD = d;
        closestIndex = i;
      }
    }

    if (minD <= maxDistanceKm) {
      return { ...s, distance_from_origin_km: cumulativeDistances[closestIndex] };
    }
    return null;
  }).filter((s: any) => s !== null);

  return stationsNearRoute;
}
