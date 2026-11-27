import type { Terrain, ZoneTimesByTerrain } from "@/lib/analysis/hrZones";
import { formatHoursMinutes } from "@/lib/format";

type Props = {
  times: ZoneTimesByTerrain;
  boundariesBpm: number[];
};

const TERRAIN_LABELS: Record<Terrain, string> = { climbs: "Climbs", descents: "Descents", other: "Other" };

export function HrZoneTable({ times, boundariesBpm }: Props) {
  const zoneCount = boundariesBpm.length + 1;
  const allTerrain = Array.from({ length: zoneCount }, (_, zone) => times.climbs[zone] + times.descents[zone] + times.other[zone]);
  const rows = [
    ...(Object.keys(TERRAIN_LABELS) as Terrain[]).map((terrain) => ({ label: TERRAIN_LABELS[terrain], seconds: times[terrain] })),
    { label: "All", seconds: allTerrain },
  ].filter((row) => sum(row.seconds) > 0);
  // Time below Z1 or above max is usually zero or a few seconds at the start, so those columns only show when used.
  const zones = allTerrain.flatMap((seconds, zone) => (seconds > 0 ? [zone] : []));

  return (
    <div className="overflow-x-auto">
      <table className="text-sm tabular-nums">
        <caption className="pb-1 text-left text-xs uppercase tracking-wide text-zinc-500">Time in heart-rate zones</caption>
        <thead className="text-xs text-zinc-500">
          <tr>
            <th />
            {zones.map((zone) => (
              <th key={zone} title={zoneRange(zone, boundariesBpm)} className="py-1 pl-4 text-right font-medium">
                {zoneLabel(zone, zoneCount)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-zinc-200 dark:border-zinc-800">
              <th scope="row" className="py-1 pr-2 text-left font-medium">
                {row.label}
              </th>
              {zones.map((zone) => (
                <td key={zone} className="whitespace-nowrap py-1 pl-4 text-right">
                  {Math.round((row.seconds[zone] / sum(row.seconds)) * 100)}%{" "}
                  <span className="text-zinc-500">{formatHoursMinutes(row.seconds[zone])}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function zoneLabel(zone: number, zoneCount: number): string {
  if (zone === 0) return "<Z1";
  if (zone === zoneCount - 1) return "Max+";
  return `Z${zone}`;
}

function zoneRange(zone: number, boundariesBpm: number[]): string {
  if (zone === 0) return `Under ${boundariesBpm[0]} bpm`;
  if (zone === boundariesBpm.length) return `${boundariesBpm[zone - 1]} bpm and up`;
  return `${boundariesBpm[zone - 1]}–${boundariesBpm[zone] - 1} bpm`;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
