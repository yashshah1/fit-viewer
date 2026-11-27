"use client";

import "leaflet/dist/leaflet.css";
import { useMemo } from "react";
import { MapContainer, Polyline, TileLayer } from "react-leaflet";
import { pathBetween } from "@/lib/analysis/interpolate";
import type { Segment } from "@/lib/analysis/segment";
import type { TrackPoint } from "@/lib/track";

type Props = { measuredTrack: TrackPoint[]; highlightedSegment: Segment | null };

const COURSE_STYLE = { color: "#3f3f46", weight: 3, opacity: 0.9 };
const HIGHLIGHT_STYLE = { color: "#ea580c", weight: 6, opacity: 0.95 };

export default function RouteMap({ measuredTrack, highlightedSegment }: Props) {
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
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        className="grayscale"
      />
      <Polyline positions={coursePath} pathOptions={COURSE_STYLE} />
      {highlightPath && <Polyline positions={highlightPath} pathOptions={HIGHLIGHT_STYLE} />}
    </MapContainer>
  );
}
