import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ArrowProjectileManager } from './arrows';
import { ClassSlideVfxSystem } from './slideVfx';
import { DamageNumbers3DManager } from './damageNumbers3d';
import { vfxLightPool } from './vfxLightPool';
import {
  resolveFirstCharacterClassId,
  toPlayableCharacterClass,
} from '../firebase/xverCharacterApi';
import {
  type BgmKey,
  getMonsterDeathSfxKey,
  playBgm,
  playSfx,
  SoundFX,
  soundManager,
} from './audio';
import {
  ArticulatedCharacter,
  type CharacterLocomotionState,
  type SkillEvent,
  type WeaponMode,
} from './character';
import {
  ensureCharacterSliceLoaded,
  getCharacterPreloadUrls,
  getCharacterUrlsForAppearance,
  preloadCharacterGlbModels,
} from './character/glbModels';
import {
  ASSASSIN_WOLF_CLAW_COMBO,
  getAssassinSkillDef,
} from './assassinSkillConfig.js';
import {
  playAssassinDaggerAttack,
  playAssassinSkillSoundById,
  playWolfClawSound,
  playWolfTransformSound,
} from './assassinSound';
import { ARCHER_VFX_PALETTE, getArcherSkillConfig } from './archerSkillConfig.js';
import { ArcherWindVfxPool } from './archerWindVfxPool';
import {
  StormPhoenixVfxPlayer,
  type PlayStormPhoenixOptions,
  type StormPhoenixHitEvent,
} from './stormPhoenixVfx';
import {
  ElfLv40VfxPlayer,
  type PlayElfLv40Options,
  type ElfLv40HitEvent,
} from './elfLv40Vfx';
import {
  ElfLv35ArrowRainVfxPlayer,
  type PlayArrowRainOptions,
  type ArrowRainHitEvent,
} from './elfLv35ArrowRainVfx';
import {
  MageLv35AbyssalVfxPlayer,
  MAGE_LV35_SHEET_URL,
  type PlayMageLv35Options,
  type MageLv35HitEvent,
} from './mageLv35AbyssalVfx';
import {
  MageLv40SpearVfxPlayer,
  MAGE_LV40_SHEET_URL,
  MAGE_LV40_SPEAR_ART_URL,
  type PlayMageLv40Options,
  type MageLv40HitEvent,
} from './mageLv40SpearVfx';
import {
  MageLv50AstralVfxPlayer,
  MAGE_LV50_SHEET_URL,
  type PlayMageLv50Options,
  type MageLv50HitEvent,
} from './mageLv50AstralVfx';
import { preloadMageSheetUrls } from './mageVfxShared';
import {
  KnightLv35CrossVfxPlayer,
  KNIGHT_LV35_SHEET_URL,
  type PlayKnightLv35Options,
  type KnightLv35HitEvent,
} from './knightLv35CrossVfx';
import {
  KnightLv40ThrownSwordVfxPlayer,
  KNIGHT_LV40_SHEET_URL,
  type PlayKnightLv40Options,
  type KnightLv40HitEvent,
} from './knightLv40ThrownSwordVfx';
import {
  KnightLv50LightningDanceVfxPlayer,
  KNIGHT_LV50_SHEET_URL,
  type PlayKnightLv50Options,
  type KnightLv50HitEvent,
} from './knightLv50LightningDanceVfx';
import {
  AssassinLv35VfxPlayer,
  type PlayAssassinLv35Options,
  type AssassinLv35HitEvent,
} from './assassinLv35Vfx';
import {
  AssassinLv40VfxPlayer,
  type PlayAssassinLv40Options,
  type AssassinLv40HitEvent,
} from './assassinLv40Vfx';
import {
  AssassinLv50VfxPlayer,
  type PlayAssassinLv50Options,
  type AssassinLv50HitEvent,
} from './assassinLv50Vfx';
import { preloadAssassinHighSkillTextures } from './assassinVfxShared';
import { playMageHitImpactSound, playMageSkillSoundById, playMageSound } from './mageSound';
import { SkillVFXManager, type SkillKitId, type SkillSlot } from './skills';
import {
  clampPointToIceValleyWalkable,
  createInstancedGrassField,
  createTerrainMesh,
  getGroundSurfaceType,
  getHeavenForestWaterInfo,
  HF_DEEP_WATER_DEPTH,
  isOnHeavenForestBridge,
  type GrassTelemetry,
} from './terrain';
import { createProceduralTextures, createProceduralTexturesAsync, type ProceduralTexturePack } from './textures';
import { createFantasyWorld, createFantasyWorldAsync, type FantasyWorld } from './world';
import { preloadPharaohWorldModels } from './world/pharaohModels';
import { preloadTreeGlbModel } from './world/treeModel';
import {
  DemonMonster,
  isPointInsidePortalSafeZone,
  type MonsterAttackEvent,
  type MonsterKind,
  PORTAL_SAFE_ZONE_RADIUS,
} from './monster';
import {
  DEMON_DUNGEON_BOSS_CONFIG,
  DEMON_DUNGEON_CHEST_TIME_SEC,
  DEMON_DUNGEON_ENTRANCE_IN_CAVE,
  DEMON_DUNGEON_GATES,
  DEMON_DUNGEON_LOOT_TIME_SEC,
  DEMON_DUNGEON_MAP_ID,
  DEMON_DUNGEON_PLAYER_SPAWN,
  DEMON_DUNGEON_ROOM_WAVES,
  DEMON_DUNGEON_TIME_LIMIT_SEC,
  DEMON_DUNGEON_TIMEOUT_RETURN_SEC,
  clampPointToDemonDungeonWalkable,
  getDemonDungeonRoomAt,
} from './demonDungeonConfig';
import { DemonDungeonChest } from './world/dungeonChest';
import { DemonDungeonFloorGuide } from './world/dungeonGuide';
import { BossSkillVfxManager } from './bossSkillVfx';
import {
  getMonsterGlbFilesForMap,
  preloadAllMonsterGlbModels,
  preloadMonsterGlbModelsForMap,
  retainOnlyMonsterGlbFiles,
} from './monsterGlbModels';
import { MonsterProjectileManager } from './monsterProjectiles';
import { PHARAOH_BOSS_CONFIG } from './pharaohSpawnConfig';
import {
  OPT_SCRATCH_V3_A,
  OPT_SCRATCH_V3_B,
  applyOptimalTextureAnisotropy,
  computeOptimalDpr,
  ensureFrustumCullingAndBounds,
  getOptimalShadowMapSize,
  getShadowUpdateInterval,
  shouldUpdateActorAtDistance,
} from './performanceOptimizer';
import { MAX_GOLD } from '../shared/gold';
import {
  ALL_DEFAULT_MAPS,
  type CharacterClass,
  type CharacterSlotId,
  DEFAULT_WORLD_MAP,
  DEMON_CAVE_MAP_ID,
  GHOST_WASTELAND_MAP_ID,
  HEAVEN_FOREST_MAP_ID,
  ICE_VALLEY_MAP_ID,
  PHARAOH_TEMPLE_MAP_ID,
  type PlayerSaveData,
  type PortalDef,
  type TransformQuestStatus,
  VILLAGE_MAP_ID,
  VILLAGE_PLAZA_CENTER,
  VILLAGE_PLAZA_SPAWN,
  VILLAGE_PLAZA_SPAWN_RADIUS,
  type WorldMapData,
} from './mapData';
import {
  BUFF_RENEW_BLINK_THRESHOLD_SEC,
  getDefaultLearnedSkills,
  getSkillById,
  getSkillsForClassAndForm,
} from './skillConfig';
import {
  DEFAULT_GAME_SETTINGS,
  type GameSettings,
  getDefaultSkillHotbars,
  HOTBAR_LAYOUT_VERSION,
  isMobileDevice,
  isSaveDataMode,
  type AutoHuntSkillOrderMode,
  type PlayerPreferences,
  type QualityLevel,
  sanitizeSkillHotbars,
  scheduleIdleTasks,
  shouldUseLowMemoryAssetMode,
  type SkillHotbarsConfig,
} from './settings';
import { fromHotbarItemKey, isHotbarItemKey } from './hotbar';
import {
  type AllocatedStats,
  type ArmorPlus15PieceFlags,
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  AWAKEN_GOLD_COST,
  AWAKEN_MIN_UPGRADE_LEVEL,
  calculatePlayerDamage,
  cloneGearSpecialOptionsList,
  computePlayerStats,
  rollMonsterHit,
  createGearInstanceId,
  createInitialGearItems,
  createInitialPieceCounts,
  createInitialUpgradeLevels,
  createStarterEquippedGear,
  DEFAULT_ALLOCATED_STATS,
  DEFAULT_EQUIPPED_GEAR,
  type EquippedGearMap,
  formatSpecialOptionTh,
  GEAR_PIECE_ORDER,
  type GearPieceCounts,
  type GearPieceInstance,
  type GearPieceSlot,
  type GearSlotTier,
  type GearSpecialOption,
  type GearUpgradeLevels,
  getActiveWeaponUpgradeTier,
  getArmorPlus15PieceFlags,
  getArmorSetButterflyTier,
  getArmorSetUpgradeLevel,
  getAvailableStatPoints,
  getClassPrimaryWeaponSlot,
  getDominantArmorTier,
  getSpecialOptionsSignature,
  getXpRequiredForLevel,
  isGearItemExpired,
  LEVEL_MILESTONE_REWARDS,
  makeSpecialOptionKey,
  MAX_PLAYER_LEVEL,
  MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT,
  MAX_UPGRADE_LEVEL,
  normalizeArmorSetTier,
  normalizeGearSlotTier,
  ONE_DAY_MS,
  type PlayerCombatStats,
  compareGearPieceToEquipped,
  reconcileGearInventory,
  type RolledUpgradeStoneKind,
  rollAwakenOptionsForGear,
  rollGearPieceDropForMonsterLevel,
  rollUpgradeAttempt,
  rollUpgradeStoneDrops,
  sanitizeAllocatedStats,
  sanitizeGearSpecialOptions,
  scoreSpecialOptions,
  STARTER_TIMED_WEAPON_REWARD_ID,
  type StatKey,
  TRANSFORM_COOLDOWN_SECONDS,
  TRANSFORM_DURATION_SECONDS,
  TRANSFORM_REVERT_GUARD_SECONDS,
  type UpgradeOutcome,
  type UpgradeStoneType,
  type UpgradeVisualTier,
} from './progression';
import {
  BAG_ITEM_DEFS,
  type BagItemId,
  CASH_POTION_DEFS,
  CASH_POTION_IDS,
  type CashPotionId,
  createEmptyCashPotionsRecord,
  DEFAULT_INVENTORY,
  type InventoryState,
  isCashPotionId,
  makeFullSetBagItemId,
  makeGearPieceItemId,
  parseGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  sanitizeCashPotionsRecord,
  sanitizeSavedActiveBuffs,
  type SavedActiveBuffsState,
  createEmptyUtilityScrollsRecord,
  MAX_SAVED_LOCATIONS,
  sanitizeSavedLocations,
  sanitizeSealedOptionScrolls,
  sanitizeUtilityScrollsRecord,
  type SavedLocationEntry,
  type SealedOptionScrollEntry,
  UTILITY_SCROLL_DEFS,
  UTILITY_SCROLL_IDS,
  type UtilityScrollId,
  SHOP_EQUIPMENT_TIERS,
} from './inventory';
import { BlacksmithNpc, preloadBlacksmithNpcModel } from './blacksmithNpc';
import { preloadVillageGuardModel, VillageGuard } from './villageGuard';
import { preloadVillageNpcModels, VillageNpc } from './villageNpcs';
import { findWalkableQuestPath, type QuestPathPoint } from './questPathfinder';
import {
  getStoryQuestById,
  MAX_TOTAL_EXP_LV100,
  STORY_NPC_POSITIONS,
  type StoryNpcId,
  type StoryQuestDef,
} from './questData';
import {
  acceptStoryQuest as acceptStoryQuestPure,
  buildStoryQuestStorageKey,
  completeStoryQuest as completeStoryQuestPure,
  createDefaultStoryQuestState,
  getActiveStoryQuest,
  getNextAvailableQuest,
  getQuestStatusForNpc,
  getStoryNpcLabel,
  getVisibleSequentialQuests,
  isActiveQuestReadyToTurnIn,
  loadLocalStoryQuestState,
  recordKillForStoryQuest,
  saveLocalStoryQuestState,
  type StoryQuestState,
} from './questEngine';
import { markCutsceneSeen } from './storyCutscenes';
import { MultiplayerClient } from '../network/multiplayerClient';
import { RemotePlayerManager } from './remotePlayers';
import { WorldDropManager } from './worldDrops';
import {
  SOCIAL_REQUEST_TIMEOUT_MS,
  type ChatChannel,
  type ChatMessage,
  type CombatCastAction,
  type CombatCastPayload,
  type DirectChatMessage,
  type FriendEntry,
  type GuildRole,
  type GuildState,
  type NetworkMonsterState,
  type NetworkPlayerState,
  type PartyState,
  type PendingInvite,
  type PvpState,
  type RemotePlayerSummary,
  type ServerToClientMessage,
  type SocialRequestKind,
} from '../shared/multiplayer';
import {
  MAX_GUILD_MEMBERS,
  MAX_GUILD_LEVEL,
  GUILD_STATUS_UNLOCK_LEVEL,
  clampGuildLevel,
  getGuildUpgradeCost,
  normalizeGuildName,
} from '../shared/guildConfig';
import { censorChatMessage, sanitizeSafeCharacterName } from '../shared/moderation';
import {
  createEmptyConsumablesRecord,
  type InventorySyncPayload,
  sanitizeInventorySyncPayload,
  TRADABLE_CONSUMABLES,
  type TradeCompletePayload,
  type TradeOfferDraft,
  type TradeSessionView,
} from '../shared/trade';

export type CameraPreset = 'close' | 'standard' | 'scenic';
export type AtmosphereMode = 'day' | 'twilight';

export const COMBO_COOLDOWN_SECONDS = 10;
export const COMBO_SEARCH_RADIUS_METERS = 10;
export const COMBO_HIT_RESTART_DELAY_MS = 300;
export const MAX_COMBO_RESTART_DELAY_MS = 3400;

export type ComboGrade = 'perfect' | 'great' | 'good' | 'miss';
export type ComboBreakReason = 'miss' | 'no_target';

export interface ComboHudState {
  active: boolean;
  count: number;
  cycleId: number;
  speedPerSec: number;
  searchRadius: number;
  cooldownSec: number;
  maxCooldownSec: number;
  lastGrade: ComboGrade | null;
  lastGradeAt: number;
  lastHitPct: number | null;
  restartDelayMs: number;
  lastSkillId: string | null;
  breakReason: ComboBreakReason | null;
  accuracyBonusPct: number;
  damageBonusPct: number;
  nextSkillId: string | null;
}

export interface FloatingDamagePopup {
  id: number;
  xPct: number;
  yPct: number;
  amount: number;
  isCrit: boolean;
  isPlayerHurt?: boolean;
  isMiss?: boolean;
  createdAt: number;
}

export interface BossHudState {
  alive: boolean;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  nextSpawnSec: number;
  distanceM: number;
}

export interface TargetHudState {
  active: boolean;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  distanceM: number;
  isBoss: boolean;
  kind: MonsterKind;
}

export interface LootDropPopup {
  id: number;
  setTier: ArmorSetTier;
  pieceSlot?: GearPieceSlot;
  upgradePlus?: number;
  specialOptions?: GearSpecialOption[];
  nameTh: string;
  requiredLevel: number;
  createdAt: number;
}

export interface PerfSnapshot {
  fps: number;
  frameMs: number;
  renderPassMs: number;
  gpuMs: number | null;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  shadowMapRes: number;
  shadowsEnabled: boolean;
  lightsCount: number;
  dpr: number;
  grass: GrassTelemetry;
}

export interface MiningHudState {
  nearbyOreId: string | null;
  nearbyOreName: string | null;
  active: boolean;
  autoMode: boolean;
  progress: number;
  durationSec: number;
  hasActiveGlove: boolean;
  gloveDurability: number;
  toast: string | null;
}

export interface ExtractStonesResult {
  ok: boolean;
  attempted: number;
  succeeded: number;
  failed: number;
  message: string;
}

export interface UpgradeGearResult {
  ok: boolean;
  outcome?: UpgradeOutcome;
  prevLevel?: number;
  nextLevel?: number;
  destroyed?: boolean;
  gearUid?: string;
  message: string;
}

export interface AwakenGearResult {
  ok: boolean;
  gearUid?: string;
  options?: GearSpecialOption[];
  message: string;
}

export interface HudSnapshot {
  locomotion: CharacterLocomotionState;
  speedMps: number;
  manaHits: number;
  monstersSlain: number;
  bossesSlain: number;
  highestDamage: number;
  playerHp: number;
  playerMaxHp: number;
  playerLevel: number;
  playerExp: number;
  playerExpToNext: number;
  playerAtk: number;
  playerPhysicalAtk: number;
  playerMagicAtk: number;
  playerDamageType: 'physical' | 'magic';
  playerAttackSpeedMult: number;
  playerDef: number;
  playerAccuracy: number;
  playerDodge: number;
  allocatedStats: AllocatedStats;
  availableStatPoints: number;
  effectiveStr: number;
  effectiveAgi: number;
  effectiveInt: number;
  effectiveVit: number;
  critChance: number;
  critMultiplier: number;
  skillDamageBonus: number;
  lifestealPct: number;
  levelUpFlash: boolean;
  zoomMultiplier: number;
  boss: BossHudState;
  lockedTarget: TargetHudState;
  hasLockedTarget: boolean;
  autoAttackActive: boolean;
  damagePopups: FloatingDamagePopup[];
  hurtFlash: number;
  comboStep: number;
  weaponMode: WeaponMode;
  armorEquipped: boolean;
  equippedSet: ArmorSetTier;
  equippedGear: EquippedGearMap;
  weaponUpgradeTier: UpgradeVisualTier;
  armorButterflyTier: UpgradeVisualTier;
  armorPlus15Pieces: ArmorPlus15PieceFlags;
  recentLootPopup: LootDropPopup | null;
  isAirborne: boolean;
  isSliding: boolean;
  slideCooldownSec: number;
  slideMaxCooldownSec: number;
  isPlunging: boolean;
  isTransformed: boolean;
  isTransforming: boolean;
  transformRemainingSec: number;
  transformCooldownSec: number;
  transformMaxCooldownSec: number;
  transformUnlocked: boolean;
  transformQuestStatus: TransformQuestStatus;
  transformQuestKills: number;
  isDead: boolean;
  canRespawn: boolean;
  inDungeon: boolean;
  dungeonReviveCost: number;
  dungeonRevivesUsed: number;
  dungeonMaxRevives: number;
  coords: { x: number; z: number };
  skillKit: SkillKitId;
  skillCooldowns: [number, number, number, number];
  skillMaxCooldowns: [number, number, number, number];
  activeSkillActive: boolean;
  hpPotionCooldown: number;
  hpPotionMaxCooldown: number;
  hpPotionHotRemaining: number;
  divineElixirCooldown: number;
  divineElixirMaxCooldown: number;
  divineElixirHotRemaining: number;
  currentMapId: string;
  currentMapName: string;
  templeFloor: { floor: number; label: string; hint: string } | null;
  demonDungeonHud: {
    active: boolean;
    roomNumber: number;
    totalRooms: number;
    roomName: string;
    objective: string;
    remainingSec: number;
    timeLimitSec: number;
    clearedGuardians: number;
    totalGuardians: number;
    roomWave: number;
    roomTotalWaves: number;
    roomAlive: number;
    roomWaveSize: number;
    roomCleared: boolean;
    status: 'running' | 'chest' | 'loot' | 'victory' | 'timeout';
    clearTimeSec: number;
    returnCountdownSec: number;
    chestHp?: number;
    chestMaxHp?: number;
  } | null;
  dungeonWaveBanner: {
    id: number;
    title: string;
    subtitle: string;
    tone: 'wave' | 'boss' | 'phase' | 'clear';
  } | null;
  gmAnnouncement: {
    id: string;
    text: string;
    expiresAt: number;
  } | null;
  nearbyPortal: PortalDef | null;
  nearbyBlacksmith: boolean;
  nearbyShopNpc: boolean;
  nearbySkillMaster: boolean;
  nearbyVillageChief: boolean;
  nearbyGuard: boolean;
  storyQuestState: StoryQuestState;
  characterClass: CharacterClass;
  learnedSkills: string[];
  skillHotbars: SkillHotbarsConfig;
  skillCooldownsById: Record<string, number>;
  vfxQuality: QualityLevel;
  mining: MiningHudState;
  inventory: InventoryState;
  claimedLevelRewards: number[];
  onlineCount: number;
  wsConnected: boolean;
  pingMs: number | null;
  selfNetId: string | null;
  selectedPlayerTarget: RemotePlayerSummary | null;
  onlinePlayers: RemotePlayerSummary[];
  party: PartyState | null;
  guild: GuildState | null;
  friends: FriendEntry[];
  pendingInvites: PendingInvite[];
  pvp: PvpState;
  activeTrade: TradeSessionView | null;
  directChats: Record<string, DirectChatMessage[]>;
  socialToast: { id: number; ok: boolean; text: string } | null;
  perf: PerfSnapshot;
  activeBuffs: ActiveBuffHudItem[];
  autoHunt: AutoHuntHudState;
  combo: ComboHudState;
  minimap: MinimapHudState;
  questAutoWalk: QuestAutoWalkHudState;
}

export type QuestAutoWalkTargetKind =
  | 'transform_quest'
  | 'village_chief'
  | 'quest_slayer_15'
  | 'quest_conqueror_25'
  | 'quest_boss_3'
  | 'quest_level_20'
  | 'story_quest';

export interface QuestAutoWalkHudState {
  active: boolean;
  targetKind: QuestAutoWalkTargetKind | null;
  targetLabel: string;
  distanceM: number;
  crossMap: boolean;
}

export interface ActiveBuffHudItem {
  skillId: string;
  tier: 'lv5' | 'lv45' | 'cash' | 'transform';
  name: string;
  nameTh: string;
  descTh?: string;
  icon: string;
  remainingSec: number;
  maxDurationSec: number;
  classId: CharacterClass | 'cash';
}

export interface AutoHuntHudState {
  enabled: boolean;
  settingsOpen: boolean;
  radius: number; // 5..15 meters
  skillOrderMode: AutoHuntSkillOrderMode;
  skills: string[]; // 9 slots (3x3 combat skill grid)
  buffs: string[]; // configured class buff skill IDs (lv5 / lv45)
  autoPotions: CashPotionId[]; // configured auto-use support/buff potions
  autoPickup: boolean;
  autoHpPotion: boolean;
  autoHpThreshold: number;
  autoDivineElixir: boolean;
  autoDivineThreshold: number;
  autoTransform: boolean;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'monster' | 'boss' | 'player' | 'portal' | 'npc';
}

export interface MinimapHudState {
  mapId: string;
  mapName: string;
  biome: string;
  playableRadius: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  entities: MinimapEntity[];
}

const _camTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _moveVec = new THREE.Vector3();
const _skillScratch1 = new THREE.Vector3();
const _skillScratch2 = new THREE.Vector3();
const _skillScratch3 = new THREE.Vector3();
const _skillScratch4 = new THREE.Vector3();
const _skillScratch5 = new THREE.Vector3();
const _skillScratch6 = new THREE.Vector3();
const _scratchOrigin = new THREE.Vector3();
const _scratchDir = new THREE.Vector3();
const _scratchUp = new THREE.Vector3(0, 1, 0);
const _targetCenter = new THREE.Vector3();
const _strikeTargetPool = [
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
];
const _sunOffset = new THREE.Vector3(24, 38, 22);
const _bowVolleyDir = new THREE.Vector3();
const EMPTY_POPUPS: FloatingDamagePopup[] = [];
const BASE_CAM_DIST = 6.6;
const MIN_CAM_DIST = 1.65;
const MAX_CAM_DIST = BASE_CAM_DIST * 1.8; // Locked max zoom out at 1.8x for regular players
const BOSS_SPAWN_INTERVAL_SEC = 300; // 1 Boss Lv.10 every 5 minutes
const HP_POTION_HEAL_PCT = 0.20;
const HP_POTION_DURATION_SEC = 5.0;
const HP_POTION_COOLDOWN_SEC = 5.0;
const DIVINE_ELIXIR_HEAL_PCT = 0.50;
const DIVINE_ELIXIR_DURATION_SEC = 3.0;
const DIVINE_ELIXIR_COOLDOWN_SEC = 10.0;

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

function buildProceduralHdrEnv(
  pmrem: THREE.PMREMGenerator,
  mode: AtmosphereMode,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();

  // Gradient sky dome inside PMREM capture scene with HDR light bounces
  const skyGeo = new THREE.SphereGeometry(20, 24, 16);
  const pos = skyGeo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const zenith = new THREE.Color(mode === 'day' ? '#4fa8e8' : '#0b1836');
  const horizon = new THREE.Color(mode === 'day' ? '#dcf4ec' : '#1e3554');
  const ground = new THREE.Color(mode === 'day' ? '#3f6b3a' : '#11221e');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i) / 20;
    if (ny >= 0) {
      tmp.copy(horizon).lerp(zenith, Math.pow(ny, 0.65));
    } else {
      tmp.copy(horizon).lerp(ground, Math.min(1, Math.pow(-ny, 0.55) * 1.25));
    }
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const skyMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // HDR primary sun/moon emitter orb (>1.0 linear brightness for true steel specular glints)
  const sunOrbGeo = new THREE.SphereGeometry(2.4, 16, 12);
  const sunOrbMat = new THREE.MeshBasicMaterial({
    color: mode === 'day' ? new THREE.Color(6.2, 5.4, 4.1) : new THREE.Color(2.4, 3.0, 5.2),
  });
  const sunOrb = new THREE.Mesh(sunOrbGeo, sunOrbMat);
  sunOrb.position.set(10, 14, 9);
  envScene.add(sunOrb);

  // Cool sky-castle / aurora fill highlight
  const fillOrbGeo = new THREE.SphereGeometry(3.2, 12, 10);
  const fillOrbMat = new THREE.MeshBasicMaterial({
    color: mode === 'day' ? new THREE.Color(1.4, 2.3, 2.8) : new THREE.Color(0.8, 2.4, 2.7),
  });
  const fillOrb = new THREE.Mesh(fillOrbGeo, fillOrbMat);
  fillOrb.position.set(-11, 7, -12);
  envScene.add(fillOrb);

  const rt = pmrem.fromScene(envScene, 0.035);
  skyGeo.dispose();
  skyMat.dispose();
  sunOrbGeo.dispose();
  sunOrbMat.dispose();
  fillOrbGeo.dispose();
  fillOrbMat.dispose();
  return rt;
}

export class FantasyGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private isMobile: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private dayEnvRT: THREE.WebGLRenderTarget;
  private twilightEnvRT: THREE.WebGLRenderTarget;
  private hdrRT: THREE.WebGLRenderTarget | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  private textures!: ProceduralTexturePack;
  private grassField!: ReturnType<typeof createInstancedGrassField>;
  private terrain!: THREE.Mesh;
  private world!: FantasyWorld;
  private character!: ArticulatedCharacter;
  private arrows!: ArrowProjectileManager;
  private skills!: SkillVFXManager;
  private archerWindVfx!: ArcherWindVfxPool;
  private stormPhoenixVfx!: StormPhoenixVfxPlayer;
  private stormPhoenixIFrameTimer = 0;
  private stormPhoenixBaseOrigin = new THREE.Vector3();
  private stormPhoenixBaseYaw = 0;
  private elfLv40Vfx!: ElfLv40VfxPlayer;
  private elfLv40IFrameTimer = 0;
  private elfLv40BaseOrigin = new THREE.Vector3();
  private elfLv40BaseYaw = 0;
  private elfLv35Vfx!: ElfLv35ArrowRainVfxPlayer;
  private elfLv35IFrameTimer = 0;
  private elfLv35BaseYaw = 0;
  private stormPhoenixBleeds: Array<{
    monster: DemonMonster;
    remainingSec: number;
    tickAccum: number;
    rawTickDmg: number;
  }> = [];
  private mageLv35Vfx!: MageLv35AbyssalVfxPlayer;
  private mageLv35IFrameTimer = 0;
  private mageLv40Vfx!: MageLv40SpearVfxPlayer;
  private mageLv40IFrameTimer = 0;
  private mageLv50Vfx!: MageLv50AstralVfxPlayer;
  private mageLv50IFrameTimer = 0;
  private knightLv35Vfx!: KnightLv35CrossVfxPlayer;
  private knightLv35IFrameTimer = 0;
  private knightLv40Vfx!: KnightLv40ThrownSwordVfxPlayer;
  private knightLv40IFrameTimer = 0;
  private knightLv50Vfx!: KnightLv50LightningDanceVfxPlayer;
  private knightLv50IFrameTimer = 0;
  private assassinLv35Vfx!: AssassinLv35VfxPlayer;
  private assassinLv35IFrameTimer = 0;
  private assassinLv40Vfx!: AssassinLv40VfxPlayer;
  private assassinLv40IFrameTimer = 0;
  private assassinLv50Vfx!: AssassinLv50VfxPlayer;
  private assassinLv50IFrameTimer = 0;
  private mageBloomSuppressTimer = 0;
  private mageBurnDots: Array<{
    monster: DemonMonster;
    remainingSec: number;
    tickAccum: number;
    rawTickDmg: number;
  }> = [];
  private monsterProjectiles!: MonsterProjectileManager;
  private bossSkillVfx!: BossSkillVfxManager;
  private dungeonRevivesUsed = 0;
  private dungeonReviveImmunityTimer = 0;
  private readonly dungeonReviveGoldCost = 1000;
  private readonly dungeonMaxRevives = 5;
  private monsters: DemonMonster[] = [];
  private guards: VillageGuard[] = [];
  private bossMonster: DemonMonster | null = null;
  private bossSpawnTimer = BOSS_SPAWN_INTERVAL_SEC;
  private dungeonRemainingSec = DEMON_DUNGEON_TIME_LIMIT_SEC;
  private dungeonPhaseEndsAtMs = Date.now() + DEMON_DUNGEON_TIME_LIMIT_SEC * 1000;
  private dungeonRunEnteredAtMs = Date.now();
  private dungeonTimerBoundToServer = false;
  private hasServerTimeOffset = false;
  private dungeonStatus: 'running' | 'chest' | 'loot' | 'victory' | 'timeout' = 'running';
  private dungeonClearedGuardians = 0;
  private dungeonClearTimeSec = 0;
  private dungeonReturnCountdownSec = 0;
  private dungeonExitDispatched = false;
  private dungeonRoomWaves: Array<{
    wave: number;
    aliveInWave: number;
    cleared: boolean;
    miniBossDead: boolean;
  }> = [];
  private dungeonMiniBoss: DemonMonster | null = null;
  private dungeonMiniBossPhaseDone = false;
  private dungeonFinalBossPhasesDone = new Set<number>();
  private dungeonWaveBanner: HudSnapshot['dungeonWaveBanner'] = null;
  private dungeonWaveBannerTimer = 0;
  private dungeonWaveBannerSeq = 1;
  private dungeonChest: DemonDungeonChest | null = null;
  private chestTargetLocked = false;
  private dungeonFloorGuide: DemonDungeonFloorGuide | null = null;
  private dungeonChestDropsMeta = new Map<
    string,
    {
      kind: 'gold' | 'upgrade_stone_normal' | 'upgrade_stone_high' | 'upgrade_stone_super' | 'gear_piece';
      amount: number;
      gearTier?: ArmorSetTier;
      gearPiece?: GearPieceSlot;
      upgradePlus?: number;
    }
  >();
  public readonly sound: SoundFX;

  private clock = new THREE.Clock();
  private frameId = 0;
  private bgIntervalId = 0;
  private bgLoopTickFn: (() => void) | null = null;
  private lastBgTickMs = 0;
  private disposed = false;
  private pageClosed = false;
  private resizeObserver: ResizeObserver | null = null;
  private contextLost = false;
  private gameplayPaused = false;
  private warmRenderPending = true;
  private mapData: WorldMapData;
  private onPortalEnter?: (portal: PortalDef) => void;
  private portalCooldown = 0;
  private portalDwellTimer = 0;
  private portalStayId: string | null = null;
  private nearbyPortal: PortalDef | null = null;
  private portalTransitioning = false;
  private settings: GameSettings = { ...DEFAULT_GAME_SETTINGS };
  private qualityAppliedOnce = false;
  private adaptiveDprScale = 1.0;
  private slowFrameCount = 0;
  private fastFrameCount = 0;
  private frameMsEma = 16.7;
  private shadowFrameSkip = 0;
  private cancelVfxPreload: (() => void) | null = null;
  private atmosphere: AtmosphereMode = 'day';
  private simElapsed = 0;
  private lastFrameMs = performance.now();

  // Frame Debugger / 3D Profiler Telemetry
  private perfSmoothedFps = 60;
  private perfSmoothedFrameMs = 16.7;
  private perfSmoothedRenderMs = 2.0;
  private perfLastDrawCalls = 0;
  private perfLastTriangles = 0;
  private perfGpuMs: number | null = null;
  private gpuTimerExt: {
    TIME_ELAPSED_EXT: number;
    GPU_DISJOINT_EXT: number;
  } | null = null;
  private gpuPendingQuery: WebGLQuery | null = null;

  // Online Multiplayer & Shared World Sync
  private mpClient: MultiplayerClient;
  private remotePlayers!: RemotePlayerManager;
  private worldDrops!: WorldDropManager;
  private damageNumbers3d!: DamageNumbers3DManager;
  private wsConnected = false;
  private pingMs: number | null = null;
  private selfNetId: string | null = null;
  private onlineCount = 1;
  private serverTimeOffsetMs = 0;
  private netMonsterSeq = 0;
  private netMonstersMap = new Map<string, NetworkMonsterState>();
  private monsterByNetId = new Map<string, DemonMonster>();
  private playerSyncTimer = 0;
  private prevCharPos = new THREE.Vector3();
  private chatMessages: ChatMessage[] = [];
  private seenChatIds = new Set<string>();
  private onChatUpdate?: (msgs: ChatMessage[]) => void;
  private gmAnnouncement: HudSnapshot['gmAnnouncement'] = null;
  private lastUpgradeAtMs = 0;

  // Social, Party, Guild, Friends, Whisper Chats & PVP State
  private selectedPlayerTargetId: string | null = null;
  private onlinePlayersList: RemotePlayerSummary[] = [];
  private partyState: PartyState | null = null;
  private guildState: GuildState | null = null;
  private friendsList: FriendEntry[] = [];
  private pendingInvites: PendingInvite[] = [];
  private directChats: Record<string, DirectChatMessage[]> = {};
  private pvpState: PvpState = {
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
  };
  private socialToast: { id: number; ok: boolean; text: string } | null = null;
  private socialToastTimer = 0;
  private socialToastSeq = 1;
  private onGuildDisbanded?: (guildName: string, guildId?: string) => void;
  private onGuildCreateRejected?: (guildName: string, reason: string) => void;
  private onGuildStateChanged?: (
    guild: GuildState | null,
    reason: 'create' | 'sync' | 'points' | 'leave' | 'kicked' | 'disband',
    prevGuild?: { id: string; name: string },
  ) => void;
  private onRespawnRequested?: () => void;
  private onAccountCashChanged?: (cash: number) => void;
  private pendingGuildCreateCost = false;
  private activeTrade: TradeSessionView | null = null;
  private appliedTradeIds = new Set<string>();
  private onTradeCompleted?: (receipt: TradeCompletePayload) => void;
  private combatCastSeq = 1;
  private onPvpEnded?: (ev: {
    matchId: string;
    winnerId: string | null;
    reason: 'ko' | 'timeout' | 'forfeit' | 'disconnect';
  }) => void;

  // Input state
  private joystickVec = { x: 0, y: 0 };
  private keys = new Set<string>();
  private mouseMoveTarget: { x: number; z: number } | null = null;
  private mouseMoveLastDist = Infinity;
  private mouseMoveStuckTimer = 0;
  private mouseMoveMarker: THREE.Mesh | null = null;
  private mouseMoveMarkerAge = 0;
  private mouseMovePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private mouseMoveHit = new THREE.Vector3();
  private activeBowAirVolleyAudioCancel: (() => void) | null = null;
  private activeNormalAttackAudioCancel: (() => void) | null = null;

  // Character kinematics & RPG progression stats
  private charPos = new THREE.Vector3(0, 0, 12);
  private charYaw = Math.PI; // Faces -Z toward the shrine and floating castle on spawn!
  private currentSpeed = 0;
  private verticalVel = 0;
  private isGrounded = true;
  private isAirborne = false;
  private bulletTimeTimer = 0;
  private bulletTimeScale = 1.0;
  private archerDashTimer = 0;
  private archerDashAfterimageAccum = 0;
  private archerAerialState: {
    active: boolean;
    elapsed: number;
    crouchDuration: number;
    launched: boolean;
    duration: number;
    baseGroundY: number;
    peakHeight: number;
    gravity: number;
    launchVel: number;
    flipTurns: number;
    startYaw: number;
    skillId: string;
  } | null = null;
  private readonly gravity = 24.5;
  private readonly jumpSpeed = 11.2;
  private jumpCrouchTimer = 0;
  private lastJumpPressTime = -10;
  private lastAttackPressTime = -10;
  private slideSparkTimer = 0;
  private slideVfx!: ClassSlideVfxSystem;
  private cameraShake = 0;
  private footstepTimer = 0;
  private manaHits = 0;
  private monstersSlain = 0;
  private bossesSlain = 0;
  private highestDamage = 0;
  private activeUserId: string | null = null;
  private activeSlotId: CharacterSlotId | null = null;
  private playerDisplayName = 'Knight';
  private characterNameLocked = false;
  private isGmAccount = false;
  private transformRemainingSec = 0;
  private transformCooldownSec = 0;
  private transformRevertGuardSec = 0;
  private fenrirBuffTimer = 0;
  private fenrirAtkMult = 1;
  private fenrirSpeedMult = 1;
  private claimedLevelRewards: number[] = [];
  private playerLevel = 1;
  private playerExp = 0;
  private playerHp = 100;
  private allocatedStats: AllocatedStats = { ...DEFAULT_ALLOCATED_STATS };
  private inventory: InventoryState = {
    ...DEFAULT_INVENTORY,
    setCounts: { ...DEFAULT_INVENTORY.setCounts },
    pieceCounts: createInitialPieceCounts(1, 'knight'),
    gearUpgradeLevels: createInitialUpgradeLevels(),
    gearSpecialOptions: {},
    ...createInitialGearItems('knight'),
  };
  private blacksmithNpc: BlacksmithNpc | null = null;
  private nearbyBlacksmith = false;
  private onBlacksmithInteract?: () => void;
  private villageNpcs: VillageNpc[] = [];
  private nearbyShopNpc = false;
  private onShopInteract?: () => void;
  private nearbySkillMaster = false;
  private onSkillMasterInteract?: () => void;
  private nearbyVillageChief = false;
  private onVillageChiefInteract?: () => void;
  private nearbyGuard = false;
  private onGuardInteract?: () => void;
  private onStoryCutsceneTrigger?: (cutsceneId: string) => void;
  private storyQuestState: StoryQuestState = createDefaultStoryQuestState();
  private storyQuestStorageKey = 'default';
  private transformUnlocked = false;
  private transformQuestStatus: TransformQuestStatus = 'not_started';
  private transformQuestKills = 0;
  private questAutoWalkKind: QuestAutoWalkTargetKind | null = null;
  private questAutoWalkLabel = '';
  private questAutoWalkDistanceM = 0;
  private questAutoWalkCrossMap = false;
  private questAutoWalkStuckTimer = 0;
  private questAutoWalkPrevDist = Infinity;
  private questAutoWalkDetourSide = 1;
  private questPathWaypoints: QuestPathPoint[] = [];
  private questPathIdx = 0;
  private questPathTargetKey = '';
  private questPathReplanTimer = 0;
  private questPathLastGoalX = 0;
  private questPathLastGoalY = 0;
  private questPathLastGoalZ = 0;
  private questPathLastCheckX = 0;
  private questPathLastCheckZ = 0;
  private questPathProgressTimer = 0;
  private onWarpToVillage?: () => boolean;
  private onOpenWarpScroll?: () => void;
  public characterClass: CharacterClass = 'knight';
  private learnedSkills: string[] = ['knight_ds_1'];
  private skillHotbars: SkillHotbarsConfig = getDefaultSkillHotbars();
  private hotbarsUpdatedAt = 0;
  private debugComboQueue: string[] = [];
  private debugComboTimer = 0;
  private miningOreId: string | null = null;
  private miningAuto = false;
  private miningElapsed = 0;
  private miningDuration = 5.0;
  private miningSparkAccum = 0;
  private miningToast: string | null = null;
  private miningToastTimer = 0;
  private equippedSet: ArmorSetTier = 'lv1';
  private equippedGear: EquippedGearMap = { ...DEFAULT_EQUIPPED_GEAR };
  private recentLootPopup: LootDropPopup | null = null;
  private nextLootPopupId = 1;
  private levelUpBannerTimer = 0;
  private damagePopups: FloatingDamagePopup[] = [];
  private timeSinceLastHurt = 10;
  private hurtFlash = 0;
  private hpPotionCooldown = 0;
  private hpPotionHotRemaining = 0;
  private hpPotionHotRate = 0;
  private hpPotionHotSparkTimer = 0;
  private divineElixirCooldown = 0;
  private divineElixirHotRemaining = 0;
  private divineElixirHotRate = 0;
  private divineElixirHotSparkTimer = 0;
  private expiryCheckTimer = 0;
  private isPlayerDead = false;
  private playerDeathTimer = 0;
  private bowLockedTarget: DemonMonster | null = null;
  private bowAimYaw = Math.PI;
  private slideLungeYaw: number | null = null;
  private lockedTarget: DemonMonster | null = null;
  private manualTargetLocked = false;
  private autoAttackActive = false;
  // Separate state slots so Lv.5 and Lv.45 Class Support Buffs NEVER overwrite each other
  private activeBuffLv5: {
    skillId: string;
    classId: CharacterClass;
    remainingSec: number;
    maxDurationSec: number;
    expiresAtMs: number;
  } | null = null;
  private activeBuffLv45: {
    skillId: string;
    classId: CharacterClass;
    remainingSec: number;
    maxDurationSec: number;
    expiresAtMs: number;
  } | null = null;
  private activeBuffLv45CooldownUntilMs = 0;
  private activeCashBuffs: Partial<
    Record<CashPotionId, { remainingSec: number; maxDurationSec: number; expiresAtMs: number }>
  > = {};
  // Auto-Hunt (configurable 5-15m radius + 3x3 skill grid + auto-pickup + auto-potion)
  private autoHuntEnabled = false;
  private autoSettingsOpen = false;
  private autoHuntRadius = 10;
  private autoHuntAnchorX = 0;
  private autoHuntAnchorZ = 0;
  private autoHuntSkills: Record<CharacterClass, string[]> = {
    knight: Array(9).fill(''),
    elf: Array(9).fill(''),
    mage: Array(9).fill(''),
    assassin: Array(9).fill(''),
  };
  private autoHuntBuffs: Record<CharacterClass, string[]> = {
    knight: [],
    elf: [],
    mage: [],
    assassin: [],
  };
  private autoHuntPotions: CashPotionId[] = [];
  private autoPotionCheckTimer = 0;
  private levelUpAuraEffects: Array<{
    group: THREE.Group;
    rings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; delay: number; startScale: number; maxHeight: number }>;
    pillar: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial };
    motes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; angle: number; radius: number; speed: number; delay: number }>;
    age: number;
    duration: number;
  }> = [];
  private autoPickupEnabled = true;
  private autoHpPotionEnabled = true;
  private autoHpPotionThreshold = 65;
  private autoDivineElixirEnabled = false;
  private autoDivineElixirThreshold = 35;
  private autoTransformEnabled = false;
  private autoHuntSkillOrderMode: AutoHuntSkillOrderMode = 'cooldown';
  private autoNormalSkillCursorIdx = 0;
  private autoSeraphSkillIdx = 0;
  private autoPickupTargetDropId: string | null = null;
  private autoPickupStuckTimer = 0;
  private autoPickupLastDist = Infinity;
  private autoPickupIgnoredUntil = new Map<string, number>();
  private lastBuffBlockedToastMs = 0;
  private autoHuntSkillCheckTimer = 0;
  private autoRadiusRingGroup: THREE.Group | null = null;
  private autoRadiusRingMat: THREE.MeshBasicMaterial | null = null;
  private autoRadiusFillMat: THREE.MeshBasicMaterial | null = null;
  private autoRadiusRingGeo: THREE.RingGeometry | null = null;
  private autoRadiusFillGeo: THREE.CircleGeometry | null = null;
  // Combo Mode (timing bar + continuous Auto-Hunt skill chaining)
  private comboModeActive = false;
  private comboCount = 0;
  private comboCycleId = 0;
  private comboCooldownSec = 0;
  private comboLastGrade: ComboGrade | null = null;
  private comboLastGradeAt = 0;
  private comboLastHitPct: number | null = null;
  private comboHitReadyAtMs = 0;
  private comboRestartDelayMs = COMBO_HIT_RESTART_DELAY_MS;
  private comboLastSkillId: string | null = null;
  private comboBreakReason: ComboBreakReason | null = null;
  private comboCursorIdx = 0;
  private comboSeraphIdx = 0;
  private comboAccuracyBonusPct = 0;
  private comboDamageBonusPct = 0;
  private comboBuffExpiresAt = 0;
  private comboCursorProvider: (() => number) | null = null;
  private minimapEntitiesScratch: MinimapEntity[] = [];
  private lastHitSourceKind: 'bow' | 'melee' | 'skill' = 'melee';
  private raycaster = new THREE.Raycaster();
  private tapNdc = new THREE.Vector2();
  private tapProj = new THREE.Vector3();
  private tapHeadWorld = new THREE.Vector3();
  private rayHitsScratch: THREE.Intersection[] = [];

  // Third-person camera orbit & 5x zoom state
  private camYaw = 0; // 0 => camera sits at +Z looking toward -Z (behind character)
  private camPitch = 0.24; // slight downward look angle
  private camDist = BASE_CAM_DIST;
  private targetCamDist = BASE_CAM_DIST;
  private targetCamPitch = 0.24;
  private camLookOffsetY = 1.48;
  private smoothCamPos = new THREE.Vector3(0, 3.2, 18.6);
  private smoothCamLook = new THREE.Vector3(0, 1.48, 12);

  // Multi-pointer orbit drag + pinch-to-zoom + tap-to-lock tracking on canvas
  private activePointers = new Map<number, { x: number; y: number }>();
  private pointerMeta = new Map<number, { startX: number; startY: number; downTime: number; dragged: boolean; multiTouch: boolean }>();
  private lastPinchDist: number | null = null;

  private onHudUpdate: (snap: HudSnapshot) => void;
  private hudThrottle = 0;
  private characterNameplatesVisible = true;
  private pharaohFloorIdx = 0;
  private activeZoneBgmKey: BgmKey | null = null;
  private bgmZoneCheckTimer = 0;
  private actorThrottleFrame = 0;
  private shadowLastSnapX = Number.NaN;
  private shadowLastSnapY = Number.NaN;
  private shadowLastSnapZ = Number.NaN;
  private shadowBlinkState: {
    active: boolean;
    skillId: string;
    originPos: THREE.Vector3;
    originYaw: number;
    centerPos: THREE.Vector3;
    waypoints: THREE.Vector3[];
    hopTimes: number[];
    vanishAtSec: number;
    returnAtSec: number;
    vanished: boolean;
    nextHopIdx: number;
    returned: boolean;
    elapsed: number;
  } = {
    active: false,
    skillId: '',
    originPos: new THREE.Vector3(),
    originYaw: 0,
    centerPos: new THREE.Vector3(),
    waypoints: [],
    hopTimes: [],
    vanishAtSec: 0.04,
    returnAtSec: 0.6,
    vanished: false,
    nextHopIdx: 0,
    returned: false,
    elapsed: 0,
  };

  constructor(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    options: {
      mapData?: WorldMapData;
      initialPaused?: boolean;
      onReady?: () => void;
      onPortalEnter?: (portal: PortalDef) => void;
      _deferBuild?: boolean;
    } = {},
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.mapData = options.mapData ?? DEFAULT_WORLD_MAP;
    this.onPortalEnter = options.onPortalEnter;
    this.gameplayPaused = Boolean(options.initialPaused);
    this.charPos.set(this.mapData.playerSpawn.x, 0, this.mapData.playerSpawn.z);
    this.prevCharPos.copy(this.charPos);
    this.charYaw = this.mapData.playerSpawn.yaw;
    this.sound = new SoundFX();
    this.mpClient = new MultiplayerClient();
    this.mpClient.onConnectionChange((connected, selfId) => {
      this.wsConnected = connected;
      this.selfNetId = selfId;
      if (!connected) {
        this.partyState = null;
        this.activeTrade = null;
      } else if (this.guildState) {
        this.mpClient.send({
          type: 'guild_sync_self',
          guild: this.guildState,
        });
      }
      this.hudThrottle = 1;
    });
    this.mpClient.onPingChange((ms) => {
      this.pingMs = ms;
      this.hudThrottle = 1;
    });
    this.mpClient.onMessage((msg) => {
      this.handleServerMessage(msg);
    });

    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobile = isMobileDevice();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && (!this.isMobile || window.devicePixelRatio < 2),
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    const initW = Math.max(1, container.clientWidth || window.innerWidth);
    const initH = Math.max(1, container.clientHeight || window.innerHeight);
    const dpr = this.computeTargetDpr(this.settings.quality);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(initW, initH);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.quality !== 'low';
    this.renderer.shadowMap.type = this.isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    }, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.warmRenderPending = true;
    }, false);
    const rawGl = this.renderer.getContext() as WebGL2RenderingContext;
    this.gpuTimerExt = rawGl.getExtension('EXT_disjoint_timer_query_webgl2') as {
      TIME_ELAPSED_EXT: number;
      GPU_DISJOINT_EXT: number;
    } | null;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xb7dcd0, 0.0034);
    this.scene.background = new THREE.Color(0xb7dcd0);

    const aspect = initW / initH;
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.15, this.computeCameraFar(this.settings.quality));

    // Procedural HDR Sky/Sun/Meadow PMREM Environments for rich armor & castle reflections
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.dayEnvRT = buildProceduralHdrEnv(pmremGenerator, 'day');
    this.twilightEnvRT = buildProceduralHdrEnv(pmremGenerator, 'twilight');
    this.scene.environment = this.dayEnvRT.texture;
    this.scene.environmentIntensity = 1.15;
    pmremGenerator.dispose();

    // 3-Point Warm/Cool Outdoor Fantasy HDR Lighting
    this.hemiLight = new THREE.HemisphereLight(0xbbe6ff, 0x355c32, 0.82);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 2.35);
    this.sunLight.position.copy(_sunOffset);
    this.sunLight.castShadow = !this.isSoftwareGl && this.settings.quality !== 'low';
    this.renderer.shadowMap.autoUpdate = false;
    const initShadowSize = getOptimalShadowMapSize(this.settings.quality, this.isMobile) || 512;
    this.sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
    this.renderer.shadowMap.needsUpdate = this.renderer.shadowMap.enabled;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 85;
    const d = this.isMobile ? 16 : 20;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x7ee8fa, 0.62);
    this.rimLight.position.set(-20, 14, -26);
    this.scene.add(this.rimLight);
    vfxLightPool.attach(this.scene, 2);

    // Lazy Half-Float HDR Bloom Post-Processing Pipeline (skipped on low quality for crisp sharp UI & balanced GPU)
    if (!this.isSoftwareGl && this.settings.hdrEnabled && this.settings.quality !== 'low') {
      this.ensureComposer(initW, initH, dpr);
    }

    if (!options._deferBuild) {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      this.textures = createProceduralTextures(maxAniso);
      this.terrain = createTerrainMesh(
        this.textures,
        this.mapData.biome,
        this.mapData.playableRadius,
        this.mapData.terrainSize,
      );
      this.scene.add(this.terrain);

      this.grassField = createInstancedGrassField(this.isMobile, this.mapData.biome);
      this.scene.add(this.grassField.group, this.grassField.flowersMesh);

      this.world = createFantasyWorld(
        this.scene,
        this.textures,
        this.isSoftwareGl,
        this.isMobile,
        this.mapData,
      );
      this.world.setQuality(this.settings.quality);
      this.sound.setEnvironment(this.mapData.biome);
      this.arrows = new ArrowProjectileManager(this.scene);
      this.skills = new SkillVFXManager(this.scene, this.textures);
      this.archerWindVfx = new ArcherWindVfxPool(this.scene);
      this.stormPhoenixVfx = new StormPhoenixVfxPlayer(this.scene, this.settings.quality);
      this.elfLv40Vfx = new ElfLv40VfxPlayer(this.scene, this.settings.quality);
      this.elfLv35Vfx = new ElfLv35ArrowRainVfxPlayer(this.scene, this.settings.quality);
      this.mageLv35Vfx = new MageLv35AbyssalVfxPlayer(this.scene, this.settings.quality);
      this.mageLv40Vfx = new MageLv40SpearVfxPlayer(this.scene, this.settings.quality);
      this.mageLv50Vfx = new MageLv50AstralVfxPlayer(this.scene, this.settings.quality);
      this.knightLv35Vfx = new KnightLv35CrossVfxPlayer(this.scene, this.settings.quality);
      this.knightLv40Vfx = new KnightLv40ThrownSwordVfxPlayer(this.scene, this.settings.quality);
      this.knightLv50Vfx = new KnightLv50LightningDanceVfxPlayer(this.scene, this.settings.quality);
      this.assassinLv35Vfx = new AssassinLv35VfxPlayer(this.scene, this.settings.quality);
      this.assassinLv40Vfx = new AssassinLv40VfxPlayer(this.scene, this.settings.quality);
      this.assassinLv50Vfx = new AssassinLv50VfxPlayer(this.scene, this.settings.quality);
      this.monsterProjectiles = new MonsterProjectileManager(this.scene);
      this.bossSkillVfx = new BossSkillVfxManager(this.scene);
      this.slideVfx = new ClassSlideVfxSystem(this.scene);
      this.remotePlayers = new RemotePlayerManager(
        this.scene,
        this.textures,
        this.arrows,
        this.skills,
        this.world,
        () => this.monsters,
        this.settings.quality,
      );
      this.worldDrops = new WorldDropManager(this.scene);
      this.damageNumbers3d = new DamageNumbers3DManager(this.scene);
      this.dungeonFloorGuide = new DemonDungeonFloorGuide(this.scene);
      void preloadCharacterGlbModels();
      void preloadBlacksmithNpcModel();
      void preloadVillageNpcModels();
      void preloadVillageGuardModel();
      void preloadTreeGlbModel();
      if (
        !shouldUseLowMemoryAssetMode() ||
        this.mapData.biome === 'ghost_wasteland' ||
        this.mapData.biome === 'pharaoh_temple'
      ) {
        void preloadPharaohWorldModels();
      }
      void preloadMonsterGlbModelsForMap(this.mapData, this.getBossKindForMap(this.mapData));
      this.character = new ArticulatedCharacter(this.textures);
      this.charPos.y = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z);
      this.prevCharPos.copy(this.charPos);
      this.character.group.position.copy(this.charPos);
      this.character.group.rotation.y = this.charYaw;
      this.character.setSelfNameplateVisible(this.characterNameplatesVisible);
      this.remotePlayers.setNameplatesVisible(this.characterNameplatesVisible);
      this.scene.add(this.character.group);
      this.syncCharacterUpgradeVisuals();

      this.netMonsterSeq = 0;
      this.spawnGuardsForMap();
      for (const sp of this.mapData.monsterSpawns) {
        this.spawnMonsterCluster(sp);
      }
      this.spawnBossAndPrewarm();
      this.bindEvents();
      this.startLoop();
      options.onReady?.();
    }
  }

  public static async createAsync(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    options: {
      mapData?: WorldMapData;
      initialPaused?: boolean;
      onPortalEnter?: (portal: PortalDef) => void;
      yieldFrame?: () => Promise<void>;
      onProgress?: (pct: number, label: string) => void;
      isCancelled?: () => boolean;
    } = {},
  ): Promise<FantasyGameEngine> {
    const yieldFrame =
      options.yieldFrame ??
      (() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    const engine = new FantasyGameEngine(container, onHudUpdate, {
      mapData: options.mapData,
      initialPaused: options.initialPaused,
      onPortalEnter: options.onPortalEnter,
      _deferBuild: true,
    });

    try {
      options.onProgress?.(46, 'กำลังสร้างพื้นผิวและเฉดสีโลกแฟนตาซี...');
      const maxAniso = engine.renderer.capabilities.getMaxAnisotropy();
      engine.textures = await createProceduralTexturesAsync(maxAniso, yieldFrame, (label, stepIdx, total) => {
        const pct = 46 + Math.round((stepIdx / total) * 10);
        options.onProgress?.(pct, label);
      });
      if (options.isCancelled?.()) {
        engine.dispose();
        return engine;
      }

      options.onProgress?.(58, 'กำลังสร้างภูมิประเทศและทุ่งหญ้า 3D...');
      await yieldFrame();
      engine.terrain = createTerrainMesh(
        engine.textures,
        engine.mapData.biome,
        engine.mapData.playableRadius,
        engine.mapData.terrainSize,
      );
      engine.scene.add(engine.terrain);
      engine.grassField = createInstancedGrassField(engine.isMobile, engine.mapData.biome);
      engine.scene.add(engine.grassField.group, engine.grassField.flowersMesh);
      if (options.isCancelled?.()) {
        engine.dispose();
        return engine;
      }

      engine.world = await createFantasyWorldAsync(
        engine.scene,
        engine.textures,
        engine.isSoftwareGl,
        engine.isMobile,
        engine.mapData,
        yieldFrame,
        (label) => {
          options.onProgress?.(66, label);
        },
      );
      engine.sound.setEnvironment(engine.mapData.biome);
      if (options.isCancelled?.()) {
        engine.dispose();
        return engine;
      }

      options.onProgress?.(74, 'กำลังเตรียมตัวละครอัศวิน อาวุธ ช่างตีเหล็ก และโมเดลมอนสเตอร์ 3D...');
      await preloadCharacterGlbModels();
      await preloadBlacksmithNpcModel();
      await preloadVillageNpcModels();
      await preloadVillageGuardModel();
      await preloadMonsterGlbModelsForMap(
        engine.mapData,
        engine.getBossKindForMap(engine.mapData),
        (frac, label) => {
          options.onProgress?.(Math.round(75 + frac * 6), label);
        },
      );
      await yieldFrame();
      engine.arrows = new ArrowProjectileManager(engine.scene);
      engine.skills = new SkillVFXManager(engine.scene, engine.textures);
      engine.archerWindVfx = new ArcherWindVfxPool(engine.scene);
      engine.stormPhoenixVfx = new StormPhoenixVfxPlayer(engine.scene, engine.settings.quality);
      engine.elfLv40Vfx = new ElfLv40VfxPlayer(engine.scene, engine.settings.quality);
      engine.elfLv35Vfx = new ElfLv35ArrowRainVfxPlayer(engine.scene, engine.settings.quality);
      engine.mageLv35Vfx = new MageLv35AbyssalVfxPlayer(engine.scene, engine.settings.quality);
      engine.mageLv40Vfx = new MageLv40SpearVfxPlayer(engine.scene, engine.settings.quality);
      engine.mageLv50Vfx = new MageLv50AstralVfxPlayer(engine.scene, engine.settings.quality);
      engine.knightLv35Vfx = new KnightLv35CrossVfxPlayer(engine.scene, engine.settings.quality);
      engine.knightLv40Vfx = new KnightLv40ThrownSwordVfxPlayer(engine.scene, engine.settings.quality);
      engine.knightLv50Vfx = new KnightLv50LightningDanceVfxPlayer(engine.scene, engine.settings.quality);
      engine.assassinLv35Vfx = new AssassinLv35VfxPlayer(engine.scene, engine.settings.quality);
      engine.assassinLv40Vfx = new AssassinLv40VfxPlayer(engine.scene, engine.settings.quality);
      engine.assassinLv50Vfx = new AssassinLv50VfxPlayer(engine.scene, engine.settings.quality);
      engine.monsterProjectiles = new MonsterProjectileManager(engine.scene);
      engine.bossSkillVfx = new BossSkillVfxManager(engine.scene);
      engine.slideVfx = new ClassSlideVfxSystem(engine.scene);
      engine.remotePlayers = new RemotePlayerManager(
        engine.scene,
        engine.textures,
        engine.arrows,
        engine.skills,
        engine.world,
        () => engine.monsters,
        engine.settings.quality,
      );
      engine.remotePlayers.setVisualSystems(
        engine.arrows,
        engine.skills,
        engine.world,
        () => engine.monsters,
        engine.slideVfx,
      );
      engine.worldDrops = new WorldDropManager(engine.scene);
      engine.damageNumbers3d = new DamageNumbers3DManager(engine.scene);
      engine.dungeonFloorGuide = new DemonDungeonFloorGuide(engine.scene);
      engine.character = new ArticulatedCharacter(engine.textures);
      engine.charPos.y = engine.world.surfaceHeightAt(engine.charPos.x, engine.charPos.z);
      engine.prevCharPos.copy(engine.charPos);
      engine.character.group.position.copy(engine.charPos);
      engine.character.group.rotation.y = engine.charYaw;
      engine.character.setSelfNameplateVisible(engine.characterNameplatesVisible);
      engine.remotePlayers.setNameplatesVisible(engine.characterNameplatesVisible);
      engine.scene.add(engine.character.group);
      engine.syncCharacterUpgradeVisuals();
      if (options.isCancelled?.()) {
        engine.dispose();
        return engine;
      }

      engine.netMonsterSeq = 0;
      engine.spawnGuardsForMap();
      const spawns = engine.mapData.monsterSpawns;
      const batchSize = 2;
      for (let i = 0; i < spawns.length; i += batchSize) {
        for (let j = i; j < Math.min(i + batchSize, spawns.length); j++) {
          engine.spawnMonsterCluster(spawns[j]);
        }
        const spPct = 78 + Math.round((Math.min(i + batchSize, spawns.length) / Math.max(1, spawns.length)) * 12);
        options.onProgress?.(spPct, 'กำลังอัญเชิญมอนสเตอร์และบอสลงสู่สนามรบ...');
        await yieldFrame();
        if (options.isCancelled?.()) {
          engine.dispose();
          return engine;
        }
      }

      options.onProgress?.(92, 'กำลังคอมไพล์เชดเดอร์และอุ่นเอนจิน 3D...');
      await yieldFrame();
      engine.spawnBossAndPrewarm();
      engine.bindEvents();
      engine.startLoop();
      return engine;
    } catch (err) {
      engine.dispose();
      throw err;
    }
  }

  private getBossKindForMap(mapData: WorldMapData): MonsterKind | null {
    return resolveBossKindForMap(mapData);
  }

  private clearDungeonChestAndGuide(): void {
    this.chestTargetLocked = false;
    if (this.dungeonChest) {
      this.dungeonChest.setLocked(false);
      this.dungeonChest.dispose();
      this.dungeonChest = null;
    }
    this.dungeonChestDropsMeta.clear();
    this.dungeonFloorGuide?.hideAll();
  }

  private getActiveDungeonChest(): DemonDungeonChest | null {
    return this.dungeonChest && !this.dungeonChest.isBroken && this.dungeonStatus === 'chest'
      ? this.dungeonChest
      : null;
  }

  private setChestTargetLocked(locked: boolean): void {
    const chest = this.getActiveDungeonChest();
    const next = Boolean(locked && chest);
    if (next && this.lockedTarget) {
      this.lockedTarget.setLocked(false);
      this.lockedTarget = null;
      this.bowLockedTarget = null;
      this.manualTargetLocked = false;
    }
    this.chestTargetLocked = next;
    if (this.dungeonChest) {
      this.dungeonChest.setLocked(next);
    }
    if (!next && !this.lockedTarget && !this.getActivePvpTarget()) {
      this.autoAttackActive = false;
    }
    this.hudThrottle = 1;
  }

  private showDungeonWaveBanner(
    title: string,
    subtitle: string,
    tone: 'wave' | 'boss' | 'phase' | 'clear',
    durationSec = 2.6,
  ): void {
    this.dungeonWaveBanner = {
      id: this.dungeonWaveBannerSeq++,
      title,
      subtitle,
      tone,
    };
    this.dungeonWaveBannerTimer = durationSec;
    this.hudThrottle = 1;
  }

  private resetDungeonRunState(): void {
    this.clearDungeonChestAndGuide();
    const now = Date.now();
    this.dungeonRemainingSec = DEMON_DUNGEON_TIME_LIMIT_SEC;
    this.dungeonPhaseEndsAtMs = now + DEMON_DUNGEON_TIME_LIMIT_SEC * 1000;
    this.dungeonRunEnteredAtMs = now;
    this.dungeonTimerBoundToServer = false;
    this.dungeonStatus = 'running';
    this.dungeonClearedGuardians = 0;
    this.dungeonClearTimeSec = 0;
    this.dungeonReturnCountdownSec = 0;
    this.dungeonExitDispatched = false;
    this.dungeonMiniBoss = null;
    this.dungeonMiniBossPhaseDone = false;
    this.dungeonFinalBossPhasesDone.clear();
    this.dungeonWaveBanner = null;
    this.dungeonWaveBannerTimer = 0;
    this.dungeonRevivesUsed = 0;
    this.dungeonReviveImmunityTimer = 0;
    this.dungeonRoomWaves = DEMON_DUNGEON_ROOM_WAVES.map((def) => ({
      wave: 1,
      aliveInWave: 0,
      cleared: false,
      miniBossDead: !def.miniBoss,
    }));
  }

  private updateServerTimeOffset(serverTime: number): void {
    if (typeof serverTime !== 'number' || !Number.isFinite(serverTime)) return;
    const sampleOffset = serverTime - Date.now();
    if (!this.hasServerTimeOffset || Math.abs(sampleOffset - this.serverTimeOffsetMs) > 10_000) {
      this.serverTimeOffsetMs = sampleOffset;
      this.hasServerTimeOffset = true;
      return;
    }
    this.serverTimeOffsetMs += (sampleOffset - this.serverTimeOffsetMs) * 0.2;
  }

  private syncDungeonRemainingFromWallClock(): void {
    if (this.mapData.biome !== 'demon_dungeon') return;
    if (
      this.dungeonStatus === 'running' ||
      this.dungeonStatus === 'chest' ||
      this.dungeonStatus === 'loot'
    ) {
      this.dungeonRemainingSec = Math.max(0, (this.dungeonPhaseEndsAtMs - Date.now()) / 1000);
    }
  }

  private applyServerDungeonTimer(
    timer: { mapId: string; startedAt: number; endsAt: number; durationSec: number; remainingSec: number },
    joinedMidRun = false,
    allowMinorCorrection = false,
  ): void {
    if (this.mapData.biome !== 'demon_dungeon') return;
    if (timer.mapId !== this.mapData.mapId || this.dungeonStatus !== 'running') return;
    const now = Date.now();
    this.syncDungeonRemainingFromWallClock();
    const syncedServerNow = now + this.serverTimeOffsetMs;
    const serverRem = Math.max(0, (timer.endsAt - syncedServerNow) / 1000);
    const candidateEndsAtMs = now + serverRem * 1000;

    // Anti-jump-back guard: while already actively running a dungeon session, never allow
    // a reconnect/tick packet to reset the countdown back up toward 10:00 unless genuinely joining mid-run in a party.
    const elapsedSinceEntryMs = now - this.dungeonRunEnteredAtMs;
    if (
      !joinedMidRun &&
      (this.dungeonTimerBoundToServer || elapsedSinceEntryMs > 2500) &&
      serverRem > this.dungeonRemainingSec + 2.0
    ) {
      return;
    }

    if (
      !allowMinorCorrection &&
      !joinedMidRun &&
      this.dungeonTimerBoundToServer &&
      Math.abs(candidateEndsAtMs - this.dungeonPhaseEndsAtMs) <= 1100
    ) {
      return;
    }

    this.dungeonPhaseEndsAtMs = candidateEndsAtMs;
    this.dungeonRemainingSec = serverRem;
    this.dungeonTimerBoundToServer = true;
  }

  private spawnDungeonBossChest(x: number, y: number, z: number): void {
    this.chestTargetLocked = false;
    if (this.dungeonChest) {
      this.dungeonChest.dispose();
      this.dungeonChest = null;
    }
    const chestMaxHp = 1;
    const groundY = this.world.surfaceHeightAt(x, z, y);
    const chest = new DemonDungeonChest(x, groundY, z, chestMaxHp, -Math.PI / 2);
    this.dungeonChest = chest;
    this.scene.add(chest.group);
    _scratchOrigin.set(x, groundY + 0.6, z);
    this.world.spawnSlamShockwave(_scratchOrigin, 0xfbbf24);
    this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 44, 0xfde047);
    playSfx('boss_slam_impact', { volume: 0.68 });
    this.sound.playDivineImpact();
    this.cameraShake = Math.max(this.cameraShake, 0.35);
  }

  private damageDungeonChest(
    rawSkillDamage: number,
    hitDir: THREE.Vector3,
    sourceKind: 'bow' | 'melee' | 'skill' = 'melee',
  ): boolean {
    const chest = this.dungeonChest;
    if (!chest || chest.isBroken || this.dungeonStatus !== 'chest') return false;
    const stats = this.getPlayerStats();
    const skillRatio = Math.max(0.45, rawSkillDamage / 36);
    const comboMods = this.getActiveComboDamageModifiers();
    const { damage, isCrit } = calculatePlayerDamage(stats, skillRatio, 45, 10, sourceKind === 'skill', {
      skipDodge: true,
      damageBonusPct: comboMods.damageBonusPct,
    });
    const brokenNow = chest.takeDamage(damage);
    _scratchOrigin.set(chest.position.x, chest.position.y + 1.15, chest.position.z);
    this.pushDamagePopup(_scratchOrigin, damage, isCrit, false);
    this.world.spawnPunchSparks(_scratchOrigin, hitDir, brokenNow ? 52 : isCrit ? 28 : 18, isCrit ? 0xfef08a : 0xfbbf24);
    if (!playSfx('thud_heavy_pulse', { volume: 0.62 })) {
      this.sound.playCrystalHit();
    }
    if (brokenNow) {
      this.chestTargetLocked = false;
      chest.setLocked(false);
      this.autoAttackActive = false;
      this.dungeonStatus = 'loot';
      this.dungeonRemainingSec = DEMON_DUNGEON_LOOT_TIME_SEC;
      this.dungeonPhaseEndsAtMs = Date.now() + DEMON_DUNGEON_LOOT_TIME_SEC * 1000;
      this.world.spawnSlamShockwave(_scratchOrigin.set(chest.position.x, chest.position.y + 0.3, chest.position.z), 0xfde047);
      this.cameraShake = Math.max(this.cameraShake, 0.42);
      this.sound.playDivineImpact();
      this.spawnDungeonChestLoot(chest.position.x, chest.position.y, chest.position.z);
      this.pushSystemChatMessage(
        `💎 ทำลายกล่องสมบัติจอมมารสำเร็จ! รีบเก็บสมบัติที่พื้นภายใน ${DEMON_DUNGEON_LOOT_TIME_SEC} วินาทีก่อนออกจากดันเจี้ยน!`,
      );
    }
    this.hudThrottle = 1;
    return true;
  }

  private spawnDungeonChestLoot(cx: number, cy: number, cz: number): void {
    if (!this.worldDrops) return;
    const now = Date.now();
    const pieceSlots: GearPieceSlot[] = ['sword', 'bow', 'orb', 'dagger', 'helm', 'armor', 'arms', 'boots', 'ring', 'neck'];
    const rolledPiece = pieceSlots[Math.floor(Math.random() * pieceSlots.length)];
    const rollR = Math.random();
    const rolledTier: ArmorSetTier = rollR < 0.55 ? 'lv50' : 'lv40';
    const rolledPlus = Math.random() < 0.35 ? 3 : Math.random() < 0.7 ? 2 : 1;
    const lootSpecs: Array<{
      kind: 'gold' | 'upgrade_stone_normal' | 'upgrade_stone_high' | 'upgrade_stone_super' | 'gear_piece';
      amount: number;
      gearTier?: ArmorSetTier;
      gearPiece?: GearPieceSlot;
      upgradePlus?: number;
      radius: number;
      angle: number;
    }> = [
      { kind: 'gold', amount: 2500, radius: 2.0, angle: 0.0 },
      { kind: 'gold', amount: 1000, radius: 2.6, angle: Math.PI * 0.32 },
      { kind: 'upgrade_stone_normal', amount: 3, radius: 2.55, angle: Math.PI * 1.28 },
      { kind: 'upgrade_stone_high', amount: 2, radius: 2.35, angle: Math.PI * 0.64 },
      {
        kind: 'gear_piece',
        amount: 1,
        gearTier: rolledTier,
        gearPiece: rolledPiece,
        upgradePlus: rolledPlus,
        radius: 2.8,
        angle: Math.PI * 1.85,
      },
    ];
    if (Math.random() < 0.0001) {
      lootSpecs.push({ kind: 'upgrade_stone_super', amount: 1, radius: 2.15, angle: Math.PI * 0.96 });
      this.pushSystemChatMessage(
        `[ประกาศดรอปแรร์!] ${this.playerDisplayName} เปิดกล่องสมบัติบอสได้รับ หินซุปเปอร์ (0.01%)!`,
      );
    }
    for (let i = 0; i < lootSpecs.length; i++) {
      const spec = lootSpecs[i];
      const dx = cx + Math.cos(spec.angle) * spec.radius;
      const dz = cz + Math.sin(spec.angle) * spec.radius;
      const dy = this.world.surfaceHeightAt(dx, dz, cy);
      const id = `chest_loot_${now}_${i}_${Math.floor(Math.random() * 10000)}`;
      this.dungeonChestDropsMeta.set(id, {
        kind: spec.kind,
        amount: spec.amount,
        gearTier: spec.gearTier,
        gearPiece: spec.gearPiece,
        upgradePlus: spec.upgradePlus,
      });
      this.worldDrops.spawnOrUpdateDrop({
        id,
        mapId: this.mapData.mapId,
        kind: spec.kind,
        amount: spec.amount,
        x: dx,
        y: dy,
        z: dz,
        gearTier: spec.gearTier,
        gearPiece: spec.gearPiece,
        upgradePlus: spec.upgradePlus,
        createdAt: now,
      });
    }
  }

  private spawnDungeonAdds(
    kind: MonsterKind,
    points: ReadonlyArray<{ x: number; y: number; z: number }>,
    gateIdx: number | null,
    burstHex: number,
  ): void {
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const gy = this.world.surfaceHeightAt(p.x, p.z, p.y);
      const mob = new DemonMonster(p.x, p.z, this.textures, kind, gy);
      mob.setPlayerLevelForNameplate(this.playerLevel);
      mob.autoRespawn = false;
      mob.customRespawnSec = 99999;
      mob.isDemonDungeonBounded = true;
      mob.dungeonGateIdx = gateIdx;
      mob.networkId = `mon_${this.netMonsterSeq++}`;
      this.monsters.push(mob);
      this.monsterByNetId.set(mob.networkId, mob);
      this.scene.add(mob.group);
      _scratchOrigin.set(p.x, gy + 0.6, p.z);
      this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 14, burstHex);
    }
  }

  private checkAndUnlockDungeonGate(gateIdx: number): void {
    const def = DEMON_DUNGEON_ROOM_WAVES[gateIdx];
    const gateDef = DEMON_DUNGEON_GATES[gateIdx];
    const wState = this.dungeonRoomWaves[gateIdx];
    if (!def || !wState || wState.cleared) return;
    if (wState.aliveInWave > 0 || wState.wave < def.waves.length || !wState.miniBossDead) return;
    wState.cleared = true;
    if (gateDef && !this.world.isDungeonGateOpen?.(gateIdx)) {
      this.world.unlockDungeonGate?.(gateIdx);
      this.dungeonClearedGuardians = Math.min(
        DEMON_DUNGEON_GATES.length,
        this.dungeonClearedGuardians + 1,
      );
      _scratchOrigin.set(gateDef.x, gateDef.y + 1.5, gateDef.z);
      this.world.spawnSlamShockwave(_scratchOrigin, 0x34d399);
      this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 40, 0x34d399);
      playSfx('thud_heavy_pulse', { volume: 0.78 });
      playSfx('boss_slam_impact', { volume: 0.68 });
      soundManager.duckBgm(0.4, 900);
      this.sound.playDivineImpact();
      this.cameraShake = Math.max(this.cameraShake, 0.3);
      this.showDungeonWaveBanner(
        `เคลียร์ห้อง ${def.roomIndex + 1} สำเร็จ!`,
        `เปิด "${gateDef.label}" แล้ว — เดินตามเส้นนำทางสู่ห้องถัดไป`,
        'clear',
        2.8,
      );
      this.pushSystemChatMessage(
        `🔓 เคลียร์ห้อง ${def.roomIndex + 1} สำเร็จ! "${gateDef.label}" เปิดออกแล้ว (${this.dungeonClearedGuardians}/${DEMON_DUNGEON_GATES.length})`,
      );
    }
  }

  private spawnDungeonRoomWave(gateIdx: number, waveNum: number): void {
    const def = DEMON_DUNGEON_ROOM_WAVES[gateIdx];
    if (!def) return;
    const pts = def.waves[waveNum - 1] ?? [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const gy = this.world.surfaceHeightAt(p.x, p.z, p.y);
      const mob = new DemonMonster(p.x, p.z, this.textures, def.kind, gy);
      mob.setPlayerLevelForNameplate(this.playerLevel);
      mob.autoRespawn = false;
      mob.customRespawnSec = 99999;
      mob.isDemonDungeonBounded = true;
      mob.dungeonGateIdx = gateIdx;
      mob.networkId = `mon_${this.netMonsterSeq++}`;
      this.monsters.push(mob);
      this.monsterByNetId.set(mob.networkId, mob);
      this.scene.add(mob.group);
      if (waveNum >= 2) {
        _scratchOrigin.set(p.x, gy + 0.5, p.z);
        this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 14, 0xff4500);
      }
    }
    let miniBossAlive = this.dungeonRoomWaves[gateIdx]?.miniBossDead === false;
    if (waveNum === 1 && def.miniBoss) {
      const mb = def.miniBoss;
      const gy = this.world.surfaceHeightAt(mb.x, mb.z, mb.y);
      const mini = new DemonMonster(mb.x, mb.z, this.textures, mb.kind, gy);
      mini.setPlayerLevelForNameplate(this.playerLevel);
      mini.autoRespawn = false;
      mini.customRespawnSec = 99999;
      mini.isDemonDungeonBounded = true;
      mini.dungeonGateIdx = gateIdx;
      mini.isMiniBoss = true;
      mini.networkId = `mon_${this.netMonsterSeq++}`;
      this.dungeonMiniBoss = mini;
      this.monsters.push(mini);
      this.monsterByNetId.set(mini.networkId, mini);
      this.scene.add(mini.group);
      miniBossAlive = true;
    }
    this.dungeonRoomWaves[gateIdx] = {
      wave: waveNum,
      aliveInWave: pts.length,
      cleared: false,
      miniBossDead: !miniBossAlive,
    };
    if (waveNum >= 2 && pts.length > 0) {
      const center = pts[Math.floor(pts.length / 2)];
      const cx = center.x;
      const cz = center.z;
      soundManager.scheduleOnNextBeat(() => {
        if (this.disposed || this.mapData.biome !== 'demon_dungeon') return;
        _scratchOrigin.set(cx, 0.6, cz);
        this.world.spawnSlamShockwave(_scratchOrigin, 0xff3b1a);
        playSfx('boss_slam_impact', { volume: 0.62 });
        soundManager.duckBgm(0.38, 800);
        this.cameraShake = Math.max(this.cameraShake, 0.22);
      }, 240);
      this.showDungeonWaveBanner(
        `ระลอก ${waveNum}/${def.waves.length}`,
        `${def.nameHint} +${pts.length} ตัวบุกเข้ามา!`,
        'wave',
        2.3,
      );
      this.pushSystemChatMessage(
        `🔥 ระลอกที่ ${waveNum}/${def.waves.length}! ${def.nameHint} อีก ${pts.length} ตัวปรากฏตัว — กำจัดให้หมดเพื่อเปิดประตู!`,
      );
    }
  }

  private buildDungeonExitPortal(): PortalDef {
    return {
      id: 'portal_dungeon_auto_return',
      label: 'ถ้ำปีศาจ (หน้าทางเข้าดันเจี้ยน)',
      targetMapId: DEMON_CAVE_MAP_ID,
      x: 0,
      z: 0,
      colorHex: '#ef4444',
      spawnX: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnX,
      spawnZ: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnZ,
      spawnYaw: DEMON_DUNGEON_ENTRANCE_IN_CAVE.returnSpawnYaw,
    };
  }

  public exitDemonDungeon(): void {
    if (this.mapData.biome !== 'demon_dungeon') return;
    if (this.dungeonExitDispatched || this.portalTransitioning) return;
    if (!this.onPortalEnter) return;
    this.dungeonExitDispatched = true;
    this.portalTransitioning = true;
    this.onPortalEnter(this.buildDungeonExitPortal());
  }

  private getDemonDungeonHudState(): HudSnapshot['demonDungeonHud'] {
    if (this.mapData.biome !== 'demon_dungeon') return null;
    const room = getDemonDungeonRoomAt(this.charPos.x, this.charPos.z);
    const waveDef =
      room.index < DEMON_DUNGEON_ROOM_WAVES.length ? DEMON_DUNGEON_ROOM_WAVES[room.index] : null;
    const waveState = waveDef
      ? this.dungeonRoomWaves[room.index] ?? {
          wave: 1,
          aliveInWave: 0,
          cleared: false,
          miniBossDead: !waveDef.miniBoss,
        }
      : null;
    const totalWaves = waveDef ? waveDef.waves.length : 1;
    const curWaveSize = waveDef
      ? (waveDef.waves[Math.max(0, (waveState?.wave ?? 1) - 1)]?.length ?? 0) +
        (waveDef.miniBoss ? 1 : 0)
      : 1;
    const curAlive = waveState
      ? waveState.aliveInWave + (!waveState.miniBossDead ? 1 : 0)
      : this.bossMonster && this.bossMonster.state !== 'dead'
        ? 1
        : 0;
    const roomCleared = waveState ? waveState.cleared : this.dungeonStatus === 'victory';
    let objective = room.hint;
    if (this.dungeonStatus === 'chest') {
      objective = 'ตีกล่องสมบัติบอสให้แตก! (ไม่ทันจะออกจากดันทันที)';
    } else if (this.dungeonStatus === 'loot') {
      objective = `เก็บสมบัติบนพื้นให้ทัน! (${Math.max(0, Math.ceil(this.dungeonRemainingSec))} วิ)`;
    } else if (this.dungeonStatus === 'victory') {
      objective = 'ปราบบอสจอมมาร Lv.70 สำเร็จ! กำลังกลับหน้าทางเข้าดันเจี้ยน';
    } else if (this.dungeonStatus === 'timeout') {
      objective = 'หมดเวลา 10 นาที! กำลังกลับหน้าทางเข้าดันเจี้ยน';
    } else if (room.index < 5 && (roomCleared || this.world.isDungeonGateOpen?.(room.index))) {
      objective = 'ประตูเปิดแล้ว! เดินตามเส้นนำทางสู่ห้องถัดไป';
    } else if (waveDef && waveState) {
      if (waveDef.miniBoss) {
        objective = waveState.miniBossDead
          ? `กำจัดองครักษ์ที่เหลือ ${waveState.aliveInWave} ตัว`
          : `ปราบมินิบอส Lv.${waveDef.miniBoss.level} · เหลือรวม ${curAlive} ตัว`;
      } else {
        objective = `ระลอก ${waveState.wave}/${totalWaves} · เหลือ ${curAlive}/${Math.max(1, curWaveSize)} ตัว`;
      }
    }
    const timeLimitSec =
      this.dungeonStatus === 'chest'
        ? DEMON_DUNGEON_CHEST_TIME_SEC
        : this.dungeonStatus === 'loot'
          ? DEMON_DUNGEON_LOOT_TIME_SEC
          : DEMON_DUNGEON_TIME_LIMIT_SEC;
    return {
      active: true,
      roomNumber: room.number,
      totalRooms: 6,
      roomName: room.name,
      objective,
      remainingSec: Math.max(0, this.dungeonRemainingSec),
      timeLimitSec,
      clearedGuardians: this.dungeonClearedGuardians,
      totalGuardians: DEMON_DUNGEON_GATES.length,
      roomWave: waveState ? waveState.wave : 1,
      roomTotalWaves: totalWaves,
      roomAlive: curAlive,
      roomWaveSize: Math.max(1, curWaveSize),
      roomCleared,
      status: this.dungeonStatus,
      clearTimeSec: this.dungeonClearTimeSec,
      returnCountdownSec: Math.max(0, this.dungeonReturnCountdownSec),
      chestHp: this.dungeonChest ? Math.max(0, Math.ceil(this.dungeonChest.hp)) : undefined,
      chestMaxHp: this.dungeonChest ? this.dungeonChest.maxHp : undefined,
    };
  }

  private isMonsterOnSameFloor(m: DemonMonster, refY: number = this.charPos.y): boolean {
    if (this.mapData.biome !== 'pharaoh_temple') return true;
    return Math.abs(m.position.y - refY) <= 5.8;
  }

  private spawnGuardsForMap(): void {
    const spawns =
      this.mapData.biome === 'village'
        ? this.mapData.guardSpawns.length === 1 && this.mapData.guardSpawns[0].patrolRadius <= 0.05
          ? this.mapData.guardSpawns
          : [{ x: -22.13, z: 5.0, patrolRadius: 0, yaw: 1.2, name: 'ทหารยาม' }]
        : this.mapData.guardSpawns;
    for (let i = 0; i < spawns.length; i++) {
      const guard = new VillageGuard(spawns[i], this.textures, i);
      this.guards.push(guard);
      this.scene.add(guard.group);
      if (this.mapData.biome === 'village') {
        this.world.colliders.push({ x: spawns[i].x, z: spawns[i].z, radius: 0.65 });
      }
    }
    this.syncVillageBlacksmithNpc();
  }

  private syncVillageBlacksmithNpc(): void {
    if (this.blacksmithNpc) {
      this.blacksmithNpc.dispose();
      this.blacksmithNpc = null;
    }
    for (let i = 0; i < this.villageNpcs.length; i++) {
      this.villageNpcs[i].dispose();
    }
    this.villageNpcs.length = 0;

    if (this.mapData.biome === 'village') {
      // Zone 2 — Blacksmith Forge east of the river (well clear of waterwheel & lower bridge)
      const nx = 39.2;
      const nz = 15.8;
      const ny = this.world.surfaceHeightAt(nx, nz);
      this.blacksmithNpc = new BlacksmithNpc(this.scene, this.textures, nx, ny, nz, -1.35);
      this.world.colliders.push({ x: nx, z: nz, radius: 0.72 });

      const placements: Array<{
        kind: 'shopkeeper' | 'skill_master' | 'village_chief';
        x: number;
        z: number;
        rotY: number;
      }> = [
        // Zone 5 — General Store clear front entrance (unobstructed by awning, jars, barrels, or lamp post)
        { kind: 'shopkeeper', x: -8.0, z: 10.2, rotY: 0.42 },
        // Zone 4 — Skill Master on elevated NW palisade terrace (y = 3.2)
        { kind: 'skill_master', x: -39.5, z: -13.5, rotY: 1.05 },
        // Zone 3 — Village Chief on elevated North Center courtyard plateau (y = 3.8)
        { kind: 'village_chief', x: 0.0, z: -33.2, rotY: 0.0 },
      ];
      for (const p of placements) {
        const py = this.world.surfaceHeightAt(p.x, p.z);
        const npc = new VillageNpc(this.scene, this.textures, p.kind, p.x, py, p.z, p.rotY);
        this.villageNpcs.push(npc);
        this.world.colliders.push({ x: p.x, z: p.z, radius: 0.72 });
      }
      this.syncStoryNpcBadges();
    }
  }

  private syncStoryNpcBadges(): void {
    const lv = this.playerLevel;
    const st = this.storyQuestState;
    if (this.blacksmithNpc) {
      this.blacksmithNpc.setQuestBadgeStatus(getQuestStatusForNpc(st, 'blacksmith', lv));
    }
    for (let i = 0; i < this.villageNpcs.length; i++) {
      const npc = this.villageNpcs[i];
      npc.setQuestBadgeStatus(getQuestStatusForNpc(st, npc.kind, lv));
    }
    if (this.guards.length > 0) {
      this.guards[0].setQuestBadgeStatus(getQuestStatusForNpc(st, 'guard', lv));
    }
  }

  private spawnMonsterCluster(sp: WorldMapData['monsterSpawns'][number]): void {
    const count = Math.max(1, Math.min(4, sp.count ?? 3));
    const offsets: Array<[number, number]> = [
      [-2.6, 1.8],
      [2.6, 1.8],
      [0, -2.6],
      [2.8, -2.2],
    ];
    const isHeavenForest = this.mapData.biome === 'heaven_forest';
    for (let i = 0; i < count; i++) {
      const [ox, oz] = offsets[i % offsets.length];
      let mx = count === 1 ? sp.x : sp.x + ox;
      let mz = count === 1 ? sp.z : sp.z + oz;
      if (isHeavenForest) {
        if (sp.kind === 'lv3_deer') {
          mz = Math.max(98, Math.min(140, mz));
        } else if (sp.kind === 'lv5_fierce_deer') {
          mz = Math.max(56, Math.min(92, mz));
        } else if (sp.kind === 'lv6_wolf') {
          mz = Math.max(14, Math.min(48, mz));
        } else if (sp.kind === 'lv9_alpha_wolf') {
          mz = Math.max(-25, Math.min(8, mz));
        } else if (sp.kind === 'lv11_bear') {
          mz = Math.max(-75, Math.min(-31, mz));
        } else if (sp.kind === 'lv15_black_bear') {
          mz = Math.max(-132, Math.min(-81, mz));
        }
        if (Math.abs(mx) < 11.5 && mz > -74 && mz < 152) {
          mx = sp.x >= 0 ? 12.2 : -12.2;
        }
      }
      const gy = this.world.surfaceHeightAt(mx, mz, sp.y);
      const mob = new DemonMonster(mx, mz, this.textures, sp.kind, gy);
      mob.setPlayerLevelForNameplate(this.playerLevel);
      mob.setQuestIconVisible(this.isMonsterTargetedByAnyQuest(mob));
      if (sp.respawnSec) {
        mob.customRespawnSec = sp.respawnSec;
      }
      mob.networkId = `mon_${this.netMonsterSeq++}`;
      this.monsters.push(mob);
      this.monsterByNetId.set(mob.networkId, mob);
      this.scene.add(mob.group);
    }
  }

  private isLv33QuestActive(): boolean {
    return (
      this.transformQuestStatus === 'active' &&
      !this.transformUnlocked &&
      this.transformQuestKills < 50
    );
  }

  private isMonsterTargetedByAnyQuest(mob: DemonMonster): boolean {
    if (this.isLv33QuestActive() && mob.level === 33) {
      return true;
    }
    const active = getActiveStoryQuest(this.storyQuestState);
    if (!active || active.objectiveType === 'talk_npc') {
      return false;
    }
    if (this.storyQuestState.activeProgress >= active.targetCount) {
      return false;
    }
    if (active.targetMapId !== this.mapData.mapId) {
      return false;
    }
    if (active.objectiveType === 'kill_boss' && !mob.isBoss) {
      return false;
    }
    if (
      active.targetMonsterKinds &&
      active.targetMonsterKinds.length > 0 &&
      !active.targetMonsterKinds.includes(mob.kind)
    ) {
      return false;
    }
    return true;
  }

  private syncQuestIconsOnMonsters(): void {
    for (let i = 0; i < this.monsters.length; i++) {
      const mob = this.monsters[i];
      mob.setQuestIconVisible(this.isMonsterTargetedByAnyQuest(mob));
    }
  }

  private refreshAllMonsterNameplateColors(): void {
    for (let i = 0; i < this.monsters.length; i++) {
      const mob = this.monsters[i];
      mob.setPlayerLevelForNameplate(this.playerLevel);
      mob.setQuestIconVisible(this.isMonsterTargetedByAnyQuest(mob));
    }
  }

  private isPlayerInPortalSafeZone(): boolean {
    if (this.mapData.biome === 'pharaoh_temple' && this.charPos.y < -4.5) {
      return false;
    }
    return isPointInsidePortalSafeZone(
      this.charPos.x,
      this.charPos.z,
      this.mapData.portals,
      PORTAL_SAFE_ZONE_RADIUS,
    );
  }

  private spawnBossAndPrewarm(): void {
    const bossKind = this.getBossKindForMap(this.mapData);
    if (bossKind) {
      const bx = this.mapData.bossSpawn.x;
      const bz = this.mapData.bossSpawn.z;
      const hintY = this.mapData.biome === 'pharaoh_temple' ? PHARAOH_BOSS_CONFIG.y : undefined;
      const by = this.world.surfaceHeightAt(bx, bz, hintY);
      this.bossMonster = new DemonMonster(bx, bz, this.textures, bossKind, by);
      if (this.mapData.biome === 'pharaoh_temple') {
        this.bossMonster.yaw = PHARAOH_BOSS_CONFIG.yaw;
        this.bossMonster.group.rotation.y = PHARAOH_BOSS_CONFIG.yaw;
      } else if (this.mapData.biome === 'demon_dungeon') {
        this.bossMonster.yaw = DEMON_DUNGEON_BOSS_CONFIG.yaw;
        this.bossMonster.group.rotation.y = DEMON_DUNGEON_BOSS_CONFIG.yaw;
        this.bossMonster.autoRespawn = false;
        this.bossMonster.customRespawnSec = 99999;
        this.bossMonster.isDemonDungeonBounded = true;
      }
      this.bossMonster.networkId = 'boss_main';
      this.monsters.push(this.bossMonster);
      this.monsterByNetId.set('boss_main', this.bossMonster);
      this.scene.add(this.bossMonster.group);
    } else {
      this.bossMonster = null;
    }
    this.bossSpawnTimer = BOSS_SPAWN_INTERVAL_SEC;

    this.snapCameraToCharacter();

    if (!this.isSoftwareGl) {
      for (const tex of Object.values(this.textures)) {
        if (tex instanceof THREE.Texture) {
          this.renderer.initTexture(tex);
        }
      }
      this.renderer.compile(this.scene, this.camera);
    }
    this.skills.finishPrewarm();
    this.arrows.finishPrewarm();
  }

  public setOnPortalEnter(cb: (portal: PortalDef) => void): void {
    this.onPortalEnter = cb;
  }

  public setPortalTransitionBusy(busy: boolean): void {
    this.portalTransitioning = busy;
    if (!busy) {
      this.portalCooldown = 1.6;
      this.portalDwellTimer = 0;
    }
  }

  public tryConsumeDungeonTicketForPortal(portal: PortalDef): { ok: boolean; message?: string } {
    if (portal.targetMapId !== DEMON_DUNGEON_MAP_ID) {
      return { ok: true };
    }
    if (this.playerLevel < 30) {
      const message = 'ต้องมีเลเวล 30 ขึ้นไปจึงจะเข้าดันเจี้ยนบัลลังก์จอมมารได้';
      this.portalCooldown = 2.0;
      this.portalDwellTimer = 0;
      this.showSocialToast(false, message);
      this.pushSystemChatMessage(`⛔ ${message}`);
      return { ok: false, message };
    }
    if ((this.inventory.dungeonTickets ?? 0) < 1) {
      const message = 'ต้องใช้ ใบดัน (LV30+) 1 ใบ — ซื้อได้ที่ร้านค้า NPC ราคา 10,000 Gold';
      this.portalCooldown = 2.0;
      this.portalDwellTimer = 0;
      this.showSocialToast(false, message);
      this.pushSystemChatMessage(`🎫 ${message}`);
      return { ok: false, message };
    }
    this.inventory.dungeonTickets -= 1;
    playSfx('pickup_item_general', { volume: 0.72 });
    this.pushSystemChatMessage(
      `🎫 ใช้ ใบดัน (LV30+) 1 ใบ เพื่อเข้าสู่ดันเจี้ยนบัลลังก์จอมมาร (คงเหลือ ${this.inventory.dungeonTickets} ใบ)`,
    );
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return { ok: true };
  }

  public async transitionToMap(
    nextMapData: WorldMapData,
    spawnOverride?: { x: number; z: number; yaw: number },
    yieldFrame?: () => Promise<void>,
    onProgress?: (pct: number, label: string) => void,
  ): Promise<void> {
    this.portalTransitioning = true;
    this.stopMining();
    this.setLockedTarget(null);
    this.bowLockedTarget = null;
    this.autoAttackActive = false;
    this.keys.clear();
    this.joystickVec.x = 0;
    this.joystickVec.y = 0;
    this.cancelAssassinHighSkills(false);

    onProgress?.(48, `กำลังเคลียร์ข้อมูลพื้นที่เดิมและเตรียมฉาก "${nextMapData.name}"...`);

    for (let i = 0; i < this.monsters.length; i++) {
      this.scene.remove(this.monsters[i].group);
      this.monsters[i].dispose();
    }
    this.monsters.length = 0;
    this.monsterByNetId.clear();
    this.netMonstersMap.clear();
    this.netMonsterSeq = 0;
    this.bossMonster = null;
    this.monsterProjectiles?.clear();
    this.bossSkillVfx?.clear();
    this.remotePlayers?.clear();
    this.worldDrops?.clear();
    this.damageNumbers3d?.clear();
    this.clearDungeonChestAndGuide();

    for (let i = 0; i < this.guards.length; i++) {
      this.scene.remove(this.guards[i].group);
      this.guards[i].dispose();
    }
    this.guards.length = 0;
    if (this.blacksmithNpc) {
      this.blacksmithNpc.dispose();
      this.blacksmithNpc = null;
    }
    this.nearbyBlacksmith = false;
    for (let i = 0; i < this.villageNpcs.length; i++) {
      this.villageNpcs[i].dispose();
    }
    this.villageNpcs.length = 0;
    this.nearbyShopNpc = false;
    this.nearbySkillMaster = false;
    this.nearbyVillageChief = false;
    this.nearbyGuard = false;

    this.scene.remove(this.terrain);
    this.terrain.geometry.dispose();
    (this.terrain.material as THREE.Material).dispose();

    this.scene.remove(this.grassField.group, this.grassField.flowersMesh);
    this.grassField.dispose();

    this.world.dispose();
    this.mapData = nextMapData;
    this.sound.setEnvironment(nextMapData.biome);

    onProgress?.(60, `กำลังสร้างภูมิประเทศ "${nextMapData.name}"...`);
    this.terrain = createTerrainMesh(
      this.textures,
      nextMapData.biome,
      nextMapData.playableRadius,
      nextMapData.terrainSize,
    );
    this.scene.add(this.terrain);
    this.grassField = createInstancedGrassField(this.isMobile, nextMapData.biome);
    this.scene.add(this.grassField.group, this.grassField.flowersMesh);

    if (yieldFrame) {
      await yieldFrame();
      this.world = await createFantasyWorldAsync(
        this.scene,
        this.textures,
        this.isSoftwareGl,
        this.isMobile,
        nextMapData,
        yieldFrame,
        (label) => onProgress?.(74, label),
      );
    } else {
      this.world = createFantasyWorld(
        this.scene,
        this.textures,
        this.isSoftwareGl,
        this.isMobile,
        nextMapData,
      );
    }

    this.camera.far = this.computeCameraFar(this.settings.quality);
    this.camera.updateProjectionMatrix();
    this.world.setQuality(this.settings.quality);
    this.grassField.setQuality(this.settings.quality);
    this.skills.setQuality(this.settings.quality);
    this.archerWindVfx?.setQuality(this.settings.quality);
      this.stormPhoenixVfx?.setQuality(this.settings.quality);
      this.elfLv40Vfx?.setQuality(this.settings.quality);
      this.elfLv35Vfx?.setQuality(this.settings.quality);
      this.mageLv35Vfx?.setQuality(this.settings.quality);
      this.mageLv40Vfx?.setQuality(this.settings.quality);
      this.mageLv50Vfx?.setQuality(this.settings.quality);
      this.knightLv35Vfx?.setQuality(this.settings.quality);
      this.knightLv40Vfx?.setQuality(this.settings.quality);
      this.knightLv50Vfx?.setQuality(this.settings.quality);
      this.assassinLv35Vfx?.setQuality(this.settings.quality);
      this.assassinLv40Vfx?.setQuality(this.settings.quality);
      this.assassinLv50Vfx?.setQuality(this.settings.quality);
    this.world.setAtmosphere(this.atmosphere);
    this.remotePlayers?.setQuality(this.settings.quality);
    this.remotePlayers?.setVisualSystems(this.arrows, this.skills, this.world, () => this.monsters, this.slideVfx);
    ensureFrustumCullingAndBounds(this.scene);
    applyOptimalTextureAnisotropy(
      this.scene,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.settings.quality,
      this.isMobile,
    );
    this.shadowLastSnapX = Number.NaN;
    this.renderer.shadowMap.needsUpdate = this.renderer.shadowMap.enabled;
    this.updateLightingAndPost();

    onProgress?.(82, `กำลังโหลดโมเดลมอนสเตอร์สำหรับ "${nextMapData.name}"...`);
    const nextBossKind = this.getBossKindForMap(nextMapData);
    if (shouldUseLowMemoryAssetMode()) {
      retainOnlyMonsterGlbFiles(getMonsterGlbFilesForMap(nextMapData, nextBossKind));
      if (nextMapData.biome === 'ghost_wasteland' || nextMapData.biome === 'pharaoh_temple') {
        await preloadPharaohWorldModels();
      }
    }
    await preloadMonsterGlbModelsForMap(
      nextMapData,
      nextBossKind,
      (frac, label) => {
        onProgress?.(Math.round(82 + frac * 6), label);
      },
    );

    onProgress?.(88, `กำลังอัญเชิญมอนสเตอร์และผู้พิทักษ์ใน "${nextMapData.name}"...`);
    if (yieldFrame) await yieldFrame();

    this.spawnGuardsForMap();
    this.resetDungeonRunState();
    if (nextMapData.biome === 'demon_dungeon') {
      for (let i = 0; i < DEMON_DUNGEON_ROOM_WAVES.length; i++) {
        this.spawnDungeonRoomWave(i, 1);
      }
      this.spawnBossAndPrewarm();
      this.showDungeonWaveBanner(
        'ดันเจี้ยนบัลลังก์จอมมาร',
        '6 ห้องต่อเนื่อง · ระลอกมอนสเตอร์ Lv.55–63 · บอส Lv.65 & Lv.70',
        'boss',
        3.0,
      );
      this.pushSystemChatMessage(
        '⚔️ เข้าสู่ "ดันเจี้ยนบัลลังก์จอมมาร" (6 ห้องต่อเนื่อง)! มีเวลา 10 นาที — เคลียร์เวฟ Lv.55–63, มินิบอส Lv.65 (ห้อง 4) และจอมมาร Lv.70 (ห้อง 6)!',
      );
    } else {
      for (const sp of nextMapData.monsterSpawns) {
        this.spawnMonsterCluster(sp);
      }
      this.spawnBossAndPrewarm();
    }

    onProgress?.(96, `เตรียมฉาก "${nextMapData.name}" เรียบร้อยแล้ว`);
    if (yieldFrame) await yieldFrame();

    const rawSp = spawnOverride ?? nextMapData.playerSpawn;
    let spX = rawSp.x;
    let spZ = rawSp.z;
    let spYaw = rawSp.yaw;
    if (nextMapData.mapId === VILLAGE_MAP_ID) {
      const dx = spX - VILLAGE_PLAZA_CENTER.x;
      const dz = spZ - VILLAGE_PLAZA_CENTER.z;
      const dist = Math.hypot(dx, dz);
      if (!Number.isFinite(dist) || dist > VILLAGE_PLAZA_SPAWN_RADIUS) {
        spX = VILLAGE_PLAZA_SPAWN.x;
        spZ = VILLAGE_PLAZA_SPAWN.z;
        spYaw = VILLAGE_PLAZA_SPAWN.yaw;
      }
    }
    const spawnY = this.world.surfaceHeightAt(spX, spZ);
    this.charPos.set(spX, spawnY, spZ);
    this.prevCharPos.copy(this.charPos);
    this.charYaw = spYaw;
    this.verticalVel = 0;
    this.isGrounded = true;
    this.character.group.position.copy(this.charPos);
    this.character.group.rotation.y = this.charYaw;
    this.snapCameraToCharacter();

    this.mpClient.sendSwitchMap(nextMapData.mapId, spX, spawnY, spZ, spYaw);
    const authUid = this.activeUserId || this.selfNetId;
    const authName = sanitizeSafeCharacterName(this.playerDisplayName, 'Knight', 48, {
      allowGm: this.isGmAccount,
    });
    if (authUid && nextMapData.mapId) {
      this.mpClient.send({ type: 'auth', uid: authUid, roomId: nextMapData.mapId, characterName: authName });
    }

    this.portalCooldown = 2.2;
    this.portalDwellTimer = 0;
    this.portalStayId = null;
    this.nearbyPortal = null;
    this.portalTransitioning = false;
    this.pharaohFloorIdx = 0;
    this.clearQuestPathCache();
    this.hudThrottle = 1;
    if (!this.gameplayPaused) {
      this.syncSceneBgm(true);
    }
    onProgress?.(100, `เข้าสู่ "${nextMapData.name}" สำเร็จ`);
  }

  private snapCameraToCharacter(): void {
    const horiz = Math.cos(this.camPitch) * this.camDist;
    const vert = Math.sin(this.camPitch) * this.camDist;
    this.smoothCamLook.set(this.charPos.x, this.charPos.y + this.camLookOffsetY, this.charPos.z);
    const desiredY = this.clampPharaohCameraY(
      this.charPos.x + Math.sin(this.camYaw) * horiz,
      this.charPos.y + this.camLookOffsetY + vert,
      this.charPos.z + Math.cos(this.camYaw) * horiz,
    );
    this.smoothCamPos.set(
      this.charPos.x + Math.sin(this.camYaw) * horiz,
      desiredY,
      this.charPos.z + Math.cos(this.camYaw) * horiz,
    );
    this.camera.position.copy(this.smoothCamPos);
    this.camera.lookAt(this.smoothCamLook);
  }

  private clampPharaohCameraY(camX: number, camY: number, camZ: number): number {
    if (this.mapData.biome !== 'pharaoh_temple') return camY;
    const floorElevations = [0, -12, -24];
    for (let i = floorElevations.length - 1; i >= 0; i--) {
      const slabY = floorElevations[i];
      if (this.charPos.y >= slabY - 2.8) continue;
      // Leave stairwell cutout and stair entry unobstructed so looking up/down stays clear
      const stairSide = i === 1 ? -1 : 1;
      const inStairShaft =
        Math.abs(camX - stairSide * 31.0) <= 5.2 && camZ >= -12.5 && camZ <= 13.0;
      if (inStairShaft) continue;
      return Math.min(camY, slabY - 1.35);
    }
    return camY;
  }

  private getPharaohFloorInfo(): { floor: number; label: string; hint: string } | null {
    if (this.mapData.biome !== 'pharaoh_temple') return null;
    const y = this.charPos.y;
    const thresholds = [-6, -18, -30];
    const hyst = 0.8;
    while (this.pharaohFloorIdx < 3 && y < thresholds[this.pharaohFloorIdx] - hyst) {
      this.pharaohFloorIdx++;
    }
    while (this.pharaohFloorIdx > 0 && y > thresholds[this.pharaohFloorIdx - 1] + hyst) {
      this.pharaohFloorIdx--;
    }
    if (this.pharaohFloorIdx === 0) {
      return { floor: 1, label: 'ชั้น 1', hint: 'ลงชั้น 2 ได้ที่บันไดปีกขวา (+X)' };
    }
    if (this.pharaohFloorIdx === 1) {
      return { floor: 2, label: 'ชั้น 2', hint: 'ลงชั้น 3 ปีกซ้าย (-X) · ขึ้นชั้น 1 ปีกขวา (+X)' };
    }
    if (this.pharaohFloorIdx === 2) {
      return { floor: 3, label: 'ชั้น 3', hint: 'ลงชั้น 4 ปีกขวา (+X) · ขึ้นชั้น 2 ปีกซ้าย (-X)' };
    }
    return { floor: 4, label: 'ชั้น 4', hint: 'ชั้นล่างสุด · ขึ้นชั้น 3 บันไดปีกขวา (+X)' };
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.handleResize();
      });
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pagehide', this.handlePageClose);
    window.addEventListener('beforeunload', this.handlePageClose);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('contextmenu', this.handleCanvasContextMenu);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    canvas.addEventListener('wheel', this.handleWheel, { passive: true });
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.joystickVec.x = 0;
    this.joystickVec.y = 0;
    this.activePointers.clear();
    this.pointerMeta.clear();
    this.lastPinchDist = null;
  };

  private handleCanvasContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private setMouseMoveDestination(worldX: number, worldZ: number): void {
    const maxR = Math.max(8, this.mapData.playableRadius - 1.2);
    const len = Math.hypot(worldX, worldZ);
    const clampedX = len > maxR ? (worldX / len) * maxR : worldX;
    const clampedZ = len > maxR ? (worldZ / len) * maxR : worldZ;
    this.mouseMoveTarget = { x: clampedX, z: clampedZ };
    this.mouseMoveLastDist = Math.hypot(clampedX - this.charPos.x, clampedZ - this.charPos.z);
    this.mouseMoveStuckTimer = 0;
    this.mouseMoveMarkerAge = 0;

    if (!this.mouseMoveMarker) {
      const geo = new THREE.RingGeometry(0.28, 0.44, 28);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.mouseMoveMarker = new THREE.Mesh(geo, mat);
      this.mouseMoveMarker.renderOrder = 3;
      this.scene.add(this.mouseMoveMarker);
    }
    const gy = this.world.surfaceHeightAt(clampedX, clampedZ, this.charPos.y);
    this.mouseMoveMarker.position.set(clampedX, gy + 0.08, clampedZ);
    this.mouseMoveMarker.visible = true;
    this.mouseMoveMarker.scale.setScalar(1);
  }

  private clearMouseMoveTarget(): void {
    this.mouseMoveTarget = null;
    this.mouseMoveStuckTimer = 0;
    this.mouseMoveLastDist = Infinity;
    if (this.mouseMoveMarker) {
      this.mouseMoveMarker.visible = false;
    }
  }

  private cycleNearestMonsterTarget(): void {
    const candidates: Array<{ mob: DemonMonster; dist: number }> = [];
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead') continue;
      if (!this.isMonsterOnSameFloor(m)) continue;
      const dist = Math.hypot(m.position.x - this.charPos.x, m.position.z - this.charPos.z);
      if (dist <= 26) {
        candidates.push({ mob: m, dist });
      }
    }
    if (candidates.length === 0) return;
    candidates.sort((a, b) => a.dist - b.dist);
    const curIdx = this.lockedTarget
      ? candidates.findIndex((c) => c.mob === this.lockedTarget)
      : -1;
    const next = candidates[(curIdx + 1) % candidates.length].mob;
    this.setLockedTarget(next, true);
    if (!this.pvpState.active) {
      this.clearSelectedPlayerTarget();
    }
  }

  private stopBackgroundPowerSaveLoop(): void {
    if (this.bgIntervalId) {
      window.clearInterval(this.bgIntervalId);
      this.bgIntervalId = 0;
    }
  }

  private startBackgroundPowerSaveLoop(): void {
    if (this.disposed || this.pageClosed || this.bgIntervalId) return;
    this.lastBgTickMs = performance.now();
    // Throttled 4Hz headless simulation: keeps auto-hunt/combat/buffs running while skipping 3D WebGL rendering to save battery & CPU heat.
    this.bgIntervalId = window.setInterval(() => {
      if (this.disposed || this.pageClosed || !document.hidden || this.gameplayPaused) return;
      const now = performance.now();
      const elapsedSec = Math.min(0.6, Math.max(0.05, (now - this.lastBgTickMs) * 0.001));
      this.lastBgTickMs = now;
      let remaining = elapsedSec;
      while (remaining > 0.001) {
        const step = Math.min(0.05, remaining);
        this.simElapsed += step;
        this.stepSimulation(step, this.simElapsed);
        remaining -= step;
      }
    }, 250);
  }

  private handlePageClose = (): void => {
    this.pageClosed = true;
    this.stopBackgroundPowerSaveLoop();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.frameId = 0;
    this.keys.clear();
    this.activePointers.clear();
    this.joystickVec.x = 0;
    this.joystickVec.y = 0;
  };

  private handleVisibilityChange = (): void => {
    soundManager.handleVisibilityChange(document.hidden);
    this.keys.clear();
    this.activePointers.clear();
    this.lastPinchDist = null;
    this.joystickVec.x = 0;
    this.joystickVec.y = 0;
    this.lastFrameMs = performance.now();
    this.clock.getDelta();
    if (document.hidden) {
      // Enter power-saving background simulation: pause WebGL rendering loop and run throttled headless tick.
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
      this.startBackgroundPowerSaveLoop();
    } else {
      this.stopBackgroundPowerSaveLoop();
      this.syncDungeonRemainingFromWallClock();
      this.emitHudSnapshot();
      if (!this.disposed && !this.pageClosed && !this.frameId && this.bgLoopTickFn) {
        this.frameId = this.isSoftwareGl
          ? window.setTimeout(this.bgLoopTickFn, 16)
          : requestAnimationFrame(this.bgLoopTickFn);
      }
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      const bloomScale = this.isMobile ? 0.32 : 0.45;
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(w * bloomScale)),
        Math.max(1, Math.floor(h * bloomScale)),
      );
    }
  };

  private computeCameraFar(_quality: QualityLevel): number {
    const indoor =
      this.mapData.biome === 'demon_cave' ||
      this.mapData.biome === 'pharaoh_temple' ||
      this.mapData.biome === 'demon_dungeon';
    // Always keep the far plane comfortably beyond the sky dome radius (760m valley / 420m other) so the sky & peaks never clip to black
    return indoor ? 720 : 1400;
  }

  private computeTargetDpr(quality: QualityLevel): number {
    return computeOptimalDpr(quality, this.isMobile, this.isSoftwareGl, this.adaptiveDprScale);
  }

  private ensureComposer(w: number, h: number, dpr: number): void {
    if (this.isSoftwareGl || this.composer) return;
    const safeW = Math.max(1, Math.floor(w));
    const safeH = Math.max(1, Math.floor(h));
    this.hdrRT = new THREE.WebGLRenderTarget(safeW, safeH, {
      type: THREE.HalfFloatType,
      samples: 0,
      depthBuffer: true,
    });
    this.composer = new EffectComposer(this.renderer, this.hdrRT);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(safeW, safeH);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloomScale = this.isMobile ? 0.32 : 0.45;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(safeW * bloomScale)), Math.max(1, Math.floor(safeH * bloomScale))),
      0.16,
      0.55,
      1.06,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  private disposeComposer(): void {
    if (!this.composer) return;
    this.composer.dispose();
    this.composer = null;
    this.hdrRT?.dispose();
    this.hdrRT = null;
    this.bloomPass?.dispose();
    this.bloomPass = null;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.gameplayPaused) return;
    if (this.isPlayerDead) {
      if ((e.code === 'Enter' || e.code === 'Space') && this.playerDeathTimer >= 0.95 && !e.repeat) {
        e.preventDefault();
        if (this.onRespawnRequested) {
          this.onRespawnRequested();
        } else {
          this.respawnPlayer();
        }
      }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) this.triggerJump();
      return;
    }
    if (e.code === 'KeyJ' || e.code === 'KeyF') {
      e.preventDefault();
      if (!e.repeat) this.triggerAttack();
      return;
    }
    if (e.code === 'KeyE') {
      e.preventDefault();
      if (!e.repeat) {
        if (this.nearbyBlacksmith && this.onBlacksmithInteract) {
          this.onBlacksmithInteract();
          return;
        }
        if (this.nearbyShopNpc && this.onShopInteract) {
          this.onShopInteract();
          return;
        }
        if (this.nearbySkillMaster && this.onSkillMasterInteract) {
          this.onSkillMasterInteract();
          return;
        }
        if (this.nearbyVillageChief && this.onVillageChiefInteract) {
          this.onVillageChiefInteract();
          return;
        }
        if (this.nearbyGuard && this.onGuardInteract) {
          this.onGuardInteract();
          return;
        }
        if (this.getNearbyOre()) {
          this.startMining(false);
          return;
        }
        this.triggerSlide();
      }
      return;
    }
    if (e.code === 'KeyC' || e.code === 'ControlLeft' || e.code === 'ShiftLeft') {
      e.preventDefault();
      if (!e.repeat) this.triggerSlide();
      return;
    }
    if (e.code === 'KeyR' || e.code === 'KeyT') {
      e.preventDefault();
      if (!e.repeat) this.triggerTransform();
      return;
    }
    if (e.code === 'KeyZ' && !e.repeat) {
      e.preventDefault();
      this.toggleAutoHunt();
      return;
    }
    if (e.code === 'KeyQ' && !e.repeat) {
      e.preventDefault();
      this.toggleComboMode();
      return;
    }
    if (e.code === 'Tab' && !e.repeat) {
      e.preventDefault();
      this.cycleNearestMonsterTarget();
      return;
    }
    if (e.code === 'Enter' && !e.repeat && !this.isMobile) {
      const target = e.target as HTMLElement | null;
      if (!target || (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && !target.isContentEditable)) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('aether:focus-chat'));
        return;
      }
    }
    for (let slotIdx = 0; slotIdx < 9; slotIdx++) {
      const n = slotIdx + 1;
      if (e.code === `Digit${n}` || e.code === `Numpad${n}`) {
        e.preventDefault();
        if (!e.repeat) this.triggerSkillBarSlot(slotIdx);
        return;
      }
    }
    if (e.code === 'KeyH') {
      e.preventDefault();
      if (!e.repeat) this.useInventoryItem('hp_potion');
      return;
    }
    if (e.code === 'KeyG') {
      e.preventDefault();
      if (!e.repeat) this.useInventoryItem('divine_elixir');
      return;
    }
    if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
      e.preventDefault();
      this.adjustZoomMultiplier(0.45);
      return;
    }
    if (e.code === 'Equal' || e.code === 'NumpadAdd') {
      e.preventDefault();
      this.adjustZoomMultiplier(-0.45);
      return;
    }
    if (
      e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD' ||
      e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight'
    ) {
      this.clearMouseMoveTarget();
    }
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.gameplayPaused) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const isMulti = this.activePointers.size >= 2;
    this.pointerMeta.set(e.pointerId, {
      startX: e.clientX,
      startY: e.clientY,
      downTime: performance.now(),
      dragged: false,
      multiTouch: isMulti,
    });
    if (isMulti) {
      for (const meta of this.pointerMeta.values()) {
        meta.multiTouch = true;
      }
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const prev = this.activePointers.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    const meta = this.pointerMeta.get(e.pointerId);
    if (meta && !meta.dragged) {
      if (Math.hypot(e.clientX - meta.startX, e.clientY - meta.startY) > 6) {
        meta.dragged = true;
      }
    }

    if (this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (this.lastPinchDist !== null) {
        const delta = this.lastPinchDist - dist;
        this.targetCamDist = THREE.MathUtils.clamp(
          this.targetCamDist + delta * 0.048,
          MIN_CAM_DIST,
          MAX_CAM_DIST,
        );
      }
      this.lastPinchDist = dist;
      return;
    }

    if (meta && !meta.dragged) {
      return;
    }

    // Responsive, effortless free camera rotation
    this.camYaw -= dx * 0.0072;
    this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch + dy * 0.0056, -0.28, 1.18);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const meta = this.pointerMeta.get(e.pointerId);
    this.pointerMeta.delete(e.pointerId);
    const wasSinglePointer = this.activePointers.size === 1;
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDist = null;
    }

    if (
      meta &&
      wasSinglePointer &&
      !meta.dragged &&
      !meta.multiTouch &&
      !this.gameplayPaused &&
      !this.isPlayerDead &&
      performance.now() - meta.downTime < 350 &&
      (e.pointerType !== 'mouse' || e.button === 0)
    ) {
      this.tryLockMonsterFromTap(e.clientX, e.clientY, e.pointerType === 'mouse');
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    const step = Math.max(0.35, this.targetCamDist * 0.085);
    const dir = Math.sign(e.deltaY);
    if (dir !== 0) {
      this.targetCamDist = THREE.MathUtils.clamp(this.targetCamDist + dir * step, MIN_CAM_DIST, MAX_CAM_DIST);
    }
  };

  public setJoystickInput(x: number, y: number): void {
    this.joystickVec.x = THREE.MathUtils.clamp(x, -1, 1);
    this.joystickVec.y = THREE.MathUtils.clamp(y, -1, 1);
  }

  private sendCombatCast(params: {
    action: CombatCastAction;
    skillId: string;
    yaw?: number;
    targetPos?: { x: number; y: number; z: number } | THREE.Vector3 | null;
    comboStep?: number;
    skillSlot?: number;
    isSlideCombo?: boolean;
    toSeraphic?: boolean;
  }): void {
    if (!this.wsConnected) return;
    const yaw = Number.isFinite(params.yaw) ? (params.yaw as number) : this.charYaw;
    const tp = params.targetPos ?? this.charPos;
    const casterUid = this.activeUserId || this.selfNetId || 'local';
    const classId = this.characterClass || 'knight';
    const targetPos = {
      x: Math.round(tp.x * 100) / 100,
      y: Math.round(tp.y * 100) / 100,
      z: Math.round(tp.z * 100) / 100,
    };
    const targetId =
      (this.lockedTarget as { networkId?: string; mobId?: string; id?: string } | null)?.networkId ??
      (this.lockedTarget as { networkId?: string; mobId?: string; id?: string } | null)?.mobId ??
      (this.lockedTarget as { networkId?: string; mobId?: string; id?: string } | null)?.id ??
      null;
    this.mpClient.send({
      type: 'combat:cast',
      roomId: this.mapData.mapId,
      mapId: this.mapData.mapId,
      uid: casterUid,
      casterUid,
      classId,
      targetId,
      dir: {
        x: Math.round(Math.sin(yaw) * 1000) / 1000,
        y: 0,
        z: Math.round(Math.cos(yaw) * 1000) / 1000,
      },
      skillId: params.skillId,
      level: this.playerLevel,
      targetPos,
      pos: targetPos,
      yaw: Math.round(yaw * 1000) / 1000,
      seed: this.combatCastSeq++,
      castAt: Date.now(),
      action: params.action,
      ...(params.comboStep !== undefined ? { comboStep: params.comboStep } : {}),
      ...(params.skillSlot !== undefined ? { skillSlot: params.skillSlot } : {}),
      ...(params.isSlideCombo !== undefined ? { isSlideCombo: params.isSlideCombo } : {}),
      ...(params.toSeraphic !== undefined ? { toSeraphic: params.toSeraphic } : {}),
    });
  }

  private launchJumpNow(speedMultiplier = 1.0): void {
    this.jumpCrouchTimer = 0;
    this.character.clearJumpCrouch();
    this.isGrounded = false;
    this.verticalVel = this.jumpSpeed * speedMultiplier;
    this.character.setAirborneState(false, this.verticalVel, false);
    this.sound.playJump();
    this.sendCombatCast({
      action: 'jump',
      skillId: 'jump',
      yaw: this.charYaw,
      targetPos: this.charPos,
    });

    const dustDir = _moveVec.set(-Math.sin(this.charYaw), 0.35, -Math.cos(this.charYaw)).normalize();
    _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.1, this.charPos.z);
    this.world.spawnPunchSparks(_scratchOrigin, dustDir, 12, 0xc7f9cc);
  }

  public triggerJump(): void {
    if (this.isPlayerDead || this.character.isTransforming()) return;
    if (this.questAutoWalkKind) {
      this.stopQuestAutoWalk('manual');
    }
    const now = performance.now() * 0.001;
    this.lastJumpPressTime = now;

    if (!this.isGrounded) {
      if (
        now - this.lastAttackPressTime <= 0.24 &&
        !this.character.isPlunging() &&
        (this.character.weaponMode !== 'bow' || this.character.canTriggerBowAirVolley())
      ) {
        this.startAirSpecialFromJump();
      }
      return;
    }

    if (now - this.lastAttackPressTime <= 0.22) {
      this.launchJumpNow(this.character.weaponMode === 'bow' ? 0.88 : 1.04);
      this.startAirSpecialFromJump();
      return;
    }

    if (this.jumpCrouchTimer > 0) return;
    this.jumpCrouchTimer = 0.095;
    this.character.startJumpCrouch();
  }

  public triggerSlide(): void {
    if (this.isPlayerDead || !this.isGrounded || this.character.isTransforming()) return;
    if (this.questAutoWalkKind) {
      this.stopQuestAutoWalk('manual');
    }
    this.jumpCrouchTimer = 0;
    if (this.character.triggerSlide()) {
      const origin = OPT_SCRATCH_V3_A.set(this.charPos.x, this.charPos.y, this.charPos.z);
      const fwdX = Math.sin(this.charYaw);
      const fwdZ = Math.cos(this.charYaw);

      if (this.characterClass === 'mage') {
        // Mage dimensional warp forward (~4.6m) through purple arcane magic rings
        const maxBlink = 4.6;
        const steps = 10;
        const playerRadius = 0.42;
        let destX = this.charPos.x;
        let destZ = this.charPos.z;
        for (let s = 1; s <= steps; s++) {
          const tx = this.charPos.x + fwdX * ((maxBlink * s) / steps);
          const tz = this.charPos.z + fwdZ * ((maxBlink * s) / steps);
          let blocked = false;
          for (let c = 0; c < this.world.colliders.length; c++) {
            const col = this.world.colliders[c];
            if (col.minY !== undefined && this.charPos.y < col.minY) continue;
            if (col.maxY !== undefined && this.charPos.y > col.maxY) continue;
            const dx = tx - col.x;
            const dz = tz - col.z;
            if (dx * dx + dz * dz < (col.radius + playerRadius) * (col.radius + playerRadius)) {
              blocked = true;
              break;
            }
          }
          if (blocked) break;
          destX = tx;
          destZ = tz;
        }
        const destY = this.world.surfaceHeightAt(destX, destZ, this.charPos.y + 1.0);
        this.charPos.x = destX;
        this.charPos.z = destZ;
        if (Math.abs(destY - this.charPos.y) <= 2.6) {
          this.charPos.y = destY;
        }
        const dest = OPT_SCRATCH_V3_B.set(this.charPos.x, this.charPos.y, this.charPos.z);
        this.slideVfx?.spawnBurst('mage', origin, this.charYaw, dest);
        // Subtle orchid portal sparks at departure and arrival
        const backDir = _moveVec.set(-fwdX, 0.35, -fwdZ).normalize();
        _scratchOrigin.set(origin.x, origin.y + 0.98, origin.z);
        this.world.spawnPunchSparks(_scratchOrigin, backDir, 10, 0xc084fc);
        _scratchOrigin.set(dest.x, dest.y + 0.98, dest.z);
        this.world.spawnPunchSparks(_scratchOrigin, _moveVec.set(fwdX, 0.38, fwdZ).normalize(), 12, 0xf0abfc);
        playMageSound('mage_blink_vanish');
        this.slideSparkTimer = 999; // Teleport is instant — no ground slide spark trail
      } else {
        if (!playSfx('slide_dash_scuff')) {
          this.sound.playSlide();
        }
        this.slideSparkTimer = 0.045;
        this.slideVfx?.spawnBurst(this.characterClass, origin, this.charYaw);
        const sparkColor =
          this.characterClass === 'knight'
            ? 0xfde047
            : this.characterClass === 'assassin'
              ? 0xef4444
              : 0x4ade80;
        const backDir = _moveVec.set(-fwdX, 0.28, -fwdZ).normalize();
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.16, this.charPos.z);
        this.world.spawnPunchSparks(_scratchOrigin, backDir, 18, sparkColor);
      }

      this.sendCombatCast({
        action: 'slide',
        skillId: 'slide',
        yaw: this.charYaw,
        targetPos: this.charPos,
      });
      this.emitHudSnapshot();
    }
  }

  public triggerTransform(): void {
    if (this.isPlayerDead || this.character.isTransforming()) return;
    if (this.activeTrade) {
      this.showSocialToast(false, 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ');
      return;
    }
    if (!this.character.transformed && !this.transformUnlocked) {
      if (this.playerLevel < 30) {
        this.pushSystemChatMessage(
          `🔒 โหมดแปลงร่างถูกล็อค! ต้องมีเลเวลครบ 30 และไปรับเควสปลดล็อคกับ "หัวหน้าหมู่บ้าน" ก่อน (ปัจจุบัน Lv.${this.playerLevel}/30)`,
        );
      } else if (this.transformQuestStatus === 'not_started') {
        this.pushSystemChatMessage(
          '🔒 โหมดแปลงร่างถูกล็อค! เลเวลครบ 30 แล้ว ไปคุยรับเควสกับ "หัวหน้าหมู่บ้าน" ในหมู่บ้านเพื่อปลดล็อค',
        );
      } else if (this.transformQuestStatus === 'active') {
        if (this.transformQuestKills >= 50) {
          this.pushSystemChatMessage(
            '✅ กำจัดมอนสเตอร์ Lv.33 ครบ 50/50 ตัวแล้ว! กลับไปคุยส่งเควสกับ "หัวหน้าหมู่บ้าน" เพื่อปลดล็อคโหมดแปลงร่าง',
          );
        } else {
          this.pushSystemChatMessage(
            `🔒 กำลังทำเควสปลดล็อคแปลงร่าง: กำจัดมอนสเตอร์ Lv.33 (${this.transformQuestKills}/50 ตัว) · แมพป่าร้างวิญญาณ`,
          );
        }
      }
    this.emitHudSnapshot();
      return;
    }
    if (!this.character.transformed && this.transformCooldownSec > 0.05) {
      this.pushSystemChatMessage(
        `⏳ สกิลแปลงร่างกำลังคูลดาวน์ (เหลือ ${Math.ceil(this.transformCooldownSec)} วิ)`,
      );
      this.emitHudSnapshot();
      return;
    }
    if (this.character.transformed && this.transformRevertGuardSec > 0.05) {
      this.pushSystemChatMessage(
        `⏳ รอสักครู่ก่อนคืนร่างปกติ (${Math.ceil(this.transformRevertGuardSec)} วิ)`,
      );
      return;
    }
    if (!this.character.transformed && this.inventory.transformScrolls <= 0) {
      this.pushSystemChatMessage('ใบคัมภีร์แปลงร่างหมดแล้ว! หาซื้อได้ที่ NPC ร้านขายของจิปาถะ (3,000 G)');
      this.emitHudSnapshot();
      return;
    }

    const res = this.character.triggerTransform();
    if (!res.started) return;
    this.cancelScheduledCombatAudio();

    if (res.toSeraphic) {
      const pStats = this.getPlayerStats();
      this.inventory.transformScrolls = Math.max(0, this.inventory.transformScrolls - 1);
      this.transformRemainingSec = TRANSFORM_DURATION_SECONDS + pStats.transformDurationBonusSec;
      this.transformCooldownSec = 0;
      this.transformRevertGuardSec = TRANSFORM_REVERT_GUARD_SECONDS;
    } else {
      const pStats = this.getPlayerStats();
      this.transformRemainingSec = 0;
      this.transformCooldownSec = Math.max(5, TRANSFORM_COOLDOWN_SECONDS - pStats.transformCooldownReductionSec);
      this.transformRevertGuardSec = 0;
      this.fenrirBuffTimer = 0;
      this.fenrirAtkMult = 1;
      this.fenrirSpeedMult = 1;
    }

    this.jumpCrouchTimer = 0;
    this.syncSoundHpRatio();
    if (res.toSeraphic) {
      this.sound.playCharacterVocal(this.characterClass, 'fierce', this.getPlayerHpRatio());
    }
    if (this.characterClass === 'assassin') {
      playWolfTransformSound(res.toSeraphic, 0, 1);
    } else {
      this.sound.playTransform(res.toSeraphic, 0, 1, this.characterClass);
      if (this.characterClass === 'mage') {
        playMageSound(res.toSeraphic ? 'mage_transform_enter' : 'mage_orb_pulse');
      }
    }
    if (this.wsConnected) {
      this.sendCombatCast({
        action: 'transform',
        skillId: res.toSeraphic ? 'transform_seraph' : 'transform_revert',
        yaw: this.charYaw,
        targetPos: this.charPos,
        toSeraphic: res.toSeraphic,
      });
      this.sendImmediatePlayerState();
    }
    _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.9, this.charPos.z);
    this.world.spawnPunchSparks(
      _scratchOrigin,
      _scratchUp,
      res.toSeraphic ? 24 : 14,
      this.characterClass === 'assassin'
        ? (res.toSeraphic ? 0xdc2626 : 0xf43f5e)
        : this.characterClass === 'mage'
          ? (res.toSeraphic ? 0xe879f9 : 0xc084fc)
          : (res.toSeraphic ? 0xbae6fd : 0xfde68a),
    );
    this.emitHudSnapshot();
  }

  private getSkillAutoTargetRange(kit: SkillKitId, slot: SkillSlot): number {
    switch (kit) {
      case 'normal_sword':
        return slot === 1 ? 8.5 : slot === 2 ? 16.0 : slot === 3 ? 15.0 : 12.5;
      case 'normal_bow':
        return slot === 1 ? 18.0 : slot === 2 ? 24.0 : slot === 3 ? 11.0 : 12.0;
      case 'normal_orb':
        return slot === 1 ? 18.0 : slot === 2 ? 18.0 : slot === 3 ? 16.0 : 12.0;
      case 'normal_dagger':
        return slot === 1 ? 6.4 : slot === 2 ? 9.2 : slot === 3 ? 7.4 : 9.0;
      case 'seraph_sword':
        return slot === 1 ? 10.0 : slot === 2 ? 9.5 : slot === 3 ? 10.0 : 16.0;
      case 'seraph_bow':
        return slot === 1 ? 22.0 : slot === 2 ? 24.0 : slot === 3 ? 20.0 : 22.0;
      case 'seraph_orb':
        return 18.0;
      case 'seraph_dagger':
        return slot === 1 ? 7.2 : slot === 2 ? 11.0 : slot === 3 ? 8.8 : 10.5;
    }
  }

  private pickSmartTarget(
    maxRange: number,
    options: { keepSticky?: boolean; stickyPadding?: number } = {},
  ): DemonMonster | null {
    const keepSticky = options.keepSticky ?? true;
    const stickyPadding = options.stickyPadding ?? 2.5;

    let stickyCandidate: DemonMonster | null = null;
    let stickyDist = Infinity;
    if (
      keepSticky &&
      this.lockedTarget &&
      this.lockedTarget.state !== 'dead' &&
      this.isMonsterOnSameFloor(this.lockedTarget)
    ) {
      stickyDist = Math.hypot(
        this.lockedTarget.position.x - this.charPos.x,
        this.lockedTarget.position.z - this.charPos.z,
      );
      if (stickyDist <= maxRange + stickyPadding) {
        // Manual click lock ALWAYS takes strict priority until target dies, goes out of range, or player clears target
        if (this.manualTargetLocked) {
          return this.lockedTarget;
        }
        stickyCandidate = this.lockedTarget;
      }
    }

    const facingX = Math.sin(this.charYaw);
    const facingZ = Math.cos(this.charYaw);
    let best: DemonMonster | null = null;
    let bestDist = Infinity;
    let bestAlign = -Infinity;

    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead') continue;
      if (!this.isMonsterOnSameFloor(m)) continue;
      const dx = m.position.x - this.charPos.x;
      const dz = m.position.z - this.charPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxRange) continue;
      const align = dist > 0.05 ? (dx * facingX + dz * facingZ) / dist : 1;

      // Always choose the closest monster first (tie-broken by facing alignment)
      if (
        dist < bestDist - 0.15 ||
        (Math.abs(dist - bestDist) <= 0.15 && align > bestAlign)
      ) {
        best = m;
        bestDist = dist;
        bestAlign = align;
      }
    }

    // Keep auto-locked target for smooth anti-flicker unless another monster is clearly closer
    if (stickyCandidate && (!best || best === stickyCandidate || bestDist >= stickyDist - 0.85)) {
      return stickyCandidate;
    }
    return best;
  }

  public triggerSkill(slot: SkillSlot): void {
    if (this.isPlayerDead || this.character.isTransforming()) return;

    const kit = this.character.getSkillKitId();
    const skillRange = this.getSkillAutoTargetRange(kit, slot);
    const pvpT = this.getActivePvpTarget();
    const target = pvpT ? null : this.pickSmartTarget(skillRange, { keepSticky: true, stickyPadding: 2.5 });

    const dx = pvpT ? pvpT.position.x - this.charPos.x : target ? target.position.x - this.charPos.x : 0;
    const dz = pvpT ? pvpT.position.z - this.charPos.z : target ? target.position.z - this.charPos.z : 0;
    const targetYaw = dx * dx + dz * dz > 0.001 ? Math.atan2(dx, dz) : this.charYaw;

    const res = this.character.triggerSkill(slot, this.getPlayerStats().skillCooldownReductionPct);
    if (!res.started) return;

    this.charYaw = targetYaw;
    if (target && this.lockedTarget !== target) {
      this.setLockedTarget(target);
    }
    this.jumpCrouchTimer = 0;
    const resolvedTargetCenter = pvpT
      ? _targetCenter.set(
          pvpT.position.x,
          this.world.surfaceHeightAt(pvpT.position.x, pvpT.position.z, pvpT.position.y + 1.5),
          pvpT.position.z,
        )
      : target
        ? _targetCenter.set(
            target.position.x,
            this.world.surfaceHeightAt(target.position.x, target.position.z, target.position.y + 1.5),
            target.position.z,
          )
        : this.findSkillTargetCenter(skillRange, 6.5);
    if (this.characterClass === 'assassin') {
      const legacySkillId =
        res.kit === 'seraph_dagger' ? `assassin_wolf_${res.slot}` : `assassin_dagger_${res.slot}`;
      this.startShadowBlinkSequence(legacySkillId, targetYaw, resolvedTargetCenter);
    }
    this.sendCombatCast({
      action: 'skill',
      skillId: `${res.kit}_${slot}`,
      skillSlot: slot,
      yaw: targetYaw,
      targetPos: resolvedTargetCenter,
    });
    this.syncSoundHpRatio();
    const isBigSlotSkill =
      slot >= 3 ||
      res.kit === 'seraph_sword' ||
      res.kit === 'seraph_bow' ||
      res.kit === 'seraph_orb' ||
      res.kit === 'seraph_dagger';
    this.sound.playCharacterVocal(
      this.characterClass,
      isBigSlotSkill ? 'fierce' : 'short',
      this.getPlayerHpRatio(),
    );
    if (this.character.weaponMode === 'bow') {
      this.bowLockedTarget = target;
      this.bowAimYaw = targetYaw;
      if (res.kit !== 'seraph_bow' || slot !== 4) {
        this.sound.playBowDraw();
      }
    } else if (this.character.weaponMode === 'orb') {
      this.bowLockedTarget = target;
      this.bowAimYaw = targetYaw;
      playMageSound('mage_orb_pulse', 0.85);
    }
  }

  public learnSkill(skillId: string): { ok: boolean; reason?: string; message?: string } {
    const skill = getSkillById(skillId);
    if (!skill) {
      return { ok: false, reason: 'invalid_skill', message: 'ไม่พบข้อมูลสกิลนี้' };
    }
    if (skill.classId !== this.characterClass) {
      return { ok: false, reason: 'wrong_class', message: 'สกิลนี้ไม่ตรงกับสายอาชีพของคุณ' };
    }
    if (this.learnedSkills.includes(skill.id)) {
      return { ok: false, reason: 'already_learned', message: 'คุณได้เรียนรู้สกิลนี้ไปแล้ว' };
    }
    if (this.playerLevel < skill.level) {
      return { ok: false, reason: 'level_too_low', message: `ต้องมี Lv.${skill.level} ขึ้นไป` };
    }
    if (this.activeTrade) {
      return { ok: false, reason: 'in_trade', message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    if (this.inventory.gold < skill.goldCost) {
      return { ok: false, reason: 'insufficient_gold', message: `ต้องการทอง ${skill.goldCost.toLocaleString()} G` };
    }

    this.inventory.gold -= skill.goldCost;
    this.learnedSkills = [...this.learnedSkills, skill.id];
    playSfx('level_up_fanfare', { volume: 0.72 });
    this.world.spawnPunchSparks(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.35, this.charPos.z),
      _scratchUp,
      26,
      0xfbbf24,
    );
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return { ok: true, message: `เรียนรู้สกิล "${skill.nameTh}" สำเร็จ!` };
  }

  public getSkillHotbars(): SkillHotbarsConfig {
    return {
      knight: {
        normal: [...this.skillHotbars.knight.normal],
        seraph: [...this.skillHotbars.knight.seraph],
      },
      elf: {
        normal: [...this.skillHotbars.elf.normal],
        seraph: [...this.skillHotbars.elf.seraph],
      },
      mage: {
        normal: [...this.skillHotbars.mage.normal],
        seraph: [...this.skillHotbars.mage.seraph],
      },
      assassin: {
        normal: [...this.skillHotbars.assassin.normal],
        seraph: [...this.skillHotbars.assassin.seraph],
      },
    };
  }

  public getHotbarsUpdatedAt(): number {
    return this.hotbarsUpdatedAt;
  }

  public setSkillHotbars(bars: SkillHotbarsConfig, updatedAt?: number): void {
    this.skillHotbars = sanitizeSkillHotbars(bars);
    if (typeof updatedAt === 'number' && Number.isFinite(updatedAt)) {
      this.hotbarsUpdatedAt = Math.max(0, Math.floor(updatedAt));
    }
    this.emitHudSnapshot();
  }

  public assignHotbarSlot(
    characterClass: CharacterClass,
    form: 'normal' | 'seraph',
    slotIndex: number,
    entryId: string,
  ): void {
    const bar = [...(this.skillHotbars[characterClass]?.[form] ?? [])];
    if (slotIndex < 0 || slotIndex >= bar.length) return;
    if (entryId) {
      if (isHotbarItemKey(entryId)) {
        if (!fromHotbarItemKey(entryId)) return;
      } else {
        const skill = getSkillById(entryId);
        if (!skill || skill.classId !== characterClass || skill.form !== form) return;
        if (form === 'normal' && !this.learnedSkills.includes(skill.id)) return;
      }
      const existingIdx = bar.indexOf(entryId);
      if (existingIdx !== -1 && existingIdx !== slotIndex) {
        bar[existingIdx] = bar[slotIndex] || '';
      }
    }
    bar[slotIndex] = entryId;
    this.skillHotbars = sanitizeSkillHotbars({
      ...this.skillHotbars,
      [characterClass]: {
        ...this.skillHotbars[characterClass],
        [form]: bar,
      },
    });
    this.hotbarsUpdatedAt = Date.now();
    this.emitHudSnapshot();
  }

  public swapHotbarSlots(
    characterClass: CharacterClass,
    form: 'normal' | 'seraph',
    fromIndex: number,
    toIndex: number,
  ): void {
    const bar = [...(this.skillHotbars[characterClass]?.[form] ?? [])];
    if (
      fromIndex < 0 ||
      fromIndex >= bar.length ||
      toIndex < 0 ||
      toIndex >= bar.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const tmp = bar[fromIndex];
    bar[fromIndex] = bar[toIndex];
    bar[toIndex] = tmp;
    this.skillHotbars = sanitizeSkillHotbars({
      ...this.skillHotbars,
      [characterClass]: {
        ...this.skillHotbars[characterClass],
        [form]: bar,
      },
    });
    this.hotbarsUpdatedAt = Date.now();
    this.emitHudSnapshot();
  }

  public resetSkillHotbars(): void {
    this.skillHotbars = getDefaultSkillHotbars();
    this.hotbarsUpdatedAt = Date.now();
    this.emitHudSnapshot();
  }

  public triggerSkillById(
    skillId: string,
    opts?: { debugBypass?: boolean; forceStart?: boolean },
  ): boolean {
    if (this.isPlayerDead || this.character.isTransforming()) return false;
    const skill = getSkillById(skillId);
    if (!skill || skill.classId !== this.characterClass) return false;
    const isSeraphSkill = skill.form === 'seraph';
    if (!opts?.debugBypass) {
      if (isSeraphSkill) {
        if (!this.character.transformed) return false;
      } else {
        if (!this.learnedSkills.includes(skill.id)) return false;
      }
    }

    // Class Support Buffs (Lv.5 & Lv.45)
    if (skill.isBuff && skill.buffTier && skill.buffDurationSec) {
      const cds = this.character.getSkillCooldownsById();
      const remCd = cds[skill.id] ?? 0;
      if (!opts?.debugBypass && remCd > 0.05) return false;

      // Lv.5 buff rule: can ONLY be cast/renewed when expired or blinking near expiry (<= 10s remaining)
      if (skill.buffTier === 'lv5' && !opts?.debugBypass) {
        const activeLv5 =
          this.activeBuffLv5 &&
          this.activeBuffLv5.classId === this.characterClass &&
          this.activeBuffLv5.remainingSec > 0
            ? this.activeBuffLv5
            : null;
        if (activeLv5 && activeLv5.remainingSec > BUFF_RENEW_BLINK_THRESHOLD_SEC) {
          const nowMs = performance.now();
          if (nowMs - this.lastBuffBlockedToastMs > 1400) {
            this.lastBuffBlockedToastMs = nowMs;
            const remSec = Math.ceil(activeLv5.remainingSec);
            const mm = Math.floor(remSec / 60);
            const ss = String(remSec % 60).padStart(2, '0');
            this.showSocialToast(
              false,
              `บัพ ${skill.nameTh} ยังทำงานอยู่ (${mm}:${ss}) · ใช้ซ้ำได้เมื่อใกล้หมดกระพริบเตือน (≤${BUFF_RENEW_BLINK_THRESHOLD_SEC} วิ)`,
            );
          }
          return false;
        }
      }

      const prevMaxHp = this.getPlayerStats().maxHp;
      const tier = skill.buffTier;
      const duration = skill.buffDurationSec;

      // Mage Lv.45 Overclock HP cost: -300 HP clamped strictly to min 1 (never lethal)
      const hpCost = skill.buffEffects?.hpCostFlatOnCast ?? 0;
      if (hpCost > 0) {
        this.playerHp = Math.max(1, this.playerHp - hpCost);
        this.pushDamagePopup(
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.5, this.charPos.z),
          hpCost,
          false,
          true,
        );
      }

      const nowEpochMs = Date.now();
      const buffEntry = {
        skillId: skill.id,
        classId: skill.classId,
        remainingSec: duration,
        maxDurationSec: duration,
        expiresAtMs: nowEpochMs + duration * 1000,
      };
      if (tier === 'lv5') {
        this.activeBuffLv5 = buffEntry;
      } else {
        this.activeBuffLv45 = buffEntry;
      }

      // Play class-specific buff casting pose animation without breaking plunge/air-volley
      if (!this.character.isPlunging() && !this.character.isInBowAirVolley()) {
        const animRes = this.character.triggerSkillById(skill.id, {
          bypassCooldown: true,
          forceStart: true,
          cooldownReductionPct: 0,
        });
        if (animRes.started && this.wsConnected) {
          this.sendCombatCast({
            action: 'skill',
            skillId: skill.id,
            skillSlot: animRes.slot,
            yaw: this.charYaw,
            targetPos: this.charPos,
          });
        }
      }

      // Deterministic cooldown (Lv.5 = 0s; Lv.45 = 180s for 1-minute gap after 120s active)
      const appliedCdSec = opts?.debugBypass ? 0 : skill.cooldown;
      this.character.startSkillCooldownById(skill.id, appliedCdSec);
      if (tier === 'lv45') {
        this.activeBuffLv45CooldownUntilMs = appliedCdSec > 0 ? Date.now() + appliedCdSec * 1000 : 0;
      }

      // Smoothly expand HP headroom when gaining Max HP buff (Knight Lv.5 +200 Max HP)
      const nextMaxHp = this.getPlayerStats().maxHp;
      if (nextMaxHp > prevMaxHp) {
        this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
      } else if (this.playerHp > nextMaxHp) {
        this.playerHp = nextMaxHp;
      }

      const burstHex =
        skill.classId === 'elf'
          ? 0x34d399
          : skill.classId === 'mage'
            ? 0xc084fc
            : skill.classId === 'assassin'
              ? 0xfb7185
              : 0xfacc15;
      this.syncClassBuffAura(true);
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z),
        _scratchUp,
        24,
        burstHex,
      );
      playSfx('pickup_item_equip', { volume: 0.72 });
      this.syncSoundHpRatio();
      this.emitHudSnapshot();
      return true;
    }

    const skillRange = Math.max(4.5, skill.range || 8.5);
    const pvpT = this.getActivePvpTarget();
    const target = pvpT ? null : this.pickSmartTarget(skillRange, { keepSticky: true, stickyPadding: 2.5 });
    const dx = pvpT ? pvpT.position.x - this.charPos.x : target ? target.position.x - this.charPos.x : 0;
    const dz = pvpT ? pvpT.position.z - this.charPos.z : target ? target.position.z - this.charPos.z : 0;
    const targetYaw = dx * dx + dz * dz > 0.001 ? Math.atan2(dx, dz) : this.charYaw;

    const res = this.character.triggerSkillById(skill.id, {
      bypassCooldown: opts?.debugBypass,
      forceStart: opts?.forceStart,
      cooldownReductionPct: this.getPlayerStats().skillCooldownReductionPct,
    });
    if (!res.started) return false;

    this.charYaw = targetYaw;
    if (target && this.lockedTarget !== target) {
      this.setLockedTarget(target);
    }
    this.jumpCrouchTimer = 0;

    const resolvedTargetCenter = pvpT
      ? _targetCenter.set(
          pvpT.position.x,
          this.world.surfaceHeightAt(pvpT.position.x, pvpT.position.z, pvpT.position.y + 1.5),
          pvpT.position.z,
        )
      : target
        ? _targetCenter.set(
            target.position.x,
            this.world.surfaceHeightAt(target.position.x, target.position.z, target.position.y + 1.5),
            target.position.z,
          )
        : this.findSkillTargetCenter(skillRange, 6.5);
    if (
      this.characterClass === 'assassin' &&
      skill.id !== 'assassin_dagger_7' &&
      skill.id !== 'assassin_dagger_8' &&
      skill.id !== 'assassin_dagger_9'
    ) {
      this.startShadowBlinkSequence(skill.id, targetYaw, resolvedTargetCenter);
    }

    this.sendCombatCast({
      action: 'skill',
      skillId: skill.id,
      skillSlot: res.slot,
      yaw: targetYaw,
      targetPos: resolvedTargetCenter,
    });

    this.syncSoundHpRatio();
    const isBigNamedSkill = skill.form === 'seraph' || skill.level >= 30;
    this.sound.playCharacterVocal(
      this.characterClass,
      isBigNamedSkill ? 'fierce' : 'short',
      this.getPlayerHpRatio(),
    );
    if (this.character.weaponMode === 'bow') {
      this.bowLockedTarget = target;
      this.bowAimYaw = targetYaw;
      this.charYaw = targetYaw;
      const archerCfg = skill.id.startsWith('elf_bow_') ? getArcherSkillConfig(skill.id) : null;
      if (archerCfg && this.archerWindVfx) {
        this.archerWindVfx.spawnAfterimage(
          this.charPos,
          this.charYaw,
          archerCfg.afterimageCount,
          archerCfg.glowColorHex,
        );
        if (archerCfg.speedMultiplier > 1.4 && archerCfg.launchHeight <= 0) {
          this.archerDashTimer = 0.28;
          this.archerDashAfterimageAccum = 0;
        }
        if (archerCfg.launchHeight > 0) {
          const baseGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.0);
          const crouchDur = 0.2;
          const jumpG = 19.5;
          const launchV = Math.sqrt(2 * jumpG * archerCfg.launchHeight);
          // Start grounded in a coiled anticipation crouch before springing upward!
          this.isGrounded = true;
          this.isAirborne = false;
          this.verticalVel = 0;
          this.character.startJumpCrouch(crouchDur);
          this.archerAerialState = {
            active: true,
            elapsed: 0,
            crouchDuration: crouchDur,
            launched: false,
            duration: Math.max(0.75, archerCfg.aerialDuration + 0.35),
            baseGroundY: baseGy,
            peakHeight: archerCfg.launchHeight,
            gravity: jumpG,
            launchVel: launchV,
            flipTurns: archerCfg.flipTurns,
            startYaw: targetYaw,
            skillId: skill.id,
          };
        }
        if (archerCfg.bulletTimeDuration > 0) {
          this.bulletTimeScale = archerCfg.bulletTimeScale;
          this.bulletTimeTimer = archerCfg.bulletTimeDuration;
        }
      }
      if (skill.id === 'elf_bow_7') {
        this.elfLv35BaseYaw = targetYaw;
        this.elfLv35IFrameTimer = 1.25;
        const targetArea = resolvedTargetCenter.clone();
        targetArea.y = this.world.surfaceHeightAt(targetArea.x, targetArea.z, targetArea.y + 1.5);
        this.playArrowRainSkill({
          origin: this.charPos.clone(),
          targetArea,
          aimYaw: targetYaw,
          groundY: this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.0),
          targets: this.monsters.filter((m) => m.state !== 'dead'),
          getWeaponWorldPos: (out) => this.character.getLeftHandWorldPos(out),
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.elfLv35IFrameTimer = mState.isIFrame ? 0.16 : 0;
          },
          damageCallback: (ev: ArrowRainHitEvent) => {
            this.applyElfLv35Hit(ev);
          },
          onCameraShake: (amount) => {
            this.cameraShake = Math.max(this.cameraShake, amount);
          },
          onAudioBeat: (beat, idx) => {
            if (beat === 'charge' || beat === 'peak_draw') this.sound.playBowDraw();
            else if (beat === 'release') {
              if ((idx ?? 0) === 0) this.sound.playBowSkillLayer('rain', 0);
              else if ((idx ?? 0) % 2 === 1) this.sound.playBowSkillLayer('quick', (idx ?? 0) % 3);
            } else if (beat === 'rain_impact') {
              if ((idx ?? 0) % 2 === 0) this.sound.playBowSkillLayer('volley', (idx ?? 0) % 3);
            } else if (beat === 'ground_blast') {
              this.sound.playBowSkillLayer('apocalypse', 2);
            } else if (beat === 'recover') {
              this.sound.playBowSkillLayer('starlight', 0);
            }
          },
          onComplete: () => {
            this.elfLv35IFrameTimer = 0;
          },
        });
      } else if (skill.id === 'elf_bow_8') {
        this.elfLv40BaseOrigin.copy(this.charPos);
        this.elfLv40BaseYaw = targetYaw;
        this.elfLv40IFrameTimer = 2.4;
        const impactTarget = resolvedTargetCenter.clone();
        impactTarget.y = this.world.surfaceHeightAt(impactTarget.x, impactTarget.z, impactTarget.y + 1.5);
        this.playElfLv40Skill({
          caster: this.charPos.clone(),
          aimYaw: targetYaw,
          groundY: this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.0),
          impactTarget,
          targets: this.monsters.filter((m) => m.state !== 'dead'),
          getWeaponWorldPos: (out) => this.character.getLeftHandWorldPos(out),
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.elfLv40IFrameTimer = mState.isIFrame ? 0.2 : 0;
            const targetX = this.elfLv40BaseOrigin.x + mState.offset.x;
            const targetZ = this.elfLv40BaseOrigin.z + mState.offset.z;
            if (this.mapData.biome === 'demon_dungeon') {
              const clamped = clampPointToDemonDungeonWalkable(targetX, targetZ, 0.55);
              this.charPos.x = clamped.x;
              this.charPos.z = clamped.z;
            } else {
              const r = Math.hypot(targetX, targetZ);
              const maxR = Math.max(10, this.mapData.playableRadius - 2.5);
              if (r > maxR) {
                const sc = maxR / r;
                this.charPos.x = targetX * sc;
                this.charPos.z = targetZ * sc;
              } else {
                this.charPos.x = targetX;
                this.charPos.z = targetZ;
              }
            }
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
            this.charPos.y = gY + Math.max(0, mState.offset.y);
            this.charYaw = this.elfLv40BaseYaw;
          },
          onHit: (ev: ElfLv40HitEvent) => {
            this.applyElfLv40Hit(ev);
          },
          onCameraShake: (amount) => {
            this.cameraShake = Math.max(this.cameraShake, amount);
          },
          onAudioBeat: (beat) => {
            if (beat === 'draw' || beat === 'backflip') this.sound.playBowDraw();
            else if (beat === 'phoenix_release') this.sound.playBowSkillLayer('phoenix', 0);
            else if (beat === 'wind_launch') this.sound.playBowSkillLayer('tornado', 0);
            else if (beat === 'arrow_rain') this.sound.playBowSkillLayer('volley', 0);
            else if (beat === 'ground_slam') this.sound.playBowSkillLayer('apocalypse', 2);
            else if (beat === 'residual_swirl') this.sound.playBowSkillLayer('starlight', 0);
          },
          onComplete: () => {
            this.elfLv40IFrameTimer = 0;
            this.charYaw = this.elfLv40BaseYaw;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
            this.charPos.y = gY;
            this.isGrounded = true;
            this.isAirborne = false;
            this.verticalVel = 0;
          },
        });
      } else if (skill.id === 'elf_bow_9') {
        this.stormPhoenixBaseOrigin.copy(this.charPos);
        this.stormPhoenixBaseYaw = targetYaw;
        this.stormPhoenixIFrameTimer = 2.55;
        const impactTarget = resolvedTargetCenter.clone();
        impactTarget.y = this.world.surfaceHeightAt(impactTarget.x, impactTarget.z, impactTarget.y + 1.5);
        this.playStormPhoenixVFX({
          origin: this.charPos.clone(),
          aimYaw: targetYaw,
          groundY: this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.0),
          impactTarget,
          targets: this.monsters.filter((m) => m.state !== 'dead'),
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.stormPhoenixIFrameTimer = mState.isIFrame ? 0.2 : 0;
            const targetX = this.stormPhoenixBaseOrigin.x + mState.offset.x;
            const targetZ = this.stormPhoenixBaseOrigin.z + mState.offset.z;
            if (this.mapData.biome === 'demon_dungeon') {
              const clamped = clampPointToDemonDungeonWalkable(targetX, targetZ, 0.55);
              this.charPos.x = clamped.x;
              this.charPos.z = clamped.z;
            } else {
              const r = Math.hypot(targetX, targetZ);
              const maxR = Math.max(10, this.mapData.playableRadius - 2.5);
              if (r > maxR) {
                const sc = maxR / r;
                this.charPos.x = targetX * sc;
                this.charPos.z = targetZ * sc;
              } else {
                this.charPos.x = targetX;
                this.charPos.z = targetZ;
              }
            }
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
            this.charPos.y = gY + Math.max(0, mState.offset.y);
            this.charYaw = this.stormPhoenixBaseYaw + mState.spinRadians;
            this.character.group.visible = !mState.isInvisibleWarp;
          },
          onHit: (ev: StormPhoenixHitEvent) => {
            this.applyStormPhoenixHit(ev);
          },
          onCameraShake: (amount) => {
            this.cameraShake = Math.max(this.cameraShake, amount);
          },
          onAudioBeat: (beat) => {
            if (beat === 'leap' || beat === 'warp') this.sound.playBowDraw();
            else if (beat === 'left_volley' || beat === 'right_volley') this.sound.playBowSkillLayer('volley', 0);
            else if (beat === 'wind_ring') this.sound.playBowSkillLayer('tornado', 0);
            else if (beat === 'launch') this.sound.playBowSkillLayer('apocalypse', 0);
            else if (beat === 'critical_slam') this.sound.playBowSkillLayer('apocalypse', 2);
            else if (beat === 'residual_shockwave') this.sound.playBowSkillLayer('starlight', 0);
          },
          onComplete: () => {
            this.stormPhoenixIFrameTimer = 0;
            this.character.group.visible = true;
            this.charYaw = this.stormPhoenixBaseYaw;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
            this.charPos.y = gY;
            this.isGrounded = true;
            this.isAirborne = false;
            this.verticalVel = 0;
          },
        });
      }
      if (skill.id === 'elf_bow_4' || skill.id === 'elf_bow_5') {
        this.sound.playPhaseSfx({
          windup: { key: 'bow_draw_single', delayMs: 0, options: { volume: 0.7 } },
          release: { key: 'bow_wind_charge', delayMs: 45, options: { volume: 0.76, duration: 0.44 } },
        });
      } else if (skill.id === 'elf_bow_6') {
        // Bowstring draw on cast; lightning_charge skill beat triggers electric charge at exact 0.16p
        this.sound.playBowDraw();
      } else if (res.kit !== 'seraph_bow' || res.slot !== 4) {
        this.sound.playBowDraw();
      }
    } else if (this.character.weaponMode === 'orb') {
      this.bowLockedTarget = target;
      this.bowAimYaw = targetYaw;
      this.charYaw = targetYaw;
      if (skill.id !== 'mage_orb_7' && skill.id !== 'mage_orb_8' && skill.id !== 'mage_orb_9') {
        this.mageBloomSuppressTimer = Math.max(this.mageBloomSuppressTimer, 1.15);
      }
      if (skill.id === 'mage_orb_7') {
        this.mageLv35IFrameTimer = 3.2;
        const baseGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
        this.playMageLv35Skill({
          caster: this.charPos,
          aimYaw: targetYaw,
          groundY: baseGy,
          getGroundY: (x, z, refY) => this.world.surfaceHeightAt(x, z, refY ?? this.charPos.y + 1.5),
          getOrbWorldPos: (out) => this.character.getRightHandWorldPos(out),
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.mageLv35IFrameTimer = mState.isIFrame ? 0.2 : 0;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
            this.charPos.y = gY + Math.max(0, mState.levitateY);
          },
          onPullEnemies: (center, radius, strength, dt) => {
            this.pullMonstersToward(center, radius, strength, dt);
          },
          onHit: (ev) => {
            this.applyMageLv35Hit(ev);
          },
          onCameraShake: (amount) => {
            const cap = this.isMobile ? 0.14 : 0.18;
            this.cameraShake = Math.max(this.cameraShake, Math.min(cap, amount));
          },
          onAudioBeat: (beat) => {
            if (beat === 'levitate_ring' || beat === 'black_holes_spawn') {
              playMageSound('mage_skill_lv30_storm_vortex', 0.95);
            } else if (beat === 'singularity_fuse') {
              playMageSound('mage_orb_pulse', 1.0);
            } else if (beat === 'detonation') {
              playMageSound('mage_skill_lv35_thunder_cataclysm', 1.08);
            } else {
              playMageSound('mage_orb_pulse', 0.78);
            }
          },
          onComplete: () => {
            this.mageLv35IFrameTimer = 0;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
            this.charPos.y = gY;
            this.isGrounded = true;
            this.isAirborne = false;
            this.verticalVel = 0;
          },
        });
      } else if (skill.id === 'mage_orb_8') {
        this.mageLv40IFrameTimer = 3.0;
        const baseGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
        const impactTarget = resolvedTargetCenter.clone();
        impactTarget.y = this.world.surfaceHeightAt(impactTarget.x, impactTarget.z, impactTarget.y + 1.5);
        this.playMageLv40Skill({
          caster: this.charPos,
          aimYaw: targetYaw,
          groundY: baseGy,
          targetArea: impactTarget,
          trackedTarget: pvpT ?? target,
          getGroundY: (x, z, refY) => this.world.surfaceHeightAt(x, z, refY ?? this.charPos.y + 1.5),
          getOrbWorldPos: (out) => this.character.getRightHandWorldPos(out),
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.mageLv40IFrameTimer = mState.isIFrame ? 0.2 : 0;
            this.charYaw = mState.aimYaw;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
            this.charPos.y = gY + Math.max(0, mState.levitateY);
          },
          onHit: (ev) => {
            this.applyMageLv40Hit(ev);
          },
          onCameraShake: (amount) => {
            const cap = this.isMobile ? 0.14 : 0.18;
            this.cameraShake = Math.max(this.cameraShake, Math.min(cap, amount));
          },
          onAudioBeat: (beat) => {
            if (beat === 'summon_seal') {
              playMageSound('mage_transform_enter', 0.85);
            } else if (beat === 'spear_manifest') {
              playMageSound('mage_skill_lv15_abyssal_lance', 0.96);
            } else if (beat === 'spear_throw') {
              playMageSound('mage_skill_lv40_sovereign_aegis_burst', 1.04);
            } else if (beat === 'impact_burst') {
              playMageSound('mage_skill_lv35_thunder_cataclysm', 1.1);
            } else {
              playMageSound('mage_orb_pulse', 0.78);
            }
          },
          onComplete: () => {
            this.mageLv40IFrameTimer = 0;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
            this.charPos.y = gY;
            this.isGrounded = true;
            this.isAirborne = false;
            this.verticalVel = 0;
          },
        });
      } else if (skill.id === 'mage_orb_9') {
        this.mageLv50IFrameTimer = 3.4;
        const baseGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
        const targetArea = resolvedTargetCenter.clone();
        targetArea.y = this.world.surfaceHeightAt(targetArea.x, targetArea.z, targetArea.y + 1.5);
        this.playMageLv50Skill({
          caster: this.charPos.clone(),
          aimYaw: targetYaw,
          groundY: baseGy,
          targetArea,
          trackedTarget: target,
          getGroundY: (x, z, refY) => this.world.surfaceHeightAt(x, z, refY ?? this.charPos.y + 1.5),
          clampGroundPos: (x, z) => {
            if (this.mapData.biome === 'demon_dungeon') {
              const clamped = clampPointToDemonDungeonWalkable(x, z, 0.55);
              return new THREE.Vector3(clamped.x, baseGy, clamped.z);
            }
            const r = Math.hypot(x, z);
            const maxR = Math.max(10, this.mapData.playableRadius - 2.5);
            if (r > maxR) {
              const sc = maxR / r;
              return new THREE.Vector3(x * sc, baseGy, z * sc);
            }
            return new THREE.Vector3(x, baseGy, z);
          },
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.mageLv50IFrameTimer = mState.isIFrame ? 0.2 : 0;
            if (this.mapData.biome === 'demon_dungeon') {
              const clamped = clampPointToDemonDungeonWalkable(mState.worldPos.x, mState.worldPos.z, 0.55);
              this.charPos.x = clamped.x;
              this.charPos.z = clamped.z;
            } else {
              const r = Math.hypot(mState.worldPos.x, mState.worldPos.z);
              const maxR = Math.max(10, this.mapData.playableRadius - 2.5);
              if (r > maxR) {
                const sc = maxR / r;
                this.charPos.x = mState.worldPos.x * sc;
                this.charPos.z = mState.worldPos.z * sc;
              } else {
                this.charPos.x = mState.worldPos.x;
                this.charPos.z = mState.worldPos.z;
              }
            }
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.5);
            this.charPos.y = Math.max(gY, mState.worldPos.y);
            this.charYaw = mState.aimYaw;
            this.character.group.visible = !mState.isInvisibleWarp;
          },
          onHit: (ev) => {
            this.applyMageLv50Hit(ev);
          },
          onCameraShake: (amount) => {
            const cap = this.isMobile ? 0.14 : 0.18;
            this.cameraShake = Math.max(this.cameraShake, Math.min(cap, amount));
          },
          onAudioBeat: (beat, idx) => {
            if (beat === 'portals_open') {
              playMageSound('mage_skill_lv25_violet_nova', 0.96);
            } else if (beat === 'portal_dash') {
              playMageSound('mage_skill_lv10_chain_spark', (idx ?? 0) % 2 === 0 ? 0.92 : 0.84);
            } else if (beat === 'sky_circle') {
              playMageSound('mage_transform_enter', 0.92);
            } else if (beat === 'meteor_wave') {
              if ((idx ?? 0) % 2 === 0) playMageSound('mage_skill_lv50_astral_apocalypse', 0.94);
              else playMageSound('mage_orb_pulse', 0.95);
            } else if (beat === 'frost_finisher') {
              playMageSound('mage_skill_lv50_astral_apocalypse', 1.12);
            }
          },
          onComplete: () => {
            this.mageLv50IFrameTimer = 0;
            this.character.group.visible = true;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.5);
            this.charPos.y = gY;
            this.isGrounded = true;
            this.isAirborne = false;
            this.verticalVel = 0;
          },
        });
      } else {
        playMageSound('mage_orb_pulse', 0.8);
      }
    } else if (this.character.weaponMode === 'sword') {
      this.bowLockedTarget = target;
      this.bowAimYaw = targetYaw;
      this.charYaw = targetYaw;
      if (skill.id === 'knight_ds_7') {
        this.cancelKnightHighSkills(false);
        this.knightLv35IFrameTimer = 2.65;
        const baseGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
        const nearTargets = this.monsters.filter(
          (m) => m.state !== 'dead' && Math.hypot(m.position.x - this.charPos.x, m.position.z - this.charPos.z) <= 5.0,
        );
        const nearTracked =
          target &&
          target.state !== 'dead' &&
          Math.hypot(target.position.x - this.charPos.x, target.position.z - this.charPos.z) <= 5.0
            ? target
            : null;
        this.playKnightSkill35({
          caster: this.charPos,
          targets: nearTargets,
          trackedTarget: nearTracked,
          aimYaw: targetYaw,
          groundY: baseGy,
          getGroundY: (x, z, refY) => this.world.surfaceHeightAt(x, z, refY ?? this.charPos.y + 1.5),
          getLeftHandWorldPos: (out) => this.character.getLeftHandWorldPos(out),
          getRightHandWorldPos: (out) => this.character.getRightHandWorldPos(out),
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.knightLv35IFrameTimer = mState.isIFrame ? 0.18 : 0;
            this.charYaw = mState.aimYaw;
          },
          onHit: (ev) => {
            this.applyKnightLv35Hit(ev);
          },
          onCameraShake: (amount) => {
            this.cameraShake = Math.max(this.cameraShake, amount);
          },
          onAudioBeat: (beat) => {
            if (beat === 'cross_charge') {
              this.sound.playDualSwordCombo('gold', 'ds_charge');
              playSfx('lightning_strike_bolt', { volume: 0.62 });
            } else if (beat === 'spread_arms') {
              this.sound.playDualSwordCombo('gold', 'ds_upper');
            } else if (beat === 'right_slam') {
              this.sound.playDualSwordCombo('crimson', 'ds_slam');
              playSfx('lightning_storm_heavy', { volume: 0.7, duration: 0.45 });
            } else if (beat === 'left_cross_slam') {
              this.sound.playDualSwordCombo('valkyrie', 'ds_slam');
              playSfx('lightning_strike_bolt', { volume: 0.76 });
            } else if (beat === 'triple_wave') {
              this.sound.playDualSwordCombo('gold', 'ds_wave');
            }
          },
          onComplete: () => {
            this.knightLv35IFrameTimer = 0;
          },
        });
      } else if (skill.id === 'knight_ds_8') {
        this.cancelKnightHighSkills(false);
        this.knightLv40IFrameTimer = 2.85;
        const baseGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
        const nearTracked =
          target &&
          target.state !== 'dead' &&
          Math.hypot(target.position.x - this.charPos.x, target.position.z - this.charPos.z) <= 5.0
            ? target
            : null;
        const impactTarget = nearTracked
          ? nearTracked.position.clone()
          : resolvedTargetCenter.clone();
        const tdx = impactTarget.x - this.charPos.x;
        const tdz = impactTarget.z - this.charPos.z;
        const tDist = Math.hypot(tdx, tdz);
        if (tDist > 5.0) {
          const sc = 5.0 / tDist;
          impactTarget.x = this.charPos.x + tdx * sc;
          impactTarget.z = this.charPos.z + tdz * sc;
        } else if (tDist < 0.8 && !nearTracked) {
          impactTarget.x = this.charPos.x + Math.sin(targetYaw) * 2.2;
          impactTarget.z = this.charPos.z + Math.cos(targetYaw) * 2.2;
        }
        impactTarget.y = this.world.surfaceHeightAt(impactTarget.x, impactTarget.z, impactTarget.y + 1.5);
        this.playKnightSkill40({
          caster: this.charPos,
          target: nearTracked,
          targetArea: impactTarget,
          trackedTarget: nearTracked,
          aimYaw: targetYaw,
          groundY: baseGy,
          getGroundY: (x, z, refY) => this.world.surfaceHeightAt(x, z, refY ?? this.charPos.y + 1.5),
          getLeftHandWorldPos: (out) => this.character.getLeftHandWorldPos(out),
          getRightHandWorldPos: (out) => this.character.getRightHandWorldPos(out),
          onRightSwordHidden: (hidden) => {
            this.character.setRightSwordHiddenForSkill(hidden);
          },
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.knightLv40IFrameTimer = mState.isIFrame ? 0.2 : 0;
            this.charYaw = mState.aimYaw;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
            this.charPos.y = gY + Math.max(0, mState.liftY);
          },
          onHit: (ev) => {
            this.applyKnightLv40Hit(ev);
          },
          onCameraShake: (amount) => {
            this.cameraShake = Math.max(this.cameraShake, amount);
          },
          onAudioBeat: (beat) => {
            if (beat === 'throw_blade') {
              this.sound.playDualSwordCombo('crimson', 'ds_thrust');
            } else if (beat === 'clash_launch') {
              this.sound.playDualSwordCombo('valkyrie', 'ds_upper');
            } else if (beat === 'thunder_strike') {
              if (!playSfx('lightning_strike_bolt', { volume: 0.9 })) {
                this.sound.playLightningBolt(1.0);
              }
              this.sound.playDualSwordCombo('crimson', 'ds_flurry');
            } else if (beat === 'giant_embed') {
              if (!playSfx('lightning_storm_heavy', { volume: 0.92 })) {
                this.sound.playDivineImpact();
              }
              this.sound.playDualSwordCombo('valkyrie', 'ds_judgement_finish');
            } else if (beat === 'recover') {
              this.sound.playDualSwordCombo('steel', 'ds_impact');
            }
          },
          onComplete: () => {
            this.knightLv40IFrameTimer = 0;
            this.character.setRightSwordHiddenForSkill(false);
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
            this.charPos.y = gY;
            this.isGrounded = true;
            this.isAirborne = false;
            this.verticalVel = 0;
          },
        });
      } else if (skill.id === 'knight_ds_9') {
        this.cancelKnightHighSkills(false);
        this.knightLv50IFrameTimer = 3.2;
        const baseGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
        const nearTargets = this.monsters.filter(
          (m) => m.state !== 'dead' && Math.hypot(m.position.x - this.charPos.x, m.position.z - this.charPos.z) <= 8.0,
        );
        const nearTracked =
          target &&
          target.state !== 'dead' &&
          Math.hypot(target.position.x - this.charPos.x, target.position.z - this.charPos.z) <= 8.0
            ? target
            : null;
        this.playKnightSkill50({
          caster: this.charPos.clone(),
          targets: nearTargets,
          trackedTarget: nearTracked,
          aimYaw: targetYaw,
          groundY: baseGy,
          getGroundY: (x, z, refY) => this.world.surfaceHeightAt(x, z, refY ?? this.charPos.y + 1.5),
          getLeftHandWorldPos: (out) => this.character.getLeftHandWorldPos(out),
          getRightHandWorldPos: (out) => this.character.getRightHandWorldPos(out),
          clampGroundPos: (x, z) => {
            if (this.mapData.biome === 'demon_dungeon') {
              const clamped = clampPointToDemonDungeonWalkable(x, z, 0.55);
              return new THREE.Vector3(clamped.x, baseGy, clamped.z);
            }
            const r = Math.hypot(x, z);
            const maxR = Math.max(10, this.mapData.playableRadius - 2.5);
            if (r > maxR) {
              const sc = maxR / r;
              return new THREE.Vector3(x * sc, baseGy, z * sc);
            }
            return new THREE.Vector3(x, baseGy, z);
          },
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.knightLv50IFrameTimer = mState.isIFrame ? 0.2 : 0;
            // Anchor Knight strictly at cast XZ — only allow vertical thunder leap in place and facing rotation
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.5);
            this.charPos.y = Math.max(gY, mState.worldPos.y);
            this.charYaw = mState.aimYaw;
          },
          onHit: (ev) => {
            this.applyKnightLv50Hit(ev);
          },
          onCameraShake: (amount) => {
            this.cameraShake = Math.max(this.cameraShake, amount);
          },
          onAudioBeat: (beat, idx) => {
            if (beat === 'lightning_dance') {
              this.sound.playDualSwordCombo('valkyrie', (idx ?? 0) % 2 === 0 ? 'ds_flurry' : 'ds_spin');
              if ((idx ?? 0) % 2 === 0) {
                playSfx('lightning_strike_bolt', { volume: 0.62 });
              }
            } else if (beat === 'thunder_leap') {
              playSfx('lightning_storm_heavy', { volume: 0.86, duration: 0.55 });
              this.sound.playDualSwordCombo('valkyrie', 'ds_judgement_cast');
            } else if (beat === 'alternating_wave_left' || beat === 'alternating_wave_right') {
              this.sound.playDualSwordCombo('valkyrie', 'ds_wave');
              playSfx('lightning_strike_bolt', { volume: 0.72 });
            } else if (beat === 'recover') {
              this.sound.playDualSwordCombo('gold', 'ds_impact');
            }
          },
          onComplete: () => {
            this.knightLv50IFrameTimer = 0;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.5);
            this.charPos.y = gY;
            this.isGrounded = true;
            this.isAirborne = false;
            this.verticalVel = 0;
          },
        });
      }
    } else if (this.character.weaponMode === 'dagger') {
      this.bowLockedTarget = target;
      this.bowAimYaw = targetYaw;
      this.charYaw = targetYaw;
      if (skill.id === 'assassin_dagger_7') {
        this.cancelAssassinHighSkills(false);
        this.assassinLv35IFrameTimer = 1.20;
        const baseGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
        const nearTargets = this.monsters.filter(
          (m) => m.state !== 'dead' && Math.hypot(m.position.x - this.charPos.x, m.position.z - this.charPos.z) <= 6.2,
        );
        const nearTracked =
          target &&
          target.state !== 'dead' &&
          Math.hypot(target.position.x - this.charPos.x, target.position.z - this.charPos.z) <= 6.2
            ? target
            : null;
        this.playAssassinSkill35({
          caster: this.charPos,
          targets: nearTargets,
          trackedTarget: nearTracked,
          aimYaw: targetYaw,
          groundY: baseGy,
          getGroundY: (x, z, refY) => this.world.surfaceHeightAt(x, z, refY ?? this.charPos.y + 1.5),
          getLeftHandWorldPos: (out) => this.character.getLeftHandWorldPos(out),
          getRightHandWorldPos: (out) => this.character.getRightHandWorldPos(out),
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.assassinLv35IFrameTimer = mState.isIFrame ? 0.18 : 0;
            this.charYaw = mState.aimYaw;
          },
          onHit: (ev) => {
            this.applyAssassinLv35Hit(ev);
          },
          onHitStop: (dur) => {
            this.character.triggerHitStop(dur);
          },
          onCameraShake: (amount) => {
            const cap = this.isMobile ? 0.28 : 0.38;
            this.cameraShake = Math.max(this.cameraShake, Math.min(cap, amount));
          },
          onAudioBeat: (beat) => {
            playAssassinSkillSoundById('assassin_dagger_7', beat, 0, 1);
          },
          onComplete: () => {
            this.assassinLv35IFrameTimer = 0;
          },
        });
      } else if (skill.id === 'assassin_dagger_8') {
        this.cancelAssassinHighSkills(false);
        this.assassinLv40IFrameTimer = 1.35;
        const baseGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
        const nearTargets = this.monsters.filter(
          (m) => m.state !== 'dead' && Math.hypot(m.position.x - this.charPos.x, m.position.z - this.charPos.z) <= 7.5,
        );
        const nearTracked =
          target &&
          target.state !== 'dead' &&
          Math.hypot(target.position.x - this.charPos.x, target.position.z - this.charPos.z) <= 7.5
            ? target
            : null;
        this.playAssassinSkill40({
          caster: this.charPos,
          target: nearTracked,
          targets: nearTargets,
          aimYaw: targetYaw,
          groundY: baseGy,
          getGroundY: (x, z, refY) => this.world.surfaceHeightAt(x, z, refY ?? this.charPos.y + 1.5),
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.assassinLv40IFrameTimer = mState.isIFrame ? 0.2 : 0;
            this.charYaw = mState.aimYaw;
          },
          onPull: (center, radius, strength, dt) => {
            this.pullMonstersToward(center, radius, strength, dt);
          },
          onHit: (ev) => {
            this.applyAssassinLv40Hit(ev);
          },
          onHitStop: (dur) => {
            this.character.triggerHitStop(dur);
          },
          onCameraShake: (amount) => {
            const cap = this.isMobile ? 0.28 : 0.38;
            this.cameraShake = Math.max(this.cameraShake, Math.min(cap, amount));
          },
          onAudioBeat: (beat) => {
            playAssassinSkillSoundById('assassin_dagger_8', beat, 0, 1);
          },
          onComplete: () => {
            this.assassinLv40IFrameTimer = 0;
          },
        });
      } else if (skill.id === 'assassin_dagger_9') {
        this.cancelAssassinHighSkills(false);
        this.assassinLv50IFrameTimer = 1.60;
        const baseGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
        const nearTargets = this.monsters.filter(
          (m) => m.state !== 'dead' && Math.hypot(m.position.x - this.charPos.x, m.position.z - this.charPos.z) <= 10.0,
        );
        const nearTracked =
          target &&
          target.state !== 'dead' &&
          Math.hypot(target.position.x - this.charPos.x, target.position.z - this.charPos.z) <= 10.0
            ? target
            : null;
        this.playAssassinSkill50({
          caster: this.charPos,
          targets: nearTargets,
          trackedTarget: nearTracked,
          aimYaw: targetYaw,
          groundY: baseGy,
          getGroundY: (x, z, refY) => this.world.surfaceHeightAt(x, z, refY ?? this.charPos.y + 1.5),
          onMotion: (mState) => {
            if (this.isPlayerDead) return;
            this.assassinLv50IFrameTimer = mState.isIFrame ? 0.2 : 0;
            this.charYaw = mState.aimYaw;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.5);
            this.charPos.y = gY + Math.max(0, mState.liftY);
          },
          onHit: (ev) => {
            this.applyAssassinLv50Hit(ev);
          },
          onHitStop: (dur) => {
            this.character.triggerHitStop(dur);
          },
          onCameraShake: (amount) => {
            const cap = this.isMobile ? 0.28 : 0.38;
            this.cameraShake = Math.max(this.cameraShake, Math.min(cap, amount));
          },
          onAudioBeat: (beat) => {
            playAssassinSkillSoundById('assassin_dagger_9', beat, 0, 1);
          },
          onComplete: () => {
            this.assassinLv50IFrameTimer = 0;
            const gY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.5);
            this.charPos.y = gY;
            this.isGrounded = true;
            this.isAirborne = false;
            this.verticalVel = 0;
          },
        });
      }
    }
    this.emitHudSnapshot();
    return true;
  }

  public triggerSkillBarSlot(slotIndex: number): void {
    const form = this.character.transformed ? 'seraph' : 'normal';
    const bar = this.skillHotbars[this.characterClass]?.[form] ?? [];
    if (slotIndex >= 0 && slotIndex < bar.length) {
      const assignedId = bar[slotIndex];
      if (!assignedId) return;
      const hotbarItemId = fromHotbarItemKey(assignedId);
      if (hotbarItemId) {
        if (hotbarItemId === 'magic_scroll') {
          if (this.onOpenWarpScroll) {
            this.onOpenWarpScroll();
          } else {
            this.useInventoryItem('magic_scroll');
          }
          return;
        }
        this.useInventoryItem(hotbarItemId);
        return;
      }
      this.triggerSkillById(assignedId);
      return;
    }
    if (slotIndex >= 0 && slotIndex < 4) {
      this.triggerSkill((slotIndex + 1) as SkillSlot);
    }
  }

  public triggerDebugAllSkillsCombo(): void {
    if (this.isPlayerDead || this.character.isTransforming()) return;
    const form = this.character.transformed ? 'seraph' : 'normal';
    const bar = getSkillsForClassAndForm(this.characterClass, form);
    if (bar.length === 0) return;
    this.debugComboQueue = bar.slice(1).map((s) => s.id);
    this.debugComboTimer = 0.55;
    this.triggerSkillById(bar[0].id, { debugBypass: true, forceStart: true });
  }

  private findSkillTargetCenter(maxDist = 18, defaultForwardDist = 6.2, out: THREE.Vector3 = _targetCenter): THREE.Vector3 {
    const facingX = Math.sin(this.charYaw);
    const facingZ = Math.cos(this.charYaw);
    const clampedMaxDist = Math.max(1.5, maxDist);
    const pvpT = this.getActivePvpTarget();
    if (pvpT) {
      const dPvp = Math.hypot(pvpT.position.x - this.charPos.x, pvpT.position.z - this.charPos.z);
      if (dPvp <= clampedMaxDist) {
        return out.set(
          pvpT.position.x,
          this.world.surfaceHeightAt(pvpT.position.x, pvpT.position.z, pvpT.position.y + 1.5),
          pvpT.position.z,
        );
      }
    }
    const focus =
      this.lockedTarget && this.lockedTarget.state !== 'dead'
        ? this.lockedTarget
        : this.bowLockedTarget && this.bowLockedTarget.state !== 'dead'
          ? this.bowLockedTarget
          : null;
    if (focus && this.isMonsterOnSameFloor(focus)) {
      const d = Math.hypot(
        focus.position.x - this.charPos.x,
        focus.position.z - this.charPos.z,
      );
      if (d <= clampedMaxDist) {
        return out.set(
          focus.position.x,
          this.world.surfaceHeightAt(focus.position.x, focus.position.z, focus.position.y + 1.5),
          focus.position.z,
        );
      }
    }

    const best = this.pickSmartTarget(clampedMaxDist, { keepSticky: false });
    if (best) {
      return out.set(
        best.position.x,
        this.world.surfaceHeightAt(best.position.x, best.position.z, best.position.y + 1.5),
        best.position.z,
      );
    }
    const forwardReach = Math.min(clampedMaxDist, defaultForwardDist);
    const tx = this.charPos.x + facingX * forwardReach;
    const tz = this.charPos.z + facingZ * forwardReach;
    return out.set(tx, this.world.surfaceHeightAt(tx, tz, this.charPos.y + 1.5), tz);
  }

  private startShadowBlinkSequence(
    skillId: string,
    originYaw: number,
    targetCenter: THREE.Vector3,
  ): void {
    const assDef = getAssassinSkillDef(skillId);
    const cfg = assDef?.shadowBlinkReturn;
    if (!cfg || !cfg.enabled || !cfg.hopTimes || cfg.hopTimes.length === 0) return;

    // If re-triggering while mid-blink, snap cleanly back to prior origin first so anchor never drifts
    if (this.shadowBlinkState.active) {
      this.cancelShadowBlink(true);
    }

    const s = this.shadowBlinkState;
    s.active = true;
    s.skillId = skillId;
    s.originPos.copy(this.charPos);
    s.originPos.y = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 2.0);
    s.originYaw = originYaw;
    s.centerPos.copy(targetCenter);
    s.vanishAtSec = cfg.vanishAtSec;
    s.hopTimes = [...cfg.hopTimes];
    s.returnAtSec = cfg.returnAtSec;
    s.vanished = false;
    s.nextHopIdx = 0;
    s.returned = false;
    s.elapsed = 0;

    const fwdX = Math.sin(originYaw);
    const fwdZ = Math.cos(originYaw);
    const rightX = fwdZ;
    const rightZ = -fwdX;
    const r = cfg.radius || 2.1;
    const maxPlayable = this.mapData.playableRadius - 2.6;

    const makePoint = (rx: number, fz: number): THREE.Vector3 => {
      let wx = s.centerPos.x + rightX * rx + fwdX * fz;
      let wz = s.centerPos.z + rightZ * rx + fwdZ * fz;
      const dist = Math.hypot(wx, wz);
      if (dist > maxPlayable && dist > 0.001) {
        const k = maxPlayable / dist;
        wx *= k;
        wz *= k;
      }
      const wy = this.world.surfaceHeightAt(wx, wz, s.originPos.y + 2.0);
      return new THREE.Vector3(wx, Math.abs(wy - s.originPos.y) <= 3.8 ? wy : s.originPos.y, wz);
    };

    const wps: THREE.Vector3[] = [];
    if (cfg.anglePattern === 'through_back') {
      wps.push(makePoint(0.25 * r, 0.92 * r), makePoint(-0.85 * r, -0.25 * r));
    } else if (cfg.anglePattern === 'flank_cross') {
      wps.push(makePoint(-0.92 * r, -0.15 * r), makePoint(0.18 * r, 0.96 * r), makePoint(0.92 * r, -0.25 * r));
    } else if (cfg.anglePattern === 'surround_triangle') {
      wps.push(
        makePoint(-0.88 * r, 0.45 * r),
        makePoint(0.88 * r, 0.55 * r),
        makePoint(-0.62 * r, -0.82 * r),
        makePoint(0.55 * r, 0.90 * r),
      );
    } else if (cfg.anglePattern === 'sovereign_cross') {
      wps.push(
        makePoint(-0.95 * r, 0.65 * r),
        makePoint(0.95 * r, -0.65 * r),
        makePoint(-0.85 * r, -0.78 * r),
        makePoint(0.85 * r, 0.85 * r),
      );
    } else {
      // wolf_cross
      wps.push(makePoint(-0.85 * r, 0.25 * r), makePoint(0.85 * r, 0.65 * r), makePoint(0, 0.95 * r));
    }
    s.waypoints = wps.slice(0, cfg.hopTimes.length);
  }

  private cancelShadowBlink(snapToOrigin: boolean): void {
    const s = this.shadowBlinkState;
    if (snapToOrigin && s.active && !s.returned) {
      this.charPos.copy(s.originPos);
      this.charPos.y = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, s.originPos.y + 2.0);
      this.charYaw = s.originYaw;
    }
    s.active = false;
    s.vanished = false;
    s.returned = true;
    this.character?.setShadowVanished(false);
  }

  private updateShadowBlink(dt: number): void {
    const s = this.shadowBlinkState;
    if (!s.active) return;

    if (this.isPlayerDead || !this.character.isSkillActive()) {
      this.cancelShadowBlink(true);
      return;
    }

    s.elapsed += dt;

    if (!s.vanished && s.elapsed >= s.vanishAtSec) {
      s.vanished = true;
      this.character.setShadowVanished(true);
      this.skills.spawnBlackShadowBlinkVfx(s.originPos, s.originYaw, 1.05, 'vanish', s.centerPos);
      playSfx('slide_dash_scuff', { volume: 0.44 });
    }

    while (s.nextHopIdx < s.hopTimes.length && s.elapsed >= s.hopTimes[s.nextHopIdx]) {
      const wp = s.waypoints[s.nextHopIdx] ?? s.centerPos;
      const dx = s.centerPos.x - wp.x;
      const dz = s.centerPos.z - wp.z;
      const hopYaw = dx * dx + dz * dz > 0.002 ? Math.atan2(dx, dz) : s.originYaw;
      this.charPos.copy(wp);
      this.charYaw = hopYaw;
      this.skills.spawnBlackShadowBlinkVfx(wp, hopYaw, 0.96, 'blink', s.centerPos);
      playSfx('slide_dash_scuff', { volume: 0.34 });
      s.nextHopIdx++;
    }

    if (!s.returned && s.elapsed >= s.returnAtSec) {
      s.returned = true;
      this.charPos.copy(s.originPos);
      this.charPos.y = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, s.originPos.y + 2.0);
      this.charYaw = s.originYaw;
      this.character.setShadowVanished(false);
      this.skills.spawnBlackShadowBlinkVfx(this.charPos, s.originYaw, 1.26, 'return', s.centerPos);
      playSfx('slide_dash_scuff', { volume: 0.50 });
      s.active = false;
    }
  }

  private cloneGearItems(items?: readonly GearPieceInstance[] | null): GearPieceInstance[] {
    if (!items || items.length === 0) return [];
    return items.map((item) => {
      const cleanOpts = cloneGearSpecialOptionsList(item.specialOptions);
      return {
        id: item.id,
        tier: item.tier,
        piece: item.piece,
        upgradeLevel: item.upgradeLevel,
        ...(cleanOpts ? { specialOptions: cleanOpts } : {}),
        count: item.count,
        ...(typeof item.expiresAt === 'number' && item.expiresAt > 0
          ? { expiresAt: item.expiresAt }
          : {}),
      };
    });
  }

  private reconcileCurrentInventoryGear(): void {
    const res = reconcileGearInventory({
      pieceCounts: this.inventory.pieceCounts,
      gearUpgradeLevels: this.inventory.gearUpgradeLevels,
      gearSpecialOptions: this.inventory.gearSpecialOptions,
      equippedGear: this.equippedGear,
      rawGearItems: this.inventory.gearItems,
      rawEquippedGearIds: this.inventory.equippedGearIds,
      characterClass: this.characterClass,
    });
    this.inventory.gearItems = res.gearItems;
    this.inventory.equippedGearIds = res.equippedGearIds;
    this.inventory.pieceCounts = res.pieceCounts;
    this.inventory.gearUpgradeLevels = res.gearUpgradeLevels;
    this.inventory.gearSpecialOptions = res.gearSpecialOptions;
  }

  private purgeExpiredGearItems(now = Date.now(), notify = true): boolean {
    const items = this.inventory.gearItems;
    if (!items || items.length === 0) return false;
    const expiredItems = items.filter((g) => isGearItemExpired(g, now));
    if (expiredItems.length === 0) return false;

    const expiredIds = new Set(expiredItems.map((g) => g.id));
    this.inventory.gearItems = items.filter((g) => !expiredIds.has(g.id));

    let equipChanged = false;
    const primaryWeapon = getClassPrimaryWeaponSlot(this.characterClass);
    for (const piece of GEAR_PIECE_ORDER) {
      const eqId = this.inventory.equippedGearIds?.[piece];
      if (!eqId || !expiredIds.has(eqId)) continue;
      equipChanged = true;
      if (this.inventory.equippedGearIds) {
        delete this.inventory.equippedGearIds[piece];
      }
      const fallbackPiece = (this.inventory.gearItems ?? []).find(
        (g) => g.piece === piece && g.tier === 'lv1' && g.count > 0,
      );
      if (piece === primaryWeapon && fallbackPiece) {
        this.equippedGear[piece] = 'lv1';
        if (!this.inventory.equippedGearIds) this.inventory.equippedGearIds = {};
        this.inventory.equippedGearIds[piece] = fallbackPiece.id;
      } else {
        this.equippedGear[piece] = 'none';
      }
    }

    this.reconcileCurrentInventoryGear();

    if (equipChanged) {
      this.equippedSet = getDominantArmorTier(this.equippedGear);
      const hasAnyBodyArmor =
        this.equippedGear.helm !== 'none' ||
        this.equippedGear.armor !== 'none' ||
        this.equippedGear.arms !== 'none' ||
        this.equippedGear.boots !== 'none';
      this.character?.applyEquippedGear(this.equippedGear, hasAnyBodyArmor && this.character.armorEquipped);
      this.syncCharacterUpgradeVisuals();
      const maxHp = this.getPlayerStats().maxHp;
      if (this.playerHp > maxHp) {
        this.playerHp = maxHp;
      }
    }

    if (notify) {
      this.pushSystemChatMessage('⌛ อาวุธจำกัดเวลา (1 วัน) หมดอายุและหายไปจากกระเป๋าแล้ว');
    }
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return true;
  }

  private addGearItemToInventory(
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    upgradeLevel = 0,
    specialOptions?: readonly GearSpecialOption[] | null,
    count = 1,
    expiresAt?: number,
  ): GearPieceInstance {
    if (!this.inventory.gearItems) {
      this.reconcileCurrentInventoryGear();
    }
    const cleanLevel = Math.min(MAX_UPGRADE_LEVEL, Math.max(0, Math.round(upgradeLevel)));
    const cleanCount = Math.max(1, Math.min(999, Math.round(count)));
    const cleanOpts = cloneGearSpecialOptionsList(specialOptions);
    const sig = getSpecialOptionsSignature(cleanOpts);
    const cleanExpiresAt =
      typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > 0
        ? Math.round(expiresAt)
        : undefined;
    const eqId = this.inventory.equippedGearIds?.[piece];
    const items = this.inventory.gearItems ?? [];

    const existingUnequipped = items.find(
      (g) =>
        g.id !== eqId &&
        g.tier === tier &&
        g.piece === piece &&
        g.upgradeLevel === cleanLevel &&
        (g.expiresAt ?? 0) === (cleanExpiresAt ?? 0) &&
        getSpecialOptionsSignature(g.specialOptions) === sig,
    );
    let targetId: string;
    if (existingUnequipped) {
      existingUnequipped.count = Math.min(999, existingUnequipped.count + cleanCount);
      targetId = existingUnequipped.id;
    } else {
      const created: GearPieceInstance = {
        id: cleanExpiresAt ? `reward_1d_${tier}_${piece}` : createGearInstanceId('gear'),
        tier,
        piece,
        upgradeLevel: cleanLevel,
        ...(cleanOpts ? { specialOptions: cleanOpts } : {}),
        count: cleanCount,
        ...(cleanExpiresAt !== undefined ? { expiresAt: cleanExpiresAt } : {}),
      };
      items.push(created);
      this.inventory.gearItems = items;
      targetId = created.id;
    }
    this.reconcileCurrentInventoryGear();
    return (
      this.inventory.gearItems?.find(
        (g) =>
          g.id === targetId ||
          (g.id !== this.inventory.equippedGearIds?.[piece] &&
            g.tier === tier &&
            g.piece === piece &&
            g.upgradeLevel === cleanLevel &&
            (g.expiresAt ?? 0) === (cleanExpiresAt ?? 0) &&
            getSpecialOptionsSignature(g.specialOptions) === sig),
      ) ?? {
        id: targetId,
        tier,
        piece,
        upgradeLevel: cleanLevel,
        ...(cleanOpts ? { specialOptions: cleanOpts } : {}),
        count: cleanCount,
        ...(cleanExpiresAt !== undefined ? { expiresAt: cleanExpiresAt } : {}),
      }
    );
  }

  private syncCharacterUpgradeVisuals(): void {
    if (!this.character) return;
    const wTier = getActiveWeaponUpgradeTier(
      this.character.weaponMode,
      this.equippedGear,
      this.inventory.gearUpgradeLevels,
      this.inventory.gearItems,
      this.inventory.equippedGearIds,
    );
    const bTier = getArmorSetButterflyTier(
      this.character.armorEquipped,
      this.equippedGear,
      this.inventory.gearUpgradeLevels,
      this.inventory.gearItems,
      this.inventory.equippedGearIds,
    );
    const armorUpgradeLevel = getArmorSetUpgradeLevel(
      this.character.armorEquipped,
      this.equippedGear,
      this.inventory.gearUpgradeLevels,
      this.inventory.gearItems,
      this.inventory.equippedGearIds,
    );
    const armorPlus15Pieces = getArmorPlus15PieceFlags(
      this.character.armorEquipped,
      this.equippedGear,
      this.inventory.gearUpgradeLevels,
      this.inventory.gearItems,
      this.inventory.equippedGearIds,
    );
    this.character.setUpgradeVisualTiers(wTier, bTier, armorUpgradeLevel, armorPlus15Pieces);
    this.character.setAttackSpeedMultiplier(this.getPlayerStats().attackSpeedMult);
  }

  private getActiveBuffModifiers(): {
    atkFlat: number;
    atkPct: number;
    defFlat: number;
    defPct: number;
    maxHpFlat: number;
    damageReductionPct: number;
    critRatePct: number;
    critDmgFlat: number;
    critChanceMult: number;
    expMult: number;
    guildExpMult: number;
    attackSpeedPct: number;
    moveSpeedPct: number;
    skillDamagePct: number;
    skillCooldownReductionPct: number;
    hpRegenPctPerSec: number;
  } {
    let atkFlat = 0;
    let atkPct = 0;
    let defFlat = 0;
    let defPct = 0;
    let maxHpFlat = 0;
    let damageReductionPct = 0;
    let critRatePct = 0;
    let critDmgFlat = 0;
    let critChanceMult = 1;
    let expMult = 1;
    let guildExpMult = 1;
    let attackSpeedPct = 0;
    let moveSpeedPct = 0;
    let skillDamagePct = 0;
    let skillCooldownReductionPct = 0;
    let hpRegenPctPerSec = 0;

    const applyEntry = (entry: { skillId: string; classId: CharacterClass; remainingSec: number } | null) => {
      if (!entry || entry.remainingSec <= 0 || entry.classId !== this.characterClass) return;
      const fx = getSkillById(entry.skillId)?.buffEffects;
      if (!fx) return;
      if (fx.atkFlat) atkFlat += fx.atkFlat;
      if (fx.atkPct) atkPct += fx.atkPct;
      if (fx.defFlat) defFlat += fx.defFlat;
      if (fx.defPct) defPct += fx.defPct;
      if (fx.maxHpFlat) maxHpFlat += fx.maxHpFlat;
      if (fx.damageReductionPct) damageReductionPct += fx.damageReductionPct;
      if (fx.critRatePct) critRatePct += fx.critRatePct;
      if (fx.critDmgFlat) critDmgFlat += fx.critDmgFlat;
      if (fx.attackSpeedPct) attackSpeedPct += fx.attackSpeedPct;
      if (fx.moveSpeedPct) moveSpeedPct += fx.moveSpeedPct;
      if (fx.skillDamagePct) skillDamagePct += fx.skillDamagePct;
      if (fx.skillCooldownReductionPct) skillCooldownReductionPct += fx.skillCooldownReductionPct;
      if (fx.hpRegenPctPerSec) hpRegenPctPerSec += fx.hpRegenPctPerSec;
    };

    applyEntry(this.activeBuffLv5);
    applyEntry(this.activeBuffLv45);

    for (const id of CASH_POTION_IDS) {
      const entry = this.activeCashBuffs[id];
      if (!entry || entry.remainingSec <= 0) continue;
      const def = CASH_POTION_DEFS[id];
      if (def.expMult && def.expMult > 1) expMult *= def.expMult;
      if (def.guildExpMult && def.guildExpMult > guildExpMult) guildExpMult = def.guildExpMult;
      if (def.moveSpeedPct) moveSpeedPct += def.moveSpeedPct;
      if (def.atkSpeedPct) attackSpeedPct += def.atkSpeedPct;
      if (def.atkFlat) atkFlat += def.atkFlat;
      if (def.defFlat) defFlat += def.defFlat;
      if (def.critMult && def.critMult > critChanceMult) critChanceMult = def.critMult;
    }

    return {
      atkFlat,
      atkPct,
      defFlat,
      defPct,
      maxHpFlat,
      damageReductionPct,
      critRatePct,
      critDmgFlat,
      critChanceMult,
      expMult,
      guildExpMult,
      attackSpeedPct,
      moveSpeedPct,
      skillDamagePct,
      skillCooldownReductionPct,
      hpRegenPctPerSec,
    };
  }

  private syncClassBuffAura(burst = false): void {
    const lv5 = Boolean(this.activeBuffLv5 && this.activeBuffLv5.remainingSec > 0 && this.activeBuffLv5.classId === this.characterClass);
    const lv45 = Boolean(this.activeBuffLv45 && this.activeBuffLv45.remainingSec > 0 && this.activeBuffLv45.classId === this.characterClass);
    this.character?.setBuffAuraState(this.characterClass, lv5, lv45, burst);
    const stats = this.getPlayerStats();
    this.character?.setAttackSpeedMultiplier(stats.attackSpeedMult);
  }

  public setAutoHuntConfig(cfg: {
    radius?: number;
    skillOrderMode?: AutoHuntSkillOrderMode;
    skills?: string[];
    buffs?: string[];
    autoPotions?: CashPotionId[];
    enabled?: boolean;
    settingsOpen?: boolean;
    autoPickup?: boolean;
    autoHpPotion?: boolean;
    autoHpThreshold?: number;
    autoDivineElixir?: boolean;
    autoDivineThreshold?: number;
    autoTransform?: boolean;
  }): void {
    if (typeof cfg.radius === 'number' && Number.isFinite(cfg.radius)) {
      this.autoHuntRadius = Math.max(5, Math.min(15, Math.round(cfg.radius)));
    }
    if (cfg.skillOrderMode === 'cooldown' || cfg.skillOrderMode === 'sequence') {
      this.autoHuntSkillOrderMode = cfg.skillOrderMode;
      this.autoNormalSkillCursorIdx = 0;
    }
    if (Array.isArray(cfg.skills)) {
      const next = Array(9).fill('');
      const used = new Set<string>();
      for (let i = 0; i < 9; i++) {
        const sid = cfg.skills[i];
        if (typeof sid === 'string' && sid.length > 0 && !used.has(sid)) {
          const sk = getSkillById(sid);
          if (sk && sk.classId === this.characterClass && sk.form === 'normal' && !sk.isBuff) {
            next[i] = sk.id;
            used.add(sk.id);
          }
        }
      }
      this.autoHuntSkills[this.characterClass] = next;
    }
    if (Array.isArray(cfg.buffs)) {
      const nextBuffs: string[] = [];
      const seen = new Set<string>();
      for (const sid of cfg.buffs) {
        if (typeof sid === 'string' && sid.length > 0 && !seen.has(sid)) {
          const sk = getSkillById(sid);
          if (sk && sk.classId === this.characterClass && sk.isBuff) {
            nextBuffs.push(sk.id);
            seen.add(sk.id);
          }
        }
      }
      this.autoHuntBuffs[this.characterClass] = nextBuffs;
    }
    if (Array.isArray(cfg.autoPotions)) {
      const nextPotions: CashPotionId[] = [];
      const seenPots = new Set<string>();
      for (const pid of cfg.autoPotions) {
        if (typeof pid === 'string' && isCashPotionId(pid) && !seenPots.has(pid)) {
          nextPotions.push(pid);
          seenPots.add(pid);
        }
      }
      this.autoHuntPotions = nextPotions;
      this.autoPotionCheckTimer = 0;
    }
    if (typeof cfg.autoPickup === 'boolean') {
      this.autoPickupEnabled = cfg.autoPickup;
      if (!cfg.autoPickup) {
        this.autoPickupTargetDropId = null;
        this.autoPickupStuckTimer = 0;
      }
    }
    if (typeof cfg.autoHpPotion === 'boolean') {
      this.autoHpPotionEnabled = cfg.autoHpPotion;
    }
    if (typeof cfg.autoHpThreshold === 'number' && Number.isFinite(cfg.autoHpThreshold)) {
      this.autoHpPotionThreshold = Math.max(20, Math.min(95, Math.round(cfg.autoHpThreshold)));
    }
    if (typeof cfg.autoDivineElixir === 'boolean') {
      this.autoDivineElixirEnabled = cfg.autoDivineElixir;
    }
    if (typeof cfg.autoDivineThreshold === 'number' && Number.isFinite(cfg.autoDivineThreshold)) {
      this.autoDivineElixirThreshold = Math.max(15, Math.min(85, Math.round(cfg.autoDivineThreshold)));
    }
    if (typeof cfg.autoTransform === 'boolean') {
      this.autoTransformEnabled = cfg.autoTransform;
    }
    if (typeof cfg.settingsOpen === 'boolean') {
      this.autoSettingsOpen = cfg.settingsOpen;
      this.syncAutoRadiusRingVisual();
    }
    if (typeof cfg.enabled === 'boolean') {
      this.autoHuntEnabled = cfg.enabled;
      if (cfg.enabled) {
        if (this.questAutoWalkKind) {
          this.stopQuestAutoWalk('cancelled');
        }
        this.autoHuntAnchorX = this.charPos.x;
        this.autoHuntAnchorZ = this.charPos.z;
        this.autoHuntSkillCheckTimer = 0;
        this.autoNormalSkillCursorIdx = 0;
        this.autoSeraphSkillIdx = 0;
        this.autoPickupTargetDropId = null;
        this.autoPickupStuckTimer = 0;
        this.autoPickupIgnoredUntil.clear();
      } else {
        this.autoAttackActive = false;
        this.autoPickupTargetDropId = null;
        this.autoPickupStuckTimer = 0;
      }
    }
    this.emitHudSnapshot();
  }

  public toggleAutoHunt(): boolean {
    this.setAutoHuntConfig({ enabled: !this.autoHuntEnabled });
    return this.autoHuntEnabled;
  }

  private getRecommendedCombatMapForLevel(level: number): string {
    if (level < 18) return HEAVEN_FOREST_MAP_ID;
    if (level < 32) return DEMON_CAVE_MAP_ID;
    if (level < 50) return GHOST_WASTELAND_MAP_ID;
    if (level < 72) return PHARAOH_TEMPLE_MAP_ID;
    return ICE_VALLEY_MAP_ID;
  }

  private findNextPortalTowardsMap(
    fromMapId: string,
    targetMapId: string,
  ): { portal: PortalDef; nextMapName: string } | null {
    if (fromMapId === targetMapId) return null;
    const mapById = new Map<string, WorldMapData>();
    for (const m of ALL_DEFAULT_MAPS) {
      mapById.set(m.mapId, m);
    }
    if (!mapById.has(this.mapData.mapId)) {
      mapById.set(this.mapData.mapId, this.mapData);
    }
    const queue: Array<{ mapId: string; firstPortal: PortalDef | null }> = [
      { mapId: fromMapId, firstPortal: null },
    ];
    const visited = new Set<string>([fromMapId]);
    while (queue.length > 0) {
      const current = queue.shift()!;
      const curMap = current.mapId === this.mapData.mapId ? this.mapData : mapById.get(current.mapId);
      if (!curMap) continue;
      for (const portal of curMap.portals) {
        const firstPortal = current.firstPortal ?? portal;
        if (portal.targetMapId === targetMapId) {
          const destMap = mapById.get(portal.targetMapId);
          return {
            portal: firstPortal,
            nextMapName: destMap?.name ?? portal.label,
          };
        }
        if (!visited.has(portal.targetMapId)) {
          visited.add(portal.targetMapId);
          queue.push({ mapId: portal.targetMapId, firstPortal });
        }
      }
    }
    return null;
  }

  private findNearestAliveQuestMonster(
    predicate: (m: DemonMonster) => boolean,
  ): DemonMonster | null {
    let best: DemonMonster | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead' || !this.isMonsterOnSameFloor(m) || !predicate(m)) continue;
      const dx = m.position.x - this.charPos.x;
      const dz = m.position.z - this.charPos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        best = m;
      }
    }
    if (!best && this.mapData.biome === 'pharaoh_temple') {
      let bestCost = Infinity;
      for (let i = 0; i < this.monsters.length; i++) {
        const m = this.monsters[i];
        if (m.state === 'dead' || !predicate(m)) continue;
        const dx = m.position.x - this.charPos.x;
        const dz = m.position.z - this.charPos.z;
        const dy = Math.abs(m.position.y - this.charPos.y);
        const cost = Math.hypot(dx, dz) + dy * 2.5;
        if (cost < bestCost) {
          bestCost = cost;
          best = m;
        }
      }
    }
    return best;
  }

  private clearQuestPathCache(): void {
    this.questPathWaypoints = [];
    this.questPathIdx = 0;
    this.questPathTargetKey = '';
    this.questPathReplanTimer = 0;
    this.questPathLastGoalX = 0;
    this.questPathLastGoalY = 0;
    this.questPathLastGoalZ = 0;
    this.questPathLastCheckX = this.charPos.x;
    this.questPathLastCheckZ = this.charPos.z;
    this.questPathProgressTimer = 0;
  }

  private resolveQuestAutoWalkStep():
    | {
        status: 'move';
        targetX: number;
        targetY: number;
        targetZ: number;
        targetKey: string;
        distToFinalM: number;
        crossMap: boolean;
        label: string;
        isPortalStep: boolean;
      }
    | {
        status: 'arrived';
        goalType: 'village_chief' | 'story_npc' | 'monster' | 'boss';
        storyNpcId?: StoryNpcId;
        targetMonster: DemonMonster | null;
        targetX: number;
        targetZ: number;
        label: string;
      }
    | {
        status: 'unavailable';
        message: string;
      } {
    const kind = this.questAutoWalkKind;
    if (!kind) {
      return { status: 'unavailable', message: 'ไม่มีเป้าหมายเควสที่กำลังเดินหา' };
    }

    let goalType: 'village_chief' | 'monster' | 'boss' | 'story_npc' = 'monster';
    let targetStoryNpcId: StoryNpcId | null = null;
    let desiredMapId = this.mapData.mapId;
    let targetMonsterKind: MonsterKind | null = null;
    let goalLabel = 'เป้าหมายเควส';

    if (kind === 'story_quest') {
      const active = getActiveStoryQuest(this.storyQuestState);
      if (!active) {
        const nextQ = getNextAvailableQuest(this.storyQuestState, this.playerLevel);
        if (!nextQ) {
          return { status: 'unavailable', message: 'ยังไม่มีเควสเนื้อเรื่องที่กำลังดำเนินการ' };
        }
        goalType = 'story_npc';
        targetStoryNpcId = nextQ.giverNpcId;
        desiredMapId = VILLAGE_MAP_ID;
        goalLabel = `คุยกับ: ${getStoryNpcLabel(nextQ.giverNpcId)}`;
      } else {
        const ready = isActiveQuestReadyToTurnIn(this.storyQuestState);
        if (ready || active.objectiveType === 'talk_npc') {
          goalType = 'story_npc';
          targetStoryNpcId = active.turnInNpcId;
          desiredMapId = VILLAGE_MAP_ID;
          goalLabel =
            active.band === 'relay_1_5'
              ? `คุยกับ: ${getStoryNpcLabel(active.turnInNpcId)}`
              : `ส่งเควส: ${active.title}`;
        } else {
          desiredMapId = active.targetMapId;
          goalType = active.objectiveType === 'kill_boss' ? 'boss' : 'monster';
          targetMonsterKind = active.targetMonsterKinds?.[0] ?? null;
          goalLabel = `${active.targetMonsterLabel ?? active.title} (${active.targetMapLabel})`;
        }
      }
    } else if (kind === 'transform_quest') {
      if (this.transformUnlocked || this.transformQuestStatus === 'completed') {
        return { status: 'unavailable', message: 'ภารกิจแปลงร่าง Lv.30 สำเร็จแล้ว!' };
      }
      if (this.transformQuestStatus === 'not_started' || this.transformQuestKills >= 50) {
        goalType = 'village_chief';
        desiredMapId = VILLAGE_MAP_ID;
        goalLabel = 'หัวหน้าหมู่บ้าน';
      } else {
        goalType = 'monster';
        desiredMapId = GHOST_WASTELAND_MAP_ID;
        targetMonsterKind = 'lv33_skeleton';
        goalLabel = 'โครงกระดูก Lv.33 (ป่าร้างวิญญาณ)';
      }
    } else if (kind === 'village_chief') {
      goalType = 'village_chief';
      desiredMapId = VILLAGE_MAP_ID;
      goalLabel = 'หัวหน้าหมู่บ้าน';
    } else if (kind === 'quest_boss_3') {
      goalType = 'boss';
      goalLabel = 'บอสประจำแผนที่';
      const currentBoss = this.findNearestAliveQuestMonster((m) => m.isBoss);
      if (currentBoss) {
        desiredMapId = this.mapData.mapId;
        goalLabel = currentBoss.name;
      } else if (this.mapData.mapId !== VILLAGE_MAP_ID && this.mapData.biome !== 'demon_dungeon') {
        desiredMapId = this.mapData.mapId;
        goalLabel = this.mapData.bossSpawn.name || 'จุดเกิดบอส';
      } else if (this.mapData.biome === 'demon_dungeon') {
        desiredMapId = this.mapData.mapId;
      } else {
        desiredMapId = HEAVEN_FOREST_MAP_ID;
        goalLabel = 'เสือดำปีศาจ (ป่าใต้ภูเขาสวรรค์)';
      }
    } else if (kind === 'quest_level_20') {
      goalType = 'monster';
      if (this.mapData.mapId === VILLAGE_MAP_ID) {
        desiredMapId = this.getRecommendedCombatMapForLevel(this.playerLevel);
        const targetMapObj = ALL_DEFAULT_MAPS.find((m) => m.mapId === desiredMapId);
        goalLabel = `สมรภูมิเก็บเลเวล (${targetMapObj?.name ?? 'สนามรบ'})`;
      } else {
        desiredMapId = this.mapData.mapId;
        goalLabel = 'มอนสเตอร์เก็บเลเวล';
      }
    } else {
      // quest_slayer_15 or quest_conqueror_25
      goalType = 'monster';
      if (this.mapData.mapId === VILLAGE_MAP_ID) {
        desiredMapId =
          kind === 'quest_conqueror_25'
            ? this.getRecommendedCombatMapForLevel(this.playerLevel)
            : HEAVEN_FOREST_MAP_ID;
        const targetMapObj = ALL_DEFAULT_MAPS.find((m) => m.mapId === desiredMapId);
        goalLabel = targetMapObj?.name ?? 'ป่าใต้ภูเขาสวรรค์';
      } else {
        desiredMapId = this.mapData.mapId;
        goalLabel = kind === 'quest_conqueror_25' ? 'มอนสเตอร์/บอสใกล้ที่สุด' : 'มอนสเตอร์ใกล้ที่สุด';
      }
    }

    if (this.mapData.biome === 'demon_dungeon' && desiredMapId !== this.mapData.mapId) {
      return {
        status: 'unavailable',
        message: 'กรุณาออกจากดันเจี้ยนก่อนจึงจะวิ่งข้ามแผนที่ได้',
      };
    }

    if (this.mapData.mapId !== desiredMapId) {
      const nextHop = this.findNextPortalTowardsMap(this.mapData.mapId, desiredMapId);
      if (!nextHop) {
        return {
          status: 'unavailable',
          message: 'ไม่พบประตูวาปเชื่อมต่อไปยังแผนที่เป้าหมายจากที่นี่',
        };
      }
      const portalRt = this.world.portals.find((p) => p.def.id === nextHop.portal.id);
      const portalY =
        portalRt?.position?.y ?? this.world.surfaceHeightAt(nextHop.portal.x, nextHop.portal.z, 999);
      const dxP = nextHop.portal.x - this.charPos.x;
      const dzP = nextHop.portal.z - this.charPos.z;
      const distP = Math.hypot(dxP, dzP);
      return {
        status: 'move',
        targetX: nextHop.portal.x,
        targetY: portalY,
        targetZ: nextHop.portal.z,
        targetKey: `portal:${this.mapData.mapId}:${nextHop.portal.id}`,
        distToFinalM: distP,
        crossMap: true,
        label: `${goalLabel} · วาป: ${nextHop.portal.label || nextHop.nextMapName}`,
        isPortalStep: true,
      };
    }

    if (goalType === 'story_npc' && targetStoryNpcId) {
      const pos = STORY_NPC_POSITIONS[targetStoryNpcId] ?? { x: 0, z: -33.2 };
      const ny = this.world.surfaceHeightAt(pos.x, pos.z, 999);
      const distToNpc = Math.hypot(pos.x - this.charPos.x, pos.z - this.charPos.z);
      if (distToNpc <= 3.35 && Math.abs(ny - this.charPos.y) <= 2.0) {
        return {
          status: 'arrived',
          goalType: 'story_npc',
          storyNpcId: targetStoryNpcId,
          targetMonster: null,
          targetX: pos.x,
          targetZ: pos.z,
          label: goalLabel,
        };
      }
      return {
        status: 'move',
        targetX: pos.x,
        targetY: ny,
        targetZ: pos.z,
        targetKey: `story_npc:${targetStoryNpcId}`,
        distToFinalM: distToNpc,
        crossMap: false,
        label: goalLabel,
        isPortalStep: false,
      };
    }

    if (goalType === 'village_chief') {
      const chiefNpc = this.villageNpcs.find((n) => n.kind === 'village_chief');
      const chiefX = chiefNpc?.position.x ?? 0;
      const chiefZ = chiefNpc?.position.z ?? -33.2;
      const chiefY = chiefNpc?.position.y ?? this.world.surfaceHeightAt(chiefX, chiefZ, 999);
      const distToChief = Math.hypot(chiefX - this.charPos.x, chiefZ - this.charPos.z);
      if (distToChief <= 3.15 && Math.abs(chiefY - this.charPos.y) <= 1.8) {
        return {
          status: 'arrived',
          goalType: 'village_chief',
          targetMonster: null,
          targetX: chiefX,
          targetZ: chiefZ,
          label: 'หัวหน้าหมู่บ้าน',
        };
      }
      return {
        status: 'move',
        targetX: chiefX,
        targetY: chiefY,
        targetZ: chiefZ,
        targetKey: `npc:village_chief`,
        distToFinalM: distToChief,
        crossMap: false,
        label: 'หัวหน้าหมู่บ้าน',
        isPortalStep: false,
      };
    }

    if (goalType === 'boss') {
      const aliveBoss = this.findNearestAliveQuestMonster((m) => m.isBoss);
      if (aliveBoss) {
        const distB = Math.hypot(aliveBoss.position.x - this.charPos.x, aliveBoss.position.z - this.charPos.z);
        const sameElev = Math.abs(aliveBoss.position.y - this.charPos.y) <= 3.0;
        const stopReach =
          this.character.weaponMode === 'bow' || this.character.weaponMode === 'orb'
            ? 8.4
            : 2.5 + aliveBoss.stats.bodyRadius * 0.55;
        if (sameElev && distB <= stopReach) {
          return {
            status: 'arrived',
            goalType: 'boss',
            targetMonster: aliveBoss,
            targetX: aliveBoss.position.x,
            targetZ: aliveBoss.position.z,
            label: aliveBoss.name,
          };
        }
        return {
          status: 'move',
          targetX: aliveBoss.position.x,
          targetY: aliveBoss.position.y,
          targetZ: aliveBoss.position.z,
          targetKey: `boss:${this.mapData.mapId}:${aliveBoss.name}`,
          distToFinalM: distB,
          crossMap: false,
          label: aliveBoss.name,
          isPortalStep: false,
        };
      }
      const bossSpawnY =
        this.mapData.biome === 'pharaoh_temple'
          ? PHARAOH_BOSS_CONFIG.y
          : this.world.surfaceHeightAt(this.mapData.bossSpawn.x, this.mapData.bossSpawn.z, 999);
      const distSpawn = Math.hypot(
        this.mapData.bossSpawn.x - this.charPos.x,
        this.mapData.bossSpawn.z - this.charPos.z,
      );
      if (distSpawn <= 3.5 && Math.abs(bossSpawnY - this.charPos.y) <= 3.0) {
        return {
          status: 'arrived',
          goalType: 'boss',
          targetMonster: null,
          targetX: this.mapData.bossSpawn.x,
          targetZ: this.mapData.bossSpawn.z,
          label: this.mapData.bossSpawn.name || 'จุดเกิดบอส',
        };
      }
      return {
        status: 'move',
        targetX: this.mapData.bossSpawn.x,
        targetY: bossSpawnY,
        targetZ: this.mapData.bossSpawn.z,
        targetKey: `boss_spawn:${this.mapData.mapId}`,
        distToFinalM: distSpawn,
        crossMap: false,
        label: this.mapData.bossSpawn.name || 'จุดเกิดบอส',
        isPortalStep: false,
      };
    }

    // Monster goal on current combat map
    const targetM = targetMonsterKind
      ? this.findNearestAliveQuestMonster((m) => m.kind === targetMonsterKind)
      : this.findNearestAliveQuestMonster((m) =>
          kind === 'quest_conqueror_25' ? true : !m.isBoss,
        );
    if (targetM) {
      const distM = Math.hypot(targetM.position.x - this.charPos.x, targetM.position.z - this.charPos.z);
      const sameElev = Math.abs(targetM.position.y - this.charPos.y) <= 3.0;
      const stopReach =
        this.character.weaponMode === 'bow' || this.character.weaponMode === 'orb'
          ? 8.2
          : 2.35 + targetM.stats.bodyRadius * 0.55;
      if (sameElev && distM <= stopReach) {
        return {
          status: 'arrived',
          goalType: 'monster',
          targetMonster: targetM,
          targetX: targetM.position.x,
          targetZ: targetM.position.z,
          label: targetM.name,
        };
      }
      return {
        status: 'move',
        targetX: targetM.position.x,
        targetY: targetM.position.y,
        targetZ: targetM.position.z,
        targetKey: `monster:${this.mapData.mapId}:${targetM.kind}:${this.monsters.indexOf(targetM)}`,
        distToFinalM: distM,
        crossMap: false,
        label: targetM.name,
        isPortalStep: false,
      };
    }

    // Fallback to spawn cluster center if monsters are respawning
    const matchingSpawns = targetMonsterKind
      ? this.mapData.monsterSpawns.filter((sp) => sp.kind === targetMonsterKind)
      : this.mapData.monsterSpawns;
    let bestSpawn = matchingSpawns[0] ?? null;
    let bestSpawnDist = Infinity;
    for (const sp of matchingSpawns) {
      const d = Math.hypot(sp.x - this.charPos.x, sp.z - this.charPos.z);
      if (d < bestSpawnDist) {
        bestSpawnDist = d;
        bestSpawn = sp;
      }
    }
    if (!bestSpawn) {
      return { status: 'unavailable', message: 'ไม่พบเป้าหมายมอนสเตอร์ในแผนที่นี้' };
    }
    const spawnY = this.world.surfaceHeightAt(bestSpawn.x, bestSpawn.z, 999);
    if (bestSpawnDist <= 2.8 && Math.abs(spawnY - this.charPos.y) <= 3.0) {
      return {
        status: 'arrived',
        goalType: 'monster',
        targetMonster: null,
        targetX: bestSpawn.x,
        targetZ: bestSpawn.z,
        label: goalLabel,
      };
    }
    return {
      status: 'move',
      targetX: bestSpawn.x,
      targetY: spawnY,
      targetZ: bestSpawn.z,
      targetKey: `spawn:${this.mapData.mapId}:${Math.round(bestSpawn.x)}:${Math.round(bestSpawn.z)}`,
      distToFinalM: bestSpawnDist,
      crossMap: false,
      label: goalLabel,
      isPortalStep: false,
    };
  }

  private computeRemainingQuestPathDistance(): number {
    if (this.questPathWaypoints.length === 0 || this.questPathIdx >= this.questPathWaypoints.length) {
      return 0;
    }
    let total = Math.hypot(
      this.questPathWaypoints[this.questPathIdx].x - this.charPos.x,
      this.questPathWaypoints[this.questPathIdx].z - this.charPos.z,
    );
    for (let i = this.questPathIdx; i < this.questPathWaypoints.length - 1; i++) {
      const a = this.questPathWaypoints[i];
      const b = this.questPathWaypoints[i + 1];
      total += Math.hypot(b.x - a.x, b.z - a.z);
    }
    return total;
  }

  private pickUnblockedAutoSteerAngle(desiredAngle: number): number {
    const playerRadius = 0.56;
    const probeDist = 1.05;
    const isClear = (ang: number): boolean => {
      const px = this.charPos.x + Math.sin(ang) * probeDist;
      const pz = this.charPos.z + Math.cos(ang) * probeDist;
      for (let i = 0; i < this.world.colliders.length; i++) {
        const col = this.world.colliders[i];
        if (col.minY !== undefined && this.charPos.y < col.minY) continue;
        if (col.maxY !== undefined && this.charPos.y > col.maxY) continue;
        const dx = px - col.x;
        const dz = pz - col.z;
        const minD = col.radius + playerRadius;
        if (dx * dx + dz * dz < minD * minD) {
          return false;
        }
      }
      return true;
    };

    if (isClear(desiredAngle)) return desiredAngle;
    const s = this.questAutoWalkDetourSide;
    const offsets = [
      s * 0.48,
      s * 0.92,
      -s * 0.48,
      -s * 0.92,
      s * 1.32,
      -s * 1.32,
      s * 1.7,
    ];
    for (const off of offsets) {
      const candidate = desiredAngle + off;
      if (isClear(candidate)) {
        return candidate;
      }
    }
    return desiredAngle + s * 0.78;
  }

  public startQuestAutoWalk(kind: QuestAutoWalkTargetKind): boolean {
    if (this.isPlayerDead || this.portalTransitioning || this.disposed) {
      this.showSocialToast(false, 'ไม่สามารถเริ่มเดินอัตโนมัติได้ในขณะนี้');
      return false;
    }
    if (this.autoHuntEnabled) {
      this.autoHuntEnabled = false;
    }
    this.autoAttackActive = false;
    if (this.miningOreId) {
      this.stopMining();
    }
    this.questAutoWalkKind = kind;
    this.questAutoWalkStuckTimer = 0;
    this.questAutoWalkPrevDist = Infinity;
    this.questAutoWalkDetourSide = 1;
    this.clearQuestPathCache();

    const preview = this.resolveQuestAutoWalkStep();
    if (preview.status === 'unavailable') {
      this.questAutoWalkKind = null;
      this.questAutoWalkLabel = '';
      this.questAutoWalkDistanceM = 0;
      this.questAutoWalkCrossMap = false;
      this.character.setQuestStatusLabel(null);
      this.showSocialToast(false, preview.message);
      this.emitHudSnapshot();
      return false;
    }
    if (preview.status === 'arrived') {
      if (preview.targetMonster) {
        this.setLockedTarget(preview.targetMonster);
      }
      this.questAutoWalkKind = null;
      this.questAutoWalkLabel = '';
      this.questAutoWalkDistanceM = 0;
      this.questAutoWalkCrossMap = false;
      this.character.setQuestStatusLabel(null);
      if (preview.goalType === 'story_npc' && preview.storyNpcId) {
        this.triggerStoryNpcInteract(preview.storyNpcId);
      } else if (preview.goalType === 'village_chief') {
        this.onVillageChiefInteract?.();
      } else {
        this.showSocialToast(true, `อยู่ใกล้เป้าหมายแล้ว: ${preview.label}`);
      }
      this.emitHudSnapshot();
      return true;
    }

    const planned = findWalkableQuestPath(
      this.world,
      this.mapData.biome,
      this.mapData.playableRadius,
      this.charPos,
      { x: preview.targetX, y: preview.targetY, z: preview.targetZ },
    );
    if (planned && planned.waypoints.length >= 2) {
      this.questPathWaypoints = planned.waypoints;
      this.questPathIdx = 1;
      this.questPathTargetKey = preview.targetKey;
      this.questPathLastGoalX = preview.targetX;
      this.questPathLastGoalY = preview.targetY;
      this.questPathLastGoalZ = preview.targetZ;
      this.questPathReplanTimer = 1.0;
    }

    const pathDist = this.computeRemainingQuestPathDistance();
    this.questAutoWalkLabel = preview.label;
    this.questAutoWalkDistanceM = Math.round(pathDist > 0 ? pathDist : preview.distToFinalM);
    this.questAutoWalkCrossMap = preview.crossMap;
    this.character.setQuestStatusLabel('กำลังวิ่งไปยังเป้าหมาย...', preview.label);
    this.emitHudSnapshot();
    return true;
  }

  public stopQuestAutoWalk(reason: 'arrived' | 'manual' | 'cancelled' | 'unavailable' = 'cancelled'): void {
    const wasActive = Boolean(this.questAutoWalkKind);
    this.questAutoWalkKind = null;
    this.questAutoWalkLabel = '';
    this.questAutoWalkDistanceM = 0;
    this.questAutoWalkCrossMap = false;
    this.questAutoWalkStuckTimer = 0;
    this.questAutoWalkPrevDist = Infinity;
    this.clearQuestPathCache();
    this.character.setQuestStatusLabel(null);
    if (wasActive) {
      if (reason === 'cancelled') {
        this.showSocialToast(true, 'หยุดเดินไปยังเป้าหมายอัตโนมัติแล้ว');
      }
      this.emitHudSnapshot();
    }
  }

  public setComboCursorProvider(provider: (() => number) | null): void {
    this.comboCursorProvider = provider;
  }

  private getComboSpeedPerSec(): number {
    const base = 68;
    if (this.comboCount < 20) return base;
    return Math.min(210, Number((base * (1 + (this.comboCount - 19) * 0.065)).toFixed(2)));
  }

  /**
   * Balance combo bar restart delay per skill so long-cast/cinematic skills
   * (e.g., Mage Lv.35/40/50 4.0s, Knight Lv.35-50 2.65-3.2s, Archer Lv.35-50 2.25-2.8s,
   * Assassin Lv.50 1.6s, Seraph ultimates) finish most of their animation before
   * the next sweep reaches the center PERFECT zone — preventing skill overlap
   * and unintended combo breaks across every class and combo speed.
   */
  private computeComboRestartDelayMs(skillId: string | null): number {
    if (!skillId) return COMBO_HIT_RESTART_DELAY_MS;
    const skill = getSkillById(skillId);
    if (!skill) return COMBO_HIT_RESTART_DELAY_MS;

    const castSec = Number.isFinite(skill.castTime) && skill.castTime > 0 ? skill.castTime : 0.45;
    // Target transition ratio when next PERFECT hit lands (let high-impact ultimates play almost fully)
    const transitionRatio = castSec >= 2.75 ? 0.92 : castSec >= 1.4 ? 0.89 : 0.86;
    const targetNextHitMs = castSec * transitionRatio * 1000;

    // Subtract cursor sweep duration from 0% to center 50% at current combo speed
    const speedPerSec = Math.max(20, this.getComboSpeedPerSec());
    const sweepToCenterMs = (50 / speedPerSec) * 1000;

    const rawDelayMs = Math.round(targetNextHitMs - sweepToCenterMs);
    return Math.max(COMBO_HIT_RESTART_DELAY_MS, Math.min(MAX_COMBO_RESTART_DELAY_MS, rawDelayMs));
  }

  private getActiveComboDamageModifiers(): { accuracyBonusPct: number; damageBonusPct: number } {
    if (this.comboBuffExpiresAt > 0 && performance.now() <= this.comboBuffExpiresAt) {
      return {
        accuracyBonusPct: this.comboAccuracyBonusPct,
        damageBonusPct: this.comboDamageBonusPct,
      };
    }
    return { accuracyBonusPct: 0, damageBonusPct: 0 };
  }

  private getComboOrderedSkillList(): string[] {
    if (this.character.transformed) {
      return getSkillsForClassAndForm(this.characterClass, 'seraph').map((s) => s.id);
    }
    const configured = (this.autoHuntSkills[this.characterClass] ?? []).filter((sid) => {
      if (!sid || !this.learnedSkills.includes(sid)) return false;
      const sk = getSkillById(sid);
      return Boolean(sk && sk.classId === this.characterClass && sk.form === 'normal' && !sk.isBuff);
    });
    if (configured.length > 0) {
      return configured;
    }
    // Graceful fallback if player has not configured Auto Hunt skills yet
    return getSkillsForClassAndForm(this.characterClass, 'normal')
      .filter((sk) => !sk.isBuff && this.learnedSkills.includes(sk.id))
      .map((sk) => sk.id);
  }

  private peekNextComboSkillId(): string | null {
    const list = this.getComboOrderedSkillList();
    if (list.length === 0) return null;
    const rawIdx = this.character.transformed ? this.comboSeraphIdx : this.comboCursorIdx;
    return list[rawIdx % list.length] ?? null;
  }

  private getComboSearchRadius(): number {
    return Math.max(5, Math.min(15, Math.round(this.autoHuntRadius || COMBO_SEARCH_RADIUS_METERS)));
  }

  private findComboTargetWithinRadius(
    maxMeters = this.getComboSearchRadius(),
  ): DemonMonster | null {
    // Respect manual target lock while alive, on the same floor, and strictly within Auto radius
    if (
      this.manualTargetLocked &&
      this.lockedTarget &&
      this.lockedTarget.state !== 'dead' &&
      this.isMonsterOnSameFloor(this.lockedTarget)
    ) {
      const dist = Math.hypot(
        this.lockedTarget.position.x - this.charPos.x,
        this.lockedTarget.position.z - this.charPos.z,
      );
      if (dist <= maxMeters) {
        return this.lockedTarget;
      }
    }

    let nearest: DemonMonster | null = null;
    let bestDistSq = maxMeters * maxMeters;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead' || !this.isMonsterOnSameFloor(m)) continue;
      const dx = m.position.x - this.charPos.x;
      const dz = m.position.z - this.charPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        nearest = m;
      }
    }
    return nearest;
  }

  private isPvpTargetWithinComboRange(maxMeters = this.getComboSearchRadius()): boolean {
    const pvpT = this.getActivePvpTarget();
    if (!pvpT) return false;
    return (
      Math.hypot(pvpT.position.x - this.charPos.x, pvpT.position.z - this.charPos.z) <= maxMeters
    );
  }

  private syncComboAutoTarget(faceTarget: boolean): boolean {
    const radius = this.getComboSearchRadius();
    if (this.isPvpTargetWithinComboRange(radius)) {
      return true;
    }
    const nearest = this.findComboTargetWithinRadius(radius);
    if (!nearest) return false;
    if (this.lockedTarget !== nearest) {
      this.setLockedTarget(nearest, false);
    }
    const isRanged = this.character.weaponMode === 'bow' || this.character.weaponMode === 'orb';
    if (faceTarget) {
      const dx = nearest.position.x - this.charPos.x;
      const dz = nearest.position.z - this.charPos.z;
      if (dx * dx + dz * dz > 0.001) {
        this.charYaw = Math.atan2(dx, dz);
      }
      if (isRanged) {
        this.bowAimYaw = this.charYaw;
      }
    }
    if (isRanged) {
      this.bowLockedTarget = nearest;
    }
    return true;
  }

  private triggerComboVibration(grade: ComboGrade): void {
    if (grade === 'miss') return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try {
      if (grade === 'perfect') {
        navigator.vibrate([55, 25, 45]);
      } else if (grade === 'great') {
        navigator.vibrate([38, 22, 28]);
      } else {
        navigator.vibrate(28);
      }
    } catch {
      // Ignore browsers/devices blocking vibration API
    }
  }

  private breakComboMode(reason: ComboBreakReason = 'miss'): void {
    if (!this.comboModeActive) return;
    this.comboModeActive = false;
    this.comboCount = 0;
    this.comboHitReadyAtMs = 0;
    this.comboRestartDelayMs = COMBO_HIT_RESTART_DELAY_MS;
    this.comboLastSkillId = null;
    this.comboBreakReason = reason;
    this.comboLastGrade = reason === 'miss' ? 'miss' : null;
    this.comboLastGradeAt = performance.now();
    this.comboAccuracyBonusPct = 0;
    this.comboDamageBonusPct = 0;
    this.comboBuffExpiresAt = 0;
    if (reason === 'miss') {
      this.comboCooldownSec = COMBO_COOLDOWN_SECONDS;
      playSfx('thud_heavy_pulse', { volume: 0.32 });
    }
    this.emitHudSnapshot();
  }

  public notifyComboEdgeExpired(): void {
    this.breakComboMode('miss');
  }

  public toggleComboMode(): boolean {
    if (this.isPlayerDead || this.character.isTransforming()) return this.comboModeActive;
    // While Combo Mode is active, pressing the Combo button ALSO triggers the combo timing hit
    if (this.comboModeActive) {
      this.triggerComboAttack();
      return this.comboModeActive;
    }
    if (this.comboCooldownSec > 0.05) {
      this.showSocialToast(
        false,
        `⏳ คอมโบกำลังคูลดาวน์ (เหลือ ${Math.ceil(this.comboCooldownSec)} วิ)`,
      );
      return false;
    }
    if (!this.syncComboAutoTarget(true)) {
      this.showSocialToast(false, `ไม่พบมอนสเตอร์ในระยะ ${this.getComboSearchRadius()} เมตร`);
      return false;
    }
    this.comboModeActive = true;
    this.comboCount = 0;
    this.comboCycleId += 1;
    this.comboHitReadyAtMs = 0;
    this.comboRestartDelayMs = COMBO_HIT_RESTART_DELAY_MS;
    this.comboLastSkillId = null;
    this.comboLastHitPct = null;
    this.comboBreakReason = null;
    this.comboLastGrade = null;
    this.comboLastGradeAt = 0;
    this.comboCursorIdx = 0;
    this.comboSeraphIdx = 0;
    playSfx('pickup_item_general', { volume: 0.45 });
    this.emitHudSnapshot();
    return true;
  }

  public triggerComboAttack(explicitCursorPct?: number): ComboGrade | null {
    if (!this.comboModeActive || this.isPlayerDead || this.character.isTransforming()) return null;

    // Brief 0.3s hit-restart pause guard so rapid double-taps cannot accidentally MISS
    const nowCheckMs = performance.now();
    if (nowCheckMs < this.comboHitReadyAtMs) return null;

    // Auto-search nearest living monster strictly within Auto radius; stop combo if none remain
    if (!this.syncComboAutoTarget(true)) {
      this.breakComboMode('no_target');
      return null;
    }

    // For melee classes (Knight/Assassin), dash cleanly toward the target if it's inside Auto radius but outside strike reach
    if (
      (this.character.weaponMode === 'sword' || this.character.weaponMode === 'dagger') &&
      this.lockedTarget &&
      this.lockedTarget.state !== 'dead'
    ) {
      const dxT = this.lockedTarget.position.x - this.charPos.x;
      const dzT = this.lockedTarget.position.z - this.charPos.z;
      const distT = Math.hypot(dxT, dzT);
      const strikeReach =
        (this.character.transformed ? 2.85 : this.character.armorEquipped ? 2.45 : 2.05) +
        this.lockedTarget.stats.bodyRadius * 0.65;
      if (distT > strikeReach && distT > 0.1) {
        const dashDist = Math.min(distT - strikeReach * 0.85, 5.2);
        if (dashDist > 0.25) {
          this.slideVfx?.spawnBurst(
            this.characterClass,
            new THREE.Vector3(this.charPos.x, this.charPos.y, this.charPos.z),
            this.charYaw,
          );
          this.charPos.x += (dxT / distT) * dashDist;
          this.charPos.z += (dzT / distT) * dashDist;
          this.charPos.y = this.world.surfaceHeightAt(
            this.charPos.x,
            this.charPos.z,
            this.charPos.y + 1.0,
          );
        }
      }
    }

    const rawPct =
      typeof explicitCursorPct === 'number' && Number.isFinite(explicitCursorPct)
        ? explicitCursorPct
        : this.comboCursorProvider
          ? this.comboCursorProvider()
          : 50;
    const pct = Math.max(0, Math.min(100, rawPct));

    // Exact zone widths from mockup:
    // MISS 30% | GOOD 12.5% | GREAT 5% | PERFECT 5% | GREAT 5% | GOOD 12.5% | MISS 30%
    let grade: ComboGrade;
    let accBonus = 0;
    let dmgBonus = 0;
    if (pct >= 47.5 && pct <= 52.5) {
      grade = 'perfect';
      accBonus = 10;
      dmgBonus = 5;
    } else if ((pct >= 42.5 && pct < 47.5) || (pct > 52.5 && pct <= 57.5)) {
      grade = 'great';
      accBonus = 8;
      dmgBonus = 0;
    } else if ((pct >= 30 && pct < 42.5) || (pct > 57.5 && pct <= 70)) {
      grade = 'good';
      accBonus = 5;
      dmgBonus = 0;
    } else {
      grade = 'miss';
    }

    if (grade === 'miss') {
      this.comboLastHitPct = pct;
      this.breakComboMode('miss');
      return grade;
    }

    const nowMs = performance.now();
    this.comboBreakReason = null;
    this.comboLastGrade = grade;
    this.comboLastGradeAt = nowMs;
    this.comboLastHitPct = pct;
    this.comboCount += 1;
    this.comboAccuracyBonusPct = accBonus;
    this.comboDamageBonusPct = dmgBonus;

    if (grade === 'perfect') {
      playSfx('dual_sword_crit_strike', { volume: 0.52 });
      this.triggerComboVibration(grade);
    } else if (grade === 'great') {
      playSfx('impact_snap_hit', { volume: 0.45 });
      this.triggerComboVibration(grade);
    } else {
      playSfx('pickup_item_general', { volume: 0.4 });
      this.triggerComboVibration(grade);
    }

    // Fire next skill strictly in Auto Hunt configured order (continuous chaining)
    const list = this.getComboOrderedSkillList();
    const cds = this.character.getSkillCooldownsById();
    let fired = false;
    let firedSkillId: string | null = null;
    if (list.length > 0) {
      const isSeraph = this.character.transformed;
      const startIdx = (isSeraph ? this.comboSeraphIdx : this.comboCursorIdx) % list.length;
      for (let offset = 0; offset < list.length; offset++) {
        const idx = (startIdx + offset) % list.length;
        const sid = list[idx];
        if (!sid) continue;
        if ((cds[sid] ?? 0) <= 0.05) {
          if (this.triggerSkillById(sid, { forceStart: true })) {
            fired = true;
            firedSkillId = sid;
            const nextIdx = (idx + 1) % list.length;
            if (isSeraph) {
              this.comboSeraphIdx = nextIdx;
            } else {
              this.comboCursorIdx = nextIdx;
            }
            break;
          }
        }
      }
    }

    // If all configured skills are on cooldown, execute a quick basic attack so the hit always feels responsive
    if (!fired) {
      this.executeNormalAttackOnCurrentTarget(false);
    }

    // Hold cursor proportionally to the fired skill's castTime so skills flow cleanly without overlapping
    const restartDelayMs = this.computeComboRestartDelayMs(firedSkillId);
    const fullSweepMs = Math.ceil((100 / Math.max(20, this.getComboSpeedPerSec())) * 1000);
    this.comboLastSkillId = firedSkillId;
    this.comboRestartDelayMs = restartDelayMs;
    this.comboHitReadyAtMs = nowMs + restartDelayMs;
    this.comboBuffExpiresAt = nowMs + restartDelayMs + fullSweepMs + 1200;
    this.comboCycleId += 1;

    this.emitHudSnapshot();
    return grade;
  }

  public loadAutoHuntPreferences(
    radius: number,
    skillsByClass: Record<CharacterClass, string[]>,
    extra?: {
      skillOrderMode?: AutoHuntSkillOrderMode;
      buffs?: Record<CharacterClass, string[]>;
      autoPotions?: CashPotionId[];
      autoPickup?: boolean;
      autoHpPotion?: boolean;
      autoHpThreshold?: number;
      autoDivineElixir?: boolean;
      autoDivineThreshold?: number;
      autoTransform?: boolean;
    },
  ): void {
    this.autoHuntRadius = Math.max(5, Math.min(15, Math.round(radius || 10)));
    if (extra?.skillOrderMode === 'sequence' || extra?.skillOrderMode === 'cooldown') {
      this.autoHuntSkillOrderMode = extra.skillOrderMode;
    }
    (['knight', 'elf', 'mage', 'assassin'] as CharacterClass[]).forEach((cls) => {
      const src = skillsByClass[cls];
      const next = Array(9).fill('');
      const seenSkill = new Set<string>();
      const nextBuffs: string[] = [];
      const seenBuff = new Set<string>();

      const explicitBuffs = extra?.buffs?.[cls];
      if (Array.isArray(explicitBuffs)) {
        for (const sid of explicitBuffs) {
          if (typeof sid !== 'string' || seenBuff.has(sid)) continue;
          const sk = getSkillById(sid);
          if (sk && sk.classId === cls && sk.isBuff) {
            nextBuffs.push(sk.id);
            seenBuff.add(sk.id);
          }
        }
      }

      if (Array.isArray(src)) {
        for (let i = 0; i < 9; i++) {
          const id = src[i];
          if (typeof id !== 'string' || !id) continue;
          const sk = getSkillById(id);
          if (!sk || sk.classId !== cls) continue;
          if (sk.isBuff) {
            if (!seenBuff.has(sk.id)) {
              nextBuffs.push(sk.id);
              seenBuff.add(sk.id);
            }
          } else if (sk.form === 'normal' && !seenSkill.has(sk.id)) {
            next[i] = sk.id;
            seenSkill.add(sk.id);
          }
        }
      }
      this.autoHuntSkills[cls] = next;
      this.autoHuntBuffs[cls] = nextBuffs;
    });
    if (extra) {
      if (typeof extra.autoPickup === 'boolean') this.autoPickupEnabled = extra.autoPickup;
      if (typeof extra.autoHpPotion === 'boolean') this.autoHpPotionEnabled = extra.autoHpPotion;
      if (typeof extra.autoHpThreshold === 'number' && Number.isFinite(extra.autoHpThreshold)) {
        this.autoHpPotionThreshold = Math.max(20, Math.min(95, Math.round(extra.autoHpThreshold)));
      }
      if (typeof extra.autoDivineElixir === 'boolean') this.autoDivineElixirEnabled = extra.autoDivineElixir;
      if (typeof extra.autoDivineThreshold === 'number' && Number.isFinite(extra.autoDivineThreshold)) {
        this.autoDivineElixirThreshold = Math.max(15, Math.min(85, Math.round(extra.autoDivineThreshold)));
      }
      if (Array.isArray(extra.autoPotions)) {
        const nextPotions: CashPotionId[] = [];
        const seenPots = new Set<string>();
        for (const pid of extra.autoPotions) {
          if (typeof pid === 'string' && isCashPotionId(pid) && !seenPots.has(pid)) {
            nextPotions.push(pid);
            seenPots.add(pid);
          }
        }
        this.autoHuntPotions = nextPotions;
      }
      if (typeof extra.autoTransform === 'boolean') {
        this.autoTransformEnabled = extra.autoTransform;
      }
    }
    this.syncAutoRadiusRingVisual();
  }

  private ensureAutoRadiusRing(): THREE.Group {
    if (this.autoRadiusRingGroup) return this.autoRadiusRingGroup;
    const grp = new THREE.Group();
    grp.name = 'AutoHuntRadiusRing';
    grp.visible = false;

    const ringGeo = new THREE.RingGeometry(0.96, 1.0, 72);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.14;
    ringMesh.renderOrder = 6;
    grp.add(ringMesh);

    const fillGeo = new THREE.CircleGeometry(0.96, 72);
    fillGeo.rotateX(-Math.PI / 2);
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const fillMesh = new THREE.Mesh(fillGeo, fillMat);
    fillMesh.position.y = 0.1;
    fillMesh.renderOrder = 5;
    grp.add(fillMesh);

    this.scene.add(grp);
    this.autoRadiusRingGroup = grp;
    this.autoRadiusRingMat = ringMat;
    this.autoRadiusFillMat = fillMat;
    this.autoRadiusRingGeo = ringGeo;
    this.autoRadiusFillGeo = fillGeo;
    return grp;
  }

  private syncAutoRadiusRingVisual(): void {
    if (!this.autoSettingsOpen) {
      if (this.autoRadiusRingGroup) this.autoRadiusRingGroup.visible = false;
      return;
    }
    const grp = this.ensureAutoRadiusRing();
    grp.visible = true;
    grp.position.set(this.charPos.x, this.charPos.y, this.charPos.z);
    grp.scale.set(this.autoHuntRadius, 1, this.autoHuntRadius);
  }

  private getPlayerStats(): PlayerCombatStats {
    const base = computePlayerStats(
      this.playerLevel,
      this.playerExp,
      this.character.armorEquipped,
      this.character.transformed,
      this.character.weaponMode,
      this.equippedSet,
      this.equippedGear,
      this.inventory.gearUpgradeLevels,
      this.allocatedStats,
      this.inventory.gearSpecialOptions,
      this.inventory.gearItems,
      this.inventory.equippedGearIds,
      this.guildState?.level ?? 0,
    );
    const buff = this.getActiveBuffModifiers();
    const hasFenrir = this.fenrirBuffTimer > 0 && this.characterClass === 'assassin' && this.character.transformed;
    const fenrirMult = hasFenrir ? this.fenrirAtkMult : 1;
    const physicalAtk =
      base.damageType === 'physical'
        ? Math.max(1, Math.round((base.physicalAtk + buff.atkFlat) * (1 + buff.atkPct) * fenrirMult))
        : base.physicalAtk;
    const magicAtk =
      base.damageType === 'magic'
        ? Math.max(1, Math.round((base.magicAtk + buff.atkFlat) * (1 + buff.atkPct)))
        : base.magicAtk;
    const atk = base.damageType === 'magic' ? magicAtk : physicalAtk;
    const attackSpeedMult = Math.min(
      1.85,
      base.attackSpeedMult * (1 + buff.attackSpeedPct) * (hasFenrir ? this.fenrirSpeedMult : 1),
    );
    const def = Math.max(0, Math.round((base.def + buff.defFlat) * (1 + buff.defPct)));
    const maxHp = Math.max(1, Math.round(base.maxHp + buff.maxHpFlat));
    const critChance = Math.min(0.95, (base.critChance + buff.critRatePct) * buff.critChanceMult);
    const critMultiplier = Math.min(4.0, base.critMultiplier + buff.critDmgFlat);
    const skillDamageBonus = base.skillDamageBonus + buff.skillDamagePct;
    const skillCooldownReductionPct = Math.min(60, base.skillCooldownReductionPct + buff.skillCooldownReductionPct);
    return {
      ...base,
      physicalAtk,
      magicAtk,
      atk,
      attackSpeedMult,
      def,
      maxHp,
      critChance,
      critMultiplier,
      skillDamageBonus,
      skillCooldownReductionPct,
      damageReductionPct: buff.damageReductionPct,
    };
  }

  public allocateStatPoint(stat: StatKey, amount = 1): boolean {
    const req = Math.max(1, Math.round(amount));
    const available = getAvailableStatPoints(this.playerLevel, this.allocatedStats);
    if (available <= 0) return false;
    const spend = Math.min(req, available);
    const prevMaxHp = this.getPlayerStats().maxHp;
    this.allocatedStats = {
      ...this.allocatedStats,
      [stat]: Math.min(500, (this.allocatedStats[stat] ?? 0) + spend),
    };
    const nextStats = this.getPlayerStats();
    const nextMaxHp = nextStats.maxHp;
    this.character?.setAttackSpeedMultiplier(nextStats.attackSpeedMult);
    if (nextMaxHp > prevMaxHp) {
      this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    }
    playSfx('pickup_item_general', { volume: 0.55 });
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
    return true;
  }

  public resetAllocatedStats(): boolean {
    const spent =
      this.allocatedStats.str +
      this.allocatedStats.agi +
      this.allocatedStats.int +
      this.allocatedStats.vit;
    if (spent <= 0) return false;
    this.allocatedStats = { ...DEFAULT_ALLOCATED_STATS };
    const nextStats = this.getPlayerStats();
    const nextMaxHp = nextStats.maxHp;
    this.character?.setAttackSpeedMultiplier(nextStats.attackSpeedMult);
    if (this.playerHp > nextMaxHp) {
      this.playerHp = nextMaxHp;
    }
    playSfx('pickup_item_equip', { volume: 0.65 });
    this.pushSystemChatMessage('รีเซ็ตแต้มสเตตัสทั้งหมดเรียบร้อยแล้ว');
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return true;
  }

  public setPlayerIdentity(displayName: string, characterNameLocked?: boolean, isGm?: boolean): void {
    if (typeof isGm === 'boolean') {
      this.isGmAccount = isGm;
    }
    if (typeof characterNameLocked === 'boolean') {
      this.characterNameLocked = characterNameLocked;
    }
    const rawTrimmed = typeof displayName === 'string' ? displayName : '';
    const safe =
      this.characterNameLocked && rawTrimmed.length >= 1 && rawTrimmed.length <= 48
        ? rawTrimmed
        : sanitizeSafeCharacterName(displayName, this.playerDisplayName || 'Knight', 48, {
            allowGm: this.isGmAccount,
          });
    if (safe) {
      this.playerDisplayName = safe;
    }
    this.character?.setSelfIdentity(
      this.playerDisplayName,
      this.playerLevel,
      this.isGmAccount,
      this.guildState?.name ?? '',
    );
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  public setCharacterNameplatesVisible(visible: boolean): void {
    this.characterNameplatesVisible = visible;
    this.character?.setSelfNameplateVisible(visible);
    this.remotePlayers?.setNameplatesVisible(visible);
  }

  public connectOnline(displayName?: string): void {
    if (displayName && displayName.trim()) {
      this.playerDisplayName = sanitizeSafeCharacterName(displayName, this.playerDisplayName || 'Knight', 48, {
        allowGm: this.isGmAccount,
      });
    } else {
      this.playerDisplayName = sanitizeSafeCharacterName(this.playerDisplayName, 'Knight', 48, {
        allowGm: this.isGmAccount,
      });
    }
    this.character?.setSelfIdentity(
      this.playerDisplayName,
      this.playerLevel,
      this.isGmAccount,
      this.guildState?.name ?? '',
    );
    this.mpClient.connect(this.buildNetworkPlayerState(0, 0));
  }

  public disconnectAndResetSession(): void {
    this.setPaused(true);
    this.leavePartyBeforeExit();
    this.mpClient.disconnect();
    this.wsConnected = false;
    this.selfNetId = null;
    this.onlineCount = 1;
    this.remotePlayers?.clear();
    this.chatMessages = [];
    this.seenChatIds.clear();
    this.onChatUpdate?.([]);
    this.lockedTarget = null;
    this.bowLockedTarget = null;
    this.storyQuestStorageKey = 'default';
    this.storyQuestState = createDefaultStoryQuestState();
    this.transformQuestStatus = 'not_started';
    this.transformQuestKills = 0;
    this.autoAttackActive = false;
    this.autoHuntEnabled = false;
    this.autoSettingsOpen = false;
    this.autoTransformEnabled = false;
    this.autoHuntSkillOrderMode = 'cooldown';
    this.autoNormalSkillCursorIdx = 0;
    this.autoSeraphSkillIdx = 0;
    this.gmAnnouncement = null;
    this.autoHuntSkills = {
      knight: Array(9).fill(''),
      elf: Array(9).fill(''),
      mage: Array(9).fill(''),
      assassin: Array(9).fill(''),
    };
    this.autoHuntBuffs = {
      knight: [],
      elf: [],
      mage: [],
      assassin: [],
    };
    if (this.autoRadiusRingGroup) this.autoRadiusRingGroup.visible = false;
    this.activeBuffLv5 = null;
    this.activeBuffLv45 = null;
    this.activeBuffLv45CooldownUntilMs = 0;
    this.activeCashBuffs = {};
    this.clearMouseMoveTarget();
    for (const clsId of ['knight', 'elf', 'mage', 'assassin'] as const) {
      this.character?.startSkillCooldownById(`${clsId}_buff_45`, 0);
    }
    this.syncClassBuffAura(false);
    this.damagePopups = [];
    this.recentLootPopup = null;
    this.hurtFlash = 0;
    this.hpPotionCooldown = 0;
    this.hpPotionHotRemaining = 0;
    this.hpPotionHotRate = 0;
    this.divineElixirCooldown = 0;
    this.divineElixirHotRemaining = 0;
    this.divineElixirHotRate = 0;
    this.levelUpBannerTimer = 0;
    this.isPlayerDead = false;
    this.playerDeathTimer = 0;
    this.miningOreId = null;
    this.miningAuto = false;
    this.miningElapsed = 0;
    this.miningToast = null;
    this.miningToastTimer = 0;
    this.transformRemainingSec = 0;
    this.transformCooldownSec = 0;
    this.transformRevertGuardSec = 0;
    this.transformUnlocked = false;
    this.transformQuestStatus = 'not_started';
    this.transformQuestKills = 0;
    this.syncQuestIconsOnMonsters();
    this.nearbyVillageChief = false;
    this.character?.syncTransformState(false);
    this.selectedPlayerTargetId = null;
    this.onlinePlayersList = [];
    this.partyState = null;
    this.guildState = null;
    this.friendsList = [];
    this.pendingInvites = [];
    this.activeTrade = null;
    this.appliedTradeIds.clear();
    this.directChats = {};
    this.pvpState = {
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
    };
    this.socialToast = null;
    this.socialToastTimer = 0;
    this.activeUserId = null;
    this.activeSlotId = null;
    this.isGmAccount = false;
    this.characterNameLocked = false;
    this.playerDisplayName = 'Knight';
    this.characterClass = 'knight';
    this.playerLevel = 1;
    this.playerExp = 0;
    this.monstersSlain = 0;
    this.bossesSlain = 0;
    this.manaHits = 0;
    this.highestDamage = 0;
    this.claimedLevelRewards = [];
    this.allocatedStats = { ...DEFAULT_ALLOCATED_STATS };
    this.inventory = {
      ...DEFAULT_INVENTORY,
      cash: 0,
      cashPotions: createEmptyCashPotionsRecord(),
      utilityScrolls: createEmptyUtilityScrollsRecord(),
      savedLocations: [],
      sealedOptionScrolls: [],
      setCounts: { ...DEFAULT_INVENTORY.setCounts },
      pieceCounts: createInitialPieceCounts(1, 'knight'),
      gearUpgradeLevels: createInitialUpgradeLevels(),
      gearSpecialOptions: {},
      ...createInitialGearItems('knight'),
    };
    this.activeCashBuffs = {};
    this.transformRemainingSec = 0;
    this.transformCooldownSec = 0;
    this.transformRevertGuardSec = 0;
    this.fenrirBuffTimer = 0;
    this.fenrirAtkMult = 1;
    this.fenrirSpeedMult = 1;
    this.equippedGear = createStarterEquippedGear('knight');
    this.equippedSet = 'lv1';
    this.learnedSkills = getDefaultLearnedSkills('knight');
    this.skillHotbars = getDefaultSkillHotbars();
    this.hotbarsUpdatedAt = 0;
    this.character?.setCharacterClass('knight');
    this.character?.applyEquippedGear(this.equippedGear, true);
    this.character?.setWeaponMode('sword');
    this.character?.setSelfIdentity(this.playerDisplayName, 1, false, '');
    this.emitHudSnapshot();
  }

  public setOnChatUpdate(cb: ((msgs: ChatMessage[]) => void) | undefined): void {
    this.onChatUpdate = cb;
    cb?.([...this.chatMessages]);
  }

  public setOnGuildCallbacks(cbs: {
    onGuildDisbanded?: (guildName: string, guildId?: string) => void;
    onGuildCreateRejected?: (guildName: string, reason: string) => void;
    onGuildStateChanged?: (
      guild: GuildState | null,
      reason: 'create' | 'sync' | 'points' | 'leave' | 'kicked' | 'disband',
      prevGuild?: { id: string; name: string },
    ) => void;
  }): void {
    this.onGuildDisbanded = cbs.onGuildDisbanded;
    this.onGuildCreateRejected = cbs.onGuildCreateRejected;
    this.onGuildStateChanged = cbs.onGuildStateChanged;
  }

  public setOnRespawnRequested(cb?: () => void): void {
    this.onRespawnRequested = cb;
  }

  public setOnAccountCashChanged(cb?: (cash: number) => void): void {
    this.onAccountCashChanged = cb;
  }

  public getCurrentGuildState(): GuildState | null {
    return this.guildState;
  }

  public hydrateGuildFromCloud(cloudGuild: GuildState | null, staleNotice?: string): void {
    const prevMaxHp = this.getPlayerStats().maxHp;
    if (cloudGuild) {
      const uid = this.activeUserId;
      const slotId = this.activeSlotId;
      const selfId = this.selfNetId ?? 'local';
      const selfMember = cloudGuild.members.find(
        (m) =>
          (uid && m.uid === uid && (!slotId || !m.slotId || m.slotId === slotId)) ||
          m.id === selfId ||
          m.name === this.playerDisplayName,
      );
      if (!selfMember && (!uid || cloudGuild.leaderUid !== uid)) {
        this.guildState = null;
        this.saveLocalSocialKey('guild', null);
        this.character?.setSelfIdentity(this.playerDisplayName, this.playerLevel, this.isGmAccount, '');
        if (staleNotice) {
          this.showSocialToast(false, staleNotice);
          this.pushSystemChatMessage(staleNotice);
        }
        this.sendImmediatePlayerState();
        this.emitHudSnapshot();
        return;
      }
      const resolvedRole: GuildRole =
        selfMember?.role === 'leader' || (uid && cloudGuild.leaderUid === uid)
          ? 'leader'
          : selfMember?.role === 'vice_leader'
            ? 'vice_leader'
            : 'member';
      const pts = Math.max(0, Math.floor(cloudGuild.points ?? 0));
      this.guildState = {
        ...cloudGuild,
        level: clampGuildLevel(cloudGuild.level),
        points: pts,
        totalPoints: Math.max(pts, Math.floor(cloudGuild.totalPoints ?? pts)),
        role: resolvedRole,
      };
      this.saveLocalSocialKey('guild', this.guildState);
      this.character?.setSelfIdentity(
        this.playerDisplayName,
        this.playerLevel,
        this.isGmAccount,
        this.guildState.name,
      );
      if (this.wsConnected) {
        this.mpClient.send({
          type: 'guild_sync_self',
          guild: this.guildState,
        });
      }
    } else {
      this.guildState = null;
      this.saveLocalSocialKey('guild', null);
      this.character?.setSelfIdentity(this.playerDisplayName, this.playerLevel, this.isGmAccount, '');
      if (staleNotice) {
        this.showSocialToast(false, staleNotice);
        this.pushSystemChatMessage(staleNotice);
      }
    }
    const nextMaxHp = this.getPlayerStats().maxHp;
    if (nextMaxHp > prevMaxHp && !this.isPlayerDead) {
      this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    } else if (this.playerHp > nextMaxHp) {
      this.playerHp = nextMaxHp;
    }
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  public getChatMessages(): ChatMessage[] {
    return [...this.chatMessages];
  }

  public sendChat(channel: ChatChannel, text: string): void {
    const cleanText = censorChatMessage(text);
    if (!cleanText) return;
    if (!this.mpClient.isConnected()) {
      this.connectOnline();
    }
    this.mpClient.sendChat(channel, cleanText, this.isGmAccount);
  }

  private getSocialStorageKey(suffix: 'friends' | 'guild' | 'direct_chats'): string {
    const uid = this.activeUserId || 'guest';
    const slot = this.activeSlotId || 'slot1';
    return `aetherknight_social_${uid}_${slot}_${suffix}`;
  }

  private readLocalCachedGuild(): GuildState | null {
    if (!this.isGmAccount) return null;
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const rawGuild = window.localStorage.getItem(this.getSocialStorageKey('guild'));
      if (!rawGuild) return null;
      const parsed = JSON.parse(rawGuild) as GuildState | null;
      if (parsed && typeof parsed.id === 'string' && typeof parsed.name === 'string') {
        return {
          ...parsed,
          level: clampGuildLevel(parsed.level),
          points: Math.max(0, Math.floor(parsed.points ?? 0)),
          totalPoints: Math.max(
            Math.max(0, Math.floor(parsed.points ?? 0)),
            Math.floor(parsed.totalPoints ?? parsed.points ?? 0),
          ),
          members: Array.isArray(parsed.members) ? parsed.members : [],
        };
      }
    } catch {
      // Ignore malformed cached guild
    }
    return null;
  }

  private loadLocalSocialState(preserveGuild = false): void {
    if (!this.isGmAccount) {
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.removeItem(this.getSocialStorageKey('friends'));
          window.localStorage.removeItem(this.getSocialStorageKey('guild'));
          window.localStorage.removeItem(this.getSocialStorageKey('direct_chats'));
        } catch {
          // Ignore storage access errors
        }
      }
      this.friendsList = [];
      if (!preserveGuild) {
        this.guildState = null;
      }
      this.directChats = {};
      this.character?.setSelfIdentity(
        this.playerDisplayName,
        this.playerLevel,
        this.isGmAccount,
        this.guildState?.name ?? '',
      );
      return;
    }

    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const rawFriends = window.localStorage.getItem(this.getSocialStorageKey('friends'));
      if (rawFriends) {
        const parsed = JSON.parse(rawFriends) as FriendEntry[];
        if (Array.isArray(parsed)) {
          this.friendsList = parsed.filter((f) => f && typeof f.name === 'string' && typeof f.id === 'string');
        }
      } else {
        this.friendsList = [];
      }
      if (!preserveGuild) {
        this.guildState = this.readLocalCachedGuild();
      }
      const rawChats = window.localStorage.getItem(this.getSocialStorageKey('direct_chats'));
      if (rawChats) {
        const parsed = JSON.parse(rawChats) as Record<string, DirectChatMessage[]>;
        if (parsed && typeof parsed === 'object') {
          this.directChats = parsed;
        }
      } else {
        this.directChats = {};
      }
      if (this.wsConnected && this.guildState) {
        this.mpClient.send({
          type: 'guild_sync_self',
          guild: this.guildState,
        });
      }
    } catch {
      // Ignore malformed local social data
    }
    this.character?.setSelfIdentity(
      this.playerDisplayName,
      this.playerLevel,
      this.isGmAccount,
      this.guildState?.name ?? '',
    );
  }

  private saveLocalSocialKey(suffix: 'friends' | 'guild' | 'direct_chats', value: unknown): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!this.isGmAccount) {
      try {
        window.localStorage.removeItem(this.getSocialStorageKey(suffix));
      } catch {
        // Ignore storage errors
      }
      return;
    }
    try {
      if (value === null) {
        window.localStorage.removeItem(this.getSocialStorageKey(suffix));
      } else {
        window.localStorage.setItem(this.getSocialStorageKey(suffix), JSON.stringify(value));
      }
    } catch {
      // Ignore storage quota errors
    }
  }

  private showSocialToast(ok: boolean, text: string): void {
    this.socialToast = { id: this.socialToastSeq++, ok, text };
    this.socialToastTimer = 3.6;
    this.emitHudSnapshot();
  }

  private getMergedOnlinePlayers(): RemotePlayerSummary[] {
    const map = new Map<string, RemotePlayerSummary>();
    for (const p of this.onlinePlayersList) {
      if (p.id && p.id !== this.selfNetId) {
        map.set(p.id, p);
      }
    }
    if (this.remotePlayers) {
      for (const s of this.remotePlayers.getAllSummaries()) {
        if (s.id !== this.selfNetId) {
          map.set(s.id, s);
        }
      }
    }
    return Array.from(map.values());
  }

  public selectPlayerTarget(player: RemotePlayerSummary | null): void {
    if (!player) {
      this.clearSelectedPlayerTarget();
      return;
    }
    this.selectedPlayerTargetId = player.id;
    this.setLockedTarget(null);
    this.emitHudSnapshot();
  }

  public selectPlayerTargetById(playerId: string): void {
    if (!playerId || playerId === this.selfNetId) return;
    const remoteSum = this.remotePlayers?.getPlayerSummary(playerId);
    if (remoteSum) {
      this.selectPlayerTarget(remoteSum);
      return;
    }
    const onlineMatch = this.onlinePlayersList.find((p) => p.id === playerId);
    if (onlineMatch) {
      this.selectPlayerTarget(onlineMatch);
      return;
    }
    const friendMatch = this.friendsList.find((f) => f.id === playerId);
    if (friendMatch) {
      this.selectPlayerTarget({
        id: friendMatch.id,
        name: friendMatch.name,
        level: friendMatch.level ?? 1,
        characterClass: friendMatch.characterClass ?? 'knight',
        mapId: this.mapData.mapId,
        hp: 100,
        maxHp: 100,
      });
    }
  }

  public selectPlayerTargetByName(name: string, fallbackId?: string): void {
    const trimmed = name.trim();
    if (!trimmed || trimmed === 'ระบบ' || trimmed === this.playerDisplayName) return;
    if (fallbackId && fallbackId !== 'system' && fallbackId !== this.selfNetId) {
      this.selectPlayerTargetById(fallbackId);
      return;
    }
    const merged = this.getMergedOnlinePlayers();
    const byName = merged.find((p) => p.name === trimmed);
    if (byName) {
      this.selectPlayerTarget(byName);
    }
  }

  public clearSelectedPlayerTarget(force = false): void {
    if (this.pvpState.active && !force) return;
    if (this.selectedPlayerTargetId !== null) {
      this.selectedPlayerTargetId = null;
      this.emitHudSnapshot();
    }
  }

  private resolveTargetUid(targetId: string): string | undefined {
    const inOnline = this.onlinePlayersList.find((p) => p.id === targetId || p.uid === targetId);
    if (inOnline?.uid) return inOnline.uid;
    const summary = this.remotePlayers?.getPlayerSummary(targetId);
    return summary?.uid;
  }

  public inviteToParty(targetId: string, targetName: string): void {
    if (!targetId || targetId === this.selfNetId) return;
    const targetUid = this.resolveTargetUid(targetId);
    this.mpClient.send({
      type: 'social:request',
      kind: 'party',
      targetId,
      ...(targetUid ? { targetUid } : {}),
    });
    this.showSocialToast(true, `ส่งคำเชิญปาร์ตี้ไปยัง ${targetName} แล้ว`);
  }

  public leaveParty(): void {
    if (!this.partyState) return;
    this.mpClient.send({ type: 'party_leave' });
  }

  public leavePartyBeforeExit(): void {
    if (!this.wsConnected || !this.partyState) return;
    this.mpClient.send({ type: 'party_leave' });
  }

  public kickPartyMember(targetId: string): void {
    if (!this.partyState) return;
    this.mpClient.send({ type: 'party_kick', targetId });
  }

  public disbandParty(): void {
    if (!this.partyState) return;
    this.mpClient.send({ type: 'party_disband' });
  }

  public canCreateGuildViaChief(guildNameRaw: string): { ok: boolean; cleanName?: string; message: string } {
    const collapsed = guildNameRaw.replace(/\s+/g, ' ').trim();
    if (collapsed.length < 2) {
      return { ok: false, message: 'กรุณาตั้งชื่อกิลด์อย่างน้อย 2 ตัวอักษร' };
    }
    if (collapsed.length > 24) {
      return { ok: false, message: 'ชื่อกิลด์ต้องไม่เกิน 24 ตัวอักษร' };
    }
    const cleanName = sanitizeSafeCharacterName(collapsed, '', 24, { allowGm: false });
    if (!cleanName || cleanName !== collapsed) {
      return { ok: false, message: 'ชื่อกิลด์มีคำต้องห้ามหรือคำไม่เหมาะสม กรุณาตั้งชื่ออื่น' };
    }
    if (this.guildState) {
      return { ok: false, message: `คุณสังกัดกิลด์ "${this.guildState.name}" อยู่แล้ว` };
    }
    const cost = 100000;
    if (this.inventory.gold < cost) {
      return {
        ok: false,
        message: `เงินไม่เพียงพอ! ต้องใช้ ${cost.toLocaleString()} G (มี ${this.inventory.gold.toLocaleString()} G)`,
      };
    }
    const norm = normalizeGuildName(cleanName);
    const conflict = this.onlinePlayersList.some(
      (p) => p.guildName && normalizeGuildName(p.guildName) === norm,
    );
    if (conflict) {
      return {
        ok: false,
        message: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
      };
    }
    return { ok: true, cleanName, message: '' };
  }

  public createGuildViaChief(guildNameRaw: string, preAllocatedGuildId?: string): { ok: boolean; message: string } {
    const check = this.canCreateGuildViaChief(guildNameRaw);
    if (!check.ok || !check.cleanName) {
      return { ok: false, message: check.message };
    }
    const cleanName = check.cleanName;
    const cost = 100000;
    this.inventory.gold -= cost;
    this.pendingGuildCreateCost = Boolean(this.wsConnected);
    const selfId = this.selfNetId ?? 'local';
    const guildId = preAllocatedGuildId || `guild_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    this.guildState = {
      id: guildId,
      name: cleanName,
      role: 'leader',
      leaderId: selfId,
      ...(this.activeUserId ? { leaderUid: this.activeUserId } : {}),
      leaderName: this.playerDisplayName,
      createdAt: Date.now(),
      level: 1,
      points: 0,
      totalPoints: 0,
      pendingInviteUids: [],
      members: [
        {
          id: selfId,
          ...(this.activeUserId ? { uid: this.activeUserId } : {}),
          ...(this.activeSlotId ? { slotId: this.activeSlotId } : {}),
          name: this.playerDisplayName,
          level: this.playerLevel,
          characterClass: this.characterClass,
          role: 'leader',
          online: true,
          contributedPoints: 0,
        },
      ],
    };
    this.saveLocalSocialKey('guild', this.guildState);
    if (this.wsConnected) {
      this.mpClient.send({ type: 'guild_create', guildName: cleanName, guildId });
    }
    playSfx('level_up_fanfare', { volume: 0.78 });
    this.pushSystemChatMessage(`🏰 ก่อตั้งกิลด์ "${cleanName}" สำเร็จ! คุณดำรงตำแหน่ง "หัวหน้ากิล" (ใช้ 100,000 G)`);
    this.showSocialToast(true, `ก่อตั้งกิลด์ "${cleanName}" สำเร็จ!`);
    this.onGuildStateChanged?.(this.guildState, 'create');
    this.character?.setSelfIdentity(
      this.playerDisplayName,
      this.playerLevel,
      this.isGmAccount,
      this.guildState?.name ?? '',
    );
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
    return { ok: true, message: `ก่อตั้งกิลด์ "${cleanName}" สำเร็จ!` };
  }

  public inviteToGuild(targetId: string, targetName: string): void {
    if (!this.guildState || (this.guildState.role !== 'leader' && this.guildState.role !== 'vice_leader')) {
      this.showSocialToast(false, 'เฉพาะ "หัวหน้ากิล" หรือ "รองหัวหน้ากิล" เท่านั้นที่เชิญสมาชิกเข้ากิลด์ได้');
      return;
    }
    if (this.guildState.members.length >= MAX_GUILD_MEMBERS) {
      this.showSocialToast(false, `กิลด์มีสมาชิกครบ ${MAX_GUILD_MEMBERS} คนแล้ว`);
      return;
    }
    if (!targetId || targetId === this.selfNetId) return;
    const targetUid = this.resolveTargetUid(targetId);
    this.mpClient.send({
      type: 'social:request',
      kind: 'guild',
      targetId,
      ...(targetUid ? { targetUid } : {}),
    });
    this.showSocialToast(true, `ส่งคำเชิญเข้ากิลด์ไปยัง ${targetName} แล้ว`);
  }

  public kickGuildMember(targetId: string, targetName?: string): void {
    if (!this.guildState || this.guildState.role !== 'leader') {
      this.showSocialToast(false, 'เฉพาะหัวหน้ากิลเท่านั้นที่เตะสมาชิกได้');
      return;
    }
    if (this.wsConnected) {
      this.mpClient.send({ type: 'guild_kick', targetId, targetName });
      return;
    }
    this.guildState = {
      ...this.guildState,
      members: this.guildState.members.filter(
        (m) => m.role === 'leader' || (m.id !== targetId && m.name !== targetName),
      ),
    };
    this.saveLocalSocialKey('guild', this.guildState);
    this.onGuildStateChanged?.(this.guildState, 'sync');
    this.showSocialToast(true, `เตะ ${targetName ?? 'สมาชิก'} ออกจากกิลด์แล้ว`);
    this.emitHudSnapshot();
  }

  public setGuildMemberRole(
    targetId: string,
    targetName: string | undefined,
    role: 'vice_leader' | 'member',
  ): void {
    if (!this.guildState || this.guildState.role !== 'leader') {
      this.showSocialToast(false, 'เฉพาะหัวหน้ากิลเท่านั้นที่แต่งตั้งรองหัวหน้ากิลได้');
      return;
    }
    if (this.wsConnected) {
      this.mpClient.send({ type: 'guild_set_role', targetId, targetName, role });
      return;
    }
    this.guildState = {
      ...this.guildState,
      members: this.guildState.members.map((m) =>
        m.role !== 'leader' && (m.id === targetId || (targetName && m.name === targetName))
          ? { ...m, role }
          : m,
      ),
    };
    this.saveLocalSocialKey('guild', this.guildState);
    this.onGuildStateChanged?.(this.guildState, 'sync');
    const label = role === 'vice_leader' ? 'รองหัวหน้ากิล' : 'สมาชิก';
    this.showSocialToast(true, `ปรับตำแหน่ง ${targetName ?? 'สมาชิก'} เป็น "${label}" แล้ว`);
    this.emitHudSnapshot();
  }

  public levelUpGuild(): void {
    if (!this.guildState || (this.guildState.role !== 'leader' && this.guildState.role !== 'vice_leader')) {
      this.showSocialToast(false, 'เฉพาะหัวหน้ากิลหรือรองหัวหน้ากิลเท่านั้นที่อัพเลเวลกิลด์ได้');
      return;
    }
    const curLv = clampGuildLevel(this.guildState.level);
    if (curLv >= MAX_GUILD_LEVEL) {
      this.showSocialToast(false, `กิลด์อยู่เลเวลสูงสุด Lv.${MAX_GUILD_LEVEL} แล้ว`);
      return;
    }
    const cost = getGuildUpgradeCost(curLv);
    const curPts = Math.max(0, Math.floor(this.guildState.points ?? 0));
    if (curPts < cost) {
      this.showSocialToast(
        false,
        `แต้มกิลด์ไม่เพียงพอ (มี ${curPts.toLocaleString()} / ต้องการ ${cost.toLocaleString()} แต้ม)`,
      );
      return;
    }
    if (this.wsConnected) {
      this.mpClient.send({ type: 'guild_level_up' });
      return;
    }
    const prevMaxHp = this.getPlayerStats().maxHp;
    const nextLv = curLv + 1;
    this.guildState = {
      ...this.guildState,
      level: nextLv,
      points: curPts - cost,
    };
    this.saveLocalSocialKey('guild', this.guildState);
    this.onGuildStateChanged?.(this.guildState, 'sync');
    const nextMaxHp = this.getPlayerStats().maxHp;
    if (nextMaxHp > prevMaxHp && !this.isPlayerDead) {
      this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    }
    playSfx('level_up_fanfare', { volume: 0.72 });
    const unlockNote =
      nextLv === GUILD_STATUS_UNLOCK_LEVEL
        ? ' ปลดล็อคค่าสเตตัสเสริมกิลด์ Lv.10+ แล้ว!'
        : '';
    this.pushSystemChatMessage(`🏰 กิลด์ "${this.guildState.name}" อัพเลเวลเป็น Lv.${nextLv} สำเร็จ!${unlockNote}`);
    this.showSocialToast(true, `อัพเลเวลกิลด์เป็น Lv.${nextLv} สำเร็จ!`);
    this.emitHudSnapshot();
  }

  public leaveGuild(): void {
    if (!this.guildState) return;
    if (this.guildState.role === 'leader') {
      this.disbandGuild();
      return;
    }
    const prevGuild = { id: this.guildState.id, name: this.guildState.name };
    const gName = this.guildState.name;
    this.guildState = null;
    this.saveLocalSocialKey('guild', null);
    if (this.wsConnected) {
      this.mpClient.send({ type: 'guild_leave' });
    }
    this.character?.setSelfIdentity(this.playerDisplayName, this.playerLevel, this.isGmAccount, '');
    this.pushSystemChatMessage(`🏰 คุณได้ออกจากกิลด์ "${gName}" แล้ว`);
    this.showSocialToast(true, `ออกจากกิลด์ "${gName}" แล้ว`);
    this.onGuildStateChanged?.(null, 'leave', prevGuild);
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  public disbandGuild(): void {
    if (!this.guildState || this.guildState.role !== 'leader') return;
    const prevGuild = { id: this.guildState.id, name: this.guildState.name };
    const gName = this.guildState.name;
    this.guildState = null;
    this.saveLocalSocialKey('guild', null);
    if (this.wsConnected) {
      this.mpClient.send({ type: 'guild_disband' });
    }
    this.character?.setSelfIdentity(this.playerDisplayName, this.playerLevel, this.isGmAccount, '');
    this.pushSystemChatMessage(`🏰 ยุบกิลด์ "${gName}" เรียบร้อยแล้ว`);
    this.showSocialToast(true, `ยุบกิลด์ "${gName}" แล้ว`);
    this.onGuildDisbanded?.(gName, prevGuild.id);
    this.onGuildStateChanged?.(null, 'disband', prevGuild);
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  public addFriend(player: RemotePlayerSummary): void {
    if (!player?.id || player.id === this.selfNetId) return;
    if (this.friendsList.some((f) => f.id === player.id)) {
      this.showSocialToast(false, `${player.name} อยู่ในรายชื่อเพื่อนของคุณแล้ว`);
      return;
    }
    const entry: FriendEntry = {
      id: player.id,
      name: player.name,
      characterClass: player.characterClass,
      level: player.level,
      addedAt: Date.now(),
      online: true,
      mapId: player.mapId,
    };
    this.friendsList = [...this.friendsList, entry];
    this.saveLocalSocialKey('friends', this.friendsList);
    this.pushSystemChatMessage(`🤝 เพิ่ม "${player.name}" เป็นเพื่อนเรียบร้อยแล้ว`);
    this.showSocialToast(true, `เพิ่ม ${player.name} เป็นเพื่อนแล้ว`);
    this.emitHudSnapshot();
  }

  public removeFriend(friendId: string): void {
    const existing = this.friendsList.find((f) => f.id === friendId);
    if (!existing) return;
    this.friendsList = this.friendsList.filter((f) => f.id !== friendId);
    this.saveLocalSocialKey('friends', this.friendsList);
    this.pushSystemChatMessage(`🤝 ลบ "${existing.name}" ออกจากรายชื่อเพื่อนแล้ว`);
    this.emitHudSnapshot();
  }

  public sendFriendChat(toId: string, _toName: string, text: string): void {
    const clean = censorChatMessage(text);
    if (!clean || !toId) return;
    const msg: DirectChatMessage = {
      id: `dm_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      friendId: toId,
      senderId: this.selfNetId ?? 'local',
      senderName: this.playerDisplayName,
      text: clean,
      createdAt: Date.now(),
      isSelf: true,
    };
    const prev = this.directChats[toId] ?? [];
    this.directChats = {
      ...this.directChats,
      [toId]: [...prev.slice(-79), msg],
    };
    this.saveLocalSocialKey('direct_chats', this.directChats);
    this.emitHudSnapshot();

    if (this.wsConnected) {
      this.mpClient.send({ type: 'friend_chat_send', targetId: toId, text: clean });
    }
  }

  public challengePvp(targetId: string, targetName: string): void {
    if (!targetId || targetId === this.selfNetId) return;
    if (this.pvpState.active) {
      this.showSocialToast(false, 'คุณกำลังอยู่ในระหว่างการประลอง PVP อยู่แล้ว');
      return;
    }
    const targetUid = this.resolveTargetUid(targetId);
    this.mpClient.send({
      type: 'social:request',
      kind: 'pvp',
      targetId,
      ...(targetUid ? { targetUid } : {}),
    });
    this.showSocialToast(true, `ส่งคำท้าดวล PVP ไปยัง ${targetName} แล้ว! รออีกฝ่ายยืนยัน`);
  }

  public respondPendingInvite(inviteId: string, accept: boolean): void {
    const inv = this.pendingInvites.find((i) => i.id === inviteId || i.requestId === inviteId);
    this.pendingInvites = this.pendingInvites.filter((i) => i.id !== inviteId && i.requestId !== inviteId);
    if (!inv) {
      this.emitHudSnapshot();
      return;
    }
    const requestId = inv.requestId ?? inv.id;
    const expired = Boolean(inv.expiresAt && Date.now() >= inv.expiresAt);
    if (expired) {
      if (accept) {
        this.showSocialToast(false, 'คำขอหมดเวลา 30 วินาทีแล้ว');
      }
      this.mpClient.send({ type: 'social:cancel', requestId });
      this.emitHudSnapshot();
      return;
    }
    if (inv.kind === 'trade' && accept) {
      if (this.isPlayerDead || this.pvpState.active || this.activeTrade) {
        this.mpClient.send({
          type: 'social:respond',
          requestId,
          kind: inv.kind,
          fromId: inv.fromId,
          ...(inv.fromUid ? { fromUid: inv.fromUid } : {}),
          accept: false,
        });
        this.showSocialToast(false, 'ไม่สามารถเปิดหน้าต่างเทรดได้ในขณะนี้');
        this.emitHudSnapshot();
        return;
      }
      this.sendInventorySyncToServer();
    }
    this.mpClient.send({
      type: 'social:respond',
      requestId,
      kind: inv.kind,
      fromId: inv.fromId,
      ...(inv.fromUid ? { fromUid: inv.fromUid } : {}),
      ...(inv.guildId ? { guildId: inv.guildId } : {}),
      accept,
    });
    this.emitHudSnapshot();
  }

  public cancelSocialRequest(requestId: string): void {
    if (!requestId) return;
    this.pendingInvites = this.pendingInvites.filter((i) => i.id !== requestId && i.requestId !== requestId);
    if (this.wsConnected) {
      this.mpClient.send({ type: 'social:cancel', requestId });
    }
    this.emitHudSnapshot();
  }

  public forfeitPvp(): void {
    if (!this.pvpState.active) return;
    if (this.pvpState.matchId) {
      this.mpClient.send({ type: 'pvp_forfeit', matchId: this.pvpState.matchId });
    }
  }

  public setOnTradeCompleted(cb?: (receipt: TradeCompletePayload) => void): void {
    this.onTradeCompleted = cb;
  }

  public setOnPvpEnded(
    cb?: (ev: {
      matchId: string;
      winnerId: string | null;
      reason: 'ko' | 'timeout' | 'forfeit' | 'disconnect';
    }) => void,
  ): void {
    this.onPvpEnded = cb;
  }

  private buildInventorySyncPayload(): InventorySyncPayload {
    if (!this.inventory.gearItems) {
      this.reconcileCurrentInventoryGear();
    }
    const consumables = createEmptyConsumablesRecord();
    for (const meta of TRADABLE_CONSUMABLES) {
      const val = this.inventory[meta.inventoryField];
      consumables[meta.key] = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : 0;
    }
    return sanitizeInventorySyncPayload({
      gold: this.inventory.gold,
      consumables,
      gearItems: this.cloneGearItems(this.inventory.gearItems),
      equippedGearIds: { ...(this.inventory.equippedGearIds ?? {}) },
    });
  }

  private sendInventorySyncToServer(): void {
    if (!this.wsConnected || this.activeTrade) return;
    this.mpClient.send({
      type: 'trade_sync_inventory',
      inventory: this.buildInventorySyncPayload(),
    });
  }

  public requestTrade(targetId: string, targetName: string): void {
    if (!targetId || targetId === this.selfNetId) return;
    if (!this.wsConnected) {
      this.showSocialToast(false, 'ยังไม่ได้เชื่อมต่อเซิร์ฟเวอร์ออนไลน์');
      return;
    }
    if (this.isPlayerDead) {
      this.showSocialToast(false, 'ไม่สามารถเทรดได้ในขณะที่ตัวละครล้มลง');
      return;
    }
    if (this.pvpState.active) {
      this.showSocialToast(false, 'ไม่สามารถเทรดได้ระหว่างการประลอง PVP');
      return;
    }
    if (this.activeTrade) {
      this.showSocialToast(false, 'คุณกำลังอยู่ในระหว่างการเทรดอยู่แล้ว');
      return;
    }
    this.sendInventorySyncToServer();
    const targetUid = this.resolveTargetUid(targetId);
    this.mpClient.send({
      type: 'social:request',
      kind: 'trade',
      targetId,
      ...(targetUid ? { targetUid } : {}),
    });
    this.showSocialToast(true, `ส่งคำขอเทรดไอเทมไปยัง ${targetName} แล้ว! รออีกฝ่ายตอบรับ`);
  }

  public updateTradeOffer(offer: TradeOfferDraft): void {
    if (!this.wsConnected || !this.activeTrade) return;
    this.mpClient.send({
      type: 'trade_update_offer',
      tradeSessionId: this.activeTrade.tradeSessionId,
      offer,
    });
  }

  public confirmTrade(version: number, confirm: boolean): void {
    if (!this.wsConnected || !this.activeTrade) return;
    this.mpClient.send({
      type: 'trade_confirm',
      tradeSessionId: this.activeTrade.tradeSessionId,
      version,
      confirm,
    });
  }

  public cancelTrade(): void {
    const active = this.activeTrade;
    if (!active) return;
    if (this.wsConnected) {
      this.mpClient.send({
        type: 'trade_cancel',
        tradeSessionId: active.tradeSessionId,
      });
    }
    this.activeTrade = null;
    this.emitHudSnapshot();
  }

  private buildNetworkPlayerState(vx: number, vz: number): NetworkPlayerState {
    const stats = this.getPlayerStats();
    return {
      id: this.selfNetId ?? 'local',
      ...(this.activeUserId ? { accountUid: this.activeUserId } : {}),
      ...(this.activeSlotId ? { slotId: this.activeSlotId } : {}),
      name: sanitizeSafeCharacterName(this.playerDisplayName, 'Knight', 48, {
        allowGm: this.isGmAccount,
      }),
      ...(this.isGmAccount ? { isGm: true } : {}),
      level: this.playerLevel,
      mapId: this.mapData.mapId,
      x: Math.round(this.charPos.x * 100) / 100,
      y: Math.round(this.charPos.y * 100) / 100,
      z: Math.round(this.charPos.z * 100) / 100,
      yaw: Math.round(this.charYaw * 1000) / 1000,
      vx: Math.round(vx * 100) / 100,
      vy: Math.round(this.verticalVel * 100) / 100,
      vz: Math.round(vz * 100) / 100,
      hp: Math.max(0, Math.round(this.playerHp)),
      maxHp: stats.maxHp,
      characterClass: this.characterClass,
      weaponMode: this.character?.weaponMode ?? 'sword',
      armorEquipped: this.character?.armorEquipped ?? true,
      equippedSet: this.equippedSet,
      equippedGear: { ...this.equippedGear },
      weaponUpgradeTier: getActiveWeaponUpgradeTier(
        this.character?.weaponMode ?? 'sword',
        this.equippedGear,
        this.inventory.gearUpgradeLevels,
        this.inventory.gearItems,
        this.inventory.equippedGearIds,
      ),
      armorButterflyTier: getArmorSetButterflyTier(
        this.character?.armorEquipped ?? true,
        this.equippedGear,
        this.inventory.gearUpgradeLevels,
        this.inventory.gearItems,
        this.inventory.equippedGearIds,
      ),
      armorUpgradeLevel: getArmorSetUpgradeLevel(
        this.character?.armorEquipped ?? true,
        this.equippedGear,
        this.inventory.gearUpgradeLevels,
        this.inventory.gearItems,
        this.inventory.equippedGearIds,
      ),
      armorPlus15Pieces: getArmorPlus15PieceFlags(
        this.character?.armorEquipped ?? true,
        this.equippedGear,
        this.inventory.gearUpgradeLevels,
        this.inventory.gearItems,
        this.inventory.equippedGearIds,
      ),
      isTransformed: this.character?.transformed ?? false,
      isSliding: this.character?.isSliding() ?? false,
      isMining: Boolean(this.miningOreId) && !this.isPlayerDead,
      isDead: this.isPlayerDead,
      ...(this.guildState
        ? {
            guildId: this.guildState.id,
            guildName: this.guildState.name,
            guildRole: this.guildState.role,
          }
        : {}),
      ...(this.partyState ? { partyId: this.partyState.id } : {}),
      ...(this.pvpState.active ? { inPvp: true } : {}),
    };
  }

  private getLocalAnimState(): string {
    if (this.isPlayerDead) return 'dead';
    if (this.character?.isSliding()) return 'slide';
    if (Boolean(this.miningOreId) && !this.isPlayerDead) return 'mining';
    if (!this.isGrounded) return 'jump';
    if (this.currentSpeed > 0.25) return 'run';
    return 'idle';
  }

  private sendImmediatePlayerState(): void {
    if (!this.wsConnected) return;
    const state = this.buildNetworkPlayerState(0, 0);
    this.mpClient.send({ type: 'player_state', player: state });
    this.mpClient.sendPlayerMove(state, this.getLocalAnimState(), 0);
  }

  private getTierAccentTint(tier: ArmorSetTier): number {
    switch (tier) {
      case 'lv75':
        return 0xfacc15;
      case 'lv50':
        return 0xfb7185;
      case 'lv40':
        return 0xfbbf24;
      case 'lv30':
        return 0xc084fc;
      case 'lv20':
        return 0x38bdf8;
      case 'lv10':
        return 0x4ade80;
      default:
        return 0xe2e8f0;
    }
  }

  private grantGearPieceDrop(
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    worldX: number,
    worldZ: number,
    worldY: number,
    upgradePlus = 0,
    specialOptions?: GearSpecialOption[],
  ): void {
    const plus = Math.min(MAX_UPGRADE_LEVEL, Math.max(0, Math.round(upgradePlus)));
    const appliedOptions =
      specialOptions && specialOptions.length > 0
        ? cloneGearSpecialOptionsList(specialOptions)
        : undefined;
    // Add dropped piece as its own independent inventory item so existing/equipped items keep their own + level
    this.addGearItemToInventory(tier, piece, plus, appliedOptions, 1);
    const setDef = ARMOR_SET_DEFS[tier];
    this.recentLootPopup = {
      id: this.nextLootPopupId++,
      setTier: tier,
      pieceSlot: piece,
      upgradePlus: plus > 0 ? plus : undefined,
      specialOptions: appliedOptions,
      nameTh:
        plus > 0
          ? `${PIECE_SLOT_LABEL_TH[piece]} +${plus} · ${setDef.shortName}`
          : `${PIECE_SLOT_LABEL_TH[piece]} · ${setDef.shortName}`,
      requiredLevel: setDef.requiredLevel,
      createdAt: performance.now(),
    };
    if (appliedOptions && appliedOptions.length > 0) {
      const optSummary = appliedOptions.map((o) => formatSpecialOptionTh(o)).join(' | ');
      this.pushSystemChatMessage(
        `✨ ดร็อป ${PIECE_SLOT_LABEL_TH[piece]}${plus > 0 ? ` +${plus}` : ''} (${setDef.shortName}) ออฟชั่นพิเศษ: ${optSummary}`,
      );
    }
    const dropTint = this.getTierAccentTint(tier);
    this.world.spawnSlamShockwave(_scratchOrigin.set(worldX, worldY + 0.1, worldZ), dropTint);
    this.world.spawnPunchSparks(_scratchOrigin.set(worldX, worldY + 1.0, worldZ), _scratchUp, 36, dropTint);
    if (!playSfx('pickup_item_equip')) {
      this.sound.playDivineImpact();
    }
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
  }

  private handleServerMessage(msg: ServerToClientMessage): void {
    if (this.handleUnifiedRoomEvent(msg)) {
      return;
    }
    if (msg.type === 'chat_message') {
      if (this.seenChatIds.has(msg.message.id)) return;
      this.seenChatIds.add(msg.message.id);
      if (this.seenChatIds.size > 300) {
        const oldest = this.seenChatIds.values().next().value;
        if (oldest) this.seenChatIds.delete(oldest);
      }
      const safeMsg: ChatMessage = {
        ...msg.message,
        senderName: sanitizeSafeCharacterName(msg.message.senderName, 'Knight', 48, {
          allowGm: Boolean(msg.message.isGm),
        }),
        text: censorChatMessage(msg.message.text),
      };
      this.chatMessages = [...this.chatMessages.slice(-99), safeMsg];
      this.onChatUpdate?.([...this.chatMessages]);
      if (safeMsg.isGm && safeMsg.text) {
        this.gmAnnouncement = {
          id: safeMsg.id,
          text: safeMsg.text,
          expiresAt: Date.now() + 5000,
        };
        this.hudThrottle = 1;
      }
      if (safeMsg.channel === 'world' && safeMsg.text) {
        if (this.selfNetId && safeMsg.senderId === this.selfNetId) {
          this.character?.showChatBubble(safeMsg.text, 5, Boolean(safeMsg.isGm));
        } else if (safeMsg.senderId && safeMsg.senderId !== 'system') {
          this.remotePlayers?.showChatBubble(
            safeMsg.senderId,
            safeMsg.text,
            5,
            Boolean(safeMsg.isGm),
          );
        }
      }
      return;
    }

    if (msg.type === 'player:join') {
      if (msg.mapId && msg.mapId !== 'default' && msg.mapId !== this.mapData.mapId) return;
      const incoming = msg.player;
      const isSelf =
        (this.selfNetId && incoming.id === this.selfNetId) ||
        Boolean(this.activeUserId && (incoming.id === this.activeUserId || incoming.accountUid === this.activeUserId));
      if (isSelf) return;
      const roomPlayers = this.mpClient
        .getKnownPlayersForMap(this.mapData.mapId)
        .filter(
          (p) =>
            p.id !== this.selfNetId &&
            !(this.activeUserId && (p.id === this.activeUserId || p.accountUid === this.activeUserId)),
        );
      this.remotePlayers?.syncSnapshot(roomPlayers, this.selfNetId, this.activeUserId);
      const incomingKey = incoming.accountUid || incoming.id;
      const nextOnline = [
        ...this.onlinePlayersList.filter((p) => (p.uid || p.id) !== incomingKey && p.id !== incoming.id),
        {
          id: incoming.id,
          ...(incoming.accountUid ? { uid: incoming.accountUid } : {}),
          name: incoming.name,
          level: incoming.level,
          characterClass: incoming.characterClass,
          mapId: incoming.mapId || this.mapData.mapId,
          hp: Math.max(0, Math.round(incoming.hp)),
          maxHp: Math.max(1, Math.round(incoming.maxHp)),
        },
      ];
      this.onlinePlayersList = nextOnline;
      this.onlineCount = Math.max(1, nextOnline.length + 1);
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'player:leave') {
      this.remotePlayers?.removePlayer(msg.playerId);
      if (msg.uid && msg.uid !== msg.playerId) {
        this.remotePlayers?.removePlayer(msg.uid);
      }
      const nextOnline = this.onlinePlayersList.filter(
        (p) => p.id !== msg.playerId && (!msg.uid || p.uid !== msg.uid),
      );
      if (nextOnline.length !== this.onlinePlayersList.length) {
        this.onlinePlayersList = nextOnline;
        this.onlineCount = Math.max(1, nextOnline.length + 1);
      }
      if (
        (this.selectedPlayerTargetId === msg.playerId || (msg.uid && this.selectedPlayerTargetId === msg.uid)) &&
        !this.pvpState.active
      ) {
        this.selectedPlayerTargetId = null;
      }
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'world_init') {
      if (msg.selfId) {
        this.selfNetId = msg.selfId;
      }
      if (Number.isFinite(msg.serverTime)) {
        this.updateServerTimeOffset(msg.serverTime);
      }
      const rawOnlineInit = Array.isArray(msg.onlinePlayers) ? msg.onlinePlayers : [];
      const seenOnlineInit = new Set<string>();
      const nextOnlineList = rawOnlineInit.filter((p) => {
        if (this.selfNetId && p.id === this.selfNetId) return false;
        if (this.activeUserId && (p.id === this.activeUserId || p.uid === this.activeUserId)) return false;
        const k = p.uid || p.id;
        if (!k || seenOnlineInit.has(k)) return false;
        seenOnlineInit.add(k);
        return true;
      });
      this.onlinePlayersList = nextOnlineList;
      this.onlineCount = Math.max(1, nextOnlineList.length + 1);
      if (Array.isArray(msg.chatHistory) && msg.chatHistory.length > 0) {
        const dedupedHistory: ChatMessage[] = [];
        for (const m of msg.chatHistory.slice(-100)) {
          this.seenChatIds.add(m.id);
          dedupedHistory.push({
            ...m,
            senderName: sanitizeSafeCharacterName(m.senderName, 'Knight', 48, {
              allowGm: Boolean(m.isGm),
            }),
            text: censorChatMessage(m.text),
          });
        }
        this.chatMessages = dedupedHistory;
        this.onChatUpdate?.([...this.chatMessages]);
      }
      if (msg.mapId && msg.mapId !== 'default' && msg.mapId !== this.mapData.mapId) {
        this.emitHudSnapshot();
        return;
      }
      if (Array.isArray(msg.monsters) && msg.monsters.length > 0) {
        this.reconcileNetworkMonsters(msg.monsters, true);
      }
      if (Number.isFinite(msg.bossNextSpawnSec) && msg.bossNextSpawnSec >= 0) {
        this.bossSpawnTimer = msg.bossNextSpawnSec;
      }
      const visiblePlayers = (Array.isArray(msg.players) ? msg.players : []).filter(
        (p) =>
          (!p.mapId || p.mapId === 'default' || p.mapId === this.mapData.mapId) &&
          p.id !== this.selfNetId &&
          !(this.activeUserId && (p.id === this.activeUserId || p.accountUid === this.activeUserId)),
      );
      this.remotePlayers?.syncSnapshot(visiblePlayers, this.selfNetId, this.activeUserId);
      if (Array.isArray(msg.drops) && msg.drops.length > 0) {
        this.worldDrops?.syncDrops(msg.drops);
      }
      if (msg.dungeonTimer) {
        this.applyServerDungeonTimer(msg.dungeonTimer, false, true);
      }
      if (this.guildState) {
        this.mpClient.send({
          type: 'guild_sync_self',
          guild: this.guildState,
        });
      }
      this.sendImmediatePlayerState();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'world_tick') {
      if (Number.isFinite(msg.serverTime)) {
        this.updateServerTimeOffset(msg.serverTime);
      }
      const rawOnlineTick = Array.isArray(msg.onlinePlayers) ? msg.onlinePlayers : [];
      const seenOnlineTick = new Set<string>();
      const nextOnlineList = rawOnlineTick.filter((p) => {
        if (this.selfNetId && p.id === this.selfNetId) return false;
        if (this.activeUserId && (p.id === this.activeUserId || p.uid === this.activeUserId)) return false;
        const k = p.uid || p.id;
        if (!k || seenOnlineTick.has(k)) return false;
        seenOnlineTick.add(k);
        return true;
      });
      this.onlinePlayersList = nextOnlineList;
      this.onlineCount = Math.max(1, nextOnlineList.length + 1);
      if (this.partyState && nextOnlineList.length > 0) {
        let partyChanged = false;
        const nextMembers = this.partyState.members.map((m) => {
          if (m.id === this.selfNetId || (this.activeUserId && m.uid === this.activeUserId)) return m;
          const live = nextOnlineList.find((p) => (p.uid && m.uid ? p.uid === m.uid : p.id === m.id));
          if (!live) return m;
          const liveHp = Math.round(live.hp);
          const liveMaxHp = Math.round(live.maxHp);
          if (
            m.hp !== liveHp ||
            m.maxHp !== liveMaxHp ||
            m.level !== live.level ||
            m.mapId !== live.mapId
          ) {
            partyChanged = true;
            return {
              ...m,
              hp: liveHp,
              maxHp: liveMaxHp,
              level: live.level,
              mapId: live.mapId,
            };
          }
          return m;
        });
        if (partyChanged) {
          this.partyState = { ...this.partyState, members: nextMembers };
          this.hudThrottle = 1;
        }
      }
      if (msg.mapId && msg.mapId !== 'default' && msg.mapId !== this.mapData.mapId) return;
      if (Number.isFinite(msg.bossNextSpawnSec) && msg.bossNextSpawnSec >= 0) {
        this.bossSpawnTimer = msg.bossNextSpawnSec;
      }
      if (Array.isArray(msg.monsters) && msg.monsters.length > 0) {
        let needsReconcile = this.mapData.biome !== 'demon_dungeon' && msg.monsters.length !== this.monsterByNetId.size;
        for (let i = 0; i < msg.monsters.length; i++) {
          const m = msg.monsters[i];
          const mobId = m.mobId ?? m.id;
          this.netMonstersMap.set(mobId, m);
          if (!needsReconcile && this.mapData.biome !== 'demon_dungeon' && !this.monsterByNetId.has(mobId)) {
            needsReconcile = true;
          }
        }
        if (needsReconcile) {
          this.reconcileNetworkMonsters(msg.monsters, true);
        }
      }
      if (msg.dungeonTimer) {
        this.applyServerDungeonTimer(msg.dungeonTimer, false, false);
      }
      const visiblePlayers = (Array.isArray(msg.players) ? msg.players : []).filter(
        (p) =>
          (!p.mapId || p.mapId === 'default' || p.mapId === this.mapData.mapId) &&
          p.id !== this.selfNetId &&
          !(this.activeUserId && (p.id === this.activeUserId || p.accountUid === this.activeUserId)),
      );
      this.remotePlayers?.syncSnapshot(visiblePlayers, this.selfNetId, this.activeUserId);
      return;
    }

    if (msg.type === 'dungeon_timer_sync') {
      if (msg.timer.mapId === this.mapData.mapId && this.dungeonStatus === 'running') {
        const prevRem = this.dungeonRemainingSec;
        this.applyServerDungeonTimer(msg.timer, Boolean(msg.joinedMidRun), true);
        if (msg.joinedMidRun && this.dungeonRemainingSec !== prevRem) {
          const totalSec = Math.ceil(this.dungeonRemainingSec);
          const mm = Math.floor(totalSec / 60);
          const ss = totalSec % 60;
          const label = `ซิงก์เวลาดันเจี้ยนตามปาร์ตี้ เหลือเวลา ${mm}:${ss.toString().padStart(2, '0')}`;
          this.showSocialToast(true, label);
          this.pushSystemChatMessage(`⏱ [ปาร์ตี้] ${label}`);
        }
        this.hudThrottle = 1;
      }
      return;
    }

    if (msg.type === 'party_gold_share') {
      if (msg.mapId !== this.mapData.mapId) return;
      this.inventory.gold = Math.min(MAX_GOLD, this.inventory.gold + msg.amount);
      if (!playSfx('pickup_item_general')) this.sound.playCrystalHit();
      this.pushSystemChatMessage(
        `💰 [ปาร์ตี้] แชร์ทองเท่าๆ กัน (${msg.partySize} คน) ได้รับ +${msg.amount.toLocaleString()} G (จาก ${msg.totalAmount.toLocaleString()} G · เก็บโดย ${msg.pickerName})`,
      );
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'player_left') {
      this.remotePlayers?.removePlayer(msg.playerId);
      const nextOnline = this.onlinePlayersList.filter((p) => p.id !== msg.playerId);
      if (nextOnline.length !== this.onlinePlayersList.length) {
        this.onlinePlayersList = nextOnline;
        this.onlineCount = Math.max(1, nextOnline.length + 1);
      }
      if (this.selectedPlayerTargetId === msg.playerId && !this.pvpState.active) {
        this.selectedPlayerTargetId = null;
      }
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'party_invite_received') {
      this.pendingInvites = [
        ...this.pendingInvites.filter((i) => i.id !== msg.invite.id),
        msg.invite,
      ];
      this.showSocialToast(true, `${msg.invite.fromName} เชิญคุณเข้าร่วมปาร์ตี้`);
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'party_sync') {
      this.partyState = msg.party;
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'party_exp_gain') {
      const levelGap = this.playerLevel - msg.monsterLevel;
      const isLevelGapPenalty = levelGap > 10;
      const gained = isLevelGapPenalty ? 1 : Math.max(1, Math.round(msg.sharedXp));
      const tag = msg.isBoss ? ' (บอส)' : '';
      const killerText = msg.killerId === this.selfNetId ? 'คุณ' : msg.killerName;
      if (this.playerLevel >= MAX_PLAYER_LEVEL) {
        this.playerExp = 0;
        this.pushSystemChatMessage(
          `[ปาร์ตี้] ${killerText} กำจัด ${msg.monsterName} Lv.${msg.monsterLevel}${tag} (เลเวลเต็ม Lv.${MAX_PLAYER_LEVEL})`,
        );
      } else {
        this.awardExp(gained);
        this.pushSystemChatMessage(
          `[ปาร์ตี้] ${killerText} กำจัด ${msg.monsterName} Lv.${msg.monsterLevel}${tag} · แชร์ EXP +${msg.bonusPct}% (${msg.partySize} คน) ได้รับ +${gained.toLocaleString()} EXP${
            isLevelGapPenalty ? ' (เลเวลสูงเกินมอนสเตอร์มากกว่า 10)' : ''
          }`,
        );
      }
      this.sendImmediatePlayerState();
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'guild_invite_received') {
      this.pendingInvites = [
        ...this.pendingInvites.filter((i) => i.id !== msg.invite.id),
        msg.invite,
      ];
      this.showSocialToast(true, `${msg.invite.fromName} เชิญคุณเข้ากิลด์ "${msg.invite.guildName ?? ''}"`);
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'guild_sync') {
      const prevMaxHp = this.getPlayerStats().maxHp;
      const prevGuild = this.guildState;
      if (msg.guild) {
        const selfId = this.selfNetId ?? 'local';
        const uid = this.activeUserId;
        const slotId = this.activeSlotId;
        const myMember = msg.guild.members.find(
          (m) =>
            (uid && m.uid === uid && (!slotId || !m.slotId || m.slotId === slotId)) ||
            m.id === selfId ||
            m.name === this.playerDisplayName,
        );
        const resolvedRole: GuildRole =
          myMember?.role === 'leader' ||
          msg.guild.leaderId === selfId ||
          (uid && msg.guild.leaderUid === uid)
            ? 'leader'
            : myMember?.role === 'vice_leader'
              ? 'vice_leader'
              : 'member';
        const pts = Math.max(0, Math.floor(msg.guild.points ?? 0));
        this.guildState = {
          ...msg.guild,
          level: clampGuildLevel(msg.guild.level),
          points: pts,
          totalPoints: Math.max(pts, Math.floor(msg.guild.totalPoints ?? pts)),
          role: resolvedRole,
        };
      } else {
        this.guildState = null;
      }
      const nextMaxHp = this.getPlayerStats().maxHp;
      if (nextMaxHp > prevMaxHp && !this.isPlayerDead) {
        this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
      } else if (this.playerHp > nextMaxHp) {
        this.playerHp = nextMaxHp;
      }
      this.saveLocalSocialKey('guild', this.guildState);
      this.character?.setSelfIdentity(
        this.playerDisplayName,
        this.playerLevel,
        this.isGmAccount,
        this.guildState?.name ?? '',
      );
      if (this.guildState) {
        const structuralKey = (g: GuildState) =>
          `${g.id}|${g.name}|${clampGuildLevel(g.level)}|${g.leaderUid ?? ''}|${(g.pendingInviteUids ?? []).join(',')}|${g.members
            .map((m) => `${m.uid ?? ''}:${m.slotId ?? ''}:${m.name}:${m.role}`)
            .join(';')}`;
        const pointsKey = (g: GuildState) =>
          `${g.points ?? 0}|${g.totalPoints ?? 0}|${g.members.map((m) => m.contributedPoints ?? 0).join(',')}`;
        if (!prevGuild || structuralKey(prevGuild) !== structuralKey(this.guildState)) {
          this.onGuildStateChanged?.(this.guildState, 'sync');
        } else if (pointsKey(prevGuild) !== pointsKey(this.guildState)) {
          this.onGuildStateChanged?.(this.guildState, 'points');
        }
      } else if (prevGuild) {
        this.onGuildStateChanged?.(null, 'kicked', { id: prevGuild.id, name: prevGuild.name });
      }
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'guild_create_result') {
      if (msg.ok) {
        this.pendingGuildCreateCost = false;
        return;
      }
      if (this.pendingGuildCreateCost) {
        this.pendingGuildCreateCost = false;
        this.inventory.gold += 100000;
      }
      if (this.guildState && normalizeGuildName(this.guildState.name) === normalizeGuildName(msg.guildName)) {
        this.guildState = null;
        this.saveLocalSocialKey('guild', null);
        this.character?.setSelfIdentity(this.playerDisplayName, this.playerLevel, this.isGmAccount, '');
        this.sendImmediatePlayerState();
      }
      this.pushSystemChatMessage(`❌ ไม่สามารถก่อตั้งกิลด์ "${msg.guildName}": ${msg.message} (คืนเงิน 100,000 G แล้ว)`);
      this.showSocialToast(false, msg.message);
      this.onGuildCreateRejected?.(msg.guildName, msg.message);
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'friend_chat_receive') {
      const dm = msg.message;
      const peerId = dm.friendId || dm.senderId;
      const prev = this.directChats[peerId] ?? [];
      if (!prev.some((x) => x.id === dm.id)) {
        this.directChats = {
          ...this.directChats,
          [peerId]: [...prev.slice(-79), dm],
        };
        this.saveLocalSocialKey('direct_chats', this.directChats);
        if (!dm.isSelf) {
          this.showSocialToast(true, `💬 ข้อความใหม่จาก ${dm.senderName}: ${dm.text.slice(0, 32)}`);
        }
        this.emitHudSnapshot();
      }
      return;
    }

    if (msg.type === 'pvp_challenge_received') {
      this.pendingInvites = [
        ...this.pendingInvites.filter((i) => i.id !== msg.invite.id),
        msg.invite,
      ];
      this.showSocialToast(true, `⚔️ ${msg.invite.fromName} ท้าดวล PVP กับคุณ!`);
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'pvp_sync') {
      const wasActive = this.pvpState.active;
      this.pvpState = {
        ...msg.pvp,
        prepRemainingSec: msg.pvp.prepRemainingSec ?? 0,
        healLocked: msg.pvp.active,
        winnerId: null,
      };
      if (msg.pvp.active && msg.pvp.opponentId) {
        if (!wasActive) {
          this.hpPotionHotRemaining = 0;
          this.hpPotionHotRate = 0;
          this.divineElixirHotRemaining = 0;
          this.divineElixirHotRate = 0;
          this.setLockedTarget(null);
          const stats = this.getPlayerStats();
          this.isPlayerDead = false;
          this.playerDeathTimer = 0;
          this.playerHp = stats.maxHp;
        }
        this.selectedPlayerTargetId = msg.pvp.opponentId;
        this.remotePlayers?.setPlayerHpLocal(msg.pvp.opponentId, msg.pvp.opponentHp, msg.pvp.opponentMaxHp);
        if (msg.damageTaken && msg.damageTaken > 0) {
          const dmg = Math.max(1, Math.round(msg.damageTaken));
          this.playerHp = Math.max(0, this.playerHp - dmg);
          this.syncSoundHpRatio();
          this.timeSinceLastHurt = 0;
          this.hurtFlash = 1.0;
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z);
          this.pushDamagePopup(_scratchOrigin, dmg, Boolean(msg.isCrit), true);
          this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 16, 0xf87171);
          if (this.playerHp <= 0) {
            this.triggerPlayerDeath(true);
          } else {
            this.sound.playPlayerHurt();
            this.sendImmediatePlayerState();
          }
        }
      }
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'pvp_end') {
      const oppId = this.pvpState.opponentId;
      if (oppId) {
        this.remotePlayers?.setPlayerSocialMeta(oppId, { inPvp: false });
      }
      this.pvpState = {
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
        winnerId: msg.winnerId,
        healLocked: false,
      };
      this.selectedPlayerTargetId = null;
      this.autoAttackActive = false;
      const lostByDeath =
        this.isPlayerDead ||
        this.playerHp <= 0 ||
        (msg.reason === 'ko' && Boolean(msg.winnerId) && msg.winnerId !== this.selfNetId);
      if (lostByDeath) {
        this.playerHp = 0;
        if (!this.isPlayerDead) {
          this.triggerPlayerDeath(true);
        }
      } else {
        const stats = this.getPlayerStats();
        this.playerHp = Math.max(this.playerHp, Math.round(stats.maxHp * 0.5));
      }
      this.sendImmediatePlayerState();
      this.showSocialToast(true, msg.summaryText);
      this.emitHudSnapshot();
      this.onPvpEnded?.({ matchId: msg.matchId, winnerId: msg.winnerId, reason: msg.reason });
      return;
    }

    if (msg.type === 'social:request') {
      const reqKey = msg.invite.requestId ?? msg.invite.id;
      const inviteWithExpiry: PendingInvite = {
        ...msg.invite,
        requestId: reqKey,
        expiresAt: msg.invite.expiresAt ?? msg.invite.createdAt + SOCIAL_REQUEST_TIMEOUT_MS,
      };
      this.pendingInvites = [
        ...this.pendingInvites.filter((i) => i.id !== reqKey && i.requestId !== reqKey),
        inviteWithExpiry,
      ];
      const toastLabel =
        msg.invite.kind === 'pvp'
          ? `⚔️ ${msg.invite.fromName} ท้าดวล PVP กับคุณ!`
          : msg.invite.kind === 'trade'
            ? `🤝 ${msg.invite.fromName} ขอแลกเปลี่ยนไอเทม (เทรด) กับคุณ`
            : msg.invite.kind === 'guild'
              ? `${msg.invite.fromName} เชิญคุณเข้ากิลด์ "${msg.invite.guildName ?? ''}"`
              : `${msg.invite.fromName} เชิญคุณเข้าร่วมปาร์ตี้`;
      this.showSocialToast(true, toastLabel);
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'social:respond') {
      return;
    }

    if (msg.type === 'social:cancel') {
      const before = this.pendingInvites.length;
      this.pendingInvites = this.pendingInvites.filter(
        (i) => i.id !== msg.requestId && i.requestId !== msg.requestId,
      );
      if (msg.message) {
        this.showSocialToast(false, msg.message);
      }
      if (before !== this.pendingInvites.length) {
        this.emitHudSnapshot();
      }
      return;
    }

    if (msg.type === 'social_notice') {
      this.showSocialToast(msg.ok, msg.text);
      return;
    }

    if (msg.type === 'trade_request_received') {
      this.pendingInvites = [
        ...this.pendingInvites.filter((i) => i.id !== msg.invite.id),
        msg.invite,
      ];
      this.showSocialToast(true, `🤝 ${msg.invite.fromName} ขอแลกเปลี่ยนไอเทม (เทรด) กับคุณ`);
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'trade_state') {
      this.activeTrade = msg.trade;
      this.stopMining();
      this.autoAttackActive = false;
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'trade_complete') {
      if (this.appliedTradeIds.has(msg.result.tradeId)) {
        this.activeTrade = null;
        this.emitHudSnapshot();
        return;
      }
      this.appliedTradeIds.add(msg.result.tradeId);

      const snap = msg.result.inventorySnapshot;
      this.inventory.gold = Math.max(0, Math.min(MAX_GOLD, Math.floor(snap.gold)));
      for (const meta of TRADABLE_CONSUMABLES) {
        this.inventory[meta.inventoryField] = Math.max(
          0,
          Math.min(meta.maxStack, Math.floor(snap.consumables[meta.key] ?? 0)),
        );
      }
      this.inventory.gearItems = this.cloneGearItems(snap.gearItems);
      this.inventory.equippedGearIds = { ...(snap.equippedGearIds ?? {}) };
      for (const piece of GEAR_PIECE_ORDER) {
        const eqId = this.inventory.equippedGearIds[piece];
        const inst = eqId ? this.inventory.gearItems.find((g) => g.id === eqId && g.count > 0) : undefined;
        this.equippedGear[piece] = inst ? inst.tier : 'none';
      }
      this.reconcileCurrentInventoryGear();
      this.equippedSet = getDominantArmorTier(this.equippedGear);
      const hasAnyBodyArmor =
        this.equippedGear.helm !== 'none' ||
        this.equippedGear.armor !== 'none' ||
        this.equippedGear.arms !== 'none' ||
        this.equippedGear.boots !== 'none';
      this.character?.applyEquippedGear(this.equippedGear, hasAnyBodyArmor && this.character.armorEquipped);
      this.syncCharacterUpgradeVisuals();
      const maxHp = this.getPlayerStats().maxHp;
      if (this.playerHp > maxHp) {
        this.playerHp = maxHp;
      }

      this.activeTrade = null;
      if (!playSfx('pickup_item_equip')) {
        this.sound.playDivineImpact();
      }
      this.showSocialToast(true, `✅ เทรดไอเทมกับ ${msg.result.partnerName} สำเร็จ!`);
      this.pushSystemChatMessage(
        `🤝 เทรดไอเทมกับ ${msg.result.partnerName} เสร็จสมบูรณ์ (#${msg.result.tradeId})`,
      );
      this.sendImmediatePlayerState();
      this.emitHudSnapshot();
      this.onTradeCompleted?.(msg.result);
      return;
    }

    if (msg.type === 'trade_closed') {
      this.activeTrade = null;
      if (msg.message) {
        this.showSocialToast(false, msg.message);
      }
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return;
    }

    if (msg.type === 'combat:effect') {
      const isSelfCast =
        (this.selfNetId && msg.casterId === this.selfNetId) ||
        Boolean(this.activeUserId && (msg.casterUid === this.activeUserId || msg.casterId === this.activeUserId));
      if (!isSelfCast) {
        this.remotePlayers?.playCombatEffect(msg);
      }
      return;
    }

    if (msg.type === 'player_event') {
      this.remotePlayers?.playAction(msg);
      return;
    }

    if (msg.type === 'monster_respawn') {
      if (msg.mapId !== this.mapData.mapId) return;
      const mobId = msg.monster.mobId ?? msg.monster.id;
      this.netMonstersMap.set(mobId, msg.monster);
      const mob = this.monsterByNetId.get(mobId);
      if (mob) {
        mob.forceRespawn(msg.monster.x, msg.monster.z, msg.monster.y);
        if (mob.isBoss) {
          _scratchOrigin.set(mob.position.x, mob.position.y + 0.15, mob.position.z);
          this.world.spawnSlamShockwave(_scratchOrigin, 0xff4518);
          this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 40, 0xfbbf24);
          if (!playSfx('monster_skill_roar', { volume: 0.88 })) {
            this.sound.playBossSpawn();
          }
          playSfx('boss_slam_impact', { volume: 0.72 });
        }
      }
      return;
    }

    if (msg.type === 'monster_hit_ack') {
      if (msg.mapId !== this.mapData.mapId) return;
      const net = this.netMonstersMap.get(msg.monsterId);
      if (net) {
        net.hp = msg.hp;
        if (msg.killed) net.state = 'dead';
      }
      const mob = this.monsterByNetId.get(msg.monsterId);
      const isMine = msg.attackerId === this.selfNetId;
      if (mob) {
        mob.hp = msg.hp;
        _scratchOrigin.set(mob.position.x, mob.position.y + mob.stats.hpBarHeight * 0.5, mob.position.z);
        const isNearRemoteDmg =
          Math.hypot(mob.position.x - this.charPos.x, mob.position.z - this.charPos.z) <= 14 &&
          Math.abs(mob.position.y - this.charPos.y) <= 5.5;
        if (!isMine && isNearRemoteDmg) {
          this.pushDamagePopup(_scratchOrigin, msg.damage, msg.isCrit, false);
        }

        const hasAttackerPos = isMine
          ? (_scratchDir.copy(this.charPos), true)
          : Boolean(this.remotePlayers?.getPlayerPosition(msg.attackerId, _scratchDir));
        const dir = hasAttackerPos
          ? _scratchDir.subVectors(mob.position, _scratchDir).setY(0.25)
          : _scratchDir.set(0, 0.3, 1);
        if (dir.lengthSq() < 0.01) dir.set(0, 0.3, 1);
        else dir.normalize();

        this.world.spawnPunchSparks(
          _scratchOrigin,
          dir,
          msg.killed ? 34 : msg.isCrit ? 28 : 18,
          msg.isCrit ? 0xfef08a : 0x7dd3fc,
        );
        if (msg.killed) {
          mob.markDeadFromNetwork();
          mob.setLocked(false);
          if (this.lockedTarget === mob) {
            this.setLockedTarget(null);
          }
        }
      }

      if (isMine) {
        if (msg.damage > this.highestDamage) {
          this.highestDamage = msg.damage;
        }
          if (msg.killed) {
            this.monstersSlain++;
            if (mob?.isBoss) {
              this.bossesSlain++;
            }
            this.recordMonsterKillForQuests(mob?.level ?? 0, mob?.kind, Boolean(mob?.isBoss));
            this.playMonsterHitSfx(
              Boolean(mob?.isBoss),
              msg.isCrit,
              true,
              this.lastHitSourceKind,
              mob?.kind,
            );
            if (!msg.partyShared) {
              this.awardMonsterKillExp(
                mob?.name ?? 'มอนสเตอร์',
                mob?.level ?? 1,
                msg.xpReward ?? mob?.xpReward ?? 24,
                Boolean(mob?.isBoss),
              );
            }
            this.sendImmediatePlayerState();
            this.emitHudSnapshot();
          } else {
            this.playMonsterHitSfx(
              Boolean(mob?.isBoss),
              msg.isCrit,
              false,
              this.lastHitSourceKind,
              mob?.kind,
            );
            if (mob && mob.state !== 'dead' && (!this.lockedTarget || this.lockedTarget.state === 'dead')) {
              this.setLockedTarget(mob);
            }
          }
        }
        return;
      }

    if (msg.type === 'monster_attack') {
      if (msg.mapId !== this.mapData.mapId) return;
      const mob = this.monsterByNetId.get(msg.monsterId);
      const sparkHex = msg.vfxColorHex ?? mob?.stats.attackLightHex ?? 0xff7b47;
      if (msg.isBossSlam && !msg.isRanged) {
        _scratchOrigin.set(msg.x, msg.y + 0.12, msg.z);
        this.world.spawnSlamShockwave(_scratchOrigin, sparkHex);
        this.cameraShake = Math.max(this.cameraShake, 0.3);
        playSfx('boss_slam_impact');
        playSfx('monster_skill_roar', { volume: 0.82 });
      } else if (mob?.isBoss || msg.attackMult >= 1.15) {
        playSfx(mob?.isBoss ? 'monster_skill_roar' : 'monster_roar_deep', {
          volume: mob?.isBoss ? 0.76 : 0.5,
        });
      }

      if (msg.targetPlayerId !== this.selfNetId) {
        if (this.remotePlayers?.getPlayerPosition(msg.targetPlayerId, _scratchOrigin)) {
          _scratchOrigin.y += 1.25;
          if (msg.isRanged) {
            const muzzle = _scratchDir.set(msg.x, msg.y + (mob?.stats.targetHeight ?? 2.2) * 0.62, msg.z);
            if (mob) mob.getMuzzleWorldPos(muzzle);
            this.monsterProjectiles.spawn({
              origin: muzzle,
              targetPos: _scratchOrigin,
              speed: mob?.stats.projectileSpeed ?? 18,
              colorHex: sparkHex,
              isBoss: Boolean(mob?.isBoss),
              isSlam: msg.isBossSlam,
            });
          } else {
            _scratchDir.set(_scratchOrigin.x - msg.x, 0.2, _scratchOrigin.z - msg.z);
            if (_scratchDir.lengthSq() < 0.001) _scratchDir.set(0, 1, 0);
            else _scratchDir.normalize();
            this.world.spawnPunchSparks(_scratchOrigin, _scratchDir, 12, sparkHex);
          }
        }
        return;
      }

      if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
        return;
      }

      if (msg.isRanged) {
        const muzzle = _scratchOrigin.set(msg.x, msg.y + (mob?.stats.targetHeight ?? 2.2) * 0.62, msg.z);
        if (mob) mob.getMuzzleWorldPos(muzzle);
        const dest = _scratchDir.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z);
        this.monsterProjectiles.spawn({
          origin: muzzle,
          targetPos: dest,
          speed: mob?.stats.projectileSpeed ?? 18,
          colorHex: sparkHex,
          isBoss: Boolean(mob?.isBoss),
          isSlam: msg.isBossSlam,
          onImpact: (impactPos, travelDir) => {
            if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
              return;
            }
            this.applyMonsterHitToPlayer(
              msg.atk,
              msg.level,
              msg.attackMult,
              msg.isBossSlam,
              impactPos,
              travelDir,
              sparkHex,
              false,
              Boolean(mob?.isBoss || msg.isBossSlam),
            );
          },
        });
        return;
      }

      _scratchDir.set(this.charPos.x - msg.x, 0.2, this.charPos.z - msg.z).normalize();
      this.applyMonsterHitToPlayer(
        msg.atk,
        msg.level,
        msg.attackMult,
        msg.isBossSlam,
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z),
        _scratchDir,
        sparkHex,
        true,
        Boolean(mob?.isBoss || msg.isBossSlam),
      );
      return;
    }

    if (msg.type === 'drop_spawn') {
      if (msg.mapId && msg.mapId !== 'default' && msg.mapId !== this.mapData.mapId) return;
      this.worldDrops?.spawnOrUpdateDrop(msg.drop);
      return;
    }

    if (msg.type === 'drop_removed') {
      this.applyDropDespawnEvent(msg);
    }
  }

  /**
   * Unified realtime room sync handler for XVer VPS events:
   * room:snapshot, player:move, combat:cast, combat:hit,
   * loot:spawn, loot:pickup_result, loot:despawn.
   */
  private handleUnifiedRoomEvent(msg: ServerToClientMessage): boolean {
    switch (msg.type) {
      case 'room:snapshot': {
        if (msg.selfId) {
          this.selfNetId = msg.selfId;
        }
        if (Number.isFinite(msg.serverTime)) {
          this.updateServerTimeOffset(msg.serverTime);
        }
        if (msg.mapId && msg.mapId !== 'default' && msg.mapId !== this.mapData.mapId) {
          this.emitHudSnapshot();
          return true;
        }
        const rawOnline = Array.isArray(msg.onlinePlayers) ? msg.onlinePlayers : [];
        const seenOnline = new Set<string>();
        const nextOnlineList = rawOnline.filter((p) => {
          if (this.selfNetId && p.id === this.selfNetId) return false;
          if (this.activeUserId && (p.id === this.activeUserId || p.uid === this.activeUserId)) return false;
          const k = p.uid || p.id;
          if (!k || seenOnline.has(k)) return false;
          seenOnline.add(k);
          return true;
        });
        this.onlinePlayersList = nextOnlineList;
        this.onlineCount = Math.max(1, nextOnlineList.length + 1);
        if (Array.isArray(msg.monsters) && msg.monsters.length > 0) {
          this.reconcileNetworkMonsters(msg.monsters, true);
        }
        const visiblePlayers = (Array.isArray(msg.players) ? msg.players : []).filter(
          (p) =>
            (!p.mapId || p.mapId === 'default' || p.mapId === this.mapData.mapId) &&
            p.id !== this.selfNetId &&
            !(this.activeUserId && (p.id === this.activeUserId || p.accountUid === this.activeUserId)),
        );
        this.remotePlayers?.syncSnapshot(visiblePlayers, this.selfNetId, this.activeUserId);
        if (Array.isArray(msg.drops)) {
          this.worldDrops?.syncDrops(msg.drops);
        }
        this.emitHudSnapshot();
        return true;
      }

      case 'player:move': {
        if (msg.mapId && msg.mapId !== 'default' && msg.mapId !== this.mapData.mapId) return true;
        const incoming = msg.player;
        const isSelf =
          (this.selfNetId && incoming.id === this.selfNetId) ||
          Boolean(this.activeUserId && (incoming.id === this.activeUserId || incoming.accountUid === this.activeUserId));
        if (isSelf) return true;
        const roomPlayers = this.mpClient
          .getKnownPlayersForMap(this.mapData.mapId)
          .filter(
            (p) =>
              p.id !== this.selfNetId &&
              !(this.activeUserId && (p.id === this.activeUserId || p.accountUid === this.activeUserId)),
          );
        this.remotePlayers?.syncSnapshot(roomPlayers, this.selfNetId, this.activeUserId);
        return true;
      }

      case 'combat:cast': {
        const isSelfCast =
          (this.selfNetId && msg.casterId === this.selfNetId) ||
          Boolean(this.activeUserId && (msg.casterUid === this.activeUserId || msg.casterId === this.activeUserId));
        if (!isSelfCast) {
          this.remotePlayers?.playCombatEffect(msg);
        }
        return true;
      }

      case 'combat:hit': {
        if (msg.mapId && msg.mapId !== 'default' && msg.mapId !== this.mapData.mapId) return true;
        const isSelfTarget =
          msg.targetKind === 'player' &&
          ((this.selfNetId && msg.targetId === this.selfNetId) ||
            Boolean(this.activeUserId && msg.targetId === this.activeUserId));
        const isMine =
          (this.selfNetId && msg.attackerId === this.selfNetId) ||
          Boolean(this.activeUserId && (msg.attackerUid === this.activeUserId || msg.attackerId === this.activeUserId));
        if (isSelfTarget) {
          // Wait for authoritative server hp before permanently deducting player HP
          if (typeof msg.hp === 'number' && Number.isFinite(msg.hp)) {
            const maxHp = Math.max(1, msg.maxHp ?? this.getPlayerStats().maxHp);
            this.playerHp = Math.max(0, Math.min(maxHp, Math.round(msg.hp)));
            if (this.playerHp <= 0 && !this.isPlayerDead) {
              this.triggerPlayerDeath(false);
            }
            this.hudThrottle = 1;
          }
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.35, this.charPos.z);
          this.pushDamagePopup(_scratchOrigin, msg.damage, msg.isCrit, true);
          this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, msg.isCrit ? 20 : 12, msg.isCrit ? 0xfef08a : 0xfb7185);
          return true;
        }
        if (msg.targetKind === 'player') {
          if (this.remotePlayers?.getPlayerPosition(msg.targetId, _scratchOrigin)) {
            _scratchOrigin.y += 1.35;
            if (!isMine) {
              this.pushDamagePopup(_scratchOrigin, msg.damage, msg.isCrit, true);
            }
            this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, msg.isCrit ? 20 : 12, msg.isCrit ? 0xfef08a : 0xfb7185);
          }
          return true;
        }
        const net = this.netMonstersMap.get(msg.targetId);
        if (net) {
          if (typeof msg.hp === 'number') net.hp = msg.hp;
          if (msg.killed) net.state = 'dead';
        }
        const mob = this.monsterByNetId.get(msg.targetId);
        const hasAuthoritativeHp = typeof msg.hp === 'number' && Number.isFinite(msg.hp);
        let becameKilled = Boolean(msg.killed);
        if (mob) {
          if (hasAuthoritativeHp) {
            mob.hp = msg.hp as number;
          } else if (!isMine && msg.damage > 0 && mob.state !== 'dead') {
            mob.hp = Math.max(0, mob.hp - msg.damage);
            if (net) net.hp = mob.hp;
            if (mob.hp <= 0) {
              becameKilled = true;
              if (net) net.state = 'dead';
            }
          }
          _scratchOrigin.set(mob.position.x, mob.position.y + mob.stats.hpBarHeight * 0.5, mob.position.z);
          const isNearRemoteDmg =
            Math.hypot(mob.position.x - this.charPos.x, mob.position.z - this.charPos.z) <= 14 &&
            Math.abs(mob.position.y - this.charPos.y) <= 5.5;
          if (!isMine && isNearRemoteDmg) {
            this.pushDamagePopup(_scratchOrigin, msg.damage, msg.isCrit, false);
          }
          const hasAttackerPos = isMine
            ? (_scratchDir.copy(this.charPos), true)
            : Boolean(this.remotePlayers?.getPlayerPosition(msg.attackerId, _scratchDir));
          const dir = hasAttackerPos
            ? _scratchDir.subVectors(mob.position, _scratchDir).setY(0.25)
            : _scratchDir.set(0, 0.3, 1);
          if (dir.lengthSq() < 0.01) dir.set(0, 0.3, 1);
          else dir.normalize();
          this.world.spawnPunchSparks(
            _scratchOrigin,
            dir,
            becameKilled ? 34 : msg.isCrit ? 28 : 18,
            msg.isCrit ? 0xfef08a : 0x7dd3fc,
          );
          if (becameKilled && mob.state !== 'dead') {
            mob.markDeadFromNetwork();
            mob.setLocked(false);
            if (this.lockedTarget === mob) {
              this.setLockedTarget(null);
            }
          }
        }
        if (isMine) {
          if (msg.damage > this.highestDamage) {
            this.highestDamage = msg.damage;
          }
          if (becameKilled && hasAuthoritativeHp) {
            this.monstersSlain++;
            if (mob?.isBoss) this.bossesSlain++;
            this.recordMonsterKillForQuests(mob?.level ?? 0, mob?.kind, Boolean(mob?.isBoss));
            this.playMonsterHitSfx(
              Boolean(mob?.isBoss),
              msg.isCrit,
              true,
              this.lastHitSourceKind,
              mob?.kind,
            );
            if (!msg.partyShared) {
              this.awardMonsterKillExp(
                mob?.name ?? 'มอนสเตอร์',
                mob?.level ?? 1,
                msg.xpReward ?? mob?.xpReward ?? 24,
                Boolean(mob?.isBoss),
              );
            }
            this.sendImmediatePlayerState();
            this.emitHudSnapshot();
          } else {
            this.playMonsterHitSfx(
              Boolean(mob?.isBoss),
              msg.isCrit,
              false,
              this.lastHitSourceKind,
              mob?.kind,
            );
            if (mob && mob.state !== 'dead' && (!this.lockedTarget || this.lockedTarget.state === 'dead')) {
              this.setLockedTarget(mob);
            }
          }
        }
        return true;
      }

      case 'loot:spawn': {
        if (msg.mapId && msg.mapId !== 'default' && msg.mapId !== this.mapData.mapId) return true;
        this.worldDrops?.spawnOrUpdateDrop(msg.drop);
        return true;
      }

      case 'loot:pickup_result': {
        if (msg.mapId && msg.mapId !== 'default' && msg.mapId !== this.mapData.mapId) return true;
        if (!msg.ok) {
          if (msg.reason) {
            this.showSocialToast(false, msg.reason);
          }
          return true;
        }
        // Server confirmed pickup — now safely remove drop and grant item/feedback
        this.applyDropDespawnEvent({
          type: 'loot:despawn',
          mapId: msg.mapId,
          dropId: msg.dropId,
          claimedById: msg.claimedById,
          claimedByUid: msg.claimedByUid,
        });
        return true;
      }

      case 'loot:despawn': {
        this.applyDropDespawnEvent(msg);
        return true;
      }

      default:
        return false;
    }
  }

  private applyDropDespawnEvent(
    msg: Extract<ServerToClientMessage, { type: 'drop_removed' | 'loot:despawn' }>,
  ): void {
    if (msg.mapId && msg.mapId !== 'default' && msg.mapId !== this.mapData.mapId) return;
    const removed = this.worldDrops?.removeDrop(msg.dropId);
    const claimedByUid = msg.type === 'loot:despawn' ? msg.claimedByUid : undefined;
    const isClaimedBySelf =
      (Boolean(msg.claimedById) && msg.claimedById === this.selfNetId) ||
      Boolean(claimedByUid && this.activeUserId && claimedByUid === this.activeUserId);
    if (removed && isClaimedBySelf) {
      if (removed.ownerHintId) {
        // Visual sync drop already granted to killer on monster defeat; play pickup feedback only (no dupe)
        _scratchOrigin.set(removed.x, removed.y + 0.5, removed.z);
        this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 14, 0xfacc15);
        if (!playSfx(removed.kind === 'gear_piece' ? 'pickup_item_equip' : 'pickup_item_general')) {
          this.sound.playCrystalHit();
        }
        return;
      }
      if (removed.kind === 'gold') {
        this.inventory.gold = Math.min(MAX_GOLD, this.inventory.gold + removed.amount);
        if (!playSfx('pickup_item_general')) this.sound.playCrystalHit();
      } else if (removed.kind === 'hp_potion') {
        this.inventory.hpPotions = Math.min(999, this.inventory.hpPotions + removed.amount);
        if (!playSfx('pickup_item_general')) this.sound.playCrystalHit();
      } else if (removed.kind === 'exp_potion') {
        this.inventory.expPotions = Math.min(999, this.inventory.expPotions + removed.amount);
        if (!playSfx('pickup_item_general')) this.sound.playCrystalHit();
      } else if (removed.kind === 'ancient_key') {
        this.inventory.ancientKeys = Math.min(9999, this.inventory.ancientKeys + removed.amount);
        if (!playSfx('pickup_item_general')) this.sound.playCrystalHit();
      } else if (removed.kind === 'mana_shard') {
        this.inventory.manaShards = Math.min(9999, this.inventory.manaShards + removed.amount);
        if (!playSfx('pickup_item_general')) this.sound.playCrystalHit();
      } else if (removed.kind === 'magic_scroll') {
        this.inventory.magicScrolls = Math.min(9999, this.inventory.magicScrolls + removed.amount);
        if (!playSfx('pickup_item_general')) this.sound.playCrystalHit();
      } else if (removed.kind === 'beast_trophy') {
        this.inventory.beastTrophies = Math.min(9999, this.inventory.beastTrophies + removed.amount);
        if (!playSfx('pickup_item_general')) this.sound.playCrystalHit();
      } else if (removed.kind === 'boss_core') {
        this.inventory.bossCores = Math.min(999, this.inventory.bossCores + removed.amount);
        this.inventory.divineElixirs = Math.min(999, this.inventory.divineElixirs + 1);
        if (!playSfx('pickup_item_general', { volume: 0.85 })) this.sound.playDivineImpact();
      } else if (removed.kind === 'upgrade_stone_normal') {
        this.inventory.upgradeStonesNormal = Math.min(99999, this.inventory.upgradeStonesNormal + removed.amount);
        if (!playSfx('pickup_item_general')) this.sound.playCrystalHit();
      } else if (removed.kind === 'upgrade_stone_high') {
        this.inventory.upgradeStonesHigh = Math.min(99999, this.inventory.upgradeStonesHigh + removed.amount);
        if (!playSfx('pickup_item_general', { volume: 0.82 })) this.sound.playDivineImpact();
      } else if (removed.kind === 'upgrade_stone_super') {
        this.inventory.upgradeStonesSuper = Math.min(99999, this.inventory.upgradeStonesSuper + removed.amount);
        if (!playSfx('pickup_item_general', { volume: 0.85 })) this.sound.playDivineImpact();
      } else if (removed.kind === 'gear_piece' && removed.gearTier && removed.gearPiece) {
        this.grantGearPieceDrop(
          removed.gearTier,
          removed.gearPiece,
          removed.x,
          removed.z,
          removed.y,
          removed.upgradePlus ?? 0,
        );
      }
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
    }
    if (removed && msg.partyShared && !msg.goldSplit) {
      const DROP_LABEL_TH: Record<string, string> = {
        gold: 'ทอง',
        hp_potion: 'ยาฟื้น HP',
        exp_potion: 'ยาคูณ EXP',
        mana_shard: 'ผลึกเวทมนตร์',
        ancient_key: 'กุญแจไขพลัง',
        magic_scroll: 'คำภีวาป',
        beast_trophy: 'ตราอสูร',
        boss_core: 'แกนบอส',
        upgrade_stone_normal: 'หินตีบวกธรรมดา',
        upgrade_stone_high: 'หินสกัดระดับสูง',
        upgrade_stone_super: 'หินซุปเปอร์',
      };
      const itemLabel =
        removed.kind === 'gear_piece' && removed.gearTier
          ? `${ARMOR_SET_DEFS[removed.gearTier].shortName}${removed.upgradePlus ? ` +${removed.upgradePlus}` : ''}`
          : DROP_LABEL_TH[removed.kind] ?? removed.kind;
      const winnerText = msg.claimedById === this.selfNetId ? 'คุณ' : msg.winnerName ?? 'สมาชิกปาร์ตี้';
      this.pushSystemChatMessage(
        `🎁 [ปาร์ตี้-สุ่มไอเทม] ${winnerText} ได้รับ ${itemLabel} x${removed.amount} (เก็บโดย ${msg.pickerName ?? 'สมาชิก'})`,
      );
      if (msg.claimedById === this.selfNetId) {
        this.showSocialToast(true, `สุ่มปาร์ตี้ได้ไอเทม: ${itemLabel} x${removed.amount}`);
      }
    }
  }

  private triggerPlayerDeath(syncNet = true): void {
    this.cancelShadowBlink(true);
    this.cancelAssassinHighSkills(false);
    this.isPlayerDead = true;
    this.playerDeathTimer = 0;
    this.currentSpeed = 0;
    this.jumpCrouchTimer = 0;
    this.autoAttackActive = false;
    this.keys.clear();
    this.joystickVec.x = 0;
    this.joystickVec.y = 0;
    this.cancelScheduledCombatAudio();
    this.character.triggerDeath();
    this.sound.playPlayerDeath();
    if (syncNet || this.wsConnected) {
      this.sendImmediatePlayerState();
    }
  }

  private applyMonsterHitToPlayer(
    atk: number,
    level: number,
    attackMult: number,
    isBossSlam: boolean,
    hitPos: THREE.Vector3,
    hitDir: THREE.Vector3,
    sparkHex: number,
    syncNetOnDeath: boolean,
    isBoss = false,
  ): void {
    if (
      this.dungeonReviveImmunityTimer > 0 ||
      this.stormPhoenixIFrameTimer > 0 ||
      this.elfLv40IFrameTimer > 0 ||
      this.elfLv35IFrameTimer > 0 ||
      this.mageLv35IFrameTimer > 0 ||
      this.mageLv40IFrameTimer > 0 ||
      this.mageLv50IFrameTimer > 0 ||
      this.knightLv35IFrameTimer > 0 ||
      this.knightLv40IFrameTimer > 0 ||
      this.knightLv50IFrameTimer > 0 ||
      this.assassinLv35IFrameTimer > 0 ||
      this.assassinLv40IFrameTimer > 0 ||
      this.assassinLv50IFrameTimer > 0
    ) return;
    const hit = rollMonsterHit(atk, level, attackMult, this.getPlayerStats(), isBoss || isBossSlam);
    if (hit.isMiss) {
      this.pushDamagePopup(hitPos, 0, false, true, true);
      return;
    }
    const dmg = hit.damage;
    this.playerHp = Math.max(0, this.playerHp - dmg);
    this.syncSoundHpRatio();
    this.timeSinceLastHurt = 0;
    this.hurtFlash = 1.0;

    this.pushDamagePopup(hitPos, dmg, isBossSlam, true, false);
    this.world.spawnPunchSparks(hitPos, hitDir, 14, sparkHex);

    if (this.playerHp <= 0) {
      this.triggerPlayerDeath(syncNetOnDeath);
    } else {
      this.sound.playPlayerHurt();
      if (this.wsConnected) {
        this.sendImmediatePlayerState();
      }
      this.hudThrottle = 1;
    }
  }

  private pushDamagePopup(
    worldPos: THREE.Vector3,
    amount: number,
    isCrit: boolean,
    isPlayerHurt = false,
    isMiss = false,
  ): void {
    this.damageNumbers3d?.spawn({
      worldPos,
      amount,
      isCrit,
      isPlayerHurt,
      isMiss,
    });
  }

  private pushSystemChatMessage(text: string): void {
    const msg: ChatMessage = {
      id: `sys_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      channel: 'system',
      senderId: 'system',
      senderName: 'ระบบ',
      senderLevel: this.playerLevel,
      mapId: this.mapData.mapId,
      text,
      createdAt: Date.now(),
    };
    this.chatMessages = [...this.chatMessages.slice(-99), msg];
    this.onChatUpdate?.([...this.chatMessages]);
  }

  private awardMonsterKillExp(
    monsterName: string,
    monsterLevel: number,
    baseXp: number,
    isBoss: boolean,
  ): void {
    const levelGap = this.playerLevel - monsterLevel;
    const isLevelGapPenalty = levelGap > 10;
    const expMult = this.getActiveBuffModifiers().expMult;
    const gained = isLevelGapPenalty ? 1 : Math.max(1, Math.round(baseXp * expMult));
    const tag = isBoss ? ' (บอส)' : '';
    if (this.playerLevel >= MAX_PLAYER_LEVEL) {
      this.playerExp = 0;
      this.pushSystemChatMessage(
        `กำจัด ${monsterName} Lv.${monsterLevel}${tag} (เลเวลเต็ม Lv.${MAX_PLAYER_LEVEL})`,
      );
      return;
    }
    this.awardExp(gained);
    const multLabel = !isLevelGapPenalty && expMult > 1 ? ` (×${expMult})` : '';
    this.pushSystemChatMessage(
      `กำจัด ${monsterName} Lv.${monsterLevel}${tag} ได้รับ +${gained.toLocaleString()} EXP${multLabel}${
        isLevelGapPenalty ? ' (เลเวลสูงเกินมอนสเตอร์มากกว่า 10)' : ''
      }`,
    );
  }

  private awardExp(xp: number): void {
    if (xp <= 0 || this.playerLevel >= MAX_PLAYER_LEVEL) {
      if (this.playerLevel >= MAX_PLAYER_LEVEL) {
        this.playerExp = 0;
      }
      return;
    }
    // Clamp total EXP ceiling at Lv.100 (211,932,112 EXP)
    this.playerExp = Math.min(MAX_TOTAL_EXP_LV100, this.playerExp + xp);
    let leveledUp = false;
    let needed = getXpRequiredForLevel(this.playerLevel);
    while (this.playerExp >= needed && this.playerLevel < MAX_PLAYER_LEVEL) {
      this.playerExp -= needed;
      this.playerLevel++;
      leveledUp = true;
      needed = getXpRequiredForLevel(this.playerLevel);
    }
    if (this.playerLevel >= MAX_PLAYER_LEVEL) {
      this.playerExp = Math.min(0, MAX_TOTAL_EXP_LV100);
    }
    if (leveledUp) {
      this.syncStoryNpcBadges();
      this.levelUpBannerTimer = 2.6;
      const stats = this.getPlayerStats();
      this.playerHp = stats.maxHp;
      this.character.setSelfIdentity(
        this.playerDisplayName,
        this.playerLevel,
        this.isGmAccount,
        this.guildState?.name ?? '',
      );
      this.refreshAllMonsterNameplateColors();
      this.pushSystemChatMessage('เลเวลของคุณอัพแล้ว');
      for (const milestone of LEVEL_MILESTONE_REWARDS) {
        if (this.playerLevel >= milestone.level && !this.claimedLevelRewards.includes(milestone.level)) {
          this.claimedLevelRewards.push(milestone.level);
          this.inventory.upgradeStonesNormal = Math.min(
            99999,
            this.inventory.upgradeStonesNormal + (milestone.upgradeStonesNormal ?? 0),
          );
          this.inventory.upgradeStonesHigh = Math.min(
            99999,
            this.inventory.upgradeStonesHigh + (milestone.upgradeStonesHigh ?? 0),
          );
          this.inventory.upgradeStonesSuper = Math.min(
            99999,
            this.inventory.upgradeStonesSuper + (milestone.upgradeStonesSuper ?? 0),
          );
          this.inventory.transformScrolls = Math.min(
            9999,
            this.inventory.transformScrolls + (milestone.transformScrolls ?? 0),
          );
          this.pushSystemChatMessage(`🎉 ยินดีด้วย! บรรลุ Lv.${milestone.level} ได้รับรางวัลพิเศษ: ${milestone.summaryTh}`);
        }
      }
      this.claimedLevelRewards.sort((a, b) => a - b);
      if (this.playerLevel >= 30 && !this.transformUnlocked && this.transformQuestStatus === 'not_started') {
        this.pushSystemChatMessage(
          '🌟 เลเวลครบ 30 แล้ว! ไปคุยกับ "หัวหน้าหมู่บ้าน" ในหมู่บ้านเพื่อรับเควสปลดล็อคโหมดแปลงร่างและรับชุด Lv.30 +8!',
        );
      }
      if (!playSfx('level_up_fanfare')) {
        this.sound.playLevelUp();
      }
      this.spawnLevelUpLightAura();
      this.sendImmediatePlayerState();
    }
    this.emitHudSnapshot();
  }

  private spawnLevelUpLightAura(): void {
    const group = new THREE.Group();
    group.name = 'LevelUpLightAura';
    group.position.set(this.charPos.x, this.charPos.y, this.charPos.z);

    // Soft pale-yellow glowing translucent rising cylinder pillar
    const pillarGeo = new THREE.CylinderGeometry(1.15, 0.92, 3.2, 24, 1, true);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xfef9c3,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
    pillarMesh.position.y = 1.6;
    group.add(pillarMesh);

    // 3 soft pale-yellow concentric rings that gently ascend around the character
    const rings: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      delay: number;
      startScale: number;
      maxHeight: number;
    }> = [];
    for (let i = 0; i < 3; i++) {
      const rGeo = new THREE.TorusGeometry(0.95 + i * 0.14, 0.048, 8, 36);
      rGeo.rotateX(Math.PI / 2);
      const rMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xfef9c3 : 0xfef08a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.position.y = 0.08;
      group.add(rMesh);
      rings.push({
        mesh: rMesh,
        mat: rMat,
        delay: i * 0.34,
        startScale: 0.78 + i * 0.1,
        maxHeight: 2.75 + i * 0.25,
      });
    }

    // Gentle rising pale-yellow light motes spiraling up around the character
    const moteGeo = new THREE.SphereGeometry(0.065, 6, 6);
    const motes: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      angle: number;
      radius: number;
      speed: number;
      delay: number;
    }> = [];
    for (let i = 0; i < 16; i++) {
      const mMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfffbeb : 0xfef08a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mMesh = new THREE.Mesh(moteGeo, mMat);
      const angle = (i / 16) * Math.PI * 2;
      const radius = 0.72 + (i % 3) * 0.26;
      mMesh.position.set(Math.cos(angle) * radius, 0.1, Math.sin(angle) * radius);
      group.add(mMesh);
      motes.push({
        mesh: mMesh,
        mat: mMat,
        angle,
        radius,
        speed: 0.9 + (i % 4) * 0.22,
        delay: (i % 8) * 0.16,
      });
    }

    this.scene.add(group);
    this.levelUpAuraEffects.push({
      group,
      rings,
      pillar: { mesh: pillarMesh, mat: pillarMat },
      motes,
      age: 0,
      duration: 2.6,
    });
  }

  private updateLevelUpLightAuras(dt: number): void {
    for (let i = this.levelUpAuraEffects.length - 1; i >= 0; i--) {
      const fx = this.levelUpAuraEffects[i];
      fx.age += dt;
      fx.group.position.set(this.charPos.x, this.charPos.y, this.charPos.z);

      const overallT = Math.min(1, fx.age / fx.duration);
      // Soft cylinder pillar fades in gently, rises slightly, then softly dissolves
      const pillarEnv =
        overallT < 0.2
          ? overallT / 0.2
          : overallT > 0.65
            ? Math.max(0, 1 - (overallT - 0.65) / 0.35)
            : 1;
      fx.pillar.mat.opacity = 0.2 * pillarEnv;
      fx.pillar.mesh.position.y = 1.2 + overallT * 0.85;
      fx.pillar.mesh.scale.set(0.92 + overallT * 0.28, 0.75 + overallT * 0.45, 0.92 + overallT * 0.28);

      // Concentric pale-yellow rings smoothly ascend from ground to above head
      for (const r of fx.rings) {
        const localAge = fx.age - r.delay;
        if (localAge <= 0) {
          r.mat.opacity = 0;
          continue;
        }
        const rt = Math.min(1, localAge / 1.75);
        const easeOut = 1 - Math.pow(1 - rt, 2);
        const ringFade = rt < 0.18 ? rt / 0.18 : Math.max(0, 1 - (rt - 0.18) / 0.82);
        r.mesh.position.y = 0.1 + easeOut * r.maxHeight;
        const sc = r.startScale + rt * 0.48;
        r.mesh.scale.set(sc, sc, sc);
        r.mat.opacity = 0.7 * ringFade;
      }

      // Soft glowing motes float gently upward around the player
      for (const m of fx.motes) {
        const localAge = fx.age - m.delay;
        if (localAge <= 0) {
          m.mat.opacity = 0;
          continue;
        }
        const mt = Math.min(1, localAge / 1.9);
        const mFade = mt < 0.2 ? mt / 0.2 : Math.max(0, 1 - (mt - 0.2) / 0.8);
        const curAngle = m.angle + localAge * m.speed;
        const curRadius = m.radius * (0.95 + mt * 0.35);
        m.mesh.position.set(
          Math.cos(curAngle) * curRadius,
          0.12 + mt * 3.1,
          Math.sin(curAngle) * curRadius,
        );
        const ms = 0.7 + Math.sin(mt * Math.PI) * 0.65;
        m.mesh.scale.setScalar(ms);
        m.mat.opacity = 0.82 * mFade;
      }

      if (fx.age >= fx.duration) {
        this.scene.remove(fx.group);
        fx.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((mm) => mm.dispose());
            } else {
              obj.material?.dispose();
            }
          }
        });
        this.levelUpAuraEffects.splice(i, 1);
      }
    }
  }

  private computeStereoPan(worldX: number, worldZ: number): number {
    const dx = worldX - this.charPos.x;
    const dz = worldZ - this.charPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.35) return 0;
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);
    return Math.max(-0.85, Math.min(0.85, (dx * rightX + dz * rightZ) / Math.max(4, dist)));
  }

  private playMonsterHitSfx(
    isBoss: boolean,
    isCrit: boolean,
    killed: boolean,
    sourceKind: 'bow' | 'melee' | 'skill',
    kind?: MonsterKind,
    pan = 0,
  ): void {
    if (killed) {
      const deathKey = getMonsterDeathSfxKey(kind, isBoss);
      if (!playSfx(deathKey, { pan })) {
        this.sound.playMonsterSlain(pan, 1, kind, isBoss);
      }
      return;
    }
    if (this.characterClass === 'mage' && (sourceKind === 'skill' || sourceKind === 'bow')) {
      playMageHitImpactSound(isCrit, isBoss || sourceKind === 'skill', pan);
      return;
    }
    if (isBoss && (isCrit || sourceKind === 'skill')) {
      if (!playSfx('boss_hit_heavy', { pan })) {
        this.sound.playMonsterHit(pan, 1, true);
      }
      return;
    }
    if (sourceKind === 'bow') {
      if (!playSfx(isCrit ? 'bow_crit_hit' : 'bow_normal_hit', { pan })) {
        this.sound.playMonsterHit(pan, 1, isCrit);
      }
      return;
    }
    if (isCrit) {
      if (!playSfx('dual_sword_crit_strike', { pan })) {
        this.sound.playMonsterHit(pan, 1, true);
      }
      return;
    }
    const impactKey = sourceKind === 'skill' ? 'impact_snap_hit' : 'slash_thud_short_1';
    if (!playSfx(impactKey, { pan })) {
      this.sound.playMonsterHit(pan, 1, sourceKind === 'skill');
    }
  }

  private reconcileNetworkMonsters(monsters: NetworkMonsterState[], replaceAll: boolean): void {
    if (replaceAll) {
      this.netMonstersMap.clear();
    }
    if (this.mapData.biome === 'demon_dungeon') return;

    const serverIds = new Set<string>();
    for (let i = 0; i < monsters.length; i++) {
      const raw = monsters[i];
      if (!raw) continue;
      const mobId = raw.mobId ?? raw.id;
      const tplKind = raw.templateId ?? raw.kind;
      const normalized: NetworkMonsterState = {
        ...raw,
        id: mobId,
        mobId,
        templateId: tplKind,
        kind: tplKind,
        targetUid: raw.targetUid ?? null,
      };
      serverIds.add(mobId);
      this.netMonstersMap.set(mobId, normalized);

      let mob = this.monsterByNetId.get(mobId);
      if (!mob || mob.kind !== tplKind) {
        if (mob) {
          this.scene.remove(mob.group);
          mob.dispose();
          this.monsters = this.monsters.filter((m) => m !== mob);
          this.monsterByNetId.delete(mobId);
        }
        mob = new DemonMonster(normalized.x, normalized.z, this.textures, tplKind, normalized.y);
        mob.networkId = mobId;
        mob.hp = Math.max(0, Math.min(mob.maxHp, normalized.hp));
        mob.yaw = normalized.yaw;
        mob.group.rotation.y = normalized.yaw;
        mob.setPlayerLevelForNameplate(this.playerLevel);
        mob.setQuestIconVisible(this.isMonsterTargetedByAnyQuest(mob));
        if (normalized.state === 'dead') {
          mob.markDeadFromNetwork();
        }
        this.monsters.push(mob);
        this.monsterByNetId.set(mobId, mob);
        this.scene.add(mob.group);
      }
      if (normalized.isBoss || mobId === 'boss_main') {
        this.bossMonster = mob;
      }
    }

    if (replaceAll && serverIds.size > 0) {
      let removedAny = false;
      for (const mob of [...this.monsters]) {
        if (!mob.networkId || !serverIds.has(mob.networkId)) {
          if (this.lockedTarget === mob) this.setLockedTarget(null);
          if (this.bowLockedTarget === mob) this.bowLockedTarget = null;
          if (this.bossMonster === mob) this.bossMonster = null;
          if (mob.networkId) this.monsterByNetId.delete(mob.networkId);
          this.scene.remove(mob.group);
          mob.dispose();
          removedAny = true;
        }
      }
      if (removedAny) {
        this.monsters = this.monsters.filter((m) => Boolean(m.networkId && serverIds.has(m.networkId)));
      }
    }
  }

  private damageMonster(
    m: DemonMonster,
    rawSkillDamage: number,
    hitDir: THREE.Vector3,
    sparkTint = 0x7dd3fc,
    sparkCount = 24,
    sourceKind: 'bow' | 'melee' | 'skill' = 'melee',
  ): void {
    if (m.state === 'dead') return;
    const stats = this.getPlayerStats();
    const skillRatio = Math.max(0.35, rawSkillDamage / 36);
    const comboMods = this.getActiveComboDamageModifiers();
    const { damage, isCrit, isMiss } = calculatePlayerDamage(
      stats,
      skillRatio,
      m.level,
      m.def,
      sourceKind === 'skill',
      {
        isBoss: m.isBoss,
        accuracyBonusPct: comboMods.accuracyBonusPct,
        damageBonusPct: comboMods.damageBonusPct,
      },
    );
    this.lastHitSourceKind = sourceKind;
    if (isMiss) {
      _scratchOrigin.set(m.position.x, m.position.y + m.stats.hpBarHeight * 0.55, m.position.z);
      this.pushDamagePopup(_scratchOrigin, 0, false, false, true);
      return;
    }
    if (damage > 0 && stats.lifestealPct > 0 && !this.isPlayerDead && !this.pvpState.active) {
      const leechHp = Math.max(1, Math.round(damage * stats.lifestealPct));
      this.playerHp = Math.min(stats.maxHp, this.playerHp + leechHp);
    }

    if (this.mapData.biome !== 'demon_dungeon' && this.wsConnected && this.netMonstersMap.size > 0 && m.networkId) {
      const clampedDmg = Math.max(1, Math.min(250000, Math.round(damage)));
      _scratchDir.copy(hitDir);
      _scratchDir.y = 0;
      if (_scratchDir.lengthSq() < 0.001) {
        _scratchDir.copy(m.position).sub(this.charPos);
        _scratchDir.y = 0;
      }
      if (_scratchDir.lengthSq() > 0.001) _scratchDir.normalize();
      this.mpClient.send({
        type: 'combat:hit',
        mapId: this.mapData.mapId,
        targetId: m.networkId,
        targetKind: 'monster',
        attackerUid: this.activeUserId || this.selfNetId || 'local',
        damage: clampedDmg,
        isCrit,
        knockX: 0,
        knockZ: 0,
      });
      // Continue below to apply immediate local HP reduction & kill/loot/XP fallback
      // because the live XVer VPS combat:hit echo relays damage without authoritative hp/killed.
    }

    if (damage > this.highestDamage) {
      this.highestDamage = damage;
    }
    const killed = m.takeDamage(damage, this.charPos, sourceKind !== 'skill');
    _scratchOrigin.set(m.position.x, m.position.y + m.stats.hpBarHeight * 0.5, m.position.z);
    this.pushDamagePopup(_scratchOrigin, damage, isCrit, false);
    this.world.spawnPunchSparks(
      _scratchOrigin,
      hitDir,
      killed ? 38 : isCrit ? sparkCount + 10 : sparkCount,
      isCrit ? 0xfef08a : sparkTint,
    );

    if (killed) {
      this.monstersSlain++;
      this.recordMonsterKillForQuests(m.level, m.kind, m.isBoss);
      if (this.guildState) {
        const curPts = Math.max(0, Math.floor(this.guildState.points ?? 0));
        const curTotal = Math.max(curPts, Math.floor(this.guildState.totalPoints ?? curPts));
        const guildPtGain = Math.max(1, Math.round(1 * this.getActiveBuffModifiers().guildExpMult));
        const selfId = this.selfNetId ?? 'local';
        this.guildState = {
          ...this.guildState,
          level: clampGuildLevel(this.guildState.level),
          points: curPts + guildPtGain,
          totalPoints: curTotal + guildPtGain,
          members: this.guildState.members.map((gm) =>
            gm.id === selfId || gm.name === this.playerDisplayName
              ? { ...gm, contributedPoints: (gm.contributedPoints ?? 0) + guildPtGain }
              : gm,
          ),
        };
        this.saveLocalSocialKey('guild', this.guildState);
        this.onGuildStateChanged?.(this.guildState, 'points');
      }
      const goldGain = m.isBoss ? 110 + m.level * 5 : 14 + m.level * 2;
      this.inventory.gold = Math.min(MAX_GOLD, this.inventory.gold + goldGain);
      if (m.isBoss) {
        this.bossesSlain++;
      }

      const stoneDrops = rollUpgradeStoneDrops(m.isBoss, m.kind);
      for (const stoneKind of stoneDrops) {
        if (stoneKind === 'upgrade_stone_normal') {
          this.inventory.upgradeStonesNormal = Math.min(99999, this.inventory.upgradeStonesNormal + 1);
        } else if (stoneKind === 'upgrade_stone_high') {
          this.inventory.upgradeStonesHigh = Math.min(99999, this.inventory.upgradeStonesHigh + 1);
        } else if (stoneKind === 'upgrade_stone_super') {
          this.inventory.upgradeStonesSuper = Math.min(99999, this.inventory.upgradeStonesSuper + 1);
          this.pushSystemChatMessage(
            `[ประกาศดรอปแรร์!] ${this.playerDisplayName} พิชิต ${m.name} Lv.${m.level} ได้รับ หินซุปเปอร์ (0.01%)!`,
          );
        }
      }

      const pieceDrop = rollGearPieceDropForMonsterLevel(m.level, m.isBoss, m.kind, this.mapData.mapId);
      if (pieceDrop) {
        this.grantGearPieceDrop(
          pieceDrop.tier,
          pieceDrop.piece,
          m.position.x,
          m.position.z,
          m.position.y,
          pieceDrop.upgradePlus,
          pieceDrop.specialOptions,
        );
      }

      if (this.wsConnected) {
        this.broadcastMonsterDrops(m, goldGain, pieceDrop, stoneDrops);
        this.sendInventorySyncToServer();
      } else {
        this.spawnLocalVisualDrops(m, goldGain, pieceDrop, stoneDrops);
      }

      const hitPan = this.computeStereoPan(m.position.x, m.position.z);
      this.playMonsterHitSfx(m.isBoss, isCrit, true, sourceKind, m.kind, hitPan);
      this.awardMonsterKillExp(m.name, m.level, m.xpReward, m.isBoss);
      if (this.mapData.biome === 'demon_dungeon') {
        if (m.dungeonGateIdx !== null && m.dungeonGateIdx >= 0) {
          const gateIdx = m.dungeonGateIdx;
          const def = DEMON_DUNGEON_ROOM_WAVES[gateIdx];
          const wState = this.dungeonRoomWaves[gateIdx];
          if (def && wState && !wState.cleared) {
            if (m.isMiniBoss || m === this.dungeonMiniBoss) {
              wState.miniBossDead = true;
              this.dungeonMiniBoss = null;
              this.showDungeonWaveBanner(
                'ปราบมินิบอสสำเร็จ!',
                `กำจัดผู้คุมทรมาน Lv.${m.level} แล้ว`,
                'phase',
                2.2,
              );
              this.checkAndUnlockDungeonGate(gateIdx);
            } else {
              wState.aliveInWave = Math.max(0, wState.aliveInWave - 1);
              if (wState.aliveInWave === 0) {
                if (wState.wave < def.waves.length) {
                  this.spawnDungeonRoomWave(gateIdx, wState.wave + 1);
                } else {
                  this.checkAndUnlockDungeonGate(gateIdx);
                }
              }
            }
          }
        }
        if (m === this.bossMonster && this.dungeonStatus === 'running') {
          this.syncDungeonRemainingFromWallClock();
          this.dungeonStatus = 'chest';
          this.dungeonClearTimeSec = Math.max(
            1,
            Math.round(DEMON_DUNGEON_TIME_LIMIT_SEC - Math.max(0, this.dungeonRemainingSec)),
          );
          this.dungeonRemainingSec = DEMON_DUNGEON_CHEST_TIME_SEC;
          this.dungeonPhaseEndsAtMs = Date.now() + DEMON_DUNGEON_CHEST_TIME_SEC * 1000;
          this.dungeonReturnCountdownSec = 0;
          this.spawnDungeonBossChest(
            DEMON_DUNGEON_BOSS_CONFIG.x,
            DEMON_DUNGEON_BOSS_CONFIG.y,
            DEMON_DUNGEON_BOSS_CONFIG.z,
          );
          const mins = Math.floor(this.dungeonClearTimeSec / 60);
          const secs = this.dungeonClearTimeSec % 60;
          this.showDungeonWaveBanner(
            'ปราบจอมมาร Lv.70 สำเร็จ!',
            'กล่องสมบัติปรากฏแล้ว — ตีให้แตกภายใน 1 นาที!',
            'clear',
            3.4,
          );
          this.pushSystemChatMessage(
            `🏆 ปราบ${DEMON_DUNGEON_BOSS_CONFIG.name} Lv.${DEMON_DUNGEON_BOSS_CONFIG.level} สำเร็จ! (เวลา ${mins}:${secs.toString().padStart(2, '0')}) — กล่องสมบัติปรากฏแล้ว! มีเวลา 1 นาทีตีให้แตกก่อนถูกส่งออกจากดันเจี้ยน!`,
          );
        }
        this.hudThrottle = 1;
      }
    } else {
      if (this.mapData.biome === 'demon_dungeon') {
        const hpRatio = m.hp / Math.max(1, m.maxHp);
        if (m === this.dungeonMiniBoss && !this.dungeonMiniBossPhaseDone && m.dungeonGateIdx !== null) {
          const def = DEMON_DUNGEON_ROOM_WAVES[m.dungeonGateIdx];
          if (def?.miniBoss && hpRatio <= def.miniBoss.phaseHpPct) {
            this.dungeonMiniBossPhaseDone = true;
            this.spawnDungeonAdds(def.miniBoss.phaseAddKind, def.miniBoss.phaseAdds, m.dungeonGateIdx, 0xff4500);
            const wState = this.dungeonRoomWaves[m.dungeonGateIdx];
            if (wState) wState.aliveInWave += def.miniBoss.phaseAdds.length;
            _scratchOrigin.set(m.position.x, m.position.y + 0.6, m.position.z);
            this.world.spawnSlamShockwave(_scratchOrigin, 0xff3b1a);
            playSfx('boss_slam_impact', { volume: 0.72 });
            this.cameraShake = Math.max(this.cameraShake, 0.34);
            this.showDungeonWaveBanner(
              'มินิบอสคลั่ง! เฟส 2',
              `เรียกองครักษ์เสริม +${def.miniBoss.phaseAdds.length} ตัว!`,
              'phase',
              2.6,
            );
            this.pushSystemChatMessage(
              `🔥 ${def.miniBoss.name} (Lv.${def.miniBoss.level}) เรียกกองหนุนเสริม ${def.miniBoss.phaseAdds.length} ตัว!`,
            );
          }
        } else if (m === this.bossMonster) {
          for (let pi = 0; pi < DEMON_DUNGEON_BOSS_CONFIG.phases.length; pi++) {
            const phase = DEMON_DUNGEON_BOSS_CONFIG.phases[pi];
            if (!this.dungeonFinalBossPhasesDone.has(pi) && hpRatio <= phase.hpPct) {
              this.dungeonFinalBossPhasesDone.add(pi);
              this.spawnDungeonAdds(phase.addKind, phase.adds, null, 0xff2211);
              _scratchOrigin.set(m.position.x, m.position.y + 0.8, m.position.z);
              this.world.spawnSlamShockwave(_scratchOrigin, 0xff2211);
              playSfx('boss_slam_impact', { volume: 0.78 });
              this.cameraShake = Math.max(this.cameraShake, 0.4);
              this.showDungeonWaveBanner(
                phase.label,
                `ลูกน้องเพลิงนรก +${phase.adds.length} ตัวถูกอัญเชิญ!`,
                'phase',
                2.8,
              );
              this.pushSystemChatMessage(
                `🔥 ${phase.label} — อัญเชิญลูกน้องเสริม ${phase.adds.length} ตัว!`,
              );
            }
          }
        }
      }
      const hitPan = this.computeStereoPan(m.position.x, m.position.z);
      this.playMonsterHitSfx(m.isBoss, isCrit, false, sourceKind, m.kind, hitPan);
    }
  }

  private spawnLocalVisualDrops(
    m: DemonMonster,
    goldAmount: number,
    pieceDrop: { tier: ArmorSetTier; piece: GearPieceSlot; upgradePlus?: number } | null,
    stoneDrops: RolledUpgradeStoneKind[] = [],
  ): void {
    if (!this.worldDrops) return;
    const now = Date.now();
    const spawn = (
      kind:
        | 'gold'
        | 'boss_core'
        | 'gear_piece'
        | 'hp_potion'
        | 'exp_potion'
        | 'mana_shard'
        | 'ancient_key'
        | 'magic_scroll'
        | 'beast_trophy'
        | 'upgrade_stone_normal'
        | 'upgrade_stone_high'
        | 'upgrade_stone_super',
      amount: number,
      extra?: { gearTier?: ArmorSetTier; gearPiece?: GearPieceSlot; upgradePlus?: number },
    ) => {
      const ang = Math.random() * Math.PI * 2;
      const dist = kind === 'gold' ? 0.55 : 1.05;
      const dx = m.position.x + Math.cos(ang) * dist;
      const dz = m.position.z + Math.sin(ang) * dist;
      const dy = this.world.surfaceHeightAt(dx, dz, m.position.y);
      this.worldDrops.spawnOrUpdateDrop({
        id: `local_${kind}_${now}_${Math.floor(Math.random() * 100000)}`,
        mapId: this.mapData.mapId,
        kind,
        amount,
        x: dx,
        y: dy,
        z: dz,
        gearTier: extra?.gearTier,
        gearPiece: extra?.gearPiece,
        upgradePlus: extra?.upgradePlus,
        createdAt: now,
      });
    };

    spawn('gold', goldAmount);
    for (const stoneKind of stoneDrops) {
      spawn(stoneKind, 1);
    }
    if (pieceDrop) {
      spawn('gear_piece', 1, {
        gearTier: pieceDrop.tier,
        gearPiece: pieceDrop.piece,
        upgradePlus: pieceDrop.upgradePlus,
      });
    }
  }

  private broadcastMonsterDrops(
    m: DemonMonster,
    goldAmount: number,
    pieceDrop: { tier: ArmorSetTier; piece: GearPieceSlot; upgradePlus?: number } | null,
    stoneDrops: Array<'upgrade_stone_normal' | 'upgrade_stone_high' | 'upgrade_stone_super'>,
  ): void {
    const ownerUid = this.activeUserId || this.selfNetId || undefined;
    const emit = (
      kind:
        | 'gold'
        | 'gear_piece'
        | 'upgrade_stone_normal'
        | 'upgrade_stone_high'
        | 'upgrade_stone_super',
      amount: number,
      extra?: { gearTier?: ArmorSetTier; gearPiece?: GearPieceSlot; upgradePlus?: number },
    ) => {
      const ang = Math.random() * Math.PI * 2;
      const dist = kind === 'gold' ? 0.55 : 1.05;
      const dx = m.position.x + Math.cos(ang) * dist;
      const dz = m.position.z + Math.sin(ang) * dist;
      const dy = this.world.surfaceHeightAt(dx, dz, m.position.y);
      this.mpClient.sendLootSpawn({
        mapId: this.mapData.mapId,
        kind,
        amount,
        x: dx,
        y: dy,
        z: dz,
        ownerUid,
        gearTier: extra?.gearTier,
        gearPiece: extra?.gearPiece,
        upgradePlus: extra?.upgradePlus,
      });
    };
    emit('gold', goldAmount);
    for (const stoneKind of stoneDrops) {
      emit(stoneKind, 1);
    }
    if (pieceDrop) {
      emit('gear_piece', 1, {
        gearTier: pieceDrop.tier,
        gearPiece: pieceDrop.piece,
        upgradePlus: pieceDrop.upgradePlus,
      });
    }
  }

  private collectDropById(dropId: string): void {
    if (dropId.startsWith('chest_loot_')) {
      const removed = this.worldDrops?.removeDrop(dropId);
      const meta = this.dungeonChestDropsMeta.get(dropId);
      this.dungeonChestDropsMeta.delete(dropId);
      if (removed && meta) {
        if (meta.kind === 'gold') {
          this.inventory.gold = Math.min(MAX_GOLD, this.inventory.gold + meta.amount);
          this.pushSystemChatMessage(`🪙 เก็บได้ +${meta.amount.toLocaleString()} ทอง`);
        } else if (meta.kind === 'upgrade_stone_normal') {
          this.inventory.upgradeStonesNormal = Math.min(99999, this.inventory.upgradeStonesNormal + meta.amount);
          this.pushSystemChatMessage(`🪨 เก็บได้ หินตีบวกธรรมดา x${meta.amount}`);
        } else if (meta.kind === 'upgrade_stone_high') {
          this.inventory.upgradeStonesHigh = Math.min(99999, this.inventory.upgradeStonesHigh + meta.amount);
          this.pushSystemChatMessage(`💎 เก็บได้ หินสกัดระดับสูง x${meta.amount}`);
        } else if (meta.kind === 'upgrade_stone_super') {
          this.inventory.upgradeStonesSuper = Math.min(99999, this.inventory.upgradeStonesSuper + meta.amount);
          this.pushSystemChatMessage(`✨ เก็บได้ หินซุปเปอร์ x${meta.amount}`);
        } else if (meta.kind === 'gear_piece' && meta.gearTier && meta.gearPiece) {
          this.grantGearPieceDrop(
            meta.gearTier,
            meta.gearPiece,
            removed.x,
            removed.z,
            removed.y,
            meta.upgradePlus ?? 0,
          );
        }
        _scratchOrigin.set(removed.x, removed.y + 0.5, removed.z);
        this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 18, 0xfacc15);
        if (!playSfx(removed.kind === 'gear_piece' ? 'pickup_item_equip' : 'pickup_item_general')) {
          this.sound.playCrystalHit();
        }
        this.hudThrottle = 1;
      }
      return;
    }
    if (dropId.startsWith('local_')) {
      const removed = this.worldDrops?.removeDrop(dropId);
      if (removed) {
        _scratchOrigin.set(removed.x, removed.y + 0.5, removed.z);
        this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 14, 0xfacc15);
        if (!playSfx(removed.kind === 'gear_piece' ? 'pickup_item_equip' : 'pickup_item_general')) {
          this.sound.playCrystalHit();
        }
      }
      return;
    }
    if (this.wsConnected) {
      this.mpClient.send({
        type: 'loot:pickup',
        mapId: this.mapData.mapId,
        dropId,
        uid: this.activeUserId || this.selfNetId || 'local',
      });
    }
  }

  public useInventoryItem(itemId: BagItemId): boolean {
    if (this.isPlayerDead) return false;
    if (this.activeTrade) {
      this.showSocialToast(false, 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ');
      return false;
    }
    const stats = this.getPlayerStats();

    if (isCashPotionId(itemId)) {
      const owned = this.inventory.cashPotions?.[itemId] ?? 0;
      if (owned <= 0) return false;
      const def = CASH_POTION_DEFS[itemId];
      const nextPotions = { ...(this.inventory.cashPotions ?? createEmptyCashPotionsRecord()) };
      nextPotions[itemId] = Math.max(0, owned - 1);
      this.inventory.cashPotions = nextPotions;

      // Replace existing potion from the same buff group (e.g. EXP x5 replaces EXP x2, Lv.3 replaces Lv.1/2)
      for (const otherId of CASH_POTION_IDS) {
        if (otherId !== itemId && CASH_POTION_DEFS[otherId].group === def.group) {
          delete this.activeCashBuffs[otherId];
        }
      }
      this.activeCashBuffs[itemId] = {
        remainingSec: def.durationSec,
        maxDurationSec: def.durationSec,
        expiresAtMs: Date.now() + def.durationSec * 1000,
      };
      this.syncClassBuffAura(true);
      this.sound.playRevive();
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
        _scratchUp,
        22,
        0x38bdf8,
      );
      this.pushSystemChatMessage(`✨ ใช้ ${def.nameTh} (${def.effectTh})`);
      this.sendImmediatePlayerState();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return true;
    }

    if (itemId === 'hp_potion') {
      if (this.pvpState.active) {
        this.showSocialToast(false, 'ไม่สามารถใช้ยาฟื้นพลังได้ระหว่างการต่อสู้ PVP!');
        return false;
      }
      if (this.inventory.hpPotions <= 0 || this.hpPotionCooldown > 0.01 || this.playerHp >= stats.maxHp) {
        return false;
      }
      this.inventory.hpPotions--;
      const totalHeal = Math.max(10, stats.maxHp * HP_POTION_HEAL_PCT);
      this.hpPotionCooldown = HP_POTION_COOLDOWN_SEC;
      this.hpPotionHotRemaining = HP_POTION_DURATION_SEC;
      this.hpPotionHotRate = totalHeal / HP_POTION_DURATION_SEC;
      this.hpPotionHotSparkTimer = 0.25;
      this.sound.playRevive();
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z),
        _scratchUp,
        18,
        0x4ade80,
      );
      this.sendImmediatePlayerState();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return true;
    }

    if (itemId === 'divine_elixir') {
      if (this.pvpState.active) {
        this.showSocialToast(false, 'ไม่สามารถใช้น้ำยาศักดิ์สิทธิ์ฟื้นพลังได้ระหว่างการต่อสู้ PVP!');
        return false;
      }
      if (this.inventory.divineElixirs <= 0 || this.divineElixirCooldown > 0.01 || this.playerHp >= stats.maxHp) {
        return false;
      }
      this.inventory.divineElixirs--;
      const totalHeal = Math.max(25, stats.maxHp * DIVINE_ELIXIR_HEAL_PCT);
      this.divineElixirCooldown = DIVINE_ELIXIR_COOLDOWN_SEC;
      this.divineElixirHotRemaining = DIVINE_ELIXIR_DURATION_SEC;
      this.divineElixirHotRate = totalHeal / DIVINE_ELIXIR_DURATION_SEC;
      this.divineElixirHotSparkTimer = 0.2;
      this.sound.playRevive();
      this.world.spawnSlamShockwave(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.1, this.charPos.z),
        0xfef08a,
      );
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
        _scratchUp,
        24,
        0x7dd3fc,
      );
      this.sendImmediatePlayerState();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return true;
    }

    if (itemId === 'exp_potion') {
      if (this.inventory.expPotions <= 0 || this.playerLevel >= MAX_PLAYER_LEVEL) return false;
      this.inventory.expPotions--;
      this.awardExp(BAG_ITEM_DEFS.exp_potion.expValue ?? 180);
      this.sound.playCrystalHit();
      this.world.spawnSlamShockwave(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
        0xc084fc,
      );
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z),
        _scratchUp,
        28,
        0xfde047,
      );
      this.sendImmediatePlayerState();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return true;
    }

    if (itemId === 'ancient_key') {
      this.pushSystemChatMessage(
        `🔑 กุญแจไขพลัง ใช้สำหรับไขพลังออฟชั่นอุปกรณ์ทุกชิ้นที่ตีบวก +${AWAKEN_MIN_UPGRADE_LEVEL} ขึ้นไป ที่ NPC ช่างตีเหล็ก (+ทอง ${AWAKEN_GOLD_COST.toLocaleString()} G)`,
      );
      this.emitHudSnapshot();
      return false;
    }

    if (itemId === 'magic_scroll') {
      if (this.inventory.magicScrolls <= 0) return false;
      this.pushSystemChatMessage('📜 กดเลือกจุดหมายในหน้าต่างคำภีวาปเพื่อเดินทาง');
      this.emitHudSnapshot();
      return false;
    }

    if (itemId === 'mana_shard') {
      if (this.inventory.manaShards <= 0 || this.playerLevel >= MAX_PLAYER_LEVEL) return false;
      this.inventory.manaShards--;
      this.awardExp(BAG_ITEM_DEFS.mana_shard.expValue ?? 60);
      this.sound.playCrystalHit();
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
        _scratchUp,
        22,
        0x38bdf8,
      );
      this.sendImmediatePlayerState();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return true;
    }

    if (itemId === 'boss_core') {
      if (this.inventory.bossCores <= 0 || this.playerLevel >= MAX_PLAYER_LEVEL) return false;
      this.inventory.bossCores--;
      this.awardExp(BAG_ITEM_DEFS.boss_core.expValue ?? 240);
      this.sound.playDivineImpact();
      this.world.spawnSlamShockwave(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
        0xfde047,
      );
      this.sendImmediatePlayerState();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return true;
    }

    if (itemId === 'transform_scroll') {
      if (this.inventory.transformScrolls <= 0 || this.character.transformed || this.character.isTransforming()) {
        return false;
      }
      this.triggerTransform();
      return this.character.transformed || this.character.isTransforming();
    }

    if (itemId === 'warp_scroll') {
      if (this.inventory.warpScrolls <= 0 || this.portalTransitioning || this.isPlayerDead) return false;
      if (!this.onWarpToVillage || !this.onWarpToVillage()) return false;
      this.inventory.warpScrolls--;
      this.sound.playTransform(false);
      this.world.spawnSlamShockwave(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
        0x38bdf8,
      );
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
        _scratchUp,
        28,
        0x7dd3fc,
      );
      this.sendImmediatePlayerState();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return true;
    }

    if (itemId.startsWith('set_')) {
      const tier = BAG_ITEM_DEFS[itemId]?.setTier;
      if (tier) {
        return this.equipArmorSet(tier).ok;
      }
    }

    const parsedPiece = parseGearPieceItemId(itemId);
    if (parsedPiece) {
      return this.equipGearPiece(parsedPiece.piece, parsedPiece.tier).ok;
    }

    return false;
  }

  public setOnBlacksmithInteract(cb?: () => void): void {
    this.onBlacksmithInteract = cb;
  }

  public setOnShopInteract(cb?: () => void): void {
    this.onShopInteract = cb;
  }

  public setOnSkillMasterInteract(cb?: () => void): void {
    this.onSkillMasterInteract = cb;
  }

  public setOnVillageChiefInteract(cb?: () => void): void {
    this.onVillageChiefInteract = cb;
  }

  public setOnGuardInteract(cb?: () => void): void {
    this.onGuardInteract = cb;
  }

  public setOnStoryCutsceneTrigger(cb?: (cutsceneId: string) => void): void {
    this.onStoryCutsceneTrigger = cb;
  }

  public isNearStoryNpc(npcId: StoryNpcId, maxDist = 7.5): boolean {
    if (this.mapData.mapId !== VILLAGE_MAP_ID) return false;
    const pos = STORY_NPC_POSITIONS[npcId];
    if (!pos) return false;
    return Math.hypot(this.charPos.x - pos.x, this.charPos.z - pos.z) <= maxDist;
  }

  private triggerStoryNpcInteract(npcId: StoryNpcId): void {
    switch (npcId) {
      case 'village_chief':
        this.onVillageChiefInteract?.();
        break;
      case 'guard':
        this.onGuardInteract?.();
        break;
      case 'blacksmith':
        this.onBlacksmithInteract?.();
        break;
      case 'shopkeeper':
        this.onShopInteract?.();
        break;
      case 'skill_master':
        this.onSkillMasterInteract?.();
        break;
    }
  }

  public acceptStoryQuestAction(questId: string): { ok: boolean; message: string } {
    const qDef = getStoryQuestById(questId);
    if (qDef?.band === 'relay_1_5' && !this.isNearStoryNpc(qDef.giverNpcId)) {
      const msg = `กรุณาเดินไปพูดคุยกับ ${getStoryNpcLabel(qDef.giverNpcId)} ด้วยตนเอง`;
      this.showSocialToast(false, msg);
      return { ok: false, message: msg };
    }
    const res = acceptStoryQuestPure(this.storyQuestState, questId, this.playerLevel);
    if (!res.ok) {
      this.showSocialToast(false, res.message);
      return { ok: false, message: res.message };
    }
    this.storyQuestState = res.state;
    saveLocalStoryQuestState(this.storyQuestStorageKey, this.storyQuestState);
    this.syncStoryNpcBadges();
    this.syncQuestIconsOnMonsters();
    playSfx('pickup_item_general', { volume: 0.65 });
    this.pushSystemChatMessage(`📜 ${res.message}`);
    if (res.triggeredCutsceneId) {
      this.onStoryCutsceneTrigger?.(res.triggeredCutsceneId);
    }
    this.emitHudSnapshot();
    return { ok: true, message: res.message };
  }

  public completeStoryQuestAction(questId: string): { ok: boolean; message: string } {
    const qDef = getStoryQuestById(questId);
    if (qDef?.band === 'relay_1_5' && !this.isNearStoryNpc(qDef.turnInNpcId)) {
      const msg = `กรุณาเดินไปพบ ${getStoryNpcLabel(qDef.turnInNpcId)} ที่จุดหมายเพื่อพูดคุยจบเควส`;
      this.showSocialToast(false, msg);
      return { ok: false, message: msg };
    }
    const res = completeStoryQuestPure(
      this.storyQuestState,
      questId,
      this.playerLevel,
      getXpRequiredForLevel,
    );
    if (!res.ok) {
      this.showSocialToast(false, res.message);
      return { ok: false, message: res.message };
    }
    this.storyQuestState = res.state;
    saveLocalStoryQuestState(this.storyQuestStorageKey, this.storyQuestState);
    if (res.goldReward && res.goldReward > 0) {
      this.inventory.gold = Math.min(MAX_GOLD, this.inventory.gold + res.goldReward);
    }
    if (res.awardedExp && res.awardedExp > 0) {
      this.awardExp(res.awardedExp);
    }
    this.syncStoryNpcBadges();
    this.syncQuestIconsOnMonsters();
    this.sound.playQuestMilestone();
    this.pushSystemChatMessage(`🎉 ${res.message}`);
    const seqAfter = getVisibleSequentialQuests(this.storyQuestState, this.playerLevel);
    const nextRec =
      seqAfter.nextAvailableQuest ??
      getNextAvailableQuest(this.storyQuestState, this.playerLevel);
    if (nextRec) {
      this.pushSystemChatMessage(
        `✨ แนะนำเควสถัดไป: ${nextRec.title} (รับที่ ${getStoryNpcLabel(nextRec.giverNpcId)})`,
      );
    } else if (seqAfter.hasLockedHigherLevelQuest && seqAfter.nextLockedMinLevel) {
      this.pushSystemChatMessage(
        `⬆️ เก็บเลเวลให้ถึง Lv.${seqAfter.nextLockedMinLevel} เพื่อปลดล็อกเควสเนื้อเรื่องถัดไป`,
      );
    }
    if (res.triggeredCutsceneId) {
      this.onStoryCutsceneTrigger?.(res.triggeredCutsceneId);
    }
    this.emitHudSnapshot();
    return { ok: true, message: res.message };
  }

  public markStoryCutsceneSeenAction(cutsceneId: string): void {
    const nextSeen = markCutsceneSeen(this.storyQuestState.seenCutscenes, cutsceneId);
    if (nextSeen.length === this.storyQuestState.seenCutscenes.length) return;
    this.storyQuestState = {
      ...this.storyQuestState,
      seenCutscenes: nextSeen,
    };
    saveLocalStoryQuestState(this.storyQuestStorageKey, this.storyQuestState);
    this.emitHudSnapshot();
  }

  public startStoryQuestAutoWalk(quest: StoryQuestDef): boolean {
    if (
      quest.band !== 'relay_1_5' &&
      this.storyQuestState.activeQuestId !== quest.id &&
      !this.storyQuestState.completedQuestIds.includes(quest.id)
    ) {
      this.acceptStoryQuestAction(quest.id);
    }
    return this.startQuestAutoWalk('story_quest');
  }

  public setOnWarpToVillage(cb?: () => boolean): void {
    this.onWarpToVillage = cb;
  }

  public setOnOpenWarpScroll(cb?: () => void): void {
    this.onOpenWarpScroll = cb;
  }

  public getMinimapObstacles(): Array<{ x: number; z: number; radius: number }> {
    const cols = this.world?.colliders;
    if (!cols || cols.length === 0) return [];
    const out: Array<{ x: number; z: number; radius: number }> = [];
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (Number.isFinite(c.x) && Number.isFinite(c.z) && Number.isFinite(c.radius) && c.radius > 0.15) {
        out.push({ x: c.x, z: c.z, radius: c.radius });
      }
    }
    return out;
  }

  private recordMonsterKillForQuests(
    monsterLevel: number,
    monsterKind?: MonsterKind,
    isBoss = false,
  ): void {
    if (
      this.transformQuestStatus === 'active' &&
      !this.transformUnlocked &&
      monsterLevel === 33 &&
      this.transformQuestKills < 50
    ) {
      this.transformQuestKills = Math.min(50, this.transformQuestKills + 1);
      if (this.transformQuestKills === 50) {
        this.sound.playQuestMilestone();
        this.syncQuestIconsOnMonsters();
        this.pushSystemChatMessage(
          '🎉 สำเร็จเควสหัวหน้าหมู่บ้าน! กำจัดมอนสเตอร์ Lv.33 ครบ 50/50 ตัวแล้ว กลับไปคุยกับ "หัวหน้าหมู่บ้าน" เพื่อปลดล็อคแปลงร่างและรับรางวัล!',
        );
      } else if (this.transformQuestKills === 1 || this.transformQuestKills % 10 === 0) {
        this.pushSystemChatMessage(
          `📜 เควสหัวหน้าหมู่บ้าน: กำจัดมอนสเตอร์ Lv.33 (${this.transformQuestKills}/50 ตัว)`,
        );
      }
    }
    if (monsterKind) {
      const sqRes = recordKillForStoryQuest(
        this.storyQuestState,
        monsterKind,
        this.mapData.mapId,
        isBoss,
      );
      if (sqRes.progressed || sqRes.triggeredCutsceneId) {
        this.storyQuestState = sqRes.state;
        saveLocalStoryQuestState(this.storyQuestStorageKey, this.storyQuestState);
        if (sqRes.quest && sqRes.readyToTurnIn) {
          this.sound.playQuestMilestone();
          this.syncStoryNpcBadges();
          this.syncQuestIconsOnMonsters();
          this.pushSystemChatMessage(
            `🎉 เควสหลักสำเร็จเป้าหมาย: ${sqRes.quest.title}! กลับไปส่งเควสที่หมู่บ้านสเตมิน่า`,
          );
        } else if (
          sqRes.quest &&
          (sqRes.state.activeProgress === 1 ||
            sqRes.state.activeProgress % 5 === 0 ||
            isBoss)
        ) {
          this.pushSystemChatMessage(
            `📜 เควสหลัก: ${sqRes.quest.title} (${sqRes.state.activeProgress}/${sqRes.quest.targetCount})`,
          );
        }
        if (sqRes.triggeredCutsceneId) {
          this.onStoryCutsceneTrigger?.(sqRes.triggeredCutsceneId);
        }
      }
    }
  }

  public acceptTransformQuest(): { ok: boolean; message: string } {
    if (this.transformUnlocked || this.transformQuestStatus === 'completed') {
      return { ok: false, message: 'คุณได้สำเร็จภารกิจและปลดล็อคโหมดแปลงร่างไปแล้ว' };
    }
    if (this.playerLevel < 30) {
      return {
        ok: false,
        message: `ต้องมีเลเวลครบ 30 ก่อนจึงจะรับภารกิจนี้ได้ (ปัจจุบัน Lv.${this.playerLevel}/30)`,
      };
    }
    if (this.transformQuestStatus === 'active') {
      return {
        ok: false,
        message: `รับภารกิจอยู่แล้ว: กำจัดมอนสเตอร์ Lv.33 (${this.transformQuestKills}/50 ตัว)`,
      };
    }
    this.transformQuestStatus = 'active';
    this.transformQuestKills = 0;
    this.syncQuestIconsOnMonsters();
    playSfx('pickup_item_general', { volume: 0.65 });
    this.pushSystemChatMessage(
      '📜 รับเควสหัวหน้าหมู่บ้าน: กำจัดมอนสเตอร์ Lv.33 จำนวน 50 ตัว (ป่าร้างวิญญาณ)',
    );
    this.emitHudSnapshot();
    return {
      ok: true,
      message: 'รับภารกิจสำเร็จ! ไปกำจัดมอนสเตอร์ Lv.33 จำนวน 50 ตัวแล้วกลับมาหาหัวหน้าหมู่บ้าน',
    };
  }

  public completeTransformQuest(): { ok: boolean; message: string } {
    if (this.transformUnlocked || this.transformQuestStatus === 'completed') {
      return { ok: false, message: 'คุณปลดล็อคโหมดแปลงร่างและรับรางวัลไปแล้ว' };
    }
    if (this.playerLevel < 30) {
      return { ok: false, message: 'ต้องมีเลเวลครบ 30 ก่อน' };
    }
    if (this.transformQuestStatus !== 'active') {
      return { ok: false, message: 'กรุณากดรับภารกิจจากหัวหน้าหมู่บ้านก่อน' };
    }
    if (this.transformQuestKills < 50) {
      return {
        ok: false,
        message: `ยังกำจัดมอนสเตอร์ Lv.33 ไม่ครบ 50 ตัว (${this.transformQuestKills}/50)`,
      };
    }

    this.transformUnlocked = true;
    this.transformQuestStatus = 'completed';
    this.transformQuestKills = 50;
    this.syncQuestIconsOnMonsters();
    this.inventory.transformScrolls = Math.min(9999, this.inventory.transformScrolls + 30);

    const weaponSlot = getClassPrimaryWeaponSlot(this.characterClass);
    const rewardPieces: GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', weaponSlot];
    for (const piece of rewardPieces) {
      const added = this.addGearItemToInventory('lv30', piece, 8, undefined, 1);
      const curTier = this.equippedGear[piece];
      const curEqInst =
        curTier !== 'none'
          ? this.inventory.gearItems?.find((g) => g.id === this.inventory.equippedGearIds?.[piece])
          : undefined;
      if (
        curTier === 'none' ||
        ARMOR_SET_ORDER.indexOf(curTier) < ARMOR_SET_ORDER.indexOf('lv30') ||
        (curTier === 'lv30' && (curEqInst?.upgradeLevel ?? 0) < 8)
      ) {
        this.equippedGear[piece] = 'lv30';
        if (!this.inventory.equippedGearIds) this.inventory.equippedGearIds = {};
        this.inventory.equippedGearIds[piece] = added.id;
      }
    }
    this.reconcileCurrentInventoryGear();

    this.equippedSet = getDominantArmorTier(this.equippedGear);
    const hasBodyArmor =
      this.equippedGear.helm !== 'none' ||
      this.equippedGear.armor !== 'none' ||
      this.equippedGear.arms !== 'none' ||
      this.equippedGear.boots !== 'none';
    this.character.applyEquippedGear(this.equippedGear, hasBodyArmor);
    this.syncCharacterUpgradeVisuals();

    const stats = this.getPlayerStats();
    this.playerHp = Math.min(stats.maxHp, Math.max(this.playerHp, stats.maxHp));

    if (!this.sound.playQuestComplete() && !playSfx('level_up_fanfare')) {
      this.sound.playLevelUp();
    }
    _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.14, this.charPos.z);
    this.world.spawnSlamShockwave(_scratchOrigin, 0xf59e0b);
    _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z);
    this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 36, 0xfde047);

    this.pushSystemChatMessage(
      '🏆 สำเร็จเควสหัวหน้าหมู่บ้าน! ปลดล็อคโหมดแปลงร่างแล้ว · ได้รับใบคัมภีร์แปลงร่าง 30 ใบ และอุปกรณ์ Lv.30 ประจำอาชีพครบทุกส่วน +8!',
    );
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      message: 'ปลดล็อคโหมดแปลงร่างสำเร็จ! ได้รับใบคัมภีร์แปลงร่าง 30 ใบ และอุปกรณ์ Lv.30 ประจำอาชีพครบชุด +8',
    };
  }

  private getNearbyOre() {
    if (!this.world?.miningOres?.length) return null;
    let best = null;
    let bestDist = 3.45;
    for (let i = 0; i < this.world.miningOres.length; i++) {
      const ore = this.world.miningOres[i];
      const d = Math.hypot(ore.x - this.charPos.x, ore.z - this.charPos.z);
      if (d <= bestDist) {
        bestDist = d;
        best = ore;
      }
    }
    return best;
  }

  public startMining(autoMode = false): boolean {
    if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused) return false;
    if (this.activeTrade) {
      this.showSocialToast(false, 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ');
      return false;
    }
    const ore = this.getNearbyOre();
    if (!ore) return false;

    this.autoAttackActive = false;
    this.setLockedTarget(null);
    this.charYaw = Math.atan2(ore.x - this.charPos.x, ore.z - this.charPos.z);

    if (this.inventory.miningGloveDurability <= 0 && this.inventory.miningGloves > 0) {
      this.inventory.miningGloves -= 1;
      this.inventory.miningGloveDurability = 100;
    }

    const hasGlove = this.inventory.miningGloveDurability > 0;
    this.miningDuration = hasGlove ? 3.0 : 5.0;
    this.miningOreId = ore.id;
    this.miningAuto = autoMode;
    this.miningElapsed = 0;
    this.miningSparkAccum = 0;
    ore.hitFlash = 1.0;
    this.sound.playCrystalHit();
    this.character?.setMiningActive(true);
    this.sendImmediatePlayerState();
    this.hudThrottle = 1;
    return true;
  }

  public stopMining(): void {
    if (!this.miningOreId && !this.miningAuto) return;
    this.miningOreId = null;
    this.miningAuto = false;
    this.miningElapsed = 0;
    this.miningSparkAccum = 0;
    this.character?.setMiningActive(false);
    this.sendImmediatePlayerState();
    this.hudThrottle = 1;
  }

  public toggleAutoMining(): boolean {
    if (this.miningAuto) {
      this.stopMining();
      return false;
    }
    return this.startMining(true);
  }

  public extractUpgradeStones(
    kind: 'normal' | 'high' | 'super',
    batchCount = 1,
  ): ExtractStonesResult {
    if (this.activeTrade) {
      return {
        ok: false,
        attempted: 0,
        succeeded: 0,
        failed: 0,
        message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ',
      };
    }
    const qty = Math.max(1, Math.min(100, Math.round(batchCount)));

    if (kind === 'normal') {
      const costPerStone = 50;
      const totalCost = costPerStone * qty;
      if (this.inventory.crystalSeals < totalCost) {
        return {
          ok: false,
          attempted: 0,
          succeeded: 0,
          failed: 0,
          message: `ผนึกคริสตั้นไม่พอ (ต้องการ ${totalCost.toLocaleString()} ชิ้น)`,
        };
      }
      this.inventory.crystalSeals -= totalCost;
      this.inventory.upgradeStonesNormal = Math.min(99999, this.inventory.upgradeStonesNormal + qty);
      this.sound.playCrystalHit();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return {
        ok: true,
        attempted: qty,
        succeeded: qty,
        failed: 0,
        message: `แลกหินตีบวกธรรมดา x${qty} สำเร็จ! (ใช้ ${totalCost.toLocaleString()} ผนึกคริสตั้น)`,
      };
    }

    if (kind === 'high') {
      const normalStoneCost = 15 * qty;
      if (this.inventory.upgradeStonesNormal < normalStoneCost) {
        return {
          ok: false,
          attempted: 0,
          succeeded: 0,
          failed: 0,
          message: `หินตีบวกธรรมดาไม่พอ (ต้องการ ${normalStoneCost.toLocaleString()} เม็ด)`,
        };
      }
      this.inventory.upgradeStonesNormal -= normalStoneCost;
      this.inventory.upgradeStonesHigh = Math.min(99999, this.inventory.upgradeStonesHigh + qty);
      this.sound.playDivineImpact();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return {
        ok: true,
        attempted: qty,
        succeeded: qty,
        failed: 0,
        message: `แลกหินสกัดระดับสูง x${qty} สำเร็จ! (เพิ่มโอกาส +30% จากหินธรรมดา)`,
      };
    }

    return {
      ok: false,
      attempted: 0,
      succeeded: 0,
      failed: 0,
      message: 'ปิดการแลกหินซุปเปอร์แล้ว (ดรอปเฉพาะบอสแมพ/บอสดัน โอกาส 0.01%)',
    };
  }

  public upgradeGearItem(
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    stoneType: UpgradeStoneType,
    gearUid?: string,
    scrollOpts?: { bonusChanceScrolls?: number; useProtectScroll?: boolean },
  ): UpgradeGearResult {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    const nowUpgradeMs = Date.now();
    if (nowUpgradeMs - this.lastUpgradeAtMs < 1150) {
      return { ok: false, message: 'กำลังตีบวกอยู่ กรุณารอสักครู่' };
    }
    if (!this.inventory.gearItems) {
      this.reconcileCurrentInventoryGear();
    }
    const items = this.inventory.gearItems ?? [];
    const eqId = this.inventory.equippedGearIds?.[piece];
    let targetItem = gearUid
      ? items.find((g) => g.id === gearUid && g.tier === tier && g.piece === piece && g.count > 0)
      : undefined;
    if (!targetItem && eqId && this.equippedGear[piece] === tier) {
      targetItem = items.find((g) => g.id === eqId && g.tier === tier && g.piece === piece && g.count > 0);
    }
    if (!targetItem) {
      targetItem = items.find((g) => g.tier === tier && g.piece === piece && g.count > 0);
    }
    if (!targetItem) {
      return { ok: false, message: 'ยังไม่มีชิ้นส่วนอุปกรณ์นี้ในกระเป๋า' };
    }
    const prevLevel = targetItem.upgradeLevel;
    if (prevLevel >= MAX_UPGRADE_LEVEL) {
      return { ok: false, message: `อุปกรณ์นี้ตีบวกถึงระดับสูงสุด +${MAX_UPGRADE_LEVEL} แล้ว` };
    }

    if (stoneType === 'normal' && this.inventory.upgradeStonesNormal <= 0) {
      return { ok: false, message: 'ไม่มีหินตีบวกธรรมดา' };
    }
    if (stoneType === 'high' && this.inventory.upgradeStonesHigh <= 0) {
      return { ok: false, message: 'ไม่มีหินสกัดระดับสูง' };
    }
    if (stoneType === 'super' && this.inventory.upgradeStonesSuper <= 0) {
      return { ok: false, message: 'ไม่มีหินซุปเปอร์' };
    }

    const utilScrolls = { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) };
    const requestedBonus =
      stoneType === 'super'
        ? 0
        : Math.max(0, Math.min(MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT, Math.floor(scrollOpts?.bonusChanceScrolls ?? 0)));
    const requestedProtect = stoneType === 'super' ? false : Boolean(scrollOpts?.useProtectScroll);
    if (requestedBonus > (utilScrolls.upgrade_chance_scroll ?? 0)) {
      return { ok: false, message: 'ใบเพิ่มโอกาสในการตีบวก 1% ไม่เพียงพอ' };
    }
    if (requestedProtect && (utilScrolls.upgrade_protect_scroll ?? 0) <= 0) {
      return { ok: false, message: 'ใบป้องกันการลดระดับการตีบวกไม่เพียงพอ' };
    }

    this.lastUpgradeAtMs = nowUpgradeMs;
    if (stoneType === 'normal') this.inventory.upgradeStonesNormal -= 1;
    else if (stoneType === 'high') this.inventory.upgradeStonesHigh -= 1;
    else this.inventory.upgradeStonesSuper -= 1;

    if (requestedBonus > 0) {
      utilScrolls.upgrade_chance_scroll = Math.max(0, (utilScrolls.upgrade_chance_scroll ?? 0) - requestedBonus);
    }
    if (requestedProtect) {
      utilScrolls.upgrade_protect_scroll = Math.max(0, (utilScrolls.upgrade_protect_scroll ?? 0) - 1);
    }
    if (requestedBonus > 0 || requestedProtect) {
      this.inventory.utilityScrolls = utilScrolls;
    }

    const prevMaxHp = this.getPlayerStats().maxHp;
    const result = rollUpgradeAttempt(prevLevel, stoneType, {
      bonusChancePct: requestedBonus,
      preventDowngrade: requestedProtect,
    });
    const label = `${PIECE_SLOT_LABEL_TH[piece]} (${ARMOR_SET_DEFS[tier].shortName})`;
    const isWeaponPiece = piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger';
    let destroyed = false;
    let message = '';
    const wasEquipped = eqId === targetItem.id;
    let activeGearUid = targetItem.id;

    // If upgrading 1 piece out of a stack (count > 1), split 1 unit off so other copies stay untouched
    if (targetItem.count > 1) {
      targetItem.count -= 1;
      const clonedOpts = cloneGearSpecialOptionsList(targetItem.specialOptions);
      const splitPiece: GearPieceInstance = {
        id: createGearInstanceId('upg'),
        tier: targetItem.tier,
        piece: targetItem.piece,
        upgradeLevel: targetItem.upgradeLevel,
        ...(clonedOpts ? { specialOptions: clonedOpts } : {}),
        count: 1,
        ...(typeof targetItem.expiresAt === 'number' && targetItem.expiresAt > 0
          ? { expiresAt: targetItem.expiresAt }
          : {}),
      };
      items.push(splitPiece);
      if (wasEquipped) {
        if (!this.inventory.equippedGearIds) this.inventory.equippedGearIds = {};
        this.inventory.equippedGearIds[piece] = splitPiece.id;
      }
      targetItem = splitPiece;
      activeGearUid = splitPiece.id;
    }

    if (result.outcome === 'damaged') {
      destroyed = true;
      const isStarterBaseWeapon =
        tier === 'lv1' && (piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger');
      if (isStarterBaseWeapon) {
        targetItem.upgradeLevel = 0;
      } else {
        targetItem.count = 0;
        this.inventory.gearItems = items.filter((g) => g.count > 0);
        if (wasEquipped) {
          if (this.inventory.equippedGearIds) {
            delete this.inventory.equippedGearIds[piece];
          }
          const fallbackPiece = (this.inventory.gearItems ?? []).find(
            (g) => g.piece === piece && g.tier === 'lv1' && g.count > 0,
          );
          if ((piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger') && fallbackPiece) {
            this.equippedGear[piece] = 'lv1';
            if (!this.inventory.equippedGearIds) this.inventory.equippedGearIds = {};
            this.inventory.equippedGearIds[piece] = fallbackPiece.id;
          } else {
            this.equippedGear[piece] = 'none';
          }
          this.equippedSet = getDominantArmorTier(this.equippedGear);
          this.character.applyEquippedGear(this.equippedGear, this.character.armorEquipped);
        }
        activeGearUid = '';
      }
      this.sound.playPlayerHurt();
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
        _scratchUp,
        24,
        0xef4444,
      );
      message = `ตีบวกพลาด! ${label} ได้รับความเสียหาย (รีเซ็ตระดับเป็น +0)`;
    } else {
      targetItem.upgradeLevel = result.nextLevel;
      if (result.outcome === 'success') {
        if (result.nextLevel >= 13) {
          this.sound.playTransform(true);
          this.world.spawnSlamShockwave(_scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z), 0x22c55e);
        } else {
          this.sound.playDivineImpact();
        }
        this.world.spawnPunchSparks(
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
          _scratchUp,
          30,
          0x4ade80,
        );
        message = `ตีบวกสำเร็จ! ${label} เลื่อนเป็น +${result.nextLevel}`;
        if (result.nextLevel === 15) {
          if (this.wsConnected) {
            this.mpClient.send({
              type: 'upgrade_announce',
              itemName: label,
              isWeapon: isWeaponPiece,
              level: 15,
            });
          } else {
            this.pushSystemChatMessage(`${this.playerDisplayName} ตีอาวุธ สำเร็จ+15`);
          }
        }
      } else if (result.outcome === 'no_change') {
        this.sound.playSwordSlash(1);
        message = result.protectedByStone
          ? `ตีบวกไม่ติด แต่ใบป้องกันทำงาน! ${label} ยังคง +${result.nextLevel} (ป้องกันการลดระดับ 100%)`
          : `ตีบวกไม่ติด แต่ระดับยังคงที่ +${result.nextLevel} (ไม่ลดระดับ)`;
      } else {
        this.sound.playPlayerHurt();
        const dropAmt = prevLevel - result.nextLevel;
        message = `ตีบวกไม่ติด! ${label} ลดลง ${dropAmt} ระดับ เหลือ +${result.nextLevel}`;
      }
    }

    this.reconcileCurrentInventoryGear();
    if (!destroyed && activeGearUid) {
      const cleanOpts = targetItem.specialOptions;
      const sig = getSpecialOptionsSignature(cleanOpts);
      const currentEqId = this.inventory.equippedGearIds?.[piece];
      if (!wasEquipped) {
        const mergedTarget = this.inventory.gearItems?.find(
          (g) =>
            g.id !== currentEqId &&
            g.tier === tier &&
            g.piece === piece &&
            g.upgradeLevel === result.nextLevel &&
            getSpecialOptionsSignature(g.specialOptions) === sig,
        );
        if (mergedTarget) activeGearUid = mergedTarget.id;
      }
    }

    const nextMaxHp = this.getPlayerStats().maxHp;
    if (nextMaxHp > prevMaxHp) {
      this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    } else if (this.playerHp > nextMaxHp) {
      this.playerHp = nextMaxHp;
    }

    this.syncCharacterUpgradeVisuals();
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();

    return {
      ok: true,
      outcome: result.outcome,
      prevLevel,
      nextLevel: result.nextLevel,
      destroyed,
      ...(activeGearUid ? { gearUid: activeGearUid } : {}),
      message,
    };
  }

  public awakenGearItem(
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    gearUid?: string,
  ): AwakenGearResult {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    if (!this.inventory.gearItems) {
      this.reconcileCurrentInventoryGear();
    }
    const items = this.inventory.gearItems ?? [];
    const eqId = this.inventory.equippedGearIds?.[piece];
    let targetItem = gearUid
      ? items.find((g) => g.id === gearUid && g.tier === tier && g.piece === piece && g.count > 0)
      : undefined;
    if (!targetItem && eqId && this.equippedGear[piece] === tier) {
      targetItem = items.find((g) => g.id === eqId && g.tier === tier && g.piece === piece && g.count > 0);
    }
    if (!targetItem) {
      targetItem = items.find((g) => g.tier === tier && g.piece === piece && g.count > 0);
    }
    if (!targetItem) {
      return { ok: false, message: 'ยังไม่มีชิ้นส่วนอุปกรณ์นี้ในกระเป๋า' };
    }
    if ((targetItem.upgradeLevel ?? 0) < AWAKEN_MIN_UPGRADE_LEVEL) {
      return {
        ok: false,
        message: `ไขพลังได้เฉพาะอุปกรณ์ที่ตีบวก +${AWAKEN_MIN_UPGRADE_LEVEL} ขึ้นไปเท่านั้น`,
      };
    }
    if (targetItem.specialOptions && targetItem.specialOptions.length > 0) {
      return { ok: false, message: 'อุปกรณ์ชิ้นนี้ไขพลังไปแล้ว (1 ชิ้นไขได้ 1 ครั้งเท่านั้น)' };
    }
    if (this.inventory.ancientKeys < 1) {
      return { ok: false, message: 'ไม่มีกุญแจไขพลังในกระเป๋า' };
    }
    if (this.inventory.gold < AWAKEN_GOLD_COST) {
      return { ok: false, message: `เงินไม่พอ ต้องการ ${AWAKEN_GOLD_COST.toLocaleString()} G` };
    }

    const prevMaxHp = this.getPlayerStats().maxHp;
    const wasEquipped = eqId === targetItem.id;
    let activeGearUid = targetItem.id;

    // Deduct cost
    this.inventory.ancientKeys -= 1;
    this.inventory.gold -= AWAKEN_GOLD_COST;

    // Split stack if multiple copies exist so only 1 piece gets awakened
    if (targetItem.count > 1) {
      targetItem.count -= 1;
      const splitPiece: GearPieceInstance = {
        id: createGearInstanceId('awk'),
        tier: targetItem.tier,
        piece: targetItem.piece,
        upgradeLevel: targetItem.upgradeLevel,
        count: 1,
        ...(typeof targetItem.expiresAt === 'number' && targetItem.expiresAt > 0
          ? { expiresAt: targetItem.expiresAt }
          : {}),
      };
      items.push(splitPiece);
      if (wasEquipped) {
        if (!this.inventory.equippedGearIds) this.inventory.equippedGearIds = {};
        this.inventory.equippedGearIds[piece] = splitPiece.id;
      }
      targetItem = splitPiece;
      activeGearUid = splitPiece.id;
    }

    const rolledOptions = rollAwakenOptionsForGear(piece, tier);
    targetItem.specialOptions = rolledOptions;

    this.reconcileCurrentInventoryGear();
    const nextMaxHp = this.getPlayerStats().maxHp;
    if (nextMaxHp > prevMaxHp) {
      this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    } else if (this.playerHp > nextMaxHp) {
      this.playerHp = nextMaxHp;
    }

    const label = `${PIECE_SLOT_LABEL_TH[piece]} (${ARMOR_SET_DEFS[tier].shortName})`;
    this.sound.playTransform(true);
    this.world.spawnSlamShockwave(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
      rolledOptions.some((o) => o.rarity === 'high') ? 0xef4444 : 0x38bdf8,
    );
    this.world.spawnPunchSparks(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
      _scratchUp,
      36,
      rolledOptions.some((o) => o.rarity === 'high') ? 0xef4444 : 0x38bdf8,
    );

    const optSummary = rolledOptions.map((o) => formatSpecialOptionTh(o)).join(' · ');
    this.pushSystemChatMessage(`✨ ไขพลัง ${label} สำเร็จ (${rolledOptions.length} แถว): ${optSummary}`);

    this.syncCharacterUpgradeVisuals();
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();

    return {
      ok: true,
      gearUid: activeGearUid,
      options: rolledOptions,
      message: `ไขพลัง ${label} สำเร็จ! ได้รับ ${rolledOptions.length} แถว`,
    };
  }

  public buyShopItem(
    itemId:
      | 'hp_potion'
      | 'divine_elixir'
      | 'warp_scroll'
      | 'magic_scroll'
      | 'mining_gloves'
      | 'transform_scroll'
      | 'dungeon_ticket'
      | 'ancient_key',
    count = 1,
  ): boolean {
    if (this.activeTrade) {
      this.showSocialToast(false, 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ');
      return false;
    }
    const def = BAG_ITEM_DEFS[itemId];
    const price = (def.buyGold ?? 9999) * Math.max(1, count);
    if (this.inventory.gold < price) return false;

    if (itemId === 'hp_potion') {
      if (this.inventory.hpPotions + count > 999) return false;
      this.inventory.gold -= price;
      this.inventory.hpPotions += count;
    } else if (itemId === 'divine_elixir') {
      if (this.inventory.divineElixirs + count > 999) return false;
      this.inventory.gold -= price;
      this.inventory.divineElixirs += count;
    } else if (itemId === 'warp_scroll') {
      if (this.inventory.warpScrolls + count > 999) return false;
      this.inventory.gold -= price;
      this.inventory.warpScrolls += count;
    } else if (itemId === 'magic_scroll') {
      if (this.inventory.magicScrolls + count > 9999) return false;
      this.inventory.gold -= price;
      this.inventory.magicScrolls += count;
    } else if (itemId === 'transform_scroll') {
      if (this.inventory.transformScrolls + count > 9999) return false;
      this.inventory.gold -= price;
      this.inventory.transformScrolls += count;
    } else if (itemId === 'dungeon_ticket') {
      if (this.inventory.dungeonTickets + count > 999) return false;
      this.inventory.gold -= price;
      this.inventory.dungeonTickets += count;
    } else if (itemId === 'ancient_key') {
      if (this.inventory.ancientKeys + count > 9999) return false;
      this.inventory.gold -= price;
      this.inventory.ancientKeys += count;
    } else {
      if (this.inventory.miningGloves + count > 999) return false;
      this.inventory.gold -= price;
      this.inventory.miningGloves += count;
      if (this.inventory.miningGloveDurability <= 0 && this.inventory.miningGloves > 0) {
        this.inventory.miningGloves -= 1;
        this.inventory.miningGloveDurability = 100;
      }
    }
    this.sound.playCrystalHit();
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return true;
  }

  public buyCashWarpScrollBundle(): { ok: boolean; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    const bundleQty = 100;
    const priceCash = 50;
    const curCash = this.inventory.cash ?? 0;
    if (curCash < priceCash) {
      return { ok: false, message: `Cash ไม่เพียงพอ (ต้องการ ${priceCash} Cash)` };
    }
    if (this.inventory.magicScrolls + bundleQty > 9999) {
      return { ok: false, message: 'จำนวนคำภีวาปในกระเป๋าเต็มขีดจำกัด (9,999 ใบ)' };
    }
    this.inventory.cash = curCash - priceCash;
    this.inventory.magicScrolls += bundleQty;
    this.onAccountCashChanged?.(this.inventory.cash);
    this.sound.playCrystalHit();
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      message: `ซื้อ คำภีวาป x${bundleQty} สำเร็จ (-${priceCash} Cash)`,
    };
  }

  public consumeWarpScrollForDestination(): boolean {
    if (this.inventory.magicScrolls <= 0 || this.portalTransitioning || this.isPlayerDead) {
      return false;
    }
    this.inventory.magicScrolls--;
    this.sound.playTransform(false);
    this.world.spawnSlamShockwave(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
      0xa855f7,
    );
    this.world.spawnPunchSparks(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
      _scratchUp,
      26,
      0xc084fc,
    );
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return true;
  }

  public buyShopGear(
    tier: ArmorSetTier,
    target: GearPieceSlot | 'full_set',
  ): { ok: boolean; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    if (!SHOP_EQUIPMENT_TIERS.includes(tier)) {
      return { ok: false, message: 'อุปกรณ์ระดับนี้ไม่มีวางขายในร้าน (ต้องล่าจากมอนสเตอร์)' };
    }

    if (target === 'full_set') {
      const def = BAG_ITEM_DEFS[makeFullSetBagItemId(tier)];
      const price = def?.buyGold ?? 999999;
      if (this.inventory.gold < price) {
        return { ok: false, message: `ทองไม่พอ (ต้องการ ${price.toLocaleString()} G)` };
      }
      if ((this.inventory.setCounts[tier] ?? 0) >= 999) {
        return { ok: false, message: 'จำนวนในกระเป๋าเต็มแล้ว' };
      }
      this.inventory.gold -= price;
      this.inventory.setCounts[tier] = Math.min(999, (this.inventory.setCounts[tier] ?? 0) + 1);
      for (const p of GEAR_PIECE_ORDER) {
        this.addGearItemToInventory(tier, p, 0, undefined, 1);
      }
      this.sound.playDivineImpact();
      this.sendImmediatePlayerState();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return { ok: true, message: `ซื้อ ${def?.nameTh ?? ARMOR_SET_DEFS[tier].nameTh} สำเร็จ!` };
    }

    const pieceItemId = makeGearPieceItemId(tier, target);
    const def = BAG_ITEM_DEFS[pieceItemId];
    const price = def?.buyGold ?? 999999;
    if (this.inventory.gold < price) {
      return { ok: false, message: `ทองไม่พอ (ต้องการ ${price.toLocaleString()} G)` };
    }
    const curCount = this.inventory.pieceCounts[tier]?.[target] ?? 0;
    if (curCount >= 999) {
      return { ok: false, message: 'จำนวนในกระเป๋าเต็มแล้ว' };
    }
    this.inventory.gold -= price;
    this.addGearItemToInventory(tier, target, 0, undefined, 1);
    this.sound.playCrystalHit();
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return { ok: true, message: `ซื้อ ${def?.nameTh ?? PIECE_SLOT_LABEL_TH[target]} สำเร็จ!` };
  }

  public buyCashShopItem(
    potionId: CashPotionId,
    mode: 'single' | 'bundle',
  ): { ok: boolean; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    const def = CASH_POTION_DEFS[potionId];
    const qty = mode === 'bundle' ? def.bundleQty : 1;
    const priceCash = mode === 'bundle' ? def.bundleCash : def.unitCash;
    const curCash = this.inventory.cash ?? 0;
    if (curCash < priceCash) {
      return { ok: false, message: `Cash ไม่เพียงพอ (ต้องการ ${priceCash.toLocaleString()} Cash)` };
    }
    const nextPotions = { ...(this.inventory.cashPotions ?? createEmptyCashPotionsRecord()) };
    const curCount = nextPotions[potionId] ?? 0;
    if (curCount + qty > 999) {
      return { ok: false, message: 'จำนวนยาในกระเป๋าเต็มขีดจำกัด (999 ขวด)' };
    }
    this.inventory.cash = curCash - priceCash;
    nextPotions[potionId] = curCount + qty;
    this.inventory.cashPotions = nextPotions;
    this.onAccountCashChanged?.(this.inventory.cash);
    this.sound.playCrystalHit();
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      message: `ซื้อ ${def.nameTh} x${qty} สำเร็จ (-${priceCash.toLocaleString()} Cash)`,
    };
  }

  public buyCashUtilityScroll(scrollId: UtilityScrollId): { ok: boolean; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    const def = UTILITY_SCROLL_DEFS[scrollId];
    if (!def || def.shop !== 'cash' || !def.buyCash) {
      return { ok: false, message: 'ไอเทมนี้ไม่ได้วางขายในร้านค้า Cash' };
    }
    const curCash = this.inventory.cash ?? 0;
    if (curCash < def.buyCash) {
      return { ok: false, message: `Cash ไม่เพียงพอ (ต้องการ ${def.buyCash.toLocaleString()} Cash)` };
    }
    const nextScrolls = { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) };
    const curCount = nextScrolls[scrollId] ?? 0;
    if (curCount + def.bundleQty > def.maxStack) {
      return { ok: false, message: `จำนวน ${def.nameTh} ในกระเป๋าเต็มขีดจำกัดแล้ว` };
    }
    this.inventory.cash = curCash - def.buyCash;
    nextScrolls[scrollId] = curCount + def.bundleQty;
    this.inventory.utilityScrolls = nextScrolls;
    this.onAccountCashChanged?.(this.inventory.cash);
    this.sound.playCrystalHit();
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      message: `ซื้อ ${def.nameTh} x${def.bundleQty} สำเร็จ (-${def.buyCash.toLocaleString()} Cash)`,
    };
  }

  public buyGeneralUtilityScroll(
    scrollId: 'location_save_scroll' | 'location_warp_scroll',
    count = 1,
  ): { ok: boolean; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    const def = UTILITY_SCROLL_DEFS[scrollId];
    const qty = Math.max(1, Math.min(99, Math.round(count)));
    const price = (def.buyGold ?? 1000) * qty;
    if (this.inventory.gold < price) {
      return { ok: false, message: `เหรียญทองไม่เพียงพอ (ต้องการ ${price.toLocaleString()} ทอง)` };
    }
    const nextScrolls = { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) };
    const curCount = nextScrolls[scrollId] ?? 0;
    if (curCount + qty > def.maxStack) {
      return { ok: false, message: `จำนวน ${def.nameTh} ในกระเป๋าเต็มขีดจำกัดแล้ว` };
    }
    this.inventory.gold -= price;
    nextScrolls[scrollId] = curCount + qty;
    this.inventory.utilityScrolls = nextScrolls;
    this.sound.playCrystalHit();
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      message: `ซื้อ ${def.nameTh} x${qty} สำเร็จ (-${price.toLocaleString()} ทอง)`,
    };
  }

  public useOptionResetScroll(
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    gearUid?: string,
  ): { ok: boolean; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    const nextScrolls = { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) };
    if ((nextScrolls.option_reset_scroll ?? 0) <= 0) {
      return { ok: false, message: 'ไม่มีใบรีออฟชั่นในกระเป๋า' };
    }
    if (!this.inventory.gearItems) this.reconcileCurrentInventoryGear();
    const items = this.inventory.gearItems ?? [];
    const target = gearUid
      ? items.find((g) => g.id === gearUid && g.tier === tier && g.piece === piece && g.count > 0)
      : items.find((g) => g.tier === tier && g.piece === piece && g.count > 0 && g.specialOptions && g.specialOptions.length > 0);
    if (!target) {
      return { ok: false, message: 'ไม่พบอุปกรณ์ที่เลือกในกระเป๋า' };
    }
    if (!target.specialOptions || target.specialOptions.length === 0) {
      return { ok: false, message: 'อุปกรณ์นี้ยังไม่มีออฟชั่นให้รีเซ็ต' };
    }

    const eqId = this.inventory.equippedGearIds?.[piece];
    const wasEquipped = eqId === target.id;
    let workingItem = target;
    if (target.count > 1) {
      target.count -= 1;
      const splitPiece: GearPieceInstance = {
        id: createGearInstanceId('opt_rst'),
        tier: target.tier,
        piece: target.piece,
        upgradeLevel: target.upgradeLevel,
        specialOptions: cloneGearSpecialOptionsList(target.specialOptions),
        count: 1,
        ...(typeof target.expiresAt === 'number' && target.expiresAt > 0 ? { expiresAt: target.expiresAt } : {}),
      };
      items.push(splitPiece);
      if (wasEquipped) {
        if (!this.inventory.equippedGearIds) this.inventory.equippedGearIds = {};
        this.inventory.equippedGearIds[piece] = splitPiece.id;
      }
      workingItem = splitPiece;
    }

    const prevMaxHp = this.getPlayerStats().maxHp;
    delete workingItem.specialOptions;
    nextScrolls.option_reset_scroll = Math.max(0, nextScrolls.option_reset_scroll - 1);
    this.inventory.utilityScrolls = nextScrolls;
    this.reconcileCurrentInventoryGear();
    const nextMaxHp = this.getPlayerStats().maxHp;
    if (this.playerHp > nextMaxHp) this.playerHp = nextMaxHp;
    else if (nextMaxHp > prevMaxHp) this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));

    const label = `${PIECE_SLOT_LABEL_TH[piece]} (${ARMOR_SET_DEFS[tier].shortName})`;
    this.sound.playDivineImpact();
    this.pushSystemChatMessage(`ใช้ใบรีออฟชั่นล้างค่าออฟชั่นของ ${label} เรียบร้อยแล้ว สามารถนำไปไขพลังใหม่ได้`);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      message: `ล้างออฟชั่นของ ${label} สำเร็จ! สามารถนำไปไขพลังใหม่ได้ที่ช่างตีเหล็ก`,
    };
  }

  public useStatResetScroll(): { ok: boolean; refundedPoints: number; message: string } {
    if (this.activeTrade) {
      return { ok: false, refundedPoints: 0, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    const nextScrolls = { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) };
    if ((nextScrolls.stat_reset_scroll ?? 0) <= 0) {
      return { ok: false, refundedPoints: 0, message: 'ไม่มีใบรีสเตตัสในกระเป๋า' };
    }
    const spent =
      this.allocatedStats.str +
      this.allocatedStats.agi +
      this.allocatedStats.int +
      this.allocatedStats.vit;
    if (spent <= 0) {
      return { ok: false, refundedPoints: 0, message: 'ยังไม่มีแต้มสเตตัสที่ถูกอัพไว้' };
    }
    nextScrolls.stat_reset_scroll = Math.max(0, nextScrolls.stat_reset_scroll - 1);
    this.inventory.utilityScrolls = nextScrolls;
    this.allocatedStats = { ...DEFAULT_ALLOCATED_STATS };
    const nextStats = this.getPlayerStats();
    this.character?.setAttackSpeedMultiplier(nextStats.attackSpeedMult);
    if (this.playerHp > nextStats.maxHp) this.playerHp = nextStats.maxHp;
    this.sound.playDivineImpact();
    this.pushSystemChatMessage(`ใช้ใบรีสเตตัสสำเร็จ! คืนแต้มสเตตัสทั้งหมด +${spent} แต้ม`);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      refundedPoints: spent,
      message: `รีเซ็ตสเตตัสทั้งหมดสำเร็จ! ได้รับคืน +${spent} แต้ม`,
    };
  }

  public saveCurrentLocation(
    name: string,
    overwriteId?: string,
  ): { ok: boolean; entry?: SavedLocationEntry; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    if (this.portalTransitioning || this.isPlayerDead) {
      return { ok: false, message: 'ไม่สามารถบันทึกตำแหน่งได้ในขณะนี้' };
    }
    if (this.mapData.biome === 'demon_dungeon') {
      return { ok: false, message: 'ไม่สามารถบันทึกตำแหน่งภายในดันเจี้ยนได้' };
    }
    const nextScrolls = { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) };
    if ((nextScrolls.location_save_scroll ?? 0) <= 0) {
      return { ok: false, message: 'ไม่มีใบบันทึกตำแหน่งจุดในกระเป๋า' };
    }
    const list = [...(this.inventory.savedLocations ?? [])];
    const cleanName = (name.trim() || this.mapData.name || 'จุดบันทึก').slice(0, 48);
    const entry: SavedLocationEntry = {
      id: overwriteId && list.some((l) => l.id === overwriteId) ? overwriteId : `loc_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: cleanName,
      mapId: this.mapData.mapId,
      mapNameTh: this.mapData.name,
      x: Math.round(this.charPos.x * 100) / 100,
      y: Math.round(this.charPos.y * 100) / 100,
      z: Math.round(this.charPos.z * 100) / 100,
      savedAt: Date.now(),
    };

    if (overwriteId) {
      const idx = list.findIndex((l) => l.id === overwriteId);
      if (idx === -1) {
        return { ok: false, message: 'ไม่พบจุดบันทึกที่ต้องการเซฟทับ' };
      }
      list[idx] = entry;
    } else {
      if (list.length >= MAX_SAVED_LOCATIONS) {
        return { ok: false, message: `บันทึกได้สูงสุด ${MAX_SAVED_LOCATIONS} จุด กรุณาลบหรือเซฟทับจุดเดิม` };
      }
      list.push(entry);
    }

    nextScrolls.location_save_scroll = Math.max(0, nextScrolls.location_save_scroll - 1);
    this.inventory.utilityScrolls = nextScrolls;
    this.inventory.savedLocations = list;
    this.sound.playCrystalHit();
    this.pushSystemChatMessage(`บันทึกตำแหน่ง "${entry.name}" (${entry.mapNameTh}) เรียบร้อยแล้ว`);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      entry,
      message: overwriteId ? `เซฟทับจุด "${entry.name}" สำเร็จ!` : `บันทึกตำแหน่ง "${entry.name}" สำเร็จ!`,
    };
  }

  public deleteSavedLocation(locationId: string): { ok: boolean; message: string } {
    const list = [...(this.inventory.savedLocations ?? [])];
    const target = list.find((l) => l.id === locationId);
    if (!target) {
      return { ok: false, message: 'ไม่พบจุดบันทึกที่ต้องการลบ' };
    }
    this.inventory.savedLocations = list.filter((l) => l.id !== locationId);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return { ok: true, message: `ลบจุดบันทึก "${target.name}" เรียบร้อยแล้ว` };
  }

  public consumeLocationWarpScroll(locationId: string): { ok: boolean; target?: SavedLocationEntry; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    if (this.portalTransitioning || this.isPlayerDead) {
      return { ok: false, message: 'ไม่สามารถเคลื่อนย้ายได้ในขณะนี้' };
    }
    const nextScrolls = { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) };
    if ((nextScrolls.location_warp_scroll ?? 0) <= 0) {
      return { ok: false, message: 'ไม่มีใบเคลื่อนย้ายไปยังจุดบันทึกในกระเป๋า' };
    }
    const target = (this.inventory.savedLocations ?? []).find((l) => l.id === locationId);
    if (!target) {
      return { ok: false, message: 'ไม่พบจุดบันทึกปลายทาง' };
    }
    nextScrolls.location_warp_scroll = Math.max(0, nextScrolls.location_warp_scroll - 1);
    this.inventory.utilityScrolls = nextScrolls;
    this.sound.playTransform(false);
    this.world.spawnSlamShockwave(_scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z), 0x38bdf8);
    this.world.spawnPunchSparks(_scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z), _scratchUp, 26, 0x7dd3fc);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return { ok: true, target, message: `กำลังเคลื่อนย้ายไปยัง "${target.name}"...` };
  }

  public teleportSameMapTo(x: number, z: number): void {
    const gy = this.world.surfaceHeightAt(x, z, this.charPos.y + 1.5);
    this.charPos.set(x, gy, z);
    if (this.character) {
      this.character.group.position.copy(this.charPos);
    }
    this.world.spawnSlamShockwave(_scratchOrigin.set(x, gy + 0.12, z), 0x38bdf8);
    this.world.spawnPunchSparks(_scratchOrigin.set(x, gy + 1.2, z), _scratchUp, 28, 0x7dd3fc);
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  public sealGearOptionsToScroll(
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    gearUid?: string,
  ): { ok: boolean; sealed?: SealedOptionScrollEntry; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    const nextScrolls = { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) };
    if ((nextScrolls.option_seal_scroll ?? 0) <= 0) {
      return { ok: false, message: 'ไม่มีใบกักออฟชั่นเปล่าในกระเป๋า' };
    }
    if (!this.inventory.gearItems) this.reconcileCurrentInventoryGear();
    const items = this.inventory.gearItems ?? [];
    const target = gearUid
      ? items.find((g) => g.id === gearUid && g.tier === tier && g.piece === piece && g.count > 0)
      : items.find((g) => g.tier === tier && g.piece === piece && g.count > 0 && g.specialOptions && g.specialOptions.length > 0);
    if (!target) {
      return { ok: false, message: 'ไม่พบอุปกรณ์ที่ต้องการกักออฟชั่น' };
    }
    if (!target.specialOptions || target.specialOptions.length === 0) {
      return { ok: false, message: 'อุปกรณ์นี้ไม่มีออฟชั่นให้กัก' };
    }

    const eqId = this.inventory.equippedGearIds?.[piece];
    const wasEquipped = eqId === target.id;
    let workingItem = target;
    if (target.count > 1) {
      target.count -= 1;
      const splitPiece: GearPieceInstance = {
        id: createGearInstanceId('seal_src'),
        tier: target.tier,
        piece: target.piece,
        upgradeLevel: target.upgradeLevel,
        specialOptions: cloneGearSpecialOptionsList(target.specialOptions),
        count: 1,
        ...(typeof target.expiresAt === 'number' && target.expiresAt > 0 ? { expiresAt: target.expiresAt } : {}),
      };
      items.push(splitPiece);
      if (wasEquipped) {
        if (!this.inventory.equippedGearIds) this.inventory.equippedGearIds = {};
        this.inventory.equippedGearIds[piece] = splitPiece.id;
      }
      workingItem = splitPiece;
    }

    const clonedOptions = cloneGearSpecialOptionsList(workingItem.specialOptions) ?? [];
    const reqLv = ARMOR_SET_DEFS[tier].requiredLevel;
    const sealedEntry: SealedOptionScrollEntry = {
      id: `sealed_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      sourceTier: tier,
      sourcePiece: piece,
      requiredLevel: reqLv,
      sourceNameTh: `${PIECE_SLOT_LABEL_TH[piece]} (${ARMOR_SET_DEFS[tier].shortName})`,
      options: clonedOptions,
      sealedAt: Date.now(),
    };

    const prevMaxHp = this.getPlayerStats().maxHp;
    delete workingItem.specialOptions;
    nextScrolls.option_seal_scroll = Math.max(0, nextScrolls.option_seal_scroll - 1);
    this.inventory.utilityScrolls = nextScrolls;
    this.inventory.sealedOptionScrolls = [...(this.inventory.sealedOptionScrolls ?? []), sealedEntry];
    this.reconcileCurrentInventoryGear();
    const nextMaxHp = this.getPlayerStats().maxHp;
    if (this.playerHp > nextMaxHp) this.playerHp = nextMaxHp;
    else if (nextMaxHp > prevMaxHp) this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));

    this.sound.playTransform(true);
    this.pushSystemChatMessage(`กักออฟชั่น ${clonedOptions.length} แถวจาก ${sealedEntry.sourceNameTh} (Lv.${reqLv}) ลงใบกักออฟชั่นแล้ว`);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      sealed: sealedEntry,
      message: `กักออฟชั่น ${clonedOptions.length} แถว (Lv.${reqLv}) สำเร็จ! คลิกใบกักในกระเป๋าเพื่อนำไปใส่อุปกรณ์ระดับเดียวกัน`,
    };
  }

  public applySealedOptionsScroll(
    sealedScrollId: string,
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    gearUid?: string,
  ): { ok: boolean; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    const sealedList = [...(this.inventory.sealedOptionScrolls ?? [])];
    const sealedIdx = sealedList.findIndex((s) => s.id === sealedScrollId);
    if (sealedIdx === -1) {
      return { ok: false, message: 'ไม่พบใบกักออฟชั่นที่เลือก' };
    }
    const sealed = sealedList[sealedIdx];
    const targetReqLv = ARMOR_SET_DEFS[tier].requiredLevel;
    if (targetReqLv !== sealed.requiredLevel) {
      return {
        ok: false,
        message: `สามารถใส่ได้เฉพาะอุปกรณ์ระดับ Lv.${sealed.requiredLevel} เท่านั้น (อุปกรณ์ที่เลือกเป็น Lv.${targetReqLv})`,
      };
    }
    if (!this.inventory.gearItems) this.reconcileCurrentInventoryGear();
    const items = this.inventory.gearItems ?? [];
    const target = gearUid
      ? items.find((g) => g.id === gearUid && g.tier === tier && g.piece === piece && g.count > 0)
      : items.find((g) => g.tier === tier && g.piece === piece && g.count > 0);
    if (!target) {
      return { ok: false, message: 'ไม่พบอุปกรณ์ปลายทางในกระเป๋า' };
    }

    const eqId = this.inventory.equippedGearIds?.[piece];
    const wasEquipped = eqId === target.id;
    let workingItem = target;
    if (target.count > 1) {
      target.count -= 1;
      const splitPiece: GearPieceInstance = {
        id: createGearInstanceId('seal_dst'),
        tier: target.tier,
        piece: target.piece,
        upgradeLevel: target.upgradeLevel,
        count: 1,
        ...(typeof target.expiresAt === 'number' && target.expiresAt > 0 ? { expiresAt: target.expiresAt } : {}),
      };
      items.push(splitPiece);
      if (wasEquipped) {
        if (!this.inventory.equippedGearIds) this.inventory.equippedGearIds = {};
        this.inventory.equippedGearIds[piece] = splitPiece.id;
      }
      workingItem = splitPiece;
    }

    const prevMaxHp = this.getPlayerStats().maxHp;
    workingItem.specialOptions = cloneGearSpecialOptionsList(sealed.options);
    sealedList.splice(sealedIdx, 1);
    this.inventory.sealedOptionScrolls = sealedList;
    this.reconcileCurrentInventoryGear();
    const nextMaxHp = this.getPlayerStats().maxHp;
    if (nextMaxHp > prevMaxHp) this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    else if (this.playerHp > nextMaxHp) this.playerHp = nextMaxHp;

    const targetLabel = `${PIECE_SLOT_LABEL_TH[piece]} (${ARMOR_SET_DEFS[tier].shortName})`;
    this.sound.playDivineImpact();
    this.pushSystemChatMessage(`ถ่ายโอนออฟชั่น ${sealed.options.length} แถวใส่ ${targetLabel} เรียบร้อยแล้ว!`);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      message: `ใส่ออฟชั่น ${sealed.options.length} แถวลงใน ${targetLabel} สำเร็จ!`,
    };
  }

  public autoEquipBestGear(): { ok: boolean; equippedCount: number; message: string } {
    if (this.activeTrade) {
      return { ok: false, equippedCount: 0, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อน' };
    }
    if (!this.inventory.gearItems || this.inventory.gearItems.length === 0) {
      return { ok: false, equippedCount: 0, message: 'ไม่มีอุปกรณ์อื่นในกระเป๋าสำหรับสวมใส่อัตโนมัติ' };
    }
    const now = Date.now();
    const classWeapon = getClassPrimaryWeaponSlot(this.characterClass);
    const slots: GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', classWeapon];
    let equippedCount = 0;

    for (const slot of slots) {
      const candidates = this.inventory.gearItems.filter(
        (g) => g.piece === slot && g.count > 0 && !isGearItemExpired(g, now),
      );
      if (candidates.length === 0) continue;

      let bestCandidate: GearPieceInstance | null = null;
      let bestDelta = 0;

      for (const cand of candidates) {
        const reqLv = ARMOR_SET_DEFS[cand.tier]?.requiredLevel ?? 1;
        if (this.playerLevel < reqLv) continue;
        if (this.inventory.equippedGearIds?.[slot] === cand.id) continue;

        const cmp = compareGearPieceToEquipped({
          tier: cand.tier,
          piece: slot,
          upgradeLevel: cand.upgradeLevel,
          specialOptions: cand.specialOptions,
          equippedGear: this.equippedGear,
          gearItems: this.inventory.gearItems,
          equippedGearIds: this.inventory.equippedGearIds,
          gearUpgradeLevels: this.inventory.gearUpgradeLevels,
          gearSpecialOptions: this.inventory.gearSpecialOptions,
        });
        if ((cmp.status === 'better' || cmp.status === 'empty_slot') && cmp.powerScoreDiff > bestDelta) {
          bestDelta = cmp.powerScoreDiff;
          bestCandidate = cand;
        }
      }

      if (bestCandidate) {
        const res = this.equipGearPiece(slot, bestCandidate.tier, bestCandidate.id);
        if (res.ok) equippedCount++;
      }
    }

    if (equippedCount > 0) {
      return {
        ok: true,
        equippedCount,
        message: `สวมใส่อุปกรณ์ที่ดีที่สุดอัตโนมัติสำเร็จ ${equippedCount} ชิ้น`,
      };
    }
    return {
      ok: false,
      equippedCount: 0,
      message: 'อุปกรณ์ที่สวมใส่อยู่แข็งแกร่งที่สุดในกระเป๋าแล้ว',
    };
  }

  public sellInventoryItem(itemId: BagItemId, sellAll = false, gearUid?: string, quantity?: number): boolean {
    if (this.activeTrade) {
      this.showSocialToast(false, 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ');
      return false;
    }
    const unitGold = BAG_ITEM_DEFS[itemId]?.sellGold ?? 0;
    if (unitGold <= 0) return false;
    const requestedQty =
      typeof quantity === 'number' && Number.isFinite(quantity) && quantity >= 1
        ? Math.floor(quantity)
        : null;

    const parsedPiece = parseGearPieceItemId(itemId);
    if (parsedPiece) {
      if (!this.inventory.gearItems) {
        this.reconcileCurrentInventoryGear();
      }
      const items = this.inventory.gearItems ?? [];
      const eqId = this.inventory.equippedGearIds?.[parsedPiece.piece];
      if (gearUid) {
        const target = items.find(
          (g) =>
            g.id === gearUid &&
            g.tier === parsedPiece.tier &&
            g.piece === parsedPiece.piece &&
            g.count > 0,
        );
        if (!target || target.id === eqId) return false;
        const qty = sellAll
          ? target.count
          : requestedQty !== null
            ? Math.min(target.count, requestedQty)
            : 1;
        target.count -= qty;
        this.inventory.gearItems = items.filter((g) => g.count > 0);
        this.reconcileCurrentInventoryGear();
        this.inventory.gold = Math.min(MAX_GOLD, this.inventory.gold + unitGold * qty);
        this.sound.playCrystalHit();
        this.sendInventorySyncToServer();
        this.emitHudSnapshot();
        return true;
      }

      const sellableStacks = items
        .filter(
          (g) =>
            g.id !== eqId &&
            g.tier === parsedPiece.tier &&
            g.piece === parsedPiece.piece &&
            g.count > 0,
        )
        .sort((a, b) => {
          if (a.upgradeLevel !== b.upgradeLevel) return a.upgradeLevel - b.upgradeLevel;
          return scoreSpecialOptions(a.specialOptions) - scoreSpecialOptions(b.specialOptions);
        });
      if (sellableStacks.length === 0) return false;
      let soldQty = 0;
      if (sellAll) {
        for (const st of sellableStacks) {
          soldQty += st.count;
          st.count = 0;
        }
      } else {
        let toSell = requestedQty ?? 1;
        for (const st of sellableStacks) {
          if (toSell <= 0) break;
          const take = Math.min(st.count, toSell);
          st.count -= take;
          soldQty += take;
          toSell -= take;
        }
      }
      this.inventory.gearItems = items.filter((g) => g.count > 0);
      this.reconcileCurrentInventoryGear();
      this.inventory.gold = Math.min(MAX_GOLD, this.inventory.gold + unitGold * soldQty);
      this.sound.playCrystalHit();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return true;
    }

    const setTier = itemId.startsWith('set_') ? BAG_ITEM_DEFS[itemId]?.setTier : undefined;
    if (setTier) {
      const owned = this.inventory.setCounts[setTier] ?? 0;
      const minKeep = setTier === 'lv1' ? 1 : 0;
      const sellable = owned - minKeep;
      if (sellable <= 0) return false;
      const qty = sellAll
        ? sellable
        : requestedQty !== null
          ? Math.min(sellable, requestedQty)
          : 1;
      this.inventory.setCounts[setTier] = owned - qty;
      this.inventory.gold = Math.min(MAX_GOLD, this.inventory.gold + unitGold * qty);
      this.sound.playCrystalHit();
      this.sendInventorySyncToServer();
      this.emitHudSnapshot();
      return true;
    }

    if (
      itemId !== 'exp_potion' &&
      itemId !== 'ancient_key' &&
      itemId !== 'magic_scroll' &&
      itemId !== 'mana_shard' &&
      itemId !== 'beast_trophy' &&
      itemId !== 'boss_core'
    ) {
      return false;
    }
    const key =
      itemId === 'exp_potion'
        ? 'expPotions'
        : itemId === 'ancient_key'
          ? 'ancientKeys'
          : itemId === 'magic_scroll'
            ? 'magicScrolls'
            : itemId === 'mana_shard'
              ? 'manaShards'
              : itemId === 'beast_trophy'
                ? 'beastTrophies'
                : 'bossCores';
    const owned = this.inventory[key];

    if (owned <= 0) return false;
    const qty = sellAll
      ? owned
      : requestedQty !== null
        ? Math.min(owned, requestedQty)
        : 1;
    this.inventory[key] = owned - qty;
    this.inventory.gold = Math.min(MAX_GOLD, this.inventory.gold + unitGold * qty);
    this.sound.playCrystalHit();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return true;
  }

  public sellInventoryItemsBatch(
    requests: ReadonlyArray<{
      itemId: BagItemId;
      gearUid?: string;
      quantity?: number;
      sellAll?: boolean;
    }>,
  ): { ok: boolean; soldItems: number; soldQty: number; totalGold: number } {
    if (this.activeTrade) {
      this.showSocialToast(false, 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ');
      return { ok: false, soldItems: 0, soldQty: 0, totalGold: 0 };
    }
    if (requests.length === 0) {
      return { ok: false, soldItems: 0, soldQty: 0, totalGold: 0 };
    }

    if (!this.inventory.gearItems) {
      this.reconcileCurrentInventoryGear();
    }
    const items = this.inventory.gearItems ?? [];
    const eqIds = this.inventory.equippedGearIds;

    let soldItems = 0;
    let soldQty = 0;
    let totalGold = 0;

    for (const req of requests) {
      const unitGold = BAG_ITEM_DEFS[req.itemId]?.sellGold ?? 0;
      if (unitGold <= 0) continue;
      const requestedQty =
        typeof req.quantity === 'number' && Number.isFinite(req.quantity) && req.quantity >= 1
          ? Math.floor(req.quantity)
          : null;

      const parsedPiece = parseGearPieceItemId(req.itemId);
      if (parsedPiece) {
        const eqId = eqIds?.[parsedPiece.piece];
        if (req.gearUid) {
          const target = items.find(
            (g) =>
              g.id === req.gearUid &&
              g.tier === parsedPiece.tier &&
              g.piece === parsedPiece.piece &&
              g.count > 0,
          );
          if (!target || target.id === eqId) continue;
          const qty = req.sellAll
            ? target.count
            : requestedQty !== null
              ? Math.min(target.count, requestedQty)
              : 1;
          if (qty <= 0) continue;
          target.count -= qty;
          soldItems += 1;
          soldQty += qty;
          totalGold += unitGold * qty;
          continue;
        }

        const sellableStacks = items
          .filter(
            (g) =>
              g.id !== eqId &&
              g.tier === parsedPiece.tier &&
              g.piece === parsedPiece.piece &&
              g.count > 0,
          )
          .sort((a, b) => {
            if (a.upgradeLevel !== b.upgradeLevel) return a.upgradeLevel - b.upgradeLevel;
            return scoreSpecialOptions(a.specialOptions) - scoreSpecialOptions(b.specialOptions);
          });
        if (sellableStacks.length === 0) continue;
        let lineSold = 0;
        if (req.sellAll) {
          for (const st of sellableStacks) {
            lineSold += st.count;
            st.count = 0;
          }
        } else {
          let toSell = requestedQty ?? 1;
          for (const st of sellableStacks) {
            if (toSell <= 0) break;
            const take = Math.min(st.count, toSell);
            st.count -= take;
            lineSold += take;
            toSell -= take;
          }
        }
        if (lineSold > 0) {
          soldItems += 1;
          soldQty += lineSold;
          totalGold += unitGold * lineSold;
        }
        continue;
      }

      const setTier = req.itemId.startsWith('set_') ? BAG_ITEM_DEFS[req.itemId]?.setTier : undefined;
      if (setTier) {
        const owned = this.inventory.setCounts[setTier] ?? 0;
        const minKeep = setTier === 'lv1' ? 1 : 0;
        const sellable = owned - minKeep;
        if (sellable <= 0) continue;
        const qty = req.sellAll
          ? sellable
          : requestedQty !== null
            ? Math.min(sellable, requestedQty)
            : 1;
        if (qty <= 0) continue;
        this.inventory.setCounts[setTier] = owned - qty;
        soldItems += 1;
        soldQty += qty;
        totalGold += unitGold * qty;
        continue;
      }

      if (
        req.itemId !== 'exp_potion' &&
        req.itemId !== 'ancient_key' &&
        req.itemId !== 'magic_scroll' &&
        req.itemId !== 'mana_shard' &&
        req.itemId !== 'beast_trophy' &&
        req.itemId !== 'boss_core'
      ) {
        continue;
      }
      const key =
        req.itemId === 'exp_potion'
          ? 'expPotions'
          : req.itemId === 'ancient_key'
            ? 'ancientKeys'
            : req.itemId === 'magic_scroll'
              ? 'magicScrolls'
              : req.itemId === 'mana_shard'
                ? 'manaShards'
                : req.itemId === 'beast_trophy'
                  ? 'beastTrophies'
                  : 'bossCores';
      const owned = this.inventory[key];
      if (owned <= 0) continue;
      const qty = req.sellAll
        ? owned
        : requestedQty !== null
          ? Math.min(owned, requestedQty)
          : 1;
      if (qty <= 0) continue;
      this.inventory[key] = owned - qty;
      soldItems += 1;
      soldQty += qty;
      totalGold += unitGold * qty;
    }

    if (soldQty <= 0) {
      return { ok: false, soldItems: 0, soldQty: 0, totalGold: 0 };
    }

    this.inventory.gearItems = items.filter((g) => g.count > 0);
    this.reconcileCurrentInventoryGear();
    this.inventory.gold = Math.min(MAX_GOLD, this.inventory.gold + totalGold);
    this.sound.playCrystalHit();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return { ok: true, soldItems, soldQty, totalGold };
  }

  private getActivePvpTarget() {
    if (!this.pvpState.active || !this.pvpState.opponentId || (this.pvpState.prepRemainingSec ?? 0) > 0) return null;
    const info = this.remotePlayers?.getPlayerHitTargetInfo(this.pvpState.opponentId) ?? null;
    if (!info || info.hp <= 0) return null;
    if (Math.abs(info.position.y - this.charPos.y) > 6.5) return null;
    return info;
  }

  private damagePvpOpponent(
    playerId: string,
    rawSkillDamage: number,
    hitDir: THREE.Vector3,
    sourceKind: 'bow' | 'melee' | 'skill' = 'melee',
    sparkTint = 0xfef08a,
  ): void {
    if (!this.pvpState.active || this.pvpState.opponentId !== playerId || (this.pvpState.prepRemainingSec ?? 0) > 0) {
      return;
    }
    const targetInfo = this.remotePlayers?.getPlayerHitTargetInfo(playerId);
    if (!targetInfo || targetInfo.hp <= 0) return;

    const stats = this.getPlayerStats();
    const skillRatio = Math.max(0.35, rawSkillDamage / 36);
    const estDef = Math.round(12 + targetInfo.level * 1.8);
    const estDodge = Math.round(34 + (targetInfo.level - 1) * 6.5);
    const comboMods = this.getActiveComboDamageModifiers();
    const { damage: rawDmg, isCrit, isMiss } = calculatePlayerDamage(
      stats,
      skillRatio,
      targetInfo.level,
      estDef,
      sourceKind === 'skill',
      {
        targetDodge: estDodge,
        accuracyBonusPct: comboMods.accuracyBonusPct,
        damageBonusPct: comboMods.damageBonusPct,
      },
    );
    this.lastHitSourceKind = sourceKind;

    _scratchOrigin.set(
      targetInfo.position.x,
      targetInfo.position.y + targetInfo.hpBarHeight * 0.52,
      targetInfo.position.z,
    );
    if (isMiss) {
      this.pushDamagePopup(_scratchOrigin, 0, false, false, true);
      return;
    }
    const damage = Math.max(8, Math.round(rawDmg * 0.38));
    this.pushDamagePopup(_scratchOrigin, damage, isCrit, false);
    this.world.spawnPunchSparks(_scratchOrigin, hitDir, isCrit ? 26 : 18, isCrit ? 0xfef08a : sparkTint);
    const hitPan = this.computeStereoPan(targetInfo.position.x, targetInfo.position.z);
    this.playMonsterHitSfx(false, isCrit, false, sourceKind, undefined, hitPan);

    if (this.wsConnected && this.pvpState.matchId) {
      this.mpClient.send({
        type: 'pvp_hit',
        matchId: this.pvpState.matchId,
        targetId: playerId,
        damage,
        isCrit,
      });
    }
  }

  private applySkillAreaDamage(
    center: THREE.Vector3,
    radius: number,
    damage: number,
    sparkTint = 0x7dd3fc,
    sparkCount = 24,
    bounds?: { maxRangeFromPlayer?: number; facingDir?: THREE.Vector3; minForwardDot?: number },
  ): DemonMonster[] {
    const hitMonsters: DemonMonster[] = [];
    const hitDir = _skillScratch4.set(Math.sin(this.charYaw), 0.25, Math.cos(this.charYaw)).normalize();
    const maxPlayerDist = bounds?.maxRangeFromPlayer;
    const facingDir = bounds?.facingDir;
    const minForwardDot = bounds?.minForwardDot;
    for (const m of this.monsters) {
      if (m.state === 'dead') continue;
      if (!this.isMonsterOnSameFloor(m, center.y)) continue;
      const surfacePad = m.isBoss ? m.stats.bodyRadius * 0.78 : m.stats.bodyRadius * 0.45;
      const dist = Math.hypot(m.position.x - center.x, m.position.z - center.z);
      if (dist > radius + surfacePad) continue;
      const pDx = m.position.x - this.charPos.x;
      const pDz = m.position.z - this.charPos.z;
      const pDist = Math.hypot(pDx, pDz);
      if (maxPlayerDist !== undefined && pDist > maxPlayerDist + surfacePad) continue;
      if (facingDir && minForwardDot !== undefined && pDist > 0.35) {
        const dot = (pDx * facingDir.x + pDz * facingDir.z) / pDist;
        if (dot < minForwardDot) continue;
      }
      hitMonsters.push(m);
      this.damageMonster(m, damage, hitDir, sparkTint, sparkCount, 'skill');
    }
    const pvpT = this.getActivePvpTarget();
    if (pvpT && Math.abs(pvpT.position.y - center.y) <= 5.8) {
      const distP = Math.hypot(pvpT.position.x - center.x, pvpT.position.z - center.z);
      const pDx = pvpT.position.x - this.charPos.x;
      const pDz = pvpT.position.z - this.charPos.z;
      const pDist = Math.hypot(pDx, pDz);
      const withinPlayerRange = maxPlayerDist === undefined || pDist <= maxPlayerDist;
      const withinFacing =
        !facingDir ||
        minForwardDot === undefined ||
        pDist <= 0.35 ||
        (pDx * facingDir.x + pDz * facingDir.z) / pDist >= minForwardDot;
      if (distP <= radius && withinPlayerRange && withinFacing) {
        this.damagePvpOpponent(pvpT.id, damage, hitDir, 'skill', sparkTint);
      }
    }
    if (this.dungeonChest && !this.dungeonChest.isBroken && this.dungeonStatus === 'chest') {
      const distC = Math.hypot(this.dungeonChest.position.x - center.x, this.dungeonChest.position.z - center.z);
      if (distC <= radius + 1.1) {
        this.damageDungeonChest(damage, hitDir, 'skill');
      }
    }
    return hitMonsters;
  }

  public playStormPhoenixVFX(options: PlayStormPhoenixOptions): void {
    this.stormPhoenixVfx?.setQuality(this.settings.quality);
    this.stormPhoenixVfx?.playStormPhoenixVFX(options);
  }

  public playElfLv40Skill(options: PlayElfLv40Options): void {
    this.elfLv40Vfx?.setQuality(this.settings.quality);
    this.elfLv40Vfx?.playElfLv40Skill(options);
  }

  public playArrowRainSkill(options: PlayArrowRainOptions): void {
    this.elfLv35Vfx?.setQuality(this.settings.quality);
    this.elfLv35Vfx?.playArrowRainSkill(options);
  }

  public playMageLv35Skill(options: PlayMageLv35Options): void {
    this.mageLv35Vfx?.setQuality(this.settings.quality);
    this.mageLv35Vfx?.playMageLv35Skill(options);
  }

  public playMageLv40Skill(options: PlayMageLv40Options): void {
    this.mageLv40Vfx?.setQuality(this.settings.quality);
    this.mageLv40Vfx?.playMageLv40Skill(options);
  }

  public playMageLv50Skill(options: PlayMageLv50Options): void {
    this.mageLv50Vfx?.setQuality(this.settings.quality);
    this.mageLv50Vfx?.playMageLv50Skill(options);
  }

  public playKnightSkill35(options: PlayKnightLv35Options): void {
    this.knightLv35Vfx?.setQuality(this.settings.quality);
    this.knightLv35Vfx?.playKnightSkill35(options);
  }

  public playKnightSkill40(options: PlayKnightLv40Options): void {
    this.knightLv40Vfx?.setQuality(this.settings.quality);
    this.knightLv40Vfx?.playKnightSkill40(options);
  }

  public playKnightSkill50(options: PlayKnightLv50Options): void {
    this.knightLv50Vfx?.setQuality(this.settings.quality);
    this.knightLv50Vfx?.playKnightSkill50(options);
  }

  private cancelKnightHighSkills(cancelCharacterPose = true): void {
    const hadActive =
      Boolean(this.knightLv35Vfx?.hasActiveVfx()) ||
      Boolean(this.knightLv40Vfx?.hasActiveVfx()) ||
      Boolean(this.knightLv50Vfx?.hasActiveVfx());
    this.knightLv35Vfx?.cancelAll();
    this.knightLv40Vfx?.cancelAll();
    this.knightLv50Vfx?.cancelAll();
    this.knightLv35IFrameTimer = 0;
    this.knightLv40IFrameTimer = 0;
    this.knightLv50IFrameTimer = 0;
    this.character?.setRightSwordHiddenForSkill(false);
    if (cancelCharacterPose && hadActive) {
      this.character?.cancelActiveSkill();
    }
  }

  public playAssassinSkill35(options: PlayAssassinLv35Options): void {
    this.assassinLv35Vfx?.setQuality(this.settings.quality);
    this.assassinLv35Vfx?.playAssassinSkill35(options);
  }

  public playAssassinSkill40(options: PlayAssassinLv40Options): void {
    this.assassinLv40Vfx?.setQuality(this.settings.quality);
    this.assassinLv40Vfx?.playAssassinSkill40(options);
  }

  public playAssassinSkill50(options: PlayAssassinLv50Options): void {
    this.assassinLv50Vfx?.setQuality(this.settings.quality);
    this.assassinLv50Vfx?.playAssassinSkill50(options);
  }

  private cancelAssassinHighSkills(cancelCharacterPose = true): void {
    const hadActive =
      Boolean(this.assassinLv35Vfx?.hasActiveVfx()) ||
      Boolean(this.assassinLv40Vfx?.hasActiveVfx()) ||
      Boolean(this.assassinLv50Vfx?.hasActiveVfx());
    this.assassinLv35Vfx?.cancelAll();
    this.assassinLv40Vfx?.cancelAll();
    this.assassinLv50Vfx?.cancelAll();
    this.assassinLv35IFrameTimer = 0;
    this.assassinLv40IFrameTimer = 0;
    this.assassinLv50IFrameTimer = 0;
    if (cancelCharacterPose && hadActive) {
      this.character?.cancelActiveSkill();
    }
  }

  private applyAssassinLv35Hit(ev: AssassinLv35HitEvent): void {
    const rawSkillDmg = Math.max(14, Math.round(36 * ev.damageMultiplier));
    const sparkHex = ev.kind === 'lightning_snap' ? 0xa855f7 : ev.isCritical ? 0xfda4af : 0xf43f5e;
    const hitMonsters = this.applySkillAreaDamage(
      ev.center,
      ev.radius,
      rawSkillDmg,
      sparkHex,
      ev.isCritical ? 34 : 22,
      { maxRangeFromPlayer: 7.5 },
    );
    if (ev.kind === 'lightning_snap') {
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(ev.center, this.charYaw, gY, 0x991b1b, 0xa855f7, 2.35, 0.92);
    }
    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.stunSec > 0 && !m.isBoss) {
        m.applyStagger(ev.stunSec);
      }
    }
  }

  private applyAssassinLv40Hit(ev: AssassinLv40HitEvent): void {
    const rawSkillDmg = Math.max(15, Math.round(36 * ev.damageMultiplier));
    const sparkHex = ev.kind === 'implosion_burst' ? 0xfda4af : ev.isCritical ? 0xa855f7 : 0xef4444;
    const hitMonsters = this.applySkillAreaDamage(
      ev.center,
      ev.radius,
      rawSkillDmg,
      sparkHex,
      ev.kind === 'implosion_burst' ? 42 : 24,
      { maxRangeFromPlayer: 9.0 },
    );
    if (ev.kind === 'implosion_burst') {
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(ev.center, this.charYaw, gY, 0x7f1d1d, 0xef4444, 2.85, 1.0);
    }
    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.stunSec > 0 && !m.isBoss) {
        m.applyStagger(ev.stunSec);
      }
    }
  }

  private applyAssassinLv50Hit(ev: AssassinLv50HitEvent): void {
    const rawSkillDmg = Math.max(16, Math.round(36 * ev.damageMultiplier));
    const sparkHex = ev.kind === 'fissure_slam' ? 0xfda4af : 0xef4444;
    const hitMonsters = this.applySkillAreaDamage(
      ev.center,
      ev.radius,
      rawSkillDmg,
      sparkHex,
      ev.kind === 'fissure_slam' ? 48 : 28,
      { maxRangeFromPlayer: 10.5 },
    );
    if (ev.kind === 'fissure_slam') {
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(ev.center, this.charYaw, gY, 0x7f1d1d, 0xa855f7, 3.25, 1.1);
    }
    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.stunSec > 0 && !m.isBoss) {
        m.applyStagger(ev.stunSec);
      }
    }
  }

  private applyKnightLv35Hit(ev: KnightLv35HitEvent): void {
    const rawSkillDmg = Math.max(14, Math.round(36 * ev.damageMultiplier));
    const sparkHex = ev.isCritical ? 0xfef08a : 0x38bdf8;
    const hitMonsters = this.applySkillAreaDamage(
      ev.center,
      ev.radius,
      rawSkillDmg,
      sparkHex,
      ev.isCritical ? 36 : 22,
      { maxRangeFromPlayer: 5.0 },
    );
    if (ev.kind === 'right_slam' || ev.kind === 'left_cross_slam') {
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(
        ev.center,
        this.charYaw,
        gY,
        ev.kind === 'left_cross_slam' ? 0xf59e0b : 0x0ea5e9,
        0xfef08a,
        ev.kind === 'left_cross_slam' ? 2.5 : 2.1,
        0.9,
      );
    }
    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.stunSec > 0 && !m.isBoss) {
        m.applyStagger(ev.stunSec);
      }
    }
  }

  private applyKnightLv40Hit(ev: KnightLv40HitEvent): void {
    const rawSkillDmg = Math.max(14, Math.round(36 * ev.damageMultiplier));
    const sparkHex = ev.isCritical ? 0xfef08a : ev.kind === 'thunder_strike' ? 0x67e8f9 : 0xf59e0b;
    const hitMonsters = this.applySkillAreaDamage(
      ev.center,
      ev.radius,
      rawSkillDmg,
      sparkHex,
      ev.isCritical ? 46 : 26,
      { maxRangeFromPlayer: 5.0 },
    );
    if (ev.kind === 'giant_sword_embed' || ev.kind === 'thunder_strike') {
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(
        ev.center,
        this.charYaw,
        gY,
        ev.kind === 'giant_sword_embed' ? 0xf59e0b : 0x0ea5e9,
        0x7dd3fc,
        ev.kind === 'giant_sword_embed' ? 3.1 : 2.3,
        1.05,
      );
    }
    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.knockdown) {
        const pushDist = m.isBoss ? 0.25 : 1.75;
        const dx = m.position.x - ev.center.x;
        const dz = m.position.z - ev.center.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = m.position.x + (dx / len) * pushDist;
        const nz = m.position.z + (dz / len) * pushDist;
        if (this.mapData.biome === 'demon_dungeon') {
          const c = clampPointToDemonDungeonWalkable(nx, nz, 0.7);
          m.position.x = c.x;
          m.position.z = c.z;
        } else {
          const r = Math.hypot(nx, nz);
          const maxR = Math.max(8, this.mapData.playableRadius - 3.0);
          if (r > maxR) {
            const s = maxR / r;
            m.position.x = nx * s;
            m.position.z = nz * s;
          } else {
            m.position.x = nx;
            m.position.z = nz;
          }
        }
        m.position.y = this.world.surfaceHeightAt(m.position.x, m.position.z, m.position.y + 1.5);
      }
      if (ev.stunSec > 0 && !m.isBoss) {
        m.applyStagger(ev.stunSec);
      }
    }
  }

  private applyKnightLv50Hit(ev: KnightLv50HitEvent): void {
    const rawSkillDmg = Math.max(14, Math.round(36 * ev.damageMultiplier));
    const sparkHex = ev.isCritical ? 0xfef08a : 0x7dd3fc;
    const hitMonsters = this.applySkillAreaDamage(
      ev.center,
      ev.radius,
      rawSkillDmg,
      sparkHex,
      ev.isCritical ? 42 : 22,
      { maxRangeFromPlayer: 7.8 },
    );
    if (ev.kind === 'alternating_lightning_wave' && ev.isCritical) {
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(ev.center, this.charYaw, gY, 0x0ea5e9, 0xfef08a, 2.7, 1.0);
    }
    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.stunSec > 0 && !m.isBoss) {
        m.applyStagger(ev.stunSec);
      }
    }
  }

  private pullMonstersToward(center: THREE.Vector3, radius: number, strength: number, dt: number): void {
    const rSq = radius * radius;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (!m || m.state === 'dead' || m.isBoss) continue;
      const dx = center.x - m.position.x;
      const dz = center.z - m.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq || dSq < 0.3025) continue;
      const d = Math.sqrt(dSq);
      const nearEase = d < 1.35 ? 0.55 + 0.45 * ((d - 0.55) / 0.8) : 1.0;
      const step = Math.min(d - 0.55, strength * nearEase * dt);
      if (step <= 0) continue;
      const nx = m.position.x + (dx / d) * step;
      const nz = m.position.z + (dz / d) * step;
      if (this.mapData.biome === 'demon_dungeon') {
        const clamped = clampPointToDemonDungeonWalkable(nx, nz, 0.7);
        m.position.x = clamped.x;
        m.position.z = clamped.z;
      } else {
        m.position.x = nx;
        m.position.z = nz;
      }
      m.position.y = this.world.surfaceHeightAt(m.position.x, m.position.z, m.position.y + 1.5);
    }
  }

  private applyMageLv35Hit(ev: MageLv35HitEvent): void {
    const rawSkillDmg = Math.max(14, Math.round(36 * ev.damageMultiplier));
    const sparkHex = ev.isCritical ? 0xe9d5ff : 0x9333ea;
    const hitMonsters = this.applySkillAreaDamage(
      ev.center,
      ev.radius,
      rawSkillDmg,
      sparkHex,
      ev.isCritical ? 42 : 20,
    );
    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.stunSec > 0 && !m.isBoss) {
        m.applyStagger(ev.stunSec);
      } else if (ev.softStagger && !m.isBoss && m.state !== 'attack' && m.state !== 'windup') {
        m.applyStagger(0.32);
      }
    }
  }

  private applyMageLv40Hit(ev: MageLv40HitEvent): void {
    const rawSkillDmg = Math.max(14, Math.round(36 * ev.damageMultiplier));
    const sparkHex = ev.isCritical ? 0xfda4af : 0xdc2626;
    let hitMonsters: DemonMonster[];
    if (ev.kind === 'line_pierce') {
      const dist = Math.hypot(ev.center.x - ev.origin.x, ev.center.z - ev.origin.z);
      hitMonsters = this.applySkillLineDamage(
        ev.origin,
        ev.direction,
        Math.max(14, dist * 1.45),
        ev.radius,
        rawSkillDmg,
        sparkHex,
        24,
      );
    } else {
      hitMonsters = this.applySkillAreaDamage(ev.center, ev.radius, rawSkillDmg, sparkHex, 46);
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(ev.center, this.charYaw, gY, 0x991b1b, 0x7e22ce, 2.8, 1.0);
    }

    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.knockdown) {
        const pushDist = m.isBoss ? 0.25 : 1.75;
        const dx = m.position.x - ev.center.x;
        const dz = m.position.z - ev.center.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = m.position.x + (dx / len) * pushDist;
        const nz = m.position.z + (dz / len) * pushDist;
        if (this.mapData.biome === 'demon_dungeon') {
          const c = clampPointToDemonDungeonWalkable(nx, nz, 0.7);
          m.position.x = c.x;
          m.position.z = c.z;
        } else {
          const r = Math.hypot(nx, nz);
          const maxR = Math.max(8, this.mapData.playableRadius - 3.0);
          if (r > maxR) {
            const s = maxR / r;
            m.position.x = nx * s;
            m.position.z = nz * s;
          } else {
            m.position.x = nx;
            m.position.z = nz;
          }
        }
        m.position.y = this.world.surfaceHeightAt(m.position.x, m.position.z, m.position.y + 1.5);
        if (!m.isBoss) m.applyStagger(0.75);
      }
      if (ev.burnSec > 0) {
        const existing = this.mageBurnDots.find((b) => b.monster === m);
        if (existing) {
          existing.remainingSec = ev.burnSec;
        } else {
          this.mageBurnDots.push({
            monster: m,
            remainingSec: ev.burnSec,
            tickAccum: 0,
            rawTickDmg: Math.round(36 * 0.48),
          });
        }
      }
    }
  }

  private applyMageLv50Hit(ev: MageLv50HitEvent): void {
    const rawSkillDmg = Math.max(15, Math.round(36 * ev.damageMultiplier));
    const sparkHex = ev.isCritical ? 0xeef2ff : 0xa78bfa;
    const hitMonsters = this.applySkillAreaDamage(
      ev.center,
      ev.radius,
      rawSkillDmg,
      sparkHex,
      ev.isCritical ? 46 : 24,
    );
    if (ev.kind === 'frost_finisher') {
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(ev.center, this.charYaw, gY, 0x6d28d9, 0xc4b5fd, 3.0, 1.05);
    }
    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.slowSec > 0) {
        m.applySlow(ev.slowMult, ev.slowSec);
      }
      if (ev.freezeChance > 0 && !m.isBoss && Math.random() <= ev.freezeChance) {
        m.applyStagger(ev.freezeSec);
      } else if (!m.isBoss && m.state !== 'attack' && m.state !== 'windup') {
        m.applyStagger(0.24);
      }
    }
  }

  private updateMageBurnDots(dt: number): void {
    if (this.mageBurnDots.length === 0) return;
    for (let i = this.mageBurnDots.length - 1; i >= 0; i--) {
      const dot = this.mageBurnDots[i];
      if (!dot.monster || dot.monster.state === 'dead') {
        this.mageBurnDots.splice(i, 1);
        continue;
      }
      dot.remainingSec -= dt;
      dot.tickAccum += dt;
      if (dot.tickAccum >= 0.6) {
        dot.tickAccum -= 0.6;
        this.damageMonster(dot.monster, dot.rawTickDmg, _scratchUp, 0xef4444, 12, 'skill');
      }
      if (dot.remainingSec <= 0) {
        this.mageBurnDots.splice(i, 1);
      }
    }
  }

  private applyElfLv35Hit(ev: ArrowRainHitEvent): void {
    if (ev.kind === 'ground_blast') {
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(ev.center, this.elfLv35BaseYaw, gY, 0x00c853, 0x00ff88, 2.5, 0.92);
      return;
    }
    const rawSkillDmg = Math.max(12, Math.round(36 * ev.damageMultiplier));
    const sparkColor = ev.isCritical ? 0xd6ffe0 : 0x00ff88;
    const hitMonsters = this.applySkillAreaDamage(
      ev.center,
      ev.radius,
      rawSkillDmg,
      sparkColor,
      ev.isCritical ? 34 : 18,
    );
    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.knockback || ev.knockdown) {
        const pushDist = ev.knockdown ? (m.isBoss ? 0.28 : 1.65) : m.isBoss ? 0.16 : 0.95;
        const dx = m.position.x - ev.center.x;
        const dz = m.position.z - ev.center.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = m.position.x + (dx / len) * pushDist;
        const nz = m.position.z + (dz / len) * pushDist;
        if (this.mapData.biome === 'demon_dungeon') {
          const c = clampPointToDemonDungeonWalkable(nx, nz, 0.7);
          m.position.x = c.x;
          m.position.z = c.z;
        } else {
          const r = Math.hypot(nx, nz);
          const maxR = Math.max(8, this.mapData.playableRadius - 3.0);
          if (r > maxR) {
            const s = maxR / r;
            m.position.x = nx * s;
            m.position.z = nz * s;
          } else {
            m.position.x = nx;
            m.position.z = nz;
          }
        }
        m.position.y = this.world.surfaceHeightAt(m.position.x, m.position.z, m.position.y + 1.5);
      }
      if (ev.knockdown && !m.isBoss && m.state !== 'attack') {
        m.applyStagger(0.64);
      } else if (ev.stagger && !m.isBoss && m.state !== 'attack' && m.state !== 'windup') {
        m.applyStagger(0.28);
      }
    }
  }

  private applyElfLv40Hit(ev: ElfLv40HitEvent): void {
    const rawSkillDmg = Math.max(12, Math.round(36 * ev.damageMultiplier));
    const sparkColor = ev.isCritical ? 0x86efac : 0x34d399;
    let hitMonsters: DemonMonster[];
    if (ev.isCritical || ev.kind === 'arrow_rain' || !ev.pierce) {
      hitMonsters = this.applySkillAreaDamage(ev.center, ev.radius, rawSkillDmg, sparkColor, ev.isCritical ? 42 : 20);
    } else {
      const distToTarget = Math.hypot(
        ev.center.x - this.elfLv40BaseOrigin.x,
        ev.center.z - this.elfLv40BaseOrigin.z,
      );
      hitMonsters = this.applySkillLineDamage(
        this.elfLv40BaseOrigin,
        ev.direction,
        Math.max(14, distToTarget + ev.radius),
        ev.radius * 0.72,
        rawSkillDmg,
        sparkColor,
        22,
      );
    }

    if (ev.isCritical) {
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(ev.center, this.elfLv40BaseYaw, gY, 0x059669, 0x6ee7b7, 2.5, 0.95);
    }

    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.stagger || ev.knockdown) {
        const pushDist = ev.knockdown ? (m.isBoss ? 0.3 : 1.85) : ev.knockback ? (m.isBoss ? 0.18 : 1.1) : 0;
        if (pushDist > 0) {
          const dx = m.position.x - ev.center.x;
          const dz = m.position.z - ev.center.z;
          const len = Math.hypot(dx, dz) || 1;
          const nx = m.position.x + (dx / len) * pushDist;
          const nz = m.position.z + (dz / len) * pushDist;
          if (this.mapData.biome === 'demon_dungeon') {
            const c = clampPointToDemonDungeonWalkable(nx, nz, 0.7);
            m.position.x = c.x;
            m.position.z = c.z;
          } else {
            const r = Math.hypot(nx, nz);
            const maxR = Math.max(8, this.mapData.playableRadius - 3.0);
            if (r > maxR) {
              const s = maxR / r;
              m.position.x = nx * s;
              m.position.z = nz * s;
            } else {
              m.position.x = nx;
              m.position.z = nz;
            }
          }
          m.position.y = this.world.surfaceHeightAt(m.position.x, m.position.z, m.position.y + 1.5);
        }
        if (ev.knockdown && !m.isBoss && m.state !== 'attack') {
          m.applyStagger(0.68);
        } else if (ev.stagger && !m.isBoss && m.state !== 'attack' && m.state !== 'windup') {
          m.applyStagger(0.28);
        }
      }
    }
  }

  private applyStormPhoenixHit(ev: StormPhoenixHitEvent): void {
    const rawSkillDmg = Math.max(12, Math.round(36 * ev.damageMultiplier));
    const sparkColor = ev.isCritical ? 0x86efac : 0x00ff88;
    const hitMonsters = ev.isCritical
      ? this.applySkillAreaDamage(ev.center, ev.radius, rawSkillDmg, sparkColor, 46)
      : ev.pierce
        ? this.applySkillLineDamage(
            ev.center,
            ev.direction,
            Math.max(12, ev.radius * 2.2),
            ev.radius,
            rawSkillDmg,
            sparkColor,
            24,
          )
        : this.applySkillAreaDamage(ev.center, ev.radius, rawSkillDmg, sparkColor, 22);

    if (ev.isCritical) {
      const gY = this.world.surfaceHeightAt(ev.center.x, ev.center.z, ev.center.y + 1.5);
      this.skills.spawnGroundFissure(ev.center, this.stormPhoenixBaseYaw, gY, 0x00c853, 0x00ff88, 2.8, 1.05);
    }

    for (const m of hitMonsters) {
      if (m.state === 'dead') continue;
      if (ev.stagger || ev.knockdown) {
        const pushDist = ev.knockdown ? (m.isBoss ? 0.35 : 2.1) : ev.knockback ? (m.isBoss ? 0.2 : 1.2) : 0;
        if (pushDist > 0) {
          const dx = m.position.x - ev.center.x;
          const dz = m.position.z - ev.center.z;
          const len = Math.hypot(dx, dz) || 1;
          const nx = m.position.x + (dx / len) * pushDist;
          const nz = m.position.z + (dz / len) * pushDist;
          if (this.mapData.biome === 'demon_dungeon') {
            const c = clampPointToDemonDungeonWalkable(nx, nz, 0.7);
            m.position.x = c.x;
            m.position.z = c.z;
          } else {
            const r = Math.hypot(nx, nz);
            const maxR = Math.max(8, this.mapData.playableRadius - 3.0);
            if (r > maxR) {
              const s = maxR / r;
              m.position.x = nx * s;
              m.position.z = nz * s;
            } else {
              m.position.x = nx;
              m.position.z = nz;
            }
          }
          m.position.y = this.world.surfaceHeightAt(m.position.x, m.position.z, m.position.y + 1.5);
        }
        if (ev.knockdown && !m.isBoss && m.state !== 'attack') {
          m.applyStagger(0.75);
        } else if (ev.stagger && !m.isBoss && m.state !== 'attack' && m.state !== 'windup') {
          m.applyStagger(0.3);
        }
      }
      if (ev.windBleedSec > 0) {
        const existing = this.stormPhoenixBleeds.find((b) => b.monster === m);
        if (existing) {
          existing.remainingSec = ev.windBleedSec;
        } else {
          this.stormPhoenixBleeds.push({
            monster: m,
            remainingSec: ev.windBleedSec,
            tickAccum: 0,
            rawTickDmg: Math.round(36 * 0.45),
          });
        }
      }
    }
  }

  private updateStormPhoenixBleeds(dt: number): void {
    if (this.stormPhoenixBleeds.length === 0) return;
    for (let i = this.stormPhoenixBleeds.length - 1; i >= 0; i--) {
      const bleed = this.stormPhoenixBleeds[i];
      if (!bleed.monster || bleed.monster.state === 'dead') {
        this.stormPhoenixBleeds.splice(i, 1);
        continue;
      }
      bleed.remainingSec -= dt;
      bleed.tickAccum += dt;
      if (bleed.tickAccum >= 0.6) {
        bleed.tickAccum -= 0.6;
        this.damageMonster(bleed.monster, bleed.rawTickDmg, _scratchUp, 0x00ff88, 10, 'skill');
      }
      if (bleed.remainingSec <= 0) {
        this.stormPhoenixBleeds.splice(i, 1);
      }
    }
  }

  private applySkillLineDamage(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    length: number,
    corridorRadius: number,
    damage: number,
    sparkTint = 0x7dd3fc,
    sparkCount = 22,
  ): DemonMonster[] {
    const hitMonsters: DemonMonster[] = [];
    const dirLen = Math.hypot(dir.x, dir.z);
    if (dirLen < 0.0001) return hitMonsters;
    const nx = dir.x / dirLen;
    const nz = dir.z / dirLen;
    const hitDir = _skillScratch4.set(nx, 0.2, nz).normalize();

    const isInsideCorridor = (tx: number, tz: number, pad = 0): boolean => {
      const rx = tx - origin.x;
      const rz = tz - origin.z;
      const forwardProj = rx * nx + rz * nz;
      if (forwardProj < -0.25 - pad || forwardProj > length + pad) return false;
      const clampedProj = Math.max(0, Math.min(length, forwardProj));
      const perpDist = Math.hypot(rx - nx * clampedProj, rz - nz * clampedProj);
      return perpDist <= corridorRadius + pad;
    };

    for (const m of this.monsters) {
      if (m.state === 'dead') continue;
      if (!this.isMonsterOnSameFloor(m, origin.y)) continue;
      const surfacePad = m.isBoss ? m.stats.bodyRadius * 0.78 : m.stats.bodyRadius * 0.45;
      if (!isInsideCorridor(m.position.x, m.position.z, surfacePad)) continue;
      hitMonsters.push(m);
      this.damageMonster(m, damage, hitDir, sparkTint, sparkCount, 'skill');
    }
    const pvpT = this.getActivePvpTarget();
    if (pvpT && Math.abs(pvpT.position.y - origin.y) <= 5.8 && isInsideCorridor(pvpT.position.x, pvpT.position.z)) {
      this.damagePvpOpponent(pvpT.id, damage, hitDir, 'skill', sparkTint);
    }
    if (
      this.dungeonChest &&
      !this.dungeonChest.isBroken &&
      this.dungeonStatus === 'chest' &&
      isInsideCorridor(this.dungeonChest.position.x, this.dungeonChest.position.z)
    ) {
      this.damageDungeonChest(damage, hitDir, 'skill');
    }
    return hitMonsters;
  }

  private handleSkillEvent(ev: SkillEvent): void {
    if (ev.beat === 'buff_cast' || (ev.skillId && ev.skillId.includes('_buff_'))) {
      const buffHex = ev.skillId?.startsWith('elf_')
        ? 0x34d399
        : ev.skillId?.startsWith('mage_')
          ? 0xc084fc
          : ev.skillId?.startsWith('assassin_')
            ? 0xfb7185
            : 0xfacc15;
      this.world.spawnSlamShockwave(_skillScratch1.set(this.charPos.x, this.charPos.y + 0.14, this.charPos.z), buffHex);
      return;
    }
    const beatIndex = ev.beatIndex ?? 0;
    const facing = _skillScratch1.set(Math.sin(this.charYaw), 0, Math.cos(this.charYaw)).normalize();
    const chestOrigin = _skillScratch2.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z);

    if (ev.skillId && ev.skillId.startsWith('knight_ds_')) {
      const skillMeta = getSkillById(ev.skillId);
      const preset = ev.vfxPreset ?? skillMeta?.vfxPreset ?? 'steel_cross_cleave';
      const selfCentered =
        ev.beat === 'ds_spin' ||
        ev.beat === 'ds_vortex' ||
        ev.beat === 'ds_charge' ||
        ev.beat === 'ds_jump' ||
        ev.beat === 'ds_judgement_cast';
      const skillRange = skillMeta?.range ?? 4.5;
      const aoeRadius = skillMeta?.aoeRadius ?? 4.2;
      const forwardOffset = selfCentered ? 0 : Math.min(3.8, skillRange * 0.42, Math.max(0.6, skillRange - aoeRadius * 0.35));
      const hitCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, forwardOffset);
      const groundY = this.world.surfaceHeightAt(hitCenter.x, hitCenter.z, this.charPos.y + 1.5);
      const baseDmg = Math.round(36 * (skillMeta?.damageScale ?? 1.0));
      let dmgScale = 1.0;
      if (ev.beat === 'ds_spin' || ev.beat === 'ds_lunge') dmgScale = 0.48;
      else if (ev.beat === 'ds_vortex') dmgScale = 0.38;
      else if (ev.beat === 'ds_flurry') dmgScale = preset.includes('phantom') ? 0.24 : 0.3;
      else if (ev.beat === 'ds_judgement_cast') dmgScale = 0.24;
      else if (ev.beat === 'ds_judgement_flurry') dmgScale = 0.32;
      else if (ev.beat === 'ds_judgement_finish') dmgScale = 0.95;
      else if (ev.beat === 'ds_slam') dmgScale = preset.includes('ascension') ? 0.85 : 1.0;
      else if (ev.beat === 'ds_impact' && (preset.includes('cyclone') || preset.includes('pierce') || preset.includes('vortex') || preset.includes('flurry'))) {
        dmgScale = 0.62;
      } else if (ev.beat === 'ds_wave') dmgScale = 0.65;
      else if (ev.beat === 'ds_charge' || ev.beat === 'ds_jump') dmgScale = 0;
      else if (ev.beat === 'ds_upper') dmgScale = 0.42;

      const sparkTint = preset.includes('crimson')
        ? 0xf43f5e
        : preset.includes('gold')
          ? 0xfbbf24
          : 0xe2e8f0;
      const style: 'steel' | 'gold' | 'crimson' | 'valkyrie' = preset.includes('judgement')
        ? 'valkyrie'
        : preset.includes('crimson')
          ? 'crimson'
          : preset.includes('gold')
            ? 'gold'
            : 'steel';

      this.skills.spawnDualSwordSkillVfx(preset, ev.beat, hitCenter, facing, {
        groundY,
        beatIndex,
      });

      if (
        ev.beat === 'ds_slam' ||
        ev.beat === 'ds_judgement_finish' ||
        (ev.beat === 'ds_impact' && (skillMeta?.slotIndex ?? 0) >= 1)
      ) {
        this.world.spawnSlamShockwave(_skillScratch6.set(hitCenter.x, groundY + 0.08, hitCenter.z), sparkTint);
      }

      if (dmgScale > 0) {
        this.applySkillAreaDamage(
          hitCenter,
          aoeRadius,
          Math.max(12, Math.round(baseDmg * dmgScale)),
          sparkTint,
          ev.beat === 'ds_judgement_finish' ? 36 : 24,
          selfCentered
            ? { maxRangeFromPlayer: aoeRadius }
            : { maxRangeFromPlayer: skillRange, facingDir: facing, minForwardDot: -0.1 },
        );
      }

      if (ev.beat === 'ds_judgement_finish') {
        this.cameraShake = 0.38;
      } else if (ev.beat === 'ds_slam' || ev.beat === 'ds_wave' || preset.includes('crimson')) {
        this.cameraShake = Math.max(this.cameraShake, 0.24);
      } else if (preset.includes('gold')) {
        this.cameraShake = Math.max(this.cameraShake, 0.14);
      }

      this.sound.playDualSwordCombo(style, ev.beat);
      return;
    }

    if (ev.skillId && ev.skillId.startsWith('elf_bow_')) {
      const skillMeta = getSkillById(ev.skillId);
      const archerCfg = getArcherSkillConfig(ev.skillId);
      const aimDir = _skillScratch5.set(Math.sin(this.bowAimYaw), 0, Math.cos(this.bowAimYaw)).normalize();
      const baseDmg = Math.round(36 * (archerCfg?.damageMult ?? skillMeta?.damageScale ?? 1.0));
      const skillRange = archerCfg?.range ?? skillMeta?.range ?? 20;
      const aoeRadius = archerCfg?.aoeRadius ?? skillMeta?.aoeRadius ?? 3.4;
      const targetCenter = this.findSkillTargetCenter(skillRange, Math.min(8.5, skillRange), _skillScratch6);
      const groundY = this.world.surfaceHeightAt(targetCenter.x, targetCenter.z, targetCenter.y + 1.5);
      const charGroundY = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
      const emMain = archerCfg?.vfxColorHex ?? ARCHER_VFX_PALETTE.forestGlow;
      const emGlow = archerCfg?.glowColorHex ?? ARCHER_VFX_PALETTE.brightEmerald;
      const emCore = archerCfg?.coreColorHex ?? ARCHER_VFX_PALETTE.coreEmerald;
      const emAccent = archerCfg?.accentColorHex ?? ARCHER_VFX_PALETTE.windJade;

      if (ev.beat === 'bow_quick') {
        this.arrows.launchArrow(ev.worldOrigin, aimDir, this.monsters, this.bowLockedTarget, false, false, {
          scale: 1.38,
          speed: 52,
          damage: baseDmg,
          hitRadius: 1.45,
          maxRange: skillRange,
          maxLockRange: skillRange,
          sparkTintHex: emGlow,
        });
        this.archerWindVfx?.spawnDrillArrowVfx(ev.worldOrigin, aimDir, {
          lengthMeters: 1.8,
          speed: 54,
          maxDist: skillRange,
          tintHex: emMain,
          glowHex: emGlow,
          coreHex: emCore,
        });
        this.archerWindVfx?.spawnAfterimage(this.charPos, this.bowAimYaw, 2, emGlow);
        this.skills.spawnSlashCrescentBurst(ev.worldOrigin, this.bowAimYaw, 0.08, 0.24, emGlow, emCore, 0.44, 1.25, 0.22, 10.5);
        this.sound.playBowSkillLayer('quick', beatIndex);
      } else if (ev.beat === 'bow_volley') {
        const offsets = beatIndex === 1 ? [-0.16, -0.06, 0, 0.06, 0.16] : [-0.1, 0.1];
        for (const off of offsets) {
          const c = Math.cos(off);
          const s = Math.sin(off);
          const dir = _skillScratch3.set(aimDir.x * c - aimDir.z * s, 0.02, aimDir.x * s + aimDir.z * c).normalize();
          this.arrows.launchArrow(ev.worldOrigin, dir, this.monsters, off === 0 ? this.bowLockedTarget : null, true, false, {
            scale: 1.32,
            speed: 48,
            damage: Math.max(18, Math.round(baseDmg * 0.38)),
            noHoming: off !== 0,
            maxRange: skillRange,
            maxLockRange: skillRange,
            sparkTintHex: emGlow,
          });
        }
        this.archerWindVfx?.spawnSonicShockwave(ev.worldOrigin, aimDir, 3.0, 0.34, emGlow, emCore, 0.92);
        this.archerWindVfx?.spawnWindParticles(ev.worldOrigin, 12, 4.5, emAccent, 1.2, 0, 0.95);
        this.skills.spawnSlashCrescentBurst(
          ev.worldOrigin,
          this.bowAimYaw,
          0.06,
          beatIndex % 2 === 0 ? 0.36 : -0.36,
          emMain,
          emGlow,
          0.52,
          1.45,
          0.22,
          11.0,
        );
        this.sound.playBowSkillLayer('volley', beatIndex);
      } else if (ev.beat === 'bow_pierce') {
        // Lv.15 Sonic Drill Arrow: bowkill.glb + spiraling emerald wind helix + shockwave rings
        const perpX = -aimDir.z;
        const perpZ = aimDir.x;
        for (const side of [-1, 1]) {
          const spawnPos = _skillScratch3.set(
            ev.worldOrigin.x + perpX * side * 0.2,
            ev.worldOrigin.y,
            ev.worldOrigin.z + perpZ * side * 0.2,
          );
          this.arrows.launchArrow(spawnPos, aimDir, this.monsters, side === 1 ? this.bowLockedTarget : null, false, false, {
            scale: 1.6,
            speed: 58,
            damage: Math.round(baseDmg * 0.58),
            isLightning: true,
            noHoming: side === -1,
            hitRadius: 1.65,
            maxRange: skillRange,
            maxLockRange: skillRange,
            sparkTintHex: emGlow,
          });
        }
        this.archerWindVfx?.spawnDrillArrowVfx(ev.worldOrigin, aimDir, {
          lengthMeters: 2.75,
          speed: 58,
          maxDist: skillRange,
          tintHex: emMain,
          glowHex: emGlow,
          coreHex: emCore,
        });
        this.archerWindVfx?.spawnSonicShockwave(ev.worldOrigin, aimDir, 3.8, 0.42, emGlow, emCore, 1.0);
        this.archerWindVfx?.spawnWindParticles(ev.worldOrigin, 22, 6.2, emAccent, 1.6, 0, 1.1);
        this.archerWindVfx?.spawnAfterimage(this.charPos, this.bowAimYaw, 3, emGlow);
        this.skills.spawnSlashCrescentBurst(ev.worldOrigin, this.bowAimYaw, 0.0, Math.PI * 0.5, emMain, emGlow, 0.56, 1.6, 0.24, 11.5);
        this.applySkillLineDamage(
          ev.worldOrigin,
          aimDir,
          skillRange,
          Math.min(aoeRadius, 2.5),
          Math.round(baseDmg * 0.48),
          emGlow,
          24,
        );
        this.cameraShake = Math.max(this.cameraShake, 0.18);
        this.sound.playBowSkillLayer('pierce', beatIndex);
      } else if (ev.beat === 'bow_tornado') {
        this.arrows.launchArrow(ev.worldOrigin, aimDir, this.monsters, this.bowLockedTarget, false, false, {
          scale: 1.75,
          speed: 45,
          damage: Math.round(baseDmg * 0.54),
          isLightning: true,
          hitRadius: 1.85,
          maxRange: skillRange,
          maxLockRange: skillRange,
          sparkTintHex: emGlow,
        });
        this.archerWindVfx?.spawnDrillArrowVfx(ev.worldOrigin, aimDir, {
          lengthMeters: 2.4,
          speed: 45,
          maxDist: skillRange,
          tintHex: emMain,
          glowHex: emGlow,
          coreHex: emCore,
        });
        this.skills.spawnVortexCyclone(targetCenter, groundY, emMain, emGlow, aoeRadius * 0.78, 1.6, 1, 1.05);
        this.archerWindVfx?.spawnSonicShockwave(
          _skillScratch3.set(targetCenter.x, groundY + 0.08, targetCenter.z),
          null,
          aoeRadius * 1.15,
          0.55,
          emGlow,
          emCore,
          0.95,
        );
        this.archerWindVfx?.spawnWindParticles(
          _skillScratch3.set(targetCenter.x, groundY + 0.4, targetCenter.z),
          24,
          6.0,
          emAccent,
          3.5,
          1.2,
          1.15,
        );
        this.applySkillAreaDamage(targetCenter, aoeRadius, Math.round(baseDmg * 0.65), emGlow, 28, {
          maxRangeFromPlayer: skillRange + aoeRadius,
        });
        this.cameraShake = Math.max(this.cameraShake, 0.22);
        this.sound.playBowSkillLayer('tornado', beatIndex);
      } else if (ev.beat === 'bow_rain') {
        this.arrows.launchArrow(ev.worldOrigin, ev.forwardDir, this.monsters, null, false, false, {
          isSkyShot: true,
          isLightning: true,
          speed: 38,
          maxAge: 0.38,
          sparkTintHex: emGlow,
        });
        if (beatIndex === 0) {
          this.skills.spawnSkyArrowRain(targetCenter, this.bowLockedTarget, { aoeRadius });
          this.archerWindVfx?.spawnSonicShockwave(
            _skillScratch3.set(targetCenter.x, groundY + 0.08, targetCenter.z),
            null,
            aoeRadius * 1.1,
            0.62,
            emGlow,
            emCore,
            0.9,
          );
          this.archerWindVfx?.spawnWindParticles(
            _skillScratch3.set(targetCenter.x, groundY + 0.35, targetCenter.z),
            20,
            5.5,
            emAccent,
            2.6,
            2.0,
            1.1,
          );
        }
        this.sound.playBowSkillLayer('rain', beatIndex);
      } else if (ev.beat === 'bow_lightning_charge') {
        this.skills.spawnHandChargeAura(0.46, true);
        this.skills.spawnVortexCyclone(this.charPos, charGroundY, emMain, emGlow, 1.55, 1.0, 1, 0.48);
        this.archerWindVfx?.spawnSonicShockwave(ev.worldOrigin, aimDir, 2.2, 0.36, emGlow, emCore, 0.85);
        this.skills.spawnLightningBolt(
          ev.worldOrigin,
          _skillScratch3.copy(ev.worldOrigin).add(_skillScratch4.set(0, 6.5, 0)),
          { maxAge: 0.28, jag: 0.34, width: 0.048, branches: 2, glowHex: emGlow },
        );
        this.sound.playBowSkillLayer('lightning_charge', beatIndex);
      } else if (ev.beat === 'bow_lightning') {
        this.arrows.launchArrow(ev.worldOrigin, aimDir, this.monsters, this.bowLockedTarget, false, true, {
          scale: 2.15,
          speed: 52,
          damage: Math.round(baseDmg * 0.56),
          isLightning: true,
          hitRadius: 2.0,
          maxRange: skillRange,
          maxLockRange: skillRange,
          sparkTintHex: emAccent,
        });
        this.archerWindVfx?.spawnDrillArrowVfx(ev.worldOrigin, aimDir, {
          lengthMeters: 3.1,
          speed: 52,
          maxDist: skillRange,
          tintHex: emMain,
          glowHex: emGlow,
          coreHex: emCore,
        });
        this.skills.spawnLightningBolt(ev.worldOrigin, targetCenter, {
          maxAge: 0.34,
          jag: 0.38,
          width: 0.072,
          branches: 3,
          glowHex: emGlow,
          withLight: true,
        });
        this.skills.spawnRadialLightningBurst(targetCenter, aoeRadius, 8, emGlow);
        this.skills.spawnGroundFissure(targetCenter, this.bowAimYaw, groundY, emMain, emAccent, 1.65, 0.62);
        this.archerWindVfx?.spawnSonicShockwave(
          _skillScratch3.set(targetCenter.x, groundY + 0.08, targetCenter.z),
          null,
          aoeRadius * 1.25,
          0.52,
          emGlow,
          emAccent,
          0.95,
        );
        this.applySkillAreaDamage(targetCenter, aoeRadius, Math.round(baseDmg * 0.68), emGlow, 34, {
          maxRangeFromPlayer: skillRange + aoeRadius,
        });
        this.cameraShake = Math.max(this.cameraShake, 0.28);
        this.sound.playBowSkillLayer('lightning', beatIndex);
      } else if (ev.beat === 'bow_starlight') {
        // Lv.35 Combo Stage 1: Skyward Vault — spreading emerald bowkill arrows clearing the path
        for (const off of [-0.32, -0.16, 0, 0.16, 0.32]) {
          const c = Math.cos(off);
          const s = Math.sin(off);
          const dir = _skillScratch3.set(aimDir.x * c - aimDir.z * s, -0.18, aimDir.x * s + aimDir.z * c).normalize();
          this.arrows.launchArrow(ev.worldOrigin, dir, this.monsters, off === 0 ? this.bowLockedTarget : null, false, true, {
            scale: off === 0 ? 2.0 : 1.48,
            speed: 48,
            damage: Math.round(baseDmg * (off === 0 ? 0.42 : 0.22)),
            isLightning: true,
            noHoming: off !== 0,
            hitRadius: off === 0 ? 1.9 : 1.35,
            maxRange: skillRange,
            maxLockRange: skillRange,
            sparkTintHex: emGlow,
          });
          if (Math.abs(off) <= 0.17) {
            this.archerWindVfx?.spawnDrillArrowVfx(ev.worldOrigin, dir, {
              lengthMeters: 2.35,
              speed: 48,
              maxDist: skillRange,
              tintHex: emMain,
              glowHex: emGlow,
              coreHex: emCore,
            });
          }
        }
        this.archerWindVfx?.spawnSonicShockwave(ev.worldOrigin, aimDir, 4.4, 0.44, emGlow, emCore, 0.98);
        this.archerWindVfx?.spawnWindParticles(
          _skillScratch3.set(targetCenter.x, groundY + 0.25, targetCenter.z),
          28,
          7.0,
          emAccent,
          3.8,
          3.0,
          1.2,
        );
        this.applySkillAreaDamage(targetCenter, aoeRadius, Math.round(baseDmg * 0.62), emGlow, 34, {
          maxRangeFromPlayer: skillRange + aoeRadius,
        });
        this.cameraShake = Math.max(this.cameraShake, 0.26);
        this.sound.playBowSkillLayer('starlight', beatIndex);
      } else if (ev.beat === 'bow_phoenix') {
        // Lv.40 Combo Stage 2: Apex Twist — 360° flip + 8-Way Radial Homing Light Arrows + Bullet-Time
        const radialOrigin = _skillScratch3.set(this.charPos.x, this.charPos.y + 1.35, this.charPos.z);
        for (let i = 0; i < 8; i++) {
          const ang = this.bowAimYaw + (i / 8) * Math.PI * 2;
          const dir = _skillScratch4.set(Math.sin(ang), -0.18, Math.cos(ang)).normalize();
          this.arrows.launchArrow(radialOrigin, dir, this.monsters, this.bowLockedTarget, false, true, {
            scale: 1.72,
            speed: 48,
            damage: Math.round(baseDmg * 0.26),
            isLightning: true,
            hitRadius: 1.75,
            maxRange: skillRange,
            maxLockRange: skillRange,
            sparkTintHex: emGlow,
          });
          this.archerWindVfx?.spawnDrillArrowVfx(radialOrigin, dir, {
            lengthMeters: 2.2,
            speed: 48,
            maxDist: skillRange * 0.85,
            tintHex: emMain,
            glowHex: emGlow,
            coreHex: emCore,
          });
        }
        this.archerWindVfx?.spawnSonicShockwave(radialOrigin, null, 6.8, 0.56, emGlow, emCore, 1.0);
        this.archerWindVfx?.spawnWindParticles(radialOrigin, 32, 8.2, emAccent, 1.8, 0, 1.25);
        this.archerWindVfx?.spawnAfterimage(this.charPos, this.bowAimYaw, 4, emGlow);
        this.skills.spawnWingBurst(ev.worldOrigin, aimDir, emMain, emGlow, 1.35);
        this.applySkillAreaDamage(targetCenter, aoeRadius, Math.round(baseDmg * 0.65), emGlow, 36, {
          maxRangeFromPlayer: skillRange + aoeRadius,
        });
        this.cameraShake = Math.max(this.cameraShake, 0.32);
        this.sound.playBowSkillLayer('phoenix', beatIndex);
      } else if (ev.beat === 'bow_apocalypse') {
        // Lv.50 Combo Stage 3 Ultimate: Titanic 10-Meter Colossal Arrow (bowkill.glb) Ground Strike
        if (beatIndex === 0) {
          const strikeCenter = targetCenter.clone();
          const strikeDmg = Math.round(baseDmg * 0.92);
          this.archerWindVfx?.spawnColossalArrowStrike(
            strikeCenter,
            groundY,
            aoeRadius,
            archerCfg?.colossalArrowLength ?? 10.0,
            (impactPos, radius) => {
              this.applySkillAreaDamage(impactPos, radius, strikeDmg, ARCHER_VFX_PALETTE.emeraldGold, 42, {
                maxRangeFromPlayer: skillRange + radius + 4,
              });
              this.skills.spawnGroundFissure(impactPos, this.bowAimYaw, groundY, emMain, emAccent, 2.6, 0.95);
              this.skills.spawnRadialLightningBurst(impactPos, radius, 12, emGlow);
              this.cameraShake = Math.max(this.cameraShake, 0.52);
              this.sound.playBowSkillLayer('apocalypse', 2);
            },
          );
          this.skills.spawnWingBurst(ev.worldOrigin, aimDir, emMain, emAccent, 1.5);
        }
        // Accompanying 8-way radial wind volley from mid-air
        const radialOrigin = _skillScratch3.set(this.charPos.x, this.charPos.y + 1.35, this.charPos.z);
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * Math.PI * 2 + beatIndex * 0.78;
          const dir = _skillScratch4.set(Math.sin(ang), -0.22, Math.cos(ang)).normalize();
          this.arrows.launchArrow(radialOrigin, dir, this.monsters, i === 0 ? this.bowLockedTarget : null, true, true, {
            scale: 1.48,
            speed: 44,
            damage: Math.round(baseDmg * 0.18),
            isLightning: true,
            noHoming: i !== 0,
            maxRange: Math.min(skillRange, 18),
            sparkTintHex: emGlow,
          });
        }
        this.archerWindVfx?.spawnWindParticles(radialOrigin, 18, 6.2, emAccent, 0.5, 0, 1.15);
        this.sound.playBowSkillLayer('apocalypse', beatIndex);
      }
      return;
    }

    if (
      ev.kit === 'normal_orb' ||
      ev.kit === 'seraph_orb' ||
      (ev.skillId && ev.skillId.startsWith('mage_'))
    ) {
      const skillId =
        ev.skillId ?? (ev.kit === 'seraph_orb' ? `mage_seraph_${ev.slot}` : `mage_orb_${ev.slot}`);
      const skillMeta = getSkillById(skillId);
      const aimYaw = this.bowLockedTarget && this.bowLockedTarget.state !== 'dead' ? this.bowAimYaw : this.charYaw;
      const aimDir = _skillScratch5.set(Math.sin(aimYaw), 0, Math.cos(aimYaw)).normalize();
      const baseDmg = Math.round(36 * (skillMeta?.damageScale ?? 1.0));
      const skillRange = skillMeta?.range ?? 17;
      const aoeRadius = skillMeta?.aoeRadius ?? 4.8;
      const selfCentered =
        ev.beat === 'mage_tempest' ||
        ev.beat === 'mage_nova' ||
        ev.beat === 'mage_sovereign' ||
        ev.beat === 'mage_sovereign_burst' ||
        ev.beat === 'mage_apocalypse_summon' ||
        ev.beat === 'mage_apocalypse_meteor' ||
        ev.beat === 'mage_apocalypse_finale';
      const targetCenter = selfCentered
        ? _skillScratch6.set(
            this.charPos.x,
            this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5),
            this.charPos.z,
          )
        : this.findSkillTargetCenter(skillRange, Math.min(7.5, skillRange), _skillScratch6);
      const groundY = this.world.surfaceHeightAt(targetCenter.x, targetCenter.z, targetCenter.y + 1.5);
      const activeTarget =
        this.bowLockedTarget && this.bowLockedTarget.state !== 'dead'
          ? this.bowLockedTarget
          : this.lockedTarget && this.lockedTarget.state !== 'dead'
            ? this.lockedTarget
            : null;

      const activePvp = this.getActivePvpTarget();
      const activePvpArrow = activePvp
        ? {
            id: activePvp.id,
            position: activePvp.position,
            bodyRadius: activePvp.bodyRadius,
            hpBarHeight: activePvp.hpBarHeight,
          }
        : null;
      const resolvedBowAimDir = activePvp
        ? _skillScratch5
            .set(
              activePvp.position.x - ev.worldOrigin.x,
              activePvp.position.y + activePvp.hpBarHeight * 0.5 - ev.worldOrigin.y,
              activePvp.position.z - ev.worldOrigin.z,
            )
            .normalize()
        : aimDir;

      this.skills.spawnMageSkillVfx(
        skillId,
        ev.beat,
        ev.worldOrigin,
        resolvedBowAimDir,
        targetCenter,
        this.monsters,
        {
          visualOnly: false,
          groundY,
          beatIndex,
          baseDamage: baseDmg,
          aoeRadius,
          range: skillRange,
          targetMonster: activeTarget,
          pvpTarget: activePvpArrow,
          getLeftHandPos: (out) => this.character.getLeftHandWorldPos(out),
          getRightHandPos: (out) => this.character.getRightHandWorldPos(out),
        },
      );

      if (beatIndex === 0) {
        playMageSkillSoundById(skillId, ev.slot);
      } else {
        playMageSound('mage_orb_pulse', 0.9);
      }

      const isProjectileOnly =
        ev.beat === 'mage_bolt' ||
        ev.beat === 'mage_chain' ||
        ev.beat === 'mage_lance' ||
        ev.beat === 'seraph_orb_barrage';

      if (!isProjectileOnly) {
        let dmgScale = 0.72;
        if (ev.beat === 'mage_tempest' || ev.beat === 'mage_nova') dmgScale = 1.0;
        else if (ev.beat === 'mage_vortex') dmgScale = 0.56;
        else if (ev.beat === 'mage_vortex_pulse') dmgScale = 0.68;
        else if (ev.beat === 'mage_cataclysm') dmgScale = 0.64;
        else if (ev.beat === 'mage_cataclysm_aftershock') dmgScale = 0.58;
        else if (ev.beat === 'mage_sovereign') dmgScale = 0.44;
        else if (ev.beat === 'mage_sovereign_burst') dmgScale = 0.85;
        else if (ev.beat === 'mage_apocalypse_summon') dmgScale = 0.35;
        else if (ev.beat === 'mage_apocalypse_meteor') dmgScale = 0.52;
        else if (ev.beat === 'mage_apocalypse_finale') dmgScale = 0.88;
        else if (ev.beat === 'seraph_orb_maelstrom') dmgScale = 0.66;
        else if (ev.beat === 'seraph_orb_singularity') dmgScale = 0.25;
        else if (ev.beat === 'seraph_orb_singularity_pop') dmgScale = 0.96;
        else if (ev.beat === 'seraph_orb_judgement') dmgScale = 0.45;
        else if (ev.beat === 'seraph_orb_judgement_end') dmgScale = 0.95;

        const tint =
          skillMeta?.form === 'seraph' || (skillMeta?.level ?? 1) >= 40
            ? 0xd97706
            : 0x7e22ce;
        this.applySkillAreaDamage(
          targetCenter,
          aoeRadius,
          Math.max(18, Math.round(baseDmg * dmgScale)),
          tint,
          ev.beat === 'mage_apocalypse_finale' || ev.beat === 'seraph_orb_judgement_end' ? 40 : 28,
          { maxRangeFromPlayer: selfCentered ? aoeRadius : skillRange + aoeRadius },
        );
        if (
          ev.beat !== 'mage_apocalypse_summon' &&
          ev.beat !== 'seraph_orb_singularity'
        ) {
          this.world.spawnSlamShockwave(_skillScratch3.set(targetCenter.x, groundY + 0.08, targetCenter.z), tint);
        }
        const shake =
          ev.beat === 'mage_apocalypse_finale' || ev.beat === 'seraph_orb_judgement_end'
            ? 0.42
            : ev.beat === 'mage_sovereign_burst' || ev.beat === 'mage_cataclysm' || ev.beat === 'seraph_orb_singularity_pop'
              ? 0.3
              : 0.2;
        this.cameraShake = Math.max(this.cameraShake, shake);
      } else if (ev.beat === 'mage_lance') {
        this.applySkillLineDamage(
          ev.worldOrigin,
          resolvedBowAimDir,
          skillRange,
          Math.min(aoeRadius * 0.75, 2.4),
          Math.round(baseDmg * 0.48),
          0xa855f7,
          22,
        );
        this.cameraShake = Math.max(this.cameraShake, 0.18);
      }
      return;
    }

    if (
      ev.kit === 'normal_dagger' ||
      ev.kit === 'seraph_dagger' ||
      (ev.skillId && ev.skillId.startsWith('assassin_'))
    ) {
      const skillId =
        ev.skillId ?? (ev.kit === 'seraph_dagger' ? `assassin_wolf_${ev.slot}` : `assassin_dagger_${ev.slot}`);
      if (
        skillId === 'assassin_dagger_7' ||
        skillId === 'assassin_dagger_8' ||
        skillId === 'assassin_dagger_9'
      ) {
        // Driven frame-accurately by AssassinLv35VfxPlayer / AssassinLv40VfxPlayer / AssassinLv50VfxPlayer
        return;
      }
      const skillMeta = getSkillById(skillId);
      const assDef = getAssassinSkillDef(skillId);
      const skillRange = assDef?.range ?? skillMeta?.range ?? 7.0;
      const aoeRadius = assDef?.aoeRadius ?? skillMeta?.aoeRadius ?? 4.2;
      const selfCentered =
        ev.beat === 'ass_sovereign_domain' ||
        ev.beat === 'wolf_vortex_pull' ||
        ev.beat === 'wolf_vortex_hit' ||
        ev.beat === 'wolf_roar_moon' ||
        ev.beat === 'wolf_roar_burst' ||
        ev.beat === 'wolf_roar_aftershock';
      const targetLocked =
        ev.beat === 'ass_wolf_blink_strike' ||
        ev.beat === 'ass_eclipse_cleave' ||
        ev.beat === 'wolf_pounce_slam';

      const targetCenter = selfCentered
        ? _skillScratch6.set(
            this.charPos.x,
            this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5),
            this.charPos.z,
          )
        : targetLocked
          ? this.findSkillTargetCenter(skillRange, Math.min(5.2, skillRange * 0.65), _skillScratch6)
          : _skillScratch6
              .copy(chestOrigin)
              .addScaledVector(facing, Math.min(2.8, Math.max(1.2, skillRange * 0.38)));

      const groundY = this.world.surfaceHeightAt(targetCenter.x, targetCenter.z, targetCenter.y + 1.5);
      const aheadY = this.world.surfaceHeightAt(
        targetCenter.x + facing.x * 1.1,
        targetCenter.z + facing.z * 1.1,
        groundY + 1.5,
      );
      const slopePitch = THREE.MathUtils.clamp(Math.atan2(groundY - aheadY, 1.1), -0.26, 0.26);
      this.skills.spawnAssassinSkillVfx(skillId, ev.beat, ev.worldOrigin, facing, targetCenter, {
        visualOnly: false,
        groundY,
        slopePitch,
        beatIndex,
        aoeRadius,
        getLeftHandPos: (out) => this.character.getLeftHandWorldPos(out),
        getRightHandPos: (out) => this.character.getRightHandWorldPos(out),
        onCameraShake: (amount) => {
          const cap = this.isMobile ? 0.28 : 0.38;
          this.cameraShake = Math.max(this.cameraShake, Math.min(cap, this.cameraShake + amount));
        },
        onTriggerHitStop: (durationSec) => {
          this.character.triggerHitStop(durationSec);
        },
      });
      playAssassinSkillSoundById(skillId, ev.beat, 0, 1);

      let dmgScale = 0.85;
      switch (ev.beat) {
        case 'ass_shadow_jab':
          dmgScale = 1.0;
          break;
        case 'ass_crimson_step':
          dmgScale = 0.44;
          break;
        case 'ass_crimson_cut':
          dmgScale = 0.72;
          break;
        case 'ass_fang_cross':
        case 'ass_blood_crescent':
          dmgScale = 1.0;
          break;
        case 'ass_phantom_feint_1':
        case 'ass_eclipse_mark':
          dmgScale = 0;
          break;
        case 'ass_phantom_feint_2':
        case 'ass_eclipse_cleave':
          dmgScale = 1.0;
          break;
        case 'ass_wolf_blink_dash':
          dmgScale = 0.28;
          break;
        case 'ass_wolf_blink_strike':
          dmgScale = 0.86;
          break;
        case 'ass_umbral_hit':
          dmgScale = 0.32;
          break;
        case 'ass_sovereign_domain':
          dmgScale = 0.26;
          break;
        case 'ass_sovereign_rift':
          dmgScale = 0.34;
          break;
        case 'ass_sovereign_finisher':
          dmgScale = 0.88;
          break;
        case 'wolf_rend_r':
          dmgScale = 0.48;
          break;
        case 'wolf_rend_l':
          dmgScale = 0.6;
          break;
        case 'wolf_pounce_leap':
          dmgScale = 0.24;
          break;
        case 'wolf_pounce_slam':
          dmgScale = 0.9;
          break;
        case 'wolf_vortex_pull':
          dmgScale = 0.26;
          break;
        case 'wolf_vortex_hit':
          dmgScale = 0.82;
          break;
        case 'wolf_roar_moon':
          dmgScale = 0.28;
          break;
        case 'wolf_roar_burst':
          dmgScale = 0.74;
          break;
        case 'wolf_roar_aftershock':
          dmgScale = 0.42;
          break;
      }

      if (ev.beat === 'wolf_vortex_pull') {
        const pullStep = (assDef?.pullStrength ?? 6.2) * 0.16;
        const maxR = Math.max(14, this.mapData.playableRadius - 1.5);
        for (const m of this.monsters) {
          if (m.state === 'dead' || m.isBoss) continue;
          if (!this.isMonsterOnSameFloor(m, targetCenter.y)) continue;
          const dx = this.charPos.x - m.position.x;
          const dz = this.charPos.z - m.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= aoeRadius && dist > 1.35) {
            const moveDist = Math.min(dist - 1.35, pullStep);
            const nx = m.position.x + (dx / dist) * moveDist;
            const nz = m.position.z + (dz / dist) * moveDist;
            if (Math.hypot(nx, nz) <= maxR) {
              m.position.x = nx;
              m.position.z = nz;
              m.position.y = this.world.surfaceHeightAt(nx, nz, m.position.y + 1.5);
            }
          }
        }
      }

      if (skillId === 'assassin_wolf_4' && ev.beat === 'wolf_roar_burst') {
        this.fenrirBuffTimer = assDef?.buffDurationSec ?? 12;
        this.fenrirAtkMult = 1 + (assDef?.atkBuffPct ?? 0.24);
        this.fenrirSpeedMult = 1 + (assDef?.speedBuffPct ?? 0.28);
        this.pushSystemChatMessage('🐺 เสียงคำรามเฟนเรียร์! พลังโจมตี +24% และความเร็ว +28% (12 วิ)');
      }

      const tint = ev.kit === 'seraph_dagger' ? 0xdc2626 : 0xf43f5e;
      if (dmgScale > 0) {
        const baseDmg = Math.round(36 * (assDef?.damageScale ?? skillMeta?.damageScale ?? 1.0));
        const maxPlayerRange = selfCentered ? aoeRadius : skillRange + aoeRadius;
        const hits = this.applySkillAreaDamage(
          targetCenter,
          aoeRadius,
          Math.max(14, Math.round(baseDmg * dmgScale)),
          tint,
          dmgScale >= 0.7 ? 32 : 20,
          { maxRangeFromPlayer: maxPlayerRange },
        );

        if (dmgScale >= 0.65) {
          this.world.spawnSlamShockwave(_skillScratch3.set(targetCenter.x, groundY + 0.08, targetCenter.z), tint);
        }
        // Strict Hit-Stop: ONLY Human Lv.25+ (assassin_dagger_5..9) & Wolf Slots 3-4 (assassin_wolf_3..4)
        if ((assDef?.hitStopSec ?? 0) > 0 && dmgScale >= 0.3) {
          this.character.triggerHitStop(assDef!.hitStopSec);
        }
        const shakeCap = this.isMobile ? 0.28 : 0.38;
        const rawShake = assDef?.cameraShake ?? 0.18;
        if (dmgScale >= 0.4) {
          this.cameraShake = Math.max(this.cameraShake, Math.min(shakeCap, rawShake));
        }
      }
      return;
    }

    if (ev.kit === 'normal_sword') {
      if (ev.slot === 1) {
        const hitCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, 1.9);
        const hits = this.applySkillAreaDamage(
          hitCenter,
          3.3,
          ev.beat === 'uppercut' ? 50 : 40,
          0x7dd3fc,
          28,
          { maxRangeFromPlayer: 5.2, facingDir: facing, minForwardDot: -0.1 },
        );
        const boltEnd = _skillScratch4;
        if (hits[0]) {
          boltEnd.set(hits[0].position.x, hits[0].position.y + (ev.beat === 'uppercut' ? 2.4 : 1.2), hits[0].position.z);
        } else {
          boltEnd.set(hitCenter.x, hitCenter.y + (ev.beat === 'uppercut' ? 1.8 : 0.1), hitCenter.z);
        }
        this.skills.spawnLightningBolt(ev.worldOrigin, boltEnd, {
          maxAge: 0.3,
          jag: 0.34,
          width: 0.056,
          branches: 3,
          withLight: true,
        });
        this.skills.spawnPhantomSwordSlash(
          hitCenter,
          this.charYaw,
          ev.beat === 'uppercut' ? -0.35 : 0.18,
          ev.beat === 'uppercut' ? Math.PI * 0.45 : 0.48,
          0x7dd3fc,
          0.9,
          1.45,
          0.3,
          11.0,
        );
        if (ev.beat === 'uppercut') {
          this.skills.spawnRadialLightningBurst(boltEnd, 3.2, 6, 0x38bdf8);
          this.skills.spawnPhantomSwordThrust(chestOrigin, facing, 0x38bdf8, 4.4, 1.15, 0.32);
          const gy = this.world.surfaceHeightAt(hitCenter.x, hitCenter.z, this.charPos.y + 1.5);
          this.world.spawnSlamShockwave(_skillScratch4.set(hitCenter.x, gy + 0.08, hitCenter.z), 0x7dd3fc);
          this.cameraShake = 0.2;
        }
        playSfx(ev.beat === 'uppercut' ? 'dual_sword_crit_slash' : 'dual_sword_slash_fast');
        playSfx('lightning_strike_bolt', { delayMs: 65, volume: ev.beat === 'uppercut' ? 0.78 : 0.65, bypassCategoryCooldown: true });
      } else if (ev.slot === 2) {
        const targetPos = this.findSkillTargetCenter(16, 9.5);
        const apexPos = _skillScratch3.set(targetPos.x, targetPos.y + 1.28, targetPos.z);
        this.skills.launchShieldBoomerang(ev.worldOrigin, apexPos, { outboundDamage: 46, returnDamage: 40 });
        this.sound.playShieldThrow();
        playSfx('lightning_strike_bolt', { delayMs: 70, volume: 0.68, bypassCategoryCooldown: true });
      } else if (ev.slot === 3) {
        if (ev.beat === 'shield_raise') {
          this.skills.spawnHandChargeAura(0.45, false);
          this.skills.spawnLightningBolt(
            ev.worldOrigin,
            _skillScratch3.copy(ev.worldOrigin).add(_skillScratch4.set(0, 7.5, 0)),
            { maxAge: 0.28, jag: 0.38, width: 0.044, branches: 2, glowHex: 0x7dd3fc },
          );
          playSfx('lightning_strike_bolt', { volume: 0.72 });
        } else {
          // Bring shield down -> sky lightning bolts strike surrounding monsters!
          let targetCount = 0;
          for (let i = 0; i < this.monsters.length && targetCount < _strikeTargetPool.length; i++) {
            const m = this.monsters[i];
            if (m.state === 'dead') continue;
            if (!this.isMonsterOnSameFloor(m)) continue;
            const d = Math.hypot(m.position.x - this.charPos.x, m.position.z - this.charPos.z);
            if (d <= 15) {
              _strikeTargetPool[targetCount].copy(m.position);
              targetCount++;
            }
          }
          if (targetCount === 0) {
            this.findSkillTargetCenter(15, 5.5, _strikeTargetPool[0]);
            targetCount = 1;
          }
          for (let i = 0; i < targetCount; i++) {
            const tp = _strikeTargetPool[i];
            const skyTop = _skillScratch3.set(
              tp.x + (Math.random() - 0.5) * 1.4,
              tp.y + 15,
              tp.z + (Math.random() - 0.5) * 1.4,
            );
            this.skills.spawnLightningBolt(skyTop, tp, {
              maxAge: 0.38,
              jag: 0.48,
              width: 0.068,
              branches: 3,
              withLight: i === 0,
            });
            this.skills.spawnPhantomSwordPlunge(tp, this.charYaw, 0x0284c7, 1.38, 0.12, 0.12, 0.62);
            this.world.spawnSlamShockwave(tp, 0x0284c7);
            this.applySkillAreaDamage(tp, 3.6, 68, 0x0369a1, 28, { maxRangeFromPlayer: 18.6 });
          }
          this.cameraShake = 0.28;
          playSfx('slam_heavy_echo', { volume: 0.78 });
          playSfx('lightning_storm_heavy', { delayMs: 85, volume: 0.8, bypassCategoryCooldown: true });
        }
      } else {
        // Normal Sword Skill 4: 2 giant slashes + forward thrust wave
        if (ev.beat === 'slash1' || ev.beat === 'slash2') {
          const cleaveCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, 2.2);
          this.applySkillAreaDamage(cleaveCenter, 3.8, 42, 0x0284c7, 26, {
            maxRangeFromPlayer: 6.0,
            facingDir: facing,
            minForwardDot: -0.1,
          });
          const sgn = ev.beat === 'slash1' ? 1 : -1;
          this.skills.spawnPhantomSwordSlash(cleaveCenter, this.charYaw, 0.18, sgn * 0.52, 0x0284c7, 1.0, 1.52, 0.28, sgn * 11.5);
          const arcStart = _skillScratch4.set(cleaveCenter.x - facing.z * 1.8, cleaveCenter.y + 0.4, cleaveCenter.z + facing.x * 1.8);
          const arcEnd = _skillScratch2.set(cleaveCenter.x + facing.z * 1.8, cleaveCenter.y - 0.3, cleaveCenter.z - facing.x * 1.8);
          this.skills.spawnLightningBolt(arcStart, arcEnd, { maxAge: 0.24, jag: 0.32, width: 0.048, branches: 2 });
          playSfx('dual_sword_slash_fast');
          playSfx('lightning_strike_bolt', { delayMs: 60, volume: 0.65, bypassCategoryCooldown: true });
        } else {
          this.skills.launchSwordWave(ev.worldOrigin, facing, { maxRange: 16, damage: 68 });
          this.skills.spawnPhantomSwordThrust(ev.worldOrigin, facing, 0x0369a1, 6.2, 1.25, 0.34);
          this.skills.spawnLightningBolt(
            chestOrigin,
            _skillScratch3.copy(chestOrigin).addScaledVector(facing, 4.5),
            {
              maxAge: 0.24,
              jag: 0.3,
              width: 0.05,
              branches: 2,
              withLight: true,
            },
          );
          this.cameraShake = 0.2;
          playSfx('dual_sword_crit_slash');
          playSfx('lightning_strike_bolt', { delayMs: 70, volume: 0.78, bypassCategoryCooldown: true });
        }
      }
      return;
    }

    if (ev.kit === 'normal_bow') {
      const aimDir = _skillScratch5.set(Math.sin(this.bowAimYaw), 0, Math.cos(this.bowAimYaw)).normalize();
      if (ev.slot === 1) {
        // 3 lightning arrows flying together
        for (const offset of [-0.14, 0, 0.14]) {
          const c = Math.cos(offset);
          const s = Math.sin(offset);
          const dir = _skillScratch3.set(aimDir.x * c - aimDir.z * s, 0.02, aimDir.x * s + aimDir.z * c).normalize();
          this.arrows.launchArrow(ev.worldOrigin, dir, this.monsters, offset === 0 ? this.bowLockedTarget : null, false, false, {
            scale: 1.24,
            speed: 38,
            damage: 44,
            isLightning: true,
            noHoming: offset !== 0,
            maxRange: 18,
            maxLockRange: 18,
          });
        }
        this.skills.spawnRadialLightningBurst(ev.worldOrigin, 2.4, 5, 0x38bdf8);
        playSfx('bow_crit_shot');
        playSfx('lightning_strike_bolt', { delayMs: 65, volume: 0.68, bypassCategoryCooldown: true });
      } else if (ev.slot === 2) {
        // Shoot 3 arrows into the sky + overhead magic rune ring + 3 falling blue lightning arrows
        this.arrows.launchArrow(ev.worldOrigin, ev.forwardDir, this.monsters, null, false, false, {
          isSkyShot: true,
          isLightning: true,
          speed: 34,
          maxAge: 0.38,
        });
        playSfx('bow_crit_shot');
        if (ev.beatIndex === 0) {
          const targetCenter = this.findSkillTargetCenter(18, 8.5);
          this.skills.spawnSkyArrowRain(targetCenter, this.bowLockedTarget, { aoeRadius: 3.2, arrowDamage: 32 });
          playSfx('lightning_storm_heavy', { delayMs: 95, volume: 0.78, bypassCategoryCooldown: true });
        }
      } else if (ev.slot === 3) {
        // Leap somersault ground shot + erupting ground lightning arrows
        const ix = this.charPos.x + facing.x * 2.4;
        const iz = this.charPos.z + facing.z * 2.4;
        const impactCenter = _skillScratch3.set(ix, this.world.surfaceHeightAt(ix, iz, this.charPos.y + 1.5), iz);
        const topStart = _skillScratch4.set(this.charPos.x, this.charPos.y + 2.2, this.charPos.z);
        this.skills.spawnLightningBolt(topStart, impactCenter, {
          maxAge: 0.32,
          jag: 0.3,
          width: 0.056,
          branches: 2,
          withLight: true,
        });
        this.skills.spawnGroundArrowEruption(impactCenter, (sx, sz) =>
          this.world.surfaceHeightAt(sx, sz, this.charPos.y + 1.5),
        );
        this.world.spawnSlamShockwave(impactCenter, 0x38bdf8);
        this.applySkillAreaDamage(impactCenter, 5.4, 66, 0x7dd3fc, 30, { maxRangeFromPlayer: 7.8 });
        this.cameraShake = 0.24;
        playSfx('bow_crit_shot');
        playSfx('lightning_storm_heavy', { delayMs: 85, volume: 0.8, bypassCategoryCooldown: true });
      } else {
        // Spin 360 firing radial lightning arrows & radial lightning arcs around player
        const origin = _skillScratch3.set(this.charPos.x, this.charPos.y + 1.35, this.charPos.z);
        const count = 6;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + beatIndex * 0.52;
          const dir = _skillScratch4.set(Math.sin(ang), 0.02, Math.cos(ang));
          const launchOrigin = _skillScratch5.copy(origin).addScaledVector(dir, 0.6);
          this.arrows.launchArrow(launchOrigin, dir, this.monsters, null, false, false, {
            scale: 1.18,
            speed: 34,
            damage: 42,
            isLightning: true,
            noHoming: true,
            maxRange: 16,
          });
        }
        this.skills.spawnRadialLightningBurst(origin, 6.4, 8, 0x38bdf8);
        playSfx('bow_crit_shot');
        if (beatIndex === 0) {
          playSfx('lightning_storm_heavy', { delayMs: 90, volume: 0.78, bypassCategoryCooldown: true });
        }
      }
      return;
    }

    if (ev.kit === 'seraph_sword') {
      if (ev.slot === 1) {
        if (ev.beat === 'twirl_charge') {
          this.skills.spawnHandChargeAura(0.45, true);
          const lPos = this.character.getLeftHandWorldPos(_skillScratch3);
          const rPos = this.character.getRightHandWorldPos(_skillScratch4);
          _skillScratch5.copy(lPos).addScaledVector(_scratchUp, 2.2);
          this.skills.spawnLightningBolt(lPos, _skillScratch5, { maxAge: 0.38, jag: 0.28, width: 0.042, glowHex: 0x0369a1 });
          _skillScratch5.copy(rPos).addScaledVector(_scratchUp, 2.2);
          this.skills.spawnLightningBolt(rPos, _skillScratch5, { maxAge: 0.38, jag: 0.28, width: 0.042, glowHex: 0x0284c7 });
          this.sound.playDualSwordCombo('valkyrie', 'ds_charge');
        } else {
          // Arms fling open -> omni-directional lightning explosion + orbiting swordaura.glb blades
          const charGy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5);
          const burstPos = _skillScratch3.set(this.charPos.x, this.charPos.y + 1.35, this.charPos.z);
          this.skills.spawnRadialLightningBurst(burstPos, 8.2, 12, 0x0284c7);
          this.skills.spawnVortexCyclone(this.charPos, charGy, 0x0369a1, 0xd97706, 3.2, 1.45, 1, 0.72);
          this.skills.spawnPhantomSwordOrbit(this.charPos, charGy, 0x0284c7, 6, 2.8, 1, 0.78, 1.05);
          const groundBurst = _skillScratch4.set(this.charPos.x, charGy + 0.08, this.charPos.z);
          this.world.spawnSlamShockwave(groundBurst, 0x0284c7);
          this.world.spawnSlamShockwave(groundBurst, 0x0ea5e9);
          this.applySkillAreaDamage(this.charPos, 7.6, 80, 0x0284c7, 36, { maxRangeFromPlayer: 7.6 });
          this.cameraShake = 0.3;
          this.sound.playDualSwordCombo('valkyrie', 'ds_impact');
          playSfx('lightning_storm_heavy', { delayMs: 80, volume: 0.8, bypassCategoryCooldown: true });
        }
      } else if (ev.slot === 2) {
        const hitCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, 2.3);
        const gy = this.world.surfaceHeightAt(hitCenter.x, hitCenter.z, this.charPos.y + 1.5);
        const isRight = ev.beat === 'right_slash';
        this.applySkillAreaDamage(hitCenter, 4.2, isRight ? 64 : 54, 0x0284c7, 30, {
          maxRangeFromPlayer: 6.5,
          facingDir: facing,
          minForwardDot: -0.1,
        });
        this.skills.spawnSlashCrescentBurst(
          hitCenter,
          this.charYaw,
          0.16,
          isRight ? -0.52 : 0.52,
          0x0369a1,
          0xd97706,
          0.85,
          2.2,
          0.3,
          isRight ? -10.5 : 10.5,
        );
        this.skills.spawnPhantomSwordSlash(
          hitCenter,
          this.charYaw,
          0.16,
          isRight ? -0.52 : 0.52,
          isRight ? 0xd97706 : 0x0284c7,
          1.05,
          1.62,
          0.32,
          isRight ? -12.5 : 12.5,
        );
        const p1 = _skillScratch4.set(hitCenter.x + (isRight ? 2.2 : -2.2), hitCenter.y + 0.8, hitCenter.z + 0.5);
        const p2 = _skillScratch5.set(hitCenter.x + (isRight ? -2.2 : 2.2), hitCenter.y - 0.4, hitCenter.z - 0.5);
        this.skills.spawnLightningBolt(p1, p2, { maxAge: 0.32, jag: 0.38, width: 0.06, branches: 3, withLight: true });
        this.world.spawnSlamShockwave(_skillScratch4.set(hitCenter.x, gy + 0.08, hitCenter.z), 0x0284c7);
        this.cameraShake = 0.22;
        this.sound.playDualSwordCombo('valkyrie', isRight ? 'ds_impact' : 'ds_flurry');
        playSfx('lightning_strike_bolt', { delayMs: 65, volume: 0.72, bypassCategoryCooldown: true });
      } else if (ev.slot === 3) {
        if (ev.beat === 'left_cleave') {
          const cleaveCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, 2.0);
          this.applySkillAreaDamage(cleaveCenter, 3.6, 44, 0x0284c7, 22, {
            maxRangeFromPlayer: 5.6,
            facingDir: facing,
            minForwardDot: -0.1,
          });
          this.skills.spawnSlashCrescentBurst(cleaveCenter, this.charYaw, 0.2, 0.48, 0x0369a1, 0x0ea5e9, 0.72, 1.85, 0.26, 9.5);
          this.skills.spawnPhantomSwordSlash(cleaveCenter, this.charYaw, 0.2, 0.48, 0x0284c7, 0.98, 1.48, 0.28, 11.5);
          this.skills.spawnLightningBolt(chestOrigin, cleaveCenter, { maxAge: 0.22, jag: 0.25, width: 0.044 });
          this.sound.playDualSwordCombo('valkyrie', 'ds_flurry');
        } else if (ev.beat === 'dual_plunge_jump') {
          this.world.spawnPunchSparks(chestOrigin, _scratchUp, 22, 0x0284c7);
          this.sound.playJump();
          this.sound.playDualSwordCombo('valkyrie', 'ds_charge');
        } else {
          // Dual-sword earth plunge lightning blast + dual plunging swordaura.glb blades
          const groundPos = _skillScratch3.set(
            this.charPos.x,
            this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y + 1.5),
            this.charPos.z,
          );
          _skillScratch4.set(groundPos.x, groundPos.y + 0.6, groundPos.z);
          this.skills.spawnRadialLightningBurst(_skillScratch4, 7.2, 10, 0x0284c7);
          this.skills.spawnGroundFissure(groundPos, this.charYaw, groundPos.y, 0x0369a1, 0xd97706, 2.05, 0.75);
          this.skills.spawnPhantomSwordPlunge(groundPos, this.charYaw, 0x0284c7, 1.75, 0.16, 0.26, 0.72);
          this.skills.spawnPhantomSwordPlunge(groundPos, this.charYaw, 0xd97706, 1.75, 0.16, -0.26, 0.72);
          for (let b = 0; b < 5; b++) {
            const a = (b / 5) * Math.PI * 2;
            const bx = groundPos.x + Math.cos(a) * 2.5;
            const bz = groundPos.z + Math.sin(a) * 2.5;
            const bEnd = _skillScratch4.set(bx, groundPos.y, bz);
            const bTop = _skillScratch5.set(bx, groundPos.y + 12, bz);
            this.skills.spawnLightningBolt(bTop, bEnd, {
              maxAge: 0.38,
              jag: 0.44,
              width: 0.062,
              branches: 2,
              withLight: b === 0,
            });
          }
          this.world.spawnSlamShockwave(groundPos, 0x0284c7);
          this.world.spawnSlamShockwave(groundPos, 0xd97706);
          this.applySkillAreaDamage(groundPos, 6.6, 96, 0x0369a1, 38, { maxRangeFromPlayer: 6.6 });
          this.cameraShake = 0.38;
          this.sound.playDualSwordCombo('valkyrie', 'ds_slam');
          playSfx('lightning_storm_heavy', { delayMs: 95, volume: 0.82, bypassCategoryCooldown: true });
        }
      } else {
        // Skill 4: 4 light-speed flashes + beat 5 colossal God-Sword drop
        if (ev.beat === 'light_slash') {
          const hitCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, 2.5);
          this.applySkillAreaDamage(hitCenter, 4.4, 32, 0x0284c7, 18, {
            maxRangeFromPlayer: 6.9,
            facingDir: facing,
            minForwardDot: -0.1,
          });
          const sgn = beatIndex % 2 === 0 ? 1 : -1;
          this.skills.spawnSlashCrescentBurst(hitCenter, this.charYaw, 0.14, sgn * 0.56, 0x0369a1, 0xd97706, 0.9, 2.25, 0.24, sgn * 12.0);
          this.skills.spawnPhantomSwordSlash(hitCenter, this.charYaw, 0.14, sgn * 0.56, 0x0284c7, 1.05, 1.58, 0.28, sgn * 14.0);
          this.skills.spawnPhantomSwordThrust(chestOrigin, facing, 0xd97706, 5.2, 1.12, 0.28);
          const offX = (Math.random() - 0.5) * 3.4;
          const offZ = (Math.random() - 0.5) * 3.4;
          _skillScratch4.set(hitCenter.x - offX, hitCenter.y + 1.4, hitCenter.z - offZ);
          _skillScratch5.set(hitCenter.x + offX, hitCenter.y - 0.5, hitCenter.z + offZ);
          this.skills.spawnLightningBolt(_skillScratch4, _skillScratch5, {
            maxAge: 0.2,
            jag: 0.3,
            width: 0.048,
            branches: 2,
            withLight: beatIndex === 0,
          });
          this.sound.playDualSwordCombo('valkyrie', 'ds_judgement_flurry');
        } else {
          const dropCenter = this.findSkillTargetCenter(8.0, 4.8);
          this.skills.spawnGodDrop(dropCenter, false, { aoeRadius: 7.2, damage: 126 });
          this.sound.playDualSwordCombo('valkyrie', 'ds_judgement_cast');
          playSfx('lightning_strike_bolt', { delayMs: 85, volume: 0.78, bypassCategoryCooldown: true });
        }
      }
      return;
    }

    // seraph_bow
    const aimDir = _skillScratch5.set(Math.sin(this.bowAimYaw), 0, Math.cos(this.bowAimYaw)).normalize();
    if (ev.slot === 1) {
      // Giant arrow straight ahead + giant glowing avian wings
      this.skills.spawnWingBurst(ev.worldOrigin, aimDir);
      this.arrows.launchArrow(ev.worldOrigin, aimDir, this.monsters, this.bowLockedTarget, false, true, {
        scale: 2.55,
        speed: 45,
        damage: 104,
        isLightning: true,
        hitRadius: 2.1,
        maxRange: 20,
        maxLockRange: 20,
        sparkTintHex: 0x0284c7,
      });
      this.skills.spawnRadialLightningBurst(ev.worldOrigin, 3.6, 6, 0x0369a1);
      this.cameraShake = 0.22;
      this.sound.playBowSkillLayer('phoenix', beatIndex);
    } else if (ev.slot === 2) {
      // Sky shot + Colossal celestial arrow drop
      this.arrows.launchArrow(ev.worldOrigin, ev.forwardDir, this.monsters, null, false, true, {
        isSkyShot: true,
        isLightning: true,
        scale: 1.5,
        speed: 38,
        maxAge: 0.36,
        sparkTintHex: 0x0284c7,
      });
      const dropCenter = this.findSkillTargetCenter(20, 8.5);
      this.skills.spawnGodDrop(dropCenter, true, { aoeRadius: 6.5, damage: 112 });
      this.sound.playBowSkillLayer('apocalypse', 0);
    } else if (ev.slot === 3) {
      // 3 shots: normal, 360 spin, leap-backward shot
      const scale = beatIndex === 1 ? 1.28 : beatIndex === 2 ? 1.55 : 1.9;
      const dmg = beatIndex === 1 ? 50 : beatIndex === 2 ? 62 : 80;
      this.arrows.launchArrow(ev.worldOrigin, aimDir, this.monsters, this.bowLockedTarget, false, true, {
        scale,
        speed: 40,
        damage: dmg,
        isLightning: true,
        hitRadius: beatIndex === 3 ? 1.75 : 1.35,
        maxRange: 20,
        maxLockRange: 20,
        sparkTintHex: 0x0284c7,
      });
      this.skills.spawnSlashCrescentBurst(ev.worldOrigin, this.bowAimYaw, 0.1, beatIndex % 2 === 0 ? 0.38 : -0.38, 0x0369a1, 0x0ea5e9, 0.6, 1.65, 0.24, 10.5);
      if (beatIndex >= 2) {
        this.skills.spawnRadialLightningBurst(ev.worldOrigin, beatIndex === 3 ? 5.2 : 3.6, 7, 0x0284c7);
      }
      this.sound.playBowSkillLayer('starlight', beatIndex);
    } else {
      // Stand raising bow/hands skyward + Ground & Sky Magic Rune Rings + Lightning Prison Cage Compress
      const cageCenter = this.findSkillTargetCenter(18, 6.5);
      this.skills.spawnHandChargeAura(1.9, true);
      this.skills.spawnLightningCage(cageCenter, cageCenter.y, { maxRadius: 6.8, tickDamage: 18, detonateDamage: 136 });
      this.sound.playBowSkillLayer('lightning', beatIndex);
    }
  }

  private cancelScheduledCombatAudio(): void {
    if (this.activeBowAirVolleyAudioCancel) {
      this.activeBowAirVolleyAudioCancel();
      this.activeBowAirVolleyAudioCancel = null;
    }
    if (this.activeNormalAttackAudioCancel) {
      this.activeNormalAttackAudioCancel();
      this.activeNormalAttackAudioCancel = null;
    }
  }

  private startAirSpecialFromJump(): void {
    if (this.character.weaponMode === 'bow') {
      const facing = _moveVec.set(Math.sin(this.charYaw), 0, Math.cos(this.charYaw));
      const lockedOk =
        this.lockedTarget &&
        this.lockedTarget.state !== 'dead' &&
        Math.hypot(this.lockedTarget.position.x - this.charPos.x, this.lockedTarget.position.z - this.charPos.z) <= 10.0;
      const target = lockedOk
        ? this.lockedTarget
        : this.arrows.findBestTarget(this.charPos, facing, this.monsters, 10.0);
      this.bowLockedTarget = target;
      if (target) {
        this.bowAimYaw = Math.atan2(target.position.x - this.charPos.x, target.position.z - this.charPos.z);
      } else {
        this.bowAimYaw = this.charYaw;
      }
      if (this.character.triggerBowAirVolley()) {
        const gyNow = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y);
        const airHeight = Math.max(0, this.charPos.y - gyNow);
        const maxVy = Math.sqrt(Math.max(0.2, 2.45 - airHeight) * this.gravity);
        const minVy = airHeight < 0.8 ? 4.4 : 1.5;
        this.verticalVel = THREE.MathUtils.clamp(this.verticalVel, minVy, Math.max(minVy, maxVy));
        this.cancelScheduledCombatAudio();
        this.syncSoundHpRatio();
        this.activeBowAirVolleyAudioCancel = this.sound.playBowJumpVolleyStart(
          0,
          1,
          this.getPlayerHpRatio(),
        );
        this.sendCombatCast({
          action: 'air_volley',
          skillId: 'air_volley',
          yaw: this.bowAimYaw,
          targetPos: this.charPos,
        });
      }
      return;
    }

    if (this.character.triggerPlungeSlash()) {
      if (this.characterClass === 'assassin') {
        this.verticalVel = Math.min(8.8, Math.max(this.verticalVel, 0) + 6.4);
        _scratchDir.set(Math.sin(this.charYaw), 0, Math.cos(this.charYaw)).normalize();
        this.skills.spawnAssassinPlungeVanishVfx(this.charPos, _scratchDir);
      } else if (this.verticalVel > -1.0 && this.verticalVel < 4.5) {
        this.verticalVel = 5.2;
      }
      this.syncSoundHpRatio();
      this.sound.playCharacterVocal(this.characterClass, 'short', this.getPlayerHpRatio());
      if (this.character.weaponMode === 'orb') {
        playMageSound('mage_orb_pulse', 0.85);
      } else if (!playSfx('dual_sword_crit_slash')) {
        this.sound.playSwordSlash(2);
      }
      this.sendCombatCast({
        action: 'plunge',
        skillId: 'plunge',
        yaw: this.charYaw,
        targetPos: this.charPos,
      });
    }
  }

  private setLockedTarget(target: DemonMonster | null, isManual = false): void {
    const valid = target && target.state !== 'dead' ? target : null;
    if (valid && this.chestTargetLocked) {
      this.chestTargetLocked = false;
      this.dungeonChest?.setLocked(false);
    }
    if (this.lockedTarget && this.lockedTarget !== valid) {
      this.lockedTarget.setLocked(false);
    }
    this.lockedTarget = valid;
    this.manualTargetLocked = Boolean(valid && isManual);
    if (valid) {
      valid.setLocked(true);
      this.bowLockedTarget = valid;
    } else {
      this.bowLockedTarget = null;
      if (!this.chestTargetLocked) {
        this.autoAttackActive = false;
      }
    }
    this.hudThrottle = 1;
  }

  private findBestMonsterForLock(maxDist = 6.0): DemonMonster | null {
    return this.pickSmartTarget(maxDist, { keepSticky: true, stickyPadding: 1.5 });
  }

  private tryLockMonsterFromTap(clientX: number, clientY: number, isMouseLeftClick = false): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const tapPxX = clientX - rect.left;
    const tapPxY = clientY - rect.top;

    // 0. Check tap on shared world drop orb
    this.tapNdc.set((tapPxX / rect.width) * 2 - 1, -(tapPxY / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.tapNdc, this.camera);
    const clickedDropId = this.worldDrops?.tryPickDropRay(this.raycaster, this.charPos);
    if (clickedDropId) {
      this.collectDropById(clickedDropId);
      return;
    }

    // 0b. Check tap on Blacksmith NPC or Interactive Shopkeeper NPC when nearby
    if (this.blacksmithNpc && this.nearbyBlacksmith) {
      this.rayHitsScratch.length = 0;
      this.raycaster.intersectObject(this.blacksmithNpc.group, true, this.rayHitsScratch);
      if (this.rayHitsScratch.length > 0 && this.onBlacksmithInteract) {
        this.onBlacksmithInteract();
        return;
      }
    }
    if (this.nearbyShopNpc && this.onShopInteract) {
      const shopNpc = this.villageNpcs.find((n) => n.kind === 'shopkeeper');
      if (shopNpc) {
        this.rayHitsScratch.length = 0;
        this.raycaster.intersectObject(shopNpc.group, true, this.rayHitsScratch);
        if (this.rayHitsScratch.length > 0) {
          this.onShopInteract();
          return;
        }
      }
    }
    if (this.nearbySkillMaster && this.onSkillMasterInteract) {
      const skillNpc = this.villageNpcs.find((n) => n.kind === 'skill_master');
      if (skillNpc) {
        this.rayHitsScratch.length = 0;
        this.raycaster.intersectObject(skillNpc.group, true, this.rayHitsScratch);
        if (this.rayHitsScratch.length > 0) {
          this.onSkillMasterInteract();
          return;
        }
      }
    }
    if (this.nearbyVillageChief && this.onVillageChiefInteract) {
      const chiefNpc = this.villageNpcs.find((n) => n.kind === 'village_chief');
      if (chiefNpc) {
        this.rayHitsScratch.length = 0;
        this.raycaster.intersectObject(chiefNpc.group, true, this.rayHitsScratch);
        if (this.rayHitsScratch.length > 0) {
          this.onVillageChiefInteract();
          return;
        }
      }
    }
    if (this.nearbyGuard && this.onGuardInteract && this.guards.length > 0) {
      this.rayHitsScratch.length = 0;
      this.raycaster.intersectObject(this.guards[0].group, true, this.rayHitsScratch);
      if (this.rayHitsScratch.length > 0) {
        this.onGuardInteract();
        return;
      }
    }

    // 0c. Check tap on another player character in 3D scene
    const pickedPlayer = this.remotePlayers?.pickPlayerRay(
      this.raycaster,
      tapPxX,
      tapPxY,
      this.camera,
      rect.width,
      rect.height,
    );
    if (pickedPlayer) {
      this.selectPlayerTarget(pickedPlayer);
      return;
    }

    // 0d. Check tap on Demon Dungeon Boss Chest (clickable via 3D raycast or screen tap radius)
    const activeChest = this.getActiveDungeonChest();
    if (activeChest) {
      let chestHit = false;
      this.tapHeadWorld.set(activeChest.position.x, activeChest.position.y + 0.9, activeChest.position.z);
      const camDistChest = this.camera.position.distanceTo(this.tapHeadWorld);
      if (camDistChest <= 58) {
        this.tapProj.copy(this.tapHeadWorld).project(this.camera);
        if (this.tapProj.z > -1 && this.tapProj.z < 1) {
          const cx = (this.tapProj.x * 0.5 + 0.5) * rect.width;
          const cy = (-this.tapProj.y * 0.5 + 0.5) * rect.height;
          const chestTapRadiusPx = THREE.MathUtils.clamp(125 * (7.5 / Math.max(2.4, camDistChest)), 46, 110);
          if (Math.hypot(tapPxX - cx, tapPxY - cy) <= chestTapRadiusPx) {
            chestHit = true;
          }
        }
        if (!chestHit) {
          this.rayHitsScratch.length = 0;
          this.raycaster.intersectObject(activeChest.group, true, this.rayHitsScratch);
          if (this.rayHitsScratch.length > 0) {
            chestHit = true;
          }
        }
      }
      if (chestHit) {
        this.setChestTargetLocked(true);
        if (!this.pvpState.active) {
          this.clearSelectedPlayerTarget();
        }
        const dxC = activeChest.position.x - this.charPos.x;
        const dzC = activeChest.position.z - this.charPos.z;
        const distC = Math.hypot(dxC, dzC);
        if (distC > 0.05) {
          this.charYaw = Math.atan2(dxC, dzC);
        }
        if (!this.isPlayerDead && !this.character.isTransforming()) {
          this.autoAttackActive = true;
          const isRanged = this.character.weaponMode === 'bow' || this.character.weaponMode === 'orb';
          const strikeReach = isRanged
            ? 10.0
            : (this.character.transformed ? 2.85 : this.character.armorEquipped ? 2.45 : 2.05) + 1.25 * 0.65;
          if (distC <= strikeReach && this.character.canAutoNormalAttack()) {
            this.executeNormalAttackOnCurrentTarget();
          }
        }
        return;
      }
    }

    // 1. Prioritized tap detection directly on monster/boss head (screen-space radius scaled by camera distance)
    let bestHeadMob: DemonMonster | null = null;
    let bestHeadScore = Infinity;

    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead') continue;
      if (!this.isMonsterOnSameFloor(m)) continue;
      m.getHeadWorldPos(this.tapHeadWorld);
      this.tapProj.copy(this.tapHeadWorld).project(this.camera);
      if (this.tapProj.z <= -1 || this.tapProj.z >= 1) continue;

      const hx = (this.tapProj.x * 0.5 + 0.5) * rect.width;
      const hy = (-this.tapProj.y * 0.5 + 0.5) * rect.height;
      const camDist = this.camera.position.distanceTo(this.tapHeadWorld);
      if (camDist > 42) continue;

      const headRadiusPx = THREE.MathUtils.clamp((m.isBoss ? 145 : 92) * (7.5 / Math.max(2.4, camDist)), 34, 82);
      const pxDist = Math.hypot(tapPxX - hx, tapPxY - hy);
      if (pxDist <= headRadiusPx) {
        const score = pxDist + camDist * 0.5;
        if (score < bestHeadScore) {
          bestHeadScore = score;
          bestHeadMob = m;
        }
      }
    }

    if (bestHeadMob) {
      this.setLockedTarget(bestHeadMob, true);
      if (!this.pvpState.active) {
        this.clearSelectedPlayerTarget();
      }
      return;
    }

    // 2. Fallback 3D raycast onto any monster mesh (head/body/wings)
    let closestHitDist = Infinity;
    let rayMob: DemonMonster | null = null;

    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead') continue;
      if (!this.isMonsterOnSameFloor(m)) continue;
      const camDist = this.camera.position.distanceTo(m.position);
      if (camDist > 44) continue;
      this.rayHitsScratch.length = 0;
      this.raycaster.intersectObject(m.group, true, this.rayHitsScratch);
      if (this.rayHitsScratch.length > 0 && this.rayHitsScratch[0].distance < closestHitDist) {
        closestHitDist = this.rayHitsScratch[0].distance;
        rayMob = m;
      }
    }

      if (rayMob) {
        this.clearMouseMoveTarget();
        this.setLockedTarget(rayMob, true);
        if (!this.pvpState.active) {
          this.clearSelectedPlayerTarget();
        }
      } else {
        // Tapping empty ground/sky clears target lock (except during PVP where opponent stays locked)
        this.setChestTargetLocked(false);
        this.setLockedTarget(null);
        if (!this.pvpState.active) {
          this.clearSelectedPlayerTarget();
        }
        // PC mouse click-to-move: raycast onto ground plane at player elevation
        if (isMouseLeftClick && !this.isMobile && !this.isPlayerDead) {
          this.mouseMovePlane.setFromNormalAndCoplanarPoint(
            _scratchUp,
            _scratchOrigin.set(this.charPos.x, this.charPos.y, this.charPos.z),
          );
          if (this.raycaster.ray.intersectPlane(this.mouseMovePlane, this.mouseMoveHit)) {
            const distFromPlayer = Math.hypot(
              this.mouseMoveHit.x - this.charPos.x,
              this.mouseMoveHit.z - this.charPos.z,
            );
            if (distFromPlayer >= 0.65 && distFromPlayer <= 160) {
              if (this.questAutoWalkKind) {
                this.stopQuestAutoWalk('manual');
              }
              this.setMouseMoveDestination(this.mouseMoveHit.x, this.mouseMoveHit.z);
            }
          }
        }
      }
    }

  private executeNormalAttackOnCurrentTarget(wasSliding = false): boolean {
    const isRanged = this.character.weaponMode === 'bow' || this.character.weaponMode === 'orb';
    const pvpT = this.getActivePvpTarget();
    let resolvedRangedTarget: DemonMonster | null = null;
    if (isRanged && !pvpT) {
      const maxRange = wasSliding ? 22.0 : 12.0;
      const lockedValid =
        this.lockedTarget &&
        this.lockedTarget.state !== 'dead' &&
        Math.hypot(this.lockedTarget.position.x - this.charPos.x, this.lockedTarget.position.z - this.charPos.z) <= maxRange
          ? this.lockedTarget
          : null;
      if (wasSliding) {
        resolvedRangedTarget = lockedValid ?? this.findBestMonsterForLock(14.0);
      } else {
        const facing = _moveVec.set(Math.sin(this.charYaw), 0, Math.cos(this.charYaw));
        resolvedRangedTarget = lockedValid ?? this.arrows.findBestTarget(this.charPos, facing, this.monsters, 12.0);
      }
    }

    const activeChest = !pvpT && !resolvedRangedTarget ? this.getActiveDungeonChest() : null;
    const chestWithinAim =
      activeChest &&
      (this.chestTargetLocked ||
        Math.hypot(activeChest.position.x - this.charPos.x, activeChest.position.z - this.charPos.z) <=
          (isRanged ? 22.0 : 8.0))
        ? activeChest
        : null;

    const started = this.character.triggerAttack(
      Boolean(wasSliding && (this.character.weaponMode === 'orb' || resolvedRangedTarget || pvpT || chestWithinAim)),
    );
    if (!started) return false;
    if (isRanged) {
      if (pvpT) {
        this.slideLungeYaw = wasSliding ? this.charYaw : null;
        this.bowLockedTarget = null;
        this.autoAttackActive = true;
        this.bowAimYaw = Math.atan2(pvpT.position.x - this.charPos.x, pvpT.position.z - this.charPos.z);
      } else if (wasSliding) {
        this.slideLungeYaw = resolvedRangedTarget || chestWithinAim ? this.charYaw : null;
        this.bowLockedTarget = resolvedRangedTarget;
        if (resolvedRangedTarget) {
          if (this.lockedTarget !== resolvedRangedTarget) {
            this.setLockedTarget(resolvedRangedTarget);
          }
          this.autoAttackActive = true;
          this.bowAimYaw = Math.atan2(
            resolvedRangedTarget.position.x - this.charPos.x,
            resolvedRangedTarget.position.z - this.charPos.z,
          );
        } else if (chestWithinAim) {
          this.autoAttackActive = true;
          this.bowAimYaw = Math.atan2(
            chestWithinAim.position.x - this.charPos.x,
            chestWithinAim.position.z - this.charPos.z,
          );
        } else {
          this.bowAimYaw = this.charYaw;
        }
      } else {
        this.slideLungeYaw = null;
        this.bowLockedTarget = resolvedRangedTarget;
        if (resolvedRangedTarget) {
          this.bowAimYaw = Math.atan2(
            resolvedRangedTarget.position.x - this.charPos.x,
            resolvedRangedTarget.position.z - this.charPos.z,
          );
        } else if (chestWithinAim) {
          this.bowAimYaw = Math.atan2(
            chestWithinAim.position.x - this.charPos.x,
            chestWithinAim.position.z - this.charPos.z,
          );
        } else {
          this.bowAimYaw = this.charYaw;
        }
      }
      if (this.character.weaponMode === 'orb') {
        this.charYaw = this.bowAimYaw;
      }
      if (this.wsConnected) {
        const netTargetPos = pvpT
          ? pvpT.position
          : resolvedRangedTarget
            ? resolvedRangedTarget.position
            : chestWithinAim
              ? chestWithinAim.position
              : this.charPos;
        this.sendCombatCast({
          action: 'attack',
          skillId: `basic_attack_${this.character.weaponMode}`,
          comboStep: this.character.currentCombo,
          yaw: this.bowAimYaw,
          isSlideCombo: wasSliding,
          targetPos: netTargetPos,
        });
      }
      if (this.character.weaponMode === 'bow') {
        this.sound.playBowDraw();
      } else {
        playMageSound('mage_orb_pulse', 0.65);
      }
    } else {
      this.slideLungeYaw = null;
      if (pvpT) {
        const dx = pvpT.position.x - this.charPos.x;
        const dz = pvpT.position.z - this.charPos.z;
        const dist = Math.hypot(dx, dz);
        if (dx * dx + dz * dz > 0.01 && (!wasSliding || dist <= 10.0)) {
          this.charYaw = Math.atan2(dx, dz);
        }
        if (wasSliding && dist <= 10.0) {
          this.autoAttackActive = true;
        }
      } else if (this.lockedTarget && this.lockedTarget.state !== 'dead') {
        const dx = this.lockedTarget.position.x - this.charPos.x;
        const dz = this.lockedTarget.position.z - this.charPos.z;
        const dist = Math.hypot(dx, dz);
        if (dx * dx + dz * dz > 0.01 && (!wasSliding || dist <= 10.0)) {
          this.charYaw = Math.atan2(dx, dz);
        }
        if (wasSliding && dist <= 10.0) {
          this.autoAttackActive = true;
        }
      } else if (chestWithinAim) {
        const dx = chestWithinAim.position.x - this.charPos.x;
        const dz = chestWithinAim.position.z - this.charPos.z;
        const dist = Math.hypot(dx, dz);
        if (dx * dx + dz * dz > 0.01 && (!wasSliding || dist <= 10.0)) {
          this.charYaw = Math.atan2(dx, dz);
        }
        if (wasSliding && dist <= 10.0) {
          this.autoAttackActive = true;
        }
      }
      if (this.wsConnected) {
        this.sendCombatCast({
          action: 'attack',
          skillId: `basic_attack_${this.character.weaponMode}`,
          comboStep: this.character.currentCombo,
          yaw: this.charYaw,
          isSlideCombo: wasSliding,
          targetPos: pvpT ? pvpT.position : this.lockedTarget ? this.lockedTarget.position : this.charPos,
        });
      }
      if (this.activeNormalAttackAudioCancel) {
        this.activeNormalAttackAudioCancel();
        this.activeNormalAttackAudioCancel = null;
      }
      const combo = this.character.currentCombo;
      const isHeavyCombo = combo === 3 || wasSliding;
      if (this.character.weaponMode === 'dagger' || this.characterClass === 'assassin') {
        this.syncSoundHpRatio();
        if (this.character.transformed) {
          playWolfClawSound(combo, 0, 1);
        } else if (this.equippedGear.dagger !== 'none') {
          playAssassinDaggerAttack(combo, isHeavyCombo, 0, 1);
        } else {
          this.activeNormalAttackAudioCancel = this.sound.playPunchAttackSynced(combo);
        }
      } else if (this.equippedGear.sword !== 'none' || this.character.transformed) {
        this.syncSoundHpRatio();
        this.activeNormalAttackAudioCancel = this.sound.playSwordAttackSynced(
          combo,
          isHeavyCombo,
          this.getPlayerHpRatio(),
        );
      } else {
        this.activeNormalAttackAudioCancel = this.sound.playPunchAttackSynced(combo);
      }
    }
    return true;
  }

  public triggerAttack(): void {
    if (this.isPlayerDead || this.character.isTransforming()) return;
    if (this.comboModeActive) {
      this.triggerComboAttack();
      return;
    }
    const now = performance.now() * 0.001;
    this.lastAttackPressTime = now;
    const wasSliding = this.character.isSliding();

    const isBow = this.character.weaponMode === 'bow';
    const isOrb = this.character.weaponMode === 'orb';
    const isRanged = isBow || isOrb;
    const lockRange = isRanged ? 12.0 : 6.0;
    const pvpT = this.getActivePvpTarget();
    let target = !pvpT && this.lockedTarget && this.lockedTarget.state !== 'dead' ? this.lockedTarget : null;
    let targetDist = pvpT
      ? Math.hypot(pvpT.position.x - this.charPos.x, pvpT.position.z - this.charPos.z)
      : target
        ? Math.hypot(target.position.x - this.charPos.x, target.position.z - this.charPos.z)
        : Infinity;

    if (!wasSliding && !pvpT) {
      let preserveManual = false;
      if (target && targetDist <= lockRange && this.manualTargetLocked) {
        preserveManual = true;
      } else {
        const nearTarget = this.findBestMonsterForLock(lockRange);
        if (nearTarget) {
          target = nearTarget;
          targetDist = Math.hypot(target.position.x - this.charPos.x, target.position.z - this.charPos.z);
        }
      }
      if (target && targetDist <= lockRange) {
        if (preserveManual) {
          this.bowLockedTarget = target;
        } else {
          this.setLockedTarget(target, false);
        }
        this.autoAttackActive = true;
      } else if (!target) {
        const chest = this.getActiveDungeonChest();
        if (chest) {
          const chestDist = Math.hypot(chest.position.x - this.charPos.x, chest.position.z - this.charPos.z);
          if (this.chestTargetLocked || chestDist <= (isRanged ? 22.0 : 12.0)) {
            this.setChestTargetLocked(true);
            this.autoAttackActive = true;
          }
        }
      }
    } else if (!wasSliding && pvpT && targetDist <= lockRange) {
      this.autoAttackActive = true;
    }

    // Simultaneous Jump + Attack OR airborne Attack -> Front-Flip Sword Stab OR Single Mid-Air 3-Arrow Bow Volley!
    if (!wasSliding && (!this.isGrounded || this.jumpCrouchTimer > 0 || now - this.lastJumpPressTime <= 0.24)) {
      if (isBow && !this.character.canTriggerBowAirVolley()) {
        return;
      }
      if (this.isGrounded) {
        this.launchJumpNow(isBow ? 0.88 : 1.04);
      }
      this.startAirSpecialFromJump();
      return;
    }

    // Sword mode (within 6m, when NOT sliding): sprint in to attack rather than swinging in air
    const meleeTargetPos = pvpT ? pvpT.position : target ? target.position : null;
    const meleeTargetRad = pvpT ? pvpT.bodyRadius : target ? target.stats.bodyRadius : 0;
    if (!wasSliding && !isRanged && meleeTargetPos && targetDist <= lockRange) {
      const strikeReach =
        (this.character.transformed ? 2.85 : this.character.armorEquipped ? 2.45 : 2.05) +
        meleeTargetRad * 0.65;
      if (targetDist > strikeReach) {
        this.charYaw = Math.atan2(meleeTargetPos.x - this.charPos.x, meleeTargetPos.z - this.charPos.z);
        return;
      }
    }

    // Ranged mode (Bow / Orb): lock target up to 12m, approach to 10m before firing
    if (!wasSliding && isRanged && meleeTargetPos && targetDist <= 12.0 && targetDist > 10.0) {
      this.charYaw = Math.atan2(meleeTargetPos.x - this.charPos.x, meleeTargetPos.z - this.charPos.z);
      return;
    }

    this.executeNormalAttackOnCurrentTarget(wasSliding);
  }

  public triggerPunch(): void {
    this.triggerAttack();
  }

  public equipGearPiece(
    piece: GearPieceSlot,
    tier: GearSlotTier,
    gearUid?: string,
  ): { ok: boolean; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    if (!this.inventory.gearItems) {
      this.reconcileCurrentInventoryGear();
    }
    let chosenInst: GearPieceInstance | undefined;
    if (tier !== 'none') {
      if (this.characterClass === 'knight' && (piece === 'bow' || piece === 'orb' || piece === 'dagger')) {
        return { ok: false, message: 'อาชีพ Knight สามารถใช้อาวุธดาบคู่เท่านั้น' };
      }
      if (this.characterClass === 'elf' && (piece === 'sword' || piece === 'orb' || piece === 'dagger')) {
        return { ok: false, message: 'อาชีพ Elf สามารถใช้อาวุธธนูเท่านั้น' };
      }
      if (this.characterClass === 'mage' && (piece === 'sword' || piece === 'bow' || piece === 'dagger')) {
        return { ok: false, message: 'อาชีพ Mage สามารถใช้อาวุธคฑาเวทเท่านั้น' };
      }
      if (this.characterClass === 'assassin' && (piece === 'sword' || piece === 'bow' || piece === 'orb')) {
        return { ok: false, message: 'อาชีพ Assassin สามารถใช้อาวุธกริชคู่เท่านั้น' };
      }
      const items = this.inventory.gearItems ?? [];
      if (gearUid) {
        chosenInst = items.find(
          (g) => g.id === gearUid && g.tier === tier && g.piece === piece && g.count > 0,
        );
      }
      if (!chosenInst) {
        const candidates = items
          .filter((g) => g.tier === tier && g.piece === piece && g.count > 0)
          .sort((a, b) => {
            if (b.upgradeLevel !== a.upgradeLevel) return b.upgradeLevel - a.upgradeLevel;
            return scoreSpecialOptions(b.specialOptions) - scoreSpecialOptions(a.specialOptions);
          });
        chosenInst = candidates[0];
      }
      const pieceOwned = Boolean(chosenInst) || (this.inventory.pieceCounts[tier]?.[piece] ?? 0) > 0;
      const fullSetOwned = (this.inventory.setCounts[tier] ?? 0) > 0;
      if (!pieceOwned && !fullSetOwned) {
        return { ok: false, message: 'ยังไม่มีชิ้นส่วนอุปกรณ์นี้ในกระเป๋า' };
      }
      const def = ARMOR_SET_DEFS[tier];
      if (this.playerLevel < def.requiredLevel) {
        return {
          ok: false,
          message: `ต้องมีเลเวล ${def.requiredLevel} ขึ้นไป (ปัจจุบัน Lv.${this.playerLevel})`,
        };
      }
      if (!chosenInst && fullSetOwned) {
        chosenInst = this.addGearItemToInventory(tier, piece, 0, undefined, 1);
      }
    }

    const prevMaxHp = this.getPlayerStats().maxHp;
    this.equippedGear[piece] = tier;
    if (!this.inventory.equippedGearIds) {
      this.inventory.equippedGearIds = {};
    }
    if (tier === 'none') {
      delete this.inventory.equippedGearIds[piece];
    } else if (chosenInst) {
      this.inventory.equippedGearIds[piece] = chosenInst.id;
    }
    this.reconcileCurrentInventoryGear();
    this.equippedSet = getDominantArmorTier(this.equippedGear);
    const hasAnyBodyArmor =
      this.equippedGear.helm !== 'none' ||
      this.equippedGear.armor !== 'none' ||
      this.equippedGear.arms !== 'none' ||
      this.equippedGear.boots !== 'none';
    const shouldShowArmor =
      piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots'
        ? tier !== 'none'
          ? true
          : hasAnyBodyArmor
        : this.character.armorEquipped;

    this.character.applyEquippedGear(this.equippedGear, shouldShowArmor);
    this.syncCharacterUpgradeVisuals();
    const nextMaxHp = this.getPlayerStats().maxHp;
    if (nextMaxHp > prevMaxHp) {
      this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    } else if (this.playerHp > nextMaxHp) {
      this.playerHp = nextMaxHp;
    }

    const tint = tier === 'none' ? 0xe2e8f0 : this.getTierAccentTint(tier);
    this.world.spawnPunchSparks(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z),
      _scratchUp,
      20,
      tint,
    );
    if (!playSfx('pickup_item_equip')) {
      this.sound.playCrystalHit();
    }
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
    if (tier === 'none') {
      return { ok: true, message: `ถอด${PIECE_SLOT_LABEL_TH[piece]}ออกแล้ว` };
    }
    const eqUpg =
      this.inventory.gearItems?.find((g) => g.id === this.inventory.equippedGearIds?.[piece])
        ?.upgradeLevel ?? 0;
    return {
      ok: true,
      message: `สวมใส่${PIECE_SLOT_LABEL_TH[piece]} (${ARMOR_SET_DEFS[tier].shortName}${eqUpg > 0 ? ` +${eqUpg}` : ''}) แล้ว!`,
    };
  }

  public equipArmorSet(tier: ArmorSetTier): { ok: boolean; message: string } {
    if (this.activeTrade) {
      return { ok: false, message: 'กำลังแลกเปลี่ยนไอเทม กรุณาปิดหน้าต่างเทรดก่อนทำรายการ' };
    }
    if (!this.inventory.gearItems) {
      this.reconcileCurrentInventoryGear();
    }
    const fullSetOwned = this.inventory.setCounts[tier] ?? 0;
    const anyPieceOwned = GEAR_PIECE_ORDER.some((p) => (this.inventory.pieceCounts[tier]?.[p] ?? 0) > 0);
    if (fullSetOwned <= 0 && !anyPieceOwned) {
      return { ok: false, message: 'ยังไม่มีชุดเกราะนี้ในกระเป๋า' };
    }
    const def = ARMOR_SET_DEFS[tier];
    if (this.playerLevel < def.requiredLevel) {
      return {
        ok: false,
        message: `ต้องมีเลเวล ${def.requiredLevel} ขึ้นไป (ปัจจุบัน Lv.${this.playerLevel})`,
      };
    }

    const prevMaxHp = this.getPlayerStats().maxHp;
    this.equippedSet = tier;
    if (!this.inventory.equippedGearIds) {
      this.inventory.equippedGearIds = {};
    }
    for (const p of GEAR_PIECE_ORDER) {
      if (this.characterClass === 'knight' && (p === 'bow' || p === 'orb' || p === 'dagger')) continue;
      if (this.characterClass === 'elf' && (p === 'sword' || p === 'orb' || p === 'dagger')) continue;
      if (this.characterClass === 'mage' && (p === 'sword' || p === 'bow' || p === 'dagger')) continue;
      if (this.characterClass === 'assassin' && (p === 'sword' || p === 'bow' || p === 'orb')) continue;
      if (fullSetOwned > 0 || (this.inventory.pieceCounts[tier]?.[p] ?? 0) > 0) {
        const bestInst = (this.inventory.gearItems ?? [])
          .filter((g) => g.tier === tier && g.piece === p && g.count > 0)
          .sort((a, b) => {
            if (b.upgradeLevel !== a.upgradeLevel) return b.upgradeLevel - a.upgradeLevel;
            return scoreSpecialOptions(b.specialOptions) - scoreSpecialOptions(a.specialOptions);
          })[0];
        this.equippedGear[p] = tier;
        if (bestInst) {
          this.inventory.equippedGearIds[p] = bestInst.id;
        }
      }
    }
    this.reconcileCurrentInventoryGear();
    this.character.applyEquippedGear(this.equippedGear, true);
    this.syncCharacterUpgradeVisuals();
    const nextMaxHp = this.getPlayerStats().maxHp;
    if (nextMaxHp > prevMaxHp) {
      this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    } else if (this.playerHp > nextMaxHp) {
      this.playerHp = nextMaxHp;
    }

    const tint = this.getTierAccentTint(tier);
    this.world.spawnSlamShockwave(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
      tint,
    );
    this.world.spawnPunchSparks(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z),
      _scratchUp,
      28,
      tint,
    );
    if (!playSfx('pickup_item_equip')) {
      this.sound.playTransform(tier === 'lv40' || tier === 'lv50' || tier === 'lv75');
    }
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return { ok: true, message: `สวมใส่ ${def.nameTh} แล้ว!` };
  }

  public setArmorEquipped(equipped: boolean): void {
    this.character.setArmorEquipped(equipped);
    this.syncCharacterUpgradeVisuals();
    const maxHp = this.getPlayerStats().maxHp;
    if (this.playerHp > maxHp) {
      this.playerHp = maxHp;
    }
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  public setWeaponMode(_mode: WeaponMode): void {
    const lockedMode: WeaponMode =
      this.characterClass === 'elf'
        ? 'bow'
        : this.characterClass === 'mage'
          ? 'orb'
          : this.characterClass === 'assassin'
            ? 'dagger'
            : 'sword';
    this.autoAttackActive = false;
    this.character.setWeaponMode(lockedMode);
    this.syncCharacterUpgradeVisuals();
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  public toggleWeaponMode(): WeaponMode {
    const lockedMode: WeaponMode =
      this.characterClass === 'elf'
        ? 'bow'
        : this.characterClass === 'mage'
          ? 'orb'
          : this.characterClass === 'assassin'
            ? 'dagger'
            : 'sword';
    this.autoAttackActive = false;
    this.character.setWeaponMode(lockedMode);
    this.syncCharacterUpgradeVisuals();
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
    return lockedMode;
  }

  public setCameraPreset(preset: CameraPreset): void {
    if (preset === 'close') {
      this.targetCamDist = BASE_CAM_DIST * 0.65;
      this.targetCamPitch = 0.2;
      this.camLookOffsetY = 1.55;
    } else if (preset === 'standard') {
      this.targetCamDist = BASE_CAM_DIST;
      this.targetCamPitch = 0.24;
      this.camLookOffsetY = 1.48;
    } else {
      // Wide scenic view tilted gently upward to showcase both character and Floating Castle
      this.targetCamDist = BASE_CAM_DIST * 2.2;
      this.targetCamPitch = 0.14;
      this.camLookOffsetY = 1.85;
    }
  }

  public setZoomMultiplier(mult: number): void {
    const clamped = THREE.MathUtils.clamp(mult, MIN_CAM_DIST / BASE_CAM_DIST, 5.0);
    this.targetCamDist = clamped * BASE_CAM_DIST;
  }

  public adjustZoomMultiplier(delta: number): void {
    const current = this.targetCamDist / BASE_CAM_DIST;
    this.setZoomMultiplier(current + delta);
  }

  public setGrassCullDistance(meters: number): void {
    this.grassField?.setCullDistance(meters);
    this.hudThrottle = 1;
  }

  public setGrassLodDistance(meters: number): void {
    this.grassField?.setLodDistance(meters);
    this.hudThrottle = 1;
  }

  public setGrassEnabled(enabled: boolean): void {
    this.grassField?.setEnabled(enabled);
    this.hudThrottle = 1;
  }

  private renderSceneWithStats(frameDeltaMs: number): void {
    const measureFull = this.settings.showProfiler;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const ext = measureFull ? this.gpuTimerExt : null;

    if (ext && this.gpuPendingQuery) {
      const available = gl.getQueryParameter(this.gpuPendingQuery, gl.QUERY_RESULT_AVAILABLE);
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      if (available && !disjoint) {
        const ns = gl.getQueryParameter(this.gpuPendingQuery, gl.QUERY_RESULT) as number;
        this.perfGpuMs = Math.round((ns / 1_000_000) * 100) / 100;
        gl.deleteQuery(this.gpuPendingQuery);
        this.gpuPendingQuery = null;
      } else if (disjoint) {
        gl.deleteQuery(this.gpuPendingQuery);
        this.gpuPendingQuery = null;
      }
    }

    let startedQuery: WebGLQuery | null = null;
    if (ext && !this.gpuPendingQuery) {
      startedQuery = gl.createQuery();
      if (startedQuery) {
        gl.beginQuery(ext.TIME_ELAPSED_EXT, startedQuery);
      }
    }

    vfxLightPool.sync(this.settings.quality !== 'low');
    const rStart = performance.now();
    if (this.settings.hdrEnabled && this.composer) {
      try {
        if (measureFull) {
          this.renderer.info.autoReset = false;
          this.renderer.info.reset();
          this.composer.render();
          this.renderer.info.autoReset = true;
        } else {
          this.composer.render();
        }
      } catch (err) {
        this.renderer.info.autoReset = true;
        console.warn('[GameEngine] HDR composer render failed; falling back to direct render:', err);
        this.disposeComposer();
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    const renderElapsedMs = performance.now() - rStart;

    if (ext && startedQuery) {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      this.gpuPendingQuery = startedQuery;
    }

    const clampedFrameMs = THREE.MathUtils.clamp(frameDeltaMs, 1, 250);
    const instantFps = 1000 / clampedFrameMs;
    this.perfSmoothedFrameMs = this.perfSmoothedFrameMs * 0.9 + clampedFrameMs * 0.1;
    this.perfSmoothedFps = this.perfSmoothedFps * 0.88 + instantFps * 0.12;
    this.perfSmoothedRenderMs = this.perfSmoothedRenderMs * 0.88 + renderElapsedMs * 0.12;
    this.perfLastDrawCalls = this.renderer.info.render.calls;
    this.perfLastTriangles = this.renderer.info.render.triangles;
  }

  private buildPerfSnapshot(): PerfSnapshot {
    const grassStats: GrassTelemetry = this.grassField
      ? this.grassField.getStats()
      : {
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
          cullDistanceM: 0,
          lodDistanceM: 0,
        };
    return {
      fps: Math.round(this.perfSmoothedFps),
      frameMs: Math.round(this.perfSmoothedFrameMs * 10) / 10,
      renderPassMs: Math.round(this.perfSmoothedRenderMs * 100) / 100,
      gpuMs: this.perfGpuMs,
      drawCalls: this.perfLastDrawCalls,
      triangles: this.perfLastTriangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      programs: this.renderer.info.programs?.length ?? 0,
      shadowMapRes: this.renderer.shadowMap.enabled ? this.sunLight.shadow.mapSize.x : 0,
      shadowsEnabled: this.renderer.shadowMap.enabled,
      lightsCount: 3,
      dpr: Math.round(this.renderer.getPixelRatio() * 100) / 100,
      grass: grassStats,
    };
  }

  public applySettings(next: GameSettings): void {
    const prevQuality = this.settings.quality;
    const prevHdr = this.settings.hdrEnabled;
    const firstApply = !this.qualityAppliedOnce;
    this.settings = { ...next };
    soundManager.applyMixSettings({
      masterVolume: next.masterVolume,
      bgmVolume: next.bgmVolume,
      sfxVolume: next.sfxVolume,
      sfxMuted: false,
      vocalMuted: false,
    });

    if (firstApply || prevQuality !== next.quality) {
      this.qualityAppliedOnce = true;
      this.adaptiveDprScale = 1.0;
      this.slowFrameCount = 0;
      const targetDpr = this.computeTargetDpr(next.quality);
      const w = Math.max(1, this.container.clientWidth || window.innerWidth);
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.far = this.computeCameraFar(next.quality);
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(targetDpr);
      this.renderer.setSize(w, h);
      if (this.composer) {
        this.composer.setPixelRatio(targetDpr);
        this.composer.setSize(w, h);
      }
      if (this.bloomPass) {
        const bloomScale = this.isMobile ? 0.32 : 0.45;
        this.bloomPass.resolution.set(
          Math.max(1, Math.floor(w * bloomScale)),
          Math.max(1, Math.floor(h * bloomScale)),
        );
      }

      const shadowsOn = !this.isSoftwareGl && next.quality !== 'low';
      this.renderer.shadowMap.enabled = shadowsOn;
      this.renderer.shadowMap.autoUpdate = false;
      this.sunLight.castShadow = shadowsOn;
      const targetShadowSize = getOptimalShadowMapSize(next.quality, this.isMobile);
      if (shadowsOn && targetShadowSize > 0 && this.sunLight.shadow.mapSize.x !== targetShadowSize) {
        this.sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      this.shadowLastSnapX = Number.NaN;
      this.renderer.shadowMap.needsUpdate = shadowsOn;

      this.grassField.setQuality(next.quality);
      this.world.setQuality(next.quality);
      applyOptimalTextureAnisotropy(
        this.scene,
        this.renderer.capabilities.getMaxAnisotropy(),
        next.quality,
        this.isMobile,
      );
      ensureFrustumCullingAndBounds(this.scene);
      this.skills.setQuality(next.quality);
      this.arrows.setQuality(next.quality);
      this.archerWindVfx?.setQuality(next.quality);
      this.stormPhoenixVfx?.setQuality(next.quality);
      this.elfLv35Vfx?.setQuality(next.quality);
      this.elfLv40Vfx?.setQuality(next.quality);
      this.mageLv35Vfx?.setQuality(next.quality);
      this.mageLv40Vfx?.setQuality(next.quality);
      this.mageLv50Vfx?.setQuality(next.quality);
      this.knightLv35Vfx?.setQuality(next.quality);
      this.knightLv40Vfx?.setQuality(next.quality);
      this.knightLv50Vfx?.setQuality(next.quality);
      this.assassinLv35Vfx?.setQuality(next.quality);
      this.assassinLv40Vfx?.setQuality(next.quality);
      this.assassinLv50Vfx?.setQuality(next.quality);
      this.remotePlayers?.setQuality(next.quality);
      this.bossSkillVfx?.setQuality(next.quality);
    }

    if (firstApply || prevHdr !== next.hdrEnabled || prevQuality !== next.quality) {
      if (next.hdrEnabled && next.quality !== 'low' && !this.isSoftwareGl) {
        const w = Math.max(1, this.container.clientWidth || window.innerWidth);
        const h = Math.max(1, this.container.clientHeight || window.innerHeight);
        this.ensureComposer(w, h, this.computeTargetDpr(next.quality));
      } else {
        this.disposeComposer();
      }
    }

    if (firstApply || prevHdr !== next.hdrEnabled || prevQuality !== next.quality) {
      this.updateLightingAndPost();
    }
  }

  private updateLightingAndPost(): void {
    const mode = this.atmosphere;
    const hdr = this.settings.hdrEnabled;
    const q = this.settings.quality;

    this.renderer.toneMapping = hdr ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;

    if (this.mapData.biome === 'demon_cave') {
      this.scene.environment = this.twilightEnvRT.texture;
      this.scene.environmentIntensity = hdr ? 1.28 : 1.05;
      this.sunLight.color.set(0xffc8b4);
      this.sunLight.intensity = hdr ? 2.05 : 1.75;
      this.hemiLight.color.set(0xff9e8a);
      this.hemiLight.groundColor.set(0x5c3038);
      this.hemiLight.intensity = 1.42;
      this.rimLight.color.set(0xfda4af);
      this.rimLight.intensity = 1.18;
      this.renderer.toneMappingExposure = hdr ? 1.28 : 1.18;
      if (this.bloomPass) {
        this.bloomPass.strength = q === 'low' ? 0.0 : q === 'medium' ? 0.14 : 0.18;
        this.bloomPass.radius = 0.52;
        this.bloomPass.threshold = 1.06;
      }
      return;
    }

    if (this.mapData.biome === 'ghost_wasteland') {
      this.scene.environment = this.twilightEnvRT.texture;
      this.scene.environmentIntensity = hdr ? 1.28 : 1.05;
      this.sunLight.color.set(0xe2dcff);
      this.sunLight.intensity = hdr ? 2.05 : 1.72;
      this.hemiLight.color.set(0xa5b4fc);
      this.hemiLight.groundColor.set(0x433b63);
      this.hemiLight.intensity = 1.32;
      this.rimLight.color.set(0x7ff5e3);
      this.rimLight.intensity = 1.05;
      this.renderer.toneMappingExposure = hdr ? 1.22 : 1.12;
      if (this.bloomPass) {
        this.bloomPass.strength = q === 'low' ? 0.0 : q === 'medium' ? 0.14 : 0.18;
        this.bloomPass.radius = 0.52;
        this.bloomPass.threshold = 1.06;
      }
      return;
    }

    if (this.mapData.biome === 'pharaoh_temple') {
      this.scene.environment = this.twilightEnvRT.texture;
      this.scene.environmentIntensity = hdr ? 0.85 : 0.68;
      this.sunLight.color.set(0xffe1b5);
      this.sunLight.intensity = hdr ? 1.85 : 1.52;
      this.hemiLight.color.set(0xfde68a);
      this.hemiLight.groundColor.set(0x36281c);
      this.hemiLight.intensity = 0.92;
      this.rimLight.color.set(0xf59e0b);
      this.rimLight.intensity = 0.72;
      this.renderer.toneMappingExposure = hdr ? 1.1 : 1.02;
      if (this.bloomPass) {
        this.bloomPass.strength = q === 'low' ? 0.0 : q === 'medium' ? 0.14 : 0.18;
        this.bloomPass.radius = 0.54;
        this.bloomPass.threshold = 1.06;
      }
      return;
    }

    if (this.mapData.biome === 'demon_dungeon') {
      this.scene.environment = this.twilightEnvRT.texture;
      this.scene.environmentIntensity = hdr ? 1.35 : 1.12;
      this.sunLight.color.set(0xffd4b0);
      this.sunLight.intensity = hdr ? 2.35 : 1.98;
      this.hemiLight.color.set(0xffa770);
      this.hemiLight.groundColor.set(0x59342c);
      this.hemiLight.intensity = 1.38;
      this.rimLight.color.set(0xff8254);
      this.rimLight.intensity = 1.18;
      this.renderer.toneMappingExposure = hdr ? 1.26 : 1.15;
      if (this.bloomPass) {
        this.bloomPass.strength = q === 'low' ? 0.0 : q === 'medium' ? 0.16 : 0.21;
        this.bloomPass.radius = 0.52;
        this.bloomPass.threshold = 1.04;
      }
      return;
    }

    if (this.mapData.biome === 'ice_valley') {
      this.scene.environment = mode === 'day' ? this.dayEnvRT.texture : this.twilightEnvRT.texture;
      this.scene.environmentIntensity = hdr ? 1.18 : 0.92;
      this.sunLight.color.set(mode === 'day' ? 0xeef6ff : 0xbad7ff);
      this.sunLight.intensity = hdr ? (mode === 'day' ? 2.35 : 1.6) : mode === 'day' ? 1.85 : 1.3;
      this.hemiLight.color.set(mode === 'day' ? 0xd2ebff : 0x5ba3d9);
      this.hemiLight.groundColor.set(0x64829c);
      this.hemiLight.intensity = mode === 'day' ? 1.05 : 0.82;
      this.rimLight.color.set(0x7dd3fc);
      this.rimLight.intensity = mode === 'day' ? 0.78 : 0.88;
      this.renderer.toneMappingExposure = hdr ? 1.04 : 0.98;
      if (this.bloomPass) {
        this.bloomPass.strength = q === 'low' ? 0.0 : q === 'medium' ? 0.15 : 0.19;
        this.bloomPass.radius = 0.55;
        this.bloomPass.threshold = 1.02;
      }
      return;
    }

    if (mode === 'day') {
      this.scene.environment = this.dayEnvRT.texture;
      this.scene.environmentIntensity = hdr ? 1.12 : 0.85;
      this.sunLight.color.set(0xfff0d4);
      this.sunLight.intensity = hdr ? 2.25 : 1.72;
      this.hemiLight.color.set(0xbbe6ff);
      this.hemiLight.groundColor.set(0x355c32);
      this.hemiLight.intensity = hdr ? 0.82 : 0.68;
      this.rimLight.color.set(0x7ee8fa);
      this.rimLight.intensity = hdr ? 0.62 : 0.42;
      this.renderer.toneMappingExposure = hdr ? 1.08 : 1.0;
      if (this.bloomPass) {
        this.bloomPass.strength = q === 'low' ? 0.0 : q === 'medium' ? 0.11 : 0.15;
        this.bloomPass.radius = 0.52;
        this.bloomPass.threshold = 1.08;
      }
    } else {
      this.scene.environment = this.twilightEnvRT.texture;
      this.scene.environmentIntensity = hdr ? 1.0 : 0.78;
      this.sunLight.color.set(0xa5b4fc);
      this.sunLight.intensity = hdr ? 1.38 : 1.12;
      this.hemiLight.color.set(0x38bdf8);
      this.hemiLight.groundColor.set(0x142621);
      this.hemiLight.intensity = hdr ? 0.7 : 0.62;
      this.rimLight.color.set(0x5eead4);
      this.rimLight.intensity = hdr ? 0.72 : 0.52;
      this.renderer.toneMappingExposure = hdr ? 1.12 : 1.0;
      if (this.bloomPass) {
        this.bloomPass.strength = q === 'low' ? 0.0 : q === 'medium' ? 0.15 : 0.19;
        this.bloomPass.radius = 0.55;
        this.bloomPass.threshold = 1.05;
      }
    }
  }

  public setAtmosphere(mode: AtmosphereMode): void {
    this.atmosphere = mode;
    this.world.setAtmosphere(mode);
    this.updateLightingAndPost();
  }

  public setPaused(paused: boolean): void {
    this.gameplayPaused = paused;
    if (!paused) {
      this.lastFrameMs = performance.now();
      this.clock.getDelta();
      this.syncDungeonRemainingFromWallClock();
      this.emitHudSnapshot(); // Push fresh HUD snapshot immediately on resume
      this.handleResize();
    } else {
      this.keys.clear();
      this.activePointers.clear();
      this.lastPinchDist = null;
      this.joystickVec.x = 0;
      this.joystickVec.y = 0;
      this.warmRenderPending = true;
    }
  }

  private resolveMapZoneBgmKey(): BgmKey {
    switch (this.mapData.biome) {
      case 'village': {
        if (this.charPos.z > 34) return 'bgm_tree_village';
        if (this.charPos.z < 24) return 'bgm_knight_village';
        return this.activeZoneBgmKey === 'bgm_tree_village'
          ? 'bgm_tree_village'
          : 'bgm_knight_village';
      }
      case 'heaven_forest':
        return 'bgm_forest_arena';
      case 'demon_cave':
        return 'bgm_demon_cave';
      case 'ghost_wasteland':
        return 'bgm_graveyard';
      case 'pharaoh_temple':
        return 'bgm_pharaoh_temple';
      case 'demon_dungeon': {
        const room = getDemonDungeonRoomAt(this.charPos.x, this.charPos.z);
        if (room.index === 3) return 'bgm_dungeon_miniboss';
        if (room.index === 5) return 'bgm_dungeon_finalboss';
        return 'bgm_dungeon_wave';
      }
      case 'ice_valley':
        return 'bgm_forest_arena';
      default:
        return 'bgm_knight_village';
    }
  }

  private syncSceneBgm(force = false): void {
    if (this.gameplayPaused || this.portalTransitioning || this.disposed) return;
    const nextKey = this.resolveMapZoneBgmKey();
    if (!force && this.activeZoneBgmKey === nextKey && soundManager.getCurrentBgmKey() === nextKey) {
      return;
    }
    this.activeZoneBgmKey = nextKey;
    playBgm(nextKey, 0.4);
  }

  public startGameplay(): void {
    this.setPaused(false);
    this.syncSceneBgm(true);
  }

  public getCurrentMapId(): string {
    return this.mapData.mapId;
  }

  public getActiveUserId(): string | null {
    return this.activeUserId;
  }

  public getActiveSlotId(): CharacterSlotId | null {
    return this.activeSlotId;
  }

  public getStoryQuestState(): StoryQuestState {
    return this.storyQuestState;
  }

  public applyPlayerSave(save: PlayerSaveData, restoreCoords = false, isGm?: boolean): void {
    this.activeUserId = save.userId || null;
    this.activeSlotId = save.slotId ?? null;
    if (typeof isGm === 'boolean') {
      this.isGmAccount = isGm;
    }
    this.characterNameLocked = Boolean(save.characterNameLocked);
    const rawSavedName = typeof save.displayName === 'string' ? save.displayName : '';
    this.playerDisplayName =
      this.characterNameLocked && rawSavedName.length >= 1 && rawSavedName.length <= 48
        ? rawSavedName
        : sanitizeSafeCharacterName(
            save.displayName,
            this.playerDisplayName || 'Knight',
            48,
            { allowGm: this.isGmAccount },
          );
    this.claimedLevelRewards = Array.isArray(save.claimedLevelRewards)
      ? save.claimedLevelRewards.filter((lv) => typeof lv === 'number' && Number.isFinite(lv))
      : [];
    this.playerLevel = Math.min(MAX_PLAYER_LEVEL, Math.max(1, Math.round(save.level)));
    this.playerExp = this.playerLevel >= MAX_PLAYER_LEVEL ? 0 : Math.min(MAX_TOTAL_EXP_LV100, Math.max(0, Math.round(save.exp)));
    this.storyQuestStorageKey = buildStoryQuestStorageKey({
      userId: save.userId,
      slotId: save.slotId,
      displayName: this.playerDisplayName,
      characterClass: save.characterClass,
    });
    this.storyQuestState = loadLocalStoryQuestState(this.storyQuestStorageKey);
    this.syncStoryNpcBadges();
    this.syncQuestIconsOnMonsters();
    this.emitHudSnapshot();
    this.monstersSlain = Math.max(0, Math.round(save.monstersSlain));
    this.bossesSlain = Math.max(0, Math.round(save.bossesSlain ?? 0));
    this.manaHits = Math.max(0, Math.round(save.manaHits));
    this.highestDamage = Math.max(0, Math.round(save.highestDamage ?? 0));
    const setCounts: Record<ArmorSetTier, number> = {
      lv1: Math.min(999, Math.max(1, Math.round(save.setCounts?.lv1 ?? save.starterSets ?? 1))),
      lv10: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv10 ?? 0))),
      lv20: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv20 ?? save.kings1Sets ?? 0))),
      lv30: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv30 ?? save.kings2Sets ?? 0))),
      lv40: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv40 ?? 0))),
      lv50: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv50 ?? 0))),
      lv75: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv75 ?? 0))),
    };

    const resolvedVpsClass = resolveFirstCharacterClassId(
      save.classId,
      save.class_id,
      save.characterClass,
    );
    const resolvedClass: CharacterClass = resolvedVpsClass
      ? toPlayableCharacterClass(resolvedVpsClass)
      : 'knight';
    const classStarterWeapon: GearPieceSlot =
      resolvedClass === 'elf'
        ? 'bow'
        : resolvedClass === 'mage'
          ? 'orb'
          : resolvedClass === 'assassin'
            ? 'dagger'
            : 'sword';
    const starterGearForClass = createStarterEquippedGear(resolvedClass);

    this.allocatedStats = sanitizeAllocatedStats(save.allocatedStats, this.playerLevel);

    const pieceCounts: GearPieceCounts = createInitialPieceCounts(1, resolvedClass);
    const rawPieces = save.pieceCounts as Partial<Record<string, Partial<Record<GearPieceSlot, number>>>> | undefined;
    for (const tier of ARMOR_SET_ORDER) {
      const legacyTierKey = tier === 'lv1' ? 'starter' : tier === 'lv20' ? 'kings1' : tier === 'lv30' ? 'kings2' : null;
      const tierSrc = rawPieces?.[tier] ?? (legacyTierKey ? rawPieces?.[legacyTierKey] : undefined);
      const bundleCount = setCounts[tier] ?? 0;
      for (const piece of GEAR_PIECE_ORDER) {
        const savedCnt = tierSrc?.[piece];
        const isStarterOwnPiece =
          tier === 'lv1' &&
          (piece === classStarterWeapon ||
            piece === 'helm' ||
            piece === 'armor' ||
            piece === 'arms' ||
            piece === 'boots' ||
            piece === 'ring' ||
            piece === 'neck');
        pieceCounts[tier][piece] =
          typeof savedCnt === 'number' && Number.isFinite(savedCnt)
            ? Math.min(999, Math.max(isStarterOwnPiece ? 1 : 0, Math.round(savedCnt)))
            : isStarterOwnPiece
              ? Math.max(1, bundleCount)
              : bundleCount;
      }
    }

    const gearUpgradeLevels: GearUpgradeLevels = createInitialUpgradeLevels();
    const rawUpgrades = save.gearUpgradeLevels as Partial<Record<string, Partial<Record<GearPieceSlot, number>>>> | undefined;
    for (const tier of ARMOR_SET_ORDER) {
      const legacyTierKey = tier === 'lv1' ? 'starter' : tier === 'lv20' ? 'kings1' : tier === 'lv30' ? 'kings2' : null;
      const tierSrc = rawUpgrades?.[tier] ?? (legacyTierKey ? rawUpgrades?.[legacyTierKey] : undefined);
      for (const piece of GEAR_PIECE_ORDER) {
        const savedLv = tierSrc?.[piece];
        gearUpgradeLevels[tier][piece] =
          typeof savedLv === 'number' && Number.isFinite(savedLv)
            ? Math.min(MAX_UPGRADE_LEVEL, Math.max(0, Math.round(savedLv)))
            : 0;
      }
    }

    const gearSpecialOptions = sanitizeGearSpecialOptions(save.gearSpecialOptions);

    this.inventory = {
      gold: Math.max(0, Math.round(save.gold ?? DEFAULT_INVENTORY.gold)),
      cash: Math.min(100_000_000, Math.max(0, Math.round(save.cash ?? 0))),
      cashPotions: sanitizeCashPotionsRecord(save.cashPotions),
      utilityScrolls: sanitizeUtilityScrollsRecord(save.utilityScrolls),
      savedLocations: sanitizeSavedLocations(save.savedLocations),
      sealedOptionScrolls: sanitizeSealedOptionScrolls(save.sealedOptionScrolls),
      hpPotions: Math.min(999, Math.max(0, Math.round(save.hpPotions ?? DEFAULT_INVENTORY.hpPotions))),
      expPotions: Math.min(999, Math.max(0, Math.round(save.expPotions ?? 0))),
      divineElixirs: Math.min(999, Math.max(0, Math.round(save.divineElixirs ?? DEFAULT_INVENTORY.divineElixirs))),
      warpScrolls: Math.min(999, Math.max(0, Math.round(save.warpScrolls ?? DEFAULT_INVENTORY.warpScrolls))),
      transformScrolls: Math.min(9999, Math.max(0, Math.round(save.transformScrolls ?? DEFAULT_INVENTORY.transformScrolls))),
      dungeonTickets: Math.min(999, Math.max(0, Math.round(save.dungeonTickets ?? 0))),
      manaShards: Math.min(9999, Math.max(0, Math.round(save.manaShards ?? 0))),
      ancientKeys: Math.min(9999, Math.max(0, Math.round(save.ancientKeys ?? 0))),
      magicScrolls: Math.min(9999, Math.max(0, Math.round(save.magicScrolls ?? 0))),
      beastTrophies: Math.min(9999, Math.max(0, Math.round(save.beastTrophies ?? 0))),
      bossCores: Math.min(999, Math.max(0, Math.round(save.bossCores ?? 0))),
      crystalSeals: Math.min(9999999, Math.max(0, Math.round(save.crystalSeals ?? 0))),
      upgradeStonesNormal: Math.min(99999, Math.max(0, Math.round(save.upgradeStonesNormal ?? 0))),
      upgradeStonesHigh: Math.min(99999, Math.max(0, Math.round(save.upgradeStonesHigh ?? 0))),
      upgradeStonesSuper: Math.min(99999, Math.max(0, Math.round(save.upgradeStonesSuper ?? 0))),
      miningGloves: Math.min(999, Math.max(0, Math.round(save.miningGloves ?? 0))),
      miningGloveDurability: Math.min(100, Math.max(0, Math.round(save.miningGloveDurability ?? 0))),
      setCounts,
      pieceCounts,
      gearUpgradeLevels,
      gearSpecialOptions,
    };

    const candidateSet: ArmorSetTier = normalizeArmorSetTier(save.equippedSet, 'lv1');
    const nextGear: EquippedGearMap = { ...starterGearForClass };
      const rawGear = save.equippedGear as Partial<Record<string, unknown>> | undefined;
    if (rawGear && typeof rawGear === 'object') {
      for (const piece of GEAR_PIECE_ORDER) {
        const t = normalizeGearSlotTier(rawGear[piece], starterGearForClass[piece]);
        if (t === 'none') {
          // Preserve unequipped state on EVERY slot (including weapons)
          nextGear[piece] = 'none';
        } else {
          // Ignore foreign class weapons if present in legacy saves
          if (
            (resolvedClass === 'knight' && (piece === 'bow' || piece === 'orb' || piece === 'dagger')) ||
            (resolvedClass === 'elf' && (piece === 'sword' || piece === 'orb' || piece === 'dagger')) ||
            (resolvedClass === 'mage' && (piece === 'sword' || piece === 'bow' || piece === 'dagger')) ||
            (resolvedClass === 'assassin' && (piece === 'sword' || piece === 'bow' || piece === 'orb'))
          ) {
            nextGear[piece] = 'none';
            continue;
          }
          const hasPiece = (this.inventory.pieceCounts[t]?.[piece] ?? 0) > 0 || (this.inventory.setCounts[t] ?? 0) > 0;
          const meetsLv = this.playerLevel >= ARMOR_SET_DEFS[t].requiredLevel;
          nextGear[piece] = hasPiece && meetsLv ? t : starterGearForClass[piece];
        }
      }
    } else if (candidateSet !== 'lv1') {
      const ownsCandidate = (this.inventory.setCounts[candidateSet] ?? 0) > 0;
      const meetsReqLevel = this.playerLevel >= ARMOR_SET_DEFS[candidateSet].requiredLevel;
      if (ownsCandidate && meetsReqLevel) {
        for (const piece of GEAR_PIECE_ORDER) {
          if (
            (resolvedClass === 'knight' && (piece === 'bow' || piece === 'orb' || piece === 'dagger')) ||
            (resolvedClass === 'elf' && (piece === 'sword' || piece === 'orb' || piece === 'dagger')) ||
            (resolvedClass === 'mage' && (piece === 'sword' || piece === 'bow' || piece === 'dagger')) ||
            (resolvedClass === 'assassin' && (piece === 'sword' || piece === 'bow' || piece === 'orb'))
          ) {
            nextGear[piece] = 'none';
          } else {
            nextGear[piece] = candidateSet;
          }
        }
      }
    }

    const reconciledLoadGear = reconcileGearInventory({
      pieceCounts: this.inventory.pieceCounts,
      gearUpgradeLevels: this.inventory.gearUpgradeLevels,
      gearSpecialOptions: this.inventory.gearSpecialOptions,
      equippedGear: nextGear,
      rawGearItems: save.gearItems,
      rawEquippedGearIds: save.equippedGearIds,
      characterClass: resolvedClass,
    });
    this.inventory.gearItems = reconciledLoadGear.gearItems;
    this.inventory.equippedGearIds = reconciledLoadGear.equippedGearIds;
    this.inventory.pieceCounts = reconciledLoadGear.pieceCounts;
    this.inventory.gearUpgradeLevels = reconciledLoadGear.gearUpgradeLevels;
    this.inventory.gearSpecialOptions = reconciledLoadGear.gearSpecialOptions;

    this.transformUnlocked = Boolean(save.transformUnlocked);
    this.transformQuestStatus =
      this.transformUnlocked || save.transformQuestStatus === 'completed'
        ? 'completed'
        : save.transformQuestStatus === 'active'
          ? 'active'
          : 'not_started';
    this.transformQuestKills =
      this.transformQuestStatus === 'completed'
        ? 50
        : Math.min(50, Math.max(0, Math.round(Number(save.transformQuestKills) || 0)));
    this.syncQuestIconsOnMonsters();

    const savedTransformed = this.transformUnlocked && Boolean(save.isTransformed);
    const savedRemSec =
      typeof save.transformRemainingSec === 'number' && Number.isFinite(save.transformRemainingSec)
        ? Math.min(TRANSFORM_DURATION_SECONDS, Math.max(0, save.transformRemainingSec))
        : savedTransformed
          ? TRANSFORM_DURATION_SECONDS
          : 0;
    const activeTransform = this.transformUnlocked && savedTransformed && savedRemSec > 0;
    this.transformRemainingSec = activeTransform ? savedRemSec : 0;
    this.transformCooldownSec = activeTransform
      ? 0
      : Math.min(TRANSFORM_COOLDOWN_SECONDS, Math.max(0, Number(save.transformCooldownSec) || 0));
    this.transformRevertGuardSec = 0;
    this.fenrirBuffTimer = 0;
    this.fenrirAtkMult = 1;
    this.fenrirSpeedMult = 1;

    this.characterClass = resolvedClass;
    this.character.setCharacterClass(resolvedClass);
    this.cancelVfxPreload?.();
    this.cancelVfxPreload = null;
    if (resolvedClass === 'assassin') {
      this.cancelVfxPreload = preloadAssassinHighSkillTextures();
    } else if (resolvedClass === 'mage') {
      this.cancelVfxPreload = preloadMageSheetUrls([
        MAGE_LV35_SHEET_URL,
        MAGE_LV40_SHEET_URL,
        MAGE_LV40_SPEAR_ART_URL,
        MAGE_LV50_SHEET_URL,
      ]);
    } else if (resolvedClass === 'knight') {
      this.cancelVfxPreload = preloadMageSheetUrls([
        KNIGHT_LV35_SHEET_URL,
        KNIGHT_LV40_SHEET_URL,
        KNIGHT_LV50_SHEET_URL,
      ]);
    } else if (resolvedClass === 'elf' && !isSaveDataMode()) {
      this.cancelVfxPreload = scheduleIdleTasks(
        [
          () => this.elfLv35Vfx?.preload(),
          () => this.elfLv40Vfx?.preload(),
          () => this.stormPhoenixVfx?.preload(),
        ],
        520,
      );
    }

    const defaultSkills = getDefaultLearnedSkills(resolvedClass);
    const savedSkills = Array.isArray(save.learnedSkills)
      ? save.learnedSkills.filter((id): id is string => typeof id === 'string' && Boolean(getSkillById(id)))
      : [];
    const mergedSkills = new Set<string>([...defaultSkills, ...savedSkills]);
    this.learnedSkills = Array.from(mergedSkills);

    this.equippedGear = nextGear;
    this.equippedSet = getDominantArmorTier(nextGear);
    const hasBodyArmor =
      nextGear.helm !== 'none' ||
      nextGear.armor !== 'none' ||
      nextGear.arms !== 'none' ||
      nextGear.boots !== 'none';
    this.character.applyEquippedGear(
      nextGear,
      typeof save.armorEquipped === 'boolean' ? save.armorEquipped && hasBodyArmor : hasBodyArmor,
    );
    this.character.setWeaponMode(
      resolvedClass === 'elf'
        ? 'bow'
        : resolvedClass === 'mage'
          ? 'orb'
          : resolvedClass === 'assassin'
            ? 'dagger'
            : 'sword',
    );
    const hasSavedHotbars =
      save.preferences?.skillHotbars &&
      typeof save.preferences.skillHotbars === 'object' &&
      (save.preferences.hotbarsVersion === HOTBAR_LAYOUT_VERSION ||
        save.preferences.hotbarsVersion === undefined);
    this.skillHotbars = hasSavedHotbars
      ? sanitizeSkillHotbars(save.preferences!.skillHotbars)
      : getDefaultSkillHotbars();
    this.hotbarsUpdatedAt =
      typeof save.preferences?.hotbarsUpdatedAt === 'number' &&
      Number.isFinite(save.preferences.hotbarsUpdatedAt)
        ? Math.max(0, Math.floor(save.preferences.hotbarsUpdatedAt))
        : 0;
    this.character.syncTransformState(activeTransform);
    this.character.setSelfIdentity(
      this.playerDisplayName,
      this.playerLevel,
      this.isGmAccount,
      this.guildState?.name ?? '',
    );
    this.refreshAllMonsterNameplateColors();
    this.syncCharacterUpgradeVisuals();

    // Restore saved active Lv.5/Lv.45 class buffs, Lv.45 cooldown, and Cash potion buff timers using real-time wall-clock expiry
    const nowRestoreMs = Date.now();
    const restoredBuffs = sanitizeSavedActiveBuffs(save.activeBuffs, resolvedClass, nowRestoreMs);
    this.activeBuffLv5 = restoredBuffs.lv5
      ? {
          skillId: restoredBuffs.lv5.skillId,
          classId: resolvedClass,
          remainingSec: restoredBuffs.lv5.remainingSec,
          maxDurationSec: restoredBuffs.lv5.maxDurationSec,
          expiresAtMs: restoredBuffs.lv5.expiresAtMs ?? nowRestoreMs + restoredBuffs.lv5.remainingSec * 1000,
        }
      : null;
    this.activeBuffLv45 = restoredBuffs.lv45
      ? {
          skillId: restoredBuffs.lv45.skillId,
          classId: resolvedClass,
          remainingSec: restoredBuffs.lv45.remainingSec,
          maxDurationSec: restoredBuffs.lv45.maxDurationSec,
          expiresAtMs: restoredBuffs.lv45.expiresAtMs ?? nowRestoreMs + restoredBuffs.lv45.remainingSec * 1000,
        }
      : null;
    this.activeBuffLv45CooldownUntilMs =
      restoredBuffs.lv45CooldownSec && restoredBuffs.lv45CooldownSec > 0
        ? (restoredBuffs.lv45CooldownUntilMs ?? nowRestoreMs + restoredBuffs.lv45CooldownSec * 1000)
        : 0;
    this.activeCashBuffs = {};
    if (restoredBuffs.cashPotions) {
      for (const id of CASH_POTION_IDS) {
        const entry = restoredBuffs.cashPotions[id];
        if (entry && entry.remainingSec > 0) {
          this.activeCashBuffs[id] = {
            remainingSec: entry.remainingSec,
            maxDurationSec: entry.maxDurationSec,
            expiresAtMs: entry.expiresAtMs ?? nowRestoreMs + entry.remainingSec * 1000,
          };
        }
      }
    }
    for (const clsId of ['knight', 'elf', 'mage', 'assassin'] as const) {
      const buff45Id = `${clsId}_buff_45`;
      this.character.startSkillCooldownById(
        buff45Id,
        clsId === resolvedClass ? (restoredBuffs.lv45CooldownSec ?? 0) : 0,
      );
    }
    this.syncClassBuffAura(false);

    this.purgeExpiredGearItems(Date.now(), false);
    if (!this.claimedLevelRewards.includes(STARTER_TIMED_WEAPON_REWARD_ID)) {
      this.claimedLevelRewards.push(STARTER_TIMED_WEAPON_REWARD_ID);
      this.claimedLevelRewards.sort((a, b) => a - b);
      const alreadyHasTimedReward = (this.inventory.gearItems ?? []).some((g) =>
        g.id.startsWith('reward_1d_lv1_'),
      );
      if (!alreadyHasTimedReward) {
        this.addGearItemToInventory(
          'lv1',
          classStarterWeapon,
          MAX_UPGRADE_LEVEL,
          undefined,
          1,
          Date.now() + ONE_DAY_MS,
        );
        const weaponLabel =
          classStarterWeapon === 'bow'
            ? 'ธนูเทพอัศวินฝึกหัด'
            : classStarterWeapon === 'orb'
              ? 'คฑาเวทอัศวินฝึกหัด'
              : classStarterWeapon === 'dagger'
                ? 'กริชคู่เงาอัศวินฝึกหัด'
                : 'ดาบคู่อัศวินฝึกหัด';
        this.pushSystemChatMessage(
          `🎁 ได้รับของขวัญอาวุธ Lv.1 ประจำอาชีพ (${weaponLabel} +15 · อายุ 1 วัน) เข้ากระเป๋าแล้ว!`,
        );
      }
    }

    const stats = this.getPlayerStats();
    this.isPlayerDead = false;
    this.playerDeathTimer = 0;
    this.lockedTarget = null;
    this.bowLockedTarget = null;
    this.autoAttackActive = false;
    this.damagePopups = [];
    this.damageNumbers3d?.clear();
    this.recentLootPopup = null;
    this.hurtFlash = 0;
    this.playerHp =
      typeof save.playerHp === 'number' && save.playerHp > 0
        ? Math.min(stats.maxHp, Math.max(1, Math.round(save.playerHp)))
        : stats.maxHp;

    if (restoreCoords && this.mapData.mapId === save.lastMapId && save.playerHp > 0) {
      const maxR = Math.max(16, this.mapData.playableRadius - 2.8);
      let rx = Number.isFinite(save.lastPosX) ? save.lastPosX : this.mapData.playerSpawn.x;
      let rz = Number.isFinite(save.lastPosZ) ? save.lastPosZ : this.mapData.playerSpawn.z;
      const dist = Math.hypot(rx, rz);
      if (dist > maxR && dist > 0.001) {
        rx *= maxR / dist;
        rz *= maxR / dist;
      }
      const restoreFootY =
        typeof save.lastPosY === 'number' && Number.isFinite(save.lastPosY) ? save.lastPosY : 999;
      // Push gently clear of colliders in case landmarks shifted
      for (const col of this.world.colliders) {
        if (col.minY !== undefined && restoreFootY < col.minY) continue;
        if (col.maxY !== undefined && restoreFootY > col.maxY) continue;
        const dx = rx - col.x;
        const dz = rz - col.z;
        const d = Math.hypot(dx, dz);
        const minD = col.radius + 0.45;
        if (d < minD && d > 0.0001) {
          const push = minD - d;
          rx += (dx / d) * push;
          rz += (dz / d) * push;
        }
      }
      this.charPos.set(rx, this.world.surfaceHeightAt(rx, rz, restoreFootY + 0.45), rz);
      this.prevCharPos.copy(this.charPos);
      this.pharaohFloorIdx = Math.min(3, Math.max(0, Math.round(-this.charPos.y / 12)));
      this.charYaw = Number.isFinite(save.lastYaw) ? save.lastYaw : this.mapData.playerSpawn.yaw;
      this.verticalVel = 0;
      this.isGrounded = true;
      this.character.group.position.copy(this.charPos);
      this.character.group.rotation.y = this.charYaw;
      this.snapCameraToCharacter();
    }

    const hasExplicitGuildField = save.guildId !== undefined;
    if (hasExplicitGuildField) {
      if (save.guildId && save.guildName) {
        const cached = this.readLocalCachedGuild();
        const roleFromSave: GuildRole =
          save.guildRole === 'leader' || save.guildRole === 'vice_leader' ? save.guildRole : 'member';
        if (cached && cached.id === save.guildId) {
          this.guildState = {
            ...cached,
            name: save.guildName,
            role: roleFromSave,
          };
        } else {
          this.guildState = {
            id: save.guildId,
            name: save.guildName,
            leaderId: roleFromSave === 'leader' ? 'local' : '',
            ...(roleFromSave === 'leader' ? { leaderUid: save.userId } : {}),
            leaderName: roleFromSave === 'leader' ? this.playerDisplayName : '',
            createdAt: Date.now(),
            level: 1,
            points: 0,
            totalPoints: 0,
            members: [
              {
                id: 'local',
                uid: save.userId,
                ...(save.slotId ? { slotId: save.slotId } : {}),
                name: this.playerDisplayName,
                level: this.playerLevel,
                characterClass: resolvedClass,
                role: roleFromSave,
                online: true,
                contributedPoints: 0,
              },
            ],
            role: roleFromSave,
          };
        }
        this.saveLocalSocialKey('guild', this.guildState);
      } else {
        this.guildState = null;
        this.saveLocalSocialKey('guild', null);
      }
    }

    this.activeTrade = null;
    this.loadLocalSocialState(hasExplicitGuildField);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
  }

  private cloneGearRecords<T extends GearPieceCounts | GearUpgradeLevels>(src: T): T {
    return {
      lv1: { ...src.lv1 },
      lv10: { ...src.lv10 },
      lv20: { ...src.lv20 },
      lv30: { ...src.lv30 },
      lv40: { ...src.lv40 },
      lv50: { ...src.lv50 },
      lv75: { ...src.lv75 },
    } as T;
  }

  public getPlayerSaveSnapshot(
    userId: string,
    displayName?: string,
    preferences?: PlayerPreferences,
  ): PlayerSaveData {
    let wrappedYaw = (this.charYaw + Math.PI) % (Math.PI * 2);
    if (wrappedYaw < 0) wrappedYaw += Math.PI * 2;
    wrappedYaw -= Math.PI;

    const setCountsSnapshot = { ...this.inventory.setCounts };
    const lockedBaseName =
      this.characterNameLocked &&
      typeof this.playerDisplayName === 'string' &&
      this.playerDisplayName.length >= 1 &&
      this.playerDisplayName.length <= 48
        ? this.playerDisplayName
        : null;
    const resolvedDisplayName =
      lockedBaseName ??
      sanitizeSafeCharacterName(
        displayName || this.playerDisplayName,
        'Knight',
        48,
        { allowGm: this.isGmAccount },
      );

    return {
      userId,
      ...(this.activeSlotId ? { slotId: this.activeSlotId } : {}),
      ...(this.characterClass
        ? {
            characterClass: this.characterClass,
            classId: this.characterClass,
            class_id: this.characterClass,
          }
        : {
            characterClass: 'knight',
            classId: 'knight',
            class_id: 'knight',
          }),
      learnedSkills: [...this.learnedSkills],
      displayName: resolvedDisplayName,
      level: this.playerLevel,
      exp: this.playerExp,
      monstersSlain: this.monstersSlain,
      bossesSlain: this.bossesSlain,
      manaHits: this.manaHits,
      highestDamage: this.highestDamage,
      gold: this.inventory.gold,
      cash: this.inventory.cash ?? 0,
      cashPotions: { ...(this.inventory.cashPotions ?? createEmptyCashPotionsRecord()) },
      utilityScrolls: { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) },
      savedLocations: (this.inventory.savedLocations ?? []).map((l) => ({ ...l })),
      sealedOptionScrolls: (this.inventory.sealedOptionScrolls ?? []).map((s) => ({
        ...s,
        options: s.options.map((o) => ({ ...o })),
      })),
      hpPotions: this.inventory.hpPotions,
      expPotions: this.inventory.expPotions,
      divineElixirs: this.inventory.divineElixirs,
      warpScrolls: this.inventory.warpScrolls,
      transformScrolls: this.inventory.transformScrolls,
      dungeonTickets: this.inventory.dungeonTickets,
      manaShards: this.inventory.manaShards,
      ancientKeys: this.inventory.ancientKeys,
      magicScrolls: this.inventory.magicScrolls,
      beastTrophies: this.inventory.beastTrophies,
      bossCores: this.inventory.bossCores,
      crystalSeals: this.inventory.crystalSeals,
      upgradeStonesNormal: this.inventory.upgradeStonesNormal,
      upgradeStonesHigh: this.inventory.upgradeStonesHigh,
      upgradeStonesSuper: this.inventory.upgradeStonesSuper,
      miningGloves: this.inventory.miningGloves,
      miningGloveDurability: this.inventory.miningGloveDurability,
      setCounts: setCountsSnapshot,
      starterSets: setCountsSnapshot.lv1,
      kings1Sets: setCountsSnapshot.lv20,
      kings2Sets: setCountsSnapshot.lv30,
      pieceCounts: this.cloneGearRecords(this.inventory.pieceCounts),
      gearUpgradeLevels: this.cloneGearRecords(this.inventory.gearUpgradeLevels),
      allocatedStats: { ...this.allocatedStats },
      gearSpecialOptions: sanitizeGearSpecialOptions(this.inventory.gearSpecialOptions),
      gearItems: this.cloneGearItems(this.inventory.gearItems),
      equippedGearIds: { ...(this.inventory.equippedGearIds ?? {}) },
      equippedSet: this.equippedSet,
      equippedGear: { ...this.equippedGear },
      armorEquipped: this.character.armorEquipped,
      weaponMode: this.character.weaponMode,
      isTransformed: this.transformUnlocked && this.character.transformed,
      transformRemainingSec:
        this.transformUnlocked && this.character.transformed
          ? Math.max(0, Math.round(this.transformRemainingSec))
          : 0,
      transformCooldownSec:
        !this.character.transformed && this.transformCooldownSec > 0
          ? Math.round(this.transformCooldownSec)
          : 0,
      activeBuffs: this.buildSavedActiveBuffsState(),
      transformUnlocked: this.transformUnlocked,
      transformQuestStatus: this.transformQuestStatus,
      transformQuestKills: this.transformQuestKills,
      characterNameLocked: this.characterNameLocked,
      guildId: this.guildState?.id ?? '',
      guildName: this.guildState?.name ?? '',
      guildRole: this.guildState?.role ?? 'none',
      claimedLevelRewards: [...this.claimedLevelRewards],
      lastMapId: this.mapData.mapId,
      lastPosX: Math.round(this.charPos.x * 100) / 100,
      lastPosY: Math.round(this.charPos.y * 100) / 100,
      lastPosZ: Math.round(this.charPos.z * 100) / 100,
      lastYaw: Math.round(wrappedYaw * 100) / 100,
      playerHp: this.isPlayerDead ? 0 : Math.max(0, Math.round(this.playerHp)),
      ...(preferences
        ? {
            preferences: {
              ...preferences,
              skillHotbars: this.getSkillHotbars(),
              hotbarsVersion: HOTBAR_LAYOUT_VERSION,
              ...(this.hotbarsUpdatedAt > 0
                ? {
                    hotbarsUpdatedAt: Math.max(
                      this.hotbarsUpdatedAt,
                      typeof preferences.hotbarsUpdatedAt === 'number' &&
                        Number.isFinite(preferences.hotbarsUpdatedAt)
                        ? Math.floor(preferences.hotbarsUpdatedAt)
                        : 0,
                    ),
                  }
                : {}),
            },
          }
        : {}),
    };
  }

  private buildSavedActiveBuffsState(): SavedActiveBuffsState {
    const nowMs = Date.now();
    const cls = this.characterClass ?? 'knight';
    const raw: SavedActiveBuffsState = {};
    if (
      this.activeBuffLv5 &&
      this.activeBuffLv5.classId === cls &&
      this.activeBuffLv5.remainingSec > 0
    ) {
      raw.lv5 = {
        skillId: `${cls}_buff_5`,
        remainingSec: this.activeBuffLv5.remainingSec,
        maxDurationSec: this.activeBuffLv5.maxDurationSec,
        expiresAtMs: this.activeBuffLv5.expiresAtMs,
      };
    }
    if (
      this.activeBuffLv45 &&
      this.activeBuffLv45.classId === cls &&
      this.activeBuffLv45.remainingSec > 0
    ) {
      raw.lv45 = {
        skillId: `${cls}_buff_45`,
        remainingSec: this.activeBuffLv45.remainingSec,
        maxDurationSec: this.activeBuffLv45.maxDurationSec,
        expiresAtMs: this.activeBuffLv45.expiresAtMs,
      };
    }
    const cd45 = this.character.getSkillCooldownsById()[`${cls}_buff_45`] ?? 0;
    if (cd45 > 0) {
      raw.lv45CooldownSec = cd45;
      raw.lv45CooldownUntilMs =
        this.activeBuffLv45CooldownUntilMs > nowMs
          ? this.activeBuffLv45CooldownUntilMs
          : nowMs + Math.ceil(cd45) * 1000;
    }
    const cashEntries: Partial<Record<CashPotionId, { remainingSec: number; maxDurationSec: number; expiresAtMs: number }>> = {};
    let hasCash = false;
    for (const id of CASH_POTION_IDS) {
      const entry = this.activeCashBuffs[id];
      if (entry && entry.remainingSec > 0) {
        cashEntries[id] = {
          remainingSec: entry.remainingSec,
          maxDurationSec: entry.maxDurationSec,
          expiresAtMs: entry.expiresAtMs,
        };
        hasCash = true;
      }
    }
    if (hasCash) {
      raw.cashPotions = cashEntries;
    }
    return sanitizeSavedActiveBuffs(raw, cls, nowMs);
  }

  public resetCharacterPosition(): void {
    this.cancelShadowBlink(false);
    let sx = this.mapData.playerSpawn.x;
    let sz = this.mapData.playerSpawn.z;
    let syaw = this.mapData.playerSpawn.yaw;
    if (this.mapData.mapId === VILLAGE_MAP_ID) {
      const dist = Math.hypot(sx - VILLAGE_PLAZA_CENTER.x, sz - VILLAGE_PLAZA_CENTER.z);
      if (!Number.isFinite(dist) || dist > VILLAGE_PLAZA_SPAWN_RADIUS) {
        sx = VILLAGE_PLAZA_SPAWN.x;
        sz = VILLAGE_PLAZA_SPAWN.z;
        syaw = VILLAGE_PLAZA_SPAWN.yaw;
      }
    }
    this.setLockedTarget(null);
    this.charPos.set(sx, this.world.surfaceHeightAt(sx, sz), sz);
    this.charYaw = syaw;
    this.verticalVel = 0;
    this.jumpCrouchTimer = 0;
    this.character.clearJumpCrouch();
    this.isGrounded = true;
    this.camYaw = 0;
    this.setCameraPreset('standard');
    this.snapCameraToCharacter();
  }

  public completeVillageRespawn(): void {
    this.cancelShadowBlink(false);
    this.isPlayerDead = false;
    this.playerDeathTimer = 0;
    this.playerHp = this.getPlayerStats().maxHp;
    this.hurtFlash = 0;
    this.hpPotionHotRemaining = 0;
    this.hpPotionHotRate = 0;
    this.divineElixirHotRemaining = 0;
    this.divineElixirHotRate = 0;
    this.timeSinceLastHurt = 10;
    this.currentSpeed = 0;
    this.verticalVel = 0;
    this.jumpCrouchTimer = 0;
    this.isGrounded = true;
    this.keys.clear();
    this.pointerMeta.clear();
    this.activePointers.clear();
    this.setLockedTarget(null);
    this.bowLockedTarget = null;
    this.autoAttackActive = false;
    this.joystickVec.x = 0;
    this.joystickVec.y = 0;
    this.character.revive();
    this.sound.playRevive();
    this.world.spawnPunchSparks(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.0, this.charPos.z),
      _scratchUp,
      28,
      0xfef08a,
    );
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  public respawnPlayer(): void {
    this.stopQuestAutoWalk('cancelled');
    this.completeVillageRespawn();
    this.resetCharacterPosition();
    this.sendImmediatePlayerState();
  }

  public respawnAtDungeonStart(): void {
    this.completeVillageRespawn();
    const sx = DEMON_DUNGEON_PLAYER_SPAWN.x;
    const sz = DEMON_DUNGEON_PLAYER_SPAWN.z;
    const sy = this.world.surfaceHeightAt(sx, sz, DEMON_DUNGEON_PLAYER_SPAWN.y);
    this.charPos.set(sx, sy, sz);
    this.prevCharPos.copy(this.charPos);
    this.charYaw = DEMON_DUNGEON_PLAYER_SPAWN.yaw;
    this.verticalVel = 0;
    this.isAirborne = false;
    this.currentSpeed = 0;
    this.camYaw = DEMON_DUNGEON_PLAYER_SPAWN.yaw;
    this.dungeonReviveImmunityTimer = 2.0;
    this.snapCameraToCharacter();
    this.bossSkillVfx?.spawnReviveAura(this.charPos);
    this.showSocialToast(true, 'กลับไปเกิดใหม่ที่จุดเริ่มต้นดันเจี้ยน');
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  public reviveInDungeonWithGold(): { ok: boolean; reason?: string } {
    if (!this.isPlayerDead || this.mapData.biome !== 'demon_dungeon') {
      return { ok: false, reason: 'ไม่สามารถชุบชีวิตได้ในขณะนี้' };
    }
    if (this.dungeonRevivesUsed >= this.dungeonMaxRevives) {
      this.showSocialToast(false, `ใช้สิทธิ์ชุบชีวิตครบ ${this.dungeonMaxRevives} ครั้งแล้ว`);
      return { ok: false, reason: `ใช้สิทธิ์ครบ ${this.dungeonMaxRevives} ครั้งแล้ว` };
    }
    if (this.inventory.gold < this.dungeonReviveGoldCost) {
      this.showSocialToast(false, `ทองไม่พอสำหรับชุบชีวิต (ต้องการ ${this.dungeonReviveGoldCost.toLocaleString()} G)`);
      return { ok: false, reason: 'ทองไม่พอ' };
    }
    this.inventory.gold -= this.dungeonReviveGoldCost;
    this.dungeonRevivesUsed += 1;
    this.completeVillageRespawn();
    this.dungeonReviveImmunityTimer = 2.6;
    this.bossSkillVfx?.spawnReviveAura(this.charPos);
    const remain = this.dungeonMaxRevives - this.dungeonRevivesUsed;
    this.showSocialToast(
      true,
      `ชุบชีวิตสำเร็จ (-${this.dungeonReviveGoldCost.toLocaleString()} G · เหลือ ${remain}/${this.dungeonMaxRevives} ครั้ง)`,
    );
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
    return { ok: true };
  }

  public gmSetLevel(targetLevel: number): void {
    if (!this.isGmAccount) return;
    const nextLevel = Math.min(MAX_PLAYER_LEVEL, Math.max(1, Math.round(targetLevel)));
    this.playerLevel = nextLevel;
    this.playerExp = 0;
    for (const milestone of LEVEL_MILESTONE_REWARDS) {
      if (this.playerLevel >= milestone.level && !this.claimedLevelRewards.includes(milestone.level)) {
        this.claimedLevelRewards.push(milestone.level);
        this.inventory.upgradeStonesNormal = Math.min(
          99999,
          this.inventory.upgradeStonesNormal + (milestone.upgradeStonesNormal ?? 0),
        );
        this.inventory.upgradeStonesHigh = Math.min(
          99999,
          this.inventory.upgradeStonesHigh + (milestone.upgradeStonesHigh ?? 0),
        );
        this.inventory.upgradeStonesSuper = Math.min(
          99999,
          this.inventory.upgradeStonesSuper + (milestone.upgradeStonesSuper ?? 0),
        );
        this.inventory.transformScrolls = Math.min(
          9999,
          this.inventory.transformScrolls + (milestone.transformScrolls ?? 0),
        );
      }
    }
    this.claimedLevelRewards.sort((a, b) => a - b);
    const stats = this.getPlayerStats();
    this.playerHp = Math.min(500000, Math.max(1, stats.maxHp));
    this.character.setSelfIdentity(
      this.playerDisplayName,
      this.playerLevel,
      this.isGmAccount,
      this.guildState?.name ?? '',
    );
    this.refreshAllMonsterNameplateColors();
    this.levelUpBannerTimer = 2.6;
    if (!playSfx('level_up_fanfare')) {
      this.sound.playLevelUp();
    }
    this.spawnLevelUpLightAura();
    this.pushSystemChatMessage('เลเวลของคุณอัพแล้ว');
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  public gmAddLevels(delta: number): void {
    if (!this.isGmAccount) return;
    this.gmSetLevel(this.playerLevel + Math.round(delta));
  }

  public gmAddGold(amount: number): void {
    if (!this.isGmAccount) return;
    this.inventory.gold = Math.min(MAX_GOLD, Math.max(0, this.inventory.gold + Math.round(amount)));
    this.sound.playRevive();
    this.pushSystemChatMessage(`[GM] เพิ่มเหรียญทอง +${Math.round(amount).toLocaleString()} G (รวม ${this.inventory.gold.toLocaleString()} G)`);
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
  }

  public gmAddCash(amount: number): void {
    if (!this.isGmAccount) return;
    const add = Math.round(amount);
    this.inventory.cash = Math.min(100_000_000, Math.max(0, (this.inventory.cash ?? 0) + add));
    this.onAccountCashChanged?.(this.inventory.cash);
    this.sound.playRevive();
    this.pushSystemChatMessage(`[GM] เพิ่ม Cash +${add.toLocaleString()} C (รวม ${(this.inventory.cash ?? 0).toLocaleString()} C)`);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
  }

  public canClaimCodeReward(reward: {
    gold: number;
    cash: number;
    gearTier: '' | 'lv10';
    gearUpgradeLevel: number;
    gearDurationDays: number;
  }): { ok: boolean; message: string } {
    if (reward.gearTier === 'lv10') {
      const currentLen = (this.inventory.gearItems ?? []).filter((g) => g && g.count > 0).length;
      if (currentLen + 7 > 220) {
        return {
          ok: false,
          message: 'กระเป๋าอุปกรณ์เต็ม กรุณาเคลียร์ช่องอุปกรณ์อย่างน้อย 7 ช่องก่อนกดรับรางวัล',
        };
      }
    }
    return { ok: true, message: 'พร้อมรับของรางวัล' };
  }

  public claimCodeReward(reward: {
    codeId: 'ATK2027' | 'GB2026' | 'ATKLOVE2027' | 'CASHFREETEST';
    titleTh: string;
    rewardSummaryTh: string;
    gold: number;
    cash: number;
    cashPotions?: Partial<Record<CashPotionId, number>>;
    utilityScrolls?: Partial<Record<UtilityScrollId, number>>;
    gearTier: '' | 'lv10';
    gearUpgradeLevel: number;
    gearDurationDays: number;
  }): { ok: boolean; message: string; cash: number; gold: number } {
    const check = this.canClaimCodeReward(reward);
    if (!check.ok) {
      return { ...check, cash: this.inventory.cash ?? 0, gold: this.inventory.gold };
    }

    if (reward.gold > 0) {
      this.inventory.gold = Math.min(MAX_GOLD, Math.max(0, this.inventory.gold + Math.round(reward.gold)));
    }
    if (reward.cash > 0) {
      this.inventory.cash = Math.min(100_000_000, Math.max(0, (this.inventory.cash ?? 0) + Math.round(reward.cash)));
      this.onAccountCashChanged?.(this.inventory.cash);
    }
    if (reward.cashPotions) {
      const nextCashPotions = { ...(this.inventory.cashPotions ?? createEmptyCashPotionsRecord()) };
      let potionChanged = false;
      for (const id of CASH_POTION_IDS) {
        const add = Math.max(0, Math.round(reward.cashPotions[id] ?? 0));
        if (add > 0) {
          nextCashPotions[id] = Math.min(999, (nextCashPotions[id] ?? 0) + add);
          potionChanged = true;
        }
      }
      if (potionChanged) {
        this.inventory.cashPotions = nextCashPotions;
      }
    }
    if (reward.utilityScrolls) {
      const nextScrolls = { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) };
      let scrollChanged = false;
      for (const id of UTILITY_SCROLL_IDS) {
        const add = Math.max(0, Math.round(reward.utilityScrolls[id] ?? 0));
        if (add > 0) {
          nextScrolls[id] = Math.min(999, (nextScrolls[id] ?? 0) + add);
          scrollChanged = true;
        }
      }
      if (scrollChanged) {
        this.inventory.utilityScrolls = nextScrolls;
      }
    }

    if (reward.gearTier === 'lv10' && reward.gearDurationDays > 0) {
      if (!this.inventory.gearItems) {
        this.reconcileCurrentInventoryGear();
      }
      const weaponPiece = getClassPrimaryWeaponSlot(this.characterClass);
      const pieces: GearPieceSlot[] = [weaponPiece, 'helm', 'armor', 'arms', 'boots', 'ring', 'neck'];
      const expiresAt = Date.now() + reward.gearDurationDays * 24 * 60 * 60 * 1000;
      const upgradeLv = Math.min(MAX_UPGRADE_LEVEL, Math.max(0, Math.round(reward.gearUpgradeLevel)));
      const items = this.inventory.gearItems ?? [];
      for (const piece of pieces) {
        items.push({
          id: `reward_3d_lv10_${piece}_${upgradeLv}_${Math.random().toString(36).slice(2, 7)}`,
          tier: 'lv10',
          piece,
          upgradeLevel: upgradeLv,
          count: 1,
          expiresAt,
        });
      }
      this.inventory.gearItems = items;
      this.reconcileCurrentInventoryGear();
    }

    this.sound.playRevive();
    this.pushSystemChatMessage(`[รางวัล] รับ "${reward.titleTh}" เรียบร้อย: ${reward.rewardSummaryTh}`);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      message: `รับรางวัล "${reward.titleTh}" เข้ากระเป๋าเรียบร้อยแล้ว! (${reward.rewardSummaryTh})`,
      cash: this.inventory.cash ?? 0,
      gold: this.inventory.gold,
    };
  }

  public grantWorkerReward(reward: {
    claimId: string;
    titleTh: string;
    summaryTh: string;
    cash: number;
    gold: number;
    cashPotions: Partial<Record<CashPotionId, number>>;
    upgradeStonesNormal: number;
    upgradeStonesHigh: number;
    upgradeStonesSuper: number;
  }): { ok: boolean; message: string; cash: number } {
    if (reward.gold > 0) {
      this.inventory.gold = Math.min(
        MAX_GOLD,
        Math.max(0, this.inventory.gold + Math.round(reward.gold)),
      );
    }
    if (reward.cash > 0) {
      this.inventory.cash = Math.min(
        100_000_000,
        Math.max(0, (this.inventory.cash ?? 0) + Math.round(reward.cash)),
      );
      this.onAccountCashChanged?.(this.inventory.cash);
    }
    const nextCashPotions = { ...(this.inventory.cashPotions ?? createEmptyCashPotionsRecord()) };
    let potionChanged = false;
    for (const id of CASH_POTION_IDS) {
      const add = Math.max(0, Math.round(reward.cashPotions[id] ?? 0));
      if (add > 0) {
        nextCashPotions[id] = Math.min(999, (nextCashPotions[id] ?? 0) + add);
        potionChanged = true;
      }
    }
    if (potionChanged) {
      this.inventory.cashPotions = nextCashPotions;
    }
    if (reward.upgradeStonesNormal > 0) {
      this.inventory.upgradeStonesNormal = Math.min(
        99_999,
        this.inventory.upgradeStonesNormal + Math.round(reward.upgradeStonesNormal),
      );
    }
    if (reward.upgradeStonesHigh > 0) {
      this.inventory.upgradeStonesHigh = Math.min(
        99_999,
        this.inventory.upgradeStonesHigh + Math.round(reward.upgradeStonesHigh),
      );
    }
    if (reward.upgradeStonesSuper > 0) {
      this.inventory.upgradeStonesSuper = Math.min(
        99_999,
        this.inventory.upgradeStonesSuper + Math.round(reward.upgradeStonesSuper),
      );
    }

    this.sound.playRevive();
    this.pushSystemChatMessage(`[แพ็คเกจ] รับ "${reward.titleTh}" เรียบร้อย: ${reward.summaryTh}`);
    this.sendImmediatePlayerState();
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
    return {
      ok: true,
      message: `รับ "${reward.titleTh}" เข้ากระเป๋าเรียบร้อยแล้ว (${reward.summaryTh})`,
      cash: this.inventory.cash ?? 0,
    };
  }

  public gmGiveAllItems(): void {
    if (!this.isGmAccount) return;
    this.inventory.hpPotions = 999;
    this.inventory.expPotions = 999;
    this.inventory.divineElixirs = 999;
    this.inventory.warpScrolls = 999;
    this.inventory.transformScrolls = 9999;
    this.inventory.dungeonTickets = 999;
    this.inventory.manaShards = 9999;
    this.inventory.ancientKeys = 9999;
    this.inventory.magicScrolls = 9999;
    this.inventory.beastTrophies = 9999;
    this.inventory.bossCores = 999;
    this.inventory.crystalSeals = 999999;
    this.inventory.upgradeStonesNormal = 99999;
    this.inventory.upgradeStonesHigh = 99999;
    this.inventory.upgradeStonesSuper = 99999;
    this.inventory.miningGloves = Math.min(999, Math.max(this.inventory.miningGloves, 99));
    this.inventory.miningGloveDurability = 100;
    const nextCashPotions = { ...(this.inventory.cashPotions ?? createEmptyCashPotionsRecord()) };
    for (const id of CASH_POTION_IDS) {
      nextCashPotions[id] = 999;
    }
    this.inventory.cashPotions = nextCashPotions;
    for (const tier of ARMOR_SET_ORDER) {
      this.inventory.setCounts[tier] = Math.min(999, Math.max(this.inventory.setCounts[tier] ?? 0, 10));
      for (const piece of GEAR_PIECE_ORDER) {
        const cur = this.inventory.pieceCounts[tier][piece] ?? 0;
        if (cur < 10) {
          this.addGearItemToInventory(tier, piece, 0, undefined, 10 - cur);
        }
      }
    }
    this.sound.playRevive();
    this.pushSystemChatMessage('[GM] เสกไอเทม ยาบัพ Cash วัสดุ หินตีบวก และชุดเซ็ตทั้งหมดในเกมเรียบร้อยแล้ว!');
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
  }

  public gmGiveSingleItem(itemId: BagItemId, qty = 1): void {
    if (!this.isGmAccount) return;
    const add = Math.max(1, Math.min(99999, Math.round(qty)));
    const parsedPiece = parseGearPieceItemId(itemId);
    if (parsedPiece) {
      this.addGearItemToInventory(parsedPiece.tier, parsedPiece.piece, 0, undefined, add);
    } else if (itemId.startsWith('set_')) {
      const tier = normalizeArmorSetTier(itemId.replace('set_', ''), 'lv1');
      this.inventory.setCounts[tier] = Math.min(999, (this.inventory.setCounts[tier] ?? 0) + add);
      for (const piece of GEAR_PIECE_ORDER) {
        this.addGearItemToInventory(tier, piece, 0, undefined, add);
      }
    } else if (isCashPotionId(itemId)) {
      const nextPotions = { ...(this.inventory.cashPotions ?? createEmptyCashPotionsRecord()) };
      nextPotions[itemId] = Math.min(999, (nextPotions[itemId] ?? 0) + add);
      this.inventory.cashPotions = nextPotions;
    } else {
      switch (itemId) {
        case 'hp_potion':
          this.inventory.hpPotions = Math.min(999, this.inventory.hpPotions + add);
          break;
        case 'exp_potion':
          this.inventory.expPotions = Math.min(999, this.inventory.expPotions + add);
          break;
        case 'divine_elixir':
          this.inventory.divineElixirs = Math.min(999, this.inventory.divineElixirs + add);
          break;
        case 'warp_scroll':
          this.inventory.warpScrolls = Math.min(999, this.inventory.warpScrolls + add);
          break;
        case 'transform_scroll':
          this.inventory.transformScrolls = Math.min(9999, this.inventory.transformScrolls + add);
          break;
        case 'dungeon_ticket':
          this.inventory.dungeonTickets = Math.min(999, this.inventory.dungeonTickets + add);
          break;
        case 'mana_shard':
          this.inventory.manaShards = Math.min(9999, this.inventory.manaShards + add);
          break;
        case 'ancient_key':
          this.inventory.ancientKeys = Math.min(9999, this.inventory.ancientKeys + add);
          break;
        case 'magic_scroll':
          this.inventory.magicScrolls = Math.min(9999, this.inventory.magicScrolls + add);
          break;
        case 'beast_trophy':
          this.inventory.beastTrophies = Math.min(9999, this.inventory.beastTrophies + add);
          break;
        case 'boss_core':
          this.inventory.bossCores = Math.min(999, this.inventory.bossCores + add);
          break;
        case 'crystal_seal':
          this.inventory.crystalSeals = Math.min(9999999, this.inventory.crystalSeals + add);
          break;
        case 'upgrade_stone_normal':
          this.inventory.upgradeStonesNormal = Math.min(99999, this.inventory.upgradeStonesNormal + add);
          break;
        case 'upgrade_stone_high':
          this.inventory.upgradeStonesHigh = Math.min(99999, this.inventory.upgradeStonesHigh + add);
          break;
        case 'upgrade_stone_super':
          this.inventory.upgradeStonesSuper = Math.min(99999, this.inventory.upgradeStonesSuper + add);
          break;
        case 'mining_gloves':
          this.inventory.miningGloves = Math.min(999, this.inventory.miningGloves + add);
          if (this.inventory.miningGloveDurability <= 0) {
            this.inventory.miningGloveDurability = 100;
          }
          break;
        default: {
          const legacyPieceMap: Partial<Record<BagItemId, GearPieceSlot>> = {
            knight_helm: 'helm',
            silver_plate_armor: 'armor',
            knight_gauntlets: 'arms',
            knight_greaves: 'boots',
            lion_ring: 'ring',
            aether_pendant: 'neck',
            knight_sword_set: 'sword',
            celestial_bow: 'bow',
            mystic_orb: 'orb',
          };
          const mappedPiece = legacyPieceMap[itemId];
          if (mappedPiece) {
            const targetTier =
              this.equippedGear[mappedPiece] !== 'none'
                ? (this.equippedGear[mappedPiece] as ArmorSetTier)
                : this.equippedSet;
            this.addGearItemToInventory(targetTier, mappedPiece, 0, undefined, add);
          }
          break;
        }
      }
    }
    const def = BAG_ITEM_DEFS[itemId];
    this.sound.playRevive();
    this.pushSystemChatMessage(`[GM] เสก "${def?.nameTh ?? itemId}" ×${add}`);
    this.sendInventorySyncToServer();
    this.emitHudSnapshot();
  }

  public gmMaxAllUpgrades(): void {
    if (!this.isGmAccount) return;
    if (!this.inventory.gearItems) {
      this.reconcileCurrentInventoryGear();
    }
    for (const item of this.inventory.gearItems ?? []) {
      item.upgradeLevel = MAX_UPGRADE_LEVEL;
    }
    this.reconcileCurrentInventoryGear();
    for (const tier of ARMOR_SET_ORDER) {
      for (const piece of GEAR_PIECE_ORDER) {
        this.inventory.gearUpgradeLevels[tier][piece] = MAX_UPGRADE_LEVEL;
      }
    }
    const stats = this.getPlayerStats();
    this.playerHp = Math.min(500000, Math.max(this.playerHp, stats.maxHp));
    this.syncCharacterUpgradeVisuals();
    if (!playSfx('level_up_fanfare')) {
      this.sound.playLevelUp();
    }
    this.pushSystemChatMessage(`[GM] ตีบวกอุปกรณ์ทุกชิ้นทุกระดับเป็น +${MAX_UPGRADE_LEVEL} MAX แล้ว!`);
    this.sendImmediatePlayerState();
    this.emitHudSnapshot();
  }

  private executePlungeGroundImpact(groundY: number): void {
    this.character.notifyPlungeLanded();
    const isOrbPlunge = this.character.weaponMode === 'orb';
    if (isOrbPlunge) {
      if (!playSfx('lightning_strike_bolt')) {
        playMageSound('mage_skill_lv35_thunder_cataclysm', 0.9);
      }
      playSfx('slam_heavy_echo', { volume: 0.74 });
    } else {
      if (!playSfx('slam_heavy_echo')) {
        this.sound.playPlungeSlam();
      }
    }
    playSfx('thud_heavy_pulse', { volume: 0.72 });
    this.cameraShake = isOrbPlunge ? 0.34 : 0.28;
    this.smoothCamPos.y -= 0.14;

    const impactPos = _scratchOrigin.set(this.charPos.x, groundY, this.charPos.z);
    const forwardDir = _scratchDir.set(Math.sin(this.charYaw), 0.2, Math.cos(this.charYaw)).normalize();
    const isAssassinPlunge = this.characterClass === 'assassin';
    if (isOrbPlunge) {
      this.world.spawnSlamShockwave(impactPos, 0xa855f7);
      this.skills.spawnMageStaffSlamLightning(impactPos, groundY, this.character.transformed);
    } else if (isAssassinPlunge) {
      this.world.spawnSlamShockwave(impactPos, 0xdc2626);
      this.skills.spawnAssassinPlungeSlamVfx(impactPos, groundY, forwardDir);
    } else {
      this.world.spawnSlamShockwave(impactPos, 0x7ef9ff);
    }

    const plungeReach = isOrbPlunge
      ? this.character.transformed
        ? 6.0
        : 5.25
      : this.character.transformed
        ? 5.25
        : 4.75;
    const plungeDmg = isOrbPlunge
      ? this.character.transformed
        ? 96
        : this.character.armorEquipped
          ? 78
          : 58
      : this.character.transformed
        ? 90
        : this.character.armorEquipped
          ? 72
          : 52;

    for (const m of this.monsters) {
      if (m.state === 'dead') continue;
      const dx = m.position.x - impactPos.x;
      const dy = m.position.y - impactPos.y;
      const dz = m.position.z - impactPos.z;
      const dist = Math.hypot(dx, dy * 0.5, dz);
      if (dist <= plungeReach) {
        this.damageMonster(
          m,
          plungeDmg,
          forwardDir,
          isOrbPlunge ? 0xc084fc : isAssassinPlunge ? 0xf43f5e : 0xfde047,
          24,
          isOrbPlunge ? 'skill' : 'melee',
        );
      }
    }
  }

  private startLoop(): void {
    this.lastFrameMs = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;

      if (this.gameplayPaused) {
        if (this.warmRenderPending && !this.contextLost) {
          this.warmRenderPending = false;
          this.stepSimulation(0.016, this.simElapsed);
          vfxLightPool.sync(this.settings.quality !== 'low');
          if (this.settings.hdrEnabled && this.composer) {
            try {
              this.composer.render();
            } catch (err) {
              console.warn('[GameEngine] Warm HDR render failed; falling back to direct render:', err);
              this.disposeComposer();
              this.renderer.render(this.scene, this.camera);
            }
          } else {
            this.renderer.render(this.scene, this.camera);
          }
        }
        this.lastFrameMs = performance.now();
        this.frameId = this.isSoftwareGl
          ? window.setTimeout(tick, 120)
          : requestAnimationFrame(tick);
        return;
      }

      if (!this.isSoftwareGl) {
        const nowMs = performance.now();
        const deltaMs = nowMs - this.lastFrameMs;
        const targetFps = this.settings.targetFps;

        if (targetFps !== 'max') {
          const targetInterval = 1000 / Math.max(30, targetFps);
          if (deltaMs < targetInterval - 1.5) {
            this.frameId = requestAnimationFrame(tick);
            return;
          }
          this.lastFrameMs =
            deltaMs > targetInterval * 2.5 ? nowMs : nowMs - (deltaMs % targetInterval);
        } else {
          // Uncapped native hardware refresh rate (60/90/120/144Hz): zero frame skipping!
          this.lastFrameMs = nowMs;
        }

        // Smooth EMA-damped adaptive DPR governor across mobile & desktop when targeting >= 60fps
        if (targetFps === 'max' || targetFps >= 60) {
          if (deltaMs < 140) {
            this.frameMsEma = this.frameMsEma * 0.9 + deltaMs * 0.1;
          }
          const minScale = this.isMobile ? 0.84 : 0.92;
          const slowThreshold = this.isMobile ? 21.0 : 25.0;
          const neededSlow = this.isMobile ? 20 : 34;
          if (this.frameMsEma > slowThreshold && this.adaptiveDprScale > minScale) {
            this.slowFrameCount++;
            this.fastFrameCount = 0;
            if (this.slowFrameCount >= neededSlow) {
              this.slowFrameCount = 0;
              this.adaptiveDprScale = Math.max(minScale, this.adaptiveDprScale * 0.9);
              const nextDpr = this.computeTargetDpr(this.settings.quality);
              this.renderer.setPixelRatio(nextDpr);
              this.composer?.setPixelRatio(nextDpr);
            }
          } else if (this.frameMsEma < 14.8 && this.adaptiveDprScale < 1.0) {
            this.fastFrameCount++;
            this.slowFrameCount = 0;
            if (this.fastFrameCount >= 160) {
              this.fastFrameCount = 0;
              this.adaptiveDprScale = Math.min(1.0, this.adaptiveDprScale * 1.06);
              const nextDpr = this.computeTargetDpr(this.settings.quality);
              this.renderer.setPixelRatio(nextDpr);
              this.composer?.setPixelRatio(nextDpr);
            }
          } else if (this.frameMsEma < slowThreshold - 1.5) {
            this.slowFrameCount = 0;
          }
        }

        const rawDt = Math.min(deltaMs * 0.001, 0.05);
        if (this.bulletTimeTimer > 0) {
          this.bulletTimeTimer = Math.max(0, this.bulletTimeTimer - rawDt);
          if (this.bulletTimeTimer <= 0) this.bulletTimeScale = 1.0;
        }
        const dt = rawDt * (this.bulletTimeTimer > 0 ? this.bulletTimeScale : 1.0);
        this.simElapsed += dt;

        if (!this.contextLost) {
          this.stepSimulation(dt, this.simElapsed);
          this.renderSceneWithStats(deltaMs);
        }
        this.frameId = requestAnimationFrame(tick);
        return;
      }

      const rawDt = Math.min(this.clock.getDelta(), 0.05);
      if (this.bulletTimeTimer > 0) {
        this.bulletTimeTimer = Math.max(0, this.bulletTimeTimer - rawDt);
        if (this.bulletTimeTimer <= 0) this.bulletTimeScale = 1.0;
      }
      const dt = rawDt * (this.bulletTimeTimer > 0 ? this.bulletTimeScale : 1.0);
      this.simElapsed += dt;
      if (!this.contextLost) {
        this.stepSimulation(dt, this.simElapsed);
        this.renderSceneWithStats(rawDt * 1000);
      }
      afterDraw(tick);
    };

    this.bgLoopTickFn = tick;
    if (document.hidden) {
      this.startBackgroundPowerSaveLoop();
    } else if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private stepSimulation(dt: number, elapsed: number): void {
    this.expiryCheckTimer += dt;
    if (this.expiryCheckTimer >= 1.0) {
      this.expiryCheckTimer = 0;
      this.purgeExpiredGearItems(Date.now(), true);
    }

    if (this.debugComboQueue.length > 0 && !this.isPlayerDead && !this.character.isTransforming()) {
      this.debugComboTimer -= dt;
      if (this.debugComboTimer <= 0) {
        const nextSkillId = this.debugComboQueue.shift();
        if (nextSkillId) {
          this.triggerSkillById(nextSkillId, { debugBypass: true, forceStart: true });
          this.debugComboTimer = 0.55;
        }
      }
    }

    // 1. Combine Virtual Joystick + Keyboard Input (suppressed while knight is fallen)
    let ix = this.isPlayerDead ? 0 : this.joystickVec.x;
    let iy = this.isPlayerDead ? 0 : this.joystickVec.y;
    let keyMag = 0;

    let kx = 0;
    let ky = 0;
    if (!this.isPlayerDead) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    }

    if (kx !== 0 || ky !== 0) {
      const kLen = Math.hypot(kx, ky);
      keyMag = 1.0; // Walk mode removed: movement always runs
      ix = (kx / kLen) * keyMag;
      iy = (ky / kLen) * keyMag;
    }

    if (this.fenrirBuffTimer > 0) {
      if (this.isPlayerDead || this.characterClass !== 'assassin' || !this.character.transformed) {
        this.fenrirBuffTimer = 0;
        this.fenrirAtkMult = 1;
        this.fenrirSpeedMult = 1;
      } else {
        this.fenrirBuffTimer = Math.max(0, this.fenrirBuffTimer - dt);
        if (this.fenrirBuffTimer <= 0) {
          this.fenrirAtkMult = 1;
          this.fenrirSpeedMult = 1;
        }
      }
    }

    const inputMag = this.isPlayerDead ? 0 : Math.min(Math.hypot(ix, iy), 1);
    const isRunning = inputMag > 0.05;
    const classBuffMods = this.getActiveBuffModifiers();
    const buffSpeedScale =
      (this.fenrirBuffTimer > 0 && this.characterClass === 'assassin' && this.character.transformed
        ? this.fenrirSpeedMult
        : 1) *
      (1 + classBuffMods.moveSpeedPct);
    const runSpeed = 7.6 * buffSpeedScale;

    let targetSpeed = isRunning ? runSpeed : 0;
    const skillActive = !this.isPlayerDead && this.character.isSkillActive();
    const inBowAction = !this.isPlayerDead && this.character.isInBowAction();
    const basicAttackRooted =
      !this.isPlayerDead &&
      this.character.isAttacking() &&
      !this.character.isSlideComboAttack() &&
      !this.character.isSliding();
    if (skillActive || this.shadowBlinkState.active || basicAttackRooted) {
      targetSpeed = 0;
    } else if (inBowAction) {
      targetSpeed *= 0.32;
    } else if (this.character.isSliding()) {
      targetSpeed *= 0.22;
    }
    this.currentSpeed =
      skillActive || this.shadowBlinkState.active || basicAttackRooted
        ? 0
        : THREE.MathUtils.damp(this.currentSpeed, targetSpeed, 10, dt);

    // 2. Camera-relative horizontal movement OR PC mouse click-to-move
    const prevCharX = this.charPos.x;
    const prevCharZ = this.charPos.z;
    let mouseMoving = false;
    let mouseMoveMag = 0;
    if (inputMag > 0.05 && this.mouseMoveTarget) {
      this.clearMouseMoveTarget();
    }
    if (inputMag > 0.05 && this.currentSpeed > 0.05 && !this.shadowBlinkState.active) {
      // Camera forward on XZ plane is (-sin(camYaw), -cos(camYaw)); right is (cos(camYaw), -sin(camYaw))
      const sinY = Math.sin(this.camYaw);
      const cosY = Math.cos(this.camYaw);
      const forwardInput = -iy; // joystick up (y < 0) => forward
      const rightInput = ix;

      const worldDirX = rightInput * cosY - forwardInput * sinY;
      const worldDirZ = -rightInput * sinY - forwardInput * cosY;
      _moveVec.set(worldDirX, 0, worldDirZ).normalize();

      this.charPos.x += _moveVec.x * this.currentSpeed * dt;
      this.charPos.z += _moveVec.z * this.currentSpeed * dt;

      // Rotate character smoothly toward movement direction unless aiming bow!
      if (!inBowAction) {
        const targetYaw = Math.atan2(_moveVec.x, _moveVec.z);
        this.charYaw += shortestAngleDiff(this.charYaw, targetYaw) * Math.min(1, dt * 12);
      }

      // Surface-aware running/walking footsteps synchronized to leg stride (0.31s run / 0.50s walk)
      if (this.isGrounded && !this.character.isSliding() && !this.character.transformed) {
        this.footstepTimer -= dt * (isRunning ? 1.36 : 0.84);
        if (this.footstepTimer <= 0) {
          this.footstepTimer = 0.42;
          const surface = getGroundSurfaceType(
            this.charPos.x,
            this.charPos.z,
            this.charPos.y,
            this.mapData.biome,
            this.mapData.playableRadius,
          );
          const stepKey = surface === 'stone' ? 'run_stone_floor' : 'run_grass_soft';
          if (!playSfx(stepKey, { volume: isRunning ? 0.45 : 0.3 })) {
            this.sound.playFootstep(isRunning, 0, 1, surface);
          }
        }
      }
    } else if (this.mouseMoveTarget && !this.isPlayerDead && !this.shadowBlinkState.active && !this.questAutoWalkKind) {
      const dxM = this.mouseMoveTarget.x - this.charPos.x;
      const dzM = this.mouseMoveTarget.z - this.charPos.z;
      const distM = Math.hypot(dxM, dzM);
      if (distM <= 0.45) {
        this.clearMouseMoveTarget();
      } else {
        if (distM < this.mouseMoveLastDist - 0.05) {
          this.mouseMoveLastDist = distM;
          this.mouseMoveStuckTimer = 0;
        } else {
          this.mouseMoveStuckTimer += dt;
          if (this.mouseMoveStuckTimer > 0.75) {
            this.clearMouseMoveTarget();
          }
        }
        if (this.mouseMoveTarget && !skillActive && !basicAttackRooted) {
          mouseMoving = true;
          mouseMoveMag = 1.0;
          const clickMoveSpeed = runSpeed * (inBowAction ? 0.32 : this.character.isSliding() ? 0.22 : 1);
          this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, clickMoveSpeed, 12, dt);
          const stepDist = Math.min(distM, this.currentSpeed * dt);
          this.charPos.x += (dxM / distM) * stepDist;
          this.charPos.z += (dzM / distM) * stepDist;
          if (!inBowAction) {
            const targetYaw = Math.atan2(dxM, dzM);
            this.charYaw += shortestAngleDiff(this.charYaw, targetYaw) * Math.min(1, dt * 14);
          }
          if (this.isGrounded && !this.character.isSliding() && !this.character.transformed) {
            this.footstepTimer -= dt * 1.36;
            if (this.footstepTimer <= 0) {
              this.footstepTimer = 0.42;
              const surface = getGroundSurfaceType(
                this.charPos.x,
                this.charPos.z,
                this.charPos.y,
                this.mapData.biome,
                this.mapData.playableRadius,
              );
              const stepKey = surface === 'stone' ? 'run_stone_floor' : 'run_grass_soft';
              if (!playSfx(stepKey, { volume: 0.42 })) {
                this.sound.playFootstep(true, 0, 1, surface);
              }
            }
          }
          if (this.mouseMoveMarker && this.mouseMoveMarker.visible) {
            this.mouseMoveMarkerAge += dt;
            const pulse = 0.92 + Math.sin(this.mouseMoveMarkerAge * 8) * 0.14;
            this.mouseMoveMarker.scale.setScalar(pulse);
            const mat = this.mouseMoveMarker.material as THREE.MeshBasicMaterial;
            mat.opacity = 0.55 + 0.3 * Math.sin(this.mouseMoveMarkerAge * 8);
          }
        }
      }
    }

    // 2.5 Auto-Normal-Attack Lock & Approach/Combo Loop after hitting/attacking a monster or PVP opponent
    let autoMoveMag = 0;
    let autoMoveRun = false;
    const pvpLoopTarget = this.getActivePvpTarget();
    if (this.lockedTarget && this.lockedTarget.state === 'dead') {
      this.setLockedTarget(null);
    }
    const activeChestTarget =
      !pvpLoopTarget && !this.lockedTarget && this.chestTargetLocked ? this.getActiveDungeonChest() : null;
    if (this.chestTargetLocked && !activeChestTarget) {
      this.setChestTargetLocked(false);
    }
    if (this.isPlayerDead) {
      this.autoAttackActive = false;
      this.autoHuntEnabled = false;
      if (this.questAutoWalkKind) {
        this.stopQuestAutoWalk('cancelled');
      }
    } else if (this.questAutoWalkKind && inputMag > 0.14) {
      this.stopQuestAutoWalk('manual');
    }

    if (this.isPlayerDead) {
      this.autoAttackActive = false;
      this.autoHuntEnabled = false;
    } else if (this.autoHuntEnabled) {
      // Keep hunting anchor updated if player manually steers away
      if (inputMag > 0.14) {
        this.autoHuntAnchorX = this.charPos.x;
        this.autoHuntAnchorZ = this.charPos.z;
      } else if (
        this.isGrounded &&
        !this.character.isTransforming() &&
        !this.character.isSkillActive() &&
        !this.character.isSliding() &&
        !this.character.isPlunging() &&
        !this.character.isInBowAirVolley()
      ) {
        this.autoHuntSkillCheckTimer -= dt;

        // 1. Auto-cast configured Buff skills (works in BOTH Normal and Transformed forms)
        const configuredBuffs = this.autoHuntBuffs[this.characterClass] ?? [];
        const cds = this.character.getSkillCooldownsById();
        let castBuff = false;
        if (this.autoHuntSkillCheckTimer <= 0) {
          for (let i = 0; i < configuredBuffs.length; i++) {
            const sid = configuredBuffs[i];
            if (!sid || !this.learnedSkills.includes(sid)) continue;
            const sk = getSkillById(sid);
            if (!sk || !sk.isBuff) continue;
            const active =
              sk.buffTier === 'lv5'
                ? this.activeBuffLv5 &&
                  this.activeBuffLv5.classId === this.characterClass &&
                  this.activeBuffLv5.remainingSec > BUFF_RENEW_BLINK_THRESHOLD_SEC
                : this.activeBuffLv45 &&
                  this.activeBuffLv45.classId === this.characterClass &&
                  this.activeBuffLv45.remainingSec > 0;
            if (!active && (cds[sid] ?? 0) <= 0.05) {
              if (this.triggerSkillById(sid)) {
                castBuff = true;
                this.autoHuntSkillCheckTimer = 0.25;
                break;
              }
            }
          }
        }

        // 1.5 Auto-walk to collect dropped items within configured radius when enabled
        let walkingToLoot = false;
        if (!castBuff && this.autoPickupEnabled && this.worldDrops && !this.character.isAttacking()) {
          const nearestDrop = this.worldDrops.findNearestDropWithinRadius(
            this.autoHuntAnchorX,
            this.autoHuntAnchorZ,
            this.autoHuntRadius,
            this.charPos.x,
            this.charPos.y,
            this.charPos.z,
            this.autoPickupIgnoredUntil,
          );
          if (nearestDrop) {
            if (this.autoPickupTargetDropId !== nearestDrop.id) {
              this.autoPickupTargetDropId = nearestDrop.id;
              this.autoPickupStuckTimer = 0;
              this.autoPickupLastDist = nearestDrop.dist;
            } else if (nearestDrop.dist < this.autoPickupLastDist - 0.14) {
              this.autoPickupStuckTimer = 0;
              this.autoPickupLastDist = nearestDrop.dist;
            } else {
              this.autoPickupStuckTimer += dt;
            }

            if (this.autoPickupStuckTimer > 3.2) {
              this.autoPickupIgnoredUntil.set(nearestDrop.id, performance.now() + 8000);
              this.autoPickupTargetDropId = null;
              this.autoPickupStuckTimer = 0;
            } else {
              walkingToLoot = true;
              const dxD = nearestDrop.x - this.charPos.x;
              const dzD = nearestDrop.z - this.charPos.z;
              const distD = Math.hypot(dxD, dzD);
              if (distD <= 1.75) {
                this.collectDropById(nearestDrop.id);
                this.autoPickupTargetDropId = null;
                this.autoPickupStuckTimer = 0;
              } else if (distD > 0.05) {
                const angleToDrop = Math.atan2(dxD, dzD);
                this.charYaw += shortestAngleDiff(this.charYaw, angleToDrop) * Math.min(1, dt * 16);
                const lootSpeed = 7.2 * buffSpeedScale;
                const step = Math.min(distD - 1.2, lootSpeed * dt);
                if (step > 0) {
                  this.charPos.x += (dxD / distD) * step;
                  this.charPos.z += (dzD / distD) * step;
                  this.currentSpeed = lootSpeed;
                  autoMoveMag = 0.9;
                  autoMoveRun = true;
                }
              }
            }
          } else {
            this.autoPickupTargetDropId = null;
            this.autoPickupStuckTimer = 0;
          }
        }

        // 2. Find nearest alive monster within configured 5-15m radius
        let targetM: DemonMonster | null =
          !walkingToLoot &&
          this.lockedTarget &&
          this.lockedTarget.state !== 'dead' &&
          this.isMonsterOnSameFloor(this.lockedTarget) &&
          Math.hypot(
            this.lockedTarget.position.x - this.autoHuntAnchorX,
            this.lockedTarget.position.z - this.autoHuntAnchorZ,
          ) <= this.autoHuntRadius + 0.5
            ? this.lockedTarget
            : null;
        if (!walkingToLoot && !targetM) {
          let bestDistSq = this.autoHuntRadius * this.autoHuntRadius;
          for (let i = 0; i < this.monsters.length; i++) {
            const m = this.monsters[i];
            if (m.state === 'dead' || !this.isMonsterOnSameFloor(m)) continue;
            const adx = m.position.x - this.autoHuntAnchorX;
            const adz = m.position.z - this.autoHuntAnchorZ;
            const dSq = adx * adx + adz * adz;
            if (dSq <= bestDistSq) {
              bestDistSq = dSq;
              targetM = m;
            }
          }
          if (targetM) {
            this.setLockedTarget(targetM);
          }
        }

        // 2.5 Auto-Transform when enabled, unlocked, off cooldown, and player holds Transform Scrolls (> 0)
        let triggeredAutoTransform = false;
        if (
          !castBuff &&
          !walkingToLoot &&
          targetM &&
          this.autoTransformEnabled &&
          this.transformUnlocked &&
          !this.character.transformed &&
          !this.character.isTransforming() &&
          !this.character.isAttacking() &&
          !this.activeTrade &&
          this.transformCooldownSec <= 0.05 &&
          this.inventory.transformScrolls > 0
        ) {
          this.triggerTransform();
          triggeredAutoTransform = this.character.transformed || this.character.isTransforming();
          if (triggeredAutoTransform) {
            this.autoHuntSkillCheckTimer = 0.35;
          }
        }

        if (targetM && !castBuff && !walkingToLoot && !triggeredAutoTransform) {
          const dxT = targetM.position.x - this.charPos.x;
          const dzT = targetM.position.z - this.charPos.z;
          const distToTarget = Math.hypot(dxT, dzT);
          const angleToTarget = Math.atan2(dxT, dzT);
          this.charYaw += shortestAngleDiff(this.charYaw, angleToTarget) * Math.min(1, dt * 16);

          const isRangedWeapon = this.character.weaponMode === 'bow' || this.character.weaponMode === 'orb';
          const engageReach = isRangedWeapon
            ? 9.8
            : (this.character.transformed ? 2.85 : this.character.armorEquipped ? 2.45 : 2.05) +
              targetM.stats.bodyRadius * 0.65;
          if (isRangedWeapon) {
            this.bowLockedTarget = targetM;
            this.bowAimYaw = angleToTarget;
          }

          if (distToTarget <= engageReach) {
            let castCombatSkill = false;
            if (this.autoHuntSkillCheckTimer <= 0 && !this.character.isAttacking()) {
              if (this.character.transformed) {
                // Transformed state: automatically rotate all 4 transformed skills (no normal skills allowed)
                const seraphSkills = getSkillsForClassAndForm(this.characterClass, 'seraph');
                for (let offset = 0; offset < seraphSkills.length; offset++) {
                  const idx = (this.autoSeraphSkillIdx + offset) % seraphSkills.length;
                  const sk = seraphSkills[idx];
                  if (sk && (cds[sk.id] ?? 0) <= 0.05) {
                    if (this.triggerSkillById(sk.id)) {
                      castCombatSkill = true;
                      this.autoSeraphSkillIdx = (idx + 1) % seraphSkills.length;
                      this.autoHuntSkillCheckTimer = 0.22;
                      break;
                    }
                  }
                }
              } else {
                // Normal state: either cooldown-priority or strict sequence ordering
                const gridSkills = this.autoHuntSkills[this.characterClass] ?? [];
                const orderedValidSkills: string[] = [];
                for (let i = 0; i < gridSkills.length; i++) {
                  const sid = gridSkills[i];
                  if (!sid || !this.learnedSkills.includes(sid)) continue;
                  const sk = getSkillById(sid);
                  if (!sk || sk.isBuff || sk.form !== 'normal') continue;
                  orderedValidSkills.push(sid);
                }
                if (this.autoHuntSkillOrderMode === 'sequence') {
                  if (orderedValidSkills.length > 0) {
                    const cursor = this.autoNormalSkillCursorIdx % orderedValidSkills.length;
                    const sid = orderedValidSkills[cursor];
                    if ((cds[sid] ?? 0) <= 0.05) {
                      if (this.triggerSkillById(sid)) {
                        castCombatSkill = true;
                        this.autoNormalSkillCursorIdx = (cursor + 1) % orderedValidSkills.length;
                        this.autoHuntSkillCheckTimer = 0.22;
                      }
                    }
                  }
                } else {
                  for (let i = 0; i < orderedValidSkills.length; i++) {
                    const sid = orderedValidSkills[i];
                    if ((cds[sid] ?? 0) <= 0.05) {
                      if (this.triggerSkillById(sid)) {
                        castCombatSkill = true;
                        this.autoHuntSkillCheckTimer = 0.22;
                        break;
                      }
                    }
                  }
                }
              }
              if (!castCombatSkill) {
                this.autoHuntSkillCheckTimer = 0.14;
              }
            }
            if (!castCombatSkill && this.character.canAutoNormalAttack()) {
              this.executeNormalAttackOnCurrentTarget();
            }
          } else if (distToTarget > 0.05) {
            const canChase =
              !this.character.isAttacking() && (!isRangedWeapon || !this.character.isInBowAction());
            if (canChase) {
              const chaseSpeed = 7.2 * buffSpeedScale;
              const step = Math.min(distToTarget - engageReach * 0.85, chaseSpeed * dt);
              if (step > 0) {
                this.charPos.x += (dxT / distToTarget) * step;
                this.charPos.z += (dzT / distToTarget) * step;
                this.currentSpeed = chaseSpeed;
                autoMoveMag = 0.9;
                autoMoveRun = true;
              }
            }
          }
        }
      }
    } else if (
      this.autoAttackActive &&
      (pvpLoopTarget || (this.lockedTarget && this.lockedTarget.state !== 'dead') || activeChestTarget)
    ) {
      const targetPos = pvpLoopTarget
        ? pvpLoopTarget.position
        : this.lockedTarget
          ? this.lockedTarget.position
          : activeChestTarget!.position;
      const targetRad = pvpLoopTarget
        ? pvpLoopTarget.bodyRadius
        : this.lockedTarget
          ? this.lockedTarget.stats.bodyRadius
          : 1.25;
      const dxT = targetPos.x - this.charPos.x;
      const dzT = targetPos.z - this.charPos.z;
      const distToTarget = Math.hypot(dxT, dzT);

      if (inputMag > 0.14) {
        // Player is manually moving; stop auto-attack if they run away out of engagement range
        const exitDist = activeChestTarget
          ? 45.0
          : this.character.weaponMode === 'bow' || this.character.weaponMode === 'orb'
            ? 12.4
            : 6.8;
        if (distToTarget > exitDist) {
          this.autoAttackActive = false;
        }
      } else if (
        this.isGrounded &&
        !this.character.isTransforming() &&
        !this.character.isSkillActive() &&
        !this.character.isSliding() &&
        !this.character.isPlunging() &&
        !this.character.isInBowAirVolley()
      ) {
        const angleToTarget = Math.atan2(dxT, dzT);
        this.charYaw += shortestAngleDiff(this.charYaw, angleToTarget) * Math.min(1, dt * 16);

        if (this.character.weaponMode === 'sword' || this.character.weaponMode === 'dagger') {
          const strikeReach =
            (this.character.transformed ? 2.85 : this.character.armorEquipped ? 2.45 : 2.05) +
            targetRad * 0.65;
          const maxApproachDist = activeChestTarget ? 45.0 : 6.4;
          if (distToTarget <= strikeReach) {
            if (this.character.canAutoNormalAttack()) {
              this.executeNormalAttackOnCurrentTarget();
            }
          } else if (distToTarget <= maxApproachDist) {
            if (!this.character.isAttacking() && distToTarget > 0.05) {
              const chaseSpeed = 6.8;
              const step = Math.min(distToTarget - strikeReach * 0.85, chaseSpeed * dt);
              if (step > 0) {
                this.charPos.x += (dxT / distToTarget) * step;
                this.charPos.z += (dzT / distToTarget) * step;
                this.currentSpeed = chaseSpeed;
                autoMoveMag = 0.9;
                autoMoveRun = true;
              }
            }
          } else {
            this.autoAttackActive = false;
          }
        } else {
          this.bowLockedTarget = pvpLoopTarget || activeChestTarget ? null : this.lockedTarget;
          this.bowAimYaw = angleToTarget;
          const maxRangedApproach = activeChestTarget ? 45.0 : 12.2;
          if (distToTarget <= 10.0) {
            if (this.character.canAutoNormalAttack()) {
              this.executeNormalAttackOnCurrentTarget();
            }
          } else if (distToTarget <= maxRangedApproach) {
            if (!this.character.isAttacking() && !this.character.isInBowAction() && distToTarget > 0.05) {
              const chaseSpeed = 6.8;
              const step = Math.min(distToTarget - 9.4, chaseSpeed * dt);
              if (step > 0) {
                this.charPos.x += (dxT / distToTarget) * step;
                this.charPos.z += (dzT / distToTarget) * step;
                this.currentSpeed = chaseSpeed;
                autoMoveMag = 0.9;
                autoMoveRun = true;
              }
            }
          } else {
            this.autoAttackActive = false;
          }
        }
      }
    } else if (this.autoAttackActive) {
      this.autoAttackActive = false;
    }

    // Combo Mode melee auto-approach: smoothly run up into melee skill range toward locked target inside Auto radius
    if (
      this.comboModeActive &&
      !this.autoHuntEnabled &&
      inputMag <= 0.14 &&
      this.isGrounded &&
      !this.character.isTransforming() &&
      !this.character.isSkillActive() &&
      !this.character.isAttacking() &&
      !this.character.isSliding() &&
      (this.character.weaponMode === 'sword' || this.character.weaponMode === 'dagger') &&
      this.lockedTarget &&
      this.lockedTarget.state !== 'dead' &&
      this.isMonsterOnSameFloor(this.lockedTarget)
    ) {
      const dxC = this.lockedTarget.position.x - this.charPos.x;
      const dzC = this.lockedTarget.position.z - this.charPos.z;
      const distC = Math.hypot(dxC, dzC);
      const comboMaxR = this.getComboSearchRadius();
      const strikeReach =
        (this.character.transformed ? 2.85 : this.character.armorEquipped ? 2.45 : 2.05) +
        this.lockedTarget.stats.bodyRadius * 0.65;
      if (distC > strikeReach && distC <= comboMaxR + 0.5) {
        const angleC = Math.atan2(dxC, dzC);
        this.charYaw += shortestAngleDiff(this.charYaw, angleC) * Math.min(1, dt * 16);
        const chaseSpeed = 8.0;
        const step = Math.min(distC - strikeReach * 0.85, chaseSpeed * dt);
        if (step > 0) {
          this.charPos.x += (dxC / distC) * step;
          this.charPos.z += (dzC / distC) * step;
          this.currentSpeed = chaseSpeed;
          autoMoveMag = 0.9;
          autoMoveRun = true;
        }
      }
    }

    // 2.6 Auto-Walk to Quest Target (elevation-aware A* pathfinding + cross-map portal routing + overhead label)
    if (
      this.questAutoWalkKind &&
      !this.isPlayerDead &&
      !this.autoHuntEnabled &&
      !this.autoAttackActive &&
      inputMag <= 0.14
    ) {
      const questStep = this.resolveQuestAutoWalkStep();
      if (questStep.status === 'unavailable') {
        const msg = questStep.message;
        this.stopQuestAutoWalk('unavailable');
        this.showSocialToast(false, msg);
      } else if (questStep.status === 'arrived') {
        const dxArr = questStep.targetX - this.charPos.x;
        const dzArr = questStep.targetZ - this.charPos.z;
        if (Math.hypot(dxArr, dzArr) > 0.1) {
          this.charYaw = Math.atan2(dxArr, dzArr);
        }
        if (questStep.targetMonster) {
          this.setLockedTarget(questStep.targetMonster);
        }
        this.stopQuestAutoWalk('arrived');
        if (questStep.goalType === 'story_npc' && questStep.storyNpcId) {
          this.triggerStoryNpcInteract(questStep.storyNpcId);
        } else if (questStep.goalType === 'village_chief') {
          this.onVillageChiefInteract?.();
        } else {
          this.showSocialToast(true, `ถึงเป้าหมายแล้ว: ${questStep.label}`);
        }
      } else {
        this.questAutoWalkLabel = questStep.label;
        this.questAutoWalkCrossMap = questStep.crossMap;
        this.character.setQuestStatusLabel('กำลังวิ่งไปยังเป้าหมาย...', questStep.label);

        if (
          this.isGrounded &&
          !this.portalTransitioning &&
          !this.character.isTransforming() &&
          !this.character.isSkillActive() &&
          !this.character.isAttacking() &&
          !this.character.isSliding() &&
          !this.character.isPlunging() &&
          !this.character.isInBowAirVolley()
        ) {
          const dxFinal = questStep.targetX - this.charPos.x;
          const dzFinal = questStep.targetZ - this.charPos.z;
          const distFinal = Math.hypot(dxFinal, dzFinal);
          const sameElevFinal = Math.abs(questStep.targetY - this.charPos.y) <= 2.4;

          if (questStep.isPortalStep && sameElevFinal && distFinal <= 1.35) {
            // Stand inside portal halo until cooldown finishes and portal dwell triggers
            this.currentSpeed = 0;
            this.charYaw += shortestAngleDiff(this.charYaw, Math.atan2(dxFinal, dzFinal)) * Math.min(1, dt * 10);
            this.questAutoWalkDistanceM = Math.round(distFinal);
          } else {
            this.questPathReplanTimer = Math.max(0, this.questPathReplanTimer - dt);
            const movedSinceCheck = Math.hypot(
              this.charPos.x - this.questPathLastCheckX,
              this.charPos.z - this.questPathLastCheckZ,
            );
            if (movedSinceCheck >= 0.35) {
              this.questPathLastCheckX = this.charPos.x;
              this.questPathLastCheckZ = this.charPos.z;
              this.questPathProgressTimer = 0;
            } else {
              this.questPathProgressTimer += dt;
            }

            const goalShift = Math.hypot(
              questStep.targetX - this.questPathLastGoalX,
              questStep.targetZ - this.questPathLastGoalZ,
            );
            const goalYShift = Math.abs(questStep.targetY - this.questPathLastGoalY);
            const stuckNow = this.questPathProgressTimer > 0.55;
            const needPlan =
              this.questPathTargetKey !== questStep.targetKey ||
              this.questPathWaypoints.length < 2 ||
              this.questPathIdx >= this.questPathWaypoints.length ||
              stuckNow ||
              (this.questPathReplanTimer <= 0 && (goalShift > 3.2 || goalYShift > 2.0));

            if (needPlan) {
              if (stuckNow) {
                this.questAutoWalkDetourSide *= -1;
                this.questPathProgressTimer = 0;
              }
              const planned = findWalkableQuestPath(
                this.world,
                this.mapData.biome,
                this.mapData.playableRadius,
                this.charPos,
                { x: questStep.targetX, y: questStep.targetY, z: questStep.targetZ },
              );
              if (planned && planned.waypoints.length >= 2) {
                this.questPathWaypoints = planned.waypoints;
                this.questPathIdx = 1;
              } else {
                this.questPathWaypoints = [
                  { x: this.charPos.x, y: this.charPos.y, z: this.charPos.z },
                  { x: questStep.targetX, y: questStep.targetY, z: questStep.targetZ },
                ];
                this.questPathIdx = 1;
              }
              this.questPathTargetKey = questStep.targetKey;
              this.questPathLastGoalX = questStep.targetX;
              this.questPathLastGoalY = questStep.targetY;
              this.questPathLastGoalZ = questStep.targetZ;
              this.questPathReplanTimer = 1.05;
            }

            // Advance completed intermediate waypoints cleanly
            while (this.questPathIdx < this.questPathWaypoints.length - 1) {
              const curWp = this.questPathWaypoints[this.questPathIdx];
              const dxWp = curWp.x - this.charPos.x;
              const dzWp = curWp.z - this.charPos.z;
              const distWp = Math.hypot(dxWp, dzWp);
              const elevOk = Math.abs(curWp.y - this.charPos.y) <= 2.4;
              if (elevOk && distWp <= 0.68) {
                this.questPathIdx++;
                continue;
              }
              const prevWp = this.questPathWaypoints[this.questPathIdx - 1];
              if (prevWp && elevOk && distWp <= 1.2) {
                const segDx = curWp.x - prevWp.x;
                const segDz = curWp.z - prevWp.z;
                const dotPast = dxWp * segDx + dzWp * segDz;
                if (dotPast <= 0) {
                  this.questPathIdx++;
                  continue;
                }
              }
              break;
            }

            const activeWp =
              this.questPathWaypoints[
                Math.min(this.questPathIdx, Math.max(0, this.questPathWaypoints.length - 1))
              ];
            const steerX = activeWp ? activeWp.x : questStep.targetX;
            const steerZ = activeWp ? activeWp.z : questStep.targetZ;
            const dxW = steerX - this.charPos.x;
            const dzW = steerZ - this.charPos.z;
            const distW = Math.hypot(dxW, dzW);

            const pathDist = this.computeRemainingQuestPathDistance();
            this.questAutoWalkDistanceM = Math.round(pathDist > 0 ? pathDist : questStep.distToFinalM);

            if (distW > 0.12) {
              const desiredAngle = Math.atan2(dxW, dzW);
              const steerAngle =
                this.questPathProgressTimer > 0.25
                  ? this.pickUnblockedAutoSteerAngle(desiredAngle)
                  : desiredAngle;
              this.charYaw += shortestAngleDiff(this.charYaw, steerAngle) * Math.min(1, dt * 15);
              const walkSpeed = 7.6 * buffSpeedScale;
              const step = Math.min(distW, walkSpeed * dt);
              this.charPos.x += Math.sin(steerAngle) * step;
              this.charPos.z += Math.cos(steerAngle) * step;
              this.currentSpeed = walkSpeed;
              autoMoveMag = 1.0;
              autoMoveRun = true;
            }
          }
        } else {
          const pathDist = this.computeRemainingQuestPathDistance();
          this.questAutoWalkDistanceM = Math.round(pathDist > 0 ? pathDist : questStep.distToFinalM);
        }
      }
    }

    if (
      autoMoveMag > 0.05 &&
      this.isGrounded &&
      !this.character.isSliding() &&
      !this.character.transformed
    ) {
      this.footstepTimer -= dt * (autoMoveRun ? 1.36 : 0.84);
      if (this.footstepTimer <= 0) {
        this.footstepTimer = 0.42;
        const surface = getGroundSurfaceType(
          this.charPos.x,
          this.charPos.z,
          this.charPos.y,
          this.mapData.biome,
          this.mapData.playableRadius,
        );
        const stepKey = surface === 'stone' ? 'run_stone_floor' : 'run_grass_soft';
        if (!playSfx(stepKey, { volume: autoMoveRun ? 0.45 : 0.3 })) {
          this.sound.playFootstep(autoMoveRun, 0, 1, surface);
        }
      }
    } else if (inputMag <= 0.05 && this.footstepTimer > 0.07) {
      this.footstepTimer = 0.07;
    }

    // 2a. Smooth realistic character turn toward arrow aim target while drawing & releasing bow
    if (inBowAction) {
      const aimPvpT = this.getActivePvpTarget();
      const aimChestT = !aimPvpT && !this.bowLockedTarget && this.chestTargetLocked ? this.getActiveDungeonChest() : null;
      if (aimPvpT) {
        const dx = aimPvpT.position.x - this.charPos.x;
        const dz = aimPvpT.position.z - this.charPos.z;
        const horizDist = Math.max(1.2, Math.hypot(dx, dz));
        const dy = aimPvpT.position.y + 1.25 - (this.charPos.y + 1.38);
        this.bowAimYaw = Math.atan2(dx, dz);
        this.character.setBowAimPitch(Math.atan2(dy, horizDist));
      } else if (this.bowLockedTarget && this.bowLockedTarget.state !== 'dead') {
        const dx = this.bowLockedTarget.position.x - this.charPos.x;
        const dz = this.bowLockedTarget.position.z - this.charPos.z;
        const horizDist = Math.max(1.2, Math.hypot(dx, dz));
        const dy = this.bowLockedTarget.position.y + 1.25 - (this.charPos.y + 1.38);
        this.bowAimYaw = Math.atan2(dx, dz);
        this.character.setBowAimPitch(Math.atan2(dy, horizDist));
      } else if (aimChestT) {
        const dx = aimChestT.position.x - this.charPos.x;
        const dz = aimChestT.position.z - this.charPos.z;
        const horizDist = Math.max(1.2, Math.hypot(dx, dz));
        const dy = aimChestT.position.y + 0.85 - (this.charPos.y + 1.38);
        this.bowAimYaw = Math.atan2(dx, dz);
        this.character.setBowAimPitch(Math.atan2(dy, horizDist));
      } else {
        this.character.setBowAimPitch(0);
      }
      const turnAlpha = 1 - Math.exp(-18 * dt);
      this.charYaw += shortestAngleDiff(this.charYaw, this.bowAimYaw) * turnAlpha;
    } else {
      this.character.setBowAimPitch(0);
    }

    // 2b. Combat Lunge, Backward Leap, Slide Impulse & Aerial Plunge Momentum along facing direction
    const skillActiveNow = this.character.isSkillActive();
    const combatFwd =
      skillActiveNow || (this.character.isAttacking() && !this.character.isSlideComboAttack())
        ? 0
        : this.character.combatForwardSpeed;
    const plungeForward = this.character.isPlunging() && !skillActiveNow && !this.isGrounded ? 4.4 : 0;
    if (!this.character.isAttacking() || Math.abs(combatFwd) <= 0.1) {
      this.slideLungeYaw = null;
    }
    if (this.slideLungeYaw !== null && Math.abs(combatFwd) > 0.05) {
      this.charPos.x += Math.sin(this.slideLungeYaw) * combatFwd * dt;
      this.charPos.z += Math.cos(this.slideLungeYaw) * combatFwd * dt;
      const remImpulse = this.character.slideForwardSpeed + plungeForward;
      if (Math.abs(remImpulse) > 0.05) {
        this.charPos.x += Math.sin(this.charYaw) * remImpulse * dt;
        this.charPos.z += Math.cos(this.charYaw) * remImpulse * dt;
      }
    } else {
      const totalForwardImpulse =
        combatFwd + this.character.slideForwardSpeed + plungeForward;
      if (Math.abs(totalForwardImpulse) > 0.05) {
        this.charPos.x += Math.sin(this.charYaw) * totalForwardImpulse * dt;
        this.charPos.z += Math.cos(this.charYaw) * totalForwardImpulse * dt;
      }
    }

    // Emit class-themed slide trails (green elf, yellow knight, red-black ninja shadow assassin)
    if (this.character.isSliding() && this.characterClass !== 'mage') {
      this.slideSparkTimer -= dt;
      if (this.slideSparkTimer <= 0) {
        this.slideSparkTimer = this.characterClass === 'assassin' ? 0.06 : 0.075;
        this.slideVfx?.spawnTrailStep(this.characterClass, this.charPos, this.charYaw);
        const trailColor =
          this.characterClass === 'knight'
            ? 0xfacc15
            : this.characterClass === 'assassin'
              ? 0xdc2626
              : 0x4ade80;
        const backDir = _moveVec.set(-Math.sin(this.charYaw), 0.3, -Math.cos(this.charYaw)).normalize();
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.14, this.charPos.z);
        this.world.spawnPunchSparks(_scratchOrigin, backDir, 6, trailColor);
      }
    }

    // 3. Two-pass collision resolution with walls, rocks, trees, crystals, and natural outer perimeter
    const playerRadius = 0.42;
    for (let pass = 0; pass < 2; pass++) {
      for (const col of this.world.colliders) {
        if (col.minY !== undefined && this.charPos.y < col.minY) continue;
        if (col.maxY !== undefined && this.charPos.y > col.maxY) continue;
        const dx = this.charPos.x - col.x;
        const dz = this.charPos.z - col.z;
        const dist = Math.hypot(dx, dz);
        const minDist = col.radius + playerRadius;
        if (dist < minDist && dist > 0.0001) {
          const push = minDist - dist;
          this.charPos.x += (dx / dist) * push;
          this.charPos.z += (dz / dist) * push;
        }
      }
    }

    // Prevent climbing behind Demon Cave onto steep mountain roof or wading into deep waterfalls
    if (this.mapData.biome === 'heaven_forest') {
      if (this.charPos.z < -156.8 && Math.abs(this.charPos.x) < 42) {
        this.charPos.z = -156.8;
      }
      if (this.charPos.z < -172) {
        this.charPos.z = -172;
      }
      if (!isOnHeavenForestBridge(this.charPos.x, this.charPos.z)) {
        const wInfo = getHeavenForestWaterInfo(this.charPos.x, this.charPos.z);
        if (wInfo.inWater && wInfo.depth > HF_DEEP_WATER_DEPTH) {
          const pushStep = Math.min(2.2, (wInfo.depth - HF_DEEP_WATER_DEPTH) * 2.2 + 0.18);
          this.charPos.x += wInfo.outNx * pushStep;
          this.charPos.z += wInfo.outNz * pushStep;
        }
      }
    }

    if (this.mapData.biome === 'demon_dungeon') {
      const clampedPos = clampPointToDemonDungeonWalkable(
        this.charPos.x,
        this.charPos.z,
        playerRadius + 0.12,
      );
      if (clampedPos.clamped) {
        this.charPos.x = clampedPos.x;
        this.charPos.z = clampedPos.z;
      }
    } else if (this.mapData.biome === 'ice_valley') {
      const clampedPos = clampPointToIceValleyWalkable(
        this.charPos.x,
        this.charPos.z,
        prevCharX,
        prevCharZ,
      );
      if (clampedPos.clamped) {
        this.charPos.x = clampedPos.x;
        this.charPos.z = clampedPos.z;
      }
    } else {
      const radialDist = Math.hypot(this.charPos.x, this.charPos.z);
      const maxPlayable = this.mapData.playableRadius - 2.5;
      if (radialDist > maxPlayable) {
        const s = maxPlayable / radialDist;
        this.charPos.x *= s;
        this.charPos.z *= s;
      }
    }

    if (this.pvpState.active && this.pvpState.arenaCenter && this.pvpState.arenaRadius) {
      const arenaDx = this.charPos.x - this.pvpState.arenaCenter.x;
      const arenaDz = this.charPos.z - this.pvpState.arenaCenter.z;
      const arenaDist = Math.hypot(arenaDx, arenaDz);
      const maxArenaR = Math.max(8, this.pvpState.arenaRadius - 0.5);
      if (arenaDist > maxArenaR && arenaDist > 0.001) {
        const scale = maxArenaR / arenaDist;
        this.charPos.x = this.pvpState.arenaCenter.x + arenaDx * scale;
        this.charPos.z = this.pvpState.arenaCenter.z + arenaDz * scale;
      }
    }

    // Check skill-triggered aerial launches (Normal Bow 3 somersault, Seraph Sword 3 dual plunge)
    const skillJumpVel = this.character.consumeSkillJumpVel();
    if (skillJumpVel !== null) {
      this.isGrounded = false;
      this.verticalVel = skillJumpVel;
      this.character.setAirborneState(false, this.verticalVel, false);
      this.sound.playJump();
    }

    // Pre-jump crouch anticipation launch check
    if (this.jumpCrouchTimer > 0 && this.isGrounded) {
      this.jumpCrouchTimer -= dt;
      if (this.jumpCrouchTimer <= 0) {
        this.launchJumpNow(1.0);
      }
    }

    // Archer high-speed dash afterimages
    if (this.archerDashTimer > 0) {
      this.archerDashTimer = Math.max(0, this.archerDashTimer - dt);
      this.archerDashAfterimageAccum += dt;
      if (this.archerDashAfterimageAccum >= 0.075) {
        this.archerDashAfterimageAccum = 0;
        this.archerWindVfx?.spawnAfterimage(this.charPos, this.charYaw, 1, ARCHER_VFX_PALETTE.brightEmerald);
      }
    }

    // Vertical Kinematics: Smooth Archer 3-Stage Aerial Combo Tween / Jump / Hover Volley / Plunge + Grounding
    const gy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y);
    const isDemonDungeon = this.mapData.biome === 'demon_dungeon';
    const isPharaohTemple = this.mapData.biome === 'pharaoh_temple' || isDemonDungeon;
    if (this.archerAerialState && this.archerAerialState.active) {
      const st = this.archerAerialState;
      st.elapsed += dt;

      if (!st.launched) {
        // Phase 1: Grounded coiled crouch anticipation before leaping
        this.charPos.y = THREE.MathUtils.damp(this.charPos.y, gy, 24, dt);
        this.isGrounded = true;
        this.isAirborne = false;
        this.verticalVel = 0;
        this.character.setAirborneState(true, 0, false);

        if (st.elapsed >= st.crouchDuration) {
          st.launched = true;
          st.baseGroundY = gy;
          this.isGrounded = false;
          this.isAirborne = true;
          this.verticalVel = st.launchVel;
          this.character.clearJumpCrouch();
          const archerCfg = getArcherSkillConfig(st.skillId);
          this.archerWindVfx?.spawnCycloneLaunch(
            _scratchOrigin.set(this.charPos.x, gy, this.charPos.z),
            st.peakHeight,
            archerCfg?.glowColorHex ?? ARCHER_VFX_PALETTE.brightEmerald,
          );
          this.archerWindVfx?.spawnTakeoffDust(this.charPos, gy, 1.0);
          this.sound.playJump();
        }
      } else {
        // Phase 2 & 3: Physical parabolic jump with brief athletic apex air-control & natural gravity descent
        const airTime = st.elapsed - st.crouchDuration;
        const speedNearApex = Math.abs(this.verticalVel);
        // Slightly lower gravity near the apex gives crisp heroic bow-draw hangtime without feeling floaty
        const apexFactor = speedNearApex < 2.4 ? THREE.MathUtils.lerp(0.46, 1.0, speedNearApex / 2.4) : 1.0;
        const descentBoost = this.verticalVel < 0 ? 1.12 : 1.0;
        this.verticalVel -= st.gravity * apexFactor * descentBoost * dt;
        this.charPos.y += this.verticalVel * dt;
        this.isGrounded = false;
        this.isAirborne = true;

        if (st.flipTurns > 0 && airTime >= 0.08 && airTime <= st.duration * 0.86) {
          const flipP = Math.min(1, (airTime - 0.08) / Math.max(0.28, st.duration * 0.72));
          const easeFlip = flipP * flipP * (3 - 2 * flipP);
          this.charYaw = st.startYaw + Math.PI * 2 * st.flipTurns * easeFlip;
        }

        if (this.charPos.y <= gy + 0.03 && this.verticalVel <= 0) {
          // Phase 4: Natural landing impact absorb + soft dust ring
          const impactVel = Math.min(-4.5, this.verticalVel);
          this.charPos.y = gy;
          this.verticalVel = 0;
          this.isGrounded = true;
          this.isAirborne = false;
          this.charYaw = st.startYaw;
          this.archerAerialState = null;
          this.archerWindVfx?.spawnTakeoffDust(this.charPos, gy, 1.25);
          this.archerWindVfx?.spawnSonicShockwave(
            _scratchOrigin.set(this.charPos.x, gy + 0.08, this.charPos.z),
            null,
            3.0,
            0.36,
            ARCHER_VFX_PALETTE.brightEmerald,
            ARCHER_VFX_PALETTE.coreEmerald,
            0.55,
          );
          this.character.setAirborneState(true, impactVel, true);
        } else {
          this.character.setAirborneState(false, this.verticalVel, false);
        }
      }
    } else if (this.isGrounded) {
      this.isAirborne = false;
      const dropThreshold = isDemonDungeon ? 1.15 : isPharaohTemple ? 0.72 : 0.55;
      if (this.charPos.y > gy + dropThreshold) {
        // Stepped off a platform edge -> fall smoothly
        this.isGrounded = false;
        this.isAirborne = true;
        this.verticalVel = 0;
        this.character.setAirborneState(false, 0, false);
      } else {
        const dampRate =
          gy > this.charPos.y
            ? isDemonDungeon
              ? 46
              : isPharaohTemple
                ? 38
                : 24
            : isDemonDungeon
              ? 42
              : isPharaohTemple
                ? 34
                : 18;
        this.charPos.y = THREE.MathUtils.damp(this.charPos.y, gy, dampRate, dt);
        this.character.setAirborneState(true, 0, false);
      }
    } else {
      this.isAirborne = true;
      const inAirVolley = this.character.isInBowAirVolley();
      const plungingNow = this.character.isPlunging();

      if (inAirVolley) {
        // Balanced mid-air bow suspension: normal ascent curve to ~2.45m apex, then gentle hover for 3 shots
        const airGScale = this.verticalVel > 0 ? 0.5 : 0.22;
        this.verticalVel -= this.gravity * airGScale * dt;
        if (this.verticalVel < -1.6) {
          this.verticalVel = THREE.MathUtils.damp(this.verticalVel, -1.6, 10, dt);
        }
      } else {
        const gScale = plungingNow && this.verticalVel < 0.8 ? 1.72 : 1.0;
        this.verticalVel -= this.gravity * gScale * dt;
        if (plungingNow && this.verticalVel < 0.2) {
          this.verticalVel = Math.min(this.verticalVel, -12.4);
        }
      }

      this.charPos.y += this.verticalVel * dt;

      if (this.charPos.y <= gy) {
        const impactVy = this.verticalVel;
        this.charPos.y = gy;
        this.verticalVel = 0;
        this.isGrounded = true;
        this.isAirborne = false;
        this.lastJumpPressTime = -10;
        this.lastAttackPressTime = -10;

        if (this.activeBowAirVolleyAudioCancel) {
          this.activeBowAirVolleyAudioCancel();
          this.activeBowAirVolleyAudioCancel = null;
        }
        if (plungingNow) {
          this.executePlungeGroundImpact(gy);
        } else if (this.character.isSkillActive()) {
          this.character.notifySkillPlungeLanded();
        } else if (impactVy < -3.0) {
          this.sound.playLand();
        }
        this.character.setAirborneState(true, impactVy, true);
      } else {
        this.character.setAirborneState(false, this.verticalVel, false);
      }
    }

    // Ice Valley abyss safety rescue: prevent ever falling off cliffs or getting stuck beneath the canyon floor
    if (this.mapData.biome === 'ice_valley' && this.charPos.y < -8.5) {
      const rescued = clampPointToIceValleyWalkable(this.charPos.x, this.charPos.z, 0, 152);
      this.charPos.x = rescued.x;
      this.charPos.z = rescued.z;
      this.charPos.y = this.world.surfaceHeightAt(rescued.x, rescued.z, 999);
      this.verticalVel = 0;
      this.isGrounded = true;
      this.isAirborne = false;
    }

    this.updateShadowBlink(dt);
    this.character.group.position.copy(this.charPos);
    this.character.group.rotation.y = this.charYaw;

    // 4. Update Character Articulated Animations & Sword/Shield or Bow Hit Detection + 16-Skill Events
    const animMoveMag = basicAttackRooted ? 0 : isRunning ? 1.0 : mouseMoving ? mouseMoveMag : autoMoveMag;
    const animRunning = basicAttackRooted ? false : isRunning || mouseMoving || autoMoveRun;
    this.character.update(dt, animMoveMag, animRunning, (impact) => {
      if (impact.weapon === 'bow') {
        const isDivineBow = this.character.transformed;
        if (impact.isAerialVolley) {
          this.sound.playBowJumpVolleyShot(impact.volleyShotIndex ?? 0, isDivineBow);
        } else {
          const shotKey =
            impact.isSlideCombo || isDivineBow
              ? 'bow_crit_shot'
              : 'bow_quick_release';
          if (!playSfx(shotKey)) {
            this.sound.playBowRelease();
          }
          if (impact.isSlideCombo) {
            this.syncSoundHpRatio();
            this.sound.playCharacterVocal(this.characterClass, 'short', this.getPlayerHpRatio());
          }
        }
        const activePvpTarget = this.getActivePvpTarget();
        const sparkHex = isDivineBow ? 0xbae6fd : 0x7ef9ff;
        if (impact.isAerialVolley) {
          const shotIdx = impact.volleyShotIndex ?? 1;
          const spreadAngle = (shotIdx - 1) * 0.14;
          const dir = _bowVolleyDir.copy(impact.forwardDir);
          const cosA = Math.cos(spreadAngle);
          const sinA = Math.sin(spreadAngle);
          const rx = dir.x * cosA - dir.z * sinA;
          const rz = dir.x * sinA + dir.z * cosA;
          dir.set(rx, Math.min(dir.y, -0.42), rz).normalize();

          if (isDivineBow && impact.handOrigin) {
            const volleyTarget =
              this.bowLockedTarget && this.bowLockedTarget.state !== 'dead'
                ? this.bowLockedTarget
                : this.lockedTarget && this.lockedTarget.state !== 'dead'
                  ? this.lockedTarget
                  : null;
            if (volleyTarget) {
              _skillScratch3.set(
                volleyTarget.position.x,
                volleyTarget.position.y + volleyTarget.stats.hpBarHeight * 0.48,
                volleyTarget.position.z,
              );
            } else if (activePvpTarget) {
              _skillScratch3.set(
                activePvpTarget.position.x,
                activePvpTarget.position.y + activePvpTarget.hpBarHeight * 0.5,
                activePvpTarget.position.z,
              );
            } else {
              _skillScratch3.copy(impact.handOrigin).addScaledVector(dir, 11.5);
            }
            this.skills.spawnTransformedHandLightning(impact.handOrigin, _skillScratch3, {
              strands: 2,
              width: 0.036,
              maxAge: 0.22,
            });
          }

          this.world.spawnPunchSparks(impact.worldOrigin, dir, isDivineBow ? 24 : 18, sparkHex);
          this.arrows.launchArrow(
            impact.worldOrigin,
            dir,
            this.monsters,
            this.bowLockedTarget,
            true,
            isDivineBow,
            { damage: isDivineBow ? 48 : 38, maxRange: 22, maxLockRange: 22, pvpTarget: activePvpTarget },
          );
        } else if (impact.isSlideCombo) {
          const aimTarget =
            this.bowLockedTarget && this.bowLockedTarget.state !== 'dead'
              ? this.bowLockedTarget
              : this.lockedTarget && this.lockedTarget.state !== 'dead'
                ? this.lockedTarget
                : null;
          const shotDir = _bowVolleyDir.copy(impact.forwardDir);
          if (aimTarget) {
            shotDir
              .set(
                aimTarget.position.x - impact.worldOrigin.x,
                aimTarget.position.y + aimTarget.stats.hpBarHeight * 0.48 - impact.worldOrigin.y,
                aimTarget.position.z - impact.worldOrigin.z,
              )
              .normalize();
          } else if (activePvpTarget) {
            shotDir
              .set(
                activePvpTarget.position.x - impact.worldOrigin.x,
                activePvpTarget.position.y + activePvpTarget.hpBarHeight * 0.5 - impact.worldOrigin.y,
                activePvpTarget.position.z - impact.worldOrigin.z,
              )
              .normalize();
          }
          if (isDivineBow && impact.handOrigin) {
            if (aimTarget) {
              _skillScratch3.set(
                aimTarget.position.x,
                aimTarget.position.y + aimTarget.stats.hpBarHeight * 0.48,
                aimTarget.position.z,
              );
            } else if (activePvpTarget) {
              _skillScratch3.set(
                activePvpTarget.position.x,
                activePvpTarget.position.y + activePvpTarget.hpBarHeight * 0.5,
                activePvpTarget.position.z,
              );
            } else {
              _skillScratch3.copy(impact.handOrigin).addScaledVector(shotDir, 14.0);
            }
            this.skills.spawnTransformedHandLightning(impact.handOrigin, _skillScratch3, {
              strands: 3,
              width: 0.044,
              maxAge: 0.25,
            });
          }
          this.world.spawnPunchSparks(impact.worldOrigin, shotDir, 24, 0xfde047);
          this.arrows.launchArrow(
            impact.worldOrigin,
            shotDir,
            this.monsters,
            aimTarget,
            false,
            isDivineBow,
            {
              damage: isDivineBow ? 76 : 62,
              speed: 42,
              noHoming: !aimTarget && !activePvpTarget,
              maxRange: 22.0,
              maxLockRange: 22.0,
              isLightning: true,
              pvpTarget: activePvpTarget,
            },
          );
        } else {
          let aimTarget =
            this.bowLockedTarget && this.bowLockedTarget.state !== 'dead'
              ? this.bowLockedTarget
              : this.lockedTarget && this.lockedTarget.state !== 'dead'
                ? this.lockedTarget
                : null;
          if (!aimTarget && !activePvpTarget) {
            let bestDist = 18;
            for (const m of this.monsters) {
              if (m.state === 'dead') continue;
              if (!this.isMonsterOnSameFloor(m, impact.worldOrigin.y)) continue;
              const dx = m.position.x - impact.worldOrigin.x;
              const dz = m.position.z - impact.worldOrigin.z;
              const d = Math.hypot(dx, dz);
              if (d < bestDist && d > 0.2) {
                const dot = (dx * impact.forwardDir.x + dz * impact.forwardDir.z) / d;
                if (dot > 0.55) {
                  bestDist = d;
                  aimTarget = m;
                }
              }
            }
          }
          const shotDir = _bowVolleyDir.copy(impact.forwardDir);
          const aimChestBow = !aimTarget && !activePvpTarget ? this.getActiveDungeonChest() : null;
          if (!aimTarget && activePvpTarget) {
            shotDir
              .set(
                activePvpTarget.position.x - impact.worldOrigin.x,
                activePvpTarget.position.y + activePvpTarget.hpBarHeight * 0.5 - impact.worldOrigin.y,
                activePvpTarget.position.z - impact.worldOrigin.z,
              )
              .normalize();
          } else if (
            aimChestBow &&
            (this.chestTargetLocked ||
              Math.hypot(aimChestBow.position.x - impact.worldOrigin.x, aimChestBow.position.z - impact.worldOrigin.z) <= 22)
          ) {
            shotDir
              .set(
                aimChestBow.position.x - impact.worldOrigin.x,
                aimChestBow.position.y + 0.85 - impact.worldOrigin.y,
                aimChestBow.position.z - impact.worldOrigin.z,
              )
              .normalize();
          }
          if (isDivineBow && impact.handOrigin) {
            if (aimTarget) {
              _skillScratch3.set(
                aimTarget.position.x,
                aimTarget.position.y + aimTarget.stats.hpBarHeight * 0.48,
                aimTarget.position.z,
              );
            } else if (activePvpTarget) {
              _skillScratch3.set(
                activePvpTarget.position.x,
                activePvpTarget.position.y + activePvpTarget.hpBarHeight * 0.5,
                activePvpTarget.position.z,
              );
            } else {
              _skillScratch3.copy(impact.handOrigin).addScaledVector(shotDir, 13.5);
            }
            this.skills.spawnTransformedHandLightning(impact.handOrigin, _skillScratch3, {
              strands: 2,
              width: 0.036,
              maxAge: 0.23,
            });
          }
          this.world.spawnPunchSparks(impact.worldOrigin, shotDir, isDivineBow ? 20 : 14, sparkHex);
          this.arrows.launchArrow(
            impact.worldOrigin,
            shotDir,
            this.monsters,
            this.bowLockedTarget,
            false,
            isDivineBow,
            {
              damage: isDivineBow ? Math.round(36 * 1.24) : Math.round(36 * 0.96),
              maxRange: 22,
              maxLockRange: 22,
              pvpTarget: activePvpTarget,
            },
          );
        }
        return;
      } else if (impact.weapon === 'orb') {
        const activePvpTarget = this.getActivePvpTarget();
        const isDivineOrb = this.character.transformed;
        const sparkHex = isDivineOrb ? 0xe879f9 : 0xc084fc;
        let aimTarget =
          this.bowLockedTarget && this.bowLockedTarget.state !== 'dead'
            ? this.bowLockedTarget
            : this.lockedTarget && this.lockedTarget.state !== 'dead'
              ? this.lockedTarget
              : null;
        if (!aimTarget && !activePvpTarget) {
          let bestDist = 17;
          for (const m of this.monsters) {
            if (m.state === 'dead') continue;
            if (!this.isMonsterOnSameFloor(m, impact.worldOrigin.y)) continue;
            const dx = m.position.x - impact.worldOrigin.x;
            const dz = m.position.z - impact.worldOrigin.z;
            const d = Math.hypot(dx, dz);
            if (d < bestDist && d > 0.2) {
              const dot = (dx * impact.forwardDir.x + dz * impact.forwardDir.z) / d;
              if (dot > 0.55) {
                bestDist = d;
                aimTarget = m;
              }
            }
          }
        }
        const shotDir = _bowVolleyDir.copy(impact.forwardDir);
        const aimChestOrb = !aimTarget && !activePvpTarget ? this.getActiveDungeonChest() : null;
        if (aimTarget) {
          shotDir
            .set(
              aimTarget.position.x - impact.worldOrigin.x,
              aimTarget.position.y + aimTarget.stats.hpBarHeight * 0.48 - impact.worldOrigin.y,
              aimTarget.position.z - impact.worldOrigin.z,
            )
            .normalize();
        } else if (activePvpTarget) {
          shotDir
            .set(
              activePvpTarget.position.x - impact.worldOrigin.x,
              activePvpTarget.position.y + activePvpTarget.hpBarHeight * 0.5 - impact.worldOrigin.y,
              activePvpTarget.position.z - impact.worldOrigin.z,
            )
            .normalize();
        } else if (
          aimChestOrb &&
          (this.chestTargetLocked ||
            Math.hypot(aimChestOrb.position.x - impact.worldOrigin.x, aimChestOrb.position.z - impact.worldOrigin.z) <= 22)
        ) {
          shotDir
            .set(
              aimChestOrb.position.x - impact.worldOrigin.x,
              aimChestOrb.position.y + 0.85 - impact.worldOrigin.y,
              aimChestOrb.position.z - impact.worldOrigin.z,
            )
            .normalize();
        }
        if (impact.isSlideCombo) {
          const vortexDist = aimTarget
            ? THREE.MathUtils.clamp(
                Math.hypot(aimTarget.position.x - this.charPos.x, aimTarget.position.z - this.charPos.z),
                3.5,
                10.0,
              )
            : activePvpTarget
              ? THREE.MathUtils.clamp(
                  Math.hypot(activePvpTarget.position.x - this.charPos.x, activePvpTarget.position.z - this.charPos.z),
                  3.5,
                  10.0,
                )
              : 5.8;
          const dirX = Math.sin(this.charYaw);
          const dirZ = Math.cos(this.charYaw);
          const vx = aimTarget
            ? aimTarget.position.x
            : activePvpTarget
              ? activePvpTarget.position.x
              : this.charPos.x + dirX * vortexDist;
          const vz = aimTarget
            ? aimTarget.position.z
            : activePvpTarget
              ? activePvpTarget.position.z
              : this.charPos.z + dirZ * vortexDist;
          const vortexGroundY = this.world.surfaceHeightAt(vx, vz, this.charPos.y + 1.5);
          _skillScratch3.set(vx, vortexGroundY, vz);

          playMageSound('mage_skill_lv30_storm_vortex', 0.88);
          playSfx('lightning_storm_heavy', { volume: 0.65 });
          this.skills.spawnMageBlackHoleVortex(_skillScratch3, vortexGroundY, this.monsters, {
            visualOnly: false,
            damage: isDivineOrb ? 29 : 22,
            radius: 6.2,
            maxAge: 1.25,
          });
          if (activePvpTarget && Math.hypot(activePvpTarget.position.x - vx, activePvpTarget.position.z - vz) <= 6.2) {
            this.damagePvpOpponent(activePvpTarget.id, isDivineOrb ? 36 : 26, shotDir, 'skill', 0xc084fc);
          }
          if (isDivineOrb && impact.handOrigin) {
            _skillScratch2.set(vx, vortexGroundY + 1.24, vz);
            this.skills.spawnTransformedHandLightning(impact.handOrigin, _skillScratch2, {
              strands: 2,
              width: 0.044,
              maxAge: 0.28,
            });
            if (impact.secondaryHandOrigin) {
              this.skills.spawnTransformedHandLightning(impact.secondaryHandOrigin, _skillScratch2, {
                strands: 2,
                width: 0.044,
                maxAge: 0.28,
              });
            }
          }
          this.world.spawnPunchSparks(impact.worldOrigin, shotDir, 22, 0xa855f7);
          return;
        }
        playMageSound('mage_basic_attack');
        if (isDivineOrb && impact.handOrigin) {
          if (aimTarget) {
            _skillScratch3.set(
              aimTarget.position.x,
              aimTarget.position.y + aimTarget.stats.hpBarHeight * 0.48,
              aimTarget.position.z,
            );
          } else if (activePvpTarget) {
            _skillScratch3.set(
              activePvpTarget.position.x,
              activePvpTarget.position.y + activePvpTarget.hpBarHeight * 0.5,
              activePvpTarget.position.z,
            );
          } else {
            _skillScratch3.copy(impact.handOrigin).addScaledVector(shotDir, 12.5);
          }
          this.skills.spawnTransformedHandLightning(impact.handOrigin, _skillScratch3, {
            strands: impact.comboStep === 3 ? 3 : 2,
            width: impact.comboStep === 3 ? 0.048 : 0.038,
            maxAge: 0.25,
          });
        }
        this.world.spawnPunchSparks(impact.worldOrigin, shotDir, isDivineOrb ? 18 : 13, sparkHex);
        this.skills.launchMageBasicOrb(
          impact.worldOrigin,
          shotDir,
          this.monsters,
          aimTarget,
          isDivineOrb,
          {
            damage: isDivineOrb ? Math.round(36 * 1.28) : Math.round(36 * 1.0),
            maxRange: 20,
            pvpTarget: activePvpTarget,
          },
        );
        return;
      }

      const isWolfClaw = this.characterClass === 'assassin' && this.character.transformed;
      const isDagger = this.characterClass === 'assassin' && !this.character.transformed;
      const sparkTint = isWolfClaw
        ? impact.isSlideCombo || impact.comboStep === 3
          ? 0xf43f5e
          : 0xdc2626
        : isDagger
          ? impact.isSlideCombo || impact.comboStep === 3
            ? 0xf8fafc
            : 0xe2e8f0
          : this.character.transformed
            ? 0xd8b4fe
            : impact.isSlideCombo || impact.comboStep === 3
              ? 0xfde047
              : 0x8ef9ff;
      const sparkCount = isDagger
        ? impact.isSlideCombo
          ? 16
          : impact.comboStep === 3
            ? 14
            : 10
        : impact.isSlideCombo || impact.comboStep === 3
          ? 30
          : 20;
      this.world.spawnPunchSparks(
        impact.worldOrigin,
        impact.forwardDir,
        sparkCount,
        sparkTint,
      );

      if (isWolfClaw) {
        const stepIdx = Math.max(0, Math.min(2, impact.comboStep - 1));
        const wolfDef = ASSASSIN_WOLF_CLAW_COMBO[stepIdx];
        this.skills.spawnWolfClawImpactVfx(
          impact.comboStep,
          impact.worldOrigin,
          impact.forwardDir,
          this.charPos,
          {
            groundY: this.charPos.y,
            spawnShockwave: this.world.spawnSlamShockwave,
          },
        );
        const shakeCap = this.isMobile ? 0.22 : 0.3;
        this.cameraShake = Math.max(this.cameraShake, Math.min(shakeCap, wolfDef?.cameraShake ?? 0.14));
      }

      if (impact.isShieldBash || impact.isSlideCombo) {
        this.smoothCamPos.y += 0.08;
      }
      if (impact.isSlideCombo && !isWolfClaw) {
        this.world.spawnSlamShockwave(
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.14, this.charPos.z),
          sparkTint,
        );
      }

      const hasBlade =
        this.character.transformed ||
        this.equippedGear.sword !== 'none' ||
        this.equippedGear.dagger !== 'none';
      const reachBonus = this.character.transformed ? 0.65 : 0;
      const reach =
        (impact.isSlideCombo
          ? hasBlade ? 3.85 : 3.05
          : hasBlade
            ? impact.comboStep === 2 ? 3.35 : impact.comboStep === 3 ? 3.25 : 2.95
            : impact.comboStep === 2 ? 2.65 : 2.35) + reachBonus;
      const wolfStepDef = isWolfClaw
        ? ASSASSIN_WOLF_CLAW_COMBO[Math.max(0, Math.min(2, impact.comboStep - 1))]
        : null;
      const baseDmg = wolfStepDef
        ? Math.round(36 * (impact.isSlideCombo ? 1.55 : 1.32) * (wolfStepDef.damageMult ?? 1))
        : Math.round(
            36 *
              ((impact.isSlideCombo
                ? hasBlade ? 1.35 : 0.95
                : hasBlade
                  ? impact.comboStep === 3 ? 1.38 : impact.comboStep === 2 ? 1.05 : 0.9
                  : impact.comboStep === 3 ? 0.95 : 0.65) +
                (this.character.transformed ? 0.38 : 0)),
          );

      const originRefX = impact.isSlideCombo ? this.charPos.x : impact.worldOrigin.x;
      const originRefY = impact.isSlideCombo ? this.charPos.y + 1.15 : impact.worldOrigin.y;
      const originRefZ = impact.isSlideCombo ? this.charPos.z : impact.worldOrigin.z;

      let closestHitMonster: DemonMonster | null = null;
      let closestHitDist = Infinity;

      for (const m of this.monsters) {
        if (m.state === 'dead') continue;
        if (!this.isMonsterOnSameFloor(m, originRefY)) continue;
        // Measure against the monster's body surface radius and full vertical height column
        // so tall bosses (e.g., Demon Lord) can be hit reliably at their legs/torso.
        const bodyTopY = m.position.y + Math.max(1.8, m.stats.hpBarHeight * 0.92);
        const clampedY = THREE.MathUtils.clamp(originRefY, m.position.y, bodyTopY);
        const horizDist = Math.hypot(m.position.x - originRefX, m.position.z - originRefZ);
        const surfaceDist = Math.max(0, horizDist - m.stats.bodyRadius * (m.isBoss ? 0.85 : 0.55));
        const dy = (clampedY - originRefY) * 0.72;
        const dist = Math.hypot(surfaceDist, dy);
        if (dist <= reach) {
          if (dist < closestHitDist) {
            closestHitDist = dist;
            closestHitMonster = m;
          }
          this.damageMonster(m, baseDmg, impact.forwardDir, sparkTint, 22, 'melee');
          if (m.hp > 0) {
            if (!this.lockedTarget || this.lockedTarget.state === 'dead') {
              this.setLockedTarget(m);
            }
            this.autoAttackActive = true;
          }
        }
      }

      const activePvpMelee = this.getActivePvpTarget();
      if (activePvpMelee && Math.abs(activePvpMelee.position.y - originRefY) <= 4.5) {
        const pCenterY = activePvpMelee.position.y + activePvpMelee.hpBarHeight * 0.5;
        const pdx = activePvpMelee.position.x - originRefX;
        const pdy = (pCenterY - originRefY) * 0.72;
        const pdz = activePvpMelee.position.z - originRefZ;
        if (Math.hypot(pdx, pdy, pdz) <= reach) {
          this.damagePvpOpponent(activePvpMelee.id, baseDmg, impact.forwardDir, 'melee', sparkTint);
        }
      }

      if (this.dungeonChest && !this.dungeonChest.isBroken && this.dungeonStatus === 'chest') {
        const cdx = this.dungeonChest.position.x - originRefX;
        const cdz = this.dungeonChest.position.z - originRefZ;
        if (Math.hypot(cdx, cdz) <= reach + 1.45) {
          this.damageDungeonChest(baseDmg, impact.forwardDir, 'melee');
        }
      }

      if (this.character.transformed && !isWolfClaw && impact.handOrigin) {
        const meleeTarget =
          closestHitMonster ??
          (this.lockedTarget &&
          this.lockedTarget.state !== 'dead' &&
          this.isMonsterOnSameFloor(this.lockedTarget, originRefY) &&
          Math.hypot(this.lockedTarget.position.x - this.charPos.x, this.lockedTarget.position.z - this.charPos.z) <=
            reach + this.lockedTarget.stats.bodyRadius + 3.5
            ? this.lockedTarget
            : null);
        if (meleeTarget) {
          _skillScratch3.set(
            meleeTarget.position.x,
            meleeTarget.position.y + meleeTarget.stats.hpBarHeight * 0.48,
            meleeTarget.position.z,
          );
        } else if (activePvpMelee) {
          _skillScratch3.set(
            activePvpMelee.position.x,
            activePvpMelee.position.y + activePvpMelee.hpBarHeight * 0.5,
            activePvpMelee.position.z,
          );
        } else {
          _skillScratch3.copy(impact.handOrigin).addScaledVector(impact.forwardDir, reach + 1.15);
        }
        this.skills.spawnTransformedHandLightning(impact.handOrigin, _skillScratch3, {
          strands: impact.comboStep === 3 || impact.isSlideCombo ? 3 : 2,
          width: impact.comboStep === 3 ? 0.046 : 0.038,
          maxAge: 0.24,
        });
        if (impact.secondaryHandOrigin) {
          this.skills.spawnTransformedHandLightning(impact.secondaryHandOrigin, _skillScratch3, {
            strands: 2,
            width: 0.036,
            maxAge: 0.24,
            withImpactFlash: false,
          });
        }
      }
    }, (ev) => {
      this.handleSkillEvent(ev);
    });

    // 4-T. Handle Seraphic / Wolf Shadow Transformation Burst
    if (this.character.consumeTransformBurstEvent()) {
      const isAssassin = this.characterClass === 'assassin';
      const burstOrigin = _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.06, this.charPos.z);
      if (this.character.transformed) {
        if (this.isGrounded) {
          this.isGrounded = false;
          this.verticalVel = 7.1; // Small majestic fantasy leap as arms burst wide!
          this.character.setAirborneState(false, this.verticalVel, false);
        }
        this.cameraShake = isAssassin ? (this.isMobile ? 0.2 : 0.24) : 0.18;
        this.world.spawnSlamShockwave(burstOrigin, isAssassin ? 0xdc2626 : 0x7dd3fc);
        this.world.spawnPunchSparks(
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z),
          _scratchUp,
          36,
          isAssassin ? 0xf43f5e : 0xfef08a,
        );
      } else {
        this.world.spawnPunchSparks(
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z),
          _scratchDir.set(0, 0.8, 0),
          18,
          isAssassin ? 0xf43f5e : 0xbae6fd,
        );
      }
    }

    // 4a. Update Flying Arrows & Homing Monster / PVP / Boss Chest Impacts
    const activePvpArrow = this.getActivePvpTarget();
    const liveDungeonChest = this.getActiveDungeonChest();
    const chestHitRef = liveDungeonChest ? { position: liveDungeonChest.position, radius: 1.35 } : null;
    this.arrows.update(dt, this.monsters, this.world.crystals, {
      getSurfaceHeight: this.world.surfaceHeightAt,
      spawnSparks: this.world.spawnPunchSparks,
      onMonsterHit: (m, dmg, _hitPos, dir) => {
        this.damageMonster(m, dmg, dir, 0xfde047, 24, 'bow');
        if (m.state !== 'dead' && (!this.lockedTarget || this.lockedTarget.state === 'dead')) {
          this.setLockedTarget(m);
        }
      },
      pvpTarget: activePvpArrow,
      onPvpPlayerHit: (pid, dmg, _hitPos, dir) => {
        this.damagePvpOpponent(pid, dmg, dir, 'bow', 0xfde047);
      },
      chestTarget: chestHitRef,
      onChestHit: (dmg, _hitPos, dir) => {
        this.damageDungeonChest(dmg, dir, 'bow');
      },
      onVolleyGroundHit: (hitPos) => {
        this.world.spawnSlamShockwave(hitPos, 0x67e8f9);
        this.sound.playCrystalHit();
        const blastRadius = 2.45;
        for (const m of this.monsters) {
          if (m.state === 'dead') continue;
          if (!this.isMonsterOnSameFloor(m, hitPos.y)) continue;
          const surfacePad = m.isBoss ? m.stats.bodyRadius * 0.78 : m.stats.bodyRadius * 0.45;
          const dist = Math.hypot(m.position.x - hitPos.x, m.position.z - hitPos.z);
          if (dist <= blastRadius + surfacePad) {
            this.damageMonster(m, 24, _scratchUp, 0x7dd3fc, 16, 'skill');
          }
        }
        if (activePvpArrow && Math.abs(activePvpArrow.position.y - hitPos.y) <= 5.5) {
          const pDist = Math.hypot(activePvpArrow.position.x - hitPos.x, activePvpArrow.position.z - hitPos.z);
          if (pDist <= blastRadius) {
            this.damagePvpOpponent(activePvpArrow.id, 24, _scratchUp, 'skill', 0x7dd3fc);
          }
        }
        if (this.dungeonChest && !this.dungeonChest.isBroken && this.dungeonStatus === 'chest') {
          const cDist = Math.hypot(this.dungeonChest.position.x - hitPos.x, this.dungeonChest.position.z - hitPos.z);
          if (cDist <= blastRadius + 1.2) {
            this.damageDungeonChest(24, _scratchUp, 'bow');
          }
        }
      },
      onVisualVolleyImpact: (hitPos) => {
        this.world.spawnSlamShockwave(hitPos, 0x67e8f9);
      },
      onLightningArc: (from, to, isGiant) => {
        this.skills.spawnLightningBolt(from, to, {
          maxAge: 0.16,
          jag: isGiant ? 0.34 : 0.2,
          width: isGiant ? 0.048 : 0.028,
          branches: isGiant ? 2 : 1,
          glowHex: 0x38bdf8,
        });
      },
    });

    // 4a-S. Update 16-Skill 3D Lightning & Magic VFX + Archer Emerald Wind Pool
    this.archerWindVfx?.update(dt);
    this.stormPhoenixVfx?.update(dt, this.camera);
    if (this.stormPhoenixIFrameTimer > 0) {
      this.stormPhoenixIFrameTimer = Math.max(0, this.stormPhoenixIFrameTimer - dt);
    }
    this.elfLv40Vfx?.update(dt, this.camera);
    if (this.elfLv40IFrameTimer > 0) {
      this.elfLv40IFrameTimer = Math.max(0, this.elfLv40IFrameTimer - dt);
    }
    this.elfLv35Vfx?.update(dt, this.camera);
    if (this.elfLv35IFrameTimer > 0) {
      this.elfLv35IFrameTimer = Math.max(0, this.elfLv35IFrameTimer - dt);
    }
    this.mageLv35Vfx?.update(dt, this.camera);
    if (this.mageLv35IFrameTimer > 0) {
      this.mageLv35IFrameTimer = Math.max(0, this.mageLv35IFrameTimer - dt);
    }
    this.mageLv40Vfx?.update(dt, this.camera);
    if (this.mageLv40IFrameTimer > 0) {
      this.mageLv40IFrameTimer = Math.max(0, this.mageLv40IFrameTimer - dt);
    }
    this.mageLv50Vfx?.update(dt, this.camera);
    if (this.mageLv50IFrameTimer > 0) {
      this.mageLv50IFrameTimer = Math.max(0, this.mageLv50IFrameTimer - dt);
    }
    this.knightLv35Vfx?.update(dt, this.camera);
    if (this.knightLv35IFrameTimer > 0) {
      this.knightLv35IFrameTimer = Math.max(0, this.knightLv35IFrameTimer - dt);
    }
    this.knightLv40Vfx?.update(dt, this.camera);
    if (this.knightLv40IFrameTimer > 0) {
      this.knightLv40IFrameTimer = Math.max(0, this.knightLv40IFrameTimer - dt);
    }
    this.knightLv50Vfx?.update(dt, this.camera);
    if (this.knightLv50IFrameTimer > 0) {
      this.knightLv50IFrameTimer = Math.max(0, this.knightLv50IFrameTimer - dt);
    }
    this.assassinLv35Vfx?.update(dt, this.camera);
    if (this.assassinLv35IFrameTimer > 0) {
      this.assassinLv35IFrameTimer = Math.max(0, this.assassinLv35IFrameTimer - dt);
    }
    this.assassinLv40Vfx?.update(dt, this.camera);
    if (this.assassinLv40IFrameTimer > 0) {
      this.assassinLv40IFrameTimer = Math.max(0, this.assassinLv40IFrameTimer - dt);
    }
    this.assassinLv50Vfx?.update(dt, this.camera);
    this.slideVfx?.update(dt);
    if (this.assassinLv50IFrameTimer > 0) {
      this.assassinLv50IFrameTimer = Math.max(0, this.assassinLv50IFrameTimer - dt);
    }
    if (this.mageBloomSuppressTimer > 0) {
      this.mageBloomSuppressTimer = Math.max(0, this.mageBloomSuppressTimer - dt);
    }
    this.updateStormPhoenixBleeds(dt);
    this.updateMageBurnDots(dt);
    this.skills.update(dt, this.charPos, this.monsters, this.world.crystals, {
      getSurfaceHeight: this.world.surfaceHeightAt,
      getLeftHandWorldPos: (out) => this.character.getLeftHandWorldPos(out),
      getRightHandWorldPos: (out) => this.character.getRightHandWorldPos(out),
      spawnSparks: this.world.spawnPunchSparks,
      spawnShockwave: this.world.spawnSlamShockwave,
      onMonsterHit: (m, dmg, _hitPos, dir) => {
        this.damageMonster(m, dmg, dir, 0x7dd3fc, 22, 'skill');
      },
      pvpTarget: activePvpArrow,
      onPvpHit: (pid, dmg, _hitPos, dir) => {
        this.damagePvpOpponent(pid, dmg, dir, 'skill', 0x7dd3fc);
      },
      chestTarget: chestHitRef,
      onChestHit: (dmg, _hitPos, dir) => {
        this.damageDungeonChest(dmg, dir, 'skill');
      },
      onCameraShake: (amount) => {
        this.cameraShake = Math.max(this.cameraShake, amount);
      },
      onShieldReturned: () => {
        this.character.restoreShieldVisibility();
      },
      onPlaySound: (kind) => {
        if (kind === 'lightning') {
          if (!playSfx('lightning_strike_bolt')) this.sound.playLightningBolt(1.0);
        } else if (kind === 'catch') {
          this.sound.playShieldCatch();
        } else if (kind === 'magic') {
          this.sound.playMagicCircle();
        } else if (kind === 'divine') {
          if (!playSfx('lightning_storm_heavy')) this.sound.playDivineImpact();
        } else if (kind === 'compress') {
          this.sound.playCageCompress();
        } else {
          if (!playSfx('dual_sword_crit_slash')) this.sound.playSwordSlash(2);
        }
      },
    });

    if (this.pendingInvites.length > 0) {
      const nowEpochMs = Date.now();
      const remaining = this.pendingInvites.filter(
        (inv) => !inv.expiresAt || nowEpochMs < inv.expiresAt,
      );
      if (remaining.length !== this.pendingInvites.length) {
        this.pendingInvites = remaining;
        this.hudThrottle = 1;
      }
    }

    // 4b. Boss Periodic Spawn Cycle (Skipped inside Demon Dungeon — zero respawn!)
    if (this.mapData.biome !== 'demon_dungeon') {
      this.bossSpawnTimer -= dt;
      if (this.bossSpawnTimer <= 0) {
        this.bossSpawnTimer = BOSS_SPAWN_INTERVAL_SEC;
        if ((!this.wsConnected || this.netMonstersMap.size === 0) && this.bossMonster && this.bossMonster.state === 'dead') {
          const bx = this.mapData.bossSpawn.x;
          const bz = this.mapData.bossSpawn.z;
          const hintY = this.mapData.biome === 'pharaoh_temple' ? PHARAOH_BOSS_CONFIG.y : undefined;
          const by = this.world.surfaceHeightAt(bx, bz, hintY);
          if (this.mapData.biome === 'pharaoh_temple') {
            this.bossMonster.yaw = PHARAOH_BOSS_CONFIG.yaw;
          }
          this.bossMonster.forceRespawn(bx, bz, by);
          _scratchOrigin.set(bx, by + 0.15, bz);
          this.world.spawnSlamShockwave(_scratchOrigin, 0xff4518);
          this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 40, 0xfbbf24);
          if (!playSfx('monster_skill_roar', { volume: 0.88 })) {
            this.sound.playBossSpawn();
          }
          playSfx('boss_slam_impact', { volume: 0.72 });
          soundManager.duckBgm(0.32, 1100);
          this.cameraShake = Math.max(this.cameraShake, 0.25);
        }
      }
    } else {
      this.dungeonChest?.update(dt);
      const currRoom = getDemonDungeonRoomAt(this.charPos.x, this.charPos.z);
      this.syncSceneBgm();
      const gateIsOpen = currRoom.index < 5 && Boolean(this.world.isDungeonGateOpen?.(currRoom.index));
      const chestTarget =
        this.dungeonChest && !this.dungeonChest.isBroken && this.dungeonStatus === 'chest'
          ? this.dungeonChest.position
          : null;
      this.dungeonFloorGuide?.update(
        dt,
        this.charPos,
        currRoom.index,
        gateIsOpen,
        chestTarget,
        this.world.surfaceHeightAt,
      );
      if (this.dungeonWaveBannerTimer > 0) {
        this.dungeonWaveBannerTimer = Math.max(0, this.dungeonWaveBannerTimer - dt);
        if (this.dungeonWaveBannerTimer <= 0 && this.dungeonWaveBanner) {
          this.dungeonWaveBanner = null;
          this.hudThrottle = 1;
        }
      }
      if (!this.portalTransitioning && !this.dungeonExitDispatched) {
        this.syncDungeonRemainingFromWallClock();
        if (this.dungeonStatus === 'running') {
          if (this.dungeonRemainingSec <= 0) {
            this.dungeonStatus = 'timeout';
            this.dungeonReturnCountdownSec = DEMON_DUNGEON_TIMEOUT_RETURN_SEC;
            this.pushSystemChatMessage('⏰ หมดเวลา 10 นาที! กำลังส่งตัวกลับหน้าทางเข้าดันเจี้ยน...');
            this.hudThrottle = 1;
          }
        } else if (this.dungeonStatus === 'chest') {
          if (this.dungeonRemainingSec <= 0) {
            this.pushSystemChatMessage('⏰ หมดเวลา 1 นาทีตีกล่องสมบัติ! ส่งตัวกลับหน้าทางเข้าดันเจี้ยนทันที');
            this.exitDemonDungeon();
          }
        } else if (this.dungeonStatus === 'loot') {
          if (this.dungeonRemainingSec <= 0) {
            this.pushSystemChatMessage('✨ ครบเวลา 10 วินาทีเก็บสมบัติแล้ว กำลังส่งตัวกลับหน้าทางเข้าดันเจี้ยน...');
            this.exitDemonDungeon();
          }
        } else {
          this.dungeonReturnCountdownSec = Math.max(0, this.dungeonReturnCountdownSec - dt);
          if (this.dungeonReturnCountdownSec <= 0 && this.onPortalEnter) {
            this.dungeonExitDispatched = true;
            this.portalTransitioning = true;
            this.onPortalEnter(this.buildDungeonExitPortal());
          }
        }
      }
    }

    // 4c. Update Monsters AI & Handle Monster Attacks Against Player
    const playerStats = this.getPlayerStats();
    const currentMaxHp = playerStats.maxHp;
    if (this.playerHp > currentMaxHp) {
      this.playerHp = currentMaxHp;
    }

    if (this.levelUpBannerTimer > 0) {
      this.levelUpBannerTimer = Math.max(0, this.levelUpBannerTimer - dt);
    }
    if (this.hpPotionCooldown > 0) {
      this.hpPotionCooldown = Math.max(0, this.hpPotionCooldown - dt);
    }
    if (this.divineElixirCooldown > 0) {
      this.divineElixirCooldown = Math.max(0, this.divineElixirCooldown - dt);
    }

    // Auto-Potion execution (HP Potion [H] & Divine Elixir [G])
    if (
      !this.isPlayerDead &&
      !this.pvpState.active &&
      !this.activeTrade &&
      currentMaxHp > 0 &&
      this.playerHp < currentMaxHp
    ) {
      const hpPct = (this.playerHp / currentMaxHp) * 100;
      if (
        this.autoDivineElixirEnabled &&
        hpPct <= this.autoDivineElixirThreshold &&
        this.inventory.divineElixirs > 0 &&
        this.divineElixirCooldown <= 0.01 &&
        this.divineElixirHotRemaining <= 0.05
      ) {
        this.useInventoryItem('divine_elixir');
      }
      if (
        this.autoHpPotionEnabled &&
        hpPct <= this.autoHpPotionThreshold &&
        this.inventory.hpPotions > 0 &&
        this.hpPotionCooldown <= 0.01 &&
        this.hpPotionHotRemaining <= 0.05
      ) {
        this.useInventoryItem('hp_potion');
      }
    }

    // Auto-use configured Support / Buff Potions while Auto-Hunt is active
    if (
      this.autoHuntEnabled &&
      this.autoHuntPotions.length > 0 &&
      !this.isPlayerDead &&
      !this.pvpState.active &&
      !this.activeTrade
    ) {
      this.autoPotionCheckTimer -= dt;
      if (this.autoPotionCheckTimer <= 0) {
        this.autoPotionCheckTimer = 1.2;
        for (const pid of this.autoHuntPotions) {
          const owned = this.inventory.cashPotions?.[pid] ?? 0;
          if (owned <= 0) continue;
          const group = CASH_POTION_DEFS[pid].group;
          const groupActive = CASH_POTION_IDS.some((otherId) => {
            if (CASH_POTION_DEFS[otherId].group !== group) return false;
            const entry = this.activeCashBuffs[otherId];
            return Boolean(entry && entry.remainingSec > 1.5);
          });
          if (!groupActive) {
            this.useInventoryItem(pid);
            break;
          }
        }
      }
    }

    if (this.levelUpAuraEffects.length > 0) {
      this.updateLevelUpLightAuras(dt);
    }

    if (!this.character.transformed && this.transformCooldownSec > 0) {
      this.transformCooldownSec = Math.max(0, this.transformCooldownSec - dt);
    }
    if (this.comboModeActive) {
      if (!this.syncComboAutoTarget(false)) {
        this.breakComboMode('no_target');
      }
    } else if (this.comboCooldownSec > 0) {
      this.comboCooldownSec = Math.max(0, this.comboCooldownSec - dt);
    }
    if (this.transformRevertGuardSec > 0) {
      this.transformRevertGuardSec = Math.max(0, this.transformRevertGuardSec - dt);
    }

    // Real-time wall-clock countdown for Lv.5/Lv.45 Class Support Buffs and Cash Potions
    const nowBuffMs = Date.now();
    let buffStateChanged = false;
    if (this.activeBuffLv5) {
      this.activeBuffLv5.remainingSec = Math.max(0, (this.activeBuffLv5.expiresAtMs - nowBuffMs) / 1000);
      if (this.activeBuffLv5.remainingSec <= 0 || this.activeBuffLv5.classId !== this.characterClass) {
        this.activeBuffLv5 = null;
        buffStateChanged = true;
      }
    }
    if (this.activeBuffLv45) {
      this.activeBuffLv45.remainingSec = Math.max(0, (this.activeBuffLv45.expiresAtMs - nowBuffMs) / 1000);
      if (this.activeBuffLv45.remainingSec <= 0 || this.activeBuffLv45.classId !== this.characterClass) {
        this.activeBuffLv45 = null;
        buffStateChanged = true;
      }
    }
    for (const id of CASH_POTION_IDS) {
      const entry = this.activeCashBuffs[id];
      if (!entry) continue;
      entry.remainingSec = Math.max(0, (entry.expiresAtMs - nowBuffMs) / 1000);
      if (entry.remainingSec <= 0) {
        delete this.activeCashBuffs[id];
        buffStateChanged = true;
      }
    }
    if (buffStateChanged) {
      this.syncClassBuffAura(false);
      this.emitHudSnapshot();
    }

    // Keep Auto Radius 3D Ring strictly synced ONLY while Auto Settings modal is open
    if (this.autoSettingsOpen) {
      this.syncAutoRadiusRingVisual();
      if (this.autoRadiusRingMat && this.autoRadiusFillMat) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.2);
        this.autoRadiusRingMat.opacity = 0.62 + pulse * 0.24;
        this.autoRadiusFillMat.opacity = 0.08 + pulse * 0.06;
      }
    } else if (this.autoRadiusRingGroup?.visible) {
      this.autoRadiusRingGroup.visible = false;
    }

    // Archer Lv.45 WIND GRACE: +0.25% Max HP/s continuous regen while alive
    if (!this.isPlayerDead && !this.pvpState.active && classBuffMods.hpRegenPctPerSec > 0 && this.playerHp < currentMaxHp) {
      this.playerHp = Math.min(currentMaxHp, this.playerHp + currentMaxHp * classBuffMods.hpRegenPctPerSec * dt);
    }
    if (this.isPlayerDead || this.pvpState.active) {
      if (this.isPlayerDead) {
        this.playerDeathTimer += dt;
      }
      this.hpPotionHotRemaining = 0;
      this.hpPotionHotRate = 0;
      this.divineElixirHotRemaining = 0;
      this.divineElixirHotRate = 0;
    } else {
      if (this.hpPotionHotRemaining > 0) {
        const activeDt = Math.min(dt, this.hpPotionHotRemaining);
        this.hpPotionHotRemaining = Math.max(0, this.hpPotionHotRemaining - dt);
        this.playerHp = Math.min(currentMaxHp, this.playerHp + this.hpPotionHotRate * activeDt);
        this.hpPotionHotSparkTimer -= dt;
        if (this.hpPotionHotSparkTimer <= 0) {
          this.hpPotionHotSparkTimer = 0.45;
          this.world.spawnPunchSparks(
            _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.1, this.charPos.z),
            _scratchUp,
            7,
            0x4ade80,
          );
        }
      }
      if (this.divineElixirHotRemaining > 0) {
        const activeDt = Math.min(dt, this.divineElixirHotRemaining);
        this.divineElixirHotRemaining = Math.max(0, this.divineElixirHotRemaining - dt);
        this.playerHp = Math.min(currentMaxHp, this.playerHp + this.divineElixirHotRate * activeDt);
        this.divineElixirHotSparkTimer -= dt;
        if (this.divineElixirHotSparkTimer <= 0) {
          this.divineElixirHotSparkTimer = 0.35;
          this.world.spawnPunchSparks(
            _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
            _scratchUp,
            10,
            0x7dd3fc,
          );
        }
      }
    }
    this.timeSinceLastHurt += dt;
    if (this.hurtFlash > 0) {
      this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.8);
    }
    const inSafeVillage = this.mapData.biome === 'village';
    const regenDelay = inSafeVillage ? 1.8 : 5.0;
    const regenRate = inSafeVillage
      ? 14 + this.playerLevel * 2.2
      : 8 + this.playerLevel * 1.1;
    if (!this.isPlayerDead && !this.pvpState.active && this.timeSinceLastHurt > regenDelay && this.playerHp < currentMaxHp) {
      this.playerHp = Math.min(currentMaxHp, this.playerHp + regenRate * dt);
    }

    if (this.socialToastTimer > 0) {
      this.socialToastTimer = Math.max(0, this.socialToastTimer - dt);
      if (this.socialToastTimer <= 0) {
        this.socialToast = null;
      }
    }

    this.bgmZoneCheckTimer += dt;
    if (this.bgmZoneCheckTimer >= 0.45) {
      this.bgmZoneCheckTimer = 0;
      this.syncSceneBgm();
    }

    if (this.dungeonReviveImmunityTimer > 0) {
      this.dungeonReviveImmunityTimer = Math.max(0, this.dungeonReviveImmunityTimer - dt);
    }

    const onMonsterAttack = (attackEv: MonsterAttackEvent) => {
      const sparkHex = attackEv.vfxColorHex ?? 0xff7b47;
      if (attackEv.summitSkill === 'summit_jump_plunge') {
        const tx = attackEv.targetPos?.x ?? attackEv.origin.x;
        const tz = attackEv.targetPos?.z ?? attackEv.origin.z;
        const groundY = this.world.surfaceHeightAt(tx, tz, attackEv.origin.y);
        const hitRadius = attackEv.aoeRadius ?? 7.2;
        const plungePos = new THREE.Vector3(tx, groundY, tz);
        this.bossSkillVfx?.spawnSummitPlungeVfx(plungePos, hitRadius);
        _scratchOrigin.set(tx, groundY + 0.16, tz);
        this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 44, 0x38bdf8);
        this.cameraShake = Math.max(this.cameraShake, 0.56);
        playSfx('boss_slam_impact', { volume: 0.94 });
        playSfx('monster_skill_roar', { volume: 0.92 });
        soundManager.duckBgm(0.3, 1000);
        if (!this.isPlayerDead && !this.portalTransitioning && !this.gameplayPaused && !this.isPlayerInPortalSafeZone()) {
          const distToImpact = Math.hypot(this.charPos.x - tx, this.charPos.z - tz);
          if (distToImpact <= hitRadius + 0.65 && Math.abs(this.charPos.y - groundY) <= 6.0) {
            const hitDir = _scratchDir.set(this.charPos.x - tx, 0.25, this.charPos.z - tz);
            if (hitDir.lengthSq() < 1e-4) hitDir.set(0, 0.25, 1);
            hitDir.normalize();
            this.applyMonsterHitToPlayer(
              attackEv.atk,
              attackEv.level,
              attackEv.attackMult,
              true,
              _scratchOrigin,
              hitDir,
              0x38bdf8,
              false,
              true,
            );
          }
        }
        return;
      }
      if (attackEv.summitSkill === 'summit_ice_wave_slash') {
        const yaw = attackEv.waveYaw ?? 0;
        this.bossSkillVfx?.spawnSummitIceWaveSlash(
          attackEv.origin,
          yaw,
          attackEv.projectileSpeed ?? 21.0,
          attackEv.boulderRange ?? 30,
          attackEv.aoeRadius ?? 2.9,
          (impactPos, travelDir) => {
            if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
              return;
            }
            this.cameraShake = Math.max(this.cameraShake, 0.44);
            playSfx('boss_slam_impact', { volume: 0.88 });
            this.applyMonsterHitToPlayer(
              attackEv.atk,
              attackEv.level,
              attackEv.attackMult,
              true,
              impactPos,
              travelDir,
              0x818cf8,
              false,
              true,
            );
          },
        );
        playSfx('monster_skill_roar', { volume: 0.88 });
        this.cameraShake = Math.max(this.cameraShake, 0.28);
        return;
      }
      if (attackEv.summitSkill === 'summit_divine_sword_rain') {
        const targets = attackEv.swordRainTargets && attackEv.swordRainTargets.length > 0
          ? attackEv.swordRainTargets
          : [attackEv.origin.clone()];
        const circleR = attackEv.aoeRadius ?? 3.8;
        let hitThisBarrage = false;
        this.bossSkillVfx?.spawnSummitDivineSwordRain(targets, circleR, (impactTarget) => {
          playSfx('boss_slam_impact', { volume: 0.72 });
          this.cameraShake = Math.max(this.cameraShake, 0.42);
          if (
            hitThisBarrage ||
            this.isPlayerDead ||
            this.portalTransitioning ||
            this.gameplayPaused ||
            this.isPlayerInPortalSafeZone()
          ) {
            return;
          }
          const dist = Math.hypot(this.charPos.x - impactTarget.x, this.charPos.z - impactTarget.z);
          if (dist <= circleR + 0.55 && Math.abs(this.charPos.y - impactTarget.y) <= 5.5) {
            hitThisBarrage = true;
            _scratchOrigin.set(impactTarget.x, impactTarget.y + 0.2, impactTarget.z);
            const hitDir = _scratchDir.set(this.charPos.x - impactTarget.x, 0.22, this.charPos.z - impactTarget.z);
            if (hitDir.lengthSq() < 1e-4) hitDir.set(0, 0.22, 1);
            hitDir.normalize();
            this.applyMonsterHitToPlayer(
              attackEv.atk,
              attackEv.level,
              attackEv.attackMult,
              true,
              _scratchOrigin,
              hitDir,
              0x60a5fa,
              false,
              true,
            );
          }
        });
        playSfx('monster_skill_roar', { volume: 0.92 });
        soundManager.duckBgm(0.32, 1100);
        return;
      }
      if (attackEv.isBossCross) {
        const crossYaw = attackEv.crossYaw ?? 0;
        const crossLen = attackEv.crossLength ?? 22;
        const crossHalfWidth = attackEv.crossHalfWidth ?? 2.1;
        if (attackEv.iceSkill === 'ice_cross_beam') {
          this.bossSkillVfx?.spawnIceCrossBarrage(attackEv.origin, crossYaw, crossLen, crossHalfWidth);
        } else {
          this.bossSkillVfx?.spawnCrossEruption(
            attackEv.origin,
            crossYaw,
            crossLen,
            crossHalfWidth,
            sparkHex,
            attackEv.monsterKind === 'lv70_dungeon_finalboss' ? 0xe0f2fe : 0xfef08a,
          );
        }
        _scratchOrigin.set(attackEv.origin.x, attackEv.origin.y + 0.16, attackEv.origin.z);
        this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 36, sparkHex);
        this.cameraShake = Math.max(this.cameraShake, 0.54);
        playSfx('boss_slam_impact');
        playSfx('monster_skill_roar', { volume: 0.94 });
        soundManager.duckBgm(0.28, 1200);
        if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
          return;
        }
        const dx = this.charPos.x - attackEv.origin.x;
        const dz = this.charPos.z - attackEv.origin.z;
        const sinY = Math.sin(crossYaw);
        const cosY = Math.cos(crossYaw);
        const fwd = dx * sinY + dz * cosY;
        const side = dx * cosY - dz * sinY;
        const hitArm1 = Math.abs(side) <= crossHalfWidth && Math.abs(fwd) <= crossLen;
        const hitArm2 = Math.abs(fwd) <= crossHalfWidth && Math.abs(side) <= crossLen;
        if (Math.abs(this.charPos.y - attackEv.origin.y) > 8.0 || (!hitArm1 && !hitArm2)) {
          return;
        }
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z);
        _scratchDir.copy(_scratchOrigin).sub(attackEv.origin).normalize();
        this.applyMonsterHitToPlayer(
          attackEv.atk,
          attackEv.level,
          attackEv.attackMult,
          true,
          _scratchOrigin,
          _scratchDir,
          sparkHex,
          false,
          true,
        );
        return;
      }
      if (attackEv.iceSkill === 'ice_boulder_roll') {
        const yaw = attackEv.waveYaw ?? 0;
        this.bossSkillVfx?.spawnRollingIceBoulder(
          attackEv.origin,
          yaw,
          attackEv.projectileSpeed ?? 16.0,
          attackEv.boulderRange ?? 36,
          attackEv.boulderRadius ?? 2.75,
          (impactPos, travelDir) => {
            if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
              return;
            }
            this.cameraShake = Math.max(this.cameraShake, 0.48);
            playSfx('boss_slam_impact', { volume: 0.9 });
            this.applyMonsterHitToPlayer(
              attackEv.atk,
              attackEv.level,
              attackEv.attackMult,
              true,
              impactPos,
              travelDir,
              0x38bdf8,
              false,
              true,
            );
          },
        );
        playSfx('monster_skill_roar', { volume: 0.88 });
        this.cameraShake = Math.max(this.cameraShake, 0.28);
        return;
      }
      if (attackEv.monsterKind === 'lv90_ice_titan_boss') {
        const tx = attackEv.targetPos?.x ?? this.charPos.x;
        const tz = attackEv.targetPos?.z ?? this.charPos.z;
        const groundY = this.world.surfaceHeightAt(tx, tz, attackEv.origin.y);
        const hitRadius = attackEv.aoeRadius ?? 4.0;
        const spikeTarget = new THREE.Vector3(tx, groundY, tz);
        this.bossSkillVfx?.spawnIceSpikeBarrage(spikeTarget, attackEv.origin, hitRadius);
        _scratchOrigin.set(tx, groundY + 0.16, tz);
        this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 38, 0x38bdf8);
        this.cameraShake = Math.max(this.cameraShake, 0.44);
        playSfx('boss_slam_impact', { volume: 0.88 });
        playSfx('monster_skill_roar', { volume: 0.86 });
        if (!this.isPlayerDead && !this.portalTransitioning && !this.gameplayPaused && !this.isPlayerInPortalSafeZone()) {
          const distToImpact = Math.hypot(this.charPos.x - tx, this.charPos.z - tz);
          if (distToImpact <= hitRadius + 0.85 && Math.abs(this.charPos.y - groundY) <= 5.5) {
            const hitDir = _scratchDir.set(this.charPos.x - tx, 0.25, this.charPos.z - tz);
            if (hitDir.lengthSq() < 1e-4) hitDir.set(0, 0.25, 1);
            hitDir.normalize();
            this.applyMonsterHitToPlayer(
              attackEv.atk,
              attackEv.level,
              attackEv.attackMult,
              true,
              _scratchOrigin,
              hitDir,
              0x38bdf8,
              false,
              true,
            );
          }
        }
        return;
      }

      if (attackEv.isBossSlam && !attackEv.isRanged) {
        const radius = attackEv.aoeRadius ?? 6.5;
        const isGiantSlam = radius >= 8.5;
        this.bossSkillVfx?.spawnSlamEruption(
          attackEv.origin,
          radius,
          sparkHex,
          attackEv.monsterKind === 'lv70_dungeon_finalboss' ? 0xe0f2fe : 0xfef08a,
        );
        _scratchOrigin.set(attackEv.origin.x, attackEv.origin.y + 0.14, attackEv.origin.z);
        this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, isGiantSlam ? 48 : 34, sparkHex);
        this.cameraShake = Math.max(this.cameraShake, isGiantSlam ? 0.5 : 0.36);
        if (isGiantSlam) {
          soundManager.duckBgm(0.32, 1000);
        }
        playSfx('boss_slam_impact');
        playSfx('monster_skill_roar', { volume: isGiantSlam ? 0.94 : 0.88 });
      } else if (attackEv.isBossWave) {
        this.bossSkillVfx?.spawnWaveBurst(attackEv.origin, attackEv.waveYaw ?? 0, sparkHex);
        playSfx('monster_skill_roar', { volume: 0.9 });
      } else if (attackEv.attackMult >= 1.15 || attackEv.isBossSlam) {
        playSfx(attackEv.isBossSlam ? 'monster_skill_roar' : 'monster_roar_deep', {
          volume: 0.58,
        });
      } else if (attackEv.level >= 15 && Math.random() < 0.22) {
        playSfx('monster_roar_deep', { volume: 0.42 });
      }
      if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
        return;
      }

      if (attackEv.isRanged) {
        const dest = attackEv.targetPos ?? _scratchDir.set(this.charPos.x, this.charPos.y + 1.22, this.charPos.z);
        this.monsterProjectiles.spawn({
          origin: attackEv.origin,
          targetPos: dest,
          speed: attackEv.projectileSpeed ?? 18,
          colorHex: sparkHex,
          isBoss: attackEv.level === 31 || attackEv.level >= 50 || Boolean(attackEv.isBossSlam),
          isSlam: Boolean(attackEv.isBossSlam),
          isBossWave: Boolean(attackEv.isBossWave),
          hitRadius: attackEv.isBossWave ? Math.max(1.65, attackEv.aoeRadius ?? 1.65) : undefined,
          onImpact: (impactPos, travelDir) => {
            if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
              return;
            }
            this.applyMonsterHitToPlayer(
              attackEv.atk,
              attackEv.level,
              attackEv.attackMult,
              Boolean(attackEv.isBossSlam || attackEv.isBossWave),
              impactPos,
              travelDir,
              sparkHex,
              false,
              Boolean(attackEv.isBoss || attackEv.isBossSlam || attackEv.isBossWave),
            );
          },
        });
        return;
      }

      if (attackEv.aoeRadius !== undefined) {
        const distToBlast = Math.hypot(this.charPos.x - attackEv.origin.x, this.charPos.z - attackEv.origin.z);
        if (distToBlast > attackEv.aoeRadius || Math.abs(this.charPos.y - attackEv.origin.y) > 5.8) {
          return;
        }
      }

      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z);
      _scratchDir.copy(_scratchOrigin).sub(attackEv.origin).normalize();
      this.applyMonsterHitToPlayer(
        attackEv.atk,
        attackEv.level,
        attackEv.attackMult,
        Boolean(attackEv.isBossSlam),
        _scratchOrigin,
        _scratchDir,
        sparkHex,
        false,
        Boolean(attackEv.isBoss || attackEv.isBossSlam),
      );
    };

    if (this.character.transformed && !this.character.isTransforming()) {
      this.transformRemainingSec = Math.max(0, this.transformRemainingSec - dt);
      if (this.transformRemainingSec <= 0) {
        if (this.character.forceTriggerTransform(false)) {
          const pStats = this.getPlayerStats();
          this.transformCooldownSec = Math.max(5, TRANSFORM_COOLDOWN_SECONDS - pStats.transformCooldownReductionSec);
          this.transformRevertGuardSec = 0;
          this.fenrirBuffTimer = 0;
          this.fenrirAtkMult = 1;
          this.fenrirSpeedMult = 1;
          if (this.characterClass === 'assassin') {
            playWolfTransformSound(false, 0, 1);
          } else {
            this.sound.playTransform(false, 0, 1, this.characterClass);
          }
          if (this.wsConnected) {
            this.sendCombatCast({
              action: 'transform',
              skillId: 'transform_revert',
              yaw: this.charYaw,
              targetPos: this.charPos,
              toSeraphic: false,
            });
            this.sendImmediatePlayerState();
          }
          this.pushSystemChatMessage(
            this.characterClass === 'assassin'
              ? 'หมดเวลาแปลงร่างเงาหมาป่าทมิฬ (2 นาที) คืนสู่ร่างปกติแล้ว'
              : 'หมดเวลาแปลงร่างเทพเซราฟิม (2 นาที) คืนสู่ร่างอัศวินปกติแล้ว',
          );
          this.hudThrottle = 1;
        }
      }
    }

    const hpRange = this.character.weaponMode === 'bow' || this.character.weaponMode === 'orb' ? 12.0 : 6.0;
    const useNetworkMonsters =
      this.mapData.biome !== 'demon_dungeon' && this.wsConnected && this.netMonstersMap.size > 0;
    const shadowsEnabled = this.renderer.shadowMap.enabled;
    const canBeAttackedByMonsters =
      !this.isPlayerDead && !this.portalTransitioning && !this.isPlayerInPortalSafeZone();

    if (this.lockedTarget && !this.isMonsterOnSameFloor(this.lockedTarget)) {
      this.setLockedTarget(null);
    }

    if (this.mapData.biome === 'demon_dungeon') {
      const activeSwarm: Array<{ mob: DemonMonster; dist: number; angle: number }> = [];
      for (let i = 0; i < this.monsters.length; i++) {
        const mob = this.monsters[i];
        if (mob.state === 'dead' || mob.isBoss) {
          mob.surroundSlotAngle = null;
          mob.attackTokenAllowed = true;
          continue;
        }
        const d = Math.hypot(mob.position.x - this.charPos.x, mob.position.z - this.charPos.z);
        if (d <= mob.stats.aggroRange + 4) {
          activeSwarm.push({
            mob,
            dist: d,
            angle: Math.atan2(mob.position.x - this.charPos.x, mob.position.z - this.charPos.z),
          });
        } else {
          mob.surroundSlotAngle = null;
          mob.attackTokenAllowed = true;
        }
      }
      activeSwarm.sort((a, b) => a.angle - b.angle);
      const slotCount = Math.min(12, Math.max(8, activeSwarm.length));
      for (let i = 0; i < activeSwarm.length; i++) {
        const entry = activeSwarm[i];
        entry.mob.surroundSlotAngle = ((i % slotCount) / slotCount) * Math.PI * 2 - Math.PI;
        entry.mob.surroundRadius =
          entry.mob.stats.combatStyle === 'ranged'
            ? Math.max(entry.mob.stats.attackRange * 0.85, 4.5)
            : Math.max(entry.mob.stats.attackRange * 0.86, 2.35) + (i >= slotCount ? 1.15 : 0);
      }
      const MAX_SIMULTANEOUS_ATTACKERS = 3;
      let activeAttackers = 0;
      for (let i = 0; i < activeSwarm.length; i++) {
        const s = activeSwarm[i].mob.state;
        if (s === 'windup' || s === 'attack') activeAttackers++;
      }
      activeSwarm.sort((a, b) => a.dist - b.dist);
      for (let i = 0; i < activeSwarm.length; i++) {
        const mob = activeSwarm[i].mob;
        if (mob.state === 'windup' || mob.state === 'attack') {
          mob.attackTokenAllowed = true;
        } else if (activeAttackers < MAX_SIMULTANEOUS_ATTACKERS && activeSwarm[i].dist <= mob.stats.attackRange + 0.6) {
          mob.attackTokenAllowed = true;
          activeAttackers++;
        } else {
          mob.attackTokenAllowed = false;
        }
      }
    }

    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      const net = useNetworkMonsters && m.networkId ? this.netMonstersMap.get(m.networkId) : undefined;
      const sameFloor = this.isMonsterOnSameFloor(m);
      const distToPlayer = Math.hypot(m.position.x - this.charPos.x, m.position.z - this.charPos.z);
      const enterSightDist = m.isBoss ? (this.isMobile ? 42 : 48) : (this.isMobile ? 32 : 38);
      const exitSightDist = enterSightDist + 6;
      const keepActive =
        sameFloor && (m === this.lockedTarget || m.state === 'chase' || m.state === 'windup' || m.state === 'attack');
      const inSight = sameFloor && (
        m.isVisibleInSight()
          ? distToPlayer <= exitSightDist || keepActive
          : distToPlayer <= enterSightDist || keepActive
      );

      m.setSightVisible(inSight, true);
      m.setCastShadow(m.isBoss && inSight && shadowsEnabled && distToPlayer <= 26);

      if (!inSight) {
        m.stepOutOfSight(dt, this.world.surfaceHeightAt, net);
        continue;
      }

      if (net) {
        m.syncFromNetwork(
          net,
          dt,
          this.charPos,
          this.camera.position,
          this.world.surfaceHeightAt,
          hpRange,
          this.world.colliders,
        );
        continue;
      }

      m.update(
        dt,
        this.charPos,
        this.camera.position,
        this.world.colliders,
        onMonsterAttack,
        this.world.surfaceHeightAt,
        canBeAttackedByMonsters,
        hpRange,
        this.mapData.playableRadius,
        this.mapData.portals,
      );
    }

    // Gentle offline same-floor separation between patrolling monsters so they never stack/jitter
    if (!useNetworkMonsters && this.monsters.length > 1) {
      const isDungeon = this.mapData.biome === 'demon_dungeon';
      for (let i = 0; i < this.monsters.length; i++) {
        const a = this.monsters[i];
        if (a.state === 'dead' || (!isDungeon && a.state !== 'patrol')) continue;
        for (let j = i + 1; j < this.monsters.length; j++) {
          const b = this.monsters[j];
          if (b.state === 'dead' || (!isDungeon && b.state !== 'patrol')) continue;
          if (Math.abs(a.position.y - b.position.y) > 4.5) continue;
          const dx = a.position.x - b.position.x;
          const dz = a.position.z - b.position.z;
          const d = Math.hypot(dx, dz);
          const minSep = (a.stats.bodyRadius + b.stats.bodyRadius) * (isDungeon ? 1.28 : 1.1);
          if (d < minSep && d > 0.001) {
            const push = (minSep - d) * (isDungeon ? 0.34 : 0.22);
            const nx = dx / d;
            const nz = dz / d;
            a.position.x += nx * push;
            a.position.z += nz * push;
            b.position.x -= nx * push;
            b.position.z -= nz * push;
          }
        }
      }
    }

    _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z);
    this.monsterProjectiles.update(
      dt,
      _scratchOrigin,
      (pos, dir, count, colorHex) => this.world.spawnPunchSparks(pos, dir, count, colorHex),
      (pos, dir, count, colorHex) => this.world.spawnPunchSparks(pos, dir, count, colorHex),
      (pos, colorHex) => this.world.spawnSlamShockwave(pos, colorHex),
    );
    this.bossSkillVfx?.update(dt, 34, this.charPos);
    this.damageNumbers3d?.update(dt, this.camera);

    // 4c-MP. Update Remote Players, World Loot Drops & Broadcast Local Player State (~15Hz)
    this.remotePlayers?.update(dt, this.camera, this.world.surfaceHeightAt);
    this.worldDrops?.update(dt, this.charPos, this.camera.position, this.isPlayerDead, (dropId) => {
      this.collectDropById(dropId);
    });

    if (this.wsConnected) {
      this.playerSyncTimer += dt;
      if (this.playerSyncTimer >= 0.066) {
        const invDt = 1 / Math.max(0.016, this.playerSyncTimer);
        const vx = (this.charPos.x - this.prevCharPos.x) * invDt;
        const vz = (this.charPos.z - this.prevCharPos.z) * invDt;
        this.prevCharPos.copy(this.charPos);
        this.playerSyncTimer = 0;
        const netState = this.buildNetworkPlayerState(vx, vz);
        this.mpClient.send({ type: 'player_state', player: netState });
        this.mpClient.sendPlayerMove(netState, this.getLocalAnimState());
      }
    } else {
      this.prevCharPos.copy(this.charPos);
    }

    // 4d. Update Village Guards & NPCs with distance-based throttling (zero per-frame .find())
    this.actorThrottleFrame = (this.actorThrottleFrame + 1) | 0;
    const guardSyncedSec = this.wsConnected
      ? (Date.now() + this.serverTimeOffsetMs) * 0.001
      : undefined;
    const guardEnterDistSq = this.isMobile ? 42 * 42 : 58 * 58;
    const guardExitDistSq = this.isMobile ? 48 * 48 : 66 * 66;
    for (let i = 0; i < this.guards.length; i++) {
      const g = this.guards[i];
      const gdx = g.position.x - this.charPos.x;
      const gdz = g.position.z - this.charPos.z;
      const gDistSq = gdx * gdx + gdz * gdz;
      const guardVisible = g.group.visible ? gDistSq <= guardExitDistSq : gDistSq <= guardEnterDistSq;
      if (g.group.visible !== guardVisible) g.group.visible = guardVisible;
      if (guardVisible && shouldUpdateActorAtDistance(gDistSq, this.actorThrottleFrame, i, false, this.isMobile)) {
        g.update(dt, this.world.colliders, this.world.surfaceHeightAt, guardSyncedSec);
      }
    }
    if (this.blacksmithNpc) {
      const bdx = this.blacksmithNpc.position.x - this.charPos.x;
      const bdz = this.blacksmithNpc.position.z - this.charPos.z;
      const bDistSq = bdx * bdx + bdz * bdz;
      if (shouldUpdateActorAtDistance(bDistSq, this.actorThrottleFrame, 7, bDistSq <= 15, this.isMobile)) {
        this.blacksmithNpc.update(dt);
      }
      this.nearbyBlacksmith = !this.isPlayerDead && bDistSq <= 3.85 * 3.85;
    } else {
      this.nearbyBlacksmith = false;
    }
    let nearShop = false;
    let nearSkill = false;
    let nearChief = false;
    const interactRadiusSq = 3.85 * 3.85;
    for (let i = 0; i < this.villageNpcs.length; i++) {
      const npc = this.villageNpcs[i];
      const ndx = npc.position.x - this.charPos.x;
      const ndz = npc.position.z - this.charPos.z;
      const nDistSq = ndx * ndx + ndz * ndz;
      if (shouldUpdateActorAtDistance(nDistSq, this.actorThrottleFrame, i + 13, nDistSq <= interactRadiusSq, this.isMobile)) {
        npc.update(dt);
      }
      if (!this.isPlayerDead && nDistSq <= interactRadiusSq) {
        if (npc.kind === 'shopkeeper') nearShop = true;
        else if (npc.kind === 'skill_master') nearSkill = true;
        else if (npc.kind === 'village_chief') nearChief = true;
      }
    }
    this.nearbyShopNpc = nearShop;
    this.nearbySkillMaster = nearSkill;
    this.nearbyVillageChief = nearChief;
    if (!this.isPlayerDead && this.mapData.biome === 'village' && this.guards.length > 0) {
      const g0 = this.guards[0];
      const gdx = g0.position.x - this.charPos.x;
      const gdz = g0.position.z - this.charPos.z;
      this.nearbyGuard = gdx * gdx + gdz * gdz <= interactRadiusSq;
    } else {
      this.nearbyGuard = false;
    }

    // 4d-Mine. Update Crystal Mining & Auto-Mining Progress
    if (this.miningToastTimer > 0) {
      this.miningToastTimer = Math.max(0, this.miningToastTimer - dt);
      if (this.miningToastTimer <= 0) {
        this.miningToast = null;
      }
    }
    if (this.gmAnnouncement && Date.now() >= this.gmAnnouncement.expiresAt) {
      this.gmAnnouncement = null;
      this.hudThrottle = 1;
    }
    this.character?.setMiningActive(Boolean(this.miningOreId) && !this.isPlayerDead);
    const nearbyOre = this.getNearbyOre();
    if (this.miningOreId) {
      if (this.isPlayerDead || !nearbyOre || nearbyOre.id !== this.miningOreId || this.currentSpeed > 1.25) {
        this.stopMining();
      } else {
        this.miningElapsed += dt;
        this.miningSparkAccum += dt;
        if (this.miningSparkAccum >= 0.45) {
          this.miningSparkAccum = 0;
          nearbyOre.hitFlash = 0.65;
          _scratchOrigin.set(nearbyOre.x, nearbyOre.y + 0.85, nearbyOre.z);
          this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 6, 0x38bdf8);
        }
        if (this.miningElapsed >= this.miningDuration) {
          this.inventory.crystalSeals = Math.min(9999999, this.inventory.crystalSeals + 1);
          nearbyOre.hitFlash = 1.0;
          _scratchOrigin.set(nearbyOre.x, nearbyOre.y + 0.9, nearbyOre.z);
          this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 18, 0x7ef9ff);
          if (!playSfx('pickup_item_general')) {
            this.sound.playCrystalHit();
          }

          if (this.inventory.miningGloveDurability > 0) {
            this.inventory.miningGloveDurability = Math.max(0, this.inventory.miningGloveDurability - 1);
            if (this.inventory.miningGloveDurability <= 0) {
              if (this.inventory.miningGloves > 0) {
                this.inventory.miningGloves -= 1;
                this.inventory.miningGloveDurability = 100;
                this.miningToast = `ถุงมือขุดแร่พัง · สวมคู่อื่นอัตโนมัติ (เหลือ ${this.inventory.miningGloves} ชิ้น)`;
                this.miningToastTimer = 3.2;
              } else {
                this.miningToast = 'ถุงมือขุดแร่ครบ 100 ครั้ง พังหายไปแล้ว (เวลาขุด 5 วินาที)';
                this.miningToastTimer = 3.6;
              }
            } else {
              this.miningToast = 'ขุดได้ ผนึกคริสตั้น +1 ชิ้น';
              this.miningToastTimer = 1.6;
            }
          } else {
            this.miningToast = 'ขุดได้ ผนึกคริสตั้น +1 ชิ้น';
            this.miningToastTimer = 1.6;
          }

          if (this.miningAuto) {
            this.miningElapsed = 0;
            this.miningDuration = this.inventory.miningGloveDurability > 0 ? 3.0 : 5.0;
          } else {
            this.miningOreId = null;
            this.miningElapsed = 0;
            this.character?.setMiningActive(false);
            this.sendImmediatePlayerState();
          }
          this.sendInventorySyncToServer();
          this.emitHudSnapshot();
        }
      }
    }

    if (this.portalCooldown > 0) {
      this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    }
    let closestPortal: PortalDef | null = null;
    let closestPortalDist = Infinity;
    for (let i = 0; i < this.world.portals.length; i++) {
      const pr = this.world.portals[i];
      if (Math.abs((pr.position?.y ?? 0) - this.charPos.y) > 4.5) continue;
      const dist = Math.hypot(pr.def.x - this.charPos.x, pr.def.z - this.charPos.z);
      if (dist < closestPortalDist) {
        closestPortalDist = dist;
        closestPortal = pr.def;
      }
    }
    this.nearbyPortal = closestPortal && closestPortalDist <= 4.2 ? closestPortal : null;
    if (
      !this.isPlayerDead &&
      !this.portalTransitioning &&
      this.portalCooldown <= 0 &&
      closestPortal &&
      closestPortalDist <= 2.45
    ) {
      if (this.portalStayId === closestPortal.id) {
        this.portalDwellTimer += dt;
      } else {
        this.portalStayId = closestPortal.id;
        this.portalDwellTimer = dt;
      }
      if (this.portalDwellTimer >= 0.22 && this.onPortalEnter) {
        this.portalTransitioning = true;
        this.portalDwellTimer = 0;
        this.onPortalEnter(closestPortal);
      }
    } else {
      this.portalStayId = null;
      this.portalDwellTimer = 0;
    }

    // 5. Update Third-Person Follow Camera (smooth damping + terrain safety + up to 5x zoom)
    const activeCamDist = this.isPlayerDead ? Math.min(this.targetCamDist, 5.2) : this.targetCamDist;
    const activeCamPitch = this.isPlayerDead ? 0.18 : this.targetCamPitch;
    const activeLookOffsetY = this.isPlayerDead ? 0.92 : this.camLookOffsetY;
    this.camDist = THREE.MathUtils.damp(this.camDist, activeCamDist, 9, dt);
    this.camPitch = THREE.MathUtils.damp(this.camPitch, activeCamPitch, 9, dt);

    const horiz = Math.cos(this.camPitch) * this.camDist;
    const vert = Math.sin(this.camPitch) * this.camDist;

    const camAnchorX = this.shadowBlinkState.active
      ? THREE.MathUtils.lerp(this.shadowBlinkState.originPos.x, this.shadowBlinkState.centerPos.x, 0.26)
      : this.charPos.x;
    const camAnchorY = this.shadowBlinkState.active
      ? THREE.MathUtils.lerp(this.shadowBlinkState.originPos.y, this.shadowBlinkState.centerPos.y, 0.22)
      : this.charPos.y;
    const camAnchorZ = this.shadowBlinkState.active
      ? THREE.MathUtils.lerp(this.shadowBlinkState.originPos.z, this.shadowBlinkState.centerPos.z, 0.26)
      : this.charPos.z;

    _camTarget.set(camAnchorX, camAnchorY + activeLookOffsetY, camAnchorZ);
    _desiredCamPos.set(
      camAnchorX + Math.sin(this.camYaw) * horiz,
      camAnchorY + activeLookOffsetY + vert,
      camAnchorZ + Math.cos(this.camYaw) * horiz,
    );

    const terrainUnderCam =
      this.world.surfaceHeightAt(_desiredCamPos.x, _desiredCamPos.z, camAnchorY + 2.2) + 0.9;
    if (_desiredCamPos.y < terrainUnderCam) {
      _desiredCamPos.y = terrainUnderCam;
    }
    _desiredCamPos.y = this.clampPharaohCameraY(_desiredCamPos.x, _desiredCamPos.y, _desiredCamPos.z);

    this.smoothCamLook.x = THREE.MathUtils.damp(this.smoothCamLook.x, _camTarget.x, 12, dt);
    this.smoothCamLook.y = THREE.MathUtils.damp(this.smoothCamLook.y, _camTarget.y, 12, dt);
    this.smoothCamLook.z = THREE.MathUtils.damp(this.smoothCamLook.z, _camTarget.z, 12, dt);

    this.smoothCamPos.x = THREE.MathUtils.damp(this.smoothCamPos.x, _desiredCamPos.x, 10, dt);
    this.smoothCamPos.y = THREE.MathUtils.damp(this.smoothCamPos.y, _desiredCamPos.y, 10, dt);
    this.smoothCamPos.z = THREE.MathUtils.damp(this.smoothCamPos.z, _desiredCamPos.z, 10, dt);

    this.camera.position.copy(this.smoothCamPos);
    if (this.cameraShake > 0.002) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.45);
      const shakeAmp = this.cameraShake * this.cameraShake * 0.65;
      this.camera.position.x += Math.sin(elapsed * 58) * shakeAmp;
      this.camera.position.y += Math.cos(elapsed * 47) * shakeAmp;
    }
    this.camera.lookAt(this.smoothCamLook);
    this.character.syncNameplateScale(this.camera.position);

    const targetFov = isRunning && this.currentSpeed > 4.2 ? 62 : 56;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    // 6. Follow sun shadow frustum snapped to 0.5m grid (smart autoUpdate=false shadow throttling)
    const snapX = Math.round(this.charPos.x * 2) * 0.5;
    const snapY = Math.round(this.charPos.y * 2) * 0.5;
    const snapZ = Math.round(this.charPos.z * 2) * 0.5;
    const shadowMoved =
      snapX !== this.shadowLastSnapX ||
      snapY !== this.shadowLastSnapY ||
      snapZ !== this.shadowLastSnapZ;
    if (shadowMoved) {
      this.shadowLastSnapX = snapX;
      this.shadowLastSnapY = snapY;
      this.shadowLastSnapZ = snapZ;
      this.sunLight.position.set(snapX + _sunOffset.x, snapY + _sunOffset.y, snapZ + _sunOffset.z);
      this.sunLight.target.position.set(snapX, snapY, snapZ);
    }
    if (this.renderer.shadowMap.enabled && !this.renderer.shadowMap.autoUpdate) {
      const interval = getShadowUpdateInterval(this.settings.quality, this.isMobile, this.adaptiveDprScale);
      this.shadowFrameSkip = (this.shadowFrameSkip + 1) % interval;
      if (shadowMoved || this.shadowFrameSkip === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    // 7. Update Interactive Grass Parting (player footsteps, sword gust & nearest monster) & World Props
    let nearestMonsterPos: THREE.Vector3 | null = null;
    let nearestDistSq = 256;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead') continue;
      const dx = m.position.x - this.charPos.x;
      const dz = m.position.z - this.charPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearestMonsterPos = m.position;
      }
    }
    this.grassField.update(
      dt,
      this.charPos,
      nearestMonsterPos,
      this.character.slashPulse,
      this.camera,
      this.settings.freezeScenery,
    );
    this.world.update(dt, elapsed, this.settings.freezeScenery, this.charPos);

    // 8. Throttled HUD snapshot (zero array allocation when no popup expired)
    const nowMs = performance.now();
    if (this.recentLootPopup && nowMs - this.recentLootPopup.createdAt > 4800) {
      this.recentLootPopup = null;
    }
    if (this.damagePopups.length > 0) {
      let writeIdx = 0;
      for (let i = 0; i < this.damagePopups.length; i++) {
        if (nowMs - this.damagePopups[i].createdAt < 950) {
          this.damagePopups[writeIdx++] = this.damagePopups[i];
        }
      }
      this.damagePopups.length = writeIdx;
    }

    this.hudThrottle += dt;
    if (this.hudThrottle >= 0.12) {
      this.emitHudSnapshot();
    }
  }

  private getPlayerHpRatio(): number {
    const maxHp = Math.max(1, this.getPlayerStats().maxHp);
    return Math.max(0, Math.min(1, this.playerHp / maxHp));
  }

  private syncSoundHpRatio(): void {
    this.sound.setPlayerHpRatio(this.getPlayerHpRatio());
  }

  private emitHudSnapshot(): void {
    this.hudThrottle = 0;
    this.syncSoundHpRatio();
    const playerStats = this.getPlayerStats();
    const currentMaxHp = playerStats.maxHp;
    const bossAlive = Boolean(this.bossMonster && this.bossMonster.state !== 'dead');
    const bossDist = this.bossMonster
      ? Math.round(
          Math.hypot(
            this.bossMonster.position.x - this.charPos.x,
            this.bossMonster.position.z - this.charPos.z,
          ),
        )
      : 0;

    const activeLocked =
      this.lockedTarget && this.lockedTarget.state !== 'dead' && this.isMonsterOnSameFloor(this.lockedTarget)
        ? this.lockedTarget
        : null;
    const activeChestLocked = !activeLocked && this.chestTargetLocked ? this.getActiveDungeonChest() : null;
    const lockedDist = activeLocked
      ? Math.hypot(
          activeLocked.position.x - this.charPos.x,
          activeLocked.position.z - this.charPos.z,
        )
      : activeChestLocked
        ? Math.hypot(
            activeChestLocked.position.x - this.charPos.x,
            activeChestLocked.position.z - this.charPos.z,
          )
        : 999;
    const targetWithinRange = Boolean((activeLocked && lockedDist <= 38) || (activeChestLocked && lockedDist <= 60));

    const activeOre = this.getNearbyOre();
    this.onHudUpdate({
      locomotion: this.character.locomotionState,
      speedMps: this.currentSpeed,
      manaHits: this.manaHits,
      monstersSlain: this.monstersSlain,
      bossesSlain: this.bossesSlain,
      highestDamage: this.highestDamage,
      playerHp: Math.round(this.playerHp),
      playerMaxHp: currentMaxHp,
      playerLevel: playerStats.level,
      playerExp: playerStats.exp,
      playerExpToNext: playerStats.expToNext,
      playerAtk: playerStats.atk,
      playerPhysicalAtk: playerStats.physicalAtk,
      playerMagicAtk: playerStats.magicAtk,
      playerDamageType: playerStats.damageType,
      playerAttackSpeedMult: playerStats.attackSpeedMult,
      playerDef: playerStats.def,
      playerAccuracy: playerStats.accuracy,
      playerDodge: playerStats.dodge,
      allocatedStats: { ...this.allocatedStats },
      availableStatPoints: playerStats.availableStatPoints,
      effectiveStr: playerStats.effectiveStr,
      effectiveAgi: playerStats.effectiveAgi,
      effectiveInt: playerStats.effectiveInt,
      effectiveVit: playerStats.effectiveVit,
      critChance: playerStats.critChance,
      critMultiplier: playerStats.critMultiplier,
      skillDamageBonus: playerStats.skillDamageBonus,
      lifestealPct: playerStats.lifestealPct,
      levelUpFlash: this.levelUpBannerTimer > 0,
      zoomMultiplier: Number((this.targetCamDist / BASE_CAM_DIST).toFixed(1)),
      boss: {
        alive: bossAlive,
        name: this.bossMonster?.name ?? this.mapData.bossSpawn.name,
        level: this.bossMonster?.level ?? this.mapData.bossSpawn.level,
        hp: Math.round(this.bossMonster?.hp ?? 0),
        maxHp: this.bossMonster?.maxHp ?? 1,
        nextSpawnSec: Math.max(0, Math.ceil(this.bossSpawnTimer)),
        distanceM: bossDist,
      },
      lockedTarget: activeLocked
        ? {
            active: targetWithinRange,
            name: activeLocked.name,
            level: activeLocked.level,
            hp: Math.round(activeLocked.hp),
            maxHp: activeLocked.maxHp,
            distanceM: Math.round(lockedDist * 10) / 10,
            isBoss: activeLocked.isBoss,
            kind: activeLocked.kind,
          }
        : activeChestLocked
          ? {
              active: targetWithinRange,
              name: 'กล่องสมบัติจอมมาร',
              level: DEMON_DUNGEON_BOSS_CONFIG.level,
              hp: Math.max(0, Math.ceil(activeChestLocked.hp)),
              maxHp: activeChestLocked.maxHp,
              distanceM: Math.round(lockedDist * 10) / 10,
              isBoss: true,
              kind: DEMON_DUNGEON_BOSS_CONFIG.kind,
            }
          : {
              active: false,
              name: '',
              level: 0,
              hp: 0,
              maxHp: 1,
              distanceM: 0,
              isBoss: false,
              kind: 'lv3_deer',
            },
      hasLockedTarget: Boolean(activeLocked || activeChestLocked),
      autoAttackActive: this.autoAttackActive && Boolean(activeLocked || activeChestLocked),
      damagePopups: this.damagePopups.length > 0 ? [...this.damagePopups] : EMPTY_POPUPS,
      hurtFlash: this.hurtFlash,
      comboStep: this.character.currentCombo,
      weaponMode: this.character.weaponMode,
      armorEquipped: this.character.armorEquipped,
      equippedSet: this.equippedSet,
      equippedGear: { ...this.equippedGear },
      weaponUpgradeTier: this.character.weaponUpgradeTier,
      armorButterflyTier: this.character.armorButterflyTier,
      armorPlus15Pieces: getArmorPlus15PieceFlags(
        this.character.armorEquipped,
        this.equippedGear,
        this.inventory.gearUpgradeLevels,
        this.inventory.gearItems,
        this.inventory.equippedGearIds,
      ),
      recentLootPopup: this.recentLootPopup,
      isAirborne: !this.isGrounded,
      isSliding: this.character.isSliding(),
      slideCooldownSec: this.character.getSlideCooldown(),
      slideMaxCooldownSec: 1.7,
      isPlunging: this.character.isPlunging() || this.character.isInBowAirVolley(),
      isTransformed: this.character.transformed,
      isTransforming: this.character.isTransforming(),
      transformRemainingSec: this.character.transformed ? Math.max(0, this.transformRemainingSec) : 0,
      transformCooldownSec: this.character.transformed ? 0 : Math.max(0, this.transformCooldownSec),
      transformMaxCooldownSec: Math.max(5, TRANSFORM_COOLDOWN_SECONDS - playerStats.transformCooldownReductionSec),
      transformUnlocked: this.transformUnlocked,
      transformQuestStatus: this.transformQuestStatus,
      transformQuestKills: this.transformQuestKills,
      isDead: this.isPlayerDead,
      canRespawn: this.isPlayerDead && this.playerDeathTimer >= 0.95,
      inDungeon: this.mapData.biome === 'demon_dungeon',
      dungeonReviveCost: this.dungeonReviveGoldCost,
      dungeonRevivesUsed: this.dungeonRevivesUsed,
      dungeonMaxRevives: this.dungeonMaxRevives,
      coords: { x: Math.round(this.charPos.x), z: Math.round(this.charPos.z) },
      skillKit: this.character.getSkillKitId(),
      skillCooldowns: this.character.getSkillCooldowns(),
      skillMaxCooldowns: this.character.getSkillMaxCooldowns(),
      activeSkillActive: this.character.isSkillActive(),
      hpPotionCooldown: this.hpPotionCooldown,
      hpPotionMaxCooldown: HP_POTION_COOLDOWN_SEC,
      hpPotionHotRemaining: this.hpPotionHotRemaining,
      divineElixirCooldown: this.divineElixirCooldown,
      divineElixirMaxCooldown: DIVINE_ELIXIR_COOLDOWN_SEC,
      divineElixirHotRemaining: this.divineElixirHotRemaining,
      currentMapId: this.mapData.mapId,
      currentMapName: this.mapData.name,
      templeFloor: this.getPharaohFloorInfo(),
      demonDungeonHud: this.getDemonDungeonHudState(),
      dungeonWaveBanner: this.mapData.biome === 'demon_dungeon' ? this.dungeonWaveBanner : null,
      gmAnnouncement: this.gmAnnouncement,
      nearbyPortal: this.nearbyPortal,
      nearbyBlacksmith: this.nearbyBlacksmith,
      nearbyShopNpc: this.nearbyShopNpc,
      nearbySkillMaster: this.nearbySkillMaster,
      nearbyVillageChief: this.nearbyVillageChief,
      nearbyGuard: this.nearbyGuard,
      storyQuestState: this.storyQuestState,
      characterClass: this.characterClass,
      learnedSkills: [...this.learnedSkills],
      skillHotbars: this.getSkillHotbars(),
      skillCooldownsById: this.character.getSkillCooldownsById(),
      vfxQuality: this.settings.quality,
      activeBuffs: this.buildActiveBuffsHudList(),
      autoHunt: {
        enabled: this.autoHuntEnabled,
        settingsOpen: this.autoSettingsOpen,
        radius: this.autoHuntRadius,
        skillOrderMode: this.autoHuntSkillOrderMode,
        skills: [...(this.autoHuntSkills[this.characterClass] ?? Array(9).fill(''))],
        buffs: [...(this.autoHuntBuffs[this.characterClass] ?? [])],
        autoPotions: [...this.autoHuntPotions],
        autoPickup: this.autoPickupEnabled,
        autoHpPotion: this.autoHpPotionEnabled,
        autoHpThreshold: this.autoHpPotionThreshold,
        autoDivineElixir: this.autoDivineElixirEnabled,
        autoDivineThreshold: this.autoDivineElixirThreshold,
        autoTransform: this.autoTransformEnabled,
      },
      combo: {
        active: this.comboModeActive,
        count: this.comboCount,
        cycleId: this.comboCycleId,
        speedPerSec: this.getComboSpeedPerSec(),
        searchRadius: this.getComboSearchRadius(),
        cooldownSec: this.comboModeActive ? 0 : Math.max(0, this.comboCooldownSec),
        maxCooldownSec: COMBO_COOLDOWN_SECONDS,
        lastGrade: this.comboLastGrade,
        lastGradeAt: this.comboLastGradeAt,
        lastHitPct: this.comboLastHitPct,
        restartDelayMs: this.comboRestartDelayMs,
        lastSkillId: this.comboLastSkillId,
        breakReason: this.comboBreakReason,
        accuracyBonusPct: this.comboAccuracyBonusPct,
        damageBonusPct: this.comboDamageBonusPct,
        nextSkillId: this.peekNextComboSkillId(),
      },
      minimap: this.buildMinimapHudState(),
      questAutoWalk: {
        active: Boolean(this.questAutoWalkKind),
        targetKind: this.questAutoWalkKind,
        targetLabel: this.questAutoWalkLabel,
        distanceM: this.questAutoWalkDistanceM,
        crossMap: this.questAutoWalkCrossMap,
      },
      mining: {
        nearbyOreId: activeOre?.id ?? null,
        nearbyOreName: activeOre?.name ?? null,
        active: Boolean(this.miningOreId),
        autoMode: this.miningAuto,
        progress:
          this.miningOreId && this.miningDuration > 0
            ? Math.min(1, Math.max(0, this.miningElapsed / this.miningDuration))
            : 0,
        durationSec: this.inventory.miningGloveDurability > 0 ? 3.0 : 5.0,
        hasActiveGlove: this.inventory.miningGloveDurability > 0 || this.inventory.miningGloves > 0,
        gloveDurability: this.inventory.miningGloveDurability,
        toast: this.miningToast,
      },
      inventory: {
        ...this.inventory,
        cash: this.inventory.cash ?? 0,
        cashPotions: { ...(this.inventory.cashPotions ?? createEmptyCashPotionsRecord()) },
        utilityScrolls: { ...(this.inventory.utilityScrolls ?? createEmptyUtilityScrollsRecord()) },
        savedLocations: (this.inventory.savedLocations ?? []).map((l) => ({ ...l })),
        sealedOptionScrolls: (this.inventory.sealedOptionScrolls ?? []).map((s) => ({
          ...s,
          options: s.options.map((o) => ({ ...o })),
        })),
        setCounts: { ...this.inventory.setCounts },
        pieceCounts: this.cloneGearRecords(this.inventory.pieceCounts),
        gearUpgradeLevels: this.cloneGearRecords(this.inventory.gearUpgradeLevels),
        gearItems: this.cloneGearItems(this.inventory.gearItems),
        equippedGearIds: { ...(this.inventory.equippedGearIds ?? {}) },
      },
      claimedLevelRewards: [...this.claimedLevelRewards],
      onlineCount: this.onlineCount,
      wsConnected: this.wsConnected,
      pingMs: this.pingMs,
      selfNetId: this.selfNetId,
      selectedPlayerTarget: (() => {
        const targetId = this.pvpState.active && this.pvpState.opponentId
          ? this.pvpState.opponentId
          : this.selectedPlayerTargetId;
        if (!targetId) return null;
        const merged = this.getMergedOnlinePlayers();
        const found = merged.find((p) => p.id === targetId);
        if (found) return found;
        const friendMatch = this.friendsList.find((f) => f.id === targetId);
        if (friendMatch) {
          return {
            id: friendMatch.id,
            name: friendMatch.name,
            level: friendMatch.level ?? 1,
            characterClass: friendMatch.characterClass ?? 'knight',
            mapId: this.mapData.mapId,
            hp: 100,
            maxHp: 100,
          };
        }
        return null;
      })(),
      onlinePlayers: this.getMergedOnlinePlayers(),
      party: this.partyState
        ? {
            ...this.partyState,
            members: this.partyState.members.map((m) => {
              const isSelf =
                (this.selfNetId && m.id === this.selfNetId) ||
                (!this.selfNetId && m.name === this.playerDisplayName);
              if (isSelf) {
                return {
                  ...m,
                  hp: Math.max(0, Math.round(this.playerHp)),
                  maxHp: currentMaxHp,
                  level: playerStats.level,
                  mapId: this.mapData.mapId,
                };
              }
              const remoteLive =
                this.remotePlayers?.getPlayerSummary(m.id) ??
                this.onlinePlayersList.find((p) => p.id === m.id);
              if (remoteLive) {
                return {
                  ...m,
                  hp: Math.max(0, Math.round(remoteLive.hp)),
                  maxHp: Math.max(1, Math.round(remoteLive.maxHp)),
                  level: remoteLive.level,
                  mapId: remoteLive.mapId,
                };
              }
              return m;
            }),
          }
        : null,
      guild: this.guildState ? { ...this.guildState, members: [...this.guildState.members] } : null,
      friends: [...this.friendsList],
      pendingInvites: [...this.pendingInvites],
      pvp: { ...this.pvpState },
      activeTrade: this.activeTrade,
      directChats: { ...this.directChats },
      socialToast: this.socialToast,
      perf: this.buildPerfSnapshot(),
    });
  }

  private buildActiveBuffsHudList(): ActiveBuffHudItem[] {
    const out: ActiveBuffHudItem[] = [];
    const push = (
      entry: { skillId: string; classId: CharacterClass; remainingSec: number; maxDurationSec: number } | null,
      tier: 'lv5' | 'lv45',
    ) => {
      if (!entry || entry.remainingSec <= 0 || entry.classId !== this.characterClass) return;
      const sk = getSkillById(entry.skillId);
      if (!sk) return;
      out.push({
        skillId: entry.skillId,
        tier,
        name: sk.name,
        nameTh: sk.nameTh,
        descTh: sk.descTh,
        icon: typeof sk.icon === 'string' ? sk.icon : '',
        remainingSec: entry.remainingSec,
        maxDurationSec: entry.maxDurationSec,
        classId: entry.classId,
      });
    };
    push(this.activeBuffLv5, 'lv5');
    push(this.activeBuffLv45, 'lv45');
    for (const id of CASH_POTION_IDS) {
      const entry = this.activeCashBuffs[id];
      if (!entry || entry.remainingSec <= 0) continue;
      const def = CASH_POTION_DEFS[id];
      out.push({
        skillId: id,
        tier: 'cash',
        name: def.shortNameTh,
        nameTh: def.nameTh,
        descTh: def.effectTh,
        icon: def.icon,
        remainingSec: entry.remainingSec,
        maxDurationSec: entry.maxDurationSec,
        classId: 'cash',
      });
    }
    if (this.character?.transformed && this.transformRemainingSec > 0) {
      const pStats = this.getPlayerStats();
      const maxDur = TRANSFORM_DURATION_SECONDS + pStats.transformDurationBonusSec;
      const isAss = this.characterClass === 'assassin';
      out.push({
        skillId: 'active_transform',
        tier: 'transform',
        name: isAss ? 'Shadow Wolf' : 'Seraphic Form',
        nameTh: isAss ? 'ร่างเงาหมาป่าทมิฬ' : 'ร่างเทวปีกศักดิ์สิทธิ์',
        descTh: isAss
          ? 'ปลดปล่อยพลังเงาหมาป่าทมิฬ เพิ่มพลังโจมตีและความคล่องตัวสูง'
          : 'ปลดปล่อยพลังร่างเทวปีกศักดิ์สิทธิ์ เพิ่มพลังการต่อสู้ทุกด้าน',
        icon: '/ui/hud_4390/btn_transform.png',
        remainingSec: this.transformRemainingSec,
        maxDurationSec: Math.max(maxDur, this.transformRemainingSec),
        classId: this.characterClass,
      });
    }
    return out;
  }

  private buildMinimapHudState(): MinimapHudState {
    const ents = this.minimapEntitiesScratch;
    ents.length = 0;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead' || !this.isMonsterOnSameFloor(m)) continue;
      ents.push({
        x: m.position.x,
        z: m.position.z,
        kind: m.isBoss ? 'boss' : 'monster',
      });
    }
    if (this.world?.portals) {
      for (let i = 0; i < this.world.portals.length; i++) {
        const pr = this.world.portals[i];
        ents.push({ x: pr.def.x, z: pr.def.z, kind: 'portal' });
      }
    }
    if (this.blacksmithNpc) {
      ents.push({ x: this.blacksmithNpc.position.x, z: this.blacksmithNpc.position.z, kind: 'npc' });
    }
    for (let i = 0; i < this.villageNpcs.length; i++) {
      const npc = this.villageNpcs[i];
      ents.push({ x: npc.position.x, z: npc.position.z, kind: 'npc' });
    }
    if (this.remotePlayers) {
      const summaries = this.remotePlayers.getAllSummaries();
      for (let i = 0; i < summaries.length; i++) {
        const s = summaries[i];
        if (s.mapId === this.mapData.mapId && this.remotePlayers.getPlayerPosition(s.id, _scratchDir)) {
          ents.push({ x: _scratchDir.x, z: _scratchDir.z, kind: 'player' });
        }
      }
    }
    return {
      mapId: this.mapData.mapId,
      mapName: this.mapData.name,
      biome: this.mapData.biome,
      playableRadius: this.mapData.playableRadius,
      playerX: this.charPos.x,
      playerZ: this.charPos.z,
      playerYaw: this.charYaw,
      entities: ents.slice(),
    };
  }

  public dispose(): void {
    this.disposed = true;
    this.cancelVfxPreload?.();
    this.cancelVfxPreload = null;
    this.cancelShadowBlink(false);
    this.cancelScheduledCombatAudio();
    this.debugComboQueue.length = 0;
    this.debugComboTimer = 0;
    this.onSkillMasterInteract = undefined;
    this.onVillageChiefInteract = undefined;
    this.stopBackgroundPowerSaveLoop();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.frameId = 0;

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pagehide', this.handlePageClose);
    window.removeEventListener('beforeunload', this.handlePageClose);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('contextmenu', this.handleCanvasContextMenu);
    canvas.removeEventListener('wheel', this.handleWheel);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    if (this.mouseMoveMarker) {
      this.scene.remove(this.mouseMoveMarker);
      this.mouseMoveMarker.geometry.dispose();
      (this.mouseMoveMarker.material as THREE.Material).dispose();
      this.mouseMoveMarker = null;
    }

    this.mpClient?.dispose();
    this.remotePlayers?.dispose();
    this.worldDrops?.dispose();
    this.damageNumbers3d?.dispose();
    this.clearDungeonChestAndGuide();
    this.dungeonFloorGuide?.dispose();
    this.dungeonFloorGuide = null;
    this.skills?.dispose();
    this.archerWindVfx?.dispose();
    this.stormPhoenixVfx?.dispose();
    this.elfLv40Vfx?.dispose();
    this.elfLv35Vfx?.dispose();
    this.mageLv35Vfx?.dispose();
    this.mageLv40Vfx?.dispose();
    this.mageLv50Vfx?.dispose();
    this.knightLv35Vfx?.dispose();
    this.knightLv40Vfx?.dispose();
    this.knightLv50Vfx?.dispose();
    this.assassinLv35Vfx?.dispose();
    this.assassinLv40Vfx?.dispose();
    this.assassinLv50Vfx?.dispose();
    this.slideVfx?.dispose();
    this.stormPhoenixBleeds.length = 0;
    this.mageBurnDots.length = 0;
    this.monsterProjectiles?.dispose();
    this.bossSkillVfx?.dispose();
    this.arrows?.dispose();
    this.character?.dispose();
    this.monsters.forEach((m) => m.dispose());
    this.guards.forEach((g) => g.dispose());
    this.blacksmithNpc?.dispose();
    this.blacksmithNpc = null;
    for (let i = 0; i < this.villageNpcs.length; i++) {
      this.villageNpcs[i].dispose();
    }
    this.villageNpcs.length = 0;
    this.world?.dispose();
    this.terrain?.geometry.dispose();
    (this.terrain?.material as THREE.Material | undefined)?.dispose();
    this.grassField?.dispose();
    if (this.autoRadiusRingGroup) {
      this.autoRadiusRingGroup.removeFromParent();
      this.autoRadiusRingGroup = null;
    }
    this.autoRadiusRingGeo?.dispose();
    this.autoRadiusFillGeo?.dispose();
    this.autoRadiusRingMat?.dispose();
    this.autoRadiusFillMat?.dispose();
    this.autoRadiusRingGeo = null;
    this.autoRadiusFillGeo = null;
    this.autoRadiusRingMat = null;
    this.autoRadiusFillMat = null;
    if (this.gpuPendingQuery) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      gl.deleteQuery(this.gpuPendingQuery);
      this.gpuPendingQuery = null;
    }
    this.textures?.dispose();
    this.dayEnvRT.dispose();
    this.twilightEnvRT.dispose();
    this.composer?.dispose();
    this.hdrRT?.dispose();
    this.bloomPass?.dispose();
    vfxLightPool.detach();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}

export function resolveBossKindForMap(mapData: WorldMapData): MonsterKind | null {
  if (mapData.bossSpawn.level <= 0) return null;
  if (mapData.biome === 'demon_dungeon') return DEMON_DUNGEON_BOSS_CONFIG.kind;
  if (mapData.biome === 'ice_valley' || mapData.bossSpawn.level >= 100) return 'lv100_summit_raid_boss';
  if (mapData.biome === 'pharaoh_temple' || mapData.bossSpawn.level === 60) return 'lv60_pharaoh_boss';
  if (mapData.biome === 'demon_cave' || mapData.bossSpawn.level === 31) return 'lv31_worm_boss';
  if (mapData.biome === 'ghost_wasteland' || mapData.bossSpawn.level === 50) return 'lv50_red_giant_boss';
  return 'lv18_panther_boss';
}

export function guardCharacterPatchPayload(patch: {
  level?: number;
  classId?: string;
  payload?: Record<string, unknown>;
}): {
  level?: number;
  classId?: string;
  payload: Record<string, unknown>;
} {
  const payload = patch.payload && typeof patch.payload === 'object' && !Array.isArray(patch.payload)
    ? { ...patch.payload }
    : {};

  if (!Array.isArray(payload.inventory)) payload.inventory = [];
  if (!payload.equipment || typeof payload.equipment !== 'object' || Array.isArray(payload.equipment)) payload.equipment = {};
  if (!payload.equippedItems || typeof payload.equippedItems !== 'object') payload.equippedItems = {};
  if (!payload.consumables || typeof payload.consumables !== 'object') payload.consumables = {};
  if (typeof payload.gold !== 'number' || !Number.isFinite(payload.gold)) payload.gold = 0;
  if (typeof payload.saveRevision !== 'number' || !Number.isFinite(payload.saveRevision)) payload.saveRevision = 1;

  const guarded = {
    ...(patch.level !== undefined ? { level: patch.level } : {}),
    ...(patch.classId !== undefined ? { classId: patch.classId } : {}),
    payload,
  };

  const payloadKeys = Object.keys(payload);
  const rootKeys = Object.keys(guarded);
  console.log(`[GameEngine] guardCharacterPatchPayload keys -> root: [${rootKeys.join(', ')}] | payload: [${payloadKeys.join(', ')}]`);

  if (payloadKeys.length === 0 && rootKeys.length === 0) {
    console.error('[GameEngine] BLOCKED empty patch payload {}');
    throw new Error('Cannot send empty patch payload {}');
  }

  return guarded;
}

export {
  ensureCharacterSliceLoaded,
  getCharacterPreloadUrls,
  getCharacterUrlsForAppearance,
  getMonsterGlbFilesForMap,
  preloadAllMonsterGlbModels,
  preloadBlacksmithNpcModel,
  preloadCharacterGlbModels,
  preloadMonsterGlbModelsForMap,
  preloadPharaohWorldModels,
  preloadTreeGlbModel,
  preloadVillageGuardModel,
  preloadVillageNpcModels,
};
