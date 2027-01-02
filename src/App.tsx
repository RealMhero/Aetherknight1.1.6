import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type { PortalTransitionState } from './components/GameHUD';
import type { WarpDestinationOption } from './components/hud/WarpScrollModal';
import { type CloudSaveStatus, HomeScreen, type PatchTelemetry } from './components/HomeScreen';
import { BackgroundPatchWidget } from './components/hud/BackgroundPatchWidget';
import { AetherKnightWebsite } from './components/portal/AetherKnightWebsite';
import {
  createTopUpOrder,
  DEFAULT_LEADERBOARD,
  DEFAULT_LIBRARY_GUIDES,
  DEFAULT_NEWS,
  DEFAULT_SERVER_STATS,
  fetchUserTopUpHistory,
  type PaymentMethodId,
  type PortalOverviewData,
  seedPortalCollectionsAsAdmin,
  TOPUP_ENABLED,
  type TopUpOrderRecord,
  type TopUpPackageId,
  wipeAllOldCharacterDataAsAdmin,
} from './firebase/portalService';

async function importWithRetry<T>(loader: () => Promise<T>, attempts = 4): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await loader();
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 500 * (i + 1)));
      }
    }
  }
  throw lastErr;
}

const CharacterSelectScreen = React.lazy(() =>
  importWithRetry(() => import('./components/CharacterSelectScreen')).then((m) => ({
    default: m.CharacterSelectScreen,
  })),
);
const GameHUD = React.lazy(() =>
  importWithRetry(() => import('./components/GameHUD')).then((m) => ({
    default: m.GameHUD,
  })),
);
const BlacksmithModal = React.lazy(() =>
  importWithRetry(() => import('./components/hud/BlacksmithModal')).then((m) => ({
    default: m.BlacksmithModal,
  })),
);
const NpcQuestModal = React.lazy(() =>
  importWithRetry(() => import('./components/hud/NpcQuestModal')).then((m) => ({
    default: m.NpcQuestModal,
  })),
);
const StoryCutsceneModal = React.lazy(() =>
  importWithRetry(() => import('./components/hud/StoryCutsceneModal')).then((m) => ({
    default: m.StoryCutsceneModal,
  })),
);
import type { StoryNpcId } from './game/questData';
import {
  buildStoryQuestStorageKey,
  createDefaultStoryQuestState,
  deleteLocalStoryQuestState,
} from './game/questEngine';
import { getStoryCutsceneById, getUnlockedCutsceneIds } from './game/storyCutscenes';
import {
  auth,
  checkFirebaseAuthDomain,
  type FirebaseAuthDomainStatus,
  formatFirebaseAuthError,
  formatFirestoreSaveError,
  registerWithEmail,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutAccount,
  testConnection,
  USE_REALTIME_DATABASE,
} from './firebase/client';
import { buildGameServerUrl } from './config/gameServerConfig';
import {
  fetchDashboardStats,
  fetchServerStatus,
  MAINTENANCE_NOTICE_MESSAGE,
  SERVER_STATUS_POLL_MS,
} from './firebase/aetherknightDashboardApi';
import {
  disconnectLobbySocket,
  ensureLobbySocketAuthenticated,
  setMultiplayerAuthTokenProvider,
  subscribeConnectionState,
  subscribeForceSave,
  subscribeGlobalServerMessages,
  WS_DISCONNECT_OFFLINE_MS,
} from './network/multiplayerClient';
import {
  fetchXverFriends,
  sendXverFriendRequest,
  sendXverPartyInvite,
  sendXverPvpIntent,
  sendXverTradeRequest,
  type XverFriendRecord,
} from './network/xverSocialApi';
import { GAME_SERVER_URL } from './config/gameServerConfig';
import {
  getTrackedSaveRevision,
  markSlotPendingRevisionAck,
  normalizeCharacterClassId,
  resolveCanonicalServerSlotId,
  resolveFirstCharacterClassId,
  setXverSyncOnline,
  syncCharacterSlots,
  toPlayableCharacterClass,
  toVpsNumericSlot,
  XverCharacterApiError,
} from './firebase/xverCharacterApi';
import {
  awaitPendingSlotSaves,
  buildCharacterSlotsFromXverResponse,
  type CharacterSlotsMap,
  type CloudFallbackReason,
  computePlayerSaveDigest,
  createCharacterSlot,
  deleteCharacterSlot,
  deleteGuildInFirebase,
  flushCharacterSlotKeepalive,
  formatXverCharacterError,
  hasReservedGuildCreate,
  isGmAccountEmail,
  joinGuildViaVps,
  leaveGuildInFirebase,
  loadCharacterSlotsWithMeta,
  loadGuildFromFirebase,
  loadSingleCharacterSlot,
  loadWorldMapForPortal,
  type MapLoadSource,
  preloadAllWorldMaps,
  preloadUiAndMediaAssets,
  publishAllWorldMapsToFirebase,
  purgeLegacyPlayerStorageCaches,
  reserveGuildNameInFirebase,
  resetAccountCachesOnUidChange,
  saveAccountCash,
  saveCharacterSlotSmart,
  saveGuildToFirebase,
  setActiveCharacterSlot,
  subscribeToRtdbConnection,
  subscribeToWorldMap,
  wipeAccountCharactersForFreshStart,
} from './firebase/mapService';
import {
  ALL_PRELOAD_MODEL_URLS,
  type AssetFetchMeta,
  bytesToMb,
  hasPatchFirstDownloadCompleted,
  inspectPatchCacheSummary,
  markPatchFirstDownloadCompleted,
  ModelByteProgressTracker,
  preparePatchCacheForVersion,
  TOTAL_KNOWN_MODEL_BYTES,
} from './game/assetDownloader';
import {
  type BagItemId,
  CASH_POTION_IDS,
  type CashPotionId,
  DEFAULT_INVENTORY,
  type SavedActiveBuffsState,
  type UtilityScrollId,
} from './game/inventory';

function getSavedBuffIdsKey(buffs?: SavedActiveBuffsState): string {
  if (!buffs) return '';
  const keys: string[] = [];
  if (buffs.lv5 && buffs.lv5.remainingSec > 0) keys.push(`lv5:${buffs.lv5.skillId}`);
  if (buffs.lv45 && buffs.lv45.remainingSec > 0) keys.push(`lv45:${buffs.lv45.skillId}`);
  if (buffs.cashPotions) {
    for (const id of CASH_POTION_IDS) {
      const c = buffs.cashPotions[id];
      if (c && c.remainingSec > 0) keys.push(id);
    }
  }
  return keys.join('|');
}

function getSavedBuffsTotalSec(buffs?: SavedActiveBuffsState): number {
  if (!buffs) return 0;
  let total = 0;
  if (buffs.lv5 && buffs.lv5.remainingSec > 0) total += buffs.lv5.remainingSec;
  if (buffs.lv45 && buffs.lv45.remainingSec > 0) total += buffs.lv45.remainingSec;
  if (buffs.cashPotions) {
    for (const id of CASH_POTION_IDS) {
      const c = buffs.cashPotions[id];
      if (c && c.remainingSec > 0) total += c.remainingSec;
    }
  }
  return total;
}

function getSkillHotbarsKey(bars?: SkillHotbarsConfig): string {
  return bars ? JSON.stringify(bars) : '';
}
import {
  claimPendingRewardDoc,
  fetchPendingRewards,
  type PendingRewardRecord,
  type RedeemCodeResult,
} from './firebase/redeemService';
import {
  ackWorkerReward,
  fetchWorkerRewards,
  type WorkerRewardGrantPayload,
} from './firebase/packageShopService';
import type {
  AtmosphereMode,
  AwakenGearResult,
  CameraPreset,
  ExtractStonesResult,
  FantasyGameEngine,
  HudSnapshot,
  QuestAutoWalkTargetKind,
  UpgradeGearResult,
} from './game/GameEngine';
import { playBgm, soundManager } from './game/soundManager';
import { applyLivePatchReload, startLivePatchWatcher } from './utils/livePatchWatcher';
import {
  DEMON_DUNGEON_ENTRANCE_IN_CAVE,
  DEMON_DUNGEON_MAP_ID,
} from './game/demonDungeonConfig';
import {
  ACTIVE_MAP_ID,
  CHARACTER_SLOT_IDS,
  type CharacterClass,
  type CharacterSlotId,
  DEMON_CAVE_MAP_ID,
  getFallbackWorldMap,
  type PlayerSaveData,
  type PortalDef,
  VILLAGE_MAP_ID,
  type WorldMapData,
} from './game/mapData';
import {
  type GameSettings,
  getDefaultAutoHuntPreferences,
  getDefaultSkillHotbars,
  HOTBAR_LAYOUT_VERSION,
  isLocalHotbarsNewerThanCloud,
  loadGameSettings,
  type PlayerPreferences,
  sanitizePlayerPreferences,
  saveGameSettings,
  savePlayerPreferences,
  shouldUseLowMemoryAssetMode,
  type SkillHotbarsConfig,
} from './game/settings';
import { AlertTriangle, CheckCircle2, Loader2, LogOut, RotateCw, Smartphone, Users } from 'lucide-react';
import type {
  ChatChannel,
  ChatMessage,
  FriendEntry,
  GuildState,
  RemotePlayerSummary,
} from './shared/multiplayer';
import type { TradeOfferDraft } from './shared/trade';
import {
  type ArmorSetTier,
  createInitialPieceCounts,
  createInitialUpgradeLevels,
  DEFAULT_ALLOCATED_STATS,
  DEFAULT_EQUIPPED_GEAR,
  type GearPieceSlot,
  type GearSlotTier,
  type StatKey,
  TRANSFORM_COOLDOWN_SECONDS,
  type UpgradeStoneType,
} from './game/progression';
import type { SkillSlot } from './game/skills';
import { isSuperGmEmail, sanitizeSafeCharacterName } from './shared/moderation';

const INITIAL_HUD: HudSnapshot = {
  locomotion: 'idle',
  speedMps: 0,
  manaHits: 0,
  monstersSlain: 0,
  bossesSlain: 0,
  highestDamage: 0,
  playerHp: 100,
  playerMaxHp: 100,
  playerLevel: 1,
  playerExp: 0,
  playerExpToNext: 95,
  playerAtk: 10,
  playerPhysicalAtk: 10,
  playerMagicAtk: 8,
  playerDamageType: 'physical',
  playerAttackSpeedMult: 1.0,
  playerDef: 4,
  playerAccuracy: 56,
  playerDodge: 62,
  allocatedStats: { ...DEFAULT_ALLOCATED_STATS },
  availableStatPoints: 0,
  effectiveStr: 0,
  effectiveAgi: 0,
  effectiveInt: 0,
  effectiveVit: 0,
  critChance: 0.12,
  critMultiplier: 1.55,
  skillDamageBonus: 0,
  lifestealPct: 0,
  levelUpFlash: false,
  zoomMultiplier: 1.0,
  boss: {
    alive: false,
    name: 'ไม่มีบอสในเขตปลอดภัย',
    level: 0,
    hp: 0,
    maxHp: 1,
    nextSpawnSec: 0,
    distanceM: 0,
  },
  lockedTarget: {
    active: false,
    name: '',
    level: 0,
    hp: 0,
    maxHp: 1,
    distanceM: 0,
    isBoss: false,
    kind: 'lv3_deer',
  },
  hasLockedTarget: false,
  autoAttackActive: false,
  damagePopups: [],
  hurtFlash: 0,
  comboStep: 0,
  weaponMode: 'sword',
  armorEquipped: true,
  equippedSet: 'lv1',
  equippedGear: { ...DEFAULT_EQUIPPED_GEAR },
  weaponUpgradeTier: 0,
  armorButterflyTier: 0,
  armorPlus15Pieces: { chest: false, arms: false, legs: false },
  recentLootPopup: null,
  isAirborne: false,
  isSliding: false,
  slideCooldownSec: 0,
  slideMaxCooldownSec: 1.7,
  isPlunging: false,
  isTransformed: false,
  isTransforming: false,
  transformRemainingSec: 0,
  transformCooldownSec: 0,
  transformMaxCooldownSec: TRANSFORM_COOLDOWN_SECONDS,
  transformUnlocked: false,
  transformQuestStatus: 'not_started',
  transformQuestKills: 0,
  isDead: false,
  canRespawn: false,
  inDungeon: false,
  dungeonReviveCost: 1000,
  dungeonRevivesUsed: 0,
  dungeonMaxRevives: 5,
  coords: { x: 0, z: 12 },
  skillKit: 'normal_sword',
  skillCooldowns: [0, 0, 0, 0],
  skillMaxCooldowns: [2.5, 4.5, 6.0, 10.0],
  activeSkillActive: false,
  hpPotionCooldown: 0,
  hpPotionMaxCooldown: 5,
  hpPotionHotRemaining: 0,
  divineElixirCooldown: 0,
  divineElixirMaxCooldown: 10,
  divineElixirHotRemaining: 0,
  currentMapId: ACTIVE_MAP_ID,
  currentMapName: getFallbackWorldMap(ACTIVE_MAP_ID).name,
  templeFloor: null,
  demonDungeonHud: null,
  dungeonWaveBanner: null,
  gmAnnouncement: null,
  nearbyPortal: null,
  nearbyBlacksmith: false,
  nearbyShopNpc: false,
  nearbySkillMaster: false,
  nearbyVillageChief: false,
  nearbyGuard: false,
  storyQuestState: createDefaultStoryQuestState(),
  characterClass: 'knight',
  learnedSkills: ['knight_ds_1'],
  skillHotbars: getDefaultSkillHotbars(),
  skillCooldownsById: {},
  vfxQuality: 'high',
  mining: {
    nearbyOreId: null,
    nearbyOreName: null,
    active: false,
    autoMode: false,
    progress: 0,
    durationSec: 5,
    hasActiveGlove: false,
    gloveDurability: 0,
    toast: null,
  },
  inventory: {
    ...DEFAULT_INVENTORY,
    setCounts: { ...DEFAULT_INVENTORY.setCounts },
    pieceCounts: createInitialPieceCounts(1),
    gearUpgradeLevels: createInitialUpgradeLevels(),
    gearSpecialOptions: {},
  },
  claimedLevelRewards: [],
  onlineCount: 1,
  wsConnected: false,
  pingMs: null,
  selfNetId: null,
  selectedPlayerTarget: null,
  onlinePlayers: [],
  party: null,
  guild: null,
  friends: [],
  pendingInvites: [],
  pvp: {
    active: false,
    matchId: null,
    opponentId: null,
    opponentName: '',
    opponentLevel: 1,
    opponentHp: 0,
    opponentMaxHp: 1,
    remainingSec: 0,
    prepRemainingSec: 0,
    startedAt: 0,
    winnerId: null,
    healLocked: false,
  },
  activeTrade: null,
  directChats: {},
  socialToast: null,
  activeBuffs: [],
  autoHunt: {
    enabled: false,
    settingsOpen: false,
    radius: 10,
    skillOrderMode: 'cooldown',
    skills: Array(9).fill(''),
    buffs: [],
    autoPotions: [],
    autoPickup: true,
    autoHpPotion: true,
    autoHpThreshold: 65,
    autoDivineElixir: false,
    autoDivineThreshold: 35,
    autoTransform: false,
  },
  combo: {
    active: false,
    count: 0,
    cycleId: 0,
    speedPerSec: 68,
    searchRadius: 10,
    cooldownSec: 0,
    maxCooldownSec: 10,
    lastGrade: null,
    lastGradeAt: 0,
    lastHitPct: null,
    restartDelayMs: 300,
    lastSkillId: null,
    breakReason: null,
    accuracyBonusPct: 0,
    damageBonusPct: 0,
    nextSkillId: null,
  },
  minimap: {
    mapId: 'starter_village',
    mapName: 'หมู่บ้านเริ่มต้น',
    biome: 'village',
    playableRadius: 42,
    playerX: 0,
    playerZ: 0,
    playerYaw: 0,
    entities: [],
  },
  questAutoWalk: {
    active: false,
    targetKind: null,
    targetLabel: '',
    distanceM: 0,
    crossMap: false,
  },
  perf: {
    fps: 60,
    frameMs: 16.7,
    renderPassMs: 2.0,
    gpuMs: null,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    shadowMapRes: 1024,
    shadowsEnabled: true,
    lightsCount: 3,
    dpr: 1,
    grass: {
      enabled: true,
      totalTufts: 0,
      visibleTufts: 0,
      nearTufts: 0,
      farTufts: 0,
      culledTufts: 0,
      visibleChunks: 0,
      totalChunks: 0,
      grassDrawCalls: 0,
      grassTriangles: 0,
      cullDistanceM: 48,
      lodDistanceM: 22,
    },
  },
};

const IDLE_PORTAL_TRANSITION: PortalTransitionState = {
  active: false,
  targetMapId: ACTIVE_MAP_ID,
  targetMapName: getFallbackWorldMap(ACTIVE_MAP_ID).name,
  targetBiome: getFallbackWorldMap(ACTIVE_MAP_ID).biome,
  progressPct: 0,
  statusLabel: '',
};

const yieldToBrowserFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

export function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FantasyGameEngine | null>(null);
  const mapWarpBusyRef = useRef(false);
  const appliedSessionKeyRef = useRef<string | null>(null);
  const appliedCloudDigestRef = useRef('');
  const cloudSaveHydratedUidRef = useRef<string | null>(null);
  const cloudLoadSettledUidRef = useRef<string | null>(null);
  const pendingFlushTimerRef = useRef<number | null>(null);
  const saveInFlightRef = useRef(false);
  const activeFlushPromiseRef = useRef<Promise<boolean> | null>(null);
  const pendingFlushFollowupRef = useRef(false);
  const pendingFlushFollowupForceRef = useRef(false);
  const guildPointsSaveTimerRef = useRef<number | null>(null);
  const forceRepatchRef = useRef(false);
  const CLOUD_SYNC_COOLDOWN_MS = 4_000;
  const SAVE_THROTTLE_MS = 1_000;
  const isDirtyRef = useRef(false);
  const lastLocalDigestRef = useRef('');
  const lastSavedDigestRef = useRef('');
  const lastSaveWriteMsRef = useRef(0);
  const saveRevisionRef = useRef<number>(0);
  const lastTradeIdRef = useRef<string | undefined>(undefined);
  const autoFsAttemptedRef = useRef(false);
  const lastSavedCountersRef = useRef<{
    level: number;
    bossesSlain: number;
    monstersSlain: number;
    mapId: string;
    posX: number;
    posY: number;
    posZ: number;
    activeBuffIdsKey: string;
    activeBuffsTotalSec: number;
    skillHotbarsKey: string;
    gearItemsCount: number;
    bossCores: number;
    crystalSeals: number;
    cash: number;
    transformQuestStatus: string;
    storyCompletedCount: number;
  }>({
    level: 1,
    bossesSlain: 0,
    monstersSlain: 0,
    mapId: ACTIVE_MAP_ID,
    posX: 0,
    posY: 0,
    posZ: 14,
    activeBuffIdsKey: '',
    activeBuffsTotalSec: 0,
    skillHotbarsKey: '',
    gearItemsCount: 0,
    bossCores: 0,
    crystalSeals: 0,
    cash: 0,
    transformQuestStatus: 'not_started',
    storyCompletedCount: 0,
  });

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authDomainStatus, setAuthDomainStatus] = useState<FirebaseAuthDomainStatus | null>(null);
  const [saveStatus, setSaveStatus] = useState<CloudSaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [cloudFallbackNotice, setCloudFallbackNotice] = useState<{
    reason: CloudFallbackReason;
    pendingCount: number;
    message: string;
  } | null>(null);
  const [publishingMap, setPublishingMap] = useState(false);
  const [publishResult, setPublishResult] = useState<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [xverFriends, setXverFriends] = useState<XverFriendRecord[]>([]);
  const [xverFriendsLoadedUid, setXverFriendsLoadedUid] = useState<string | null>(null);
  const [screen, setScreen] = useState<'website' | 'launcher' | 'charSelect' | 'playing'>('website');
  const screenRef = useRef<'website' | 'launcher' | 'charSelect' | 'playing'>('website');
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);
  const [serverStatus, setServerStatus] = useState<'ONLINE' | 'OFFLINE' | null>(null);
  const [maintenanceModalOpen, setMaintenanceModalOpen] = useState(false);
  const serverStatusRef = useRef<'ONLINE' | 'OFFLINE' | null>(null);
  const wasOfflineNoticeShownRef = useRef(false);
  const [patchBootRequested, setPatchBootRequested] = useState(false);
  const [portalOverview, setPortalOverview] = useState<PortalOverviewData>(() => ({
    serverStats: { ...DEFAULT_SERVER_STATS },
    leaderboard: [...DEFAULT_LEADERBOARD],
    guildRankings: [],
    news: [...DEFAULT_NEWS],
    libraryGuides: [...DEFAULT_LIBRARY_GUIDES],
    syncedFromDatabase: false,
  }));
  const [topupOrders, setTopupOrders] = useState<TopUpOrderRecord[]>([]);
  const [aetherPoints, setAetherPoints] = useState(0);
  const [loadingTopups, setLoadingTopups] = useState(false);
  const [livePatchAvailable, setLivePatchAvailable] = useState(false);

  // Real-time live-patch checker: polls server buildId without clearing 3D asset cache.
  // Auto-applies on home/charSelect; shows a one-tap update button while actively playing.
  useEffect(() => {
    return startLivePatchWatcher(() => {
      if (screenRef.current !== 'playing') {
        applyLivePatchReload();
      } else {
        setLivePatchAvailable(true);
      }
    });
  }, []);
  const [mapData, setMapData] = useState<WorldMapData | null>(null);
  const [mapSource, setMapSource] = useState<MapLoadSource | null>(null);
  const [preloadPct, setPreloadPct] = useState(0);
  const [preloadLabel, setPreloadLabel] = useState('กำลังเตรียมอัพเดทแพทช์เกม...');
  const [preloadLoadedMb, setPreloadLoadedMb] = useState(0);
  const [preloadTotalMb, setPreloadTotalMb] = useState(() => bytesToMb(TOTAL_KNOWN_MODEL_BYTES));
  const [patchTelemetry, setPatchTelemetry] = useState<PatchTelemetry>(() => ({
    activeFileLabel: null,
    completedFiles: 0,
    totalFiles: ALL_PRELOAD_MODEL_URLS.length,
    speedMbps: 0,
    isCachedMode: hasPatchFirstDownloadCompleted(),
    isOverwriteMode: false,
    cacheHits: 0,
    networkFiles: 0,
  }));
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootRetryKey, setBootRetryKey] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  const [cloudLoadSettledUid, setCloudLoadSettledUid] = useState<string | null>(null);

  const [characterSlots, setCharacterSlots] = useState<CharacterSlotsMap>({});
  const characterSlotsRef = useRef<CharacterSlotsMap>({});
  useEffect(() => {
    characterSlotsRef.current = characterSlots;
  }, [characterSlots]);

  const [selectedSlotId, setSelectedSlotId] = useState<CharacterSlotId | null>(null);
  const selectedSlotIdRef = useRef<CharacterSlotId | null>(null);
  useEffect(() => {
    selectedSlotIdRef.current = selectedSlotId;
  }, [selectedSlotId]);

  const [charSelectBusy, setCharSelectBusy] = useState(false);
  const autoEnteredCharSelectRef = useRef(false);

  const [exitCountdown, setExitCountdown] = useState<{
    mode: 'switchCharacter' | 'switchAccount';
    secondsLeft: number;
    saveState: 'saving' | 'saved' | 'error';
  } | null>(null);
  const exitCountdownTimerRef = useRef<number | null>(null);
  const exitCountdownTokenRef = useRef(0);
  const exitCountdownActiveRef = useRef(false);

  const [playerSave, setPlayerSave] = useState<PlayerSaveData | null>(null);
  const playerSaveRef = useRef<PlayerSaveData | null>(null);
  useEffect(() => {
    playerSaveRef.current = playerSave;
  }, [playerSave]);

  const [portalTransition, setPortalTransition] = useState<PortalTransitionState>(
    IDLE_PORTAL_TRANSITION,
  );

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('standard');
  const [atmosphere, setAtmosphere] = useState<AtmosphereMode>('day');
  const armorEquippedRef = useRef(true);
  const [muted, setMuted] = useState(() => soundManager.muted);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [entryPromptOpen, setEntryPromptOpen] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadGameSettings());
  const prefsRef = useRef<PlayerPreferences>({
    cameraPreset: 'standard',
    atmosphere: 'day',
    muted: soundManager.muted,
    quality: settings.quality,
    targetFps: settings.targetFps,
    hdrEnabled: settings.hdrEnabled,
    freezeScenery: settings.freezeScenery,
    showProfiler: settings.showProfiler,
    masterVolume: settings.masterVolume,
    bgmVolume: settings.bgmVolume,
    sfxVolume: settings.sfxVolume,
    sfxMuted: settings.sfxMuted,
    vocalMuted: settings.vocalMuted,
    skillHotbars: getDefaultSkillHotbars(),
    hotbarsVersion: HOTBAR_LAYOUT_VERSION,
    autoHunt: getDefaultAutoHuntPreferences(),
  });
  const autoHuntFlushTimerRef = useRef<number | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [portraitBlocked, setPortraitBlocked] = useState(false);
  const [mapPreparing, setMapPreparing] = useState(false);
  const [blacksmithOpen, setBlacksmithOpen] = useState(false);
  const [shopOpenCounter, setShopOpenCounter] = useState(0);
  const [skillMasterOpenCounter, setSkillMasterOpenCounter] = useState(0);
  const [villageChiefOpenCounter, setVillageChiefOpenCounter] = useState(0);
  const [warpScrollOpenCounter, setWarpScrollOpenCounter] = useState(0);
  const [activeNpcDialogue, setActiveNpcDialogue] = useState<StoryNpcId | null>(null);
  const [activeCutsceneId, setActiveCutsceneId] = useState<string | null>(null);
  const [storyCodexOpen, setStoryCodexOpen] = useState(false);
  const [worldMapOpenCounter, setWorldMapOpenCounter] = useState(0);
  const [pendingRewards, setPendingRewards] = useState<PendingRewardRecord[]>([]);
  const [claimingRewardId, setClaimingRewardId] = useState<string | null>(null);
  const inFlightCodeClaimIdsRef = useRef<Set<string>>(new Set());
  const [pendingWorkerRewards, setPendingWorkerRewards] = useState<WorkerRewardGrantPayload[]>([]);
  const inFlightWorkerClaimIdsRef = useRef<Set<string>>(new Set());
  const deliveredWorkerClaimIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    armorEquippedRef.current = hud.armorEquipped;
  }, [hud.armorEquipped]);

  // Verify Firebase connection & authorized domain status once at startup
  useEffect(() => {
    void testConnection();
    void checkFirebaseAuthDomain().then(setAuthDomainStatus);
  }, []);

  // Subscribe to XVer global WebSocket social events (friend requests/updates)
  useEffect(() => {
    const refreshFriends = async () => {
      const activeUser = auth.currentUser;
      if (!activeUser) return;
      const token = await activeUser.getIdToken().catch(() => '');
      if (!token || auth.currentUser?.uid !== activeUser.uid) return;
      const res = await fetchXverFriends(token);
      if (res.ok && auth.currentUser?.uid === activeUser.uid) {
        setXverFriends(res.friends);
        setXverFriendsLoadedUid(activeUser.uid);
      }
    };

    return subscribeGlobalServerMessages((msg) => {
      if (msg.type === 'friend:accepted') {
        const uid = msg.friendUid || msg.friendId || '';
        const name = msg.name || uid;
        if (uid && name) {
          setXverFriends((prev) => {
            if (prev.some((f) => f.id === uid || f.uid === uid)) return prev;
            return [
              ...prev,
              {
                id: uid,
                ...(msg.friendUid ? { uid: msg.friendUid } : {}),
                name,
                ...(msg.level ? { level: msg.level } : {}),
                ...(msg.characterClass ? { characterClass: msg.characterClass } : {}),
                online: true,
                addedAt: Date.now(),
              },
            ];
          });
        }
        void refreshFriends();
      } else if (msg.type === 'friend:removed') {
        const target = msg.friendUid || msg.friendId || '';
        if (target) {
          setXverFriends((prev) => prev.filter((f) => f.id !== target && f.uid !== target));
        }
      } else if (msg.type === 'friend:request' || msg.type === 'friend:list') {
        void refreshFriends();
      }
    });
  }, []);

  // Optional RTDB connection monitor if configured
  useEffect(() => {
    if (!USE_REALTIME_DATABASE) return;
    return subscribeToRtdbConnection((connected) => {
      if (!connected) {
        setSaveStatus((prev) => (prev === 'saved' ? 'idle' : prev));
      }
    });
  }, []);

  // Persist UI/camera/audio/graphics preferences locally and keep prefsRef fresh
  useEffect(() => {
    const activeSlotId = selectedSlotIdRef.current ?? '';
    const isPlayingSession =
      Boolean(user?.uid) &&
      screenRef.current === 'playing' &&
      Boolean(activeSlotId) &&
      appliedSessionKeyRef.current === `${user?.uid}:${activeSlotId}`;
    const liveSkillHotbars =
      isPlayingSession && engineRef.current
        ? engineRef.current.getSkillHotbars()
        : prefsRef.current.skillHotbars ?? getDefaultSkillHotbars();
    const liveHotbarsUpdatedAt =
      isPlayingSession && engineRef.current && engineRef.current.getHotbarsUpdatedAt() > 0
        ? engineRef.current.getHotbarsUpdatedAt()
        : prefsRef.current.hotbarsUpdatedAt;
    const nextPrefs: PlayerPreferences = {
      cameraPreset,
      atmosphere,
      muted,
      quality: settings.quality,
      targetFps: settings.targetFps,
      hdrEnabled: settings.hdrEnabled,
      freezeScenery: settings.freezeScenery,
      showProfiler: settings.showProfiler,
      masterVolume: settings.masterVolume,
      bgmVolume: settings.bgmVolume,
      sfxVolume: settings.sfxVolume,
      sfxMuted: settings.sfxMuted,
      vocalMuted: settings.vocalMuted,
      skillHotbars: liveSkillHotbars,
      hotbarsVersion: HOTBAR_LAYOUT_VERSION,
      ...(typeof liveHotbarsUpdatedAt === 'number' && liveHotbarsUpdatedAt > 0
        ? { hotbarsUpdatedAt: liveHotbarsUpdatedAt }
        : {}),
      autoHunt: prefsRef.current.autoHunt ?? getDefaultAutoHuntPreferences(),
    };
    prefsRef.current = nextPrefs;
    if (user?.uid && isPlayingSession) {
      savePlayerPreferences(user.uid, nextPrefs, activeSlotId);
    }
  }, [cameraPreset, atmosphere, muted, settings, user?.uid]);

  // Manage scroll behavior cleanly per screen so website scrolls smoothly while game remains locked
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    if (screen === 'website') {
      html.style.overflowX = 'clip';
      html.style.overflowY = 'auto';
      html.style.height = 'auto';
      body.style.overflowX = 'clip';
      body.style.overflowY = 'auto';
      body.style.height = 'auto';
      body.style.touchAction = 'pan-y pinch-zoom';
      engineRef.current?.setPaused(true);
    } else {
      html.style.overflowX = 'hidden';
      html.style.overflowY = 'hidden';
      html.style.height = '100%';
      body.style.overflowX = 'hidden';
      body.style.overflowY = 'hidden';
      body.style.height = '100%';
      body.style.touchAction = 'manipulation';
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [screen]);

  // Dashboard and server statistics are fetched exclusively from aetherknight-save
  // inside AetherKnightWebsite & LeaderboardDashboardSection (Single Source of Truth).

  // Fetch user's Firestore Top-Up orders & accumulated Aether Points when signed in (only if enabled)
  useEffect(() => {
    if (!TOPUP_ENABLED || !user) {
      setTopupOrders([]);
      setAetherPoints(0);
      setLoadingTopups(false);
      return;
    }
    let active = true;
    setLoadingTopups(true);
    void fetchUserTopUpHistory(user)
      .then((res) => {
        if (!active) return;
        setTopupOrders(res.orders);
        setAetherPoints(res.totalPoints);
      })
      .catch(() => {
        if (!active) return;
        setTopupOrders([]);
        setAetherPoints(0);
      })
      .finally(() => {
        if (active) setLoadingTopups(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  // Play gentle Tree Village BGM while on the launcher or character select screen
  useEffect(() => {
    if (screen === 'launcher' || screen === 'charSelect') {
      playBgm('bgm_tree_village', 0.4);
    }
  }, [screen]);

  // Defer icon sheet processing until entering charSelect or playing to keep website cold load fast
  const iconSheetsPreloadedRef = useRef(false);
  useEffect(() => {
    if (screen === 'website' || screen === 'launcher' || iconSheetsPreloadedRef.current) return;
    iconSheetsPreloadedRef.current = true;
    void importWithRetry(() => import('./utils/iconProcessor'))
      .then((m) => m.preloadCustomIconSheets())
      .catch(() => {});
  }, [screen]);

  // Season reset purge + Realtime Server Status Gate (Online / Offline Maintenance)
  useEffect(() => {
    purgeLegacyPlayerStorageCaches(null);
  }, []);

  const enforceMaintenanceDisconnect = useCallback((showPopup = true) => {
    if (pendingFlushTimerRef.current !== null) {
      window.clearTimeout(pendingFlushTimerRef.current);
      pendingFlushTimerRef.current = null;
    }
    appliedSessionKeyRef.current = null;
    mapWarpBusyRef.current = false;
    autoEnteredCharSelectRef.current = false;
    setMapPreparing(false);
    setCharSelectBusy(false);
    setBlacksmithOpen(false);
    setActiveNpcDialogue(null);
    setActiveCutsceneId(null);
    setStoryCodexOpen(false);
    if (screenRef.current !== 'website') {
      screenRef.current = 'website';
      setScreen('website');
    }
    engineRef.current?.disconnectAndResetSession();
    engineRef.current?.setPaused(true);
    if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
    if (showPopup) {
      setMaintenanceModalOpen(true);
    }
  }, []);

  const applyLiveServerStatus = useCallback(
    (nextStatus: 'ONLINE' | 'OFFLINE') => {
      serverStatusRef.current = nextStatus;
      setServerStatus(nextStatus);
      if (nextStatus === 'OFFLINE') {
        const inGameFlow = screenRef.current !== 'website';
        if (inGameFlow || !wasOfflineNoticeShownRef.current) {
          wasOfflineNoticeShownRef.current = true;
          enforceMaintenanceDisconnect(true);
        }
      } else {
        wasOfflineNoticeShownRef.current = false;
        setMaintenanceModalOpen(false);
      }
    },
    [enforceMaintenanceDisconnect],
  );

  useEffect(() => {
    let active = true;
    let pollInFlight = false;
    let graceTimerId: number | null = null;

    const clearGraceTimer = () => {
      if (graceTimerId !== null) {
        window.clearTimeout(graceTimerId);
        graceTimerId = null;
      }
    };

    const scheduleGraceRecheck = () => {
      if (!active || graceTimerId !== null) return;
      graceTimerId = window.setTimeout(() => {
        graceTimerId = null;
        runStatusPoll();
      }, WS_DISCONNECT_OFFLINE_MS + 250);
    };

    const runStatusPoll = () => {
      if (!active || pollInFlight) return;
      pollInFlight = true;
      void fetchServerStatus()
        .then((res) => {
          if (!active) return;
          if (res.ok || res.serverStatus === 'OFFLINE') {
            clearGraceTimer();
          } else {
            scheduleGraceRecheck();
          }
          applyLiveServerStatus(res.serverStatus);
        })
        .finally(() => {
          pollInFlight = false;
        });
    };

    runStatusPoll();
    const pollId = window.setInterval(runStatusPoll, SERVER_STATUS_POLL_MS);
    const unsubWsConn = subscribeConnectionState((connected) => {
      if (!active) return;
      if (connected) {
        clearGraceTimer();
        applyLiveServerStatus('ONLINE');
      } else {
        scheduleGraceRecheck();
      }
    });
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runStatusPoll();
      }
    };
    const onFocus = () => {
      runStatusPoll();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    return () => {
      active = false;
      clearGraceTimer();
      window.clearInterval(pollId);
      unsubWsConn();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [applyLiveServerStatus]);

  // Firebase Auth listener & 4-Slot Cloud Character hydration
  useEffect(() => {
    let activeUid: string | null = null;
    let loadFailSafeTimer: number | null = null;

    const clearFailSafeTimer = () => {
      if (loadFailSafeTimer !== null) {
        window.clearTimeout(loadFailSafeTimer);
        loadFailSafeTimer = null;
      }
    };

    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      clearFailSafeTimer();
      setUser(nextUser);
      setAuthLoading(false);
      setAuthError(null);
      purgeLegacyPlayerStorageCaches(
        nextUser && isGmAccountEmail(nextUser.email) ? nextUser.uid : null,
      );

      if (!nextUser) {
        activeUid = null;
        disconnectLobbySocket();
        setMultiplayerAuthTokenProvider(null);
        setXverFriends([]);
        setXverFriendsLoadedUid(null);
        resetAccountCachesOnUidChange(null);
        autoEnteredCharSelectRef.current = false;
        appliedSessionKeyRef.current = null;
        appliedCloudDigestRef.current = '';
        cloudSaveHydratedUidRef.current = null;
        cloudLoadSettledUidRef.current = null;
        setCloudLoadSettledUid(null);
        if (pendingFlushTimerRef.current !== null) {
          window.clearTimeout(pendingFlushTimerRef.current);
          pendingFlushTimerRef.current = null;
        }
        isDirtyRef.current = false;
        lastLocalDigestRef.current = '';
        lastSavedDigestRef.current = '';
        lastSaveWriteMsRef.current = 0;
        saveRevisionRef.current = 0;
        lastTradeIdRef.current = undefined;
        lastSavedCountersRef.current = {
          level: 1,
          bossesSlain: 0,
          monstersSlain: 0,
          mapId: ACTIVE_MAP_ID,
          posX: 0,
          posY: 0,
          posZ: 14,
          activeBuffIdsKey: '',
          activeBuffsTotalSec: 0,
          skillHotbarsKey: '',
          gearItemsCount: 0,
          bossCores: 0,
          crystalSeals: 0,
          cash: 0,
          transformQuestStatus: 'not_started',
          storyCompletedCount: 0,
        };
        mapWarpBusyRef.current = false;
        setMapPreparing(false);
        setCharSelectBusy(false);
        setBlacksmithOpen(false);
        setChatMessages([]);
        setHud(INITIAL_HUD);
        characterSlotsRef.current = {};
        setCharacterSlots({});
        selectedSlotIdRef.current = null;
        setSelectedSlotId(null);
        playerSaveRef.current = null;
        setPlayerSave(null);
        setSaveStatus('idle');
        setSaveErrorMessage(null);
        setCloudFallbackNotice(null);
        setPendingRewards([]);
        setClaimingRewardId(null);
        if (screenRef.current === 'playing' || screenRef.current === 'charSelect') {
          setScreen('website');
        }
        engineRef.current?.disconnectAndResetSession();
        return;
      }

      const isAccountSwitch = activeUid !== nextUser.uid;
      activeUid = nextUser.uid;
      if (isAccountSwitch) {
        resetAccountCachesOnUidChange(nextUser.uid);
        autoEnteredCharSelectRef.current = false;
        cloudSaveHydratedUidRef.current = null;
        cloudLoadSettledUidRef.current = null;
        setCloudLoadSettledUid(null);
        appliedSessionKeyRef.current = null;
        appliedCloudDigestRef.current = '';
        if (pendingFlushTimerRef.current !== null) {
          window.clearTimeout(pendingFlushTimerRef.current);
          pendingFlushTimerRef.current = null;
        }
        isDirtyRef.current = false;
        lastLocalDigestRef.current = '';
        lastSavedDigestRef.current = '';
        lastSaveWriteMsRef.current = 0;
        saveRevisionRef.current = 0;
        lastTradeIdRef.current = undefined;
        characterSlotsRef.current = {};
        setCharacterSlots({});
        selectedSlotIdRef.current = null;
        setSelectedSlotId(null);
        playerSaveRef.current = null;
        setPlayerSave(null);
      } else {
        resetAccountCachesOnUidChange(nextUser.uid);
      }
      setSaveStatus('saving');
      setSaveErrorMessage(null);
      setMultiplayerAuthTokenProvider(async () =>
        auth.currentUser ? auth.currentUser.getIdToken() : null,
      );

      const syncFromAuth = async (): Promise<void> => {
        let idToken = await nextUser.getIdToken();
        ensureLobbySocketAuthenticated(idToken, nextUser.uid);
        void fetchXverFriends(idToken).then((fRes) => {
          if (activeUid === nextUser.uid && fRes.ok) {
            setXverFriends(fRes.friends);
            setXverFriendsLoadedUid(nextUser.uid);
          }
        });
        try {
          await syncCharacterSlots(
            GAME_SERVER_URL,
            idToken,
            (_arr, meta) => {
              clearFailSafeTimer();
              if (activeUid !== nextUser.uid) return;
              if (screenRef.current === 'playing') return;
              const res = buildCharacterSlotsFromXverResponse(nextUser, meta);
              const nextSlots: CharacterSlotsMap = res.slots;
              const currentSel = selectedSlotIdRef.current;
              const nextSel =
                (currentSel && nextSlots[currentSel] ? currentSel : null) ??
                (res.activeSlotId && nextSlots[res.activeSlotId] ? res.activeSlotId : null) ??
                CHARACTER_SLOT_IDS.find((id) => Boolean(nextSlots[id])) ??
                null;
              cloudSaveHydratedUidRef.current = nextUser.uid;
              cloudLoadSettledUidRef.current = nextUser.uid;
              setCloudLoadSettledUid(nextUser.uid);
              characterSlotsRef.current = nextSlots;
              setCharacterSlots(nextSlots);
              selectedSlotIdRef.current = nextSel;
              setSelectedSlotId(nextSel);
              const nextSave = nextSel ? nextSlots[nextSel] ?? null : null;
              playerSaveRef.current = nextSave;
              setPlayerSave(nextSave);
              if (nextSel) {
                saveRevisionRef.current = Math.max(
                  nextSave?.saveRevision ?? 0,
                  getTrackedSaveRevision(nextUser.uid, nextSel),
                );
              }
              setSaveStatus('saved');
              setLastSavedAt(Date.now());
              setSaveErrorMessage(null);
              setCloudFallbackNotice(null);
            },
            { uid: nextUser.uid },
          );
        } catch (firstErr) {
          if (firstErr instanceof XverCharacterApiError && firstErr.status === 401) {
            idToken = await nextUser.getIdToken(true);
            ensureLobbySocketAuthenticated(idToken, nextUser.uid);
            void fetchXverFriends(idToken).then((fRes) => {
              if (activeUid === nextUser.uid && fRes.ok) {
                setXverFriends(fRes.friends);
                setXverFriendsLoadedUid(nextUser.uid);
              }
            });
            await syncCharacterSlots(
              GAME_SERVER_URL,
              idToken,
              (_arr, meta) => {
                clearFailSafeTimer();
                if (activeUid !== nextUser.uid) return;
                if (screenRef.current === 'playing') return;
                const res = buildCharacterSlotsFromXverResponse(nextUser, meta);
                const nextSlots: CharacterSlotsMap = res.slots;
                const currentSel = selectedSlotIdRef.current;
                const nextSel =
                  (currentSel && nextSlots[currentSel] ? currentSel : null) ??
                  (res.activeSlotId && nextSlots[res.activeSlotId] ? res.activeSlotId : null) ??
                  CHARACTER_SLOT_IDS.find((id) => Boolean(nextSlots[id])) ??
                  null;
                cloudSaveHydratedUidRef.current = nextUser.uid;
                cloudLoadSettledUidRef.current = nextUser.uid;
                setCloudLoadSettledUid(nextUser.uid);
                characterSlotsRef.current = nextSlots;
                setCharacterSlots(nextSlots);
                selectedSlotIdRef.current = nextSel;
                setSelectedSlotId(nextSel);
                const nextSave = nextSel ? nextSlots[nextSel] ?? null : null;
                playerSaveRef.current = nextSave;
                setPlayerSave(nextSave);
                if (nextSel) {
                  saveRevisionRef.current = Math.max(
                    nextSave?.saveRevision ?? 0,
                    getTrackedSaveRevision(nextUser.uid, nextSel),
                  );
                }
                setSaveStatus('saved');
                setLastSavedAt(Date.now());
                setSaveErrorMessage(null);
                setCloudFallbackNotice(null);
              },
              { uid: nextUser.uid, force: true },
            );
          } else {
            throw firstErr;
          }
        }

        if (activeUid !== nextUser.uid) return;
        void fetchPendingRewards(nextUser.uid)
          .then((rows) => {
            if (activeUid === nextUser.uid) setPendingRewards(rows);
          })
          .catch(() => undefined);
        void fetchWorkerRewards(nextUser.uid)
          .then((wRes) => {
            if (activeUid === nextUser.uid && wRes.ok) {
              setPendingWorkerRewards(wRes.rewards);
            }
          })
          .catch(() => undefined);
      };

      void syncFromAuth().catch((err) => {
        clearFailSafeTimer();
        if (activeUid !== nextUser.uid) return;
        const isAuth401 = err instanceof XverCharacterApiError && err.status === 401;
        if (isAuth401) {
          setXverSyncOnline();
          setSaveStatus('idle');
          setSaveErrorMessage(formatXverCharacterError(err, 'รอการยืนยันตัวตน (HTTP 401)'));
          setCloudFallbackNotice(null);
          return;
        }
        // Thin-client: never replace or hydrate character cards from localStorage
        const nextSlots: CharacterSlotsMap =
          cloudSaveHydratedUidRef.current === nextUser.uid ? characterSlotsRef.current : {};
        const firstSlot =
          (selectedSlotIdRef.current && nextSlots[selectedSlotIdRef.current]
            ? selectedSlotIdRef.current
            : null) ??
          CHARACTER_SLOT_IDS.find((id) => Boolean(nextSlots[id])) ??
          null;
        cloudLoadSettledUidRef.current = nextUser.uid;
        setCloudLoadSettledUid(nextUser.uid);
        characterSlotsRef.current = nextSlots;
        setCharacterSlots(nextSlots);
        selectedSlotIdRef.current = firstSlot;
        setSelectedSlotId(firstSlot);
        const nextSave = firstSlot ? nextSlots[firstSlot] ?? null : null;
        playerSaveRef.current = nextSave;
        setPlayerSave(nextSave);
        setSaveStatus('error');
        setSaveErrorMessage(
          formatXverCharacterError(err, 'ไม่สามารถเชื่อมต่อข้อมูลตัวละครจากเซิร์ฟเวอร์ได้'),
        );
      });

      // Fail-safe backup timer if XVer API stalls beyond 18s (never hydrate slots from localStorage)
      loadFailSafeTimer = window.setTimeout(() => {
        if (activeUid === nextUser.uid && cloudLoadSettledUidRef.current !== nextUser.uid) {
          const nextSlots: CharacterSlotsMap =
            cloudSaveHydratedUidRef.current === nextUser.uid ? characterSlotsRef.current : {};
          const firstSlot =
            (selectedSlotIdRef.current && nextSlots[selectedSlotIdRef.current]
              ? selectedSlotIdRef.current
              : null) ??
            CHARACTER_SLOT_IDS.find((id) => Boolean(nextSlots[id])) ??
            null;
          cloudLoadSettledUidRef.current = nextUser.uid;
          setCloudLoadSettledUid(nextUser.uid);
          characterSlotsRef.current = nextSlots;
          setCharacterSlots(nextSlots);
          selectedSlotIdRef.current = firstSlot;
          setSelectedSlotId(firstSlot);
          const nextSave = firstSlot ? nextSlots[firstSlot] ?? null : null;
          playerSaveRef.current = nextSave;
          setPlayerSave(nextSave);
          setSaveStatus('error');
          setSaveErrorMessage('เชื่อมต่อเซิร์ฟเวอร์ล่าช้า: ไม่สามารถโหลดข้อมูลตัวละครได้ในขณะนี้');
        }
      }, 18000);
    });

    return () => {
      clearFailSafeTimer();
      unsubAuth();
    };
  }, []);

  const cancelPendingFlush = useCallback(() => {
    pendingFlushFollowupRef.current = false;
    pendingFlushFollowupForceRef.current = false;
    if (pendingFlushTimerRef.current !== null) {
      window.clearTimeout(pendingFlushTimerRef.current);
      pendingFlushTimerRef.current = null;
    }
    if (guildPointsSaveTimerRef.current !== null) {
      window.clearTimeout(guildPointsSaveTimerRef.current);
      guildPointsSaveTimerRef.current = null;
    }
    if (autoHuntFlushTimerRef.current !== null) {
      window.clearTimeout(autoHuntFlushTimerRef.current);
      autoHuntFlushTimerRef.current = null;
    }
  }, []);

  const flushPlayerProgress = useCallback(
    async (force = false): Promise<boolean> => {
      const activeUser = auth.currentUser;
      const engine = engineRef.current;
      if (!activeUser || !engine || mapWarpBusyRef.current) return false;
      if (!force && screenRef.current !== 'playing') return false;
      if (cloudSaveHydratedUidRef.current !== activeUser.uid) return false;

      // Strict per-slot ownership check: engine, selected slot, and applied session key must all agree 100%
      const engineUid = engine.getActiveUserId();
      const engineSlotId = engine.getActiveSlotId();
      const expectedSessionKey = engineSlotId ? `${activeUser.uid}:${engineSlotId}` : null;
      if (
        !engineSlotId ||
        !expectedSessionKey ||
        engineUid !== activeUser.uid ||
        selectedSlotIdRef.current !== engineSlotId ||
        appliedSessionKeyRef.current !== expectedSessionKey
      ) {
        return false;
      }

      const activeSlotId: CharacterSlotId = engineSlotId;
      const saved = characterSlotsRef.current[activeSlotId] ?? playerSaveRef.current;
      if (saved && saved.slotId && saved.slotId !== activeSlotId) {
        return false;
      }

      const canonicalName =
        saved?.characterNameLocked &&
        typeof saved.displayName === 'string' &&
        saved.displayName.length >= 1 &&
        saved.displayName.length <= 48
          ? saved.displayName
          : sanitizeSafeCharacterName(
              saved?.displayName,
              '',
              48,
              { allowGm: isSuperGmEmail(activeUser.email) },
            );
      if (!canonicalName) {
        console.error('[flushPlayerProgress] Blocked save without canonical character name:', activeSlotId);
        return false;
      }
      const engineHotbarsUpdatedAt = engine.getHotbarsUpdatedAt();
      prefsRef.current = {
        ...prefsRef.current,
        skillHotbars: engine.getSkillHotbars(),
        hotbarsVersion: HOTBAR_LAYOUT_VERSION,
        ...(engineHotbarsUpdatedAt > 0
          ? {
              hotbarsUpdatedAt: Math.max(
                engineHotbarsUpdatedAt,
                typeof prefsRef.current.hotbarsUpdatedAt === 'number'
                  ? prefsRef.current.hotbarsUpdatedAt
                  : 0,
              ),
            }
          : {}),
      };
      const rawSnap = engine.getPlayerSaveSnapshot(
        activeUser.uid,
        canonicalName,
        prefsRef.current,
      );
      if (rawSnap.slotId !== activeSlotId) {
        return false;
      }
      const savedVpsClass = saved
        ? resolveFirstCharacterClassId(saved.classId, saved.class_id, saved.characterClass)
        : null;
      const snapVpsClass = resolveFirstCharacterClassId(
        rawSnap.classId,
        rawSnap.class_id,
        rawSnap.characterClass,
      );
      if (savedVpsClass && snapVpsClass && snapVpsClass !== savedVpsClass) {
        console.error('[flushPlayerProgress] Blocked cross-class snapshot write:', {
          activeSlotId,
          expectedClass: savedVpsClass,
          snapshotClass: snapVpsClass,
        });
        return false;
      }

      const trackedRev = getTrackedSaveRevision(activeUser.uid, activeSlotId);
      const nextRevision = Math.min(
        1_000_000_000,
        Math.max(saved?.saveRevision ?? 0, saveRevisionRef.current, trackedRev) + 1,
      );
      const exitingDungeonLocation = rawSnap.lastMapId === DEMON_DUNGEON_MAP_ID;
      const snap: PlayerSaveData = {
        ...rawSnap,
        ...(exitingDungeonLocation
          ? {
              lastMapId: DEMON_CAVE_MAP_ID,
              lastPosX: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnX,
              lastPosY: undefined,
              lastPosZ: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnZ,
              lastYaw: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnYaw,
            }
          : {}),
        userId: activeUser.uid,
        slotId: activeSlotId,
        saveRevision: nextRevision,
        ...(lastTradeIdRef.current ? { lastTradeId: lastTradeIdRef.current } : {}),
      };

      const now = Date.now();
      const digest = computePlayerSaveDigest(snap);
      const storyCompletedCount = engine.getStoryQuestState().completedQuestIds.length;

      // Update React memory state + local UI preferences only (character state persists exclusively on XVer SQLite)
      if (digest !== lastLocalDigestRef.current || force) {
        const memSave: PlayerSaveData = { ...snap, updatedAt: now };
        lastLocalDigestRef.current = digest;
        if (appliedSessionKeyRef.current === expectedSessionKey) {
          playerSaveRef.current = memSave;
          setPlayerSave(memSave);
          const updatedMap = { ...characterSlotsRef.current, [activeSlotId]: memSave };
          characterSlotsRef.current = updatedMap;
          setCharacterSlots(updatedMap);
          if (memSave.preferences) {
            savePlayerPreferences(activeUser.uid, memSave.preferences, activeSlotId);
          }
        }
      }

      if (digest !== lastSavedDigestRef.current) {
        isDirtyRef.current = true;
      }

      if (!force && !isDirtyRef.current && digest === lastSavedDigestRef.current) {
        if (pendingFlushTimerRef.current !== null) {
          window.clearTimeout(pendingFlushTimerRef.current);
          pendingFlushTimerRef.current = null;
        }
        return true;
      }

      const prev = lastSavedCountersRef.current;
      const nextBuffIdsKey = getSavedBuffIdsKey(snap.activeBuffs);
      const nextBuffsTotalSec = getSavedBuffsTotalSec(snap.activeBuffs);
      const nextHotbarsKey = getSkillHotbarsKey(snap.preferences?.skillHotbars);
      const gearItemsCount = snap.gearItems?.length ?? 0;
      const bossCores = snap.bossCores ?? 0;
      const crystalSeals = snap.crystalSeals ?? 0;
      const cashVal = snap.cash ?? 0;
      const transformStatus = snap.transformQuestStatus ?? 'not_started';

      // Layer 2 Checkpoints: flush to Save API immediately ONLY on Save, Map Change, Level Up, Quest Complete, or Cash change
      const isCheckpoint =
        force ||
        snap.level !== prev.level ||
        (transformStatus === 'completed' && prev.transformQuestStatus !== 'completed') ||
        storyCompletedCount > prev.storyCompletedCount ||
        snap.lastMapId !== prev.mapId ||
        cashVal !== prev.cash;

      if (isDirtyRef.current || snap.level !== prev.level || isCheckpoint) {
        markSlotPendingRevisionAck(activeUser.uid, activeSlotId);
      }

      const elapsedMs = now - lastSaveWriteMsRef.current;
      const minWaitMs = isCheckpoint ? 0 : Math.max(SAVE_THROTTLE_MS, CLOUD_SYNC_COOLDOWN_MS);

      if (!isCheckpoint && elapsedMs < minWaitMs) {
        if (pendingFlushTimerRef.current === null && typeof window !== 'undefined') {
          const scheduledSessionKey = expectedSessionKey;
          const delayMs = Math.max(SAVE_THROTTLE_MS, minWaitMs - elapsedMs);
          pendingFlushTimerRef.current = window.setTimeout(() => {
            pendingFlushTimerRef.current = null;
            if (
              screenRef.current === 'playing' &&
              appliedSessionKeyRef.current === scheduledSessionKey &&
              isDirtyRef.current
            ) {
              void flushPlayerProgress(false);
            }
          }, delayMs);
        }
        return false;
      }

      if (saveInFlightRef.current) {
        pendingFlushFollowupRef.current = true;
        if (force || isCheckpoint) {
          pendingFlushFollowupForceRef.current = true;
        }
        return false;
      }

      if (pendingFlushTimerRef.current !== null) {
        window.clearTimeout(pendingFlushTimerRef.current);
        pendingFlushTimerRef.current = null;
      }

      saveInFlightRef.current = true;
      lastSaveWriteMsRef.current = now;
      const prevRevision = saveRevisionRef.current;
      if (appliedSessionKeyRef.current === expectedSessionKey) {
        saveRevisionRef.current = nextRevision;
      }

      const refreshNoticeFromQueue = (
        forcedReason?: CloudFallbackReason | null,
        detailMessage?: string | null,
      ) => {
        if (forcedReason === 'quota') {
          setCloudFallbackNotice({
            reason: 'quota',
            pendingCount: 0,
            message: detailMessage || 'โควตาคลาวด์เต็ม: ยังไม่สามารถบันทึกเซิร์ฟเวอร์ได้',
          });
        } else if (detailMessage || forcedReason) {
          setCloudFallbackNotice({
            reason: forcedReason ?? 'offline',
            pendingCount: 0,
            message: detailMessage || 'เชื่อมต่อ Save API ไม่สำเร็จ (ยังไม่ได้บันทึก)',
          });
        } else {
          setCloudFallbackNotice(null);
        }
      };

      const commitSyncedSnapshotToState = (syncRes: {
        revision: number;
        character?: Record<string, unknown> | null;
      }) => {
        setXverSyncOnline();
        if (appliedSessionKeyRef.current === expectedSessionKey) {
          const syncedRevision =
            typeof syncRes.revision === 'number' && Number.isFinite(syncRes.revision)
              ? syncRes.revision
              : saveRevisionRef.current;
          const vpsChar = syncRes.character;
          const vpsClass = vpsChar
            ? resolveFirstCharacterClassId(vpsChar.classId, vpsChar.class_id, vpsChar.characterClass)
            : null;
          const vpsSlotKey =
            vpsChar &&
            typeof vpsChar.slotId === 'string' &&
            (CHARACTER_SLOT_IDS as readonly string[]).includes(vpsChar.slotId)
              ? (vpsChar.slotId as CharacterSlotId)
              : activeSlotId;
          const vpsName =
            vpsChar && typeof vpsChar.displayName === 'string' && vpsChar.displayName.trim()
              ? vpsChar.displayName.trim()
              : vpsChar && typeof vpsChar.name === 'string' && vpsChar.name.trim()
                ? vpsChar.name.trim()
                : '';
          const trackedRev = getTrackedSaveRevision(activeUser.uid, vpsSlotKey);
          saveRevisionRef.current = syncedRevision > 0 ? syncedRevision : Math.max(trackedRev, saveRevisionRef.current);
          const syncedSnap: PlayerSaveData = {
            ...snap,
            slotId: vpsSlotKey,
            ...(vpsName ? { displayName: vpsName, characterNameLocked: true } : {}),
            ...(vpsChar && typeof vpsChar.level === 'number' && Number.isFinite(vpsChar.level) && vpsChar.level >= 1
              ? { level: vpsChar.level }
              : {}),
            ...(vpsChar && typeof vpsChar.exp === 'number' && Number.isFinite(vpsChar.exp)
              ? { exp: vpsChar.exp }
              : {}),
            ...(vpsChar && typeof vpsChar.gold === 'number' && Number.isFinite(vpsChar.gold)
              ? { gold: vpsChar.gold }
              : {}),
            ...(vpsChar && typeof vpsChar.cash === 'number' && Number.isFinite(vpsChar.cash)
              ? { cash: vpsChar.cash }
              : {}),
            ...(vpsClass
              ? {
                  classId: vpsClass,
                  class_id: vpsClass,
                  characterClass: toPlayableCharacterClass(vpsClass),
                }
              : {}),
            saveRevision: saveRevisionRef.current,
            updatedAt:
              vpsChar && typeof vpsChar.updatedAt === 'number' && Number.isFinite(vpsChar.updatedAt)
                ? vpsChar.updatedAt
                : now,
          };
          playerSaveRef.current = syncedSnap;
          setPlayerSave(syncedSnap);
          const syncedMap = { ...characterSlotsRef.current, [vpsSlotKey]: syncedSnap };
          characterSlotsRef.current = syncedMap;
          setCharacterSlots(syncedMap);
          isDirtyRef.current = false;
          lastSavedDigestRef.current = computePlayerSaveDigest(syncedSnap);
          lastSavedCountersRef.current = {
            level: syncedSnap.level,
            bossesSlain: snap.bossesSlain,
            monstersSlain: snap.monstersSlain,
            mapId: snap.lastMapId,
            posX: snap.lastPosX,
            posY: snap.lastPosY ?? 0,
            posZ: snap.lastPosZ,
            activeBuffIdsKey: nextBuffIdsKey,
            activeBuffsTotalSec: nextBuffsTotalSec,
            skillHotbarsKey: nextHotbarsKey,
            gearItemsCount,
            bossCores,
            crystalSeals,
            cash: syncedSnap.cash ?? cashVal,
            transformQuestStatus: transformStatus,
            storyCompletedCount,
          };
        }
        setSaveStatus('saved');
        setLastSavedAt(Date.now());
        setSaveErrorMessage(null);
        setCloudFallbackNotice(null);
        void fetchDashboardStats(GAME_SERVER_URL, 'all', 20);
      };

      setSaveStatus('saving');
      const runFlushUpload = (async (): Promise<boolean> => {
        try {
          const saveResult = await saveCharacterSlotSmart(activeUser, activeSlotId, snap, {
            updatedAtMs: now,
            forceUpload: isCheckpoint,
          });
          if (!saveResult.syncedToCloud) {
            if (appliedSessionKeyRef.current === expectedSessionKey && saveRevisionRef.current === nextRevision) {
              saveRevisionRef.current = prevRevision;
            }
            if (saveResult.isAuth401) {
              setXverSyncOnline();
              const tokenMsg =
                saveResult.errorMessage || 'รอการยืนยันตัวตน/ล็อกอิน Firebase (HTTP 401)';
              setSaveStatus('idle');
              setSaveErrorMessage(tokenMsg);
              setCloudFallbackNotice(null);
              return false;
            }
            setSaveStatus('error');
            const msg =
              saveResult.fallbackReason === 'quota'
                ? 'โควตาคลาวด์เต็ม: บันทึกไว้ในเครื่องแล้ว (รอซิงก์)'
                : formatXverCharacterError(
                    saveResult.errorMessage,
                    'เชื่อมต่อ Save API ไม่สำเร็จ (ยังไม่ได้บันทึก)',
                  );
            console.error('[save] flushPlayerProgress failed:', {
              slotId: activeSlotId,
              level: snap.level,
              reason: saveResult.fallbackReason,
              message: msg,
            });
            setSaveErrorMessage(msg);
            refreshNoticeFromQueue(saveResult.fallbackReason, msg);
            return false;
          }

          commitSyncedSnapshotToState(saveResult);
          return true;
        } catch (err) {
          if (err instanceof XverCharacterApiError && err.status === 401) {
            setXverSyncOnline();
            if (appliedSessionKeyRef.current === expectedSessionKey && saveRevisionRef.current === nextRevision) {
              saveRevisionRef.current = prevRevision;
            }
            setSaveStatus('idle');
            setSaveErrorMessage(formatXverCharacterError(err, 'รอการยืนยันตัวตน/ล็อกอิน Firebase (HTTP 401)'));
            setCloudFallbackNotice(null);
            return false;
          }
          if (err instanceof XverCharacterApiError && err.status === 409) {
            const latestServerRev =
              typeof err.serverRevision === 'number' && Number.isFinite(err.serverRevision) && err.serverRevision >= 0
                ? Math.floor(err.serverRevision)
                : getTrackedSaveRevision(activeUser.uid, activeSlotId);
            const bumpedRev = Math.min(1_000_000_000, Math.max(1, latestServerRev + 1));
            saveRevisionRef.current = bumpedRev;
            try {
              const retryResult = await saveCharacterSlotSmart(
                activeUser,
                activeSlotId,
                { ...snap, saveRevision: bumpedRev },
                { updatedAtMs: Date.now(), forceUpload: true },
              );
              if (retryResult.syncedToCloud) {
                commitSyncedSnapshotToState(retryResult);
                return true;
              }
            } catch {
              // Fall through to normal error handling below
            }
          }
          if (appliedSessionKeyRef.current === expectedSessionKey) {
            if (saveRevisionRef.current === nextRevision) {
              saveRevisionRef.current = prevRevision;
            }
          }
          setSaveStatus('error');
          setSaveErrorMessage(formatXverCharacterError(err, 'ซิงค์เซฟขึ้นเซิร์ฟเวอร์ไม่สำเร็จ'));
          refreshNoticeFromQueue();
          return false;
        } finally {
          saveInFlightRef.current = false;
          if (pendingFlushFollowupRef.current) {
            const followupForce = pendingFlushFollowupForceRef.current;
            pendingFlushFollowupRef.current = false;
            pendingFlushFollowupForceRef.current = false;
            if (
              typeof window !== 'undefined' &&
              screenRef.current === 'playing' &&
              appliedSessionKeyRef.current === expectedSessionKey &&
              pendingFlushTimerRef.current === null
            ) {
              const scheduledSessionKey = expectedSessionKey;
              pendingFlushTimerRef.current = window.setTimeout(() => {
                pendingFlushTimerRef.current = null;
                if (
                  screenRef.current === 'playing' &&
                  appliedSessionKeyRef.current === scheduledSessionKey
                ) {
                  void flushPlayerProgress(followupForce);
                }
              }, followupForce ? 120 : 1200);
            }
          }
        }
      })();

      activeFlushPromiseRef.current = runFlushUpload;
      try {
        return await runFlushUpload;
      } finally {
        if (activeFlushPromiseRef.current === runFlushUpload) {
          activeFlushPromiseRef.current = null;
        }
      }
    },
    [],
  );

  // Synchronous non-blocking immediate flush for exit/pagehide/visibilitychange, slot switch, and logout
  const flushImmediateKeepaliveSave = useCallback(
    (reason: string): boolean => {
      const activeUser = auth.currentUser;
      if (!activeUser || cloudSaveHydratedUidRef.current !== activeUser.uid) return false;

      const engine = engineRef.current;
      const engineSlotId = engine?.getActiveSlotId() ?? null;
      const engineUid = engine?.getActiveUserId() ?? null;
      const expectedKey = engineSlotId ? `${activeUser.uid}:${engineSlotId}` : null;

      // Case A: Active playing session matching current user & slot — snapshot live engine state
      if (
        engine &&
        engineSlotId &&
        expectedKey &&
        engineUid === activeUser.uid &&
        selectedSlotIdRef.current === engineSlotId &&
        appliedSessionKeyRef.current === expectedKey &&
        !mapWarpBusyRef.current
      ) {
        const saved = characterSlotsRef.current[engineSlotId] ?? playerSaveRef.current;
        if (saved && saved.slotId && saved.slotId !== engineSlotId) return false;

        const canonicalName =
          saved?.characterNameLocked &&
          typeof saved.displayName === 'string' &&
          saved.displayName.length >= 1 &&
          saved.displayName.length <= 48
            ? saved.displayName
            : sanitizeSafeCharacterName(
                saved?.displayName,
                '',
                48,
                { allowGm: isSuperGmEmail(activeUser.email) },
              );
        if (!canonicalName) return false;

        const engineHotbarsUpdatedAt = engine.getHotbarsUpdatedAt();
        const nextPrefs: PlayerPreferences = {
          ...prefsRef.current,
          skillHotbars: engine.getSkillHotbars(),
          hotbarsVersion: HOTBAR_LAYOUT_VERSION,
          ...(engineHotbarsUpdatedAt > 0
            ? {
                hotbarsUpdatedAt: Math.max(
                  engineHotbarsUpdatedAt,
                  typeof prefsRef.current.hotbarsUpdatedAt === 'number'
                    ? prefsRef.current.hotbarsUpdatedAt
                    : 0,
                ),
              }
            : {}),
        };
        prefsRef.current = nextPrefs;

        const rawSnap = engine.getPlayerSaveSnapshot(activeUser.uid, canonicalName, nextPrefs);
        if (rawSnap.slotId !== engineSlotId) return false;
        const savedVpsClass = saved
          ? resolveFirstCharacterClassId(saved.classId, saved.class_id, saved.characterClass)
          : null;
        const snapVpsClass = resolveFirstCharacterClassId(
          rawSnap.classId,
          rawSnap.class_id,
          rawSnap.characterClass,
        );
        if (savedVpsClass && snapVpsClass && snapVpsClass !== savedVpsClass) {
          return false;
        }

        const nextRevision = Math.min(
          1_000_000_000,
          Math.max(saved?.saveRevision ?? 0, saveRevisionRef.current) + 1,
        );
        const exitingDungeon = rawSnap.lastMapId === DEMON_DUNGEON_MAP_ID;
        const now = Date.now();
        const snap: PlayerSaveData = {
          ...rawSnap,
          ...(exitingDungeon
            ? {
                lastMapId: DEMON_CAVE_MAP_ID,
                lastPosX: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnX,
                lastPosY: undefined,
                lastPosZ: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnZ,
                lastYaw: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnYaw,
              }
            : {}),
          userId: activeUser.uid,
          slotId: engineSlotId,
          saveRevision: nextRevision,
          ...(lastTradeIdRef.current ? { lastTradeId: lastTradeIdRef.current } : {}),
          updatedAt: now,
        };

        saveRevisionRef.current = nextRevision;
        lastSaveWriteMsRef.current = now;
        lastLocalDigestRef.current = computePlayerSaveDigest(snap);
        playerSaveRef.current = snap;
        characterSlotsRef.current = { ...characterSlotsRef.current, [engineSlotId]: snap };
        if (snap.preferences) {
          savePlayerPreferences(activeUser.uid, snap.preferences, engineSlotId);
        }

        console.info(`[SaveAPI] Immediate keepalive flush (${reason})`, {
          uid: activeUser.uid,
          slotId: engineSlotId,
        });
        return flushCharacterSlotKeepalive(activeUser, engineSlotId, snap, { updatedAtMs: now });
      }

      // Case B: Outside active play (e.g. charSelect) — keepalive-save currently selected slot if dirty
      const selSlot = selectedSlotIdRef.current;
      const selSave = selSlot ? characterSlotsRef.current[selSlot] ?? playerSaveRef.current : null;
      if (selSlot && selSave && selSave.userId === activeUser.uid && isDirtyRef.current) {
        const now = Date.now();
        lastSaveWriteMsRef.current = now;
        console.info(`[SaveAPI] Immediate keepalive flush (${reason}, selected slot)`, {
          uid: activeUser.uid,
          slotId: selSlot,
        });
        return flushCharacterSlotKeepalive(activeUser, selSlot, selSave, { updatedAtMs: now });
      }
      return false;
    },
    [],
  );

  const handleSignInGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignInEmail = useCallback(async (identifier: string, password: string): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithEmail(identifier, password);
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleRegisterEmail = useCallback(
    async (email: string, password: string, displayName: string): Promise<boolean> => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        await registerWithEmail(email, password, displayName);
        return true;
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    [],
  );

  const handleResetPassword = useCallback(
    async (email: string): Promise<{ ok: boolean; message: string }> => {
      const cleanEmail = email.trim();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        return { ok: false, message: 'กรุณากรอกอีเมลที่ถูกต้อง' };
      }
      setAuthError(null);
      try {
        await sendPasswordReset(cleanEmail);
        return {
          ok: true,
          message:
            'ส่งลิงก์รีเซ็ตรหัสผ่านไปยังอีเมลของคุณแล้ว กรุณาตรวจสอบกล่องจดหมาย (รวมถึงโฟลเดอร์ Spam/Junk)',
        };
      } catch (err) {
        return { ok: false, message: formatFirebaseAuthError(err) };
      }
    },
    [],
  );

  const handleConfirmTopUp = useCallback(
    async (params: {
      packageId: TopUpPackageId;
      paymentMethod: PaymentMethodId;
      characterName: string;
    }) => {
      if (!TOPUP_ENABLED) {
        throw new Error('ระบบเติมเงินปิดให้บริการชั่วคราว');
      }
      const activeUser = auth.currentUser ?? user;
      if (!activeUser) {
        throw new Error('กรุณาเข้าสู่ระบบก่อนทำรายการเติมเงิน');
      }
      const order = await createTopUpOrder(activeUser, params);
      setTopupOrders((prev) => [order, ...prev]);
      setAetherPoints((prev) => prev + order.totalPoints);
      return order;
    },
    [user],
  );

  const handleSeedPortalAsAdmin = useCallback(async () => {
    const activeUser = auth.currentUser ?? user;
    if (!activeUser) {
      throw new Error('กรุณาเข้าสู่ระบบด้วยบัญชี Admin ก่อน');
    }
    const msg = await seedPortalCollectionsAsAdmin(activeUser);
    return msg;
  }, [user]);

  const handleWipeAllCharactersAsAdmin = useCallback(async () => {
    const activeUser = auth.currentUser ?? user;
    if (!activeUser) {
      throw new Error('กรุณาเข้าสู่ระบบด้วยบัญชี Admin ก่อน');
    }
    cancelPendingFlush();
    appliedSessionKeyRef.current = null;
    await wipeAccountCharactersForFreshStart(activeUser);
    const msg = await wipeAllOldCharacterDataAsAdmin(activeUser);
    characterSlotsRef.current = {};
    setCharacterSlots({});
    setSelectedSlotId(null);
    selectedSlotIdRef.current = null;
    setPlayerSave(null);
    playerSaveRef.current = null;
    setCloudLoadSettledUid(activeUser.uid);
    return msg;
  }, [cancelPendingFlush, user]);

  const cancelExitCountdown = useCallback(() => {
    exitCountdownTokenRef.current += 1;
    if (exitCountdownTimerRef.current !== null) {
      window.clearInterval(exitCountdownTimerRef.current);
      exitCountdownTimerRef.current = null;
    }
    exitCountdownActiveRef.current = false;
    setExitCountdown(null);
    if (screenRef.current === 'playing' && engineRef.current) {
      engineRef.current.setPaused(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      exitCountdownTokenRef.current += 1;
      if (exitCountdownTimerRef.current !== null) {
        window.clearInterval(exitCountdownTimerRef.current);
        exitCountdownTimerRef.current = null;
      }
      exitCountdownActiveRef.current = false;
    };
  }, []);

  const executeSignOut = useCallback(async (skipFlush = false) => {
    setAuthBusy(true);
    try {
      const activeUser = auth.currentUser ?? user;
      if (!skipFlush && activeUser) {
        if (activeFlushPromiseRef.current) {
          await activeFlushPromiseRef.current.catch(() => false);
        }
        if (screenRef.current === 'playing') {
          const ok = await flushPlayerProgress(true).catch(() => false);
          if (!ok) {
            flushImmediateKeepaliveSave('logout_fallback');
          }
        }
        await awaitPendingSlotSaves(activeUser.uid);
        const cashVal = playerSaveRef.current?.cash;
        if (typeof cashVal === 'number' && Number.isFinite(cashVal)) {
          await saveAccountCash(activeUser, Math.min(100_000_000, Math.max(0, Math.round(cashVal)))).catch(
            () => undefined,
          );
        }
      }
      cancelPendingFlush();
      appliedSessionKeyRef.current = null;
      disconnectLobbySocket();
      setMultiplayerAuthTokenProvider(null);
      setXverFriends([]);
      setXverFriendsLoadedUid(null);
      resetAccountCachesOnUidChange(null);
      await signOutAccount();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, [cancelPendingFlush, flushImmediateKeepaliveSave, flushPlayerProgress, user]);

  const startExitCountdown = useCallback(
    (
      mode: 'switchCharacter' | 'switchAccount',
      onComplete: () => Promise<void>,
    ) => {
      if (exitCountdownActiveRef.current) return;
      exitCountdownActiveRef.current = true;
      const myToken = exitCountdownTokenRef.current + 1;
      exitCountdownTokenRef.current = myToken;

      setBlacksmithOpen(false);
      engineRef.current?.setPaused(true);
      setExitCountdown({ mode, secondsLeft: 3, saveState: 'saving' });

      // Await a real SQLite PUT save during the 3s countdown (with keepalive backup if page closes mid-save)
      const savePromise: Promise<boolean> = Promise.race([
        flushPlayerProgress(true)
          .then((ok) => {
            if (ok) {
              if (exitCountdownTokenRef.current === myToken) {
                setExitCountdown((prev) => (prev ? { ...prev, saveState: 'saved' } : prev));
              }
              return true;
            }
            const fallbackOk = flushImmediateKeepaliveSave(`${mode}_fallback`);
            if (exitCountdownTokenRef.current === myToken) {
              setExitCountdown((prev) =>
                prev ? { ...prev, saveState: fallbackOk ? 'saved' : 'error' } : prev,
              );
            }
            return fallbackOk;
          })
          .catch(() => {
            const fallbackOk = flushImmediateKeepaliveSave(`${mode}_err_fallback`);
            if (exitCountdownTokenRef.current === myToken) {
              setExitCountdown((prev) =>
                prev ? { ...prev, saveState: fallbackOk ? 'saved' : 'error' } : prev,
              );
            }
            return fallbackOk;
          }),
        new Promise<boolean>((resolve) => {
          window.setTimeout(() => resolve(flushImmediateKeepaliveSave(`${mode}_timeout`)), 3500);
        }),
      ]);

      let remaining = 3;
      exitCountdownTimerRef.current = window.setInterval(() => {
        if (exitCountdownTokenRef.current !== myToken) {
          if (exitCountdownTimerRef.current !== null) {
            window.clearInterval(exitCountdownTimerRef.current);
            exitCountdownTimerRef.current = null;
          }
          return;
        }
        remaining -= 1;
        if (remaining > 0) {
          setExitCountdown((prev) => (prev ? { ...prev, secondsLeft: remaining } : prev));
          return;
        }
        if (exitCountdownTimerRef.current !== null) {
          window.clearInterval(exitCountdownTimerRef.current);
          exitCountdownTimerRef.current = null;
        }
        setExitCountdown((prev) => (prev ? { ...prev, secondsLeft: 0 } : prev));
        void savePromise.finally(() => {
          if (exitCountdownTokenRef.current !== myToken) return;
          exitCountdownActiveRef.current = false;
          setExitCountdown(null);
          void onComplete();
        });
      }, 1000);
    },
    [flushImmediateKeepaliveSave, flushPlayerProgress],
  );

  const handleSignOut = useCallback(async () => {
    if (screenRef.current === 'playing') {
      startExitCountdown('switchAccount', () => executeSignOut(true));
      return;
    }
    await executeSignOut(false);
  }, [executeSignOut, startExitCountdown]);

  const handleSwitchAccount = useCallback(() => {
    setBlacksmithOpen(false);
    void handleSignOut();
  }, [handleSignOut]);

  const handleSyncSaveNow = useCallback(async (): Promise<boolean> => {
    if (screenRef.current === 'playing' && engineRef.current) {
      if (activeFlushPromiseRef.current) {
        await activeFlushPromiseRef.current.catch(() => false);
      }
      const ok = await flushPlayerProgress(true);
      const activeUid = auth.currentUser?.uid;
      const activeSlot = engineRef.current?.getActiveSlotId();
      if (activeUid) {
        await awaitPendingSlotSaves(activeUid, activeSlot ?? undefined);
      }
      return ok;
    }
    if (user) {
      cancelPendingFlush();
      setSaveStatus('saving');
      setSaveErrorMessage(null);
      try {
        if (activeFlushPromiseRef.current) {
          await activeFlushPromiseRef.current.catch(() => false);
        }
        if (!user.emailVerified) {
          await user.reload().catch(() => undefined);
          await user.getIdToken(true).catch(() => undefined);
        }
        const refreshedUser = auth.currentUser ?? user;

        // 1) Await any dirty selected slot or in-flight PATCH BEFORE calling GET /api/characters
        const dirtySelSlot = selectedSlotIdRef.current;
        const dirtySelSave = dirtySelSlot
          ? characterSlotsRef.current[dirtySelSlot] ?? playerSaveRef.current
          : null;
        if (
          dirtySelSlot &&
          dirtySelSave &&
          dirtySelSave.userId === refreshedUser.uid &&
          isDirtyRef.current
        ) {
          markSlotPendingRevisionAck(refreshedUser.uid, dirtySelSlot);
          await saveCharacterSlotSmart(refreshedUser, dirtySelSlot, dirtySelSave, {
            updatedAtMs: Date.now(),
            forceUpload: true,
          }).catch(() => undefined);
        }
        await awaitPendingSlotSaves(refreshedUser.uid);

        // 2) Reload latest account slots from GET /api/characters (force bypass 1.5s cooldown)
        const res = await loadCharacterSlotsWithMeta(refreshedUser, { force: true });
        if (auth.currentUser?.uid !== user.uid) return false;
        const slotsMap = res.slots;
        const currentSel = selectedSlotIdRef.current;
        const nextSel =
          (currentSel && slotsMap[currentSel] ? currentSel : null) ??
          (res.activeSlotId && slotsMap[res.activeSlotId] ? res.activeSlotId : null) ??
          CHARACTER_SLOT_IDS.find((id) => Boolean(slotsMap[id])) ??
          null;
        setUser(refreshedUser);
        cloudSaveHydratedUidRef.current = user.uid;
        cloudLoadSettledUidRef.current = user.uid;
        appliedCloudDigestRef.current = '';
        appliedSessionKeyRef.current = null;
        setCloudLoadSettledUid(user.uid);
        characterSlotsRef.current = slotsMap;
        setCharacterSlots(slotsMap);
        selectedSlotIdRef.current = nextSel;
        setSelectedSlotId(nextSel);
        const nextSave = nextSel ? slotsMap[nextSel] ?? null : null;
        playerSaveRef.current = nextSave;
        setPlayerSave(nextSave);
        if (nextSel) {
          saveRevisionRef.current = Math.max(
            nextSave?.saveRevision ?? 0,
            getTrackedSaveRevision(refreshedUser.uid, nextSel),
          );
        }

        // 3) Confirm active slot via serialized PATCH /api/characters/:slotId on manual "ซิงค์ใหม่"
        let saveVerifiedOk = res.fromServer;
        let saveErrDetail = res.errorMessage;
        let auth401Encountered = false;
        if (res.fromServer && nextSel && nextSave) {
          const forceRes = await saveCharacterSlotSmart(refreshedUser, nextSel, nextSave, {
            updatedAtMs:
              typeof nextSave.updatedAt === 'number' && Number.isFinite(nextSave.updatedAt)
                ? nextSave.updatedAt
                : Date.now(),
            preserveServerCash: true,
            forceUpload: true,
          });
          if (!forceRes.syncedToCloud) {
            saveVerifiedOk = false;
            saveErrDetail = forceRes.errorMessage;
            auth401Encountered = Boolean(forceRes.isAuth401);
          } else if (forceRes.character) {
            const vpsChar = forceRes.character;
            const vpsClass = resolveFirstCharacterClassId(
              vpsChar.classId,
              vpsChar.class_id,
              vpsChar.characterClass,
            );
            const vpsSlotKey =
              typeof vpsChar.slotId === 'string' && (CHARACTER_SLOT_IDS as readonly string[]).includes(vpsChar.slotId)
                ? (vpsChar.slotId as CharacterSlotId)
                : nextSel;
            const vpsName =
              (typeof vpsChar.displayName === 'string' && vpsChar.displayName.trim()) ||
              (typeof vpsChar.name === 'string' && vpsChar.name.trim()) ||
              '';
            const nextRev =
              forceRes.revision > 0
                ? forceRes.revision
                : getTrackedSaveRevision(refreshedUser.uid, vpsSlotKey);
            saveRevisionRef.current = nextRev;
            const syncedSave: PlayerSaveData = {
              ...nextSave,
              slotId: vpsSlotKey,
              ...(vpsName ? { displayName: vpsName, characterNameLocked: true } : {}),
              ...(typeof vpsChar.level === 'number' && Number.isFinite(vpsChar.level) && vpsChar.level >= 1
                ? { level: vpsChar.level }
                : {}),
              ...(typeof vpsChar.exp === 'number' && Number.isFinite(vpsChar.exp)
                ? { exp: vpsChar.exp }
                : {}),
              ...(typeof vpsChar.gold === 'number' && Number.isFinite(vpsChar.gold)
                ? { gold: vpsChar.gold }
                : {}),
              ...(typeof vpsChar.cash === 'number' && Number.isFinite(vpsChar.cash)
                ? { cash: vpsChar.cash }
                : {}),
              ...(vpsClass
                ? {
                    classId: vpsClass,
                    class_id: vpsClass,
                    characterClass: toPlayableCharacterClass(vpsClass),
                  }
                : {}),
              saveRevision: nextRev,
              updatedAt:
                typeof vpsChar.updatedAt === 'number' && Number.isFinite(vpsChar.updatedAt)
                  ? vpsChar.updatedAt
                  : Date.now(),
            };
            isDirtyRef.current = false;
            playerSaveRef.current = syncedSave;
            setPlayerSave(syncedSave);
            const syncedMap = { ...characterSlotsRef.current, [vpsSlotKey]: syncedSave };
            characterSlotsRef.current = syncedMap;
            setCharacterSlots(syncedMap);
          }
        }

        if (saveVerifiedOk) {
          setXverSyncOnline();
          setSaveStatus('saved');
          setLastSavedAt(Date.now());
          setSaveErrorMessage(null);
          setCloudFallbackNotice(null);
          return true;
        } else if (auth401Encountered) {
          setXverSyncOnline();
          setSaveStatus('idle');
          setSaveErrorMessage(saveErrDetail || 'รอการยืนยันตัวตน/ล็อกอิน Firebase (HTTP 401)');
          setCloudFallbackNotice(null);
          return false;
        } else {
          setSaveStatus('error');
          setSaveErrorMessage(
            formatXverCharacterError(saveErrDetail, 'ไม่สามารถซิงค์ข้อมูลตัวละครจากเซิร์ฟเวอร์ได้'),
          );
          return false;
        }
      } catch (err) {
        if (err instanceof XverCharacterApiError && err.status === 401) {
          setXverSyncOnline();
          setSaveStatus('idle');
          setSaveErrorMessage(formatXverCharacterError(err, 'รอการยืนยันตัวตน (HTTP 401)'));
          setCloudFallbackNotice(null);
          return false;
        }
        setSaveStatus('error');
        setSaveErrorMessage(formatXverCharacterError(err, 'ไม่สามารถโหลดสล็อตตัวละครจาก Save API ได้'));
        return false;
      }
    }
    return false;
  }, [cancelPendingFlush, flushPlayerProgress, user]);

  const handlePublishMap = useCallback(async () => {
    setPublishingMap(true);
    setPublishResult(null);
    try {
      const published = await publishAllWorldMapsToFirebase();
      setPublishResult(`อัปโหลดครบ ${published.length} แมพแล้ว`);
    } catch (err) {
      setPublishResult(formatFirestoreSaveError(err, 'อัปโหลดแมพไม่สำเร็จ'));
    } finally {
      setPublishingMap(false);
    }
  }, []);

  const handleRetryBoot = useCallback(() => {
    setBootError(null);
    setEngineReady(false);
    setPreloadPct(2);
    setPreloadLoadedMb(0);
    setPreloadLabel('กำลังเริ่มต้นโหลดแพทช์ใหม่อีกครั้ง...');
    setBootRetryKey((k) => k + 1);
    if (user && cloudSaveHydratedUidRef.current !== user.uid) {
      void handleSyncSaveNow();
    }
  }, [user, handleSyncSaveNow]);

  const handleForceRepatch = useCallback(() => {
    forceRepatchRef.current = true;
    cancelPendingFlush();
    appliedSessionKeyRef.current = null;
    setBootError(null);
    setEngineReady(false);
    setPreloadPct(2);
    setPreloadLoadedMb(0);
    setPreloadLabel('กำลังล้างแคชเก่าและอัพเดทแพทช์ทับไฟล์เดิม 100%...');
    setBootRetryKey((k) => k + 1);
  }, [cancelPendingFlush]);

  // Launch-triggered Patch Download & 3D World Boot (runs when user clicks "เริ่มเกม" on Website)
  useEffect(() => {
    if (!patchBootRequested) return;
    let cancelled = false;

    const boot = async () => {
      try {
        setBootError(null);
        setEngineReady(false);
        setPreloadPct(2);
        setPreloadLabel('กำลังตรวจสอบเวอร์ชันแพทช์และแคชไฟล์เกม...');

        const forceRepatch = forceRepatchRef.current;
        forceRepatchRef.current = false;
        const { isOverwriteUpdate: isOverwrite } = await preparePatchCacheForVersion(forceRepatch);
        if (cancelled) return;

        const saveSnapshot = playerSaveRef.current;
        const startMapId =
          saveSnapshot && saveSnapshot.playerHp <= 0
            ? VILLAGE_MAP_ID
            : saveSnapshot?.lastMapId || ACTIVE_MAP_ID;

        const lowMem = shouldUseLowMemoryAssetMode();
        const preloaded = await preloadAllWorldMaps(startMapId, (done, total, mapName) => {
          if (!cancelled) {
            setPreloadLabel(`โหลดข้อมูลแมพ "${mapName}" (${done}/${total})...`);
          }
        });
        if (cancelled) return;

        const engineMod = await importWithRetry(() => import('./game/GameEngine'));
        if (cancelled) return;

        const savedExtraCharUrls =
          saveSnapshot && saveSnapshot.characterClass
            ? engineMod.getCharacterUrlsForAppearance({
                characterClass: saveSnapshot.characterClass,
                armorTiers: [
                  saveSnapshot.equippedSet ?? 'lv1',
                  ...(saveSnapshot.equippedGear?.armor && saveSnapshot.equippedGear.armor !== 'none'
                    ? [saveSnapshot.equippedGear.armor]
                    : []),
                ],
                weaponTiers: [
                  ...(saveSnapshot.equippedGear?.sword && saveSnapshot.equippedGear.sword !== 'none'
                    ? [saveSnapshot.equippedGear.sword]
                    : []),
                  ...(saveSnapshot.equippedGear?.bow && saveSnapshot.equippedGear.bow !== 'none'
                    ? [saveSnapshot.equippedGear.bow]
                    : []),
                  ...(saveSnapshot.equippedGear?.orb && saveSnapshot.equippedGear.orb !== 'none'
                    ? [saveSnapshot.equippedGear.orb]
                    : []),
                  ...(saveSnapshot.equippedGear?.dagger && saveSnapshot.equippedGear.dagger !== 'none'
                    ? [saveSnapshot.equippedGear.dagger]
                    : []),
                ],
                includeTransform: Boolean(saveSnapshot.isTransformed),
              })
            : [];

        const needPharaoh =
          !lowMem ||
          preloaded.mapData.biome === 'ghost_wasteland' ||
          preloaded.mapData.biome === 'pharaoh_temple';

        const activeBossKind = engineMod.resolveBossKindForMap(preloaded.mapData);
        const trackerUrls = lowMem
          ? Array.from(
              new Set([
                ...engineMod.getCharacterPreloadUrls(savedExtraCharUrls),
                '/models/npc1-v1.glb',
                '/models/npcyam-v1.glb',
                '/models/npc2-v1.glb',
                '/models/npc3-v1.glb',
                '/models/npc4-v1.glb',
                '/models/tonmai1-v1.glb',
                ...(needPharaoh ? ['/models/mapfalo-v1.glb', '/models/mapacc-v1.glb'] : []),
                ...engineMod
                  .getMonsterGlbFilesForMap(preloaded.mapData, activeBossKind)
                  .map((f) => `/models/${f}`),
              ]),
            )
          : ALL_PRELOAD_MODEL_URLS;

        const cacheSummary = await inspectPatchCacheSummary(trackerUrls);
        if (cancelled) return;

        const tracker = new ModelByteProgressTracker(trackerUrls);
        let highestPct = 4;
        let activeStageLabel = isOverwrite
          ? 'พบแพทช์ใหม่ · กำลังดาวน์โหลดทับไฟล์เดิม 100%...'
          : cacheSummary.allCached
            ? 'ตรวจพบแคชแพทช์ล่าสุดในเครื่อง กำลังโหลดจากแคช...'
            : cacheSummary.cachedCount > 0
              ? `ตรวจพบไฟล์อัปเดตใหม่ ${cacheSummary.totalCount - cacheSummary.cachedCount} ไฟล์ · กำลังดาวน์โหลดเพิ่มก่อนเข้าเกม...`
              : lowMem
                ? 'กำลังเตรียมแพทช์ 3D สำหรับอุปกรณ์พกพา...'
                : 'กำลังดาวน์โหลดไฟล์แพทช์และโมเดลมอนสเตอร์ 3D ทั้งหมดเข้าเครื่อง...';
        let lastUiFlushAt = 0;

        const flushProgress = (force = false) => {
          if (cancelled) return;
          const now = performance.now();
          if (!force && now - lastUiFlushAt < 50) return;
          lastUiFlushAt = now;
          const snap = tracker.getSnapshot();
          highestPct = Math.max(highestPct, Math.min(84, Math.round(4 + snap.fraction * 80)));
          const cachedMode =
            !isOverwrite && snap.networkFiles === 0 && (cacheSummary.allCached || snap.cacheHits > 0);
          setPreloadLoadedMb(snap.loadedMb);
          setPreloadTotalMb(snap.totalMb);
          setPreloadPct(highestPct);
          setPreloadLabel(activeStageLabel);
          setPatchTelemetry({
            activeFileLabel: snap.activeFileLabel,
            completedFiles: snap.completedFiles,
            totalFiles: snap.totalFiles,
            speedMbps: snap.speedMbps,
            isCachedMode: cachedMode,
            isOverwriteMode: isOverwrite,
            cacheHits: snap.cacheHits,
            networkFiles: snap.networkFiles,
          });
        };

        const onModelBytes = (
          url: string,
          loaded: number,
          total: number,
          meta?: AssetFetchMeta,
        ) => {
          tracker.update(url, loaded, total, meta);
          flushProgress(false);
        };

        flushProgress(true);

        if (lowMem) {
          await preloadUiAndMediaAssets((_pct, label) => {
            if (!cancelled && tracker.getSnapshot().activeFileLabel === null) {
              activeStageLabel = label;
              flushProgress(false);
            }
          }, isOverwrite).catch((err) => {
            console.warn('Preload UI and media assets warning:', err);
          });
          if (cancelled) return;
          await yieldToBrowserFrame();

          await engineMod.preloadCharacterGlbModels(
            (_frac, label) => {
              if (!cancelled) {
                activeStageLabel = label;
                flushProgress(true);
              }
            },
            onModelBytes,
            savedExtraCharUrls,
          ).catch((err) => {
            console.warn('Preload character GLB models warning:', err);
          });
          if (cancelled) return;
          await yieldToBrowserFrame();

          await engineMod.preloadBlacksmithNpcModel((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes).catch((err) => {
            console.warn('Preload blacksmith NPC model warning:', err);
          });
          if (cancelled) return;

          await engineMod.preloadVillageGuardModel((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes).catch((err) => {
            console.warn('Preload village guard model warning:', err);
          });
          if (cancelled) return;

          await engineMod.preloadVillageNpcModels((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes).catch((err) => {
            console.warn('Preload village NPC models warning:', err);
          });
          if (cancelled) return;
          await yieldToBrowserFrame();

          await engineMod.preloadTreeGlbModel((loaded, total, meta) =>
            onModelBytes('/models/tonmai1-v1.glb', loaded, total, meta),
          ).catch((err) => {
            console.warn('Preload tree GLB model warning:', err);
          });
          if (cancelled) return;

          if (needPharaoh) {
            await engineMod.preloadPharaohWorldModels(onModelBytes).catch((err) => {
              console.warn('Preload pharaoh world models warning:', err);
            });
            if (cancelled) return;
          }

          await engineMod.preloadMonsterGlbModelsForMap(
            preloaded.mapData,
            activeBossKind,
            (_frac, label) => {
              if (!cancelled) {
                activeStageLabel = label;
                flushProgress(true);
              }
            },
            onModelBytes,
          ).catch((err) => {
            console.warn('Preload monster GLB models warning:', err);
          });
        } else {
          const uiPreloadPromise = preloadUiAndMediaAssets((_pct, label) => {
            if (!cancelled && tracker.getSnapshot().activeFileLabel === null) {
              activeStageLabel = label;
              flushProgress(false);
            }
          }, isOverwrite).catch((err) => {
            console.warn('Preload UI and media assets warning:', err);
          });

          await new Promise((r) => setTimeout(r, 120));
          if (cancelled) return;

          const batch1AssetPromises = [
            engineMod.preloadCharacterGlbModels((_frac, label) => {
              if (!cancelled) {
                activeStageLabel = label;
                flushProgress(true);
              }
            }, onModelBytes).catch((err) => {
              console.warn('Preload character GLB models warning:', err);
            }),
            engineMod.preloadBlacksmithNpcModel((_frac, label) => {
              if (!cancelled) {
                activeStageLabel = label;
                flushProgress(true);
              }
            }, onModelBytes).catch((err) => {
              console.warn('Preload blacksmith NPC model warning:', err);
            }),
            engineMod.preloadVillageGuardModel((_frac, label) => {
              if (!cancelled) {
                activeStageLabel = label;
                flushProgress(true);
              }
            }, onModelBytes).catch((err) => {
              console.warn('Preload village guard model warning:', err);
            }),
            engineMod.preloadVillageNpcModels((_frac, label) => {
              if (!cancelled) {
                activeStageLabel = label;
                flushProgress(true);
              }
            }, onModelBytes).catch((err) => {
              console.warn('Preload village NPC models warning:', err);
            }),
          ];

          await new Promise((r) => setTimeout(r, 100));
          if (cancelled) return;

          await Promise.all([
            uiPreloadPromise,
            ...batch1AssetPromises,
            engineMod.preloadTreeGlbModel((loaded, total, meta) =>
              onModelBytes('/models/tonmai1-v1.glb', loaded, total, meta),
            ).catch((err) => {
              console.warn('Preload tree GLB model warning:', err);
            }),
            engineMod.preloadPharaohWorldModels(onModelBytes).catch((err) => {
              console.warn('Preload pharaoh world models warning:', err);
            }),
            engineMod.preloadAllMonsterGlbModels(
              onModelBytes,
              (done, total, file) => {
                if (!cancelled) {
                  activeStageLabel = `โหลดโมเดลมอนสเตอร์และบอส (${done}/${total}) · ${file}`;
                  flushProgress(true);
                }
              },
              yieldToBrowserFrame,
            ).catch((err) => {
              console.warn('Preload monster GLB models warning:', err);
            }),
          ]);
        }

        if (cancelled) return;
        markPatchFirstDownloadCompleted();
        setMapData(preloaded.mapData);
        setMapSource(preloaded.source);
        const fullSnap = tracker.getSnapshot();
        setPreloadLoadedMb(fullSnap.loadedMb);
        setPreloadTotalMb(fullSnap.totalMb);
        highestPct = Math.max(highestPct, 85);
        setPreloadPct(highestPct);
        setPreloadLabel(`กำลังประกอบโลก 3D "${preloaded.mapData.name}"...`);
        setPatchTelemetry({
          activeFileLabel: null,
          completedFiles: fullSnap.completedFiles,
          totalFiles: fullSnap.totalFiles,
          speedMbps: 0,
          isCachedMode:
            !isOverwrite &&
            fullSnap.networkFiles === 0 &&
            (cacheSummary.allCached || fullSnap.cacheHits > 0),
          isOverwriteMode: isOverwrite,
          cacheHits: fullSnap.cacheHits,
          networkFiles: fullSnap.networkFiles,
        });

        const host = canvasHostRef.current;
        if (!host) return;

        const engine = await engineMod.FantasyGameEngine.createAsync(host, setHud, {
          mapData: preloaded.mapData,
          initialPaused: true,
          yieldFrame: yieldToBrowserFrame,
          onProgress: (rawEnginePct, label) => {
            if (!cancelled) {
              const t = Math.min(1, Math.max(0, (rawEnginePct - 46) / 48));
              highestPct = Math.max(highestPct, Math.min(99, Math.round(85 + t * 14)));
              setPreloadPct(highestPct);
              setPreloadLabel(label);
            }
          },
          isCancelled: () => cancelled,
        });

        if (cancelled) {
          engine.dispose();
          return;
        }

        engine.applySettings(settings);
        engine.setOnChatUpdate(setChatMessages);
        engineRef.current = engine;
        setPreloadPct(100);
        setPreloadLabel('อัพเดทแพทช์เสร็จสมบูรณ์ 100% · พร้อมเข้าสู่ระบบและเล่นเกม');
        setEngineReady(true);
      } catch (err) {
        console.error('Engine bootstrap error:', err);
        if (!cancelled) {
          setBootError(err instanceof Error ? err.message : 'ไม่สามารถโหลดแพทช์เกมได้');
          setPreloadLabel('โหลดแพทช์ไม่สำเร็จ กรุณากดลองใหม่อีกครั้ง');
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [bootRetryKey, patchBootRequested]);

  // Sync engine & SoundManager settings when user updates preferences
  useEffect(() => {
    saveGameSettings(settings);
    soundManager.applyMixSettings({
      masterVolume: settings.masterVolume,
      bgmVolume: settings.bgmVolume,
      sfxVolume: settings.sfxVolume,
      sfxMuted: false,
      vocalMuted: false,
    });
    engineRef.current?.applySettings(settings);
  }, [settings]);

  // Real-Time Subscription to Active World Map (defer until playing so startup avoids competing Listen channels)
  const activeMapId = mapData?.mapId ?? ACTIVE_MAP_ID;
  useEffect(() => {
    if (screen !== 'playing') return;
    const unsubMap = subscribeToWorldMap(activeMapId, (remoteMap, source) => {
      setMapData(remoteMap);
      setMapSource(source);
    });
    return () => {
      unsubMap();
    };
  }, [activeMapId, screen]);

  // Character slot saves & target maps are hydrated cleanly on demand in handleEnterWorldFromSlot

  const activeBuffSyncKey = useMemo(
    () =>
      hud.activeBuffs
        .filter((b) => b.tier !== 'transform')
        .map((b) => `${b.skillId}:${b.remainingSec >= b.maxDurationSec - 0.8 ? '1' : '0'}`)
        .join('|'),
    [hud.activeBuffs],
  );

  // Layer 1 local-first immediate save + Layer 2 smart sync (dirty flag + 30s cooldown + checkpoints)
  useEffect(() => {
    if (screen !== 'playing') return;
    void flushPlayerProgress(false);
  }, [
    screen,
    hud.playerLevel,
    hud.playerExp,
    hud.playerHp,
    hud.monstersSlain,
    hud.bossesSlain,
    hud.manaHits,
    hud.highestDamage,
    hud.currentMapId,
    hud.templeFloor?.floor,
    hud.coords.x,
    hud.coords.z,
    hud.transformQuestStatus,
    hud.transformQuestKills,
    hud.storyQuestState.activeQuestId,
    hud.storyQuestState.activeProgress,
    hud.storyQuestState.completedQuestIds.length,
    hud.inventory.gold,
    hud.inventory.cash,
    hud.inventory.cashPotions,
    hud.inventory.hpPotions,
    hud.inventory.expPotions,
    hud.inventory.divineElixirs,
    hud.inventory.warpScrolls,
    hud.inventory.transformScrolls,
    hud.transformRemainingSec,
    activeBuffSyncKey,
    playerSave?.displayName,
    playerSave?.characterNameLocked,
    hud.inventory.manaShards,
    hud.inventory.ancientKeys,
    hud.inventory.magicScrolls,
    hud.inventory.beastTrophies,
    hud.inventory.bossCores,
    hud.inventory.crystalSeals,
    hud.inventory.upgradeStonesNormal,
    hud.inventory.upgradeStonesHigh,
    hud.inventory.upgradeStonesSuper,
    hud.inventory.miningGloves,
    hud.inventory.miningGloveDurability,
    hud.inventory.setCounts,
    hud.inventory.pieceCounts,
    hud.inventory.gearUpgradeLevels,
    hud.inventory.gearSpecialOptions,
    hud.inventory.gearItems,
    hud.inventory.equippedGearIds,
    hud.allocatedStats,
    hud.equippedSet,
    hud.equippedGear,
    hud.armorEquipped,
    hud.weaponMode,
    hud.isTransformed,
    hud.characterClass,
    hud.learnedSkills,
    hud.skillHotbars,
    cameraPreset,
    atmosphere,
    muted,
    settings,
    flushPlayerProgress,
  ]);

  useEffect(() => {
    if (screen !== 'playing') return;
    return subscribeForceSave(() => {
      void flushPlayerProgress(true);
    });
  }, [screen, flushPlayerProgress]);

  useEffect(() => {
    const handleBeforeLeave = () => {
      flushImmediateKeepaliveSave('pagehide_or_unload');
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushImmediateKeepaliveSave('visibilitychange_hidden');
      }
    };
    window.addEventListener('pagehide', handleBeforeLeave);
    window.addEventListener('beforeunload', handleBeforeLeave);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', handleBeforeLeave);
      window.removeEventListener('beforeunload', handleBeforeLeave);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushImmediateKeepaliveSave]);

  // Handle Portal Warp with Map Scene Loading Overlay & Steady Bottom Progress Bar
  const handlePortalWarp = useCallback(
    async (portal: PortalDef) => {
      const engine = engineRef.current;
      if (!engine || mapWarpBusyRef.current) return;
      const gate = engine.tryConsumeDungeonTicketForPortal(portal);
      if (!gate.ok) {
        engine.setPortalTransitionBusy(false);
        return;
      }
      mapWarpBusyRef.current = true;

      const targetMeta = getFallbackWorldMap(portal.targetMapId);
      setPortalTransition({
        active: true,
        targetMapId: portal.targetMapId,
        targetMapName: portal.label || targetMeta.name,
        targetBiome: targetMeta.biome,
        progressPct: 8,
        statusLabel: `กำลังเตรียมเปิดประตูวาปสู่ "${portal.label || targetMeta.name}"...`,
      });

      const sourceMapId = engine.getCurrentMapId();
      try {
        const res = await loadWorldMapForPortal(portal.targetMapId, (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            progressPct: pct,
            statusLabel,
          }));
        });
        setMapData(res.mapData);
        setMapSource(res.source);

        // Always emerge right in front of the matching exit portal on the destination map
        const matchingReturnPortal = res.mapData.portals.find(
          (p) => p.targetMapId === sourceMapId,
        );
        let entrySpawn = { x: portal.spawnX, z: portal.spawnZ, yaw: portal.spawnYaw };
        if (matchingReturnPortal) {
          const distFromExit = Math.hypot(
            entrySpawn.x - matchingReturnPortal.x,
            entrySpawn.z - matchingReturnPortal.z,
          );
          if (distFromExit < 3.6 || distFromExit > 16) {
            const toCenterX = -matchingReturnPortal.x;
            const toCenterZ = -matchingReturnPortal.z;
            const toCenterLen = Math.hypot(toCenterX, toCenterZ);
            const rotY = matchingReturnPortal.rotY ?? 0;
            const dirX =
              toCenterLen > 1e-3 ? toCenterX / toCenterLen : Math.sin(rotY);
            const dirZ =
              toCenterLen > 1e-3 ? toCenterZ / toCenterLen : Math.cos(rotY);
            const standDist = 8.2;
            entrySpawn = {
              x: Math.round((matchingReturnPortal.x + dirX * standDist) * 100) / 100,
              z: Math.round((matchingReturnPortal.z + dirZ * standDist) * 100) / 100,
              yaw: Math.atan2(dirX, dirZ),
            };
          }
        }

        await engine.transitionToMap(
          res.mapData,
          entrySpawn,
          yieldToBrowserFrame,
          (pct, statusLabel) => {
            setPortalTransition((prev) => ({
              ...prev,
              targetMapId: res.mapData.mapId,
              targetMapName: res.mapData.name,
              targetBiome: res.mapData.biome,
              progressPct: pct,
              statusLabel,
            }));
          },
        );
        void flushPlayerProgress(true);
      } catch (err) {
        console.error('Portal transition failed:', err);
        engine.setPortalTransitionBusy(false);
      } finally {
        setTimeout(() => {
          setPortalTransition(IDLE_PORTAL_TRANSITION);
          mapWarpBusyRef.current = false;
        }, 280);
      }
    },
    [flushPlayerProgress],
  );

  // On Death Respawn -> Always Return to Starter Safe Village (หมู่บ้านสเตมิน่า)
  const handleRespawn = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || mapWarpBusyRef.current) return;

    if (engine.getCurrentMapId() === VILLAGE_MAP_ID) {
      engine.respawnPlayer();
      void flushPlayerProgress(true);
      return;
    }

    mapWarpBusyRef.current = true;
    const villageMeta = getFallbackWorldMap(VILLAGE_MAP_ID);
    setPortalTransition({
      active: true,
      targetMapId: VILLAGE_MAP_ID,
      targetMapName: villageMeta.name,
      targetBiome: villageMeta.biome,
      progressPct: 12,
      statusLabel: `กำลังนำอัศวินกลับไปฟื้นคืนพลังที่ "${villageMeta.name}"...`,
    });

    try {
      const res = await loadWorldMapForPortal(VILLAGE_MAP_ID, (pct, statusLabel) => {
        setPortalTransition((prev) => ({
          ...prev,
          progressPct: pct,
          statusLabel,
        }));
      });
      setMapData(res.mapData);
      setMapSource(res.source);

      await engine.transitionToMap(
        res.mapData,
        res.mapData.playerSpawn,
        yieldToBrowserFrame,
        (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            targetMapId: res.mapData.mapId,
            targetMapName: res.mapData.name,
            targetBiome: res.mapData.biome,
            progressPct: pct,
            statusLabel,
          }));
        },
      );
      engine.completeVillageRespawn();
      void flushPlayerProgress(true);
    } catch (err) {
      console.error('Village respawn warp failed:', err);
      engine.respawnPlayer();
    } finally {
      setTimeout(() => {
        setPortalTransition(IDLE_PORTAL_TRANSITION);
        mapWarpBusyRef.current = false;
      }, 280);
    }
  }, [flushPlayerProgress]);

  const handleDungeonRestart = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.respawnAtDungeonStart();
    void flushPlayerProgress(true);
  }, [flushPlayerProgress]);

  const handleDungeonRevive = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = engine.reviveInDungeonWithGold();
    if (res.ok) {
      void flushPlayerProgress(true);
    }
  }, [flushPlayerProgress]);

  useEffect(() => {
    engineRef.current?.setOnPortalEnter((portal) => {
      void handlePortalWarp(portal);
    });
  }, [handlePortalWarp, engineReady]);

  useEffect(() => {
    engineRef.current?.setOnRespawnRequested(() => {
      void handleRespawn();
    });
    return () => {
      engineRef.current?.setOnRespawnRequested(undefined);
    };
  }, [handleRespawn, engineReady]);

  useEffect(() => {
    engineRef.current?.setOnAccountCashChanged((nextCash) => {
      const clampedCash = Math.min(100_000_000, Math.max(0, Math.round(nextCash)));
      const nextSlots: CharacterSlotsMap = {};
      for (const id of CHARACTER_SLOT_IDS) {
        const existing = characterSlotsRef.current[id];
        if (existing) {
          nextSlots[id] = { ...existing, cash: clampedCash };
        }
      }
      characterSlotsRef.current = nextSlots;
      setCharacterSlots(nextSlots);
      if (playerSaveRef.current) {
        const updatedPlayer = { ...playerSaveRef.current, cash: clampedCash };
        playerSaveRef.current = updatedPlayer;
        setPlayerSave(updatedPlayer);
      }
      const activeUser = auth.currentUser;
      if (activeUser) {
        void saveAccountCash(activeUser, clampedCash).catch((err) => {
          console.warn('Account cash immediate sync warning:', err);
        });
      }
    });
    return () => {
      engineRef.current?.setOnAccountCashChanged(undefined);
    };
  }, [engineReady]);

  const handleOpenBlacksmith = useCallback(() => {
    engineRef.current?.setPaused(true);
    setBlacksmithOpen(true);
  }, []);

  const handleCloseBlacksmith = useCallback(() => {
    setBlacksmithOpen(false);
    engineRef.current?.setPaused(false);
  }, []);

  const handleOpenNpcDialogue = useCallback((npcId: StoryNpcId) => {
    setBlacksmithOpen(false);
    setActiveNpcDialogue(npcId);
    engineRef.current?.setPaused(true);
  }, []);

  const handleCloseNpcDialogue = useCallback(() => {
    setActiveNpcDialogue(null);
    engineRef.current?.setPaused(false);
  }, []);

  useEffect(() => {
    engineRef.current?.setOnBlacksmithInteract(() => {
      handleOpenNpcDialogue('blacksmith');
    });
    return () => {
      engineRef.current?.setOnBlacksmithInteract(undefined);
    };
  }, [handleOpenNpcDialogue, engineReady]);

  const handleOpenShop = useCallback(() => {
    setBlacksmithOpen(false);
    setShopOpenCounter((n) => n + 1);
  }, []);

  useEffect(() => {
    engineRef.current?.setOnShopInteract(() => {
      handleOpenNpcDialogue('shopkeeper');
    });
    return () => {
      engineRef.current?.setOnShopInteract(undefined);
    };
  }, [handleOpenNpcDialogue, engineReady]);

  useEffect(() => {
    engineRef.current?.setOnSkillMasterInteract(() => {
      handleOpenNpcDialogue('skill_master');
    });
    return () => {
      engineRef.current?.setOnSkillMasterInteract(undefined);
    };
  }, [handleOpenNpcDialogue, engineReady]);

  useEffect(() => {
    engineRef.current?.setOnVillageChiefInteract(() => {
      handleOpenNpcDialogue('village_chief');
    });
    return () => {
      engineRef.current?.setOnVillageChiefInteract(undefined);
    };
  }, [handleOpenNpcDialogue, engineReady]);

  useEffect(() => {
    engineRef.current?.setOnGuardInteract(() => {
      handleOpenNpcDialogue('guard');
    });
    return () => {
      engineRef.current?.setOnGuardInteract(undefined);
    };
  }, [handleOpenNpcDialogue, engineReady]);

  useEffect(() => {
    engineRef.current?.setOnStoryCutsceneTrigger((cutsceneId) => {
      setActiveNpcDialogue(null);
      setStoryCodexOpen(false);
      setActiveCutsceneId(cutsceneId);
      engineRef.current?.setPaused(true);
    });
    return () => {
      engineRef.current?.setOnStoryCutsceneTrigger(undefined);
    };
  }, [engineReady]);

  const handleWarpToVillage = useCallback((): boolean => {
    const engine = engineRef.current;
    if (!engine || mapWarpBusyRef.current) return false;

    if (engine.getCurrentMapId() === VILLAGE_MAP_ID) {
      engine.resetCharacterPosition();
      void flushPlayerProgress(true);
      return true;
    }

    mapWarpBusyRef.current = true;
    const villageMeta = getFallbackWorldMap(VILLAGE_MAP_ID);
    setPortalTransition({
      active: true,
      targetMapId: VILLAGE_MAP_ID,
      targetMapName: villageMeta.name,
      targetBiome: villageMeta.biome,
      progressPct: 14,
      statusLabel: `กำลังใช้ใบวาร์ปกลับสู่ "${villageMeta.name}"...`,
    });

    void (async () => {
      try {
        const res = await loadWorldMapForPortal(VILLAGE_MAP_ID, (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            progressPct: pct,
            statusLabel,
          }));
        });
        setMapData(res.mapData);
        setMapSource(res.source);

        await engine.transitionToMap(
          res.mapData,
          res.mapData.playerSpawn,
          yieldToBrowserFrame,
          (pct, statusLabel) => {
            setPortalTransition((prev) => ({
              ...prev,
              targetMapId: res.mapData.mapId,
              targetMapName: res.mapData.name,
              targetBiome: res.mapData.biome,
              progressPct: pct,
              statusLabel,
            }));
          },
        );
        void flushPlayerProgress(true);
      } catch (err) {
        console.error('Warp scroll failed:', err);
        engine.setPortalTransitionBusy(false);
      } finally {
        setTimeout(() => {
          setPortalTransition(IDLE_PORTAL_TRANSITION);
          mapWarpBusyRef.current = false;
        }, 280);
      }
    })();

    return true;
  }, [flushPlayerProgress]);

  useEffect(() => {
    engineRef.current?.setOnWarpToVillage(handleWarpToVillage);
    engineRef.current?.setOnOpenWarpScroll(() => setWorldMapOpenCounter((c) => c + 1));
    return () => {
      engineRef.current?.setOnWarpToVillage(undefined);
      engineRef.current?.setOnOpenWarpScroll(undefined);
    };
  }, [handleWarpToVillage, engineReady]);

  const handleGetMinimapObstacles = useCallback(
    () => engineRef.current?.getMinimapObstacles() ?? [],
    [],
  );

  const handleWarpScrollDestination = useCallback(
    (dest: WarpDestinationOption) => {
      const engine = engineRef.current;
      if (!engine || mapWarpBusyRef.current) return;
      if ((hud.inventory.magicScrolls ?? 0) <= 0) {
        return;
      }

      if (dest.requiresDungeonTicket) {
        const synthPortal: PortalDef = {
          id: dest.id,
          label: dest.label,
          targetMapId: dest.mapId,
          x: dest.spawnX,
          z: dest.spawnZ,
          colorHex: '#a855f7',
          spawnX: dest.spawnX,
          spawnZ: dest.spawnZ,
          spawnYaw: dest.spawnYaw,
        };
        const gate = engine.tryConsumeDungeonTicketForPortal(synthPortal);
        if (!gate.ok) {
          return;
        }
      }

      const consumed = engine.consumeWarpScrollForDestination();
      if (!consumed) return;

      mapWarpBusyRef.current = true;
      const targetMeta = getFallbackWorldMap(dest.mapId);
      setPortalTransition({
        active: true,
        targetMapId: dest.mapId,
        targetMapName: dest.label || targetMeta.name,
        targetBiome: targetMeta.biome,
        progressPct: 14,
        statusLabel: `กำลังใช้คำภีวาปสู่ "${dest.label || targetMeta.name}"...`,
      });

      void (async () => {
        try {
          const res = await loadWorldMapForPortal(dest.mapId, (pct, statusLabel) => {
            setPortalTransition((prev) => ({
              ...prev,
              progressPct: pct,
              statusLabel,
            }));
          });
          setMapData(res.mapData);
          setMapSource(res.source);

          await engine.transitionToMap(
            res.mapData,
            { x: dest.spawnX, z: dest.spawnZ, yaw: dest.spawnYaw },
            yieldToBrowserFrame,
            (pct, statusLabel) => {
              setPortalTransition((prev) => ({
                ...prev,
                targetMapId: res.mapData.mapId,
                targetMapName: res.mapData.name,
                targetBiome: res.mapData.biome,
                progressPct: pct,
                statusLabel,
              }));
            },
          );
          void flushPlayerProgress(true);
        } catch (err) {
          console.error('Warp scroll destination failed:', err);
          engine.setPortalTransitionBusy(false);
        } finally {
          setTimeout(() => {
            setPortalTransition(IDLE_PORTAL_TRANSITION);
            mapWarpBusyRef.current = false;
          }, 280);
        }
      })();
    },
    [flushPlayerProgress, hud.inventory.magicScrolls],
  );

  // Fullscreen status sync
  useEffect(() => {
    const syncFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, []);

  const requestLandscapeFullscreenAuto = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframe/browser policies
    }
    try {
      const orientation = window.screen?.orientation as unknown as {
        lock?: (mode: string) => Promise<void>;
      } | undefined;
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock requires fullscreen + mobile browser support
    }
  }, []);

  const enterLandscapeFullscreen = useCallback(async () => {
    await requestLandscapeFullscreenAuto();
    setEntryPromptOpen(false);
  }, [requestLandscapeFullscreenAuto]);

  // Enforce fullscreen landscape mode once inside Launcher / CharSelect / Gameplay (never block browsing Website)
  useEffect(() => {
    const checkOrientation = () => {
      const inGameFlow = screen !== 'website';
      const isPortrait = window.innerHeight > window.innerWidth + 24;
      setPortraitBlocked(inGameFlow && isPortrait);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation, { passive: true });
    window.addEventListener('orientationchange', checkOrientation, { passive: true });
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, [screen]);

  // Trigger fullscreen + landscape lock automatically when inside game flow & authenticated
  useEffect(() => {
    if (!user || screen === 'website') return;
    void requestLandscapeFullscreenAuto();
  }, [user, screen, requestLandscapeFullscreenAuto]);

  // Auto-transition to Landscape + Character Select after patch 100% & login succeed while in Launcher
  useEffect(() => {
    if (
      screen !== 'launcher' ||
      serverStatus !== 'ONLINE' ||
      !engineReady ||
      !user ||
      cloudLoadSettledUid !== user.uid ||
      mapPreparing ||
      autoEnteredCharSelectRef.current
    ) {
      return;
    }
    autoEnteredCharSelectRef.current = true;
    void soundManager.unlock();
    void requestLandscapeFullscreenAuto();
    setScreen('charSelect');
  }, [
    screen,
    serverStatus,
    engineReady,
    user,
    cloudLoadSettledUid,
    mapPreparing,
    requestLandscapeFullscreenAuto,
  ]);

  // Fallback first-pointer auto landscape fullscreen during launcher / gameplay / charSelect
  useEffect(() => {
    if (screen === 'website' || isFullscreen || autoFsAttemptedRef.current) return;
    const onFirstPointer = () => {
      autoFsAttemptedRef.current = true;
      void requestLandscapeFullscreenAuto();
    };
    window.addEventListener('pointerdown', onFirstPointer, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', onFirstPointer);
  }, [screen, isFullscreen, requestLandscapeFullscreenAuto]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await requestLandscapeFullscreenAuto();
      }
    } catch {
      // Ignore fullscreen denial in embedded iframes
    }
  }, [requestLandscapeFullscreenAuto]);

  // Triggered when clicking "เริ่มเกม" on the Website: lock if server is OFFLINE, otherwise enter fullscreen landscape + Patch Launcher
  const handleLaunchFromWebsite = useCallback(() => {
    if (serverStatusRef.current === 'OFFLINE') {
      enforceMaintenanceDisconnect(true);
      return;
    }
    void fetchServerStatus().then((res) => {
      applyLiveServerStatus(res.serverStatus);
    });
    void soundManager.unlock();
    void requestLandscapeFullscreenAuto();
    autoEnteredCharSelectRef.current = false;
    setPatchBootRequested(true);
    setScreen('launcher');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [applyLiveServerStatus, enforceMaintenanceDisconnect, requestLandscapeFullscreenAuto]);

  const handleBackToWebsite = useCallback(() => {
    flushImmediateKeepaliveSave('backToWebsite');
    setScreen('website');
    if (document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {});
    }
  }, [flushImmediateKeepaliveSave]);

  const handleStartGame = useCallback(() => {
    if (serverStatusRef.current === 'OFFLINE') {
      enforceMaintenanceDisconnect(true);
      return;
    }
    if (serverStatusRef.current !== 'ONLINE') {
      void fetchServerStatus().then((res) => {
        applyLiveServerStatus(res.serverStatus);
      });
      return;
    }
    if (!engineReady || !engineRef.current || !user) return;
    if (cloudLoadSettledUidRef.current !== user.uid) return;
    void soundManager.unlock();
    void requestLandscapeFullscreenAuto();
    setScreen('charSelect');
  }, [
    applyLiveServerStatus,
    enforceMaintenanceDisconnect,
    engineReady,
    user,
    requestLandscapeFullscreenAuto,
  ]);

  const handleSelectCharacterSlot = useCallback(
    (slotId: CharacterSlotId) => {
      // Mandatory Hook #1: flush previous slot immediately (non-blocking keepalive) before switching slot
      const activeUser = auth.currentUser ?? user;
      const prevSlotId = selectedSlotIdRef.current;
      if (activeUser && prevSlotId && prevSlotId !== slotId) {
        const prevSave = characterSlotsRef.current[prevSlotId] ?? playerSaveRef.current;
        if (prevSave && prevSave.userId === activeUser.uid && isDirtyRef.current) {
          flushCharacterSlotKeepalive(activeUser, prevSlotId, prevSave, {
            updatedAtMs: Date.now(),
          });
        }
      }
      cancelPendingFlush();
      setSelectedSlotId(slotId);
      selectedSlotIdRef.current = slotId;
      const chosen = characterSlotsRef.current[slotId] ?? null;
      setPlayerSave(chosen);
      playerSaveRef.current = chosen;
      if (activeUser && chosen) {
        void setActiveCharacterSlot(activeUser, slotId).catch(() => undefined);
      }
    },
    [cancelPendingFlush, user],
  );

  const handleCreateCharacterInSlot = useCallback(
    async (slotId: CharacterSlotId, name: string, characterClass: CharacterClass) => {
      if (serverStatusRef.current === 'OFFLINE') {
        enforceMaintenanceDisconnect(true);
        throw new Error(MAINTENANCE_NOTICE_MESSAGE);
      }
      const activeUser = auth.currentUser ?? user;
      if (!activeUser) {
        throw new Error('กรุณาเข้าสู่ระบบก่อนสร้างตัวละคร');
      }
      const normalizedClass = normalizeCharacterClassId(characterClass);
      if (!normalizedClass) {
        throw new Error('กรุณาเลือกอาชีพตัวละครให้ถูกต้อง');
      }
      const playableClass = toPlayableCharacterClass(normalizedClass);
      cancelPendingFlush();
      appliedSessionKeyRef.current = null;
      const created = await createCharacterSlot(activeUser, slotId, name, playableClass);
      const strictCreated: PlayerSaveData = {
        ...created,
        userId: activeUser.uid,
        slotId,
        characterClass: playableClass,
        classId: normalizedClass,
        class_id: normalizedClass,
      };
      cloudSaveHydratedUidRef.current = activeUser.uid;
      cloudLoadSettledUidRef.current = activeUser.uid;
      setCloudLoadSettledUid(activeUser.uid);
      const optimisticSlots = { ...characterSlotsRef.current, [slotId]: strictCreated };
      characterSlotsRef.current = optimisticSlots;
      setCharacterSlots(optimisticSlots);
      setSelectedSlotId(slotId);
      selectedSlotIdRef.current = slotId;
      setPlayerSave(strictCreated);
      playerSaveRef.current = strictCreated;

      // Single Source of Truth: immediately re-sync all slots from SQLite after POST /api/characters succeeds
      try {
        const idToken = await activeUser.getIdToken();
        await syncCharacterSlots(
          GAME_SERVER_URL,
          idToken,
          (_arr, meta) => {
            if (auth.currentUser?.uid !== activeUser.uid) return;
            const res = buildCharacterSlotsFromXverResponse(activeUser, meta);
            const syncedSlots: CharacterSlotsMap = res.slots[slotId]
              ? res.slots
              : { ...res.slots, [slotId]: strictCreated };
            characterSlotsRef.current = syncedSlots;
            setCharacterSlots(syncedSlots);
            const activeSave = syncedSlots[slotId] ?? strictCreated;
            setSelectedSlotId(slotId);
            selectedSlotIdRef.current = slotId;
            setPlayerSave(activeSave);
            playerSaveRef.current = activeSave;
          },
          { uid: activeUser.uid, force: true },
        );
      } catch (syncErr) {
        console.warn('[XVer] Post-create syncCharacterSlots notice (keeping created slot):', syncErr);
      }

      setSaveStatus('saved');
      setLastSavedAt(Date.now());
      setSaveErrorMessage(null);
      void fetchDashboardStats(GAME_SERVER_URL, 'all', 20);
    },
    [cancelPendingFlush, enforceMaintenanceDisconnect, user],
  );

  const handleDeleteCharacterInSlot = useCallback(
    async (slotId: CharacterSlotId) => {
      const activeUser = auth.currentUser ?? user;
      if (!activeUser) {
        throw new Error('กรุณาเข้าสู่ระบบก่อนลบตัวละคร');
      }
      const numericSlot = toVpsNumericSlot(slotId);
      const canonicalSlotId = resolveCanonicalServerSlotId(numericSlot, slotId);
      cancelPendingFlush();
      if (activeFlushPromiseRef.current) {
        await activeFlushPromiseRef.current.catch(() => false);
      }
      await awaitPendingSlotSaves(activeUser.uid, canonicalSlotId);
      appliedSessionKeyRef.current = null;
      const targetSave = characterSlotsRef.current[canonicalSlotId] ?? null;

      try {
        await deleteCharacterSlot(activeUser, canonicalSlotId);

        if (targetSave) {
          deleteLocalStoryQuestState(
            buildStoryQuestStorageKey({
              userId: activeUser.uid,
              slotId: canonicalSlotId,
              displayName: targetSave.displayName,
              characterClass: targetSave.characterClass,
            }),
          );
        }

        // Remove deleted slot from React state immediately upon 200 OK
        setCharacterSlots((prev) => {
          const next = { ...prev };
          delete next[canonicalSlotId];
          characterSlotsRef.current = next;
          const fallbackSlot = CHARACTER_SLOT_IDS.find((id) => Boolean(next[id])) ?? null;
          setSelectedSlotId(fallbackSlot);
          selectedSlotIdRef.current = fallbackSlot;
          const fallbackSave = fallbackSlot ? next[fallbackSlot] ?? null : null;
          setPlayerSave(fallbackSave);
          playerSaveRef.current = fallbackSave;
          saveRevisionRef.current = fallbackSave?.saveRevision ?? 0;
          return next;
        });

        if (targetSave?.guildId) {
          if (targetSave.guildRole === 'leader') {
            void deleteGuildInFirebase(targetSave.guildId, targetSave.guildName).catch(() => undefined);
          } else {
            void leaveGuildInFirebase(
              targetSave.guildId,
              activeUser.uid,
              canonicalSlotId,
              targetSave.displayName,
            ).catch(() => undefined);
          }
        }

        // Refresh GET /api/characters as single source of truth after DELETE 200
        try {
          const syncRes = await loadCharacterSlotsWithMeta(activeUser, { force: true });
          if (auth.currentUser?.uid === activeUser.uid && syncRes.fromServer) {
            const cleanedSlots: CharacterSlotsMap = { ...syncRes.slots };
            delete cleanedSlots[canonicalSlotId];
            characterSlotsRef.current = cleanedSlots;
            setCharacterSlots(cleanedSlots);
            const curSel = selectedSlotIdRef.current;
            const nextSel =
              (curSel && curSel !== canonicalSlotId && cleanedSlots[curSel] ? curSel : null) ??
              (syncRes.activeSlotId && syncRes.activeSlotId !== canonicalSlotId && cleanedSlots[syncRes.activeSlotId]
                ? syncRes.activeSlotId
                : null) ??
              CHARACTER_SLOT_IDS.find((id) => Boolean(cleanedSlots[id])) ??
              null;
            selectedSlotIdRef.current = nextSel;
            setSelectedSlotId(nextSel);
            const nextSave = nextSel ? cleanedSlots[nextSel] ?? null : null;
            playerSaveRef.current = nextSave;
            setPlayerSave(nextSave);
            if (nextSel) {
              saveRevisionRef.current = Math.max(
                nextSave?.saveRevision ?? 0,
                getTrackedSaveRevision(activeUser.uid, nextSel),
              );
              void setActiveCharacterSlot(activeUser, nextSel).catch(() => undefined);
            } else {
              saveRevisionRef.current = 0;
            }
          }
        } catch (refreshErr) {
          console.warn('[XVer] Post-delete GET /api/characters refresh warning:', refreshErr);
        }

        setSaveStatus('saved');
        setLastSavedAt(Date.now());
        setSaveErrorMessage(null);
        setCloudFallbackNotice(null);
        void fetchDashboardStats(GAME_SERVER_URL, 'all', 20);
      } catch (err) {
        const cleanMsg = formatXverCharacterError(err, 'ไม่สามารถลบตัวละครได้');
        const isAuth401 = err instanceof XverCharacterApiError && err.status === 401;
        setSaveStatus(isAuth401 ? 'idle' : 'error');
        setSaveErrorMessage(cleanMsg);
        throw new Error(cleanMsg);
      }
    },
    [cancelPendingFlush, user],
  );

  const handleEnterWorldFromSlot = useCallback(
    async (slotId: CharacterSlotId) => {
      if (serverStatusRef.current === 'OFFLINE') {
        enforceMaintenanceDisconnect(true);
        return;
      }
      const engine = engineRef.current;
      const activeUser = auth.currentUser ?? user;
      const cachedSlotSave = characterSlotsRef.current[slotId];
      if (!engineReady || !engine || !activeUser || !cachedSlotSave || mapWarpBusyRef.current) return;
      if (cloudSaveHydratedUidRef.current !== activeUser.uid) return;

      // Immediately cancel scheduled timers and unlock session BEFORE awaiting writes
      cancelPendingFlush();
      appliedSessionKeyRef.current = null;
      setCharSelectBusy(true);
      void soundManager.unlock();

      try {
        // Mandatory Single-Writer drain: await any in-flight PATCH/flush BEFORE calling GET /api/characters/:slotId
        if (activeFlushPromiseRef.current) {
          await activeFlushPromiseRef.current.catch(() => false);
        }
        const prevSlotId = selectedSlotIdRef.current;
        if (prevSlotId && prevSlotId !== slotId) {
          const prevSave = characterSlotsRef.current[prevSlotId] ?? playerSaveRef.current;
          if (prevSave && prevSave.userId === activeUser.uid && isDirtyRef.current) {
            markSlotPendingRevisionAck(activeUser.uid, prevSlotId);
            await saveCharacterSlotSmart(activeUser, prevSlotId, prevSave, {
              updatedAtMs: Date.now(),
              forceUpload: true,
            }).catch(() => undefined);
          }
        }
        await awaitPendingSlotSaves(activeUser.uid);

        // Fetch authoritative character document directly from XVer SQLite for this exact slotId
        let loadError: unknown = null;
        const [liveCheck, serverSlotSave] = await Promise.all([
          fetchServerStatus(),
          loadSingleCharacterSlot(activeUser, slotId).catch((err) => {
            loadError = err;
            return null;
          }),
        ]);
        applyLiveServerStatus(liveCheck.serverStatus);
        if (liveCheck.serverStatus === 'OFFLINE') {
          enforceMaintenanceDisconnect(true);
          return;
        }
        if (auth.currentUser?.uid !== activeUser.uid) return;

        if (loadError) {
          const isAuth401 = loadError instanceof XverCharacterApiError && loadError.status === 401;
          setSaveStatus(isAuth401 ? 'idle' : 'error');
          setSaveErrorMessage(
            formatXverCharacterError(loadError, 'ไม่สามารถโหลดข้อมูลตัวละครจากเซิร์ฟเวอร์ได้'),
          );
          if (loadError instanceof XverCharacterApiError && loadError.status === 404) {
            await loadCharacterSlotsWithMeta(activeUser, { force: true })
              .then((syncRes) => {
                if (auth.currentUser?.uid === activeUser.uid && syncRes.fromServer) {
                  characterSlotsRef.current = syncRes.slots;
                  setCharacterSlots(syncRes.slots);
                }
              })
              .catch(() => undefined);
          }
          return;
        }

        if (!serverSlotSave) {
          setSaveStatus('error');
          setSaveErrorMessage('ไม่พบข้อมูลตัวละครในสล็อตที่เลือกบนเซิร์ฟเวอร์ (อาจถูกลบแล้ว)');
          await loadCharacterSlotsWithMeta(activeUser, { force: true })
            .then((syncRes) => {
              if (auth.currentUser?.uid === activeUser.uid && syncRes.fromServer) {
                characterSlotsRef.current = syncRes.slots;
                setCharacterSlots(syncRes.slots);
              }
            })
            .catch(() => undefined);
          return;
        }

        setSaveStatus('saved');
        setSaveErrorMessage(null);
        setCloudFallbackNotice(null);

        const resolvedSlotClass = resolveFirstCharacterClassId(
          serverSlotSave.classId,
          serverSlotSave.class_id,
          serverSlotSave.characterClass,
        );
        const slotSave: PlayerSaveData = {
          ...serverSlotSave,
          userId: activeUser.uid,
          slotId,
          ...(resolvedSlotClass
            ? {
                classId: resolvedSlotClass,
                class_id: resolvedSlotClass,
                characterClass: toPlayableCharacterClass(resolvedSlotClass),
              }
            : {}),
        };

        // Sync UI & activeSlotId to exact VPS response for this slot
        const updatedSlotsMap = { ...characterSlotsRef.current, [slotId]: slotSave };
        characterSlotsRef.current = updatedSlotsMap;
        setCharacterSlots(updatedSlotsMap);
        selectedSlotIdRef.current = slotId;
        setSelectedSlotId(slotId);
        playerSaveRef.current = slotSave;
        setPlayerSave(slotSave);
        saveRevisionRef.current = Math.max(
          0,
          Math.floor(slotSave.saveRevision ?? 0),
          getTrackedSaveRevision(activeUser.uid, slotId),
        );
        lastTradeIdRef.current = slotSave.lastTradeId;
        void setActiveCharacterSlot(activeUser, slotId).catch(() => undefined);

        const diedBeforeClose = slotSave.playerHp <= 0;
        const exitedFromDungeon = !diedBeforeClose && slotSave.lastMapId === DEMON_DUNGEON_MAP_ID;
        const targetMapId = diedBeforeClose
          ? VILLAGE_MAP_ID
          : exitedFromDungeon
            ? DEMON_CAVE_MAP_ID
            : (slotSave.lastMapId || VILLAGE_MAP_ID);
        const isGm = isSuperGmEmail(activeUser.email);

        const localHotbarsNewer = isLocalHotbarsNewerThanCloud(slotSave.preferences, activeUser.uid, slotId);
        const prefs = sanitizePlayerPreferences(slotSave.preferences, activeUser.uid, slotId);
        prefsRef.current = prefs;
        const restoredSettings: GameSettings = {
          quality: prefs.quality,
          targetFps: prefs.targetFps,
          hdrEnabled: prefs.hdrEnabled,
          freezeScenery: prefs.freezeScenery,
          showProfiler: prefs.showProfiler,
          masterVolume: prefs.masterVolume,
          bgmVolume: prefs.bgmVolume,
          sfxVolume: prefs.sfxVolume,
          sfxMuted: false,
          vocalMuted: false,
        };
        setSettings(restoredSettings);
        engine.applySettings(restoredSettings);
        setCameraPreset(prefs.cameraPreset);
        engine.setCameraPreset(prefs.cameraPreset);
        setAtmosphere(prefs.atmosphere);
        engine.setAtmosphere(prefs.atmosphere);
        setMuted(prefs.muted);
        soundManager.applyMixSettings({
          masterVolume: prefs.masterVolume,
          bgmVolume: prefs.bgmVolume,
          sfxVolume: prefs.sfxVolume,
          muted: prefs.muted,
          sfxMuted: false,
          vocalMuted: false,
        });
        engine.sound.muted = prefs.muted;

        if (targetMapId !== engine.getCurrentMapId()) {
          mapWarpBusyRef.current = true;
          const loaded = await loadWorldMapForPortal(targetMapId);
          setMapData(loaded.mapData);
          setMapSource(loaded.source);
          const spawnTarget = diedBeforeClose
            ? loaded.mapData.playerSpawn
            : exitedFromDungeon
              ? {
                  x: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnX,
                  z: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnZ,
                  yaw: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnYaw,
                }
              : { x: slotSave.lastPosX, z: slotSave.lastPosZ, yaw: slotSave.lastYaw };
          await engine.transitionToMap(loaded.mapData, spawnTarget, yieldToBrowserFrame);
        }

        // Apply exact slot save to engine (binds activeUserId & activeSlotId inside engine)
        engine.applyPlayerSave(slotSave, !(diedBeforeClose || exitedFromDungeon), isGm);
        engine.setSkillHotbars(prefs.skillHotbars ?? getDefaultSkillHotbars(), prefs.hotbarsUpdatedAt);
        if (prefs.autoHunt) {
          engine.loadAutoHuntPreferences(prefs.autoHunt.radius, prefs.autoHunt.skills, {
            skillOrderMode: prefs.autoHunt.skillOrderMode,
            buffs: prefs.autoHunt.buffs,
            autoPotions: prefs.autoHunt.autoPotions ?? [],
            autoPickup: prefs.autoHunt.autoPickup,
            autoHpPotion: prefs.autoHunt.autoHpPotion,
            autoHpThreshold: prefs.autoHunt.autoHpThreshold,
            autoDivineElixir: prefs.autoHunt.autoDivineElixir,
            autoDivineThreshold: prefs.autoHunt.autoDivineThreshold,
            autoTransform: prefs.autoHunt.autoTransform,
          });
        }
        engine.setPlayerIdentity(slotSave.displayName, slotSave.characterNameLocked, isGm);
        if (diedBeforeClose) {
          engine.completeVillageRespawn();
        }

        // Hydrate shared Guild from Firestore (never resurrect old localStorage guild for non-GM)
        const allowLegacyGuildRescue = isGmAccountEmail(activeUser.email);
        const legacyLocalGuild =
          allowLegacyGuildRescue && slotSave.guildId === undefined
            ? engine.getCurrentGuildState()
            : null;
        const targetGuildId = slotSave.guildId || legacyLocalGuild?.id || '';
        if (targetGuildId) {
          const cloudGuild = await loadGuildFromFirebase(targetGuildId).catch(() => null);
          if (auth.currentUser?.uid !== activeUser.uid) return;
          if (cloudGuild) {
            const staleNotice = `คุณไม่ได้เป็นสมาชิกของกิลด์ "${cloudGuild.name}" แล้ว`;
            engine.hydrateGuildFromCloud(cloudGuild, staleNotice);
          } else if (
            allowLegacyGuildRescue &&
            slotSave.guildId === undefined &&
            legacyLocalGuild &&
            (legacyLocalGuild.role === 'leader' ||
              legacyLocalGuild.leaderUid === activeUser.uid ||
              legacyLocalGuild.leaderName === slotSave.displayName)
          ) {
            const migratedGuild: GuildState = {
              ...legacyLocalGuild,
              leaderUid: activeUser.uid,
              role: 'leader',
              members: (legacyLocalGuild.members.length > 0
                ? legacyLocalGuild.members
                : [
                    {
                      id: 'local',
                      uid: activeUser.uid,
                      slotId,
                      name: slotSave.displayName,
                      level: slotSave.level,
                      characterClass: slotSave.characterClass,
                      role: 'leader' as const,
                      online: true,
                      contributedPoints: 0,
                    },
                  ]
              ).map((m) =>
                m.role === 'leader' || m.name === slotSave.displayName
                  ? { ...m, uid: m.uid ?? activeUser.uid, slotId: m.slotId ?? slotId }
                  : m,
              ),
            };
            await reserveGuildNameInFirebase(migratedGuild.name, migratedGuild.id).catch(
              () => undefined,
            );
            await saveGuildToFirebase(migratedGuild).catch(() => undefined);
            engine.hydrateGuildFromCloud(migratedGuild);
          } else if (slotSave.guildId) {
            engine.hydrateGuildFromCloud(
              null,
              slotSave.guildName ? `กิลด์ "${slotSave.guildName}" ถูกยุบไปแล้ว` : undefined,
            );
          }
        }

        const snap = engine.getPlayerSaveSnapshot(activeUser.uid, slotSave.displayName, prefs);
        const cloudDigest = computePlayerSaveDigest(slotSave);
        appliedCloudDigestRef.current = cloudDigest;
        const guildChangedOnHydrate =
          (snap.guildId ?? '') !== (slotSave.guildId ?? '') ||
          (snap.guildName ?? '') !== (slotSave.guildName ?? '') ||
          (snap.guildRole ?? 'none') !== (slotSave.guildRole ?? 'none');
        const rewardOrExpiryMutated =
          (snap.claimedLevelRewards?.includes(1) ?? false) !==
            (slotSave.claimedLevelRewards?.includes(1) ?? false) ||
          (snap.gearItems?.length ?? 0) !== (slotSave.gearItems?.length ?? 0) ||
          guildChangedOnHydrate;
        isDirtyRef.current = false;
        lastLocalDigestRef.current = computePlayerSaveDigest(snap);
        lastSavedDigestRef.current =
          rewardOrExpiryMutated || localHotbarsNewer ? cloudDigest : computePlayerSaveDigest(snap);
        lastSavedCountersRef.current = {
          level: snap.level,
          bossesSlain: snap.bossesSlain,
          monstersSlain: snap.monstersSlain,
          mapId: snap.lastMapId,
          posX: snap.lastPosX,
          posY: snap.lastPosY ?? 0,
          posZ: snap.lastPosZ,
          activeBuffIdsKey: getSavedBuffIdsKey(snap.activeBuffs),
          activeBuffsTotalSec: getSavedBuffsTotalSec(snap.activeBuffs),
          skillHotbarsKey: getSkillHotbarsKey(snap.preferences?.skillHotbars),
          gearItemsCount: snap.gearItems?.length ?? 0,
          bossCores: snap.bossCores ?? 0,
          crystalSeals: snap.crystalSeals ?? 0,
          cash: snap.cash ?? 0,
          transformQuestStatus: snap.transformQuestStatus ?? 'not_started',
          storyCompletedCount: engine.getStoryQuestState().completedQuestIds.length,
        };
        // Only unlock autosaves AFTER the exact slot is fully applied inside the engine
        appliedSessionKeyRef.current = `${activeUser.uid}:${slotId}`;
        if (guildChangedOnHydrate || localHotbarsNewer) {
          void flushPlayerProgress(true);
        }

        if (!slotSave.displayName || !slotSave.characterClass) {
          throw new Error('ข้อมูลตัวละครจากเซิร์ฟเวอร์ไม่ครบ (ขาดชื่อหรืออาชีพ)');
        }
        engine.connectOnline(slotSave.displayName);
        engine.startGameplay();
        setScreen('playing');
        setEntryPromptOpen(false);
        autoFsAttemptedRef.current = false;
        void requestLandscapeFullscreenAuto();
      } catch (err) {
        console.error('Failed to enter world with slot:', err);
        appliedSessionKeyRef.current = null;
      } finally {
        mapWarpBusyRef.current = false;
        setCharSelectBusy(false);
      }
    },
    [cancelPendingFlush, engineReady, user, requestLandscapeFullscreenAuto],
  );

  const executeSwitchCharacter = useCallback(async (skipFlush = false) => {
    setBlacksmithOpen(false);
    // Mandatory Hook #1: await full SQLite save before switching characters (with keepalive backup)
    if (!skipFlush && screenRef.current === 'playing') {
      if (activeFlushPromiseRef.current) {
        await activeFlushPromiseRef.current.catch(() => false);
      }
      const ok = await flushPlayerProgress(true).catch(() => false);
      if (!ok) {
        flushImmediateKeepaliveSave('executeSwitchCharacter');
      }
    }
    cancelPendingFlush();
    appliedSessionKeyRef.current = null;
    appliedCloudDigestRef.current = '';
    saveRevisionRef.current = 0;
    lastTradeIdRef.current = undefined;
    engineRef.current?.disconnectAndResetSession();
    engineRef.current?.setPaused(true);
    setActiveNpcDialogue(null);
    setActiveCutsceneId(null);
    setStoryCodexOpen(false);
    setHud((prev) => ({
      ...prev,
      storyQuestState: createDefaultStoryQuestState(),
      transformQuestStatus: 'not_started',
      transformQuestKills: 0,
    }));
    setScreen('charSelect');

    // Refresh all 4 slots cleanly from SQLite (`GET /api/characters`) AFTER any pending PATCH settles
    const activeUser = auth.currentUser ?? user;
    if (activeUser) {
      try {
        if (activeFlushPromiseRef.current) {
          await activeFlushPromiseRef.current.catch(() => false);
        }
        await awaitPendingSlotSaves(activeUser.uid);
        let idToken = await activeUser.getIdToken();
        const applySynced = (meta: Parameters<typeof buildCharacterSlotsFromXverResponse>[1]) => {
          if (auth.currentUser?.uid !== activeUser.uid || screenRef.current === 'playing') return;
          const res = buildCharacterSlotsFromXverResponse(activeUser, meta);
          characterSlotsRef.current = res.slots;
          setCharacterSlots(res.slots);
          const curSel = selectedSlotIdRef.current;
          const nextSel =
            (curSel && res.slots[curSel] ? curSel : null) ??
            (res.activeSlotId && res.slots[res.activeSlotId] ? res.activeSlotId : null) ??
            CHARACTER_SLOT_IDS.find((id) => Boolean(res.slots[id])) ??
            null;
          selectedSlotIdRef.current = nextSel;
          setSelectedSlotId(nextSel);
          const nextSave = nextSel ? res.slots[nextSel] ?? null : null;
          playerSaveRef.current = nextSave;
          setPlayerSave(nextSave);
          setSaveStatus('saved');
          setLastSavedAt(Date.now());
          setSaveErrorMessage(null);
          setCloudFallbackNotice(null);
        };
        try {
          await syncCharacterSlots(GAME_SERVER_URL, idToken, (_arr, meta) => applySynced(meta), {
            uid: activeUser.uid,
            force: true,
          });
        } catch (firstErr) {
          if (firstErr instanceof XverCharacterApiError && firstErr.status === 401) {
            idToken = await activeUser.getIdToken(true);
            await syncCharacterSlots(GAME_SERVER_URL, idToken, (_arr, meta) => applySynced(meta), {
              uid: activeUser.uid,
              force: true,
            });
          } else {
            throw firstErr;
          }
        }
      } catch (err) {
        console.warn('Refresh slots on switch character warning (keeping existing slots):', err);
        setSaveStatus(err instanceof XverCharacterApiError && err.status === 401 ? 'idle' : 'error');
        setSaveErrorMessage(formatXverCharacterError(err, 'เชื่อมต่อ Save API ไม่สำเร็จ'));
      }
    }
  }, [cancelPendingFlush, flushImmediateKeepaliveSave, flushPlayerProgress, user]);

  const handleSwitchCharacter = useCallback(() => {
    if (screenRef.current === 'playing') {
      startExitCountdown('switchCharacter', () => executeSwitchCharacter(true));
      return;
    }
    void executeSwitchCharacter(false);
  }, [executeSwitchCharacter, startExitCountdown]);

  // HUD Callbacks
  const handleJoystickMove = useCallback((x: number, y: number) => {
    engineRef.current?.setJoystickInput(x, y);
  }, []);
  const handlePunch = useCallback(() => engineRef.current?.triggerAttack(), []);
  const handleJump = useCallback(() => engineRef.current?.triggerJump(), []);
  const handleSlide = useCallback(() => engineRef.current?.triggerSlide(), []);
  const handleToggleTransform = useCallback(() => {
    engineRef.current?.triggerTransform();
  }, []);
  const handleSkillTrigger = useCallback((slot: SkillSlot) => engineRef.current?.triggerSkill(slot), []);
  const handleSkillTriggerById = useCallback((skillId: string) => {
    engineRef.current?.triggerSkillById(skillId);
  }, []);
  const handleSkillBarSlotTrigger = useCallback((slotIndex: number) => {
    engineRef.current?.triggerSkillBarSlot(slotIndex);
  }, []);
  const syncUpdatedSkillHotbars = useCallback(
    (engine: FantasyGameEngine) => {
      const nextBars = engine.getSkillHotbars();
      const nextUpdatedAt = engine.getHotbarsUpdatedAt() || Date.now();
      const nextPrefs: PlayerPreferences = {
        ...prefsRef.current,
        skillHotbars: nextBars,
        hotbarsVersion: HOTBAR_LAYOUT_VERSION,
        hotbarsUpdatedAt: nextUpdatedAt,
      };
      prefsRef.current = nextPrefs;
      const activeSlotId = engine.getActiveSlotId() ?? selectedSlotIdRef.current ?? '';
      if (user?.uid && activeSlotId) {
        savePlayerPreferences(user.uid, nextPrefs, activeSlotId);
        const curSave = characterSlotsRef.current[activeSlotId] ?? playerSaveRef.current;
        if (curSave && curSave.slotId === activeSlotId) {
          const patchedSave: PlayerSaveData = { ...curSave, preferences: nextPrefs };
          playerSaveRef.current = patchedSave;
          characterSlotsRef.current = { ...characterSlotsRef.current, [activeSlotId]: patchedSave };
        }
      }
      void flushPlayerProgress(false);
    },
    [flushPlayerProgress, user?.uid],
  );
  const handleAssignHotbarSlot = useCallback(
    (
      characterClass: CharacterClass,
      form: 'normal' | 'seraph',
      slotIndex: number,
      skillId: string,
    ) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.assignHotbarSlot(characterClass, form, slotIndex, skillId);
      syncUpdatedSkillHotbars(engine);
    },
    [syncUpdatedSkillHotbars],
  );
  const handleSwapHotbarSlots = useCallback(
    (
      characterClass: CharacterClass,
      form: 'normal' | 'seraph',
      fromIndex: number,
      toIndex: number,
    ) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.swapHotbarSlots(characterClass, form, fromIndex, toIndex);
      syncUpdatedSkillHotbars(engine);
    },
    [syncUpdatedSkillHotbars],
  );
  const handleResetSkillHotbars = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.resetSkillHotbars();
    syncUpdatedSkillHotbars(engine);
  }, [syncUpdatedSkillHotbars]);
  const handleToggleAutoHunt = useCallback(() => {
    engineRef.current?.toggleAutoHunt();
  }, []);
  const handleToggleCombo = useCallback(() => {
    engineRef.current?.toggleComboMode();
  }, []);
  const handleRegisterComboCursorProvider = useCallback((provider: (() => number) | null) => {
    engineRef.current?.setComboCursorProvider(provider);
  }, []);
  const handleComboEdgeExpired = useCallback(() => {
    engineRef.current?.notifyComboEdgeExpired();
  }, []);
  const handleSetAutoHuntConfig = useCallback(
    (cfg: {
      radius?: number;
      skillOrderMode?: 'cooldown' | 'sequence';
      skills?: string[];
      buffs?: string[];
      autoPotions?: import('./game/inventory').CashPotionId[];
      enabled?: boolean;
      settingsOpen?: boolean;
      autoPickup?: boolean;
      autoHpPotion?: boolean;
      autoHpThreshold?: number;
      autoDivineElixir?: boolean;
      autoDivineThreshold?: number;
      autoTransform?: boolean;
    }) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.setAutoHuntConfig(cfg);
      const hasPersistentField =
        typeof cfg.radius === 'number' ||
        cfg.skillOrderMode === 'cooldown' ||
        cfg.skillOrderMode === 'sequence' ||
        Array.isArray(cfg.skills) ||
        Array.isArray(cfg.buffs) ||
        Array.isArray(cfg.autoPotions) ||
        typeof cfg.autoPickup === 'boolean' ||
        typeof cfg.autoHpPotion === 'boolean' ||
        typeof cfg.autoHpThreshold === 'number' ||
        typeof cfg.autoDivineElixir === 'boolean' ||
        typeof cfg.autoDivineThreshold === 'number' ||
        typeof cfg.autoTransform === 'boolean';
      if (hasPersistentField) {
        const cls = hud.characterClass;
        const prevAuto = prefsRef.current.autoHunt ?? getDefaultAutoHuntPreferences();
        prefsRef.current = {
          ...prefsRef.current,
          autoHunt: {
            radius:
              typeof cfg.radius === 'number'
                ? Math.max(5, Math.min(15, Math.round(cfg.radius)))
                : prevAuto.radius,
            skillOrderMode:
              cfg.skillOrderMode === 'sequence' || cfg.skillOrderMode === 'cooldown'
                ? cfg.skillOrderMode
                : prevAuto.skillOrderMode,
            skills: {
              ...prevAuto.skills,
              ...(Array.isArray(cfg.skills) ? { [cls]: [...cfg.skills] } : {}),
            },
            buffs: {
              ...prevAuto.buffs,
              ...(Array.isArray(cfg.buffs) ? { [cls]: [...cfg.buffs] } : {}),
            },
            autoPotions: Array.isArray(cfg.autoPotions)
              ? [...cfg.autoPotions]
              : (prevAuto.autoPotions ?? []),
            autoPickup: typeof cfg.autoPickup === 'boolean' ? cfg.autoPickup : prevAuto.autoPickup,
            autoHpPotion:
              typeof cfg.autoHpPotion === 'boolean' ? cfg.autoHpPotion : prevAuto.autoHpPotion,
            autoHpThreshold:
              typeof cfg.autoHpThreshold === 'number'
                ? Math.max(20, Math.min(95, Math.round(cfg.autoHpThreshold)))
                : prevAuto.autoHpThreshold,
            autoDivineElixir:
              typeof cfg.autoDivineElixir === 'boolean'
                ? cfg.autoDivineElixir
                : prevAuto.autoDivineElixir,
            autoDivineThreshold:
              typeof cfg.autoDivineThreshold === 'number'
                ? Math.max(15, Math.min(85, Math.round(cfg.autoDivineThreshold)))
                : prevAuto.autoDivineThreshold,
            autoTransform:
              typeof cfg.autoTransform === 'boolean' ? cfg.autoTransform : prevAuto.autoTransform,
          },
        };
        if (user?.uid) {
          savePlayerPreferences(user.uid, prefsRef.current, selectedSlotIdRef.current ?? '');
        }
        const discreteChange =
          Array.isArray(cfg.skills) ||
          Array.isArray(cfg.buffs) ||
          typeof cfg.autoPickup === 'boolean' ||
          typeof cfg.autoHpPotion === 'boolean' ||
          typeof cfg.autoDivineElixir === 'boolean' ||
          typeof cfg.autoTransform === 'boolean';
        if (discreteChange) {
          if (autoHuntFlushTimerRef.current !== null) {
            window.clearTimeout(autoHuntFlushTimerRef.current);
            autoHuntFlushTimerRef.current = null;
          }
          void flushPlayerProgress(false);
        } else {
          if (autoHuntFlushTimerRef.current !== null) {
            window.clearTimeout(autoHuntFlushTimerRef.current);
          }
          autoHuntFlushTimerRef.current = window.setTimeout(() => {
            autoHuntFlushTimerRef.current = null;
            void flushPlayerProgress(false);
          }, 320);
        }
      } else if (cfg.settingsOpen === false) {
        if (autoHuntFlushTimerRef.current !== null) {
          window.clearTimeout(autoHuntFlushTimerRef.current);
          autoHuntFlushTimerRef.current = null;
        }
        void flushPlayerProgress(false);
      }
    },
    [flushPlayerProgress, hud.characterClass, user?.uid],
  );
  const handleLearnSkill = useCallback(
    (skillId: string): { ok: boolean; message?: string } => {
      const res = engineRef.current?.learnSkill(skillId) ?? {
        ok: false,
        message: 'เอนจินเกมยังไม่พร้อม',
      };
      if (res.ok) {
        void flushPlayerProgress(false);
      }
      return res;
    },
    [flushPlayerProgress],
  );
  const handleAcceptTransformQuest = useCallback((): { ok: boolean; message: string } => {
    const res = engineRef.current?.acceptTransformQuest() ?? {
      ok: false,
      message: 'เอนจินเกมยังไม่พร้อม',
    };
    if (res.ok) {
      void flushPlayerProgress(true);
    }
    return res;
  }, [flushPlayerProgress]);
  const handleCompleteTransformQuest = useCallback((): { ok: boolean; message: string } => {
    const res = engineRef.current?.completeTransformQuest() ?? {
      ok: false,
      message: 'เอนจินเกมยังไม่พร้อม',
    };
    if (res.ok) {
      void flushPlayerProgress(true);
    }
    return res;
  }, [flushPlayerProgress]);
  const handleStartQuestAutoWalk = useCallback((kind: QuestAutoWalkTargetKind) => {
    engineRef.current?.startQuestAutoWalk(kind);
  }, []);
  const handleStopQuestAutoWalk = useCallback(() => {
    engineRef.current?.stopQuestAutoWalk('cancelled');
  }, []);
  const handleDebugSkillTrigger = useCallback((skillId: string) => {
    engineRef.current?.triggerSkillById(skillId, { debugBypass: true, forceStart: true });
  }, []);
  const handleDebugAllSkillsCombo = useCallback(() => {
    engineRef.current?.triggerDebugAllSkillsCombo();
  }, []);
  const handleUseHpPotion = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.useInventoryItem('hp_potion')) {
      void flushPlayerProgress(false);
    }
  }, [flushPlayerProgress]);
  const handleUseDivineElixir = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.useInventoryItem('divine_elixir')) {
      void flushPlayerProgress(false);
    }
  }, [flushPlayerProgress]);
  const handleSendChat = useCallback((channel: ChatChannel, text: string) => {
    engineRef.current?.sendChat(channel, text);
  }, []);
  const handleCameraPresetChange = useCallback(
    (preset: CameraPreset) => {
      setCameraPreset(preset);
      engineRef.current?.setCameraPreset(preset);
      prefsRef.current = { ...prefsRef.current, cameraPreset: preset };
      void flushPlayerProgress(false);
    },
    [flushPlayerProgress],
  );
  const handleZoomStep = useCallback((delta: number) => engineRef.current?.adjustZoomMultiplier(delta), []);
  const handleSetZoom = useCallback((mult: number) => engineRef.current?.setZoomMultiplier(mult), []);
  const handleAtmosphereChange = useCallback(
    (mode: AtmosphereMode) => {
      setAtmosphere(mode);
      engineRef.current?.setAtmosphere(mode);
      prefsRef.current = { ...prefsRef.current, atmosphere: mode };
      void flushPlayerProgress(false);
    },
    [flushPlayerProgress],
  );
  const handleToggleArmor = useCallback(() => {
    const next = !armorEquippedRef.current;
    engineRef.current?.setArmorEquipped(next);
    void flushPlayerProgress(false);
  }, [flushPlayerProgress]);
  const handleEquipArmorSet = useCallback(
    (tier: ArmorSetTier): { ok: boolean; message: string } => {
      const res = engineRef.current?.equipArmorSet(tier) ?? {
        ok: false,
        message: 'ยังไม่พร้อมสวมใส่',
      };
      if (res.ok) {
        void flushPlayerProgress(false);
      }
      return res;
    },
    [flushPlayerProgress],
  );
  const handleEquipGearPiece = useCallback(
    (piece: GearPieceSlot, tier: GearSlotTier, gearUid?: string): { ok: boolean; message: string } => {
      const res = engineRef.current?.equipGearPiece(piece, tier, gearUid) ?? {
        ok: false,
        message: 'ยังไม่พร้อมสวมใส่',
      };
      if (res.ok) {
        void flushPlayerProgress(false);
      }
      return res;
    },
    [flushPlayerProgress],
  );
  const handleUseItem = useCallback(
    (itemId: BagItemId) => {
      const ok = engineRef.current?.useInventoryItem(itemId) ?? false;
      if (ok) {
        void flushPlayerProgress(false);
      }
      return ok;
    },
    [flushPlayerProgress],
  );
  const handleBuyShopItem = useCallback(
    (
      itemId:
        | 'hp_potion'
        | 'divine_elixir'
        | 'warp_scroll'
        | 'magic_scroll'
        | 'mining_gloves'
        | 'transform_scroll'
        | 'dungeon_ticket'
        | 'ancient_key',
    ) => {
      const ok = engineRef.current?.buyShopItem(itemId, 1) ?? false;
      if (ok) void flushPlayerProgress(false);
      return ok;
    },
    [flushPlayerProgress],
  );
  const handleBuyShopGear = useCallback(
    (tier: ArmorSetTier, target: GearPieceSlot | 'full_set') => {
      const res = engineRef.current?.buyShopGear(tier, target) ?? {
        ok: false,
        message: 'ยังไม่พร้อมซื้อสินค้า',
      };
      if (res.ok) void flushPlayerProgress(false);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleExtractStones = useCallback(
    (kind: UpgradeStoneType, batchCount = 1): ExtractStonesResult => {
      const res = engineRef.current?.extractUpgradeStones(kind, batchCount) ?? {
        ok: false,
        attempted: 0,
        succeeded: 0,
        failed: 0,
        message: 'ไม่พบโรงตีเหล็ก',
      };
      if (res.ok) void flushPlayerProgress(false);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleUpgradeGear = useCallback(
    (
      tier: ArmorSetTier,
      piece: GearPieceSlot,
      stoneType: UpgradeStoneType,
      gearUid?: string,
      scrollOpts?: { bonusChanceScrolls?: number; useProtectScroll?: boolean },
    ): UpgradeGearResult => {
      const res = engineRef.current?.upgradeGearItem(tier, piece, stoneType, gearUid, scrollOpts) ?? {
        ok: false,
        message: 'ไม่พบแท่นอัพเกรด',
      };
      if (res.ok) void flushPlayerProgress(false);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleAwakenGear = useCallback(
    (tier: ArmorSetTier, piece: GearPieceSlot, gearUid?: string): AwakenGearResult => {
      const res = engineRef.current?.awakenGearItem(tier, piece, gearUid) ?? {
        ok: false,
        message: 'ไม่พบแท่นไขพลังอุปกรณ์',
      };
      if (res.ok) void flushPlayerProgress(false);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleStartMining = useCallback(() => {
    engineRef.current?.startMining(false);
  }, []);
  const handleToggleAutoMining = useCallback(() => {
    engineRef.current?.toggleAutoMining();
  }, []);
  const handleSellInventoryItem = useCallback(
    (itemId: BagItemId, sellAll = false, gearUid?: string, quantity?: number) => {
      const ok = engineRef.current?.sellInventoryItem(itemId, sellAll, gearUid, quantity) ?? false;
      if (ok) void flushPlayerProgress(false);
      return ok;
    },
    [flushPlayerProgress],
  );
  const handleSellInventoryItemsBatch = useCallback(
    (
      items: ReadonlyArray<{
        itemId: BagItemId;
        gearUid?: string;
        quantity?: number;
        sellAll?: boolean;
      }>,
    ) => {
      const res = engineRef.current?.sellInventoryItemsBatch(items) ?? {
        ok: false,
        soldItems: 0,
        soldQty: 0,
        totalGold: 0,
      };
      if (res.ok) void flushPlayerProgress(false);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleBuyCashShopItem = useCallback(
    (potionId: CashPotionId, mode: 'single' | 'bundle') => {
      const res = engineRef.current?.buyCashShopItem(potionId, mode) ?? {
        ok: false,
        message: 'ไม่พบข้อมูลตัวละคร',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleBuyCashWarpScrolls = useCallback(() => {
    const res = engineRef.current?.buyCashWarpScrollBundle() ?? {
      ok: false,
      message: 'ไม่พบข้อมูลตัวละคร',
    };
    if (res.ok) void flushPlayerProgress(true);
    return res;
  }, [flushPlayerProgress]);
  const handleBuyCashUtilityScroll = useCallback(
    (scrollId: UtilityScrollId) => {
      const res = engineRef.current?.buyCashUtilityScroll(scrollId) ?? {
        ok: false,
        message: 'ไม่พบข้อมูลตัวละคร',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleBuyGeneralUtilityScroll = useCallback(
    (scrollId: 'location_save_scroll' | 'location_warp_scroll', count = 1) => {
      const res = engineRef.current?.buyGeneralUtilityScroll(scrollId, count) ?? {
        ok: false,
        message: 'ไม่พบข้อมูลตัวละคร',
      };
      if (res.ok) void flushPlayerProgress(false);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleUseOptionResetScroll = useCallback(
    (tier: ArmorSetTier, piece: GearPieceSlot, gearUid?: string) => {
      const res = engineRef.current?.useOptionResetScroll(tier, piece, gearUid) ?? {
        ok: false,
        message: 'ไม่พบข้อมูลตัวละคร',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleUseStatResetScroll = useCallback(() => {
    const res = engineRef.current?.useStatResetScroll() ?? {
      ok: false,
      refundedPoints: 0,
      message: 'ไม่พบข้อมูลตัวละคร',
    };
    if (res.ok) void flushPlayerProgress(true);
    return res;
  }, [flushPlayerProgress]);
  const handleSaveLocationScroll = useCallback(
    (name: string, overwriteId?: string) => {
      const res = engineRef.current?.saveCurrentLocation(name, overwriteId) ?? {
        ok: false,
        message: 'ไม่พบข้อมูลตัวละคร',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleDeleteSavedLocation = useCallback(
    (locationId: string) => {
      const res = engineRef.current?.deleteSavedLocation(locationId) ?? {
        ok: false,
        message: 'ไม่พบข้อมูลตัวละคร',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleSealGearOptionsScroll = useCallback(
    (tier: ArmorSetTier, piece: GearPieceSlot, gearUid?: string) => {
      const res = engineRef.current?.sealGearOptionsToScroll(tier, piece, gearUid) ?? {
        ok: false,
        message: 'ไม่พบข้อมูลตัวละคร',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleApplySealedOptionsScroll = useCallback(
    (sealedScrollId: string, tier: ArmorSetTier, piece: GearPieceSlot, gearUid?: string) => {
      const res = engineRef.current?.applySealedOptionsScroll(sealedScrollId, tier, piece, gearUid) ?? {
        ok: false,
        message: 'ไม่พบข้อมูลตัวละคร',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleWarpToSavedLocation = useCallback(
    (locationId: string) => {
      const engine = engineRef.current;
      if (!engine || mapWarpBusyRef.current) {
        return { ok: false, message: 'กำลังเคลื่อนย้ายอยู่ กรุณารอสักครู่' };
      }
      const res = engine.consumeLocationWarpScroll(locationId);
      if (!res.ok || !res.target) return { ok: false, message: res.message };
      const target = res.target;
      void flushPlayerProgress(true);
      if (target.mapId === activeMapId) {
        engine.teleportSameMapTo(target.x, target.z);
        return { ok: true, message: `เคลื่อนย้ายไปยัง "${target.name}" สำเร็จ!` };
      }
      mapWarpBusyRef.current = true;
      const targetMeta = getFallbackWorldMap(target.mapId);
      setPortalTransition({
        active: true,
        targetMapId: target.mapId,
        targetMapName: target.mapNameTh || targetMeta.name,
        targetBiome: targetMeta.biome,
        progressPct: 16,
        statusLabel: `กำลังเคลื่อนย้ายไปยัง "${target.name}"...`,
      });
      void (async () => {
        try {
          const loaded = await loadWorldMapForPortal(target.mapId, (pct, statusLabel) => {
            setPortalTransition((prev) => ({ ...prev, progressPct: pct, statusLabel }));
          });
          setMapData(loaded.mapData);
          setMapSource(loaded.source);
          await engine.transitionToMap(
            loaded.mapData,
            { x: target.x, z: target.z, yaw: 0 },
            yieldToBrowserFrame,
            (pct, statusLabel) => {
              setPortalTransition((prev) => ({
                ...prev,
                targetMapId: loaded.mapData.mapId,
                targetMapName: loaded.mapData.name,
                targetBiome: loaded.mapData.biome,
                progressPct: pct,
                statusLabel,
              }));
            },
          );
        } finally {
          mapWarpBusyRef.current = false;
          setPortalTransition((prev) => ({ ...prev, active: false, progressPct: 100 }));
        }
      })();
      return { ok: true, message: res.message };
    },
    [activeMapId, flushPlayerProgress],
  );
  const handleAutoEquipBestGear = useCallback(() => {
    const res = engineRef.current?.autoEquipBestGear() ?? {
      ok: false,
      equippedCount: 0,
      message: 'ไม่พบข้อมูลตัวละคร',
    };
    if (res.ok && res.equippedCount > 0) void flushPlayerProgress(false);
    return res;
  }, [flushPlayerProgress]);
  const handleRefreshPendingRewards = useCallback(async () => {
    const activeUser = auth.currentUser ?? user;
    if (!activeUser) return;
    try {
      const rows = await fetchPendingRewards(activeUser.uid);
      if ((auth.currentUser?.uid ?? user?.uid) === activeUser.uid) {
        setPendingRewards(rows);
      }
    } catch {
      // Ignore transient offline mailbox fetch failure
    }
  }, [user]);

  const handleClaimReward = useCallback(
    async (reward: PendingRewardRecord): Promise<{ ok: boolean; message: string }> => {
      const activeUser = auth.currentUser ?? user;
      if (!activeUser) {
        return { ok: false, message: 'กรุณาเข้าสู่ระบบก่อนกดรับของรางวัล' };
      }
      if (reward.claimed) {
        return { ok: false, message: 'ของรางวัลรายการนี้ถูกกดรับไปแล้ว' };
      }
      if (inFlightCodeClaimIdsRef.current.has(reward.rewardId)) {
        return { ok: false, message: 'กำลังดำเนินการรับของรางวัลนี้อยู่ กรุณารอสักครู่' };
      }
      const engine = engineRef.current;
      if (!engine || screenRef.current !== 'playing') {
        return { ok: false, message: 'กรุณาเข้าสู่เกมก่อนกดรับของรางวัลเข้ากระเป๋า' };
      }
      const slotId = engine.getActiveSlotId() ?? selectedSlotIdRef.current ?? 'slot_1';
      const check = engine.canClaimCodeReward(reward);
      if (!check.ok) {
        return check;
      }

      inFlightCodeClaimIdsRef.current.add(reward.rewardId);
      setClaimingRewardId(reward.rewardId);
      try {
        const claimDocRes = await claimPendingRewardDoc({
          user: activeUser,
          rewardId: reward.rewardId,
          slotId,
        });
        if (!claimDocRes.ok) {
          return claimDocRes;
        }
        const grantRes = engine.claimCodeReward(reward);
        setPendingRewards((prev) => {
          const exists = prev.some((r) => r.rewardId === reward.rewardId);
          const updated: PendingRewardRecord = {
            ...reward,
            claimed: true,
            claimedSlotId: slotId,
            claimedAtMs: Date.now(),
          };
          return exists
            ? prev.map((r) => (r.rewardId === reward.rewardId ? updated : r))
            : [updated, ...prev];
        });
        // Immediately persist inventory, gold, and cash before returning
        flushImmediateKeepaliveSave('code_reward');
        void flushPlayerProgress(true);
        if (reward.cash > 0 && Number.isFinite(grantRes.cash)) {
          void saveAccountCash(
            activeUser,
            Math.min(100_000_000, Math.max(0, Math.round(grantRes.cash))),
          ).catch(() => undefined);
        }
        return { ok: grantRes.ok, message: grantRes.message };
      } finally {
        inFlightCodeClaimIdsRef.current.delete(reward.rewardId);
        setClaimingRewardId(null);
      }
    },
    [flushImmediateKeepaliveSave, flushPlayerProgress, user],
  );

  const handleRedeemCodeSuccess = useCallback(
    async (result: RedeemCodeResult): Promise<RedeemCodeResult | void> => {
      const newReward = result.pendingReward;
      if (newReward) {
        setPendingRewards((prev) => {
          const filtered = prev.filter((r) => r.rewardId !== newReward.rewardId);
          return [newReward, ...filtered];
        });
        // If already playing inside the 3D world, deliver items directly into inventory/cash/gold right away
        if (screenRef.current === 'playing' && engineRef.current && !newReward.claimed) {
          const grantRes = await handleClaimReward(newReward);
          if (grantRes.ok) {
            return {
              ...result,
              message: grantRes.message,
            };
          }
          return {
            ...result,
            message: `${result.message} (${grantRes.message})`,
          };
        }
        return result;
      }
      if (user?.uid) {
        void fetchPendingRewards(user.uid)
          .then(setPendingRewards)
          .catch(() => {});
      }
      return result;
    },
    [handleClaimReward, user?.uid],
  );

  const handleClaimWorkerRewards = useCallback(
    async (
      rewards: WorkerRewardGrantPayload[],
    ): Promise<{ deliveredCount: number; queuedCount: number; messageTh: string }> => {
      const activeUser = auth.currentUser ?? user;
      if (!activeUser) {
        return {
          deliveredCount: 0,
          queuedCount: 0,
          messageTh: 'กรุณาเข้าสู่ระบบก่อนรับของรางวัลแพ็คเกจ',
        };
      }
      if (!rewards.length) {
        return { deliveredCount: 0, queuedCount: 0, messageTh: 'ยังไม่มีของรางวัลแพ็คเกจค้างรับ' };
      }

      const engine = engineRef.current;
      // If player is NOT actively in the 3D game world yet, keep verified rewards queued WITHOUT acking.
      // As soon as they enter the game, they will be delivered safely, saved, and THEN acked.
      if (!engine || screenRef.current !== 'playing') {
        setPendingWorkerRewards((prev) => {
          const map = new Map<string, WorkerRewardGrantPayload>();
          for (const r of prev) map.set(r.claimId, r);
          for (const r of rewards) map.set(r.claimId, r);
          return Array.from(map.values());
        });
        const summaries = rewards.map((r) => `${r.titleTh}: ${r.summaryTh}`).join(' | ');
        return {
          deliveredCount: 0,
          queuedCount: rewards.length,
          messageTh: `ตรวจสอบสลิปสำเร็จ! ของรางวัลถูกเก็บเข้ากล่องรอรับแล้ว (${summaries}) กด "เริ่มเกม" เพื่อรับเข้าตัวละครอัตโนมัติ`,
        };
      }

      let deliveredCount = 0;
      const deliveredSummaries: string[] = [];
      const ackedIds = new Set<string>();

      for (const reward of rewards) {
        if (inFlightWorkerClaimIdsRef.current.has(reward.claimId)) continue;
        inFlightWorkerClaimIdsRef.current.add(reward.claimId);
        try {
          if (deliveredWorkerClaimIdsRef.current.has(reward.claimId)) {
            const retryAck = await ackWorkerReward(activeUser.uid, reward.claimId);
            if (retryAck.ok) ackedIds.add(reward.claimId);
            continue;
          }
          const res = engine.grantWorkerReward(reward);
          if (res.ok) {
            deliveredWorkerClaimIdsRef.current.add(reward.claimId);
            deliveredCount += 1;
            deliveredSummaries.push(`${reward.titleTh}: ${reward.summaryTh}`);
            // Immediately persist to Save API + localStorage + Firestore account cash BEFORE acking Worker
            flushImmediateKeepaliveSave('worker_reward');
            void flushPlayerProgress(true);
            if (reward.cash > 0) {
              if (Number.isFinite(res.cash)) {
                void saveAccountCash(
                  activeUser,
                  Math.min(100_000_000, Math.max(0, Math.round(res.cash))),
                ).catch(() => undefined);
              }
            }
            const ackRes = await ackWorkerReward(activeUser.uid, reward.claimId);
            if (ackRes.ok) {
              ackedIds.add(reward.claimId);
            }
          }
        } finally {
          inFlightWorkerClaimIdsRef.current.delete(reward.claimId);
        }
      }

      if (ackedIds.size > 0) {
        setPendingWorkerRewards((prev) => prev.filter((r) => !ackedIds.has(r.claimId)));
      } else if (deliveredCount > 0) {
        // Keep UI tidy while Worker ack retries on next refresh
        const deliveredIds = new Set(rewards.map((r) => r.claimId));
        setPendingWorkerRewards((prev) => prev.filter((r) => !deliveredIds.has(r.claimId)));
      }

      return {
        deliveredCount,
        queuedCount: 0,
        messageTh:
          deliveredCount > 0
            ? `รับของรางวัลแพ็คเกจเข้ากระเป๋าเรียบร้อยแล้ว! (${deliveredSummaries.join(' | ')}) และบันทึกเซฟอัตโนมัติทันที`
            : 'ไม่สามารถรับของรางวัลได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง',
      };
    },
    [flushImmediateKeepaliveSave, flushPlayerProgress, user],
  );

  const handleRefreshWorkerRewards = useCallback(async (): Promise<number> => {
    const activeUser = auth.currentUser ?? user;
    if (!activeUser) return 0;
    const res = await fetchWorkerRewards(activeUser.uid);
    if (!res.ok) return 0;
    if (res.rewards.length === 0) {
      setPendingWorkerRewards([]);
      return 0;
    }
    if (engineRef.current && screenRef.current === 'playing') {
      const outcome = await handleClaimWorkerRewards(res.rewards);
      return outcome.deliveredCount;
    }
    setPendingWorkerRewards(res.rewards);
    return res.rewards.length;
  }, [handleClaimWorkerRewards, user]);

  // Automatically deliver verified Worker package rewards once the player enters the 3D world
  useEffect(() => {
    if (screen !== 'playing' || !user || pendingWorkerRewards.length === 0) return;
    if (!engineRef.current) return;
    const timer = window.setTimeout(() => {
      if (engineRef.current && screenRef.current === 'playing' && pendingWorkerRewards.length > 0) {
        void handleClaimWorkerRewards(pendingWorkerRewards);
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [handleClaimWorkerRewards, pendingWorkerRewards, screen, user]);

  // Refresh unclaimed item code rewards whenever entering the 3D world
  useEffect(() => {
    if (screen !== 'playing' || !user) return;
    void handleRefreshPendingRewards();
  }, [handleRefreshPendingRewards, screen, user]);
  const handleToggleMute = useCallback(() => {
    void soundManager.unlock();
    setMuted((prev) => {
      const next = !prev;
      soundManager.muted = next;
      if (engineRef.current) {
        engineRef.current.sound.muted = next;
      }
      prefsRef.current = { ...prefsRef.current, muted: next };
      void flushPlayerProgress(false);
      return next;
    });
  }, [flushPlayerProgress]);
  const handleSettingsChange = useCallback(
    (updater: React.SetStateAction<GameSettings>) => {
      setSettings((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        prefsRef.current = {
          ...prefsRef.current,
          quality: next.quality,
          targetFps: next.targetFps,
          hdrEnabled: next.hdrEnabled,
          freezeScenery: next.freezeScenery,
          showProfiler: next.showProfiler,
          masterVolume: next.masterVolume,
          bgmVolume: next.bgmVolume,
          sfxVolume: next.sfxVolume,
          sfxMuted: false,
          vocalMuted: false,
        };
        void flushPlayerProgress(false);
        return next;
      });
    },
    [flushPlayerProgress],
  );
  const handleDismissEntryPrompt = useCallback(() => setEntryPromptOpen(false), []);
  const handleSetGrassCullDistance = useCallback(
    (m: number) => engineRef.current?.setGrassCullDistance(m),
    [],
  );
  const handleSetGrassLodDistance = useCallback(
    (m: number) => engineRef.current?.setGrassLodDistance(m),
    [],
  );
  const handleSetGrassEnabled = useCallback(
    (on: boolean) => engineRef.current?.setGrassEnabled(on),
    [],
  );
  const handleGmAddLevels = useCallback(
    (delta: number) => {
      engineRef.current?.gmAddLevels(delta);
      const activeUid = auth.currentUser?.uid;
      const activeSlot = engineRef.current?.getActiveSlotId();
      if (activeUid && activeSlot) {
        markSlotPendingRevisionAck(activeUid, activeSlot);
      }
      isDirtyRef.current = true;
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleGmSetLevel = useCallback(
    (level: number) => {
      engineRef.current?.gmSetLevel(level);
      const activeUid = auth.currentUser?.uid;
      const activeSlot = engineRef.current?.getActiveSlotId();
      if (activeUid && activeSlot) {
        markSlotPendingRevisionAck(activeUid, activeSlot);
      }
      isDirtyRef.current = true;
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleGmAddGold = useCallback(
    (amount: number) => {
      engineRef.current?.gmAddGold(amount);
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleGmAddCash = useCallback(
    (amount: number) => {
      engineRef.current?.gmAddCash(amount);
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleGmSpawnAllItems = useCallback(() => {
    engineRef.current?.gmGiveAllItems();
    void flushPlayerProgress(true);
  }, [flushPlayerProgress]);
  const handleGmSpawnItem = useCallback(
    (itemId: BagItemId, qty: number) => {
      engineRef.current?.gmGiveSingleItem(itemId, qty);
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleGmMaxUpgrades = useCallback(() => {
    engineRef.current?.gmMaxAllUpgrades();
    void flushPlayerProgress(true);
  }, [flushPlayerProgress]);

  const handleSelectPlayerTarget = useCallback((player: RemotePlayerSummary) => {
    engineRef.current?.selectPlayerTarget(player);
  }, []);
  const handleSelectPlayerById = useCallback((playerId: string) => {
    engineRef.current?.selectPlayerTargetById(playerId);
  }, []);
  const handleSelectPlayerByName = useCallback((name: string, fallbackId?: string) => {
    engineRef.current?.selectPlayerTargetByName(name, fallbackId);
  }, []);
  const handleClearPlayerTarget = useCallback(() => {
    engineRef.current?.clearSelectedPlayerTarget(false);
  }, []);
  const resolveTargetUidForSocial = useCallback(
    (targetId: string): string | undefined => {
      const fromOnline = hud.onlinePlayers.find(
        (p) => p.id === targetId || p.uid === targetId,
      );
      if (fromOnline?.uid) return fromOnline.uid;
      const fromFriend = xverFriends.find(
        (f) => f.id === targetId || f.uid === targetId,
      );
      if (fromFriend?.uid) return fromFriend.uid;
      return targetId.trim() || undefined;
    },
    [hud.onlinePlayers, xverFriends],
  );

  const handleInviteParty = useCallback(
    (targetId: string, targetName: string) => {
      engineRef.current?.inviteToParty(targetId, targetName);
      const activeUser = auth.currentUser;
      if (!activeUser) return;
      const targetUid = resolveTargetUidForSocial(targetId);
      void activeUser
        .getIdToken()
        .then((idToken) =>
          sendXverPartyInvite(idToken, {
            ...(targetUid ? { targetUid } : {}),
            targetId,
            targetName,
            fromUid: activeUser.uid,
            fromSlotId: selectedSlotIdRef.current ?? undefined,
            fromName: playerSaveRef.current?.displayName,
          }),
        )
        .catch(() => undefined);
    },
    [resolveTargetUidForSocial],
  );
  const handleLeaveParty = useCallback(() => {
    engineRef.current?.leaveParty();
  }, []);
  const handleKickPartyMember = useCallback((targetId: string) => {
    engineRef.current?.kickPartyMember(targetId);
  }, []);
  const handleDisbandParty = useCallback(() => {
    engineRef.current?.disbandParty();
  }, []);
  useEffect(() => {
    if (!engineReady || !engineRef.current) return;
    engineRef.current.setOnGuildCallbacks({
      onGuildDisbanded: (guildName, guildId) => {
        if (guildPointsSaveTimerRef.current !== null) {
          window.clearTimeout(guildPointsSaveTimerRef.current);
          guildPointsSaveTimerRef.current = null;
        }
        if (guildId) {
          void deleteGuildInFirebase(guildId, guildName);
        }
        void flushPlayerProgress(true);
      },
      onGuildCreateRejected: (_guildName) => {
        if (guildPointsSaveTimerRef.current !== null) {
          window.clearTimeout(guildPointsSaveTimerRef.current);
          guildPointsSaveTimerRef.current = null;
        }
        void flushPlayerProgress(true);
      },
      onGuildStateChanged: (guild, reason, prevGuild) => {
        const activeUser = auth.currentUser;
        if (!activeUser) return;
        if (reason === 'points') {
          if (!guild) return;
          if (guildPointsSaveTimerRef.current !== null) {
            window.clearTimeout(guildPointsSaveTimerRef.current);
          }
          guildPointsSaveTimerRef.current = window.setTimeout(() => {
            guildPointsSaveTimerRef.current = null;
            if (auth.currentUser?.uid === activeUser.uid) {
              void saveGuildToFirebase(guild);
            }
          }, 2500);
          return;
        }
        if (guildPointsSaveTimerRef.current !== null) {
          window.clearTimeout(guildPointsSaveTimerRef.current);
          guildPointsSaveTimerRef.current = null;
        }
        if (guild && (reason === 'create' || reason === 'sync')) {
          if (reason === 'create') {
            if (!hasReservedGuildCreate(guild.id)) {
              void saveGuildToFirebase(guild);
            }
          } else if (!prevGuild) {
            const slotId = engineRef.current?.getActiveSlotId() ?? selectedSlotIdRef.current ?? undefined;
            const charName = playerSaveRef.current?.displayName;
            void joinGuildViaVps(guild.id, { guildName: guild.name, slotId, characterName: charName });
          } else {
            void saveGuildToFirebase(guild);
          }
          const curSave = playerSaveRef.current;
          if (
            !curSave ||
            (curSave.guildId ?? '') !== guild.id ||
            (curSave.guildName ?? '') !== guild.name ||
            (curSave.guildRole ?? 'none') !== (guild.role ?? 'member')
          ) {
            void flushPlayerProgress(true);
          }
          return;
        }
        if (reason === 'leave') {
          const slotId = engineRef.current?.getActiveSlotId() ?? selectedSlotIdRef.current ?? undefined;
          const charName = playerSaveRef.current?.displayName;
          if (prevGuild?.id) {
            void leaveGuildInFirebase(prevGuild.id, activeUser.uid, slotId, charName);
          }
          void flushPlayerProgress(true);
          return;
        }
        if (reason === 'kicked') {
          void flushPlayerProgress(true);
        }
      },
    });
  }, [engineReady, flushPlayerProgress]);

  useEffect(() => {
    if (!engineReady || !engineRef.current) return;
    let cancelled = false;
    const resyncActiveCharacterFromSqlite = async (): Promise<void> => {
      const savedOk = await flushPlayerProgress(true);
      const activeUser = auth.currentUser;
      if (cancelled || !savedOk || !activeUser) return;
      try {
        let idToken = await activeUser.getIdToken();
        const applyResyncedSlots = (
          meta: Parameters<typeof buildCharacterSlotsFromXverResponse>[1],
        ) => {
          if (cancelled || auth.currentUser?.uid !== activeUser.uid) return;
          const res = buildCharacterSlotsFromXverResponse(activeUser, meta);
          characterSlotsRef.current = res.slots;
          setCharacterSlots(res.slots);
          const curSel = selectedSlotIdRef.current;
          if (curSel && res.slots[curSel]) {
            const refreshedSave = res.slots[curSel] ?? null;
            playerSaveRef.current = refreshedSave;
            setPlayerSave(refreshedSave);
          }
          setSaveStatus('saved');
          setLastSavedAt(Date.now());
          setSaveErrorMessage(null);
        };
        try {
          await syncCharacterSlots(
            GAME_SERVER_URL,
            idToken,
            (_arr, meta) => applyResyncedSlots(meta),
            { uid: activeUser.uid, force: true },
          );
        } catch (firstErr) {
          if (firstErr instanceof XverCharacterApiError && firstErr.status === 401) {
            idToken = await activeUser.getIdToken(true);
            await syncCharacterSlots(
              GAME_SERVER_URL,
              idToken,
              (_arr, meta) => applyResyncedSlots(meta),
              { uid: activeUser.uid, force: true },
            );
          } else {
            throw firstErr;
          }
        }
      } catch (err) {
        console.warn('[post-action SQLite resync] warning:', err);
      }
    };

    engineRef.current.setOnTradeCompleted((receipt) => {
      lastTradeIdRef.current = receipt.tradeId;
      void resyncActiveCharacterFromSqlite();
    });
    engineRef.current.setOnPvpEnded(() => {
      void resyncActiveCharacterFromSqlite();
    });
    return () => {
      cancelled = true;
      engineRef.current?.setOnTradeCompleted(undefined);
      engineRef.current?.setOnPvpEnded(undefined);
    };
  }, [engineReady, flushPlayerProgress]);

  const handleCreateGuild = useCallback(
    async (guildName: string): Promise<{ ok: boolean; message: string }> => {
      const engine = engineRef.current;
      if (!engine) {
        return { ok: false, message: 'ยังไม่พร้อมสร้างกิลด์ในขณะนี้' };
      }
      const precheck = engine.canCreateGuildViaChief(guildName);
      if (!precheck.ok || !precheck.cleanName) {
        return { ok: false, message: precheck.message };
      }
      const cleanName = precheck.cleanName;
      const guildId = `guild_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      // Create & reserve unique guild name directly via XVer POST /api/guild/create
      const fbReserve = await reserveGuildNameInFirebase(cleanName, guildId);
      if (!fbReserve.ok) {
        return {
          ok: false,
          message: fbReserve.reason || `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
        };
      }

      const finalName = fbReserve.cleanName ?? cleanName;
      const res = engine.createGuildViaChief(finalName, guildId);
      if (!res.ok) {
        if (fbReserve.reservedInFirebase) {
          void deleteGuildInFirebase(guildId, finalName);
        }
        return res;
      }
      void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleInviteGuild = useCallback((targetId: string, targetName: string) => {
    engineRef.current?.inviteToGuild(targetId, targetName);
  }, []);
  const handleLeaveGuild = useCallback(() => {
    engineRef.current?.leaveGuild();
  }, []);
  const handleDisbandGuild = useCallback(() => {
    engineRef.current?.disbandGuild();
  }, []);
  const handleKickGuildMember = useCallback((targetId: string, targetName?: string) => {
    engineRef.current?.kickGuildMember(targetId, targetName);
  }, []);
  const handleSetGuildRole = useCallback(
    (targetId: string, targetName: string | undefined, role: 'vice_leader' | 'member') => {
      engineRef.current?.setGuildMemberRole(targetId, targetName, role);
    },
    [],
  );
  const handleLevelUpGuild = useCallback(() => {
    engineRef.current?.levelUpGuild();
  }, []);
  const handleAddFriend = useCallback((player: RemotePlayerSummary) => {
    engineRef.current?.addFriend(player);
    const activeUser = auth.currentUser;
    if (!activeUser) return;
    void activeUser
      .getIdToken()
      .then(async (idToken) => {
        const res = await sendXverFriendRequest(idToken, {
          targetUid: player.uid || player.id,
          targetId: player.id,
          targetName: player.name,
          fromUid: activeUser.uid,
          fromSlotId: selectedSlotIdRef.current ?? undefined,
          fromName: playerSaveRef.current?.displayName,
        });
        if (res.ok && auth.currentUser?.uid === activeUser.uid) {
          const listRes = await fetchXverFriends(idToken);
          if (listRes.ok && auth.currentUser?.uid === activeUser.uid) {
            setXverFriends(listRes.friends);
            setXverFriendsLoadedUid(activeUser.uid);
          }
        }
      })
      .catch(() => undefined);
  }, []);
  const handleRemoveFriend = useCallback((friendId: string) => {
    engineRef.current?.removeFriend(friendId);
  }, []);
  const handleSendFriendChat = useCallback((toId: string, toName: string, text: string) => {
    engineRef.current?.sendFriendChat(toId, toName, text);
  }, []);
  const handleChallengePvp = useCallback(
    (targetId: string, targetName: string) => {
      engineRef.current?.challengePvp(targetId, targetName);
      const activeUser = auth.currentUser;
      if (!activeUser) return;
      const targetUid = resolveTargetUidForSocial(targetId);
      void activeUser
        .getIdToken()
        .then((idToken) =>
          sendXverPvpIntent(idToken, {
            ...(targetUid ? { targetUid } : {}),
            targetId,
            targetName,
            fromUid: activeUser.uid,
            fromSlotId: selectedSlotIdRef.current ?? undefined,
            fromName: playerSaveRef.current?.displayName,
          }),
        )
        .catch(() => undefined);
    },
    [resolveTargetUidForSocial],
  );
  const handleRespondPendingInvite = useCallback((inviteId: string, accept: boolean) => {
    engineRef.current?.respondPendingInvite(inviteId, accept);
  }, []);
  const handleForfeitPvp = useCallback(() => {
    engineRef.current?.forfeitPvp();
  }, []);
  const handleRequestTrade = useCallback(
    (targetId: string, targetName: string) => {
      engineRef.current?.requestTrade(targetId, targetName);
      const activeUser = auth.currentUser;
      if (!activeUser) return;
      const targetUid = resolveTargetUidForSocial(targetId);
      void activeUser
        .getIdToken()
        .then((idToken) =>
          sendXverTradeRequest(idToken, {
            ...(targetUid ? { targetUid } : {}),
            targetId,
            targetName,
            fromUid: activeUser.uid,
            fromSlotId: selectedSlotIdRef.current ?? undefined,
            fromName: playerSaveRef.current?.displayName,
          }),
        )
        .catch(() => undefined);
    },
    [resolveTargetUidForSocial],
  );
  const handleUpdateTradeOffer = useCallback((offer: TradeOfferDraft) => {
    engineRef.current?.updateTradeOffer(offer);
  }, []);
  const handleConfirmTrade = useCallback((version: number, confirm: boolean) => {
    engineRef.current?.confirmTrade(version, confirm);
  }, []);
  const handleCancelTrade = useCallback(() => {
    engineRef.current?.cancelTrade();
  }, []);
  const handleExitDemonDungeon = useCallback(() => {
    engineRef.current?.exitDemonDungeon();
  }, []);
  const handleUiHiddenChange = useCallback((hidden: boolean) => {
    engineRef.current?.setCharacterNameplatesVisible(!hidden);
  }, []);

  const isCurrentUserGm = isSuperGmEmail(user?.email);

  const effectiveHud = useMemo<HudSnapshot>(() => {
    if (!user || xverFriendsLoadedUid !== user.uid) {
      return hud;
    }
    const engineById = new Map<string, FriendEntry>();
    for (const f of hud.friends) {
      engineById.set(f.id, f);
    }
    const mergedFriends: FriendEntry[] = xverFriends.map((xf) => {
      const key = xf.uid || xf.id;
      const engineMatch = engineById.get(key) ?? engineById.get(xf.id);
      const onlineMatch = hud.onlinePlayers.find(
        (p) => p.uid === key || p.id === key || p.id === xf.id,
      );
      return {
        id: key,
        name: xf.name,
        level: xf.level ?? onlineMatch?.level ?? engineMatch?.level ?? 1,
        ...(xf.characterClass || onlineMatch?.characterClass || engineMatch?.characterClass
          ? {
              characterClass:
                xf.characterClass ?? onlineMatch?.characterClass ?? engineMatch?.characterClass,
            }
          : {}),
        addedAt: xf.addedAt ?? engineMatch?.addedAt ?? Date.now(),
        online: Boolean(onlineMatch) || Boolean(xf.online ?? engineMatch?.online),
        ...(xf.mapId ?? onlineMatch?.mapId ?? engineMatch?.mapId
          ? { mapId: xf.mapId ?? onlineMatch?.mapId ?? engineMatch?.mapId }
          : {}),
      };
    });
    return {
      ...hud,
      friends: mergedFriends,
    };
  }, [hud, user, xverFriends, xverFriendsLoadedUid]);

  return (
    <main
      className={
        screen === 'website'
          ? 'relative min-h-screen w-full overflow-x-clip bg-[#071321]'
          : 'relative h-[100dvh] w-screen overflow-hidden select-none bg-[#07090e]'
      }
    >
      {/* Live 3D Three.js Viewport (hidden cleanly while browsing Website portal or Character Select or Maintenance) */}
      <div
        ref={canvasHostRef}
        className={
          screen === 'website' || screen === 'charSelect' || serverStatus === 'OFFLINE'
            ? 'hidden'
            : 'h-full w-full'
        }
        aria-label="พื้นที่เล่นเกม 3D Aetherknight"
      />

      {/* Responsive MMORPG Website Portal Entry */}
      {(screen === 'website' || serverStatus === 'OFFLINE') && (
        <AetherKnightWebsite
          user={user}
          authLoading={authLoading}
          authBusy={authBusy}
          authError={authError}
          playerSave={playerSave}
          portalOverview={portalOverview}
          topupOrders={topupOrders}
          aetherPoints={aetherPoints}
          loadingTopups={loadingTopups}
          serverStatusGate={serverStatus}
          maintenanceModalOpen={maintenanceModalOpen}
          onCloseMaintenanceModal={() => setMaintenanceModalOpen(false)}
          onOpenMaintenanceModal={() => setMaintenanceModalOpen(true)}
          onStartGame={handleLaunchFromWebsite}
          onSignInGoogle={handleSignInGoogle}
          onSignInEmail={handleSignInEmail}
          onRegisterEmail={handleRegisterEmail}
          onResetPassword={handleResetPassword}
          onSignOut={handleSignOut}
          onConfirmTopUp={handleConfirmTopUp}
          onSeedPortalAsAdmin={handleSeedPortalAsAdmin}
          onWipeAllCharactersAsAdmin={handleWipeAllCharactersAsAdmin}
          characterSlots={Object.values(characterSlots).filter((s): s is PlayerSaveData => Boolean(s))}
          onRedeemCodeSuccess={handleRedeemCodeSuccess}
          pendingWorkerRewards={pendingWorkerRewards}
          onClaimWorkerRewards={handleClaimWorkerRewards}
          onRefreshWorkerRewards={handleRefreshWorkerRewards}
        />
      )}

      {/* Pre-Login Patch Gate -> Member Login -> Auto-Load Save Entry Screen */}
      {screen === 'launcher' && serverStatus !== 'OFFLINE' && (
        <HomeScreen
          user={user}
          authLoading={authLoading}
          authBusy={authBusy}
          authError={authError}
          authDomainStatus={authDomainStatus}
          serverStatus={serverStatus}
          saveStatus={saveStatus}
          lastSavedAt={lastSavedAt}
          saveErrorMessage={saveErrorMessage}
          mapData={mapData}
          mapSource={mapSource}
          preloadPct={preloadPct}
          preloadLabel={preloadLabel}
          preloadLoadedMb={preloadLoadedMb}
          preloadTotalMb={preloadTotalMb}
          patchTelemetry={patchTelemetry}
          bootError={bootError}
          onRetryBoot={handleRetryBoot}
          onForceRepatch={handleForceRepatch}
          engineReady={engineReady}
          cloudSettled={Boolean(user && cloudLoadSettledUid === user.uid)}
          isReady={
            serverStatus === 'ONLINE' &&
            Boolean(user) &&
            engineReady &&
            !mapPreparing &&
            cloudLoadSettledUid === user?.uid
          }
          mapPreparing={mapPreparing}
          playerSave={playerSave}
          onSignInGoogle={() => void handleSignInGoogle()}
          onSignInEmail={(email, pw) => void handleSignInEmail(email, pw)}
          onRegisterEmail={(email, pw, name) => void handleRegisterEmail(email, pw, name)}
          onResetPassword={handleResetPassword}
          onSignOut={() => void handleSignOut()}
          onSyncSaveNow={() => void handleSyncSaveNow()}
          onPublishMap={() => void handlePublishMap()}
          publishingMap={publishingMap}
          publishResult={publishResult}
          onStartGame={handleStartGame}
          onBackToWebsite={handleBackToWebsite}
        />
      )}

      {/* 4-Slot 3D Character Selection & Creation Screen */}
      {screen === 'charSelect' && serverStatus !== 'OFFLINE' && user && (
        <Suspense fallback={<div className="fixed inset-0 z-30 bg-[#090b10]" />}>
          <CharacterSelectScreen
            user={user}
            slots={characterSlots}
            selectedSlotId={selectedSlotId}
            busy={charSelectBusy || mapPreparing}
            cloudError={saveStatus === 'error' ? saveErrorMessage : null}
            onRetrySync={() => void handleSyncSaveNow()}
            onSelectSlot={handleSelectCharacterSlot}
            onEnterWorld={(slotId) => void handleEnterWorldFromSlot(slotId)}
            onCreateCharacter={handleCreateCharacterInSlot}
            onDeleteCharacter={handleDeleteCharacterInSlot}
            onSignOut={() => void handleSignOut()}
          />
        </Suspense>
      )}

      {/* Active In-Game HUD + Map Loading Overlay */}
      {screen === 'playing' && serverStatus !== 'OFFLINE' && (
        <Suspense fallback={<div className="fixed inset-0 z-30 bg-[#090b10]" />}>
          <GameHUD
          hud={effectiveHud}
          playerName={playerSave?.displayName || ''}
          chatMessages={chatMessages}
          cameraPreset={cameraPreset}
          atmosphere={atmosphere}
          armorEquipped={hud.armorEquipped}
          muted={muted}
          isFullscreen={isFullscreen}
          entryPromptOpen={entryPromptOpen}
          portalTransition={portalTransition}
          settings={settings}
          onSettingsChange={handleSettingsChange}
          onEnterLandscapeFullscreen={enterLandscapeFullscreen}
          onDismissEntryPrompt={handleDismissEntryPrompt}
          onUsePortal={(portal) => {
            void handlePortalWarp(portal);
          }}
          onExitDungeon={handleExitDemonDungeon}
          onJoystickMove={handleJoystickMove}
          onPunch={handlePunch}
          onJump={handleJump}
          onSlide={handleSlide}
          onToggleTransform={handleToggleTransform}
          onSkillTrigger={handleSkillTrigger}
          onSkillTriggerById={handleSkillTriggerById}
          skillHotbars={hud.skillHotbars}
          onSkillBarSlotTrigger={handleSkillBarSlotTrigger}
          onAssignHotbarSlot={handleAssignHotbarSlot}
          onSwapHotbarSlots={handleSwapHotbarSlots}
          onResetSkillHotbars={handleResetSkillHotbars}
          onToggleAutoHunt={handleToggleAutoHunt}
          onSetAutoHuntConfig={handleSetAutoHuntConfig}
          onToggleCombo={handleToggleCombo}
          onRegisterComboCursorProvider={handleRegisterComboCursorProvider}
          onComboEdgeExpired={handleComboEdgeExpired}
          onDebugSkillTrigger={handleDebugSkillTrigger}
          onDebugAllSkillsCombo={handleDebugAllSkillsCombo}
          onUseHpPotion={handleUseHpPotion}
          onUseDivineElixir={handleUseDivineElixir}
          onSendChat={handleSendChat}
          onCameraPresetChange={handleCameraPresetChange}
          onZoomStep={handleZoomStep}
          onSetZoom={handleSetZoom}
          onToggleFullscreen={toggleFullscreen}
          onAtmosphereChange={handleAtmosphereChange}
          onToggleArmor={handleToggleArmor}
          onUseItem={handleUseItem}
          onEquipArmorSet={handleEquipArmorSet}
          onEquipGearPiece={handleEquipGearPiece}
          onAllocateStat={(stat: StatKey, amount = 1) => {
            if (engineRef.current?.allocateStatPoint(stat, amount)) {
              void flushPlayerProgress(false);
            }
          }}
          onResetStats={() => {
            if (engineRef.current?.resetAllocatedStats()) {
              void flushPlayerProgress(false);
            }
          }}
          onBuyShopItem={handleBuyShopItem}
          onBuyCashShopItem={handleBuyCashShopItem}
          onBuyCashWarpScrolls={handleBuyCashWarpScrolls}
          onBuyCashUtilityScroll={handleBuyCashUtilityScroll}
          onBuyGeneralUtilityScroll={handleBuyGeneralUtilityScroll}
          onUseOptionResetScroll={handleUseOptionResetScroll}
          onUseStatResetScroll={handleUseStatResetScroll}
          onSaveLocationScroll={handleSaveLocationScroll}
          onDeleteSavedLocation={handleDeleteSavedLocation}
          onWarpToSavedLocation={handleWarpToSavedLocation}
          onSealGearOptionsScroll={handleSealGearOptionsScroll}
          onApplySealedOptionsScroll={handleApplySealedOptionsScroll}
          onWarpScrollSelect={handleWarpScrollDestination}
          openWorldMapCounter={worldMapOpenCounter}
          getMinimapObstacles={handleGetMinimapObstacles}
          currentMapId={activeMapId}
          onBuyShopGear={handleBuyShopGear}
          onSellInventoryItem={handleSellInventoryItem}
          onSellInventoryItemsBatch={handleSellInventoryItemsBatch}
          onAutoEquipBestGear={handleAutoEquipBestGear}
          onOpenBlacksmith={handleOpenBlacksmith}
          openShopCounter={shopOpenCounter}
          onOpenShop={handleOpenShop}
          openSkillMasterCounter={skillMasterOpenCounter}
          onLearnSkill={handleLearnSkill}
          openVillageChiefCounter={villageChiefOpenCounter}
          openWarpScrollCounter={warpScrollOpenCounter}
          onOpenNpcDialogue={handleOpenNpcDialogue}
          onOpenStoryCodex={() => {
            setActiveNpcDialogue(null);
            setActiveCutsceneId(null);
            setStoryCodexOpen(true);
            engineRef.current?.setPaused(true);
          }}
          onAcceptStoryQuest={(questId) => {
            engineRef.current?.acceptStoryQuestAction(questId);
          }}
          onCompleteStoryQuest={(questId) => {
            engineRef.current?.completeStoryQuestAction(questId);
            void flushPlayerProgress(true);
          }}
          onOpenCutsceneReplay={(cutsceneId) => {
            setActiveNpcDialogue(null);
            setStoryCodexOpen(false);
            setActiveCutsceneId(cutsceneId);
            engineRef.current?.setPaused(true);
          }}
          onAcceptTransformQuest={handleAcceptTransformQuest}
          onCompleteTransformQuest={handleCompleteTransformQuest}
          onStartMining={handleStartMining}
          onToggleAutoMining={handleToggleAutoMining}
          onToggleMute={handleToggleMute}
          onSwitchCharacter={() => void handleSwitchCharacter()}
          onSwitchAccount={handleSwitchAccount}
          onUiHiddenChange={handleUiHiddenChange}
          onRespawn={handleRespawn}
          onDungeonRestart={handleDungeonRestart}
          onDungeonRevive={handleDungeonRevive}
          onSetGrassCullDistance={handleSetGrassCullDistance}
          onSetGrassLodDistance={handleSetGrassLodDistance}
          onSetGrassEnabled={handleSetGrassEnabled}
          isGmAccount={isCurrentUserGm}
          onGmAddLevels={handleGmAddLevels}
          onGmSetLevel={handleGmSetLevel}
          onGmAddGold={handleGmAddGold}
          onGmAddCash={handleGmAddCash}
          onGmSpawnAllItems={handleGmSpawnAllItems}
          onGmSpawnItem={handleGmSpawnItem}
          onGmMaxUpgrades={handleGmMaxUpgrades}
          onSelectPlayerTarget={handleSelectPlayerTarget}
          onSelectPlayerById={handleSelectPlayerById}
          onSelectPlayerByName={handleSelectPlayerByName}
          onClearPlayerTarget={handleClearPlayerTarget}
          onInviteParty={handleInviteParty}
          onLeaveParty={handleLeaveParty}
          onKickPartyMember={handleKickPartyMember}
          onDisbandParty={handleDisbandParty}
          onCreateGuild={handleCreateGuild}
          onInviteGuild={handleInviteGuild}
          onLeaveGuild={handleLeaveGuild}
          onDisbandGuild={handleDisbandGuild}
          onKickGuildMember={handleKickGuildMember}
          onSetGuildRole={handleSetGuildRole}
          onLevelUpGuild={handleLevelUpGuild}
          onAddFriend={handleAddFriend}
          onRemoveFriend={handleRemoveFriend}
          onSendFriendChat={handleSendFriendChat}
          onChallengePvp={handleChallengePvp}
          onRespondPendingInvite={handleRespondPendingInvite}
          onForfeitPvp={handleForfeitPvp}
          onRequestTrade={handleRequestTrade}
          onUpdateTradeOffer={handleUpdateTradeOffer}
          onConfirmTrade={handleConfirmTrade}
          onCancelTrade={handleCancelTrade}
          pendingRewards={pendingRewards}
          claimingRewardId={claimingRewardId}
          onClaimReward={handleClaimReward}
          onRefreshPendingRewards={handleRefreshPendingRewards}
          onStartQuestAutoWalk={handleStartQuestAutoWalk}
          onStopQuestAutoWalk={handleStopQuestAutoWalk}
          cloudFallbackNotice={cloudFallbackNotice}
          onManualSave={handleSyncSaveNow}
          redeemUser={user}
          playerSave={playerSave}
          characterSlots={Object.values(characterSlots).filter((s): s is PlayerSaveData => Boolean(s))}
          onRedeemCodeSuccess={handleRedeemCodeSuccess}
          />
        </Suspense>
      )}

      {/* Blacksmith NPC Dialog: Stone Extraction & Side-by-Side Bag + +15 Upgrade UI */}
      {screen === 'playing' && blacksmithOpen && (
        <Suspense fallback={null}>
          <BlacksmithModal
            inventory={hud.inventory}
            equippedGear={hud.equippedGear}
            characterClass={hud.characterClass}
            onClose={handleCloseBlacksmith}
            onExtractStones={handleExtractStones}
            onUpgradeGear={handleUpgradeGear}
            onAwakenGear={handleAwakenGear}
          />
        </Suspense>
      )}

      {/* 5-NPC Story Quest Dialogue Modal */}
      {screen === 'playing' && activeNpcDialogue && (
        <Suspense fallback={null}>
          <NpcQuestModal
            npcId={activeNpcDialogue}
            playerLevel={hud.playerLevel}
            warpScrolls={hud.inventory.magicScrolls ?? 0}
            currentMapId={activeMapId}
            playerNearNpc={engineRef.current?.isNearStoryNpc(activeNpcDialogue) ?? false}
            questState={hud.storyQuestState}
            onAcceptQuest={(questId) => {
              engineRef.current?.acceptStoryQuestAction(questId);
            }}
            onCompleteQuest={(questId) => {
              engineRef.current?.completeStoryQuestAction(questId);
            }}
            onNavigateToTarget={(quest) => {
              handleCloseNpcDialogue();
              engineRef.current?.startStoryQuestAutoWalk(quest);
            }}
            onOpenWarpScroll={() => {
              handleCloseNpcDialogue();
              setWarpScrollOpenCounter((n) => n + 1);
            }}
            onOpenCutsceneReplay={(cutsceneId) => {
              setActiveNpcDialogue(null);
              setStoryCodexOpen(false);
              setActiveCutsceneId(cutsceneId);
              engineRef.current?.setPaused(true);
            }}
            originalFunctionLabel={
              activeNpcDialogue === 'blacksmith'
                ? 'เปิดโรงตีเหล็ก (ตีบวก/สกัดหิน)'
                : activeNpcDialogue === 'shopkeeper'
                  ? 'เปิดร้านขายของจิปาถะ'
                  : activeNpcDialogue === 'skill_master'
                    ? 'เรียนรู้สกิล'
                    : activeNpcDialogue === 'village_chief'
                      ? 'กิลด์ & เควสแปลงร่าง Lv.30'
                      : 'เปิดคำภีวาป (1 ใบ/ครั้ง)'
            }
            onOpenOriginalFunction={() => {
              const target = activeNpcDialogue;
              handleCloseNpcDialogue();
              if (target === 'blacksmith') handleOpenBlacksmith();
              else if (target === 'shopkeeper') handleOpenShop();
              else if (target === 'skill_master') setSkillMasterOpenCounter((n) => n + 1);
              else if (target === 'village_chief') setVillageChiefOpenCounter((n) => n + 1);
              else if (target === 'guard') setWarpScrollOpenCounter((n) => n + 1);
            }}
            onClose={handleCloseNpcDialogue}
          />
        </Suspense>
      )}

      {/* 9-Scene Story Cutscene Playback & Codex Replay Modal */}
      {screen === 'playing' && (activeCutsceneId || storyCodexOpen) && (
        <Suspense fallback={null}>
          <StoryCutsceneModal
            mode={storyCodexOpen ? 'codex' : 'play'}
            scene={activeCutsceneId ? getStoryCutsceneById(activeCutsceneId) : null}
            seenCutscenes={hud.storyQuestState.seenCutscenes}
            unlockedCutsceneIds={getUnlockedCutsceneIds(hud.storyQuestState.completedQuestIds)}
            onFinished={(sceneId) => {
              engineRef.current?.markStoryCutsceneSeenAction(sceneId);
            }}
            onClose={() => {
              if (activeCutsceneId) {
                engineRef.current?.markStoryCutsceneSeenAction(activeCutsceneId);
              }
              setActiveCutsceneId(null);
              setStoryCodexOpen(false);
              engineRef.current?.setPaused(false);
            }}
          />
        </Suspense>
      )}

      {/* Forced Fullscreen Landscape Lock Overlay after Login */}
      {portraitBlocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="กรุณาหมุนหน้าจอเป็นแนวนอน"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-stone-950/95 px-6 text-center text-amber-100"
        >
          <div className="mb-4 flex items-center justify-center gap-3 text-amber-300">
            <Smartphone className="h-12 w-12 -rotate-90 drop-shadow-[0_0_16px_rgba(251,191,36,0.45)]" />
            <RotateCw className="h-8 w-8 animate-spin" style={{ animationDuration: '3.2s' }} />
          </div>
          <h2 className="font-display text-lg font-extrabold tracking-wide text-amber-200">
            กรุณาหมุนหน้าจอเป็นแนวนอน
          </h2>
          <p className="mt-2 max-w-xs text-xs leading-relaxed text-amber-100/80">
            เพื่อประสบการณ์การเล่นเต็มจอที่คมชัดและควบคุมสกิลได้ครบถ้วน กรุณาหมุนอุปกรณ์เป็นแนวนอนหรือแตะปุ่มด้านล่าง
          </p>
          <button
            type="button"
            onClick={() => void requestLandscapeFullscreenAuto()}
            className="knight-btn knight-ornate-btn knight-ornate-btn-active mt-5 inline-flex items-center gap-2 rounded-lg px-6 py-2.5 text-xs font-extrabold text-amber-50"
          >
            <RotateCw className="h-4 w-4 text-amber-300" />
            <span>เข้าสู่โหมดแนวนอนเต็มจอ</span>
          </button>
        </div>
      )}
      {/* Real-time Live Patch Update Notice (appears only if a new build publishes while actively playing) */}
      {livePatchAvailable && screen === 'playing' && !portraitBlocked && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-2 z-[90] flex -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-300/80 bg-stone-950/92 px-3.5 py-1.5 text-[11px] font-bold text-emerald-100 shadow-[0_8px_24px_rgba(0,0,0,0.75)]"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" aria-hidden="true" />
          <span className="whitespace-nowrap">พบแพทช์ใหม่ · อัพเดทเพิ่มแบบไม่ล้างแคช</span>
          <button
            type="button"
            onClick={() => applyLivePatchReload()}
            className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10.5px] font-extrabold text-stone-950 hover:bg-emerald-400"
          >
            อัพเดทเลย
          </button>
        </div>
      )}
      {/* Translucent floating window prompting first-time players to download remaining game patches in the background */}
      <BackgroundPatchWidget
        enabled={screen === 'playing' && !portraitBlocked}
        offsetForLivePatch={livePatchAvailable}
      />
      {/* 3-Second Countdown Overlay when switching character or account while playing */}
      {exitCountdown && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={exitCountdown.mode === 'switchCharacter' ? 'กำลังเปลี่ยนตัวละคร' : 'กำลังสลับบัญชี'}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-stone-950/75 px-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-xs rounded-2xl border border-amber-400/60 bg-gradient-to-b from-stone-900/95 to-stone-950/95 px-6 py-5 text-center text-amber-100 shadow-[0_18px_50px_rgba(0,0,0,0.85),0_0_24px_rgba(245,158,11,0.2)]">
            <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-full border border-amber-300/40 bg-amber-500/15 text-amber-300">
              {exitCountdown.mode === 'switchCharacter' ? (
                <Users className="h-5 w-5" aria-hidden="true" />
              ) : (
                <LogOut className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <h2 className="font-display text-base font-extrabold tracking-wide text-amber-200">
              {exitCountdown.mode === 'switchCharacter' ? 'กำลังเปลี่ยนตัวละคร' : 'กำลังสลับบัญชี'}
            </h2>
            <p className="mt-1 text-[11px] text-amber-100/75">
              รอสักครู่เพื่อให้ระบบบันทึกข้อมูลอย่างถูกต้อง
            </p>

            <div className="my-4 flex flex-col items-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-300/75 bg-stone-950/90 shadow-[0_0_24px_rgba(251,191,36,0.35)]">
                <span className="font-display text-5xl font-black leading-none text-amber-200 tabular-nums">
                  {exitCountdown.secondsLeft}
                </span>
              </div>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-stone-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-emerald-400 transition-all duration-700 ease-linear"
                  style={{ width: `${Math.min(100, Math.max(0, ((3 - exitCountdown.secondsLeft) / 3) * 100))}%` }}
                />
              </div>
            </div>

            <div className="mb-4 flex items-center justify-center gap-1.5 text-[11.5px] font-bold">
              {exitCountdown.saveState === 'saving' && (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" aria-hidden="true" />
                  <span className="text-amber-200">กำลังบันทึกข้อมูลตัวละคร...</span>
                </>
              )}
              {exitCountdown.saveState === 'saved' && (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-300">บันทึกข้อมูลเรียบร้อยแล้ว</span>
                </>
              )}
              {exitCountdown.saveState === 'error' && (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span className="text-amber-300">ซิงค์คลาวด์ไม่สำเร็จ (สำรองในเครื่องแล้ว)</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={cancelExitCountdown}
              disabled={exitCountdown.secondsLeft === 0}
              className="knight-btn knight-ornate-btn w-full rounded-lg px-4 py-2 text-xs font-extrabold text-amber-100 disabled:opacity-50"
            >
              ยกเลิก
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
