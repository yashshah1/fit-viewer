import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BoundingBox, Position } from "./geometry.mts";

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";
const USER_AGENT = "fit-viewer-course-library (open-source course builder)";
/** Outside the repo so re-runs don't hit Overpass again and responses never get committed. */
export const CACHE_DIR = join(tmpdir(), "fit-viewer-courses");
const FIRST_RETRY_DELAY_MS = 30_000;
const MAX_ATTEMPTS = 4;

export type OsmWay = {
  type: "way";
  id: number;
  nodes: number[];
  geometry: Position[];
  tags?: Record<string, string>;
};

export type OsmMember = { type: "node" | "way" | "relation"; ref: number; role: string };

export type OsmRelation = {
  type: "relation";
  id: number;
  version: number;
  timestamp: string;
  members: OsmMember[];
  tags: Record<string, string>;
};

type OverpassElement = OsmWay | OsmRelation | { type: "node"; id: number };

export async function fetchCached(url: string, body?: string): Promise<string> {
  const key = createHash("sha1").update(`${url}\n${body ?? ""}`).digest("hex");
  const cachePath = join(CACHE_DIR, `${key}.txt`);
  const cached = await readFile(cachePath, "utf8").catch(() => null);
  if (cached != null) return cached;

  const text = await fetchWithRetry(url, body);
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(cachePath, text);
  return text;
}

async function fetchWithRetry(url: string, body: string | undefined): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {
      method: body == null ? "GET" : "POST",
      headers: { "User-Agent": USER_AGENT, "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (response.ok) return response.text();
    // Overpass answers 429/502/504 when busy and asks clients to back off exponentially.
    if (attempt >= MAX_ATTEMPTS || ![429, 502, 504].includes(response.status)) {
      throw new Error(`${url} answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    const delayMs = FIRST_RETRY_DELAY_MS * 2 ** (attempt - 1);
    console.warn(`Overpass busy (${response.status}), retrying in ${delayMs / 1000} s`);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

async function queryOverpass(query: string): Promise<OverpassElement[]> {
  const text = await fetchCached(OVERPASS_URL, new URLSearchParams({ data: query }).toString());
  return (JSON.parse(text) as { elements: OverpassElement[] }).elements;
}

/**
 * The relation and its member ways as they stood at `timestamp`, so a rebuild reproduces the
 * reviewed version even after mappers edit the live relation.
 */
export async function fetchRelationAt(
  relationId: number,
  timestamp: string,
): Promise<{ relation: OsmRelation; waysById: Map<number, OsmWay> }> {
  const elements = await queryOverpass(
    `[out:json][timeout:90][date:"${timestamp}"];relation(${relationId});out meta;way(r);out geom;`,
  );
  const relation = elements.find((element): element is OsmRelation => element.type === "relation");
  if (!relation) throw new Error(`Relation ${relationId} not found at ${timestamp}`);
  const ways = elements.filter((element): element is OsmWay => element.type === "way");
  return { relation, waysById: new Map(ways.map((way) => [way.id, way])) };
}

export async function fetchHighwayWays(box: BoundingBox): Promise<OsmWay[]> {
  const bbox = [box.south, box.west, box.north, box.east].map((value) => value.toFixed(4)).join(",");
  const elements = await queryOverpass(`[out:json][timeout:90];way["highway"](${bbox});out geom qt;`);
  return elements.filter((element): element is OsmWay => element.type === "way");
}
