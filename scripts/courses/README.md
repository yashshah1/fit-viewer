# Course library scripts

These scripts build the ideal course lines in `public/courses/<id>.gpx` that runners' recordings get snapped onto, and generate `src/lib/course/library.ts` from the ones that pass. They run on Node 24's built-in TypeScript support and add no dependencies.

```sh
npm run courses:build             # rebuild every course with a pinned source, verify, write library.ts
npm run courses:build -- london   # rebuild one course (library.ts still lists every passing file)
npm run courses:verify            # check every GPX in public/courses without rebuilding
npm run courses:verify -- --write-library   # check, then regenerate library.ts
```

Overpass and OSM responses are cached in `$TMPDIR/fit-viewer-courses/`. Delete that folder to fetch fresh data.

## Acceptance checks

`verify` runs these on any GPX, including files someone supplies by hand. A course ships only if it passes all of them. `build` deletes a GPX it just built if the GPX fails.

1. **OSM geometry.** The GPX metadata credits OpenStreetMap, and track points carry no timestamps (a recording would have them).
2. **Continuous.** Every segment lies within 3 m of a single OSM `highway` way, except joins of 5 m or less. A long segment passes only when one straight way runs beneath it, so the line can't cut corners.
3. **Length** from 0.11% under to 1.55% over the official distance (42.15–42.85 km for a marathon). A course may set `maxLengthM` higher in `courses.mts`, but only after checking that the extra length is spread evenly along the course (Chicago's was checked against the City's mile markers). The app stretches the whole line to 42.195 km, so extra length bunched in one place would shift every split boundary near it.
4. **Start and finish** within 150 m of the landmarks in `courses.mts`.
5. **On road.** Samples every 10 m all lie within 15 m of an OSM `highway=*` centreline. The report gives the max and 99th-percentile offset.
6. **No reversals.** The line never retraces itself for more than 50 m, except within 150 m of a turnaround listed in `courses.mts`.

## Adding a course

Add an entry to `COURSE_SPECS` in `courses.mts` with the id, name, city, course year, and start and finish landmarks. Take landmark coordinates from something independent of the line, such as a mapped start-line node. List any real turnarounds.

- **From an OSM route relation:** add a `source` with the relation id, the version you reviewed, and that version's timestamp (from `https://www.openstreetmap.org/api/0.6/relation/<id>/history.json`). Overpass returns the relation as it stood at that time, so later edits can't change the build. If the relation lists a way in error, add its member index to `ignoredMemberIndexes` and say why. If it lists a stretch once that the course runs twice, set `maxRepeatM` to allow the chain to rerun it. The build prints every rerun stretch so you can check it.
- **From a coarse official route line:** add an `osm-matched-guide` source. `matchGuideLine.mts` map-matches the line onto OSM roads, using it only to choose roads. The output geometry is OSM road vertices. Pin the dataset's `rowsUpdatedAt` so that a new year's route fails the build until someone reviews it.
- **From a finished GPX file** (for example Berlin, New York or Sydney supplied by the user): leave `source` out, save the file as `public/courses/<id>.gpx`, and run `npm run courses:verify -- --write-library`.
- **From a route planner** (RideWithGPS and similar): leave `source` out and set `routePlannerUrl` to the route's link, which the GPX's `<metadata><link>` must match. Check 2 doesn't apply to these hand-drawn lines; check 5 still holds every sample within 15 m of a road, and the length may come in up to 0.5% under the official distance because straight segments shave corners. Set `officialDistanceM` for anything other than a marathon. The Victoria half and marathon (2022 courses, RideWithGPS routes 39900609 and 40898812) were added this way; the routes belong to whoever drew them on RideWithGPS.

## Chicago's licence

Chicago's route comes from City of Chicago data portal dataset dk34-a4qh, matched onto OSM roads, so its geometry is OSM's. The portal's terms grant no licence and let the City stop any distribution. Anyone who publishes an app that uses this data must show the disclaimer quoted in those terms.

## Courses not shipped (November 2026)

- **London** (relation 13319641 v254): the relation is continuous only after two repairs. Members 704-707 repeat 492-495 in the same direction, and the mile-22 pass along The Highway (about 890 m) isn't listed. After both repairs the line measures 42.96 km, which fails check 3. Every other check passes. Road centrelines on a course with many turns run longer than the measured racing line, which probably explains most of the excess.
- **Tokyo:** the only open source is a runner's recording. Map-matching it onto OSM roads gave 42.93 km, which fails check 3. The watch ran past the finish line, so the recording doesn't show where the finish is, and GPS drift in Marunouchi leaves the road used for the final approach uncertain.
- **Berlin, New York, Sydney:** no open source exists.
