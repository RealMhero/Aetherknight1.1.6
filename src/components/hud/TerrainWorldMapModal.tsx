import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Lock, MapPin, Navigation, Skull, Sparkles, X } from 'lucide-react';
import type { MinimapHudState } from '../../game/GameEngine';
import {
  ALL_DEFAULT_MAPS,
  DEMON_DUNGEON_MAP_ID,
  MAP_BIOME_LABELS,
  type MapBiome,
  type WorldMapData,
} from '../../game/mapData';
import {
  getHeavenForestWaterInfo,
  getStaminaRiverCenterX,
  getVillagePathBlend,
  groundHeightAt,
  HF_BOSS_TRAIL,
  HF_EAST_GRAVE_ROAD,
  HF_NORTH_CAVE_ROAD,
  HF_SOUTH_ROAD,
  HF_WEST_CAMP_ROAD,
  ICE_VALLEY_BRIDGES,
  isIceValleyWalkable,
  isOnHeavenForestBridge,
} from '../../game/terrain';
import { ALL_WARP_DESTINATIONS, type WarpDestinationOption } from './WarpScrollModal';

export interface TerrainWorldMapModalProps {
  minimap: MinimapHudState;
  currentMapId: string;
  scrollCount: number;
  dungeonTickets: number;
  playerLevel: number;
  getObstacles?: () => Array<{ x: number; z: number; radius: number }>;
  onSelectWarpDestination: (dest: WarpDestinationOption) => void;
  onOpenShop?: () => void;
  onClose: () => void;
}

type CellKind = 'out' | 'blocked' | 'water' | 'walkable' | 'road';

const MAP_GRID_RES = 200;
const MAP_ART_RES = 520;
const cachedTerrainCanvas = new Map<string, HTMLCanvasElement>();

function isDungeonMap(map: { mapId: string; biome?: string }): boolean {
  return (
    map.mapId === DEMON_DUNGEON_MAP_ID ||
    map.biome === 'demon_dungeon' ||
    map.mapId.toLowerCase().includes('dungeon')
  );
}

const NORMAL_WORLD_MAPS: WorldMapData[] = ALL_DEFAULT_MAPS.filter((m) => !isDungeonMap(m));
const NORMAL_MAP_ID_SET = new Set(NORMAL_WORLD_MAPS.map((m) => m.mapId));

function hash2D(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function distToPolyline(x: number, z: number, pts: ReadonlyArray<readonly [number, number]>): number {
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / lenSq)) : 0;
    const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
    if (d < minD) minD = d;
  }
  return minD;
}

function isOnStaminaVillageBridge(x: number, z: number): boolean {
  const inUpper = z >= -11.4 && z <= -4.6 && x >= 19.5 && x <= 31.8;
  const inLower = z >= 22.8 && z <= 29.2 && x >= 22.2 && x <= 33.8;
  return inUpper || inLower;
}

function isOnIceValleyBridge(x: number, z: number): boolean {
  for (let i = 0; i < ICE_VALLEY_BRIDGES.length; i++) {
    const b = ICE_VALLEY_BRIDGES[i];
    const dx = x - b.cx;
    const dz = z - b.cz;
    const cos = Math.cos(b.rotY);
    const sin = Math.sin(b.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= b.length * 0.5 + 2.0 && Math.abs(lz) <= b.width * 0.5 + 0.8) {
      return true;
    }
  }
  return false;
}

function classifyTerrainPoint(
  wx: number,
  wz: number,
  map: WorldMapData,
  obstacles?: ReadonlyArray<{ x: number; z: number; radius: number }>,
): { kind: CellKind; height: number } {
  const biome: MapBiome = map.biome;
  const r = Math.hypot(wx, wz);
  const height = groundHeightAt(wx, wz, biome);

  if (biome === 'ice_valley') {
    if (Math.abs(wx) > map.playableRadius || Math.abs(wz) > map.playableRadius) {
      return { kind: 'out', height };
    }
    if (isOnIceValleyBridge(wx, wz)) {
      return { kind: 'road', height };
    }
    if (!isIceValleyWalkable(wx, wz)) {
      return { kind: height < -16 ? 'water' : 'blocked', height };
    }
  } else {
    if (r > map.playableRadius) {
      return { kind: 'out', height };
    }
  }

  // Live colliders or static rock boulders
  if (obstacles && obstacles.length > 0) {
    for (let i = 0; i < obstacles.length; i++) {
      const c = obstacles[i];
      if (Math.hypot(wx - c.x, wz - c.z) <= c.radius + 0.2) {
        return { kind: 'blocked', height };
      }
    }
  }
  for (let i = 0; i < map.rockCoords.length; i++) {
    const rk = map.rockCoords[i];
    const rad = Math.max(0.8, Math.max(rk.sx, rk.sz) * 0.55);
    if (Math.hypot(wx - rk.x, wz - rk.z) <= rad) {
      return { kind: 'blocked', height };
    }
  }

  // Landmarks (buildings / pillars / crypts)
  for (let i = 0; i < map.landmarks.length; i++) {
    const lm = map.landmarks[i];
    if (lm.kind === 'village_house') {
      if (Math.hypot(wx - lm.x, wz - lm.z) < 4.3) return { kind: 'blocked', height };
    } else if (lm.kind === 'cave_pillar') {
      if (Math.hypot(wx - lm.x, wz - lm.z) < 2.2) return { kind: 'blocked', height };
    } else if (lm.kind === 'ghost_crypt') {
      if (Math.hypot(wx - lm.x, wz - lm.z) < 3.6) return { kind: 'blocked', height };
    } else if (lm.kind === 'village_fountain') {
      if (Math.hypot(wx - lm.x, wz - lm.z) < 2.6) return { kind: 'blocked', height };
    }
  }

  // Biome-specific water, bridges, roads & steep slope blocking
  if (biome === 'village') {
    const riverX = getStaminaRiverCenterX(wz);
    if (Math.abs(wx - riverX) < 3.45 && wz > -42 && wz < 72 && !isOnStaminaVillageBridge(wx, wz)) {
      return { kind: 'water', height };
    }
    if (isOnStaminaVillageBridge(wx, wz)) {
      return { kind: 'road', height };
    }
    const path = getVillagePathBlend(wx, wz);
    if (path.cobble > 0.28 || path.dirt > 0.45) {
      return { kind: 'road', height };
    }
  } else if (biome === 'heaven_forest') {
    if (isOnHeavenForestBridge(wx, wz)) {
      return { kind: 'road', height };
    }
    const wInfo = getHeavenForestWaterInfo(wx, wz);
    if (wInfo.inWater && wInfo.depth > 0.45) {
      return { kind: 'water', height };
    }
    if (
      Math.hypot(wx, wz - 169) < 10.5 ||
      Math.hypot(wx, wz - 56) < 12.5 ||
      Math.hypot(wx, wz + 146) < 15.0 ||
      Math.hypot(wx - 155, wz + 52) < 12.0 ||
      Math.hypot(wx + 56, wz + 42) < 11.0 ||
      distToPolyline(wx, wz, HF_SOUTH_ROAD) < 4.5 ||
      distToPolyline(wx, wz, HF_NORTH_CAVE_ROAD) < 4.6 ||
      distToPolyline(wx, wz, HF_EAST_GRAVE_ROAD) < 4.2 ||
      distToPolyline(wx, wz, HF_WEST_CAMP_ROAD) < 3.8 ||
      distToPolyline(wx, wz, HF_BOSS_TRAIL) < 3.5
    ) {
      return { kind: 'road', height };
    }
  } else if (biome === 'ghost_wasteland') {
    if (
      (Math.abs(wx) < 3.0 && wz < 86 && wz > -38) ||
      Math.hypot(wx - 60, wz + 60) < 11.5 ||
      (wx > 24 && wz < -24 && wx < 61 && wz > -61 && Math.abs(wx + wz) * 0.7071 < 3.2)
    ) {
      return { kind: 'road', height };
    }
  } else if (biome === 'pharaoh_temple') {
    if (Math.abs(wx) < 5.2 || Math.abs(wz) < 5.2) {
      return { kind: 'road', height };
    }
  } else if (biome === 'demon_cave') {
    if (Math.abs(wx) < 4.6 && wz > -65 && wz < 65) {
      return { kind: 'road', height };
    }
  } else if (biome === 'ice_valley') {
    if (Math.hypot(wx, wz) < 28 || Math.hypot(wx, wz - 158) < 18 || Math.hypot(wx, wz + 158) < 20) {
      return { kind: 'road', height };
    }
  }

  // Steep slope cliff detection
  const eps = Math.max(1.2, map.playableRadius / 65);
  const hx = groundHeightAt(wx + eps, wz, biome) - groundHeightAt(wx - eps, wz, biome);
  const hz = groundHeightAt(wx, wz + eps, biome) - groundHeightAt(wx, wz - eps, biome);
  const slope = Math.hypot(hx, hz) / (eps * 2);
  if (biome !== 'ice_valley' && slope > 0.78) {
    return { kind: 'blocked', height };
  }

  return { kind: 'walkable', height };
}

interface ParchmentPalette {
  parchment: [number, number, number];
  walk: [number, number, number];
  walkAlt: [number, number, number];
  road: [number, number, number];
  roadEdge: [number, number, number];
  water: [number, number, number];
  waterLight: [number, number, number];
  blocked: [number, number, number];
  blockedRim: [number, number, number];
  ink: string;
  accent: string;
}

function getBiomeParchmentPalette(biome: MapBiome): ParchmentPalette {
  switch (biome) {
    case 'village':
      return {
        parchment: [216, 198, 158],
        walk: [142, 168, 108],
        walkAlt: [116, 146, 88],
        road: [228, 206, 156],
        roadEdge: [148, 118, 76],
        water: [76, 148, 186],
        waterLight: [164, 214, 232],
        blocked: [122, 112, 86],
        blockedRim: [92, 74, 52],
        ink: 'rgba(72, 48, 26, 0.55)',
        accent: '#5d8a49',
      };
    case 'heaven_forest':
      return {
        parchment: [212, 194, 154],
        walk: [118, 154, 96],
        walkAlt: [88, 126, 76],
        road: [224, 198, 144],
        roadEdge: [138, 106, 66],
        water: [66, 142, 182],
        waterLight: [158, 212, 230],
        blocked: [106, 98, 76],
        blockedRim: [74, 64, 46],
        ink: 'rgba(64, 44, 22, 0.58)',
        accent: '#3e7a48',
      };
    case 'ice_valley':
      return {
        parchment: [204, 216, 226],
        walk: [182, 212, 228],
        walkAlt: [146, 186, 212],
        road: [236, 244, 248],
        roadEdge: [128, 162, 188],
        water: [52, 112, 164],
        waterLight: [148, 204, 238],
        blocked: [112, 140, 168],
        blockedRim: [72, 98, 128],
        ink: 'rgba(42, 66, 94, 0.52)',
        accent: '#7db8dc',
      };
    case 'ghost_wasteland':
      return {
        parchment: [194, 186, 168],
        walk: [138, 140, 134],
        walkAlt: [108, 114, 118],
        road: [198, 184, 154],
        roadEdge: [112, 102, 86],
        water: [84, 116, 136],
        waterLight: [148, 178, 192],
        blocked: [94, 88, 92],
        blockedRim: [62, 56, 64],
        ink: 'rgba(54, 46, 48, 0.58)',
        accent: '#6f7c78',
      };
    case 'pharaoh_temple':
      return {
        parchment: [224, 198, 146],
        walk: [212, 178, 114],
        walkAlt: [188, 148, 86],
        road: [238, 216, 164],
        roadEdge: [152, 108, 52],
        water: [66, 138, 166],
        waterLight: [154, 204, 214],
        blocked: [154, 106, 62],
        blockedRim: [104, 68, 36],
        ink: 'rgba(92, 58, 24, 0.55)',
        accent: '#c98e3a',
      };
    case 'demon_cave':
      return {
        parchment: [204, 176, 142],
        walk: [146, 108, 92],
        walkAlt: [114, 82, 72],
        road: [196, 152, 112],
        roadEdge: [112, 68, 48],
        water: [204, 96, 44],
        waterLight: [246, 178, 76],
        blocked: [86, 56, 54],
        blockedRim: [54, 32, 32],
        ink: 'rgba(66, 32, 24, 0.6)',
        accent: '#b85032',
      };
    default:
      return {
        parchment: [216, 198, 158],
        walk: [132, 162, 104],
        walkAlt: [104, 136, 84],
        road: [224, 202, 152],
        roadEdge: [142, 112, 72],
        water: [70, 140, 180],
        waterLight: [160, 210, 228],
        blocked: [116, 104, 82],
        blockedRim: [84, 68, 48],
        ink: 'rgba(70, 48, 26, 0.55)',
        accent: '#4d8044',
      };
  }
}

function drawCompassRose(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle parchment backing glow
  const bgGrad = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius * 1.15);
  bgGrad.addColorStop(0, 'rgba(248, 232, 194, 0.68)');
  bgGrad.addColorStop(0.75, 'rgba(220, 192, 138, 0.25)');
  bgGrad.addColorStop(1, 'rgba(220, 192, 138, 0)');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Outer compass rings
  ctx.strokeStyle = 'rgba(84, 54, 24, 0.72)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.82, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(196, 152, 74, 0.65)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();

  // Diagonal minor points
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((Math.PI / 4) + i * (Math.PI / 2));
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.66);
    ctx.lineTo(radius * 0.12, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(196, 152, 74, 0.78)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.66);
    ctx.lineTo(-radius * 0.12, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(92, 60, 28, 0.78)';
    ctx.fill();
    ctx.restore();
  }

  // Cardinal major points
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate(i * (Math.PI / 2));
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.lineTo(radius * 0.18, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = i === 0 ? '#d49d3b' : '#b88b42';
    ctx.fill();
    ctx.strokeStyle = 'rgba(62, 38, 16, 0.8)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.lineTo(-radius * 0.18, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = i === 0 ? '#6e3a1f' : '#583b22';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Center jewel
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.13, 0, Math.PI * 2);
  ctx.fillStyle = '#f5d98a';
  ctx.fill();
  ctx.strokeStyle = '#4e3116';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.restore();
}

function drawTreeIllustration(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  variant: 'oak' | 'pine' | 'palm' | 'dead',
  seed: number,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Ground drop shadow
  ctx.fillStyle = 'rgba(32, 22, 12, 0.24)';
  ctx.beginPath();
  ctx.ellipse(size * 0.25, size * 0.35, size * 0.72, size * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  if (variant === 'pine') {
    ctx.strokeStyle = 'rgba(42, 30, 18, 0.65)';
    ctx.lineWidth = 0.9;
    for (let layer = 0; layer < 2; layer++) {
      const ly = -layer * size * 0.42;
      const lw = size * (0.72 - layer * 0.16);
      const lh = size * 0.75;
      ctx.beginPath();
      ctx.moveTo(0, ly - lh);
      ctx.lineTo(lw, ly + size * 0.18);
      ctx.lineTo(-lw, ly + size * 0.18);
      ctx.closePath();
      ctx.fillStyle = layer === 0 ? '#32613b' : '#4a7f4e';
      ctx.fill();
      ctx.stroke();
    }
  } else if (variant === 'palm') {
    ctx.strokeStyle = '#6c4928';
    ctx.lineWidth = Math.max(1.5, size * 0.22);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.35);
    ctx.quadraticCurveTo(size * 0.15, -size * 0.2, 0, -size * 0.55);
    ctx.stroke();
    ctx.strokeStyle = '#477a3f';
    ctx.lineWidth = Math.max(1.2, size * 0.18);
    for (let a = 0; a < 5; a++) {
      const ang = -Math.PI * 0.9 + a * 0.45 + (hash2D(seed + a) - 0.5) * 0.18;
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.55);
      ctx.quadraticCurveTo(
        Math.cos(ang) * size * 0.5,
        -size * 0.85,
        Math.cos(ang) * size * 0.92,
        -size * 0.35 + Math.sin(ang) * size * 0.25,
      );
      ctx.stroke();
    }
  } else if (variant === 'dead') {
    ctx.strokeStyle = 'rgba(54, 42, 38, 0.82)';
    ctx.lineWidth = Math.max(1.1, size * 0.18);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, size * 0.32);
    ctx.lineTo(0, -size * 0.48);
    ctx.moveTo(0, -size * 0.1);
    ctx.lineTo(-size * 0.48, -size * 0.52);
    ctx.moveTo(0, -size * 0.2);
    ctx.lineTo(size * 0.5, -size * 0.58);
    ctx.stroke();
  } else {
    // Cozy fantasy rounded oak cluster
    ctx.fillStyle = '#5c3f24';
    ctx.fillRect(-size * 0.14, 0, size * 0.28, size * 0.38);

    const shade = hash2D(seed) > 0.5 ? '#487a40' : '#588c48';
    const hi = hash2D(seed + 1) > 0.5 ? '#7cb062' : '#8ec06b';
    ctx.strokeStyle = 'rgba(42, 32, 16, 0.58)';
    ctx.lineWidth = 0.85;

    ctx.beginPath();
    ctx.arc(-size * 0.28, -size * 0.18, size * 0.42, 0, Math.PI * 2);
    ctx.arc(size * 0.28, -size * 0.16, size * 0.38, 0, Math.PI * 2);
    ctx.arc(0, -size * 0.44, size * 0.46, 0, Math.PI * 2);
    ctx.fillStyle = shade;
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(-size * 0.12, -size * 0.52, size * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = hi;
    ctx.fill();
  }
  ctx.restore();
}

function drawCottageIllustration(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  // Shadow
  ctx.fillStyle = 'rgba(32, 20, 10, 0.3)';
  ctx.beginPath();
  ctx.ellipse(size * 0.18, size * 0.42, size * 0.72, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  // Walls
  ctx.fillStyle = '#e8d7b6';
  ctx.strokeStyle = '#4e331b';
  ctx.lineWidth = 1.1;
  ctx.fillRect(-size * 0.48, -size * 0.05, size * 0.96, size * 0.5);
  ctx.strokeRect(-size * 0.48, -size * 0.05, size * 0.96, size * 0.5);
  // Pitched terracotta roof
  ctx.beginPath();
  ctx.moveTo(-size * 0.62, 0);
  ctx.lineTo(0, -size * 0.58);
  ctx.lineTo(size * 0.62, 0);
  ctx.closePath();
  ctx.fillStyle = '#b45638';
  ctx.fill();
  ctx.stroke();
  // Highlight slope
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.58);
  ctx.lineTo(-size * 0.62, 0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 224, 178, 0.18)';
  ctx.fill();
  // Door
  ctx.fillStyle = '#5c381f';
  ctx.fillRect(-size * 0.14, size * 0.18, size * 0.28, size * 0.27);
  ctx.restore();
}

function drawMountainOrPeakIllustration(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  mode: 'ice' | 'crag' | 'pyramid',
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = mode === 'ice' ? 'rgba(54, 88, 122, 0.65)' : 'rgba(58, 36, 20, 0.68)';
  ctx.lineWidth = 1;

  // Main peak
  ctx.beginPath();
  ctx.moveTo(-size * 0.72, size * 0.42);
  ctx.lineTo(0, -size * 0.65);
  ctx.lineTo(size * 0.72, size * 0.42);
  ctx.closePath();
  if (mode === 'ice') {
    ctx.fillStyle = '#d4ebf8';
  } else if (mode === 'pyramid') {
    ctx.fillStyle = '#e0be78';
  } else {
    ctx.fillStyle = '#755046';
  }
  ctx.fill();
  ctx.stroke();

  // Right shadow face
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.65);
  ctx.lineTo(size * 0.72, size * 0.42);
  ctx.lineTo(size * 0.08, size * 0.42);
  ctx.closePath();
  ctx.fillStyle =
    mode === 'ice'
      ? 'rgba(72, 126, 172, 0.55)'
      : mode === 'pyramid'
        ? 'rgba(132, 92, 42, 0.5)'
        : 'rgba(42, 22, 22, 0.55)';
  ctx.fill();

  if (mode === 'ice') {
    // Snow cap shimmer
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.65);
    ctx.lineTo(size * 0.24, -size * 0.16);
    ctx.lineTo(0, -size * 0.24);
    ctx.lineTo(-size * 0.26, -size * 0.15);
    ctx.closePath();
    ctx.fillStyle = '#f8fdff';
    ctx.fill();
  }
  ctx.restore();
}

function drawGravestoneIllustration(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#9aa0a2';
  ctx.strokeStyle = 'rgba(46, 42, 44, 0.72)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, -size * 0.15, size * 0.34, Math.PI, 0, false);
  ctx.lineTo(size * 0.34, size * 0.38);
  ctx.lineTo(-size * 0.34, size * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function renderTerrainCanvas(
  map: WorldMapData,
  liveObstacles?: ReadonlyArray<{ x: number; z: number; radius: number }>,
): HTMLCanvasElement {
  const useCache = !liveObstacles || liveObstacles.length === 0;
  if (useCache) {
    const existing = cachedTerrainCanvas.get(map.mapId);
    if (existing) return existing;
  }

  // 1) Low-res terrain classification grid for crisp fast lookup + shoreline rim
  const gridCanvas = document.createElement('canvas');
  gridCanvas.width = MAP_GRID_RES;
  gridCanvas.height = MAP_GRID_RES;
  const gCtx = gridCanvas.getContext('2d');
  if (!gCtx) return gridCanvas;

  const img = gCtx.createImageData(MAP_GRID_RES, MAP_GRID_RES);
  const data = img.data;
  const span = map.playableRadius * 1.08;
  const pal = getBiomeParchmentPalette(map.biome);
  const cellKinds = new Uint8Array(MAP_GRID_RES * MAP_GRID_RES); // 0:out 1:walk 2:road 3:water 4:blocked
  const cellHeights = new Float32Array(MAP_GRID_RES * MAP_GRID_RES);

  for (let py = 0; py < MAP_GRID_RES; py++) {
    const wz = ((py + 0.5) / MAP_GRID_RES - 0.5) * 2 * span;
    for (let px = 0; px < MAP_GRID_RES; px++) {
      const wx = ((px + 0.5) / MAP_GRID_RES - 0.5) * 2 * span;
      const gIdx = py * MAP_GRID_RES + px;
      const res = classifyTerrainPoint(wx, wz, map, liveObstacles);
      cellHeights[gIdx] = res.height;
      cellKinds[gIdx] =
        res.kind === 'out'
          ? 0
          : res.kind === 'walkable'
            ? 1
            : res.kind === 'road'
              ? 2
              : res.kind === 'water'
                ? 3
                : 4;
    }
  }

  // 2) Paint shaded illustrated parchment terrain image with shorelines, road ink outlines & contour bands
  for (let py = 0; py < MAP_GRID_RES; py++) {
    for (let px = 0; px < MAP_GRID_RES; px++) {
      const gIdx = py * MAP_GRID_RES + px;
      const off = gIdx * 4;
      const kind = cellKinds[gIdx];
      const h = cellHeights[gIdx];
      const grain = (hash2D(px * 0.73 + py * 1.91 + map.playableRadius) - 0.5) * 14;

      // Hillshade from NW sun
      const hx =
        (cellHeights[py * MAP_GRID_RES + Math.min(MAP_GRID_RES - 1, px + 1)] -
          cellHeights[py * MAP_GRID_RES + Math.max(0, px - 1)]) *
        0.5;
      const hz =
        (cellHeights[Math.min(MAP_GRID_RES - 1, py + 1) * MAP_GRID_RES + px] -
          cellHeights[Math.max(0, py - 1) * MAP_GRID_RES + px]) *
        0.5;
      const shade = Math.max(-28, Math.min(28, (-hx - hz) * 14));

      // Check 4-neighbor transitions for crisp hand-drawn borders
      const kL = px > 0 ? cellKinds[gIdx - 1] : kind;
      const kR = px < MAP_GRID_RES - 1 ? cellKinds[gIdx + 1] : kind;
      const kU = py > 0 ? cellKinds[gIdx - MAP_GRID_RES] : kind;
      const kD = py < MAP_GRID_RES - 1 ? cellKinds[gIdx + MAP_GRID_RES] : kind;

      if (kind === 0) {
        // Warm aged parchment border around playable region
        const distFromEdge = Math.hypot(
          (px / MAP_GRID_RES - 0.5) * 2,
          (py / MAP_GRID_RES - 0.5) * 2,
        );
        const vig = Math.max(0, Math.min(1, (distFromEdge - 0.72) * 1.6));
        data[off] = Math.max(0, Math.min(255, pal.parchment[0] - vig * 46 + grain * 0.9));
        data[off + 1] = Math.max(0, Math.min(255, pal.parchment[1] - vig * 42 + grain * 0.8));
        data[off + 2] = Math.max(0, Math.min(255, pal.parchment[2] - vig * 34 + grain * 0.6));
        data[off + 3] = 255;
        continue;
      }

      const isEdgeToWater = kind !== 3 && (kL === 3 || kR === 3 || kU === 3 || kD === 3);
      const isEdgeOfRoad = kind === 2 && (kL !== 2 || kR !== 2 || kU !== 2 || kD !== 2);
      const isEdgeOfWater = kind === 3 && (kL !== 3 || kR !== 3 || kU !== 3 || kD !== 3);
      const isEdgeOfBlocked = kind === 4 && (kL !== 4 || kR !== 4 || kU !== 4 || kD !== 4);

      if (kind === 2) {
        const baseR = isEdgeOfRoad ? pal.roadEdge[0] : pal.road[0];
        const baseG = isEdgeOfRoad ? pal.roadEdge[1] : pal.road[1];
        const baseB = isEdgeOfRoad ? pal.roadEdge[2] : pal.road[2];
        data[off] = Math.max(0, Math.min(255, baseR + shade * 0.3 + grain * 0.6));
        data[off + 1] = Math.max(0, Math.min(255, baseG + shade * 0.3 + grain * 0.6));
        data[off + 2] = Math.max(0, Math.min(255, baseB + shade * 0.25 + grain * 0.5));
        data[off + 3] = 255;
      } else if (kind === 3) {
        const ripple = Math.sin(px * 0.45 + py * 0.18) * 6 + Math.cos(py * 0.55) * 4;
        const r = isEdgeOfWater ? pal.waterLight[0] : pal.water[0];
        const g = isEdgeOfWater ? pal.waterLight[1] : pal.water[1];
        const b = isEdgeOfWater ? pal.waterLight[2] : pal.water[2];
        data[off] = Math.max(0, Math.min(255, r + ripple));
        data[off + 1] = Math.max(0, Math.min(255, g + ripple * 0.9));
        data[off + 2] = Math.max(0, Math.min(255, b + ripple * 0.7));
        data[off + 3] = 255;
      } else if (kind === 4) {
        const r = isEdgeOfBlocked ? pal.blockedRim[0] : pal.blocked[0];
        const g = isEdgeOfBlocked ? pal.blockedRim[1] : pal.blocked[1];
        const b = isEdgeOfBlocked ? pal.blockedRim[2] : pal.blocked[2];
        data[off] = Math.max(0, Math.min(255, r + shade * 0.5 + grain * 0.6));
        data[off + 1] = Math.max(0, Math.min(255, g + shade * 0.5 + grain * 0.5));
        data[off + 2] = Math.max(0, Math.min(255, b + shade * 0.45 + grain * 0.4));
        data[off + 3] = 255;
      } else {
        // Walkable terrain blended with soft altitude + watercolor contour bands
        const altBlend = Math.max(0, Math.min(1, (h + 2) / 14));
        const contour = Math.abs(((h % 3.5) + 3.5) % 3.5) < 0.16 ? -12 : 0;
        const baseR = pal.walk[0] * (1 - altBlend * 0.35) + pal.walkAlt[0] * (altBlend * 0.35);
        const baseG = pal.walk[1] * (1 - altBlend * 0.35) + pal.walkAlt[1] * (altBlend * 0.35);
        const baseB = pal.walk[2] * (1 - altBlend * 0.35) + pal.walkAlt[2] * (altBlend * 0.35);
        const shoreBoost = isEdgeToWater ? 18 : 0;
        data[off] = Math.max(0, Math.min(255, baseR + shade + contour + shoreBoost + grain * 0.8));
        data[off + 1] = Math.max(0, Math.min(255, baseG + shade + contour + shoreBoost * 0.9 + grain * 0.8));
        data[off + 2] = Math.max(0, Math.min(255, baseB + shade + contour + shoreBoost * 0.6 + grain * 0.6));
        data[off + 3] = 255;
      }
    }
  }

  gCtx.putImageData(img, 0, 0);

  // 3) Render smooth upscaled 520x520 illustrated parchment art canvas
  const art = document.createElement('canvas');
  art.width = MAP_ART_RES;
  art.height = MAP_ART_RES;
  const ctx = art.getContext('2d');
  if (!ctx) return gridCanvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(gridCanvas, 0, 0, MAP_ART_RES, MAP_ART_RES);

  const worldToPx = (wx: number, wz: number): [number, number] => [
    ((wx / (span * 2)) + 0.5) * MAP_ART_RES,
    ((wz / (span * 2)) + 0.5) * MAP_ART_RES,
  ];

  // Hand-drawn subtle parchment map border ring for circular maps
  if (map.biome !== 'ice_valley') {
    const radiusPx = (map.playableRadius / (span * 2)) * MAP_ART_RES;
    ctx.save();
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([8, 4]);
    ctx.beginPath();
    ctx.arc(MAP_ART_RES / 2, MAP_ART_RES / 2, radiusPx + 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 4) Procedural illustrated biome landmarks (houses, trees, pyramids, glaciers, crags, crypts)
  const avoidCheck = (wx: number, wz: number): boolean => {
    for (const p of map.portals) {
      if (Math.hypot(wx - p.x, wz - p.z) < 12) return true;
    }
    if (map.bossSpawn && Math.hypot(wx - map.bossSpawn.x, wz - map.bossSpawn.z) < 14) return true;
    return false;
  };

  // Place actual static landmarks first
  for (let i = 0; i < map.landmarks.length; i++) {
    const lm = map.landmarks[i];
    const [px, py] = worldToPx(lm.x, lm.z);
    if (lm.kind === 'village_house') {
      drawCottageIllustration(ctx, px, py, 16);
    } else if (lm.kind === 'ghost_crypt') {
      drawGravestoneIllustration(ctx, px, py, 13);
    } else if (lm.kind === 'village_fountain') {
      ctx.save();
      ctx.fillStyle = '#7ad4f2';
      ctx.strokeStyle = '#5a4326';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, py, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e0f7ff';
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (lm.kind === 'cave_pillar') {
      drawMountainOrPeakIllustration(ctx, px, py, 13, 'crag');
    }
  }

  // Scatter decorative hand-illustrated biome props strictly on walkable/blocked non-road spots
  const propCount = map.biome === 'heaven_forest' ? 115 : map.biome === 'village' ? 78 : 70;
  for (let i = 0; i < propCount; i++) {
    const seed = i * 19.73 + map.playableRadius * 3.1;
    const rx = (hash2D(seed) - 0.5) * 2 * map.playableRadius * 0.94;
    const rz = (hash2D(seed + 7.13) - 0.5) * 2 * map.playableRadius * 0.94;
    if (avoidCheck(rx, rz)) continue;

    const gx = Math.floor(((rx / (span * 2)) + 0.5) * MAP_GRID_RES);
    const gz = Math.floor(((rz / (span * 2)) + 0.5) * MAP_GRID_RES);
    if (gx < 0 || gz < 0 || gx >= MAP_GRID_RES || gz >= MAP_GRID_RES) continue;
    const ck = cellKinds[gz * MAP_GRID_RES + gx];
    if (ck === 0 || ck === 2 || ck === 3) continue;

    const [px, py] = worldToPx(rx, rz);
    const scale = 8.5 + hash2D(seed + 3.4) * 5.5;

    if (map.biome === 'village') {
      drawTreeIllustration(ctx, px, py, scale, i % 4 === 0 ? 'pine' : 'oak', seed);
    } else if (map.biome === 'heaven_forest') {
      drawTreeIllustration(ctx, px, py, scale * 1.08, i % 3 === 0 ? 'pine' : 'oak', seed);
    } else if (map.biome === 'ice_valley') {
      drawMountainOrPeakIllustration(ctx, px, py, scale * 1.18, 'ice');
    } else if (map.biome === 'pharaoh_temple') {
      if (i % 5 === 0) {
        drawMountainOrPeakIllustration(ctx, px, py, scale * 1.18, 'pyramid');
      } else if (i % 3 === 0) {
        drawTreeIllustration(ctx, px, py, scale * 0.95, 'palm', seed);
      }
    } else if (map.biome === 'ghost_wasteland') {
      if (i % 2 === 0) {
        drawTreeIllustration(ctx, px, py, scale * 0.95, 'dead', seed);
      } else {
        drawGravestoneIllustration(ctx, px, py, scale * 0.72);
      }
    } else if (map.biome === 'demon_cave') {
      drawMountainOrPeakIllustration(ctx, px, py, scale * 1.15, 'crag');
    }
  }

  // 5) Subtle warm antique vignette + double hand-drawn cartographic frame
  const vig = ctx.createRadialGradient(
    MAP_ART_RES / 2,
    MAP_ART_RES / 2,
    MAP_ART_RES * 0.34,
    MAP_ART_RES / 2,
    MAP_ART_RES / 2,
    MAP_ART_RES * 0.72,
  );
  vig.addColorStop(0, 'rgba(60, 40, 18, 0)');
  vig.addColorStop(1, 'rgba(42, 26, 12, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, MAP_ART_RES, MAP_ART_RES);

  ctx.strokeStyle = 'rgba(84, 56, 26, 0.72)';
  ctx.lineWidth = 4;
  ctx.strokeRect(7, 7, MAP_ART_RES - 14, MAP_ART_RES - 14);
  ctx.strokeStyle = 'rgba(218, 178, 96, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(13, 13, MAP_ART_RES - 26, MAP_ART_RES - 26);

  // 6) Crisp ornate Compass Rose on every map (top-right corner)
  drawCompassRose(ctx, MAP_ART_RES - 58, 62, 34);

  if (useCache) {
    cachedTerrainCanvas.set(map.mapId, art);
  }
  return art;
}

const CELL_LABEL_TH: Record<CellKind, string> = {
  walkable: 'เดินได้',
  road: 'เส้นทางหลัก / สะพาน',
  water: 'น้ำ / หุบเหว (เดินผ่านไม่ได้)',
  blocked: 'สิ่งกีดขวาง / หน้าผา (เดินผ่านไม่ได้)',
  out: 'นอกขอบเขตแผนที่',
};

export const TerrainWorldMapModal: React.FC<TerrainWorldMapModalProps> = React.memo(
  ({
    minimap,
    currentMapId,
    scrollCount,
    dungeonTickets,
    playerLevel,
    getObstacles,
    onSelectWarpDestination,
    onOpenShop,
    onClose,
  }) => {
    const [selectedMapId, setSelectedMapId] = useState<string>(() => {
      const found = NORMAL_WORLD_MAPS.find((m) => m.mapId === currentMapId);
      return found ? found.mapId : NORMAL_WORLD_MAPS[0].mapId;
    });
    const [notice, setNotice] = useState<string | null>(null);
    const [inspected, setInspected] = useState<{ x: number; z: number; kind: CellKind } | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const selectedMap = useMemo<WorldMapData>(
      () => NORMAL_WORLD_MAPS.find((m) => m.mapId === selectedMapId) ?? NORMAL_WORLD_MAPS[0],
      [selectedMapId],
    );

    const visiblePortals = useMemo(
      () => selectedMap.portals.filter((p) => NORMAL_MAP_ID_SET.has(p.targetMapId)),
      [selectedMap],
    );

    const isViewingCurrent = selectedMap.mapId === currentMapId;
    const span = selectedMap.playableRadius * 1.08;

    const mapWarpPoints = useMemo(
      () =>
        ALL_WARP_DESTINATIONS.filter(
          (d) => d.mapId === selectedMap.mapId && NORMAL_MAP_ID_SET.has(d.mapId),
        ),
      [selectedMap.mapId],
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const obstacles = isViewingCurrent && getObstacles ? getObstacles() : undefined;
      const src = renderTerrainCanvas(selectedMap, obstacles);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    }, [selectedMap, isViewingCurrent, getObstacles]);

    useEffect(() => {
      setInspected(null);
      setNotice(null);
    }, [selectedMapId]);

    const toPct = (wx: number, wz: number): { left: number; top: number } => ({
      left: Math.max(3, Math.min(97, ((wx / (span * 2)) + 0.5) * 100)),
      top: Math.max(3, Math.min(97, ((wz / (span * 2)) + 0.5) * 100)),
    });

    const handleTriggerWarp = (dest: WarpDestinationOption) => {
      if (scrollCount <= 0) {
        setNotice('ต้องมีคำภีวาป 1 ใบเพื่อวาร์ปไปยังจุดนี้');
        return;
      }
      if (dest.minLevel && playerLevel < dest.minLevel) {
        setNotice(`ต้องการเลเวล Lv.${dest.minLevel} ขึ้นไป`);
        return;
      }
      if (dest.requiresDungeonTicket && dungeonTickets <= 0) {
        setNotice('ต้องมีใบดัน (LV30+) 1 ใบ');
        return;
      }
      onSelectWarpDestination(dest);
      onClose();
    };

    const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const nz = (e.clientY - rect.top) / rect.height - 0.5;
      const wx = nx * span * 2;
      const wz = nz * span * 2;
      const obstacles = isViewingCurrent && getObstacles ? getObstacles() : undefined;
      const res = classifyTerrainPoint(wx, wz, selectedMap, obstacles);
      setInspected({ x: Math.round(wx), z: Math.round(wz), kind: res.kind });
    };

    const arrowDeg = 180 - (minimap.playerYaw * 180) / Math.PI;
    const playerPos = toPct(minimap.playerX, minimap.playerZ);

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-2 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="แผนที่ภูมิประเทศและจุดวาป"
      >
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="flex max-h-[92dvh] w-[min(96vw,800px)] flex-col overflow-hidden rounded-xl border border-[#cfa15a]/90 bg-[#140e09]/88 text-amber-100 shadow-[0_16px_48px_rgba(0,0,0,0.85)] backdrop-blur-md"
        >
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#cfa15a]/45 bg-[#1e150c]/85 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <Compass className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="truncate font-display text-sm font-black text-amber-100 sm:text-base">
                  แผนที่ภูมิประเทศ · {selectedMap.name}
                </h2>
                <div className="text-[10.5px] text-amber-200/80">
                  {MAP_BIOME_LABELS[selectedMap.biome] ?? ''}
                  {isViewingCurrent
                    ? ` · ตำแหน่งคุณ X:${Math.round(minimap.playerX)}, Y:${Math.round(minimap.playerZ)}`
                    : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-extrabold tabular-nums ${
                  scrollCount > 0
                    ? 'border-sky-300/60 bg-sky-950/55 text-sky-200'
                    : 'border-rose-400/55 bg-rose-950/55 text-rose-200'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>คำภีวาป {scrollCount.toLocaleString()} ใบ</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดแผนที่"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#cfa15a]/70 bg-stone-950/85 text-amber-200 hover:bg-stone-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Normal Maps Tab Selector (Dungeon maps excluded) */}
          <div className="flex gap-1.5 overflow-x-auto border-b border-amber-500/25 bg-black/30 px-3 py-2">
            {NORMAL_WORLD_MAPS.map((m) => {
              const active = m.mapId === selectedMap.mapId;
              const here = m.mapId === currentMapId;
              return (
                <button
                  key={m.mapId}
                  type="button"
                  onClick={() => setSelectedMapId(m.mapId)}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-[11px] font-extrabold transition-colors ${
                    active
                      ? 'border-amber-300 bg-amber-800/70 text-amber-50 shadow-[0_0_12px_rgba(251,191,36,0.38)]'
                      : 'border-amber-500/25 bg-stone-950/60 text-amber-200/80 hover:border-amber-400/55 hover:bg-stone-900/75'
                  }`}
                >
                  {here && (
                    <span
                      className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]"
                      title="แผนที่ปัจจุบัน"
                    />
                  )}
                  <span>{m.name}</span>
                </button>
              );
            })}
          </div>

          {/* Main Body */}
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 sm:flex-row">
            {/* Illustrated Parchment Terrain Map */}
            <div className="flex flex-1 flex-col items-center gap-2">
              <div
                onClick={handleMapClick}
                className="relative aspect-square w-full max-w-[460px] cursor-crosshair overflow-hidden rounded-xl border-2 border-[#d1a85e]/90 bg-[#3a2816] shadow-[0_8px_28px_rgba(0,0,0,0.65),inset_0_0_18px_rgba(0,0,0,0.45)]"
              >
                <canvas
                  ref={canvasRef}
                  width={MAP_ART_RES}
                  height={MAP_ART_RES}
                  className="block h-full w-full select-none"
                />

                {/* Compass Directions */}
                <span className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 flex h-5 w-5 items-center justify-center rounded-full border border-[#cfa15a]/75 bg-[#20160c]/85 text-[10px] font-black text-amber-200 shadow">
                  N
                </span>
                <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 flex h-5 w-5 items-center justify-center rounded-full border border-[#cfa15a]/65 bg-[#20160c]/80 text-[10px] font-black text-amber-200/90 shadow">
                  S
                </span>
                <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full border border-[#cfa15a]/65 bg-[#20160c]/80 text-[10px] font-black text-amber-200/90 shadow">
                  W
                </span>
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full border border-[#cfa15a]/65 bg-[#20160c]/80 text-[10px] font-black text-amber-200/90 shadow">
                  E
                </span>

                {/* Live Entities (clean subtle dots, boss skull medallion) */}
                {isViewingCurrent &&
                  minimap.entities.map((ent, idx) => {
                    if (ent.kind === 'portal') return null;
                    const pt = toPct(ent.x, ent.z);
                    if (ent.kind === 'npc') {
                      return (
                        <span
                          key={`npc-${idx}`}
                          title="NPC"
                          style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                          className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-950 bg-amber-300 shadow-[0_0_6px_rgba(251,191,36,0.95)]"
                        />
                      );
                    }
                    if (ent.kind === 'player') {
                      return (
                        <span
                          key={`pl-${idx}`}
                          title="ผู้เล่นอื่น"
                          style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                          className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-emerald-950 bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]"
                        />
                      );
                    }
                    if (ent.kind === 'boss') {
                      return (
                        <span
                          key={`boss-${idx}`}
                          title="บอส"
                          style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                          className="pointer-events-none absolute z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-amber-200 bg-rose-700/95 text-amber-100 shadow-[0_0_12px_rgba(244,63,94,0.95)]"
                        >
                          <Skull className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      );
                    }
                    return (
                      <span
                        key={`m-${idx}`}
                        style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                        className="pointer-events-none absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-600/80 shadow-[0_0_3px_rgba(0,0,0,0.6)]"
                      />
                    );
                  })}

                {/* Static Boss Spawn Marker when previewing other maps */}
                {!isViewingCurrent && selectedMap.bossSpawn && (() => {
                  const pt = toPct(selectedMap.bossSpawn.x, selectedMap.bossSpawn.z);
                  return (
                    <span
                      title={`${selectedMap.bossSpawn.name} (Lv.${selectedMap.bossSpawn.level})`}
                      style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                      className="pointer-events-none absolute z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-amber-200 bg-rose-700/95 text-amber-100 shadow-[0_0_10px_rgba(244,63,94,0.85)]"
                    >
                      <Skull className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  );
                })()}

                {/* Crystal Portal Pins (normal maps only) */}
                {visiblePortals.map((p) => {
                  const pt = toPct(p.x, p.z);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedMapId(p.targetMapId);
                      }}
                      title={`ประตูวาป: ${p.label} (แตะเพื่อดูแผนที่ปลายทาง)`}
                      style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                      className="absolute z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 rotate-45 items-center justify-center border-2 border-cyan-100 bg-sky-500/95 shadow-[0_0_12px_rgba(56,189,248,0.95)] transition hover:scale-125"
                    />
                  );
                })}

                {/* Clickable Warp Scroll Waypoint Pins */}
                {mapWarpPoints.map((dest) => {
                  const pt = toPct(dest.spawnX, dest.spawnZ);
                  const blocked =
                    scrollCount <= 0 ||
                    Boolean(dest.minLevel && playerLevel < dest.minLevel) ||
                    Boolean(dest.requiresDungeonTicket && dungeonTickets <= 0);
                  return (
                    <button
                      key={dest.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTriggerWarp(dest);
                      }}
                      title={
                        blocked
                          ? `${dest.label} · ${scrollCount <= 0 ? 'ต้องใช้คำภีวาป 1 ใบ' : 'ยังไม่ผ่านเงื่อนไข'}`
                          : `คลิกเพื่อวาปไป: ${dest.label}`
                      }
                      style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                      className={`group absolute z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center ${
                        blocked ? 'opacity-90' : 'hover:z-30'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-full border-2 shadow-lg transition group-hover:scale-115 ${
                          blocked
                            ? 'border-amber-200/75 bg-stone-900/90 text-amber-200'
                            : 'border-cyan-100 bg-violet-600/95 text-cyan-100 shadow-[0_0_14px_rgba(139,92,246,0.95)] animate-pulse'
                        }`}
                      >
                        {blocked ? (
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <MapPin className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                      <span className="mt-0.5 max-w-[116px] truncate rounded border border-amber-400/40 bg-black/80 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-100 shadow">
                        {dest.label}
                      </span>
                    </button>
                  );
                })}

                {/* Player Current Position Pin */}
                {isViewingCurrent && (
                  <div
                    style={{ left: `${playerPos.left}%`, top: `${playerPos.top}%` }}
                    className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
                    title="ตำแหน่งของคุณ"
                  >
                    <span className="absolute -inset-2 animate-ping rounded-full bg-amber-300/45" />
                    <span
                      className="relative flex h-6 w-6 items-center justify-center rounded-full border-2 border-amber-200 bg-stone-950/90 text-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.95)]"
                      style={{ transform: `rotate(${arrowDeg}deg)` }}
                    >
                      <Navigation className="h-3.5 w-3.5 fill-amber-300" aria-hidden="true" />
                    </span>
                  </div>
                )}

                {/* Inspected Coordinate Pin */}
                {inspected && (() => {
                  const pt = toPct(inspected.x, inspected.z);
                  return (
                    <span
                      style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                      className="pointer-events-none absolute z-20 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-transparent shadow"
                    />
                  );
                })()}
              </div>

              {/* Inspected Readout */}
              <div className="flex w-full max-w-[460px] flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-black/45 px-3 py-1.5 text-[11px]">
                {inspected ? (
                  <>
                    <span className="font-bold tabular-nums text-amber-100">
                      พิกัด X: {inspected.x}, Y: {inspected.z}
                    </span>
                    <span
                      className={`font-extrabold ${
                        inspected.kind === 'road' || inspected.kind === 'walkable'
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {CELL_LABEL_TH[inspected.kind]}
                    </span>
                  </>
                ) : (
                  <span className="text-amber-200/80">
                    แตะพื้นที่บนแผนที่เพื่อตรวจสอบเส้นทางเดิน หรือแตะหมุดจุดวาปเพื่อวาร์ปทันที
                  </span>
                )}
              </div>
            </div>

            {/* Right Sidebar: Warp Destinations & Legend */}
            <div className="flex w-full shrink-0 flex-col gap-2.5 sm:w-[248px]">
              {/* Notice Banner */}
              {(notice || scrollCount <= 0) && (
                <div className="space-y-1.5 rounded-lg border border-rose-400/50 bg-rose-950/65 p-2.5 text-[11px] text-rose-100">
                  <div>{notice ?? 'ไม่มีคำภีวาป · ต้องใช้คำภีวาป 1 ใบเพื่อวาร์ปทันที'}</div>
                  {scrollCount <= 0 && onOpenShop && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenShop();
                      }}
                      className="knight-btn knight-ornate-btn w-full rounded px-2.5 py-1 text-[11px] font-extrabold text-amber-100"
                    >
                      ไปที่ร้านค้า
                    </button>
                  )}
                </div>
              )}

              {/* Warp Points for Selected Map */}
              <div className="rounded-lg border border-amber-500/35 bg-black/45 p-2.5">
                <div className="mb-2 text-[11.5px] font-extrabold text-cyan-200">
                  จุดวาปในแผนที่นี้ ({mapWarpPoints.length})
                </div>
                <div className="space-y-1.5">
                  {mapWarpPoints.map((dest) => {
                    const missingLevel = Boolean(dest.minLevel && playerLevel < dest.minLevel);
                    const blocked = scrollCount <= 0 || missingLevel;
                    return (
                      <button
                        key={dest.id}
                        type="button"
                        onClick={() => handleTriggerWarp(dest)}
                        className={`flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left text-[11px] transition-colors ${
                          blocked
                            ? 'border-stone-600/60 bg-stone-950/65 text-stone-300 opacity-80 hover:border-rose-400/60'
                            : 'border-cyan-400/55 bg-violet-950/55 text-cyan-50 hover:border-cyan-200 hover:bg-violet-900/75'
                        }`}
                      >
                        {blocked ? (
                          <Lock className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
                        ) : (
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-extrabold">{dest.label}</div>
                          <div className="text-[9.5px] text-amber-200/75">
                            {missingLevel
                              ? `ต้องการ Lv.${dest.minLevel}`
                              : scrollCount <= 0
                                ? 'ต้องมีคำภีวาป 1 ใบ'
                                : 'แตะเพื่อวาปทันที (คำภีวาป 1)'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Portals List (normal maps only) */}
              {visiblePortals.length > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-black/45 p-2.5">
                  <div className="mb-1.5 text-[11px] font-extrabold text-sky-200">
                    ประตูเชื่อมต่อไปยังแผนที่อื่น
                  </div>
                  <div className="space-y-1">
                    {visiblePortals.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedMapId(p.targetMapId)}
                        className="flex w-full items-center gap-2 rounded border border-sky-400/35 bg-sky-950/40 px-2 py-1.5 text-left text-[10.5px] text-sky-100 hover:border-sky-300/75"
                      >
                        <span className="h-2 w-2 shrink-0 rotate-45 bg-sky-400" />
                        <span className="truncate">{p.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Terrain Legend */}
              <div className="rounded-lg border border-amber-500/25 bg-black/40 p-2.5 text-[10.5px]">
                <div className="mb-1.5 font-extrabold text-amber-200">คำอธิบายสัญลักษณ์</div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-amber-100/85">
                  <div className="flex items-center gap-1.5">
                    <Navigation className="h-3 w-3 shrink-0 fill-amber-300 text-amber-200" />
                    <span>ตำแหน่งคุณ</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3 w-3 shrink-0 text-violet-300" />
                    <span>จุดวาป (คำภี)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 shrink-0 rotate-45 bg-sky-400" />
                    <span>ประตูวาป</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-300" />
                    <span>NPC</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Skull className="h-3 w-3 shrink-0 text-rose-400" />
                    <span>บอส</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                    <span>ผู้เล่นอื่น</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  },
);
