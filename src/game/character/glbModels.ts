import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  type AssetFetchMeta,
  fetchArrayBufferWithProgress,
  getKnownModelBytes,
  parseGlbArrayBuffer,
} from '../assetDownloader';
import {
  ARMOR_BODY_SLOTS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  type EquippedGearMap,
} from '../progression';
import type { CharacterClass } from '../mapData';
import type { CharacterRig } from './types';
import {
  capObjectTexturesResolution,
  collectMaterialTextures,
  disposeUnusedGltfScene,
} from '../performanceOptimizer';
import { shouldUseLowMemoryAssetMode } from '../settings';
import { lockSkeletonRestTransforms, sanitizeFinite } from './poseGuard';

export type ArmorBodySlot = 'helm' | 'armor' | 'arms' | 'boots';

export interface HandGripSockets {
  /** Left hand curled palm grip center in leftWrist bone local space */
  left: readonly [number, number, number];
  /** Right hand curled palm grip center in rightWrist bone local space */
  right: readonly [number, number, number];
}

export const DEFAULT_HAND_GRIP_SOCKETS: HandGripSockets = {
  left: [0.022, -0.044, 0.006],
  right: [-0.022, -0.044, 0.006],
};

const CANONICAL_WRIST_ABS_X = 0.24;
const CANONICAL_WRIST_Y = 0.845;
const CANONICAL_WRIST_Z = 0.015;

interface CachedSubMesh {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  handSockets?: HandGripSockets;
  wristSockets?: HandGripSockets;
}

export interface EquippedOrbTipMeta {
  tipY: number;
  tipRadius: number;
}

export interface EquippedBowStringMeta {
  top: readonly [number, number, number];
  bot: readonly [number, number, number];
  restNock: readonly [number, number, number];
}

interface CachedCharacterAssetSet {
  hero: CachedSubMesh | null;
  sets: Record<ArmorSetTier, CachedSubMesh | null>;
  auraBody: CachedSubMesh | null;
  wings: {
    left: CachedSubMesh | null;
    right: CachedSubMesh | null;
  };
  swordAura: CachedSubMesh | null;
  bowAura: CachedSubMesh | null;
  equippedSwords: Record<ArmorSetTier, CachedSubMesh[]>;
  elfHeroParts: CachedSubMesh[];
  elfSets: Record<ArmorSetTier, CachedSubMesh[]>;
  effAuraParts: CachedSubMesh[];
  elfWings: {
    left: CachedSubMesh | null;
    right: CachedSubMesh | null;
  };
  elfBowAuraParts: CachedSubMesh[];
  equippedBows: Record<ArmorSetTier, CachedSubMesh[]>;
  equippedBowSpines: Partial<Record<ArmorSetTier, THREE.Vector3[]>>;
  equippedBowStrings: Partial<Record<ArmorSetTier, EquippedBowStringMeta>>;
  mageHeroParts: CachedSubMesh[];
  mageSets: Record<ArmorSetTier, CachedSubMesh[]>;
  mageAuraParts: CachedSubMesh[];
  mageWings: {
    left: CachedSubMesh | null;
    right: CachedSubMesh | null;
  };
  mageOrbAuraParts: CachedSubMesh[];
  equippedOrbs: Record<ArmorSetTier, CachedSubMesh[]>;
  equippedOrbTips: Partial<Record<ArmorSetTier, EquippedOrbTipMeta>>;
  assHeroParts: CachedSubMesh[];
  assSets: Record<ArmorSetTier, CachedSubMesh[]>;
  assAuraParts: CachedSubMesh[];
  assAuraShadowVfxParts: CachedSubMesh[];
  equippedDaggers: Record<ArmorSetTier, CachedSubMesh[]>;
  assTransformSwordParts: CachedSubMesh[];
  assSkillVfxParts: CachedSubMesh[];
  bowKillSkillParts: CachedSubMesh[];
  swordAuraSkillParts: CachedSubMesh[];
  armorAccentColors: Record<CharacterClass, Record<ArmorSetTier, THREE.Color>>;
  armorSecondaryColors: Record<CharacterClass, Record<ArmorSetTier, THREE.Color>>;
  equippedBowColors: Record<ArmorSetTier, THREE.Color>;
}

// 26-bone hierarchy mirroring CharacterRig exactly (rigid lengths, unit scale at rest)
const BONE_PELVIS = 0;
const BONE_WAIST = 1;
const BONE_CHEST = 2;
const BONE_NECK = 3;
const BONE_HEAD = 4;
const BONE_L_SHOULDER = 5;
const BONE_L_ELBOW = 6;
const BONE_L_WRIST = 7;
const BONE_R_SHOULDER = 8;
const BONE_R_ELBOW = 9;
const BONE_R_WRIST = 10;
const BONE_L_HIP = 11;
const BONE_L_KNEE = 12;
const BONE_L_ANKLE = 13;
const BONE_R_HIP = 14;
const BONE_R_KNEE = 15;
const BONE_R_ANKLE = 16;
const BONE_L_WING_ROOT = 17;
const BONE_L_WING_MID = 18;
const BONE_L_WING_TIP = 19;
const BONE_R_WING_ROOT = 20;
const BONE_R_WING_MID = 21;
const BONE_R_WING_TIP = 22;
const BONE_CAPE_UPPER = 23;
const BONE_CAPE_MID = 24;
const BONE_CAPE_LOWER = 25;

const WING_MOUNT_X = 0.042;
const WING_MOUNT_Y_CHEST = 0.035; // 1.29 + 0.035 = 1.325m world height (flush on upper-mid back)
const WING_MOUNT_Z = -0.105;
const ELF_WING_MOUNT_X = 0.032;
const ELF_WING_MOUNT_Y_CHEST = 0.175; // 0.94 + 0.14 + 0.2 + 0.175 = 1.455m (upper back / shoulder blades of effaura-v1)
const ELF_WING_MOUNT_Z = -0.088;
const WING_MID_DX = 0.34;
const WING_MID_DY = 0.16;
const WING_MID_DZ = -0.01;
const WING_TIP_DX = 0.35;
const WING_TIP_DY = 0.06;

const ARMOR_SET_TIER_RANK: Record<ArmorSetTier, number> = {
  lv1: 1,
  lv10: 2,
  lv20: 3,
  lv30: 4,
  lv40: 5,
  lv50: 6,
  lv75: 7,
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface WeldedGraph {
  canon: Int32Array;
  canonList: number[];
  rowStart: Int32Array;
  neighbors: Int32Array;
  edgeLens?: Float32Array;
}

/**
 * Builds a welded topological vertex adjacency graph (CSR format, zero per-vertex allocations)
 * so UV seams stay seamlessly connected during BFS isolation and harmonic Laplacian weight relaxation.
 */
function buildWeldedGraph(
  posAttr: THREE.BufferAttribute,
  indexAttr: THREE.BufferAttribute,
  includeEdgeLens = false,
): WeldedGraph {
  const n = posAttr.count;
  const keyMap = new Map<number, number>();
  const canon = new Int32Array(n);
  const canonList: number[] = [];

  for (let i = 0; i < n; i++) {
    const qx = Math.round(posAttr.getX(i) * 1e4) + 32768;
    const qy = Math.round(posAttr.getY(i) * 1e4) + 32768;
    const qz = Math.round(posAttr.getZ(i) * 1e4) + 32768;
    const key = (qx * 65536 + qy) * 65536 + qz;
    let c = keyMap.get(key);
    if (c === undefined) {
      c = i;
      keyMap.set(key, i);
      canonList.push(i);
    }
    canon[i] = c;
  }

  const triCount = Math.floor(indexAttr.count / 3);
  const idxArr = indexAttr.array;
  const deg = new Int32Array(n);

  for (let t = 0; t < triCount; t++) {
    const a = canon[idxArr[t * 3]];
    const b = canon[idxArr[t * 3 + 1]];
    const c = canon[idxArr[t * 3 + 2]];
    if (a !== b) {
      deg[a]++;
      deg[b]++;
    }
    if (b !== c) {
      deg[b]++;
      deg[c]++;
    }
    if (c !== a) {
      deg[c]++;
      deg[a]++;
    }
  }

  const rowStart = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    rowStart[i + 1] = rowStart[i] + deg[i];
  }
  const rawNbrs = new Int32Array(rowStart[n]);
  const writePtr = new Int32Array(rowStart);

  for (let t = 0; t < triCount; t++) {
    const a = canon[idxArr[t * 3]];
    const b = canon[idxArr[t * 3 + 1]];
    const c = canon[idxArr[t * 3 + 2]];
    if (a !== b) {
      rawNbrs[writePtr[a]++] = b;
      rawNbrs[writePtr[b]++] = a;
    }
    if (b !== c) {
      rawNbrs[writePtr[b]++] = c;
      rawNbrs[writePtr[c]++] = b;
    }
    if (c !== a) {
      rawNbrs[writePtr[c]++] = a;
      rawNbrs[writePtr[a]++] = c;
    }
  }

  // Deduplicate 1-ring neighbor lists cleanly in-place
  const seenStamp = new Int32Array(n);
  let stamp = 0;
  const cleanRowStart = new Int32Array(n + 1);
  const cleanNbrs = new Int32Array(rawNbrs.length);
  const cleanLens = includeEdgeLens ? new Float32Array(rawNbrs.length) : undefined;
  let outCursor = 0;

  for (let i = 0; i < n; i++) {
    cleanRowStart[i] = outCursor;
    const s = rowStart[i];
    const e = rowStart[i + 1];
    if (e > s) {
      stamp++;
      const ux = includeEdgeLens ? posAttr.getX(i) : 0;
      const uy = includeEdgeLens ? posAttr.getY(i) : 0;
      const uz = includeEdgeLens ? posAttr.getZ(i) : 0;
      for (let p = s; p < e; p++) {
        const nb = rawNbrs[p];
        if (nb !== i && seenStamp[nb] !== stamp) {
          seenStamp[nb] = stamp;
          cleanNbrs[outCursor] = nb;
          if (cleanLens) {
            cleanLens[outCursor] = Math.hypot(
              posAttr.getX(nb) - ux,
              posAttr.getY(nb) - uy,
              posAttr.getZ(nb) - uz,
            );
          }
          outCursor++;
        }
      }
    }
  }
  cleanRowStart[n] = outCursor;

  return {
    canon,
    canonList,
    rowStart: cleanRowStart,
    neighbors: cleanNbrs.subarray(0, outCursor),
    edgeLens: cleanLens ? cleanLens.subarray(0, outCursor) : undefined,
  };
}

function relaxScalarField(
  graph: WeldedGraph,
  field: Float32Array,
  pinned: Uint8Array,
  passes: number,
): void {
  const { canonList, rowStart, neighbors } = graph;
  const next = new Float32Array(field);
  for (let p = 0; p < passes; p++) {
    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      if (pinned[u]) continue;
      const s = rowStart[u];
      const e = rowStart[u + 1];
      if (e <= s) continue;
      let sum = 0;
      for (let k = s; k < e; k++) {
        sum += field[neighbors[k]];
      }
      next[u] = sum / (e - s);
    }
    field.set(next);
  }
}

function relaxMetricScalarField(
  graph: WeldedGraph,
  field: Float32Array,
  pinned: Uint8Array,
  passes: number,
): void {
  const { canonList, rowStart, neighbors, edgeLens } = graph;
  if (!edgeLens) {
    relaxScalarField(graph, field, pinned, passes);
    return;
  }
  for (let p = 0; p < passes; p++) {
    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      if (pinned[u]) continue;
      const s = rowStart[u];
      const e = rowStart[u + 1];
      if (e <= s) continue;
      let wSum = 0;
      let vSum = 0;
      for (let k = s; k < e; k++) {
        const w = 1 / Math.max(edgeLens[k], 0.0005);
        wSum += w;
        vSum += w * field[neighbors[k]];
      }
      if (wSum > 0) field[u] = vSum / wSum;
    }
  }
}

function computeGeodesicDistFromSeeds(
  graph: WeldedGraph,
  seedMask: Uint8Array,
  maxDist: number,
): Float32Array {
  const n = graph.canon.length;
  const dist = new Float32Array(n);
  dist.fill(1e6);
  const inQueue = new Uint8Array(n);
  const q: number[] = [];
  const { canonList, rowStart, neighbors, edgeLens } = graph;
  for (let ci = 0; ci < canonList.length; ci++) {
    const u = canonList[ci];
    if (seedMask[u]) {
      dist[u] = 0;
      q.push(u);
      inQueue[u] = 1;
    }
  }
  let head = 0;
  while (head < q.length) {
    const u = q[head++];
    inQueue[u] = 0;
    const du = dist[u];
    if (du >= maxDist) continue;
    const s = rowStart[u];
    const e = rowStart[u + 1];
    for (let k = s; k < e; k++) {
      const v = neighbors[k];
      const nd = du + (edgeLens ? edgeLens[k] : 0.005);
      if (nd < dist[v] && nd <= maxDist) {
        dist[v] = nd;
        if (!inQueue[v]) {
          q.push(v);
          inQueue[v] = 1;
        }
      }
    }
  }
  return dist;
}

/**
 * Computes a smooth metric geodesic scalar field guaranteeing a minimum surface collar width
 * between pin0 and pin1 seeds, preventing abrupt tearing across anisotropic high-poly meshes.
 */
function solveSafeMetricField(
  graph: WeldedGraph,
  pin0Init: Uint8Array,
  pin1Init: Uint8Array,
  collarMeters: number,
  passes: number,
  pin1DistFactor = 0.65,
): Float32Array {
  const n = graph.canon.length;
  const { canonList } = graph;
  const d0Raw = computeGeodesicDistFromSeeds(graph, pin0Init, collarMeters * 1.4);
  const pin1 = new Uint8Array(n);
  for (let ci = 0; ci < canonList.length; ci++) {
    const u = canonList[ci];
    if (pin1Init[u] && !pin0Init[u] && d0Raw[u] >= collarMeters * pin1DistFactor) {
      pin1[u] = 1;
    }
  }
  const d1 = computeGeodesicDistFromSeeds(graph, pin1, collarMeters * 1.8);
  const pin0 = new Uint8Array(n);
  for (let ci = 0; ci < canonList.length; ci++) {
    const u = canonList[ci];
    if (pin0Init[u] && !pin1[u] && d1[u] >= collarMeters) {
      pin0[u] = 1;
    }
  }
  const d0 = computeGeodesicDistFromSeeds(graph, pin0, collarMeters * 1.8);
  const field = new Float32Array(n);
  const pinned = new Uint8Array(n);
  for (let ci = 0; ci < canonList.length; ci++) {
    const u = canonList[ci];
    if (pin1[u]) {
      field[u] = 1;
      pinned[u] = 1;
    } else if (pin0[u]) {
      field[u] = 0;
      pinned[u] = 1;
    } else {
      const a = d0[u];
      const b = d1[u];
      if (a >= 1e5 && b >= 1e5) field[u] = 0;
      else if (b >= 1e5) field[u] = 0;
      else if (a >= 1e5) field[u] = 1;
      else field[u] = THREE.MathUtils.clamp(a / Math.max(1e-4, a + b), 0, 1);
    }
  }
  relaxMetricScalarField(graph, field, pinned, passes);
  return field;
}

interface PreparedHeroMasks {
  armWeights: Float32Array;
  legWeights: Float32Array;
  graph: WeldedGraph;
}

/**
 * Computes exact topological arm separation below y = 1.24 for `hero-v2.glb`
 * plus harmonic shoulder & tunic-leg transitions so limbs never drag torso/hips.
 */
function computeHeroHarmonicMasks(geometry: THREE.BufferGeometry): PreparedHeroMasks | null {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const indexAttr = geometry.getIndex();
  if (!indexAttr) return null;

  const count = posAttr.count;
  const graph = buildWeldedGraph(posAttr, indexAttr);
  const { canon, canonList, rowStart, neighbors } = graph;

  const armMask = new Float32Array(count);
  const pinArm = new Uint8Array(count);
  const vis = new Uint8Array(count);
  const queue = new Int32Array(canonList.length);
  let qHead = 0;
  let qTail = 0;

  for (let i = 0; i < count; i++) {
    const ax = Math.abs(posAttr.getX(i));
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    if (ax > 0.27 && y >= 0.78 && y <= 0.92 && z > -0.065) {
      const c = canon[i];
      if (!vis[c]) {
        vis[c] = 1;
        queue[qTail++] = c;
      }
    }
  }

  while (qHead < qTail) {
    const u = queue[qHead++];
    armMask[u] = 1.0;
    const s = rowStart[u];
    const e = rowStart[u + 1];
    for (let k = s; k < e; k++) {
      const v = neighbors[k];
      if (
        !vis[v] &&
        posAttr.getY(v) < 1.24 &&
        posAttr.getZ(v) > -0.145 &&
        Math.abs(posAttr.getX(v)) >= 0.205
      ) {
        vis[v] = 1;
        queue[qTail++] = v;
      }
    }
  }

  const centerBridgeVert = new Uint8Array(count);
  const triCount = Math.floor(indexAttr.count / 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr.getX(t * 3);
    const i1 = indexAttr.getX(t * 3 + 1);
    const i2 = indexAttr.getX(t * 3 + 2);
    if (armMask[canon[i0]] > 0.35 || armMask[canon[i1]] > 0.35 || armMask[canon[i2]] > 0.35) continue;
    const minX = Math.min(posAttr.getX(i0), posAttr.getX(i1), posAttr.getX(i2));
    const maxX = Math.max(posAttr.getX(i0), posAttr.getX(i1), posAttr.getX(i2));
    const minY = Math.min(posAttr.getY(i0), posAttr.getY(i1), posAttr.getY(i2));
    if (minY < 0.91 && minX <= 0.004 && maxX >= -0.004) {
      centerBridgeVert[canon[i0]] = 1;
      centerBridgeVert[canon[i1]] = 1;
      centerBridgeVert[canon[i2]] = 1;
    }
  }

  const legMask = new Float32Array(count);
  const pinLeg = new Uint8Array(count);

  for (let ci = 0; ci < canonList.length; ci++) {
    const u = canonList[ci];
    const y = posAttr.getY(u);
    const z = posAttr.getZ(u);
    const ax = Math.abs(posAttr.getX(u));

    if (y < 1.18 || z <= -0.165) {
      pinArm[u] = 1;
    } else if (y < 1.24 && armMask[u] < 0.5) {
      armMask[u] = 0;
      pinArm[u] = 1;
    } else if (ax <= 0.165 || y >= 1.56) {
      armMask[u] = 0;
      pinArm[u] = 1;
    } else if (ax >= 0.248 && y < 1.44 && z > -0.12) {
      armMask[u] = 1;
      pinArm[u] = 1;
    } else if (y >= 1.24) {
      const zGuard = smoothstep(-0.165, -0.055, z);
      armMask[u] = smoothstep(0.180, 0.242, ax) * (1 - smoothstep(1.42, 1.56, y)) * zGuard;
    }

    if (
      y >= 0.88 ||
      centerBridgeVert[u] ||
      armMask[u] > 0.35 ||
      (y >= 0.52 && (ax >= 0.265 || z <= -0.175))
    ) {
      legMask[u] = 0;
      pinLeg[u] = 1;
    } else if (y <= 0.56 && ax >= 0.010 && ax <= 0.255 && z >= -0.19) {
      legMask[u] = 1;
      pinLeg[u] = 1;
    } else {
      const wCenter = (1 - smoothstep(0.018, 0.068, ax)) * smoothstep(0.54, 0.72, y);
      const wOuterSkirt = smoothstep(0.215, 0.265, ax) * smoothstep(0.52, 0.68, y);
      const wRearHip = smoothstep(-0.12, -0.175, z) * smoothstep(0.52, 0.72, y);
      const wPel = Math.max(wCenter, smoothstep(0.68, 0.88, y), wOuterSkirt, wRearHip);
      legMask[u] = Math.max(0, 1 - wPel);
    }
  }

  relaxScalarField(graph, armMask, pinArm, 24);
  relaxScalarField(graph, legMask, pinLeg, 26);

  const armWeights = new Float32Array(count);
  const legWeights = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const c = canon[i];
    armWeights[i] = armMask[c];
    legWeights[i] = legMask[c];
  }

  return { armWeights, legWeights, graph };
}

/**
 * Pronates T-pose armor forearms/wrists (`+84°` around X) before arm lowering so after
 * the rigid arm drop in `prepareFullBodyGeometry`, palms face cleanly inward (`∓X`) with
 * thumbs forward (`+Z`) — ready for unified anatomical multi-joint grip sculpting.
 */
function curlTPoseArmorFists(geometry: THREE.BufferGeometry): {
  wristY: number;
  wristZ: number;
} {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const count = posAttr.count;

  let globalWristYSum = 0;
  let globalWristZSum = 0;
  let globalWristCnt = 0;

  for (const sign of [-1, 1] as const) {
    let absXMax = 0;
    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i);
      if (x * sign <= 0.72) continue;
      const ax = Math.abs(x);
      if (ax > absXMax) absXMax = ax;
    }
    if (absXMax < 0.84) continue;

    let wristYSum = 0;
    let wristZSum = 0;
    let wristCnt = 0;
    for (let i = 0; i < count; i++) {
      const ax = posAttr.getX(i) * sign;
      if (ax >= absXMax - 0.24 && ax <= absXMax - 0.145) {
        wristYSum += posAttr.getY(i);
        wristZSum += posAttr.getZ(i);
        wristCnt++;
      }
    }
    if (wristCnt === 0) continue;

    const wristY = wristYSum / wristCnt;
    const wristZ = wristZSum / wristCnt;
    globalWristYSum += wristY;
    globalWristZSum += wristZ;
    globalWristCnt++;

    // Smoothly pronate forearm/wrist by +84 deg around X-axis so palms face inward (∓X) & thumbs forward (+Z) after arm drop
    const pronAngle = (84 * Math.PI) / 180;
    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i);
      const ax = x * sign;
      if (ax <= 0.48) continue;

      const pronT = smoothstep(0.48, 0.72, ax);
      if (pronT <= 0.0005) continue;

      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const thetaX = pronAngle * pronT;
      const cosX = Math.cos(thetaX);
      const sinX = Math.sin(thetaX);
      const dy = y - wristY;
      const dz = z - wristZ;
      posAttr.setXYZ(i, x, wristY + dy * cosX - dz * sinX, wristZ + dy * sinX + dz * cosX);

      if (normAttr) {
        const nx = normAttr.getX(i);
        const ny = normAttr.getY(i);
        const nz = normAttr.getZ(i);
        const rny = ny * cosX - nz * sinX;
        const rnz = ny * sinX + nz * cosX;
        const nLen = Math.hypot(nx, rny, rnz) || 1;
        normAttr.setXYZ(i, nx / nLen, rny / nLen, rnz / nLen);
      }
    }
  }

  return {
    wristY: globalWristCnt > 0 ? globalWristYSum / globalWristCnt : 1.46,
    wristZ: globalWristCnt > 0 ? globalWristZSum / globalWristCnt : 0.0,
  };
}

interface AnatomicalGripOptions {
  /** Armored gauntlets have thicker dorsal plating & slightly wider grip radius */
  isArmoredGauntlet?: boolean;
  /** Minimum Z filter for detached aura-v1 hands so coat hems aren't touched */
  minZFilter?: number;
  /** Minimum |x| filter when armWeights is omitted (e.g., aura-v1) */
  minAbsXFilter?: number;
  /** Measure returned socket from the deformed curled-fist cavity centroid instead of upper knuckle hinge */
  measureCurledFistCenter?: boolean;
}

/**
 * Unified, volume-preserving anatomical 5-finger + opposing thumb grip sculptor for ANY
 * character geometry in canonical hanging rest pose (palm inward `∓X`, knuckles outward `±X`,
 * thumb forward `+Z`, fingers extending `-Y`).
 *
 *  - Wraps all 4 fingers smoothly along exact C1 arc-length cylinder kinematics (MCP -> PIP -> DIP)
 *    preserving full perpendicular finger/knuckle thickness with zero pinching or self-intersection.
 *  - Isolates & opposes the thumb cleanly over the radial/upper side of the weapon handle so all
 *    5 fingers enclose the leather riser / sword hilt / magic staff shaft seamlessly.
 *  - Measures and returns the exact wrist-bone-local palm grip socket `(left, right)` for this model
 *    so weapons attach to the exact interior center of the curled hand with zero floating or clipping.
 */
function sculptAnatomicalHandGrip(
  geometry: THREE.BufferGeometry,
  armWeights: Float32Array | null,
  options: AnatomicalGripOptions = {},
): HandGripSockets | undefined {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const count = posAttr.count;
  const isArmored = Boolean(options.isArmoredGauntlet);
  const minZFilter = options.minZFilter ?? -0.18;
  const minAbsXFilter = options.minAbsXFilter ?? 0.145;

  let leftSocket: [number, number, number] | null = null;
  let rightSocket: [number, number, number] | null = null;

  for (const sign of [-1, 1] as const) {
    // 1. Locate this side's hand/wrist vertices and measure fingertip extent + anatomical wrist neck
    let minHandY = Infinity;
    let maxHandY = -Infinity;
    let handVertCount = 0;

    for (let i = 0; i < count; i++) {
      if (armWeights && armWeights[i] < 0.72) continue;
      const x = posAttr.getX(i);
      const xs = x * sign;
      if (xs < minAbsXFilter) continue;
      const y = posAttr.getY(i);
      if (y < 0.62 || y > 0.94) continue;
      const z = posAttr.getZ(i);
      if (z < minZFilter) continue;

      handVertCount++;
      if (y < minHandY) minHandY = y;
      if (y > maxHandY) maxHandY = y;
    }

    // Reject fingerless sleeve/cuff sub-meshes so pickSocketsFromParts finds the true bare/armored hand
    if (handVertCount < 24 || !Number.isFinite(minHandY) || minHandY > 0.848) {
      continue;
    }

    // Scan horizontal Y slices upward from fingertips to find the widest knuckle pad vs narrowest wrist neck
    const sliceCount = 12;
    const scanLo = Math.max(minHandY + 0.025, 0.74);
    const scanHi = Math.min(maxHandY, 0.908);
    let widestChord = -1;
    let widestChordY = Math.min(0.84, minHandY + 0.085);
    let narrowWristChord = Infinity;
    let detectedWristY = 0.868;

    if (scanHi > scanLo + 0.025) {
      for (let s = 0; s < sliceCount; s++) {
        const y0 = scanLo + ((scanHi - scanLo) * s) / sliceCount;
        const y1 = scanLo + ((scanHi - scanLo) * (s + 1)) / sliceCount;
        let sMinZ = Infinity;
        let sMaxZ = -Infinity;
        let sCnt = 0;
        for (let i = 0; i < count; i++) {
          if (armWeights && armWeights[i] < 0.72) continue;
          const xs = posAttr.getX(i) * sign;
          if (xs < minAbsXFilter) continue;
          const y = posAttr.getY(i);
          if (y < y0 || y > y1) continue;
          const z = posAttr.getZ(i);
          if (z < minZFilter) continue;
          if (z < sMinZ) sMinZ = z;
          if (z > sMaxZ) sMaxZ = z;
          sCnt++;
        }
        if (sCnt < 3 || sMaxZ <= sMinZ) continue;
        const chord = sMaxZ - sMinZ;
        const midY = (y0 + y1) * 0.5;
        if (midY <= 0.855 && chord > widestChord) {
          widestChord = chord;
          widestChordY = midY;
        }
        if (midY >= 0.845 && chord < narrowWristChord) {
          narrowWristChord = chord;
          detectedWristY = midY;
        }
      }
    }

    const estWristY = THREE.MathUtils.clamp(detectedWristY, 0.845, 0.905);
    const totalHandDrop = estWristY - minHandY;
    if (totalHandDrop < 0.052) {
      continue;
    }

    // Detect whether the model's source hand is already tightly clenched (e.g. aura-v1) vs open/relaxed female or gauntleted hands
    const isAlreadyCurled = totalHandDrop < 0.068;
    const fingerLen = isAlreadyCurled
      ? THREE.MathUtils.clamp(totalHandDrop * 0.62, 0.038, 0.068)
      : THREE.MathUtils.clamp(totalHandDrop * 0.56, 0.058, 0.104);
    const knuckleY = THREE.MathUtils.clamp(
      widestChord > 0.035 ? widestChordY * 0.35 + (minHandY + fingerLen) * 0.65 : minHandY + fingerLen,
      0.752,
      0.860,
    );

    // 2. Measure true metacarpal palm cross-section (strictly below wrist/gauntlet cuffs) + resting finger inner boundary
    let palmOuterX = -Infinity;
    let palmInnerX = Infinity;
    let palmMinZ = Infinity;
    let palmMaxZ = -Infinity;
    let palmZSum = 0;
    let palmCnt = 0;
    const palmBandLo = knuckleY - 0.004;
    const palmBandHi = Math.min(estWristY - 0.012, knuckleY + 0.030);

    for (let i = 0; i < count; i++) {
      if (armWeights && armWeights[i] < 0.72) continue;
      const x = posAttr.getX(i);
      const xs = x * sign;
      if (xs < minAbsXFilter) continue;
      const y = posAttr.getY(i);
      if (y < palmBandLo || y > palmBandHi) continue;
      const z = posAttr.getZ(i);
      if (z < minZFilter) continue;

      if (xs > palmOuterX) palmOuterX = xs;
      if (xs < palmInnerX) palmInnerX = xs;
      if (z < palmMinZ) palmMinZ = z;
      if (z > palmMaxZ) palmMaxZ = z;
      palmZSum += z;
      palmCnt++;
    }

    if (palmCnt < 6 || !Number.isFinite(palmOuterX) || !Number.isFinite(palmInnerX)) {
      continue;
    }

    const wrapStartY = knuckleY + 0.008;
    let fingerInnerX = Infinity;
    for (let i = 0; i < count; i++) {
      if (armWeights && armWeights[i] < 0.72) continue;
      const xs = posAttr.getX(i) * sign;
      if (xs < minAbsXFilter) continue;
      const y = posAttr.getY(i);
      if (y < minHandY - 0.005 || y >= wrapStartY) continue;
      const z = posAttr.getZ(i);
      if (z < minZFilter) continue;
      if (xs < fingerInnerX) fingerInnerX = xs;
    }
    const effectiveFingerInnerX = Number.isFinite(fingerInnerX)
      ? THREE.MathUtils.clamp(fingerInnerX, palmInnerX - 0.024, palmInnerX + 0.012)
      : palmInnerX;

    const palmMidZ = palmZSum / palmCnt;
    const handThickness = THREE.MathUtils.clamp(palmOuterX - palmInnerX, 0.022, 0.052);

    // Anatomical weapon clearance radius so palmar skin kisses handle cleanly without squashing finger volume
    const weaponClearanceR = isArmored ? 0.0205 : 0.0185;
    const fingerCurlSpan = Math.max(0.048, wrapStartY - minHandY);
    const wrapCx = sign * (palmInnerX - weaponClearanceR * 0.88);
    const wrapCy = wrapStartY;
    const openCurlScale = THREE.MathUtils.clamp((totalHandDrop - 0.068) / 0.032, 0, 1);
    const thetaMax = isAlreadyCurled
      ? 2.02
      : isArmored
        ? THREE.MathUtils.lerp(2.58, 2.78, openCurlScale)
        : THREE.MathUtils.lerp(2.74, 2.96, openCurlScale);
    const thumbWrapRad = isAlreadyCurled
      ? 0.42
      : isArmored
        ? THREE.MathUtils.lerp(0.58, 0.72, openCurlScale)
        : THREE.MathUtils.lerp(0.64, 0.80, openCurlScale);
    const minMedialX = Math.max(0.085, palmInnerX - weaponClearanceR * 2.8);

    // 3. Apply clean, non-overlapping 4-finger cylinder wrap + opposing 2-axis thumb lock
    const thumbPivotX = sign * Math.max(minAbsXFilter, palmInnerX + handThickness * 0.18);
    const thumbPivotY = knuckleY + 0.018;
    const thumbZLo = palmMidZ + Math.max(0.016, (palmMaxZ - palmMidZ) * 0.44);
    const thumbZHi = Math.max(thumbZLo + 0.016, palmMaxZ - 0.004);
    const thumbPivotZ = thumbZLo;
    const thumbReachMaxZ = Math.max(thumbZHi + 0.018, palmMaxZ);

    for (let i = 0; i < count; i++) {
      const aWeight = armWeights ? armWeights[i] : 1.0;
      if (aWeight < 0.72) continue;

      const x0 = posAttr.getX(i);
      const xs = x0 * sign;
      if (xs < minAbsXFilter) continue;
      const y0 = posAttr.getY(i);
      if (y0 < minHandY - 0.015 || y0 > estWristY - 0.006) continue;
      const z0 = posAttr.getZ(i);
      if (z0 < minZFilter) continue;

      const nx0 = normAttr ? normAttr.getX(i) : 0;
      const ny0 = normAttr ? normAttr.getY(i) : 0;
      const nz0 = normAttr ? normAttr.getZ(i) : 1;

      const handBlend = armWeights ? smoothstep(0.72, 0.92, aWeight) : 1.0;

      // Isolate ONLY the anterior radial thumb above knuckleY - 0.018 so index finger never twists
      const thumbZMask = smoothstep(thumbZLo, thumbZHi, z0);
      const thumbYMask =
        smoothstep(estWristY - 0.008, estWristY - 0.026, y0) *
        smoothstep(knuckleY - 0.018, knuckleY + 0.004, y0);
      const thumbMask = thumbZMask * thumbYMask * handBlend;
      const fingerMask = y0 < wrapStartY ? Math.max(0, handBlend - thumbMask) : 0;

      // Compute independent target positions from (x0, y0, z0) so thumb & fingers never double-deform
      let tx = x0;
      let ty = y0;
      let tz = z0;
      let tnx = nx0;
      let tny = ny0;
      let tnz = nz0;

      if (thumbMask > 0.001) {
        const tProg = smoothstep(thumbPivotZ, thumbReachMaxZ, z0);
        if (tProg > 0.001) {
          // 1) Adduct thumb smoothly inward toward the handle (-sign * X) around Y
          const thYaw = -sign * thumbWrapRad * tProg;
          const cosT = Math.cos(thYaw);
          const sinT = Math.sin(thYaw);
          const dtx = x0 - thumbPivotX;
          const dtz = z0 - thumbPivotZ;
          tx = thumbPivotX + dtx * cosT + dtz * sinT;
          tz = thumbPivotZ - dtx * sinT + dtz * cosT;

          // 2) Smooth palmar pitch downward around X so thumb pad closes naturally over the radial grip/index
          const thPitch = (isAlreadyCurled ? 0.18 : 0.34) * tProg;
          const cosP = Math.cos(thPitch);
          const sinP = Math.sin(thPitch);
          const pdy = y0 - thumbPivotY;
          const pdz = tz - thumbPivotZ;
          ty = thumbPivotY + pdy * cosP - pdz * sinP;
          tz = thumbPivotZ + pdy * sinP + pdz * cosP;

          // Gently prevent thumb pad clipping inside the grip cylinder
          const dxGrip = tx - wrapCx;
          const dyGrip = ty - wrapCy;
          const distGrip = Math.hypot(dxGrip, dyGrip);
          const minThumbR = weaponClearanceR * 1.03;
          if (distGrip > 0.0001 && distGrip < minThumbR) {
            const push = (minThumbR - distGrip) * tProg;
            tx += (dxGrip / distGrip) * push;
            ty += (dyGrip / distGrip) * push;
          }

          if (normAttr) {
            const yawNx = nx0 * cosT + nz0 * sinT;
            const yawNz = -nx0 * sinT + nz0 * cosT;
            const pNy = ny0 * cosP - yawNz * sinP;
            const pNz = ny0 * sinP + yawNz * cosP;
            const nLen = Math.hypot(yawNx, pNy, pNz) || 1;
            tnx = yawNx / nLen;
            tny = pNy / nLen;
            tnz = pNz / nLen;
          }
        }
      }

      let fx = x0;
      let fy = y0;
      let fnx = nx0;
      let fny = ny0;
      let fnz = nz0;

      if (fingerMask > 0.001) {
        const s = wrapStartY - y0;
        const u = THREE.MathUtils.clamp(s / fingerCurlSpan, 0, 1.0);
        // Subtle anatomical cascade: pinky (-Z) curls slightly tighter than index (+Z)
        const zCascade = THREE.MathUtils.lerp(1.03, 0.97, smoothstep(palmMinZ, palmMaxZ, z0));
        const theta = Math.min(thetaMax, u * thetaMax * zCascade);

        // Exact C0 identity at u = 0 (y0 = wrapStartY), smoothly transitioning into full-volume cylinder wrap
        const rRaw = Math.max(0.004, xs - wrapCx * sign);
        const localInnerX = THREE.MathUtils.lerp(palmInnerX, effectiveFingerInnerX, smoothstep(0.0, 0.35, u));
        const fingerThickDepth = Math.max(0, xs - localInnerX);
        const taper = THREE.MathUtils.lerp(1.0, 0.78, smoothstep(0.18, 1.0, u));
        const dorsalWeight = smoothstep(handThickness * 0.25, handThickness * 0.85, fingerThickDepth);
        const mcpRidge = Math.exp(-Math.pow((theta - 0.36) / 0.24, 2));
        const pipRidge = Math.exp(-Math.pow((theta - 1.48) / 0.28, 2));
        const dipRidge = Math.exp(-Math.pow((theta - 2.38) / 0.26, 2));
        const jointContour = 0.0014 * dorsalWeight * (mcpRidge + 0.85 * pipRidge + 0.55 * dipRidge);

        const rTarget = weaponClearanceR + fingerThickDepth * taper + jointContour;
        const r = THREE.MathUtils.lerp(rRaw, rTarget, smoothstep(0.0, 0.18, u));
        const cosA = Math.cos(theta);
        const sinA = Math.sin(theta);

        let wx = wrapCx + sign * r * cosA;
        const wy = wrapCy - r * sinA;
        if (wx * sign < minMedialX) {
          wx = sign * minMedialX;
        }
        fx = wx;
        fy = wy;

        if (normAttr) {
          const rotN = -sign * theta;
          const cn = Math.cos(rotN);
          const sn = Math.sin(rotN);
          const rnx = nx0 * cn - ny0 * sn;
          const rny = nx0 * sn + ny0 * cn;
          const nLen = Math.hypot(rnx, rny, nz0) || 1;
          fnx = rnx / nLen;
          fny = rny / nLen;
          fnz = nz0 / nLen;
        }
      }

      const outX = x0 + thumbMask * (tx - x0) + fingerMask * (fx - x0);
      const outY = y0 + thumbMask * (ty - y0) + fingerMask * (fy - y0);
      const outZ = z0 + thumbMask * (tz - z0);
      posAttr.setXYZ(i, outX, outY, outZ);

      if (normAttr) {
        const outNx = nx0 + thumbMask * (tnx - nx0) + fingerMask * (fnx - nx0);
        const outNy = ny0 + thumbMask * (tny - ny0) + fingerMask * (fny - ny0);
        const outNz = nz0 + thumbMask * (tnz - nz0) + fingerMask * (fnz - nz0);
        const oLen = Math.hypot(outNx, outNy, outNz) || 1;
        normAttr.setXYZ(i, outNx / oLen, outNy / oLen, outNz / oLen);
      }
    }

    // 4. Record exact wrist-bone-local palm grip pocket centroid for this model
    let socketWorldX = wrapCx;
    let socketWorldY = wrapCy;
    let socketWorldZ = palmMidZ + 0.004;

    if (options.measureCurledFistCenter) {
      let fMinX = Infinity;
      let fMaxX = -Infinity;
      let fMinY = Infinity;
      let fMaxY = -Infinity;
      let fMinZ = Infinity;
      let fMaxZ = -Infinity;
      let fCount = 0;
      for (let i = 0; i < count; i++) {
        if (armWeights && armWeights[i] < 0.72) continue;
        const px = posAttr.getX(i);
        const py = posAttr.getY(i);
        const pz = posAttr.getZ(i);
        if (px * sign < minAbsXFilter) continue;
        if (py >= wrapStartY || py < minHandY - 0.015) continue;
        if (pz < minZFilter) continue;
        if (pz >= thumbZLo && py >= knuckleY - 0.018) continue;
        if (px < fMinX) fMinX = px;
        if (px > fMaxX) fMaxX = px;
        if (py < fMinY) fMinY = py;
        if (py > fMaxY) fMaxY = py;
        if (pz < fMinZ) fMinZ = pz;
        if (pz > fMaxZ) fMaxZ = pz;
        fCount++;
      }
      if (fCount >= 16 && Number.isFinite(fMinX) && Number.isFinite(fMinY)) {
        socketWorldX = (fMinX + fMaxX) * 0.5;
        socketWorldY = (fMinY + fMaxY) * 0.5;
        socketWorldZ = (fMinZ + fMaxZ) * 0.5;
      }
    }

    const sockX = THREE.MathUtils.clamp(socketWorldX - sign * CANONICAL_WRIST_ABS_X, -0.11, 0.11);
    const sockY = THREE.MathUtils.clamp(socketWorldY - CANONICAL_WRIST_Y, -0.12, 0.05);
    const sockZ = THREE.MathUtils.clamp(socketWorldZ - CANONICAL_WRIST_Z, -0.06, 0.14);
    if (sign < 0) {
      leftSocket = [sockX, sockY, sockZ];
    } else {
      rightSocket = [sockX, sockY, sockZ];
    }
  }

  if (!leftSocket && !rightSocket) return undefined;
  return {
    left: leftSocket ?? (rightSocket ? [-rightSocket[0], rightSocket[1], rightSocket[2]] : DEFAULT_HAND_GRIP_SOCKETS.left),
    right: rightSocket ?? (leftSocket ? [-leftSocket[0], leftSocket[1], leftSocket[2]] : DEFAULT_HAND_GRIP_SOCKETS.right),
  };
}

/**
 * Normalizes `hero-v2.glb` hanging arms & sculpts anatomically accurate weapon-gripping fists
 * using exact topological arm weights so zero tunic/hip vertices are ever stretched or twisted.
 */
function curlStandingHeroFists(
  geometry: THREE.BufferGeometry,
  armWeights: Float32Array,
): HandGripSockets | undefined {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const count = posAttr.count;

  const shPivotX = 0.24;
  const shPivotY = 1.46;
  const adductRad = (3.4 * Math.PI) / 180;

  // Pass 1: Gently tuck hero-v2's hanging arms INWARD (`-sign`) around shoulder pivots so palms center at |x| ~ 0.244
  for (let i = 0; i < count; i++) {
    const armBlend = armWeights[i];
    if (armBlend <= 0.0005) continue;

    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const sign = x >= 0 ? 1 : -1;
    const upperFade = y > 1.24 ? smoothstep(1.50, 1.24, y) : 1.0;
    const thetaZ = -sign * adductRad * armBlend * upperFade;
    const cosZ = Math.cos(thetaZ);
    const sinZ = Math.sin(thetaZ);
    const px = sign * shPivotX;
    const dx = x - px;
    const dy = y - shPivotY;
    posAttr.setXYZ(i, px + dx * cosZ - dy * sinZ, shPivotY + dx * sinZ + dy * cosZ, z);

    if (normAttr) {
      const nx = normAttr.getX(i);
      const ny = normAttr.getY(i);
      const nz = normAttr.getZ(i);
      const rnx = nx * cosZ - ny * sinZ;
      const rny = nx * sinZ + ny * cosZ;
      const nLen = Math.hypot(rnx, rny, nz) || 1;
      normAttr.setXYZ(i, rnx / nLen, rny / nLen, nz / nLen);
    }
  }

  // Pass 2: hero-v2.glb already has a sculpted closed fist with opposing thumb.
  // Measure the exact natural thumb-palm hollow centroid directly instead of crushing the fist
  // (which previously mistook the thumb for the inner palm wall and shifted the sword 5cm medially).
  let leftSocket: [number, number, number] | null = null;
  let rightSocket: [number, number, number] | null = null;
  for (const sign of [-1, 1] as const) {
    let minAbsX = Infinity;
    let maxAbsX = -Infinity;
    let zSum = 0;
    let zCnt = 0;
    for (let i = 0; i < count; i++) {
      if (armWeights[i] < 0.72) continue;
      const xs = posAttr.getX(i) * sign;
      const py = posAttr.getY(i);
      if (xs < 0.19 || py < 0.81 || py > 0.865) continue;
      if (xs < minAbsX) minAbsX = xs;
      if (xs > maxAbsX) maxAbsX = xs;
      zSum += posAttr.getZ(i);
      zCnt++;
    }
    if (zCnt < 16 || !Number.isFinite(minAbsX) || !Number.isFinite(maxAbsX)) continue;
    const splitX = (minAbsX + maxAbsX) * 0.48;
    let thumbOuterX = -Infinity;
    let palmInnerX = Infinity;
    let holeYLo = Infinity;
    let holeYHi = -Infinity;
    for (let i = 0; i < count; i++) {
      if (armWeights[i] < 0.72) continue;
      const xs = posAttr.getX(i) * sign;
      const py = posAttr.getY(i);
      if (xs < 0.19 || py < 0.83 || py > 0.865) continue;
      if (xs < splitX) {
        if (xs > thumbOuterX) thumbOuterX = xs;
      } else {
        if (xs < palmInnerX) palmInnerX = xs;
      }
      if (py < holeYLo) holeYLo = py;
      if (py > holeYHi) holeYHi = py;
    }
    const holeAbsX =
      Number.isFinite(thumbOuterX) && Number.isFinite(palmInnerX)
        ? (thumbOuterX + palmInnerX) * 0.5
        : (minAbsX + maxAbsX) * 0.5;
    const holeY =
      Number.isFinite(holeYLo) && Number.isFinite(holeYHi) ? (holeYLo + holeYHi) * 0.5 - 0.007 : 0.840;
    const holeZ = zSum / zCnt;
    const sock: [number, number, number] = [
      THREE.MathUtils.clamp(sign * holeAbsX - sign * CANONICAL_WRIST_ABS_X, -0.06, 0.06),
      THREE.MathUtils.clamp(holeY - CANONICAL_WRIST_Y, -0.06, 0.04),
      THREE.MathUtils.clamp(holeZ - CANONICAL_WRIST_Z, -0.04, 0.08),
    ];
    if (sign < 0) leftSocket = sock;
    else rightSocket = sock;
  }
  if (!leftSocket && !rightSocket) {
    return {
      left: [-0.003, -0.005, 0.010],
      right: [0.003, -0.005, 0.010],
    };
  }
  return {
    left: leftSocket ?? [-rightSocket![0], rightSocket![1], rightSocket![2]],
    right: rightSocket ?? [-leftSocket![0], leftSocket![1], leftSocket![2]],
  };
}

/**
 * Separates the ~100 geodesic min-cut contact triangles where `aura-v1.glb`'s sculpted hands graze
 * the hip/coat hem below y = 1.22 (so arms/wrists can flex freely without pulling belt/coat 15+ cm),
 * and gently curls fingertips into closed weapon-gripping fists.
 */
function prepareAuraBodyGeometry(geometry: THREE.BufferGeometry): HandGripSockets | undefined {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const indexAttr = geometry.getIndex();
  const count = posAttr.count;

  if (indexAttr) {
    const graph = buildWeldedGraph(posAttr, indexAttr);
    const { canon, rowStart, neighbors } = graph;
    const label = new Int8Array(count); // 1 = arm core, 2 = torso/coat core
    const queue = new Int32Array(count);
    let qHead = 0;
    let qTail = 0;

    for (let i = 0; i < count; i++) {
      const c = canon[i];
      if (label[c] !== 0) continue;
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const ax = Math.abs(x);
      if (y >= 0.82 && y <= 1.38 && ax >= 0.265 && z >= (y < 0.94 ? 0.04 : -0.05)) {
        label[c] = 1;
        queue[qTail++] = c;
      } else if (y < 1.22 && (ax <= 0.185 || y <= 0.76 || (y < 0.94 && z <= 0.01))) {
        label[c] = 2;
        queue[qTail++] = c;
      }
    }

    while (qHead < qTail) {
      const u = queue[qHead++];
      const lu = label[u];
      const s = rowStart[u];
      const e = rowStart[u + 1];
      for (let k = s; k < e; k++) {
        const v = neighbors[k];
        if (label[v] === 0 && posAttr.getY(v) < 1.22) {
          label[v] = lu;
          queue[qTail++] = v;
        }
      }
    }

    const triCount = Math.floor(indexAttr.count / 3);
    const srcIdx = indexAttr.array;
    const kept: number[] = [];
    for (let t = 0; t < triCount; t++) {
      const a = srcIdx[t * 3];
      const b = srcIdx[t * 3 + 1];
      const c = srcIdx[t * 3 + 2];
      const maxY = Math.max(posAttr.getY(a), posAttr.getY(b), posAttr.getY(c));
      if (maxY < 1.22) {
        const la = label[canon[a]];
        const lb = label[canon[b]];
        const lc = label[canon[c]];
        const hasArm = la === 1 || lb === 1 || lc === 1;
        const hasTorso = la === 2 || lb === 2 || lc === 2;
        if (hasArm && hasTorso) {
          continue;
        }
      }
      kept.push(a, b, c);
    }

    if (kept.length !== srcIdx.length) {
      geometry.setIndex(kept);
    }
  }

  const handSockets = sculptAnatomicalHandGrip(geometry, null, {
    isArmoredGauntlet: true,
    minAbsXFilter: 0.192,
    minZFilter: 0.036,
  });

  posAttr.needsUpdate = true;
  if (normAttr) normAttr.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return handSockets;
}

interface PreparedArmorData {
  armMask: Uint8Array;
  armWeights: Float32Array;
  handSockets?: HandGripSockets;
  metricGraph?: WeldedGraph;
  isLv75Metric?: boolean;
}

/**
 * Normalizes hero-v2 & T-pose setlv*-v1 full-body GLBs into canonical standing pose:
 *  - Normalizes height uniformly to 1.903m with soles flush at y = 0 (never stretches proportions)
 *  - Pronates & drops extended T-pose arms rigidly, then sculpts anatomically accurate 5-finger
 *    + opposing thumb weapon grips and measures exact wrist-local palm sockets.
 */
function prepareFullBodyGeometry(
  geometry: THREE.BufferGeometry,
  rotateTPoseArms: boolean,
): { heroMasks?: PreparedHeroMasks; armorData?: PreparedArmorData; handSockets?: HandGripSockets } {
  geometry.computeBoundingBox();
  const rawBox = geometry.boundingBox;
  if (rawBox && !rawBox.isEmpty()) {
    const rawSize = new THREE.Vector3();
    const rawCenter = new THREE.Vector3();
    rawBox.getSize(rawSize);
    rawBox.getCenter(rawCenter);
    const uniformScale = Math.abs(rawSize.y - 1.903) > 0.025 ? 1.903 / Math.max(0.25, rawSize.y) : 1.0;
    const normMat = new THREE.Matrix4()
      .makeTranslation(-rawCenter.x * uniformScale, -rawBox.min.y * uniformScale, -rawCenter.z * uniformScale)
      .multiply(new THREE.Matrix4().makeScale(uniformScale, uniformScale, uniformScale));
    geometry.applyMatrix4(normMat);
  } else {
    geometry.translate(0, 0.952, 0);
  }

  if (!rotateTPoseArms) {
    const heroMasks = computeHeroHarmonicMasks(geometry) ?? undefined;
    let handSockets: HandGripSockets | undefined;
    if (heroMasks) {
      handSockets = curlStandingHeroFists(geometry, heroMasks.armWeights);
    }
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    posAttr.needsUpdate = true;
    if (normAttr) normAttr.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return { heroMasks, handSockets };
  }

  const { wristY, wristZ } = curlTPoseArmorFists(geometry);

  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const indexAttr = geometry.getIndex();
  const count = posAttr.count;
  const armMask = new Uint8Array(count);
  const armWeights = new Float32Array(count);

  if (indexAttr) {
    const graph = buildWeldedGraph(posAttr, indexAttr);
    const { canon, canonList, rowStart, neighbors } = graph;

    const isTopoArm = new Uint8Array(count);
    const queue = new Int32Array(canonList.length);
    let qHead = 0;
    let qTail = 0;

    for (let i = 0; i < count; i++) {
      const ax = Math.abs(posAttr.getX(i));
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      if (ax > 0.62 && y >= 1.16 && y <= 1.58 && z > -0.18) {
        const c = canon[i];
        if (!isTopoArm[c]) {
          isTopoArm[c] = 1;
          queue[qTail++] = c;
        }
      }
    }

    while (qHead < qTail) {
      const u = queue[qHead++];
      const s = rowStart[u];
      const e = rowStart[u + 1];
      for (let k = s; k < e; k++) {
        const v = neighbors[k];
        if (
          !isTopoArm[v] &&
          Math.abs(posAttr.getX(v)) >= 0.305 &&
          posAttr.getY(v) >= 1.16 &&
          posAttr.getZ(v) > -0.17
        ) {
          isTopoArm[v] = 1;
          queue[qTail++] = v;
        }
      }
    }

    const field = new Float32Array(count);
    const pinned = new Uint8Array(count);
    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      const ax = Math.abs(posAttr.getX(u));
      const y = posAttr.getY(u);
      const z = posAttr.getZ(u);
      if (ax <= 0.175 || y <= 1.12 || z <= -0.17) {
        field[u] = 0;
        pinned[u] = 1;
      } else if (isTopoArm[u] && ax >= 0.355 && y <= 1.54) {
        field[u] = 1;
        pinned[u] = 1;
      } else if (isTopoArm[u]) {
        field[u] = smoothstep(0.18, 0.35, ax);
      } else {
        field[u] = 0;
      }
    }

    relaxScalarField(graph, field, pinned, 36);
    for (let i = 0; i < count; i++) {
      const w = field[canon[i]];
      armWeights[i] = w;
      if (w >= 0.45) armMask[i] = 1;
    }
  } else {
    for (let i = 0; i < count; i++) {
      const ax = Math.abs(posAttr.getX(i));
      const y = posAttr.getY(i);
      const w = smoothstep(0.18, 0.34, ax) * smoothstep(1.18, 1.32, y);
      armWeights[i] = w;
      if (w >= 0.45) armMask[i] = 1;
    }
  }

  // Per-side rigid isometric arm drop measured from actual deltoid socket & wrist centroid (preserves exact GLB arm volume)
  const targetOutwardRad = 0.055;
  const fallbackDropRad = (87.5 * Math.PI) / 180;

  for (const sign of [-1, 1] as const) {
    let sideMaxAbsX = 0;
    let pivXSum = 0;
    let pivYSum = 0;
    let pivCnt = 0;
    for (let i = 0; i < count; i++) {
      const w = armWeights[i];
      const xs = posAttr.getX(i) * sign;
      if (w >= 0.72 && xs > sideMaxAbsX) sideMaxAbsX = xs;
      const py = posAttr.getY(i);
      if (w >= 0.28 && w <= 0.68 && xs >= 0.14 && xs <= 0.30 && py >= 1.32 && py <= 1.54) {
        pivXSum += xs;
        pivYSum += py;
        pivCnt++;
      }
    }
    if (sideMaxAbsX < 0.44) continue;

    const pivotAbsX = pivCnt >= 6 ? THREE.MathUtils.clamp(pivXSum / pivCnt, 0.175, 0.242) : 0.232;
    const pivotY = pivCnt >= 6 ? THREE.MathUtils.clamp(pivYSum / pivCnt, 1.39, 1.50) : 1.456;

    let wXSum = 0;
    let wYSum = 0;
    let wZSum = 0;
    let wCnt = 0;
    const bandLo = sideMaxAbsX - 0.16;
    const bandHi = sideMaxAbsX - 0.04;
    for (let i = 0; i < count; i++) {
      if (armWeights[i] < 0.78) continue;
      const xs = posAttr.getX(i) * sign;
      if (xs >= bandLo && xs <= bandHi) {
        wXSum += posAttr.getX(i);
        wYSum += posAttr.getY(i);
        wZSum += posAttr.getZ(i);
        wCnt++;
      }
    }

    const px = sign * pivotAbsX;
    let dropAngle = fallbackDropRad;
    let measuredWristZ = wristZ;
    if (wCnt > 0) {
      const wx = wXSum / wCnt;
      const wy = wYSum / wCnt;
      measuredWristZ = wZSum / wCnt;
      const vx = Math.max(0.01, (wx - px) * sign);
      const vy = wy - pivotY;
      const thetaOut = Math.atan2(vx, Math.max(0.05, -vy));
      dropAngle = THREE.MathUtils.clamp(thetaOut - targetOutwardRad, 0.05, (92 * Math.PI) / 180);
    }

    const signedRotZ = -sign * dropAngle;
    const cosFull = Math.cos(signedRotZ);
    const sinFull = Math.sin(signedRotZ);
    // Clamp Z alignment strictly so forearms never shear forward/backward
    const shiftZ = THREE.MathUtils.clamp(0.018 - measuredWristZ, -0.035, 0.035);

    for (let i = 0; i < count; i++) {
      const blend = armWeights[i];
      if (blend <= 0.0005) continue;
      const x = posAttr.getX(i);
      if (x * sign <= 0.05) continue;
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);

      // Rotate upper-arm, forearm & hand 100% rigidly once clear of the deltoid socket
      const rotBlend = blend >= 0.85 ? 1.0 : smoothstep(0.06, 0.85, blend);
      const angle = signedRotZ * rotBlend;
      const cosA = rotBlend > 0.999 ? cosFull : Math.cos(angle);
      const sinA = rotBlend > 0.999 ? sinFull : Math.sin(angle);

      const dx = x - px;
      const dy = y - pivotY;
      const distArm = Math.hypot(dx, dy);
      const alignT = smoothstep(0.24, 0.62, distArm) * rotBlend;
      posAttr.setXYZ(i, px + dx * cosA - dy * sinA, pivotY + dx * sinA + dy * cosA, z + shiftZ * alignT);

      if (normAttr) {
        const nx = normAttr.getX(i);
        const ny = normAttr.getY(i);
        const nz = normAttr.getZ(i);
        const rnx = nx * cosA - ny * sinA;
        const rny = nx * sinA + ny * cosA;
        const nLen = Math.hypot(rnx, rny, nz) || 1;
        normAttr.setXYZ(i, rnx / nLen, rny / nLen, nz / nLen);
      }
    }
  }

  // Post-drop unified anatomical 5-finger + opposing thumb sculpting on armored gauntlets
  const handSockets = sculptAnatomicalHandGrip(geometry, armWeights, {
    isArmoredGauntlet: true,
    measureCurledFistCenter: true,
  });

  posAttr.needsUpdate = true;
  if (normAttr) normAttr.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { armorData: { armMask, armWeights, handSockets }, handSockets };
}

/**
 * Computes clean anatomical skinIndices & skinWeights in canonical rest pose
 * (`y: 0..1.92m`, facing `+Z`). Uses topological BFS + harmonic Laplacian weights
 * across hero-v2, setlv1..50-v1, and aura-v1 so arms, tunic, coat, and legs bend smoothly.
 */
function bakeCharacterSkinAttributes(
  geometry: THREE.BufferGeometry,
  partHint: string,
  armorData?: PreparedArmorData,
  heroMasks?: PreparedHeroMasks,
  isMage = false,
  isAssassin = false,
): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  const isArmMesh = partHint === 'arms';
  const isLegMesh = partHint === 'boots';
  const isHelmMesh = partHint === 'helm';
  const isArmorMesh = partHint === 'armor';
  const isHeroBody = partHint === 'hero';
  const isAuraBody = partHint === 'aura';
  const isUnifiedBody = partHint === 'body' || isHeroBody;

  if (isAuraBody) {
    bakeAuraCharacterSkinAttributes(geometry);
    return;
  }

  const armMask = armorData?.armMask;
  const armorArmWeights = armorData?.armWeights;

  const indexAttr = geometry.getIndex();
  const centerBridgeVert = new Uint8Array(count);
  const centerBridgeRing1 = new Uint8Array(count);
  const centerBridgeRing2 = new Uint8Array(count);
  if (indexAttr && !isArmMesh && !isHelmMesh) {
    const triCount = Math.floor(indexAttr.count / 3);
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr.getX(t * 3);
      const i1 = indexAttr.getX(t * 3 + 1);
      const i2 = indexAttr.getX(t * 3 + 2);
      if (armMask && (armMask[i0] || armMask[i1] || armMask[i2])) continue;
      if (heroMasks && (heroMasks.armWeights[i0] > 0.35 || heroMasks.armWeights[i1] > 0.35 || heroMasks.armWeights[i2] > 0.35)) continue;
      const minX = Math.min(posAttr.getX(i0), posAttr.getX(i1), posAttr.getX(i2));
      const maxX = Math.max(posAttr.getX(i0), posAttr.getX(i1), posAttr.getX(i2));
      const minY = Math.min(posAttr.getY(i0), posAttr.getY(i1), posAttr.getY(i2));
      if (minY < 0.91 && minX <= 0.004 && maxX >= -0.004) {
        centerBridgeVert[i0] = 1;
        centerBridgeVert[i1] = 1;
        centerBridgeVert[i2] = 1;
      }
    }
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr.getX(t * 3);
      const i1 = indexAttr.getX(t * 3 + 1);
      const i2 = indexAttr.getX(t * 3 + 2);
      if (centerBridgeVert[i0] || centerBridgeVert[i1] || centerBridgeVert[i2]) {
        centerBridgeRing1[i0] = 1;
        centerBridgeRing1[i1] = 1;
        centerBridgeRing1[i2] = 1;
      }
    }
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr.getX(t * 3);
      const i1 = indexAttr.getX(t * 3 + 1);
      const i2 = indexAttr.getX(t * 3 + 2);
      if (centerBridgeRing1[i0] || centerBridgeRing1[i1] || centerBridgeRing1[i2]) {
        centerBridgeRing2[i0] = 1;
        centerBridgeRing2[i1] = 1;
        centerBridgeRing2[i2] = 1;
      }
    }
  }

  // Auto-detect whether this GLB actually has a closed lower robe/skirt crossing x = 0 below the knees.
  // Bare-legged or short-skirt models (e.g. mage-hero-v1.glb) MUST use full separated-leg skinning so
  // thighs/knees/calves bend anatomically without pelvis pinning or calf shearing!
  let lowerBridgeVertCount = 0;
  let lowestBridgeY = 1.0;
  for (let i = 0; i < count; i++) {
    if (centerBridgeVert[i]) {
      const py = posAttr.getY(i);
      if (py >= 0.16 && py <= 0.56) {
        lowerBridgeVertCount++;
        if (py < lowestBridgeY) lowestBridgeY = py;
      }
    }
  }
  const hasClosedLowerRobe = isMage && !isAssassin && lowerBridgeVertCount >= 8;
  const robeHemY = THREE.MathUtils.clamp(lowestBridgeY, 0.18, 0.46);

  // Build topological + metric geodesic leg weights for Lv.75 high-poly meshes (zero cape/skirt split, zero thigh tears)
  const lv75Graph = armorData?.isLv75Metric ? armorData.metricGraph : undefined;
  let lv75LegSide: Uint8Array | undefined;
  let bodyLegWeights = heroMasks?.legWeights;
  if (!bodyLegWeights && isUnifiedBody && lv75Graph && indexAttr) {
    const { canon, canonList, rowStart, neighbors } = lv75Graph;
    const legSide = new Uint8Array(count);
    const lq: number[] = [];
    const legCeilingY = hasClosedLowerRobe ? 0.42 : 0.64;
    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      if (armMask && armMask[u]) continue;
      const x = posAttr.getX(u);
      const y = posAttr.getY(u);
      const z = posAttr.getZ(u);
      const ax = Math.abs(x);
      if (y <= 0.08 && ax >= 0.045 && ax <= 0.305 && z >= -0.10) {
        const side = x < 0 ? 1 : 2;
        legSide[u] = side;
        lq.push(u);
      }
    }
    let lh = 0;
    while (lh < lq.length) {
      const u = lq[lh++];
      const side = legSide[u];
      const s = rowStart[u];
      const e = rowStart[u + 1];
      for (let k = s; k < e; k++) {
        const v = neighbors[k];
        if (legSide[v] || (armMask && armMask[v])) continue;
        const vx = posAttr.getX(v);
        const vy = posAttr.getY(v);
        const sameSide = side === 1 ? vx < -0.012 : vx > 0.012;
        if (sameSide && vy <= legCeilingY) {
          legSide[v] = side;
          lq.push(v);
        }
      }
    }

    const isLowerCapeOrRobe = new Uint8Array(count);
    const cq: number[] = [];
    const capeMaxSeedY = hasClosedLowerRobe ? 0.42 : 0.58;
    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      if (!(armMask && armMask[u]) && legSide[u] === 0 && posAttr.getY(u) <= capeMaxSeedY) {
        isLowerCapeOrRobe[u] = 1;
        cq.push(u);
      }
    }
    let ch = 0;
    while (ch < cq.length) {
      const u = cq[ch++];
      const s = rowStart[u];
      const e = rowStart[u + 1];
      for (let k = s; k < e; k++) {
        const v = neighbors[k];
        if (isLowerCapeOrRobe[v] || legSide[v] || (armMask && armMask[v])) continue;
        const vy = posAttr.getY(v);
        const vz = posAttr.getZ(v);
        if (vy < 0.86 && vz < 0.02) {
          isLowerCapeOrRobe[v] = 1;
          cq.push(v);
        }
      }
    }

    const legPin0Init = new Uint8Array(count);
    const legPin1Init = new Uint8Array(count);
    const pelY = hasClosedLowerRobe ? 0.50 : 0.86;
    const cbY = hasClosedLowerRobe ? 0.16 : 0.62;
    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      const y = posAttr.getY(u);
      if (
        (armMask && armMask[u]) ||
        isLowerCapeOrRobe[u] ||
        y >= pelY ||
        (centerBridgeVert[u] && y >= cbY)
      ) {
        legPin0Init[u] = 1;
      } else if (legSide[u] !== 0) {
        legPin1Init[u] = 1;
      }
    }
    const legField = solveSafeMetricField(
      lv75Graph,
      legPin0Init,
      legPin1Init,
      hasClosedLowerRobe ? 0.14 : 0.15,
      24,
      0.45,
    );
    bodyLegWeights = new Float32Array(count);
    lv75LegSide = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      const cu = canon[i];
      bodyLegWeights[i] = legField[cu];
      lv75LegSide[i] = legSide[cu];
    }
  } else if (!bodyLegWeights && isUnifiedBody && indexAttr) {
    const graph = buildWeldedGraph(posAttr, indexAttr);
    const legMask = new Float32Array(count);
    const pinLeg = new Uint8Array(count);
    for (let ci = 0; ci < graph.canonList.length; ci++) {
      const u = graph.canonList[ci];
      const x = posAttr.getX(u);
      const y = posAttr.getY(u);
      const z = posAttr.getZ(u);
      const ax = Math.abs(x);
      if (hasClosedLowerRobe) {
        const bootTopY = robeHemY >= 0.40 ? Math.min(0.26, robeHemY - 0.12) : 0.135;
        if (
          y >= 0.80 ||
          centerBridgeVert[u] ||
          (armMask && armMask[u]) ||
          (y >= bootTopY + 0.065 && (ax >= 0.242 || z <= -0.145))
        ) {
          legMask[u] = 0;
          pinLeg[u] = 1;
        } else if (y <= bootTopY && ax >= 0.008 && ax <= 0.245 && z >= -0.115 && !centerBridgeRing1[u]) {
          // Boots/feet clearly below the floor-length robe hem follow ankle/shin cleanly
          legMask[u] = 1;
          pinLeg[u] = 1;
        } else {
          const wCenter = (1 - smoothstep(0.018, 0.082, ax)) * smoothstep(bootTopY + 0.005, bootTopY + 0.22, y);
          const wRobeHeight = smoothstep(bootTopY + 0.085, Math.min(0.76, bootTopY + 0.38), y);
          const wOuterSkirt = smoothstep(0.185, 0.245, ax) * smoothstep(bootTopY + 0.02, bootTopY + 0.18, y);
          const wRearCoat = smoothstep(-0.075, -0.140, z) * smoothstep(bootTopY + 0.02, bootTopY + 0.18, y);
          const wPel = Math.max(wCenter, wRobeHeight, wOuterSkirt, wRearCoat);
          legMask[u] = Math.max(0, 1 - wPel);
        }
      } else if (isAssassin) {
        if (
          y >= 0.90 ||
          (centerBridgeVert[u] && y >= 0.66) ||
          (armMask && armMask[u]) ||
          (y >= 0.30 && (ax >= 0.285 || z <= -0.195))
        ) {
          legMask[u] = 0;
          pinLeg[u] = 1;
        } else if (y <= 0.22 && ax >= 0.006 && ax <= 0.285 && z >= -0.21) {
          // Complete foot/heel/toe/ankle cylinder follows ankle bone rigidly
          legMask[u] = 1;
          pinLeg[u] = 1;
        } else if (y <= 0.64 && ax >= 0.010 && ax <= 0.270 && z > -0.185) {
          // Full shin, knee, and lower-to-mid thigh move smoothly together with zero pelvis-pinning drag
          legMask[u] = 1;
          pinLeg[u] = 1;
        } else {
          const wCenter = (1 - smoothstep(0.014, 0.056, ax)) * smoothstep(0.66, 0.80, y);
          const wOuterSkirt = smoothstep(0.24, 0.285, ax) * smoothstep(0.32, 0.56, y);
          const wRearCoat = smoothstep(-0.155, -0.195, z) * smoothstep(0.30, 0.54, y);
          const wPel = Math.max(wCenter, smoothstep(0.74, 0.90, y), wOuterSkirt, wRearCoat);
          legMask[u] = Math.max(0, 1 - wPel);
        }
      } else {
        if (
          y >= 0.86 ||
          centerBridgeVert[u] ||
          (armMask && armMask[u]) ||
          (y >= 0.30 && (ax >= 0.265 || z <= -0.168))
        ) {
          legMask[u] = 0;
          pinLeg[u] = 1;
        } else if (y <= 0.22 && ax >= 0.006 && ax <= 0.275 && z >= -0.20) {
          // Complete foot/heel/toe/ankle cylinder follows ankle bone rigidly
          legMask[u] = 1;
          pinLeg[u] = 1;
        } else if (y <= 0.56 && ax >= 0.010 && ax <= 0.255 && z > -0.160) {
          // Full shin/calf/knee cylinder follows knee/hip cleanly with zero pelvis-pinning shear
          legMask[u] = 1;
          pinLeg[u] = 1;
        } else {
          const wCenter = (1 - smoothstep(0.016, 0.068, ax)) * smoothstep(0.56, 0.74, y);
          const wOuterSkirt = smoothstep(0.21, 0.265, ax) * smoothstep(0.32, 0.54, y);
          const wRearCoat = smoothstep(-0.125, -0.168, z) * smoothstep(0.30, 0.52, y);
          const wPel = Math.max(wCenter, smoothstep(0.66, 0.86, y), wOuterSkirt, wRearCoat);
          legMask[u] = Math.max(0, 1 - wPel);
        }
      }
    }
    relaxScalarField(graph, legMask, pinLeg, hasClosedLowerRobe ? 36 : 24);
    bodyLegWeights = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      bodyLegWeights[i] = legMask[graph.canon[i]];
    }
  }

  const bones = [0, 0, 0, 0];
  const weights = [0, 0, 0, 0];

  const addWeight = (slotCount: { n: number }, boneIdx: number, w: number) => {
    if (w <= 0.0005) return;
    for (let k = 0; k < slotCount.n; k++) {
      if (bones[k] === boneIdx) {
        weights[k] += w;
        return;
      }
    }
    if (slotCount.n < 4) {
      bones[slotCount.n] = boneIdx;
      weights[slotCount.n] = w;
      slotCount.n += 1;
      return;
    }
    // Replace lowest weight slot if stronger
    let minIdx = 0;
    for (let k = 1; k < 4; k++) {
      if (weights[k] < weights[minIdx]) minIdx = k;
    }
    if (w > weights[minIdx]) {
      bones[minIdx] = boneIdx;
      weights[minIdx] = w;
    }
  };

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const absX = Math.abs(x);

    bones.fill(0);
    weights.fill(0);
    const s = { n: 0 };

    const armBlendRaw = isHeroBody
      ? (heroMasks?.armWeights[i] ?? 0)
      : armorArmWeights
        ? armorArmWeights[i]
        : 0;
    // Ignore tiny harmonic bleed (< 0.035) on non-Lv75 models; Lv.75 metric geodesic field stays C0-continuous from 0
    const isLv75Metric = Boolean(armorData?.isLv75Metric);
    const hasHarmonicArm = isLv75Metric ? armBlendRaw > 0.0005 : armBlendRaw > 0.035;
    const isGenericArm =
      !armMask &&
      !heroMasks &&
      isUnifiedBody &&
      y >= 0.76 &&
      y <= 1.61 &&
      ((y < 0.90 && absX >= 0.220 && z > -0.055) ||
        (y >= 0.90 && y < 1.22 && absX >= 0.210 && z > -0.085) ||
        (y >= 1.22 && absX >= 0.180 && z > -0.13));

    let wArmSocket = 0;
    if (isArmMesh) {
      const wUpperChestBlend = smoothstep(0.180, 0.245, absX);
      const wForearmMask = 1 - smoothstep(1.12, 1.34, y);
      wArmSocket = wUpperChestBlend + (1 - wUpperChestBlend) * wForearmMask;
    } else if (hasHarmonicArm) {
      wArmSocket = isLv75Metric
        ? THREE.MathUtils.clamp(armBlendRaw, 0, 1)
        : THREE.MathUtils.clamp((armBlendRaw - 0.035) / 0.965, 0, 1);
    } else if (isGenericArm) {
      wArmSocket =
        Math.max(smoothstep(0.180, 0.240, absX), 1 - smoothstep(1.10, 1.24, y)) *
        smoothstep(0.175, 0.230, absX);
    }

    const wNonArm = Math.max(0, 1 - wArmSocket);

    // Push smooth arm weights first if present
    if (wArmSocket > 0.001) {
      const isLeft = x < 0;
      const bSh = isLeft ? BONE_L_SHOULDER : BONE_R_SHOULDER;
      const bEl = isLeft ? BONE_L_ELBOW : BONE_R_ELBOW;
      const bWr = isLeft ? BONE_L_WRIST : BONE_R_WRIST;

      const wWrist = 1 - smoothstep(0.865, 0.925, y);
      const wBelowElbow = isMage
        ? 1 - smoothstep(1.12, 1.24, y)
        : 1 - smoothstep(1.155, 1.265, y);
      const wElbow = Math.max(0, wBelowElbow - wWrist);
      const wShoulder = Math.max(0, 1 - wBelowElbow);

      addWeight(s, bSh, wArmSocket * wShoulder);
      addWeight(s, bEl, wArmSocket * wElbow);
      addWeight(s, bWr, wArmSocket * wWrist);
    }

    // Distribute non-arm remainder continuously across head / torso / legs / robe (never snapping at y = 1.08)
    if (wNonArm > 0.001) {
      // 1. Head / Helmet region
      if (isHelmMesh || y >= 1.66) {
        const wMantleChest = isHelmMesh
          ? smoothstep(0.115, 0.165, absX) * (1 - smoothstep(1.66, 1.73, y))
          : 0;
        const wSkullHeadMask = isHelmMesh ? 1.0 : 1 - smoothstep(0.140, 0.195, absX);
        if (y >= 1.72 || (!isHelmMesh && y >= 1.66)) {
          const wHead = wSkullHeadMask;
          addWeight(s, BONE_HEAD, wNonArm * wHead);
          addWeight(s, BONE_CHEST, wNonArm * (1 - wHead));
        } else {
          const wHeadRaw = smoothstep(1.585, 1.655, y) * wSkullHeadMask;
          const wHead = wHeadRaw * (1 - wMantleChest);
          const wNeck = (1 - wHeadRaw) * smoothstep(1.52, 1.59, y) * wSkullHeadMask * (1 - wMantleChest * 0.72);
          const wChest = Math.max(0, 1 - wHead - wNeck);
          addWeight(s, BONE_HEAD, wNonArm * wHead);
          addWeight(s, BONE_NECK, wNonArm * wNeck);
          addWeight(s, BONE_CHEST, wNonArm * wChest);
        }
      }
      // 2. Dedicated Armor Belt, Coat & Cape below y = 0.92
      else if (isArmorMesh && y < 0.92) {
        const wRear = smoothstep(-0.04, -0.22, z);
        const wSideTail = smoothstep(0.24, 0.38, absX) * (1 - smoothstep(-0.02, 0.08, z));
        const wCoatFlow = Math.max(wRear, wSideTail * 0.72);
        const wCapeDepth = smoothstep(0.90, 0.48, y) * wCoatFlow * 0.74;
        const wPelvis = Math.max(0, 1 - wCapeDepth);

        const wToMid = 1 - smoothstep(0.46, 0.76, y);
        const wToLow = 1 - smoothstep(0.22, 0.46, y);
        const wUpper = wCapeDepth * (1 - wToMid);
        const wMid = wCapeDepth * Math.max(0, wToMid - wToLow);
        const wLower = wCapeDepth * wToLow;

        addWeight(s, BONE_PELVIS, wNonArm * wPelvis);
        addWeight(s, BONE_CAPE_UPPER, wNonArm * wUpper);
        addWeight(s, BONE_CAPE_MID, wNonArm * wMid);
        addWeight(s, BONE_CAPE_LOWER, wNonArm * wLower);
      }
      // 3. Legs, boots & harmonically blended tunic hems (with smooth medial x=0 pelvis bridge)
      else if (isLegMesh || y < 0.92) {
        let wLeg: number;
        if (bodyLegWeights) {
          wLeg = bodyLegWeights[i];
        } else {
          const isCenterApronBand =
            isLegMesh && y >= 0.36 && absX < 0.135
              ? (1 - smoothstep(0.055, 0.135, absX)) * smoothstep(0.35, 0.48, y)
              : 0;
          const isCenterSpineStrip =
            y >= 0.20 && absX < 0.065
              ? (1 - smoothstep(0.025, 0.065, absX)) * smoothstep(0.19, 0.32, y)
              : 0;
          const wBridge = centerBridgeVert[i]
            ? 1.0
            : centerBridgeRing1[i]
              ? 0.58
              : centerBridgeRing2[i]
                ? 0.25
                : 0;
          const wPelvisY = smoothstep(0.64, 0.82, y);
          const wPel = THREE.MathUtils.clamp(
            Math.max(wBridge, isCenterApronBand, isCenterSpineStrip, wPelvisY),
            0,
            1,
          );
          wLeg = Math.max(0, 1 - wPel);
        }

        if (isLv75Metric && lv75LegSide) {
          const wPelvisTotal = Math.max(0, 1 - wLeg);
          const ls = lv75LegSide[i];
          const isLeft = ls === 1 ? true : ls === 2 ? false : x < 0;
          const bHip = isLeft ? BONE_L_HIP : BONE_R_HIP;
          const bKnee = isLeft ? BONE_L_KNEE : BONE_R_KNEE;
          const bAnkle = isLeft ? BONE_L_ANKLE : BONE_R_ANKLE;
          const wAnkle = 1 - smoothstep(0.055, 0.145, y);
          const wBelowKnee = 1 - smoothstep(0.39, 0.55, y);
          const wKnee = Math.max(0, wBelowKnee - wAnkle);
          const wHip = Math.max(0, 1 - wBelowKnee);
          addWeight(s, BONE_PELVIS, wNonArm * wPelvisTotal);
          addWeight(s, bHip, wNonArm * wLeg * wHip);
          addWeight(s, bKnee, wNonArm * wLeg * wKnee);
          addWeight(s, bAnkle, wNonArm * wLeg * wAnkle);
        } else {
          // Prevent ONLY actual centerline bridge triangles (or upper crotch/robe midline) from splitting L/R hips,
          // while keeping separated boots/ankles/calves/knees 100% attached to leg bones
          const medialCutoffY = hasClosedLowerRobe ? Math.max(0.20, robeHemY) : isAssassin ? 0.66 : 0.56;
          if (centerBridgeVert[i] && (!isAssassin || y >= 0.66)) {
            wLeg = 0;
          } else if (!hasClosedLowerRobe) {
            if (centerBridgeRing1[i]) {
              wLeg *= y >= medialCutoffY ? (isAssassin ? 0.30 : 0.18) : isAssassin ? 0.72 : 0.52;
            } else if (centerBridgeRing2[i] && y >= medialCutoffY) {
              wLeg *= isAssassin ? 0.72 : 0.60;
            }
            if (y >= medialCutoffY) {
              wLeg *= isAssassin ? smoothstep(0.008, 0.036, absX) : smoothstep(0.010, 0.044, absX);
            }
          }
          const wPelvisTotal = Math.max(0, 1 - wLeg);

          const isLeft = x < 0;
          const bHip = isLeft ? BONE_L_HIP : BONE_R_HIP;
          const bKnee = isLeft ? BONE_L_KNEE : BONE_R_KNEE;
          const bAnkle = isLeft ? BONE_L_ANKLE : BONE_R_ANKLE;

          const wAnkle = 1 - smoothstep(0.055, 0.125, y);
          const wBelowKnee = isAssassin
            ? 1 - smoothstep(0.40, 0.53, y)
            : 1 - smoothstep(0.415, 0.515, y);
          const wKnee = Math.max(0, wBelowKnee - wAnkle);
          const wHip = Math.max(0, 1 - wBelowKnee);

          // Gently flow rear floor-length Mage robe hems onto cape bones so hems trail behind cleanly
          const wMageRearCape =
            hasClosedLowerRobe && wPelvisTotal > 0.25
              ? smoothstep(-0.075, -0.22, z) * smoothstep(0.88, 0.35, y) * 0.42 * wPelvisTotal
              : 0;
          addWeight(s, BONE_PELVIS, wNonArm * Math.max(0, wPelvisTotal - wMageRearCape));
          if (wMageRearCape > 0.002) {
            const wLow = 1 - smoothstep(0.30, 0.62, y);
            addWeight(s, BONE_CAPE_UPPER, wNonArm * wMageRearCape * (1 - wLow));
            addWeight(s, BONE_CAPE_MID, wNonArm * wMageRearCape * wLow);
          }
          addWeight(s, bHip, wNonArm * wLeg * wHip);
          addWeight(s, bKnee, wNonArm * wLeg * wKnee);
          addWeight(s, bAnkle, wNonArm * wLeg * wAnkle);
        }
      }
      // 4. Spine / Torso (continuous pelvis -> waist -> chest -> neck -> head)
      else {
        if (y < 1.12) {
          const wWaist = smoothstep(0.90, 1.12, y);
          addWeight(s, BONE_PELVIS, wNonArm * (1 - wWaist));
          addWeight(s, BONE_WAIST, wNonArm * wWaist);
        } else if (y < 1.32) {
          const wChest = smoothstep(1.12, 1.32, y);
          addWeight(s, BONE_WAIST, wNonArm * (1 - wChest));
          addWeight(s, BONE_CHEST, wNonArm * wChest);
        } else if (y < (isLv75Metric ? 1.50 : 1.52)) {
          addWeight(s, BONE_CHEST, wNonArm);
        } else if (isLv75Metric) {
          // Place the neck/head hinge smoothly below the chin (1.565..1.635) so face & hood stay rigid
          const wHeadMask = 1 - smoothstep(0.115, 0.175, absX);
          const wHead = wHeadMask * smoothstep(1.565, 1.635, y);
          const wNeck = (1 - wHead) * wHeadMask * smoothstep(1.495, 1.565, y);
          const wChest = Math.max(0, 1 - wHead - wNeck);
          addWeight(s, BONE_CHEST, wNonArm * wChest);
          addWeight(s, BONE_NECK, wNonArm * wNeck);
          addWeight(s, BONE_HEAD, wNonArm * wHead);
        } else {
          const wHeadMask = 1 - smoothstep(0.095, 0.145, absX);
          const wNeckMask = 1 - smoothstep(0.115, 0.165, absX);
          const wHead = wHeadMask * smoothstep(1.585, 1.655, y);
          const wNeck = (1 - wHead) * wNeckMask * smoothstep(1.52, 1.59, y);
          const wChest = Math.max(0, 1 - wHead - wNeck);
          addWeight(s, BONE_CHEST, wNonArm * wChest);
          addWeight(s, BONE_NECK, wNonArm * wNeck);
          addWeight(s, BONE_HEAD, wNonArm * wHead);
        }
      }
    }

    const sum = weights[0] + weights[1] + weights[2] + weights[3];
    if (sum <= 0.0001) {
      skinIndices[i * 4] = BONE_PELVIS;
      skinWeights[i * 4] = 1.0;
    } else {
      const inv = 1 / sum;
      for (let k = 0; k < 4; k++) {
        skinIndices[i * 4 + k] = bones[k];
        skinWeights[i * 4 + k] = weights[k] * inv;
      }
    }
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

/**
 * Dedicated topological + Dirichlet harmonic skinning for `aura-v1.glb`.
 * Flood-fills the detached arm/hand geometry below y = 1.22 cleanly and solves harmonic
 * transitions across shoulder sockets and thigh-coat seams so zero edges tear in idle/hover/combat.
 */
function bakeAuraCharacterSkinAttributes(geometry: THREE.BufferGeometry): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const indexAttr = geometry.getIndex();
  const count = posAttr.count;

  const armMask = new Float32Array(count);
  const legMask = new Float32Array(count);

  if (indexAttr) {
    const graph = buildWeldedGraph(posAttr, indexAttr);
    const { canon, canonList, rowStart, neighbors } = graph;

    const bfsArm = new Uint8Array(count);
    const queue = new Int32Array(canonList.length);
    let qHead = 0;
    let qTail = 0;

    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      if (y >= 0.82 && y < 1.22 && Math.abs(x) >= 0.265 && z >= (y < 0.94 ? 0.04 : -0.05)) {
        const c = canon[i];
        if (!bfsArm[c]) {
          bfsArm[c] = 1;
          queue[qTail++] = c;
        }
      }
    }

    while (qHead < qTail) {
      const u = queue[qHead++];
      const s = rowStart[u];
      const e = rowStart[u + 1];
      for (let k = s; k < e; k++) {
        const v = neighbors[k];
        if (!bfsArm[v] && posAttr.getY(v) < 1.22) {
          bfsArm[v] = 1;
          queue[qTail++] = v;
        }
      }
    }

    const centerBridgeVert = new Uint8Array(count);
    const triCount = Math.floor(indexAttr.count / 3);
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr.getX(t * 3);
      const i1 = indexAttr.getX(t * 3 + 1);
      const i2 = indexAttr.getX(t * 3 + 2);
      if (bfsArm[canon[i0]] || bfsArm[canon[i1]] || bfsArm[canon[i2]]) continue;
      const minX = Math.min(posAttr.getX(i0), posAttr.getX(i1), posAttr.getX(i2));
      const maxX = Math.max(posAttr.getX(i0), posAttr.getX(i1), posAttr.getX(i2));
      const minY = Math.min(posAttr.getY(i0), posAttr.getY(i1), posAttr.getY(i2));
      if (minY < 0.86 && minX <= 0.004 && maxX >= -0.004) {
        centerBridgeVert[canon[i0]] = 1;
        centerBridgeVert[canon[i1]] = 1;
        centerBridgeVert[canon[i2]] = 1;
      }
    }

    const pinArm = new Uint8Array(count);
    const pinLeg = new Uint8Array(count);

    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      const x = posAttr.getX(u);
      const y = posAttr.getY(u);
      const z = posAttr.getZ(u);
      const ax = Math.abs(x);

      if (y < 1.18) {
        armMask[u] = bfsArm[u] ? 1 : 0;
        pinArm[u] = 1;
      } else if (y < 1.22 && !bfsArm[u]) {
        armMask[u] = 0;
        pinArm[u] = 1;
      } else if (ax <= 0.165 || y >= 1.62) {
        armMask[u] = 0;
        pinArm[u] = 1;
      } else if (ax >= 0.255 && y < 1.44 && z >= -0.08) {
        armMask[u] = 1;
        pinArm[u] = 1;
      } else {
        armMask[u] = bfsArm[u]
          ? 1
          : smoothstep(0.175, 0.245, ax) * (1 - smoothstep(1.46, 1.62, y));
      }

      const tBoot = 1 - smoothstep(0.14, 0.34, y);
      const cx = x < 0 ? THREE.MathUtils.lerp(-0.185, -0.225, tBoot) : THREE.MathUtils.lerp(0.185, 0.275, tBoot);
      const cz = x < 0 ? THREE.MathUtils.lerp(0.015, -0.028, tBoot) : THREE.MathUtils.lerp(0.010, -0.032, tBoot);
      const rDist = Math.hypot(x - cx, z - cz);

      if (
        y >= 0.82 ||
        centerBridgeVert[u] ||
        bfsArm[u] ||
        (y >= 0.24 && (ax >= 0.32 || z <= -0.165))
      ) {
        legMask[u] = 0;
        pinLeg[u] = 1;
      } else if (
        (y <= 0.20 && ax >= 0.008 && ax <= 0.32 && z >= -0.19) ||
        (y <= 0.54 && rDist < 0.105 && z > -0.14 && ax >= 0.012 && ax < 0.285)
      ) {
        legMask[u] = 1;
        pinLeg[u] = 1;
      } else {
        legMask[u] =
          (1 - smoothstep(0.10, 0.21, rDist)) *
          smoothstep(0.020, 0.068, ax) *
          smoothstep(-0.165, -0.10, z) *
          (1 - smoothstep(0.60, 0.78, y));
      }
    }

    relaxScalarField(graph, armMask, pinArm, 36);
    relaxScalarField(graph, legMask, pinLeg, 36);

    for (let i = 0; i < count; i++) {
      const c = canon[i];
      armMask[i] = armMask[c];
      legMask[i] = legMask[c];
    }
  }

  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  const bones = [0, 0, 0, 0];
  const weights = [0, 0, 0, 0];

  const pushWeight = (slotCount: { n: number }, boneIdx: number, w: number) => {
    if (w <= 0.0008 || slotCount.n >= 4) return;
    bones[slotCount.n] = boneIdx;
    weights[slotCount.n] = w;
    slotCount.n += 1;
  };

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const absX = Math.abs(x);
    const isLeft = x < 0;
    const bSh = isLeft ? BONE_L_SHOULDER : BONE_R_SHOULDER;
    const bEl = isLeft ? BONE_L_ELBOW : BONE_R_ELBOW;
    const bWr = isLeft ? BONE_L_WRIST : BONE_R_WRIST;
    const bHip = isLeft ? BONE_L_HIP : BONE_R_HIP;
    const bKnee = isLeft ? BONE_L_KNEE : BONE_R_KNEE;
    const bAnk = isLeft ? BONE_L_ANKLE : BONE_R_ANKLE;

    bones.fill(0);
    weights.fill(0);
    const s = { n: 0 };

    const wSkullMask = 1 - smoothstep(0.140, 0.195, absX);
    if (y >= 1.66 && wSkullMask >= 0.999) {
      skinIndices[i * 4] = BONE_HEAD;
      skinWeights[i * 4] = 1.0;
      continue;
    }

    const wHeadMask =
      (y >= 1.66
        ? 1.0
        : Math.max(1 - smoothstep(0.095, 0.15, absX), smoothstep(1.635, 1.66, y))) * wSkullMask;
    const wNeckMask = (1 - smoothstep(0.11, 0.16, absX)) * wSkullMask;
    const wHead = wHeadMask * (y >= 1.66 ? 1.0 : smoothstep(1.59, 1.655, y));
    const wNeck = y >= 1.66 ? 0 : (1 - wHead) * wNeckMask * smoothstep(1.52, 1.59, y);
    const wNonHead = Math.max(0, 1 - wHead - wNeck);

    const rawArmMask = armMask[i] > 0.03 ? (armMask[i] - 0.03) / 0.97 : 0;
    const effArm = Math.min(wNonHead, rawArmMask * wNonHead);
    const wBody = Math.max(0, wNonHead - effArm);

    pushWeight(s, BONE_HEAD, wHead);
    pushWeight(s, BONE_NECK, wNeck);

    if (effArm > 0.001) {
      const wWr = 1 - smoothstep(0.865, 0.925, y);
      const wBelowEl = 1 - smoothstep(1.155, 1.265, y);
      const wEl = Math.max(0, wBelowEl - wWr);
      const wSh = Math.max(0, 1 - wBelowEl);
      pushWeight(s, bSh, effArm * wSh);
      pushWeight(s, bEl, effArm * wEl);
      pushWeight(s, bWr, effArm * wWr);
    }

    if (wBody > 0.001) {
      if (y < 0.90) {
        const wLeg = wBody * legMask[i];
        const wPelv = wBody - wLeg;
        const wAnk = 1 - smoothstep(0.055, 0.125, y);
        const wBelowK = 1 - smoothstep(0.415, 0.515, y);
        const wK = Math.max(0, wBelowK - wAnk);
        const wH = Math.max(0, 1 - wBelowK);
        pushWeight(s, BONE_PELVIS, wPelv);
        pushWeight(s, bHip, wLeg * wH);
        pushWeight(s, bKnee, wLeg * wK);
        pushWeight(s, bAnk, wLeg * wAnk);
      } else if (y < 1.12) {
        const wWst = smoothstep(0.90, 1.12, y);
        pushWeight(s, BONE_PELVIS, wBody * (1 - wWst));
        pushWeight(s, BONE_WAIST, wBody * wWst);
      } else if (y < 1.32) {
        const wCh = smoothstep(1.12, 1.32, y);
        pushWeight(s, BONE_WAIST, wBody * (1 - wCh));
        pushWeight(s, BONE_CHEST, wBody * wCh);
      } else {
        pushWeight(s, BONE_CHEST, wBody);
      }
    }

    const sum = weights[0] + weights[1] + weights[2] + weights[3];
    if (sum <= 0.0001) {
      skinIndices[i * 4] = BONE_PELVIS;
      skinWeights[i * 4] = 1.0;
    } else {
      const inv = 1 / sum;
      for (let k = 0; k < 4; k++) {
        skinIndices[i * 4 + k] = bones[k];
        skinWeights[i * 4 + k] = weights[k] * inv;
      }
    }
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

function bakeWingSkinAttributes(
  geometry: THREE.BufferGeometry,
  isLeft: boolean,
  seamPoints?: Float32Array,
): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  let minAbsX = Infinity;
  let maxAbsX = 0;
  for (let i = 0; i < count; i++) {
    const ax = Math.abs(posAttr.getX(i));
    if (ax < minAbsX) minAbsX = ax;
    if (ax > maxAbsX) maxAbsX = ax;
  }
  const startX = Number.isFinite(minAbsX) ? minAbsX : 0.02;
  const wingSpan = Math.max(0.35, maxAbsX - startX);

  const bRoot = isLeft ? BONE_L_WING_ROOT : BONE_R_WING_ROOT;
  const bMid = isLeft ? BONE_L_WING_MID : BONE_R_WING_MID;
  const bTip = isLeft ? BONE_L_WING_TIP : BONE_R_WING_TIP;
  const hasSeam = Boolean(seamPoints && seamPoints.length >= 3);

  for (let i = 0; i < count; i++) {
    const absX = Math.abs(posAttr.getX(i));
    const u = THREE.MathUtils.clamp((absX - startX) / wingSpan, 0, 1);

    const wMidBlend = smoothstep(0.16, 0.5, u);
    const wTipBlend = smoothstep(0.52, 0.86, u);

    const wRoot = 1 - wMidBlend;
    const wTip = Math.min(wMidBlend, wTipBlend);
    const wMid = Math.max(0, wMidBlend - wTip);

    let tWing = 1.0;
    if (hasSeam && seamPoints) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      let minD2 = Infinity;
      for (let sp = 0; sp < seamPoints.length; sp += 3) {
        const dx = vx - seamPoints[sp];
        const dy = vy - seamPoints[sp + 1];
        const dz = vz - seamPoints[sp + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < minD2) minD2 = d2;
      }
      tWing = smoothstep(0.012, 0.16, Math.sqrt(minD2));
    }

    const idx = i * 4;
    if (hasSeam) {
      const wChest = 1 - tWing;
      const wR = tWing * wRoot;
      const wM = tWing * wMid;
      const wT = tWing * wTip;
      const sum = wChest + wR + wM + wT || 1;
      skinIndices[idx] = BONE_CHEST;
      skinIndices[idx + 1] = bRoot;
      skinIndices[idx + 2] = bMid;
      skinIndices[idx + 3] = bTip;
      skinWeights[idx] = wChest / sum;
      skinWeights[idx + 1] = wR / sum;
      skinWeights[idx + 2] = wM / sum;
      skinWeights[idx + 3] = wT / sum;
    } else {
      skinIndices[idx] = bRoot;
      skinIndices[idx + 1] = bMid;
      skinIndices[idx + 2] = bTip;
      skinIndices[idx + 3] = 0;

      const sum = wRoot + wMid + wTip || 1;
      skinWeights[idx] = wRoot / sum;
      skinWeights[idx + 1] = wMid / sum;
      skinWeights[idx + 2] = wTip / sum;
      skinWeights[idx + 3] = 0;
    }
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

type MaterialProfileTier = 'hero' | ArmorSetTier | 'aura' | 'wing';

function resolvePbrProfile(
  tier: MaterialProfileTier,
): { metalness: number; roughness: number; envMapIntensity: number } {
  switch (tier) {
    case 'hero':
      return { metalness: 0.14, roughness: 0.64, envMapIntensity: 0.85 };
    case 'lv1':
      return { metalness: 0.34, roughness: 0.48, envMapIntensity: 0.98 };
    case 'lv10':
      return { metalness: 0.4, roughness: 0.44, envMapIntensity: 1.04 };
    case 'lv20':
      return { metalness: 0.48, roughness: 0.4, envMapIntensity: 1.1 };
    case 'lv30':
      return { metalness: 0.54, roughness: 0.36, envMapIntensity: 1.16 };
    case 'lv40':
      return { metalness: 0.6, roughness: 0.32, envMapIntensity: 1.22 };
    case 'lv50':
      return { metalness: 0.66, roughness: 0.28, envMapIntensity: 1.28 };
    case 'lv75':
      return { metalness: 0.72, roughness: 0.22, envMapIntensity: 1.38 };
    case 'wing':
      return { metalness: 0.16, roughness: 0.5, envMapIntensity: 0.95 };
    default:
      return { metalness: 0.22, roughness: 0.48, envMapIntensity: 0.95 };
  }
}

function extractSubMeshes(
  sceneRoot: THREE.Object3D,
  mode: 'character' | 'wing',
  tier: MaterialProfileTier,
  fullBodyMode?: 'hero' | 'armor_tpose',
): Record<string, CachedSubMesh> {
  const out: Record<string, CachedSubMesh> = {};
  const pbr = resolvePbrProfile(tier);

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const key = (mesh.name || 'body').replace(/\s+/g, '');
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;

    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
      metalness: pbr.metalness,
      roughness: pbr.roughness,
      envMapIntensity: pbr.envMapIntensity,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    sceneRoot.updateMatrixWorld(true);
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    // Always re-bake canonical 26-bone weights (never leave mismatched foreign GLB skinIndex bound to our skeleton)
    geo.deleteAttribute('skinIndex');
    geo.deleteAttribute('skinWeight');
    let handSockets: HandGripSockets | undefined;
    if (mode === 'wing') {
      bakeWingSkinAttributes(geo, key === 'leftWing');
    } else if (fullBodyMode === 'hero') {
      const prepared = prepareFullBodyGeometry(geo, false);
      handSockets = prepared.handSockets;
      bakeCharacterSkinAttributes(geo, 'hero', undefined, prepared.heroMasks);
    } else if (fullBodyMode === 'armor_tpose') {
      const prepared = prepareFullBodyGeometry(geo, true);
      handSockets = prepared.handSockets;
      bakeCharacterSkinAttributes(geo, 'body', prepared.armorData);
    } else {
      if (tier === 'aura') {
        handSockets = prepareAuraBodyGeometry(geo);
      }
      bakeCharacterSkinAttributes(geo, tier === 'aura' ? 'aura' : key);
    }
    geo.computeBoundingSphere();
    out[key] = { geometry: geo, material: mat, handSockets };
  });
  return out;
}

function extractSingleBodySubMesh(
  sceneRoot: THREE.Object3D,
  tier: MaterialProfileTier,
  fullBodyMode: 'hero' | 'armor_tpose',
): CachedSubMesh | null {
  const parts = extractSubMeshes(sceneRoot, 'character', tier, fullBodyMode);
  return parts.body ?? Object.values(parts)[0] ?? null;
}

function extractEquippedSwordParts(sceneRoot: THREE.Object3D, tier?: string): CachedSubMesh[] {
  sceneRoot.updateMatrixWorld(true);
  const rawMeshes: Array<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }> = [];
  const totalBox = new THREE.Box3();
  const meshBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
      metalness: Math.max(0.55, srcMat?.metalness ?? 0.65),
      roughness: Math.min(0.42, srcMat?.roughness ?? 0.28),
      envMapIntensity: 1.25,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      meshBox.copy(geo.boundingBox);
      totalBox.union(meshBox);
    }
    rawMeshes.push({ geometry: geo, material: mat });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) return [];

  const size = new THREE.Vector3();
  totalBox.getSize(size);

  // Rotate longest axis to +Y so any GLB sword orientation aligns uniformly
  const alignMat = new THREE.Matrix4();
  if (size.x >= size.y && size.x >= size.z) {
    alignMat.makeRotationZ(Math.PI * 0.5);
  } else if (size.z >= size.y && size.z >= size.x) {
    alignMat.makeRotationX(Math.PI * 0.5);
  }

  const alignedBox = new THREE.Box3();
  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(alignMat);
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) {
      alignedBox.union(part.geometry.boundingBox);
    }
  }

  // Verify which end along Y is narrower (blade tip) vs wider (guard/hilt)
  const yMin = alignedBox.min.y;
  const yMax = alignedBox.max.y;
  const yMid = (yMin + yMax) * 0.5;
  const ySpan = Math.max(0.01, yMax - yMin);
  let upperRadiusSum = 0;
  let upperCount = 0;
  let lowerRadiusSum = 0;
  let lowerCount = 0;

  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 240));
    for (let i = 0; i < pos.count; i += step) {
      const py = pos.getY(i);
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (py > yMid + ySpan * 0.15) {
        upperRadiusSum += r;
        upperCount++;
      } else if (py < yMid - ySpan * 0.15) {
        lowerRadiusSum += r;
        lowerCount++;
      }
    }
  }

  const avgUpper = upperCount > 0 ? upperRadiusSum / upperCount : 0;
  const avgLower = lowerCount > 0 ? lowerRadiusSum / lowerCount : 0;
  if (avgLower > 0 && avgUpper > avgLower * 1.15) {
    const flipMat = new THREE.Matrix4().makeRotationZ(Math.PI);
    alignedBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(flipMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) {
        alignedBox.union(part.geometry.boundingBox);
      }
    }
  }

  const preRotSize = new THREE.Vector3();
  alignedBox.getSize(preRotSize);
  // Rotate crossguard / blade edge plane to Z (flat facing ±X) to match hand-grip orientation
  if (preRotSize.x > preRotSize.z * 1.35) {
    const yawMat = new THREE.Matrix4().makeRotationY(Math.PI * 0.5);
    alignedBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(yawMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) {
        alignedBox.union(part.geometry.boundingBox);
      }
    }
  }

  const finalSize = new THREE.Vector3();
  const finalCenter = new THREE.Vector3();
  alignedBox.getSize(finalSize);
  alignedBox.getCenter(finalCenter);

  const scale = 1.12 / Math.max(0.05, finalSize.y);

  // Measure narrowest cylindrical leather grip waist between pommel bulge & crossguard flare
  const hiltSearchMaxY = alignedBox.min.y + finalSize.y * 0.42;
  const sliceCount = 36;
  const sliceSpans: number[] = new Array(sliceCount).fill(0);
  const sliceMids: number[] = new Array(sliceCount).fill(0);

  for (let s = 0; s < sliceCount; s++) {
    const sliceLo = alignedBox.min.y + ((hiltSearchMaxY - alignedBox.min.y) * s) / sliceCount;
    const sliceHi = alignedBox.min.y + ((hiltSearchMaxY - alignedBox.min.y) * (s + 1)) / sliceCount;
    let minS = Infinity;
    let maxS = -Infinity;
    for (const part of rawMeshes) {
      const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos) continue;
      for (let i = 0; i < pos.count; i++) {
        const py = pos.getY(i);
        if (py >= sliceLo && py <= sliceHi) {
          const pz = pos.getZ(i);
          if (pz < minS) minS = pz;
          if (pz > maxS) maxS = pz;
        }
      }
    }
    sliceSpans[s] = maxS > minS ? (maxS - minS) * scale : 0;
    sliceMids[s] = ((sliceLo + sliceHi) * 0.5 - alignedBox.min.y) * scale;
  }

  let minHiltSpan = Infinity;
  let minHiltIdx = 4;
  for (let s = 0; s < sliceCount; s++) {
    const sm = sliceMids[s];
    if (sm >= 0.055 && sm <= 0.24 && sliceSpans[s] > 0.006 && sliceSpans[s] < minHiltSpan) {
      minHiltSpan = sliceSpans[s];
      minHiltIdx = s;
    }
  }
  if (!Number.isFinite(minHiltSpan)) minHiltSpan = 0.036;

  // Locate exact lower base where crossguard flares outward above the narrow grip
  let scaledGuardBase = sliceMids[minHiltIdx] + 0.065;
  const guardThreshold = Math.max(0.088, minHiltSpan * 2.05);
  for (let s = minHiltIdx; s < sliceCount; s++) {
    if (sliceSpans[s] >= guardThreshold) {
      scaledGuardBase = sliceMids[s];
      break;
    }
  }

  // Locate upper edge of pommel below the narrow grip
  let scaledPommelTop = 0.032;
  const pommelThreshold = Math.max(0.066, minHiltSpan * 1.48);
  for (let s = minHiltIdx; s >= 0; s--) {
    if (sliceSpans[s] >= pommelThreshold) {
      scaledPommelTop = sliceMids[s];
      break;
    }
  }

  // Seat fist directly onto the narrow leather-wrapped hilt just below the crossguard base
  const desiredGripFromMin = THREE.MathUtils.clamp(
    Math.max(scaledPommelTop + 0.055, scaledGuardBase - 0.054),
    0.085,
    0.270,
  );
  const gripRawY = alignedBox.min.y + desiredGripFromMin / scale;

  // Measure the true hilt cylinder centroid (X, Z) in the tight grip band so asymmetrical crossguards never offset the handle
  let hiltXSum = 0;
  let hiltZSum = 0;
  let hiltCnt = 0;
  const gripBandHalf = 0.028 / scale;
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i) - gripRawY) <= gripBandHalf) {
        hiltXSum += pos.getX(i);
        hiltZSum += pos.getZ(i);
        hiltCnt++;
      }
    }
  }
  const hiltCenterX = hiltCnt >= 8 ? hiltXSum / hiltCnt : finalCenter.x;
  const hiltCenterZ = hiltCnt >= 8 ? hiltZSum / hiltCnt : finalCenter.z;

  const offsetX = -hiltCenterX * scale;
  const offsetY = -alignedBox.min.y * scale - desiredGripFromMin;
  const offsetZ = -hiltCenterZ * scale;
  const normMat = new THREE.Matrix4()
    .makeTranslation(offsetX, offsetY, offsetZ)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  void tier;

  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(normMat);
    if (!part.geometry.getAttribute('normal')) {
      part.geometry.computeVertexNormals();
    }
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }

  return rawMeshes;
}

/**
 * Normalizes Assassin dagger GLBs (`kitlv1..50.glb`) to `~0.56m` along `+Y`,
 * with the narrow handle grip centered at `(0, 0, 0)` so both right-hand forward grip
 * and left-hand reverse grip align cleanly without forearm clipping.
 */
function extractEquippedDaggerParts(sceneRoot: THREE.Object3D, targetLength = 0.56): CachedSubMesh[] {
  sceneRoot.updateMatrixWorld(true);
  const rawMeshes: Array<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }> = [];
  const totalBox = new THREE.Box3();
  const meshBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x220408),
      emissiveIntensity: Math.max(0.25, srcMat?.emissiveIntensity ?? 0.5),
      metalness: Math.max(0.62, srcMat?.metalness ?? 0.72),
      roughness: Math.min(0.36, srcMat?.roughness ?? 0.24),
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      meshBox.copy(geo.boundingBox);
      totalBox.union(meshBox);
    }
    rawMeshes.push({ geometry: geo, material: mat });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) return [];

  const size = new THREE.Vector3();
  totalBox.getSize(size);
  const alignMat = new THREE.Matrix4();
  if (size.x >= size.y && size.x >= size.z) {
    alignMat.makeRotationZ(Math.PI * 0.5);
  } else if (size.z >= size.y && size.z >= size.x) {
    alignMat.makeRotationX(Math.PI * 0.5);
  }

  const alignedBox = new THREE.Box3();
  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(alignMat);
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) alignedBox.union(part.geometry.boundingBox);
  }

  // Ensure blade tip points toward +Y (narrower tip span vs wider guard/hilt lower end)
  const yMin = alignedBox.min.y;
  const yMax = alignedBox.max.y;
  const yMid = (yMin + yMax) * 0.5;
  const ySpan = Math.max(0.01, yMax - yMin);
  let upperRadiusSum = 0;
  let upperCount = 0;
  let lowerRadiusSum = 0;
  let lowerCount = 0;
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 220));
    for (let i = 0; i < pos.count; i += step) {
      const py = pos.getY(i);
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (py > yMid + ySpan * 0.18) {
        upperRadiusSum += r;
        upperCount++;
      } else if (py < yMid - ySpan * 0.18) {
        lowerRadiusSum += r;
        lowerCount++;
      }
    }
  }
  const avgUpper = upperCount > 0 ? upperRadiusSum / upperCount : 0;
  const avgLower = lowerCount > 0 ? lowerRadiusSum / lowerCount : 0;
  if (avgLower > 0 && avgUpper > avgLower * 1.15) {
    const flipMat = new THREE.Matrix4().makeRotationZ(Math.PI);
    alignedBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(flipMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) alignedBox.union(part.geometry.boundingBox);
    }
  }

  const preRotSize = new THREE.Vector3();
  alignedBox.getSize(preRotSize);
  if (preRotSize.x > preRotSize.z * 1.35) {
    const yawMat = new THREE.Matrix4().makeRotationY(Math.PI * 0.5);
    alignedBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(yawMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) alignedBox.union(part.geometry.boundingBox);
    }
  }

  const finalSize = new THREE.Vector3();
  const finalCenter = new THREE.Vector3();
  alignedBox.getSize(finalSize);
  alignedBox.getCenter(finalCenter);

  const scale = targetLength / Math.max(0.05, finalSize.y);
  const desiredGripFromMin = Math.min(targetLength * 0.28, 0.13);
  const gripRawY = alignedBox.min.y + desiredGripFromMin / scale;

  let hiltXSum = 0;
  let hiltZSum = 0;
  let hiltCnt = 0;
  const gripBandHalf = 0.025 / scale;
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i) - gripRawY) <= gripBandHalf) {
        hiltXSum += pos.getX(i);
        hiltZSum += pos.getZ(i);
        hiltCnt++;
      }
    }
  }
  const hiltCenterX = hiltCnt >= 6 ? hiltXSum / hiltCnt : finalCenter.x;
  const hiltCenterZ = hiltCnt >= 6 ? hiltZSum / hiltCnt : finalCenter.z;

  const normMat = new THREE.Matrix4()
    .makeTranslation(-hiltCenterX * scale, -alignedBox.min.y * scale - desiredGripFromMin, -hiltCenterZ * scale)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(normMat);
    if (!part.geometry.getAttribute('normal')) {
      part.geometry.computeVertexNormals();
    }
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return rawMeshes;
}

/**
 * Normalizes Assassin Wolf Shadow Form gauntlet claw (`asssword-v1.glb`) to `~0.86m` along `-Y`,
 * keeping the dense hollow wrist cuff upright (`y = +0.165..-0.02`) around `(0, 0, 0)` so the wolf's
 * wrist slips cleanly inside the bracer and the 3 curved claws extend straight past the knuckles (`y = -0.07..-0.695`).
 */
function extractAssassinTransformSwordParts(
  sceneRoot: THREE.Object3D | null,
  targetLength = 0.86,
): CachedSubMesh[] {
  if (!sceneRoot) return [];
  sceneRoot.updateMatrixWorld(true);
  const rawMeshes: Array<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }> = [];
  const totalBox = new THREE.Box3();
  const meshBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x22040a),
      emissiveIntensity: srcMat?.emissive ? Math.max(0.25, srcMat.emissiveIntensity ?? 0.5) : 0.28,
      metalness: Math.max(0.45, srcMat?.metalness ?? 0.58),
      roughness: Math.min(0.42, srcMat?.roughness ?? 0.32),
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      meshBox.copy(geo.boundingBox);
      totalBox.union(meshBox);
    }
    rawMeshes.push({ geometry: geo, material: mat });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) return [];

  const size = new THREE.Vector3();
  totalBox.getSize(size);
  const alignMat = new THREE.Matrix4();
  if (size.x >= size.y && size.x >= size.z) {
    alignMat.makeRotationZ(Math.PI * 0.5);
  } else if (size.z >= size.y && size.z >= size.x) {
    // Rotate +Z (3 claw blades) -> -Y, -Z (wrist bracer cuff) -> +Y, +Y (dorsal armor) -> +Z,
    // plus -16 deg ergonomic pitch so curved blades align cleanly down the forearm-wrist axis.
    alignMat.makeRotationX(Math.PI * 0.5 - 0.28);
  }

  const alignedBox = new THREE.Box3();
  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(alignMat);
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) alignedBox.union(part.geometry.boundingBox);
  }

  // Keep the high-detail sculpted bracer cuff at +Y and the 3 narrow blade tips pointing down along -Y.
  const yMin = alignedBox.min.y;
  const yMax = alignedBox.max.y;
  const yMid = (yMin + yMax) * 0.5;
  const ySpan = Math.max(0.01, yMax - yMin);
  let upperCount = 0;
  let lowerCount = 0;
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py > yMid + ySpan * 0.22) upperCount++;
      else if (py < yMid - ySpan * 0.22) lowerCount++;
    }
  }
  if (lowerCount > upperCount * 1.5) {
    const flipMat = new THREE.Matrix4().makeRotationX(Math.PI);
    alignedBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(flipMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) alignedBox.union(part.geometry.boundingBox);
    }
  }

  const finalSize = new THREE.Vector3();
  const finalCenter = new THREE.Vector3();
  alignedBox.getSize(finalSize);
  alignedBox.getCenter(finalCenter);

  const scaleY = targetLength / Math.max(0.05, finalSize.y);
  // Slight 1.16x cross-section widening ensures the hollow bracer wraps cleanly around the wolf wrist without poking through
  const scaleXZ = scaleY * 1.16;

  // Measure the hollow wrist-hole center inside the upper bracer cuff band (top 4%..22%)
  const bandLo = alignedBox.max.y - finalSize.y * 0.22;
  const bandHi = alignedBox.max.y - finalSize.y * 0.04;
  let cuffZLo = Infinity;
  let cuffZHi = -Infinity;
  let cuffXSum = 0;
  let cuffXCnt = 0;
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py >= bandLo && py <= bandHi) {
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        if (pz < cuffZLo) cuffZLo = pz;
        if (pz > cuffZHi) cuffZHi = pz;
        cuffXSum += px;
        cuffXCnt++;
      }
    }
  }

  let anchorZ = finalCenter.z;
  if (Number.isFinite(cuffZLo) && cuffZHi > cuffZLo + 0.02) {
    const zHist = new Array<number>(24).fill(0);
    for (const part of rawMeshes) {
      const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos) continue;
      for (let i = 0; i < pos.count; i++) {
        const py = pos.getY(i);
        const px = pos.getX(i);
        if (py >= bandLo && py <= bandHi && Math.abs(px) < 0.08) {
          const pz = pos.getZ(i);
          const bz = Math.min(23, Math.max(0, Math.floor(((pz - cuffZLo) / (cuffZHi - cuffZLo)) * 24)));
          zHist[bz]++;
        }
      }
    }
    let holeLoZ = cuffZLo;
    let holeHiZ = cuffZHi;
    let foundLo = false;
    for (let b = 0; b < 20; b++) {
      if (zHist[b] > 40 && zHist[b + 1] < 40 && zHist[b + 2] < 40) {
        holeLoZ = cuffZLo + ((b + 1) / 24) * (cuffZHi - cuffZLo);
        foundLo = true;
        break;
      }
    }
    let foundHi = false;
    if (foundLo) {
      for (let b = 4; b < 24; b++) {
        if (zHist[b - 1] < 40 && zHist[b] > 40) {
          holeHiZ = cuffZLo + (b / 24) * (cuffZHi - cuffZLo);
          foundHi = true;
          break;
        }
      }
    }
    anchorZ = foundLo && foundHi ? (holeLoZ + holeHiZ) * 0.5 : (cuffZLo + cuffZHi) * 0.5;
  }
  const anchorX = cuffXCnt >= 6 ? cuffXSum / cuffXCnt : finalCenter.x;

  // Seat upper cuff 16.5 cm above wrist bone so bracer encloses wrist/forearm and knuckle hood covers hand seamlessly
  const cuffTopY = 0.165;
  const normMat = new THREE.Matrix4()
    .makeTranslation(-anchorX * scaleXZ, -alignedBox.max.y * scaleY + cuffTopY, -anchorZ * scaleXZ)
    .multiply(new THREE.Matrix4().makeScale(scaleXZ, scaleY, scaleXZ));
  const normNormalMat = new THREE.Matrix3().getNormalMatrix(normMat);

  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(normMat);
    const normAttr = part.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (normAttr) {
      const tmpN = new THREE.Vector3();
      for (let i = 0; i < normAttr.count; i++) {
        tmpN.fromBufferAttribute(normAttr, i).applyMatrix3(normNormalMat).normalize();
        normAttr.setXYZ(i, tmpN.x, tmpN.y, tmpN.z);
      }
      normAttr.needsUpdate = true;
    } else {
      part.geometry.computeVertexNormals();
    }
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return rawMeshes;
}

export interface AssSkillRawGltfAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  upperJawGeo: THREE.BufferGeometry | null;
  lowerJawGeo: THREE.BufferGeometry | null;
  jawPivotOffset: THREE.Vector3;
  material: THREE.MeshStandardMaterial | null;
}

const JAW_PIVOT_OFFSET = new THREE.Vector3(0, -0.08, -0.06);
const JAW_SPLIT_PLANE_Y = -0.09;

function splitNormalizedJawTriangles(
  srcGeo: THREE.BufferGeometry,
  pivotOffset: THREE.Vector3,
  splitY: number,
): { upper: THREE.BufferGeometry; lower: THREE.BufferGeometry } {
  const posAttr = srcGeo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = srcGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = srcGeo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const indexAttr = srcGeo.getIndex();
  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);

  const buildSide = (keepLower: boolean): THREE.BufferGeometry => {
    const remap = new Map<number, number>();
    const posOut: number[] = [];
    const normOut: number[] = [];
    const uvOut: number[] = [];
    const idxOut: number[] = [];
    const offX = keepLower ? pivotOffset.x : 0;
    const offY = keepLower ? pivotOffset.y : 0;
    const offZ = keepLower ? pivotOffset.z : 0;

    const emit = (oldIdx: number): number => {
      const ex = remap.get(oldIdx);
      if (ex !== undefined) return ex;
      const next = posOut.length / 3;
      remap.set(oldIdx, next);
      posOut.push(
        posAttr.getX(oldIdx) - offX,
        posAttr.getY(oldIdx) - offY,
        posAttr.getZ(oldIdx) - offZ,
      );
      if (normAttr) {
        normOut.push(normAttr.getX(oldIdx), normAttr.getY(oldIdx), normAttr.getZ(oldIdx));
      }
      if (uvAttr) {
        uvOut.push(uvAttr.getX(oldIdx), uvAttr.getY(oldIdx));
      }
      return next;
    };

    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
      const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
      const cz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;
      // Snout/lower jaw protrudes forward (+Z) and below splitY
      const isLowerJaw = cy < splitY && cz > -0.14;
      if (keepLower ? isLowerJaw : !isLowerJaw) {
        idxOut.push(emit(i0), emit(i1), emit(i2));
      }
    }

    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(posOut, 3));
    if (normAttr && normOut.length === posOut.length) {
      out.setAttribute('normal', new THREE.Float32BufferAttribute(normOut, 3));
    }
    if (uvAttr && uvOut.length > 0) {
      out.setAttribute('uv', new THREE.Float32BufferAttribute(uvOut, 2));
    }
    if (idxOut.length > 0) out.setIndex(idxOut);
    if (!out.getAttribute('normal') && posOut.length > 0) {
      out.computeVertexNormals();
    }
    out.computeBoundingBox();
    out.computeBoundingSphere();
    return out;
  };

  return {
    upper: buildSide(false),
    lower: buildSide(true),
  };
}

function buildAssSkillRawGltfAsset(
  sceneRoot: THREE.Object3D | null,
  animations: readonly THREE.AnimationClip[],
  parts: readonly CachedSubMesh[],
): AssSkillRawGltfAsset | null {
  if (!sceneRoot) return null;
  sceneRoot.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(sceneRoot);
  if (rawBox.isEmpty()) return null;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  rawBox.getSize(size);
  rawBox.getCenter(center);
  const maxDim = Math.max(0.1, size.x, size.y, size.z);
  const scale = 1.18 / maxDim;

  const wrapper = new THREE.Group();
  wrapper.name = 'SkillAssV2CachedRoot';
  const offsetGroup = new THREE.Group();
  offsetGroup.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
  offsetGroup.scale.setScalar(scale);
  offsetGroup.add(sceneRoot);
  wrapper.add(offsetGroup);
  wrapper.updateMatrixWorld(true);

  let upperJawGeo: THREE.BufferGeometry | null = null;
  let lowerJawGeo: THREE.BufferGeometry | null = null;
  if (parts.length > 0) {
    // Only split into procedural upper/lower jaw halves when model lacks an explicit jaw/mouth rig
    const hasNamedJaw = (() => {
      let found = false;
      sceneRoot.traverse((obj) => {
        if (/jaw|mouth|lower/i.test(obj.name)) found = true;
      });
      return found;
    })();
    if (!hasNamedJaw) {
      const split = splitNormalizedJawTriangles(parts[0].geometry, JAW_PIVOT_OFFSET, JAW_SPLIT_PLANE_Y);
      upperJawGeo = split.upper;
      lowerJawGeo = split.lower;
    }
  }

  return {
    scene: wrapper,
    animations: [...animations],
    upperJawGeo,
    lowerJawGeo,
    jawPivotOffset: JAW_PIVOT_OFFSET.clone(),
    material: parts[0]?.material ?? null,
  };
}

/**
 * Normalizes Assassin skill VFX GLB (`skillass-v2.glb`) to unit radius ~1.18m centered around origin,
 * preserving its sculpted wolf baseColorTexture, 3D lighting depth, and crimson Fresnel shadow rim
 * for pooled 60 FPS cloning.
 */
function extractNormalizedAssSkillParts(sceneRoot: THREE.Object3D | null): CachedSubMesh[] {
  if (!sceneRoot) return [];
  sceneRoot.updateMatrixWorld(true);
  const rawMeshes: Array<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }> = [];
  const totalBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;

    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: new THREE.Color(0xf8fafc),
      emissive: new THREE.Color(0x450a0a),
      emissiveIntensity: 0.34,
      metalness: Math.min(0.28, srcMat?.metalness ?? 0.16),
      roughness: Math.max(0.28, srcMat?.roughness ?? 0.44),
      envMapIntensity: 1.25,
      transparent: true,
      opacity: 0.96,
      blending: THREE.NormalBlending,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    mat.customProgramCacheKey = () => 'ass_wolf_skill_rim_v1';
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 _assN = dot(normal, normal) > 1e-6 ? normalize(normal) : vec3(0.0, 0.0, 1.0);
        vec3 _assV = dot(vViewPosition, vViewPosition) > 1e-6 ? normalize(vViewPosition) : vec3(0.0, 0.0, 1.0);
        float _assRim = pow(1.0 - clamp(abs(dot(_assN, _assV)), 0.0, 1.0), 2.15);
        outgoingLight += vec3(1.18, 0.12, 0.22) * _assRim;
        #include <dithering_fragment>
        `,
      );
    };
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 4;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
      totalBox.union(geo.boundingBox);
    }
    rawMeshes.push({ geometry: geo, material: mat });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) return [];

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  totalBox.getSize(size);
  totalBox.getCenter(center);
  const maxDim = Math.max(0.1, size.x, size.y, size.z);
  const scale = 1.18 / maxDim;
  const normMat = new THREE.Matrix4()
    .makeTranslation(-center.x * scale, -center.y * scale, -center.z * scale)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(normMat);
    if (!part.geometry.getAttribute('normal')) {
      part.geometry.computeVertexNormals();
    }
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return rawMeshes;
}

/**
 * Extracts `assaura-v1.glb` as a full opaque 26-bone skinned Wolf character model,
 * preserving its exact original GLB textures and colors without vertex inflation or monochrome red washout.
 */
function extractAssassinAuraParts(sceneRoot: THREE.Object3D): CachedSubMesh[] {
  const parts = extractElfBodySubMeshes(sceneRoot, 'hero', true);
  if (parts.length === 0) return [];
  for (const part of parts) {
    part.material.transparent = false;
    part.material.opacity = 1.0;
    part.material.depthWrite = true;
    part.material.side = THREE.DoubleSide;
  }

  // Measure the true wrist centerline socket (in wrist-bone local space) so gauntlet cuffs wrap around the wrists cleanly
  let leftSocket: [number, number, number] | null = null;
  let rightSocket: [number, number, number] | null = null;
  for (const part of parts) {
    const posAttr = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    const siAttr = part.geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const swAttr = part.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!posAttr || !siAttr || !swAttr) continue;

    for (const sign of [-1, 1] as const) {
      const targetWrist = sign < 0 ? BONE_L_WRIST : BONE_R_WRIST;
      const targetElbow = sign < 0 ? BONE_L_ELBOW : BONE_R_ELBOW;
      let wxSum = 0;
      let wySum = 0;
      let wzSum = 0;
      let wCnt = 0;
      for (let i = 0; i < posAttr.count; i++) {
        const py = posAttr.getY(i);
        if (py < 0.815 || py > 0.875) continue;
        const px = posAttr.getX(i);
        if (px * sign < 0.13) continue;
        let armW = 0;
        for (let k = 0; k < 4; k++) {
          const b = siAttr.getComponent(i, k);
          if (b === targetWrist || b === targetElbow) {
            armW += swAttr.getComponent(i, k);
          }
        }
        if (armW < 0.55) continue;
        wxSum += px;
        wySum += py;
        wzSum += posAttr.getZ(i);
        wCnt++;
      }
      if (wCnt >= 18) {
        const sock: [number, number, number] = [
          THREE.MathUtils.clamp(wxSum / wCnt - sign * CANONICAL_WRIST_ABS_X, -0.06, 0.06),
          THREE.MathUtils.clamp(wySum / wCnt - CANONICAL_WRIST_Y, -0.04, 0.04),
          THREE.MathUtils.clamp(wzSum / wCnt - CANONICAL_WRIST_Z, -0.05, 0.09),
        ];
        if (sign < 0) leftSocket = sock;
        else rightSocket = sock;
      }
    }
    if (leftSocket || rightSocket) {
      part.wristSockets = {
        left: leftSocket ?? [-rightSocket![0], rightSocket![1], rightSocket![2]],
        right: rightSocket ?? [-leftSocket![0], leftSocket![1], leftSocket![2]],
      };
      break;
    }
  }
  return parts;
}

/**
 * Extracts `assaura-v1.glb` into normalized static dark-obsidian shadow geometries
 * (feet grounded at y = 0, centered XZ, height = 1.68m) for 60 FPS shadow clones and skill VFX.
 */
function extractAssAuraVfxShadowParts(sceneRoot: THREE.Object3D | null): CachedSubMesh[] {
  if (!sceneRoot) return [];
  const tempParts = extractElfBodySubMeshes(sceneRoot, 'hero', true);
  if (tempParts.length === 0) return [];

  const totalBox = new THREE.Box3();
  const clonedGeos: THREE.BufferGeometry[] = [];
  for (const part of tempParts) {
    const g = part.geometry.clone();
    g.deleteAttribute('skinIndex');
    g.deleteAttribute('skinWeight');
    g.computeBoundingBox();
    if (g.boundingBox && !g.boundingBox.isEmpty()) {
      totalBox.union(g.boundingBox);
    }
    clonedGeos.push(g);
    part.geometry.dispose();
    part.material.dispose();
  }

  if (clonedGeos.length === 0 || totalBox.isEmpty()) return [];

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  totalBox.getSize(size);
  totalBox.getCenter(center);

  const scale = 1.68 / Math.max(0.2, size.y);
  const normMat = new THREE.Matrix4()
    .makeTranslation(-center.x * scale, -totalBox.min.y * scale, -center.z * scale)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  const out: CachedSubMesh[] = [];
  for (let i = 0; i < clonedGeos.length; i++) {
    const geo = clonedGeos[i];
    geo.applyMatrix4(normMat);
    if (!geo.getAttribute('normal')) {
      geo.computeVertexNormals();
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x050408),
      emissive: new THREE.Color(0x28040d),
      emissiveIntensity: 0.45,
      metalness: 0.36,
      roughness: 0.40,
      envMapIntensity: 0.85,
      transparent: true,
      opacity: 0.94,
      blending: THREE.NormalBlending,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    out.push({ geometry: geo, material: mat });
  }
  return out;
}

function extractSplitWingGeometry(
  srcGeo: THREE.BufferGeometry,
  keepLeft: boolean,
): THREE.BufferGeometry | null {
  const posAttr = srcGeo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count === 0) return null;
  const normAttr = srcGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = srcGeo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const indexAttr = srcGeo.getIndex();

  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  const newIndices: number[] = [];
  const remap = new Map<number, number>();
  const posOut: number[] = [];
  const normOut: number[] = [];
  const uvOut: number[] = [];

  const emitVertex = (oldIdx: number): number => {
    const existing = remap.get(oldIdx);
    if (existing !== undefined) return existing;
    const nextIdx = posOut.length / 3;
    remap.set(oldIdx, nextIdx);
    posOut.push(posAttr.getX(oldIdx), posAttr.getY(oldIdx), posAttr.getZ(oldIdx));
    if (normAttr) {
      normOut.push(normAttr.getX(oldIdx), normAttr.getY(oldIdx), normAttr.getZ(oldIdx));
    }
    if (uvAttr) {
      uvOut.push(uvAttr.getX(oldIdx), uvAttr.getY(oldIdx));
    }
    return nextIdx;
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
    if (keepLeft ? cx <= 0.002 : cx >= -0.002) {
      newIndices.push(emitVertex(i0), emitVertex(i1), emitVertex(i2));
    }
  }

  if (newIndices.length === 0) return null;

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(posOut, 3));
  if (normAttr && normOut.length === posOut.length) {
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normOut, 3));
  }
  if (uvAttr && uvOut.length > 0) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uvOut, 2));
  }
  out.setIndex(newIndices);
  if (!out.getAttribute('normal')) {
    out.computeVertexNormals();
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

function extractElfWingParts(sceneRoot: THREE.Object3D): {
  left: CachedSubMesh | null;
  right: CachedSubMesh | null;
} {
  sceneRoot.updateMatrixWorld(true);
  const pbr = resolvePbrProfile('wing');
  const meshes: THREE.Mesh[] = [];

  sceneRoot.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshes.push(obj as THREE.Mesh);
    }
  });

  if (meshes.length === 0) {
    return { left: null, right: null };
  }

  const cloneStdMat = (mesh: THREE.Mesh): THREE.MeshStandardMaterial => {
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
      metalness: pbr.metalness,
      roughness: pbr.roughness,
      envMapIntensity: pbr.envMapIntensity,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }
    return mat;
  };

  const finalizeSingleWingGeo = (geo: THREE.BufferGeometry, isLeft: boolean): void => {
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    if (bb) {
      const spanX = Math.max(0.1, bb.max.x - bb.min.x);
      const targetWingSpan = 1.04;
      const scale = spanX < 0.72 || spanX > 1.35 ? targetWingSpan / spanX : 1.0;
      if (scale !== 1.0) {
        geo.scale(scale, scale, scale);
        geo.computeBoundingBox();
      }
      const bb2 = geo.boundingBox!;
      const rootEdgeX = isLeft ? bb2.max.x : bb2.min.x;
      const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
      let innerSumY = 0;
      let innerSumZ = 0;
      let innerCount = 0;
      if (posAttr) {
        const step = Math.max(1, Math.floor(posAttr.count / 1200));
        for (let i = 0; i < posAttr.count; i += step) {
          const vx = posAttr.getX(i);
          if (Math.abs(vx - rootEdgeX) <= 0.24) {
            innerSumY += posAttr.getY(i);
            innerSumZ += posAttr.getZ(i);
            innerCount++;
          }
        }
      }
      // Align inner wing attachment core at local (y=0, z=0) & flush near ±0.02m so wings anchor cleanly on upper back
      const shiftX = isLeft ? -0.02 - bb2.max.x : 0.02 - bb2.min.x;
      const shiftY =
        innerCount > 0 ? -(innerSumY / innerCount) : -((bb2.min.y + bb2.max.y) * 0.5);
      const shiftZ =
        innerCount > 0 ? -(innerSumZ / innerCount) : -((bb2.min.z + bb2.max.z) * 0.5);
      geo.translate(shiftX, shiftY, shiftZ);
    }
    if (!geo.getAttribute('normal')) {
      geo.computeVertexNormals();
    }
    bakeWingSkinAttributes(geo, isLeft);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  };

  // Case A: Single unified wing mesh spanning both sides (-X .. +X)
  if (meshes.length === 1) {
    const mesh = meshes[0];
    const baseGeo = mesh.geometry.clone();
    baseGeo.applyMatrix4(mesh.matrixWorld);
    baseGeo.computeBoundingBox();
    const bb = baseGeo.boundingBox;
    const mat = cloneStdMat(mesh);
    if (bb && bb.min.x < -0.2 && bb.max.x > 0.2) {
      const leftGeo = extractSplitWingGeometry(baseGeo, true);
      const rightGeo = extractSplitWingGeometry(baseGeo, false);
      baseGeo.dispose();
      if (leftGeo) finalizeSingleWingGeo(leftGeo, true);
      if (rightGeo) finalizeSingleWingGeo(rightGeo, false);
      return {
        left: leftGeo ? { geometry: leftGeo, material: mat } : null,
        right: rightGeo ? { geometry: rightGeo, material: mat.clone() } : null,
      };
    }
  }

  // Case B: Separate left/right wing meshes (or fallback detection by centroid X)
  let leftSub: CachedSubMesh | null = null;
  let rightSub: CachedSubMesh | null = null;
  for (const mesh of meshes) {
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    const center = new THREE.Vector3();
    geo.boundingBox?.getCenter(center);
    const nameLower = (mesh.name || '').toLowerCase();
    const isLeft = nameLower.includes('left') || center.x < 0;
    finalizeSingleWingGeo(geo, isLeft);
    const sub: CachedSubMesh = { geometry: geo, material: cloneStdMat(mesh) };
    if (isLeft && !leftSub) {
      leftSub = sub;
    } else if (!isLeft && !rightSub) {
      rightSub = sub;
    }
  }
  return { left: leftSub, right: rightSub };
}

/**
 * Prepares any Elf full-body GLB (hero-eff-v1, elflv1..50-v1, effaura-v1) already in canonical
 * ground-up coordinates (`y ∈ [0, 1.904]`, facing `+Z`, centered `X = 0, Z = 0`):
 *  - Isolates arms cleanly via topological BFS + harmonic Laplacian shoulder diffusion
 *  - Dynamically measures each Elf model's actual A-pose arm elevation (~42°–50° down from
 *    horizontal) and lowers ONLY the delta needed to reach a natural hanging rest pose
 *    (`x ≈ ±0.245, wrist y ≈ 0.85`), matching the 26-bone skeleton identically to Royal Knight.
 *  - Gently aligns wrists toward `+0.025 Z` and curls open fingers for bow/quiver combat.
 */
function prepareElfAPoseGeometry(
  geometry: THREE.BufferGeometry,
  isMage = false,
  measureCurledFistCenter = false,
  isAssassin = false,
  isLv75Metric = false,
): PreparedArmorData {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const indexAttr = geometry.getIndex();
  const count = posAttr.count;
  const armMask = new Uint8Array(count);
  const armWeights = new Float32Array(count);
  const isTrueMage = isMage && !isAssassin;
  let metricGraph: WeldedGraph | undefined;

  let maxAbsX = 0;
  for (let i = 0; i < count; i++) {
    const ax = Math.abs(posAttr.getX(i));
    if (ax > maxAbsX) maxAbsX = ax;
  }

  if (indexAttr && isLv75Metric) {
    metricGraph = buildWeldedGraph(posAttr, indexAttr, true);
    const { canon, canonList, rowStart, neighbors } = metricGraph;

    const isTopoArm = new Uint8Array(count);
    const queue = new Int32Array(canonList.length);
    let qHead = 0;
    let qTail = 0;

    for (let i = 0; i < count; i++) {
      const ax = Math.abs(posAttr.getX(i));
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const seedOk = isTrueMage
        ? ax > 0.44 && y >= 0.90 && y <= 1.56 && z > 0.0
        : ax > 0.44 && y >= 0.85 && y <= 1.56 && z > -0.14;
      if (seedOk) {
        const c = canon[i];
        if (!isTopoArm[c]) {
          isTopoArm[c] = 1;
          queue[qTail++] = c;
        }
      }
    }

    while (qHead < qTail) {
      const u = queue[qHead++];
      const s = rowStart[u];
      const e = rowStart[u + 1];
      for (let k = s; k < e; k++) {
        const v = neighbors[k];
        if (isTopoArm[v]) continue;
        const vax = Math.abs(posAttr.getX(v));
        const vy = posAttr.getY(v);
        const vz = posAttr.getZ(v);
        let ok = false;
        if (isTrueMage) {
          // Keep Mage forearm/shoulder strictly separated from rear flowing cape ribbons (z <= -0.04 below y=1.30)
          const minX = vy >= 1.30 ? 0.215 : 0.245;
          const minZ = vy >= 1.30 ? -0.135 : -0.04;
          ok = vy >= 0.88 && vy <= 1.66 && vax >= minX && vz > minZ;
        } else {
          // Keep full shoulder pauldron spikes up to y=1.66 while isolating arms from chest/ribs
          const minX = vy >= 1.28 ? 0.205 : 0.245;
          const minZ = vax < 0.27 ? -0.085 : -0.15;
          ok = vy >= 0.85 && vy <= 1.66 && vax >= minX && vz > minZ;
        }
        if (ok) {
          isTopoArm[v] = 1;
          queue[qTail++] = v;
        }
      }
    }

    const pin0Init = new Uint8Array(count);
    const pin1Init = new Uint8Array(count);
    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      const ax = Math.abs(posAttr.getX(u));
      const y = posAttr.getY(u);
      const aboveShoulder = ax < 0.235 ? y > 1.59 : y > 1.68;
      if (!isTopoArm[u] || ax <= 0.165 || y < 0.84 || aboveShoulder) {
        pin0Init[u] = 1;
      } else {
        pin1Init[u] = 1;
      }
    }

    const field = solveSafeMetricField(metricGraph, pin0Init, pin1Init, 0.15, 24, 0.72);
    for (let i = 0; i < count; i++) {
      const w = field[canon[i]];
      armWeights[i] = w;
      if (w >= 0.45) armMask[i] = 1;
    }
  } else if (indexAttr) {
    const graph = buildWeldedGraph(posAttr, indexAttr);
    const { canon, canonList, rowStart, neighbors } = graph;

    const isTopoArm = new Uint8Array(count);
    const queue = new Int32Array(canonList.length);
    let qHead = 0;
    let qTail = 0;

    // Seed arm/forearm/hand vertices cleanly; distinguish true A-pose (>0.52) from lowered arms like mageaura (<=0.52)
    const isTrueAPose = maxAbsX > 0.52;
    const seedX = maxAbsX > 0.78 ? 0.60 : !isTrueAPose ? (isMage ? 0.34 : 0.32) : isMage ? 0.45 : 0.44;
    const minSeedY = !isTrueAPose ? (isMage ? 0.825 : 0.68) : isMage ? 0.90 : 0.76;
    const maxSeedY = !isTrueAPose && isMage ? 1.46 : isMage ? 1.46 : 1.54;
    const floodMinX = !isTrueAPose ? 0.205 : isMage ? 0.215 : 0.205;
    const floodMinY = !isTrueAPose ? (isMage ? 0.805 : 0.66) : isMage ? 0.89 : 0.76;
    const floodMaxY = !isTrueAPose && isMage ? 1.48 : isMage ? 1.53 : 1.56;
    for (let i = 0; i < count; i++) {
      const ax = Math.abs(posAttr.getX(i));
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const zClear = !isMage || z > (!isTrueAPose && y < 1.10 ? -0.04 : -0.155);
      if (ax > seedX && y >= minSeedY && y <= maxSeedY && zClear) {
        const c = canon[i];
        if (!isTopoArm[c]) {
          isTopoArm[c] = 1;
          queue[qTail++] = c;
        }
      }
    }

    while (qHead < qTail) {
      const u = queue[qHead++];
      const s = rowStart[u];
      const e = rowStart[u + 1];
      for (let k = s; k < e; k++) {
        const v = neighbors[k];
        const vax = Math.abs(posAttr.getX(v));
        const vy = posAttr.getY(v);
        const vz = posAttr.getZ(v);
        let mageRobesClear = true;
        if (isMage) {
          if (isTrueAPose) {
            const minXHere = vy >= 1.24 ? 0.215 : 0.33;
            mageRobesClear = vz > -0.155 && vax >= minXHere;
          } else {
            const minXHere = vy >= 1.15 ? 0.215 : 0.275;
            mageRobesClear = vz > (vy < 1.10 ? -0.04 : -0.145) && vax >= minXHere;
          }
        }
        if (!isTopoArm[v] && vax >= floodMinX && vy >= floodMinY && vy <= floodMaxY && mageRobesClear) {
          isTopoArm[v] = 1;
          queue[qTail++] = v;
        }
      }
    }

    const field = new Float32Array(count);
    const pinned = new Uint8Array(count);
    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      const ax = Math.abs(posAttr.getX(u));
      const y = posAttr.getY(u);
      const z = posAttr.getZ(u);
      const minFieldY = !isTrueAPose ? 0.66 : 0.76;
      if (!isMage) {
        if (
          ax <= 0.152 ||
          y <= minFieldY ||
          y >= 1.57 ||
          (isTrueAPose && y <= 1.31 && ax <= 0.205)
        ) {
          field[u] = 0;
          pinned[u] = 1;
        } else if (isTopoArm[u] && ax >= (isTrueAPose ? 0.245 : 0.235) && y <= 1.50) {
          field[u] = 1;
          pinned[u] = 1;
        } else if (isTopoArm[u]) {
          field[u] = smoothstep(0.155, isTrueAPose ? 0.245 : 0.235, ax);
        } else {
          field[u] = smoothstep(0.165, 0.255, ax) * smoothstep(1.26, 1.42, y) * (1 - smoothstep(1.50, 1.57, y));
        }
      } else if (isTrueAPose) {
        if (
          ax <= 0.175 ||
          z <= -0.165 ||
          y <= 0.88 ||
          y >= 1.56 ||
          (y < 1.21 && ax <= 0.32 && !isTopoArm[u])
        ) {
          field[u] = 0;
          pinned[u] = 1;
        } else if (isTopoArm[u] && ax >= 0.275 && y <= 1.51) {
          field[u] = 1;
          pinned[u] = 1;
        } else if (isTopoArm[u]) {
          field[u] = smoothstep(0.185, 0.275, ax);
        } else {
          field[u] = 0;
          if (ax <= 0.25 && y < 1.24) pinned[u] = 1;
        }
      } else {
        if (ax <= 0.185 || z <= -0.145 || y <= 0.80 || y >= 1.51 || (y < 1.08 && z <= -0.04)) {
          field[u] = 0;
          pinned[u] = 1;
        } else if (isTopoArm[u] && ax >= 0.31 && y <= 1.44) {
          field[u] = 1;
          pinned[u] = 1;
        } else if (isTopoArm[u]) {
          field[u] = smoothstep(0.19, 0.31, ax);
        } else {
          field[u] = 0;
          if (ax <= 0.24 && y < 1.20) pinned[u] = 1;
        }
      }
    }

    relaxScalarField(graph, field, pinned, isMage ? 22 : 36);
    for (let i = 0; i < count; i++) {
      const w = field[canon[i]];
      armWeights[i] = w;
      if (w >= 0.45) armMask[i] = 1;
    }
  } else {
    for (let i = 0; i < count; i++) {
      const ax = Math.abs(posAttr.getX(i));
      const y = posAttr.getY(i);
      const w =
        smoothstep(0.175, 0.30, ax) *
        smoothstep(isMage ? 0.90 : 0.84, 1.24, y) *
        (1 - smoothstep(1.52, 1.58, y));
      armWeights[i] = w;
      if (w >= 0.45) armMask[i] = 1;
    }
  }

  // Only fold arms downward if the source model is in an A-pose or T-pose (|x|max > 0.52)
  if (maxAbsX > 0.52) {
    const targetOutwardRad = isMage ? 0.085 : 0.055; // Clear robe waist on Mage; ~3.1 deg rest hang on Elf

    for (const sign of [-1, 1] as const) {
      let sideMaxAbsX = 0;
      let pivXSum = 0;
      let pivYSum = 0;
      let pivCnt = 0;
      let pivZSum = 0;
      let pivZCnt = 0;
      for (let i = 0; i < count; i++) {
        const w = armWeights[i];
        const xSigned = posAttr.getX(i) * sign;
        if (w >= 0.75 && xSigned > sideMaxAbsX) sideMaxAbsX = xSigned;
        const py = posAttr.getY(i);
        if (w >= 0.28 && w <= 0.68 && xSigned >= 0.13 && xSigned <= 0.27 && py >= 1.32 && py <= 1.54) {
          pivXSum += xSigned;
          pivYSum += py;
          pivCnt++;
        }
        if (isMage && w >= 0.20 && xSigned >= 0.21 && xSigned <= 0.28 && py >= 1.34 && py <= 1.50) {
          pivZSum += posAttr.getZ(i);
          pivZCnt++;
        }
      }
      if (sideMaxAbsX < 0.44) continue;

      // Measure actual shoulder joint per GLB so slender Mage/Elf shoulders never pinch inward
      const pivotAbsX =
        pivCnt >= 6
          ? THREE.MathUtils.clamp(pivXSum / pivCnt, isMage ? 0.210 : 0.162, isMage ? 0.245 : 0.230)
          : isMage
            ? 0.225
            : 0.205;
      const pivotY =
        pivCnt >= 6
          ? THREE.MathUtils.clamp(pivYSum / pivCnt, isMage ? 1.39 : 1.38, isMage ? 1.48 : 1.49)
          : 1.448;
      const pivotZ = pivZCnt >= 6 ? pivZSum / pivZCnt : -0.010;

      let wXSum = 0;
      let wYSum = 0;
      let wZSum = 0;
      let wCnt = 0;
      const bandLo = sideMaxAbsX - 0.16;
      const bandHi = sideMaxAbsX - 0.04;
      for (let i = 0; i < count; i++) {
        if (armWeights[i] < 0.8) continue;
        const xSigned = posAttr.getX(i) * sign;
        if (xSigned >= bandLo && xSigned <= bandHi) {
          wXSum += posAttr.getX(i);
          wYSum += posAttr.getY(i);
          wZSum += posAttr.getZ(i);
          wCnt++;
        }
      }
      if (wCnt === 0) continue;

      const wristX = wXSum / wCnt;
      const wristY = wYSum / wCnt;
      const wristZ = wZSum / wCnt;
      const px = sign * pivotAbsX;
      const vx = (wristX - px) * sign;
      const vy = wristY - pivotY;
      const thetaOut = Math.atan2(Math.max(0.01, vx), Math.max(0.05, -vy));
      const dropAngle = Math.max(0, thetaOut - targetOutwardRad);
      if (dropAngle <= 0.02) continue;

      // Signed rotation around Z: bring +X arm inward (-angle), -X arm inward (+angle)
      const signedRotZ = -sign * dropAngle;
      const cosA = Math.cos(signedRotZ);
      const sinA = Math.sin(signedRotZ);
      const shoulderShiftZ = isMage
        ? THREE.MathUtils.clamp(-0.010 - pivotZ, -0.045, 0.045)
        : 0;
      // Align wrist smoothly into canonical +0.018 Z so elbows & forearms stay untwisted
      const shiftZ = isMage
        ? THREE.MathUtils.clamp(0.018 - (wristZ + shoulderShiftZ), -0.075, 0.065)
        : THREE.MathUtils.clamp(0.018 - wristZ, -0.032, 0.032);

      const wristRadius = Math.hypot(vx, vy);

      for (let i = 0; i < count; i++) {
        const blend = armWeights[i];
        if (blend <= 0.0005) continue;
        const x0 = posAttr.getX(i);
        if (x0 * sign <= 0.05) continue;

        const y0 = posAttr.getY(i);
        const z0 = posAttr.getZ(i);

        // Rotate upper-arm, forearm & hand smoothly (Lv.75 uses linear metric blend to prevent deltoid micro-tears)
        const rotBlend = isLv75Metric
          ? blend
          : isMage
            ? blend >= 0.82
              ? 1.0
              : smoothstep(0.05, 0.82, blend)
            : blend >= 0.85
              ? 1.0
              : smoothstep(0.06, 0.85, blend);
        const localAngle = signedRotZ * rotBlend;
        const cL = rotBlend > 0.999 ? cosA : Math.cos(localAngle);
        const sL = rotBlend > 0.999 ? sinA : Math.sin(localAngle);

        const dx = x0 - px;
        const dy = y0 - pivotY;
        const distArm = Math.hypot(dx, dy);

        const rx = px + dx * cL - dy * sL;
        const ry = pivotY + dx * sL + dy * cL;
        const alignT = isLv75Metric
          ? smoothstep(0.22, Math.max(0.38, wristRadius), distArm) * rotBlend
          : isMage
            ? smoothstep(0.14, Math.max(0.36, wristRadius), distArm) * rotBlend
            : smoothstep(0.24, Math.max(0.36, wristRadius), distArm) * rotBlend;
        const rz = z0 + shoulderShiftZ * rotBlend + shiftZ * alignT;

        posAttr.setXYZ(i, rx, ry, rz);

        if (normAttr) {
          const nx = normAttr.getX(i);
          const ny = normAttr.getY(i);
          const nz = normAttr.getZ(i);
          const rnx = nx * cL - ny * sL;
          const rny = nx * sL + ny * cL;
          const nLen = Math.hypot(rnx, rny, nz) || 1;
          normAttr.setXYZ(i, rnx / nLen, rny / nLen, nz / nLen);
        }
      }
    }
  }

  // Sculpt realistic 5-finger anatomical grip + opposing thumb lock and measure exact wrist-local palm sockets
  const handSockets = sculptAnatomicalHandGrip(geometry, armWeights, {
    isArmoredGauntlet: false,
    measureCurledFistCenter,
  });

  posAttr.needsUpdate = true;
  if (normAttr) normAttr.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { armMask, armWeights, handSockets, metricGraph, isLv75Metric };
}

function extractElfBodySubMeshes(
  sceneRoot: THREE.Object3D,
  tier: MaterialProfileTier,
  isMage = false,
  isAssassin = false,
): CachedSubMesh[] {
  sceneRoot.updateMatrixWorld(true);
  const pbr = resolvePbrProfile(tier);
  const rawMeshes: Array<{
    geometry: THREE.BufferGeometry;
    material: THREE.MeshStandardMaterial;
    partKey: string;
  }> = [];
  const totalBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;

    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
      metalness: pbr.metalness,
      roughness: pbr.roughness,
      envMapIntensity: pbr.envMapIntensity,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
      totalBox.union(geo.boundingBox);
    }
    rawMeshes.push({ geometry: geo, material: mat, partKey: (mesh.name || 'body').toLowerCase() });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) return [];

  // Normalize full assembly into canonical Knight character bounds: height = 1.903m, soles at y = 0, centered X/Z
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  totalBox.getSize(size);
  totalBox.getCenter(center);

  const scale = Math.abs(size.y - 1.903) > 0.025 ? 1.903 / Math.max(0.2, size.y) : 1.0;
  const shiftX = -center.x * scale;
  const shiftY = -totalBox.min.y * scale;
  const shiftZ = -center.z * scale;
  const normMat = new THREE.Matrix4()
    .makeTranslation(shiftX, shiftY, shiftZ)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  const out: CachedSubMesh[] = [];
  for (const part of rawMeshes) {
    const geo = part.geometry;
    geo.applyMatrix4(normMat);

    geo.deleteAttribute('skinIndex');
    geo.deleteAttribute('skinWeight');
    const armorData = prepareElfAPoseGeometry(
      geo,
      isMage,
      !isMage && !isAssassin,
      isAssassin,
      tier === 'lv75',
    );
    bakeCharacterSkinAttributes(geo, 'body', armorData, undefined, isMage, isAssassin);
    if (!geo.getAttribute('normal')) {
      geo.computeVertexNormals();
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    out.push({ geometry: geo, material: part.material, handSockets: armorData.handSockets });
  }

  return out;
}

function extractEquippedCrossbowParts(sceneRoot: THREE.Object3D, targetLength = 1.35): CachedSubMesh[] {
  sceneRoot.updateMatrixWorld(true);
  const rawMeshes: CachedSubMesh[] = [];
  const totalBox = new THREE.Box3();
  const meshBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: srcMat?.emissiveIntensity ?? 1.2,
      metalness: Math.max(0.4, srcMat?.metalness ?? 0.6),
      roughness: Math.min(0.45, srcMat?.roughness ?? 0.3),
      envMapIntensity: 1.3,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      meshBox.copy(geo.boundingBox);
      totalBox.union(meshBox);
    }
    rawMeshes.push({ geometry: geo, material: mat });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) return [];

  const center = new THREE.Vector3();
  totalBox.getCenter(center);
  const size = new THREE.Vector3();
  totalBox.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 0.01);
  const scale = targetLength / maxDim;

  const centerAndScaleMat = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y - size.y * 0.1, -center.z));

  const alignedMeshes: CachedSubMesh[] = [];
  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(centerAndScaleMat);
    part.geometry.computeVertexNormals();
    part.geometry.computeBoundingBox();
    alignedMeshes.push(part);
  }
  return alignedMeshes;
}

function extractEquippedBowParts(sceneRoot: THREE.Object3D, targetHeight = 1.38): CachedSubMesh[] {
  sceneRoot.updateMatrixWorld(true);
  const rawMeshes: CachedSubMesh[] = [];
  const totalBox = new THREE.Box3();
  const meshBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
      metalness: Math.max(0.35, srcMat?.metalness ?? 0.55),
      roughness: Math.min(0.48, srcMat?.roughness ?? 0.34),
      envMapIntensity: 1.2,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      meshBox.copy(geo.boundingBox);
      totalBox.union(meshBox);
    }
    rawMeshes.push({ geometry: geo, material: mat });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) return [];

  // Sample vertices across all parts to find true farthest-point limb-to-limb chord axis
  const samples: THREE.Vector3[] = [];
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 320));
    for (let i = 0; i < pos.count; i += step) {
      samples.push(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
    }
  }
  const majorDir = new THREE.Vector3(0, 1, 0);
  if (samples.length >= 2) {
    let bestD2 = -1;
    let pA = samples[0];
    let pB = samples[1];
    for (let i = 0; i < samples.length; i++) {
      const a = samples[i];
      for (let j = i + 1; j < samples.length; j++) {
        const d2 = a.distanceToSquared(samples[j]);
        if (d2 > bestD2) {
          bestD2 = d2;
          pA = a;
          pB = samples[j];
        }
      }
    }
    if (bestD2 > 0.01) {
      majorDir.subVectors(pB, pA).normalize();
      if (majorDir.y < 0) majorDir.negate();
    }
  }

  // Rotate limb-to-limb major axis onto +Y (handles vertical bow1..50 and tilted/horizontal effbow-v1)
  const alignQuat = new THREE.Quaternion().setFromUnitVectors(majorDir, new THREE.Vector3(0, 1, 0));
  const alignMat = new THREE.Matrix4().makeRotationFromQuaternion(alignQuat);

  const alignedBox = new THREE.Box3();
  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(alignMat);
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) alignedBox.union(part.geometry.boundingBox);
  }

  // Rotate around Y so the narrow thickness axis aligns with X and bow curve lies in YZ plane
  const postSize = new THREE.Vector3();
  alignedBox.getSize(postSize);
  let bestYaw = 0;
  let minSpanX = Infinity;
  for (let deg = 0; deg < 180; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const cY = Math.cos(rad);
    const sY = Math.sin(rad);
    let lo = Infinity;
    let hi = -Infinity;
    for (const part of rawMeshes) {
      const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos) continue;
      const step = Math.max(1, Math.floor(pos.count / 180));
      for (let i = 0; i < pos.count; i += step) {
        const rx = pos.getX(i) * cY + pos.getZ(i) * sY;
        if (rx < lo) lo = rx;
        if (rx > hi) hi = rx;
      }
    }
    if (hi - lo < minSpanX) {
      minSpanX = hi - lo;
      bestYaw = rad;
    }
  }
  if (bestYaw > 0.001) {
    const yawMat = new THREE.Matrix4().makeRotationY(bestYaw);
    alignedBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(yawMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) alignedBox.union(part.geometry.boundingBox);
    }
  } else if (postSize.x > postSize.z * 1.15) {
    const yawMat = new THREE.Matrix4().makeRotationY(Math.PI * 0.5);
    alignedBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(yawMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) alignedBox.union(part.geometry.boundingBox);
    }
  }

  // Verify bow arch belly (mid-Y grip) points +Z forward and limb tips sweep -Z toward string
  const yCenter = (alignedBox.min.y + alignedBox.max.y) * 0.5;
  const yHalf = Math.max(0.05, (alignedBox.max.y - alignedBox.min.y) * 0.5);
  let midZSum = 0;
  let midZCnt = 0;
  let tipZSum = 0;
  let tipZCnt = 0;
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 300));
    for (let i = 0; i < pos.count; i += step) {
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      if (Math.abs(py - yCenter) < yHalf * 0.16) {
        midZSum += pz;
        midZCnt++;
      } else if (Math.abs(py - yCenter) > yHalf * 0.72) {
        tipZSum += pz;
        tipZCnt++;
      }
    }
  }
  if (midZCnt > 0 && tipZCnt > 0 && midZSum / midZCnt < tipZSum / tipZCnt) {
    const flipYMat = new THREE.Matrix4().makeRotationY(Math.PI);
    alignedBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(flipYMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) alignedBox.union(part.geometry.boundingBox);
    }
  }

  // Scan central bow band to isolate the narrowest leather riser handle slice (ignoring winged guards/feathers)
  const finalSize = new THREE.Vector3();
  const finalCenter = new THREE.Vector3();
  alignedBox.getSize(finalSize);
  alignedBox.getCenter(finalCenter);

  const bowSlices = 20;
  const bandHalfY = finalSize.y * 0.095;
  const approxScale = targetHeight / Math.max(0.1, finalSize.y);

  // Exclude baked bowstring behind the riser so (0,0,0) lands dead-center inside the leather grip handle
  let bandMinZ = Infinity;
  let bandMaxZ = -Infinity;
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i) - finalCenter.y) > bandHalfY) continue;
      if (Math.abs(pos.getX(i) - finalCenter.x) > finalSize.y * 0.032) continue;
      const pz = pos.getZ(i);
      if (pz < bandMinZ) bandMinZ = pz;
      if (pz > bandMaxZ) bandMaxZ = pz;
    }
  }
  const hasBakedString =
    Number.isFinite(bandMinZ) &&
    Number.isFinite(bandMaxZ) &&
    (bandMaxZ - bandMinZ) * approxScale > 0.12;
  const riserZCutoff = hasBakedString ? bandMaxZ - (bandMaxZ - bandMinZ) * 0.45 : -Infinity;

  let bestSliceY = finalCenter.y;
  let minRiserSpanZ = Infinity;
  let bestSliceMidZ = finalCenter.z;

  for (let s = 0; s < bowSlices; s++) {
    const yLo = finalCenter.y - bandHalfY + (2 * bandHalfY * s) / bowSlices;
    const yHi = finalCenter.y - bandHalfY + (2 * bandHalfY * (s + 1)) / bowSlices;
    let sMinZ = Infinity;
    let sMaxZ = -Infinity;
    let sZSum = 0;
    let sCnt = 0;
    for (const part of rawMeshes) {
      const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos) continue;
      for (let i = 0; i < pos.count; i++) {
        const py = pos.getY(i);
        if (py < yLo || py > yHi) continue;
        if (Math.abs(pos.getX(i) - finalCenter.x) > finalSize.y * 0.032) continue;
        const pz = pos.getZ(i);
        if (pz < riserZCutoff) continue;
        if (pz < sMinZ) sMinZ = pz;
        if (pz > sMaxZ) sMaxZ = pz;
        sZSum += pz;
        sCnt++;
      }
    }
    if (sCnt >= 6 && sMaxZ > sMinZ) {
      const zSpan = sMaxZ - sMinZ;
      if (zSpan < minRiserSpanZ) {
        minRiserSpanZ = zSpan;
        bestSliceY = (yLo + yHi) * 0.5;
        bestSliceMidZ = sZSum / sCnt;
      }
    }
  }

  let gripXSum = 0;
  let gripZSum = 0;
  let gripCnt = 0;
  const maxRiserDeltaZ = Math.max(finalSize.y * 0.025, Number.isFinite(minRiserSpanZ) ? minRiserSpanZ * 0.72 : finalSize.y * 0.03);
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const pz = pos.getZ(i);
      if (pz < riserZCutoff) continue;
      if (
        Math.abs(pos.getY(i) - bestSliceY) <= finalSize.y * 0.026 &&
        Math.abs(pos.getX(i) - finalCenter.x) <= finalSize.y * 0.032 &&
        Math.abs(pz - bestSliceMidZ) <= maxRiserDeltaZ
      ) {
        gripXSum += pos.getX(i);
        gripZSum += pz;
        gripCnt++;
      }
    }
  }
  const gripX = gripCnt > 0 ? gripXSum / gripCnt : finalCenter.x;
  const gripZ = gripCnt > 0 ? gripZSum / gripCnt : bestSliceMidZ;

  const scale = approxScale;
  const normMat = new THREE.Matrix4()
    .makeTranslation(-gripX * scale, -bestSliceY * scale, -gripZ * scale)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(normMat);
    if (!part.geometry.getAttribute('normal')) {
      part.geometry.computeVertexNormals();
    }
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }

  return rawMeshes;
}

function computeEquippedBowSpinePoints(parts: CachedSubMesh[]): THREE.Vector3[] | null {
  if (!parts || parts.length === 0) return null;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const part of parts) {
    part.geometry.computeBoundingBox();
    const bb = part.geometry.boundingBox;
    if (!bb) continue;
    if (bb.min.y < minY) minY = bb.min.y;
    if (bb.max.y > maxY) maxY = bb.max.y;
  }
  const spanY = maxY - minY;
  if (!Number.isFinite(spanY) || spanY < 0.25) return null;

  const sliceCount = 13;
  const yStart = minY + spanY * 0.03;
  const yEnd = maxY - spanY * 0.03;
  const halfBand = (yEnd - yStart) / (sliceCount * 1.45);
  const rawPts: Array<THREE.Vector3 | null> = [];

  for (let s = 0; s < sliceCount; s++) {
    const t = sliceCount > 1 ? s / (sliceCount - 1) : 0.5;
    const targetY = yStart + (yEnd - yStart) * t;
    const zVals: number[] = [];
    const xVals: number[] = [];
    for (const part of parts) {
      const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos) continue;
      for (let i = 0; i < pos.count; i++) {
        const py = pos.getY(i);
        if (Math.abs(py - targetY) > halfBand) continue;
        const px = pos.getX(i);
        if (Math.abs(px) > 0.14) continue;
        xVals.push(px);
        zVals.push(pos.getZ(i));
      }
    }
    if (zVals.length >= 3) {
      zVals.sort((a, b) => a - b);
      xVals.sort((a, b) => a - b);
      // Use 42%-78% quantile Z to stay centered on solid bow stave rather than thin rear bowstring
      const loIdx = Math.floor(zVals.length * 0.42);
      const hiIdx = Math.max(loIdx + 1, Math.ceil(zVals.length * 0.78));
      let zSum = 0;
      for (let k = loIdx; k < hiIdx; k++) zSum += zVals[k];
      const zMid = zSum / (hiIdx - loIdx);
      const xMed = xVals[Math.floor(xVals.length * 0.5)];
      rawPts.push(new THREE.Vector3(xMed * 0.35, targetY, zMid));
    } else {
      rawPts.push(null);
    }
  }

  const validPts = rawPts.filter((p): p is THREE.Vector3 => p !== null);
  if (validPts.length < 5) return null;

  // Gentle Laplacian smooth on interior points for silky-smooth tube tangent continuity
  const smoothed = validPts.map((p, idx) => {
    if (idx === 0 || idx === validPts.length - 1) return p.clone();
    return new THREE.Vector3(
      validPts[idx - 1].x * 0.22 + p.x * 0.56 + validPts[idx + 1].x * 0.22,
      p.y,
      validPts[idx - 1].z * 0.22 + p.z * 0.56 + validPts[idx + 1].z * 0.22,
    );
  });
  return smoothed;
}

function computeEquippedBowStringMeta(parts: CachedSubMesh[]): EquippedBowStringMeta | null {
  if (!parts || parts.length === 0) return null;
  const rearMidZ: number[] = [];
  const rearMidX: number[] = [];
  for (const part of parts) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 12000));
    for (let i = 0; i < pos.count; i += step) {
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      if (Math.abs(py) < 0.25 && pz < -0.10) {
        rearMidX.push(pos.getX(i));
        rearMidZ.push(pz);
      }
    }
  }
  if (rearMidZ.length < 12) return null;
  rearMidZ.sort((a, b) => a - b);
  rearMidX.sort((a, b) => a - b);
  const medZ = rearMidZ[Math.floor(rearMidZ.length * 0.5)];
  const medX = rearMidX[Math.floor(rearMidX.length * 0.5)];

  // Fit 3D line (x(y), z(y)) across baked bowstring cluster so tilted models align to <1mm
  let sumY = 0;
  let sumX = 0;
  let sumZ = 0;
  let sumYY = 0;
  let sumYX = 0;
  let sumYZ = 0;
  let cnt = 0;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const part of parts) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 24000));
    for (let i = 0; i < pos.count; i += step) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      if (Math.abs(pz - medZ) > 0.014 || Math.abs(px - medX) > 0.020) continue;
      sumY += py;
      sumX += px;
      sumZ += pz;
      sumYY += py * py;
      sumYX += py * px;
      sumYZ += py * pz;
      cnt++;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }

  if (cnt < 20 || !Number.isFinite(minY) || !Number.isFinite(maxY) || maxY - minY < 0.7) {
    return null;
  }

  const denom = cnt * sumYY - sumY * sumY;
  const slopeX = Math.abs(denom) > 1e-6 ? THREE.MathUtils.clamp((cnt * sumYX - sumY * sumX) / denom, -0.05, 0.05) : 0;
  const slopeZ = Math.abs(denom) > 1e-6 ? THREE.MathUtils.clamp((cnt * sumYZ - sumY * sumZ) / denom, -0.06, 0.06) : 0;
  const baseX = (sumX - slopeX * sumY) / cnt;
  const baseZ = (sumZ - slopeZ * sumY) / cnt;

  // Trim 5mm inside extreme tips so cylinder caps sit cleanly inside the bow horn notches
  const topY = maxY - 0.005;
  const botY = minY + 0.005;

  return {
    top: [baseX + slopeX * topY, topY, baseZ + slopeZ * topY],
    bot: [baseX + slopeX * botY, botY, baseZ + slopeZ * botY],
    restNock: [baseX, 0, baseZ],
  };
}

function extractWeaponSubMesh(sceneRoot: THREE.Object3D): CachedSubMesh | null {
  let picked: CachedSubMesh | null = null;
  const pbr = resolvePbrProfile('aura');

  sceneRoot.traverse((obj) => {
    if (picked || !(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;

    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
      metalness: pbr.metalness,
      roughness: pbr.roughness,
      envMapIntensity: pbr.envMapIntensity,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    if (!geo.getAttribute('normal')) {
      geo.computeVertexNormals();
    }
    geo.computeBoundingSphere();
    picked = { geometry: geo, material: mat };
  });

  return picked;
}

function collectSkillGlbMeshes(sceneRoot: THREE.Object3D | null): CachedSubMesh[] {
  if (!sceneRoot) return [];
  sceneRoot.updateMatrixWorld(true);
  const pbr = resolvePbrProfile('aura');
  const out: CachedSubMesh[] = [];

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;

    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x0ea5e9),
      emissiveIntensity: Math.max(0.65, srcMat?.emissiveIntensity ?? 0.85),
      metalness: Math.max(0.45, pbr.metalness),
      roughness: Math.min(0.42, pbr.roughness),
      envMapIntensity: pbr.envMapIntensity,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    out.push({ geometry: geo, material: mat });
  });

  return out;
}

/** Normalizes bowkill.glb so arrowhead points along +Z with total length ~1.12m centered at origin */
function extractNormalizedBowKillParts(sceneRoot: THREE.Object3D | null): CachedSubMesh[] {
  const parts = collectSkillGlbMeshes(sceneRoot);
  if (parts.length === 0) return [];

  const rotMat = new THREE.Matrix4().makeRotationX(Math.PI * 0.5); // +Y tip -> +Z
  const box = new THREE.Box3();
  for (const part of parts) {
    part.geometry.applyMatrix4(rotMat);
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = 1.12 / Math.max(0.1, size.z);
  const normMat = new THREE.Matrix4()
    .makeTranslation(-center.x * scale, -center.y * scale, -center.z * scale)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  for (const part of parts) {
    part.geometry.applyMatrix4(normMat);
    if (!part.geometry.getAttribute('normal')) {
      part.geometry.computeVertexNormals();
    }
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return parts;
}

function extractEquippedOrbParts(sceneRoot: THREE.Object3D, targetDiameter = 0.25): CachedSubMesh[] {
  sceneRoot.updateMatrixWorld(true);
  const rawMeshes: CachedSubMesh[] = [];
  const totalBox = new THREE.Box3();
  const meshBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x2e1065),
      emissiveIntensity: Math.max(0.45, srcMat?.emissiveIntensity ?? 0.65),
      metalness: Math.max(0.32, srcMat?.metalness ?? 0.45),
      roughness: Math.min(0.42, srcMat?.roughness ?? 0.28),
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      meshBox.copy(geo.boundingBox);
      totalBox.union(meshBox);
    }
    rawMeshes.push({ geometry: geo, material: mat });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) return [];

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  totalBox.getSize(size);
  totalBox.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z, 0.01);
  const scale = targetDiameter / maxDim;

  const normMat = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));

  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(normMat);
    if (!part.geometry.getAttribute('normal')) {
      part.geometry.computeVertexNormals();
    }
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return rawMeshes;
}

/**
 * Normalizes Mage wizard staff GLBs (`orblv1..50.glb`) to full length (`~1.66m`) along +Y:
 *  - Verifies ornate crystal/crescent head points +Y
 *  - Centers the slender shaft grip band (~43.5% height) at hand origin `(0, 0, 0)`
 *    so the crystal tip rises ~0.94m above the fist and lower shaft extends ~0.72m below.
 */
function extractEquippedStaffParts(sceneRoot: THREE.Object3D, targetHeight = 1.66): CachedSubMesh[] {
  sceneRoot.updateMatrixWorld(true);
  const rawMeshes: CachedSubMesh[] = [];
  const totalBox = new THREE.Box3();
  const meshBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x2e1065),
      emissiveIntensity: Math.max(0.42, srcMat?.emissiveIntensity ?? 0.6),
      metalness: Math.max(0.45, srcMat?.metalness ?? 0.55),
      roughness: Math.min(0.4, srcMat?.roughness ?? 0.28),
      envMapIntensity: 1.32,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      meshBox.copy(geo.boundingBox);
      totalBox.union(meshBox);
    }
    rawMeshes.push({ geometry: geo, material: mat });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) return [];

  const size = new THREE.Vector3();
  totalBox.getSize(size);

  // Align longest staff axis with +Y
  if (size.x > size.y * 1.15 || size.z > size.y * 1.15) {
    const rotMat =
      size.x >= size.z
        ? new THREE.Matrix4().makeRotationZ(Math.PI * 0.5)
        : new THREE.Matrix4().makeRotationX(Math.PI * 0.5);
    totalBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(rotMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) totalBox.union(part.geometry.boundingBox);
    }
  }

  // Ensure the heavier/ornate crystal staff head points UP (+Y)
  const yMid = (totalBox.min.y + totalBox.max.y) * 0.5;
  const ySpan = Math.max(0.05, totalBox.max.y - totalBox.min.y);
  let upperR = 0;
  let upperN = 0;
  let lowerR = 0;
  let lowerN = 0;
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 240));
    for (let i = 0; i < pos.count; i += step) {
      const py = pos.getY(i);
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (py > yMid + ySpan * 0.18) {
        upperR += r;
        upperN++;
      } else if (py < yMid - ySpan * 0.18) {
        lowerR += r;
        lowerN++;
      }
    }
  }
  const avgUp = upperN > 0 ? upperR / upperN : 0;
  const avgLo = lowerN > 0 ? lowerR / lowerN : 0;
  if (avgLo > avgUp * 1.12) {
    const flipMat = new THREE.Matrix4().makeRotationZ(Math.PI);
    totalBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(flipMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) totalBox.union(part.geometry.boundingBox);
    }
  }

  // Rotate widest crescent/crystal head plane cleanly to face forward-outward
  totalBox.getSize(size);
  if (size.z > size.x * 1.25) {
    const yawMat = new THREE.Matrix4().makeRotationY(Math.PI * 0.5);
    totalBox.makeEmpty();
    for (const part of rawMeshes) {
      part.geometry.applyMatrix4(yawMat);
      part.geometry.computeBoundingBox();
      if (part.geometry.boundingBox) totalBox.union(part.geometry.boundingBox);
    }
    totalBox.getSize(size);
  }

  // Center ergonomic upper-mid staff grip (~45% height) strictly on the slender core shaft axis
  const center = new THREE.Vector3();
  totalBox.getCenter(center);
  const gripRawY = totalBox.min.y + size.y * 0.45;
  let minAxisR = Infinity;
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 400));
    for (let i = 0; i < pos.count; i += step) {
      if (Math.abs(pos.getY(i) - gripRawY) < size.y * 0.055) {
        const r = Math.hypot(pos.getX(i) - center.x, pos.getZ(i) - center.z);
        if (r < minAxisR) minAxisR = r;
      }
    }
  }
  const coreRadiusLimit = Math.max(size.y * 0.036, Number.isFinite(minAxisR) ? minAxisR + size.y * 0.032 : size.y * 0.045);
  let gripXSum = 0;
  let gripZSum = 0;
  let gripCnt = 0;
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 400));
    for (let i = 0; i < pos.count; i += step) {
      if (Math.abs(pos.getY(i) - gripRawY) < size.y * 0.055) {
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        if (Math.hypot(px - center.x, pz - center.z) <= coreRadiusLimit) {
          gripXSum += px;
          gripZSum += pz;
          gripCnt++;
        }
      }
    }
  }
  const gripX = gripCnt > 0 ? gripXSum / gripCnt : center.x;
  const gripZ = gripCnt > 0 ? gripZSum / gripCnt : center.z;

  const scale = targetHeight / Math.max(0.1, size.y);
  const normMat = new THREE.Matrix4()
    .makeTranslation(-gripX * scale, -gripRawY * scale, -gripZ * scale)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(normMat);
    if (!part.geometry.getAttribute('normal')) {
      part.geometry.computeVertexNormals();
    }
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return rawMeshes;
}

function computeEquippedOrbTipMeta(parts: readonly CachedSubMesh[]): EquippedOrbTipMeta | undefined {
  if (!parts || parts.length === 0) return undefined;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const part of parts) {
    const bb = part.geometry.boundingBox;
    if (bb) {
      if (bb.min.y < minY) minY = bb.min.y;
      if (bb.max.y > maxY) maxY = bb.max.y;
    }
  }
  if (!Number.isFinite(maxY) || !Number.isFinite(minY)) return undefined;
  const span = Math.max(0.4, maxY - minY);
  const headThreshold = maxY - Math.min(0.42, span * 0.25);

  let weightedY = 0;
  let weightSum = 0;
  let rSqSum = 0;
  let rCnt = 0;
  let maxHeadR = 0;
  for (const part of parts) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 480));
    for (let i = 0; i < pos.count; i += step) {
      const py = pos.getY(i);
      if (py >= headThreshold) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        const w = 0.25 + r * 3.0;
        weightedY += py * w;
        weightSum += w;
        if (r > 0.025) {
          rSqSum += r * r;
          rCnt++;
        }
        if (r > maxHeadR) maxHeadR = r;
      }
    }
  }
  const tipY = weightSum > 0.001 ? weightedY / weightSum : maxY - span * 0.11;
  const rmsR = rCnt > 0 ? Math.sqrt(rSqSum / rCnt) : 0.11;
  const tipRadius = THREE.MathUtils.clamp(Math.max(rmsR * 1.18, maxHeadR * 0.72), 0.125, 0.23);
  return { tipY, tipRadius };
}

const ARMOR_CLASS_TIER_FALLBACK_HEX: Record<CharacterClass, Record<ArmorSetTier, number>> = {
  knight: {
    lv1: 0x93c5fd,
    lv10: 0x4ade80,
    lv20: 0x38bdf8,
    lv30: 0xc084fc,
    lv40: 0xfbbf24,
    lv50: 0xf43f5e,
    lv75: 0xf97316,
  },
  elf: {
    lv1: 0x86efac,
    lv10: 0x34d399,
    lv20: 0x38bdf8,
    lv30: 0xd8b4fe,
    lv40: 0x22c55e,
    lv50: 0xfb7185,
    lv75: 0xf59e0b,
  },
  mage: {
    lv1: 0x93c5fd,
    lv10: 0x67e8f9,
    lv20: 0x818cf8,
    lv30: 0xc084fc,
    lv40: 0xf472b6,
    lv50: 0xe879f9,
    lv75: 0xa855f7,
  },
  assassin: {
    lv1: 0xdc2626,
    lv10: 0xdc2626,
    lv20: 0xdc2626,
    lv30: 0xdc2626,
    lv40: 0xdc2626,
    lv50: 0xe11d48,
    lv75: 0xdc2626,
  },
};

const ARMOR_CLASS_TIER_SECONDARY_HEX: Record<CharacterClass, Record<ArmorSetTier, number>> = {
  knight: {
    lv1: 0xffffff,
    lv10: 0xdcfce7,
    lv20: 0xe0f2fe,
    lv30: 0xf3e8ff,
    lv40: 0xfef9c3,
    lv50: 0xffe4e6,
    lv75: 0x1c1917,
  },
  elf: {
    lv1: 0xdcfce7,
    lv10: 0xa7f3d0,
    lv20: 0xe0f2fe,
    lv30: 0xf3e8ff,
    lv40: 0x86efac,
    lv50: 0xffe4e6,
    lv75: 0xdc2626,
  },
  mage: {
    lv1: 0xe0f2fe,
    lv10: 0xcffafe,
    lv20: 0xe0e7ff,
    lv30: 0x1e1b4b,
    lv40: 0xfce7f3,
    lv50: 0x1e1b4b,
    lv75: 0x1e1b4b,
  },
  assassin: {
    lv1: 0x050206,
    lv10: 0x050206,
    lv20: 0x050206,
    lv30: 0x050206,
    lv40: 0x050206,
    lv50: 0x050206,
    lv75: 0x050206,
  },
};

const BOW_TIER_FALLBACK_HEX: Record<ArmorSetTier, number> = {
  lv1: 0x93c5fd,
  lv10: 0x4ade80,
  lv20: 0x38bdf8,
  lv30: 0xc084fc,
  lv40: 0x22c55e,
  lv50: 0xf43f5e,
  lv75: 0xff4500,
};

function sampleSubMeshesDualColors(
  parts: readonly (CachedSubMesh | null)[],
  fallbackPrimaryHex: number,
  fallbackSecondaryHex: number,
): { primary: THREE.Color; secondary: THREE.Color } {
  const fallbackPrimary = new THREE.Color(fallbackPrimaryHex);
  const fallbackSecondary = new THREE.Color(fallbackSecondaryHex);
  if (typeof document === 'undefined') {
    return { primary: fallbackPrimary, secondary: fallbackSecondary };
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { primary: fallbackPrimary, secondary: fallbackSecondary };

    interface ColorSample {
      r: number;
      g: number;
      b: number;
      w: number;
      sat: number;
      luma: number;
    }
    const samples: ColorSample[] = [];
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let wSum = 0;

    for (const part of parts) {
      if (!part) continue;
      const img = part.material.map?.image as CanvasImageSource | undefined;
      if (!img) continue;
      ctx.clearRect(0, 0, 32, 32);
      ctx.drawImage(img, 0, 0, 32, 32);
      const data = ctx.getImageData(0, 0, 32, 32).data;
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 64) continue;
        const r = data[i] / 255;
        const g = data[i + 1] / 255;
        const b = data[i + 2] / 255;
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luma < 0.04 || luma > 0.96) continue;
        const sat = maxC > 0.01 ? (maxC - minC) / maxC : 0;
        const w = 0.16 + sat * 4.2 + (luma > 0.35 && luma < 0.78 ? 0.35 : 0);
        rSum += r * w;
        gSum += g * w;
        bSum += b * w;
        wSum += w;
        samples.push({ r, g, b, w, sat, luma });
      }
    }

    if (wSum <= 0.2 || samples.length === 0) {
      return { primary: fallbackPrimary, secondary: fallbackSecondary };
    }

    const primary = new THREE.Color(rSum / wSum, gSum / wSum, bSum / wSum);
    const pHsl = { h: 0, s: 0, l: 0 };
    primary.getHSL(pHsl);
    // Keep vivid flame-friendly luminance & saturation anchored tightly to the model's real palette
    if (pHsl.s < 0.18) {
      // Mostly achromatic armor (obsidian/silver) -> nudge slightly toward vibrant fallback accent while preserving temperature
      primary.lerp(fallbackPrimary, 0.35);
      primary.getHSL(pHsl);
    }
    pHsl.l = THREE.MathUtils.clamp(pHsl.l, 0.46, 0.72);
    pHsl.s = THREE.MathUtils.clamp(Math.max(pHsl.s, 0.44), 0.38, 0.94);
    primary.setHSL(pHsl.h, pHsl.s, pHsl.l);

    // Find a contrasting secondary color directly from distinct regions of the model texture
    let sR = 0;
    let sG = 0;
    let sB = 0;
    let sW = 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const distSq =
        (s.r - primary.r) * (s.r - primary.r) +
        (s.g - primary.g) * (s.g - primary.g) +
        (s.b - primary.b) * (s.b - primary.b);
      if (distSq < 0.055) continue;
      const cw = (0.35 + distSq * 2.2) * (0.25 + s.sat * 2.2);
      sR += s.r * cw;
      sG += s.g * cw;
      sB += s.b * cw;
      sW += cw;
    }

    let secondary: THREE.Color;
    if (sW > 0.15) {
      secondary = new THREE.Color(sR / sW, sG / sW, sB / sW);
      const sHsl = { h: 0, s: 0, l: 0 };
      secondary.getHSL(sHsl);
      sHsl.l = THREE.MathUtils.clamp(sHsl.l, 0.14, 0.78);
      secondary.setHSL(sHsl.h, THREE.MathUtils.clamp(sHsl.s, 0.18, 0.92), sHsl.l);
    } else {
      secondary = fallbackSecondary.clone();
    }
    return { primary, secondary };
  } catch {
    // Ignore CORS / Canvas taint fallback gracefully
  }
  return { primary: fallbackPrimary, secondary: fallbackSecondary };
}

function sampleSubMeshesAccentColor(
  parts: readonly (CachedSubMesh | null)[],
  fallbackHex: number,
): THREE.Color {
  return sampleSubMeshesDualColors(parts, fallbackHex, fallbackHex).primary;
}

function splitTriangleSubset(
  srcGeo: THREE.BufferGeometry,
  keepPredicate: (cx: number, cy: number, cz: number) => boolean,
): THREE.BufferGeometry | null {
  const posAttr = srcGeo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count === 0) return null;
  const normAttr = srcGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = srcGeo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const indexAttr = srcGeo.getIndex();

  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  const newIndices: number[] = [];
  const remap = new Map<number, number>();
  const posOut: number[] = [];
  const normOut: number[] = [];
  const uvOut: number[] = [];

  const emitVertex = (oldIdx: number): number => {
    const existing = remap.get(oldIdx);
    if (existing !== undefined) return existing;
    const nextIdx = posOut.length / 3;
    remap.set(oldIdx, nextIdx);
    posOut.push(posAttr.getX(oldIdx), posAttr.getY(oldIdx), posAttr.getZ(oldIdx));
    if (normAttr) {
      normOut.push(normAttr.getX(oldIdx), normAttr.getY(oldIdx), normAttr.getZ(oldIdx));
    }
    if (uvAttr) {
      uvOut.push(uvAttr.getX(oldIdx), uvAttr.getY(oldIdx));
    }
    return nextIdx;
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
    const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
    const cz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;
    if (keepPredicate(cx, cy, cz)) {
      newIndices.push(emitVertex(i0), emitVertex(i1), emitVertex(i2));
    }
  }

  if (newIndices.length === 0) return null;

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(posOut, 3));
  if (normAttr && normOut.length === posOut.length) {
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normOut, 3));
  }
  if (uvAttr && uvOut.length > 0) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uvOut, 2));
  }
  out.setIndex(newIndices);
  if (!out.getAttribute('normal')) {
    out.computeVertexNormals();
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Extracts transformed Mage body + flapping back wings from `mageaura-v1.glb`.
 * Separates rear wing geometry so left/right wing bones animate continuous flapping while body follows 26-bone rig.
 */
function extractMageAuraAndWingParts(sceneRoot: THREE.Object3D): {
  bodyParts: CachedSubMesh[];
  wings: { left: CachedSubMesh | null; right: CachedSubMesh | null };
} {
  sceneRoot.updateMatrixWorld(true);
  const pbrAura = resolvePbrProfile('aura');
  const pbrWing = resolvePbrProfile('wing');
  const rawMeshes: Array<{
    geometry: THREE.BufferGeometry;
    srcMat: THREE.MeshStandardMaterial;
    nameLower: string;
  }> = [];
  const totalBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
      totalBox.union(geo.boundingBox);
    }
    rawMeshes.push({ geometry: geo, srcMat, nameLower: (mesh.name || '').toLowerCase() });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) {
    return { bodyParts: [], wings: { left: null, right: null } };
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  totalBox.getSize(size);
  totalBox.getCenter(center);

  // Measure central torso/head/feet column (wide enough to capture both boots) so towering wing tips don't shrink or lift the Mage body
  let coreMinY = Infinity;
  let coreMaxY = -Infinity;
  let coreZSum = 0;
  let coreZCount = 0;
  const colHalfX = Math.max(0.24, size.x * 0.36);
  for (const part of rawMeshes) {
    const pos = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const step = Math.max(1, Math.floor(pos.count / 1200));
    for (let i = 0; i < pos.count; i += step) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      if (Math.abs(px - center.x) < colHalfX && pz > center.z - size.z * 0.30) {
        if (py < coreMinY) coreMinY = py;
        if (py > coreMaxY) coreMaxY = py;
        coreZSum += pz;
        coreZCount++;
      }
    }
  }
  const bodySpanY = coreMaxY > coreMinY + 0.25 ? coreMaxY - coreMinY : size.y;
  const baseMinY = coreMaxY > coreMinY + 0.25 ? coreMinY : totalBox.min.y;
  const baseCenterZ = coreZCount > 0 ? coreZSum / coreZCount : center.z;
  const scale = Math.abs(bodySpanY - 1.903) > 0.025 ? 1.903 / Math.max(0.2, bodySpanY) : 1.0;

  const normMat = new THREE.Matrix4()
    .makeTranslation(-center.x * scale, -baseMinY * scale, -baseCenterZ * scale)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  const cloneMat = (srcMat: THREE.MeshStandardMaterial | undefined, profile: { metalness: number; roughness: number; envMapIntensity: number }) => {
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
      metalness: profile.metalness,
      roughness: profile.roughness,
      envMapIntensity: profile.envMapIntensity,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }
    return mat;
  };

  const bodyParts: CachedSubMesh[] = [];
  const leftWingGeos: THREE.BufferGeometry[] = [];
  const rightWingGeos: THREE.BufferGeometry[] = [];
  const leftWingSeamPts: number[] = [];
  const rightWingSeamPts: number[] = [];
  let leftWingMat: THREE.MeshStandardMaterial | null = null;
  let rightWingMat: THREE.MeshStandardMaterial | null = null;

  const isWingTri = (cx: number, cy: number, cz: number): boolean =>
    cz < -0.145 &&
    Math.abs(cx) > 0.18 &&
    cy > 1.04 &&
    (Math.abs(cx) > 0.28 || cz < -0.22 || cy > 1.54);

  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(normMat);
    const namedWing = /wing|feather|fly/.test(part.nameLower);
    if (namedWing) {
      const lGeo = splitTriangleSubset(part.geometry, (cx) => cx <= 0.002);
      const rGeo = splitTriangleSubset(part.geometry, (cx) => cx >= -0.002);
      part.geometry.dispose();
      if (lGeo) {
        leftWingGeos.push(lGeo);
        if (!leftWingMat) leftWingMat = cloneMat(part.srcMat, pbrWing);
      }
      if (rGeo) {
        rightWingGeos.push(rGeo);
        if (!rightWingMat) rightWingMat = cloneMat(part.srcMat, pbrWing);
      }
      continue;
    }

    const lGeo = splitTriangleSubset(part.geometry, (cx, cy, cz) => cx <= 0.002 && isWingTri(cx, cy, cz));
    const rGeo = splitTriangleSubset(part.geometry, (cx, cy, cz) => cx >= -0.002 && isWingTri(cx, cy, cz));
    const bodyGeo =
      lGeo || rGeo
        ? splitTriangleSubset(part.geometry, (cx, cy, cz) => !isWingTri(cx, cy, cz))
        : part.geometry;

    if (lGeo || rGeo) {
      const posAttr = part.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (posAttr) {
        const indexAttr = part.geometry.getIndex();
        const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
        const bodyKeys = new Set<string>();
        const keyOf = (vi: number): string =>
          `${Math.round(posAttr.getX(vi) * 2000)}_${Math.round(posAttr.getY(vi) * 2000)}_${Math.round(posAttr.getZ(vi) * 2000)}`;
        for (let t = 0; t < triCount; t++) {
          const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
          const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
          const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
          const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
          const cz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;
          if (!isWingTri(cx, cy, cz)) {
            bodyKeys.add(keyOf(i0));
            bodyKeys.add(keyOf(i1));
            bodyKeys.add(keyOf(i2));
          }
        }
        const seenL = new Set<string>();
        const seenR = new Set<string>();
        for (let t = 0; t < triCount; t++) {
          const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
          const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
          const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
          const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
          const cz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;
          if (!isWingTri(cx, cy, cz)) continue;
          for (const vi of [i0, i1, i2]) {
            const k = keyOf(vi);
            if (!bodyKeys.has(k)) continue;
            const px = posAttr.getX(vi);
            const py = posAttr.getY(vi);
            const pz = posAttr.getZ(vi);
            if (cx <= 0.002 && !seenL.has(k)) {
              seenL.add(k);
              leftWingSeamPts.push(px, py, pz);
            }
            if (cx >= -0.002 && !seenR.has(k)) {
              seenR.add(k);
              rightWingSeamPts.push(px, py, pz);
            }
          }
        }
      }
    }

    if (lGeo) {
      leftWingGeos.push(lGeo);
      if (!leftWingMat) leftWingMat = cloneMat(part.srcMat, pbrWing);
    }
    if (rGeo) {
      rightWingGeos.push(rGeo);
      if (!rightWingMat) rightWingMat = cloneMat(part.srcMat, pbrWing);
    }
    if (lGeo || rGeo) {
      part.geometry.dispose();
    }

    if (bodyGeo) {
      let handSockets: HandGripSockets | undefined;
      if (!bodyGeo.getAttribute('skinIndex')) {
        const armorData = prepareElfAPoseGeometry(bodyGeo, true);
        handSockets = armorData.handSockets;
        bakeCharacterSkinAttributes(bodyGeo, 'body', armorData, undefined, true);
      }
      if (!bodyGeo.getAttribute('normal')) {
        bodyGeo.computeVertexNormals();
      }
      bodyGeo.computeBoundingBox();
      bodyGeo.computeBoundingSphere();
      bodyParts.push({ geometry: bodyGeo, material: cloneMat(part.srcMat, pbrAura), handSockets });
    }
  }

  const buildHalfWing = (
    geos: THREE.BufferGeometry[],
    isLeft: boolean,
    rawSeamPts: number[],
  ): THREE.BufferGeometry | null => {
    if (geos.length === 0) return null;
    let baseGeo: THREE.BufferGeometry;
    if (geos.length === 1) {
      baseGeo = geos[0];
    } else {
      const prepared = geos.map((g) => {
        const clone = g.index ? g.toNonIndexed() : g.clone();
        if (!clone.getAttribute('normal')) clone.computeVertexNormals();
        return clone;
      });
      baseGeo = mergeGeometries(prepared, false) ?? geos[0];
      for (const g of prepared) g.dispose();
      for (const g of geos) g.dispose();
    }
    // Translate into ELF_WING_MOUNT bone origin (x = ±0.032, y = 1.455, z = -0.088)
    const anchorX = isLeft ? -ELF_WING_MOUNT_X : ELF_WING_MOUNT_X;
    const anchorY = 0.94 + 0.14 + 0.2 + ELF_WING_MOUNT_Y_CHEST;
    const anchorZ = ELF_WING_MOUNT_Z;
    baseGeo.translate(-anchorX, -anchorY, -anchorZ);
    if (!baseGeo.getAttribute('normal')) {
      baseGeo.computeVertexNormals();
    }
    let seamPoints: Float32Array | undefined;
    if (rawSeamPts.length >= 3) {
      seamPoints = new Float32Array(rawSeamPts.length);
      for (let i = 0; i < rawSeamPts.length; i += 3) {
        seamPoints[i] = rawSeamPts[i] - anchorX;
        seamPoints[i + 1] = rawSeamPts[i + 1] - anchorY;
        seamPoints[i + 2] = rawSeamPts[i + 2] - anchorZ;
      }
    }
    bakeWingSkinAttributes(baseGeo, isLeft, seamPoints);
    baseGeo.computeBoundingBox();
    baseGeo.computeBoundingSphere();
    return baseGeo;
  };

  const finalLeftWingGeo = buildHalfWing(leftWingGeos, true, leftWingSeamPts);
  const finalRightWingGeo = buildHalfWing(rightWingGeos, false, rightWingSeamPts);

  return {
    bodyParts,
    wings: {
      left: finalLeftWingGeo && leftWingMat ? { geometry: finalLeftWingGeo, material: leftWingMat } : null,
      right: finalRightWingGeo && rightWingMat ? { geometry: finalRightWingGeo, material: rightWingMat } : null,
    },
  };
}

/** Normalizes swordaura.glb so hilt bottom sits at y = 0 and blade tip points straight up (+Y, ~1.85m tall) */
function extractNormalizedSwordAuraParts(sceneRoot: THREE.Object3D | null): CachedSubMesh[] {
  const parts = collectSkillGlbMeshes(sceneRoot);
  if (parts.length === 0) return [];

  // Raw swordaura.glb has sharp tip at -Y and crossguard/hilt at +Y
  const rotMat = new THREE.Matrix4()
    .makeRotationZ(Math.PI)
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI * 0.5));
  const box = new THREE.Box3();
  for (const part of parts) {
    part.geometry.applyMatrix4(rotMat);
    part.geometry.computeBoundingBox();
    if (part.geometry.boundingBox) box.union(part.geometry.boundingBox);
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = 1.85 / Math.max(0.1, size.y);
  const normMat = new THREE.Matrix4()
    .makeTranslation(-center.x * scale, -box.min.y * scale, -center.z * scale)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  for (const part of parts) {
    part.geometry.applyMatrix4(normMat);
    if (!part.geometry.getAttribute('normal')) {
      part.geometry.computeVertexNormals();
    }
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return parts;
}

let cachedAssets: CachedCharacterAssetSet | null = null;
let loadPromise: Promise<CachedCharacterAssetSet> | null = null;
const readyListeners = new Set<() => void>();
const loadedCharUrls = new Set<string>();
const inFlightCharUrlPromises = new Map<string, Promise<void>>();

const KNIGHT_CHARACTER_URLS: readonly string[] = [
  '/models/hero-v2.glb',
  '/models/setlv1-v1.glb',
  '/models/setlv10-v1.glb',
  '/models/setlv20-v1.glb',
  '/models/setlv30-v1.glb',
  '/models/setlv40-v1.glb',
  '/models/setlv50-v1.glb',
  '/models/aknightlv75-v1.glb',
  '/models/aura-v1.glb',
  '/models/flyaura-v1.glb',
  '/models/swordaura.glb',
  '/models/bowaura.glb',
  '/models/sword1.glb',
  '/models/sword10.glb',
  '/models/sword20.glb',
  '/models/sword30.glb',
  '/models/sword40.glb',
  '/models/sword50.glb',
  '/models/knightlv75-v1.glb',
];
const ELF_CHARACTER_URLS: readonly string[] = [
  '/models/hero-eff-v1.glb',
  '/models/elflv1-v1.glb',
  '/models/elflv10-v1.glb',
  '/models/elflv20-v1.glb',
  '/models/elflv30-v1.glb',
  '/models/elflv40-v1.glb',
  '/models/elflv50-v1.glb',
  '/models/aelflv75-v1.glb',
  '/models/effaura-v1.glb',
  '/models/effaurafly-v1.glb',
  '/models/effbow-v1.glb',
  '/models/bowkill.glb',
  '/models/bow1.glb',
  '/models/bow10.glb',
  '/models/bow20.glb',
  '/models/bow30.glb',
  '/models/bow40.glb',
  '/models/bow50.glb',
  '/models/elflv75-v1.glb',
];
const MAGE_CHARACTER_URLS: readonly string[] = [
  '/models/mage-hero-v1.glb',
  '/models/magelv1-v1.glb',
  '/models/magelv10-v1.glb',
  '/models/magelv20-v1.glb',
  '/models/magelv30-v1.glb',
  '/models/magelv40-v1.glb',
  '/models/magelv50-v1.glb',
  '/models/amagelv75-v1.glb',
  '/models/mageaura-v1.glb',
  '/models/mageorb-v1.glb',
  '/models/orblv1.glb',
  '/models/orblv10.glb',
  '/models/orblv20.glb',
  '/models/orblv30.glb',
  '/models/orblv40.glb',
  '/models/orblv50.glb',
  '/models/magelv75-v1.glb',
];
const ASSASSIN_CHARACTER_URLS: readonly string[] = [
  '/models/ass-hero-v1.glb',
  '/models/asslv1-v1.glb',
  '/models/asslv10-v1.glb',
  '/models/asslv20-v1.glb',
  '/models/asslv30-v1.glb',
  '/models/asslv40-v1.glb',
  '/models/asslv50-v1.glb',
  '/models/aasslv75-v1.glb',
  '/models/assaura-v1.glb',
  '/models/asssword-v1.glb',
  '/models/skillass-v2.glb',
  '/models/kitlv1.glb',
  '/models/kitlv10.glb',
  '/models/kitlv20.glb',
  '/models/kitlv30.glb',
  '/models/kitlv40.glb',
  '/models/kitlv50.glb',
  '/models/asslv75-v1.glb',
];

export const ALL_CHARACTER_GLB_URLS: readonly string[] = [
  ...KNIGHT_CHARACTER_URLS,
  ...ELF_CHARACTER_URLS,
  ...MAGE_CHARACTER_URLS,
  ...ASSASSIN_CHARACTER_URLS,
];

export const ESSENTIAL_MOBILE_CHARACTER_URLS: readonly string[] = [
  '/models/hero-v2.glb',
  '/models/setlv1-v1.glb',
  '/models/sword1.glb',
  '/models/hero-eff-v1.glb',
  '/models/elflv1-v1.glb',
  '/models/bow1.glb',
  '/models/mage-hero-v1.glb',
  '/models/magelv1-v1.glb',
  '/models/orblv1.glb',
  '/models/ass-hero-v1.glb',
  '/models/asslv1-v1.glb',
  '/models/kitlv1.glb',
];

const CHAR_URL_LABELS: Record<string, string> = {
  '/models/hero-v2.glb': 'โหลดโมเดลฮีโร่เริ่มต้น (hero-v2)...',
  '/models/setlv1-v1.glb': 'โหลดโมเดลชุดเกราะ Lv.1...',
  '/models/setlv10-v1.glb': 'โหลดโมเดลชุดเกราะ Lv.10...',
  '/models/setlv20-v1.glb': 'โหลดโมเดลชุดเกราะ Lv.20...',
  '/models/setlv30-v1.glb': 'โหลดโมเดลชุดเกราะ Lv.30...',
  '/models/setlv40-v1.glb': 'โหลดโมเดลชุดเกราะ Lv.40...',
  '/models/setlv50-v1.glb': 'โหลดโมเดลชุดเกราะ Lv.50...',
  '/models/aknightlv75-v1.glb': 'โหลดโมเดลชุดเกราะไนท์ Lv.75...',
  '/models/aura-v1.glb': 'โหลดร่างแปลงพลังออร่า...',
  '/models/flyaura-v1.glb': 'โหลดปีกออร่าแปลงร่าง...',
  '/models/swordaura.glb': 'โหลดดาบแสงออร่าแปลงร่าง...',
  '/models/bowaura.glb': 'โหลดธนูแสงออร่าแปลงร่าง...',
  '/models/sword1.glb': 'โหลดดาบคู่ Lv.1...',
  '/models/sword10.glb': 'โหลดดาบคู่ Lv.10...',
  '/models/sword20.glb': 'โหลดดาบคู่ Lv.20...',
  '/models/sword30.glb': 'โหลดดาบคู่ Lv.30...',
  '/models/sword40.glb': 'โหลดดาบคู่ Lv.40...',
  '/models/sword50.glb': 'โหลดดาบคู่ Lv.50...',
  '/models/knightlv75-v1.glb': 'โหลดดาบคู่ Lv.75...',
  '/models/hero-eff-v1.glb': 'โหลดโมเดลเอลฟ์เริ่มต้น...',
  '/models/elflv1-v1.glb': 'โหลดชุดเกราะเอลฟ์ Lv.1...',
  '/models/elflv10-v1.glb': 'โหลดชุดเกราะเอลฟ์ Lv.10...',
  '/models/elflv20-v1.glb': 'โหลดชุดเกราะเอลฟ์ Lv.20...',
  '/models/elflv30-v1.glb': 'โหลดชุดเกราะเอลฟ์ Lv.30...',
  '/models/elflv40-v1.glb': 'โหลดชุดเกราะเอลฟ์ Lv.40...',
  '/models/elflv50-v1.glb': 'โหลดชุดเกราะเอลฟ์ Lv.50...',
  '/models/aelflv75-v1.glb': 'โหลดชุดเกราะเอลฟ์ Lv.75...',
  '/models/effaura-v1.glb': 'โหลดร่างแปลงเอลฟ์...',
  '/models/effaurafly-v1.glb': 'โหลดปีกเอลฟ์...',
  '/models/effbow-v1.glb': 'โหลดธนูออร่าเอลฟ์...',
  '/models/bowkill.glb': 'โหลดเอฟเฟกต์ลูกศร (bowkill)...',
  '/models/bow1.glb': 'โหลดธนู Lv.1...',
  '/models/bow10.glb': 'โหลดธนู Lv.10...',
  '/models/bow20.glb': 'โหลดธนู Lv.20...',
  '/models/bow30.glb': 'โหลดธนู Lv.30...',
  '/models/bow40.glb': 'โหลดธนู Lv.40...',
  '/models/bow50.glb': 'โหลดธนู Lv.50...',
  '/models/elflv75-v1.glb': 'โหลดธนู Lv.75...',
  '/models/mage-hero-v1.glb': 'โหลดโมเดลจอมเวทเริ่มต้น...',
  '/models/magelv1-v1.glb': 'โหลดชุดจอมเวท Lv.1...',
  '/models/magelv10-v1.glb': 'โหลดชุดจอมเวท Lv.10...',
  '/models/magelv20-v1.glb': 'โหลดชุดจอมเวท Lv.20...',
  '/models/magelv30-v1.glb': 'โหลดชุดจอมเวท Lv.30...',
  '/models/magelv40-v1.glb': 'โหลดชุดจอมเวท Lv.40...',
  '/models/magelv50-v1.glb': 'โหลดชุดจอมเวท Lv.50...',
  '/models/amagelv75-v1.glb': 'โหลดชุดจอมเวท Lv.75...',
  '/models/mageaura-v1.glb': 'โหลดร่างแปลงจอมเวท...',
  '/models/mageorb-v1.glb': 'โหลดลูกแก้วเวทแปลงร่าง...',
  '/models/orblv1.glb': 'โหลดคฑาเวท Lv.1...',
  '/models/orblv10.glb': 'โหลดคฑาเวท Lv.10...',
  '/models/orblv20.glb': 'โหลดคฑาเวท Lv.20...',
  '/models/orblv30.glb': 'โหลดคฑาเวท Lv.30...',
  '/models/orblv40.glb': 'โหลดคฑาเวท Lv.40...',
  '/models/orblv50.glb': 'โหลดคฑาเวท Lv.50...',
  '/models/magelv75-v1.glb': 'โหลดคฑาเวท Lv.75...',
  '/models/ass-hero-v1.glb': 'โหลดโมเดลนักฆ่าเริ่มต้น...',
  '/models/asslv1-v1.glb': 'โหลดชุดนักฆ่า Lv.1...',
  '/models/asslv10-v1.glb': 'โหลดชุดนักฆ่า Lv.10...',
  '/models/asslv20-v1.glb': 'โหลดชุดนักฆ่า Lv.20...',
  '/models/asslv30-v1.glb': 'โหลดชุดนักฆ่า Lv.30...',
  '/models/asslv40-v1.glb': 'โหลดชุดนักฆ่า Lv.40...',
  '/models/asslv50-v1.glb': 'โหลดชุดนักฆ่า Lv.50...',
  '/models/aasslv75-v1.glb': 'โหลดชุดนักฆ่า Lv.75...',
  '/models/assaura-v1.glb': 'โหลดร่างแปลงเงาหมาป่าทมิฬ...',
  '/models/asssword-v1.glb': 'โหลดอาวุธร่างแปลงนักฆ่า (asssword-v1)...',
  '/models/skillass-v2.glb': 'โหลดเอฟเฟกต์สกิล 3 มิติ Assassin (skillass-v2)...',
  '/models/kitlv1.glb': 'โหลดกริชคู่ Lv.1...',
  '/models/kitlv10.glb': 'โหลดกริชคู่ Lv.10...',
  '/models/kitlv20.glb': 'โหลดกริชคู่ Lv.20...',
  '/models/kitlv30.glb': 'โหลดกริชคู่ Lv.30...',
  '/models/kitlv40.glb': 'โหลดกริชคู่ Lv.40...',
  '/models/kitlv50.glb': 'โหลดกริชคู่ Lv.50...',
  '/models/asslv75-v1.glb': 'โหลดกริชคู่ Lv.75...',
};

const TIER_NUM_STR: Record<ArmorSetTier, string> = {
  lv1: '1',
  lv10: '10',
  lv20: '20',
  lv30: '30',
  lv40: '40',
  lv50: '50',
  lv75: '75',
};

const ORB_STAFF_SCALE_BY_TIER: Record<ArmorSetTier, number> = {
  lv1: 1.58,
  lv10: 1.62,
  lv20: 1.65,
  lv30: 1.68,
  lv40: 1.7,
  lv50: 1.72,
  lv75: 1.78,
};

const DAGGER_SCALE_BY_TIER: Record<ArmorSetTier, number> = {
  lv1: 0.52,
  lv10: 0.54,
  lv20: 0.56,
  lv30: 0.58,
  lv40: 0.6,
  lv50: 0.62,
  lv75: 0.65,
};

function createEmptyCharacterAssetSet(): CachedCharacterAssetSet {
  const buildColorRow = (
    table: Record<CharacterClass, Record<ArmorSetTier, number>>,
    cls: CharacterClass,
  ): Record<ArmorSetTier, THREE.Color> => ({
    lv1: new THREE.Color(table[cls].lv1),
    lv10: new THREE.Color(table[cls].lv10),
    lv20: new THREE.Color(table[cls].lv20),
    lv30: new THREE.Color(table[cls].lv30),
    lv40: new THREE.Color(table[cls].lv40),
    lv50: new THREE.Color(table[cls].lv50),
    lv75: new THREE.Color(table[cls].lv75),
  });
  return {
    hero: null,
    sets: { lv1: null, lv10: null, lv20: null, lv30: null, lv40: null, lv50: null, lv75: null },
    auraBody: null,
    wings: { left: null, right: null },
    swordAura: null,
    bowAura: null,
    equippedSwords: { lv1: [], lv10: [], lv20: [], lv30: [], lv40: [], lv50: [], lv75: [] },
    elfHeroParts: [],
    elfSets: { lv1: [], lv10: [], lv20: [], lv30: [], lv40: [], lv50: [], lv75: [] },
    effAuraParts: [],
    elfWings: { left: null, right: null },
    elfBowAuraParts: [],
    equippedBows: { lv1: [], lv10: [], lv20: [], lv30: [], lv40: [], lv50: [], lv75: [] },
    equippedBowSpines: {},
    equippedBowStrings: {},
    mageHeroParts: [],
    mageSets: { lv1: [], lv10: [], lv20: [], lv30: [], lv40: [], lv50: [], lv75: [] },
    mageAuraParts: [],
    mageWings: { left: null, right: null },
    mageOrbAuraParts: [],
    equippedOrbs: { lv1: [], lv10: [], lv20: [], lv30: [], lv40: [], lv50: [], lv75: [] },
    equippedOrbTips: {},
    assHeroParts: [],
    assSets: { lv1: [], lv10: [], lv20: [], lv30: [], lv40: [], lv50: [], lv75: [] },
    assAuraParts: [],
    assAuraShadowVfxParts: [],
    equippedDaggers: { lv1: [], lv10: [], lv20: [], lv30: [], lv40: [], lv50: [], lv75: [] },
    assTransformSwordParts: [],
    assSkillVfxParts: [],
    bowKillSkillParts: [],
    swordAuraSkillParts: [],
    armorAccentColors: {
      knight: buildColorRow(ARMOR_CLASS_TIER_FALLBACK_HEX, 'knight'),
      elf: buildColorRow(ARMOR_CLASS_TIER_FALLBACK_HEX, 'elf'),
      mage: buildColorRow(ARMOR_CLASS_TIER_FALLBACK_HEX, 'mage'),
      assassin: buildColorRow(ARMOR_CLASS_TIER_FALLBACK_HEX, 'assassin'),
    },
    armorSecondaryColors: {
      knight: buildColorRow(ARMOR_CLASS_TIER_SECONDARY_HEX, 'knight'),
      elf: buildColorRow(ARMOR_CLASS_TIER_SECONDARY_HEX, 'elf'),
      mage: buildColorRow(ARMOR_CLASS_TIER_SECONDARY_HEX, 'mage'),
      assassin: buildColorRow(ARMOR_CLASS_TIER_SECONDARY_HEX, 'assassin'),
    },
    equippedBowColors: {
      lv1: new THREE.Color(BOW_TIER_FALLBACK_HEX.lv1),
      lv10: new THREE.Color(BOW_TIER_FALLBACK_HEX.lv10),
      lv20: new THREE.Color(BOW_TIER_FALLBACK_HEX.lv20),
      lv30: new THREE.Color(BOW_TIER_FALLBACK_HEX.lv30),
      lv40: new THREE.Color(BOW_TIER_FALLBACK_HEX.lv40),
      lv50: new THREE.Color(BOW_TIER_FALLBACK_HEX.lv50),
      lv75: new THREE.Color(BOW_TIER_FALLBACK_HEX.lv75),
    },
  };
}

function collectSubMeshTextures(
  items: readonly (CachedSubMesh | null | undefined)[],
  out: Set<THREE.Texture>,
): void {
  for (let i = 0; i < items.length; i++) {
    const sub = items[i];
    if (sub) collectMaterialTextures(sub.material, out);
  }
}

function notifyCharacterGlbReadyListeners(): void {
  for (const cb of [...readyListeners]) {
    try {
      cb();
    } catch {
      // Never let a listener break hydration of sibling characters
    }
  }
}

const sharedCharacterGlbLoader = new GLTFLoader();

function extractCharacterUrlIntoCache(
  url: string,
  gltfScene: THREE.Object3D,
  animations: THREE.AnimationClip[],
  assets: CachedCharacterAssetSet,
): { retainedTextures: Set<THREE.Texture>; keepRawScene: boolean } {
  const retainedTextures = new Set<THREE.Texture>();
  let keepRawScene = false;

  switch (url) {
    case '/models/hero-v2.glb': {
      assets.hero = extractSingleBodySubMesh(gltfScene, 'hero', 'hero');
      collectSubMeshTextures([assets.hero], retainedTextures);
      break;
    }
    case '/models/aura-v1.glb': {
      const auraParts = extractSubMeshes(gltfScene, 'character', 'aura');
      assets.auraBody = auraParts.body ?? Object.values(auraParts)[0] ?? null;
      collectSubMeshTextures([assets.auraBody], retainedTextures);
      break;
    }
    case '/models/flyaura-v1.glb': {
      const wingParts = extractSubMeshes(gltfScene, 'wing', 'wing');
      assets.wings = {
        left: wingParts.leftWing ?? null,
        right: wingParts.rightWing ?? null,
      };
      collectSubMeshTextures([assets.wings.left, assets.wings.right], retainedTextures);
      break;
    }
    case '/models/swordaura.glb': {
      assets.swordAura = extractWeaponSubMesh(gltfScene);
      assets.swordAuraSkillParts = extractNormalizedSwordAuraParts(gltfScene);
      collectSubMeshTextures(
        [assets.swordAura, ...assets.swordAuraSkillParts],
        retainedTextures,
      );
      break;
    }
    case '/models/bowaura.glb': {
      assets.bowAura = extractWeaponSubMesh(gltfScene);
      collectSubMeshTextures([assets.bowAura], retainedTextures);
      break;
    }
    case '/models/hero-eff-v1.glb': {
      assets.elfHeroParts = extractElfBodySubMeshes(gltfScene, 'hero');
      collectSubMeshTextures(assets.elfHeroParts, retainedTextures);
      break;
    }
    case '/models/effaura-v1.glb': {
      assets.effAuraParts = extractElfBodySubMeshes(gltfScene, 'aura');
      collectSubMeshTextures(assets.effAuraParts, retainedTextures);
      break;
    }
    case '/models/effaurafly-v1.glb': {
      assets.elfWings = extractElfWingParts(gltfScene);
      collectSubMeshTextures([assets.elfWings.left, assets.elfWings.right], retainedTextures);
      break;
    }
    case '/models/effbow-v1.glb': {
      assets.elfBowAuraParts = extractEquippedCrossbowParts(gltfScene, 1.45);
      collectSubMeshTextures(assets.elfBowAuraParts, retainedTextures);
      break;
    }
    case '/models/bowkill.glb': {
      assets.bowKillSkillParts = extractNormalizedBowKillParts(gltfScene);
      collectSubMeshTextures(assets.bowKillSkillParts, retainedTextures);
      break;
    }
    case '/models/mage-hero-v1.glb': {
      assets.mageHeroParts = extractElfBodySubMeshes(gltfScene, 'hero', true);
      collectSubMeshTextures(assets.mageHeroParts, retainedTextures);
      break;
    }
    case '/models/mageaura-v1.glb': {
      const mageAuraExtracted = extractMageAuraAndWingParts(gltfScene);
      assets.mageAuraParts = mageAuraExtracted.bodyParts;
      assets.mageWings = mageAuraExtracted.wings;
      collectSubMeshTextures(
        [
          ...assets.mageAuraParts,
          assets.mageWings.left,
          assets.mageWings.right,
        ],
        retainedTextures,
      );
      break;
    }
    case '/models/mageorb-v1.glb': {
      assets.mageOrbAuraParts = extractEquippedOrbParts(gltfScene, 0.28);
      collectSubMeshTextures(assets.mageOrbAuraParts, retainedTextures);
      break;
    }
    case '/models/ass-hero-v1.glb': {
      assets.assHeroParts = extractElfBodySubMeshes(gltfScene, 'hero', true, true);
      collectSubMeshTextures(assets.assHeroParts, retainedTextures);
      break;
    }
    case '/models/assaura-v1.glb': {
      assets.assAuraParts = extractAssassinAuraParts(gltfScene);
      assets.assAuraShadowVfxParts = extractAssAuraVfxShadowParts(gltfScene);
      collectSubMeshTextures(
        [...assets.assAuraParts, ...assets.assAuraShadowVfxParts],
        retainedTextures,
      );
      break;
    }
    case '/models/asssword-v1.glb': {
      assets.assTransformSwordParts = extractAssassinTransformSwordParts(gltfScene, 0.84);
      collectSubMeshTextures(assets.assTransformSwordParts, retainedTextures);
      break;
    }
    case '/models/skillass-v2.glb': {
      const parts = extractNormalizedAssSkillParts(gltfScene);
      assets.assSkillVfxParts = parts;
      if (!cachedAssSkillRawAsset) {
        cachedAssSkillRawAsset = buildAssSkillRawGltfAsset(gltfScene, animations, parts);
        keepRawScene = true;
      }
      collectSubMeshTextures(assets.assSkillVfxParts, retainedTextures);
      break;
    }
    case '/models/knightlv75-v1.glb': {
      const parts = extractEquippedSwordParts(gltfScene, 'lv50');
      assets.equippedSwords.lv75 = parts;
      collectSubMeshTextures(parts, retainedTextures);
      break;
    }
    case '/models/elflv75-v1.glb': {
      const parts = extractEquippedBowParts(gltfScene);
      assets.equippedBows.lv75 = parts;
      assets.equippedBowSpines.lv75 = computeEquippedBowSpinePoints(parts) ?? undefined;
      assets.equippedBowStrings.lv75 = computeEquippedBowStringMeta(parts) ?? undefined;
      // Fiery phoenix orange-red accent to match the recolored Lv.75 phoenix bow model
      assets.equippedBowColors.lv75 = new THREE.Color(0xff4500);
      collectSubMeshTextures(parts, retainedTextures);
      break;
    }
    case '/models/magelv75-v1.glb': {
      const parts = extractEquippedStaffParts(gltfScene, ORB_STAFF_SCALE_BY_TIER.lv75);
      assets.equippedOrbs.lv75 = parts;
      assets.equippedOrbTips.lv75 = computeEquippedOrbTipMeta(parts);
      collectSubMeshTextures(parts, retainedTextures);
      break;
    }
    case '/models/asslv75-v1.glb': {
      const parts = extractEquippedDaggerParts(gltfScene, DAGGER_SCALE_BY_TIER.lv75);
      assets.equippedDaggers.lv75 = parts;
      collectSubMeshTextures(parts, retainedTextures);
      break;
    }
    case '/models/aknightlv75-v1.glb': {
      const parts = extractElfBodySubMeshes(gltfScene, 'lv75', false, false);
      assets.sets.lv75 = parts[0] ?? null;
      const dual = sampleSubMeshesDualColors(
        parts,
        ARMOR_CLASS_TIER_FALLBACK_HEX.knight.lv75,
        ARMOR_CLASS_TIER_SECONDARY_HEX.knight.lv75,
      );
      assets.armorAccentColors.knight.lv75 = dual.primary;
      assets.armorSecondaryColors.knight.lv75 = dual.secondary;
      collectSubMeshTextures(parts, retainedTextures);
      break;
    }
    case '/models/aelflv75-v1.glb': {
      const parts = extractElfBodySubMeshes(gltfScene, 'lv75');
      assets.elfSets.lv75 = parts;
      const dual = sampleSubMeshesDualColors(
        parts,
        ARMOR_CLASS_TIER_FALLBACK_HEX.elf.lv75,
        ARMOR_CLASS_TIER_SECONDARY_HEX.elf.lv75,
      );
      assets.armorAccentColors.elf.lv75 = dual.primary;
      assets.armorSecondaryColors.elf.lv75 = dual.secondary;
      collectSubMeshTextures(parts, retainedTextures);
      break;
    }
    case '/models/amagelv75-v1.glb': {
      const parts = extractElfBodySubMeshes(gltfScene, 'lv75', true);
      assets.mageSets.lv75 = parts;
      const dual = sampleSubMeshesDualColors(
        parts,
        ARMOR_CLASS_TIER_FALLBACK_HEX.mage.lv75,
        ARMOR_CLASS_TIER_SECONDARY_HEX.mage.lv75,
      );
      assets.armorAccentColors.mage.lv75 = dual.primary;
      assets.armorSecondaryColors.mage.lv75 = dual.secondary;
      collectSubMeshTextures(parts, retainedTextures);
      break;
    }
    case '/models/aasslv75-v1.glb': {
      const parts = extractElfBodySubMeshes(gltfScene, 'lv75', true, true);
      assets.assSets.lv75 = parts;
      // Keep Assassin +15 armor aura vividly crimson-red & obsidian-black instead of sampling steel/blue pixels
      assets.armorAccentColors.assassin.lv75 = new THREE.Color(ARMOR_CLASS_TIER_FALLBACK_HEX.assassin.lv75);
      assets.armorSecondaryColors.assassin.lv75 = new THREE.Color(ARMOR_CLASS_TIER_SECONDARY_HEX.assassin.lv75);
      collectSubMeshTextures(parts, retainedTextures);
      break;
    }
    default: {
      for (const tier of ['lv1', 'lv10', 'lv20', 'lv30', 'lv40', 'lv50'] as const) {
        const n = TIER_NUM_STR[tier];
        if (url === `/models/setlv${n}-v1.glb`) {
          const sub = extractSingleBodySubMesh(gltfScene, tier, 'armor_tpose');
          assets.sets[tier] = sub;
          const dual = sampleSubMeshesDualColors(
            [sub],
            ARMOR_CLASS_TIER_FALLBACK_HEX.knight[tier],
            ARMOR_CLASS_TIER_SECONDARY_HEX.knight[tier],
          );
          assets.armorAccentColors.knight[tier] = dual.primary;
          assets.armorSecondaryColors.knight[tier] = dual.secondary;
          collectSubMeshTextures([sub], retainedTextures);
          return { retainedTextures, keepRawScene };
        }
        if (url === `/models/sword${n}.glb`) {
          const parts = extractEquippedSwordParts(
            gltfScene,
            tier === 'lv50' ? 'lv50' : undefined,
          );
          assets.equippedSwords[tier] = parts;
          collectSubMeshTextures(parts, retainedTextures);
          return { retainedTextures, keepRawScene };
        }
        if (url === `/models/elflv${n}-v1.glb`) {
          const parts = extractElfBodySubMeshes(gltfScene, tier);
          assets.elfSets[tier] = parts;
          if (tier === 'lv40') {
            assets.armorAccentColors.elf[tier] = new THREE.Color(0x22c55e);
            assets.armorSecondaryColors.elf[tier] = new THREE.Color(0x86efac);
          } else {
            const dual = sampleSubMeshesDualColors(
              parts,
              ARMOR_CLASS_TIER_FALLBACK_HEX.elf[tier],
              ARMOR_CLASS_TIER_SECONDARY_HEX.elf[tier],
            );
            assets.armorAccentColors.elf[tier] = dual.primary;
            assets.armorSecondaryColors.elf[tier] = dual.secondary;
          }
          collectSubMeshTextures(parts, retainedTextures);
          return { retainedTextures, keepRawScene };
        }
        if (url === `/models/bow${n}.glb`) {
          const parts = extractEquippedBowParts(gltfScene);
          assets.equippedBows[tier] = parts;
          assets.equippedBowSpines[tier] = computeEquippedBowSpinePoints(parts) ?? undefined;
          assets.equippedBowStrings[tier] = computeEquippedBowStringMeta(parts) ?? undefined;
          assets.equippedBowColors[tier] =
            tier === 'lv40'
              ? new THREE.Color(0x22c55e)
              : sampleSubMeshesAccentColor(parts, BOW_TIER_FALLBACK_HEX[tier]);
          collectSubMeshTextures(parts, retainedTextures);
          return { retainedTextures, keepRawScene };
        }
        if (url === `/models/magelv${n}-v1.glb`) {
          const parts = extractElfBodySubMeshes(gltfScene, tier, true);
          assets.mageSets[tier] = parts;
          const dual = sampleSubMeshesDualColors(
            parts,
            ARMOR_CLASS_TIER_FALLBACK_HEX.mage[tier],
            ARMOR_CLASS_TIER_SECONDARY_HEX.mage[tier],
          );
          assets.armorAccentColors.mage[tier] = dual.primary;
          assets.armorSecondaryColors.mage[tier] = dual.secondary;
          collectSubMeshTextures(parts, retainedTextures);
          return { retainedTextures, keepRawScene };
        }
        if (url === `/models/orblv${n}.glb`) {
          const parts = extractEquippedStaffParts(gltfScene, ORB_STAFF_SCALE_BY_TIER[tier]);
          assets.equippedOrbs[tier] = parts;
          assets.equippedOrbTips[tier] = computeEquippedOrbTipMeta(parts);
          collectSubMeshTextures(parts, retainedTextures);
          return { retainedTextures, keepRawScene };
        }
        if (url === `/models/asslv${n}-v1.glb`) {
          const parts = extractElfBodySubMeshes(gltfScene, tier, true, true);
          assets.assSets[tier] = parts;
          assets.armorAccentColors.assassin[tier] = new THREE.Color(ARMOR_CLASS_TIER_FALLBACK_HEX.assassin[tier]);
          assets.armorSecondaryColors.assassin[tier] = new THREE.Color(ARMOR_CLASS_TIER_SECONDARY_HEX.assassin[tier]);
          collectSubMeshTextures(parts, retainedTextures);
          return { retainedTextures, keepRawScene };
        }
        if (url === `/models/kitlv${n}.glb`) {
          const parts = extractEquippedDaggerParts(gltfScene, DAGGER_SCALE_BY_TIER[tier]);
          assets.equippedDaggers[tier] = parts;
          collectSubMeshTextures(parts, retainedTextures);
          return { retainedTextures, keepRawScene };
        }
      }
      break;
    }
  }

  return { retainedTextures, keepRawScene };
}

async function loadCharacterUrlAndExtract(
  url: string,
  onBytes?: (url: string, loaded: number, total: number, meta?: AssetFetchMeta) => void,
  notifyOnDone = true,
): Promise<void> {
  if (!cachedAssets) {
    cachedAssets = createEmptyCharacterAssetSet();
  }
  if (loadedCharUrls.has(url)) {
    const b = getKnownModelBytes(url);
    onBytes?.(url, b, b, { fromCache: true });
    return;
  }
  const existingPromise = inFlightCharUrlPromises.get(url);
  if (existingPromise) {
    return existingPromise;
  }

  const p = (async () => {
    try {
      const buffer = await fetchArrayBufferWithProgress(url, (loaded, total, meta) => {
        onBytes?.(url, loaded, total, meta);
      });
      const gltf = await parseGlbArrayBuffer(sharedCharacterGlbLoader, buffer);
      if (shouldUseLowMemoryAssetMode()) {
        capObjectTexturesResolution(gltf.scene, 512, 256);
      }
      const { retainedTextures, keepRawScene } = extractCharacterUrlIntoCache(
        url,
        gltf.scene,
        gltf.animations ?? [],
        cachedAssets!,
      );
      if (!keepRawScene) {
        disposeUnusedGltfScene(gltf.scene, retainedTextures);
      }
      loadedCharUrls.add(url);
      if (notifyOnDone) {
        notifyCharacterGlbReadyListeners();
      }
    } catch (err) {
      const b = getKnownModelBytes(url);
      onBytes?.(url, b, b, { fromCache: true });
      loadedCharUrls.add(url);
      console.warn(`Optional GLB load skipped (${url}):`, err);
    } finally {
      inFlightCharUrlPromises.delete(url);
    }
  })();

  inFlightCharUrlPromises.set(url, p);
  return p;
}

export function getCharacterUrlsForAppearance(options: {
  characterClass: CharacterClass;
  armorTiers?: readonly ArmorSetTier[];
  weaponTiers?: readonly ArmorSetTier[];
  includeTransform?: boolean;
}): string[] {
  const cls = options.characterClass;
  const armorTiers: readonly ArmorSetTier[] =
    options.armorTiers && options.armorTiers.length > 0 ? options.armorTiers : ['lv1'];
  const weaponTiers: readonly ArmorSetTier[] =
    options.weaponTiers && options.weaponTiers.length > 0 ? options.weaponTiers : armorTiers;
  const out: string[] = [];
  const push = (u: string) => {
    if (!out.includes(u)) out.push(u);
  };

  if (cls === 'knight') {
    push('/models/hero-v2.glb');
    for (const t of armorTiers) {
      push(t === 'lv75' ? '/models/aknightlv75-v1.glb' : `/models/setlv${TIER_NUM_STR[t]}-v1.glb`);
    }
    for (const t of weaponTiers) {
      push(t === 'lv75' ? '/models/knightlv75-v1.glb' : `/models/sword${TIER_NUM_STR[t]}.glb`);
    }
    if (options.includeTransform) {
      push('/models/aura-v1.glb');
      push('/models/flyaura-v1.glb');
      push('/models/swordaura.glb');
      push('/models/bowaura.glb');
    }
  } else if (cls === 'elf') {
    push('/models/hero-eff-v1.glb');
    for (const t of armorTiers) {
      push(t === 'lv75' ? '/models/aelflv75-v1.glb' : `/models/elflv${TIER_NUM_STR[t]}-v1.glb`);
    }
    for (const t of weaponTiers) {
      push(t === 'lv75' ? '/models/elflv75-v1.glb' : `/models/bow${TIER_NUM_STR[t]}.glb`);
    }
    if (options.includeTransform) {
      push('/models/effaura-v1.glb');
      push('/models/effaurafly-v1.glb');
      push('/models/effbow-v1.glb');
      push('/models/bowkill.glb');
    }
  } else if (cls === 'mage') {
    push('/models/mage-hero-v1.glb');
    for (const t of armorTiers) {
      push(t === 'lv75' ? '/models/amagelv75-v1.glb' : `/models/magelv${TIER_NUM_STR[t]}-v1.glb`);
    }
    for (const t of weaponTiers) {
      push(t === 'lv75' ? '/models/magelv75-v1.glb' : `/models/orblv${TIER_NUM_STR[t]}.glb`);
    }
    if (options.includeTransform) {
      push('/models/mageaura-v1.glb');
      push('/models/mageorb-v1.glb');
    }
  } else {
    push('/models/ass-hero-v1.glb');
    for (const t of armorTiers) {
      push(t === 'lv75' ? '/models/aasslv75-v1.glb' : `/models/asslv${TIER_NUM_STR[t]}-v1.glb`);
    }
    for (const t of weaponTiers) {
      push(t === 'lv75' ? '/models/asslv75-v1.glb' : `/models/kitlv${TIER_NUM_STR[t]}.glb`);
    }
    if (options.includeTransform) {
      push('/models/assaura-v1.glb');
      push('/models/asssword-v1.glb');
      push('/models/skillass-v2.glb');
    }
  }
  return out;
}

export function getCharacterPreloadUrls(extraUrls?: readonly string[]): string[] {
  const base = shouldUseLowMemoryAssetMode()
    ? [...ESSENTIAL_MOBILE_CHARACTER_URLS]
    : [...ALL_CHARACTER_GLB_URLS];
  if (extraUrls) {
    for (const u of extraUrls) {
      if (u && !base.includes(u)) base.push(u);
    }
  }
  return base;
}

export async function ensureCharacterSliceLoaded(options: {
  characterClass: CharacterClass;
  armorTiers?: readonly ArmorSetTier[];
  weaponTiers?: readonly ArmorSetTier[];
  includeTransform?: boolean;
}): Promise<void> {
  const urls = getCharacterUrlsForAppearance(options);
  const missing = urls.filter((u) => !loadedCharUrls.has(u));
  if (missing.length === 0) return;
  for (const url of missing) {
    await loadCharacterUrlAndExtract(url, undefined, true);
  }
}

export function areCharacterGlbModelsLoaded(): boolean {
  return cachedAssets !== null;
}

export function onCharacterGlbModelsReady(listener: () => void): () => void {
  if (cachedAssets) {
    listener();
  }
  if (loadedCharUrls.size >= ALL_CHARACTER_GLB_URLS.length) {
    return () => {};
  }
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

export async function preloadCharacterGlbModels(
  onProgress?: (pctFraction: number, label: string) => void,
  onBytes?: (url: string, loaded: number, total: number, meta?: AssetFetchMeta) => void,
  extraUrls?: readonly string[],
): Promise<CachedCharacterAssetSet> {
  const targetUrls = getCharacterPreloadUrls(extraUrls);
  if (!cachedAssets) {
    cachedAssets = createEmptyCharacterAssetSet();
  }

  const allAlreadyLoaded = targetUrls.every((u) => loadedCharUrls.has(u));
  if (allAlreadyLoaded) {
    if (!shouldUseLowMemoryAssetMode()) {
      void preloadOptionalOrbAuraModel();
    }
    for (const u of targetUrls) {
      const b = getKnownModelBytes(u);
      onBytes?.(u, b, b, { fromCache: true });
    }
    onProgress?.(1, 'โหลดโมเดลตัวละคร ชุดเกราะ และอาวุธทั้งหมดเรียบร้อย');
    return cachedAssets;
  }

  if (loadPromise) {
    await loadPromise;
    // If extra URLs were added after initial boot, ensure they load too
    const remaining = targetUrls.filter((u) => !loadedCharUrls.has(u));
    for (const url of remaining) {
      await loadCharacterUrlAndExtract(url, onBytes, true);
    }
    return cachedAssets;
  }

  if (!shouldUseLowMemoryAssetMode()) {
    void preloadOptionalOrbAuraModel();
  }

  const total = targetUrls.length;
  let completed = 0;
  let cursor = 0;
  const concurrency = shouldUseLowMemoryAssetMode() ? 1 : 3;

  loadPromise = (async () => {
    const worker = async () => {
      while (cursor < targetUrls.length) {
        const idx = cursor++;
        const url = targetUrls[idx];
        await loadCharacterUrlAndExtract(url, onBytes, false);
        completed += 1;
        onProgress?.(
          completed / total,
          CHAR_URL_LABELS[url] ?? 'กำลังโหลดโมเดลตัวละคร 3D...',
        );
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, targetUrls.length) }, () => worker()),
    );

    notifyCharacterGlbReadyListeners();
    return cachedAssets!;
  })().finally(() => {
    loadPromise = null;
  });

  return loadPromise;
}

export function createEquippedSwordGlbInstance(tier: ArmorSetTier): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  const parts = cachedAssets?.equippedSwords[tier];
  if (!parts || parts.length === 0) return null;

  const root = new THREE.Group();
  root.name = `EquippedSwordGlb_${tier}`;
  const mats: THREE.Material[] = [];

  for (const part of parts) {
    const mat = part.material.clone();
    mats.push(mat);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    root.add(mesh);
  }

  return {
    root,
    dispose: () => {
      for (const m of mats) m.dispose();
      root.removeFromParent();
    },
  };
}

export function createEquippedDaggerGlbInstance(tier: ArmorSetTier): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  const parts = cachedAssets?.equippedDaggers[tier];
  if (!parts || parts.length === 0) return null;

  const root = new THREE.Group();
  root.name = `EquippedDaggerGlb_${tier}`;
  const mats: THREE.Material[] = [];

  for (const part of parts) {
    const mat = part.material.clone();
    mats.push(mat);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    root.add(mesh);
  }

  return {
    root,
    dispose: () => {
      for (const m of mats) m.dispose();
      root.removeFromParent();
    },
  };
}

export function createEquippedOrbGlbInstance(tier: ArmorSetTier): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  const parts = cachedAssets?.equippedOrbs[tier];
  if (!parts || parts.length === 0) return null;

  const root = new THREE.Group();
  root.name = `EquippedOrbGlb_${tier}`;
  const mats: THREE.Material[] = [];

  for (const part of parts) {
    const mat = part.material.clone();
    mats.push(mat);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    root.add(mesh);
  }

  return {
    root,
    dispose: () => {
      for (const m of mats) m.dispose();
      root.removeFromParent();
    },
  };
}

export function createMageSeraphOrbGlbInstance(): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  const parts = cachedAssets?.mageOrbAuraParts;
  if (!parts || parts.length === 0) return null;
  const root = new THREE.Group();
  root.name = 'MageSeraphOrbGlb';
  const mats: THREE.Material[] = [];

  for (const part of parts) {
    const mat = part.material.clone();
    mats.push(mat);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    root.add(mesh);
  }

  return {
    root,
    dispose: () => {
      for (const m of mats) m.dispose();
      root.removeFromParent();
    },
  };
}

export function createEquippedBowGlbInstance(tier: ArmorSetTier): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  const parts = cachedAssets?.equippedBows[tier];
  if (!parts || parts.length === 0) return null;

  const root = new THREE.Group();
  root.name = `EquippedBowGlb_${tier}`;
  const mats: THREE.Material[] = [];

  for (const part of parts) {
    const mat = part.material.clone();
    if (tier === 'lv75' && mat instanceof THREE.MeshStandardMaterial) {
      // Rich contrasting Phoenix palette: smoked obsidian damascene, fiery scarlet limbs, and flowing burnished gold filigree
      mat.color.setHex(0xffffff);
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 1.0;
      mat.metalness = Math.max(mat.metalness, 0.42);
      mat.roughness = Math.min(mat.roughness, 0.36);
      mat.customProgramCacheKey = () => 'bow-lv75-phoenix-filigree-v2';
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            varying vec3 vBowLocalPos;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vBowLocalPos = position;`,
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            varying vec3 vBowLocalPos;
            vec4 computeLv75PhoenixPattern(vec3 p, float luma) {
              float ay = abs(p.y);
              float archCurve = p.z * 11.5 - ay * 15.0 + sin(ay * 9.5) * 1.35;
              float featherStream = abs(sin(archCurve + cos(p.z * 21.0 + p.x * 16.0) * 0.72));
              float goldVein = smoothstep(0.86, 0.965, featherStream);

              float swirl = sin(ay * 26.0 + sin(p.z * 24.0) * 1.7) * cos(ay * 14.0 - p.z * 18.0 + abs(p.x) * 22.0);
              float obsidianCut = smoothstep(0.22, -0.34, swirl);
              float filigreeTrim = smoothstep(0.46, 0.78, swirl);

              float gripZone = smoothstep(0.20, 0.05, ay);
              float wingZone = smoothstep(0.24, 0.62, ay);
              float ridgeHint = smoothstep(0.30, 0.78, luma);

              float veinMask = clamp(goldVein * (0.45 + 0.55 * wingZone) + filigreeTrim * 0.58 * ridgeHint, 0.0, 1.0);
              return vec4(veinMask, obsidianCut, gripZone, ridgeHint);
            }`,
          )
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            float phRawLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            vec4 phPat = computeLv75PhoenixPattern(vBowLocalPos, phRawLuma);
            vec3 phObsidian = vec3(0.06, 0.025, 0.035);
            vec3 phCrimson = vec3(0.76, 0.09, 0.03);
            vec3 phFlameOrange = vec3(1.0, 0.36, 0.04);
            vec3 phRoyalGold = vec3(1.0, 0.78, 0.22);
            vec3 phIvoryGold = vec3(1.0, 0.93, 0.68);

            vec3 bodyBase = mix(phObsidian, phCrimson, smoothstep(0.08, 0.44, phRawLuma));
            bodyBase = mix(bodyBase, phFlameOrange, smoothstep(0.42, 0.84, phRawLuma));
            bodyBase = mix(bodyBase, phObsidian * 1.15, phPat.y * 0.58 * (1.0 - phRawLuma * 0.35));
            float gripRing = smoothstep(0.82, 0.95, abs(sin(abs(vBowLocalPos.y) * 68.0))) * phPat.z;
            bodyBase = mix(bodyBase, phObsidian * 1.35, phPat.z * 0.72);

            float goldAmount = clamp(phPat.x * 0.88 + gripRing * 0.95 + smoothstep(0.72, 0.96, phRawLuma) * 0.48, 0.0, 1.0);
            vec3 goldCol = mix(phRoyalGold, phIvoryGold, smoothstep(0.55, 0.95, goldAmount));
            vec3 phFinal = mix(bodyBase, goldCol, goldAmount);
            diffuseColor.rgb = mix(diffuseColor.rgb, phFinal, 0.90);`,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            vec4 phPatR = computeLv75PhoenixPattern(vBowLocalPos, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
            float phGoldR = clamp(phPatR.x * 0.88 + smoothstep(0.72, 0.96, phPatR.w) * 0.45, 0.0, 1.0);
            roughnessFactor = mix(0.44, 0.18, phGoldR);`,
          )
          .replace(
            '#include <metalnessmap_fragment>',
            `#include <metalnessmap_fragment>
            vec4 phPatM = computeLv75PhoenixPattern(vBowLocalPos, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
            float phGoldM = clamp(phPatM.x * 0.88 + smoothstep(0.72, 0.96, phPatM.w) * 0.45, 0.0, 1.0);
            metalnessFactor = mix(0.32, 0.90, phGoldM);`,
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            vec4 phPatE = computeLv75PhoenixPattern(vBowLocalPos, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
            float phVeinGlow = clamp(phPatE.x * 0.92 + smoothstep(0.76, 0.98, phPatE.w) * 0.42, 0.0, 1.0);
            totalEmissiveRadiance += mix(vec3(0.95, 0.24, 0.02), vec3(1.0, 0.72, 0.24), phPatE.x) * phVeinGlow * 0.62;`,
          );
      };
      mat.needsUpdate = true;
    }
    mats.push(mat);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    root.add(mesh);
  }

  return {
    root,
    dispose: () => {
      for (const m of mats) m.dispose();
      root.removeFromParent();
    },
  };
}

export function getEquippedBowSpinePoints(tier: ArmorSetTier): THREE.Vector3[] | null {
  return cachedAssets?.equippedBowSpines[tier] ?? null;
}

export function getEquippedBowColor(tier: ArmorSetTier): THREE.Color {
  return (
    cachedAssets?.equippedBowColors[tier] ?? new THREE.Color(BOW_TIER_FALLBACK_HEX[tier])
  );
}

export function getEquippedBowStringMeta(tier: ArmorSetTier): EquippedBowStringMeta | null {
  return cachedAssets?.equippedBowStrings[tier] ?? null;
}

export function getEquippedOrbTipMeta(tier: ArmorSetTier): EquippedOrbTipMeta | null {
  return cachedAssets?.equippedOrbTips[tier] ?? null;
}

export function createElfBowAuraGlbInstance(): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  const parts = cachedAssets?.elfBowAuraParts;
  if (!parts || parts.length === 0) return null;
  const root = new THREE.Group();
  root.name = 'ElfBowAuraGlb';
  const mats: THREE.Material[] = [];

  for (const part of parts) {
    const mat = part.material.clone();
    mats.push(mat);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    root.add(mesh);
  }

  return {
    root,
    dispose: () => {
      for (const m of mats) m.dispose();
      root.removeFromParent();
    },
  };
}

export function createSwordAuraGlbInstance(): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  if (!cachedAssets?.swordAura) return null;
  const { geometry, material } = cachedAssets.swordAura;
  const mat = material.clone();
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.rotation.set(0, Math.PI * 0.5, Math.PI);
  mesh.scale.setScalar(0.68);
  mesh.position.set(0, 0.431, 0);

  const root = new THREE.Group();
  root.name = 'SeraphSwordAuraGlb';
  root.add(mesh);
  return {
    root,
    dispose: () => {
      mat.dispose();
      root.removeFromParent();
    },
  };
}

export function createBowAuraGlbInstance(): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  if (!cachedAssets?.bowAura) return null;
  const { geometry, material } = cachedAssets.bowAura;
  const mat = material.clone();
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.rotation.z = 0.4242;

  const root = new THREE.Group();
  root.name = 'SeraphBowAuraGlb';
  root.rotation.y = Math.PI * 0.5;
  root.scale.setScalar(0.65);
  root.position.set(0, 0, -0.178);
  root.add(mesh);
  return {
    root,
    dispose: () => {
      mat.dispose();
      root.removeFromParent();
    },
  };
}

export const ORBAURA_MODEL_URL =
  'https://raw.githubusercontent.com/RealMhero/atk-th-s1/main/public/models/orbaura.glb';

const ORBAURA_CACHE_NAME = 'aetherknight-vfx-v1';
let cachedOrbAuraSkillParts: CachedSubMesh[] | null = null;
let orbAuraSkillLoadPromise: Promise<CachedSubMesh[]> | null = null;

function extractNormalizedOrbAuraParts(sceneRoot: THREE.Object3D): CachedSubMesh[] {
  sceneRoot.updateMatrixWorld(true);
  const rawMeshes: Array<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }> = [];
  const totalBox = new THREE.Box3();

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;

    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xc084fc),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0xa855f7),
      emissiveIntensity: Math.max(0.75, Math.min(1.25, srcMat?.emissiveIntensity ?? 0.95)),
      metalness: Math.min(0.45, srcMat?.metalness ?? 0.25),
      roughness: Math.max(0.18, Math.min(0.55, srcMat?.roughness ?? 0.28)),
      envMapIntensity: 1.05,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox && !geo.boundingBox.isEmpty()) {
      totalBox.union(geo.boundingBox);
    }
    rawMeshes.push({ geometry: geo, material: mat });
  });

  if (rawMeshes.length === 0 || totalBox.isEmpty()) return [];

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  totalBox.getSize(size);
  totalBox.getCenter(center);
  const maxDim = Math.max(0.05, size.x, size.y, size.z);
  const scale = 1.0 / maxDim;
  const normMat = new THREE.Matrix4()
    .makeTranslation(-center.x * scale, -center.y * scale, -center.z * scale)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  for (const part of rawMeshes) {
    part.geometry.applyMatrix4(normMat);
    if (!part.geometry.getAttribute('normal')) {
      part.geometry.computeVertexNormals();
    }
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }
  return rawMeshes;
}

function buildOrbAuraFallbackParts(): CachedSubMesh[] {
  const fallback = cachedAssets?.mageOrbAuraParts;
  if (!fallback || fallback.length === 0) return [];
  const totalBox = new THREE.Box3();
  const cloned = fallback.map((part) => {
    const geo = part.geometry.clone();
    geo.computeBoundingBox();
    if (geo.boundingBox && !geo.boundingBox.isEmpty()) totalBox.union(geo.boundingBox);
    const mat = part.material.clone();
    mat.transparent = true;
    mat.opacity = 0.88;
    mat.depthWrite = false;
    mat.side = THREE.DoubleSide;
    return { geometry: geo, material: mat };
  });
  if (!totalBox.isEmpty()) {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    totalBox.getSize(size);
    totalBox.getCenter(center);
    const scale = 1.0 / Math.max(0.05, size.x, size.y, size.z);
    const normMat = new THREE.Matrix4()
      .makeTranslation(-center.x * scale, -center.y * scale, -center.z * scale)
      .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
    for (const part of cloned) {
      part.geometry.applyMatrix4(normMat);
      part.geometry.computeBoundingBox();
      part.geometry.computeBoundingSphere();
    }
  }
  return cloned;
}

async function fetchOrbAuraBufferCached(): Promise<ArrayBuffer | null> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(ORBAURA_CACHE_NAME);
      const cachedRes = await cache.match(ORBAURA_MODEL_URL);
      if (cachedRes && cachedRes.ok) {
        return await cachedRes.arrayBuffer();
      }
      const netRes = await fetch(ORBAURA_MODEL_URL, { mode: 'cors' });
      if (netRes.ok) {
        await cache.put(ORBAURA_MODEL_URL, netRes.clone()).catch(() => undefined);
        return await netRes.arrayBuffer();
      }
      return null;
    } catch {
      // Fallback to direct fetch below if CacheStorage unavailable
    }
  }
  try {
    const res = await fetch(ORBAURA_MODEL_URL, { mode: 'cors' });
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

export async function preloadOptionalOrbAuraModel(): Promise<readonly CachedSubMesh[]> {
  if (cachedOrbAuraSkillParts && cachedOrbAuraSkillParts.length > 0) {
    return cachedOrbAuraSkillParts;
  }
  if (orbAuraSkillLoadPromise) {
    return orbAuraSkillLoadPromise;
  }

  orbAuraSkillLoadPromise = (async () => {
    try {
      const buffer = await fetchOrbAuraBufferCached();
      if (buffer) {
        const loader = new GLTFLoader();
        const gltf = await parseGlbArrayBuffer(loader, buffer);
        if (shouldUseLowMemoryAssetMode()) {
          capObjectTexturesResolution(gltf.scene, 512, 256);
        }
        const extracted = extractNormalizedOrbAuraParts(gltf.scene);
        const retained = new Set<THREE.Texture>();
        collectSubMeshTextures(extracted, retained);
        disposeUnusedGltfScene(gltf.scene, retained);
        if (extracted.length > 0) {
          cachedOrbAuraSkillParts = extracted;
          return extracted;
        }
      }
    } catch {
      // Optional asset: fall through silently to cached mage orb parts
    }
    return cachedOrbAuraSkillParts ?? [];
  })();

  return orbAuraSkillLoadPromise;
}

export function getOrbAuraSkillParts(): readonly CachedSubMesh[] {
  if (cachedOrbAuraSkillParts && cachedOrbAuraSkillParts.length > 0) {
    return cachedOrbAuraSkillParts;
  }
  if (cachedAssets?.mageOrbAuraParts && cachedAssets.mageOrbAuraParts.length > 0) {
    cachedOrbAuraSkillParts = buildOrbAuraFallbackParts();
    return cachedOrbAuraSkillParts;
  }
  return [];
}

export function hasOrbAuraSkillParts(): boolean {
  return getOrbAuraSkillParts().length > 0;
}

export function createOrbAuraVfxInstance(
  colorHex = 0xc084fc,
  emissiveIntensity = 0.95,
  opacity = 0.88,
): { group: THREE.Group; mats: THREE.MeshStandardMaterial[] } | null {
  const parts = getOrbAuraSkillParts();
  if (parts.length === 0) {
    void preloadOptionalOrbAuraModel();
    return null;
  }
  const group = new THREE.Group();
  const mats: THREE.MeshStandardMaterial[] = [];
  for (const part of parts) {
    const mat = part.material.clone();
    mat.transparent = true;
    mat.opacity = opacity;
    mat.depthWrite = false;
    mat.side = THREE.DoubleSide;
    mat.emissive.setHex(colorHex);
    mat.emissiveIntensity = emissiveIntensity;
    mats.push(mat);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return { group, mats };
}

export function getBowKillSkillParts(): readonly CachedSubMesh[] {
  return cachedAssets?.bowKillSkillParts ?? [];
}

export function getElfAuraFlyParts(): {
  left: CachedSubMesh | null;
  right: CachedSubMesh | null;
} {
  return {
    left: cachedAssets?.elfWings.left ?? null,
    right: cachedAssets?.elfWings.right ?? null,
  };
}

export function getSwordAuraSkillParts(): readonly CachedSubMesh[] {
  return cachedAssets?.swordAuraSkillParts ?? [];
}

export const ASSASSIN_TRANSFORM_SWORD_MODEL_URL =
  'https://raw.githubusercontent.com/RealMhero/atk-th-s1/main/public/models/asssword-v1.glb';
export const ASSASSIN_SKILL_VFX_MODEL_URL =
  'https://raw.githubusercontent.com/RealMhero/atk-th-s1/main/public/models/skillass-v2.glb';
export const ASSAURA_V1_MODEL_URL =
  'https://raw.githubusercontent.com/RealMhero/atk-th-s1/main/public/models/assaura-v1.glb';

let fallbackAssTransformSwordParts: CachedSubMesh[] | null = null;
let fallbackAssSwordPromise: Promise<CachedSubMesh[]> | null = null;
let fallbackAssSkillVfxParts: CachedSubMesh[] | null = null;
let fallbackAssSkillVfxPromise: Promise<CachedSubMesh[]> | null = null;
let fallbackAssAuraShadowVfxParts: CachedSubMesh[] | null = null;
let fallbackAssAuraShadowPromise: Promise<CachedSubMesh[]> | null = null;
let cachedAssSkillRawAsset: AssSkillRawGltfAsset | null = null;

export function getAssSkillRawGltfAsset(): AssSkillRawGltfAsset | null {
  return cachedAssSkillRawAsset;
}

export async function preloadOptionalAssSwordModel(): Promise<readonly CachedSubMesh[]> {
  if (cachedAssets?.assTransformSwordParts && cachedAssets.assTransformSwordParts.length > 0) {
    return cachedAssets.assTransformSwordParts;
  }
  if (fallbackAssTransformSwordParts && fallbackAssTransformSwordParts.length > 0) {
    return fallbackAssTransformSwordParts;
  }
  if (fallbackAssSwordPromise) return fallbackAssSwordPromise;

  fallbackAssSwordPromise = (async () => {
    try {
      const buffer = await fetchArrayBufferWithProgress('/models/asssword-v1.glb');
      const loader = new GLTFLoader();
      const gltf = await parseGlbArrayBuffer(loader, buffer);
      if (shouldUseLowMemoryAssetMode()) {
        capObjectTexturesResolution(gltf.scene, 512, 256);
      }
      const parts = extractAssassinTransformSwordParts(gltf.scene, 0.84);
      const retained = new Set<THREE.Texture>();
      collectSubMeshTextures(parts, retained);
      disposeUnusedGltfScene(gltf.scene, retained);
      if (parts.length > 0) {
        fallbackAssTransformSwordParts = parts;
        if (cachedAssets) cachedAssets.assTransformSwordParts = parts;
      }
      return parts;
    } catch {
      return fallbackAssTransformSwordParts ?? [];
    } finally {
      fallbackAssSwordPromise = null;
    }
  })();

  return fallbackAssSwordPromise;
}

export async function preloadOptionalAssSkillVfxModel(): Promise<readonly CachedSubMesh[]> {
  if (cachedAssets?.assSkillVfxParts && cachedAssets.assSkillVfxParts.length > 0 && cachedAssSkillRawAsset) {
    return cachedAssets.assSkillVfxParts;
  }
  if (fallbackAssSkillVfxParts && fallbackAssSkillVfxParts.length > 0 && cachedAssSkillRawAsset) {
    return fallbackAssSkillVfxParts;
  }
  if (fallbackAssSkillVfxPromise) return fallbackAssSkillVfxPromise;

  fallbackAssSkillVfxPromise = (async () => {
    try {
      const loader = new GLTFLoader();
      let buffer: ArrayBuffer;
      try {
        buffer = await fetchArrayBufferWithProgress('/models/skillass-v2.glb');
      } catch {
        const res = await fetch(ASSASSIN_SKILL_VFX_MODEL_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        buffer = await res.arrayBuffer();
      }
      const gltf = await parseGlbArrayBuffer(loader, buffer);
      if (shouldUseLowMemoryAssetMode()) {
        capObjectTexturesResolution(gltf.scene, 512, 256);
      }
      const parts = extractNormalizedAssSkillParts(gltf.scene);
      if (!cachedAssSkillRawAsset) {
        cachedAssSkillRawAsset = buildAssSkillRawGltfAsset(
          gltf.scene,
          gltf.animations ?? [],
          parts,
        );
      }
      if (parts.length > 0) {
        fallbackAssSkillVfxParts = parts;
        if (cachedAssets) cachedAssets.assSkillVfxParts = parts;
      }
      return parts;
    } catch {
      return fallbackAssSkillVfxParts ?? [];
    } finally {
      fallbackAssSkillVfxPromise = null;
    }
  })();

  return fallbackAssSkillVfxPromise;
}

export function getAssassinTransformSwordParts(): readonly CachedSubMesh[] {
  if (cachedAssets?.assTransformSwordParts && cachedAssets.assTransformSwordParts.length > 0) {
    return cachedAssets.assTransformSwordParts;
  }
  return fallbackAssTransformSwordParts ?? [];
}

export function createAssassinTransformSwordGlbInstance(): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  const parts = getAssassinTransformSwordParts();
  if (parts.length === 0) {
    void preloadOptionalAssSwordModel();
    return null;
  }

  const root = new THREE.Group();
  root.name = 'AssassinTransformSwordGlb';
  const mats: THREE.Material[] = [];

  for (const part of parts) {
    const mat = part.material.clone();
    mats.push(mat);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    root.add(mesh);
  }

  return {
    root,
    dispose: () => {
      for (const m of mats) m.dispose();
      root.removeFromParent();
    },
  };
}

export function getAssassinSkillVfxParts(): readonly CachedSubMesh[] {
  if (cachedAssets?.assSkillVfxParts && cachedAssets.assSkillVfxParts.length > 0) {
    return cachedAssets.assSkillVfxParts;
  }
  return fallbackAssSkillVfxParts ?? [];
}

export function hasAssassinSkillVfxParts(): boolean {
  return getAssassinSkillVfxParts().length > 0;
}

export function createAssassinSkillVfxGlbGroup(
  colorHex = 0xf8fafc,
  emissiveHex = 0x450a0a,
  emissiveIntensity = 0.36,
  opacity = 0.96,
): { group: THREE.Group; mats: THREE.MeshStandardMaterial[] } | null {
  const parts = getAssassinSkillVfxParts();
  if (parts.length === 0) {
    void preloadOptionalAssSkillVfxModel();
    return null;
  }
  const group = new THREE.Group();
  group.name = 'AssassinSkillVfxGlb';
  const mats: THREE.MeshStandardMaterial[] = [];
  for (const part of parts) {
    const mat = part.material.clone();
    mat.onBeforeCompile = part.material.onBeforeCompile;
    mat.customProgramCacheKey = part.material.customProgramCacheKey;
    mat.color.setHex(colorHex).lerp(new THREE.Color(0xffffff), 0.72);
    mat.emissive.setHex(emissiveHex);
    mat.emissiveIntensity = emissiveIntensity;
    mat.transparent = true;
    mat.opacity = opacity;
    mat.blending = THREE.NormalBlending;
    mat.depthWrite = opacity > 0.35;
    mat.side = THREE.DoubleSide;
    mats.push(mat);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return { group, mats };
}

export async function preloadOptionalAssAuraModel(): Promise<readonly CachedSubMesh[]> {
  if (cachedAssets?.assAuraShadowVfxParts && cachedAssets.assAuraShadowVfxParts.length > 0) {
    return cachedAssets.assAuraShadowVfxParts;
  }
  if (fallbackAssAuraShadowVfxParts && fallbackAssAuraShadowVfxParts.length > 0) {
    return fallbackAssAuraShadowVfxParts;
  }
  if (fallbackAssAuraShadowPromise) return fallbackAssAuraShadowPromise;

  fallbackAssAuraShadowPromise = (async () => {
    try {
      const loader = new GLTFLoader();
      let buffer: ArrayBuffer;
      try {
        buffer = await fetchArrayBufferWithProgress('/models/assaura-v1.glb');
      } catch {
        const res = await fetch(ASSAURA_V1_MODEL_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        buffer = await res.arrayBuffer();
      }
      const gltf = await parseGlbArrayBuffer(loader, buffer);
      if (shouldUseLowMemoryAssetMode()) {
        capObjectTexturesResolution(gltf.scene, 512, 256);
      }
      const shadowParts = extractAssAuraVfxShadowParts(gltf.scene);
      const retained = new Set<THREE.Texture>();
      collectSubMeshTextures(shadowParts, retained);
      if (shadowParts.length > 0) {
        fallbackAssAuraShadowVfxParts = shadowParts;
        if (cachedAssets) {
          cachedAssets.assAuraShadowVfxParts = shadowParts;
          if (!cachedAssets.assAuraParts || cachedAssets.assAuraParts.length === 0) {
            cachedAssets.assAuraParts = extractAssassinAuraParts(gltf.scene);
          }
          collectSubMeshTextures(cachedAssets.assAuraParts, retained);
        }
      }
      disposeUnusedGltfScene(gltf.scene, retained);
      return shadowParts;
    } catch {
      return fallbackAssAuraShadowVfxParts ?? [];
    } finally {
      fallbackAssAuraShadowPromise = null;
    }
  })();

  return fallbackAssAuraShadowPromise;
}

export function getAssAuraShadowVfxParts(): readonly CachedSubMesh[] {
  if (cachedAssets?.assAuraShadowVfxParts && cachedAssets.assAuraShadowVfxParts.length > 0) {
    return cachedAssets.assAuraShadowVfxParts;
  }
  return fallbackAssAuraShadowVfxParts ?? [];
}

export function hasAssAuraShadowVfxParts(): boolean {
  return getAssAuraShadowVfxParts().length > 0;
}

export interface AssAuraShadowSkillGroupHandle {
  group: THREE.Group;
  shadowMats: THREE.MeshStandardMaterial[];
  auraShellMats: THREE.ShaderMaterial[];
  update: (time: number, opacity: number, rimHex?: number, auraEdgeHex?: number) => void;
  dispose: () => void;
}

function createDarkShadowAuraShellShader(
  coreHex = 0x040207,
  edgeHex = 0x991b1b,
  opacity = 0.85,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uCoreColor: { value: new THREE.Color(coreHex) },
      uEdgeColor: { value: new THREE.Color(edgeHex) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      uniform float uTime;
      void main() {
        vLocalPos = position;
        float sway = sin(position.y * 5.2 - uTime * 7.5 + position.x * 4.0) * 0.018;
        vec3 displaced = position + normal * (0.016 + max(0.0, sway));
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalView = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewDir = dot(mvPos.xyz, mvPos.xyz) > 1e-6 ? normalize(-mvPos.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity <= 0.01) discard;
        vec3 nv = dot(vNormalView, vNormalView) > 1e-6 ? normalize(vNormalView) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndv = abs(dot(nv, vd));
        float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.15) * smoothstep(0.0, 0.24, ndv);

        float flowA = sin(vLocalPos.y * 6.4 - uTime * 5.2 + sin(vLocalPos.x * 7.2 + uTime * 2.4) * 1.2);
        float flowB = cos(vLocalPos.z * 5.8 - uTime * 4.1 + vLocalPos.y * 3.8);
        float wisp = clamp(0.5 + 0.5 * (flowA * 0.55 + flowB * 0.45), 0.0, 1.0);
        float wispSoft = smoothstep(0.10, 0.92, wisp);

        float auraMask = clamp(rim * (0.68 + wispSoft * 0.52) + wispSoft * 0.16 * smoothstep(0.0, 0.6, ndv), 0.0, 1.0);
        vec3 col = mix(uCoreColor, uEdgeColor * 1.06, smoothstep(0.16, 0.94, rim * 0.78 + wispSoft * 0.30));
        float alpha = clamp(auraMask * uOpacity * 0.74, 0.0, 0.80);
        if (alpha < 0.012) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Instantiates a cached `assaura-v1.glb` dark-obsidian shadow warrior/wolf apparition
 * wrapped in a billowing dark shadow + crimson/violet dimensional aura shell.
 */
export function createAssAuraShadowSkillGroup(opts?: {
  rimHex?: number;
  auraEdgeHex?: number;
  auraCoreHex?: number;
  emissiveHex?: number;
  opacity?: number;
  centeredOrigin?: boolean;
}): AssAuraShadowSkillGroupHandle | null {
  const parts = getAssAuraShadowVfxParts();
  if (parts.length === 0) {
    void preloadOptionalAssAuraModel();
    return null;
  }

  const group = new THREE.Group();
  group.name = 'AssAuraDarkShadowGlb';

  const bodyRoot = new THREE.Group();
  if (opts?.centeredOrigin) {
    bodyRoot.position.y = -0.84;
  }
  group.add(bodyRoot);

  const rimColor = new THREE.Color(opts?.rimHex ?? 0x991b1b);
  const emissiveHex = opts?.emissiveHex ?? 0x26040b;
  const baseOpacity = opts?.opacity ?? 0.92;
  const auraCoreHex = opts?.auraCoreHex ?? 0x040207;
  const auraEdgeHex = opts?.auraEdgeHex ?? 0x991b1b;

  const shadowMats: THREE.MeshStandardMaterial[] = [];
  const auraShellMats: THREE.ShaderMaterial[] = [];
  const sharedRimUniform = {
    uRimColor: { value: rimColor.clone() },
    uRimTime: { value: 0 },
  };

  for (const part of parts) {
    const mat = part.material.clone();
    mat.color.setHex(0x050408);
    mat.emissive.setHex(emissiveHex);
    mat.emissiveIntensity = 0.48;
    mat.transparent = true;
    mat.opacity = baseOpacity;
    mat.blending = THREE.NormalBlending;
    mat.depthWrite = baseOpacity > 0.35;
    mat.side = THREE.DoubleSide;
    mat.customProgramCacheKey = () => 'ass_aura_v1_shadow_fresnel_v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRimColor = sharedRimUniform.uRimColor;
      shader.uniforms.uRimTime = sharedRimUniform.uRimTime;
      shader.fragmentShader =
        `
        uniform vec3 uRimColor;
        uniform float uRimTime;
        ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 _aaN = dot(normal, normal) > 1e-6 ? normalize(normal) : vec3(0.0, 0.0, 1.0);
        vec3 _aaV = dot(vViewPosition, vViewPosition) > 1e-6 ? normalize(vViewPosition) : vec3(0.0, 0.0, 1.0);
        float _aaRim = pow(1.0 - clamp(abs(dot(_aaN, _aaV)), 0.0, 1.0), 1.95);
        float _aaPulse = 0.85 + 0.25 * sin(uRimTime * 8.0 + vViewPosition.y * 4.5);
        outgoingLight += uRimColor * (_aaRim * 1.15 * _aaPulse);
        #include <dithering_fragment>
        `,
      );
    };
    shadowMats.push(mat);

    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    bodyRoot.add(mesh);

    // Layered outer dark-shadow aura shell slightly inflated around body center (0, 0.84, 0)
    const auraMat = createDarkShadowAuraShellShader(auraCoreHex, auraEdgeHex, baseOpacity);
    auraShellMats.push(auraMat);
    const auraMesh = new THREE.Mesh(part.geometry, auraMat);
    auraMesh.position.set(0, -0.025, 0);
    auraMesh.scale.set(1.07, 1.032, 1.07);
    auraMesh.castShadow = false;
    auraMesh.receiveShadow = false;
    auraMesh.frustumCulled = false;
    auraMesh.renderOrder = 3;
    bodyRoot.add(auraMesh);
  }

  return {
    group,
    shadowMats,
    auraShellMats,
    update: (time: number, opacity: number, nextRimHex?: number, nextAuraEdgeHex?: number) => {
      sharedRimUniform.uRimTime.value = time;
      if (nextRimHex !== undefined) {
        sharedRimUniform.uRimColor.value.setHex(nextRimHex);
      }
      for (let i = 0; i < shadowMats.length; i++) {
        const m = shadowMats[i];
        m.opacity = opacity;
        m.depthWrite = opacity > 0.35;
      }
      for (let i = 0; i < auraShellMats.length; i++) {
        const am = auraShellMats[i];
        am.uniforms.uTime.value = time;
        am.uniforms.uOpacity.value = opacity;
        if (nextAuraEdgeHex !== undefined) {
          (am.uniforms.uEdgeColor.value as THREE.Color).setHex(nextAuraEdgeHex);
        }
      }
    },
    dispose: () => {
      for (let i = 0; i < shadowMats.length; i++) shadowMats[i].dispose();
      for (let i = 0; i < auraShellMats.length; i++) auraShellMats[i].dispose();
      group.removeFromParent();
    },
  };
}

export function createSkillGlbGroup(
  parts: readonly CachedSubMesh[],
  emissiveHex = 0x38bdf8,
  emissiveIntensity = 1.25,
): { group: THREE.Group; mats: THREE.MeshStandardMaterial[] } {
  const group = new THREE.Group();
  const mats: THREE.MeshStandardMaterial[] = [];
  for (const part of parts) {
    const mat = part.material.clone();
    mat.transparent = true;
    mat.opacity = 1.0;
    mat.emissive.setHex(emissiveHex);
    mat.emissiveIntensity = emissiveIntensity;
    mats.push(mat);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return { group, mats };
}

export function getActiveBodyArmorTier(
  armorEquipped: boolean,
  equippedGear: EquippedGearMap,
): ArmorSetTier | null {
  if (!armorEquipped) return null;
  let bestTier: ArmorSetTier | null = null;
  let bestRank = 0;
  // Prioritize main chest armor tier first if worn, otherwise highest equipped body armor slot
  if (equippedGear.armor !== 'none') {
    return equippedGear.armor;
  }
  for (const slot of ARMOR_BODY_SLOTS) {
    const t = equippedGear[slot];
    if (t !== 'none' && ARMOR_SET_TIER_RANK[t] > bestRank) {
      bestRank = ARMOR_SET_TIER_RANK[t];
      bestTier = t;
    }
  }
  return bestTier;
}

export interface GlbCharacterVisualsHandle {
  skinnedGroup: THREE.Group;
  syncFromRig: (rig: CharacterRig, showWings: boolean, characterClass?: CharacterClass) => void;
  syncMissingMeshes: () => boolean;
  applyVisibility: (
    armorEquipped: boolean,
    equippedGear: EquippedGearMap,
    transformed: boolean,
    characterClass?: CharacterClass,
  ) => void;
  updateArmorUpgradeVisuals: (
    armorEquipped: boolean,
    equippedGear: EquippedGearMap,
    armorUpgradeLevel: number,
    transformed: boolean,
    time: number,
    characterClass?: CharacterClass,
    outAccentColor?: THREE.Color,
    outSecondaryColor?: THREE.Color,
  ) => void;
  getActiveGripSockets: (
    armorEquipped: boolean,
    equippedGear: EquippedGearMap,
    transformed: boolean,
    characterClass?: CharacterClass,
  ) => HandGripSockets;
  getAssTransformWristSockets: () => HandGripSockets;
  dispose: () => void;
}

export function createGlbCharacterVisuals(
  characterRoot: THREE.Group,
  rig: CharacterRig,
  featherWindUniforms: { uTime: { value: number }; uWingFlow: { value: number } },
): GlbCharacterVisualsHandle | null {
  if (!cachedAssets) return null;

  const skinnedGroup = new THREE.Group();
  skinnedGroup.name = 'GlbSkinnedCharacterRoot';
  characterRoot.add(skinnedGroup);

  const bones: THREE.Bone[] = Array.from({ length: 26 }, () => new THREE.Bone());
  const rigNodes: THREE.Object3D[] = [
    rig.pelvis,
    rig.waist,
    rig.chest,
    rig.neck,
    rig.head,
    rig.leftShoulder,
    rig.leftElbow,
    rig.leftWrist,
    rig.rightShoulder,
    rig.rightElbow,
    rig.rightWrist,
    rig.leftHip,
    rig.leftKnee,
    rig.leftAnkle,
    rig.rightHip,
    rig.rightKnee,
    rig.rightAnkle,
    rig.leftWingRoot,
    rig.leftWingMid,
    rig.leftWingTip,
    rig.rightWingRoot,
    rig.rightWingMid,
    rig.rightWingTip,
    rig.capeUpper,
    rig.capeMid,
    rig.capeLower,
  ];

  bones[BONE_PELVIS].position.set(0, 0.94, 0);
  bones[BONE_WAIST].position.set(0, 0.14, 0);
  bones[BONE_CHEST].position.set(0, 0.2, 0);
  bones[BONE_NECK].position.set(0, 0.305, 0.005);
  bones[BONE_HEAD].position.set(0, 0.092, 0.01);

  bones[BONE_L_SHOULDER].position.set(-0.240, 0.180, -0.010);
  bones[BONE_L_ELBOW].position.set(0, -0.265, 0);
  bones[BONE_L_WRIST].position.set(0, -0.350, 0.025);

  bones[BONE_R_SHOULDER].position.set(0.240, 0.180, -0.010);
  bones[BONE_R_ELBOW].position.set(0, -0.265, 0);
  bones[BONE_R_WRIST].position.set(0, -0.350, 0.025);

  bones[BONE_L_HIP].position.set(-0.104, -0.02, 0);
  bones[BONE_L_KNEE].position.set(0, -0.46, 0);
  bones[BONE_L_ANKLE].position.set(0, -0.40, 0);

  bones[BONE_R_HIP].position.set(0.104, -0.02, 0);
  bones[BONE_R_KNEE].position.set(0, -0.46, 0);
  bones[BONE_R_ANKLE].position.set(0, -0.40, 0);

  bones[BONE_L_WING_ROOT].position.set(-WING_MOUNT_X, WING_MOUNT_Y_CHEST, WING_MOUNT_Z);
  bones[BONE_L_WING_MID].position.set(-WING_MID_DX, WING_MID_DY, WING_MID_DZ);
  bones[BONE_L_WING_TIP].position.set(-WING_TIP_DX, WING_TIP_DY, 0);

  bones[BONE_R_WING_ROOT].position.set(WING_MOUNT_X, WING_MOUNT_Y_CHEST, WING_MOUNT_Z);
  bones[BONE_R_WING_MID].position.set(WING_MID_DX, WING_MID_DY, WING_MID_DZ);
  bones[BONE_R_WING_TIP].position.set(WING_TIP_DX, WING_TIP_DY, 0);

  bones[BONE_CAPE_UPPER].position.set(0, 0.272, -0.184);
  bones[BONE_CAPE_MID].position.set(0, -0.34, -0.01);
  bones[BONE_CAPE_LOWER].position.set(0, -0.36, 0);

  skinnedGroup.add(bones[BONE_PELVIS]);
  bones[BONE_PELVIS].add(bones[BONE_WAIST]);
  bones[BONE_WAIST].add(bones[BONE_CHEST]);
  bones[BONE_CHEST].add(bones[BONE_NECK]);
  bones[BONE_NECK].add(bones[BONE_HEAD]);

  bones[BONE_CHEST].add(bones[BONE_L_SHOULDER]);
  bones[BONE_L_SHOULDER].add(bones[BONE_L_ELBOW]);
  bones[BONE_L_ELBOW].add(bones[BONE_L_WRIST]);

  bones[BONE_CHEST].add(bones[BONE_R_SHOULDER]);
  bones[BONE_R_SHOULDER].add(bones[BONE_R_ELBOW]);
  bones[BONE_R_ELBOW].add(bones[BONE_R_WRIST]);

  bones[BONE_PELVIS].add(bones[BONE_L_HIP]);
  bones[BONE_L_HIP].add(bones[BONE_L_KNEE]);
  bones[BONE_L_KNEE].add(bones[BONE_L_ANKLE]);

  bones[BONE_PELVIS].add(bones[BONE_R_HIP]);
  bones[BONE_R_HIP].add(bones[BONE_R_KNEE]);
  bones[BONE_R_KNEE].add(bones[BONE_R_ANKLE]);

  bones[BONE_CHEST].add(bones[BONE_L_WING_ROOT]);
  bones[BONE_L_WING_ROOT].add(bones[BONE_L_WING_MID]);
  bones[BONE_L_WING_MID].add(bones[BONE_L_WING_TIP]);

  bones[BONE_CHEST].add(bones[BONE_R_WING_ROOT]);
  bones[BONE_R_WING_ROOT].add(bones[BONE_R_WING_MID]);
  bones[BONE_R_WING_MID].add(bones[BONE_R_WING_TIP]);

  bones[BONE_CHEST].add(bones[BONE_CAPE_UPPER]);
  bones[BONE_CAPE_UPPER].add(bones[BONE_CAPE_MID]);
  bones[BONE_CAPE_MID].add(bones[BONE_CAPE_LOWER]);

  skinnedGroup.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  const perInstanceMaterials: THREE.Material[] = [];
  const identityBind = new THREE.Matrix4();

  const makeSkinnedSlot = (
    sub: CachedSubMesh | null,
    matOverride?: THREE.MeshStandardMaterial,
    bindMatrix: THREE.Matrix4 = identityBind,
    receiveShadow = true,
  ): THREE.SkinnedMesh | null => {
    if (!sub) return null;
    const mat = matOverride ?? sub.material;
    const sm = new THREE.SkinnedMesh(sub.geometry, mat);
    sm.castShadow = true;
    sm.receiveShadow = receiveShadow;
    sm.frustumCulled = false;
    sm.visible = false;
    sm.bind(skeleton, bindMatrix);
    skinnedGroup.add(sm);
    return sm;
  };

  const makeSkinnedSlotGroup = (
    parts: CachedSubMesh[],
    cloneNeutralMat = false,
  ): THREE.SkinnedMesh[] => {
    const out: THREE.SkinnedMesh[] = [];
    for (const part of parts) {
      let matOverride: THREE.MeshStandardMaterial | undefined;
      if (cloneNeutralMat) {
        matOverride = part.material.clone();
        matOverride.color.setHex(0xffffff);
        matOverride.emissive.setHex(0x000000);
        matOverride.emissiveIntensity = 0;
        perInstanceMaterials.push(matOverride);
      }
      const sm = makeSkinnedSlot(part, matOverride);
      if (sm) out.push(sm);
    }
    return out;
  };

  const armorUpgradeUniforms = {
    uUpgTime: { value: 0 },
    uUpgLevel: { value: 0 },
    uUpgColor: { value: new THREE.Color(0x93c5fd) },
  };

  interface ArmorTrackedMat {
    mat: THREE.MeshStandardMaterial;
    baseMetalness: number;
    baseRoughness: number;
    baseEnvMapIntensity: number;
  }
  const trackedArmorMats: ArmorTrackedMat[] = [];

  const cloneArmorUpgradeMaterial = (
    sub: CachedSubMesh,
  ): THREE.MeshStandardMaterial => {
    const m = sub.material.clone();
    const baseMetalness = m.metalness;
    const baseRoughness = m.roughness;
    const baseEnvMapIntensity = m.envMapIntensity;
    m.customProgramCacheKey = () => 'armor-upgrade-pbr-v1';
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uUpgTime = armorUpgradeUniforms.uUpgTime;
      shader.uniforms.uUpgLevel = armorUpgradeUniforms.uUpgLevel;
      shader.uniforms.uUpgColor = armorUpgradeUniforms.uUpgColor;

      shader.vertexShader =
        `varying vec3 vArmorUpgPos;\nvarying vec3 vArmorUpgNorm;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vArmorUpgPos = position;
           vArmorUpgNorm = objectNormal;`,
        );

      shader.fragmentShader =
        `uniform float uUpgTime;\nuniform float uUpgLevel;\nuniform vec3 uUpgColor;\nvarying vec3 vArmorUpgPos;\nvarying vec3 vArmorUpgNorm;\n` +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
             if (uUpgLevel >= 0.5 && uUpgLevel < 5.5) {
               diffuseColor.rgb *= 0.90;
             }`,
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             if (uUpgLevel >= 5.5) {
               vec3 upgN = dot(vArmorUpgNorm, vArmorUpgNorm) > 1e-5 ? normalize(vArmorUpgNorm) : vec3(0.0, 1.0, 0.0);
               vec3 upgV = normalize(vViewPosition);
               float ndv = clamp(abs(dot(normalize(vNormal), upgV)), 0.0, 1.0);
               float fres = pow(1.0 - ndv, 2.35);

               if (uUpgLevel < 6.5) {
                 // +6: clean glossy contour polish without concealing textures
                 totalEmissiveRadiance += vec3(0.055, 0.06, 0.07) * fres;
               } else {
                 // +7..+15: glossy + sparkling crystalline micro-glints on the armor surface
                 vec3 cell = floor(vArmorUpgPos * 24.0 + upgN * 1.4);
                 float h1 = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
                 float h2 = fract(sin(dot(cell + 7.3, vec3(269.5, 183.3, 246.1))) * 28461.3719);
                 vec3 f = fract(vArmorUpgPos * 24.0 + upgN * 1.4) - 0.5;
                 float dotSpot = smoothstep(0.42, 0.06, length(f));
                 float slowTwinkle = pow(max(0.0, sin(uUpgTime * 1.55 + h1 * 6.28318)), 7.0);
                 float glintMask = step(0.845, h2) * dotSpot * slowTwinkle;

                 float waveBand = pow(0.5 + 0.5 * sin(vArmorUpgPos.y * 5.2 - uUpgTime * 1.35 + vArmorUpgPos.x * 2.8), 6.0);
                 vec3 sparkTint = mix(vec3(1.0), clamp(uUpgColor, vec3(0.15), vec3(1.0)), 0.36);
                 float plus15Boost = uUpgLevel >= 14.5 ? 1.18 : 1.0;

                 totalEmissiveRadiance += sparkTint * (glintMask * 0.48 + waveBand * fres * 0.14 + fres * 0.05) * plus15Boost;
                 if (uUpgLevel >= 14.5) {
                   float slowBreath = 0.45 + 0.55 * (0.5 + 0.5 * sin(uUpgTime * 1.35));
                   float rimEdge = pow(1.0 - ndv, 3.2) * slowBreath;
                   totalEmissiveRadiance += clamp(uUpgColor, vec3(0.12), vec3(1.0)) * rimEdge * 0.24;
                 }
               }
             }`,
          );
    };
    perInstanceMaterials.push(m);
    trackedArmorMats.push({ mat: m, baseMetalness, baseRoughness, baseEnvMapIntensity });
    return m;
  };

  const makeArmorSkinnedSlot = (
    sub: CachedSubMesh | null,
  ): THREE.SkinnedMesh | null => {
    if (!sub) return null;
    return makeSkinnedSlot(sub, cloneArmorUpgradeMaterial(sub));
  };

  const makeArmorSkinnedSlotGroup = (
    parts: CachedSubMesh[],
  ): THREE.SkinnedMesh[] => {
    const out: THREE.SkinnedMesh[] = [];
    for (const part of parts) {
      const sm = makeSkinnedSlot(part, cloneArmorUpgradeMaterial(part));
      if (sm) out.push(sm);
    }
    return out;
  };

  let heroMesh = makeSkinnedSlot(cachedAssets.hero);
  const setMeshes: Record<ArmorSetTier, THREE.SkinnedMesh | null> = {
    lv1: makeArmorSkinnedSlot(cachedAssets.sets.lv1),
    lv10: makeArmorSkinnedSlot(cachedAssets.sets.lv10),
    lv20: makeArmorSkinnedSlot(cachedAssets.sets.lv20),
    lv30: makeArmorSkinnedSlot(cachedAssets.sets.lv30),
    lv40: makeArmorSkinnedSlot(cachedAssets.sets.lv40),
    lv50: makeArmorSkinnedSlot(cachedAssets.sets.lv50),
    lv75: makeArmorSkinnedSlot(cachedAssets.sets.lv75),
  };

  const elfHeroMeshes = makeSkinnedSlotGroup(cachedAssets.elfHeroParts);
  const elfSetMeshes: Record<ArmorSetTier, THREE.SkinnedMesh[]> = {
    lv1: makeArmorSkinnedSlotGroup(cachedAssets.elfSets.lv1),
    lv10: makeArmorSkinnedSlotGroup(cachedAssets.elfSets.lv10),
    lv20: makeArmorSkinnedSlotGroup(cachedAssets.elfSets.lv20),
    lv30: makeArmorSkinnedSlotGroup(cachedAssets.elfSets.lv30),
    lv40: makeArmorSkinnedSlotGroup(cachedAssets.elfSets.lv40),
    lv50: makeArmorSkinnedSlotGroup(cachedAssets.elfSets.lv50),
    lv75: makeArmorSkinnedSlotGroup(cachedAssets.elfSets.lv75),
  };

  const makeAuraBodyMesh = (): THREE.SkinnedMesh | null => {
    if (!cachedAssets?.auraBody) return null;
    const auraMat = cachedAssets.auraBody.material.clone();
    auraMat.color.setHex(0xffffff);
    auraMat.emissive.setHex(0x000000);
    auraMat.emissiveIntensity = 0;
    perInstanceMaterials.push(auraMat);
    return makeSkinnedSlot(cachedAssets.auraBody, auraMat);
  };
  let auraMesh = makeAuraBodyMesh();

  const elfAuraMeshes = makeSkinnedSlotGroup(cachedAssets.effAuraParts, true);

  const mageHeroMeshes = makeSkinnedSlotGroup(cachedAssets.mageHeroParts);
  const mageSetMeshes: Record<ArmorSetTier, THREE.SkinnedMesh[]> = {
    lv1: makeArmorSkinnedSlotGroup(cachedAssets.mageSets.lv1),
    lv10: makeArmorSkinnedSlotGroup(cachedAssets.mageSets.lv10),
    lv20: makeArmorSkinnedSlotGroup(cachedAssets.mageSets.lv20),
    lv30: makeArmorSkinnedSlotGroup(cachedAssets.mageSets.lv30),
    lv40: makeArmorSkinnedSlotGroup(cachedAssets.mageSets.lv40),
    lv50: makeArmorSkinnedSlotGroup(cachedAssets.mageSets.lv50),
    lv75: makeArmorSkinnedSlotGroup(cachedAssets.mageSets.lv75),
  };
  const mageAuraMeshes = makeSkinnedSlotGroup(cachedAssets.mageAuraParts, true);

  const assHeroMeshes = makeSkinnedSlotGroup(cachedAssets.assHeroParts);
  const assSetMeshes: Record<ArmorSetTier, THREE.SkinnedMesh[]> = {
    lv1: makeArmorSkinnedSlotGroup(cachedAssets.assSets.lv1),
    lv10: makeArmorSkinnedSlotGroup(cachedAssets.assSets.lv10),
    lv20: makeArmorSkinnedSlotGroup(cachedAssets.assSets.lv20),
    lv30: makeArmorSkinnedSlotGroup(cachedAssets.assSets.lv30),
    lv40: makeArmorSkinnedSlotGroup(cachedAssets.assSets.lv40),
    lv50: makeArmorSkinnedSlotGroup(cachedAssets.assSets.lv50),
    lv75: makeArmorSkinnedSlotGroup(cachedAssets.assSets.lv75),
  };
  const assAuraMeshes = makeSkinnedSlotGroup(cachedAssets.assAuraParts, true);

  const makeWingMaterial = (sub: CachedSubMesh): THREE.MeshStandardMaterial => {
    const m = sub.material.clone();
    m.color.setHex(0xffffff);
    m.emissive.setHex(0x000000);
    m.emissiveIntensity = 0;
    m.customProgramCacheKey = () => 'flyaura-wing-wind-v2';
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = featherWindUniforms.uTime;
      shader.uniforms.uWingFlow = featherWindUniforms.uWingFlow;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWingFlow;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float wSpan = smoothstep(0.32, 1.02, abs(position.x));
           float wVert = 0.55 + 0.45 * smoothstep(0.12, 0.82, abs(position.y));
           float wPhase = uTime * 3.8 + position.x * 4.4 + position.y * 3.5;
           transformed.z += sin(wPhase) * 0.018 * wSpan * wVert * uWingFlow;`,
        );
    };
    perInstanceMaterials.push(m);
    return m;
  };

  const wingWorldY = 0.94 + 0.14 + 0.2 + WING_MOUNT_Y_CHEST;
  const leftWingBindMatrix = new THREE.Matrix4().makeTranslation(-WING_MOUNT_X, wingWorldY, WING_MOUNT_Z);
  const rightWingBindMatrix = new THREE.Matrix4().makeTranslation(WING_MOUNT_X, wingWorldY, WING_MOUNT_Z);

  let leftWingMesh = cachedAssets.wings.left
    ? makeSkinnedSlot(
        cachedAssets.wings.left,
        makeWingMaterial(cachedAssets.wings.left),
        leftWingBindMatrix,
        false,
      )
    : null;
  let rightWingMesh = cachedAssets.wings.right
    ? makeSkinnedSlot(
        cachedAssets.wings.right,
        makeWingMaterial(cachedAssets.wings.right),
        rightWingBindMatrix,
        false,
      )
    : null;

  const elfWingWorldY = 0.94 + 0.14 + 0.2 + ELF_WING_MOUNT_Y_CHEST;
  const elfLeftWingBindMatrix = new THREE.Matrix4().makeTranslation(
    -ELF_WING_MOUNT_X,
    elfWingWorldY,
    ELF_WING_MOUNT_Z,
  );
  const elfRightWingBindMatrix = new THREE.Matrix4().makeTranslation(
    ELF_WING_MOUNT_X,
    elfWingWorldY,
    ELF_WING_MOUNT_Z,
  );

  let elfLeftWingMesh = cachedAssets.elfWings.left
    ? makeSkinnedSlot(
        cachedAssets.elfWings.left,
        makeWingMaterial(cachedAssets.elfWings.left),
        elfLeftWingBindMatrix,
        false,
      )
    : null;
  let elfRightWingMesh = cachedAssets.elfWings.right
    ? makeSkinnedSlot(
        cachedAssets.elfWings.right,
        makeWingMaterial(cachedAssets.elfWings.right),
        elfRightWingBindMatrix,
        false,
      )
    : null;

  let mageLeftWingMesh = cachedAssets.mageWings.left
    ? makeSkinnedSlot(
        cachedAssets.mageWings.left,
        makeWingMaterial(cachedAssets.mageWings.left),
        elfLeftWingBindMatrix,
        false,
      )
    : null;
  let mageRightWingMesh = cachedAssets.mageWings.right
    ? makeSkinnedSlot(
        cachedAssets.mageWings.right,
        makeWingMaterial(cachedAssets.mageWings.right),
        elfRightWingBindMatrix,
        false,
      )
    : null;

  const syncMissingMeshes = (): boolean => {
    if (!cachedAssets) return false;
    let added = false;

    if (!heroMesh && cachedAssets.hero) {
      heroMesh = makeSkinnedSlot(cachedAssets.hero);
      if (heroMesh) added = true;
    }
    for (const tier of ARMOR_SET_ORDER) {
      if (!setMeshes[tier] && cachedAssets.sets[tier]) {
        setMeshes[tier] = makeArmorSkinnedSlot(cachedAssets.sets[tier]);
        if (setMeshes[tier]) added = true;
      }
      if (elfSetMeshes[tier].length === 0 && cachedAssets.elfSets[tier].length > 0) {
        elfSetMeshes[tier].push(...makeArmorSkinnedSlotGroup(cachedAssets.elfSets[tier]));
        added = true;
      }
      if (mageSetMeshes[tier].length === 0 && cachedAssets.mageSets[tier].length > 0) {
        mageSetMeshes[tier].push(...makeArmorSkinnedSlotGroup(cachedAssets.mageSets[tier]));
        added = true;
      }
      if (assSetMeshes[tier].length === 0 && cachedAssets.assSets[tier].length > 0) {
        assSetMeshes[tier].push(...makeArmorSkinnedSlotGroup(cachedAssets.assSets[tier]));
        added = true;
      }
    }
    if (elfHeroMeshes.length === 0 && cachedAssets.elfHeroParts.length > 0) {
      elfHeroMeshes.push(...makeSkinnedSlotGroup(cachedAssets.elfHeroParts));
      added = true;
    }
    if (mageHeroMeshes.length === 0 && cachedAssets.mageHeroParts.length > 0) {
      mageHeroMeshes.push(...makeSkinnedSlotGroup(cachedAssets.mageHeroParts));
      added = true;
    }
    if (assHeroMeshes.length === 0 && cachedAssets.assHeroParts.length > 0) {
      assHeroMeshes.push(...makeSkinnedSlotGroup(cachedAssets.assHeroParts));
      added = true;
    }
    if (!auraMesh && cachedAssets.auraBody) {
      auraMesh = makeAuraBodyMesh();
      if (auraMesh) added = true;
    }
    if (elfAuraMeshes.length === 0 && cachedAssets.effAuraParts.length > 0) {
      elfAuraMeshes.push(...makeSkinnedSlotGroup(cachedAssets.effAuraParts, true));
      added = true;
    }
    if (mageAuraMeshes.length === 0 && cachedAssets.mageAuraParts.length > 0) {
      mageAuraMeshes.push(...makeSkinnedSlotGroup(cachedAssets.mageAuraParts, true));
      added = true;
    }
    if (assAuraMeshes.length === 0 && cachedAssets.assAuraParts.length > 0) {
      assAuraMeshes.push(...makeSkinnedSlotGroup(cachedAssets.assAuraParts, true));
      added = true;
    }
    if (!leftWingMesh && cachedAssets.wings.left) {
      leftWingMesh = makeSkinnedSlot(
        cachedAssets.wings.left,
        makeWingMaterial(cachedAssets.wings.left),
        leftWingBindMatrix,
        false,
      );
      if (leftWingMesh) added = true;
    }
    if (!rightWingMesh && cachedAssets.wings.right) {
      rightWingMesh = makeSkinnedSlot(
        cachedAssets.wings.right,
        makeWingMaterial(cachedAssets.wings.right),
        rightWingBindMatrix,
        false,
      );
      if (rightWingMesh) added = true;
    }
    if (!elfLeftWingMesh && cachedAssets.elfWings.left) {
      elfLeftWingMesh = makeSkinnedSlot(
        cachedAssets.elfWings.left,
        makeWingMaterial(cachedAssets.elfWings.left),
        elfLeftWingBindMatrix,
        false,
      );
      if (elfLeftWingMesh) added = true;
    }
    if (!elfRightWingMesh && cachedAssets.elfWings.right) {
      elfRightWingMesh = makeSkinnedSlot(
        cachedAssets.elfWings.right,
        makeWingMaterial(cachedAssets.elfWings.right),
        elfRightWingBindMatrix,
        false,
      );
      if (elfRightWingMesh) added = true;
    }
    if (!mageLeftWingMesh && cachedAssets.mageWings.left) {
      mageLeftWingMesh = makeSkinnedSlot(
        cachedAssets.mageWings.left,
        makeWingMaterial(cachedAssets.mageWings.left),
        elfLeftWingBindMatrix,
        false,
      );
      if (mageLeftWingMesh) added = true;
    }
    if (!mageRightWingMesh && cachedAssets.mageWings.right) {
      mageRightWingMesh = makeSkinnedSlot(
        cachedAssets.mageWings.right,
        makeWingMaterial(cachedAssets.mageWings.right),
        elfRightWingBindMatrix,
        false,
      );
      if (mageRightWingMesh) added = true;
    }
    return added;
  };

  const identityQuat = new THREE.Quaternion();
  const capeCounterQuat = new THREE.Quaternion();
  const capeAxisX = new THREE.Vector3(1, 0, 0);
  const syncFromRig = (
    activeRig: CharacterRig,
    showWings: boolean,
    characterClass: CharacterClass = 'knight',
  ) => {
    bones[BONE_PELVIS].position.set(
      THREE.MathUtils.clamp(sanitizeFinite(activeRig.pelvis.position.x, 0), -0.18, 0.18),
      THREE.MathUtils.clamp(sanitizeFinite(activeRig.pelvis.position.y, 0.94), 0.42, 2.15),
      THREE.MathUtils.clamp(sanitizeFinite(activeRig.pelvis.position.z, 0), -0.18, 0.18),
    );
    for (let i = 0; i < 23; i++) {
      bones[i].quaternion.copy(rigNodes[i].quaternion);
    }
    const torsoForwardPitch = Math.max(
      0,
      sanitizeFinite(activeRig.waist.rotation.x) + sanitizeFinite(activeRig.chest.rotation.x),
    );
    bones[BONE_CAPE_UPPER].quaternion.slerpQuaternions(identityQuat, activeRig.capeUpper.quaternion, 0.34);
    if (torsoForwardPitch > 0.005) {
      capeCounterQuat.setFromAxisAngle(capeAxisX, -torsoForwardPitch * 0.72);
      bones[BONE_CAPE_UPPER].quaternion.multiply(capeCounterQuat);
    }
    bones[BONE_CAPE_MID].quaternion.slerpQuaternions(identityQuat, activeRig.capeMid.quaternion, 0.3);
    bones[BONE_CAPE_LOWER].quaternion.slerpQuaternions(identityQuat, activeRig.capeLower.quaternion, 0.24);

    // Enforce locked canonical bone lengths, finite normalized quaternions, and (1,1,1) bone scales
    const lwScale = THREE.MathUtils.clamp(sanitizeFinite(activeRig.leftWingRoot.scale.x, 1), 0.18, 1.0);
    const rwScale = THREE.MathUtils.clamp(sanitizeFinite(activeRig.rightWingRoot.scale.x, 1), 0.18, 1.0);
    lockSkeletonRestTransforms(bones, lwScale, rwScale);

    const useElfWings =
      characterClass === 'elf' && Boolean(elfLeftWingMesh || elfRightWingMesh);
    const useMageWings =
      characterClass === 'mage' && Boolean(mageLeftWingMesh || mageRightWingMesh);
    const allowWings = showWings && characterClass !== 'mage' && characterClass !== 'assassin';
    if (leftWingMesh) leftWingMesh.visible = allowWings && !useElfWings && !useMageWings;
    if (rightWingMesh) rightWingMesh.visible = allowWings && !useElfWings && !useMageWings;
    if (elfLeftWingMesh) elfLeftWingMesh.visible = showWings && useElfWings;
    if (elfRightWingMesh) elfRightWingMesh.visible = showWings && useElfWings;
    if (mageLeftWingMesh) mageLeftWingMesh.visible = showWings && useMageWings;
    if (mageRightWingMesh) mageRightWingMesh.visible = showWings && useMageWings;

    skinnedGroup.updateMatrixWorld(true);
  };

  const applyVisibility = (
    armorEquipped: boolean,
    equippedGear: EquippedGearMap,
    transformed: boolean,
    characterClass: CharacterClass = 'knight',
  ) => {
    const isElf = characterClass === 'elf';
    const isMage = characterClass === 'mage';
    const isAssassin = characterClass === 'assassin';
    const useElfAura = isElf && elfAuraMeshes.length > 0;
    const useMageAura = isMage && mageAuraMeshes.length > 0;
    const useAssAura = isAssassin && assAuraMeshes.length > 0;
    const useElfWings = isElf && Boolean(elfLeftWingMesh || elfRightWingMesh);
    const useMageWings = isMage && Boolean(mageLeftWingMesh || mageRightWingMesh);

    if (auraMesh) auraMesh.visible = transformed && !useElfAura && !useMageAura && !isAssassin;
    for (const m of elfAuraMeshes) {
      m.visible = transformed && useElfAura;
    }
    for (const m of mageAuraMeshes) {
      m.visible = transformed && useMageAura;
    }
    for (const m of assAuraMeshes) {
      m.visible = transformed && useAssAura;
    }
    if (leftWingMesh) leftWingMesh.visible = transformed && !useElfWings && !useMageWings && !isMage && !isAssassin;
    if (rightWingMesh) rightWingMesh.visible = transformed && !useElfWings && !useMageWings && !isMage && !isAssassin;
    if (elfLeftWingMesh) elfLeftWingMesh.visible = transformed && useElfWings;
    if (elfRightWingMesh) elfRightWingMesh.visible = transformed && useElfWings;
    if (mageLeftWingMesh) mageLeftWingMesh.visible = transformed && useMageWings;
    if (mageRightWingMesh) mageRightWingMesh.visible = transformed && useMageWings;

    // When Wolf Shadow Form model (assaura-v1.glb) is active, replace human body/armor completely
    const hideAssHumanForTransform = isAssassin && transformed && useAssAura;
    const activeTier =
      (transformed && (!isAssassin || useAssAura)) ? null : getActiveBodyArmorTier(armorEquipped, equippedGear);

    if (isAssassin) {
      for (const m of elfHeroMeshes) m.visible = false;
      for (const m of mageHeroMeshes) m.visible = false;
      for (const tier of ARMOR_SET_ORDER) {
        for (const em of elfSetMeshes[tier]) em.visible = false;
        for (const mm of mageSetMeshes[tier]) mm.visible = false;
      }
      const hasAssTier = !hideAssHumanForTransform && activeTier !== null && assSetMeshes[activeTier].length > 0;
      const showAssBase = !hideAssHumanForTransform && !hasAssTier && assHeroMeshes.length > 0;
      for (const m of assHeroMeshes) {
        m.visible = showAssBase;
      }
      if (heroMesh) heroMesh.visible = !hideAssHumanForTransform && activeTier === null && assHeroMeshes.length === 0 && !transformed;
      for (const tier of ARMOR_SET_ORDER) {
        const amList = assSetMeshes[tier];
        const km = setMeshes[tier];
        const showTier = !hideAssHumanForTransform && activeTier === tier;
        for (const am of amList) {
          am.visible = showTier;
        }
        if (km) km.visible = showTier && amList.length === 0 && !transformed;
      }
    } else if (isMage) {
      for (const m of elfHeroMeshes) m.visible = false;
      for (const m of assHeroMeshes) m.visible = false;
      for (const tier of ARMOR_SET_ORDER) {
        for (const em of elfSetMeshes[tier]) em.visible = false;
        for (const am of assSetMeshes[tier]) am.visible = false;
      }
      const hasMageTier = activeTier !== null && mageSetMeshes[activeTier].length > 0;
      const showMageBase = !transformed && !hasMageTier && mageHeroMeshes.length > 0;
      for (const m of mageHeroMeshes) {
        m.visible = showMageBase;
      }
      if (heroMesh) heroMesh.visible = !transformed && activeTier === null && mageHeroMeshes.length === 0;
      for (const tier of ARMOR_SET_ORDER) {
        const mmList = mageSetMeshes[tier];
        const km = setMeshes[tier];
        const showTier = !transformed && activeTier === tier;
        for (const mm of mmList) {
          mm.visible = showTier;
        }
        if (km) km.visible = showTier && mmList.length === 0;
      }
    } else if (isElf) {
      for (const m of mageHeroMeshes) m.visible = false;
      for (const m of assHeroMeshes) m.visible = false;
      for (const tier of ARMOR_SET_ORDER) {
        for (const mm of mageSetMeshes[tier]) mm.visible = false;
        for (const am of assSetMeshes[tier]) am.visible = false;
      }
      const hasElfTier = activeTier !== null && elfSetMeshes[activeTier].length > 0;
      const showElfBase = !transformed && !hasElfTier && elfHeroMeshes.length > 0;
      for (const m of elfHeroMeshes) {
        m.visible = showElfBase;
      }
      if (heroMesh) heroMesh.visible = !transformed && activeTier === null && elfHeroMeshes.length === 0;
      for (const tier of ARMOR_SET_ORDER) {
        const emList = elfSetMeshes[tier];
        const km = setMeshes[tier];
        const showTier = !transformed && activeTier === tier;
        for (const em of emList) {
          em.visible = showTier;
        }
        if (km) km.visible = showTier && emList.length === 0;
      }
    } else {
      for (const m of elfHeroMeshes) m.visible = false;
      for (const m of mageHeroMeshes) m.visible = false;
      for (const m of assHeroMeshes) m.visible = false;
      for (const tier of ARMOR_SET_ORDER) {
        for (const em of elfSetMeshes[tier]) em.visible = false;
        for (const mm of mageSetMeshes[tier]) mm.visible = false;
        for (const am of assSetMeshes[tier]) am.visible = false;
      }
      if (heroMesh) {
        heroMesh.visible = !transformed && activeTier === null;
      }
      for (const tier of ARMOR_SET_ORDER) {
        const m = setMeshes[tier];
        if (m) m.visible = !transformed && activeTier === tier;
      }
    }
  };

  const pickSocketsFromParts = (parts: readonly CachedSubMesh[]): HandGripSockets | undefined => {
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].handSockets) return parts[i].handSockets;
    }
    return undefined;
  };

  const getActiveGripSockets = (
    armorEquipped: boolean,
    equippedGear: EquippedGearMap,
    transformed: boolean,
    characterClass: CharacterClass = 'knight',
  ): HandGripSockets => {
    if (!cachedAssets) return DEFAULT_HAND_GRIP_SOCKETS;
    const isElf = characterClass === 'elf';
    const isMage = characterClass === 'mage';
    const isAssassin = characterClass === 'assassin';
    if (transformed) {
      if (isAssassin) {
        return (
          pickSocketsFromParts(cachedAssets.assAuraParts) ??
          pickSocketsFromParts(cachedAssets.assHeroParts) ??
          DEFAULT_HAND_GRIP_SOCKETS
        );
      }
      if (isMage) {
        return pickSocketsFromParts(cachedAssets.mageAuraParts) ?? cachedAssets.auraBody?.handSockets ?? DEFAULT_HAND_GRIP_SOCKETS;
      }
      if (isElf) {
        return pickSocketsFromParts(cachedAssets.effAuraParts) ?? cachedAssets.auraBody?.handSockets ?? DEFAULT_HAND_GRIP_SOCKETS;
      }
      return cachedAssets.auraBody?.handSockets ?? DEFAULT_HAND_GRIP_SOCKETS;
    }

    const activeTier = getActiveBodyArmorTier(armorEquipped, equippedGear);
    if (isAssassin) {
      const tierSockets = activeTier ? pickSocketsFromParts(cachedAssets.assSets[activeTier]) : undefined;
      return (
        tierSockets ??
        pickSocketsFromParts(cachedAssets.assHeroParts) ??
        cachedAssets.hero?.handSockets ??
        DEFAULT_HAND_GRIP_SOCKETS
      );
    }
    if (isMage) {
      const tierSockets = activeTier ? pickSocketsFromParts(cachedAssets.mageSets[activeTier]) : undefined;
      return (
        tierSockets ??
        pickSocketsFromParts(cachedAssets.mageHeroParts) ??
        cachedAssets.hero?.handSockets ??
        DEFAULT_HAND_GRIP_SOCKETS
      );
    }
    if (isElf) {
      const tierSockets = activeTier ? pickSocketsFromParts(cachedAssets.elfSets[activeTier]) : undefined;
      return (
        tierSockets ??
        pickSocketsFromParts(cachedAssets.elfHeroParts) ??
        cachedAssets.hero?.handSockets ??
        DEFAULT_HAND_GRIP_SOCKETS
      );
    }
    const tierSockets = activeTier ? cachedAssets.sets[activeTier]?.handSockets : undefined;
    return tierSockets ?? cachedAssets.hero?.handSockets ?? DEFAULT_HAND_GRIP_SOCKETS;
  };

  const getAssTransformWristSockets = (): HandGripSockets => {
    const parts = cachedAssets?.assAuraParts;
    if (parts) {
      for (let i = 0; i < parts.length; i++) {
        if (parts[i].wristSockets) return parts[i].wristSockets!;
      }
    }
    return {
      left: [-0.016, -0.008, 0.052],
      right: [0.016, -0.008, 0.052],
    };
  };

  const updateArmorUpgradeVisuals = (
    armorEquipped: boolean,
    equippedGear: EquippedGearMap,
    armorUpgradeLevel: number,
    transformed: boolean,
    time: number,
    characterClass: CharacterClass = 'knight',
    outAccentColor?: THREE.Color,
    outSecondaryColor?: THREE.Color,
  ) => {
    const activeTier = getActiveBodyArmorTier(armorEquipped, equippedGear) ?? 'lv1';
    const accent = cachedAssets?.armorAccentColors[characterClass]?.[activeTier];
    if (accent) {
      armorUpgradeUniforms.uUpgColor.value.copy(accent);
      outAccentColor?.copy(accent);
    } else if (outAccentColor) {
      outAccentColor.setHex(ARMOR_CLASS_TIER_FALLBACK_HEX[characterClass][activeTier]);
      armorUpgradeUniforms.uUpgColor.value.copy(outAccentColor);
    }
    const secondary = cachedAssets?.armorSecondaryColors[characterClass]?.[activeTier];
    if (secondary) {
      outSecondaryColor?.copy(secondary);
    } else if (outSecondaryColor) {
      outSecondaryColor.setHex(ARMOR_CLASS_TIER_SECONDARY_HEX[characterClass][activeTier]);
    }

    // Never alter transformed mode body/armor visuals or shaders
    if (transformed || !armorEquipped) {
      armorUpgradeUniforms.uUpgLevel.value = 0;
      armorUpgradeUniforms.uUpgTime.value = time;
      return;
    }

    const lv = Math.max(0, Math.min(15, Math.floor(armorUpgradeLevel || 0)));
    armorUpgradeUniforms.uUpgLevel.value = lv;
    armorUpgradeUniforms.uUpgTime.value = time;

    for (let i = 0; i < trackedArmorMats.length; i++) {
      const entry = trackedArmorMats[i];
      if (lv >= 1 && lv <= 5) {
        // +1 to +5: dull matte surface, no shine
        entry.mat.metalness = 0.05;
        entry.mat.roughness = 0.88;
        entry.mat.envMapIntensity = 0.42;
      } else if (lv === 6) {
        // +6: crisp glossy polish following the armor surface
        entry.mat.metalness = Math.max(entry.baseMetalness, 0.72);
        entry.mat.roughness = 0.22;
        entry.mat.envMapIntensity = 1.66;
      } else if (lv >= 7) {
        // +7..+15: lustrous mirror-gloss sheen + crystalline sparkle glints
        entry.mat.metalness = Math.max(entry.baseMetalness, lv >= 15 ? 0.82 : 0.78);
        entry.mat.roughness = lv >= 15 ? 0.14 : 0.17;
        entry.mat.envMapIntensity = lv >= 15 ? 1.92 : lv >= 13 ? 1.82 : 1.74;
      } else {
        entry.mat.metalness = entry.baseMetalness;
        entry.mat.roughness = entry.baseRoughness;
        entry.mat.envMapIntensity = entry.baseEnvMapIntensity;
      }
    }
  };

  const dispose = () => {
    skeleton.dispose();
    for (const m of perInstanceMaterials) m.dispose();
    if (skinnedGroup.parent) skinnedGroup.parent.remove(skinnedGroup);
  };

  return {
    skinnedGroup,
    syncFromRig,
    syncMissingMeshes,
    applyVisibility,
    updateArmorUpgradeVisuals,
    getActiveGripSockets,
    getAssTransformWristSockets,
    dispose,
  };
}

export interface AuraKnightBossPoseInput {
  dt: number;
  animTime: number;
  gaitPhase: number;
  walkAmp: number;
  state: 'patrol' | 'chase' | 'windup' | 'attack' | 'hitstun' | 'dead';
  stateTimer: number;
  windupDur: number;
  attackDur: number;
  activeSkill: string;
  swingSide: 1 | -1;
  hitRecoil: number;
}

export interface AuraKnightBossGlbHandle {
  root: THREE.Group;
  meshes: THREE.Mesh[];
  materials: THREE.MeshStandardMaterial[];
  swordRoots: THREE.Group[];
  hoverOffsetY: number;
  updatePose: (input: AuraKnightBossPoseInput) => void;
  dispose: () => void;
}

/**
 * Instantiates the Wingless Aura Knight God Boss (`aura-v1.glb` WITHOUT wings)
 * wielding dual `swordaura.glb` blades across BOTH hands on the full 26-bone skeleton.
 */
export function createAuraKnightBossGlbInstance(
  targetHeight: number,
  trackDisposable?: <T extends { dispose: () => void }>(item: T) => T,
): AuraKnightBossGlbHandle | null {
  if (!cachedAssets?.auraBody) return null;

  const track = <T extends { dispose: () => void }>(item: T): T =>
    trackDisposable ? trackDisposable(item) : item;

  const root = new THREE.Group();
  root.name = 'SummitAuraKnightBossGlb';
  // Canonical auraBody standing height is ~1.98m; compute uniformScale now, but apply to root ONLY AFTER binding skeleton at unit scale!
  const uniformScale = targetHeight / 1.98;

  const rigRoot = new THREE.Group();
  rigRoot.name = 'SummitAuraKnightBossRigRoot';
  root.add(rigRoot);

  const bones: THREE.Bone[] = Array.from({ length: 26 }, () => new THREE.Bone());
  bones[BONE_PELVIS].position.set(0, 0.94, 0);
  bones[BONE_WAIST].position.set(0, 0.14, 0);
  bones[BONE_CHEST].position.set(0, 0.2, 0);
  bones[BONE_NECK].position.set(0, 0.305, 0.005);
  bones[BONE_HEAD].position.set(0, 0.092, 0.01);
  bones[BONE_L_SHOULDER].position.set(-0.24, 0.18, -0.01);
  bones[BONE_L_ELBOW].position.set(0, -0.265, 0);
  bones[BONE_L_WRIST].position.set(0, -0.35, 0.025);
  bones[BONE_R_SHOULDER].position.set(0.24, 0.18, -0.01);
  bones[BONE_R_ELBOW].position.set(0, -0.265, 0);
  bones[BONE_R_WRIST].position.set(0, -0.35, 0.025);
  bones[BONE_L_HIP].position.set(-0.104, -0.02, 0);
  bones[BONE_L_KNEE].position.set(0, -0.46, 0);
  bones[BONE_L_ANKLE].position.set(0, -0.4, 0);
  bones[BONE_R_HIP].position.set(0.104, -0.02, 0);
  bones[BONE_R_KNEE].position.set(0, -0.46, 0);
  bones[BONE_R_ANKLE].position.set(0, -0.4, 0);
  bones[BONE_L_WING_ROOT].position.set(-WING_MOUNT_X, WING_MOUNT_Y_CHEST, WING_MOUNT_Z);
  bones[BONE_L_WING_MID].position.set(-WING_MID_DX, WING_MID_DY, WING_MID_DZ);
  bones[BONE_L_WING_TIP].position.set(-WING_TIP_DX, WING_TIP_DY, 0);
  bones[BONE_R_WING_ROOT].position.set(WING_MOUNT_X, WING_MOUNT_Y_CHEST, WING_MOUNT_Z);
  bones[BONE_R_WING_MID].position.set(WING_MID_DX, WING_MID_DY, WING_MID_DZ);
  bones[BONE_R_WING_TIP].position.set(WING_TIP_DX, WING_TIP_DY, 0);
  bones[BONE_CAPE_UPPER].position.set(0, 0.272, -0.184);
  bones[BONE_CAPE_MID].position.set(0, -0.34, -0.01);
  bones[BONE_CAPE_LOWER].position.set(0, -0.36, 0);

  rigRoot.add(bones[BONE_PELVIS]);
  bones[BONE_PELVIS].add(bones[BONE_WAIST]);
  bones[BONE_WAIST].add(bones[BONE_CHEST]);
  bones[BONE_CHEST].add(bones[BONE_NECK]);
  bones[BONE_NECK].add(bones[BONE_HEAD]);
  bones[BONE_CHEST].add(bones[BONE_L_SHOULDER]);
  bones[BONE_L_SHOULDER].add(bones[BONE_L_ELBOW]);
  bones[BONE_L_ELBOW].add(bones[BONE_L_WRIST]);
  bones[BONE_CHEST].add(bones[BONE_R_SHOULDER]);
  bones[BONE_R_SHOULDER].add(bones[BONE_R_ELBOW]);
  bones[BONE_R_ELBOW].add(bones[BONE_R_WRIST]);
  bones[BONE_PELVIS].add(bones[BONE_L_HIP]);
  bones[BONE_L_HIP].add(bones[BONE_L_KNEE]);
  bones[BONE_L_KNEE].add(bones[BONE_L_ANKLE]);
  bones[BONE_PELVIS].add(bones[BONE_R_HIP]);
  bones[BONE_R_HIP].add(bones[BONE_R_KNEE]);
  bones[BONE_R_KNEE].add(bones[BONE_R_ANKLE]);
  bones[BONE_CHEST].add(bones[BONE_L_WING_ROOT]);
  bones[BONE_L_WING_ROOT].add(bones[BONE_L_WING_MID]);
  bones[BONE_L_WING_MID].add(bones[BONE_L_WING_TIP]);
  bones[BONE_CHEST].add(bones[BONE_R_WING_ROOT]);
  bones[BONE_R_WING_ROOT].add(bones[BONE_R_WING_MID]);
  bones[BONE_R_WING_MID].add(bones[BONE_R_WING_TIP]);
  bones[BONE_CHEST].add(bones[BONE_CAPE_UPPER]);
  bones[BONE_CAPE_UPPER].add(bones[BONE_CAPE_MID]);
  bones[BONE_CAPE_MID].add(bones[BONE_CAPE_LOWER]);

  // Compute rest-pose boneInverses strictly at unit scale (1,1,1) to prevent skinning collapse & stretching
  rigRoot.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  const materials: THREE.MeshStandardMaterial[] = [];
  const meshes: THREE.Mesh[] = [];
  const swordRoots: THREE.Group[] = [];

  const auraShaderTime = { value: 0 };
  const armorMat = track(cachedAssets.auraBody.material.clone());
  armorMat.color.setHex(0xbbe6ff);
  armorMat.roughness = 0.22;
  armorMat.metalness = 0.44;
  armorMat.emissive.setHex(0x0b4a7a);
  armorMat.emissiveIntensity = 0.34;
  armorMat.customProgramCacheKey = () => 'summit_aura_knight_boss_armor_v1';
  armorMat.onBeforeCompile = (shader) => {
    shader.uniforms.uBossAuraTime = auraShaderTime;
    shader.fragmentShader =
      `uniform float uBossAuraTime;\n` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec3 _bn = normalize(vNormal);
          vec3 _bv = normalize(vViewPosition);
          float _bRim = pow(clamp(1.0 - max(dot(_bn, _bv), 0.0), 0.0, 1.0), 2.1);
          float _bPulse = 0.78 + 0.22 * sin(uBossAuraTime * 4.2 + vViewPosition.y * 2.5);
          vec3 _demonIceRim = mix(vec3(0.08, 0.45, 0.96), vec3(0.55, 0.92, 1.00), _bRim);
          vec3 _spiritTint = mix(_demonIceRim, vec3(0.45, 0.32, 0.95), 0.32);
          totalEmissiveRadiance += _spiritTint * (_bRim * 0.95 * _bPulse + 0.08);
        }`,
      );
  };
  materials.push(armorMat);

  const bodyMesh = new THREE.SkinnedMesh(cachedAssets.auraBody.geometry, armorMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = false;
  bodyMesh.frustumCulled = false;
  bodyMesh.bindMode = THREE.AttachedBindMode;
  bodyMesh.bind(skeleton, new THREE.Matrix4());
  rigRoot.add(bodyMesh);
  meshes.push(bodyMesh);

  // Apply uniform boss scale AFTER skeleton binding so SkinnedMesh & dual swords scale together seamlessly
  root.scale.setScalar(uniformScale);
  root.updateMatrixWorld(true);

  // Mount dual `swordaura.glb` blades onto BOTH left and right wrists (zero wings!)
  const sockets = cachedAssets.auraBody.handSockets ?? DEFAULT_HAND_GRIP_SOCKETS;
  const attachBossHandSword = (wristBone: THREE.Bone, socketPos: readonly [number, number, number], isLeft: boolean) => {
    const mount = new THREE.Group();
    mount.position.set(socketPos[0], socketPos[1], socketPos[2]);
    mount.rotation.set(Math.PI * 0.695, 0, isLeft ? 0.05 : -0.05);
    mount.scale.setScalar(0.95);
    wristBone.add(mount);
    const swordGlb = createSwordAuraGlbInstance();
    if (swordGlb) {
      swordGlb.root.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.frustumCulled = false;
          meshes.push(m);
          const sm = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
          if (sm) {
            sm.color.setHex(0xd4f4ff);
            sm.emissive.setHex(0x1d8cf8);
            sm.emissiveIntensity = 0.85;
            materials.push(sm);
          }
        }
      });
      mount.add(swordGlb.root);
      swordRoots.push(swordGlb.root);
    }
    return swordGlb;
  };
  const rightSwordInst = attachBossHandSword(bones[BONE_R_WRIST], sockets.right, false);
  const leftSwordInst = attachBossHandSword(bones[BONE_L_WRIST], sockets.left, true);

  // Helper smoothing angles (euler targets per bone)
  const boneCur = Array.from({ length: 26 }, () => new THREE.Vector3(0, 0, 0));
  const boneTarget = Array.from({ length: 26 }, () => new THREE.Vector3(0, 0, 0));
  let curPelvisY = 0.94;
  let curPelvisZ = 0;

  const setT = (idx: number, rx: number, ry: number, rz: number) => {
    boneTarget[idx].set(rx, ry, rz);
  };

  const handle: AuraKnightBossGlbHandle = {
    root,
    meshes,
    materials,
    swordRoots,
    hoverOffsetY: 0,
    updatePose: (input: AuraKnightBossPoseInput) => {
      const { dt, animTime, gaitPhase, walkAmp, state, stateTimer, windupDur, attackDur, activeSkill, swingSide, hitRecoil } = input;
      auraShaderTime.value = animTime;
      for (let i = 0; i < 26; i++) boneTarget[i].set(0, 0, 0);

      let targetPelvisY = 0.94;
      let targetPelvisZ = 0;

      const idleAmt = Math.max(0, 1 - walkAmp);
      const breath = Math.sin(animTime * 2.1);
      const sway = Math.sin(animTime * 1.05);

      if (state === 'dead') {
        targetPelvisY = 0.50;
        setT(BONE_PELVIS, 0.45, 0, 0);
        setT(BONE_WAIST, 0.25, 0, 0);
        setT(BONE_CHEST, 0.28, 0, 0);
        setT(BONE_HEAD, 0.35, 0, 0);
        setT(BONE_L_HIP, -0.75, 0, -0.14);
        setT(BONE_L_KNEE, 1.45, 0, 0);
        setT(BONE_R_HIP, -0.68, 0, 0.14);
        setT(BONE_R_KNEE, 1.38, 0, 0);
        setT(BONE_L_SHOULDER, 0.32, 0, -0.42);
        setT(BONE_R_SHOULDER, 0.32, 0, 0.42);
        handle.hoverOffsetY = THREE.MathUtils.damp(handle.hoverOffsetY, 0, 12, dt);
      } else if (state === 'windup' || state === 'attack') {
        const isWindup = state === 'windup';
        const dur = Math.max(0.08, isWindup ? windupDur : attackDur);
        const p = THREE.MathUtils.clamp(stateTimer / dur, 0, 1);

        if (activeSkill === 'summit_jump_plunge') {
          // Beat 1: Deep crouch -> leap high -> plunge both swordaura blades straight into ground!
          if (isWindup) {
            const leapT = smoothstep(0.18, 0.88, p);
            const crouchT = Math.sin(Math.min(1, p / 0.28) * Math.PI) * (p < 0.28 ? 1 : 0);
            handle.hoverOffsetY = leapT * 5.6;
            targetPelvisY = 0.94 - crouchT * 0.18 + leapT * 0.04;
            setT(BONE_PELVIS, 0.18 * leapT + 0.16 * crouchT, 0, 0);
            setT(BONE_WAIST, -0.14 * leapT + 0.18 * crouchT, 0, 0);
            setT(BONE_CHEST, -0.22 * leapT + 0.15 * crouchT, 0, 0);
            setT(BONE_NECK, 0.18 * leapT, 0, 0);
            // Legs crouch -> tuck athletically in mid-air
            setT(BONE_L_HIP, -0.58 * leapT - 0.55 * crouchT, 0, -0.12);
            setT(BONE_L_KNEE, 0.95 * leapT + 1.05 * crouchT, 0, 0);
            setT(BONE_R_HIP, -0.44 * leapT - 0.48 * crouchT, 0, 0.12);
            setT(BONE_R_KNEE, 0.82 * leapT + 0.98 * crouchT, 0, 0);
            // Raise arms up & angle wrists so BOTH blades aim downward ready to impale!
            setT(BONE_L_SHOULDER, -1.95 * leapT, -0.18 * leapT, -0.32 * leapT);
            setT(BONE_L_ELBOW, -0.68 * leapT, 0, 0);
            setT(BONE_L_WRIST, 0.55 * leapT, 0, 0);
            setT(BONE_R_SHOULDER, -1.95 * leapT, 0.18 * leapT, 0.32 * leapT);
            setT(BONE_R_ELBOW, -0.68 * leapT, 0, 0);
            setT(BONE_R_WRIST, 0.55 * leapT, 0, 0);
          } else {
            // Plunge slam down onto the earth!
            const dropFrac = Math.min(1, p / 0.24);
            const dropEase = dropFrac * dropFrac;
            const settle = smoothstep(0.24, 0.95, p);
            handle.hoverOffsetY = (1 - dropEase) * 5.6;
            targetPelvisY = 0.94 - (dropEase * 0.28) * (1 - settle * 0.65);
            targetPelvisZ = 0.14 * (1 - settle * 0.5);
            const slamHold = Math.sin(Math.min(1, p / 0.55) * Math.PI * 0.5) * (1 - settle * 0.45);
            setT(BONE_WAIST, 0.36 * slamHold, 0, 0);
            setT(BONE_CHEST, 0.32 * slamHold, 0, 0);
            setT(BONE_NECK, -0.28 * slamHold, 0, 0);
            setT(BONE_L_HIP, -0.78 * slamHold, 0, -0.18);
            setT(BONE_L_KNEE, 1.25 * slamHold, 0, 0);
            setT(BONE_R_HIP, 0.38 * slamHold, 0, 0.14);
            setT(BONE_R_KNEE, 0.55 * slamHold, 0, 0);
            // Both swords thrust straight down at the floor!
            setT(BONE_L_SHOULDER, -0.58 * slamHold, 0.25 * slamHold, -0.18);
            setT(BONE_L_ELBOW, -0.35 * slamHold, 0, 0);
            setT(BONE_L_WRIST, 0.78 * slamHold, 0, 0);
            setT(BONE_R_SHOULDER, -0.58 * slamHold, -0.25 * slamHold, 0.18);
            setT(BONE_R_ELBOW, -0.35 * slamHold, 0, 0);
            setT(BONE_R_WRIST, 0.78 * slamHold, 0, 0);
          }
        } else if (activeSkill === 'summit_ice_wave_slash') {
          // Beat 2: Coil BOTH swords back -> unleash twin sweeping crescent frost-aura slashes!
          handle.hoverOffsetY = THREE.MathUtils.damp(handle.hoverOffsetY, 0, 12, dt);
          if (isWindup) {
            const w = smoothstep(0, 1, p);
            targetPelvisY = 0.94 - 0.10 * w;
            setT(BONE_WAIST, -0.10 * w, -0.46 * w, 0);
            setT(BONE_CHEST, -0.12 * w, -0.56 * w, 0);
            setT(BONE_HEAD, 0, 0.48 * w, 0);
            setT(BONE_L_HIP, -0.24 * w, 0, -0.12);
            setT(BONE_L_KNEE, 0.38 * w, 0, 0);
            setT(BONE_R_HIP, 0.22 * w, 0, 0.12);
            setT(BONE_R_KNEE, 0.34 * w, 0, 0);
            // Draw both swords back cleanly for massive sweeping arc
            setT(BONE_L_SHOULDER, -0.95 * w, 0.62 * w, -0.78 * w);
            setT(BONE_L_ELBOW, -0.78 * w, 0, 0);
            setT(BONE_L_WRIST, 0.32 * w, 0, 0);
            setT(BONE_R_SHOULDER, -0.95 * w, -0.62 * w, 0.78 * w);
            setT(BONE_R_ELBOW, -0.72 * w, 0, 0);
            setT(BONE_R_WRIST, 0.35 * w, 0, 0);
          } else {
            const s = p < 0.34 ? smoothstep(0, 0.34, p) : Math.max(0, 1 - (p - 0.34) / 0.66);
            targetPelvisY = 0.94 - 0.12 * s;
            targetPelvisZ = 0.16 * s;
            setT(BONE_WAIST, 0.22 * s, 0.52 * s, 0);
            setT(BONE_CHEST, 0.18 * s, 0.62 * s, 0);
            setT(BONE_HEAD, -0.14 * s, -0.45 * s, 0);
            setT(BONE_L_HIP, 0.28 * s, 0, -0.14);
            setT(BONE_L_KNEE, 0.42 * s, 0, 0);
            setT(BONE_R_HIP, -0.48 * s, 0, 0.14);
            setT(BONE_R_KNEE, 0.68 * s, 0, 0);
            // Twin horizontal-cross wave cleave!
            setT(BONE_L_SHOULDER, -1.25 * s, -0.95 * s, -0.35 * s);
            setT(BONE_L_ELBOW, -0.22, 0, 0);
            setT(BONE_L_WRIST, 0.48 * s, 0.32 * s, 0);
            setT(BONE_R_SHOULDER, -1.28 * s, 0.95 * s, 0.35 * s);
            setT(BONE_R_ELBOW, -0.22, 0, 0);
            setT(BONE_R_WRIST, 0.48 * s, -0.32 * s, 0);
          }
        } else if (activeSkill === 'summit_divine_sword_rain') {
          // Beat 3: Raise BOTH swordaura blades skyward -> drive down to summon divine swords from the sky!
          if (isWindup) {
            const w = smoothstep(0, 0.85, p);
            handle.hoverOffsetY = w * 0.85;
            targetPelvisY = 0.94 + 0.02 * w;
            setT(BONE_WAIST, -0.14 * w, 0, 0);
            setT(BONE_CHEST, -0.20 * w, 0, 0);
            setT(BONE_NECK, -0.22 * w, 0, 0);
            setT(BONE_L_HIP, -0.10 * w, 0, -0.12);
            setT(BONE_L_KNEE, 0.16 * w, 0, 0);
            setT(BONE_R_HIP, 0.08 * w, 0, 0.12);
            setT(BONE_R_KNEE, 0.14 * w, 0, 0);
            // Raise BOTH blades cleanly overhead toward heaven!
            setT(BONE_L_SHOULDER, -2.42 * w, -0.15 * w, -0.26 * w);
            setT(BONE_L_ELBOW, -0.24 * w, 0, 0);
            setT(BONE_L_WRIST, -0.18 * w, 0, 0);
            setT(BONE_R_SHOULDER, -2.42 * w, 0.15 * w, 0.26 * w);
            setT(BONE_R_ELBOW, -0.24 * w, 0, 0);
            setT(BONE_R_WRIST, -0.18 * w, 0, 0);
          } else {
            const snap = p < 0.28 ? smoothstep(0, 0.28, p) : Math.max(0, 1 - (p - 0.28) / 0.72);
            handle.hoverOffsetY = (1 - smoothstep(0, 0.22, p)) * 0.85;
            targetPelvisY = 0.94 - 0.14 * snap;
            setT(BONE_WAIST, 0.26 * snap, 0, 0);
            setT(BONE_CHEST, 0.24 * snap, 0, 0);
            setT(BONE_L_HIP, -0.38 * snap, 0, -0.14);
            setT(BONE_L_KNEE, 0.65 * snap, 0, 0);
            setT(BONE_R_HIP, 0.28 * snap, 0, 0.14);
            setT(BONE_R_KNEE, 0.42 * snap, 0, 0);
            // Command downward thrust of both blades!
            setT(BONE_L_SHOULDER, -0.45 * snap, 0.12 * snap, -0.32);
            setT(BONE_L_ELBOW, -0.34, 0, 0);
            setT(BONE_L_WRIST, 0.56 * snap, 0, 0);
            setT(BONE_R_SHOULDER, -0.45 * snap, -0.12 * snap, 0.32);
            setT(BONE_R_ELBOW, -0.34, 0, 0);
            setT(BONE_R_WRIST, 0.56 * snap, 0, 0);
          }
        } else {
          // Standard melee dual-sword cleave
          handle.hoverOffsetY = THREE.MathUtils.damp(handle.hoverOffsetY, 0, 12, dt);
          if (isWindup) {
            const w = smoothstep(0, 1, p);
            targetPelvisY = 0.94 - 0.08 * w;
            setT(BONE_WAIST, -0.08 * w, -0.38 * swingSide * w, 0);
            setT(BONE_CHEST, -0.10 * w, -0.42 * swingSide * w, 0);
            setT(BONE_L_SHOULDER, (swingSide < 0 ? -1.45 : -0.42) * w, 0, -0.24);
            setT(BONE_L_ELBOW, -0.65 * w, 0, 0);
            setT(BONE_R_SHOULDER, (swingSide > 0 ? -1.45 : -0.42) * w, 0, 0.24);
            setT(BONE_R_ELBOW, -0.65 * w, 0, 0);
          } else {
            const s = p < 0.35 ? smoothstep(0, 0.35, p) : Math.max(0, 1 - (p - 0.35) / 0.65);
            targetPelvisY = 0.94 - 0.10 * s;
            targetPelvisZ = 0.14 * s;
            setT(BONE_WAIST, 0.20 * s, 0.44 * swingSide * s, 0);
            setT(BONE_CHEST, 0.20 * s, 0.48 * swingSide * s, 0);
            setT(BONE_L_HIP, -0.32 * s, 0, -0.12);
            setT(BONE_L_KNEE, 0.48 * s, 0, 0);
            setT(BONE_R_HIP, 0.26 * s, 0, 0.12);
            setT(BONE_R_KNEE, 0.36 * s, 0, 0);
            setT(BONE_L_SHOULDER, (swingSide < 0 ? -0.35 : -0.58) * s, swingSide < 0 ? -0.55 * s : 0.18 * s, -0.18);
            setT(BONE_L_ELBOW, -0.30, 0, 0);
            setT(BONE_L_WRIST, 0.42 * s, 0, 0);
            setT(BONE_R_SHOULDER, (swingSide > 0 ? -0.35 : -0.58) * s, swingSide > 0 ? 0.55 * s : -0.18 * s, 0.18);
            setT(BONE_R_ELBOW, -0.30, 0, 0);
            setT(BONE_R_WRIST, 0.42 * s, 0, 0);
          }
        }
      } else {
        // Patrol / Chase / Idle: fluid natural skeletal gait + menacing dual-sword poise
        handle.hoverOffsetY = THREE.MathUtils.damp(handle.hoverOffsetY, 0, 12, dt);
        const legSwing = Math.sin(gaitPhase) * walkAmp;
        const leftLift = Math.max(0, Math.cos(gaitPhase)) * walkAmp;
        const rightLift = Math.max(0, -Math.cos(gaitPhase)) * walkAmp;
        const bob = (0.5 - 0.5 * Math.cos(gaitPhase * 2)) * 0.042 * walkAmp + breath * 0.012 * idleAmt;
        targetPelvisY = 0.94 + bob;
        setT(BONE_PELVIS, 0.03 * walkAmp - 0.06 * hitRecoil, sway * 0.03 * idleAmt, Math.sin(gaitPhase) * 0.035 * walkAmp);
        setT(BONE_WAIST, 0.08 * walkAmp + breath * 0.025 * idleAmt - 0.08 * hitRecoil, -Math.sin(gaitPhase) * 0.09 * walkAmp, 0);
        setT(BONE_CHEST, 0.06 * walkAmp + breath * 0.03 * idleAmt - 0.08 * hitRecoil, -Math.sin(gaitPhase) * 0.11 * walkAmp, 0);
        setT(BONE_NECK, -0.04 * walkAmp, sway * 0.08 * idleAmt, 0);
        setT(BONE_HEAD, -0.02, sway * 0.09 * idleAmt, 0);

        // Articulated hips, knees, and ankles
        setT(BONE_L_HIP, -legSwing * 0.62 - 0.06 * idleAmt, 0, -0.08);
        setT(BONE_L_KNEE, 0.14 + leftLift * 0.72 + Math.max(0, legSwing) * 0.24, 0, 0);
        setT(BONE_L_ANKLE, -0.06 - leftLift * 0.26, 0, 0);
        setT(BONE_R_HIP, legSwing * 0.62 - 0.06 * idleAmt, 0, 0.08);
        setT(BONE_R_KNEE, 0.14 + rightLift * 0.72 + Math.max(0, -legSwing) * 0.24, 0, 0);
        setT(BONE_R_ANKLE, -0.06 - rightLift * 0.26, 0, 0);

        // Dual sword-ready arms swinging naturally against legs
        setT(BONE_L_SHOULDER, -0.26 + legSwing * 0.42 + breath * 0.04 * idleAmt, 0.06, -0.18 - 0.03 * breath * idleAmt);
        setT(BONE_L_ELBOW, -0.46 - rightLift * 0.18, 0, 0);
        setT(BONE_L_WRIST, 0.12, 0.08, 0);
        setT(BONE_R_SHOULDER, -0.26 - legSwing * 0.42 + breath * 0.04 * idleAmt, -0.06, 0.18 + 0.03 * breath * idleAmt);
        setT(BONE_R_ELBOW, -0.46 - leftLift * 0.18, 0, 0);
        setT(BONE_R_WRIST, 0.12, -0.08, 0);

        // Flowing cape counter-motion
        setT(BONE_CAPE_UPPER, 0.16 * walkAmp + 0.04 * Math.sin(animTime * 2.5), 0, 0);
        setT(BONE_CAPE_MID, 0.12 * walkAmp + 0.06 * Math.sin(animTime * 2.9 - 0.8), 0, 0);
        setT(BONE_CAPE_LOWER, 0.08 * walkAmp + 0.08 * Math.cos(animTime * 3.1 - 1.4), 0, 0);
      }

      const dampRate = state === 'attack' ? 20 : state === 'windup' ? 14 : 12;
      curPelvisY = THREE.MathUtils.damp(curPelvisY, targetPelvisY, dampRate, dt);
      curPelvisZ = THREE.MathUtils.damp(curPelvisZ, targetPelvisZ, dampRate, dt);
      bones[BONE_PELVIS].position.set(0, curPelvisY, curPelvisZ);

      for (let i = 0; i < 26; i++) {
        boneCur[i].x = THREE.MathUtils.damp(boneCur[i].x, boneTarget[i].x, dampRate, dt);
        boneCur[i].y = THREE.MathUtils.damp(boneCur[i].y, boneTarget[i].y, dampRate, dt);
        boneCur[i].z = THREE.MathUtils.damp(boneCur[i].z, boneTarget[i].z, dampRate, dt);
        bones[i].rotation.set(boneCur[i].x, boneCur[i].y, boneCur[i].z);
      }
      lockSkeletonRestTransforms(bones, 1, 1);
      root.updateMatrixWorld(true);
    },
    dispose: () => {
      rightSwordInst?.dispose();
      leftSwordInst?.dispose();
      skeleton.dispose();
      root.removeFromParent();
    },
  };

  handle.updatePose({
    dt: 0.016,
    animTime: 0,
    gaitPhase: 0,
    walkAmp: 0,
    state: 'patrol',
    stateTimer: 0,
    windupDur: 1,
    attackDur: 1,
    activeSkill: 'none',
    swingSide: 1,
    hitRecoil: 0,
  });

  return handle;
}

