// Rebuilds public/courses/<id>.gpx from each pinned OSM source, verifies it, and regenerates
// src/lib/courses/library.ts. Usage: npm run courses:build -- [course ids...]
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assembleRelation } from "./assembleRelation.mts";
import { COURSE_SPECS, OSM_ATTRIBUTION, type CourseSpec, type OsmRelationSource } from "./courses.mts";
import { writeGpx } from "./gpx.mts";
import { fetchRelationAt } from "./overpass.mts";
import { COURSES_DIR, printReport, verifyAll, verifyCourseFile, writeLibrary } from "./verify.mts";

const ODBL_URL = "https://opendatacommons.org/licenses/odbl/1-0/";

async function buildCourse(spec: CourseSpec, source: OsmRelationSource): Promise<void> {
  const { relation, waysById } = await fetchRelationAt(source.relationId, source.timestamp);
  // A mismatch means the pin and its timestamp disagree, so the geometry isn't the reviewed version.
  if (relation.version !== source.version) {
    throw new Error(`${spec.id}: relation ${source.relationId} is v${relation.version} at ${source.timestamp}, pinned v${source.version}`);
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
      `  reran ${stretch.lengthM.toFixed(0)} m of listed ways from ${stretch.from.lat.toFixed(5)},${stretch.from.lon.toFixed(5)} ` +
        `to ${stretch.to.lat.toFixed(5)},${stretch.to.lon.toFixed(5)}`,
    );
  }

  const filePath = join(COURSES_DIR, `${spec.id}.gpx`);
  await writeFile(
    filePath,
    writeGpx({
      name: spec.name,
      description:
        `${spec.name} ${spec.courseYear} course. Source: OpenStreetMap relation ${source.relationId} ` +
        `version ${source.version} (${source.timestamp}). ${OSM_ATTRIBUTION}.`,
      copyrightAuthor: "OpenStreetMap contributors",
      licenseUrl: ODBL_URL,
      sourceUrl: `https://www.openstreetmap.org/relation/${source.relationId}`,
      path: assembled.path,
    }),
  );

  const verified = await verifyCourseFile(filePath);
  printReport(verified);
  if (!verified.report?.passed) {
    await rm(filePath);
    console.log(`${spec.id}: removed ${filePath} because it failed verification`);
  }
}

const onlyIds = process.argv.slice(2);
await mkdir(COURSES_DIR, { recursive: true });
for (const spec of COURSE_SPECS) {
  if (!spec.source || (onlyIds.length > 0 && !onlyIds.includes(spec.id))) continue;
  await buildCourse(spec, spec.source).catch((error: Error) => console.error(`${spec.id}: FAIL - ${error.message}`));
}
console.log("\nRe-verifying every course file for the library:");
await writeLibrary(await verifyAll());
