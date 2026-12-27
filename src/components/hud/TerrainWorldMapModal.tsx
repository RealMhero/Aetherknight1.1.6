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

const MAP_GRID_RES = 152;
const cachedTerrainCanvas = new Map<string, HTMLCanvasElement>();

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
  } else if (biome === 'demon_cave' || biome === 'demon_dungeon') {
    if (Math.abs(wx) < 4.6 && wz > -65 && wz < 65) {
      return { kind: 'road', height };
    }
  } else if (biome === 'ice_valley') {
    if (Math.hypot(wx, wz) < 28 || Math.hypot(wx, wz - 158) < 18 || Math.hypot(wx, wz + 158) < 20) {
      return { kind: 'road', height };
    }
  }

  // Steep slope cliff detection (height gradient)
  const eps = Math.max(1.2, map.playableRadius / 65);
  const hx = groundHeightAt(wx + eps, wz, biome) - groundHeightAt(wx - eps, wz, biome);
  const hz = groundHeightAt(wx, wz + eps, biome) - groundHeightAt(wx, wz - eps, biome);
  const slope = Math.hypot(hx, hz) / (eps * 2);
  if (biome !== 'ice_valley' && biome !== 'demon_dungeon' && slope > 0.78) {
    return { kind: 'blocked', height };
  }

  return { kind: 'walkable', height };
}

function getBiomeColors(biome: MapBiome): {
  walk: [number, number, number];
  road: [number, number, number];
  water: [number, number, number];
  blocked: [number, number, number];
} {
  switch (biome) {
    case 'village':
      return { walk: [66, 118, 72], road: [216, 184, 118], water: [46, 120, 186], blocked: [130, 52, 54] };
    case 'heaven_forest':
      return { walk: [54, 112, 78], road: [212, 180, 112], water: [42, 114, 182], blocked: [132, 50, 52] };
    case 'ice_valley':
      return { walk: [112, 162, 198], road: [224, 240, 250], water: [28, 76, 138], blocked: [92, 46, 78] };
    case 'ghost_wasteland':
      return { walk: [92, 92, 108], road: [182, 164, 132], water: [58, 86, 132], blocked: [122, 46, 62] };
    case 'pharaoh_temple':
      return { walk: [158, 122, 72], road: [232, 200, 134], water: [44, 108, 164], blocked: [132, 48, 42] };
    case 'demon_cave':
      return { walk: [98, 62, 62], road: [192, 134, 96], water: [196, 78, 38], blocked: [68, 24, 30] };
    case 'demon_dungeon':
      return { walk: [82, 46, 66], road: [186, 118, 134], water: [168, 48, 42], blocked: [48, 18, 30] };
    default:
      return { walk: [70, 106, 76], road: [210, 180, 120], water: [44, 114, 182], blocked: [130, 52, 54] };
  }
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

  const canvas = document.createElement('canvas');
  canvas.width = MAP_GRID_RES;
  canvas.height = MAP_GRID_RES;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(MAP_GRID_RES, MAP_GRID_RES);
  const data = img.data;
  const span = map.playableRadius * 1.08;
  const palette = getBiomeColors(map.biome);

  for (let py = 0; py < MAP_GRID_RES; py++) {
    const wz = ((py + 0.5) / MAP_GRID_RES - 0.5) * 2 * span;
    for (let px = 0; px < MAP_GRID_RES; px++) {
      const wx = ((px + 0.5) / MAP_GRID_RES - 0.5) * 2 * span;
      const idx = (py * MAP_GRID_RES + px) * 4;
      const res = classifyTerrainPoint(wx, wz, map, liveObstacles);

      if (res.kind === 'out') {
        data[idx] = 16;
        data[idx + 1] = 14;
        data[idx + 2] = 18;
        data[idx + 3] = 95;
        continue;
      }

      const shade = Math.max(-22, Math.min(24, Math.round(res.height * 1.15)));
      const contour = Math.abs((res.height % 4) + 4) % 4 < 0.22 ? 12 : 0;

      if (res.kind === 'road') {
        data[idx] = Math.min(255, Math.max(0, palette.road[0] + shade * 0.5));
        data[idx + 1] = Math.min(255, Math.max(0, palette.road[1] + shade * 0.5));
        data[idx + 2] = Math.min(255, Math.max(0, palette.road[2] + shade * 0.4));
        data[idx + 3] = 225;
      } else if (res.kind === 'water') {
        data[idx] = palette.water[0];
        data[idx + 1] = palette.water[1];
        data[idx + 2] = palette.water[2];
        data[idx + 3] = 220;
      } else if (res.kind === 'blocked') {
        // Subtle diagonal hatch texture for impassable terrain
        const hatch = (px + py) % 6 < 2 ? 22 : -10;
        data[idx] = Math.min(255, Math.max(0, palette.blocked[0] + hatch));
        data[idx + 1] = Math.min(255, Math.max(0, palette.blocked[1] + hatch * 0.4));
        data[idx + 2] = Math.min(255, Math.max(0, palette.blocked[2] + hatch * 0.4));
        data[idx + 3] = 220;
      } else {
        data[idx] = Math.min(255, Math.max(0, palette.walk[0] + shade + contour));
        data[idx + 1] = Math.min(255, Math.max(0, palette.walk[1] + shade + contour));
        data[idx + 2] = Math.min(255, Math.max(0, palette.walk[2] + shade + contour));
        data[idx + 3] = 200;
      }
    }
  }

  ctx.putImageData(img, 0, 0);

  // Crisp subtle grid lines & boundary circle
  ctx.strokeStyle = 'rgba(255, 232, 175, 0.14)';
  ctx.lineWidth = 0.6;
  for (let i = 1; i < 4; i++) {
    const pos = (MAP_GRID_RES * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, MAP_GRID_RES);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(MAP_GRID_RES, pos);
    ctx.stroke();
  }

  if (map.biome !== 'ice_valley') {
    const radiusPx = (map.playableRadius / (span * 2)) * MAP_GRID_RES;
    ctx.strokeStyle = 'rgba(235, 198, 118, 0.65)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(MAP_GRID_RES / 2, MAP_GRID_RES / 2, radiusPx, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (useCache) {
    cachedTerrainCanvas.set(map.mapId, canvas);
  }
  return canvas;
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
      const found = ALL_DEFAULT_MAPS.find((m) => m.mapId === currentMapId);
      return found ? found.mapId : ALL_DEFAULT_MAPS[0].mapId;
    });
    const [notice, setNotice] = useState<string | null>(null);
    const [inspected, setInspected] = useState<{ x: number; z: number; kind: CellKind } | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const selectedMap = useMemo<WorldMapData>(
      () => ALL_DEFAULT_MAPS.find((m) => m.mapId === selectedMapId) ?? ALL_DEFAULT_MAPS[0],
      [selectedMapId],
    );

    const isViewingCurrent = selectedMap.mapId === currentMapId;
    const span = selectedMap.playableRadius * 1.08;

    const mapWarpPoints = useMemo(
      () => ALL_WARP_DESTINATIONS.filter((d) => d.mapId === selectedMap.mapId),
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
      ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    }, [selectedMap, isViewingCurrent, getObstacles]);

    useEffect(() => {
      setInspected(null);
      setNotice(null);
    }, [selectedMapId]);

    const toPct = (wx: number, wz: number): { left: number; top: number } => ({
      left: Math.max(2, Math.min(98, ((wx / (span * 2)) + 0.5) * 100)),
      top: Math.max(2, Math.min(98, ((wz / (span * 2)) + 0.5) * 100)),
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
        setNotice('ต้องมีใบดัน (LV30+) 1 ใบเพื่อเข้าดันเจี้ยน');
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
        className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-2 sm:p-4"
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
          className="flex max-h-[92dvh] w-[min(96vw,780px)] flex-col overflow-hidden rounded-xl border border-[#cfa15a]/85 bg-[#120e0a]/72 text-amber-100 shadow-[0_12px_42px_rgba(0,0,0,0.8)] backdrop-blur-md"
        >
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#cfa15a]/45 bg-[#1b140d]/65 px-3.5 py-2.5">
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
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#cfa15a]/70 bg-stone-950/80 text-amber-200 hover:bg-stone-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* All Maps Tab Selector */}
          <div className="flex gap-1.5 overflow-x-auto border-b border-amber-500/25 bg-black/25 px-3 py-2">
            {ALL_DEFAULT_MAPS.map((m) => {
              const active = m.mapId === selectedMap.mapId;
              const here = m.mapId === currentMapId;
              return (
                <button
                  key={m.mapId}
                  type="button"
                  onClick={() => setSelectedMapId(m.mapId)}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-[11px] font-extrabold transition-colors ${
                    active
                      ? 'border-amber-300 bg-amber-800/65 text-amber-50 shadow-[0_0_10px_rgba(251,191,36,0.35)]'
                      : 'border-amber-500/25 bg-stone-950/55 text-amber-200/80 hover:border-amber-400/55 hover:bg-stone-900/70'
                  }`}
                >
                  {here && (
                    <span
                      className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]"
                      title="แผนที่ปัจจุบัน"
                    />
                  )}
                  <span>{m.name}</span>
                  {m.mapId === DEMON_DUNGEON_MAP_ID && (
                    <span className="text-[9.5px] text-rose-300">Lv.30+</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Main Body */}
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3 sm:flex-row">
            {/* Terrain Map Canvas Container */}
            <div className="flex flex-1 flex-col items-center gap-2">
              <div
                onClick={handleMapClick}
                className="relative aspect-square w-full max-w-[440px] cursor-crosshair overflow-hidden rounded-xl border border-[#cfa15a]/70 bg-black/20 shadow-[inset_0_0_24px_rgba(0,0,0,0.65)]"
              >
                <canvas
                  ref={canvasRef}
                  width={456}
                  height={456}
                  className="block h-full w-full select-none"
                />

                {/* Compass Directions */}
                <span className="pointer-events-none absolute left-1/2 top-1.5 -translate-x-1/2 rounded bg-black/60 px-1.5 text-[10px] font-black text-amber-200">
                  N
                </span>
                <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 rounded bg-black/60 px-1.5 text-[10px] font-black text-amber-200/80">
                  S
                </span>
                <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 rounded bg-black/60 px-1.5 text-[10px] font-black text-amber-200/80">
                  W
                </span>
                <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 rounded bg-black/60 px-1.5 text-[10px] font-black text-amber-200/80">
                  E
                </span>

                {/* Live Entities (when viewing current map) */}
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
                          className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-950 bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.9)]"
                        />
                      );
                    }
                    if (ent.kind === 'player') {
                      return (
                        <span
                          key={`pl-${idx}`}
                          title="ผู้เล่นอื่น"
                          style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                          className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-emerald-950 bg-emerald-400"
                        />
                      );
                    }
                    if (ent.kind === 'boss') {
                      return (
                        <span
                          key={`boss-${idx}`}
                          title="บอส"
                          style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                          className="pointer-events-none absolute flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-amber-200 bg-rose-600/95 text-amber-100 shadow-[0_0_10px_rgba(244,63,94,0.9)]"
                        >
                          <Skull className="h-3 w-3" aria-hidden="true" />
                        </span>
                      );
                    }
                    return (
                      <span
                        key={`m-${idx}`}
                        style={{ left: `${pt.left}%`, top: `${pt.top}%` }}
                        className="pointer-events-none absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-400/85"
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
                      className="pointer-events-none absolute flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-amber-200 bg-rose-700/90 text-amber-100 shadow-[0_0_8px_rgba(244,63,94,0.8)]"
                    >
                      <Skull className="h-3 w-3" aria-hidden="true" />
                    </span>
                  );
                })()}

                {/* Map Portals */}
                {selectedMap.portals.map((p) => {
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
                      className="absolute flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 rotate-45 items-center justify-center border border-sky-100 bg-sky-500/90 shadow-[0_0_8px_rgba(56,189,248,0.95)] transition hover:scale-125"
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
                      className={`group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center ${
                        blocked ? 'opacity-80' : 'hover:z-30'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-full border-2 shadow-lg transition group-hover:scale-115 ${
                          blocked
                            ? 'border-stone-300/70 bg-stone-800/90 text-stone-300'
                            : 'border-cyan-100 bg-violet-600/95 text-cyan-100 shadow-[0_0_14px_rgba(139,92,246,0.95)] animate-pulse'
                        }`}
                      >
                        {blocked ? (
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <MapPin className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                      <span className="mt-0.5 max-w-[110px] truncate rounded bg-black/80 px-1.5 py-0.5 text-[9px] font-extrabold text-cyan-100 shadow">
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
                    <span className="absolute -inset-2 animate-ping rounded-full bg-amber-300/40" />
                    <span
                      className="relative flex h-6 w-6 items-center justify-center rounded-full border border-amber-200 bg-stone-950/85 text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.95)]"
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
                      className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-transparent shadow"
                    />
                  );
                })()}
              </div>

              {/* Inspected Readout */}
              <div className="flex w-full max-w-[440px] flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-black/40 px-3 py-1.5 text-[11px]">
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
                  <span className="text-amber-200/75">
                    แตะพื้นที่บนแผนที่เพื่อตรวจสอบเส้นทางเดิน หรือแตะหมุดจุดวาปเพื่อวาร์ปทันที
                  </span>
                )}
              </div>
            </div>

            {/* Right Sidebar: Warp Destinations & Legend */}
            <div className="flex w-full shrink-0 flex-col gap-2.5 sm:w-[248px]">
              {/* Notice Banner */}
              {(notice || scrollCount <= 0) && (
                <div className="space-y-1.5 rounded-lg border border-rose-400/50 bg-rose-950/60 p-2.5 text-[11px] text-rose-100">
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
              <div className="rounded-lg border border-amber-500/35 bg-black/40 p-2.5">
                <div className="mb-2 text-[11.5px] font-extrabold text-cyan-200">
                  จุดวาปในแผนที่นี้ ({mapWarpPoints.length})
                </div>
                <div className="space-y-1.5">
                  {mapWarpPoints.map((dest) => {
                    const missingLevel = Boolean(dest.minLevel && playerLevel < dest.minLevel);
                    const missingTicket = Boolean(dest.requiresDungeonTicket && dungeonTickets <= 0);
                    const blocked = scrollCount <= 0 || missingLevel || missingTicket;
                    return (
                      <button
                        key={dest.id}
                        type="button"
                        onClick={() => handleTriggerWarp(dest)}
                        className={`flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left text-[11px] transition-colors ${
                          blocked
                            ? 'border-stone-600/60 bg-stone-950/60 text-stone-300 opacity-75 hover:border-rose-400/60'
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
                              : missingTicket
                                ? 'ต้องมีใบดัน (LV30+) 1 ใบ'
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

              {/* Portals List */}
              {selectedMap.portals.length > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-black/40 p-2.5">
                  <div className="mb-1.5 text-[11px] font-extrabold text-sky-200">
                    ประตูเชื่อมต่อไปยังแผนที่อื่น
                  </div>
                  <div className="space-y-1">
                    {selectedMap.portals.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedMapId(p.targetMapId)}
                        className="flex w-full items-center gap-2 rounded border border-sky-400/30 bg-sky-950/35 px-2 py-1 text-left text-[10.5px] text-sky-100 hover:border-sky-300/70"
                      >
                        <span className="h-2 w-2 shrink-0 rotate-45 bg-sky-400" />
                        <span className="truncate">{p.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Terrain Legend */}
              <div className="rounded-lg border border-amber-500/25 bg-black/35 p-2.5 text-[10.5px]">
                <div className="mb-1.5 font-extrabold text-amber-200">คำอธิบายสัญลักษณ์</div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-amber-100/85">
                  <div className="flex items-center gap-1.5">
                    <span className="h-3 w-3 shrink-0 rounded-sm bg-[#427648]" />
                    <span>เดินได้</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-3 w-3 shrink-0 rounded-sm bg-[#d8b876]" />
                    <span>เส้นทาง / สะพาน</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-3 w-3 shrink-0 rounded-sm bg-[#823436]" />
                    <span>เดินผ่านไม่ได้</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-3 w-3 shrink-0 rounded-sm bg-[#2e78ba]" />
                    <span>น้ำ / เหว</span>
                  </div>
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
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400" />
                    <span>NPC</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Skull className="h-3 w-3 shrink-0 text-rose-400" />
                    <span>บอส</span>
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
