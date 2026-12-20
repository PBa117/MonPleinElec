"use client";

import { useEffect, useRef, useState } from "react";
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

/** Regroupe les marqueurs partageant le même lieu (ex. borne utilisée à l'aller et au retour). */
function groupStopsByLocation(stops: MapStop[]): MapStop[][] {
  const groups = new Map<string, MapStop[]>();
  for (const stop of stops) {
    const key = `${stop.latitude.toFixed(3)},${stop.longitude.toFixed(3)}`;
    const existing = groups.get(key);
    if (existing) existing.push(stop);
    else groups.set(key, [stop]);
  }
  return [...groups.values()];
}

function createGroupPopupContent(group: MapStop[]): HTMLElement {
  if (group.length === 1) return createPopupContent(group[0]!);
  const container = document.createElement("div");
  container.className = "map-popup-group";
  group.forEach((stop, index) => {
    if (index > 0) {
      const sep = document.createElement("hr");
      sep.className = "map-popup-sep";
      container.appendChild(sep);
    }
    container.appendChild(createPopupContent(stop));
  });
  return container;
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
  const boundsRef = useRef<LngLatBounds | null>(null);
  const expandBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const wasExpandedRef = useRef(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!containerRef.current || coordinates.length < 2) return;

    const bounds = coordinates.reduce(
      (b, c) => b.extend(c),
      new LngLatBounds(coordinates[0]!, coordinates[0]!),
    );
    for (const stop of stops) {
      bounds.extend([stop.longitude, stop.latitude]);
    }
    boundsRef.current = bounds;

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
      fitBoundsOptions: { padding: 40 },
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
        paint: { "line-color": "#06101f", "line-width": 7, "line-opacity": 0.85 },
      });
      map.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#22d3ee", "line-width": 4 },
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

      const stopMarkerRecords: Array<{
        marker: Marker;
        coordinates: [number, number];
      }> = [];

      for (const group of groupStopsByLocation(stops)) {
        const first = group[0]!;
        const el = document.createElement("button");
        el.type = "button";
        el.className = `stop-marker ${
          first.leg === "return" ? "stop-marker-return" : "stop-marker-outbound"
        }${group.length > 1 ? " stop-marker-grouped" : ""}`;
        el.textContent = group.map((s) => s.sequence).join("·");
        el.setAttribute(
          "aria-label",
          `${group.length > 1 ? "Arrêts" : "Arrêt"} ${group
            .map((s) => s.sequence)
            .join(", ")} : ${first.name}, ${first.operator_name}`,
        );
        const coordinates: [number, number] = [first.longitude, first.latitude];
        const marker = new Marker({ element: el })
          .setLngLat(coordinates)
          .setPopup(
            new Popup({ offset: 16, maxWidth: "18rem" }).setDOMContent(
              createGroupPopupContent(group),
            ),
          )
          .addTo(map);
        stopMarkerRecords.push({ marker, coordinates });
      }

      // Écarte en « fleur » les marqueurs qui se chevaucheraient à l'écran (ex. arrêts proches
      // vus à faible zoom), sans les déplacer à fort zoom.
      const spreadStopMarkers = () => {
        type ProjectedStop = {
          record: { marker: Marker; coordinates: [number, number] };
          x: number;
          y: number;
        };
        const items: ProjectedStop[] = stopMarkerRecords.map((record) => {
          const point = map.project(record.coordinates);
          return { record, x: point.x, y: point.y };
        });

        // Regroupe par proximité écran (union-find) les marqueurs distants de moins de 56 px.
        const parent = items.map((_, index) => index);
        const find = (index: number): number => {
          let root = index;
          while (parent[root] !== root) root = parent[root]!;
          let current = index;
          while (parent[current] !== current) {
            const next = parent[current]!;
            parent[current] = root;
            current = next;
          }
          return root;
        };
        const union = (a: number, b: number) => {
          parent[find(a)] = find(b);
        };
        for (let i = 0; i < items.length; i++) {
          for (let j = i + 1; j < items.length; j++) {
            const a = items[i]!;
            const b = items[j]!;
            if (Math.hypot(a.x - b.x, a.y - b.y) < 56) union(i, j);
          }
        }
        const clusters = new Map<number, ProjectedStop[]>();
        items.forEach((item, index) => {
          const root = find(index);
          const existing = clusters.get(root);
          if (existing) existing.push(item);
          else clusters.set(root, [item]);
        });

        for (const cluster of clusters.values()) {
          const count = cluster.length;
          if (count <= 1) {
            cluster[0]?.record.marker.setOffset([0, 0]);
            continue;
          }
          const centroidX = cluster.reduce((sum, it) => sum + it.x, 0) / count;
          const centroidY = cluster.reduce((sum, it) => sum + it.y, 0) / count;
          const radius = count === 2 ? 22 : count === 3 ? 26 : 32;
          cluster.forEach((item, index) => {
            const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
            const targetX = centroidX + Math.cos(angle) * radius;
            const targetY = centroidY + Math.sin(angle) * radius;
            // Décalage à appliquer pour placer le marqueur sur le cercle autour du centroïde,
            // quelle que soit sa position d'origine dans le groupe.
            item.record.marker.setOffset([targetX - item.x, targetY - item.y]);
          });
        }
      };

      spreadStopMarkers();
      map.on("zoomend", spreadStopMarkers);
      map.on("resize", spreadStopMarkers);
      map.once("idle", spreadStopMarkers);
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [coordinates, stops, originLabel, destinationLabel]);

  // Plein écran : verrouille le défilement de la page et ferme avec Échap.
  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKeyDown);
    const frame = window.requestAnimationFrame(() => closeBtnRef.current?.focus());
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      window.cancelAnimationFrame(frame);
    };
  }, [expanded]);

  // Ajuste la carte après le changement de taille et restaure le focus quand on réduit.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const map = mapRef.current;
      if (!map) return;
      map.resize();
      if (boundsRef.current) {
        map.fitBounds(boundsRef.current, { padding: expanded ? 64 : 40, duration: 0 });
      }
      if (!expanded && wasExpandedRef.current) {
        expandBtnRef.current?.focus();
      }
      wasExpandedRef.current = expanded;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [expanded]);

  return (
    <div className={`map-wrapper${expanded ? " is-expanded" : ""}`}>
      {expanded && (
        <div className="map-expanded-bar">
          <div>
            <span className="eyebrow">Itinéraire &amp; arrêts</span>
            <strong className="map-expanded-title">Carte plein écran</strong>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="ghost-btn map-expanded-close"
            onClick={() => setExpanded(false)}
          >
            ✕ Réduire
          </button>
        </div>
      )}

      <div className="map-stage">
        <div
          ref={containerRef}
          className="route-map"
          role="region"
          aria-label="Carte de l’itinéraire et des arrêts de recharge du scénario sélectionné"
        />
        {!expanded && (
          <button
            ref={expandBtnRef}
            type="button"
            className="map-expand-btn"
            onClick={() => setExpanded(true)}
            aria-label="Agrandir la carte en plein écran"
          >
            <svg viewBox="0 0 20 20" width="15" height="15" fill="none" aria-hidden="true">
              <path
                d="M12.5 3.5h4v4M7.5 16.5h-4v-4M16.5 3.5l-5 5M3.5 16.5l5-5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Agrandir</span>
          </button>
        )}
      </div>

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
