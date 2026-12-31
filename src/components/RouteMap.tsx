"use client";

import "leaflet/dist/leaflet.css";
import "./RouteMap.css";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { GridLayer, latLngBounds, point, type Point } from "leaflet";
import { CircleMarker, MapContainer, Pane, Polyline, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { pathBetween, positionAtDistance, routePath, type LatLon } from "@/lib/analysis/interpolate";
import type { Segment } from "@/lib/analysis/segment";
import type { DistanceRange } from "@/lib/analysis/selection";
import { classMerge } from "@/lib/classMerge";
import { comparisonPathBetween, comparisonRangeOnTrack } from "@/lib/compare/comparison";
import type { EntrantComparison } from "@/lib/compare/entrant";
import { REFERENCE_COLOR_VAR, type RaceColorVar } from "@/lib/compare/raceColors";
import type { TrackPoint } from "@/lib/track";
import { useStoredState } from "./useStoredState";

/**
 * Tiles drawn at an in-between zoom level are scaled to fractional pixel sizes, and Chrome leaves
 * hairline gaps between them. Drawing each tile 1 px larger makes neighbours overlap and hides the
 * seams, so the map can sit at any zoom (Leaflet issue #3575).
 */
const drawTile = (GridLayer.prototype as unknown as { _initTile: (tile: HTMLElement) => void })._initTile;
GridLayer.include({
  _initTile(this: GridLayer, tile: HTMLElement) {
    drawTile.call(this, tile);
    const tileSize = this.getTileSize();
    tile.style.width = `${tileSize.x + 1}px`;
    tile.style.height = `${tileSize.y + 1}px`;
  },
});

type Props = {
  measuredTrack: TrackPoint[];
  /** Labels this race's map when the compared race has a map of its own. */
  raceName: string;
  /** Zooms out to the whole course and clears any selection. */
  onReset: () => void;
  /** Something is selected or zoomed, so resetting would change the view. */
  hasViewToReset: boolean;
  /** Changes on every reset, so the map reframes even when the framed stretch didn't change. */
  resetCount: number;
  highlightedSegment: Segment | null;
  /** The highlight is the clicked selection rather than a hovered row. */
  isHighlightSelected: boolean;
  /** Every race compared with this one. Those on the same course are drawn on its map. */
  comparisons: EntrantComparison[];
  /** Whose stretch is highlighted too, and who gets a map of its own beside this one after running another course. */
  focusedId: string | null;
  hoveredDistanceM: number | null;
  /** Where each compared race was at the hovered moment, for those somewhere of their own. */
  comparisonCursors: (MapCursor & { id: string })[];
  /** The stretch the chart is zoomed to; the map frames it too. Null frames the whole course. */
  focusRange: DistanceRange | null;
  /** Something sits over the map's left side, so this race's course is framed clear of it. */
  isLeftCovered: boolean;
};

/** `maxZoom` is the deepest level the tile server draws; framing a short stretch never zooms past it. */
type Basemap = { id: string; label: string; url: string; attribution: string; className?: string; maxZoom: number; courseColor: string };

const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
/** Dark on a light map and light on a dark one; set in RouteMap.css with the filters that darken the tiles. */
const THEMED_COURSE_COLOR = "var(--map-course)";
const BASEMAPS: Basemap[] = [
  // Grey keeps the orange highlight and blue cursor the only colours on the map.
  { id: "grey", label: "Grey", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: OSM_ATTRIBUTION, className: "grey-tiles", maxZoom: 19, courseColor: THEMED_COURSE_COLOR },
  { id: "streets", label: "Streets", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: OSM_ATTRIBUTION, className: "street-tiles", maxZoom: 19, courseColor: THEMED_COURSE_COLOR },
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
const SELECTED_STYLE = { weight: 6, opacity: 0.95 };
/** Thinner on a map it shares with this race; on a map of its own the compared race is drawn as boldly. */
const COMPARISON_SELECTED_STYLE = { weight: 4, opacity: 0.95 };
/** Kept outside so the map of a race on its own gets the same empty list each time. */
const NO_COMPARISONS: EntrantComparison[] = [];
const COMPARISON_COURSE_STYLE = { weight: 2, opacity: 0.6, dashArray: "4 6" };
const CURSOR_STYLE = { color: "#ffffff", weight: 2, fillOpacity: 1 };
const SPOT_STYLE = { color: "#ffffff", weight: 2, fillColor: HIGHLIGHT_STYLE.color, fillOpacity: 1 };
/** Stops drift up to about 50 m of GPS distance, too short to see as a line at race zoom, so they get a spot. */
const MIN_HIGHLIGHT_LINE_M = 100;

/** Leaflet writes colours into the SVG as given, so a race's chart colour works here and follows the theme. */
const raceColor = (colorVar: RaceColorVar) => `var(${colorVar})`;

export default function RouteMap({
  measuredTrack,
  raceName,
  onReset,
  hasViewToReset,
  resetCount,
  highlightedSegment,
  isHighlightSelected,
  comparisons,
  focusedId,
  hoveredDistanceM,
  comparisonCursors,
  focusRange,
  isLeftCovered,
}: Props) {
  const [userMovedAtReset, setUserMovedAtReset] = useState<number | null>(null);
  // A reset reframes the map, so a move from before it no longer counts.
  const hasUserMoved = userMovedAtReset === resetCount;
  const [basemapId, setBasemapId] = useStoredState("basemap", "grey", isBasemapId);
  const basemap = BASEMAPS.find((candidate) => candidate.id === basemapId) ?? BASEMAPS[0];
  // A ghost runs this race's own route, so there's no second line to draw.
  const sameMapComparisons = useMemo(() => comparisons.filter(({ id, isSameCourse }) => isSameCourse && id !== "ghost"), [comparisons]);
  const focused = comparisons.find(({ id }) => id === focusedId) ?? null;
  // Reframes when a race on this map starts being compared, since it may have run somewhere this race didn't.
  const frameKey = `${focusRange ? `${focusRange.startDistanceM}-${focusRange.endDistanceM}` : "course"}:${resetCount}:${sameMapComparisons.map(({ id }) => id).join()}:${isLeftCovered}`;
  const ownMapComparison = useMemo(() => (focused && !focused.isSameCourse && hasGps(focused.track) ? focused : null), [focused]);
  // The compared race's own map works on its own distance axis.
  const comparisonHighlight = useMemo(
    () => ownMapComparison && highlightedSegment && comparisonRangeOnTrack(ownMapComparison, highlightedSegment),
    [ownMapComparison, highlightedSegment],
  );
  const comparisonFocusRange = useMemo(
    () => ownMapComparison && focusRange && comparisonRangeOnTrack(ownMapComparison, focusRange),
    [ownMapComparison, focusRange],
  );

  if (!hasGps(measuredTrack)) {
    return <p className="text-sm text-muted">This file has no GPS positions to map.</p>;
  }

  const hoveredPosition = hoveredDistanceM == null ? null : positionAtDistance(measuredTrack, hoveredDistanceM);
  const referenceCursor: MapCursor[] = hoveredPosition ? [{ position: hoveredPosition, colorVar: REFERENCE_COLOR_VAR }] : [];
  const sameMapIds = comparisons.filter(({ isSameCourse }) => isSameCourse).map(({ id }) => id);
  const sameMapCursors = comparisonCursors.filter(({ id }) => sameMapIds.includes(id));
  const panelProps = { basemap, isHighlightSelected, frameKey, onUserMove: () => setUserMovedAtReset(resetCount) };
  return (
    <div className="relative h-full min-h-[180px]">
      <div className={ownMapComparison ? "grid h-full grid-rows-2 gap-2 sm:grid-cols-2 sm:grid-rows-1" : "h-full"}>
        <RoutePanel
          {...panelProps}
          track={measuredTrack}
          colorVar={REFERENCE_COLOR_VAR}
          label={ownMapComparison && `${ownMapComparison.referenceLabel} · ${raceName}`}
          highlight={highlightedSegment}
          // This race's dot comes last, so it stays on top where the two meet.
          cursors={[...sameMapCursors, ...referenceCursor]}
          focusRange={focusRange}
          comparisons={sameMapComparisons}
          highlightedComparison={sameMapComparisons.find(({ id }) => id === focusedId) ?? null}
          isLeftCovered={isLeftCovered}
        />
        {ownMapComparison && (
          <RoutePanel
            {...panelProps}
            track={ownMapComparison.track}
            colorVar={ownMapComparison.colorVar}
            label={`${ownMapComparison.label} · ${ownMapComparison.name}`}
            highlight={comparisonHighlight}
            cursors={comparisonCursors.filter(({ id }) => id === ownMapComparison.id)}
            focusRange={comparisonFocusRange}
            comparisons={NO_COMPARISONS}
            highlightedComparison={null}
            isLeftCovered={false}
          />
        )}
      </div>
      {/* Above Leaflet's panes and controls, which sit at z-index 400–1000. */}
      <div className="absolute right-2 top-2 z-[1000] flex flex-col items-end gap-1.5 text-xs">
        <div role="radiogroup" aria-label="Map style" className="flex overflow-hidden rounded-md border border-zinc-300 bg-floating/95 shadow-sm dark:border-zinc-700">
          {BASEMAPS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={option.id === basemap.id}
              onClick={() => setBasemapId(option.id)}
              className={classMerge(
                "px-2 py-1",
                option.id === basemap.id ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-700 dark:text-zinc-300",
              )}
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
            className="rounded-md border border-zinc-300 bg-floating/95 px-2 py-1 text-zinc-700 shadow-sm dark:border-zinc-700 dark:text-zinc-300"
          >
            Reset map
          </button>
        )}
      </div>
    </div>
  );
}

/** A dot marking where a runner was at the hovered moment. */
export type MapCursor = { position: LatLon; colorVar: RaceColorVar };

type PanelProps = {
  /** The race this map shows; every distance below is on its own axis. */
  track: TrackPoint[];
  basemap: Basemap;
  /** This race's colour, for its selected stretch. */
  colorVar: RaceColorVar;
  /** Names the race when each race has a map of its own. */
  label: string | null;
  highlight: DistanceRange | null;
  isHighlightSelected: boolean;
  cursors: MapCursor[];
  focusRange: DistanceRange | null;
  /** Races on the same course, each a dashed line. */
  comparisons: EntrantComparison[];
  /** The one of them whose stretch is highlighted beside this race's. */
  highlightedComparison: EntrantComparison | null;
  isLeftCovered: boolean;
  /** Names what's framed; the map reframes only when it changes. */
  frameKey: string;
  onUserMove: () => void;
};

/** One race's route on its own Leaflet map, with the hovered or selected stretch and the cursor. */
function RoutePanel({
  track,
  basemap,
  colorVar,
  label,
  highlight,
  isHighlightSelected,
  cursors,
  focusRange,
  comparisons,
  highlightedComparison: comparison,
  isLeftCovered,
  frameKey,
  onUserMove,
}: PanelProps) {
  /** True while the app itself moves the map, so only the user's own panning and zooming count as moved. */
  const isFramingRef = useRef(false);
  // Next hides a page on navigation instead of unmounting it, but react-leaflet destroys its map then and
  // can't bring it back. A new key gives the page a fresh map when it's shown again.
  const [hideCount, setHideCount] = useState(0);
  useLayoutEffect(() => () => setHideCount((count) => count + 1), []);
  const coursePath = useMemo(() => routePath(track), [track]);
  const isSpot = highlight != null && highlight.endDistanceM - highlight.startDistanceM < MIN_HIGHLIGHT_LINE_M;
  const highlightPath = useMemo(
    () => highlight && pathBetween(track, highlight.startDistanceM, highlight.endDistanceM),
    [track, highlight],
  );
  const comparisonPaths = useMemo(
    () => comparisons.map(({ id, colorVar, track: otherTrack }) => ({ id, colorVar, path: routePath(otherTrack) })),
    [comparisons],
  );
  const comparisonHighlightPath = useMemo(
    () => (highlight && comparison ? comparisonPathBetween(comparison, highlight.startDistanceM, highlight.endDistanceM) : null),
    [comparison, highlight],
  );
  // A race that left this route for part of the way is framed whole too, so the stretches it ran alone are in view.
  const framePath = useMemo(() => [...coursePath, ...comparisonPaths.flatMap(({ path }) => path)], [coursePath, comparisonPaths]);
  const spotPosition = isSpot ? positionAtDistance(track, highlight.startDistanceM) : null;

  const focusPath = useMemo(() => {
    if (!focusRange) return null;
    const ownPath = pathBetween(track, focusRange.startDistanceM, focusRange.endDistanceM);
    // Where a compared race took another way, frame its stretch too.
    const otherPaths = comparisons.flatMap((other) => comparisonPathBetween(other, focusRange.startDistanceM, focusRange.endDistanceM));
    return [...ownPath, ...otherPaths];
  }, [track, focusRange, comparisons]);

  return (
    <div className="relative h-full min-h-0">
      <MapContainer
        key={hideCount}
        bounds={framePath}
        boundsOptions={{ padding: [24, 24] }}
        scrollWheelZoom={false}
        zoomSnap={0}
        maxZoom={basemap.maxZoom}
        className="h-full w-full rounded-lg"
      >
        <ResizeWithContainer isFramingRef={isFramingRef} />
        <ScrollAndPinchToZoom />
        <FrameOnChange path={focusPath ?? framePath} frameKey={frameKey} isLeftCovered={isLeftCovered} isFramingRef={isFramingRef} />
        <WatchUserMoves isFramingRef={isFramingRef} onUserMove={onUserMove} />
        <TileLayer key={basemap.id} attribution={basemap.attribution} url={basemap.url} className={basemap.className} maxZoom={basemap.maxZoom} />
        {/* Under this race's line even when added later, so other routes only show where they took another way. */}
        <Pane name="other-routes" style={{ zIndex: 390 }}>
          {comparisonPaths.map(({ id, colorVar: otherColorVar, path }) => (
            // One other route is plainly the other race's; with several, colour says whose detour is whose.
            <Polyline
              key={id}
              positions={path}
              pathOptions={{ ...COMPARISON_COURSE_STYLE, color: comparisonPaths.length > 1 ? raceColor(otherColorVar) : basemap.courseColor }}
            />
          ))}
        </Pane>
        <Polyline positions={coursePath} pathOptions={{ ...COURSE_STYLE, color: basemap.courseColor }} />
        {highlightPath && !isSpot && (
          <Polyline key={`main-${isHighlightSelected}`} positions={highlightPath} pathOptions={isHighlightSelected ? { ...SELECTED_STYLE, color: raceColor(colorVar) } : HIGHLIGHT_STYLE} />
        )}
        {comparison && comparisonHighlightPath && comparisonHighlightPath.length >= 2 && !isSpot && (
          <Polyline
            key={`comparison-${isHighlightSelected}`}
            positions={comparisonHighlightPath}
            pathOptions={isHighlightSelected ? { ...COMPARISON_SELECTED_STYLE, color: raceColor(comparison.colorVar) } : COMPARISON_HOVER_STYLE}
          />
        )}
        {spotPosition && <CircleMarker center={spotPosition} radius={9} pathOptions={SPOT_STYLE} />}
        {cursors.map(({ position, colorVar: cursorColorVar }) => (
          <CircleMarker key={cursorColorVar} center={position} radius={7} pathOptions={{ ...CURSOR_STYLE, fillColor: raceColor(cursorColorVar) }} />
        ))}
      </MapContainer>
      {label && (
        <p className="pointer-events-none absolute bottom-2 left-2 z-[1000] max-w-[55%] truncate rounded-md bg-floating/95 px-2 py-0.5 text-xs text-zinc-700 shadow-sm dark:text-zinc-300">
          {label}
        </p>
      )}
    </div>
  );
}

function hasGps(track: TrackPoint[]): boolean {
  return track.filter((point) => point.lat != null && point.lon != null).length >= 2;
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

/** Left free around a framed path, both sides together. */
const FRAME_PADDING_PX = 48;
/** The zoom buttons and about the width of the replay's panel. A map narrower than `MIN_WIDTH_TO_CLEAR_PX` has no room to spare for it. */
const COVERED_LEFT_PX = 220;
const MIN_WIDTH_TO_CLEAR_PX = 500;

/**
 * Fits the path in view. `frameKey` names what's framed (a stretch or the whole course, plus the reset count), and the map only
 * reframes when it changes, so a re-render with the same stretch never undoes the user's own zooming.
 */
function FrameOnChange({
  path,
  frameKey,
  isLeftCovered,
  isFramingRef,
}: {
  path: LatLon[];
  frameKey: string;
  isLeftCovered: boolean;
  isFramingRef: FramingRef;
}) {
  const map = useMap();
  /** On a phone the map starts behind the Chart tab, with no size to fit a route into until it's opened. */
  const isWaitingForSize = useRef(false);
  const frame = useEffectEvent(() => {
    if (path.length < 2) return;
    const { x: widthPx, y: heightPx } = map.getSize();
    // Leaflet answers with its closest zoom when there's no room to fit the path, so ask only once there is.
    isWaitingForSize.current = Math.min(widthPx, heightPx) <= FRAME_PADDING_PX;
    if (isWaitingForSize.current) return;
    const bounds = latLngBounds(path);
    const coveredPx = isLeftCovered && widthPx >= MIN_WIDTH_TO_CLEAR_PX ? COVERED_LEFT_PX : 0;
    const fittingZoom = map.getBoundsZoom(bounds, false, point(FRAME_PADDING_PX + coveredPx, FRAME_PADDING_PX));
    const center = map.unproject(map.project(bounds.getCenter(), fittingZoom).subtract(point(coveredPx / 2, 0)), fittingZoom);
    // Without animation Leaflet fires its move events during setView, while the flag is up.
    isFramingRef.current = true;
    map.setView(center, fittingZoom, { animate: false });
    isFramingRef.current = false;
  });
  useEffect(() => frame(), [frameKey]);
  useEffect(() => {
    // Only when a framing was missed, so opening the tab again keeps the user's own zoom.
    const frameIfMissed = () => {
      if (isWaitingForSize.current) frame();
    };
    map.on("resize", frameIfMissed);
    return () => {
      map.off("resize", frameIfMissed);
    };
  }, [map]);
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

/** Pinch zoom in desktop Safari, a non-standard event that TypeScript's DOM types don't include. */
type SafariGestureEvent = UIEvent & { scale: number; clientX: number; clientY: number };

/** Zoom levels per pixel of trackpad pinch, and per pixel of wheel scroll: half a level per mouse-wheel notch. */
const PINCH_ZOOM_RATE = 0.01;
const SCROLL_ZOOM_RATE = 0.005;
/** Firefox can report a mouse wheel in lines rather than pixels. */
const PX_PER_LINE = 16;

/**
 * Scrolling or a trackpad pinch over the map zooms it around the pointer. Leaflet's own wheel zoom steps in
 * jumps after a pause; this follows the wheel smoothly. The page never scrolls, so the map traps nothing.
 */
function ScrollAndPinchToZoom() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    let gestureStartZoom = map.getZoom();

    function zoomAround(pinchPoint: Point, zoom: number) {
      map.setZoomAround(pinchPoint, zoom, { animate: false });
    }

    // Chrome, Firefox and Edge report a trackpad pinch as a wheel event with ctrlKey set.
    function handleWheel(event: WheelEvent) {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const deltaPx = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * PX_PER_LINE : event.deltaY;
      const rate = event.ctrlKey ? PINCH_ZOOM_RATE : SCROLL_ZOOM_RATE;
      zoomAround(map.mouseEventToContainerPoint(event), map.getZoom() - deltaPx * rate);
    }
    function handleGestureStart(event: Event) {
      event.preventDefault();
      gestureStartZoom = map.getZoom();
    }
    function handleGestureChange(event: Event) {
      event.preventDefault();
      const gesture = event as SafariGestureEvent;
      const pinchPoint = map.mouseEventToContainerPoint(gesture as unknown as MouseEvent);
      zoomAround(pinchPoint, gestureStartZoom + Math.log2(gesture.scale));
    }

    container.addEventListener("wheel", handleWheel, { passive: false });
    container.addEventListener("gesturestart", handleGestureStart);
    container.addEventListener("gesturechange", handleGestureChange);
    return () => {
      container.removeEventListener("wheel", handleWheel);
      container.removeEventListener("gesturestart", handleGestureStart);
      container.removeEventListener("gesturechange", handleGestureChange);
    };
  }, [map]);
  return null;
}
