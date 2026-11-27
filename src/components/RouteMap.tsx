"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Polyline, TileLayer, useMap } from "react-leaflet";
import { pathBetween, positionAtDistance } from "@/lib/analysis/interpolate";
import type { Segment } from "@/lib/analysis/segment";
import type { TrackPoint } from "@/lib/track";

type Props = {
  measuredTrack: TrackPoint[];
  highlightedSegment: Segment | null;
  hoveredDistanceM: number | null;
};

const COURSE_STYLE = { color: "#3f3f46", weight: 3, opacity: 0.9 };
const HIGHLIGHT_STYLE = { color: "#ea580c", weight: 6, opacity: 0.95 };
const CURSOR_STYLE = { color: "#ffffff", weight: 2, fillColor: "#257de0", fillOpacity: 1 };

export default function RouteMap({ measuredTrack, highlightedSegment, hoveredDistanceM }: Props) {
  const coursePath = useMemo(
    () => pathBetween(measuredTrack, measuredTrack[0].distanceM, measuredTrack[measuredTrack.length - 1].distanceM),
    [measuredTrack],
  );
  const highlightPath = useMemo(
    () =>
      highlightedSegment &&
      pathBetween(measuredTrack, highlightedSegment.startDistanceM, highlightedSegment.endDistanceM),
    [measuredTrack, highlightedSegment],
  );

  const cursorPosition = hoveredDistanceM == null ? null : positionAtDistance(measuredTrack, hoveredDistanceM);

  if (coursePath.length < 2) {
    return <p className="text-sm text-zinc-500">This file has no GPS positions to map.</p>;
  }

  return (
    <MapContainer
      bounds={coursePath}
      boundsOptions={{ padding: [24, 24] }}
      scrollWheelZoom={false}
      className="h-[420px] w-full rounded-lg lg:h-[560px]"
    >
      <ResizeWithContainer />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        className="grayscale"
      />
      <Polyline positions={coursePath} pathOptions={COURSE_STYLE} />
      {highlightPath && <Polyline positions={highlightPath} pathOptions={HIGHLIGHT_STYLE} />}
      {cursorPosition && <CircleMarker center={cursorPosition} radius={7} pathOptions={CURSOR_STYLE} />}
    </MapContainer>
  );
}

/** Leaflet only measures its container once; without this, widening the map (collapsing the table) leaves blank tiles. */
function ResizeWithContainer() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}
