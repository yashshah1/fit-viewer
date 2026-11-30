import type { CheckTargets } from "./checks.mts";

/**
 * A pinned OSM route relation. The timestamp is the version's own edit time, which Overpass uses
 * to return the relation and its member ways exactly as they were when the version was reviewed.
 */
export type OsmRelationSource = {
  kind: "osm-relation";
  relationId: number;
  version: number;
  timestamp: string;
  /** Members listed in error, by position in the member list; only meaningful for the pinned version. */
  ignoredMemberIndexes: number[];
  /** Longest stretch the relation runs twice but lists once; 0 when every repeat is listed. */
  maxRepeatM: number;
};

/**
 * An official route line too coarse to use directly (it cuts corners), used only to choose which
 * OSM roads the course follows. Pinned by the dataset's last-update time so a new year's route
 * can't slip in unreviewed.
 */
export type OsmMatchedGuideSource = {
  kind: "osm-matched-guide";
  guideGeoJsonUrl: string;
  /** Socrata metadata whose `rowsUpdatedAt` must still equal the pinned value. */
  guideMetadataUrl: string;
  rowsUpdatedAt: number;
  guideCredit: string;
};

export type CourseSpec = CheckTargets & {
  id: string;
  name: string;
  city: string;
  courseYear: number;
  /** Absent for courses supplied as finished GPX files; `verify` still checks them. */
  source?: OsmRelationSource | OsmMatchedGuideSource;
  /** Library credit when more than OSM contributed; defaults to `OSM_ATTRIBUTION`. */
  attribution?: string;
};

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors, ODbL";

export const COURSE_SPECS: CourseSpec[] = [
  {
    id: "boston",
    name: "Boston Marathon",
    city: "Boston",
    courseYear: 2026,
    source: {
      kind: "osm-relation",
      relationId: 11680552,
      version: 106,
      timestamp: "2026-11-23T17:45:17Z",
      ignoredMemberIndexes: [],
      maxRepeatM: 0,
    },
    // OSM nodes 7512978677 and 7644779165, mapped as the painted start and finish lines.
    start: { label: "Hopkinton Main St start line", lat: 42.2297774, lon: -71.518205 },
    finish: { label: "Boylston St finish line at Copley", lat: 42.3497514, lon: -71.0786162 },
    turnarounds: [],
  },
  {
    id: "london",
    name: "London Marathon",
    city: "London",
    courseYear: 2026,
    // Blue Start. The Red Start relation (2086183) measures about 900 m long, so it isn't used.
    source: {
      kind: "osm-relation",
      relationId: 13319641,
      version: 254,
      timestamp: "2026-11-29T02:44:48Z",
      // Members 704-707 repeat 492-495 (The Highway eastbound into Narrow Street) in the same
      // direction, so the course would cover that stretch eastbound twice.
      ignoredMemberIndexes: [704, 705, 706, 707],
      // The mile-22 pass west along The Highway between Wapping and Shadwell (about 880 m) reuses
      // the ways listed for the eastbound pass.
      maxRepeatM: 1000,
    },
    start: { label: "Blue Start, Shooters Hill Rd, Blackheath", lat: 51.473, lon: 0.011 },
    finish: { label: "The Mall finish", lat: 51.503, lon: -0.1377 },
    turnarounds: [],
  },
  {
    id: "chicago",
    name: "Chicago Marathon",
    city: "Chicago",
    courseYear: 2026,
    source: {
      kind: "osm-matched-guide",
      guideGeoJsonUrl: "https://data.cityofchicago.org/resource/dk34-a4qh.geojson",
      guideMetadataUrl: "https://data.cityofchicago.org/api/views/dk34-a4qh.json",
      rowsUpdatedAt: 1791406308,
      guideCredit: "City of Chicago data portal dataset dk34-a4qh (Marathon 2026 - Course Route)",
    },
    attribution: `${OSM_ATTRIBUTION}; route from the City of Chicago data portal`,
    // The official dataset's end points: Columbus Dr at Monroe St, and Columbus Dr in south Grant Park.
    start: { label: "Columbus Dr start, Grant Park", lat: 41.880754, lon: -87.620674 },
    finish: { label: "Columbus Dr finish, Grant Park", lat: 41.869993, lon: -87.620624 },
    turnarounds: [],
    // Built at 42.868 km. Against the City's mile markers (dataset 8uap-v9hc) the stretched line sits within
    // about 50 m of where the official route line puts every marker, so the extra is spread evenly (Nov 2026).
    maxLengthM: 43_000,
  },
  {
    id: "victoria-half",
    name: "Victoria Half Marathon",
    city: "Victoria",
    courseYear: 2022,
    officialDistanceM: 21_097.5,
    // Drawn in RideWithGPS; the user's 2023, 2025 and 2026 races all snap onto it with every sample matched.
    routePlannerUrl: "https://ridewithgps.com/routes/39900609",
    attribution: "Route drawn on RideWithGPS (route 39900609)",
    // Where the user's 2026 half started moving and where the watch stopped, independent of the file.
    start: { label: "Menzies St start, recorded 2026", lat: 48.419434, lon: -123.371722 },
    finish: { label: "Belleville St finish, recorded 2026", lat: 48.420939, lon: -123.371546 },
    turnarounds: [],
  },
  {
    id: "victoria-marathon",
    name: "Victoria Marathon",
    city: "Victoria",
    courseYear: 2022,
    routePlannerUrl: "https://ridewithgps.com/routes/40898812",
    attribution: "Route drawn on RideWithGPS (route 40898812)",
    // The marathon shares the half's start and finish, so the same recorded points serve as landmarks.
    start: { label: "Menzies St start, recorded 2026", lat: 48.419434, lon: -123.371722 },
    finish: { label: "Belleville St finish, recorded 2026", lat: 48.420939, lon: -123.371546 },
    // Confirmed by the user: the course U-turns on Beach Drive at about 24.9 km.
    turnarounds: [{ label: "Beach Drive turnaround", lat: 48.449597, lon: -123.295288 }],
  },
  {
    id: "bmo-vancouver-marathon",
    name: "BMO Vancouver Marathon",
    city: "Vancouver",
    // The file is titled "2015 Full Marathon Route"; the user's 2023 race matches it with every sample within 30 m.
    courseYear: 2015,
    // Supplied by the user as the race's own route and credited to the race, which the GPX's metadata links to.
    // Like a route planner's line it isn't built from OSM ways, so check 2 doesn't apply; check 5 still does.
    routePlannerUrl: "https://bmovanmarathon.ca/",
    attribution: "Route from the BMO Vancouver Marathon",
    // Where the user's 2023 race started moving and where the watch stopped, independent of the file.
    start: { label: "Ontario St start, Queen Elizabeth Park, recorded 2023", lat: 49.243326, lon: -123.109541 },
    finish: { label: "West Pender St finish, recorded 2023", lat: 49.288169, lon: -123.122661 },
    // The user's 2023 race U-turns here at about 13.3 km, retracing the 300 m either side of it.
    turnarounds: [{ label: "Spanish Banks turnaround, recorded 2023", lat: 49.263316, lon: -123.215392 }],
  },
];
