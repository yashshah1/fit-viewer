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

export type CourseSpec = CheckTargets & {
  id: string;
  name: string;
  city: string;
  courseYear: number;
  /** Absent for courses supplied as finished GPX files; `verify` still checks them. */
  source?: OsmRelationSource;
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
];
