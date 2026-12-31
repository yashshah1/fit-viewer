import { faFlagCheckered } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { Standing } from "@/lib/compare/standings";
import { formatDuration } from "@/lib/format";
import type { RaceMark } from "./RaceMarker";

/** Who was ahead at one moment of the race clock, the leader first. Finishers show a flag. */
export function Standings({ standings, raceById }: { standings: Standing[]; raceById: Map<string, RaceMark> }) {
  return (
    <ol aria-label="Standings" className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-2 gap-y-0.5 text-xs tabular-nums">
      {standings.map(({ id, behindSec, finishedSec }, index) => (
        <li key={id} className="contents">
          <span className="text-right text-muted">{index + 1}</span>
          <RaceName race={raceById.get(id)!} />
          <span className="flex items-baseline justify-end gap-1.5 text-right">
            {finishedSec != null && <FontAwesomeIcon icon={faFlagCheckered} title="Finished" className="self-center text-muted" />}
            {gapText(index, behindSec, finishedSec)}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Like `RaceMarker`, but short, since the list lies over the map. */
function RaceName({ race }: { race: RaceMark }) {
  return (
    <span title={race.label} className="flex min-w-0 items-baseline gap-2 font-medium">
      <span className="inline-block h-0.5 w-4 shrink-0 self-center" style={{ background: `var(${race.colorVar})` }} />
      <span className="max-w-24 truncate">{race.label}</span>
    </span>
  );
}

function gapText(index: number, behindSec: number | null, finishedSec: number | null): string {
  if (index === 0) return finishedSec == null ? "leads" : formatDuration(finishedSec);
  return behindSec == null ? "–" : `+${formatDuration(behindSec)}`;
}
