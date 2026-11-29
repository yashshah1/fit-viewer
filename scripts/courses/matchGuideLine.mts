import { haversineM, planarProjection, resample, type PlanarPoint, type Position } from "./geometry.mts";
import type { OsmWay } from "./overpass.mts";

/**
 * Roads a marathon can be routed on. Motorways are left out because city expressways often run
 * right above or beside course roads, and footways because a closed road is always nearer the line.
 */
const ROUTABLE_HIGHWAYS = new Set([
  "trunk",
  "trunk_link",
  "primary",
  "primary_link",
  "secondary",
  "secondary_link",
  "tertiary",
  "tertiary_link",
  "unclassified",
  "residential",
  "living_street",
  "pedestrian",
]);
/** Far enough apart that noise in the guide rarely puts one sample behind the previous along the road. */
const SAMPLE_STEP_M = 40;
const CANDIDATE_RADIUS_M = 70;
const MAX_CANDIDATES = 6;
/** Typical distance between the guide and the road it follows. */
const GUIDE_SIGMA_M = 10;
/** How quickly a route much longer or shorter than the guide's own straight line loses credibility. */
const ROUTE_MISMATCH_SCALE_M = 4;
const CELL_M = 50;

type Graph = {
  positions: Position[];
  points: PlanarPoint[];
  neighbours: { to: number; lengthM: number }[][];
  segments: [number, number][];
};

type Candidate = { segment: number; fraction: number; point: PlanarPoint; offsetM: number };

export type MatchedRoute = { path: Position[]; matchedSamples: number; skippedSamples: number };

/**
 * Rebuilds a course from OSM road geometry, using a guide line (a coarse official route) only to
 * decide which roads the course takes, by hidden Markov model map matching. The output holds OSM
 * road vertices, plus points on road segments where the course starts, finishes or turns mid-block.
 */
export function matchGuideLine(guide: Position[], ways: OsmWay[]): MatchedRoute {
  const project = planarProjection(guide[0]);
  const graph = buildGraph(ways, project);
  const findCandidates = candidateFinder(graph);
  const samples = resample(guide, SAMPLE_STEP_M).map((position) => ({ position, point: project(position) }));

  const steps: { sample: (typeof samples)[number]; candidates: Candidate[] }[] = [];
  let skippedSamples = 0;
  for (const sample of samples) {
    const candidates = findCandidates(sample.point);
    if (candidates.length > 0) steps.push({ sample, candidates });
    else skippedSamples++;
  }

  const chosen = viterbi(graph, steps);
  const path: Position[] = [];
  for (let index = 0; index < chosen.length; index++) {
    if (index === 0) {
      path.push(candidatePosition(graph, chosen[0]));
      continue;
    }
    const route = routeBetween(graph, chosen[index - 1], chosen[index], Infinity);
    if (!route) throw new Error(`No road route between matched samples ${index - 1} and ${index}`);
    for (const nodeIndex of route.nodes) path.push(graph.positions[nodeIndex]);
    path.push(candidatePosition(graph, chosen[index]));
  }
  return { path: dropSpikes(dropRepeats(path)), matchedSamples: steps.length, skippedSamples };
}

function buildGraph(ways: OsmWay[], project: (position: Position) => PlanarPoint): Graph {
  const indexByNode = new Map<number, number>();
  const graph: Graph = { positions: [], points: [], neighbours: [], segments: [] };
  const nodeIndex = (nodeId: number, position: Position) => {
    let index = indexByNode.get(nodeId);
    if (index == null) {
      index = graph.positions.length;
      indexByNode.set(nodeId, index);
      graph.positions.push({ lat: position.lat, lon: position.lon });
      graph.points.push(project(position));
      graph.neighbours.push([]);
    }
    return index;
  };
  for (const way of ways) {
    if (!isRoutable(way)) continue;
    for (let index = 1; index < way.nodes.length; index++) {
      const from = nodeIndex(way.nodes[index - 1], way.geometry[index - 1]);
      const to = nodeIndex(way.nodes[index], way.geometry[index]);
      const lengthM = Math.hypot(graph.points[to].x - graph.points[from].x, graph.points[to].y - graph.points[from].y);
      // Course roads are closed to traffic, so one-way restrictions don't apply.
      graph.neighbours[from].push({ to, lengthM });
      graph.neighbours[to].push({ to: from, lengthM });
      graph.segments.push([from, to]);
    }
  }
  return graph;
}

/**
 * Pedestrian areas are outlines of plazas, not paths. Chicago names its stacked lower decks
 * "Lower ..." (Lower Wacker, Lower Michigan); they lie directly beneath the surface roads, so a
 * guide line without height can't tell them apart. Tunnels stay routable because course roads
 * often pass under railway bridges, which OSM maps as short tunnels.
 */
function isRoutable(way: OsmWay): boolean {
  const tags = way.tags ?? {};
  return (
    ROUTABLE_HIGHWAYS.has(tags.highway ?? "") && tags.area !== "yes" && tags.access !== "no" && !/^Lower /.test(tags.name ?? "")
  );
}

function candidateFinder(graph: Graph): (point: PlanarPoint) => Candidate[] {
  const cells = new Map<string, number[]>();
  graph.segments.forEach(([from, to], segment) => {
    const a = graph.points[from];
    const b = graph.points[to];
    for (let x = Math.floor(Math.min(a.x, b.x) / CELL_M); x <= Math.floor(Math.max(a.x, b.x) / CELL_M); x++) {
      for (let y = Math.floor(Math.min(a.y, b.y) / CELL_M); y <= Math.floor(Math.max(a.y, b.y) / CELL_M); y++) {
        const key = `${x},${y}`;
        const bucket = cells.get(key);
        if (bucket) bucket.push(segment);
        else cells.set(key, [segment]);
      }
    }
  });

  return (point) => {
    const seen = new Set<number>();
    const candidates: Candidate[] = [];
    const reach = Math.ceil(CANDIDATE_RADIUS_M / CELL_M);
    const cellX = Math.floor(point.x / CELL_M);
    const cellY = Math.floor(point.y / CELL_M);
    for (let x = cellX - reach; x <= cellX + reach; x++) {
      for (let y = cellY - reach; y <= cellY + reach; y++) {
        for (const segment of cells.get(`${x},${y}`) ?? []) {
          if (seen.has(segment)) continue;
          seen.add(segment);
          const candidate = projectOntoSegment(graph, segment, point);
          if (candidate.offsetM <= CANDIDATE_RADIUS_M) candidates.push(candidate);
        }
      }
    }
    return candidates.sort((a, b) => a.offsetM - b.offsetM).slice(0, MAX_CANDIDATES);
  };
}

function projectOntoSegment(graph: Graph, segment: number, point: PlanarPoint): Candidate {
  const [from, to] = graph.segments[segment];
  const a = graph.points[from];
  const b = graph.points[to];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const raw = lengthSquared === 0 ? 0 : ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
  const fraction = Math.min(1, Math.max(0, raw));
  const projected = { x: a.x + fraction * dx, y: a.y + fraction * dy };
  return { segment, fraction, point: projected, offsetM: Math.hypot(point.x - projected.x, point.y - projected.y) };
}

type Step = { sample: { point: PlanarPoint; position: Position }; candidates: Candidate[] };

function viterbi(graph: Graph, steps: Step[]): Candidate[] {
  let scores = steps[0].candidates.map((candidate) => emission(candidate));
  const backPointers: number[][] = [];

  for (let stepIndex = 1; stepIndex < steps.length; stepIndex++) {
    const previous = steps[stepIndex - 1];
    const current = steps[stepIndex];
    const straightM = Math.hypot(
      current.sample.point.x - previous.sample.point.x,
      current.sample.point.y - previous.sample.point.y,
    );
    const maxRouteM = straightM * 3 + 2 * CANDIDATE_RADIUS_M + 100;
    const nextScores = current.candidates.map(() => -Infinity);
    const pointers = current.candidates.map(() => -1);

    previous.candidates.forEach((from, fromIndex) => {
      if (scores[fromIndex] === -Infinity) return;
      const distances = routeDistances(graph, from, current.candidates, maxRouteM);
      current.candidates.forEach((to, toIndex) => {
        if (!Number.isFinite(distances[toIndex])) return;
        const score =
          scores[fromIndex] + emission(to) - Math.abs(distances[toIndex] - straightM) / ROUTE_MISMATCH_SCALE_M;
        if (score > nextScores[toIndex]) {
          nextScores[toIndex] = score;
          pointers[toIndex] = fromIndex;
        }
      });
    });
    if (nextScores.every((score) => score === -Infinity)) {
      const { lat, lon } = current.sample.position;
      throw new Error(`No road route reaches the guide at ${lat.toFixed(5)},${lon.toFixed(5)} from the previous sample`);
    }
    scores = nextScores;
    backPointers.push(pointers);
  }

  let best = scores.indexOf(Math.max(...scores));
  const chosen: Candidate[] = [steps[steps.length - 1].candidates[best]];
  for (let stepIndex = steps.length - 1; stepIndex > 0; stepIndex--) {
    best = backPointers[stepIndex - 1][best];
    chosen.push(steps[stepIndex - 1].candidates[best]);
  }
  return chosen.reverse();
}

function emission(candidate: Candidate): number {
  return -0.5 * (candidate.offsetM / GUIDE_SIGMA_M) ** 2;
}

function routeDistances(graph: Graph, from: Candidate, targets: Candidate[], maxRouteM: number): number[] {
  const nodeDistances = dijkstra(graph, startCosts(graph, from), maxRouteM).distance;
  return targets.map((to) => {
    if (to.segment === from.segment) return Math.abs(to.fraction - from.fraction) * segmentLength(graph, to.segment);
    const [start, end] = graph.segments[to.segment];
    const lengthM = segmentLength(graph, to.segment);
    return Math.min(
      (nodeDistances.get(start) ?? Infinity) + to.fraction * lengthM,
      (nodeDistances.get(end) ?? Infinity) + (1 - to.fraction) * lengthM,
    );
  });
}

/** The road vertices between two matched points, in travel order. */
function routeBetween(graph: Graph, from: Candidate, to: Candidate, maxRouteM: number): { nodes: number[] } | null {
  if (to.segment === from.segment) return { nodes: [] };
  const { distance, previous } = dijkstra(graph, startCosts(graph, from), maxRouteM);
  const [start, end] = graph.segments[to.segment];
  const lengthM = segmentLength(graph, to.segment);
  const viaStart = (distance.get(start) ?? Infinity) + to.fraction * lengthM;
  const viaEnd = (distance.get(end) ?? Infinity) + (1 - to.fraction) * lengthM;
  if (!Number.isFinite(Math.min(viaStart, viaEnd))) return null;
  const nodes: number[] = [];
  for (let node: number | undefined = viaStart <= viaEnd ? start : end; node != null; node = previous.get(node)) {
    nodes.push(node);
  }
  return { nodes: nodes.reverse() };
}

function startCosts(graph: Graph, candidate: Candidate): Map<number, number> {
  const [start, end] = graph.segments[candidate.segment];
  const lengthM = segmentLength(graph, candidate.segment);
  return new Map([
    [start, candidate.fraction * lengthM],
    [end, (1 - candidate.fraction) * lengthM],
  ]);
}

function dijkstra(
  graph: Graph,
  initial: Map<number, number>,
  maxDistanceM: number,
): { distance: Map<number, number>; previous: Map<number, number> } {
  const distance = new Map(initial);
  const previous = new Map<number, number>();
  const queue = new MinHeap();
  for (const [node, cost] of initial) queue.push(cost, node);
  while (queue.size > 0) {
    const { cost, node } = queue.pop();
    if (cost > (distance.get(node) ?? Infinity) || cost > maxDistanceM) continue;
    for (const { to, lengthM } of graph.neighbours[node]) {
      const next = cost + lengthM;
      if (next < (distance.get(to) ?? Infinity)) {
        distance.set(to, next);
        previous.set(to, node);
        queue.push(next, to);
      }
    }
  }
  return { distance, previous };
}

class MinHeap {
  private costs: number[] = [];
  private nodes: number[] = [];

  get size(): number {
    return this.costs.length;
  }

  push(cost: number, node: number): void {
    this.costs.push(cost);
    this.nodes.push(node);
    let child = this.costs.length - 1;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (this.costs[parent] <= this.costs[child]) break;
      this.swap(parent, child);
      child = parent;
    }
  }

  pop(): { cost: number; node: number } {
    const top = { cost: this.costs[0], node: this.nodes[0] };
    const lastCost = this.costs.pop()!;
    const lastNode = this.nodes.pop()!;
    if (this.costs.length > 0) {
      this.costs[0] = lastCost;
      this.nodes[0] = lastNode;
      let parent = 0;
      for (;;) {
        const left = parent * 2 + 1;
        const right = left + 1;
        let smallest = parent;
        if (left < this.costs.length && this.costs[left] < this.costs[smallest]) smallest = left;
        if (right < this.costs.length && this.costs[right] < this.costs[smallest]) smallest = right;
        if (smallest === parent) break;
        this.swap(parent, smallest);
        parent = smallest;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    [this.costs[a], this.costs[b]] = [this.costs[b], this.costs[a]];
    [this.nodes[a], this.nodes[b]] = [this.nodes[b], this.nodes[a]];
  }
}

function segmentLength(graph: Graph, segment: number): number {
  const [from, to] = graph.segments[segment];
  return Math.hypot(graph.points[to].x - graph.points[from].x, graph.points[to].y - graph.points[from].y);
}

function candidatePosition(graph: Graph, candidate: Candidate): Position {
  const [from, to] = graph.segments[candidate.segment];
  const a = graph.positions[from];
  const b = graph.positions[to];
  return { lat: a.lat + (b.lat - a.lat) * candidate.fraction, lon: a.lon + (b.lon - a.lon) * candidate.fraction };
}

function dropRepeats(path: Position[]): Position[] {
  return path.filter((position, index) => index === 0 || haversineM(path[index - 1], position) > 0.01);
}

/**
 * A match that strays onto a side road for one vertex and comes straight back leaves an out-and-back
 * spike (A, B, A). No course does that, so the detour is removed.
 */
function dropSpikes(path: Position[]): Position[] {
  const kept: Position[] = [];
  for (const position of path) {
    const beforeLast = kept[kept.length - 2];
    if (beforeLast && haversineM(beforeLast, position) <= 0.01) kept.pop();
    else kept.push(position);
  }
  return kept;
}
