import { haversineM, pathLengthM, type Position } from "./geometry.mts";
import type { OsmRelation, OsmWay } from "./overpass.mts";

/** Ways whose ends are this close but carry different node ids still join; anything wider is a gap. */
const JOIN_TOLERANCE_M = 5;

export type AssemblyOptions = {
  startNear: Position;
  /** Members to leave out, by position in the member list, because the relation lists them in error. */
  ignoredMemberIndexes: number[];
  /** Longest stretch of the relation's own ways the chain may run a second time to reach the next member. */
  maxRepeatM: number;
};

export type RepeatedStretch = { from: Position; to: Position; lengthM: number };

export type AssembledRelation = {
  path: Position[];
  maxJoinGapM: number;
  traversedWayCount: number;
  repeatedStretches: RepeatedStretch[];
};

type MemberWay = { memberIndex: number; way: OsmWay; role: string };
type Traversal = { member: MemberWay; reversed: boolean; joinGapM: number };
type ChainEnd = { nodeId: number; position: Position };

/**
 * Chains the relation's ways into one start-to-finish line. Route relations are often listed out
 * of running order, so the chain follows shared nodes and uses member order and roles only to
 * choose between branches. Mappers also tend to list a way once even where the course runs it
 * twice; when no unused member connects, the chain reruns the relation's own ways to the next one.
 */
export function assembleRelation(
  relation: OsmRelation,
  waysById: Map<number, OsmWay>,
  options: AssemblyOptions,
): AssembledRelation {
  const members = memberWays(relation, waysById).filter(
    (member) => !options.ignoredMemberIndexes.includes(member.memberIndex),
  );
  const graph = nodeGraph(members);
  let position = startEnd(members, options.startNear);
  const unused = new Set(members);
  const path: Position[] = [position.position];
  const repeatedStretches: RepeatedStretch[] = [];
  let maxJoinGapM = 0;
  let traversedWayCount = 0;
  let lastMemberIndex = -1;

  while (unused.size > 0) {
    const next = nextTraversal([...unused], position, lastMemberIndex);
    if (next) {
      appendGeometry(path, traversalGeometry(next), next.joinGapM === 0);
      maxJoinGapM = Math.max(maxJoinGapM, next.joinGapM);
      traversedWayCount++;
      unused.delete(next.member);
      lastMemberIndex = next.member.memberIndex;
      position = endPoint(next);
      continue;
    }

    const earliestUnused = [...unused].sort((a, b) => a.memberIndex - b.memberIndex)[0];
    const repeat = shortestPath(graph, position, roleEntries(earliestUnused), options.maxRepeatM);
    if (!repeat) {
      throw new Error(
        `Chain stops at ${formatPosition(position.position)} with ${unused.size} ways unused; ` +
          `member #${earliestUnused.memberIndex} isn't reachable within ${options.maxRepeatM} m`,
      );
    }
    appendGeometry(path, repeat.path, true);
    repeatedStretches.push({ from: position.position, to: repeat.end.position, lengthM: pathLengthM(repeat.path) });
    position = repeat.end;
  }

  return { path, maxJoinGapM, traversedWayCount, repeatedStretches };
}

function memberWays(relation: OsmRelation, waysById: Map<number, OsmWay>): MemberWay[] {
  return relation.members.flatMap((member, memberIndex) => {
    if (member.type !== "way") return [];
    const way = waysById.get(member.ref);
    if (!way) throw new Error(`Member way ${member.ref} missing from the Overpass response`);
    return [{ memberIndex, way, role: member.role }];
  });
}

/** The dead end nearest the known start, so the chain runs in race direction. */
function startEnd(members: MemberWay[], startNear: Position): ChainEnd {
  const uniqueWays = new Map(members.map(({ way }) => [way.id, way]));
  const visitsByNode = new Map<number, { count: number; position: Position }>();
  for (const way of uniqueWays.values()) {
    for (const end of [wayStart(way), wayEnd(way)]) {
      const visit = visitsByNode.get(end.nodeId) ?? { count: 0, position: end.position };
      visit.count++;
      visitsByNode.set(end.nodeId, visit);
    }
  }
  const deadEnds = [...visitsByNode].filter(([, visit]) => visit.count === 1);
  if (deadEnds.length !== 2) throw new Error(`Expected the route to have 2 dead ends, found ${deadEnds.length}`);
  const [nodeId, { position }] = deadEnds.sort(
    ([, a], [, b]) => haversineM(a.position, startNear) - haversineM(b.position, startNear),
  )[0];
  return { nodeId, position };
}

/**
 * Prefers ways listed after the last one used, then ways whose role agrees with the direction of
 * travel, then the earliest listed. Exact node matches beat near-misses within the join tolerance.
 */
function nextTraversal(candidates: MemberWay[], from: ChainEnd, lastMemberIndex: number): Traversal | null {
  const options = candidates.flatMap((member) => orientations(member, from));
  const connected = options.filter((option) => option.joinGapM === 0);
  const pool = connected.length > 0 ? connected : options.filter((option) => option.joinGapM <= JOIN_TOLERANCE_M);
  if (pool.length === 0) return null;
  return pool.sort((a, b) => rank(a, lastMemberIndex) - rank(b, lastMemberIndex))[0];
}

function rank({ member, reversed }: Traversal, lastMemberIndex: number): number {
  const listedLater = member.memberIndex > lastMemberIndex ? 0 : 1;
  return listedLater * 2_000_000 + (roleAgrees(member, reversed) ? 0 : 1_000_000) + member.memberIndex;
}

function roleAgrees(member: MemberWay, reversed: boolean): boolean {
  return member.role === "" || (member.role === "backward") === reversed;
}

function orientations(member: MemberWay, from: ChainEnd): Traversal[] {
  return [false, true].map((reversed) => {
    const entry = reversed ? wayEnd(member.way) : wayStart(member.way);
    const joinGapM = entry.nodeId === from.nodeId ? 0 : Math.max(0.001, haversineM(entry.position, from.position));
    return { member, reversed, joinGapM };
  });
}

function roleEntries(member: MemberWay): ChainEnd[] {
  return [false, true]
    .filter((reversed) => roleAgrees(member, reversed))
    .map((reversed) => (reversed ? wayEnd(member.way) : wayStart(member.way)));
}

/** Ways sharing a node would repeat it; a near-miss keeps both points so the gap stays measurable. */
function appendGeometry(path: Position[], geometry: Position[], sharesFirstPoint: boolean): void {
  for (const { lat, lon } of sharesFirstPoint ? geometry.slice(1) : geometry) path.push({ lat, lon });
}

function traversalGeometry({ member, reversed }: Traversal): Position[] {
  return reversed ? [...member.way.geometry].reverse() : member.way.geometry;
}

type GraphEdge = { to: ChainEnd; lengthM: number };

function nodeGraph(members: MemberWay[]): Map<number, GraphEdge[]> {
  const graph = new Map<number, GraphEdge[]>();
  const link = (from: ChainEnd, to: ChainEnd) => {
    const edges = graph.get(from.nodeId) ?? [];
    edges.push({ to, lengthM: haversineM(from.position, to.position) });
    graph.set(from.nodeId, edges);
  };
  for (const { way } of members) {
    for (let index = 1; index < way.nodes.length; index++) {
      const from = { nodeId: way.nodes[index - 1], position: way.geometry[index - 1] };
      const to = { nodeId: way.nodes[index], position: way.geometry[index] };
      link(from, to);
      link(to, from);
    }
  }
  return graph;
}

function shortestPath(
  graph: Map<number, GraphEdge[]>,
  from: ChainEnd,
  targets: ChainEnd[],
  maxLengthM: number,
): { path: Position[]; end: ChainEnd } | null {
  const targetIds = new Set(targets.map((target) => target.nodeId));
  const best = new Map<number, { lengthM: number; previous: ChainEnd | null; node: ChainEnd }>([
    [from.nodeId, { lengthM: 0, previous: null, node: from }],
  ]);
  const settled = new Set<number>();

  for (;;) {
    const frontier = [...best.values()].filter(({ node }) => !settled.has(node.nodeId));
    if (frontier.length === 0) return null;
    const current = frontier.reduce((a, b) => (b.lengthM < a.lengthM ? b : a));
    if (current.lengthM > maxLengthM) return null;
    if (targetIds.has(current.node.nodeId)) return { path: tracePath(best, current.node), end: current.node };
    settled.add(current.node.nodeId);
    for (const edge of graph.get(current.node.nodeId) ?? []) {
      const lengthM = current.lengthM + edge.lengthM;
      if (lengthM < (best.get(edge.to.nodeId)?.lengthM ?? Infinity)) {
        best.set(edge.to.nodeId, { lengthM, previous: current.node, node: edge.to });
      }
    }
  }
}

function tracePath(best: Map<number, { previous: ChainEnd | null }>, end: ChainEnd): Position[] {
  const path: Position[] = [];
  for (let node: ChainEnd | null = end; node; node = best.get(node.nodeId)?.previous ?? null) path.push(node.position);
  return path.reverse();
}

function wayStart(way: OsmWay): ChainEnd {
  return { nodeId: way.nodes[0], position: way.geometry[0] };
}

function wayEnd(way: OsmWay): ChainEnd {
  return { nodeId: way.nodes[way.nodes.length - 1], position: way.geometry[way.geometry.length - 1] };
}

function endPoint(traversal: Traversal): ChainEnd {
  return traversal.reversed ? wayStart(traversal.member.way) : wayEnd(traversal.member.way);
}

function formatPosition({ lat, lon }: Position): string {
  return `${lat.toFixed(5)},${lon.toFixed(5)}`;
}
