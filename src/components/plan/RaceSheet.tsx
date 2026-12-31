import { classMerge } from "@/lib/classMerge";
import { formatDuration } from "@/lib/format";
import type { RacePlan, PlannedLeg } from "@/lib/plan/racePlan";
import { formatDistance, type Units } from "@/lib/units";
import type { PlannedGel } from "./PlanLegRow";
import { formatClock, formatLegPace, formatPlace, formatTimeOfDay, legTitle } from "./planText";

type Props = {
  name: string;
  planned: PlannedLeg[];
  raceSec: number;
  notes: RacePlan["notes"];
  gelsByLeg: Record<string, PlannedGel[]>;
  units: Units;
  startLocal: string | null;
};

/**
 * The plan as a page to carry or hand to a crew. It only exists on paper: the browser's print preview shows it,
 * so the screen doesn't need a second view of the same rows. Black on white with no fills, since printers skip them.
 */
export function RaceSheet({ name, planned, raceSec, notes, gelsByLeg, units, startLocal }: Props) {
  const course = planned[planned.length - 1].leg.endDistanceM - planned[0].leg.startDistanceM;
  const gelCount = Object.values(gelsByLeg).flat().length;
  const cell = "border-b border-zinc-400 py-1 pr-3 align-top";
  const numberCell = classMerge(cell, "whitespace-nowrap text-right tabular-nums");

  return (
    <section className="hidden bg-white text-[10pt] leading-snug text-black print:block">
      <h1 className="text-[16pt] font-bold">{name}</h1>
      <p className="mb-3 tabular-nums">
        Finish in {formatDuration(raceSec)}, {formatDistance(course, units, 1)} {units}
        {gelCount > 0 && `, ${gelCount} ${gelCount === 1 ? "gel" : "gels"}`}
      </p>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-black text-left">
            <th className="pr-3 text-right font-semibold">Clock</th>
            {startLocal && <th className="pr-3 text-right font-semibold">Time of day</th>}
            <th className="pr-3 text-right font-semibold">{units}</th>
            <th className="pr-3 font-semibold">Leg</th>
            <th className="pr-3 text-right font-semibold">Takes</th>
            <th className="pr-3 text-right font-semibold">Pace</th>
            <th className="w-2/5 font-semibold">Gels and notes</th>
          </tr>
        </thead>
        <tbody>
          {planned.map((row) => {
            const isAid = row.leg.kind === "aid";
            return (
              <tr key={row.leg.id} className={classMerge("break-inside-avoid", isAid && "font-bold")}>
                <td className={numberCell}>{formatClock(row.arriveSec, raceSec)}</td>
                {startLocal && <td className={numberCell}>{formatTimeOfDay(startLocal, row.arriveSec)}</td>}
                <td className={numberCell}>{formatDistance(row.leg.startDistanceM, units, 1)}</td>
                <td className={cell}>{legTitle(row.leg, units)}</td>
                <td className={numberCell}>{formatDuration(row.plannedSec)}</td>
                <td className={numberCell}>{isAid ? "" : formatLegPace(row, units)}</td>
                <td className={cell}>
                  {notes[row.leg.id] && <p>{notes[row.leg.id]}</p>}
                  {gelsByLeg[row.leg.id]?.map((gel) => (
                    <p key={gel.id} className="font-normal tabular-nums">
                      Gel at {formatClock(gel.clockSec, raceSec)}, {formatPlace(gel.distanceM, units)}
                      {gel.note && `: ${gel.note}`}
                    </p>
                  ))}
                </td>
              </tr>
            );
          })}
          <tr className="font-bold">
            <td className="py-1 pr-3 text-right tabular-nums">{formatClock(raceSec, raceSec)}</td>
            {startLocal && <td className="py-1 pr-3 text-right tabular-nums">{formatTimeOfDay(startLocal, raceSec)}</td>}
            <td className="py-1 pr-3 text-right tabular-nums">{formatDistance(planned[planned.length - 1].leg.endDistanceM, units, 1)}</td>
            <td className="py-1">Finish</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}
