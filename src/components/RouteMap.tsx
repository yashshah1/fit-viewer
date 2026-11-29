"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { latLngBounds, point, type Point } from "leaflet";
import { CircleMarker, MapContainer, Polyline, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { pathBetween, positionAtDistance, type LatLon } from "@/lib/analysis/interpolate";
import type { Segment } from "@/lib/analysis/segment";
import type { DistanceRange } from "@/lib/analysis/selection";
import { comparisonPathBetween, type Comparison } from "@/lib/compare/comparison";
import type { TrackPoint } from "@/lib/track";
import { useStoredState } from "./useStoredState";

type Props = {
  measuredTrack: TrackPoint[];
  /** Zooms out to the whole course and clears any selection. */
  onReset: () => void;
  /** Something is selected or zoomed, so resetting would change the view. */
  hasViewToReset: boolean;
  /** Changes on every reset, so the map reframes even when the framed stretch didn't change. */
  resetCount: number;
  highlightedSegment: Segment | null;
  /** The highlight is the clicked selection rather than a hovered row. */
  isHighlightSelected: boolean;
  /** The compared race as recorded, drawn as its own route since the two GPS tracks can differ. */
  comparisonRoute: TrackPoint[] | null;
  /** The compared race, for highlighting the stretch it ran between the same two points of this course. */
  comparison: Comparison | null;
  hoveredDistanceM: number | null;
  /** The stretch the chart is zoomed to; the map frames it too. Null frames the whole course. */
  focusRange: DistanceRange | null;
};

/** `maxZoom` is the deepest level the tile server draws; framing a short stretch never zooms past it. */
type Basemap = { id: string; label: string; url: string; attribution: string; className?: string; maxZoom: number; courseColor: string };

const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const BASEMAPS: Basemap[] = [
  // Grey keeps the orange highlight and blue cursor the only colours on the map.
  { id: "grey", label: "Grey", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: OSM_ATTRIBUTION, className: "grayscale", maxZoom: 19, courseColor: "#3f3f46" },
  { id: "streets", label: "Streets", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: OSM_ATTRIBUTION, maxZoom: 19, courseColor: "#3f3f46" },
  {
    id: "topo",
    label: "Topo",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: `${OSM_ATTRIBUTION}, SRTM | Style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)`,
    maxZoom: 17,
    // Darker than on the plain maps, to stand out from contour lines and shading.
    courseColor: "#18181b",
  },
  {
    id: "satellite",
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    maxZoom: 19,
    // A dark line disappears on imagery.
    courseColor: "#ffffff",
  },
];
const isBasemapId = (value: unknown): value is string => BASEMAPS.some((basemap) => basemap.id === value);

const COURSE_STYLE = { weight: 3, opacity: 0.9 };
const HIGHLIGHT_STYLE = { color: "#ea580c", weight: 6, opacity: 0.95 };
/** Hovering marks both races in orange, this race bolder; a selection uses each race's chart colour. */
const COMPARISON_HOVER_STYLE = { color: "#ea580c", weight: 3, opacity: 0.85 };
const SELECTED_STYLE = { color: "#257de0", weight: 6, opacity: 0.95 };
const COMPARISON_SELECTED_STYLE = { color: "#f47230", weight: 4, opacity: 0.95 };
const COMPARISON_COURSE_STYLE = { weight: 2, opacity: 0.6, dashArray: "4 6" };
const CURSOR_STYLE = { color: "#ffffff", weight: 2, fillColor: "#257de0", fillOpacity: 1 };
const SPOT_STYLE = { color: "#ffffff", weight: 2, fillColor: HIGHLIGHT_STYLE.color, fillOpacity: 1 };
/** Stops drift up to about 50 m of GPS distance, too short to see as a line at race zoom, so they get a spot. */
const MIN_HIGHLIGHT_LINE_M = 100;

export default function RouteMap({
  measuredTrack,
  onReset,
  hasViewToReset,
  resetCount,
  highlightedSegment,
  isHighlightSelected,
  comparisonRoute,
  comparison,
  hoveredDistanceM,
  focusRange,
}: Props) {
  /** True while the app itself moves the map, so only the user's own panning and zooming count as moved. */
  const isFramingRef = useRef(false);
  const [userMovedAtReset, setUserMovedAtReset] = useState<number | null>(null);
  // A reset reframes the map, so a move from before it no longer counts.
  const hasUserMoved = userMovedAtReset === resetCount;
  const [basemapId, setBasemapId] = useStoredState("basemap", "grey", isBasemapId);
  const basemap = BASEMAPS.find((candidate) => candidate.id === basemapId) ?? BASEMAPS[0];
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
  const comparisonPath = useMemo(
    () =>
      comparisonRoute && comparisonRoute.length >= 2
        ? pathBetween(comparisonRoute, comparisonRoute[0].distanceM, comparisonRoute[comparisonRoute.length - 1].distanceM)
        : null,
    [comparisonRoute],
  );
  const comparisonHighlightPath = useMemo(
    () =>
      highlightedSegment && comparison
        ? comparisonPathBetween(comparison, highlightedSegment.startDistanceM, highlightedSegment.endDistanceM)
        : null,
    [comparison, highlightedSegment],
  );
  const spotPosition = isSpot ? positionAtDistance(measuredTrack, highlightedSegment.startDistanceM) : null;

  const focusPath = useMemo(() => {
    if (!focusRange) return null;
    const ownPath = pathBetween(measuredTrack, focusRange.startDistanceM, focusRange.endDistanceM);
    // Where the compared race took another way, frame its stretch too so both highlights are in view.
    const comparisonPath = comparison ? comparisonPathBetween(comparison, focusRange.startDistanceM, focusRange.endDistanceM) : [];
    return [...ownPath, ...comparisonPath];
  }, [measuredTrack, focusRange, comparison]);
  const cursorPosition = hoveredDistanceM == null ? null : positionAtDistance(measuredTrack, hoveredDistanceM);

  if (coursePath.length < 2) {
    return <p className="text-sm text-zinc-500">This file has no GPS positions to map.</p>;
  }

  return (
    <div className="relative h-full min-h-[180px]">
      <MapContainer
        bounds={coursePath}
        boundsOptions={{ padding: [24, 24] }}
        scrollWheelZoom={false}
        zoomSnap={0}
        maxZoom={basemap.maxZoom}
        className="h-full w-full rounded-lg"
      >
        <ResizeWithContainer isFramingRef={isFramingRef} />
        <PinchToZoom />
        <FrameOnChange
          path={focusPath ?? coursePath}
          frameKey={`${focusRange ? `${focusRange.startDistanceM}-${focusRange.endDistanceM}` : "course"}:${resetCount}`}
          isFramingRef={isFramingRef}
        />
        <WatchUserMoves isFramingRef={isFramingRef} onUserMove={() => setUserMovedAtReset(resetCount)} />
        <TileLayer key={basemap.id} attribution={basemap.attribution} url={basemap.url} className={basemap.className} maxZoom={basemap.maxZoom} />
        {comparisonPath && <Polyline positions={comparisonPath} pathOptions={{ ...COMPARISON_COURSE_STYLE, color: basemap.courseColor }} />}
        <Polyline positions={coursePath} pathOptions={{ ...COURSE_STYLE, color: basemap.courseColor }} />
        {highlightPath && !isSpot && (
          <Polyline key={`main-${isHighlightSelected}`} positions={highlightPath} pathOptions={isHighlightSelected ? SELECTED_STYLE : HIGHLIGHT_STYLE} />
        )}
        {comparisonHighlightPath && comparisonHighlightPath.length >= 2 && !isSpot && (
          <Polyline
            key={`comparison-${isHighlightSelected}`}
            positions={comparisonHighlightPath}
            pathOptions={isHighlightSelected ? COMPARISON_SELECTED_STYLE : COMPARISON_HOVER_STYLE}
          />
        )}
        {spotPosition && <CircleMarker center={spotPosition} radius={9} pathOptions={SPOT_STYLE} />}
        {cursorPosition && <CircleMarker center={cursorPosition} radius={7} pathOptions={CURSOR_STYLE} />}
      </MapContainer>
      {/* Above Leaflet's panes and controls, which sit at z-index 400–1000. */}
      <div className="absolute right-2 top-2 z-[1000] flex flex-col items-end gap-1.5 text-xs">
        <div role="radiogroup" aria-label="Map style" className="flex overflow-hidden rounded-md border border-zinc-300 bg-white/95 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95">
          {BASEMAPS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={option.id === basemap.id}
              onClick={() => setBasemapId(option.id)}
              className={`px-2 py-1 ${option.id === basemap.id ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-700 dark:text-zinc-300"}`}
            >
              {option.label}
            </button>
          ))}
        </div>
        {(hasViewToReset || hasUserMoved) && (
          <button
            type="button"
            onClick={onReset}
            title="Show the whole course and clear the selection"
            className="rounded-md border border-zinc-300 bg-white/95 px-2 py-1 text-zinc-700 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-300"
          >
            Reset map
          </button>
        )}
      </div>
    </div>
  );
}

/** Leaflet only measures its container once; without this, widening the map (collapsing the table) leaves blank tiles. */
function ResizeWithContainer({ isFramingRef }: { isFramingRef: FramingRef }) {
  const map = useMap();
  useEffect(() => {
    // Resizing can nudge the map, which isn't the user moving it.
    const observer = new ResizeObserver(() => {
      isFramingRef.current = true;
      map.invalidateSize();
      isFramingRef.current = false;
    });
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map, isFramingRef]);
  return null;
}

type FramingRef = { current: boolean };

/**
 * Frames the path at a whole zoom level: tiles drawn at in-between levels leave hairline gaps in Chrome.
 * `frameKey` names what's framed (a stretch or the whole course, plus the reset count), and the map only
 * reframes when it changes, so a re-render with the same stretch never undoes the user's own zooming.
 */
function FrameOnChange({ path, frameKey, isFramingRef }: { path: LatLon[]; frameKey: string; isFramingRef: FramingRef }) {
  const map = useMap();
  const frame = useEffectEvent(() => {
    if (path.length < 2) return;
    const bounds = latLngBounds(path);
    const fittingZoom = map.getBoundsZoom(bounds, false, point(48, 48));
    // A map that hasn't been laid out yet has no size to fit into.
    if (!Number.isFinite(fittingZoom)) return;
    // Without animation Leaflet fires its move events during setView, while the flag is up.
    isFramingRef.current = true;
    map.setView(bounds.getCenter(), Math.floor(fittingZoom), { animate: false });
    isFramingRef.current = false;
  });
  useEffect(() => frame(), [frameKey]);
  return null;
}

/** Reports panning and zooming the user did themselves, which a reset would undo. */
function WatchUserMoves({ isFramingRef, onUserMove }: { isFramingRef: FramingRef; onUserMove: () => void }) {
  useMapEvents({
    movestart: () => {
      if (!isFramingRef.current) onUserMove();
    },
    zoomstart: () => {
      if (!isFramingRef.current) onUserMove();
    },
  });
  return null;
}

/**
 * After the fingers stop, the map settles on a whole zoom level, rounding the way the user pinched:
 * rounding to the nearest level would undo a small pinch.
 */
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
      settleTimer = setTimeout(settle, PINCH_SETTLE_MS);
    }

    function settle() {
      settleTimer = undefined;
      const zoom = map.getZoom();
      const wholeZoom = zoom > gestureStartZoom ? Math.ceil(zoom) : Math.floor(zoom);
      map.setZoomAround(lastPinchPoint, wholeZoom);
    }

    // Chrome, Firefox and Edge report a trackpad pinch as a wheel event with ctrlKey set.
    function handleWheel(event: WheelEvent) {
      if (!event.ctrlKey) return;
      event.preventDefault();
      // Wheel events don't mark where a pinch begins; the first one after the map settled does.
      if (settleTimer === undefined) gestureStartZoom = map.getZoom();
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
