import { clampPointToDemonDungeonWalkable } from './demonDungeonConfig';
import type { MapBiome } from './mapData';
import {
  clampPointToIceValleyWalkable,
  getHeavenForestWaterInfo,
  HF_DEEP_WATER_DEPTH,
  isOnHeavenForestBridge,
} from './terrain';
import type { FantasyWorld } from './world';
import { getPharaohFloorIndexAtY, PHARAOH_FLOOR_COUNT } from './world/pharaohTemple';

export interface QuestPathPoint {
  x: number;
  z: number;
  y: number;
}

export interface QuestPathResult {
  waypoints: QuestPathPoint[];
  usedRelaxedClearance: boolean;
}

const SQRT2 = Math.SQRT2;
const DIRS_DX = [0, 1, 1, 1, 0, -1, -1, -1] as const;
const DIRS_DZ = [-1, -1, 0, 1, 1, 1, 0, -1] as const;
const DIRS_COST = [1, SQRT2, 1, SQRT2, 1, SQRT2, 1, SQRT2] as const;

interface SpatialHash {
  bucketSize: number;
  cols: number;
  halfSpan: number;
  buckets: number[][];
}

function buildColliderSpatialHash(
  colliders: FantasyWorld['colliders'],
  halfSpan: number,
  maxClearance: number,
): SpatialHash {
  const bucketSize = 4.0;
  const cols = Math.ceil((halfSpan * 2) / bucketSize) + 2;
  const total = cols * cols;
  const buckets: number[][] = new Array(total);
  for (let i = 0; i < total; i++) buckets[i] = [];

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.radius <= 0.001) continue;
    const reach = c.radius + maxClearance;
    const minBx = Math.max(0, Math.floor((c.x - reach + halfSpan) / bucketSize));
    const maxBx = Math.min(cols - 1, Math.floor((c.x + reach + halfSpan) / bucketSize));
    const minBz = Math.max(0, Math.floor((c.z - reach + halfSpan) / bucketSize));
    const maxBz = Math.min(cols - 1, Math.floor((c.z + reach + halfSpan) / bucketSize));
    for (let bz = minBz; bz <= maxBz; bz++) {
      const row = bz * cols;
      for (let bx = minBx; bx <= maxBx; bx++) {
        buckets[row + bx].push(i);
      }
    }
  }

  return { bucketSize, cols, halfSpan, buckets };
}

function isPointBlockedByColliders(
  colliders: FantasyWorld['colliders'],
  hash: SpatialHash,
  x: number,
  z: number,
  footY: number,
  clearance: number,
): { blocked: boolean; minMargin: number } {
  const bx = Math.floor((x + hash.halfSpan) / hash.bucketSize);
  const bz = Math.floor((z + hash.halfSpan) / hash.bucketSize);
  if (bx < 0 || bz < 0 || bx >= hash.cols || bz >= hash.cols) {
    return { blocked: false, minMargin: 99 };
  }
  const bucket = hash.buckets[bz * hash.cols + bx];
  let minMargin = 99;
  for (let k = 0; k < bucket.length; k++) {
    const col = colliders[bucket[k]];
    if (col.minY !== undefined && footY < col.minY) continue;
    if (col.maxY !== undefined && footY > col.maxY) continue;
    const dx = x - col.x;
    const dz = z - col.z;
    const minDist = col.radius + clearance;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDist * minDist) {
      return { blocked: true, minMargin: -1 };
    }
    const margin = Math.sqrt(dSq) - minDist;
    if (margin < minMargin) minMargin = margin;
  }
  return { blocked: false, minMargin };
}

function isPointInBiomePlayable(
  biome: MapBiome,
  playableRadius: number,
  x: number,
  z: number,
): boolean {
  if (biome === 'heaven_forest') {
    if (z < -156.8 && Math.abs(x) < 42) return false;
    if (z < -172) return false;
    if (!isOnHeavenForestBridge(x, z)) {
      const wInfo = getHeavenForestWaterInfo(x, z);
      if (wInfo.inWater && wInfo.depth > HF_DEEP_WATER_DEPTH) {
        return false;
      }
    }
    return Math.hypot(x, z) <= playableRadius - 2.2;
  }
  if (biome === 'demon_dungeon') {
    return !clampPointToDemonDungeonWalkable(x, z, 0.46).clamped;
  }
  if (biome === 'ice_valley') {
    return !clampPointToIceValleyWalkable(x, z, x, z).clamped;
  }
  return Math.hypot(x, z) <= playableRadius - 2.2;
}

function isStepTraversable(
  world: FantasyWorld,
  biome: MapBiome,
  playableRadius: number,
  hash: SpatialHash,
  ax: number,
  az: number,
  ay: number,
  bx: number,
  bz: number,
  clearance: number,
  maxStepUpPerMeter = 0.92,
): { ok: boolean; endY: number; wallPenalty: number } {
  if (!isPointInBiomePlayable(biome, playableRadius, bx, bz)) {
    return { ok: false, endY: ay, wallPenalty: 0 };
  }
  const mx = (ax + bx) * 0.5;
  const mz = (az + bz) * 0.5;
  if (!isPointInBiomePlayable(biome, playableRadius, mx, mz)) {
    return { ok: false, endY: ay, wallPenalty: 0 };
  }

  const dist = Math.hypot(bx - ax, bz - az);
  const halfDist = dist * 0.5;
  const stepUpLimitHalf = Math.max(0.92, Math.min(1.28, halfDist * maxStepUpPerMeter + 0.35));
  const stepDownLimitHalf = Math.max(1.1, Math.min(1.5, halfDist * 1.1 + 0.45));

  const my = world.surfaceHeightAt(mx, mz, ay);
  if (my - ay > stepUpLimitHalf || ay - my > stepDownLimitHalf) {
    return { ok: false, endY: ay, wallPenalty: 0 };
  }
  const midHit = isPointBlockedByColliders(world.colliders, hash, mx, mz, my, clearance);
  if (midHit.blocked) {
    return { ok: false, endY: ay, wallPenalty: 0 };
  }

  const by = world.surfaceHeightAt(bx, bz, my);
  if (by - my > stepUpLimitHalf || my - by > stepDownLimitHalf) {
    return { ok: false, endY: ay, wallPenalty: 0 };
  }
  const endHit = isPointBlockedByColliders(world.colliders, hash, bx, bz, by, clearance);
  if (endHit.blocked) {
    return { ok: false, endY: ay, wallPenalty: 0 };
  }

  const minClear = Math.min(midHit.minMargin, endHit.minMargin);
  const wallPenalty = minClear < 0.45 ? (0.45 - minClear) * 1.25 : 0;
  return { ok: true, endY: by, wallPenalty };
}

function canWalkStraightSegment(
  world: FantasyWorld,
  biome: MapBiome,
  playableRadius: number,
  hash: SpatialHash,
  a: QuestPathPoint,
  b: QuestPathPoint,
  clearance: number,
): boolean {
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  if (dist < 0.2) return true;
  const samples = Math.max(2, Math.ceil(dist / 0.45));
  let curY = a.y;
  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const px = a.x + (b.x - a.x) * t;
    const pz = a.z + (b.z - a.z) * t;
    if (!isPointInBiomePlayable(biome, playableRadius, px, pz)) {
      return false;
    }
    const nextY = world.surfaceHeightAt(px, pz, curY);
    if (nextY - curY > 0.72 || curY - nextY > 0.85) {
      return false;
    }
    const hit = isPointBlockedByColliders(world.colliders, hash, px, pz, nextY, clearance);
    if (hit.blocked) {
      return false;
    }
    curY = nextY;
  }
  if (biome === 'pharaoh_temple') {
    if (getPharaohFloorIndexAtY(curY) !== getPharaohFloorIndexAtY(b.y) && Math.abs(curY - b.y) > 1.4) {
      return false;
    }
  } else if (Math.abs(curY - b.y) > 1.25) {
    return false;
  }
  return true;
}

function smoothWalkablePath(
  world: FantasyWorld,
  biome: MapBiome,
  playableRadius: number,
  hash: SpatialHash,
  rawPath: QuestPathPoint[],
  clearance: number,
): QuestPathPoint[] {
  if (rawPath.length <= 2) return rawPath;
  const out: QuestPathPoint[] = [rawPath[0]];
  let curIdx = 0;
  const smoothClearance = clearance + 0.06;
  while (curIdx < rawPath.length - 1) {
    let chosen = curIdx + 1;
    const maxLook = Math.min(rawPath.length - 1, curIdx + 24);
    for (let farIdx = maxLook; farIdx > curIdx + 1; farIdx--) {
      if (
        canWalkStraightSegment(
          world,
          biome,
          playableRadius,
          hash,
          rawPath[curIdx],
          rawPath[farIdx],
          smoothClearance,
        )
      ) {
        chosen = farIdx;
        break;
      }
    }
    out.push(rawPath[chosen]);
    curIdx = chosen;
  }
  return out;
}

function findNearestWalkableSeed(
  world: FantasyWorld,
  biome: MapBiome,
  playableRadius: number,
  hash: SpatialHash,
  x: number,
  y: number,
  z: number,
  clearance: number,
  cellSize: number,
): QuestPathPoint | null {
  const startY = world.surfaceHeightAt(x, z, y + 0.65);
  if (
    isPointInBiomePlayable(biome, playableRadius, x, z) &&
    Math.abs(startY - y) <= 2.4 &&
    !isPointBlockedByColliders(world.colliders, hash, x, z, startY, clearance).blocked
  ) {
    return { x, z, y: startY };
  }

  let best: QuestPathPoint | null = null;
  let bestDistSq = Infinity;
  const maxRings = 7;
  const step = Math.max(0.75, cellSize * 0.85);
  for (let ring = 1; ring <= maxRings; ring++) {
    const r = ring * step;
    const angSamples = 12 + ring * 4;
    for (let i = 0; i < angSamples; i++) {
      const ang = (i / angSamples) * Math.PI * 2;
      const cx = x + Math.cos(ang) * r;
      const cz = z + Math.sin(ang) * r;
      if (!isPointInBiomePlayable(biome, playableRadius, cx, cz)) continue;
      const cy = world.surfaceHeightAt(cx, cz, y + 0.65);
      if (Math.abs(cy - y) > 2.8) continue;
      if (isPointBlockedByColliders(world.colliders, hash, cx, cz, cy, clearance).blocked) continue;
      const dSq = (cx - x) * (cx - x) + (cz - z) * (cz - z);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = { x: cx, z: cz, y: cy };
      }
    }
    if (best) return best;
  }
  return null;
}

class MinHeap {
  private nodes: Int32Array;
  private fVals: Float32Array;
  public length = 0;

  constructor(capacity: number) {
    this.nodes = new Int32Array(capacity);
    this.fVals = new Float32Array(capacity);
  }

  public push(node: number, f: number): void {
    if (this.length >= this.nodes.length) {
      const nextCap = this.nodes.length * 2;
      const nextNodes = new Int32Array(nextCap);
      const nextFVals = new Float32Array(nextCap);
      nextNodes.set(this.nodes);
      nextFVals.set(this.fVals);
      this.nodes = nextNodes;
      this.fVals = nextFVals;
    }
    let idx = this.length++;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.fVals[parent] <= f) break;
      this.nodes[idx] = this.nodes[parent];
      this.fVals[idx] = this.fVals[parent];
      idx = parent;
    }
    this.nodes[idx] = node;
    this.fVals[idx] = f;
  }

  public pop(): number {
    const top = this.nodes[0];
    this.length--;
    if (this.length > 0) {
      const node = this.nodes[this.length];
      const f = this.fVals[this.length];
      let idx = 0;
      const half = this.length >> 1;
      while (idx < half) {
        let child = (idx << 1) + 1;
        const right = child + 1;
        if (right < this.length && this.fVals[right] < this.fVals[child]) {
          child = right;
        }
        if (this.fVals[child] >= f) break;
        this.nodes[idx] = this.nodes[child];
        this.fVals[idx] = this.fVals[child];
        idx = child;
      }
      this.nodes[idx] = node;
      this.fVals[idx] = f;
    }
    return top;
  }
}

function runGridAStar(
  world: FantasyWorld,
  biome: MapBiome,
  playableRadius: number,
  hash: SpatialHash,
  start: QuestPathPoint,
  goal: QuestPathPoint,
  clearance: number,
  cellSize: number,
  halfSpan: number,
): QuestPathPoint[] | null {
  const isPharaoh = biome === 'pharaoh_temple';
  const layers = isPharaoh ? PHARAOH_FLOOR_COUNT : 1;
  const cols = Math.round((halfSpan * 2) / cellSize) + 1;
  const layerSize = cols * cols;
  const totalStates = layers * layerSize;

  const toGrid = (v: number) => Math.max(0, Math.min(cols - 1, Math.round((v + halfSpan) / cellSize)));
  const toWorld = (g: number) => -halfSpan + g * cellSize;
  const getLayer = (y: number) => (isPharaoh ? getPharaohFloorIndexAtY(y) : 0);

  const sx = toGrid(start.x);
  const sz = toGrid(start.z);
  const sl = getLayer(start.y);
  const startNode = (sl * cols + sz) * cols + sx;

  const gxGoal = toGrid(goal.x);
  const gzGoal = toGrid(goal.z);
  const glGoal = getLayer(goal.y);
  const goalNode = (glGoal * cols + gzGoal) * cols + gxGoal;

  if (startNode === goalNode) {
    return [start, goal];
  }

  const gScore = new Float32Array(totalStates);
  gScore.fill(1e9);
  const parent = new Int32Array(totalStates);
  parent.fill(-1);
  const closed = new Uint8Array(totalStates);
  const stateY = new Float32Array(totalStates);

  const heap = new MinHeap(4096);
  gScore[startNode] = 0;
  stateY[startNode] = start.y;

  const heuristic = (gx: number, gz: number, layer: number): number => {
    const dx = gx - gxGoal;
    const dz = gz - gzGoal;
    const base = Math.hypot(dx, dz) * cellSize;
    const floorDiff = isPharaoh ? Math.abs(layer - glGoal) * 14.0 : 0;
    return base + floorDiff;
  };

  heap.push(startNode, heuristic(sx, sz, sl));

  const maxExpansions = isPharaoh ? 36000 : 48000;
  let expansions = 0;
  let reachedGoalNode = -1;
  let closestFallbackNode = startNode;
  let closestFallbackDist = heuristic(sx, sz, sl);

  while (heap.length > 0 && expansions < maxExpansions) {
    const curr = heap.pop();
    if (closed[curr]) continue;
    closed[curr] = 1;
    expansions++;

    const cl = Math.floor(curr / layerSize);
    const rem = curr - cl * layerSize;
    const cz = Math.floor(rem / cols);
    const cx = rem - cz * cols;
    const curY = stateY[curr];
    const ax = curr === startNode ? start.x : toWorld(cx);
    const az = curr === startNode ? start.z : toWorld(cz);

    const hCurr = heuristic(cx, cz, cl);
    if (hCurr < closestFallbackDist) {
      closestFallbackDist = hCurr;
      closestFallbackNode = curr;
    }

    if (
      curr === goalNode ||
      (cl === glGoal &&
        Math.hypot(ax - goal.x, az - goal.z) <= cellSize * 1.45 &&
        (!isPharaoh || Math.abs(curY - goal.y) <= 2.4))
    ) {
      reachedGoalNode = curr;
      break;
    }

    const currG = gScore[curr];

    for (let d = 0; d < 8; d++) {
      const nx = cx + DIRS_DX[d];
      const nz = cz + DIRS_DZ[d];
      if (nx < 0 || nz < 0 || nx >= cols || nz >= cols) continue;

      const bx = toWorld(nx);
      const bz = toWorld(nz);
      const check = isStepTraversable(
        world,
        biome,
        playableRadius,
        hash,
        ax,
        az,
        curY,
        bx,
        bz,
        clearance,
      );
      if (!check.ok) continue;

      const nl = getLayer(check.endY);
      const nextNode = (nl * cols + nz) * cols + nx;
      if (closed[nextNode]) continue;

      const stepCost = DIRS_COST[d] * cellSize + check.wallPenalty;
      const tentativeG = currG + stepCost;
      if (tentativeG < gScore[nextNode]) {
        gScore[nextNode] = tentativeG;
        parent[nextNode] = curr;
        stateY[nextNode] = check.endY;
        heap.push(nextNode, tentativeG + heuristic(nx, nz, nl) * 1.08);
      }
    }
  }

  const endNode = reachedGoalNode !== -1 ? reachedGoalNode : closestFallbackNode;
  if (endNode === startNode && reachedGoalNode === -1) {
    return null;
  }

  const reversed: QuestPathPoint[] = [];
  let trace = endNode;
  while (trace !== -1) {
    if (trace === startNode) {
      reversed.push(start);
      break;
    }
    const tl = Math.floor(trace / layerSize);
    const rem = trace - tl * layerSize;
    const tz = Math.floor(rem / cols);
    const tx = rem - tz * cols;
    reversed.push({ x: toWorld(tx), z: toWorld(tz), y: stateY[trace] });
    trace = parent[trace];
  }
  reversed.reverse();

  if (reachedGoalNode !== -1) {
    const last = reversed[reversed.length - 1];
    if (
      canWalkStraightSegment(world, biome, playableRadius, hash, last, goal, Math.max(0.38, clearance - 0.04))
    ) {
      reversed.push(goal);
    }
  } else if (reversed.length <= 2) {
    return null;
  }

  return smoothWalkablePath(world, biome, playableRadius, hash, reversed, clearance);
}

export function findWalkableQuestPath(
  world: FantasyWorld,
  biome: MapBiome,
  playableRadius: number,
  startPos: { x: number; y: number; z: number },
  goalPos: { x: number; y?: number; z: number },
): QuestPathResult | null {
  const cellSize =
    biome === 'pharaoh_temple'
      ? 1.0
      : playableRadius <= 95
        ? 1.0
        : playableRadius <= 185
          ? 1.6
          : 2.0;

  const effectiveRadius = biome === 'pharaoh_temple' ? Math.min(playableRadius, 46) : playableRadius;
  const halfSpan = Math.ceil(effectiveRadius / cellSize) * cellSize;
  const primaryClearance = 0.50;
  const hash = buildColliderSpatialHash(world.colliders, halfSpan, primaryClearance + 0.65);

  const rawGoalY =
    goalPos.y !== undefined ? goalPos.y : world.surfaceHeightAt(goalPos.x, goalPos.z, 999);

  // Fast direct straight-line check when unobstructed at ground or gentle slope
  const directStart: QuestPathPoint = {
    x: startPos.x,
    z: startPos.z,
    y: world.surfaceHeightAt(startPos.x, startPos.z, startPos.y + 0.5),
  };
  const directGoal: QuestPathPoint = {
    x: goalPos.x,
    z: goalPos.z,
    y: rawGoalY,
  };
  if (
    Math.hypot(directGoal.x - directStart.x, directGoal.z - directStart.z) <= 28 &&
    canWalkStraightSegment(
      world,
      biome,
      playableRadius,
      hash,
      directStart,
      directGoal,
      primaryClearance + 0.06,
    )
  ) {
    return {
      waypoints: [directStart, directGoal],
      usedRelaxedClearance: false,
    };
  }

  for (const clearance of [primaryClearance, 0.43] as const) {
    const startSeed = findNearestWalkableSeed(
      world,
      biome,
      playableRadius,
      hash,
      startPos.x,
      startPos.y,
      startPos.z,
      clearance,
      cellSize,
    );
    const goalSeed = findNearestWalkableSeed(
      world,
      biome,
      playableRadius,
      hash,
      goalPos.x,
      rawGoalY,
      goalPos.z,
      clearance,
      cellSize,
    );
    if (!startSeed || !goalSeed) continue;

    const planned = runGridAStar(
      world,
      biome,
      playableRadius,
      hash,
      startSeed,
      goalSeed,
      clearance,
      cellSize,
      halfSpan,
    );
    if (planned && planned.length >= 2) {
      return {
        waypoints: planned,
        usedRelaxedClearance: clearance < primaryClearance,
      };
    }
  }

  return null;
}
