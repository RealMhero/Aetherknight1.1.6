import type { ComponentType } from 'react';
import type { GameHUDProps } from '../components/GameHUD';
import {
  type MapLoadSource,
  preloadAllWorldMaps,
  preloadUiAndMediaAssets,
} from '../firebase/mapService';
import {
  ALL_PRELOAD_MODEL_URLS,
  type AssetFetchMeta,
  markPatchFirstDownloadCompleted,
  ModelByteProgressTracker,
} from './assetDownloader';
import { preloadBlacksmithNpcModel } from './blacksmithNpc';
import {
  ensureCharacterSliceLoaded,
  getCharacterPreloadUrls,
  getCharacterUrlsForAppearance,
  preloadCharacterGlbModels,
} from './character/glbModels';
import { resolveBossKindForMap, type FantasyGameEngine, type HudSnapshot } from './GameEngine';
import { ACTIVE_MAP_ID, type PlayerSaveData, type WorldMapData } from './mapData';
import {
  getMonsterGlbFilesForMap,
  preloadAllMonsterGlbModels,
  preloadMonsterGlbModelsForMap,
} from './monsterGlbModels';
import { shouldUseLowMemoryAssetMode, type GameSettings } from './settings';
import { preloadVillageGuardModel } from './villageGuard';
import { preloadVillageNpcModels } from './villageNpcs';
import { preloadPharaohWorldModels } from './world/pharaohModels';
import { preloadTreeGlbModel } from './world/treeModel';

export interface UnifiedPreloadResult {
  engine: FantasyGameEngine;
  GameHUDComponent: ComponentType<GameHUDProps>;
  mapData: WorldMapData;
  mapSource: MapLoadSource;
}

export interface UnifiedPreloadOptions {
  mountEl: HTMLElement;
  settings: GameSettings;
  getLatestSave: () => PlayerSaveData | null;
  onHudUpdate: (snap: HudSnapshot) => void;
  onMapLoaded?: (mapData: WorldMapData, source: MapLoadSource) => void;
  onProgress: (pct: number, label: string, loadedMb?: number, totalMb?: number) => void;
  isCancelled: () => boolean;
}

function yieldNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

export async function preloadAllGameResources(
  options: UnifiedPreloadOptions,
): Promise<UnifiedPreloadResult | null> {
  const {
    mountEl,
    settings,
    getLatestSave,
    onHudUpdate,
    onMapLoaded,
    onProgress,
    isCancelled,
  } = options;

  const lowMem = shouldUseLowMemoryAssetMode();
  let highestPct = 2;
  let latestLabel = 'กำลังโหลดข้อมูลแผนที่และโมเดลมอนสเตอร์ 3D...';
  onProgress(highestPct, latestLabel);

  const [mapResult, engineMod, hudMod] = await Promise.all([
    preloadAllWorldMaps(ACTIVE_MAP_ID, (done, total, mapName) => {
      if (!isCancelled()) {
        latestLabel = `โหลดข้อมูลแมพ "${mapName}" (${done}/${total}) และแพทช์ 3D...`;
        onProgress(Math.max(highestPct, 3), latestLabel);
      }
    }),
    import('./GameEngine'),
    import('../components/GameHUD'),
  ]);

  if (isCancelled()) return null;

  const savedPre = getLatestSave();
  const savedExtraCharUrls = savedPre
    ? getCharacterUrlsForAppearance({
        characterClass: savedPre.characterClass ?? 'knight',
        armorTiers: [
          savedPre.equippedSet ?? 'lv1',
          ...(savedPre.equippedGear?.armor && savedPre.equippedGear.armor !== 'none'
            ? [savedPre.equippedGear.armor]
            : []),
        ],
        weaponTiers: [
          ...(savedPre.equippedGear?.sword && savedPre.equippedGear.sword !== 'none'
            ? [savedPre.equippedGear.sword]
            : []),
          ...(savedPre.equippedGear?.bow && savedPre.equippedGear.bow !== 'none'
            ? [savedPre.equippedGear.bow]
            : []),
          ...(savedPre.equippedGear?.orb && savedPre.equippedGear.orb !== 'none'
            ? [savedPre.equippedGear.orb]
            : []),
          ...(savedPre.equippedGear?.dagger && savedPre.equippedGear.dagger !== 'none'
            ? [savedPre.equippedGear.dagger]
            : []),
        ],
        includeTransform: Boolean(savedPre.isTransformed),
      })
    : [];

  const needPharaoh =
    !lowMem ||
    mapResult.mapData.biome === 'ghost_wasteland' ||
    mapResult.mapData.biome === 'pharaoh_temple';

  const activeBossKind = resolveBossKindForMap(mapResult.mapData);
  const trackerUrls = lowMem
    ? Array.from(
        new Set([
          ...getCharacterPreloadUrls(savedExtraCharUrls),
          '/models/npc1-v1.glb',
          '/models/npcyam-v1.glb',
          '/models/npc2-v1.glb',
          '/models/npc3-v1.glb',
          '/models/npc4-v1.glb',
          '/models/tonmai1-v1.glb',
          ...(needPharaoh ? ['/models/mapfalo-v1.glb', '/models/mapacc-v1.glb'] : []),
          ...getMonsterGlbFilesForMap(mapResult.mapData, activeBossKind).map(
            (f) => `/models/${f}`,
          ),
        ]),
      )
    : ALL_PRELOAD_MODEL_URLS;

  const tracker = new ModelByteProgressTracker(trackerUrls);

  const emitProgress = (label?: string) => {
    if (isCancelled()) return;
    if (label) latestLabel = label;
    const snap = tracker.getSnapshot();
    highestPct = Math.max(highestPct, Math.min(84, Math.round(4 + snap.fraction * 80)));
    onProgress(highestPct, latestLabel, snap.loadedMb, snap.totalMb);
  };

  emitProgress();

  const onBytes = (url: string, loaded: number, total: number, meta?: AssetFetchMeta) => {
    tracker.update(url, loaded, total, meta);
    emitProgress();
  };

  const recordFailure = (logicalPath: string, err: unknown) => {
    const reason = err instanceof Error ? err.message : String(err ?? 'Unknown error');
    emitProgress(`เตือน: โหลดไฟล์ ${logicalPath.split('/').pop() ?? logicalPath} ไม่สำเร็จ (${reason})`);
  };

  if (lowMem) {
    await preloadUiAndMediaAssets().catch((err) => {
      recordFailure('ui-media-assets', err);
    });
    if (isCancelled()) return null;
    await yieldNextFrame();
    await preloadCharacterGlbModels((_frac, label) => {
      emitProgress(label);
    }, onBytes, savedExtraCharUrls).catch((err) => {
      recordFailure('character-models', err);
    });
    if (isCancelled()) return null;
    await yieldNextFrame();
    await preloadBlacksmithNpcModel((_frac, label) => {
      emitProgress(label);
    }, onBytes).catch((err) => {
      recordFailure('npc1-v1.glb', err);
      return null;
    });
    await preloadVillageNpcModels((_frac, label) => {
      emitProgress(label);
    }, onBytes).catch((err) => {
      recordFailure('village-npcs', err);
    });
    await preloadVillageGuardModel((_frac, label) => {
      emitProgress(label);
    }, onBytes).catch((err) => {
      recordFailure('npcyam-v1.glb', err);
      return null;
    });
    await preloadTreeGlbModel((loaded, total, meta) =>
      onBytes('/models/tonmai1-v1.glb', loaded, total, meta),
    ).catch((err) => {
      recordFailure('tonmai1-v1.glb', err);
      return null;
    });
    if (needPharaoh) {
      await preloadPharaohWorldModels(onBytes).catch((err) => {
        recordFailure('pharaoh-models', err);
      });
    }
    await preloadMonsterGlbModelsForMap(
      mapResult.mapData,
      activeBossKind,
      (_frac, label) => emitProgress(label),
      onBytes,
    ).catch((err) => {
      recordFailure('monster-models', err);
    });
  } else {
    await Promise.all([
      preloadUiAndMediaAssets().catch((err) => {
        recordFailure('ui-media-assets', err);
      }),
      preloadCharacterGlbModels((_frac, label) => {
        emitProgress(label);
      }, onBytes).catch((err) => {
        recordFailure('character-models', err);
      }),
      preloadBlacksmithNpcModel((_frac, label) => {
        emitProgress(label);
      }, onBytes).catch((err) => {
        recordFailure('npc1-v1.glb', err);
        return null;
      }),
      preloadVillageNpcModels((_frac, label) => {
        emitProgress(label);
      }, onBytes).catch((err) => {
        recordFailure('village-npcs', err);
      }),
      preloadVillageGuardModel((_frac, label) => {
        emitProgress(label);
      }, onBytes).catch((err) => {
        recordFailure('npcyam-v1.glb', err);
        return null;
      }),
      preloadTreeGlbModel((loaded, total, meta) =>
        onBytes('/models/tonmai1-v1.glb', loaded, total, meta),
      ).catch((err) => {
        recordFailure('tonmai1-v1.glb', err);
        return null;
      }),
      preloadPharaohWorldModels(onBytes).catch((err) => {
        recordFailure('pharaoh-models', err);
      }),
      preloadAllMonsterGlbModels(
        onBytes,
        (done, total) => {
          emitProgress(`กำลังโหลดโมเดลมอนสเตอร์และบอสทั้งหมด (${done}/${total})...`);
        },
        yieldNextFrame,
      ).catch((err) => {
        recordFailure('monster-models', err);
      }),
    ]);
  }
  void ensureCharacterSliceLoaded;

  if (isCancelled()) return null;

  markPatchFirstDownloadCompleted();
  onMapLoaded?.(mapResult.mapData, mapResult.source);
  const fullSnap = tracker.getSnapshot();
  highestPct = Math.max(highestPct, 85);
  onProgress(highestPct, 'กำลังประกอบโลก 3D...', fullSnap.loadedMb, fullSnap.totalMb);

  // Stage 2: Frame-yielded 3D Engine construction
  const engine = await engineMod.FantasyGameEngine.createAsync(mountEl, onHudUpdate, {
    mapData: mapResult.mapData,
    initialPaused: true,
    yieldFrame: yieldNextFrame,
    isCancelled,
    onProgress: (enginePct, label) => {
      if (isCancelled()) return;
      const t = Math.min(1, Math.max(0, (enginePct - 46) / 48));
      highestPct = Math.max(highestPct, Math.min(99, Math.round(85 + t * 14)));
      onProgress(highestPct, label, fullSnap.loadedMb, fullSnap.totalMb);
    },
  });

  if (isCancelled()) {
    engine.dispose();
    return null;
  }

  engine.applySettings(settings);
  const saved = getLatestSave();
  if (saved) {
    engine.applyPlayerSave(saved);
  }

  await yieldNextFrame();
  if (isCancelled()) {
    engine.dispose();
    return null;
  }

  onProgress(100, 'โหลดข้อมูลทั้งหมดเสร็จสมบูรณ์ พร้อมเข้าสู่โลก 3D แล้ว', fullSnap.totalMb, fullSnap.totalMb);

  return {
    engine,
    GameHUDComponent: hudMod.GameHUD,
    mapData: mapResult.mapData,
    mapSource: mapResult.source,
  };
}
