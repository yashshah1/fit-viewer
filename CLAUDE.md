@AGENTS.md

# fit-viewer

A Next.js 16 app for runners. It has three modes:

- **Review** (`/`): open a race from a `.fit`/`.gpx` file or Strava and see its splits, climbs, stops and weather in a table, chart and map. The race can be compared with up to five others at once, one of which can be a "ghost" that runs the same course at a planned pace.
- **Compare** (`/compare`): any set of races, on any courses, as whole-race numbers grouped by distance.
- **Plan** (`/plan`): turn a past race, or the GPX of a course not run yet, into a leg-by-leg plan for a goal time, printed as a race-day sheet.

Files are parsed and analysed in the browser. The server only proxies Strava, keeping its tokens in an encrypted cookie, and lists the course library. There is no database.

## Commands

```bash
npm run dev            # http://localhost:3000
npm test               # vitest, src/**/*.test.ts only
npm run lint
npx tsc --noEmit       # there is no typecheck script
npm run courses:verify # course library; see scripts/courses/README.md
```

## How it works

```
file or Strava activity ─> ParsedRace ─> analyzeRace ─> RaceAnalysis ─┬─> table, chart, map
                       second race or ghost ─> buildComparison ─> Comparison ─┘
```

- **`ParsedRace`** (`src/lib/track.ts`) is what every parser returns: a `TrackPoint[]` plus whatever the watch recorded about laps, gait, heart-rate zones and calories.
- **`RaceAnalysis`** (`src/lib/analysis/analyzeRace.ts`) holds the race's stats. Use its `measuredTrack` from there on, not the parsed track: standing around before the start and after the finish is trimmed, and distances follow the distance mode.
- **`Segment`** (`src/lib/analysis/segment.ts`) is a stretch of the race with its stats. Every table row is one, whatever its tab, and so is every leg of a plan (`PlanLeg`).
- **Race type** is guessed by `detectRaceType`, and the user can change it. It decides what gets computed. Road races get fastest and slowest windows and halves. Trail races get climbs, descents and stops instead. A track 5000 gets laps, from a 400 m oval fitted to the GPS. A beer mile is split into beers and laps, and charted by time because a beer covers no distance.
- **Distance mode** is `watch` (as recorded), `official` (stretched to the race's official distance, or counted in laps on a track; trail races have none) or `course` (snapped onto a course line from the library or a GPX). One place has a different `distanceM` in each mode, so changing mode clears the selection.
- **`Comparison`** (`src/lib/compare/comparison.ts`) lines up another race with the open one, called the reference. `aligned` is the other race on the reference's distance axis; `track` is the same race on its own axis. Races on the same course are matched by GPS position, others by distance. When the other race ran the course backwards or shares only part of the route, the user is asked how to compare them.
- **`Entrant`** (`src/lib/compare/entrant.ts`) is what the open race is compared with: a race, plus how the user chose to compare it, or a ghost. `compareEntrant` turns one into a `Comparison`. `useEntrants` holds them and returns `openRace`, which is cropped while it's compared over the stretch a shorter race shares, so use that rather than the race as loaded. Only one race at a time can crop it. Views with room for one entrant, such as the pace overlay, show the **focused** one.
- **Same place or same time:** races are compared where they passed the same spot, or (`sameTime.ts`) where each was at one moment of the race clock. By clock the chart runs until the last finisher, so its samples go on past the open race's finish with no readings; `ChartAxis.finish` marks where. The replay (`useReplay`) moves the chart's cursor along that clock, and the map dots and standings follow it.
- **`RaceSummary`** (`src/lib/compare/raceSummary.ts`) is one race as a row on the Compare page. `RACE_METRICS` in `raceMetrics.ts` lists the numbers it's compared by, for the table and the trend alike. Up to 20 races are held outside React in `comparedRaces.ts`.
- **`RacePlan`** (`src/lib/plan/racePlan.ts`) is only the runner's changes: goal, seconds saved per leg, notes and gels. The legs under it come from the past race's times, or from an even effort on a new course.

`RaceViewer` owns Review's state, with what it's compared with in `useEntrants`. Pages hand races to each other through small stores outside React (`planSource.ts`, `comparedRaces.ts`, `reviewSet.ts`), since a dropped file can't be fetched again. `PreviousRacePlan` and `NewCoursePlan` each own a plan's.

**After a reload:** Strava races are fetched again from the `strava` and `compare` query params (`compare` lists several), the view and how each race is compared come back from the URL hash (`viewState.ts`), and preferences from `localStorage` (`useStoredState`). Dropped files, uploaded courses, ghosts and edits to a plan are lost.

## Where code lives

| Path | What it's for |
|---|---|
| `src/lib/parse/` | Files and Strava data into a `ParsedRace` |
| `src/lib/analysis/` | All stats about one race |
| `src/lib/compare/` | Lining up two races: same course, reversed, or partly shared; also the ghost |
| `src/lib/course/` | Course lines: parsing, matching a race to the library, snapping a race onto one |
| `src/lib/plan/` | Cutting a course into legs, timing them, and the plan's arithmetic |
| `src/lib/chart/` | Resampling a race for the chart, and its axes and zoom |
| `src/lib/strava/` | OAuth, the session cookie and the API client (server); loading and searching activities (browser). `types.ts` documents every endpoint |
| `src/lib/weather/` | Past weather and forecasts from Open-Meteo, and how much heat slows a runner |
| `src/components/` | Review's UI. `Cockpit` is the page layout |
| `src/components/compare/` | Compare's UI |
| `src/components/plan/` | Plan's UI. `PlanEditor` is the screen both kinds of plan share |
| `scripts/courses/` | Builds and checks the course library in `public/courses` |

## Changes that touch several files

- **Table column:** `SegmentStats` in `segment.ts`, `segmentStats.ts`, then a `ColumnKey`, a column and a place in `DEFAULT_COLUMN_ORDER` in `SegmentTable.tsx`. The Terrain tab has its own order, `TERRAIN_COLUMNS` in `RaceViewer`. Columns with no values hide themselves.
- **Gap columns** (`GapColumns.tsx`) replace the two times and the bar between them from two entrants up, so a change to how the table compares races has two layouts to cover.
- **Table tab:** a new list on `RaceAnalysis`, filled in every branch of `analyzeRace`, then the `tabs` memo in `RaceViewer`. Set `isSequential` when rows run from start to finish; it turns on the Lead column and lets the bar chart use them.
- **Sensor field:** `TrackPoint`, then each parser. For Strava, also `STREAM_KEYS` in `api/strava/activities/[id]/route.ts` and `StravaStreams` in `strava/types.ts`.
- **Chart panel:** `ChartSample` and `SENSOR_KEYS` in `chartSamples.ts`; `PanelKey`, `PANEL_LABELS` and `panelsFor` in `RaceChart.tsx`. Number keys follow the order of `PANEL_LABELS`, so update `ShortcutHelp.tsx` too.
- **Race type:** `RaceType`, `OFFICIAL_DISTANCE_M` and `detectRaceType` in `analyzeRace.ts`; `RACE_TYPES` in `viewState.ts`; the label in `RaceControls.tsx`; `defaultDistanceMode` and `isFlatRace` in `RaceViewer`; `watchDistanceError` in `courseSuggestion.ts`.
- **Saved view state:** if a link should carry it, `viewState.ts`, the `replaceState` effect in `RaceViewer`, and `showRace`, which restores it. If it's a personal preference, `useStoredState`.
- **Keyboard shortcut:** `useGlobalShortcuts` in `RaceViewer` and the list in `ShortcutHelp.tsx`.
- **Strava endpoint:** wrap the route in `stravaJson` and call `stravaGet`, which handle token refresh, reconnecting and rate limits.
- **Library course:** follow `scripts/courses/README.md`. `src/lib/course/library.ts` is generated.
- **New external request:** update the privacy paragraph in `README.md`.

## Conventions

- **Units go in names:** `distanceM`, `elapsedSec`, `paceSecPerKm`, `heartRateBpm`. Everything is stored in metres and seconds per km; `Units` (`km` or `mi`) only affects display.
- **Calculations go in `src/lib`** as pure functions with a test beside them. Components have no tests. Look in `format.ts`, `units.ts`, `geo.ts` and `analysis/interpolate.ts` before writing a helper.
- **Tests build synthetic tracks** with `testTracks.ts` and `testRoutes.ts`. Tests on real races read `fixtures/`, which is personal and gitignored, and skip files that aren't there.
- **Anything a user can edit is validated and falls back quietly:** the URL, `localStorage`, cookies and Strava's JSON never throw. A file that can't be read throws `TrackParseError`, whose message is shown to the user.
- **Comments say why**, usually as a short JSDoc above the declaration.
- **Styling** is Tailwind v4 with `zinc` greys and `dark:` variants. Dialogs, popovers and tooltips use the `floating` colours from `globals.css`, and secondary text uses `text-muted`, because plain greys picked per component vanished in dark mode. Combine classes with `classMerge`, not a template string, and put the ones that should win last. Icons are Font Awesome Free, imported one at a time (`.font-awesome.md`).
- **Commit subjects** describe the user-visible change in the imperative; the body says why.

## Traps

- **Grade-adjusted pace uses two cost curves on purpose.** Road races use energy cost. Trail races and course plans use `evenEffortCost`, because energy cost makes steep descents look much faster than anyone runs them.
- **Next hides a page you leave instead of unmounting it.** Its state survives, but effects are cleaned up and run again on return. A Leaflet map can't restart, so it needs a new `key` (see `RoutePanel`).
- **`cacheComponents` is on.** A component that reads search params needs a Suspense boundary, and a route handler that reads the request must let `unstable_rethrow` through.
- **Time things in a production build.** Switching the focused race takes most of a second on ultras in `npm run dev` and about 15 ms in production, because React's development build compares every changed prop and a race is 50,000 points.
- **Leaflet reads `window` on import**, so `RouteMap` is loaded with `ssr: false`.
- **Open-Meteo refuses more than about five requests at once.** Go through `loadConditions`, which queues them.
- **Strava allows 100 reads per 15 minutes.** Cache lookups for the life of the page, as `StravaCompareDialog` does. Its brand rules forbid restyling the Connect button and "Powered by Strava" marks.

## Environment

Only Strava needs env vars: `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` and `SESSION_SECRET` (from `openssl rand -base64 32`). `.env.development` is committed with empty values; real ones go in `.env.development.local`.

## Keeping this file useful

Every session loads this file, so a line belongs here only if it saves more reading than it costs: what the app does, ideas that span files, steps that are easy to miss, and traps. Leave out what the code shows at a glance or what goes stale by itself, such as line counts, file lists and descriptions of single functions.

When a change makes a line here wrong, fix it in the same commit. If you come across a wrong line during other work, fix that too.
