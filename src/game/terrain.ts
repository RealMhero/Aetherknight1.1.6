import * as THREE from 'three';
import { type MapBiome, PLAYABLE_RADIUS, TERRAIN_SIZE } from './mapData';
import type { QualityLevel } from './settings';
import type { ProceduralTexturePack } from './textures';
import { createIceGroundTileTexture } from './textures/unifiedGroundTexture';

export { PLAYABLE_RADIUS, TERRAIN_SIZE };

import {
  clampPointToIceValleyWalkable,
  closestOnPolyline2D,
  distToSegment2D,
  getClosestIceTrail3D,
  getIceValleyGroundHeight,
  getIceValleyTrailDistance,
  getStaminaRiverCenterX,
  GHOST_WASTELAND_PLAYABLE_RADIUS,
  groundHeightAt,
  HEAVEN_FOREST_PLAYABLE_RADIUS,
  HEAVEN_FOREST_TERRAIN_SIZE,
  HF_BACKDROP_FOOTPATH,
  HF_BOSS_TRAIL,
  HF_EAST_GRAVE_ROAD,
  HF_NORTH_CAVE_ROAD,
  HF_RIVER_SEGS,
  HF_SOUTH_ROAD,
  HF_WEST_CAMP_ROAD,
  ICE_VALLEY_ABYSS_WATER_Y,
  ICE_VALLEY_BRIDGES,
  ICE_VALLEY_CHASM_FLOOR_Y,
  ICE_VALLEY_PLATEAUS,
  ICE_VALLEY_TERRAIN_SIZE,
  ICE_VALLEY_TRAIL_POLYLINES,
  ICE_VALLEY_TRAIL_POLYLINES_3D,
  isIceValleyWalkable,
  type IceValleyBridgeSpec,
} from './terrainHeight';

export {
  clampPointToIceValleyWalkable,
  getIceValleyGroundHeight,
  getStaminaRiverCenterX,
  GHOST_WASTELAND_PLAYABLE_RADIUS,
  groundHeightAt,
  HEAVEN_FOREST_PLAYABLE_RADIUS,
  HEAVEN_FOREST_TERRAIN_SIZE,
  HF_BACKDROP_FOOTPATH,
  HF_BOSS_TRAIL,
  HF_EAST_GRAVE_ROAD,
  HF_NORTH_CAVE_ROAD,
  HF_RIVER_SEGS,
  HF_SOUTH_ROAD,
  HF_WEST_CAMP_ROAD,
  ICE_VALLEY_ABYSS_WATER_Y,
  ICE_VALLEY_BRIDGES,
  ICE_VALLEY_CHASM_FLOOR_Y,
  ICE_VALLEY_PLATEAUS,
  ICE_VALLEY_TERRAIN_SIZE,
  ICE_VALLEY_TRAIL_POLYLINES,
  ICE_VALLEY_TRAIL_POLYLINES_3D,
  isIceValleyWalkable,
  type IceValleyBridgeSpec,
};


function createIceValleyTerrainMesh(playableRadius: number, terrainSize: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(terrainSize, terrainSize, 120, 120);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const splat = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getIceValleyGroundHeight(x, z);
    pos.setY(i, y);
    const edgeNoise = Math.sin(x * 0.42 + z * 0.31) * 0.55;
    const dTrail = getIceValleyTrailDistance(x, z) + edgeNoise;
    const trail = 1 - THREE.MathUtils.smoothstep(dTrail, 2.8, 6.2);
    const plazaIce = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z), 35.0, 41.0);
    const spawnPad = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z - 158), 16.0, 24.0);
    const ruinsYard = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - 114, z + 18), 20.0, 32.0);
    const chasmRock = y < -2.0 ? THREE.MathUtils.smoothstep(-2.0 - y, 0, 14) * 0.92 : 0;
    const dist = Math.hypot(x, z);
    const rockAlpha =
      dist > playableRadius + 2
        ? THREE.MathUtils.smoothstep(dist, playableRadius + 2, playableRadius + 24) * 0.88
        : 0;
    const macroShade =
      1.0 -
      0.06 * (0.5 + 0.5 * Math.sin(x * 0.065 + z * 0.05)) -
      rockAlpha * 0.14;
    const o = i * 4;
    splat[o] = THREE.MathUtils.clamp(Math.max(trail, chasmRock * 0.35), 0, 1);
    splat[o + 1] = THREE.MathUtils.clamp(Math.max(plazaIce, spawnPad * 0.45, ruinsYard * 0.42), 0, 1);
    splat[o + 2] = rockAlpha;
    splat[o + 3] = THREE.MathUtils.clamp(macroShade, 0.58, 1.04);
  }
  geo.setAttribute('aSplat', new THREE.BufferAttribute(splat, 4));
  geo.computeVertexNormals();
  const normAttr = geo.attributes.normal;
  const splatAttr = geo.attributes.aSplat as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    const ny = normAttr.getY(i);
    const slopeRock = THREE.MathUtils.smoothstep(0.92 - ny, 0.0, 0.24);
    const depthRock = py < -1.0 ? THREE.MathUtils.smoothstep(-1.0 - py, 0.5, 11.0) : 0;
    const curRock = splatAttr.getZ(i);
    splatAttr.setZ(i, Math.max(curRock, slopeRock * 0.98, depthRock * 0.98));
    const curShade = splatAttr.getW(i);
    const abyssAo = py < 1.5 ? THREE.MathUtils.smoothstep(1.5 - py, 0, 22.0) * 0.34 : 0;
    const slopeAo = slopeRock * 0.14;
    splatAttr.setW(i, THREE.MathUtils.clamp(curShade - abyssAo - slopeAo, 0.46, 1.02));
  }
  splatAttr.needsUpdate = true;

  const baseMapTex = createIceGroundTileTexture(1, 1, 8, undefined, 'ice_snow');
  const dirtTex = createIceGroundTileTexture(1, 1, 8, undefined, 'ice_trail');
  const cobbleTex = createIceGroundTileTexture(1, 1, 8, undefined, 'ice_frozen');
  const rockyTex = createIceGroundTileTexture(1, 1, 8, undefined, 'ice_rocky');
  const uDirtMap = { value: dirtTex };
  const uCobbleMap = { value: cobbleTex };
  const uRockyMap = { value: rockyTex };
  const uBiomeTint = { value: new THREE.Color(0xf4f9ff) };

  const mat = new THREE.MeshStandardMaterial({
    map: baseMapTex,
    roughness: 0.72,
    metalness: 0.06,
  });
  mat.customProgramCacheKey = () => 'terrain-splat-ice-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDirtMap = uDirtMap;
    shader.uniforms.uCobbleMap = uCobbleMap;
    shader.uniforms.uRockyMap = uRockyMap;
    shader.uniforms.uBiomeTint = uBiomeTint;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aSplat;
        varying vec4 vSplat;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSplat = aSplat;
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDirtMap;
        uniform sampler2D uCobbleMap;
        uniform sampler2D uRockyMap;
        uniform vec3 uBiomeTint;
        varying vec4 vSplat;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec2 worldUv = vTerrainWorldPos.xz * 0.055;
          float edgeN = sin(vTerrainWorldPos.x * 0.46 + vTerrainWorldPos.z * 0.35) * 0.085
                      + cos(vTerrainWorldPos.x * 1.12 - vTerrainWorldPos.z * 0.88) * 0.05;
          vec3 grassTexel = texture2D(map, worldUv).rgb;
          vec3 dirtTexel = texture2D(uDirtMap, worldUv * 1.08).rgb;
          vec3 cobbleTexel = texture2D(uCobbleMap, worldUv * 1.18).rgb;
          float dirtW = clamp(vSplat.x + edgeN * step(0.02, vSplat.x), 0.0, 1.0);
          float cobbleW = clamp(vSplat.y + edgeN * 1.25 * step(0.02, vSplat.y), 0.0, 1.0);
          float rockW = clamp(vSplat.z, 0.0, 1.0);
          vec3 nAbs = abs(normalize(vTerrainWorldNormal));
          vec3 triW = pow(max(nAbs, vec3(0.001)), vec3(4.0));
          triW /= (triW.x + triW.y + triW.z);
          float rockScale = 0.042;
          vec3 rockX = texture2D(uRockyMap, vec2(vTerrainWorldPos.z * rockScale, vTerrainWorldPos.y * rockScale)).rgb;
          vec3 rockZ = texture2D(uRockyMap, vec2(vTerrainWorldPos.x * rockScale, vTerrainWorldPos.y * rockScale)).rgb;
          vec3 rockY = texture2D(uRockyMap, vTerrainWorldPos.xz * rockScale).rgb;
          vec3 triRock = rockX * triW.x + rockY * triW.y + rockZ * triW.z;
          float strata = 0.88 + 0.12 * sin(vTerrainWorldPos.y * 0.58 + sin(vTerrainWorldPos.x * 0.07 + vTerrainWorldPos.z * 0.06) * 2.2);
          float macro = 0.92 + 0.08 * sin(vTerrainWorldPos.x * 0.032 - vTerrainWorldPos.z * 0.028);
          vec3 slateRock = mix(vec3(0.32, 0.41, 0.52), vec3(0.54, 0.64, 0.74), dot(triRock, vec3(0.333))) * strata * macro;
          float snowTop = smoothstep(0.66, 0.90, clamp(vTerrainWorldNormal.y, 0.0, 1.0));
          vec3 snowFlat = mix(vec3(0.84, 0.90, 0.96), grassTexel, 0.62) * macro;
          vec3 trailFlat = mix(snowFlat, dirtTexel * vec3(0.95, 0.98, 1.02), smoothstep(0.14, 0.66, dirtW));
          trailFlat = mix(trailFlat, cobbleTexel * vec3(0.88, 0.95, 1.02), smoothstep(0.18, 0.68, cobbleW));
          float cliffMask = clamp(max(rockW * (1.0 - snowTop * 0.85), 1.0 - snowTop), 0.0, 1.0);
          vec3 iceGround = mix(trailFlat, slateRock, smoothstep(0.12, 0.78, cliffMask));
          diffuseColor.rgb *= iceGround * uBiomeTint * vSplat.w;
        #endif`,
      );
  };
  const originalDispose = mat.dispose.bind(mat);
  mat.dispose = () => {
    baseMapTex.dispose();
    rockyTex.dispose();
    dirtTex.dispose();
    cobbleTex.dispose();
    originalDispose();
  };
  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;
  terrain.name = 'Terrain_ice_valley';
  return terrain;
}


const terrainLoader = new THREE.TextureLoader();
const terrainTexCache = new Map<string, THREE.Texture>();

/**
 * Loads a seamlessly tiled texture from /assets/terrain/ with caching so multiple
 * biomes & village/dungeon props share GPU textures cleanly without redundant downloads.
 */
export function loadTerrainTileTexture(
  fileName: string,
  repeatX = 1,
  repeatY = 1,
): THREE.Texture {
  const key = `${fileName}:${repeatX}:${repeatY}`;
  const cached = terrainTexCache.get(key);
  if (cached) return cached;

  const baseKey = `${fileName}:1:1`;
  let baseTex = terrainTexCache.get(baseKey);
  if (!baseTex) {
    baseTex = terrainLoader.load(`/assets/terrain/${fileName}`);
    baseTex.colorSpace = THREE.SRGBColorSpace;
    baseTex.wrapS = THREE.RepeatWrapping;
    baseTex.wrapT = THREE.RepeatWrapping;
    baseTex.minFilter = THREE.LinearMipmapLinearFilter;
    baseTex.magFilter = THREE.LinearFilter;
    baseTex.anisotropy = 4;
    terrainTexCache.set(baseKey, baseTex);
  }

  if (repeatX === 1 && repeatY === 1) {
    return baseTex;
  }

  const cloned = baseTex.clone();
  cloned.repeat.set(repeatX, repeatY);
  cloned.needsUpdate = true;
  terrainTexCache.set(key, cloned);
  return cloned;
}

/**
 * Polyline helper returning closest distance and arc parameter t in [0..1]
 */


export interface HeavenForestWaterInfo {
  inWater: boolean;
  surfaceY: number;
  bedY: number;
  depth: number;
  poolIndex: number;
  bankDist: number;
  /** Unit normal pointing from river centerline toward nearest dry bank (x, z) */
  outNx: number;
  outNz: number;
}

export const HF_RIVER_HALF_WIDTH = 10.6;
export const HF_DEEP_WATER_DEPTH = 0.68;

/**
 * Exact 2D footprint check for the two walkable bridges in "ป่าใต้ภูเขาสวรรค์".
 */
export function isOnHeavenForestBridge(x: number, z: number): boolean {
  if (x >= -98.8 && x <= -37.2 && Math.abs(z - 42) <= 3.6) {
    return true;
  }
  if (x >= -100.8 && x <= -53.2 && Math.abs(z + 2) <= 3.7) {
    return true;
  }
  return false;
}

/**
 * Exact analytic water surface & depth query for "ป่าใต้ภูเขาสวรรค์".
 */
export function getHeavenForestWaterInfo(x: number, z: number): HeavenForestWaterInfo {
  let bestDist = Infinity;
  let bestIdx = -1;
  let bestSurfaceY = -999;
  let bestOutNx = 1;
  let bestOutNz = 0;

  for (let i = 0; i < HF_RIVER_SEGS.length; i++) {
    const [ax, az, bx, bz, ya, yb] = HF_RIVER_SEGS[i];
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz;
    const t = lenSq > 1e-6 ? THREE.MathUtils.clamp(((x - ax) * vx + (z - az) * vz) / lenSq, 0, 1) : 0;
    const cx = ax + vx * t;
    const cz = az + vz * t;
    const dx = x - cx;
    const dz = z - cz;
    const d = Math.hypot(dx, dz);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
      bestSurfaceY = THREE.MathUtils.lerp(ya, yb, t);
      if (d > 1e-4) {
        bestOutNx = dx / d;
        bestOutNz = dz / d;
      } else {
        const segLen = Math.hypot(vx, vz) || 1;
        bestOutNx = -vz / segLen;
        bestOutNz = vx / segLen;
      }
    }
  }

  const bedY = groundHeightAt(x, z, 'heaven_forest');
  const depth = bestIdx >= 0 ? Math.max(0, bestSurfaceY - bedY) : 0;
  const maxBankSpan = bestIdx === 0 ? HF_RIVER_HALF_WIDTH + 4.5 : HF_RIVER_HALF_WIDTH + 2.2;
  const inWater = bestIdx >= 0 && bestDist <= maxBankSpan && depth > 0.02;

  return {
    inWater,
    surfaceY: bestSurfaceY,
    bedY,
    depth,
    poolIndex: bestIdx,
    bankDist: HF_RIVER_HALF_WIDTH - bestDist,
    outNx: bestOutNx,
    outNz: bestOutNz,
  };
}

export type GroundSurfaceType = 'stone' | 'grass';

export interface VillagePathSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  cobbleHalfWidth: number;
  dirtHalfWidth: number;
  stoneDensity: number;
}

export const VILLAGE_PATH_SEGMENTS: ReadonlyArray<VillagePathSegment> = [
  // Main South Grand Cobble Avenue from Crossroads Plaza (0, -7) to South Rim Heaven Forest Portal (0, 71)
  { ax: 0, az: -1.5, bx: 0, bz: 72.5, cobbleHalfWidth: 2.35, dirtHalfWidth: 4.1, stoneDensity: 0.92 },
  // Central West-to-East Road linking Skill Master stairs (-24, -11.5), Plaza (0, -7), & Upper River Bridge (21, -8)
  { ax: -24.5, az: -11.5, bx: 20.6, bz: -8.0, cobbleHalfWidth: 1.9, dirtHalfWidth: 3.45, stoneDensity: 0.84 },
  // Twin stairs forecourt link running east-west below Village Chief plateau
  { ax: -13.5, az: -16.8, bx: 13.5, bz: -16.8, cobbleHalfWidth: 1.85, dirtHalfWidth: 3.25, stoneDensity: 0.86 },
  // General Store front spur west off Main Avenue
  { ax: -2.0, az: 7.5, bx: -9.5, bz: 5.5, cobbleHalfWidth: 1.4, dirtHalfWidth: 2.9, stoneDensity: 0.65 },
  // Market & Campsite fork heading East toward Lower Bridge (23.2, 26)
  { ax: 2.2, az: 14.5, bx: 15.0, bz: 18.0, cobbleHalfWidth: 1.45, dirtHalfWidth: 3.05, stoneDensity: 0.62 },
  { ax: 13.0, az: 24.5, bx: 23.0, bz: 26.0, cobbleHalfWidth: 1.5, dirtHalfWidth: 2.95, stoneDensity: 0.68 },
  // Blacksmith forge lane running north from East end of Lower Bridge (32.5, 26) to Forge yard (40.5, 16)
  { ax: 32.8, az: 26.0, bx: 39.2, bz: 16.5, cobbleHalfWidth: 1.55, dirtHalfWidth: 3.35, stoneDensity: 0.66 },
  // East bank road connecting Upper Bridge (30.5, -8) cleanly to Mining Ramp (40.5, -3.5) and south to Blacksmith
  { ax: 30.8, az: -8.0, bx: 40.5, bz: -3.2, cobbleHalfWidth: 1.55, dirtHalfWidth: 3.1, stoneDensity: 0.62 },
  { ax: 40.2, az: -2.8, bx: 39.5, bz: 14.5, cobbleHalfWidth: 1.3, dirtHalfWidth: 2.7, stoneDensity: 0.52 },
  // Southwest lane from Crossroads toward Residential Cottages & Garden
  { ax: -14.5, az: -7.5, bx: -25.5, bz: 9.0, cobbleHalfWidth: 1.3, dirtHalfWidth: 2.85, stoneDensity: 0.52 },
  { ax: -25.5, az: 9.0, bx: -31.5, bz: 26.5, cobbleHalfWidth: 1.2, dirtHalfWidth: 2.65, stoneDensity: 0.48 },
  // South-West connector from Main Avenue past gardens & expansion plots
  { ax: -2.0, az: 22.5, bx: -27.5, bz: 27.0, cobbleHalfWidth: 1.2, dirtHalfWidth: 2.75, stoneDensity: 0.5 },
];

export const VILLAGE_HOUSE_YARDS: ReadonlyArray<{ x: number; z: number; radius: number }> = [
  { x: -10.5, z: 4.5, radius: 6.8 }, // General Store
  { x: 10.0, z: 27.5, radius: 8.2 }, // Campsite
  { x: 11.5, z: 16.5, radius: 6.5 }, // Market stalls
  { x: 42.0, z: 16.5, radius: 7.8 }, // Blacksmith yard
  { x: -33.0, z: 14.0, radius: 6.4 }, // Residential cottage 1
  { x: -26.0, z: 3.5, radius: 5.8 }, // Residential cottage 2
  { x: -34.0, z: 31.0, radius: 6.6 }, // House under construction
  { x: -18.0, z: 22.0, radius: 5.6 }, // Garden plots
  { x: -12.0, z: 36.5, radius: 7.2 }, // Future NPC expansion plots
];

/**
 * Computes natural cobblestone and packed-dirt path weights across Stamina Village
 * for terrain shading, footstep audio, and clean grass/wildflower borders.
 */
export function getVillagePathBlend(x: number, z: number): { cobble: number; dirt: number } {
  const edgeNoise = Math.sin(x * 0.42 + z * 0.27) * 0.32 + Math.cos(x * 0.21 - z * 0.49) * 0.22;
  const distCross = Math.hypot(x, z + 7.5);

  // Generous Crossroads cobblestone apron cleanly clear of General Store (-10.5, 4.5)
  let cobble = 1 - THREE.MathUtils.smoothstep(distCross + edgeNoise, 6.2, 9.2);
  let dirt = 1 - THREE.MathUtils.smoothstep(distCross + edgeNoise, 7.6, 11.4);

  // Spawn & Well courtyard
  const wellDist = Math.hypot(x, z - 15.5);
  cobble = Math.max(cobble, (1 - THREE.MathUtils.smoothstep(wellDist + edgeNoise * 0.7, 3.6, 6.4)) * 0.82);
  dirt = Math.max(dirt, 1 - THREE.MathUtils.smoothstep(wellDist + edgeNoise, 4.8, 8.2));

  // South Forest Portal stone forecourt (0, 71)
  const southPortalDist = Math.hypot(x, z - 71.0);
  cobble = Math.max(cobble, (1 - THREE.MathUtils.smoothstep(southPortalDist + edgeNoise * 0.7, 4.8, 7.8)) * 0.92);
  dirt = Math.max(dirt, 1 - THREE.MathUtils.smoothstep(southPortalDist + edgeNoise, 6.0, 9.8));

  for (let i = 0; i < VILLAGE_PATH_SEGMENTS.length; i++) {
    const seg = VILLAGE_PATH_SEGMENTS[i];
    const d = distToSegment2D(x, z, seg.ax, seg.az, seg.bx, seg.bz) + edgeNoise * 0.65;
    const segCobble = (1 - THREE.MathUtils.smoothstep(d, seg.cobbleHalfWidth * 0.55, seg.cobbleHalfWidth)) * seg.stoneDensity;
    const segDirt = 1 - THREE.MathUtils.smoothstep(d, seg.cobbleHalfWidth * 0.75, seg.dirtHalfWidth);
    if (segCobble > cobble) cobble = segCobble;
    if (segDirt > dirt) dirt = segDirt;
  }

  // Packed dirt aprons around village cottages
  for (let i = 0; i < VILLAGE_HOUSE_YARDS.length; i++) {
    const yard = VILLAGE_HOUSE_YARDS[i];
    const yd = Math.hypot(x - yard.x, z - yard.z) + edgeNoise * 0.6;
    const yDirt = (1 - THREE.MathUtils.smoothstep(yd, yard.radius * 0.68, yard.radius)) * 0.85;
    if (yDirt > dirt) dirt = yDirt;
  }

  return {
    cobble: THREE.MathUtils.clamp(cobble, 0, 1),
    dirt: THREE.MathUtils.clamp(dirt, 0, 1),
  };
}

/**
 * Determines whether the character is currently standing on a stone floor/road/platform
 * or lush grass/soft soil so footsteps play the matching surface SFX.
 */
export function getGroundSurfaceType(
  x: number,
  z: number,
  footY: number,
  biome: MapBiome = 'heaven_forest',
  playableRadius = PLAYABLE_RADIUS,
): GroundSurfaceType {
  if (biome === 'demon_cave' || biome === 'pharaoh_temple' || biome === 'demon_dungeon') {
    return 'stone';
  }

  // Elevated stone shrines, terraces, castle stairs, and ruins platforms
  if (footY > groundHeightAt(x, z, biome) + 0.12) {
    return 'stone';
  }

  const dist = Math.hypot(x, z);
  if (dist > playableRadius + 2) {
    return 'stone';
  }

  if (biome === 'village') {
    const path = getVillagePathBlend(x, z);
    if (path.cobble > 0.34) return 'stone';
    return 'grass';
  }

  if (biome === 'heaven_forest') {
    if (Math.hypot(x, z - 169) < 12.0) return 'stone';
    if (Math.hypot(x, z - 56) < 14.0) return 'stone';
    if (Math.hypot(x, z + 146) < 20.0) return 'stone';
    if (Math.hypot(x - 155, z + 52) < 17.0) return 'stone';
    if (Math.hypot(x - 146, z + 68) < 16.0) return 'stone';
    if (Math.hypot(x + 56, z + 42) < 14.0) return 'stone';
    if (closestOnPolyline2D(x, z, HF_SOUTH_ROAD).dist < 4.8) return 'stone';
    if (closestOnPolyline2D(x, z, HF_NORTH_CAVE_ROAD).dist < 5.0) return 'stone';
    if (closestOnPolyline2D(x, z, HF_EAST_GRAVE_ROAD).dist < 4.6) return 'stone';
    if (closestOnPolyline2D(x, z, HF_WEST_CAMP_ROAD).dist < 4.0) return 'stone';
    if (closestOnPolyline2D(x, z, HF_BOSS_TRAIL).dist < 3.8) return 'stone';
    return 'grass';
  }

  if (biome === 'ghost_wasteland') {
    if (Math.abs(x) < 2.5 && z < 86 && z > -38) return 'stone';
    if (Math.hypot(x - 60, z + 60) < 12.5) return 'stone';
    if (x > 24 && z < -24 && x < 61 && z > -61 && Math.abs(x + z) * 0.7071 < 3.0) return 'stone';
    return 'grass';
  }

  if (biome === 'ice_valley') {
    if (Math.hypot(x, z) < 40.0) return 'stone';
    if (Math.hypot(x, z - 158) < 24.0 || Math.hypot(x - 114, z + 18) < 30.0) return 'stone';
    if (getIceValleyTrailDistance(x, z) < 5.5) return 'stone';
    return 'grass';
  }

  return 'grass';
}

export function createTerrainMesh(
  textures: ProceduralTexturePack,
  biome: MapBiome = 'heaven_forest',
  playableRadius = PLAYABLE_RADIUS,
  terrainSize = biome === 'heaven_forest'
    ? HEAVEN_FOREST_TERRAIN_SIZE
    : biome === 'ice_valley'
      ? ICE_VALLEY_TERRAIN_SIZE
      : TERRAIN_SIZE,
): THREE.Mesh {
  if (biome === 'ice_valley') {
    return createIceValleyTerrainMesh(playableRadius, terrainSize);
  }
  const segments = biome === 'heaven_forest' ? 104 : 80;
  const geo = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const splat = new Float32Array(pos.count * 4);
  const tempCol = new THREE.Color();

  const meadowColor = new THREE.Color(
    biome === 'village'
      ? '#6b9452'
      : biome === 'demon_cave'
        ? '#45323c'
        : biome === 'ghost_wasteland'
          ? '#625d78'
          : biome === 'pharaoh_temple'
            ? '#120f0c'
            : '#6f9956',
  );
  const sunlitGrass = new THREE.Color(
    biome === 'village'
      ? '#88ad62'
      : biome === 'demon_cave'
        ? '#6b3b42'
        : biome === 'ghost_wasteland'
          ? '#7e759c'
          : biome === 'pharaoh_temple'
            ? '#1c1611'
            : '#8cb365',
  );
  const forestMoss = new THREE.Color(
    biome === 'village'
      ? '#486c3f'
      : biome === 'demon_cave'
        ? '#33252e'
        : biome === 'ghost_wasteland'
          ? '#4a445e'
          : biome === 'pharaoh_temple'
            ? '#0d0b09'
            : '#496e42',
  );
  const dirtPathColor = new THREE.Color(
    biome === 'village' ? '#9e8462' : '#857054',
  );
  const dirtEdgeWarm = new THREE.Color('#7f684c');
  const pathStone = new THREE.Color(
    biome === 'village'
      ? '#bab0a0'
      : biome === 'demon_cave'
        ? '#8a3b38'
        : biome === 'ghost_wasteland'
          ? '#8c869c'
          : biome === 'pharaoh_temple'
            ? '#9a8769'
            : '#9e9583',
  );
  const ridgeRock = new THREE.Color(
    biome === 'demon_cave'
      ? '#332730'
      : biome === 'ghost_wasteland'
        ? '#464159'
        : biome === 'pharaoh_temple'
          ? '#090807'
          : '#5c6660',
  );

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeightAt(x, z, biome, playableRadius);
    pos.setY(i, y);

    const dist = Math.hypot(x, z);
    tempCol.copy(meadowColor);

    const sunPatch = Math.sin(x * 0.085) * Math.cos(z * 0.085) + Math.sin((x + z) * 0.045) * 0.35;
    if (sunPatch > 0) {
      tempCol.lerp(sunlitGrass, Math.min(1, sunPatch) * 0.42);
    } else {
      tempCol.lerp(forestMoss, Math.min(1, -sunPatch) * 0.22);
    }

    const outerFactor = THREE.MathUtils.smoothstep(dist, 32, playableRadius);
    tempCol.lerp(forestMoss, outerFactor * 0.62);

    if (biome === 'village') {
      // Natural pebbly riverbed & wet sandy shorelines along the winding stream channel
      if (z > -40 && z < 96) {
        const riverCx = getStaminaRiverCenterX(z);
        const halfRiverW = z < -28 ? 4.8 : 3.85;
        const rDx = Math.abs(x - riverCx);
        if (rDx < halfRiverW + 2.8) {
          const bankW = 1 - THREE.MathUtils.smoothstep(rDx, halfRiverW * 0.45, halfRiverW + 2.5);
          const wetSand = new THREE.Color('#6a624f');
          const pebbleBed = new THREE.Color('#304b4a');
          tempCol.lerp(wetSand, bankW * 0.76);
          tempCol.lerp(pebbleBed, Math.max(0, 1 - rDx / halfRiverW) * 0.86);
        }
      }
      // Rich packed-dirt shoulders & warm dressed cobblestone walkways across Stamina Village
      const path = getVillagePathBlend(x, z);
      if (path.dirt > 0.01) {
        const dirtMottle = 0.5 + 0.5 * Math.sin(x * 0.31 - z * 0.24);
        tempCol.lerp(dirtEdgeWarm, path.dirt * 0.42 * dirtMottle);
        tempCol.lerp(dirtPathColor, path.dirt * 0.78);
      }
      if (path.cobble > 0.01) {
        tempCol.lerp(pathStone, path.cobble * 0.88);
      }
    } else if (biome === 'heaven_forest') {
      const soilPatchCol = tempCol.clone().set('#6e583e');
      const dryStrawCol = tempCol.clone().set('#8f8457');
      const humusCol = tempCol.clone().set('#3a4b33');
      const screeCol = tempCol.clone().set('#686b63');
      const pebbleCol = tempCol.clone().set('#474d4a');

      const nLarge = Math.sin(x * 0.048 + z * 0.036) * 0.5 + Math.cos(x * 0.031 - z * 0.052) * 0.5;
      const nMed = Math.sin(x * 0.14 + z * 0.09) * 0.5 + Math.cos(x * 0.21 - z * 0.17) * 0.5;
      const nFine = Math.sin(x * 0.42 - z * 0.35) * 0.5 + Math.cos(x * 0.37 + z * 0.49) * 0.5;

      if (nMed > 0.12) {
        tempCol.lerp(sunlitGrass, Math.min(1, (nMed - 0.12) * 0.42));
      } else if (nMed < -0.12) {
        tempCol.lerp(humusCol, Math.min(1, (-nMed - 0.12) * 0.52));
      }
      const soilMask = THREE.MathUtils.smoothstep(nLarge * 0.65 + nMed * 0.35, 0.14, 0.66);
      if (soilMask > 0.01) {
        tempCol.lerp(soilPatchCol, soilMask * 0.58);
      }
      const strawMask = THREE.MathUtils.smoothstep(-nLarge * 0.5 + nFine * 0.5, 0.22, 0.72);
      if (strawMask > 0.01) {
        tempCol.lerp(dryStrawCol, strawMask * 0.44);
      }
      const rockFleck = THREE.MathUtils.smoothstep(nFine * 0.65 + nMed * 0.35, 0.36, 0.82);
      if (rockFleck > 0.01) {
        tempCol.lerp(screeCol, rockFleck * 0.64);
      }

      const graveZone =
        THREE.MathUtils.smoothstep(x, 102, 128) *
        (1 - THREE.MathUtils.smoothstep(Math.abs(z + 44), 38, 66));
      if (graveZone > 0.01) {
        const graveTint = tempCol.clone().set('#4b5258');
        tempCol.lerp(graveTint, graveZone * 0.8);
      }

      let riverDist = Infinity;
      for (let rs = 0; rs < HF_RIVER_SEGS.length; rs++) {
        const [ax, az, bx, bz] = HF_RIVER_SEGS[rs];
        const vx = bx - ax;
        const vz = bz - az;
        const lenSq = vx * vx + vz * vz;
        const tRaw = lenSq > 1e-6 ? ((x - ax) * vx + (z - az) * vz) / lenSq : 0;
        const tClamped = THREE.MathUtils.clamp(tRaw, 0, 1);
        let d = Math.hypot(x - (ax + vx * tClamped), z - (az + vz * tClamped));
        if (rs === HF_RIVER_SEGS.length - 1 && tRaw > 0.82) {
          d += THREE.MathUtils.smoothstep(tRaw, 0.82, 1.04) * 14.0;
        }
        if (d < riverDist) riverDist = d;
      }
      const springD = Math.hypot(x + 114, z + 123);
      if (springD < riverDist) riverDist = springD;
      if (riverDist < 19.5) {
        const wetBank = 1 - THREE.MathUtils.smoothstep(riverDist, 6.2, 19.5);
        const bedMix = tempCol.clone().set('#354444').lerp(pebbleCol, Math.max(0, nFine) * 0.65);
        tempCol.lerp(bedMix, wetBank * 0.9);
      }

      const chasmD = distToSegment2D(x, z, 42, -72, 54, -4);
      if (chasmD < 16) {
        const chasmTint = tempCol.clone().set('#4a5256');
        tempCol.lerp(chasmTint, (1 - THREE.MathUtils.smoothstep(chasmD, 4, 16)) * 0.72);
      }

      const dTrail = Math.min(
        closestOnPolyline2D(x, z, HF_BACKDROP_FOOTPATH).dist,
        closestOnPolyline2D(x, z, HF_SOUTH_ROAD).dist,
        closestOnPolyline2D(x, z, HF_NORTH_CAVE_ROAD).dist,
        closestOnPolyline2D(x, z, HF_EAST_GRAVE_ROAD).dist,
        closestOnPolyline2D(x, z, HF_WEST_CAMP_ROAD).dist,
        closestOnPolyline2D(x, z, HF_BOSS_TRAIL).dist,
      );
      if (dTrail < 8.4) {
        const edgeJitter = Math.sin(x * 0.25 + z * 0.19) * 0.55;
        const dd = dTrail + edgeJitter;
        const dirtA = 1 - THREE.MathUtils.smoothstep(dd, 3.2, 8.4);
        tempCol.lerp(dirtPathColor, dirtA * 0.88);
        if (dd < 4.9) {
          const stoneA = 1 - THREE.MathUtils.smoothstep(dd, 1.5, 4.9);
          tempCol.lerp(pathStone, stoneA * 0.68);
        }
      }

      const gatePlaza = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z - 169), 6, 15);
      if (gatePlaza > 0.01) tempCol.lerp(pathStone, gatePlaza * 0.78);
      const crossPlaza = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z - 56), 8, 18);
      if (crossPlaza > 0.01) tempCol.lerp(pathStone, crossPlaza * 0.72);
      const cavePlaza = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z + 146), 11, 24);
      if (cavePlaza > 0.01) tempCol.lerp(pathStone, cavePlaza * 0.82);
      const gravePlaza = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - 155, z + 52), 9, 20);
      if (gravePlaza > 0.01) tempCol.lerp(pathStone, gravePlaza * 0.7);
      const chapelPlaza = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - 146, z + 68), 10, 20);
      if (chapelPlaza > 0.01) tempCol.lerp(pathStone, chapelPlaza * 0.62);
      const shrinePlaza = 1 - THREE.MathUtils.smoothstep(Math.hypot(x + 56, z + 42), 7, 16);
      if (shrinePlaza > 0.01) tempCol.lerp(pathStone, shrinePlaza * 0.52);

      if (y > 16.5) {
        const rockT = THREE.MathUtils.smoothstep(y, 16.5, 34);
        tempCol.lerp(ridgeRock, rockT * 0.84);
      }
      if (y > 40) {
        const snowT = THREE.MathUtils.smoothstep(y, 40, 62);
        const snowCol = tempCol.clone().set('#dce8ee');
        tempCol.lerp(snowCol, snowT * 0.88);
      }
    } else if (biome === 'demon_cave') {
      const fissure = Math.abs(Math.sin(x * 0.16 + z * 0.11));
      if (fissure < 0.14) {
        tempCol.lerp(pathStone, (1 - fissure / 0.14) * 0.55);
      }
    } else if (biome === 'ghost_wasteland') {
      if (Math.abs(x) < 2.8 && z < 86 && z > -38) {
        const roadAlpha = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 1.2, 2.8);
        tempCol.lerp(pathStone, roadAlpha * 0.55);
      }
      const pharaohDist = Math.hypot(x - 60, z + 60);
      if (pharaohDist < 14) {
        const tAlpha = 1 - THREE.MathUtils.smoothstep(pharaohDist, 7, 14);
        tempCol.lerp(pathStone, tAlpha * 0.72);
      }
      if (x > 24 && z < -24 && x < 61 && z > -61) {
        const trailDist = Math.abs(x + z) * 0.7071;
        if (trailDist < 3.4) {
          const trailAlpha = 1 - THREE.MathUtils.smoothstep(trailDist, 1.2, 3.4);
          tempCol.lerp(pathStone, trailAlpha * 0.65);
        }
      }
    }

    if (dist > playableRadius + 2) {
      const rockAlpha = THREE.MathUtils.smoothstep(
        dist,
        playableRadius + 2,
        playableRadius + (biome === 'heaven_forest' ? 56 : 24),
      );
      tempCol.lerp(ridgeRock, rockAlpha * (biome === 'heaven_forest' ? 0.84 : 0.82));
    }

    let spX = 0;
    let spY = 0;
    let spZ = 0;
    let spW = 0;

    if (biome === 'village') {
      const path = getVillagePathBlend(x, z);
      spX = Math.max(spX, path.cobble);
      spY = Math.max(spY, path.dirt * 0.9);
      const meadowMottle = 0.5 + 0.5 * Math.sin(x * 0.085 + z * 0.072) * Math.cos(x * 0.054 - z * 0.091);
      spZ = THREE.MathUtils.clamp((meadowMottle - 0.36) * 1.4, 0, 0.85) * (1 - path.cobble);
      if (z > -40 && z < 96) {
        const riverCx = getStaminaRiverCenterX(z);
        const halfRiverW = z < -28 ? 4.8 : 3.85;
        const rDx = Math.abs(x - riverCx);
        if (rDx < halfRiverW + 2.8) {
          const bankW = 1 - THREE.MathUtils.smoothstep(rDx, halfRiverW * 0.45, halfRiverW + 2.5);
          spW = Math.max(spW, bankW);
        }
      }
    } else if (biome === 'heaven_forest') {
      const nLarge = Math.sin(x * 0.048 + z * 0.036) * 0.5 + Math.cos(x * 0.031 - z * 0.052) * 0.5;
      const nMed = Math.sin(x * 0.14 + z * 0.09) * 0.5 + Math.cos(x * 0.21 - z * 0.17) * 0.5;
      const nFine = Math.sin(x * 0.42 - z * 0.35) * 0.5 + Math.cos(x * 0.37 + z * 0.49) * 0.5;
      const dryMask = THREE.MathUtils.smoothstep(-nLarge * 0.5 + nFine * 0.5, 0.18, 0.72);
      const mossForestMask = THREE.MathUtils.smoothstep(-nMed * 0.55 + nLarge * 0.45, -0.1, 0.65);

      spY = Math.max(spY, dryMask * 0.72);
      spZ = Math.max(spZ, mossForestMask * 0.85 + outerFactor * 0.55);

      const dTrail = Math.min(
        closestOnPolyline2D(x, z, HF_BACKDROP_FOOTPATH).dist,
        closestOnPolyline2D(x, z, HF_SOUTH_ROAD).dist,
        closestOnPolyline2D(x, z, HF_NORTH_CAVE_ROAD).dist,
        closestOnPolyline2D(x, z, HF_EAST_GRAVE_ROAD).dist,
        closestOnPolyline2D(x, z, HF_WEST_CAMP_ROAD).dist,
        closestOnPolyline2D(x, z, HF_BOSS_TRAIL).dist,
      );
      if (dTrail < 8.4) {
        const edgeJitter = Math.sin(x * 0.25 + z * 0.19) * 0.55;
        const dd = dTrail + edgeJitter;
        const dirtA = 1 - THREE.MathUtils.smoothstep(dd, 3.0, 8.4);
        spY = Math.max(spY, dirtA * 0.92);
        if (dd < 4.9) {
          const stoneA = 1 - THREE.MathUtils.smoothstep(dd, 1.4, 4.9);
          spX = Math.max(spX, stoneA * 0.92);
        }
      }
      const pWeight = Math.max(
        1 - THREE.MathUtils.smoothstep(Math.hypot(x, z - 169), 6, 15),
        1 - THREE.MathUtils.smoothstep(Math.hypot(x, z - 56), 8, 18),
        1 - THREE.MathUtils.smoothstep(Math.hypot(x, z + 146), 11, 24),
        1 - THREE.MathUtils.smoothstep(Math.hypot(x - 155, z + 52), 9, 20),
        1 - THREE.MathUtils.smoothstep(Math.hypot(x - 146, z + 68), 10, 20),
        1 - THREE.MathUtils.smoothstep(Math.hypot(x + 56, z + 42), 7, 16),
      );
      spX = Math.max(spX, pWeight * 0.92);

      let riverDist = Infinity;
      for (let rs = 0; rs < HF_RIVER_SEGS.length; rs++) {
        const [ax, az, bx, bz] = HF_RIVER_SEGS[rs];
        const vx = bx - ax;
        const vz = bz - az;
        const lenSq = vx * vx + vz * vz;
        const tRaw = lenSq > 1e-6 ? ((x - ax) * vx + (z - az) * vz) / lenSq : 0;
        const tClamped = THREE.MathUtils.clamp(tRaw, 0, 1);
        let d = Math.hypot(x - (ax + vx * tClamped), z - (az + vz * tClamped));
        if (rs === HF_RIVER_SEGS.length - 1 && tRaw > 0.82) {
          d += THREE.MathUtils.smoothstep(tRaw, 0.82, 1.04) * 14.0;
        }
        if (d < riverDist) riverDist = d;
      }
      const springD = Math.hypot(x + 114, z + 123);
      if (springD < riverDist) riverDist = springD;
      if (riverDist < 19.5) {
        spW = Math.max(spW, 1 - THREE.MathUtils.smoothstep(riverDist, 6.2, 19.5));
      }
    } else if (biome === 'demon_cave') {
      const fissure = Math.abs(Math.sin(x * 0.16 + z * 0.11));
      const ashNoise = 0.5 + 0.5 * Math.cos(x * 0.09 - z * 0.13);
      const trailCave = 1 - THREE.MathUtils.smoothstep(Math.abs(x - Math.sin(z * 0.06) * 8), 2.5, 7.5);
      spX = trailCave * 0.9;
      spY = fissure < 0.18 ? (1 - fissure / 0.18) * 0.82 : 0;
      spZ = THREE.MathUtils.smoothstep(Math.sin(x * 0.12 + z * 0.17), 0.25, 0.85) * 0.72;
      spW = ashNoise * 0.75;
    } else if (biome === 'ghost_wasteland') {
      const mainRoad = Math.abs(x) < 3.4 && z < 88 && z > -42 ? 1 - THREE.MathUtils.smoothstep(Math.abs(x), 1.4, 3.4) : 0;
      const altarDisc = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - 60, z + 60), 6.5, 14);
      const diagTrail =
        x > 22 && z < -22 && x < 62 && z > -62
          ? 1 - THREE.MathUtils.smoothstep(Math.abs(x + z) * 0.7071, 1.4, 3.8)
          : 0;
      spX = Math.max(mainRoad, diagTrail) * 0.92;
      spW = altarDisc * 0.95;
      spY = THREE.MathUtils.smoothstep(Math.sin(x * 0.08 + z * 0.09), -0.1, 0.65) * 0.68;
      spZ = THREE.MathUtils.smoothstep(Math.cos(x * 0.11 - z * 0.07), 0.0, 0.72) * 0.75 * (1 - spX);
    }

    splat[i * 4] = THREE.MathUtils.clamp(spX, 0, 1);
    splat[i * 4 + 1] = THREE.MathUtils.clamp(spY, 0, 1);
    splat[i * 4 + 2] = THREE.MathUtils.clamp(spZ, 0, 1);
    splat[i * 4 + 3] = THREE.MathUtils.clamp(spW, 0, 1);

    colors[i * 3] = tempCol.r;
    colors[i * 3 + 1] = tempCol.g;
    colors[i * 3 + 2] = tempCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSplat', new THREE.BufferAttribute(splat, 4));
  geo.computeVertexNormals();

  if (biome === 'heaven_forest') {
    const nrm = geo.attributes.normal;
    const colAttr = geo.attributes.color;
    const cliffGranite = new THREE.Color('#5a605e');
    const mossyLedge = new THREE.Color('#4d6148');
    for (let i = 0; i < pos.count; i++) {
      const ny = nrm.getY(i);
      const y = pos.getY(i);
      if (ny < 0.9) {
        const slopeT = THREE.MathUtils.smoothstep(0.9 - ny, 0.04, 0.32);
        const strata = 0.88 + 0.12 * Math.sin(y * 0.85 + pos.getX(i) * 0.08);
        tempCol.setRGB(colAttr.getX(i), colAttr.getY(i), colAttr.getZ(i));
        tempCol.lerp(ny > 0.72 ? mossyLedge : cliffGranite, slopeT * 0.84);
        tempCol.multiplyScalar(strata);
        colAttr.setXYZ(i, tempCol.r, tempCol.g, tempCol.b);
      }
    }
    colAttr.needsUpdate = true;
  }

  const tileSet =
    biome === 'village'
      ? {
          base: 'grass_clover.jpg',
          road: 'cobble_moss.jpg',
          dirt: 'flagstone_dirt.jpg',
          alt: 'grass_wildflower.jpg',
          bank: 'river_pebble.jpg',
          freq: 0.145,
        }
      : biome === 'heaven_forest'
        ? {
            base: 'grass_clover.jpg',
            road: 'cobble_moss.jpg',
            dirt: 'grass_dry.jpg',
            alt: 'forest_moss.jpg',
            bank: 'river_pebble.jpg',
            freq: 0.125,
          }
        : biome === 'demon_cave'
          ? {
              base: 'cave_rock.jpg',
              road: 'dungeon_stone.jpg',
              dirt: 'lava_basalt.jpg',
              alt: 'cave_ore.jpg',
              bank: 'scorched_ash.jpg',
              freq: 0.15,
            }
          : biome === 'ghost_wasteland'
            ? {
                base: 'soil_cracked.jpg',
                road: 'road_brick.jpg',
                dirt: 'scorched_ash.jpg',
                alt: 'grass_dry.jpg',
                bank: 'arcane_rune.jpg',
                freq: 0.14,
              }
            : {
                base: 'ashlar_tile.jpg',
                road: 'dungeon_stone.jpg',
                dirt: 'soil_cracked.jpg',
                alt: 'cave_rock.jpg',
                bank: 'scorched_ash.jpg',
                freq: 0.15,
              };

  const texBase = loadTerrainTileTexture(tileSet.base, 1, 1);
  const texRoad = loadTerrainTileTexture(tileSet.road, 1, 1);
  const texDirt = loadTerrainTileTexture(tileSet.dirt, 1, 1);
  const texAlt = loadTerrainTileTexture(tileSet.alt, 1, 1);
  const texBank = loadTerrainTileTexture(tileSet.bank, 1, 1);
  const texCliff = loadTerrainTileTexture('cave_rock.jpg', 1, 1);

  const useStoneBase = biome === 'demon_cave' || biome === 'pharaoh_temple' || biome === 'demon_dungeon';
  const mat = new THREE.MeshStandardMaterial({
    map: texBase,
    bumpMap: useStoneBase ? textures.stoneRockBump : textures.grassBump,
    bumpScale:
      biome === 'demon_cave'
        ? 0.48
        : biome === 'pharaoh_temple'
          ? 0.24
          : biome === 'demon_dungeon'
            ? 0.28
            : biome === 'heaven_forest'
              ? 0.72
              : 0.36,
    roughnessMap: useStoneBase ? textures.stoneRockRoughness : textures.grassRoughness,
    roughness: useStoneBase ? 0.9 : 0.88,
    metalness: useStoneBase ? 0.06 : 0.02,
    vertexColors: true,
  });

  const isGhostBiome = biome === 'ghost_wasteland' ? 1.0 : 0.0;
  const outdoorCliffEnabled =
    biome === 'village' || biome === 'heaven_forest' || biome === 'demon_cave' || biome === 'ghost_wasteland'
      ? 1.0
      : 0.0;
  const hasSnowCap = biome === 'heaven_forest' ? 1.0 : 0.0;
  mat.customProgramCacheKey = () => `terrain-triplanar-v2-${biome}-${Math.round(playableRadius)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTexRoad = { value: texRoad };
    shader.uniforms.uTexDirt = { value: texDirt };
    shader.uniforms.uTexAlt = { value: texAlt };
    shader.uniforms.uTexBank = { value: texBank };
    shader.uniforms.uTexCliff = { value: texCliff };
    shader.uniforms.uTileFreq = { value: tileSet.freq };
    shader.uniforms.uPlayableRadius = { value: playableRadius };
    shader.uniforms.uOutdoorCliff = { value: outdoorCliffEnabled };
    shader.uniforms.uHasSnowCap = { value: hasSnowCap };
    shader.uniforms.uGhostTint = { value: isGhostBiome };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aSplat;
        varying vec4 vTerrainSplat;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrainSplat = aSplat;
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uTexRoad;
        uniform sampler2D uTexDirt;
        uniform sampler2D uTexAlt;
        uniform sampler2D uTexBank;
        uniform sampler2D uTexCliff;
        uniform float uTileFreq;
        uniform float uPlayableRadius;
        uniform float uOutdoorCliff;
        uniform float uHasSnowCap;
        uniform float uGhostTint;
        varying vec4 vTerrainSplat;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;

        vec3 sampleTriplanarRock(sampler2D tex, vec3 wp, vec3 nrm, float scale) {
          vec3 w = abs(normalize(nrm));
          w = pow(w, vec3(4.0));
          w /= max(w.x + w.y + w.z, 0.0001);
          vec2 uvX = wp.zy * scale;
          vec2 uvY = wp.xz * scale;
          vec2 uvZ = wp.xy * scale;
          vec3 cx = texture2D(tex, uvX).rgb;
          vec3 cy = texture2D(tex, uvY).rgb;
          vec3 cz = texture2D(tex, uvZ).rgb;
          return cx * w.x + cy * w.y + cz * w.z;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec2 tUvA = vTerrainWorldPos.xz * uTileFreq;
        vec2 tUvB = vec2(tUvA.x * 0.78 - tUvA.y * 0.22, tUvA.y * 0.78 + tUvA.x * 0.22) * 0.62;
        vec3 baseA = texture2D(map, tUvA).rgb;
        vec3 baseB = texture2D(map, tUvB).rgb;
        vec3 colBase = mix(baseA, baseB, 0.35);
        vec3 colRoad = texture2D(uTexRoad, tUvA * 1.15).rgb;
        vec3 colDirt = texture2D(uTexDirt, tUvA * 0.95).rgb;
        vec3 colAlt = texture2D(uTexAlt, tUvA * 1.05).rgb;
        vec3 colBank = texture2D(uTexBank, tUvA * 1.1).rgb;

        float edgeN = sin(vTerrainWorldPos.x * 0.58 + vTerrainWorldPos.z * 0.47) * 0.11
                    + cos(vTerrainWorldPos.x * 1.13 - vTerrainWorldPos.z * 0.89) * 0.06;
        float wAlt = clamp(vTerrainSplat.z + edgeN * 0.55, 0.0, 1.0);
        float wBank = smoothstep(0.12, 0.78, vTerrainSplat.w + edgeN * 0.5);
        float wDirt = smoothstep(0.1, 0.72, vTerrainSplat.y + edgeN * 0.65);
        float wRoad = smoothstep(0.14, 0.68, vTerrainSplat.x + edgeN * 0.45);

        vec3 splatRgb = mix(colBase, colAlt, wAlt);
        splatRgb = mix(splatRgb, colBank, wBank);
        splatRgb = mix(splatRgb, colDirt, wDirt);
        splatRgb = mix(splatRgb, colRoad, wRoad);

        if (uOutdoorCliff > 0.5) {
          vec3 wn = normalize(vTerrainWorldNormal);
          float slope = 1.0 - clamp(wn.y, 0.0, 1.0);
          float rimDist = length(vTerrainWorldPos.xz);
          float slopeMask = smoothstep(0.08, 0.34, slope);
          float rimMask = smoothstep(uPlayableRadius - 1.5, uPlayableRadius + 18.0, rimDist);
          float elevMask = smoothstep(14.5, 28.0, vTerrainWorldPos.y) * (1.0 - wRoad * 0.85);
          float cliffMask = clamp(max(slopeMask, max(rimMask * 0.92, elevMask * 0.88)) * (1.0 - wRoad * 0.75), 0.0, 1.0);

          if (cliffMask > 0.005) {
            vec3 rotPos = vec3(
              vTerrainWorldPos.x * 0.866 - vTerrainWorldPos.z * 0.5,
              vTerrainWorldPos.y,
              vTerrainWorldPos.x * 0.5 + vTerrainWorldPos.z * 0.866
            );
            vec3 rockMacro = sampleTriplanarRock(uTexCliff, vTerrainWorldPos, wn, 0.036);
            vec3 rockDetail = sampleTriplanarRock(uTexCliff, rotPos, wn, 0.082);
            vec3 cliffCol = mix(rockMacro, rockDetail, 0.44);
            float strata = 0.88 + 0.12 * sin(vTerrainWorldPos.y * 0.48 + vTerrainWorldPos.x * 0.04 + vTerrainWorldPos.z * 0.035);
            cliffCol *= strata;
            cliffCol *= vec3(1.06, 1.05, 1.02);
            if (uHasSnowCap > 0.5) {
              float snowNoise = sin(vTerrainWorldPos.x * 0.06 + vTerrainWorldPos.z * 0.05) * 3.5;
              float snowCap = smoothstep(38.0 + snowNoise, 54.0 + snowNoise, vTerrainWorldPos.y) * smoothstep(0.25, 0.75, wn.y + 0.28);
              cliffCol = mix(cliffCol, vec3(0.88, 0.92, 0.95), snowCap * 0.82);
            }
            splatRgb = mix(splatRgb, cliffCol, cliffMask);
          }
        }

        if (uGhostTint > 0.5) {
          splatRgb *= vec3(0.84, 0.80, 0.96);
        }
        diffuseColor.rgb = splatRgb;`,
      )
      .replace(
        '#include <color_fragment>',
        `#if defined( USE_COLOR_ALPHA )
          diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb * 1.48, 0.34);
          diffuseColor.a *= vColor.a;
        #elif defined( USE_COLOR )
          diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb * 1.48, 0.34);
        #endif`,
      );
  };

  const terrain = new THREE.Mesh(geo, mat);
  if (biome === 'pharaoh_temple') {
    terrain.position.y = -46;
  } else if (biome === 'demon_dungeon') {
    terrain.position.y = -24;
    terrain.visible = false;
  }
  terrain.receiveShadow = true;
  terrain.name = `Terrain_${biome}`;
  return terrain;
}

export interface GrassTelemetry {
  enabled: boolean;
  totalTufts: number;
  visibleTufts: number;
  nearTufts: number;
  farTufts: number;
  culledTufts: number;
  visibleChunks: number;
  totalChunks: number;
  grassDrawCalls: number;
  grassTriangles: number;
  cullDistanceM: number;
  lodDistanceM: number;
}

export interface GrassFieldHandle {
  group: THREE.Group;
  flowersMesh: THREE.InstancedMesh;
  setQuality: (quality: QualityLevel) => void;
  setCullDistance: (meters: number) => void;
  setLodDistance: (meters: number) => void;
  setEnabled: (enabled: boolean) => void;
  getStats: () => GrassTelemetry;
  update: (
    dt: number,
    playerPos: THREE.Vector3,
    monsterPos: THREE.Vector3 | null,
    slashPulse: number,
    camera: THREE.Camera,
    freezeScenery?: boolean,
  ) => void;
  dispose: () => void;
}

export function createInstancedGrassField(
  isMobile = false,
  biome: MapBiome = 'heaven_forest',
): GrassFieldHandle {
  // Geometric polygon grass blades and floating flower crosses are disabled on all maps and quality presets.
  // Ground detail comes from blended high-resolution meadow textures instead.
  const group = new THREE.Group();
  group.name = `GrassField_${biome}`;
  group.visible = false;

  const emptyGeo = new THREE.BufferGeometry();
  const emptyMat = new THREE.MeshBasicMaterial({ visible: false });
  const flowersMesh = new THREE.InstancedMesh(emptyGeo, emptyMat, 1);
  flowersMesh.count = 0;
  flowersMesh.visible = false;
  flowersMesh.castShadow = false;
  flowersMesh.receiveShadow = false;

  let cullDistanceM = isMobile ? 28 : 38;
  let lodDistanceM = isMobile ? 13 : 17;

  return {
    group,
    flowersMesh,
    setQuality: (_quality: QualityLevel) => {
      group.visible = false;
      flowersMesh.visible = false;
    },
    setCullDistance: (meters: number) => {
      cullDistanceM = THREE.MathUtils.clamp(meters, 18, 80);
    },
    setLodDistance: (meters: number) => {
      lodDistanceM = THREE.MathUtils.clamp(meters, 8, 45);
    },
    setEnabled: (_enabled: boolean) => {
      group.visible = false;
      flowersMesh.visible = false;
    },
    getStats: () => ({
      enabled: false,
      totalTufts: 0,
      visibleTufts: 0,
      nearTufts: 0,
      farTufts: 0,
      culledTufts: 0,
      visibleChunks: 0,
      totalChunks: 0,
      grassDrawCalls: 0,
      grassTriangles: 0,
      cullDistanceM: Math.round(cullDistanceM),
      lodDistanceM: Math.round(lodDistanceM),
    }),
    update: (
      _dt: number,
      _playerPos: THREE.Vector3,
      _monsterPos: THREE.Vector3 | null,
      _slashPulse: number,
      _camera: THREE.Camera,
      _freezeScenery = false,
    ) => {
      // No polygon grass to update.
    },
    dispose: () => {
      emptyGeo.dispose();
      emptyMat.dispose();
    },
  };
}
