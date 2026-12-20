import { NextResponse } from 'next/server';
import { geocode, getRoute } from '@/lib/routing';
import { simulateRoute } from '@/lib/calculator';
import { getStationsAlongRoute } from '@/lib/db';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { origin, destination, trip_type, vehicle_id, outbound_start_soc, return_start_soc, arrival_min_soc, selected_operators, custom_operators } = body;

    // 1. Geocode Origin and Destination
    const originCoords = await geocode(origin);
    const destCoords = await geocode(destination);

    // 2. Get Route from OSRM
    const route = await getRoute(originCoords.lon, originCoords.lat, destCoords.lon, destCoords.lat);

    // 3. Find Stations Along Route
    const stations = getStationsAlongRoute(route.geometry, 5); // max 5km detour

    // 4. Simulate Route and Compare Plans
    const result = await simulateRoute({
      route,
      stations,
      vehicle_id,
      outbound_start_soc,
      return_start_soc: trip_type === 'round_trip' ? return_start_soc : null,
      arrival_min_soc,
      trip_type,
      selected_operators,
      custom_operators
    });

    return NextResponse.json({
      route_summary: {
        origin,
        destination,
        trip_type,
        distance_km: route.distance_km,
        driving_time_minutes: route.duration_min,
        geometry: route.geometry
      },
      stations,
      ...result
    });

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
