@AGENTS.md

# fit-viewer

A Next.js 16 app that analyses a race recording. The recording comes from a `.fit`/`.gpx` file dropped in the browser or from a Strava activity. The app shows fastest/slowest windows, halves, km/mile splits, watch laps, trail terrain and stops, plus a chart, an OSM map, a comparison against another race or a "ghost" pace plan, and the race-day weather. A separate Plan mode at `/plan` turns a previous effort, or the GPX of a course not run yet, into a race plan. Files are parsed in the browser. The only server code is the Strava proxy and the course listing. There is no database.

Read this file before exploring. It should be enough to find where a change goes without listing the tree.

## Commands

```bash
npm run dev            # http://localhost:3000
npm test               # vitest; only src/**/*.test.ts
npm run lint
npx tsc --noEmit       # no typecheck script; `npm run build` also typechecks
npm run courses:build  # see scripts/courses/README.md
npm run courses:verify
```

`fixtures/` holds personal race files and is gitignored. Fixture-based tests (`src/lib/fixtures.test.ts`, `src/lib/compare/compareFixtures.test.ts`) skip any file that's missing. Other tests build synthetic tracks with `src/lib/analysis/testTracks.ts` and `src/lib/compare/testRoutes.ts`.

## Data flow

```
.fit/.gpx file ─┐                                     ┌─> SegmentTable (tabs of Segment rows)
                ├─> lib/parse/* ─> ParsedRace ─> RaceViewer ─> analyzeRace ─> RaceAnalysis ─┼─> chartSamples ─> RaceChart
Strava activity ┘   (track.ts)     (state hub)    ▲                          └─> RouteMap
                                                  └ course mode: snapToCourse(track, course) first
comparison race / ghost plan ─> lib/compare/buildComparison ─> Comparison (aligned track, delta, samples, sharedRange) ─> table, chart, map
  (partly shared route: the user picks crop / shared stretch / different courses, switchable while comparing)
```

- **`ParsedRace`** (`src/lib/track.ts`): `track: TrackPoint[]` plus `startMs`, `laps`, `gaitSpans`, `hrZoneBoundariesBpm` and the watch's `totalKcal`. Every parser returns this type.
- **`RaceAnalysis`** (`src/lib/analysis/analyzeRace.ts`): the single entry point for all stats. `measuredTrack` is the trimmed track, scaled to the official distance in `official` mode.
- **`Segment`** (`src/lib/analysis/segment.ts`): one table row, a `Span` plus `SegmentStats`. Every tab (Highlights, Beer mile, splits, laps, Terrain, Stops, a dragged selection) is a list of these.
- **`RacePlan`** (`src/lib/plan/racePlan.ts`): the goal time, seconds saved per leg, notes and gels for `/plan`. Its rows are `PlanLeg`s (`planLegs.ts`), which are `Segment`s that cover the whole course and end at each aid station. `PreviousRacePlan` or `NewCoursePlan` owns this state.
- **`RaceViewer`** (`src/components/RaceViewer.tsx`, ~780 lines): owns all page state and wires every feature together. Most UI features touch it.

## Where code lives

| Path | Contents |
|---|---|
| `src/lib/parse/` | `parseTrackFile` dispatches to `parseFitFile` (Garmin SDK) or `parseGpxFile`. `parseStravaActivity` converts Strava streams. `buildTrack` turns timed samples into a `TrackPoint[]`. |
| `src/lib/analysis/` | Pure stats. `analyzeRace` calls `extremeWindow`, `halves`, `unitSplits`, `lapSegments`, `climbs`, `stops`, `gap` (grade-adjusted pace: Minetti's energy cost on the road, `evenEffortCost` on trail races, where energy cost ran the sample races' descents about 30% too fast), `segmentStats`, `selection`, `hrZones` and `gait`. `beerMile` finds a beer mile's beers and laps (detected from three long stops a lap apart) and measures each lap as a quarter mile in official mode. `calories` shares the watch's calorie total across trail splits and Terrain rows by power, falling back to energy cost by grade. |
| `src/lib/compare/` | Lining up two races. `comparison.ts` (`buildComparison`: by GPS position on the same course, stretched to a shared finish across courses; `buildSharedStretchComparison`: both races whole, timed only over the stretch of route they shared), `sameTime.ts` (`sameTimeComparison` reads a comparison by race clock instead: where the other runner was at each moment, and how many metres apart they were), `crop.ts` (`cropToSharedStretch` finds that stretch, for cropping to it or comparing over it), `projectOntoCourse`/`courseDelta` (GPS alignment, `isSameCourse`), `matchStops` (pairs aid-station stops), `ghost.ts` (synthetic pace-plan track), `raceLabels` (year labels). |
| `src/lib/course/` | Course mode. `parseCourseGpx` (parse, then stretch to the official distance), `snapToCourse`, `courseLibrary` (matches a race to a library course), `courseSuggestion` (notice wording). `library.ts` is **generated**. |
| `src/lib/plan/` | Plan mode. `planLegs` cuts a track into climbs, descents, rolling ground and aid stations (5 km stretches on the road). `coursePlan` gives a new course its times: an even effort for the goal, with the aid stations the runner adds and the forecast's heat. `readPlanFile` tells a race from a course. `racePlan` does the plan's arithmetic: arrival times, `evenOutRest` (spreads the time still to find over legs not set by hand), and gel placement; `movePlan` carries the runner's changes over when the course is cut differently. |
| `src/lib/chart/` | `chartSamples` resamples onto a 50 m grid, or for a chart laid out by time onto even clock times (`clockSamples`, and `beerMileChartSamples` every 2 s, since beers cover no distance), and smooths. `scale.ts` computes axis ticks. `zoom.ts` zooms and pans the chart's visible range (`zoomedRange`, `pannedRange`). `chartAxis.ts` is what the chart is laid out along: `distanceAxis`, or by race clock `raceClockAxis` (comparing at the same time) and `beerMileAxis` (which reads times off the beers and laps with `barTimeline.ts`). |
| `src/lib/strava/` | Server-side OAuth (`oauth.ts`), the sealed-cookie session (`session.ts`), the API client (`api.ts`: `stravaGet`, `stravaJson`), activity search and filtering, `fetchRace` (the browser's side: loads one activity as a `LoadedRace`), and `sameRace` (finds the same race in other years). |
| `src/lib/weather/` | `raceWeather` looks up a past race's weather from Open-Meteo and words it. `raceForecast` gets the forecast for a planned one and turns temperature plus dew point into a slowdown (`heatSlowdown`). |
| `src/lib/viewState.ts` | Encodes and decodes the URL hash (`type`, `mode`, `sel`, `zoom`, `course`, `compareCourse`). `zoom` only means "zoomed to `sel`"; a free zoom from `+`/`−` or a pinch isn't saved. |
| `src/lib/loadedRace.ts` | `LoadedRace`: a `ParsedRace` with its name and Strava id, as the viewer and the planner hold it. |
| `src/lib/{format,units,geo,mean}.ts` | Small shared helpers. Search these before writing a new formatter or distance function. |
| `src/components/` | React. `Cockpit` lays out the full-window header/table/map/chart. `RaceChart` (~940 lines) draws the SVG chart panels. `RouteMap` is Leaflet, loaded through `dynamic(..., { ssr: false })`; a race on a different course gets its own `RoutePanel` beside this one. `SegmentTable` renders tabs and columns. Header pieces: `RaceControls`, `CourseNotice` (this race's course, from the `useRaceCourse` hook), `ComparisonPicker` (while comparing, a row per race with its `CourseStatus`), `ComparisonModeSelect` (how to compare a partly shared route), `GhostControls`, `RaceWeather`, `TrailSummary`. The Strava search page uses `StravaSearch*`. `plan/` holds the Plan page: `RacePlanner` (loads the race from a file, Strava or the review), `planSource` (what's being planned, kept outside React so the review can hand its race over), `PreviousRacePlan` and `NewCoursePlan` (each owns its plan's state), `PlanEditor` (the screen both share), `GoalBar`, `GelBar`, `AidStationInput`, `RaceStartInput` (start time and forecast), `PlanCourse` (the course profile coloured by the plan), `PlanLegRow`, `LegSlider` and `RaceSheet` (the race-day page, which only shows in print). |
| `src/app/` | `page.tsx` (the viewer, wrapped in Suspense because it reads search params), `strava/page.tsx` (activity search), `plan/page.tsx` (Plan mode), `api/strava/*` (login, callback, logout, me, activities, activities/[id]), `api/courses` (the library listing, prerendered). |
| `scripts/courses/` | Node scripts that build and verify `public/courses/<id>.gpx` and regenerate `src/lib/course/library.ts`. Their README covers the acceptance checks and how to add a course. |

## Where a change goes

- **New stat column** (e.g. stride length): add the field to `SegmentStats` in `segment.ts`, compute it in `segmentStats.ts`, then add a `ColumnKey` and a column in `SegmentTable.tsx`. A column is hidden automatically when no row has a value.
- **New sensor field from the watch**: add it to `TrackPoint` in `track.ts`, then fill it in `parseFitFile`, `parseGpxFile` and `parseStravaActivity`. For Strava, also add the stream to `STREAM_KEYS` in `src/app/api/strava/activities/[id]/route.ts` and to `StravaStreams` in `strava/types.ts`.
- **New chart panel**: add the field to `ChartSample`/`SENSOR_KEYS` in `chartSamples.ts`, add a `PanelKey` and a `PANEL_LABELS` entry in `RaceChart.tsx` (number keys toggle panels in that order), and update the `1 – 5` row in `ShortcutHelp.tsx`.
- **New table tab or segment kind**: produce the segments in `analyzeRace` (add them to `RaceAnalysis`, and a `SegmentGroup` if needed), then add the tab in the `tabs` `useMemo` in `RaceViewer`.
- **New race type or distance mode**: change `RaceType`/`OFFICIAL_DISTANCE_M`/`DistanceMode` in `analyzeRace.ts`, the `RACE_TYPES`/`DISTANCE_MODES` lists in `viewState.ts`, and `RaceControls.tsx`.
- **View state that survives a reload**: if it should be shareable in the URL, change `viewState.ts`, the `replaceState` effect in `RaceViewer`, and `showRace` (which restores it). If it's a per-browser preference, use `useStoredState(key, fallback, validator)`, which prefixes `localStorage` keys with `race-splits:`.
- **Keyboard shortcut**: add it to the main `useGlobalShortcuts` map in `RaceViewer` (the chart's `+`/`=`/`-` zoom keys have their own call next to `zoomChart`) and to `SHORTCUTS` in `ShortcutHelp.tsx`.
- **New Strava endpoint**: add a route under `src/app/api/strava/` that wraps its work in `stravaJson(async () => ...)` and calls `stravaGet`. Those two handle token refresh, reconnect, the rate limit and `unstable_rethrow`. The client reads errors as `StravaApiError`.
- **New library course**: follow `scripts/courses/README.md`. Never hand-edit `src/lib/course/library.ts`.
- **Anything that sends data off the browser** (a new external API): update the privacy sentence in `README.md`, which lists exactly what leaves the browser.

## Conventions

- **Units in names.** Every numeric name carries its unit: `distanceM`, `elapsedSec`, `startMs`, `paceSecPerKm`, `heartRateBpm`, `powerW`, `cadenceSpm`. Store everything internally in metres and sec/km. `Units` (`km` | `mi`) only affects display, through `lib/units.ts`.
- **Logic in `src/lib`, React in `src/components`.** New calculations go in a pure function in `src/lib` with a colocated `*.test.ts`. Components have no tests.
- **Comments say why**, usually as a one-line JSDoc above the declaration (see `RaceViewer.tsx` and `analyzeRace.ts`).
- **Validate anything a user can edit.** The URL hash, query params, `localStorage`, cookies and Strava JSON are checked and fall back quietly; they never throw (see `decodeViewState`, `parseActivityId`, `openSession`).
- **Parse failures** throw `TrackParseError` with a user-facing message. Callers show `error.message` for that type and a generic message otherwise.
- **Strava allows 100 reads per 15 minutes.** Cache scans and lookups per page, as `StravaCompareDialog` and `RaceWeather` do. Strava brand guidelines forbid restyling the Connect button and the "Powered by Strava" marks.
- **Next 16 config** sets `cacheComponents: true`. A component that reads search params needs a Suspense boundary. Route handlers that read the request must let `unstable_rethrow` through. Check `node_modules/next/dist/docs/` before using any Next API.
- **Next hides a page you navigate away from** instead of unmounting it, so its state survives but its effects are cleaned up and run again on return. Anything that can't restart, like a Leaflet map, needs a new `key` when that happens (see `RoutePanel` in `RouteMap.tsx`).
- **Styling** is Tailwind v4 utility classes with `zinc` greys and `dark:` variants. The only CSS files are `globals.css`, `RouteMap.css` and `chart.css`, plus Font Awesome's stylesheet imported in `layout.tsx`.
- **Icons** are Font Awesome Free: import each one (`faCheck` from `@fortawesome/free-solid-svg-icons`) and render `<FontAwesomeIcon>`. `.font-awesome.md` has the setup.
- **Commits** use a subject that describes the user-visible change in the imperative ("Show the race's weather under the race controls") and a body that explains why. PRs stay small.

## Env

`.env.development` is committed with empty Strava values and a localhost-only `SESSION_SECRET`. Real values go in `.env.development.local`. The code reads `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` and `SESSION_SECRET`.

## Keeping this file current

This file only saves tokens if it's accurate. When a change does any of the following, update this file in the same commit:

- adds, renames, moves or deletes a file or folder named above, or adds a new folder under `src/lib`, `src/components` or `src/app`;
- adds a feature that needs a new "Where a change goes" entry, or changes the files an existing entry lists;
- changes a core type named in "Data flow" (`ParsedRace`, `TrackPoint`, `RaceAnalysis`, `Segment`, `Comparison`) enough that its description here is wrong;
- adds a command, env var, external service or convention.

Edit the relevant line instead of appending a changelog, and keep the file short: name files and say what goes in them, and leave the details in the code. If you find a statement here that's wrong while working, fix it, even when your task is unrelated.
