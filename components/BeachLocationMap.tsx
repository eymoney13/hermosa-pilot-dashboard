"use client";

import { useEffect, useMemo } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";
import { STATUS_BAND, type BeachData } from "@/lib/data";
import { BASEMAP_ATTRIBUTION, BASEMAP_MAX_ZOOM, BASEMAP_SUBDOMAINS, BASEMAP_URL } from "@/lib/basemap";

function colorFor(status: BeachData["status"]) {
  if (status === "Not recommended") return "#cc3333";
  if (status === "Slightly elevated") return "#D5C82E";
  return "#2d8a4e";
}

const pct = (beach: BeachData) => Math.round(Math.max(0, Math.min(1, beach.probability)) * 100);

// This beach: a large dot in today's risk colour with the figure inside,
// ringed in the logo teal so it stands out from its neighbours.
function mainIcon(beach: BeachData) {
  const size = 40;
  const fg = beach.status === "Slightly elevated" ? "#3f3a05" : "#fff";
  return L.divIcon({
    html: `<div style="box-sizing:border-box;width:${size}px;height:${size}px;border-radius:9999px;border:3px solid #fff;background:${colorFor(beach.status)};color:${fg};display:flex;align-items:center;justify-content:center;font:700 12px/1 system-ui,sans-serif;font-variant-numeric:tabular-nums;box-shadow:0 0 0 3px #2c8487,0 2px 6px rgba(0,0,0,.35)">${pct(beach)}%</div>`,
    className: "nb-overview-icon",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

// A neighbour: a small dot in its risk colour, no figure.
function neighborIcon(beach: BeachData) {
  const size = 16;
  return L.divIcon({
    html: `<div style="box-sizing:border-box;width:${size}px;height:${size}px;border-radius:9999px;border:2px solid #fff;background:${colorFor(beach.status)};box-shadow:0 1px 3px rgba(0,0,0,.35);cursor:pointer"></div>`,
    className: "nb-overview-icon",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

/** Close enough to see the beach and the streets behind it. */
const ZOOM = 15;

function Frame({ beach }: { beach: BeachData }) {
  const map = useMap();
  useEffect(() => { map.setView([beach.latitude, beach.longitude], ZOOM); }, [map, beach]);
  return null;
}

/**
 * Where a beach is: a small, fixed map (no panning or zooming, so it never
 * traps a scroll on a phone) zoomed in on the beach. Neighbours close enough
 * to fall in view show as dots; tapping one opens it.
 */
export default function BeachLocationMap({ beach, neighbors, onSelect }: {
  beach: BeachData;
  neighbors: BeachData[];
  onSelect: (code: string) => void;
}) {
  const icon = useMemo(() => mainIcon(beach), [beach]);
  return (
    <MapContainer
      center={[beach.latitude, beach.longitude]}
      zoom={ZOOM}
      dragging={false}
      zoomControl={false}
      scrollWheelZoom={false}
      doubleClickZoom={false}
      touchZoom={false}
      boxZoom={false}
      keyboard={false}
      style={{ height: "100%", width: "100%" }}
    >
      <TileLayer url={BASEMAP_URL} attribution={BASEMAP_ATTRIBUTION} subdomains={BASEMAP_SUBDOMAINS} maxZoom={BASEMAP_MAX_ZOOM} />
      <Frame beach={beach} />
      {neighbors.map((n) => (
        <Marker
          key={n.code}
          position={[n.latitude, n.longitude]}
          icon={neighborIcon(n)}
          title={`${n.name}: ${pct(n)}%, ${STATUS_BAND[n.status].short} risk`}
          eventHandlers={{ click: () => onSelect(n.code) }}
        />
      ))}
      <Marker position={[beach.latitude, beach.longitude]} icon={icon} title={beach.name} interactive={false} zIndexOffset={1000} />
    </MapContainer>
  );
}
