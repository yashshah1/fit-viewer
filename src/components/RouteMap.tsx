"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo } from "react";
import { latLngBounds, point, type Point } from "leaflet";
import { CircleMarker, MapContainer, Polyline, TileLayer, useMap } from "react-leaflet";
import { pathBetween, positionAtDistance, type LatLon } from "@/lib/analysis/interpolate";
import type { Segment } from "@/lib/analysis/segment";
import type { DistanceRange } from "@/lib/analysis/selection";
import type { TrackPoint } from "@/lib/track";

type Props = {
  measuredTrack: TrackPoint[];
  highlightedSegment: Segment | null;
  hoveredDistanceM: number | null;
  /** The stretch the chart is zoomed to; the map frames it too. Null frames the whole course. */
  focusRange: DistanceRange | null;
};

const COURSE_STYLE = { color: "#3f3f46", weight: 3, opacity: 0.9 };
const HIGHLIGHT_STYLE = { color: "#ea580c", weight: 6, opacity: 0.95 };
const CURSOR_STYLE = { color: "#ffffff", weight: 2, fillColor: "#257de0", fillOpacity: 1 };
const SPOT_STYLE = { color: "#ffffff", weight: 2, fillColor: HIGHLIGHT_STYLE.color, fillOpacity: 1 };
/** Stops drift up to about 50 m of GPS distance, too short to see as a line at race zoom, so they get a spot. */
const MIN_HIGHLIGHT_LINE_M = 100;

export default function RouteMap({ measuredTrack, highlightedSegment, hoveredDistanceM, focusRange }: Props) {
  const coursePath = useMemo(
    () => pathBetween(measuredTrack, measuredTrack[0].distanceM, measuredTrack[measuredTrack.length - 1].distanceM),
    [measuredTrack],
  );
  const isSpot =
    highlightedSegment != null &&
    highlightedSegment.endDistanceM - highlightedSegment.startDistanceM < MIN_HIGHLIGHT_LINE_M;
  const highlightPath = useMemo(
    () =>
      highlightedSegment &&
      pathBetween(measuredTrack, highlightedSegment.startDistanceM, highlightedSegment.endDistanceM),
    [measuredTrack, highlightedSegment],
  );
  const spotPosition = isSpot ? positionAtDistance(measuredTrack, highlightedSegment.startDistanceM) : null;

  const focusPath = useMemo(
    () => (focusRange ? pathBetween(measuredTrack, focusRange.startDistanceM, focusRange.endDistanceM) : null),
    [measuredTrack, focusRange],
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
      zoomSnap={0}
      className="h-[420px] w-full rounded-lg lg:h-[560px]"
    >
      <ResizeWithContainer />
      <PinchToZoom />
      <FrameOnChange path={focusPath ?? coursePath} />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        className="grayscale"
      />
      <Polyline positions={coursePath} pathOptions={COURSE_STYLE} />
      {highlightPath && !isSpot && <Polyline positions={highlightPath} pathOptions={HIGHLIGHT_STYLE} />}
      {spotPosition && <CircleMarker center={spotPosition} radius={9} pathOptions={SPOT_STYLE} />}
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

/**
 * Frames the path at a whole zoom level: tiles drawn at in-between levels leave hairline
 * gaps in Chrome, so only a pinch in progress is allowed to sit between levels.
 */
function FrameOnChange({ path }: { path: LatLon[] }) {
  const map = useMap();
  useEffect(() => {
    if (path.length < 2) return;
    const bounds = latLngBounds(path);
    const fittingZoom = map.getBoundsZoom(bounds, false, point(48, 48));
    map.setView(bounds.getCenter(), Math.floor(fittingZoom), { animate: false });
  }, [map, path]);
  return null;
}

/** After the fingers stop, the map settles on the nearest whole zoom level. */
const PINCH_SETTLE_MS = 250;

/** Pinch zoom in desktop Safari, a non-standard event that TypeScript's DOM types don't include. */
type SafariGestureEvent = UIEvent & { scale: number; clientX: number; clientY: number };

/**
 * A trackpad pinch over the map zooms the map instead of the page. Plain scrolling still
 * scrolls the page so the map doesn't trap you while moving down it.
 */
function PinchToZoom() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    let gestureStartZoom = map.getZoom();
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let lastPinchPoint = map.getSize().divideBy(2);

    function zoomDuringPinch(pinchPoint: Point, zoom: number) {
      lastPinchPoint = pinchPoint;
      map.setZoomAround(pinchPoint, zoom, { animate: false });
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => map.setZoomAround(lastPinchPoint, Math.round(map.getZoom())), PINCH_SETTLE_MS);
    }

    // Chrome, Firefox and Edge report a trackpad pinch as a wheel event with ctrlKey set.
    function handleWheel(event: WheelEvent) {
      if (!event.ctrlKey) return;
      event.preventDefault();
      zoomDuringPinch(map.mouseEventToContainerPoint(event), map.getZoom() - event.deltaY * 0.01);
    }
    function handleGestureStart(event: Event) {
      event.preventDefault();
      gestureStartZoom = map.getZoom();
    }
    function handleGestureChange(event: Event) {
      event.preventDefault();
      const gesture = event as SafariGestureEvent;
      const pinchPoint = map.mouseEventToContainerPoint(gesture as unknown as MouseEvent);
      zoomDuringPinch(pinchPoint, gestureStartZoom + Math.log2(gesture.scale));
    }

    container.addEventListener("wheel", handleWheel, { passive: false });
    container.addEventListener("gesturestart", handleGestureStart);
    container.addEventListener("gesturechange", handleGestureChange);
    return () => {
      clearTimeout(settleTimer);
      container.removeEventListener("wheel", handleWheel);
      container.removeEventListener("gesturestart", handleGestureStart);
      container.removeEventListener("gesturechange", handleGestureChange);
    };
  }, [map]);
  return null;
}
