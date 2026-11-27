import type { DistanceMode, RaceType } from "@/lib/analysis/analyzeRace";
import type { DistanceRange } from "@/lib/analysis/selection";

/** What the URL hash remembers about the open race, so a reload can restore the same view. */
export type ViewState = {
  raceType?: RaceType;
  distanceMode?: DistanceMode;
  selection?: DistanceRange;
  isZoomed?: boolean;
};

const RACE_TYPES: RaceType[] = ["5k", "10k", "half", "full", "trail"];
const DISTANCE_MODES: DistanceMode[] = ["watch", "official"];

export function encodeViewState({ raceType, distanceMode, selection, isZoomed }: ViewState): string {
  const params = new URLSearchParams();
  if (raceType) params.set("type", raceType);
  if (distanceMode) params.set("mode", distanceMode);
  if (selection) params.set("sel", `${Math.round(selection.startDistanceM)}-${Math.round(selection.endDistanceM)}`);
  if (selection && isZoomed) params.set("zoom", "1");
  return params.toString();
}

/** Ignores anything malformed rather than failing, since the hash can be edited by hand. */
export function decodeViewState(hash: string): ViewState {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const raceType = RACE_TYPES.find((type) => type === params.get("type"));
  const distanceMode = DISTANCE_MODES.find((mode) => mode === params.get("mode"));
  const [startDistanceM, endDistanceM] = (params.get("sel") ?? "").split("-").map(Number);
  const hasSelection = Number.isFinite(startDistanceM) && Number.isFinite(endDistanceM) && endDistanceM > startDistanceM;
  return {
    raceType,
    distanceMode,
    selection: hasSelection ? { startDistanceM, endDistanceM } : undefined,
    isZoomed: hasSelection && params.get("zoom") === "1",
  };
}
