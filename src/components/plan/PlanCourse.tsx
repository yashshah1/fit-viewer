"use client";

import "@/components/chart.css";
import { faBottleWater } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useMemo, useState, type PointerEvent } from "react";
import { GRID_STEP_M, smoothedAltitudeGrid } from "@/lib/analysis/altitudeGrid";
import { niceTicks } from "@/lib/chart/scale";
import { classMerge } from "@/lib/classMerge";
import type { PlanLeg } from "@/lib/plan/planLegs";
import { clockAtDistance, legAtDistance, type Gel, type PlannedLeg } from "@/lib/plan/racePlan";
import type { TrackPoint } from "@/lib/track";
import { METRES_PER_UNIT, type Units } from "@/lib/units";
import { formatClock, formatPlace } from "./planText";

type Props = {
  track: TrackPoint[];
  planned: PlannedLeg[];
  gels: Gel[];
  raceSec: number;
  units: Units;
  highlightedLegId: string | null;
  onHoverLeg: (legId: string | null) => void;
  /** Null while there are no times to place a gel by. */
  onAddGel: ((distanceM: number) => void) | null;
};

const VIEW_WIDTH = 1000;
const VIEW_HEIGHT = 100;
/** Leaves room above the highest point for the aid station markers. */
const TOP_GAP = 22;
/** Keeps the lowest point of the course visible as ground instead of a gap. */
const GROUND = 8;
const MAX_PROFILE_POINTS = 600;
/** A leg this much faster or slower gets the full colour; most plans change by a few percent. */
const FULL_COLOR_SHARE = 0.15;

/** The course coloured by the plan: blue where it's faster than last time, orange where it's slower. */
export function PlanCourse({ track, planned, gels, raceSec, units, highlightedLegId, onHoverLeg, onAddGel }: Props) {
  const [hoveredM, setHoveredM] = useState<number | null>(null);
  const startM = track[0].distanceM;
  const lengthM = track[track.length - 1].distanceM - startM;
  const shareAt = (distanceM: number) => (distanceM - startM) / lengthM;
  const legPaths = useMemo(() => profilePaths(track, planned.map(({ leg }) => leg)), [track, planned]);
  const unitM = METRES_PER_UNIT[units];
  const ticks = niceTicks(startM / unitM, (startM + lengthM) / unitM, 8).filter((tick) => shareAt(tick * unitM) < 0.94);

  function distanceUnder(event: PointerEvent | React.MouseEvent) {
    const box = event.currentTarget.getBoundingClientRect();
    return startM + Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * lengthM;
  }

  function hover(distanceM: number | null) {
    setHoveredM(distanceM);
    onHoverLeg(distanceM == null ? null : legAtDistance(planned, distanceM).leg.id);
  }

  return (
    <div>
      <div
        className={classMerge("relative h-20 sm:h-32", onAddGel && "cursor-copy")}
        onPointerMove={(event) => hover(distanceUnder(event))}
        onPointerLeave={() => hover(null)}
        onClick={(event) => onAddGel?.(distanceUnder(event))}
      >
        <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full">
          {planned.map((row) => (
            <path
              key={row.leg.id}
              d={legPaths[row.leg.id]}
              fill={legColor(row)}
              stroke={row.leg.id === highlightedLegId ? "var(--foreground)" : "var(--background)"}
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {planned
          .filter(({ leg }) => leg.kind === "aid")
          .map(({ leg }) => (
            <span
              key={leg.id}
              title={`Aid station at ${formatPlace(leg.startDistanceM, units)}`}
              className={classMerge("absolute inset-y-0 -translate-x-1/2 text-xs", leg.id !== highlightedLegId && "text-muted")}
              style={{ left: `${shareAt(leg.startDistanceM) * 100}%` }}
            >
              <FontAwesomeIcon icon={faBottleWater} />
              <span className="absolute bottom-0 left-1/2 top-4 border-l border-dashed border-current" />
            </span>
          ))}
        {gels.map((gel) => (
          <span
            key={gel.id}
            className="absolute bottom-0.5 h-3.5 w-1.5 -translate-x-1/2 rounded-full bg-(--chart-beer) ring-1 ring-(--background)"
            style={{ left: `${shareAt(gel.distanceM) * 100}%` }}
          />
        ))}
        {hoveredM != null && onAddGel && (
          <>
            <span className="absolute inset-y-0 w-px bg-(--foreground)" style={{ left: `${shareAt(hoveredM) * 100}%` }} />
            <span
              className={classMerge(
                "pointer-events-none absolute top-0 whitespace-nowrap rounded-md bg-zinc-900 px-2 py-1 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900",
                shareAt(hoveredM) > 0.5 ? "-translate-x-full -ml-2" : "ml-2",
              )}
              style={{ left: `${shareAt(hoveredM) * 100}%` }}
            >
              Add a gel at {formatPlace(hoveredM, units)}, {formatClock(clockAtDistance(planned, hoveredM), raceSec)} in
            </span>
          </>
        )}
      </div>
      <div aria-hidden className="relative h-5 text-xs tabular-nums text-muted">
        {ticks.map((tick) => (
          <span key={tick} className="absolute top-0.5 -translate-x-1/2 first:translate-x-0" style={{ left: `${shareAt(tick * unitM) * 100}%` }}>
            {tick}
          </span>
        ))}
        <span className="absolute right-0 top-0.5">{units}</span>
      </div>
    </div>
  );
}

function legColor({ leg, savedSec }: PlannedLeg): string {
  if (savedSec === 0 || leg.kind === "aid") return "var(--chart-elevation)";
  const strength = Math.min(1, Math.abs(savedSec) / leg.durationSec / FULL_COLOR_SHARE);
  // Even a small change has to stand apart from an untouched leg.
  const mixPercent = 25 + 75 * strength;
  return `color-mix(in oklab, var(${savedSec > 0 ? "--chart-series" : "--chart-series-2"}) ${mixPercent}%, var(--chart-elevation))`;
}

/** Each leg's slice of the course profile; a recording without altitude is drawn as level ground. */
function profilePaths(track: TrackPoint[], legs: PlanLeg[]): Record<string, string> {
  const startM = track[0].distanceM;
  const lengthM = track[track.length - 1].distanceM - startM;
  const grid = smoothedAltitudeGrid(track) ?? { startM, altitudesM: [0, 0] };
  const lowM = grid.altitudesM.reduce((low, altitudeM) => Math.min(low, altitudeM), Infinity);
  const highM = grid.altitudesM.reduce((high, altitudeM) => Math.max(high, altitudeM), -Infinity);
  const x = (distanceM: number) => (((distanceM - startM) / lengthM) * VIEW_WIDTH).toFixed(1);
  const y = (distanceM: number) => {
    const step = Math.min(grid.altitudesM.length - 1, Math.max(0, Math.round((distanceM - grid.startM) / GRID_STEP_M)));
    const heightShare = (grid.altitudesM[step] - lowM) / Math.max(1, highM - lowM);
    return (VIEW_HEIGHT - GROUND - heightShare * (VIEW_HEIGHT - GROUND - TOP_GAP)).toFixed(1);
  };
  const stepM = lengthM / MAX_PROFILE_POINTS;

  return Object.fromEntries(
    legs.map((leg) => {
      const count = Math.max(1, Math.ceil((leg.endDistanceM - leg.startDistanceM) / stepM));
      const distancesM = Array.from(
        { length: count + 1 },
        (_, index) => leg.startDistanceM + ((leg.endDistanceM - leg.startDistanceM) * index) / count,
      );
      const outline = distancesM.map((distanceM) => `L${x(distanceM)},${y(distanceM)}`).join("");
      return [leg.id, `M${x(leg.startDistanceM)},${VIEW_HEIGHT}${outline}L${x(leg.endDistanceM)},${VIEW_HEIGHT}Z`];
    }),
  );
}
