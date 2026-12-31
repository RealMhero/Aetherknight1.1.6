import { type MapBiome, PLAYABLE_RADIUS, TERRAIN_SIZE } from './mapData.ts';

export { PLAYABLE_RADIUS, TERRAIN_SIZE };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lerp(x: number, y: number, t: number): number {
  return (1 - t) * x + t * y;
}

function smoothstep(x: number, min: number, max: number): number {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
}

export interface IceValleyBridgeSpec {
  id: 'west_low' | 'west_high' | 'east_main' | 'east_side';
  kind: 'wood' | 'stone';
  cx: number;
  cz: number;
  length: number;
  width: number;
  rotY: number;
  deckY: number;
  chasmFloorY: number;
  poolY: number;
  archRise: number;
  startY: number;
  endY: number;
}

export const ICE_VALLEY_BRIDGES: ReadonlyArray<IceValleyBridgeSpec> = [
  {
    id: 'west_low',
    kind: 'wood',
    cx: -98,
    cz: 46,
    length: 44,
    width: 9.2,
    rotY: Math.PI * 0.5,
    deckY: 9.0,
    chasmFloorY: -24.0,
    poolY: -18.5,
    archRise: 2.1,
    startY: 7.0,
    endY: 11.0,
  },
  {
    id: 'west_high',
    kind: 'wood',
    cx: -64,
    cz: 0,
    length: 32,
    width: 9.2,
    rotY: 0,
    deckY: 11.1,
    chasmFloorY: -24.0,
    poolY: -18.5,
    archRise: 1.6,
    startY: 11.0,
    endY: 11.2,
  },
  {
    id: 'east_main',
    kind: 'stone',
    cx: 114,
    cz: 30,
    length: 46,
    width: 10.6,
    rotY: Math.PI * 0.5,
    deckY: 10.0,
    chasmFloorY: -24.0,
    poolY: -18.5,
    archRise: 2.6,
    startY: 8.0,
    endY: 12.0,
  },
  {
    id: 'east_side',
    kind: 'stone',
    cx: 66,
    cz: 0,
    length: 36,
    width: 9.4,
    rotY: 0,
    deckY: 11.6,
    chasmFloorY: -24.0,
    poolY: -18.5,
    archRise: 1.75,
    startY: 11.2,
    endY: 12.0,
  },
];

export const ICE_VALLEY_ABYSS_WATER_Y = -18.5;
export const ICE_VALLEY_CHASM_FLOOR_Y = -24.0;

interface IcePlateauZone {
  x: number;
  z: number;
  rx: number;
  rz: number;
  y: number;
}

export const ICE_VALLEY_PLATEAUS: ReadonlyArray<IcePlateauZone> = [
  { x: 0, z: 158, rx: 38, rz: 34, y: 2.0 },
  { x: 0, z: 0, rx: 39.2, rz: 39.2, y: 12.0 },
  { x: -168, z: -18, rx: 24, rz: 22, y: 17.5 },
  { x: -98, z: 86, rx: 26, rz: 22, y: 7.0 },
  { x: -102, z: 4, rx: 26, rz: 24, y: 11.0 },
  { x: 114, z: 72, rx: 24, rz: 22, y: 8.0 },
  { x: 114, z: -18, rx: 34, rz: 30, y: 12.0 },
  { x: 160, z: -56, rx: 22, rz: 20, y: 13.5 },
  { x: 0, z: -158, rx: 35, rz: 31, y: 40.0 },
];

export const ICE_VALLEY_TRAIL_POLYLINES_3D: ReadonlyArray<ReadonlyArray<[number, number, number]>> = [
  [
    [0, 182, 2.0],
    [0, 158, 2.0],
    [0, 134, 3.2],
    [10, 112, 4.8],
    [-12, 88, 6.8],
    [0, 64, 9.5],
    [0, 52, 11.2],
  ],
  [
    [-18, 154, 2.0],
    [-46, 138, 3.2],
    [-40, 116, 4.6],
    [-70, 106, 5.8],
    [-98, 86, 7.0],
  ],
  [
    [-98, 86, 7.0],
    [-98, 66, 7.0],
  ],
  [
    [-98, 26, 11.0],
    [-102, 4, 11.0],
  ],
  [
    [-118, 2, 11.0],
    [-136, -8, 13.0],
    [-152, -16, 15.8],
    [-168, -18, 17.5],
  ],
  [
    [-102, 4, 11.0],
    [-78, 0, 11.0],
  ],
  [
    [18, 154, 2.0],
    [52, 136, 3.4],
    [48, 114, 4.8],
    [82, 98, 6.4],
    [114, 72, 8.0],
  ],
  [
    [114, 72, 8.0],
    [114, 52, 8.0],
  ],
  [
    [114, 8, 12.0],
    [114, -18, 12.0],
  ],
  [
    [83, 0, 12.0],
    [102, -12, 12.0],
  ],
  [
    [130, -32, 12.0],
    [146, -44, 12.8],
    [160, -56, 13.5],
  ],
  [
    [0, -52, 11.2],
    [0, -64, 13.5],
    [-34, -76, 17.5],
    [-46, -88, 21.0],
    [-6, -98, 25.0],
    [34, -106, 28.5],
    [44, -118, 32.0],
    [4, -128, 35.5],
    [-18, -138, 38.0],
    [0, -148, 39.8],
    [0, -158, 40.0],
  ],
];

export const ICE_VALLEY_TRAIL_POLYLINES: ReadonlyArray<ReadonlyArray<[number, number]>> =
  ICE_VALLEY_TRAIL_POLYLINES_3D.map((line) => line.map(([x, z]) => [x, z] as [number, number]));

export const ICE_ROAD_HALF_WIDTH = 7.4;
export const ICE_ROAD_CLIFF_DROP = 9.5;

export function getClosestIceTrail3D(x: number, z: number): { dist: number; y: number } {
  let minD = Infinity;
  let bestY = ICE_VALLEY_CHASM_FLOOR_Y;
  for (let p = 0; p < ICE_VALLEY_TRAIL_POLYLINES_3D.length; p++) {
    const line = ICE_VALLEY_TRAIL_POLYLINES_3D[p];
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az, ay] = line[i];
      const [bx, bz, by] = line[i + 1];
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1e-6 ? clamp(((x - ax) * vx + (z - az) * vz) / lenSq, 0, 1) : 0;
      const qx = ax + vx * t;
      const qz = az + vz * t;
      const d = Math.hypot(x - qx, z - qz);
      if (d < minD) {
        minD = d;
        bestY = ay + (by - ay) * t;
      }
    }
  }
  return { dist: minD, y: bestY };
}

export function getIceValleyTrailDistance(x: number, z: number): number {
  return getClosestIceTrail3D(x, z).dist;
}

function isPointInsideBridgeBox(x: number, z: number, b: IceValleyBridgeSpec, padW = 0, padL = 0): boolean {
  const dx = x - b.cx;
  const dz = z - b.cz;
  const cos = Math.cos(b.rotY);
  const sin = Math.sin(b.rotY);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return (
    Math.abs(localX) <= b.length * 0.5 + padL &&
    Math.abs(localZ) <= b.width * 0.5 + padW
  );
}

export function isIceValleyWalkable(x: number, z: number): boolean {
  if (Math.abs(x) > 224 || Math.abs(z) > 224) return false;
  for (let i = 0; i < ICE_VALLEY_BRIDGES.length; i++) {
    if (isPointInsideBridgeBox(x, z, ICE_VALLEY_BRIDGES[i], -0.65, 2.8)) {
      return true;
    }
  }
  for (let i = 0; i < ICE_VALLEY_PLATEAUS.length; i++) {
    const p = ICE_VALLEY_PLATEAUS[i];
    const nx = (x - p.x) / (p.rx * 0.94);
    const nz = (z - p.z) / (p.rz * 0.94);
    if (nx * nx + nz * nz <= 1.0) return true;
  }
  if (Math.abs(x) <= 5.4 && Math.abs(z) >= 35 && Math.abs(z) <= 55) return true;
  if (Math.abs(z) <= 5.4 && Math.abs(x) >= 35 && Math.abs(x) <= 55) return true;
  if (getIceValleyTrailDistance(x, z) <= ICE_ROAD_HALF_WIDTH - 0.85) {
    return true;
  }
  return false;
}

export function clampPointToIceValleyWalkable(
  x: number,
  z: number,
  prevX: number,
  prevZ: number,
): { x: number; z: number; clamped: boolean } {
  if (isIceValleyWalkable(x, z)) return { x, z, clamped: false };
  if (isIceValleyWalkable(x, prevZ)) return { x, z: prevZ, clamped: true };
  if (isIceValleyWalkable(prevX, z)) return { x: prevX, z, clamped: true };
  if (isIceValleyWalkable(prevX, prevZ)) return { x: prevX, z: prevZ, clamped: true };
  let bestX = 0;
  let bestZ = 152;
  let bestD = Math.hypot(x - bestX, z - bestZ);
  for (let i = 0; i < ICE_VALLEY_PLATEAUS.length; i++) {
    const p = ICE_VALLEY_PLATEAUS[i];
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < bestD) {
      bestD = d;
      bestX = p.x;
      bestZ = p.z;
    }
  }
  for (let p = 0; p < ICE_VALLEY_TRAIL_POLYLINES_3D.length; p++) {
    const line = ICE_VALLEY_TRAIL_POLYLINES_3D[p];
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1e-6 ? clamp(((x - ax) * vx + (z - az) * vz) / lenSq, 0, 1) : 0;
      const qx = ax + vx * t;
      const qz = az + vz * t;
      const d = Math.hypot(x - qx, z - qz);
      if (d < bestD && isIceValleyWalkable(qx, qz)) {
        bestD = d;
        bestX = qx;
        bestZ = qz;
      }
    }
  }
  return { x: bestX, z: bestZ, clamped: true };
}

export function getIceValleyGroundHeight(x: number, z: number): number {
  let h = ICE_VALLEY_CHASM_FLOOR_Y;
  const peakSpecs: ReadonlyArray<[number, number, number, number]> = [
    [-198, -112, 68, 66],
    [-204, 62, 62, 54],
    [206, -98, 66, 62],
    [214, 18, 56, 48],
    [-98, -172, 68, 72],
    [98, -172, 68, 70],
    [0, -214, 72, 86],
  ];
  for (let i = 0; i < peakSpecs.length; i++) {
    const [px, pz, pr, ph] = peakSpecs[i];
    const d = Math.hypot(x - px, z - pz);
    if (d < pr) {
      const peakY = ICE_VALLEY_CHASM_FLOOR_Y + Math.pow(1 - d / pr, 1.35) * ph;
      if (peakY > h) h = peakY;
    }
  }
  const maxAxis = Math.max(Math.abs(x), Math.abs(z));
  if (z < -180 && maxAxis > 205) {
    const rim = (maxAxis - 205) / 42;
    const ridgeNoise = 0.78 + 0.28 * Math.sin(Math.atan2(z, x) * 11);
    const rimY = ICE_VALLEY_CHASM_FLOOR_Y + Math.min(rim * rim * 64, 74) * ridgeNoise;
    if (rimY > h) h = rimY;
  }
  const northMassD = Math.hypot(x * 0.72, (z + 168) * 1.05);
  if (northMassD < 92) {
    const rise = Math.pow(1 - smoothstep(northMassD, 16, 92), 1.3);
    const mtY = lerp(ICE_VALLEY_CHASM_FLOOR_Y, 40.0, rise);
    if (mtY > h) h = mtY;
  }
  for (let i = 0; i < ICE_VALLEY_PLATEAUS.length; i++) {
    const p = ICE_VALLEY_PLATEAUS[i];
    const nx = (x - p.x) / p.rx;
    const nz = (z - p.z) / p.rz;
    const ell = Math.sqrt(nx * nx + nz * nz);
    if (ell < 1.42) {
      const blend = 1 - smoothstep(ell, 0.96, 1.40);
      const platY = lerp(ICE_VALLEY_CHASM_FLOOR_Y, p.y, blend);
      if (platY > h) h = platY;
    }
  }
  const trail = getClosestIceTrail3D(x, z);
  if (trail.dist < ICE_ROAD_HALF_WIDTH + ICE_ROAD_CLIFF_DROP) {
    const tBlend = 1 - smoothstep(trail.dist, ICE_ROAD_HALF_WIDTH, ICE_ROAD_HALF_WIDTH + ICE_ROAD_CLIFF_DROP);
    const roadY = lerp(ICE_VALLEY_CHASM_FLOOR_Y, trail.y, tBlend);
    if (roadY > h) h = roadY;
  }
  const sLand = Math.hypot(x * 0.72, (z - 52) * 0.85);
  if (sLand < 11) h = Math.max(h, lerp(ICE_VALLEY_CHASM_FLOOR_Y, 11.2, 1 - smoothstep(sLand, 6.2, 11)));
  const nLand = Math.hypot(x * 0.72, (z + 52) * 0.85);
  if (nLand < 11) h = Math.max(h, lerp(ICE_VALLEY_CHASM_FLOOR_Y, 11.2, 1 - smoothstep(nLand, 6.2, 11)));
  const wLand = Math.hypot((x + 50) * 0.82, z * 0.72);
  if (wLand < 11) h = Math.max(h, lerp(ICE_VALLEY_CHASM_FLOOR_Y, 11.2, 1 - smoothstep(wLand, 6.2, 11)));
  const eLand = Math.hypot((x - 50) * 0.82, z * 0.72);
  if (eLand < 11) h = Math.max(h, lerp(ICE_VALLEY_CHASM_FLOOR_Y, 11.2, 1 - smoothstep(eLand, 6.2, 11)));
  const plazaCoreDist = Math.hypot(x, z);
  if (plazaCoreDist < 38.6) {
    const dep = 1 - smoothstep(plazaCoreDist, 35.5, 38.6);
    h = lerp(h, 11.0, dep);
  }
  return h;
}

export const HEAVEN_FOREST_PLAYABLE_RADIUS = 175;
export const HEAVEN_FOREST_TERRAIN_SIZE = 720;
export const ICE_VALLEY_TERRAIN_SIZE = 520;
export const GHOST_WASTELAND_PLAYABLE_RADIUS = 90;

export function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, pz - az);
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

export function closestOnPolyline2D(
  px: number,
  pz: number,
  pts: ReadonlyArray<readonly [number, number]>,
): { dist: number; t: number } {
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segLens.push(l);
    totalLen += l;
  }
  let bestDist = Infinity;
  let bestT = 0;
  let accum = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz;
    const segT = lenSq > 1e-6 ? clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1) : 0;
    const d = Math.hypot(px - (ax + vx * segT), pz - (az + vz * segT));
    if (d < bestDist) {
      bestDist = d;
      bestT = totalLen > 1e-6 ? (accum + segT * segLens[i]) / totalLen : 0;
    }
    accum += segLens[i];
  }
  return { dist: bestDist, t: bestT };
}

export const HF_BACKDROP_FOOTPATH: ReadonlyArray<readonly [number, number]> = [
  [0, 169],
  [4, 198],
  [-6, 226],
  [2, 254],
  [10, 280],
];

export const HF_SOUTH_ROAD: ReadonlyArray<readonly [number, number]> = [
  [0, 169],
  [0, 112],
  [0, 56],
];

export const HF_NORTH_CAVE_ROAD: ReadonlyArray<readonly [number, number]> = [
  [0, 56],
  [0, -110],
  [0, -148],
];

export const HF_EAST_GRAVE_ROAD: ReadonlyArray<readonly [number, number]> = [
  [0, 56],
  [34, 32],
  [68, 8],
  [102, -16],
  [132, -36],
  [155, -52],
];

export const HF_WEST_CAMP_ROAD: ReadonlyArray<readonly [number, number]> = [
  [0, 56],
  [-20, 48],
  [-40, 42],
];

export const HF_BOSS_TRAIL: ReadonlyArray<readonly [number, number]> = [
  [-22, 46],
  [-36, 18],
  [-44, -12],
  [-56, -42],
];

export const HF_RIVER_SEGS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [-110, -116, -92, -76, 5.4, 5.4],
  [-92, -76, -76, -22, 1.8, 1.8],
  [-76, -22, -62, 64, -1.8, -1.8],
  [-62, 64, -44, 152, -4.6, -4.6],
];

export function getStaminaRiverCenterX(z: number): number {
  return 24.5 + Math.sin((z + 36) * 0.048) * 1.6 + clamp((z + 36) / 100, 0, 1) * 5.2;
}

export function groundHeightAt(
  x: number,
  z: number,
  biome: MapBiome = 'heaven_forest',
  playableRadius?: number,
): number {
  if (biome === 'pharaoh_temple' || biome === 'demon_dungeon') {
    return 0;
  }
  if (biome === 'ice_valley') {
    return getIceValleyGroundHeight(x, z);
  }

  const dist = Math.hypot(x, z);

  if (biome === 'village') {
    let h = 0;
    const meadowWave = Math.sin(x * 0.036) * Math.cos(z * 0.034) * 0.42 + Math.sin((x - z) * 0.068) * 0.14;
    const outerFlat = smoothstep(dist, 54, 82);
    h += meadowWave * outerFlat;

    if (z > -39.5 && z < 96) {
      const riverCx = getStaminaRiverCenterX(z);
      const halfRiverW = z < -28 ? 4.8 : 3.85;
      const dx = Math.abs(x - riverCx);
      const bankBlend = 1 - smoothstep(dx, halfRiverW * 0.56, halfRiverW + 2.2);
      const zStartBlend = smoothstep(z, -39.5, -34.0);
      const depth = z < -28 ? -1.18 : -0.92;
      h = lerp(h, depth, bankBlend * zStartBlend);
    }

    if (dist > 66) {
      const southCorridorMask =
        z > 38 && z < 79 && Math.abs(x) < 16
          ? smoothstep(Math.abs(x), 7.5, 16)
          : 1.0;
      const rim = (dist - 66) / 26;
      const ridge1 = Math.sin(Math.atan2(z, x) * 5 + 0.6) * 0.22;
      const ridge2 = Math.cos(Math.atan2(z, x) * 9 - dist * 0.045) * 0.14;
      const ridge3 = Math.sin(x * 0.045 + z * 0.038) * 0.12;
      h += Math.min(rim * rim * 16.5, 34) * (0.88 + ridge1 + ridge2 + ridge3) * southCorridorMask;
    }
    if (z > 40 && z < 76 && Math.abs(x) < 12) {
      const avenueFlat = 1 - smoothstep(Math.abs(x), 4.5, 12);
      h = lerp(h, 0, avenueFlat * 0.96);
    }
    return h;
  }

  if (biome === 'demon_cave') {
    const rough = Math.sin(x * 0.065) * Math.cos(z * 0.065) * 0.55 + Math.sin((x - z) * 0.14) * 0.16;
    const centerBlend = smoothstep(dist, 12, 36);
    let h = rough * (0.2 + 0.8 * centerBlend);
    if (dist > 62) {
      const rim = (dist - 62) / 18;
      h += Math.min(rim * rim * 16, 26);
    }
    return h;
  }

  const wave1 = Math.sin(x * 0.032) * Math.cos(z * 0.028) * 1.45;
  const wave2 = Math.sin(x * 0.075 + 1.2) * Math.sin(z * 0.068 - 0.5) * 0.48;
  const wave3 = Math.cos((x + z) * 0.14) * 0.14;

  const clearingBlend = smoothstep(dist, 8, 34);
  let h = (wave1 + wave2 + wave3) * (0.22 + 0.78 * clearingBlend);

  if (biome === 'heaven_forest') {
    const ridge1 = Math.sin(x * 0.016 + 0.3) * Math.cos(z * 0.014 - 0.2) * 3.1;
    const ridge2 = Math.sin(x * 0.038 - 0.9) * Math.sin(z * 0.034 + 0.5) * 1.4;
    const detail = Math.cos((x - z) * 0.075) * 0.38;
    const valleyTilt = clamp((70 - z) / 220, -0.25, 1.0) * 4.2;
    const flankLift = smoothstep(Math.abs(x), 88, 178) * 5.0;
    let hfH = 1.2 + valleyTilt + flankLift + ridge1 + ridge2 + detail;

    const gatePassDist = Math.hypot(x, z - 169);
    if (gatePassDist < 24) {
      const flat = 1 - smoothstep(gatePassDist, 10, 24);
      hfH = lerp(hfH, 3.2, flat * 0.95);
    }
    if (z > 162 && Math.abs(x) > 16) {
      const sideHillT = smoothstep(Math.abs(x), 16, 56);
      const backT = smoothstep(z, 162, 198);
      hfH += sideHillT * backT * 18.0;
    }

    const crossDist = Math.hypot(x, z - 56);
    if (crossDist < 26) {
      const flat = 1 - smoothstep(crossDist, 10, 26);
      hfH = lerp(hfH, 1.1, flat * 0.9);
    }

    const shrineDist = Math.hypot(x + 56, z + 42);
    if (shrineDist < 22) {
      const flat = 1 - smoothstep(shrineDist, 10, 22);
      hfH = lerp(hfH, 3.8, flat * 0.94);
    }

    const caveMountainDx = x / 64;
    const caveMountainDz = (z + 184) / 58;
    const caveMtnR = Math.hypot(caveMountainDx, caveMountainDz);
    if (caveMtnR < 1.28 && z < -104) {
      const dome = Math.pow(Math.max(0, 1 - caveMtnR / 1.28), 1.62);
      const crag = 0.94 + 0.06 * Math.sin(x * 0.12) * Math.cos(z * 0.14);
      hfH += dome * 38.0 * crag;
    }
    const caveTerraceDx = x / 22;
    const caveTerraceDz = (z + 146) / 18;
    const caveTerraceR = Math.hypot(caveTerraceDx, caveTerraceDz);
    if (caveTerraceR < 1.45) {
      const shelf = 1 - smoothstep(caveTerraceR, 0.72, 1.45);
      hfH = lerp(hfH, 14.0, shelf * 0.97);
    }
    if (z < -157 && Math.abs(x) < 42) {
      const backRise = smoothstep(-z, 157, 188);
      const latMask = 1 - smoothstep(Math.abs(x), 14, 42);
      hfH = Math.max(hfH, 14.0 + backRise * 32.0 * latMask);
    }

    const graveDx = (x - 144) / 42;
    const graveDz = (z + 44) / 44;
    const graveR = Math.hypot(graveDx, graveDz);
    if (graveR < 1.24) {
      const lift = 1 - smoothstep(graveR, 0.58, 1.24);
      const tier2 = smoothstep(x - z * 0.45, 134, 166) * 1.6;
      hfH = lerp(hfH, 5.8 + tier2, lift * 0.92);
    }
    const portalFlat = Math.hypot(x - 155, z + 52);
    if (portalFlat < 19) {
      hfH = lerp(hfH, 7.6, (1 - smoothstep(portalFlat, 9, 19)) * 0.96);
    }
    const chapelFlat = Math.hypot(x - 146, z + 68);
    if (chapelFlat < 20) {
      hfH = lerp(hfH, 7.8, (1 - smoothstep(chapelFlat, 10, 20)) * 0.96);
    }

    const ravineD = distToSegment2D(x, z, 42, -72, 54, -4);
    if (ravineD < 16) {
      const dip = 1 - smoothstep(ravineD, 4, 16);
      hfH = lerp(hfH, -0.8, dip * 0.68);
    }

    const swRuinFlat = Math.hypot(x + 118, z - 42);
    if (swRuinFlat < 28) {
      hfH = lerp(hfH, 2.2, (1 - smoothstep(swRuinFlat, 14, 28)) * 0.98);
    }
    const midRuinFlat = Math.hypot(x + 116, z + 24);
    if (midRuinFlat < 28) {
      hfH = lerp(hfH, 3.6, (1 - smoothstep(midRuinFlat, 14, 28)) * 0.98);
    }
    const campFlat = Math.hypot(x + 34, z - 24);
    if (campFlat < 16) {
      hfH = lerp(hfH, 1.85, (1 - smoothstep(campFlat, 8, 16)) * 0.95);
    }

    const gradeRoad = (
      pts: ReadonlyArray<readonly [number, number]>,
      yStart: number,
      yEnd: number,
      halfCore: number,
      halfBlend: number,
      strength = 0.94,
    ) => {
      const hit = closestOnPolyline2D(x, z, pts);
      if (hit.dist < halfBlend) {
        const b = 1 - smoothstep(hit.dist, halfCore, halfBlend);
        const targetY = lerp(yStart, yEnd, smoothstep(hit.t, 0, 1));
        hfH = lerp(hfH, targetY, b * strength);
      }
    };

    gradeRoad(HF_BACKDROP_FOOTPATH, 3.2, 0.8, 4.5, 13.0, 0.95);
    gradeRoad(HF_SOUTH_ROAD, 3.2, 1.1, 4.8, 12.0, 0.94);
    gradeRoad([HF_NORTH_CAVE_ROAD[0], HF_NORTH_CAVE_ROAD[1]], 1.1, 2.6, 4.8, 12.5, 0.92);
    gradeRoad([HF_NORTH_CAVE_ROAD[1], HF_NORTH_CAVE_ROAD[2]], 2.6, 14.0, 5.2, 14.0, 0.96);
    gradeRoad(HF_EAST_GRAVE_ROAD, 1.1, 7.6, 4.6, 13.0, 0.92);
    gradeRoad(HF_WEST_CAMP_ROAD, 1.1, 2.0, 4.0, 11.0, 0.92);
    gradeRoad(HF_BOSS_TRAIL, 1.6, 3.8, 3.8, 11.0, 0.9);

    for (let i = 0; i < HF_RIVER_SEGS.length; i++) {
      const [ax, az, bx, bz, ya, yb] = HF_RIVER_SEGS[i];
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      const tRaw = ((x - ax) * vx + (z - az) * vz) / lenSq;
      const t = clamp(tRaw, 0, 1);
      const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
      const isLastSeg = i === HF_RIVER_SEGS.length - 1;
      const tailTaper = isLastSeg && tRaw > 0.72 ? smoothstep(tRaw, 0.72, 0.96) : 0;
      const bankWobble = isLastSeg
        ? (Math.sin(z * 0.12 + x * 0.09) * 1.15 + Math.cos(z * 0.21 - x * 0.15) * 0.55) * (1 - tailTaper)
        : 0;
      const dCarve = Math.max(0, d + bankWobble);
      const baseCarveOuter = i === 0 ? 19.5 : 18.5;
      const carveOuter = isLastSeg ? Math.max(4.5, baseCarveOuter * (1 - tailTaper * 0.62)) : baseCarveOuter;
      if (dCarve < carveOuter && (!isLastSeg || tailTaper < 0.995)) {
        const surfY = lerp(ya, yb, t);
        const outerBank = (1 - smoothstep(dCarve, 7.6 * (1 - tailTaper * 0.45), carveOuter)) * (1 - tailTaper);
        const deepCore = (1 - smoothstep(dCarve, 2.8, 8.2)) * (1 - tailTaper);
        const bedY = surfY - 0.34 - deepCore * 1.42 + tailTaper * 0.85;
        hfH = lerp(hfH, bedY, outerBank * 0.99);

        if (i === 0 && d > 10.6 && d < 19.2 && tRaw < 0.92 && tRaw > -0.1) {
          const bankRamp = smoothstep(d, 10.6, 15.2) * (1 - smoothstep(d, 16.5, 19.2));
          const minBankY = surfY + 0.42;
          if (hfH < minBankY) {
            hfH = lerp(hfH, minBankY, bankRamp * 0.72);
          }
        }
      }
    }

    const springBasinD = Math.hypot(x + 114, z + 123);
    if (springBasinD < 20.5) {
      const outer = 1 - smoothstep(springBasinD, 9.5, 20.5);
      const deep = 1 - smoothstep(springBasinD, 4.0, 11.0);
      const targetBedY = 5.4 - 0.42 - deep * 1.38;
      hfH = lerp(hfH, targetBedY, outer * 0.99);
    }

    for (const [bx, bz, targetY] of [
      [-96, 42, 2.05],
      [-40, 42, 2.0],
      [-98, -2, 1.65],
      [-56, -2, 1.65],
    ]) {
      const bd = Math.hypot(x - bx, z - bz);
      if (bd < 14) {
        hfH = lerp(hfH, targetY, (1 - smoothstep(bd, 5.5, 14)) * 0.94);
      }
    }

    if (z < -160) {
      const backT = Math.min(1, (-160 - z) / 140);
      const peakShape =
        0.78 +
        0.28 * Math.sin(x * 0.022 + 0.4) +
        0.22 * Math.cos(x * 0.048 - 0.8);
      hfH += Math.pow(backT, 1.55) * 84 * peakShape;
    }

    if (dist > HEAVEN_FOREST_PLAYABLE_RADIUS - 4) {
      const isSouthVista = z > 160 && Math.abs(x) < 28;
      if (!isSouthVista) {
        const rim = (dist - (HEAVEN_FOREST_PLAYABLE_RADIUS - 4)) / 62;
        const ridgeNoise = 0.72 + 0.28 * Math.sin(Math.atan2(z, x) * 9 + dist * 0.025);
        hfH += Math.min(rim * rim * 42, 68) * ridgeNoise;
      }
    }

    return hfH;
  } else if (biome === 'ghost_wasteland') {
    if (Math.abs(x) < 10 && z > 36 && z < 88) {
      const southFlat = 1 - smoothstep(Math.abs(x), 4.0, 10.0);
      h = lerp(h, 0.25, southFlat * 0.9);
    }
    const pharaohDist = Math.hypot(x - 60, z + 60);
    if (pharaohDist < 17) {
      const shelfFlatten = 1 - smoothstep(pharaohDist, 7.5, 17);
      h = lerp(h, 0.55, shelfFlatten * 0.92);
    }
    const phU = (60 - x + (z + 60)) * 0.7071;
    const phV = Math.abs(x + z) * 0.7071;
    if (phU >= 0 && phU <= 36 && phV < 8.5) {
      const roadBlendV = 1 - smoothstep(phV, 2.8, 8.5);
      const roadBlendU = 1 - smoothstep(phU, 18, 36);
      const roadTarget = lerp(0.55, h, smoothstep(phU, 10, 36));
      h = lerp(h, roadTarget, roadBlendV * roadBlendU * 0.9);
    }
  }

  const effectiveRadius =
    playableRadius ?? (biome === 'ghost_wasteland' ? GHOST_WASTELAND_PLAYABLE_RADIUS : PLAYABLE_RADIUS);
  if (dist > effectiveRadius - 2) {
    const rim = (dist - (effectiveRadius - 2)) / 24;
    const ridgeNoise = 0.7 + 0.3 * Math.sin(Math.atan2(z, x) * 7 + dist * 0.06);
    h += Math.min(rim * rim * 14, 24) * ridgeNoise;
  }

  return h;
}
