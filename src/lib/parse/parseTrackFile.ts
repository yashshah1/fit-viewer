import type { TrackPoint } from "@/lib/track";
import { TrackParseError } from "./buildTrack";
import { parseFitFile } from "./parseFitFile";
import { parseGpxFile } from "./parseGpxFile";

export { TrackParseError };

export function parseTrackFile(fileName: string, fileBytes: ArrayBuffer): TrackPoint[] {
  const extension = fileName.toLowerCase().split(".").pop();
  if (extension === "fit") return parseFitFile(fileBytes);
  if (extension === "gpx") return parseGpxFile(new TextDecoder().decode(fileBytes));
  throw new TrackParseError("Choose a .fit or .gpx file.");
}
