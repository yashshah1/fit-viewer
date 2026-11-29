// Rebuilds public/courses/<id>.gpx from each pinned source, verifies it, and regenerates
// src/lib/course/library.ts. Usage: npm run courses:build -- [course ids...]
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assembleRelation } from "./assembleRelation.mts";
import {
  COURSE_SPECS,
  OSM_ATTRIBUTION,
  type CourseSpec,
  type OsmMatchedGuideSource,
  type OsmRelationSource,
} from "./courses.mts";
import { boundingBox, type Position } from "./geometry.mts";
import { writeGpx } from "./gpx.mts";
import { matchGuideLine } from "./matchGuideLine.mts";
import { CACHE_DIR, fetchCached, fetchHighwayWays, fetchRelationAt } from "./overpass.mts";
import { COURSES_DIR, printReport, verifyAll, verifyCourseFile, writeLibrary } from "./verify.mts";

const ODBL_URL = "https://opendatacommons.org/licenses/odbl/1-0/";
/** Failed builds are kept here for inspection, outside the repo so they can't ship by accident. */
const REJECTED_DIR = join(CACHE_DIR, "rejected");
/** Roughly 300 m, so the roads a coarse guide line cuts across are still in the fetched area. */
const GUIDE_BBOX_MARGIN_DEGREES = 0.003;

type BuiltCourse = { path: Position[]; sourceNote: string; sourceUrl: string };

async function buildFromRelation(spec: CourseSpec, source: OsmRelationSource): Promise<BuiltCourse> {
  const { relation, waysById } = await fetchRelationAt(source.relationId, source.timestamp);
  // A mismatch means the pin and its timestamp disagree, so the geometry isn't the reviewed version.
  if (relation.version !== source.version) {
    throw new Error(`relation ${source.relationId} is v${relation.version} at ${source.timestamp}, pinned v${source.version}`);
  }
  const assembled = assembleRelation(relation, waysById, {
    startNear: spec.start,
    ignoredMemberIndexes: source.ignoredMemberIndexes,
    maxRepeatM: source.maxRepeatM,
  });
  console.log(
    `${spec.id}: chained ${assembled.traversedWayCount} way traversals from relation ${source.relationId} ` +
      `v${source.version}, widest join ${assembled.maxJoinGapM.toFixed(1)} m`,
  );
  for (const stretch of assembled.repeatedStretches) {
    console.log(
      `  reran ${stretch.lengthM.toFixed(0)} m of listed ways from ${formatPosition(stretch.from)} to ${formatPosition(stretch.to)}`,
    );
  }
  return {
    path: assembled.path,
    sourceNote: `OpenStreetMap relation ${source.relationId} version ${source.version} (${source.timestamp})`,
    sourceUrl: `https://www.openstreetmap.org/relation/${source.relationId}`,
  };
}

async function buildFromGuide(spec: CourseSpec, source: OsmMatchedGuideSource): Promise<BuiltCourse> {
  const metadata = JSON.parse(await fetchFresh(source.guideMetadataUrl)) as { rowsUpdatedAt: number };
  if (metadata.rowsUpdatedAt !== source.rowsUpdatedAt) {
    throw new Error(
      `guide dataset was updated (rowsUpdatedAt ${metadata.rowsUpdatedAt}, pinned ${source.rowsUpdatedAt}); review it and update the pin`,
    );
  }
  const guide = guideLine(JSON.parse(await fetchCached(source.guideGeoJsonUrl)));
  const roads = await fetchHighwayWays(boundingBox(guide, GUIDE_BBOX_MARGIN_DEGREES));
  const matched = matchGuideLine(guide, roads);
  console.log(
    `${spec.id}: matched ${matched.matchedSamples} guide samples onto OSM roads (${matched.skippedSamples} had no road nearby)`,
  );
  return {
    path: matched.path,
    sourceNote: `OpenStreetMap road geometry, following the route of ${source.guideCredit}`,
    sourceUrl: source.guideGeoJsonUrl,
  };
}

/** The pin check must see the live metadata; a cached copy would hide a new year's route. */
async function fetchFresh(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.text();
}

function guideLine(geoJson: { features: { geometry: { type: string; coordinates: unknown } }[] }): Position[] {
  const geometries = geoJson.features.map((feature) => feature.geometry);
  if (geometries.length !== 1 || geometries[0].type !== "LineString") {
    throw new Error(`expected one LineString in the guide, found ${geometries.map((geometry) => geometry.type).join(", ")}`);
  }
  return (geometries[0].coordinates as [number, number][]).map(([lon, lat]) => ({ lat, lon }));
}

async function buildCourse(spec: CourseSpec, source: OsmRelationSource | OsmMatchedGuideSource): Promise<void> {
  const built = source.kind === "osm-relation" ? await buildFromRelation(spec, source) : await buildFromGuide(spec, source);
  const filePath = join(COURSES_DIR, `${spec.id}.gpx`);
  await writeFile(
    filePath,
    writeGpx({
      name: spec.name,
      description: `${spec.name} ${spec.courseYear} course. Source: ${built.sourceNote}. ${OSM_ATTRIBUTION}.`,
      copyrightAuthor: "OpenStreetMap contributors",
      licenseUrl: ODBL_URL,
      sourceUrl: built.sourceUrl,
      path: built.path,
    }),
  );

  const verified = await verifyCourseFile(filePath);
  printReport(verified);
  if (!verified.report?.passed) {
    await mkdir(REJECTED_DIR, { recursive: true });
    const rejectedPath = join(REJECTED_DIR, `${spec.id}.gpx`);
    await rename(filePath, rejectedPath);
    console.log(`${spec.id}: failed verification, moved to ${rejectedPath}`);
  }
}

function formatPosition({ lat, lon }: Position): string {
  return `${lat.toFixed(5)},${lon.toFixed(5)}`;
}

const onlyIds = process.argv.slice(2);
await mkdir(COURSES_DIR, { recursive: true });
for (const spec of COURSE_SPECS) {
  if (!spec.source || (onlyIds.length > 0 && !onlyIds.includes(spec.id))) continue;
  await buildCourse(spec, spec.source).catch((error: Error) => console.error(`${spec.id}: FAIL - ${error.message}`));
}
console.log("\nRe-verifying every course file for the library:");
await writeLibrary(await verifyAll());
