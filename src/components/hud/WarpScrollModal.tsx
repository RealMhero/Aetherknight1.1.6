import React from 'react';
import { Compass, Lock, MapPin } from 'lucide-react';
import {
  ALL_DEFAULT_MAPS,
  DEMON_CAVE_MAP_ID,
  DEMON_DUNGEON_MAP_ID,
  MAP_BIOME_LABELS,
  MAP_SCENE_IMAGES,
  VILLAGE_MAP_ID,
  type WorldMapData,
} from '../../game/mapData';
import { OrnateModalFrame } from './OrnateModalFrame';

export interface WarpDestinationOption {
  id: string;
  mapId: string;
  label: string;
  subtitle: string;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  imageUrl: string;
  requiresDungeonTicket?: boolean;
  minLevel?: number;
}

export const ALL_WARP_DESTINATIONS: ReadonlyArray<WarpDestinationOption> = [
  ...ALL_DEFAULT_MAPS.map((m: WorldMapData): WarpDestinationOption => ({
    id: `warp_${m.mapId}`,
    mapId: m.mapId,
    label: m.name,
    subtitle: MAP_BIOME_LABELS[m.biome] ?? '',
    spawnX: m.playerSpawn.x,
    spawnZ: m.playerSpawn.z,
    spawnYaw: m.playerSpawn.yaw,
    imageUrl: MAP_SCENE_IMAGES[m.mapId] ?? MAP_SCENE_IMAGES[m.biome] ?? '',
    requiresDungeonTicket: m.mapId === DEMON_DUNGEON_MAP_ID,
    minLevel: m.mapId === DEMON_DUNGEON_MAP_ID ? 30 : undefined,
  })),
  {
    id: 'warp_village_mine',
    mapId: VILLAGE_MAP_ID,
    label: 'เขตเหมืองแร่คริสตั้น',
    subtitle: 'หมู่บ้านสเตมิน่า · ทางขึ้นหน้าผาเหมืองแร่',
    spawnX: 40.5,
    spawnZ: -1.5,
    spawnYaw: Math.PI,
    imageUrl: MAP_SCENE_IMAGES[VILLAGE_MAP_ID] ?? '',
  },
  {
    id: 'warp_dungeon_gate',
    mapId: DEMON_CAVE_MAP_ID,
    label: 'หน้าประตูทางเข้าดันเจี้ยน',
    subtitle: 'ถ้ำปีศาจ · จุดเข้าดันเจี้ยนบัลลังก์จอมมาร',
    spawnX: 0,
    spawnZ: -55.5,
    spawnYaw: Math.PI,
    imageUrl: MAP_SCENE_IMAGES[DEMON_CAVE_MAP_ID] ?? '',
  },
];

export interface WarpScrollModalProps {
  scrollCount: number;
  dungeonTickets: number;
  playerLevel: number;
  currentMapId: string;
  onSelectDestination: (dest: WarpDestinationOption) => void;
  onClose: () => void;
  onOpenShop?: () => void;
}

export const WarpScrollModal: React.FC<WarpScrollModalProps> = React.memo(
  ({
    scrollCount,
    dungeonTickets,
    playerLevel,
    currentMapId,
    onSelectDestination,
    onClose,
    onOpenShop,
  }) => {
    return (
      <div
        className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="หน้าต่างเลือกจุดวาป"
      >
        <div
          className="w-[min(95vw,680px)]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <OrnateModalFrame
            title="คำภีวาป · เลือกจุดวาป"
            onClose={onClose}
            bodyClassName="px-4 py-3 max-h-[82dvh] overflow-y-auto"
          >
            <div className="space-y-3 text-xs text-amber-100">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/35 bg-stone-950/85 px-3 py-2">
                <div className="flex items-center gap-2 font-bold text-amber-200">
                  <Compass className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <span>เลือกจุดหมายปลายทาง · ใช้คำภีวาป 1 ใบต่อครั้ง</span>
                </div>
                <div className="text-[11px] font-extrabold tabular-nums text-sky-300">
                  คำภีวาปคงเหลือ {scrollCount.toLocaleString()} ใบ
                </div>
              </div>

              {scrollCount <= 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-400/45 bg-rose-950/45 px-3 py-2 text-[11px] text-rose-100">
                  <span>คำภีวาปหมดแล้ว ซื้อได้ที่ร้านค้า (1 ใบ / 1,000 Gold) หรือร้าน Cash (100 ใบ / 50 Cash)</span>
                  {onOpenShop && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenShop();
                      }}
                      className="knight-btn knight-ornate-btn whitespace-nowrap rounded px-3 py-1 text-[11px] font-extrabold text-amber-100"
                    >
                      ไปที่ร้านค้า
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ALL_WARP_DESTINATIONS.map((dest) => {
                  const isCurrentMap = dest.mapId === currentMapId && dest.id === `warp_${currentMapId}`;
                  const missingLevel = Boolean(dest.minLevel && playerLevel < dest.minLevel);
                  const missingTicket = Boolean(dest.requiresDungeonTicket && dungeonTickets <= 0);
                  const blocked = scrollCount <= 0 || missingLevel || missingTicket;

                  return (
                    <button
                      key={dest.id}
                      type="button"
                      disabled={blocked}
                      onClick={() => onSelectDestination(dest)}
                      className={`group flex items-center gap-2.5 rounded-lg border p-2 text-left transition-colors ${
                        blocked
                          ? 'cursor-not-allowed border-stone-700/70 bg-stone-950/60 opacity-55'
                          : isCurrentMap
                            ? 'border-sky-400/55 bg-sky-950/35 hover:border-sky-300/80 hover:bg-sky-950/55'
                            : 'border-amber-500/35 bg-stone-950/85 hover:border-amber-300/70 hover:bg-stone-900/90'
                      }`}
                    >
                      <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded border border-amber-500/30 bg-stone-900">
                        {dest.imageUrl ? (
                          <img
                            src={dest.imageUrl}
                            alt={dest.label}
                            referrerPolicy="no-referrer"
                            draggable={false}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-amber-400/60">
                            <MapPin className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[12px] font-extrabold text-amber-100">
                            {dest.label}
                          </span>
                          {(missingLevel || missingTicket) && (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
                          )}
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-amber-200/75">
                          {dest.subtitle}
                        </div>
                        <div className="mt-1 text-[10px] font-bold text-amber-300/85">
                          {missingLevel
                            ? `ต้องการ Lv.${dest.minLevel}`
                            : missingTicket
                              ? 'ต้องมีใบดัน (LV30+) 1 ใบ'
                              : isCurrentMap
                                ? 'อยู่แผนที่นี้ · แตะเพื่อย้ายไปจุดเกิด'
                                : dest.requiresDungeonTicket
                                  ? `ใช้คำภีวาป 1 · ใบดัน 1 (มี ${dungeonTickets})`
                                  : 'ใช้คำภีวาป 1 ใบ'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);
