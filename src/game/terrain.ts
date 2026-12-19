import * as THREE from 'three';
import type { MapBiome } from './mapData';
import type { QualityLevel } from './settings';
import type { ProceduralTexturePack } from './textures';

export const PLAYABLE_RADIUS = 84;
export const TERRAIN_SIZE = 340;

/**
 * Deterministic multi-octave terrain height function.
 * Keeps the central spawning clearing gentle while raising hills toward the perimeter.
 */
export function groundHeightAt(x: number, z: number, biome: MapBiome = 'heaven_forest'): number {
  if (biome === 'pharaoh_temple' || biome === 'demon_dungeon') {
    return 0;
  }

  const dist = Math.hypot(x, z);

  if (biome === 'village') {
    const wave = Math.sin(x * 0.03) * Math.cos(z * 0.03) * 0.65;
    const flatCenter = THREE.MathUtils.smoothstep(dist, 24, 52);
    let h = wave * flatCenter;
    if (dist > 64) {
      const rim = (dist - 64) / 22;
      h += Math.min(rim * rim * 11, 20);
    }
    return h;
  }

  if (biome === 'demon_cave') {
    const rough = Math.sin(x * 0.065) * Math.cos(z * 0.065) * 0.55 + Math.sin((x - z) * 0.14) * 0.16;
    const centerBlend = THREE.MathUtils.smoothstep(dist, 12, 36);
    let h = rough * (0.2 + 0.8 * centerBlend);
    if (dist > 62) {
      const rim = (dist - 62) / 18;
      h += Math.min(rim * rim * 16, 26);
    }
    return h;
  }

  // Broad rolling hills for heaven_forest & ghost_wasteland
  const wave1 = Math.sin(x * 0.032) * Math.cos(z * 0.028) * 1.45;
  const wave2 = Math.sin(x * 0.075 + 1.2) * Math.sin(z * 0.068 - 0.5) * 0.48;
  const wave3 = Math.cos((x + z) * 0.14) * 0.14;

  const clearingBlend = THREE.MathUtils.smoothstep(dist, 8, 34);
  let h = (wave1 + wave2 + wave3) * (0.22 + 0.78 * clearingBlend);

  if (biome === 'heaven_forest') {
    const shrineDist = Math.hypot(x, z + 34);
    if (shrineDist < 12) {
      h += THREE.MathUtils.smoothstep(12 - shrineDist, 0, 8) * 0.75;
    }

    // Smoothly grade the Demon Cave terrace (-56, -56) and its SE approach road so stone pavers sit flush without floating
    const caveDist = Math.hypot(x + 56, z + 56);
    if (caveDist < 18) {
      const shelfFlatten = 1 - THREE.MathUtils.smoothstep(caveDist, 7, 18);
      h = THREE.MathUtils.lerp(h, 0.72, shelfFlatten * 0.92);
    }
    const caveU = (x + 56 + (z + 56)) * 0.7071;
    const caveV = Math.abs(x + 56 - (z + 56)) * 0.7071;
    if (caveU >= -6 && caveU <= 23 && caveV < 11) {
      const roadBlendV = 1 - THREE.MathUtils.smoothstep(caveV, 4.2, 11);
      const roadBlendU =
        caveU < 0
          ? 1 - THREE.MathUtils.smoothstep(-caveU, 1, 6)
          : 1 - THREE.MathUtils.smoothstep(caveU, 13, 23);
      const roadTarget = THREE.MathUtils.lerp(0.72, h, THREE.MathUtils.smoothstep(caveU, 8, 23));
      h = THREE.MathUtils.lerp(h, roadTarget, roadBlendV * roadBlendU * 0.9);
    }

    // Smoothly grade the Graveyard entrance (54, -54) and its SW approach corridor
    const graveDist = Math.hypot(x - 54, z + 54);
    if (graveDist < 15) {
      const graveFlatten = 1 - THREE.MathUtils.smoothstep(graveDist, 6, 15);
      h = THREE.MathUtils.lerp(h, 0.45, graveFlatten * 0.88);
    }

    // Mountain ridge rising directly behind the cave mouth toward NW (-X, -Z)
    const nwDiag = (-x - z) * 0.7071; // distance along NW diagonal from (0,0)
    const nwPerp = Math.abs(x - z) * 0.7071;
    if (nwDiag > 82 && nwPerp < 28) {
      const ridgeRise = Math.min(1, (nwDiag - 82) / 22);
      const flankFalloff = 1 - THREE.MathUtils.smoothstep(nwPerp, 10, 28);
      h += ridgeRise * ridgeRise * 16.5 * flankFalloff;
    }
  } else if (biome === 'ghost_wasteland') {
    // Smoothly grade the Pharaoh Temple entrance terrace at NE corner (58, -58) and SW approach trail
    const pharaohDist = Math.hypot(x - 58, z + 58);
    if (pharaohDist < 17) {
      const shelfFlatten = 1 - THREE.MathUtils.smoothstep(pharaohDist, 7.5, 17);
      h = THREE.MathUtils.lerp(h, 0.55, shelfFlatten * 0.92);
    }
    const phU = (58 - x + (z + 58)) * 0.7071;
    const phV = Math.abs(x + z) * 0.7071;
    if (phU >= 0 && phU <= 34 && phV < 8.5) {
      const roadBlendV = 1 - THREE.MathUtils.smoothstep(phV, 2.8, 8.5);
      const roadBlendU = 1 - THREE.MathUtils.smoothstep(phU, 18, 34);
      const roadTarget = THREE.MathUtils.lerp(0.55, h, THREE.MathUtils.smoothstep(phU, 10, 34));
      h = THREE.MathUtils.lerp(h, roadTarget, roadBlendV * roadBlendU * 0.9);
    }
  }

  if (dist > PLAYABLE_RADIUS - 2) {
    const rim = (dist - (PLAYABLE_RADIUS - 2)) / 24;
    const ridgeNoise = 0.7 + 0.3 * Math.sin(Math.atan2(z, x) * 7 + dist * 0.06);
    h += Math.min(rim * rim * 14, 24) * ridgeNoise;
  }

  return h;
}

export type GroundSurfaceType = 'stone' | 'grass';

function distToSegment2D(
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
  const t = THREE.MathUtils.clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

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
  // Main North Cobble Avenue toward Warp Portal (0, -32)
  { ax: 0, az: -10.5, bx: 0, bz: -33.5, cobbleHalfWidth: 2.55, dirtHalfWidth: 4.1, stoneDensity: 1.0 },
  // Main South Cobble & Dirt Avenue toward Crystal Mine Yard (0, 48)
  { ax: 0, az: 10.5, bx: 0, bz: 46.5, cobbleHalfWidth: 2.35, dirtHalfWidth: 3.9, stoneDensity: 0.92 },
  // West-South branch to Tavern / Inn (-18, 12)
  { ax: -7.5, az: 7.5, bx: -16.8, bz: 12.0, cobbleHalfWidth: 1.45, dirtHalfWidth: 2.85, stoneDensity: 0.72 },
  // East-South branch to Armory (19, 10)
  { ax: 7.5, az: 6.5, bx: 17.6, bz: 10.0, cobbleHalfWidth: 1.45, dirtHalfWidth: 2.85, stoneDensity: 0.72 },
  // West-North branch to Guard Barracks (-20, -12)
  { ax: -6.5, az: -9.0, bx: -18.8, bz: -12.0, cobbleHalfWidth: 1.4, dirtHalfWidth: 2.8, stoneDensity: 0.7 },
  // East-North branch to Herbalist (20, -12)
  { ax: 6.5, az: -9.0, bx: 18.8, bz: -12.0, cobbleHalfWidth: 1.4, dirtHalfWidth: 2.8, stoneDensity: 0.7 },
  // Southwest lane to Blacksmith (-24, 26)
  { ax: -1.8, az: 21.5, bx: -22.2, bz: 26.0, cobbleHalfWidth: 1.3, dirtHalfWidth: 2.75, stoneDensity: 0.62 },
  // Southeast lane to Adventurer Cottage (24, 25)
  { ax: 1.8, az: 20.5, bx: 22.2, bz: 25.0, cobbleHalfWidth: 1.3, dirtHalfWidth: 2.75, stoneDensity: 0.62 },
];

export const VILLAGE_HOUSE_YARDS: ReadonlyArray<{ x: number; z: number; radius: number }> = [
  { x: -18, z: 12, radius: 5.6 },
  { x: 19, z: 10, radius: 5.4 },
  { x: -20, z: -12, radius: 5.5 },
  { x: 20, z: -12, radius: 5.5 },
  { x: -24, z: 26, radius: 5.6 },
  { x: 24, z: 25, radius: 5.4 },
];

/**
 * Computes natural cobblestone and packed-dirt path weights across Stamina Village
 * for terrain shading, footstep audio, and clean grass/wildflower borders.
 */
export function getVillagePathBlend(x: number, z: number): { cobble: number; dirt: number } {
  const edgeNoise = Math.sin(x * 0.42 + z * 0.27) * 0.28 + Math.cos(x * 0.21 - z * 0.49) * 0.18;
  const distCenter = Math.hypot(x, z);

  let cobble = 1 - THREE.MathUtils.smoothstep(distCenter + edgeNoise, 10.6, 13.4);
  let dirt = 1 - THREE.MathUtils.smoothstep(distCenter + edgeNoise, 12.2, 15.8);

  // North Portal Stone Forecourt & South Mine Dirt Yard
  const northPortalDist = Math.hypot(x, z + 32);
  cobble = Math.max(cobble, (1 - THREE.MathUtils.smoothstep(northPortalDist + edgeNoise * 0.7, 4.4, 6.8)) * 0.92);
  dirt = Math.max(dirt, 1 - THREE.MathUtils.smoothstep(northPortalDist + edgeNoise, 5.8, 8.6));

  const mineYardDist = Math.hypot(x, z - 48);
  dirt = Math.max(dirt, 1 - THREE.MathUtils.smoothstep(mineYardDist + edgeNoise, 7.0, 12.0));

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
    if (Math.hypot(x, z + 34) < 7.5) return 'stone';
    if (Math.hypot(x + 56, z + 56) < 12.0 || Math.hypot(x - 54, z + 54) < 9.5) return 'stone';
    const pathCurveX = Math.sin(z * 0.12) * 3.5;
    if (z < 44 && z > -42 && Math.abs(x - pathCurveX) < 2.6) {
      return 'stone';
    }
    if (x < -4 && z < -14 && x > -59 && z > -59) {
      const t = THREE.MathUtils.clamp((-x - 6) / 50, 0, 1);
      const lineZ = -24 - t * 32;
      if (Math.abs(z - lineZ) < 2.9) return 'stone';
    }
    if (x > 4 && z < -14 && x < 57 && z > -57) {
      const t = THREE.MathUtils.clamp((x - 6) / 48, 0, 1);
      const lineZ = -24 - t * 30;
      if (Math.abs(z - lineZ) < 2.8) return 'stone';
    }
    return 'grass';
  }

  if (biome === 'ghost_wasteland') {
    if (Math.abs(x) < 2.5 && z < 40 && z > -38) return 'stone';
    if (Math.hypot(x - 58, z + 58) < 12.5) return 'stone';
    if (x > 24 && z < -24 && x < 59 && z > -59 && Math.abs(x + z) * 0.7071 < 3.0) return 'stone';
    return 'grass';
  }

  return 'grass';
}

export function createTerrainMesh(
  textures: ProceduralTexturePack,
  biome: MapBiome = 'heaven_forest',
  playableRadius = PLAYABLE_RADIUS,
): THREE.Mesh {
  const segments = 120;
  const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tempCol = new THREE.Color();

  const meadowColor = new THREE.Color(
    biome === 'village'
      ? '#6b9452'
      : biome === 'demon_cave'
        ? '#261b22'
        : biome === 'ghost_wasteland'
          ? '#3b3949'
          : biome === 'pharaoh_temple'
            ? '#120f0c'
            : '#6f9956',
  );
  const sunlitGrass = new THREE.Color(
    biome === 'village'
      ? '#88ad62'
      : biome === 'demon_cave'
        ? '#452229'
        : biome === 'ghost_wasteland'
          ? '#4e4866'
          : biome === 'pharaoh_temple'
            ? '#1c1611'
            : '#8cb365',
  );
  const forestMoss = new THREE.Color(
    biome === 'village'
      ? '#486c3f'
      : biome === 'demon_cave'
        ? '#1a1218'
        : biome === 'ghost_wasteland'
          ? '#262433'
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
        ? '#5b2322'
        : biome === 'ghost_wasteland'
          ? '#524e5e'
          : biome === 'pharaoh_temple'
            ? '#9a8769'
            : '#9e9583',
  );
  const ridgeRock = new THREE.Color(
    biome === 'demon_cave'
      ? '#161116'
      : biome === 'ghost_wasteland'
        ? '#23202d'
        : biome === 'pharaoh_temple'
          ? '#090807'
          : '#5c6660',
  );

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeightAt(x, z, biome);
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
      const pathCurveX = Math.sin(z * 0.12) * 3.5;
      const distToNorthPath = z < 44 && z > -42 ? Math.abs(x - pathCurveX) : 999;
      if (distToNorthPath < 3.0) {
        const pathAlpha = 1 - THREE.MathUtils.smoothstep(distToNorthPath, 1.0, 3.0);
        tempCol.lerp(pathStone, pathAlpha * 0.68);
      }
      // Clear stone trail branching NW toward the Mountain Cave (-56, -56)
      if (x < -4 && z < -14 && x > -59 && z > -59) {
        const t = THREE.MathUtils.clamp((-x - 6) / 50, 0, 1);
        const lineZ = -24 - t * 32;
        const distCaveTrail = Math.abs(z - lineZ);
        if (distCaveTrail < 3.4) {
          const trailAlpha = 1 - THREE.MathUtils.smoothstep(distCaveTrail, 1.2, 3.4);
          tempCol.lerp(pathStone, trailAlpha * 0.78);
        }
      }
      // Clear stone trail branching NE toward the Deep Forest Graveyard (54, -54)
      if (x > 4 && z < -14 && x < 57 && z > -57) {
        const t = THREE.MathUtils.clamp((x - 6) / 48, 0, 1);
        const lineZ = -24 - t * 30;
        const distGraveTrail = Math.abs(z - lineZ);
        if (distGraveTrail < 3.2) {
          const trailAlpha = 1 - THREE.MathUtils.smoothstep(distGraveTrail, 1.1, 3.2);
          tempCol.lerp(pathStone, trailAlpha * 0.72);
        }
      }
    } else if (biome === 'demon_cave') {
      const fissure = Math.abs(Math.sin(x * 0.16 + z * 0.11));
      if (fissure < 0.14) {
        tempCol.lerp(pathStone, (1 - fissure / 0.14) * 0.55);
      }
    } else if (biome === 'ghost_wasteland') {
      if (Math.abs(x) < 2.8 && z < 40 && z > -38) {
        const roadAlpha = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 1.2, 2.8);
        tempCol.lerp(pathStone, roadAlpha * 0.55);
      }
      const pharaohDist = Math.hypot(x - 58, z + 58);
      if (pharaohDist < 14) {
        const tAlpha = 1 - THREE.MathUtils.smoothstep(pharaohDist, 7, 14);
        tempCol.lerp(pathStone, tAlpha * 0.72);
      }
      if (x > 24 && z < -24 && x < 59 && z > -59) {
        const trailDist = Math.abs(x + z) * 0.7071;
        if (trailDist < 3.4) {
          const trailAlpha = 1 - THREE.MathUtils.smoothstep(trailDist, 1.2, 3.4);
          tempCol.lerp(pathStone, trailAlpha * 0.65);
        }
      }
    }

    if (dist > playableRadius + 2) {
      const rockAlpha = THREE.MathUtils.smoothstep(dist, playableRadius + 2, playableRadius + 24);
      tempCol.lerp(ridgeRock, rockAlpha * 0.82);
    }

    colors[i * 3] = tempCol.r;
    colors[i * 3 + 1] = tempCol.g;
    colors[i * 3 + 2] = tempCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const useStoneBase = biome === 'demon_cave' || biome === 'pharaoh_temple' || biome === 'demon_dungeon';
  const mat = new THREE.MeshStandardMaterial({
    map: useStoneBase ? textures.stoneRockColor : textures.grassColor,
    bumpMap: useStoneBase ? textures.stoneRockBump : textures.grassBump,
    bumpScale: biome === 'demon_cave' ? 0.56 : biome === 'pharaoh_temple' ? 0.28 : biome === 'demon_dungeon' ? 0.35 : 0.46,
    roughnessMap: useStoneBase ? textures.stoneRockRoughness : textures.grassRoughness,
    roughness: useStoneBase ? 0.9 : 0.88,
    metalness: useStoneBase ? 0.08 : 0.02,
    vertexColors: true,
  });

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

function buildGrassTuftGeometry(
  bladeConfigs: ReadonlyArray<{
    angle: number;
    lean: number;
    h: number;
    w: number;
    ox: number;
    oz: number;
  }>,
  segs: number,
): THREE.BufferGeometry {
  const bladePositions: number[] = [];
  const bladeNormals: number[] = [];
  const bladeColors: number[] = [];
  const bladeIndices: number[] = [];

  let vOffset = 0;
  for (const b of bladeConfigs) {
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      // Graceful botanical arch: rises softly then droops naturally at the tip (no rigid spikes)
      const y = Math.sin(t * Math.PI * 0.52) * b.h;
      const halfW = b.w * Math.pow(1 - t, 0.86) * 0.5;
      const curve = Math.pow(t, 1.85) * b.lean;

      // Soft earthy root-to-tip AO gradient matching realistic meadow grass
      const r = THREE.MathUtils.lerp(0.22, 0.72, Math.pow(t, 0.85));
      const g = THREE.MathUtils.lerp(0.32, 0.84, Math.pow(t, 0.85));
      const bl = THREE.MathUtils.lerp(0.15, 0.46, Math.pow(t, 0.85));

      const lx = -halfW;
      const rx = halfW;

      const wxL = b.ox + lx * cos - curve * sin;
      const wzL = b.oz + lx * sin + curve * cos;
      const wxR = b.ox + rx * cos - curve * sin;
      const wzR = b.oz + rx * sin + curve * cos;

      bladePositions.push(wxL, y, wzL, wxR, y, wzR);
      bladeNormals.push(-sin * 0.45, 0.88, cos * 0.45, -sin * 0.45, 0.88, cos * 0.45);
      bladeColors.push(r, g, bl, r, g, bl);

      if (s < segs) {
        const i0 = vOffset + s * 2;
        const i1 = i0 + 1;
        const i2 = i0 + 2;
        const i3 = i0 + 3;
        bladeIndices.push(i0, i1, i2, i1, i3, i2);
      }
    }
    vOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(bladePositions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(bladeNormals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(bladeColors, 3));
  geo.setIndex(bladeIndices);
  return geo;
}

interface GrassChunkNode {
  nearMesh: THREE.InstancedMesh;
  farMesh: THREE.InstancedMesh;
  center: THREE.Vector3;
  radius: number;
  sphere: THREE.Sphere;
  fullCount: number;
  activeCount: number;
}

export function createInstancedGrassField(
  isMobile = false,
  biome: MapBiome = 'heaven_forest',
): GrassFieldHandle {
  // Near LOD: 5 slender naturally arched blades x 3 segs = smooth soft meadow tufts (no stiff triangles)
  const nearTuftGeo = buildGrassTuftGeometry(
    [
      { angle: 0.18, lean: 0.17, h: 0.34, w: 0.044, ox: 0.0, oz: 0.0 },
      { angle: 1.42, lean: 0.21, h: 0.28, w: 0.038, ox: 0.055, oz: 0.032 },
      { angle: 2.68, lean: 0.19, h: 0.38, w: 0.046, ox: -0.048, oz: 0.042 },
      { angle: 3.94, lean: 0.16, h: 0.26, w: 0.036, ox: -0.032, oz: -0.045 },
      { angle: 5.21, lean: 0.22, h: 0.32, w: 0.04, ox: 0.042, oz: -0.038 },
    ],
    3,
  );

  // Far LOD: 2 softly arched crossed blades x 2 segs
  const farTuftGeo = buildGrassTuftGeometry(
    [
      { angle: 0.35, lean: 0.14, h: 0.32, w: 0.062, ox: 0.0, oz: 0.0 },
      { angle: 1.92, lean: 0.14, h: 0.28, w: 0.058, ox: 0.0, oz: 0.0 },
    ],
    2,
  );

  const uWindTime = { value: 0 };
  const uPlayerPos = { value: new THREE.Vector3(0, 0, 12) };
  const uMonsterPos = { value: new THREE.Vector3(999, 0, 999) };
  const uSlashPulse = { value: 0 };
  const uFadeStart = { value: isMobile ? 20.0 : 28.0 };
  const uFadeEnd = { value: isMobile ? 28.0 : 38.0 };

  // Fast MeshLambertMaterial + soft upward normals + baked vertex AO so blades blend naturally into terrain
  const grassMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    vertexColors: true,
  });

  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uWindTime;
    shader.uniforms.uPlayerPos = uPlayerPos;
    shader.uniforms.uMonsterPos = uMonsterPos;
    shader.uniforms.uSlashPulse = uSlashPulse;
    shader.uniforms.uFadeStart = uFadeStart;
    shader.uniforms.uFadeEnd = uFadeEnd;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform vec3 uPlayerPos;
        uniform vec3 uMonsterPos;
        uniform float uSlashPulse;
        uniform float uFadeStart;
        uniform float uFadeEnd;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 instPos = instanceMatrix[3].xyz;
        float tipMask = clamp(position.y / 0.38, 0.0, 1.0);
        float tipBend = tipMask * tipMask;

        float swayX = sin(uWindTime * 1.7 + instPos.x * 0.22 + instPos.z * 0.17) * 0.09
                    + cos(uWindTime * 3.1 + instPos.x * 0.41 + instPos.z * 0.29) * 0.035;
        float swayZ = cos(uWindTime * 1.5 + instPos.z * 0.25 - instPos.x * 0.15) * 0.06;

        vec2 toInstP = instPos.xz - uPlayerPos.xz;
        float distP = length(toInstP);
        float distFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, distP);
        if (distFade <= 0.002) {
          transformed = vec3(0.0);
        } else {
          float partRadius = 1.45 + uSlashPulse * 1.35;
          float partStrength = smoothstep(partRadius, 0.18, distP) * (0.58 + uSlashPulse * 0.45);
          vec2 dirP = distP > 0.001 ? toInstP / distP : vec2(1.0, 0.0);

          vec2 toInstM = instPos.xz - uMonsterPos.xz;
          float distM = length(toInstM);
          float partM = smoothstep(1.35, 0.2, distM) * 0.50;
          vec2 dirM = distM > 0.001 ? toInstM / distM : vec2(0.0, 1.0);

          vec3 worldPush = vec3(
            swayX + dirP.x * partStrength + dirM.x * partM,
            0.0,
            swayZ + dirP.y * partStrength + dirM.y * partM
          );

          vec3 axX = instanceMatrix[0].xyz;
          vec3 axZ = instanceMatrix[2].xyz;
          float localPushX = dot(worldPush, axX) / max(dot(axX, axX), 0.0001);
          float localPushZ = dot(worldPush, axZ) / max(dot(axZ, axZ), 0.0001);

          transformed.x += localPushX * tipBend;
          transformed.z += localPushZ * tipBend;
          float squash = clamp(partStrength + partM, 0.0, 1.0);
          transformed.y *= (1.0 - squash * 0.42 * tipMask) * distFade;
        }`,
      );
  };

  // Controlled density to avoid sub-pixel triangle overdraw while preserving lush coverage
  const baseCount =
    biome === 'demon_cave' || biome === 'pharaoh_temple' || biome === 'demon_dungeon'
      ? 0
      : biome === 'ghost_wasteland'
        ? (isMobile ? 2400 : 4400)
        : biome === 'village'
          ? (isMobile ? 3400 : 6200)
          : (isMobile ? 4800 : 9200);

  const GRID_N = 6;
  const WORLD_EXTENT = PLAYABLE_RADIUS + 8;
  const CELL_SIZE = (WORLD_EXTENT * 2) / GRID_N;
  const bucketItems: Array<Array<{ matrix: THREE.Matrix4; color: THREE.Color; y: number }>> =
    Array.from({ length: GRID_N * GRID_N }, () => []);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let placed = 0;
  let attempts = 0;

  while (placed < baseCount && attempts < baseCount * 3) {
    attempts++;
    const r = Math.sqrt(Math.random()) * WORLD_EXTENT;
    const theta = Math.random() * Math.PI * 2;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;

    if (biome === 'village') {
      const path = getVillagePathBlend(x, z);
      if (path.cobble > 0.10 || path.dirt > 0.20) continue;
    } else if (biome === 'heaven_forest') {
      if (Math.hypot(x, z + 34) < 5.6) continue;
      if (Math.hypot(x + 56, z + 56) < 11.5 || Math.hypot(x - 54, z + 54) < 8.5) continue;
      const pathCurveX = Math.sin(z * 0.12) * 3.5;
      if (z < 10 && z > -38 && Math.abs(x - pathCurveX) < 1.35 && Math.random() < 0.72) {
        continue;
      }
      if (x < -4 && z < -14 && x > -58 && z > -58) {
        const t = THREE.MathUtils.clamp((-x - 6) / 50, 0, 1);
        if (Math.abs(z - (-24 - t * 32)) < 2.4 && Math.random() < 0.85) continue;
      }
      if (x > 4 && z < -14 && x < 56 && z > -56) {
        const t = THREE.MathUtils.clamp((x - 6) / 48, 0, 1);
        if (Math.abs(z - (-24 - t * 30)) < 2.2 && Math.random() < 0.82) continue;
      }
    } else if (biome === 'ghost_wasteland') {
      if (Math.hypot(x - 58, z + 58) < 12.0) continue;
      if (x > 24 && z < -24 && Math.abs(x + z) * 0.7071 < 2.6 && Math.random() < 0.86) continue;
    }

    const y = groundHeightAt(x, z, biome);
    dummy.position.set(x, y - 0.025, z);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    const scaleXZ = 0.78 + Math.random() * 0.38;
    const scaleY = (biome === 'ghost_wasteland' ? 0.56 : 0.72) + Math.random() * 0.46;
    dummy.scale.set(scaleXZ, scaleY, scaleXZ);
    dummy.updateMatrix();

    if (biome === 'ghost_wasteland') {
      tint.setHSL(0.72 + (Math.random() - 0.5) * 0.08, 0.16 + Math.random() * 0.12, 0.22 + Math.random() * 0.14);
    } else {
      // Muted organic olive/meadow greens that blend realistically into the terrain soil
      const hueShift = 0.255 + (Math.random() - 0.5) * 0.055;
      const sat = 0.28 + Math.random() * 0.16;
      const light = 0.35 + Math.random() * 0.14;
      tint.setHSL(hueShift, sat, light);
    }

    const gx = THREE.MathUtils.clamp(Math.floor((x + WORLD_EXTENT) / CELL_SIZE), 0, GRID_N - 1);
    const gz = THREE.MathUtils.clamp(Math.floor((z + WORLD_EXTENT) / CELL_SIZE), 0, GRID_N - 1);
    bucketItems[gz * GRID_N + gx].push({
      matrix: dummy.matrix.clone(),
      color: tint.clone(),
      y,
    });
    placed++;
  }

  const group = new THREE.Group();
  group.name = `GrassField_${biome}`;
  const chunks: GrassChunkNode[] = [];
  const halfCell = CELL_SIZE * 0.5;
  const chunkBaseRadius = Math.hypot(halfCell, halfCell) + 1.2;

  for (let gz = 0; gz < GRID_N; gz++) {
    for (let gx = 0; gx < GRID_N; gx++) {
      const items = bucketItems[gz * GRID_N + gx];
      if (items.length === 0) continue;

      const nearMesh = new THREE.InstancedMesh(nearTuftGeo, grassMat, items.length);
      const farMesh = new THREE.InstancedMesh(farTuftGeo, grassMat, items.length);
      nearMesh.castShadow = false;
      nearMesh.receiveShadow = false;
      nearMesh.frustumCulled = false; // Handled cleanly at chunk level
      farMesh.castShadow = false;
      farMesh.receiveShadow = false;
      farMesh.frustumCulled = false;

      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        nearMesh.setMatrixAt(i, it.matrix);
        farMesh.setMatrixAt(i, it.matrix);
        nearMesh.setColorAt(i, it.color);
        farMesh.setColorAt(i, it.color);
        if (it.y < minY) minY = it.y;
        if (it.y > maxY) maxY = it.y;
      }

      nearMesh.instanceMatrix.needsUpdate = true;
      farMesh.instanceMatrix.needsUpdate = true;
      if (nearMesh.instanceColor) nearMesh.instanceColor.needsUpdate = true;
      if (farMesh.instanceColor) farMesh.instanceColor.needsUpdate = true;
      farMesh.visible = false;

      const cx = -WORLD_EXTENT + (gx + 0.5) * CELL_SIZE;
      const cz = -WORLD_EXTENT + (gz + 0.5) * CELL_SIZE;
      const cy = (minY + maxY) * 0.5 + 0.5;
      const center = new THREE.Vector3(cx, cy, cz);
      const radius = Math.hypot(chunkBaseRadius, (maxY - minY) * 0.5 + 1.0);

      group.add(nearMesh, farMesh);
      chunks.push({
        nearMesh,
        farMesh,
        center,
        radius,
        sphere: new THREE.Sphere(center, radius),
        fullCount: items.length,
        activeCount: items.length,
      });
    }
  }

  // Flowers: Fast MeshLambertMaterial without real-time shadow overhead + distance fade in shader
  const flowerGeo = new THREE.OctahedronGeometry(0.11, 0);
  flowerGeo.scale(1.2, 0.55, 1.2);
  const flowerMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    emissive: biome === 'demon_cave' ? 0xef4444 : biome === 'ghost_wasteland' ? 0x9333ea : 0x224438,
    emissiveIntensity: biome === 'demon_cave' || biome === 'ghost_wasteland' ? 1.05 : 0.4,
  });
  flowerMat.onBeforeCompile = (shader) => {
    shader.uniforms.uPlayerPos = uPlayerPos;
    shader.uniforms.uFadeStart = uFadeStart;
    shader.uniforms.uFadeEnd = uFadeEnd;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uPlayerPos;
        uniform float uFadeStart;
        uniform float uFadeEnd;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 fInstPos = instanceMatrix[3].xyz;
        float fDist = length(fInstPos.xz - uPlayerPos.xz);
        float fFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, fDist);
        transformed *= fFade;`,
      );
  };

  const flowerCount =
    biome === 'pharaoh_temple' || biome === 'demon_dungeon'
      ? 0
      : biome === 'demon_cave'
        ? (isMobile ? 75 : 120)
        : biome === 'ghost_wasteland'
          ? (isMobile ? 110 : 180)
          : (isMobile ? 210 : 340);

  const flowersMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, Math.max(1, flowerCount));
  flowersMesh.castShadow = false;
  flowersMesh.receiveShadow = false;
  const flowerPalette =
    biome === 'demon_cave'
      ? [new THREE.Color('#ef4444'), new THREE.Color('#f97316'), new THREE.Color('#fb7185')]
      : biome === 'ghost_wasteland'
        ? [new THREE.Color('#c084fc'), new THREE.Color('#5eead4'), new THREE.Color('#a78bfa')]
        : [
            new THREE.Color('#fef08a'),
            new THREE.Color('#a5f3fc'),
            new THREE.Color('#fbcfe8'),
            new THREE.Color('#ffffff'),
            new THREE.Color('#c4b5fd'),
          ];

  let fPlaced = 0;
  let fAttempts = 0;
  while (fPlaced < flowerCount && fAttempts < flowerCount * 4) {
    fAttempts++;
    const r = (biome === 'village' ? 15 : 3) + Math.sqrt(Math.random()) * (PLAYABLE_RADIUS - 18);
    const theta = Math.random() * Math.PI * 2;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    if (biome === 'village') {
      const path = getVillagePathBlend(x, z);
      if (path.cobble > 0.08 || path.dirt > 0.18) continue;
    }
    const y = groundHeightAt(x, z, biome);
    dummy.position.set(x, y + 0.18 + Math.random() * 0.12, z);
    dummy.rotation.set(Math.random() * 0.3, Math.random() * Math.PI * 2, Math.random() * 0.3);
    dummy.scale.setScalar(0.62 + Math.random() * 0.52);
    dummy.updateMatrix();
    flowersMesh.setMatrixAt(fPlaced, dummy.matrix);
    flowersMesh.setColorAt(fPlaced, flowerPalette[fPlaced % flowerPalette.length]);
    fPlaced++;
  }
  flowersMesh.count = fPlaced;
  flowersMesh.instanceMatrix.needsUpdate = true;
  if (flowersMesh.instanceColor) flowersMesh.instanceColor.needsUpdate = true;
  flowersMesh.computeBoundingSphere();

  let windClock = 0;
  let currentQuality: QualityLevel = isMobile ? 'medium' : 'high';
  let userEnabled = true;
  let cullDistanceM = isMobile ? 28 : 38;
  let lodDistanceM = isMobile ? 13 : 17;

  let visibleChunks = 0;
  let nearTufts = 0;
  let farTufts = 0;
  let totalActiveTufts = placed;

  const frustum = new THREE.Frustum();
  const projScreenMatrix = new THREE.Matrix4();

  const applyDensityAndVisibility = () => {
    const active = userEnabled && currentQuality !== 'low' && placed > 0;
    group.visible = active;
    flowersMesh.visible = userEnabled && currentQuality !== 'low' && flowerCount > 0;

    const ratio = currentQuality === 'medium' ? 0.56 : 1.0;
    totalActiveTufts = 0;
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      ch.activeCount = active ? Math.max(1, Math.round(ch.fullCount * ratio)) : 0;
      ch.nearMesh.count = ch.activeCount;
      ch.farMesh.count = ch.activeCount;
      totalActiveTufts += ch.activeCount;
    }

    if (currentQuality === 'low' || !userEnabled) {
      flowersMesh.count = 0;
    } else if (currentQuality === 'medium') {
      flowersMesh.count = Math.min(flowerCount, isMobile ? 110 : 180);
    } else {
      flowersMesh.count = flowerCount;
    }

    uFadeEnd.value = cullDistanceM;
    uFadeStart.value = Math.max(8, cullDistanceM * 0.72);
  };

  applyDensityAndVisibility();

  return {
    group,
    flowersMesh,
    setQuality: (quality: QualityLevel) => {
      currentQuality = quality;
      if (quality === 'high') {
        cullDistanceM = isMobile ? 30 : 40;
        lodDistanceM = isMobile ? 14 : 18;
      } else if (quality === 'medium') {
        cullDistanceM = isMobile ? 24 : 32;
        lodDistanceM = isMobile ? 11 : 14;
      }
      applyDensityAndVisibility();
    },
    setCullDistance: (meters: number) => {
      cullDistanceM = THREE.MathUtils.clamp(meters, 18, 80);
      uFadeEnd.value = cullDistanceM;
      uFadeStart.value = Math.max(8, cullDistanceM * 0.72);
    },
    setLodDistance: (meters: number) => {
      lodDistanceM = THREE.MathUtils.clamp(meters, 8, 45);
    },
    setEnabled: (enabled: boolean) => {
      userEnabled = enabled;
      applyDensityAndVisibility();
    },
    getStats: () => {
      const visibleTufts = nearTufts + farTufts;
      return {
        enabled: userEnabled && currentQuality !== 'low',
        totalTufts: placed,
        visibleTufts,
        nearTufts,
        farTufts,
        culledTufts: Math.max(0, totalActiveTufts - visibleTufts),
        visibleChunks,
        totalChunks: chunks.length,
        grassDrawCalls: visibleChunks,
        grassTriangles: nearTufts * 30 + farTufts * 8,
        cullDistanceM: Math.round(cullDistanceM),
        lodDistanceM: Math.round(lodDistanceM),
      };
    },
    update: (
      dt: number,
      playerPos: THREE.Vector3,
      monsterPos: THREE.Vector3 | null,
      slashPulse: number,
      camera: THREE.Camera,
      freezeScenery = false,
    ) => {
      if (!group.visible && !flowersMesh.visible) {
        visibleChunks = 0;
        nearTufts = 0;
        farTufts = 0;
        return;
      }

      if (!freezeScenery) {
        windClock += dt;
      }
      uWindTime.value = windClock;
      uPlayerPos.value.copy(playerPos);
      if (monsterPos) {
        uMonsterPos.value.copy(monsterPos);
      } else {
        uMonsterPos.value.set(999, 0, 999);
      }
      uSlashPulse.value = slashPulse;

      if (!group.visible) {
        visibleChunks = 0;
        nearTufts = 0;
        farTufts = 0;
        return;
      }

      camera.updateMatrixWorld();
      projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreenMatrix);

      let vChunks = 0;
      let nTufts = 0;
      let fTufts = 0;

      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        const dx = ch.center.x - playerPos.x;
        const dz = ch.center.z - playerPos.z;
        const distCenter = Math.hypot(dx, dz);

        if (distCenter - ch.radius > cullDistanceM || !frustum.intersectsSphere(ch.sphere)) {
          ch.nearMesh.visible = false;
          ch.farMesh.visible = false;
          continue;
        }

        vChunks++;
        if (distCenter <= lodDistanceM + ch.radius * 0.55) {
          ch.nearMesh.visible = true;
          ch.farMesh.visible = false;
          nTufts += ch.activeCount;
        } else {
          ch.nearMesh.visible = false;
          ch.farMesh.visible = true;
          fTufts += ch.activeCount;
        }
      }

      visibleChunks = vChunks;
      nearTufts = nTufts;
      farTufts = fTufts;
    },
    dispose: () => {
      nearTuftGeo.dispose();
      farTuftGeo.dispose();
      grassMat.dispose();
      flowerGeo.dispose();
      flowerMat.dispose();
    },
  };
}
