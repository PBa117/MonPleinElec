"use client";

import { useEffect, useRef } from "react";
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

setWorkerUrl("/maplibre-gl-worker.js");

export interface MapStop {
  sequence: number;
  leg: "outbound" | "return";
  latitude: number;
  longitude: number;
  name: string;
  operator_name: string;
  power_kw: number;
  arrival_soc: number;
  departure_soc: number;
  charging_time_minutes: number;
  charging_cost_eur: number;
  detour_minutes: number;
}

interface RouteMapProps {
  coordinates: [number, number][];
  stops: MapStop[];
  originLabel?: string;
  destinationLabel?: string;
}

function createPopupContent(stop: MapStop): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "map-popup";

  const title = document.createElement("strong");
  title.textContent = `#${stop.sequence} · ${stop.name}`;
  wrap.appendChild(title);

  const meta = document.createElement("div");
  meta.className = "map-popup-meta";
  meta.textContent = `${stop.operator_name} · ${stop.power_kw} kW · ${
    stop.leg === "outbound" ? "Aller" : "Retour"
  }`;
  wrap.appendChild(meta);

  const metrics = document.createElement("div");
  metrics.className = "map-popup-metrics";
  metrics.textContent = `${stop.arrival_soc} % → ${stop.departure_soc} % · ${
    stop.charging_time_minutes
  } min · ${stop.charging_cost_eur.toFixed(2)} € (détour ${stop.detour_minutes} min)`;
  wrap.appendChild(metrics);

  return wrap;
}

/** Carte MapLibre : itinéraire, départ/arrivée et arrêts numérotés du scénario sélectionné. */
export default function RouteMap({
  coordinates,
  stops,
  originLabel = "Départ",
  destinationLabel = "Destination",
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  useEffect(() => {
    if (!containerRef.current || coordinates.length < 2) return;

    const bounds = coordinates.reduce(
      (b, c) => b.extend(c),
      new LngLatBounds(coordinates[0]!, coordinates[0]!),
    );
    for (const stop of stops) {
      bounds.extend([stop.longitude, stop.latitude]);
    }

    const map = new MapLibreMap({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          },
        },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
      bounds,
      fitBoundsOptions: { padding: 48 },
    });
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;

    map.on("load", () => {
      map.addSource("route", {
        type: "geojson",
        data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } },
      });
      map.addLayer({
        id: "route-casing",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 },
      });
      map.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#0f62fe", "line-width": 4 },
      });

      const startCoord = coordinates[0]!;
      const endCoord = coordinates[coordinates.length - 1]!;

      const startEl = document.createElement("div");
      startEl.className = "endpoint-marker endpoint-origin";
      startEl.textContent = "A";
      startEl.setAttribute("aria-label", `Départ : ${originLabel}`);
      new Marker({ element: startEl })
        .setLngLat(startCoord)
        .setPopup(new Popup({ offset: 14 }).setText(`Départ : ${originLabel}`))
        .addTo(map);

      const endEl = document.createElement("div");
      endEl.className = "endpoint-marker endpoint-dest";
      endEl.textContent = "B";
      endEl.setAttribute("aria-label", `Destination : ${destinationLabel}`);
      new Marker({ element: endEl })
        .setLngLat(endCoord)
        .setPopup(new Popup({ offset: 14 }).setText(`Destination : ${destinationLabel}`))
        .addTo(map);

      for (const stop of stops) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = `stop-marker ${stop.leg === "return" ? "stop-marker-return" : "stop-marker-outbound"}`;
        el.textContent = String(stop.sequence);
        el.setAttribute(
          "aria-label",
          `Arrêt ${stop.sequence} (${stop.leg === "outbound" ? "aller" : "retour"}) : ${stop.name}, ${stop.operator_name}`,
        );
        new Marker({ element: el })
          .setLngLat([stop.longitude, stop.latitude])
          .setPopup(new Popup({ offset: 16 }).setDOMContent(createPopupContent(stop)))
          .addTo(map);
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [coordinates, stops, originLabel, destinationLabel]);

  return (
    <div className="map-wrapper">
      <div
        ref={containerRef}
        className="route-map"
        role="img"
        aria-label="Carte de l’itinéraire et des arrêts de recharge du scénario sélectionné"
      />
      <div className="map-legend" aria-label="Légende de la carte">
        <span className="legend-item">
          <span className="legend-dot legend-origin" aria-hidden="true" /> Départ (A)
        </span>
        <span className="legend-item">
          <span className="legend-dot legend-dest" aria-hidden="true" /> Destination (B)
        </span>
        <span className="legend-item">
          <span className="legend-dot legend-outbound" aria-hidden="true" /> Arrêt aller
        </span>
        {stops.some((s) => s.leg === "return") && (
          <span className="legend-item">
            <span className="legend-dot legend-return" aria-hidden="true" /> Arrêt retour
          </span>
        )}
      </div>
    </div>
  );
}
