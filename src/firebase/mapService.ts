import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  get as rtdbGet,
  onValue as rtdbOnValue,
  ref as rtdbRef,
  remove as rtdbRemove,
  serverTimestamp as rtdbServerTimestamp,
  set as rtdbSet,
} from 'firebase/database';
import type { User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ALL_PRELOAD_IMAGE_PATHS,
  preloadImageWithFallback,
} from '../config/assetManifest';
import {
  ACTIVE_MAP_ID,
  ALL_DEFAULT_MAPS,
  CHARACTER_SLOT_IDS,
  type CharacterClass,
  type CharacterSlotId,
  getFallbackWorldMap,
  isAdminEmail,
  MAP_ID_PATTERN,
  MAP_LIMITS,
  type PlayerSaveData,
  sanitizeWorldMapData,
  type WorldMapData,
} from '../game/mapData';
import { sanitizePlayerPreferences, shouldUseLowMemoryAssetMode } from '../game/settings';
import {
  DEFAULT_INVENTORY,
  getActiveBuffsSignature,
  PIECE_SLOT_LABEL_TH,
  sanitizeCashPotionsRecord,
  sanitizeSavedActiveBuffs,
  sanitizeSavedLocations,
  sanitizeSealedOptionScrolls,
  sanitizeUtilityScrollsRecord,
} from '../game/inventory';
import { clampGuildLevel, encodeGuildNameKey, MAX_GUILD_MEMBERS, normalizeGuildName } from '../shared/guildConfig';
import type { GuildMemberInfo, GuildRole, GuildState } from '../shared/multiplayer';
import { isSuperGmEmail, sanitizeSafeCharacterName, validateCharacterName } from '../shared/moderation';
import {
  type TradeCompletePayload,
  type TradeOfferPayload,
  TRADE_GOLD_CAP,
  TRADABLE_CONSUMABLE_MAP,
} from '../shared/trade';
import { MAX_GOLD } from '../shared/gold';
import {
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  clampUpgradeLevel,
  createInitialGearItems,
  createInitialPieceCounts,
  createInitialUpgradeLevels,
  createStarterEquippedGear,
  DEFAULT_ALLOCATED_STATS,
  DEFAULT_EQUIPPED_GEAR,
  type EquippedGearMap,
  GEAR_PIECE_ORDER,
  type GearPieceCounts,
  type GearUpgradeLevels,
  getClassPrimaryWeaponSlot,
  getDominantArmorTier,
  LEVEL_MILESTONE_REWARDS,
  MAX_PLAYER_LEVEL,
  normalizeArmorSetTier,
  normalizeGearSlotTier,
  reconcileGearInventory,
  sanitizeAllocatedStats,
  sanitizeGearSpecialOptions,
  STARTER_TIMED_WEAPON_REWARD_ID,
  TRANSFORM_COOLDOWN_SECONDS,
  TRANSFORM_DURATION_SECONDS,
} from '../game/progression';
import {
  auth,
  clearPendingRegistrationName,
  db,
  formatFirestoreSaveError,
  getPendingRegistrationName,
  handleFirestoreError,
  isFirebasePermissionError,
  isFirestoreQuotaError,
  isTransientFirestoreError,
  OperationType,
  rtdb,
  testConnection,
  USE_REALTIME_DATABASE,
} from './client';
import {
  clearCachedRemoteAccountBlob,
  getCachedRemoteAccountBlob,
  isSaveApiAvailable,
  loadFromSaveApi,
  SaveApiRequestError,
  saveToSaveApi,
  sendSaveApiKeepalive,
  setCachedRemoteAccountBlob,
  type RemoteAccountSaveBlob,
} from './saveApiClient';
import { getDirectSaveApiConfig } from '../config/saveApiConfig';
import { removeLeaderboardSlot, syncCharacterToLeaderboard } from './portalService';

export type MapLoadSource = 'firebase' | 'cache' | 'local';

export interface MapPreloadResult {
  mapData: WorldMapData;
  source: MapLoadSource;
  fromServer: boolean;
}

const MAP_CACHE_PREFIX = 'aetherknight_world_map_v3_';
const memoryMapCache = new Map<string, MapPreloadResult>();

function readCachedMap(mapId: string): WorldMapData | null {
  try {
    const raw = window.localStorage.getItem(`${MAP_CACHE_PREFIX}${mapId}`);
    if (!raw) return null;
    const parsed = sanitizeWorldMapData(JSON.parse(raw));
    if (!parsed || parsed.version < getFallbackWorldMap(mapId).version) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedMap(mapData: WorldMapData): void {
  try {
    window.localStorage.setItem(`${MAP_CACHE_PREFIX}${mapData.mapId}`, JSON.stringify(mapData));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

async function fetchSingleWorldMap(
  validId: string,
  reachable: boolean,
): Promise<MapPreloadResult> {
  const cached = readCachedMap(validId);
  const fallbackMap = cached ?? getFallbackWorldMap(validId);

  if (!reachable) {
    const res: MapPreloadResult = {
      mapData: fallbackMap,
      source: cached ? 'cache' : 'local',
      fromServer: false,
    };
    memoryMapCache.set(validId, res);
    return res;
  }

  const mapPath = `worldMaps/${validId}`;
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await rtdbGet(rtdbRef(rtdb, mapPath));
      if (snap.exists()) {
        const parsed = sanitizeWorldMapData(snap.val());
        if (parsed && parsed.version >= fallbackMap.version) {
          writeCachedMap(parsed);
          const res: MapPreloadResult = { mapData: parsed, source: 'firebase', fromServer: true };
          memoryMapCache.set(validId, res);
          return res;
        }
      }
    } else {
      const snap = await getDoc(doc(db, 'worldMaps', validId));
      if (snap.exists()) {
        const parsed = sanitizeWorldMapData(snap.data());
        if (parsed && parsed.version >= fallbackMap.version) {
          writeCachedMap(parsed);
          const res: MapPreloadResult = { mapData: parsed, source: 'firebase', fromServer: true };
          memoryMapCache.set(validId, res);
          return res;
        }
      }
    }
    const res: MapPreloadResult = {
      mapData: fallbackMap,
      source: cached ? 'cache' : 'local',
      fromServer: false,
    };
    memoryMapCache.set(validId, res);
    return res;
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (
      msg.includes('offline') ||
      msg.includes('unavailable') ||
      msg.includes('network') ||
      msg.includes('fetch') ||
      msg.includes('timeout') ||
      msg.includes('permission') ||
      msg.includes('not-found')
    ) {
      const res: MapPreloadResult = {
        mapData: fallbackMap,
        source: cached ? 'cache' : 'local',
        fromServer: false,
      };
      memoryMapCache.set(validId, res);
      return res;
    }
    const res: MapPreloadResult = {
      mapData: fallbackMap,
      source: cached ? 'cache' : 'local',
      fromServer: false,
    };
    memoryMapCache.set(validId, res);
    return res;
  }
}

export async function preloadWorldMap(
  mapId: string = ACTIVE_MAP_ID,
  onProgress?: (pct: number, statusLabel: string) => void,
): Promise<MapPreloadResult> {
  const validId =
    MAP_ID_PATTERN.test(mapId) && mapId.length <= MAP_LIMITS.maxIdLength
      ? mapId
      : ACTIVE_MAP_ID;
  const cached = memoryMapCache.get(validId);
  if (cached) {
    onProgress?.(44, `แผนที่ "${cached.mapData.name}" พร้อมใช้งานแล้ว`);
    return cached;
  }
  const fallbackMap = readCachedMap(validId) ?? getFallbackWorldMap(validId);
  onProgress?.(18, `กำลังโหลดข้อมูลแผนที่ "${fallbackMap.name}"...`);
  const reachable = await testConnection();
  const res = await fetchSingleWorldMap(validId, reachable);
  onProgress?.(44, `เตรียมแผนที่ "${res.mapData.name}" เรียบร้อย`);
  return res;
}

export async function preloadAllWorldMaps(
  primaryMapId: string = ACTIVE_MAP_ID,
  onProgress?: (completed: number, total: number, mapName: string) => void,
): Promise<MapPreloadResult> {
  const validPrimary =
    MAP_ID_PATTERN.test(primaryMapId) && primaryMapId.length <= MAP_LIMITS.maxIdLength
      ? primaryMapId
      : ACTIVE_MAP_ID;
  const reachable = await testConnection();
  const mapList = ALL_DEFAULT_MAPS;
  let completed = 0;

  const results = await Promise.all(
    mapList.map(async (m) => {
      const res = await fetchSingleWorldMap(m.mapId, reachable);
      completed += 1;
      onProgress?.(completed, mapList.length, res.mapData.name);
      return res;
    }),
  );

  return (
    results.find((r) => r.mapData.mapId === validPrimary) ??
    memoryMapCache.get(validPrimary) ??
    fetchSingleWorldMap(validPrimary, reachable)
  );
}

export async function loadWorldMapForPortal(
  mapId: string,
  onProgress?: (pct: number, statusLabel: string) => void,
): Promise<MapPreloadResult> {
  const validId =
    MAP_ID_PATTERN.test(mapId) && mapId.length <= MAP_LIMITS.maxIdLength
      ? mapId
      : ACTIVE_MAP_ID;
  const mem = memoryMapCache.get(validId);
  if (mem) {
    onProgress?.(44, `กำลังเปิดประตูสู่ "${mem.mapData.name}"...`);
    return mem;
  }
  return preloadWorldMap(validId, onProgress);
}

export function subscribeToWorldMap(
  mapId: string,
  onMapUpdate: (mapData: WorldMapData, source: MapLoadSource) => void,
): Unsubscribe {
  const validId =
    MAP_ID_PATTERN.test(mapId) && mapId.length <= MAP_LIMITS.maxIdLength
      ? mapId
      : ACTIVE_MAP_ID;
  const mapPath = `worldMaps/${validId}`;
  if (USE_REALTIME_DATABASE && rtdb) {
    return rtdbOnValue(
      rtdbRef(rtdb, mapPath),
      (snap) => {
        if (!snap.exists()) return;
        const parsed = sanitizeWorldMapData(snap.val());
        if (parsed && parsed.version >= getFallbackWorldMap(validId).version) {
          writeCachedMap(parsed);
          onMapUpdate(parsed, 'firebase');
        }
      },
      (error) => {
        const msg = error instanceof Error ? error.message.toLowerCase() : '';
        if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
        handleFirestoreError(error, OperationType.GET, mapPath);
      },
    );
  }
  return onSnapshot(
    doc(db, 'worldMaps', validId),
    (snap) => {
      if (!snap.exists()) return;
      const parsed = sanitizeWorldMapData(snap.data());
      if (parsed && parsed.version >= getFallbackWorldMap(validId).version) {
        writeCachedMap(parsed);
        onMapUpdate(parsed, 'firebase');
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
      handleFirestoreError(error, OperationType.GET, mapPath);
    },
  );
}

export function isVerifiedAdmin(): boolean {
  const user = auth.currentUser;
  return Boolean(user && user.emailVerified && isAdminEmail(user.email));
}

function buildStrictMapPayload(sanitized: WorldMapData, uid: string) {
  return {
    mapId: sanitized.mapId.slice(0, MAP_LIMITS.maxIdLength),
    name: sanitized.name.slice(0, MAP_LIMITS.maxNameLength),
    biome: sanitized.biome,
    version: sanitized.version,
    playableRadius: sanitized.playableRadius,
    terrainSize: sanitized.terrainSize,
    playerSpawn: {
      x: sanitized.playerSpawn.x,
      z: sanitized.playerSpawn.z,
      yaw: sanitized.playerSpawn.yaw,
    },
    bossSpawn: {
      x: sanitized.bossSpawn.x,
      z: sanitized.bossSpawn.z,
      name: sanitized.bossSpawn.name.slice(0, 64),
      level: sanitized.bossSpawn.level,
    },
    shrineCenter: {
      x: sanitized.shrineCenter.x,
      z: sanitized.shrineCenter.z,
    },
    castlePos: {
      x: sanitized.castlePos.x,
      y: sanitized.castlePos.y,
      z: sanitized.castlePos.z,
    },
    portals: JSON.parse(JSON.stringify(sanitized.portals.slice(0, MAP_LIMITS.maxPortals))),
    guardSpawns: JSON.parse(JSON.stringify(sanitized.guardSpawns.slice(0, MAP_LIMITS.maxGuards))),
    landmarks: JSON.parse(JSON.stringify(sanitized.landmarks.slice(0, MAP_LIMITS.maxLandmarks))),
    monsterSpawns: JSON.parse(JSON.stringify(sanitized.monsterSpawns.slice(0, MAP_LIMITS.maxMonsterSpawns))),
    crystalCoords: JSON.parse(JSON.stringify(sanitized.crystalCoords.slice(0, MAP_LIMITS.maxCrystals))),
    treeCoords: JSON.parse(JSON.stringify(sanitized.treeCoords.slice(0, MAP_LIMITS.maxTrees))),
    rockCoords: JSON.parse(JSON.stringify(sanitized.rockCoords.slice(0, MAP_LIMITS.maxRocks))),
    updatedBy: uid,
    updatedAt: USE_REALTIME_DATABASE ? rtdbServerTimestamp() : serverTimestamp(),
  };
}

export async function publishWorldMapToFirebase(mapData: WorldMapData): Promise<WorldMapData> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('เฉพาะผู้ดูแลระบบที่ยืนยันอีเมลแล้วเท่านั้นที่สามารถอัปเดตแผนที่บน Firebase ได้');
  }

  const sanitized = sanitizeWorldMapData(mapData) ?? getFallbackWorldMap(ACTIVE_MAP_ID);
  const mapPath = `worldMaps/${sanitized.mapId}`;
  const payload = buildStrictMapPayload(sanitized, user.uid);

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      await rtdbSet(rtdbRef(rtdb, mapPath), payload);
    } else {
      await setDoc(doc(db, 'worldMaps', sanitized.mapId), payload);
    }
    writeCachedMap(sanitized);
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, mapPath);
  }
}

export async function publishAllWorldMapsToFirebase(): Promise<WorldMapData[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('เฉพาะผู้ดูแลระบบที่ยืนยันอีเมลแล้วเท่านั้นที่สามารถซิงค์แผนที่ทั้ง 5 แมพขึ้น Firebase ได้');
  }

  const results: WorldMapData[] = [];
  for (const mapDef of ALL_DEFAULT_MAPS) {
    const published = await publishWorldMapToFirebase(mapDef);
    results.push(published);
  }
  return results;
}

function sanitizeDisplayName(
  name: string | null | undefined,
  email?: string | null,
  allowGmOverride?: boolean,
): string {
  const allowGm = allowGmOverride ?? isSuperGmEmail(email ?? auth.currentUser?.email);
  const emailLocal = email?.split('@')[0];
  const safeEmailFallback = sanitizeSafeCharacterName(emailLocal, 'อัศวินแห่งเอเธอร์', 48, { allowGm });
  return sanitizeSafeCharacterName(name, safeEmailFallback, 48, { allowGm });
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeYaw(yaw: number): number {
  if (!Number.isFinite(yaw)) return Math.PI;
  let wrapped = (yaw + Math.PI) % (Math.PI * 2);
  if (wrapped < 0) wrapped += Math.PI * 2;
  return round2(wrapped - Math.PI);
}

function clampCoord(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return round2(Math.min(max, Math.max(min, n)));
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const LEGACY_TIER_ALIAS: ReadonlyArray<{ legacy: string; tier: ArmorSetTier }> = [
  { legacy: 'starter', tier: 'lv1' },
  { legacy: 'kings1', tier: 'lv20' },
  { legacy: 'kings2', tier: 'lv30' },
];

function sanitizeSetCounts(raw: Record<string, unknown>): Record<ArmorSetTier, number> {
  const out: Record<ArmorSetTier, number> = {
    lv1: Math.min(999, Math.max(1, Math.round(typeof raw.starterSets === 'number' ? raw.starterSets : DEFAULT_INVENTORY.setCounts.lv1))),
    lv10: 0,
    lv20: Math.min(999, Math.max(0, Math.round(typeof raw.kings1Sets === 'number' ? raw.kings1Sets : 0))),
    lv30: Math.min(999, Math.max(0, Math.round(typeof raw.kings2Sets === 'number' ? raw.kings2Sets : 0))),
    lv40: 0,
    lv50: 0,
    lv75: 0,
  };
  const src = raw.setCounts && typeof raw.setCounts === 'object' ? (raw.setCounts as Record<string, unknown>) : null;
  if (src) {
    for (const tier of ARMOR_SET_ORDER) {
      const val = src[tier];
      if (typeof val === 'number' && Number.isFinite(val)) {
        out[tier] = Math.min(999, Math.max(tier === 'lv1' ? 1 : 0, Math.round(val)));
      }
    }
  }
  return out;
}

function sanitizePieceCounts(
  raw: unknown,
  setCounts: Record<ArmorSetTier, number>,
  characterClass: CharacterClass = 'knight',
): GearPieceCounts {
  const out = createInitialPieceCounts(1, characterClass);
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const primaryWeapon =
    characterClass === 'elf'
      ? 'bow'
      : characterClass === 'mage'
        ? 'orb'
        : characterClass === 'assassin'
          ? 'dagger'
          : 'sword';

  for (const tier of ARMOR_SET_ORDER) {
    const alias = LEGACY_TIER_ALIAS.find((a) => a.tier === tier);
    const tierRawObj =
      src[tier] && typeof src[tier] === 'object'
        ? (src[tier] as Record<string, unknown>)
        : alias && src[alias.legacy] && typeof src[alias.legacy] === 'object'
          ? (src[alias.legacy] as Record<string, unknown>)
          : null;
    for (const piece of GEAR_PIECE_ORDER) {
      const val = tierRawObj?.[piece];
      const minWeapon = tier === 'lv1' && piece === primaryWeapon ? 1 : 0;
      if (typeof val === 'number' && Number.isFinite(val)) {
        out[tier][piece] = Math.min(999, Math.max(minWeapon, Math.round(val)));
      } else {
        const isOtherWeapon =
          (piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger') &&
          piece !== primaryWeapon;
        out[tier][piece] = isOtherWeapon
          ? 0
          : Math.min(999, Math.max(minWeapon, setCounts[tier] ?? 0));
      }
    }
  }
  return out;
}

function sanitizeUpgradeLevels(raw: unknown): GearUpgradeLevels {
  const out = createInitialUpgradeLevels();
  if (!raw || typeof raw !== 'object') return out;
  const src = raw as Record<string, unknown>;
  for (const tier of ARMOR_SET_ORDER) {
    const alias = LEGACY_TIER_ALIAS.find((a) => a.tier === tier);
    const tierRaw =
      src[tier] && typeof src[tier] === 'object'
        ? (src[tier] as Record<string, unknown>)
        : alias && src[alias.legacy] && typeof src[alias.legacy] === 'object'
          ? (src[alias.legacy] as Record<string, unknown>)
          : null;
    if (!tierRaw) continue;
    for (const piece of GEAR_PIECE_ORDER) {
      out[tier][piece] = clampUpgradeLevel(tierRaw[piece]);
    }
  }
  return out;
}

function sanitizeEquippedGear(
  raw: unknown,
  pieceCounts: GearPieceCounts,
  level: number,
  legacySet: ArmorSetTier,
  characterClass: CharacterClass = 'knight',
): EquippedGearMap {
  const out: EquippedGearMap = createStarterEquippedGear(characterClass);
  if (raw && typeof raw === 'object') {
    const src = raw as Record<string, unknown>;
    for (const piece of GEAR_PIECE_ORDER) {
      const candidate = normalizeGearSlotTier(src[piece], 'none');
      if (candidate === 'none') {
        // Every piece — including weapons — can be freely unequipped
        out[piece] = 'none';
      } else if (
        (pieceCounts[candidate]?.[piece] ?? 0) > 0 &&
        level >= ARMOR_SET_DEFS[candidate].requiredLevel
      ) {
        out[piece] = candidate;
      } else {
        out[piece] = 'none';
      }
    }
    return out;
  }

  if (legacySet !== 'lv1' && level >= ARMOR_SET_DEFS[legacySet].requiredLevel) {
    for (const piece of GEAR_PIECE_ORDER) {
      if ((pieceCounts[legacySet]?.[piece] ?? 0) > 0) {
        out[piece] = legacySet;
      }
    }
  }
  return out;
}

const VALID_CLAIMED_REWARD_LEVELS = new Set([
  ...LEVEL_MILESTONE_REWARDS.map((r) => r.level),
  STARTER_TIMED_WEAPON_REWARD_ID,
]);

function sanitizeClaimedLevelRewards(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const val of raw) {
    const n = Math.round(Number(val));
    if (VALID_CLAIMED_REWARD_LEVELS.has(n)) {
      seen.add(n);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function getDefaultLearnedSkillsForClass(characterClass: CharacterClass): string[] {
  if (characterClass === 'elf') return ['elf_bow_1'];
  if (characterClass === 'mage') return ['mage_orb_1'];
  if (characterClass === 'assassin') return ['assassin_dagger_1'];
  return ['knight_ds_1'];
}

export function sanitizeCharacterClass(raw: unknown): CharacterClass {
  if (raw === 'elf') return 'elf';
  if (raw === 'mage') return 'mage';
  if (raw === 'assassin') return 'assassin';
  return 'knight';
}

export function sanitizeLearnedSkills(raw: unknown, characterClass: CharacterClass): string[] {
  const starter =
    characterClass === 'elf'
      ? 'elf_bow_1'
      : characterClass === 'mage'
        ? 'mage_orb_1'
        : characterClass === 'assassin'
          ? 'assassin_dagger_1'
          : 'knight_ds_1';
  const out = new Set<string>([starter]);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && item.length >= 1 && item.length <= 48 && out.size < 64) {
        out.add(item);
      }
    }
  }
  return Array.from(out);
}

function sanitizeSlotId(raw: unknown): CharacterSlotId | undefined {
  if (typeof raw !== 'string') return undefined;
  return (CHARACTER_SLOT_IDS as readonly string[]).includes(raw) ? (raw as CharacterSlotId) : undefined;
}

function sanitizeGuildIdField(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 128);
  return trimmed && MAP_ID_PATTERN.test(trimmed) ? trimmed : '';
}

function sanitizeGuildNameField(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 48);
}

function sanitizeGuildRoleField(raw: unknown): 'none' | GuildRole {
  if (raw === 'leader' || raw === 'vice_leader' || raw === 'member') {
    return raw;
  }
  return 'none';
}

export function parsePlayerSaveDoc(
  userId: string,
  raw: Record<string, unknown>,
  fallbackName: string,
  allowGm = false,
): PlayerSaveData {
  const rawMapId =
    typeof raw.lastMapId === 'string' && MAP_ID_PATTERN.test(raw.lastMapId)
      ? raw.lastMapId.slice(0, MAP_LIMITS.maxIdLength)
      : ACTIVE_MAP_ID;
  const fallbackMap = getFallbackWorldMap(rawMapId);
  const maxCoord = Math.max(20, fallbackMap.playableRadius - 3);
  const rawHp = typeof raw.playerHp === 'number' ? raw.playerHp : Number(raw.playerHp);
  const parsedHp = Number.isFinite(rawHp) ? Math.min(500000, Math.max(0, Math.round(rawHp))) : 120;

  const characterClass = sanitizeCharacterClass(raw.characterClass);
  const slotId = sanitizeSlotId(raw.slotId);
  const learnedSkills = sanitizeLearnedSkills(raw.learnedSkills, characterClass);

  const level = Math.min(MAX_PLAYER_LEVEL, Math.max(1, Math.round(Number(raw.level) || 1)));
  const setCounts = sanitizeSetCounts(raw);
  const rawPieceCounts = sanitizePieceCounts(raw.pieceCounts, setCounts, characterClass);
  const rawUpgradeLevels = sanitizeUpgradeLevels(raw.gearUpgradeLevels);
  const rawSpecialOptions = sanitizeGearSpecialOptions(raw.gearSpecialOptions);
  const allocatedStats = sanitizeAllocatedStats(raw.allocatedStats, level);
  const candidateSet = normalizeArmorSetTier(raw.equippedSet, 'lv1');
  const ownsCandidate =
    (setCounts[candidateSet] ?? 0) > 0 && level >= ARMOR_SET_DEFS[candidateSet].requiredLevel;
  const legacyEquippedSet = ownsCandidate ? candidateSet : 'lv1';
  const equippedGear = sanitizeEquippedGear(
    raw.equippedGear,
    rawPieceCounts,
    level,
    legacyEquippedSet,
    characterClass,
  );
  const reconciledGear = reconcileGearInventory({
    pieceCounts: rawPieceCounts,
    gearUpgradeLevels: rawUpgradeLevels,
    gearSpecialOptions: rawSpecialOptions,
    equippedGear,
    rawGearItems: raw.gearItems,
    rawEquippedGearIds: raw.equippedGearIds,
    characterClass,
  });
  const pieceCounts = reconciledGear.pieceCounts;
  const gearUpgradeLevels = reconciledGear.gearUpgradeLevels;
  const gearSpecialOptions = reconciledGear.gearSpecialOptions;
  const gearItems = reconciledGear.gearItems;
  const equippedGearIds = reconciledGear.equippedGearIds;
  const equippedSet = getDominantArmorTier(equippedGear);
  const transformUnlocked = typeof raw.transformUnlocked === 'boolean' ? raw.transformUnlocked : false;
  const rawQuestStatus = raw.transformQuestStatus;
  const transformQuestStatus =
    transformUnlocked || rawQuestStatus === 'completed'
      ? 'completed'
      : rawQuestStatus === 'active'
        ? 'active'
        : 'not_started';
  const transformQuestKills =
    transformQuestStatus === 'completed'
      ? 50
      : Math.min(50, Math.max(0, Math.round(Number(raw.transformQuestKills) || 0)));

  const isTransformed = transformUnlocked && typeof raw.isTransformed === 'boolean' ? raw.isTransformed : false;
  const rawRemainingSec =
    typeof raw.transformRemainingSec === 'number' && Number.isFinite(raw.transformRemainingSec)
      ? Math.min(TRANSFORM_DURATION_SECONDS, Math.max(0, Math.round(raw.transformRemainingSec)))
      : isTransformed
        ? TRANSFORM_DURATION_SECONDS
        : 0;
  const activeTransform = transformUnlocked && isTransformed && rawRemainingSec > 0;
  const rawCooldownSec =
    typeof raw.transformCooldownSec === 'number' && Number.isFinite(raw.transformCooldownSec)
      ? Math.min(TRANSFORM_COOLDOWN_SECONDS, Math.max(0, Math.round(raw.transformCooldownSec)))
      : 0;
  const transformCooldownSec = activeTransform ? 0 : rawCooldownSec;

  const characterNameLocked = typeof raw.characterNameLocked === 'boolean' ? raw.characterNameLocked : false;
  const rawDisplayName = typeof raw.displayName === 'string' ? raw.displayName : '';
  const resolvedDisplayName =
    characterNameLocked && rawDisplayName.length >= 1 && rawDisplayName.length <= 48
      ? rawDisplayName
      : sanitizeSafeCharacterName(
          rawDisplayName || undefined,
          fallbackName || 'อัศวินแห่งเอเธอร์',
          48,
          { allowGm },
        );

  return {
    userId,
    ...(slotId ? { slotId } : {}),
    characterClass,
    displayName: resolvedDisplayName,
    level,
    exp: Math.min(10000000, Math.max(0, Math.round(Number(raw.exp) || 0))),
    monstersSlain: Math.min(10000000, Math.max(0, Math.round(Number(raw.monstersSlain) || 0))),
    bossesSlain: Math.min(10000000, Math.max(0, Math.round(Number(raw.bossesSlain) || 0))),
    manaHits: Math.min(10000000, Math.max(0, Math.round(Number(raw.manaHits) || 0))),
    highestDamage: Math.min(10000000, Math.max(0, Math.round(Number(raw.highestDamage) || 0))),
    gold: Math.min(MAX_GOLD, Math.max(0, Math.round(typeof raw.gold === 'number' ? raw.gold : DEFAULT_INVENTORY.gold))),
    cash: Math.min(100_000_000, Math.max(0, Math.round(typeof raw.cash === 'number' ? raw.cash : 0))),
    cashPotions: sanitizeCashPotionsRecord(raw.cashPotions),
    utilityScrolls: sanitizeUtilityScrollsRecord(raw.utilityScrolls),
    savedLocations: sanitizeSavedLocations(raw.savedLocations),
    sealedOptionScrolls: sanitizeSealedOptionScrolls(raw.sealedOptionScrolls),
    hpPotions: Math.min(999, Math.max(0, Math.round(typeof raw.hpPotions === 'number' ? raw.hpPotions : DEFAULT_INVENTORY.hpPotions))),
    expPotions: Math.min(999, Math.max(0, Math.round(typeof raw.expPotions === 'number' ? raw.expPotions : 0))),
    divineElixirs: Math.min(999, Math.max(0, Math.round(typeof raw.divineElixirs === 'number' ? raw.divineElixirs : DEFAULT_INVENTORY.divineElixirs))),
    warpScrolls: Math.min(999, Math.max(0, Math.round(typeof raw.warpScrolls === 'number' ? raw.warpScrolls : DEFAULT_INVENTORY.warpScrolls))),
    transformScrolls: Math.min(
      9999,
      Math.max(0, Math.round(typeof raw.transformScrolls === 'number' ? raw.transformScrolls : DEFAULT_INVENTORY.transformScrolls)),
    ),
    dungeonTickets: Math.min(999, Math.max(0, Math.round(typeof raw.dungeonTickets === 'number' ? raw.dungeonTickets : 0))),
    manaShards: Math.min(9999, Math.max(0, Math.round(typeof raw.manaShards === 'number' ? raw.manaShards : 0))),
    ancientKeys: Math.min(9999, Math.max(0, Math.round(typeof raw.ancientKeys === 'number' ? raw.ancientKeys : 0))),
    magicScrolls: Math.min(9999, Math.max(0, Math.round(typeof raw.magicScrolls === 'number' ? raw.magicScrolls : 0))),
    beastTrophies: Math.min(9999, Math.max(0, Math.round(typeof raw.beastTrophies === 'number' ? raw.beastTrophies : 0))),
    bossCores: Math.min(999, Math.max(0, Math.round(typeof raw.bossCores === 'number' ? raw.bossCores : 0))),
    crystalSeals: Math.min(9999999, Math.max(0, Math.round(typeof raw.crystalSeals === 'number' ? raw.crystalSeals : 0))),
    upgradeStonesNormal: Math.min(99999, Math.max(0, Math.round(typeof raw.upgradeStonesNormal === 'number' ? raw.upgradeStonesNormal : 0))),
    upgradeStonesHigh: Math.min(99999, Math.max(0, Math.round(typeof raw.upgradeStonesHigh === 'number' ? raw.upgradeStonesHigh : 0))),
    upgradeStonesSuper: Math.min(99999, Math.max(0, Math.round(typeof raw.upgradeStonesSuper === 'number' ? raw.upgradeStonesSuper : 0))),
    miningGloves: Math.min(999, Math.max(0, Math.round(typeof raw.miningGloves === 'number' ? raw.miningGloves : 0))),
    miningGloveDurability: Math.min(100, Math.max(0, Math.round(typeof raw.miningGloveDurability === 'number' ? raw.miningGloveDurability : 0))),
    setCounts,
    starterSets: setCounts.lv1,
    kings1Sets: setCounts.lv20,
    kings2Sets: setCounts.lv30,
    pieceCounts,
    gearUpgradeLevels,
    gearSpecialOptions,
    gearItems,
    equippedGearIds,
    allocatedStats,
    equippedSet,
    equippedGear,
    armorEquipped: typeof raw.armorEquipped === 'boolean' ? raw.armorEquipped : true,
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
    isTransformed: activeTransform,
    transformRemainingSec: activeTransform ? rawRemainingSec : 0,
    transformCooldownSec,
    activeBuffs: sanitizeSavedActiveBuffs(raw.activeBuffs, characterClass),
    transformUnlocked,
    transformQuestStatus,
    transformQuestKills,
    characterNameLocked,
    ...(raw.guildId !== undefined ? { guildId: sanitizeGuildIdField(raw.guildId) } : {}),
    ...(raw.guildName !== undefined ? { guildName: sanitizeGuildNameField(raw.guildName) } : {}),
    ...(raw.guildRole !== undefined ? { guildRole: sanitizeGuildRoleField(raw.guildRole) } : {}),
    claimedLevelRewards: sanitizeClaimedLevelRewards(raw.claimedLevelRewards),
    learnedSkills,
    preferences: sanitizePlayerPreferences(raw.preferences, userId, slotId ?? ''),
    lastMapId: fallbackMap.mapId,
    lastPosX: clampCoord(raw.lastPosX, fallbackMap.playerSpawn.x, -maxCoord, maxCoord),
    lastPosY: clampCoord(raw.lastPosY, 0, -120, 120),
    lastPosZ: clampCoord(raw.lastPosZ, fallbackMap.playerSpawn.z, -maxCoord, maxCoord),
    lastYaw: Number.isFinite(Number(raw.lastYaw))
      ? normalizeYaw(Number(raw.lastYaw))
      : round2(fallbackMap.playerSpawn.yaw),
    playerHp: parsedHp,
    saveRevision:
      typeof raw.saveRevision === 'number' && Number.isFinite(raw.saveRevision)
        ? Math.min(1_000_000_000, Math.max(0, Math.floor(raw.saveRevision)))
        : 0,
    ...(typeof raw.lastTradeId === 'string' && MAP_ID_PATTERN.test(raw.lastTradeId)
      ? { lastTradeId: raw.lastTradeId }
      : {}),
  };
}

export function computePlayerSaveDigest(snap: PlayerSaveData): string {
  const gearDigest = JSON.stringify(snap.equippedGear ?? {});
  const setsDigest = JSON.stringify(snap.setCounts ?? {});
  const piecesDigest = JSON.stringify(snap.pieceCounts ?? {});
  const upgradesDigest = JSON.stringify(snap.gearUpgradeLevels ?? {});
  const optionsDigest = JSON.stringify(snap.gearSpecialOptions ?? {});
  const gearItemsDigest = JSON.stringify(snap.gearItems ?? []);
  const equippedIdsDigest = JSON.stringify(snap.equippedGearIds ?? {});
  const allocDigest = JSON.stringify(snap.allocatedStats ?? DEFAULT_ALLOCATED_STATS);
  const prefsDigest = JSON.stringify(snap.preferences ?? {});
  const rewardsDigest = JSON.stringify(snap.claimedLevelRewards ?? []);
  const skillsDigest = JSON.stringify(snap.learnedSkills ?? []);
  const cashPotionsDigest = Object.entries(snap.cashPotions ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}:${v}`).join(',');
  const utilityScrollsDigest = Object.entries(snap.utilityScrolls ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}:${v}`).join(',');
  const savedLocationsDigest = JSON.stringify(snap.savedLocations ?? []);
  const sealedScrollsDigest = JSON.stringify(snap.sealedOptionScrolls ?? []);
  const activeBuffsDigest = getActiveBuffsSignature(snap.activeBuffs);
  return `${snap.slotId ?? ''}|${snap.characterClass}|${snap.displayName}|${snap.characterNameLocked ? 1 : 0}|${snap.guildId ?? ''}|${snap.guildName ?? ''}|${snap.guildRole ?? 'none'}|${snap.level}|${snap.exp}|${snap.monstersSlain}|${snap.bossesSlain}|${snap.manaHits}|${snap.highestDamage}|${snap.gold}|${snap.cash ?? 0}|${cashPotionsDigest}|${utilityScrollsDigest}|${savedLocationsDigest}|${sealedScrollsDigest}|${snap.hpPotions}|${snap.expPotions}|${snap.divineElixirs}|${snap.warpScrolls}|${snap.transformScrolls ?? 0}|${snap.dungeonTickets ?? 0}|${snap.transformRemainingSec ?? 0}|${snap.transformCooldownSec ?? 0}|${activeBuffsDigest}|${snap.transformUnlocked ? 1 : 0}|${snap.transformQuestStatus ?? 'not_started'}|${snap.transformQuestKills ?? 0}|${rewardsDigest}|${skillsDigest}|${snap.manaShards}|${snap.ancientKeys}|${snap.magicScrolls}|${snap.beastTrophies}|${snap.bossCores}|${snap.crystalSeals}|${snap.upgradeStonesNormal}|${snap.upgradeStonesHigh}|${snap.upgradeStonesSuper}|${snap.miningGloves}|${snap.miningGloveDurability}|${setsDigest}|${snap.equippedSet}|${snap.armorEquipped}|${snap.weaponMode}|${snap.isTransformed ? 1 : 0}|${prefsDigest}|${gearDigest}|${piecesDigest}|${upgradesDigest}|${optionsDigest}|${gearItemsDigest}|${equippedIdsDigest}|${allocDigest}|${snap.lastMapId}|${snap.lastPosX}|${snap.lastPosY ?? 0}|${snap.lastPosZ}|${snap.lastYaw}|${snap.playerHp}`;
}

export const CHARACTER_RESET_EPOCH = 3;

const LOCAL_SAVE_PREFIX = 'aetherknight_player_save_v1_';
const GUEST_UID_KEY = 'aetherknight_guest_uid_v1';
const GUEST_NAME_KEY = 'aetherknight_guest_name_v1';
const SEASON_WIPE_STORY_MARKER = 'aetherknight_season_wipe_v3_done';
const FRESH_RESET_EPOCH_STORAGE_PREFIX = 'aetherknight_fresh_reset_epoch_v3_';
const STORY_QUEST_PREFIX = 'aetherknight_story_v1_';
const SOCIAL_STORAGE_PREFIX = 'aetherknight_social_';

function hasLocalFreshResetEpoch(uid: string): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return window.localStorage.getItem(`${FRESH_RESET_EPOCH_STORAGE_PREFIX}${uid}`) === String(CHARACTER_RESET_EPOCH);
  } catch {
    return false;
  }
}

function markLocalFreshResetEpoch(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${FRESH_RESET_EPOCH_STORAGE_PREFIX}${uid}`, String(CHARACTER_RESET_EPOCH));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAllAccountLocalStorageCaches(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  clearCachedRemoteAccountBlob(uid);
  for (const key of Array.from(lastSyncedServerData.keys())) {
    if (key.startsWith(`${uid}:`)) {
      lastSyncedServerData.delete(key);
    }
  }
  const storages: Array<Storage | undefined> = [window.localStorage, window.sessionStorage];
  const uidPrefixes = [
    `${LOCAL_SAVE_PREFIX}${uid}`,
    `aetherknight_save_${uid}_`,
    `aetherknight_recovery_v1_${uid}_`,
    `${STORY_QUEST_PREFIX}${uid}__`,
    `${SOCIAL_STORAGE_PREFIX}${uid}`,
  ];
  for (const storage of storages) {
    if (!storage) continue;
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (!k) continue;
        if (k === GUEST_UID_KEY || k === GUEST_NAME_KEY || k.startsWith(SOCIAL_STORAGE_PREFIX)) {
          keysToRemove.push(k);
          continue;
        }
        if (uidPrefixes.some((prefix) => k.startsWith(prefix))) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        storage.removeItem(k);
      }
      const rawPending = storage.getItem(PENDING_SYNC_STORAGE_KEY);
      if (rawPending) {
        try {
          const parsed = JSON.parse(rawPending) as unknown;
          if (Array.isArray(parsed)) {
            const kept = parsed.filter(
              (entry) =>
                typeof entry === 'object' &&
                entry !== null &&
                (entry as { uid?: unknown }).uid !== uid,
            );
            if (kept.length > 0) {
              storage.setItem(PENDING_SYNC_STORAGE_KEY, JSON.stringify(kept));
            } else {
              storage.removeItem(PENDING_SYNC_STORAGE_KEY);
            }
          } else {
            storage.removeItem(PENDING_SYNC_STORAGE_KEY);
          }
        } catch {
          storage.removeItem(PENDING_SYNC_STORAGE_KEY);
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }
}

export function isGmAccountEmail(email: string | null | undefined): boolean {
  return isSuperGmEmail(email) || isAdminEmail(email);
}

function isCurrentClientGm(): boolean {
  return isGmAccountEmail(auth.currentUser?.email);
}

function clearLegacyKeysFromStorage(
  storage: Storage | undefined,
  preserveGmUid?: string | null,
  purgeStoryQuests = false,
): void {
  if (!storage) return;
  const legacyPrefixes = [
    LOCAL_SAVE_PREFIX,
    'aetherknight_save_',
    'aetherknight_account_cash_v1_',
    'aetherknight_recovery_v1_',
    SOCIAL_STORAGE_PREFIX,
    'ak_player_save',
    'ak_save_',
    'ak_character',
    'aetherknight_character',
  ];
  const exactLegacyKeys = new Set([
    GUEST_UID_KEY,
    GUEST_NAME_KEY,
    'aetherknight_pending_sync',
  ]);

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k) continue;

      if (exactLegacyKeys.has(k)) {
        if (k === 'aetherknight_pending_sync' && preserveGmUid) {
          try {
            const raw = storage.getItem(k);
            if (raw) {
              const parsed = JSON.parse(raw) as unknown;
              if (Array.isArray(parsed)) {
                const gmOnly = parsed.filter(
                  (entry) =>
                    typeof entry === 'object' &&
                    entry !== null &&
                    (entry as { uid?: unknown }).uid === preserveGmUid,
                );
                if (gmOnly.length > 0) {
                  storage.setItem(k, JSON.stringify(gmOnly));
                } else {
                  keysToRemove.push(k);
                }
              } else {
                keysToRemove.push(k);
              }
            }
          } catch {
            keysToRemove.push(k);
          }
        } else {
          keysToRemove.push(k);
        }
        continue;
      }

      if (purgeStoryQuests && k.startsWith(STORY_QUEST_PREFIX)) {
        if (preserveGmUid && k.startsWith(`${STORY_QUEST_PREFIX}${preserveGmUid}__`)) {
          continue;
        }
        keysToRemove.push(k);
        continue;
      }

      const matchedPrefix = legacyPrefixes.find((prefix) => k.startsWith(prefix));
      if (!matchedPrefix) continue;

      if (
        preserveGmUid &&
        (k.startsWith(`${matchedPrefix}${preserveGmUid}_`) ||
          k === `${matchedPrefix}${preserveGmUid}`)
      ) {
        continue;
      }
      keysToRemove.push(k);
    }
    for (const k of keysToRemove) {
      storage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function clearStoryQuestsForMissingSlots(
  uid: string,
  slots: CharacterSlotsMap,
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    const uidPrefix = `${STORY_QUEST_PREFIX}${uid}__`;
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(uidPrefix)) continue;
      const missingSlot = CHARACTER_SLOT_IDS.find(
        (slotId) => !slots[slotId] && k.startsWith(`${uidPrefix}${slotId}__`),
      );
      if (missingSlot) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

export function purgeLegacyPlayerStorageCaches(preserveGmUid?: string | null): void {
  if (typeof window === 'undefined') return;
  let purgeStoryQuests = false;
  try {
    if (window.localStorage.getItem(SEASON_WIPE_STORY_MARKER) !== '1') {
      purgeStoryQuests = true;
      window.localStorage.setItem(SEASON_WIPE_STORY_MARKER, '1');
    }
  } catch {
    // Ignore storage access errors
  }
  clearLegacyKeysFromStorage(window.localStorage, preserveGmUid, purgeStoryQuests);
  clearLegacyKeysFromStorage(window.sessionStorage, preserveGmUid, purgeStoryQuests);
}

export function getOrCreateGuestProfile(): { uid: string; displayName: string } {
  if (!isCurrentClientGm()) {
    return { uid: 'knight_local', displayName: 'อัศวินแห่งเอเธอร์' };
  }
  let uid = 'knight_local';
  let displayName = 'อัศวินแห่งเอเธอร์';
  try {
    const existingUid = window.localStorage.getItem(GUEST_UID_KEY);
    if (existingUid && MAP_ID_PATTERN.test(existingUid)) {
      uid = existingUid;
    } else {
      uid = `knight_${Math.random().toString(36).slice(2, 8)}`;
      window.localStorage.setItem(GUEST_UID_KEY, uid);
    }
    const existingName = window.localStorage.getItem(GUEST_NAME_KEY);
    if (existingName && existingName.trim()) {
      displayName = existingName.trim().slice(0, 48);
    } else {
      displayName = `Knight-${uid.slice(-4).toUpperCase()}`;
      window.localStorage.setItem(GUEST_NAME_KEY, displayName);
    }
  } catch {
    // Fallback for restricted storage environments
  }
  return { uid, displayName };
}

export function buildInitialGuestSave(
  uid: string,
  preferredDisplayName?: string,
  characterClass: CharacterClass = 'knight',
  slotId?: CharacterSlotId,
): PlayerSaveData {
  const fallbackName = (preferredDisplayName?.trim() || 'Knight').slice(0, 48);
  const starterMap = getFallbackWorldMap(ACTIVE_MAP_ID);
  const starterPieceCounts = createInitialPieceCounts(1, characterClass);
  const primaryWeapon = getClassPrimaryWeaponSlot(characterClass);
  starterPieceCounts.lv1[primaryWeapon] = 2;
  return {
    userId: uid,
    ...(slotId ? { slotId } : {}),
    characterClass,
    displayName: fallbackName,
    level: 1,
    exp: 0,
    monstersSlain: 0,
    bossesSlain: 0,
    manaHits: 0,
    highestDamage: 0,
    gold: DEFAULT_INVENTORY.gold,
    cash: 0,
    cashPotions: { ...DEFAULT_INVENTORY.cashPotions },
    utilityScrolls: sanitizeUtilityScrollsRecord(DEFAULT_INVENTORY.utilityScrolls),
    savedLocations: [],
    sealedOptionScrolls: [],
    hpPotions: DEFAULT_INVENTORY.hpPotions,
    expPotions: 0,
    divineElixirs: DEFAULT_INVENTORY.divineElixirs,
    warpScrolls: DEFAULT_INVENTORY.warpScrolls,
    transformScrolls: DEFAULT_INVENTORY.transformScrolls,
    dungeonTickets: 0,
    manaShards: 0,
    ancientKeys: 0,
    magicScrolls: 0,
    beastTrophies: 0,
    bossCores: 0,
    crystalSeals: 0,
    upgradeStonesNormal: 0,
    upgradeStonesHigh: 0,
    upgradeStonesSuper: 0,
    miningGloves: 0,
    miningGloveDurability: 0,
    setCounts: { ...DEFAULT_INVENTORY.setCounts },
    starterSets: DEFAULT_INVENTORY.setCounts.lv1,
    kings1Sets: 0,
    kings2Sets: 0,
    pieceCounts: starterPieceCounts,
    gearUpgradeLevels: createInitialUpgradeLevels(),
    gearSpecialOptions: {},
    ...createInitialGearItems(characterClass),
    allocatedStats: { ...DEFAULT_ALLOCATED_STATS },
    equippedSet: 'lv1',
    equippedGear: createStarterEquippedGear(characterClass),
    armorEquipped: true,
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
    isTransformed: false,
    transformRemainingSec: 0,
    transformCooldownSec: 0,
    activeBuffs: {},
    transformUnlocked: false,
    transformQuestStatus: 'not_started',
    transformQuestKills: 0,
    characterNameLocked: false,
    guildId: '',
    guildName: '',
    guildRole: 'none',
    claimedLevelRewards: [STARTER_TIMED_WEAPON_REWARD_ID],
    learnedSkills: getDefaultLearnedSkillsForClass(characterClass),
    preferences: sanitizePlayerPreferences(null, uid),
    lastMapId: starterMap.mapId,
    lastPosX: starterMap.playerSpawn.x,
    lastPosY: 0,
    lastPosZ: starterMap.playerSpawn.z,
    lastYaw: normalizeYaw(starterMap.playerSpawn.yaw),
    playerHp: 120,
    saveRevision: 0,
  };
}

export function getLocalPlayerSaveById(
  uid: string,
  preferredDisplayName?: string,
  allowGm = false,
): PlayerSaveData {
  const fallbackName = (preferredDisplayName?.trim() || 'Knight').slice(0, 48);
  if (!allowGm && !isCurrentClientGm()) {
    return buildInitialGuestSave(uid, fallbackName);
  }
  try {
    const raw = window.localStorage.getItem(`${LOCAL_SAVE_PREFIX}${uid}`);
    if (raw) {
      return parsePlayerSaveDoc(uid, JSON.parse(raw) as Record<string, unknown>, fallbackName, allowGm);
    }
  } catch {
    // Ignore malformed local save
  }
  return buildInitialGuestSave(uid, fallbackName);
}

export function saveLocalPlayerProgress(save: PlayerSaveData): PlayerSaveData {
  const allowGm = isSuperGmEmail(auth.currentUser?.email);
  const normalized = parsePlayerSaveDoc(
    save.userId,
    save as unknown as Record<string, unknown>,
    save.displayName || 'Knight',
    allowGm,
  );
  writeLocalPlayerSave(normalized);
  return normalized;
}

export function buildInitialPlayerSave(user: User, preferredDisplayName?: string): PlayerSaveData {
  const uid = user.uid;
  const allowGm = isSuperGmEmail(user.email);
  const fallbackName = sanitizeDisplayName(preferredDisplayName?.trim() || user.displayName, user.email, allowGm);
  return buildInitialGuestSave(uid, fallbackName);
}

export function writeLocalPlayerSave(save: PlayerSaveData): void {
  if (!isCurrentClientGm()) {
    try {
      window.localStorage.removeItem(`${LOCAL_SAVE_PREFIX}${save.userId}`);
    } catch {
      // Ignore storage errors
    }
    return;
  }
  try {
    window.localStorage.setItem(`${LOCAL_SAVE_PREFIX}${save.userId}`, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLocalOrInitialPlayerSave(user: User, preferredDisplayName?: string): PlayerSaveData {
  const uid = user.uid;
  const allowGm = isSuperGmEmail(user.email);
  const fallbackName = sanitizeDisplayName(preferredDisplayName?.trim() || user.displayName, user.email, allowGm);
  return getLocalPlayerSaveById(uid, fallbackName, allowGm || isGmAccountEmail(user.email));
}

const inFlightInitialSaves = new Map<string, Promise<PlayerSaveData>>();

export async function ensureInitialPlayerSave(user: User, preferredDisplayName?: string): Promise<PlayerSaveData> {
  const uid = user.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }
  const existingPromise = inFlightInitialSaves.get(uid);
  if (existingPromise && !preferredDisplayName) {
    return existingPromise;
  }

  const run = (async (): Promise<PlayerSaveData> => {
    const savePath = `playerSaves/${uid}`;
    const allowGm = isSuperGmEmail(user.email);
    const pendingName = preferredDisplayName?.trim() || getPendingRegistrationName(false, user.email);
    const fallbackName = sanitizeDisplayName(pendingName || user.displayName, user.email, allowGm);
    const starterMap = getFallbackWorldMap(ACTIVE_MAP_ID);

    const useRtdb = USE_REALTIME_DATABASE && Boolean(rtdb);
    let existingExists = false;
    let rawData: Record<string, unknown> | null = null;

    try {
      if (useRtdb) {
        const snap = await rtdbGet(rtdbRef(rtdb!, savePath));
        existingExists = snap.exists();
        rawData = existingExists ? (snap.val() as Record<string, unknown>) : null;
      } else {
        const snap = await getDocFromServer(doc(db, 'playerSaves', uid));
        existingExists = snap.exists();
        rawData = existingExists ? (snap.data() as Record<string, unknown>) : null;
      }
    } catch {
      const localFallback = getLocalPlayerSaveById(uid, fallbackName, allowGm);
      writeLocalPlayerSave(localFallback);
      clearPendingRegistrationName(user.email);
      return localFallback;
    }

    if (existingExists && rawData) {
      const parsed = parsePlayerSaveDoc(uid, rawData, fallbackName, allowGm);
      // Upgrade legacy documents missing exact position/HP/inventory/equipment fields or new registration name
      const missingFields =
        typeof rawData.lastPosX !== 'number' ||
        typeof rawData.lastPosY !== 'number' ||
        typeof rawData.lastPosZ !== 'number' ||
        typeof rawData.playerHp !== 'number' ||
        typeof rawData.gold !== 'number' ||
        typeof rawData.hpPotions !== 'number' ||
        typeof rawData.expPotions !== 'number' ||
        typeof rawData.warpScrolls !== 'number' ||
        typeof rawData.transformScrolls !== 'number' ||
        typeof rawData.ancientKeys !== 'number' ||
        typeof rawData.magicScrolls !== 'number' ||
        typeof rawData.bossCores !== 'number' ||
        typeof rawData.crystalSeals !== 'number' ||
        typeof rawData.upgradeStonesNormal !== 'number' ||
        typeof rawData.upgradeStonesHigh !== 'number' ||
        typeof rawData.upgradeStonesSuper !== 'number' ||
        typeof rawData.miningGloves !== 'number' ||
        typeof rawData.miningGloveDurability !== 'number' ||
        typeof rawData.setCounts !== 'object' ||
        rawData.setCounts === null ||
        typeof rawData.pieceCounts !== 'object' ||
        rawData.pieceCounts === null ||
        typeof rawData.gearUpgradeLevels !== 'object' ||
        rawData.gearUpgradeLevels === null ||
        typeof rawData.equippedSet !== 'string' ||
        typeof rawData.equippedGear !== 'object' ||
        rawData.equippedGear === null ||
        typeof rawData.armorEquipped !== 'boolean' ||
        typeof rawData.weaponMode !== 'string' ||
        typeof rawData.isTransformed !== 'boolean' ||
        typeof rawData.transformRemainingSec !== 'number' ||
        typeof rawData.transformUnlocked !== 'boolean' ||
        typeof rawData.transformQuestStatus !== 'string' ||
        typeof rawData.transformQuestKills !== 'number' ||
        typeof rawData.characterNameLocked !== 'boolean' ||
        !Array.isArray(rawData.claimedLevelRewards) ||
        typeof rawData.preferences !== 'object' ||
        rawData.preferences === null;
      if (missingFields || (pendingName && !parsed.characterNameLocked && parsed.displayName !== fallbackName)) {
        const upgraded: PlayerSaveData = {
          ...parsed,
          displayName: pendingName && !parsed.characterNameLocked ? fallbackName : parsed.displayName,
          isTransformed: Boolean(parsed.isTransformed),
          transformRemainingSec: parsed.transformRemainingSec ?? 0,
          transformCooldownSec: parsed.transformCooldownSec ?? 0,
          transformUnlocked: Boolean(parsed.transformUnlocked),
          transformQuestStatus: parsed.transformQuestStatus ?? 'not_started',
          transformQuestKills: parsed.transformQuestKills ?? 0,
          characterNameLocked: Boolean(parsed.characterNameLocked || pendingName),
          claimedLevelRewards: parsed.claimedLevelRewards ?? [],
          preferences: sanitizePlayerPreferences(parsed.preferences, uid),
        };
        try {
          if (useRtdb) {
            await rtdbSet(rtdbRef(rtdb!, savePath), {
              ...upgraded,
              updatedAt: rtdbServerTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'playerSaves', uid), {
              ...upgraded,
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Ignore cloud sync failure
        }
        writeLocalPlayerSave(upgraded);
        clearPendingRegistrationName(user.email);
        return upgraded;
      }
      writeLocalPlayerSave(parsed);
      clearPendingRegistrationName(user.email);
      return parsed;
    }

    const initialPieceCounts = createInitialPieceCounts(1, 'knight');
    initialPieceCounts.lv1[getClassPrimaryWeaponSlot('knight')] = 2;
    const initial: PlayerSaveData = {
      userId: uid,
      characterClass: 'knight',
      displayName: fallbackName,
      level: 1,
      exp: 0,
      monstersSlain: 0,
      bossesSlain: 0,
      manaHits: 0,
      highestDamage: 0,
      gold: DEFAULT_INVENTORY.gold,
      hpPotions: DEFAULT_INVENTORY.hpPotions,
      expPotions: 0,
      divineElixirs: DEFAULT_INVENTORY.divineElixirs,
      warpScrolls: DEFAULT_INVENTORY.warpScrolls,
      transformScrolls: DEFAULT_INVENTORY.transformScrolls,
      manaShards: 0,
      ancientKeys: 0,
      magicScrolls: 0,
      beastTrophies: 0,
      bossCores: 0,
      crystalSeals: 0,
      upgradeStonesNormal: 0,
      upgradeStonesHigh: 0,
      upgradeStonesSuper: 0,
      miningGloves: 0,
      miningGloveDurability: 0,
      setCounts: { ...DEFAULT_INVENTORY.setCounts },
      starterSets: DEFAULT_INVENTORY.setCounts.lv1,
      kings1Sets: 0,
      kings2Sets: 0,
      pieceCounts: initialPieceCounts,
      gearUpgradeLevels: createInitialUpgradeLevels(),
      gearSpecialOptions: {},
      ...createInitialGearItems('knight'),
      allocatedStats: { ...DEFAULT_ALLOCATED_STATS },
      equippedSet: 'lv1',
      equippedGear: createStarterEquippedGear('knight'),
      armorEquipped: true,
      weaponMode: 'sword',
      isTransformed: false,
      transformRemainingSec: 0,
      transformCooldownSec: 0,
      activeBuffs: {},
      transformUnlocked: false,
      transformQuestStatus: 'not_started',
      transformQuestKills: 0,
      characterNameLocked: Boolean(pendingName),
      claimedLevelRewards: [STARTER_TIMED_WEAPON_REWARD_ID],
      learnedSkills: getDefaultLearnedSkillsForClass('knight'),
      preferences: sanitizePlayerPreferences(null, uid),
      lastMapId: starterMap.mapId,
      lastPosX: starterMap.playerSpawn.x,
      lastPosY: 0,
      lastPosZ: starterMap.playerSpawn.z,
      lastYaw: normalizeYaw(starterMap.playerSpawn.yaw),
      playerHp: 120,
    };
    try {
      if (useRtdb) {
        await rtdbSet(rtdbRef(rtdb!, savePath), {
          ...initial,
          updatedAt: rtdbServerTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'playerSaves', uid), {
          ...initial,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Ignore cloud sync failure
    }
    writeLocalPlayerSave(initial);
    clearPendingRegistrationName(user.email);
    return initial;
  })();

  inFlightInitialSaves.set(uid, run);
  try {
    return await run;
  } finally {
    if (inFlightInitialSaves.get(uid) === run) {
      inFlightInitialSaves.delete(uid);
    }
  }
}

export function subscribeToRtdbConnection(
  onStatusChange: (connected: boolean) => void,
): Unsubscribe {
  if (!USE_REALTIME_DATABASE || !rtdb) {
    onStatusChange(false);
    return () => {};
  }
  return rtdbOnValue(
    rtdbRef(rtdb, '.info/connected'),
    (snap) => {
      onStatusChange(Boolean(snap.val()));
    },
    () => {
      onStatusChange(false);
    },
  );
}

export function subscribeToPlayerSave(
  user: User,
  onSaveUpdate: (save: PlayerSaveData) => void,
): Unsubscribe {
  const uid = user.uid;
  const savePath = `playerSaves/${uid}`;
  const allowGm = isSuperGmEmail(user.email);
  const fallbackName = sanitizeDisplayName(user.displayName, user.email, allowGm);

  if (USE_REALTIME_DATABASE && rtdb) {
    return rtdbOnValue(
      rtdbRef(rtdb, savePath),
      (snap) => {
        if (snap.exists()) {
          const latestName = sanitizeDisplayName(auth.currentUser?.displayName || fallbackName, user.email, allowGm);
          const parsed = parsePlayerSaveDoc(uid, snap.val() as Record<string, unknown>, latestName, allowGm);
          writeLocalPlayerSave(parsed);
          onSaveUpdate(parsed);
        }
      },
      (error) => {
        const msg = error instanceof Error ? error.message.toLowerCase() : '';
        if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
        handleFirestoreError(error, OperationType.GET, savePath);
      },
    );
  }

  return onSnapshot(
    doc(db, 'playerSaves', uid),
    (snap) => {
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) {
        return;
      }
      if (snap.exists()) {
        const latestName = sanitizeDisplayName(auth.currentUser?.displayName || fallbackName, user.email, allowGm);
        const parsed = parsePlayerSaveDoc(uid, snap.data() as Record<string, unknown>, latestName, allowGm);
        onSaveUpdate(parsed);
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
      handleFirestoreError(error, OperationType.GET, savePath);
    },
  );
}

export async function loadPlayerSave(userId: string): Promise<PlayerSaveData | null> {
  const user = auth.currentUser;
  if (!user || user.uid !== userId || !MAP_ID_PATTERN.test(userId)) {
    return null;
  }

  const savePath = `playerSaves/${userId}`;
  const allowGm = isSuperGmEmail(user.email);
  const fallbackName = sanitizeDisplayName(user.displayName, user.email, allowGm);
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await rtdbGet(rtdbRef(rtdb, savePath));
      if (!snap.exists()) return null;
      return parsePlayerSaveDoc(userId, snap.val() as Record<string, unknown>, fallbackName, allowGm);
    }
    const snap = await getDocFromServer(doc(db, 'playerSaves', userId));
    if (!snap.exists()) return null;
    return parsePlayerSaveDoc(userId, snap.data() as Record<string, unknown>, fallbackName, allowGm);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, savePath);
  }
}

export async function savePlayerProgress(save: PlayerSaveData): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== save.userId || !MAP_ID_PATTERN.test(save.userId)) {
    return;
  }

  const savePath = `playerSaves/${save.userId}`;
  const cleanLastMapId = MAP_ID_PATTERN.test(save.lastMapId)
    ? save.lastMapId.slice(0, MAP_LIMITS.maxIdLength)
    : ACTIVE_MAP_ID;
  const targetMap = getFallbackWorldMap(cleanLastMapId);
  const maxCoord = Math.max(20, targetMap.playableRadius - 2);
  const allowGm = isSuperGmEmail(user.email);
  const characterNameLocked = Boolean(save.characterNameLocked);
  const cleanName =
    characterNameLocked &&
    typeof save.displayName === 'string' &&
    save.displayName.length >= 1 &&
    save.displayName.length <= 48
      ? save.displayName
      : sanitizeDisplayName(save.displayName || user.displayName, user.email, allowGm);

  const characterClass = sanitizeCharacterClass(save.characterClass);
  const level = clampInt(save.level, 1, 1, MAX_PLAYER_LEVEL);
  const setCounts = sanitizeSetCounts(save as unknown as Record<string, unknown>);
  const rawPieceCounts = sanitizePieceCounts(save.pieceCounts, setCounts, characterClass);
  const rawUpgradeLevels = sanitizeUpgradeLevels(save.gearUpgradeLevels);
  const rawSpecialOptions = sanitizeGearSpecialOptions(save.gearSpecialOptions);
  const allocatedStats = sanitizeAllocatedStats(save.allocatedStats, level);
  const candidateSet = normalizeArmorSetTier(save.equippedSet, 'lv1');
  const legacySet =
    (setCounts[candidateSet] ?? 0) > 0 && level >= ARMOR_SET_DEFS[candidateSet].requiredLevel
      ? candidateSet
      : 'lv1';
  const equippedGear = sanitizeEquippedGear(
    save.equippedGear,
    rawPieceCounts,
    level,
    legacySet,
    characterClass,
  );
  const reconciledGear = reconcileGearInventory({
    pieceCounts: rawPieceCounts,
    gearUpgradeLevels: rawUpgradeLevels,
    gearSpecialOptions: rawSpecialOptions,
    equippedGear,
    rawGearItems: save.gearItems,
    rawEquippedGearIds: save.equippedGearIds,
    characterClass,
  });
  const pieceCounts = reconciledGear.pieceCounts;
  const gearUpgradeLevels = reconciledGear.gearUpgradeLevels;
  const gearSpecialOptions = reconciledGear.gearSpecialOptions;
  const gearItems = reconciledGear.gearItems;
  const equippedGearIds = reconciledGear.equippedGearIds;
  const equippedSet = getDominantArmorTier(equippedGear);
  const preferences = sanitizePlayerPreferences(save.preferences, user.uid, save.slotId ?? '');
  const warpScrolls = clampInt(save.warpScrolls, DEFAULT_INVENTORY.warpScrolls, 0, 999);
  const transformScrolls = clampInt(save.transformScrolls, DEFAULT_INVENTORY.transformScrolls, 0, 9999);
  const transformUnlocked = Boolean(save.transformUnlocked);
  const transformQuestStatus =
    transformUnlocked || save.transformQuestStatus === 'completed'
      ? 'completed'
      : save.transformQuestStatus === 'active'
        ? 'active'
        : 'not_started';
  const transformQuestKills =
    transformQuestStatus === 'completed'
      ? 50
      : clampInt(save.transformQuestKills, 0, 0, 50);
  const transformRemainingSec =
    transformUnlocked && save.isTransformed
      ? clampInt(save.transformRemainingSec, 0, 0, TRANSFORM_DURATION_SECONDS)
      : 0;
  const activeTransform = Boolean(transformUnlocked && save.isTransformed && transformRemainingSec > 0);
  const transformCooldownSec = activeTransform
    ? 0
    : clampInt(save.transformCooldownSec, 0, 0, TRANSFORM_COOLDOWN_SECONDS);
  const activeBuffs = sanitizeSavedActiveBuffs(save.activeBuffs, characterClass);
  const claimedLevelRewards = sanitizeClaimedLevelRewards(save.claimedLevelRewards);
  const learnedSkills = sanitizeLearnedSkills(save.learnedSkills, characterClass);

  const payload = {
    userId: user.uid,
    ...(save.slotId ? { slotId: save.slotId } : {}),
    characterClass,
    displayName: cleanName,
    level,
    exp: clampInt(save.exp, 0, 0, 10000000),
    monstersSlain: clampInt(save.monstersSlain, 0, 0, 10000000),
    bossesSlain: clampInt(save.bossesSlain, 0, 0, 10000000),
    manaHits: clampInt(save.manaHits, 0, 0, 10000000),
    highestDamage: clampInt(save.highestDamage, 0, 0, 10000000),
    gold: clampInt(save.gold, 0, 0, MAX_GOLD),
    cash: clampInt(save.cash, 0, 0, 100_000_000),
    cashPotions: sanitizeCashPotionsRecord(save.cashPotions),
    utilityScrolls: sanitizeUtilityScrollsRecord(save.utilityScrolls),
    savedLocations: sanitizeSavedLocations(save.savedLocations),
    sealedOptionScrolls: sanitizeSealedOptionScrolls(save.sealedOptionScrolls),
    hpPotions: clampInt(save.hpPotions, 0, 0, 999),
    expPotions: clampInt(save.expPotions, 0, 0, 999),
    divineElixirs: clampInt(save.divineElixirs, 0, 0, 999),
    warpScrolls,
    transformScrolls,
    dungeonTickets: clampInt(save.dungeonTickets, 0, 0, 999),
    manaShards: clampInt(save.manaShards, 0, 0, 9999),
    ancientKeys: clampInt(save.ancientKeys, 0, 0, 9999),
    magicScrolls: clampInt(save.magicScrolls, 0, 0, 9999),
    beastTrophies: clampInt(save.beastTrophies, 0, 0, 9999),
    bossCores: clampInt(save.bossCores, 0, 0, 999),
    crystalSeals: clampInt(save.crystalSeals, 0, 0, 9999999),
    upgradeStonesNormal: clampInt(save.upgradeStonesNormal, 0, 0, 99999),
    upgradeStonesHigh: clampInt(save.upgradeStonesHigh, 0, 0, 99999),
    upgradeStonesSuper: clampInt(save.upgradeStonesSuper, 0, 0, 99999),
    miningGloves: clampInt(save.miningGloves, 0, 0, 999),
    miningGloveDurability: clampInt(save.miningGloveDurability, 0, 0, 100),
    setCounts,
    starterSets: setCounts.lv1,
    kings1Sets: setCounts.lv20,
    kings2Sets: setCounts.lv30,
    pieceCounts,
    gearUpgradeLevels,
    gearSpecialOptions,
    gearItems,
    equippedGearIds,
    allocatedStats,
    equippedSet,
    equippedGear,
    armorEquipped: Boolean(save.armorEquipped ?? true),
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
    isTransformed: activeTransform,
    transformRemainingSec,
    transformCooldownSec,
    activeBuffs,
    transformUnlocked,
    transformQuestStatus,
    transformQuestKills,
    characterNameLocked,
    guildId: sanitizeGuildIdField(save.guildId),
    guildName: sanitizeGuildNameField(save.guildName),
    guildRole: sanitizeGuildIdField(save.guildId) ? sanitizeGuildRoleField(save.guildRole) : 'none',
    claimedLevelRewards,
    learnedSkills,
    preferences,
    lastMapId: targetMap.mapId,
    lastPosX: clampCoord(save.lastPosX, targetMap.playerSpawn.x, -maxCoord, maxCoord),
    lastPosY: clampCoord(save.lastPosY, 0, -120, 120),
    lastPosZ: clampCoord(save.lastPosZ, targetMap.playerSpawn.z, -maxCoord, maxCoord),
    lastYaw: normalizeYaw(save.lastYaw),
    playerHp: clampInt(save.playerHp, 120, 0, 500000),
    updatedAt: USE_REALTIME_DATABASE ? rtdbServerTimestamp() : serverTimestamp(),
  };

  writeLocalPlayerSave({
    ...save,
    userId: user.uid,
    characterClass,
    displayName: cleanName,
    level,
    warpScrolls,
    transformScrolls,
    dungeonTickets: payload.dungeonTickets,
    setCounts,
    starterSets: setCounts.lv1,
    kings1Sets: setCounts.lv20,
    kings2Sets: setCounts.lv30,
    pieceCounts,
    gearUpgradeLevels,
    gearSpecialOptions,
    gearItems,
    equippedGearIds,
    allocatedStats,
    equippedGear,
    equippedSet,
    isTransformed: payload.isTransformed,
    transformRemainingSec,
    transformCooldownSec,
    activeBuffs,
    transformUnlocked,
    transformQuestStatus,
    transformQuestKills,
    characterNameLocked,
    guildId: payload.guildId,
    guildName: payload.guildName,
    guildRole: payload.guildRole,
    claimedLevelRewards,
    learnedSkills,
    preferences,
    lastMapId: targetMap.mapId,
    lastPosX: payload.lastPosX,
    lastPosY: payload.lastPosY,
    lastPosZ: payload.lastPosZ,
    lastYaw: payload.lastYaw,
    playerHp: payload.playerHp,
  });

  if (save.slotId && (CHARACTER_SLOT_IDS as readonly string[]).includes(save.slotId)) {
    await saveCharacterSlot(user, save.slotId, save);
    return;
  }

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      await rtdbSet(rtdbRef(rtdb, savePath), payload);
    } else {
      await setDoc(doc(db, 'playerSaves', user.uid), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, savePath);
  }
}

export type CharacterSlotsMap = Partial<Record<CharacterSlotId, PlayerSaveData>>;

const PRIMARY_SAVE_PREFIX = 'aetherknight_save_';
export const PENDING_SYNC_STORAGE_KEY = 'aetherknight_pending_sync';

export type CloudFallbackReason = 'quota' | 'offline' | 'error';

export interface PendingSyncEntry {
  key: string;
  uid: string;
  slotId: CharacterSlotId;
  save: PlayerSaveData;
  updatedAt: number;
  queuedAt: number;
  attempts: number;
  reason: CloudFallbackReason;
  lastError?: string;
  preserveServerCash?: boolean;
}

export interface SaveSlotSmartResult {
  revision: number;
  syncedToCloud: boolean;
  skippedUnchanged: boolean;
  fallbackReason: CloudFallbackReason | null;
  errorMessage?: string;
}

export function getPrimarySaveStorageKey(uid: string, slotId: CharacterSlotId): string {
  return `${PRIMARY_SAVE_PREFIX}${uid}_${slotId}`;
}

function getSlotLocalStorageKey(uid: string, slotId: CharacterSlotId): string {
  return `${LOCAL_SAVE_PREFIX}${uid}_slot_${slotId}`;
}

export function extractSaveEpochMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return val;
  }
  if (typeof val === 'object' && val !== null) {
    if ('toMillis' in val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
      try {
        const ms = Number((val as { toMillis: () => number }).toMillis());
        if (Number.isFinite(ms) && ms > 0) return ms;
      } catch {
        // Ignore invalid timestamp
      }
    }
    if ('seconds' in val && typeof (val as { seconds?: unknown }).seconds === 'number') {
      const sec = (val as { seconds: number }).seconds;
      const nano =
        'nanoseconds' in val && typeof (val as { nanoseconds?: unknown }).nanoseconds === 'number'
          ? (val as { nanoseconds: number }).nanoseconds
          : 0;
      const ms = Math.round(sec * 1000 + nano / 1_000_000);
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
  }
  if (typeof val === 'string' && val.trim()) {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

export function writeLocalCharacterSlot(
  uid: string,
  slotId: CharacterSlotId,
  save: PlayerSaveData,
  updatedAtMs: number = Date.now(),
): void {
  if (!isCurrentClientGm()) {
    try {
      window.localStorage.removeItem(getPrimarySaveStorageKey(uid, slotId));
      window.localStorage.removeItem(getSlotLocalStorageKey(uid, slotId));
    } catch {
      // Ignore storage errors
    }
    return;
  }
  const safeUpdatedAt =
    Number.isFinite(updatedAtMs) && updatedAtMs > 0
      ? Math.round(updatedAtMs)
      : extractSaveEpochMs(save.updatedAt) || Date.now();
  const payload = JSON.stringify({
    ...save,
    userId: uid,
    slotId,
    updatedAt: safeUpdatedAt,
  });
  try {
    window.localStorage.setItem(getPrimarySaveStorageKey(uid, slotId), payload);
  } catch {
    // Ignore storage quota errors
  }
  try {
    window.localStorage.setItem(getSlotLocalStorageKey(uid, slotId), payload);
  } catch {
    // Ignore storage quota errors
  }
}

export interface LocalCharacterSlotWithMeta {
  save: PlayerSaveData;
  updatedAt: number;
}

export function readLocalCharacterSlotWithMeta(
  uid: string,
  slotId: CharacterSlotId,
  allowGm = false,
): LocalCharacterSlotWithMeta | null {
  if (!allowGm && !isCurrentClientGm()) {
    return null;
  }
  let best: LocalCharacterSlotWithMeta | null = null;
  const keys = [getPrimarySaveStorageKey(uid, slotId), getSlotLocalStorageKey(uid, slotId)];
  for (const storageKey of keys) {
    try {
      const rawStr = window.localStorage.getItem(storageKey);
      if (!rawStr) continue;
      const rawObj = JSON.parse(rawStr) as Record<string, unknown>;
      const updatedAt = extractSaveEpochMs(rawObj.updatedAt);
      const parsed = parsePlayerSaveDoc(uid, rawObj, 'Knight', allowGm);
      const normalized: PlayerSaveData = {
        ...parsed,
        userId: uid,
        slotId,
        ...(updatedAt > 0 ? { updatedAt } : {}),
      };
      if (!best || updatedAt > best.updatedAt) {
        best = { save: normalized, updatedAt };
      }
    } catch {
      // Ignore malformed entry
    }
  }
  return best;
}

export function getLocalSaveTimestamp(uid: string, slotId: CharacterSlotId): number {
  if (!isCurrentClientGm()) return 0;
  const keys = [getPrimarySaveStorageKey(uid, slotId), getSlotLocalStorageKey(uid, slotId)];
  let maxTs = 0;
  for (const key of keys) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { updatedAt?: unknown };
      const ts = extractSaveEpochMs(parsed?.updatedAt);
      if (ts > maxTs) maxTs = ts;
    } catch {
      // Ignore malformed entry
    }
  }
  return maxTs;
}

export function readPendingSyncQueue(): PendingSyncEntry[] {
  if (typeof window === 'undefined' || !isCurrentClientGm()) return [];
  try {
    const raw = window.localStorage.getItem(PENDING_SYNC_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingSyncEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as PendingSyncEntry).uid === 'string' &&
        typeof (item as PendingSyncEntry).slotId === 'string' &&
        typeof (item as PendingSyncEntry).save === 'object' &&
        (item as PendingSyncEntry).save !== null,
    );
  } catch {
    return [];
  }
}

function writePendingSyncQueue(entries: PendingSyncEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (!isCurrentClientGm() || entries.length === 0) {
      window.localStorage.removeItem(PENDING_SYNC_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PENDING_SYNC_STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueuePendingSync(
  uid: string,
  slotId: CharacterSlotId,
  save: PlayerSaveData,
  updatedAt: number,
  reason: CloudFallbackReason,
  lastError?: string,
  preserveServerCash = false,
): void {
  if (!isCurrentClientGm()) return;
  const key = `${uid}:${slotId}`;
  const current = readPendingSyncQueue();
  const prev = current.find((e) => e.key === key);
  const entry: PendingSyncEntry = {
    key,
    uid,
    slotId,
    save: { ...save, userId: uid, slotId, updatedAt },
    updatedAt,
    queuedAt: prev?.queuedAt ?? Date.now(),
    attempts: (prev?.attempts ?? 0) + (lastError ? 1 : 0),
    reason,
    ...(lastError ? { lastError: lastError.slice(0, 200) } : {}),
    preserveServerCash: Boolean(prev?.preserveServerCash || preserveServerCash),
  };
  const next = current.filter((e) => e.key !== key);
  next.push(entry);
  writePendingSyncQueue(next);
}

export function removePendingSyncEntry(uid: string, slotId: CharacterSlotId): void {
  const key = `${uid}:${slotId}`;
  const current = readPendingSyncQueue();
  const next = current.filter((e) => e.key !== key);
  if (next.length !== current.length) {
    writePendingSyncQueue(next);
  }
}

export function getPendingSyncStatusForUser(uid: string): {
  count: number;
  reason: CloudFallbackReason | null;
} {
  const entries = readPendingSyncQueue().filter((e) => e.uid === uid);
  if (entries.length === 0) return { count: 0, reason: null };
  const hasQuota = entries.some((e) => e.reason === 'quota');
  const hasOffline = entries.some((e) => e.reason === 'offline');
  return {
    count: entries.length,
    reason: hasQuota ? 'quota' : hasOffline ? 'offline' : 'error',
  };
}

const ACCOUNT_CASH_PREFIX = 'aetherknight_account_cash_v1_';

export function readLocalAccountCash(uid: string): number | null {
  if (!isCurrentClientGm()) return null;
  try {
    const raw = window.localStorage.getItem(`${ACCOUNT_CASH_PREFIX}${uid}`);
    if (raw === null) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return null;
    return Math.min(100_000_000, Math.max(0, Math.round(parsed)));
  } catch {
    return null;
  }
}

export function writeLocalAccountCash(uid: string, cash: number): void {
  if (!isCurrentClientGm()) {
    try {
      window.localStorage.removeItem(`${ACCOUNT_CASH_PREFIX}${uid}`);
    } catch {
      // Ignore storage errors
    }
    return;
  }
  try {
    const clamped = Math.min(100_000_000, Math.max(0, Math.round(Number.isFinite(cash) ? cash : 0)));
    window.localStorage.setItem(`${ACCOUNT_CASH_PREFIX}${uid}`, String(clamped));
  } catch {
    // Ignore quota errors
  }
}

export function readLocalCharacterSlots(uid: string, allowGm = false): CharacterSlotsMap {
  if (!allowGm && !isCurrentClientGm()) {
    return {};
  }
  const out: CharacterSlotsMap = {};
  const localAccountCash = readLocalAccountCash(uid);
  for (const slotId of CHARACTER_SLOT_IDS) {
    const meta = readLocalCharacterSlotWithMeta(uid, slotId, allowGm);
    if (!meta) continue;
    out[slotId] = {
      ...meta.save,
      slotId,
      ...(localAccountCash !== null ? { cash: localAccountCash } : {}),
      ...(meta.updatedAt > 0 ? { updatedAt: meta.updatedAt } : {}),
    };
  }
  return out;
}

const RECOVERY_SAVE_PREFIX = 'aetherknight_recovery_v1_';

function getRecoverySlotKey(uid: string, slotId: CharacterSlotId): string {
  return `${RECOVERY_SAVE_PREFIX}${uid}_slot_${slotId}`;
}

function backupLocalCharacterSlotBeforeClear(uid: string, slotId: CharacterSlotId): void {
  try {
    const raw =
      window.localStorage.getItem(getPrimarySaveStorageKey(uid, slotId)) ??
      window.localStorage.getItem(getSlotLocalStorageKey(uid, slotId));
    if (raw) {
      window.localStorage.setItem(
        getRecoverySlotKey(uid, slotId),
        JSON.stringify({ savedAt: Date.now(), raw }),
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

function removeLocalCharacterSlot(uid: string, slotId: CharacterSlotId, clearRecovery = false): void {
  try {
    if (!clearRecovery) {
      backupLocalCharacterSlotBeforeClear(uid, slotId);
    } else {
      window.localStorage.removeItem(getRecoverySlotKey(uid, slotId));
    }
    window.localStorage.removeItem(getPrimarySaveStorageKey(uid, slotId));
    window.localStorage.removeItem(getSlotLocalStorageKey(uid, slotId));
    removePendingSyncEntry(uid, slotId);
  } catch {
    // Ignore storage error
  }
}

function withFirestoreTimeout<T>(promise: Promise<T>, ms = 2800): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error('unavailable: firestore operation timed out'));
    }, ms);
    promise.then(
      (val) => {
        globalThis.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

interface UserAccountMeta {
  activeSlotId: CharacterSlotId | null;
  legacyMigrated: boolean;
  resetEpoch?: number;
  cash?: number;
}

const USER_ACCOUNT_ALLOWED_KEYS = new Set<string>([
  'uid',
  'email',
  'displayName',
  'activeSlotId',
  'legacyMigrated',
  'resetEpoch',
  'cash',
  'createdAt',
  'updatedAt',
]);

const CHARACTER_NAME_DOC_ALLOWED_KEYS = new Set<string>([
  'ownerUid',
  'slotId',
  'displayName',
  'normalizedName',
  'createdAt',
  'updatedAt',
]);

function hasOnlyAllowedKeys(data: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(data).every((k) => allowed.has(k));
}

function buildUserLegacyCleanupFields(existingData: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(existingData)) {
    if (!USER_ACCOUNT_ALLOWED_KEYS.has(key)) {
      patch[key] = deleteField();
    }
  }
  if (!('createdAt' in existingData) || !isFirestoreTimestampLike(existingData.createdAt)) {
    patch.createdAt = serverTimestamp();
  }
  if (
    'activeSlotId' in existingData &&
    !(CHARACTER_SLOT_IDS as readonly string[]).includes(String(existingData.activeSlotId ?? ''))
  ) {
    patch.activeSlotId = deleteField();
  }
  if (
    'cash' in existingData &&
    (typeof existingData.cash !== 'number' ||
      !Number.isFinite(existingData.cash) ||
      existingData.cash < 0 ||
      existingData.cash > 100_000_000)
  ) {
    patch.cash = 0;
  }
  if ('legacyMigrated' in existingData && typeof existingData.legacyMigrated !== 'boolean') {
    patch.legacyMigrated = true;
  }
  if (
    'resetEpoch' in existingData &&
    (typeof existingData.resetEpoch !== 'number' ||
      !Number.isFinite(existingData.resetEpoch) ||
      existingData.resetEpoch < 0 ||
      existingData.resetEpoch > 10_000)
  ) {
    patch.resetEpoch = CHARACTER_RESET_EPOCH;
  }
  return patch;
}

async function ensureUserAccountDoc(
  user: User,
  activeSlotId?: CharacterSlotId,
  throwOnError = false,
  markLegacyMigrated = false,
  initialCash?: number,
  extraOpts?: { resetEpoch?: number; clearActiveSlot?: boolean },
): Promise<UserAccountMeta> {
  const uid = user.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    return { activeSlotId: null, legacyMigrated: false };
  }
  const userPath = `users/${uid}`;
  const cleanName = sanitizeDisplayName(user.displayName, user.email, isSuperGmEmail(user.email));
  const email = (user.email ?? '').slice(0, 320);
  const clampedInitialCash =
    typeof initialCash === 'number' && Number.isFinite(initialCash)
      ? clampInt(initialCash, 0, 0, 100_000_000)
      : undefined;
  const targetResetEpoch =
    typeof extraOpts?.resetEpoch === 'number' && Number.isFinite(extraOpts.resetEpoch)
      ? clampInt(extraOpts.resetEpoch, 0, 0, 10_000)
      : undefined;

  if (USE_REALTIME_DATABASE && rtdb) {
    try {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, userPath)), 6000);
      if (!snap.exists()) {
        const resolvedCash = clampedInitialCash ?? 0;
        const resolvedEpoch = targetResetEpoch ?? CHARACTER_RESET_EPOCH;
        await withFirestoreTimeout(
          rtdbSet(rtdbRef(rtdb, userPath), {
            uid,
            email,
            displayName: cleanName,
            cash: resolvedCash,
            resetEpoch: resolvedEpoch,
            ...(activeSlotId && !extraOpts?.clearActiveSlot ? { activeSlotId } : {}),
            ...(markLegacyMigrated ? { legacyMigrated: true } : {}),
            createdAt: rtdbServerTimestamp(),
            updatedAt: rtdbServerTimestamp(),
          }),
          6000,
        );
        return {
          activeSlotId: extraOpts?.clearActiveSlot ? null : (activeSlotId ?? null),
          legacyMigrated: Boolean(markLegacyMigrated),
          resetEpoch: resolvedEpoch,
          cash: resolvedCash,
        };
      }
      const cur = snap.val() as Record<string, unknown>;
      const existingActiveSlot = sanitizeSlotId(cur.activeSlotId) ?? null;
      const existingMigrated = Boolean(cur.legacyMigrated);
      const existingEpoch =
        typeof cur.resetEpoch === 'number' && Number.isFinite(cur.resetEpoch)
          ? clampInt(cur.resetEpoch, 0, 0, 10_000)
          : 0;
      const existingCash =
        typeof cur.cash === 'number' && Number.isFinite(cur.cash)
          ? clampInt(cur.cash, 0, 0, 100_000_000)
          : undefined;
      const resolvedCash = existingCash ?? clampedInitialCash;
      const nextEpoch = targetResetEpoch !== undefined ? Math.max(existingEpoch, targetResetEpoch) : existingEpoch;
      if (
        extraOpts?.clearActiveSlot ||
        activeSlotId ||
        (markLegacyMigrated && !existingMigrated) ||
        (existingCash === undefined && clampedInitialCash !== undefined) ||
        nextEpoch !== existingEpoch
      ) {
        const nextRecord: Record<string, unknown> = {
          ...cur,
          uid,
          email,
          displayName: cleanName,
          resetEpoch: nextEpoch,
          ...(resolvedCash !== undefined ? { cash: resolvedCash } : {}),
          ...(markLegacyMigrated || existingMigrated ? { legacyMigrated: true } : {}),
          updatedAt: rtdbServerTimestamp(),
        };
        if (extraOpts?.clearActiveSlot) {
          delete nextRecord.activeSlotId;
        } else if (activeSlotId) {
          nextRecord.activeSlotId = activeSlotId;
        } else if (existingActiveSlot) {
          nextRecord.activeSlotId = existingActiveSlot;
        }
        await withFirestoreTimeout(rtdbSet(rtdbRef(rtdb, userPath), nextRecord), 6000);
      }
      return {
        activeSlotId: extraOpts?.clearActiveSlot ? null : (activeSlotId ?? existingActiveSlot),
        legacyMigrated: existingMigrated || Boolean(markLegacyMigrated),
        resetEpoch: nextEpoch,
        ...(resolvedCash !== undefined ? { cash: resolvedCash } : {}),
      };
    } catch (err) {
      if (isFirebasePermissionError(err)) {
        handleFirestoreError(err, OperationType.WRITE, userPath);
      }
      if (throwOnError) throw err;
      return { activeSlotId: activeSlotId ?? null, legacyMigrated: Boolean(markLegacyMigrated) };
    }
  }

  try {
    const userDocRef = doc(db, 'users', uid);
    const snap = await withFirestoreTimeout(getDocFromServer(userDocRef), 6000);
    if (!snap.exists()) {
      const resolvedCash = clampedInitialCash ?? 0;
      const resolvedEpoch = targetResetEpoch ?? CHARACTER_RESET_EPOCH;
      const userPayload = {
        uid,
        email,
        displayName: cleanName,
        cash: resolvedCash,
        resetEpoch: resolvedEpoch,
        ...(activeSlotId && !extraOpts?.clearActiveSlot ? { activeSlotId } : {}),
        ...(markLegacyMigrated ? { legacyMigrated: true } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      let createdWithCounter = false;
      try {
        await withFirestoreTimeout(
          runTransaction(db, async (tx) => {
            const statsRef = doc(db, 'serverStats', 'global');
            const [freshUserSnap, statsSnap] = await Promise.all([
              tx.get(userDocRef),
              tx.get(statsRef),
            ]);
            if (freshUserSnap.exists()) return;
            tx.set(userDocRef, userPayload);
            if (statsSnap.exists()) {
              const rawPrev =
                typeof statsSnap.data()?.totalAccounts === 'number'
                  ? statsSnap.data().totalAccounts
                  : 0;
              if (rawPrev !== 48920 && Number.isFinite(rawPrev)) {
                tx.update(statsRef, {
                  totalAccounts: Math.max(0, Math.round(rawPrev)) + 1,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }),
          6000,
        );
        createdWithCounter = true;
      } catch {
        createdWithCounter = false;
      }
      if (!createdWithCounter) {
        await withFirestoreTimeout(setDoc(userDocRef, userPayload), 6000);
      }
      return {
        activeSlotId: extraOpts?.clearActiveSlot ? null : (activeSlotId ?? null),
        legacyMigrated: Boolean(markLegacyMigrated),
        resetEpoch: resolvedEpoch,
        cash: resolvedCash,
      };
    }
    const existingData = snap.data() as Record<string, unknown>;
    const existingActiveSlot = sanitizeSlotId(existingData.activeSlotId) ?? null;
    const existingMigrated = Boolean(existingData.legacyMigrated);
    const existingEpoch =
      typeof existingData.resetEpoch === 'number' && Number.isFinite(existingData.resetEpoch)
        ? clampInt(existingData.resetEpoch, 0, 0, 10_000)
        : 0;
    const nextEpoch =
      targetResetEpoch !== undefined ? Math.max(existingEpoch, targetResetEpoch) : existingEpoch;
    const existingCash =
      typeof existingData.cash === 'number' && Number.isFinite(existingData.cash)
        ? clampInt(existingData.cash, 0, 0, 100_000_000)
        : undefined;
    const resolvedCash = existingCash ?? clampedInitialCash;
    const needsCashInit = existingCash === undefined && clampedInitialCash !== undefined;
    const cleanupPatch = buildUserLegacyCleanupFields(existingData);
    const needsUpdate =
      Boolean(extraOpts?.clearActiveSlot && existingActiveSlot) ||
      Boolean(!extraOpts?.clearActiveSlot && activeSlotId && activeSlotId !== existingActiveSlot) ||
      Boolean(markLegacyMigrated && !existingMigrated) ||
      (targetResetEpoch !== undefined && nextEpoch !== existingEpoch) ||
      needsCashInit ||
      !existingData.uid ||
      Object.keys(cleanupPatch).length > 0;
    if (needsUpdate) {
      try {
        const updatePayload: Record<string, unknown> = {
          ...cleanupPatch,
          ...(!existingData.uid ? { uid } : {}),
          email,
          displayName: cleanName,
          ...(needsCashInit ? { cash: resolvedCash } : {}),
          ...(extraOpts?.clearActiveSlot
            ? { activeSlotId: deleteField() }
            : activeSlotId
              ? { activeSlotId }
              : {}),
          ...(markLegacyMigrated ? { legacyMigrated: true } : {}),
          ...(targetResetEpoch !== undefined ? { resetEpoch: nextEpoch } : {}),
          updatedAt: serverTimestamp(),
        };
        await withFirestoreTimeout(updateDoc(userDocRef, updatePayload), 6000);
      } catch (updateErr) {
        if (throwOnError) throw updateErr;
        console.warn('ensureUserAccountDoc metadata update skipped:', updateErr);
      }
    }
    return {
      activeSlotId: extraOpts?.clearActiveSlot ? null : (activeSlotId ?? existingActiveSlot),
      legacyMigrated: existingMigrated || Boolean(markLegacyMigrated),
      resetEpoch: nextEpoch,
      ...(resolvedCash !== undefined ? { cash: resolvedCash } : {}),
    };
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    }
    if (throwOnError) throw err;
    return { activeSlotId: activeSlotId ?? null, legacyMigrated: Boolean(markLegacyMigrated) };
  }
}

const inFlightAccountCashChain = new Map<string, Promise<void>>();

export async function saveAccountCash(user: User, cash: number): Promise<void> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) return;
  const clampedCash = clampInt(cash, 0, 0, 100_000_000);
  writeLocalAccountCash(uid, clampedCash);

  const userPath = `users/${uid}`;
  const runWrite = async (): Promise<void> => {
    try {
      if (USE_REALTIME_DATABASE && rtdb) {
        await withFirestoreTimeout(
          rtdbSet(rtdbRef(rtdb, `${userPath}/cash`), clampedCash),
          6000,
        );
        return;
      }
      const userDocRef = doc(db, 'users', uid);
      try {
        await withFirestoreTimeout(
          updateDoc(userDocRef, {
            cash: clampedCash,
            updatedAt: serverTimestamp(),
          }),
          8000,
        );
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code: unknown }).code).toLowerCase()
            : '';
        if (code.includes('not-found')) {
          await ensureUserAccountDoc(activeUser, undefined, false, false, clampedCash);
          return;
        }
        if (isFirebasePermissionError(err)) {
          await activeUser.getIdToken(true).catch(() => undefined);
          try {
            await ensureUserAccountDoc(activeUser, undefined, false, false, clampedCash);
            await withFirestoreTimeout(
              updateDoc(userDocRef, {
                cash: clampedCash,
                updatedAt: serverTimestamp(),
              }),
              8000,
            );
            return;
          } catch (retryErr) {
            if (isFirebasePermissionError(retryErr)) {
              handleFirestoreError(retryErr, OperationType.UPDATE, userPath);
            }
            throw retryErr;
          }
        }
        throw err;
      }
    } catch (err) {
      if (isFirestoreQuotaError(err) || isTransientFirestoreError(err)) {
        console.warn('[saveAccountCash] Quota/Transient stall — skipping throw cleanly:', clampedCash);
        return;
      }
      throw err;
    }
  };

  const prev = inFlightAccountCashChain.get(uid);
  const chained = (prev ? prev.catch(() => undefined) : Promise.resolve()).then(runWrite);
  inFlightAccountCashChain.set(uid, chained);
  try {
    await chained;
  } finally {
    if (inFlightAccountCashChain.get(uid) === chained) {
      inFlightAccountCashChain.delete(uid);
    }
  }
}

function buildMutableCharacterFields(user: User, save: PlayerSaveData): Record<string, unknown> {
  const cleanLastMapId = MAP_ID_PATTERN.test(save.lastMapId)
    ? save.lastMapId.slice(0, MAP_LIMITS.maxIdLength)
    : ACTIVE_MAP_ID;
  const targetMap = getFallbackWorldMap(cleanLastMapId);
  const maxCoord = Math.max(20, targetMap.playableRadius - 2);
  const allowGm = isSuperGmEmail(user.email);
  const characterNameLocked = Boolean(save.characterNameLocked);
  const cleanName =
    characterNameLocked &&
    typeof save.displayName === 'string' &&
    save.displayName.length >= 1 &&
    save.displayName.length <= 48
      ? save.displayName
      : sanitizeDisplayName(save.displayName || user.displayName, user.email, allowGm);
  const characterClass = sanitizeCharacterClass(save.characterClass);
  const level = clampInt(save.level, 1, 1, MAX_PLAYER_LEVEL);
  const setCounts = sanitizeSetCounts(save as unknown as Record<string, unknown>);
  const rawPieceCounts = sanitizePieceCounts(save.pieceCounts, setCounts, characterClass);
  const rawUpgradeLevels = sanitizeUpgradeLevels(save.gearUpgradeLevels);
  const rawSpecialOptions = sanitizeGearSpecialOptions(save.gearSpecialOptions);
  const allocatedStats = sanitizeAllocatedStats(save.allocatedStats, level);
  const candidateSet = normalizeArmorSetTier(save.equippedSet, 'lv1');
  const legacySet =
    (setCounts[candidateSet] ?? 0) > 0 && level >= ARMOR_SET_DEFS[candidateSet].requiredLevel
      ? candidateSet
      : 'lv1';
  const equippedGear = sanitizeEquippedGear(
    save.equippedGear,
    rawPieceCounts,
    level,
    legacySet,
    characterClass,
  );
  const reconciledGear = reconcileGearInventory({
    pieceCounts: rawPieceCounts,
    gearUpgradeLevels: rawUpgradeLevels,
    gearSpecialOptions: rawSpecialOptions,
    equippedGear,
    rawGearItems: save.gearItems,
    rawEquippedGearIds: save.equippedGearIds,
    characterClass,
  });
  const pieceCounts = reconciledGear.pieceCounts;
  const gearUpgradeLevels = reconciledGear.gearUpgradeLevels;
  const gearSpecialOptions = sanitizeGearSpecialOptions(reconciledGear.gearSpecialOptions);
  const gearItems = reconciledGear.gearItems;
  const equippedGearIds = reconciledGear.equippedGearIds;
  const equippedSet = getDominantArmorTier(equippedGear);
  const preferences = sanitizePlayerPreferences(save.preferences, user.uid, save.slotId ?? '');
  const warpScrolls = clampInt(save.warpScrolls, DEFAULT_INVENTORY.warpScrolls, 0, 999);
  const transformScrolls = clampInt(save.transformScrolls, DEFAULT_INVENTORY.transformScrolls, 0, 9999);
  const transformUnlocked = Boolean(save.transformUnlocked);
  const transformQuestStatus =
    transformUnlocked || save.transformQuestStatus === 'completed'
      ? 'completed'
      : save.transformQuestStatus === 'active'
        ? 'active'
        : 'not_started';
  const transformQuestKills =
    transformQuestStatus === 'completed'
      ? 50
      : clampInt(save.transformQuestKills, 0, 0, 50);
  const transformRemainingSec =
    transformUnlocked && save.isTransformed
      ? clampInt(save.transformRemainingSec, 0, 0, TRANSFORM_DURATION_SECONDS)
      : 0;
  const activeTransform = Boolean(transformUnlocked && save.isTransformed && transformRemainingSec > 0);
  const transformCooldownSec = activeTransform
    ? 0
    : clampInt(save.transformCooldownSec, 0, 0, TRANSFORM_COOLDOWN_SECONDS);
  const activeBuffs = sanitizeSavedActiveBuffs(save.activeBuffs, characterClass);
  const claimedLevelRewards = sanitizeClaimedLevelRewards(save.claimedLevelRewards);
  const learnedSkills = sanitizeLearnedSkills(save.learnedSkills, characterClass);

  const cleanGuildId = sanitizeGuildIdField(save.guildId);
  const cleanGuildName = cleanGuildId ? sanitizeGuildNameField(save.guildName) : '';
  const cleanGuildRole = cleanGuildId ? sanitizeGuildRoleField(save.guildRole) : 'none';

  return {
    displayName: cleanName,
    guildId: cleanGuildId,
    guildName: cleanGuildName,
    guildRole: cleanGuildRole,
    level,
    exp: clampInt(save.exp, 0, 0, 10000000),
    monstersSlain: clampInt(save.monstersSlain, 0, 0, 10000000),
    bossesSlain: clampInt(save.bossesSlain, 0, 0, 10000000),
    manaHits: clampInt(save.manaHits, 0, 0, 10000000),
    highestDamage: clampInt(save.highestDamage, 0, 0, 10000000),
    gold: clampInt(save.gold, 0, 0, MAX_GOLD),
    cash: clampInt(save.cash, 0, 0, 100_000_000),
    cashPotions: sanitizeCashPotionsRecord(save.cashPotions),
    utilityScrolls: sanitizeUtilityScrollsRecord(save.utilityScrolls),
    savedLocations: sanitizeSavedLocations(save.savedLocations),
    sealedOptionScrolls: sanitizeSealedOptionScrolls(save.sealedOptionScrolls),
    hpPotions: clampInt(save.hpPotions, 0, 0, 999),
    expPotions: clampInt(save.expPotions, 0, 0, 999),
    divineElixirs: clampInt(save.divineElixirs, 0, 0, 999),
    warpScrolls,
    transformScrolls,
    dungeonTickets: clampInt(save.dungeonTickets, 0, 0, 999),
    manaShards: clampInt(save.manaShards, 0, 0, 9999),
    ancientKeys: clampInt(save.ancientKeys, 0, 0, 9999),
    magicScrolls: clampInt(save.magicScrolls, 0, 0, 9999),
    beastTrophies: clampInt(save.beastTrophies, 0, 0, 9999),
    bossCores: clampInt(save.bossCores, 0, 0, 999),
    crystalSeals: clampInt(save.crystalSeals, 0, 0, 9999999),
    upgradeStonesNormal: clampInt(save.upgradeStonesNormal, 0, 0, 99999),
    upgradeStonesHigh: clampInt(save.upgradeStonesHigh, 0, 0, 99999),
    upgradeStonesSuper: clampInt(save.upgradeStonesSuper, 0, 0, 99999),
    miningGloves: clampInt(save.miningGloves, 0, 0, 999),
    miningGloveDurability: clampInt(save.miningGloveDurability, 0, 0, 100),
    setCounts,
    starterSets: setCounts.lv1,
    kings1Sets: setCounts.lv20,
    kings2Sets: setCounts.lv30,
    pieceCounts,
    gearUpgradeLevels,
    gearSpecialOptions,
    gearItems,
    equippedGearIds,
    allocatedStats,
    equippedSet,
    equippedGear,
    armorEquipped: Boolean(save.armorEquipped ?? true),
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
    isTransformed: activeTransform,
    transformRemainingSec,
    transformCooldownSec,
    activeBuffs,
    transformUnlocked,
    transformQuestStatus,
    transformQuestKills,
    characterNameLocked,
    claimedLevelRewards,
    learnedSkills,
    preferences,
    lastMapId: targetMap.mapId,
    lastPosX: clampCoord(save.lastPosX, targetMap.playerSpawn.x, -maxCoord, maxCoord),
    lastPosY: clampCoord(save.lastPosY, 0, -120, 120),
    lastPosZ: clampCoord(save.lastPosZ, targetMap.playerSpawn.z, -maxCoord, maxCoord),
    lastYaw: normalizeYaw(save.lastYaw),
    playerHp: clampInt(save.playerHp, 120, 0, 500000),
    saveRevision: clampInt(save.saveRevision, 0, 0, 1_000_000_000),
    ...(typeof save.lastTradeId === 'string' && MAP_ID_PATTERN.test(save.lastTradeId)
      ? { lastTradeId: save.lastTradeId.slice(0, 64) }
      : {}),
    updatedAt: USE_REALTIME_DATABASE ? rtdbServerTimestamp() : serverTimestamp(),
  };
}

const CHARACTER_SLOT_ALLOWED_KEYS = new Set<string>([
  'userId',
  'slotId',
  'characterClass',
  'displayName',
  'characterNameLocked',
  'level',
  'exp',
  'monstersSlain',
  'bossesSlain',
  'manaHits',
  'highestDamage',
  'gold',
  'cash',
  'cashPotions',
  'utilityScrolls',
  'savedLocations',
  'sealedOptionScrolls',
  'hpPotions',
  'expPotions',
  'divineElixirs',
  'warpScrolls',
  'transformScrolls',
  'dungeonTickets',
  'manaShards',
  'ancientKeys',
  'magicScrolls',
  'beastTrophies',
  'bossCores',
  'crystalSeals',
  'upgradeStonesNormal',
  'upgradeStonesHigh',
  'upgradeStonesSuper',
  'miningGloves',
  'miningGloveDurability',
  'setCounts',
  'starterSets',
  'kings1Sets',
  'kings2Sets',
  'pieceCounts',
  'gearUpgradeLevels',
  'gearSpecialOptions',
  'gearItems',
  'equippedGearIds',
  'allocatedStats',
  'equippedSet',
  'equippedGear',
  'armorEquipped',
  'weaponMode',
  'isTransformed',
  'transformRemainingSec',
  'transformCooldownSec',
  'activeBuffs',
  'transformUnlocked',
  'transformQuestStatus',
  'transformQuestKills',
  'claimedLevelRewards',
  'learnedSkills',
  'preferences',
  'guildId',
  'guildName',
  'guildRole',
  'lastMapId',
  'lastPosX',
  'lastPosY',
  'lastPosZ',
  'lastYaw',
  'playerHp',
  'saveRevision',
  'lastTradeId',
  'createdAt',
  'updatedAt',
]);

function isFirestoreTimestampLike(val: unknown): boolean {
  return (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  );
}

function buildLegacyCleanupFields(serverData: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(serverData)) {
    if (!CHARACTER_SLOT_ALLOWED_KEYS.has(key)) {
      patch[key] = deleteField();
    }
  }
  if ('createdAt' in serverData && !isFirestoreTimestampLike(serverData.createdAt)) {
    patch.createdAt = serverTimestamp();
  }
  if (
    'lastTradeId' in serverData &&
    (typeof serverData.lastTradeId !== 'string' ||
      serverData.lastTradeId.length < 1 ||
      serverData.lastTradeId.length > 64 ||
      !MAP_ID_PATTERN.test(serverData.lastTradeId))
  ) {
    patch.lastTradeId = deleteField();
  }
  return patch;
}

export interface CharacterSlotsLoadResult {
  slots: CharacterSlotsMap;
  activeSlotId: CharacterSlotId | null;
  fromServer: boolean;
  quotaExceeded?: boolean;
  usedLocalNewerSlots?: CharacterSlotId[];
  errorMessage?: string;
}

const lastSyncedServerData = new Map<string, Record<string, unknown>>();
const lastSyncedAccountCash = new Map<string, number>();

function buildRemoteAccountBlobForMutation(
  user: User,
  uid: string,
  allowGm: boolean,
  mutation: {
    slotId: CharacterSlotId;
    save?: PlayerSaveData;
    mutableFields?: Record<string, unknown>;
    deleteSlot?: boolean;
    activeSlotId?: CharacterSlotId | null;
    preserveServerCash?: boolean;
  },
  nowMs: number,
): RemoteAccountSaveBlob {
  const prevBlob = getCachedRemoteAccountBlob(uid);
  const nextSlots: Partial<Record<CharacterSlotId, Record<string, unknown>>> = {};
  const deletedSet = new Set<CharacterSlotId>(prevBlob?.deletedSlotIds ?? []);

  if (mutation.deleteSlot) {
    deletedSet.add(mutation.slotId);
  } else {
    deletedSet.delete(mutation.slotId);
  }

  for (const id of CHARACTER_SLOT_IDS) {
    if (id === mutation.slotId) {
      if (!mutation.deleteSlot && mutation.save) {
        const mutable =
          mutation.mutableFields ?? buildMutableCharacterFields(user, mutation.save);
        const charClass = sanitizeCharacterClass(mutation.save.characterClass);
        const slotRecord: Record<string, unknown> = {
          userId: uid,
          slotId: id,
          characterClass: charClass,
          ...mutable,
          updatedAt: nowMs,
        };
        if (mutation.preserveServerCash) {
          const prevCash = prevBlob?.slots[id]?.cash ?? lastSyncedAccountCash.get(uid);
          if (typeof prevCash === 'number' && Number.isFinite(prevCash)) {
            slotRecord.cash = prevCash;
          }
        }
        nextSlots[id] = slotRecord;
      }
      continue;
    }

    if (deletedSet.has(id)) continue;

    const cachedSlot = prevBlob?.slots[id] ?? lastSyncedServerData.get(`${uid}:${id}`);
    if (cachedSlot && typeof cachedSlot === 'object') {
      nextSlots[id] = { ...cachedSlot, userId: uid, slotId: id };
      continue;
    }

    const localMeta = readLocalCharacterSlotWithMeta(uid, id, allowGm);
    if (localMeta) {
      const localMutable = buildMutableCharacterFields(user, localMeta.save);
      nextSlots[id] = {
        userId: uid,
        slotId: id,
        characterClass: sanitizeCharacterClass(localMeta.save.characterClass),
        ...localMutable,
        updatedAt: localMeta.updatedAt || nowMs,
      };
    }
  }

  const resolvedActive: CharacterSlotId | null =
    mutation.activeSlotId !== undefined
      ? mutation.activeSlotId
      : !mutation.deleteSlot
        ? mutation.slotId
        : (prevBlob?.activeSlotId && nextSlots[prevBlob.activeSlotId]
            ? prevBlob.activeSlotId
            : (CHARACTER_SLOT_IDS.find((id) => Boolean(nextSlots[id])) ?? null));

  const deletedList = Array.from(deletedSet);
  return {
    version: 1,
    resetEpoch: CHARACTER_RESET_EPOCH,
    uid,
    activeSlotId: resolvedActive,
    slots: nextSlots,
    ...(deletedList.length > 0 ? { deletedSlotIds: deletedList } : {}),
    updatedAt: nowMs,
  };
}

function stableJson(val: unknown): string {
  const sortVal = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sortVal);
    if (v && typeof v === 'object') {
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(v as Record<string, unknown>).sort()) {
        sorted[key] = sortVal((v as Record<string, unknown>)[key]);
      }
      return sorted;
    }
    return v;
  };
  try {
    return JSON.stringify(sortVal(val));
  } catch {
    return '__unserializable__';
  }
}

export async function wipeAccountCharactersForFreshStart(
  user: User,
  options?: {
    remoteBlob?: RemoteAccountSaveBlob | null;
    saveApiConfigured?: boolean;
  },
): Promise<{ cash: number }> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }

  let preservedCash = clampInt(readLocalAccountCash(uid) ?? 0, 0, 0, 100_000_000);
  const candidateNames = new Set<string>();
  const leaderGuildsToDelete = new Map<string, string>();

  const collectFromRawRecord = (raw: unknown): void => {
    if (!raw || typeof raw !== 'object') return;
    const rec = raw as Record<string, unknown>;
    if (typeof rec.displayName === 'string' && rec.displayName.trim()) {
      candidateNames.add(rec.displayName.trim());
    }
    if (typeof rec.cash === 'number' && Number.isFinite(rec.cash)) {
      preservedCash = Math.max(preservedCash, clampInt(rec.cash, 0, 0, 100_000_000));
    }
    if (
      rec.guildRole === 'leader' &&
      typeof rec.guildId === 'string' &&
      MAP_ID_PATTERN.test(rec.guildId)
    ) {
      leaderGuildsToDelete.set(rec.guildId, typeof rec.guildName === 'string' ? rec.guildName : '');
    }
  };

  if (options?.remoteBlob?.slots) {
    for (const slotId of CHARACTER_SLOT_IDS) {
      collectFromRawRecord(options.remoteBlob.slots[slotId]);
    }
  }
  const localSlots = readLocalCharacterSlots(uid, true);
  for (const slotId of CHARACTER_SLOT_IDS) {
    collectFromRawRecord(localSlots[slotId]);
  }

  if (USE_REALTIME_DATABASE && rtdb) {
    for (const slotId of CHARACTER_SLOT_IDS) {
      const slotSnap = await withFirestoreTimeout(
        rtdbGet(rtdbRef(rtdb, `users/${uid}/characters/${slotId}`)),
        5000,
      ).catch(() => null);
      if (slotSnap?.exists()) {
        collectFromRawRecord(slotSnap.val());
        await withFirestoreTimeout(
          rtdbRemove(rtdbRef(rtdb, `users/${uid}/characters/${slotId}`)),
          5000,
        ).catch(() => undefined);
      }
    }
    for (const name of candidateNames) {
      const nameKey = encodeCharacterNameKey(name);
      const nameSnap = await withFirestoreTimeout(
        rtdbGet(rtdbRef(rtdb, `characterNames/${nameKey}`)),
        5000,
      ).catch(() => null);
      if (nameSnap?.exists() && (nameSnap.val() as { ownerUid?: string })?.ownerUid === uid) {
        await withFirestoreTimeout(
          rtdbRemove(rtdbRef(rtdb, `characterNames/${nameKey}`)),
          5000,
        ).catch(() => undefined);
      }
    }
    await ensureUserAccountDoc(activeUser, undefined, false, true, preservedCash, {
      resetEpoch: CHARACTER_RESET_EPOCH,
      clearActiveSlot: true,
    });
  } else {
    try {
      const userSnap = await withFirestoreTimeout(getDocFromServer(doc(db, 'users', uid)), 6000).catch(
        () => null,
      );
      if (userSnap?.exists()) {
        const d = userSnap.data() as Record<string, unknown>;
        if (typeof d.cash === 'number' && Number.isFinite(d.cash)) {
          preservedCash = clampInt(d.cash, 0, 0, 100_000_000);
        }
      }

      const charsColRef = collection(db, 'users', uid, 'characters');
      const colSnap = await withFirestoreTimeout(getDocsFromServer(charsColRef), 8000).catch(() => null);
      const docIdsToDelete = new Set<string>(CHARACTER_SLOT_IDS);
      if (colSnap) {
        colSnap.forEach((docSnap) => {
          docIdsToDelete.add(docSnap.id);
          collectFromRawRecord(docSnap.data());
        });
      }

      const legacyRootSnap = await withFirestoreTimeout(
        getDocFromServer(doc(db, 'playerSaves', uid)),
        6000,
      ).catch(() => null);
      if (legacyRootSnap?.exists()) {
        collectFromRawRecord(legacyRootSnap.data());
      }

      for (const docId of docIdsToDelete) {
        await withFirestoreTimeout(
          deleteDoc(doc(db, 'users', uid, 'characters', docId)),
          6000,
        ).catch(() => undefined);
      }
      if (legacyRootSnap?.exists()) {
        await withFirestoreTimeout(deleteDoc(doc(db, 'playerSaves', uid)), 6000).catch(() => undefined);
      }
      for (const slotId of CHARACTER_SLOT_IDS) {
        await removeLeaderboardSlot(activeUser, slotId).catch(() => undefined);
      }
      for (const name of candidateNames) {
        const nameKey = encodeCharacterNameKey(name);
        const nameRef = doc(db, 'characterNames', nameKey);
        const nameSnap = await withFirestoreTimeout(getDocFromServer(nameRef), 5000).catch(() => null);
        if (nameSnap?.exists() && (nameSnap.data() as { ownerUid?: string })?.ownerUid === uid) {
          await withFirestoreTimeout(deleteDoc(nameRef), 5000).catch(() => undefined);
        }
      }
      for (const [guildId, guildName] of leaderGuildsToDelete.entries()) {
        await withFirestoreTimeout(deleteDoc(doc(db, 'guilds', guildId)), 5000).catch(() => undefined);
        await withFirestoreTimeout(deleteDoc(doc(db, 'guildRankings', guildId)), 5000).catch(() => undefined);
        if (guildName) {
          const gKey = encodeGuildNameKey(guildName);
          const gNameRef = doc(db, 'guildNames', gKey);
          const gNameSnap = await withFirestoreTimeout(getDocFromServer(gNameRef), 5000).catch(() => null);
          if (gNameSnap?.exists() && (gNameSnap.data() as { ownerUid?: string })?.ownerUid === uid) {
            await withFirestoreTimeout(deleteDoc(gNameRef), 5000).catch(() => undefined);
          }
        }
      }

      await ensureUserAccountDoc(activeUser, undefined, false, true, preservedCash, {
        resetEpoch: CHARACTER_RESET_EPOCH,
        clearActiveSlot: true,
      });
    } catch (wipeErr) {
      console.warn('[FreshReset] Firestore cleanup partial notice:', wipeErr);
    }
  }

  const saveApiConfigured = options?.saveApiConfigured ?? (await isSaveApiAvailable().catch(() => false));
  if (saveApiConfigured) {
    const nowMs = Date.now();
    const emptyBlob: RemoteAccountSaveBlob = {
      version: 1,
      resetEpoch: CHARACTER_RESET_EPOCH,
      uid,
      activeSlotId: null,
      slots: {},
      deletedSlotIds: [...CHARACTER_SLOT_IDS],
      updatedAt: nowMs,
    };
    await saveToSaveApi(uid, emptyBlob, nowMs).catch((err) => {
      console.warn('[FreshReset] Save API clear skipped (using epoch marker + Firestore):', err);
    });
  }

  clearAllAccountLocalStorageCaches(uid);
  lastSyncedAccountCash.set(uid, preservedCash);
  if (isGmAccountEmail(activeUser.email)) {
    writeLocalAccountCash(uid, preservedCash);
  }
  markLocalFreshResetEpoch(uid);
  return { cash: preservedCash };
}

export async function loadCharacterSlotsWithMeta(user: User): Promise<CharacterSlotsLoadResult> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }
  const allowGm = isSuperGmEmail(activeUser.email);
  const preserveGmAccount = isGmAccountEmail(activeUser.email);
  const fallbackName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
  const slots: CharacterSlotsMap = {};
  const usedLocalNewerSlots: CharacterSlotId[] = [];

  // Purge stale browser storage caches on load
  if (!preserveGmAccount) {
    purgeLegacyPlayerStorageCaches(null);
  }

  let saveApiProbe: Awaited<ReturnType<typeof loadFromSaveApi>> | null = null;
  try {
    saveApiProbe = await loadFromSaveApi(uid);
  } catch (err) {
    const errDetail = err instanceof Error ? err.message : String(err ?? 'Unknown Save API error');
    console.warn(
      `[SaveAPI] Load failed — falling back to Firebase Firestore (users/${uid}/characters):`,
      errDetail,
    );
    saveApiProbe = null;
  }

  let activeSlotFromAccount: CharacterSlotId | null = null;
  let accountCashFromAccount: number | null = null;
  let accountResetEpoch = 0;
  let accountDocExists = false;
  let accountDocReadOk = false;

  if (USE_REALTIME_DATABASE && rtdb) {
    const meta = await ensureUserAccountDoc(activeUser).catch(
      (): UserAccountMeta => ({ activeSlotId: null, legacyMigrated: false, resetEpoch: 0 }),
    );
    accountDocReadOk = true;
    accountDocExists = true;
    activeSlotFromAccount = meta.activeSlotId;
    accountResetEpoch = meta.resetEpoch ?? 0;
    if (typeof meta.cash === 'number' && Number.isFinite(meta.cash)) {
      accountCashFromAccount = clampInt(meta.cash, 0, 0, 100_000_000);
      lastSyncedAccountCash.set(uid, accountCashFromAccount);
    }
  } else {
    await withFirestoreTimeout(getDocFromServer(doc(db, 'users', uid)), 6000)
      .then((snap) => {
        accountDocReadOk = true;
        if (snap.exists()) {
          accountDocExists = true;
          const d = snap.data() as Record<string, unknown>;
          activeSlotFromAccount = sanitizeSlotId(d.activeSlotId) ?? null;
          accountResetEpoch =
            typeof d.resetEpoch === 'number' && Number.isFinite(d.resetEpoch)
              ? clampInt(d.resetEpoch, 0, 0, 10_000)
              : 0;
          if (typeof d.cash === 'number' && Number.isFinite(d.cash)) {
            accountCashFromAccount = clampInt(d.cash, 0, 0, 100_000_000);
            lastSyncedAccountCash.set(uid, accountCashFromAccount);
          }
        }
      })
      .catch(() => undefined);
  }

  const saveWorkerNeedsWipe = Boolean(
    saveApiProbe?.found && (saveApiProbe.blob?.resetEpoch ?? 0) < CHARACTER_RESET_EPOCH,
  );
  const accountNeedsWipe = accountDocReadOk
    ? !accountDocExists
      ? !hasLocalFreshResetEpoch(uid)
      : accountResetEpoch < CHARACTER_RESET_EPOCH
    : !hasLocalFreshResetEpoch(uid);

  if (saveWorkerNeedsWipe || accountNeedsWipe) {
    const wipeRes = await wipeAccountCharactersForFreshStart(activeUser, {
      remoteBlob: saveApiProbe?.blob ?? null,
      saveApiConfigured: Boolean(saveApiProbe?.configured),
    });
    activeSlotFromAccount = null;
    accountCashFromAccount = wipeRes.cash;
    accountResetEpoch = CHARACTER_RESET_EPOCH;
    if (saveApiProbe?.configured) {
      saveApiProbe = {
        configured: true,
        found: false,
        blob: null,
        updatedAt: Date.now(),
      };
    }
  } else {
    markLocalFreshResetEpoch(uid);
  }

  const deletedSet = new Set<CharacterSlotId>(saveApiProbe?.blob?.deletedSlotIds ?? []);

  // Primary backend: Save Worker (`GET ${SAVE_API_URL}/load/${uid}`) when it actually holds epoch-valid slots
  if (saveApiProbe?.configured && saveApiProbe.found && saveApiProbe.blob) {
    for (const slotId of CHARACTER_SLOT_IDS) {
      const raw = saveApiProbe.blob.slots[slotId];
      if (raw && typeof raw === 'object') {
        const rawWithIds: Record<string, unknown> = { ...raw, userId: uid, slotId };
        lastSyncedServerData.set(`${uid}:${slotId}`, rawWithIds);
        const serverUpdatedAt = extractSaveEpochMs(rawWithIds.updatedAt) || saveApiProbe.updatedAt;
        const parsed = parsePlayerSaveDoc(uid, rawWithIds, fallbackName, allowGm);
        const strictSlotSave: PlayerSaveData = {
          ...parsed,
          userId: uid,
          slotId,
          ...(serverUpdatedAt > 0 ? { updatedAt: serverUpdatedAt } : {}),
        };
        const localMeta = preserveGmAccount
          ? readLocalCharacterSlotWithMeta(uid, slotId, allowGm)
          : null;
        if (
          localMeta &&
          localMeta.save.characterClass === strictSlotSave.characterClass &&
          localMeta.updatedAt > serverUpdatedAt + 1000
        ) {
          const mergedNewer: PlayerSaveData = {
            ...localMeta.save,
            userId: uid,
            slotId,
            characterNameLocked: strictSlotSave.characterNameLocked || localMeta.save.characterNameLocked,
            displayName: strictSlotSave.characterNameLocked ? strictSlotSave.displayName : localMeta.save.displayName,
            saveRevision: Math.max(strictSlotSave.saveRevision ?? 0, localMeta.save.saveRevision ?? 0),
            updatedAt: localMeta.updatedAt,
          };
          slots[slotId] = mergedNewer;
          usedLocalNewerSlots.push(slotId);
          enqueuePendingSync(uid, slotId, mergedNewer, localMeta.updatedAt, 'offline', undefined, true);
        } else {
          slots[slotId] = strictSlotSave;
          writeLocalCharacterSlot(uid, slotId, strictSlotSave, serverUpdatedAt || Date.now());
          removePendingSyncEntry(uid, slotId);
          void syncCharacterToLeaderboard(activeUser, strictSlotSave);
        }
      } else {
        removeLocalCharacterSlot(uid, slotId, !preserveGmAccount);
      }
    }

    if (Object.keys(slots).length > 0) {
      clearStoryQuestsForMissingSlots(uid, slots);
      const resolvedAccountCash =
        accountCashFromAccount !== null
          ? accountCashFromAccount
          : clampInt(
              CHARACTER_SLOT_IDS.reduce((sum, id) => sum + (slots[id]?.cash ?? 0), 0),
              0,
              0,
              100_000_000,
            );
      if (preserveGmAccount) {
        writeLocalAccountCash(uid, resolvedAccountCash);
      }
      for (const slotId of CHARACTER_SLOT_IDS) {
        if (slots[slotId]) {
          slots[slotId] = { ...slots[slotId]!, cash: resolvedAccountCash };
          if (preserveGmAccount) {
            writeLocalCharacterSlot(
              uid,
              slotId,
              slots[slotId]!,
              extractSaveEpochMs(slots[slotId]!.updatedAt) || Date.now(),
            );
          }
        }
      }
      const resolvedActiveSlot =
        (saveApiProbe.blob.activeSlotId && slots[saveApiProbe.blob.activeSlotId]
          ? saveApiProbe.blob.activeSlotId
          : null) ??
        (activeSlotFromAccount && slots[activeSlotFromAccount] ? activeSlotFromAccount : null) ??
        (CHARACTER_SLOT_IDS.find((id) => Boolean(slots[id])) ?? null);

      return {
        slots,
        activeSlotId: resolvedActiveSlot,
        fromServer: true,
        usedLocalNewerSlots,
      };
    }
  }

  // Fallback / Firestore source (covers Save Worker 404 when characters were created/saved directly on Firestore)
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const activeRtdb = rtdb;
      const [accountMeta, slotSnaps] = await Promise.all([
        ensureUserAccountDoc(activeUser).catch(
          (): UserAccountMeta => ({ activeSlotId: null, legacyMigrated: false }),
        ),
        withFirestoreTimeout(
          Promise.all(
            CHARACTER_SLOT_IDS.map((slotId) => rtdbGet(rtdbRef(activeRtdb, `users/${uid}/characters/${slotId}`))),
          ),
          10000,
        ),
      ]);
      CHARACTER_SLOT_IDS.forEach((slotId, index) => {
        if (deletedSet.has(slotId)) return;
        const snap = slotSnaps[index];
        if (snap && snap.exists()) {
          const raw: Record<string, unknown> = { ...(snap.val() as Record<string, unknown>), userId: uid, slotId };
          lastSyncedServerData.set(`${uid}:${slotId}`, raw);
          const serverUpdatedAt = extractSaveEpochMs(raw.updatedAt);
          const parsed = parsePlayerSaveDoc(uid, raw, fallbackName, allowGm);
          const strictSlotSave: PlayerSaveData = {
            ...parsed,
            userId: uid,
            slotId,
            ...(serverUpdatedAt > 0 ? { updatedAt: serverUpdatedAt } : {}),
          };
          slots[slotId] = strictSlotSave;
          writeLocalCharacterSlot(uid, slotId, strictSlotSave, serverUpdatedAt || Date.now());
          removePendingSyncEntry(uid, slotId);
        } else {
          removeLocalCharacterSlot(uid, slotId);
        }
      });
      const resolvedAccountCash =
        typeof accountMeta.cash === 'number' && Number.isFinite(accountMeta.cash)
          ? clampInt(accountMeta.cash, 0, 0, 100_000_000)
          : clampInt(accountCashFromAccount ?? 0, 0, 0, 100_000_000);
      writeLocalAccountCash(uid, resolvedAccountCash);
      for (const slotId of CHARACTER_SLOT_IDS) {
        if (slots[slotId]) {
          slots[slotId] = { ...slots[slotId]!, cash: resolvedAccountCash };
        }
      }
      const resolvedActiveSlot =
        accountMeta.activeSlotId && slots[accountMeta.activeSlotId]
          ? accountMeta.activeSlotId
          : (CHARACTER_SLOT_IDS.find((id) => Boolean(slots[id])) ?? null);
      return {
        slots,
        activeSlotId: resolvedActiveSlot,
        fromServer: true,
        usedLocalNewerSlots,
      };
    }

    const charsColRef = collection(db, 'users', uid, 'characters');
    const fetchedRawByDocId = new Map<string, Record<string, unknown>>();
    let serverReadSucceeded = false;
    let quotaHitDuringLoad = false;

    const loadAllViaCollection = async (): Promise<void> => {
      const colSnap = await withFirestoreTimeout(getDocsFromServer(charsColRef), 10000);
      colSnap.forEach((docSnap) => {
        fetchedRawByDocId.set(docSnap.id, docSnap.data() as Record<string, unknown>);
      });
      serverReadSucceeded = true;
    };

    const loadViaDeterministicSlots = async (): Promise<void> => {
      const slotSnaps = await withFirestoreTimeout(
        Promise.all(
          CHARACTER_SLOT_IDS.map((slotId) =>
            getDocFromServer(doc(db, 'users', uid, 'characters', slotId)),
          ),
        ),
        10000,
      );
      CHARACTER_SLOT_IDS.forEach((slotId, index) => {
        const docSnap = slotSnaps[index];
        if (docSnap && docSnap.exists()) {
          fetchedRawByDocId.set(slotId, docSnap.data() as Record<string, unknown>);
        }
      });
      serverReadSucceeded = true;
    };

    try {
      await loadAllViaCollection();
    } catch (firstErr) {
      if (isFirestoreQuotaError(firstErr)) {
        quotaHitDuringLoad = true;
        throw firstErr;
      }
      if (isFirebasePermissionError(firstErr)) {
        await activeUser.getIdToken(true).catch(() => undefined);
        try {
          await loadAllViaCollection();
        } catch {
          await loadViaDeterministicSlots();
        }
      } else {
        try {
          await loadViaDeterministicSlots();
        } catch (secondErr) {
          if (isFirestoreQuotaError(secondErr)) {
            quotaHitDuringLoad = true;
            throw secondErr;
          }
          const cachedSnap = await withFirestoreTimeout(getDocs(charsColRef), 6000);
          cachedSnap.forEach((docSnap) => {
            fetchedRawByDocId.set(docSnap.id, docSnap.data() as Record<string, unknown>);
          });
          serverReadSucceeded = !cachedSnap.metadata.fromCache;
        }
      }
    }

    fetchedRawByDocId.forEach((raw, docId) => {
      if ((CHARACTER_SLOT_IDS as readonly string[]).includes(docId)) {
        const slotId = docId as CharacterSlotId;
        if (deletedSet.has(slotId)) return;
        lastSyncedServerData.set(`${uid}:${slotId}`, raw);
        const serverUpdatedAt = extractSaveEpochMs(raw.updatedAt);
        const parsed = parsePlayerSaveDoc(
          uid,
          { ...raw, userId: uid, slotId },
          fallbackName,
          allowGm,
        );
        const strictSlotSave: PlayerSaveData = {
          ...parsed,
          userId: uid,
          slotId,
          ...(serverUpdatedAt > 0 ? { updatedAt: serverUpdatedAt } : {}),
        };
        const localMeta = preserveGmAccount
          ? readLocalCharacterSlotWithMeta(uid, slotId, allowGm)
          : null;
        if (
          localMeta &&
          localMeta.save.characterClass === strictSlotSave.characterClass &&
          localMeta.updatedAt > serverUpdatedAt + 1000
        ) {
          const mergedNewer: PlayerSaveData = {
            ...localMeta.save,
            userId: uid,
            slotId,
            characterNameLocked: strictSlotSave.characterNameLocked || localMeta.save.characterNameLocked,
            displayName: strictSlotSave.characterNameLocked ? strictSlotSave.displayName : localMeta.save.displayName,
            saveRevision: Math.max(strictSlotSave.saveRevision ?? 0, localMeta.save.saveRevision ?? 0),
            updatedAt: localMeta.updatedAt,
          };
          slots[slotId] = mergedNewer;
          usedLocalNewerSlots.push(slotId);
          enqueuePendingSync(uid, slotId, mergedNewer, localMeta.updatedAt, 'offline', undefined, true);
        } else {
          slots[slotId] = strictSlotSave;
          writeLocalCharacterSlot(uid, slotId, strictSlotSave, serverUpdatedAt || Date.now());
          removePendingSyncEntry(uid, slotId);
          void syncCharacterToLeaderboard(activeUser, strictSlotSave);
        }
      }
    });

    if (serverReadSucceeded) {
      CHARACTER_SLOT_IDS.forEach((slotId) => {
        if (!slots[slotId]) {
          removeLocalCharacterSlot(uid, slotId, false);
        }
      });
    } else if (preserveGmAccount) {
      const localSlots = readLocalCharacterSlots(uid, allowGm);
      for (const slotId of CHARACTER_SLOT_IDS) {
        if (!slots[slotId] && localSlots[slotId] && !deletedSet.has(slotId)) {
          slots[slotId] = localSlots[slotId];
        }
      }
    }

    clearStoryQuestsForMissingSlots(uid, slots);

    const legacySlotCashSum = clampInt(
      CHARACTER_SLOT_IDS.reduce((sum, id) => sum + (slots[id]?.cash ?? 0), 0),
      0,
      0,
      100_000_000,
    );
    let resolvedAccountCash: number;
    if (accountCashFromAccount !== null) {
      resolvedAccountCash = accountCashFromAccount;
    } else if (accountDocReadOk) {
      resolvedAccountCash = legacySlotCashSum;
    } else {
      resolvedAccountCash = readLocalAccountCash(uid) ?? legacySlotCashSum;
    }

    writeLocalAccountCash(uid, resolvedAccountCash);
    for (const slotId of CHARACTER_SLOT_IDS) {
      if (slots[slotId]) {
        slots[slotId] = { ...slots[slotId]!, cash: resolvedAccountCash };
        writeLocalCharacterSlot(
          uid,
          slotId,
          slots[slotId]!,
          extractSaveEpochMs(slots[slotId]!.updatedAt) || Date.now(),
        );
      }
    }

    if (accountDocReadOk && (accountCashFromAccount === null || accountResetEpoch < CHARACTER_RESET_EPOCH)) {
      const nextSlotHint = !activeSlotFromAccount && slots.slot_1 ? 'slot_1' : undefined;
      void ensureUserAccountDoc(
        activeUser,
        nextSlotHint,
        false,
        true,
        accountCashFromAccount === null ? resolvedAccountCash : undefined,
        { resetEpoch: CHARACTER_RESET_EPOCH },
      );
    }

    const resolvedActiveSlot =
      activeSlotFromAccount && slots[activeSlotFromAccount]
        ? activeSlotFromAccount
        : (CHARACTER_SLOT_IDS.find((id) => Boolean(slots[id])) ?? null);

    return {
      slots,
      activeSlotId: resolvedActiveSlot,
      fromServer: serverReadSucceeded,
      quotaExceeded: quotaHitDuringLoad,
      usedLocalNewerSlots,
    };
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}/characters`);
    }
    const quotaHit = isFirestoreQuotaError(err);
    console.warn(
      quotaHit
        ? 'loadCharacterSlotsWithMeta quota exceeded fallback (using localStorage):'
        : 'loadCharacterSlotsWithMeta offline/timeout fallback (using localStorage):',
      err,
    );
    const localSlots = readLocalCharacterSlots(uid, allowGm);
    return {
      slots: localSlots,
      activeSlotId: CHARACTER_SLOT_IDS.find((id) => Boolean(localSlots[id])) ?? null,
      fromServer: false,
      quotaExceeded: quotaHit,
    };
  }
}

export async function loadCharacterSlots(user: User): Promise<CharacterSlotsMap> {
  const res = await loadCharacterSlotsWithMeta(user);
  return res.slots;
}

export async function loadSingleCharacterSlot(
  user: User,
  slotId: CharacterSlotId,
): Promise<PlayerSaveData | null> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid) || !(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    return null;
  }
  const allowGm = isSuperGmEmail(activeUser.email);
  const preserveGmAccount = isGmAccountEmail(activeUser.email);
  const fallbackName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
  const slotPath = `users/${uid}/characters/${slotId}`;

  try {
    const saveApiProbe = await loadFromSaveApi(uid);
    if (saveApiProbe.configured) {
      const cashSnap = await withFirestoreTimeout(getDocFromServer(doc(db, 'users', uid)), 5000).catch(() => null);
      const remoteCash =
        cashSnap && cashSnap.exists() && typeof cashSnap.data()?.cash === 'number'
          ? clampInt(cashSnap.data()?.cash, 0, 0, 100_000_000)
          : null;
      const raw = saveApiProbe.blob?.slots[slotId];
      if (!raw || typeof raw !== 'object') {
        const localMeta = preserveGmAccount
          ? readLocalCharacterSlotWithMeta(uid, slotId, allowGm)
          : null;
        const hasPending = preserveGmAccount
          ? readPendingSyncQueue().some((e) => e.uid === uid && e.slotId === slotId)
          : false;
        if (localMeta && hasPending) {
          const accountCash = remoteCash ?? readLocalAccountCash(uid) ?? localMeta.save.cash ?? 0;
          return { ...localMeta.save, cash: accountCash };
        }
        return null;
      }
      const rawWithIds: Record<string, unknown> = { ...raw, userId: uid, slotId };
      lastSyncedServerData.set(`${uid}:${slotId}`, rawWithIds);
      const serverUpdatedAt = extractSaveEpochMs(rawWithIds.updatedAt) || saveApiProbe.updatedAt;
      const parsed = parsePlayerSaveDoc(uid, rawWithIds, fallbackName, allowGm);
      const accountCash =
        remoteCash ?? (preserveGmAccount ? readLocalAccountCash(uid) : null) ?? parsed.cash ?? 0;
      if (remoteCash !== null) {
        lastSyncedAccountCash.set(uid, remoteCash);
      }
      if (preserveGmAccount) {
        writeLocalAccountCash(uid, accountCash);
      }
      const strictSlotSave: PlayerSaveData = {
        ...parsed,
        userId: uid,
        slotId,
        cash: accountCash,
        ...(serverUpdatedAt > 0 ? { updatedAt: serverUpdatedAt } : {}),
      };
      const localMeta = preserveGmAccount
        ? readLocalCharacterSlotWithMeta(uid, slotId, allowGm)
        : null;
      if (
        localMeta &&
        localMeta.save.characterClass === strictSlotSave.characterClass &&
        localMeta.updatedAt > serverUpdatedAt + 1000
      ) {
        const merged: PlayerSaveData = {
          ...localMeta.save,
          userId: uid,
          slotId,
          cash: accountCash,
          characterNameLocked: strictSlotSave.characterNameLocked || localMeta.save.characterNameLocked,
          displayName: strictSlotSave.characterNameLocked ? strictSlotSave.displayName : localMeta.save.displayName,
          saveRevision: Math.max(strictSlotSave.saveRevision ?? 0, localMeta.save.saveRevision ?? 0),
          updatedAt: localMeta.updatedAt,
        };
        writeLocalCharacterSlot(uid, slotId, merged, localMeta.updatedAt);
        enqueuePendingSync(uid, slotId, merged, localMeta.updatedAt, 'offline', undefined, true);
        return merged;
      }
      if (preserveGmAccount) {
        writeLocalCharacterSlot(uid, slotId, strictSlotSave, serverUpdatedAt || Date.now());
      } else {
        removeLocalCharacterSlot(uid, slotId, true);
      }
      removePendingSyncEntry(uid, slotId);
      return strictSlotSave;
    }
  } catch (saveApiErr) {
    console.warn(
      `[SaveAPI] loadSingleCharacterSlot(${slotId}) failed — falling back to Firebase Firestore:`,
      saveApiErr,
    );
    // Fall through to Firebase Firestore / RTDB loader below.
  }

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const [userCashSnap, snap] = await Promise.all([
        withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, `users/${uid}/cash`)), 6000).catch(() => null),
        withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, slotPath)), 6000),
      ]);
      if (!snap.exists()) {
        removeLocalCharacterSlot(uid, slotId);
        return null;
      }
      const raw: Record<string, unknown> = { ...(snap.val() as Record<string, unknown>), userId: uid, slotId };
      lastSyncedServerData.set(`${uid}:${slotId}`, raw);
      const serverUpdatedAt = extractSaveEpochMs(raw.updatedAt);
      const parsed = parsePlayerSaveDoc(uid, raw, fallbackName, allowGm);
      const rawAccountCash = userCashSnap && userCashSnap.exists() ? userCashSnap.val() : null;
      const accountCash =
        typeof rawAccountCash === 'number' && Number.isFinite(rawAccountCash)
          ? clampInt(rawAccountCash, 0, 0, 100_000_000)
          : (readLocalAccountCash(uid) ?? parsed.cash ?? 0);
      if (typeof rawAccountCash === 'number' && Number.isFinite(rawAccountCash)) {
        lastSyncedAccountCash.set(uid, accountCash);
      }
      writeLocalAccountCash(uid, accountCash);

      const strictSlotSave: PlayerSaveData = {
        ...parsed,
        userId: uid,
        slotId,
        cash: accountCash,
        ...(serverUpdatedAt > 0 ? { updatedAt: serverUpdatedAt } : {}),
      };
      const localMeta = readLocalCharacterSlotWithMeta(uid, slotId, allowGm);
      if (
        localMeta &&
        localMeta.save.characterClass === strictSlotSave.characterClass &&
        localMeta.updatedAt > serverUpdatedAt + 1000
      ) {
        const merged: PlayerSaveData = {
          ...localMeta.save,
          userId: uid,
          slotId,
          cash: accountCash,
          characterNameLocked: strictSlotSave.characterNameLocked || localMeta.save.characterNameLocked,
          displayName: strictSlotSave.characterNameLocked ? strictSlotSave.displayName : localMeta.save.displayName,
          updatedAt: localMeta.updatedAt,
        };
        writeLocalCharacterSlot(uid, slotId, merged, localMeta.updatedAt);
        enqueuePendingSync(uid, slotId, merged, localMeta.updatedAt, 'offline', undefined, true);
        return merged;
      }
      writeLocalCharacterSlot(uid, slotId, strictSlotSave, serverUpdatedAt || Date.now());
      removePendingSyncEntry(uid, slotId);
      return strictSlotSave;
    }

    const [accountSnap, docSnap] = await Promise.all([
      withFirestoreTimeout(getDocFromServer(doc(db, 'users', uid)), 6000).catch(() => null),
      withFirestoreTimeout(getDocFromServer(doc(db, 'users', uid, 'characters', slotId)), 8000),
    ]);
    if (!docSnap.exists()) {
      removeLocalCharacterSlot(uid, slotId);
      return null;
    }
    const raw: Record<string, unknown> = { ...(docSnap.data() as Record<string, unknown>), userId: uid, slotId };
    lastSyncedServerData.set(`${uid}:${slotId}`, raw);
    const serverUpdatedAt = extractSaveEpochMs(raw.updatedAt);
    const parsed = parsePlayerSaveDoc(uid, raw, fallbackName, allowGm);
    const rawAccountCash = accountSnap && accountSnap.exists() ? accountSnap.data()?.cash : null;
    const accountCash =
      typeof rawAccountCash === 'number' && Number.isFinite(rawAccountCash)
        ? clampInt(rawAccountCash, 0, 0, 100_000_000)
        : (readLocalAccountCash(uid) ?? parsed.cash ?? 0);
    if (typeof rawAccountCash === 'number' && Number.isFinite(rawAccountCash)) {
      lastSyncedAccountCash.set(uid, accountCash);
    }
    writeLocalAccountCash(uid, accountCash);

    const strictSlotSave: PlayerSaveData = {
      ...parsed,
      userId: uid,
      slotId,
      cash: accountCash,
      ...(serverUpdatedAt > 0 ? { updatedAt: serverUpdatedAt } : {}),
    };
    const localMeta = readLocalCharacterSlotWithMeta(uid, slotId, allowGm);
    if (
      localMeta &&
      localMeta.save.characterClass === strictSlotSave.characterClass &&
      localMeta.updatedAt > serverUpdatedAt + 1000
    ) {
      const merged: PlayerSaveData = {
        ...localMeta.save,
        userId: uid,
        slotId,
        cash: accountCash,
        characterNameLocked: strictSlotSave.characterNameLocked || localMeta.save.characterNameLocked,
        displayName: strictSlotSave.characterNameLocked ? strictSlotSave.displayName : localMeta.save.displayName,
        saveRevision: Math.max(strictSlotSave.saveRevision ?? 0, localMeta.save.saveRevision ?? 0),
        updatedAt: localMeta.updatedAt,
      };
      writeLocalCharacterSlot(uid, slotId, merged, localMeta.updatedAt);
      enqueuePendingSync(uid, slotId, merged, localMeta.updatedAt, 'offline', undefined, true);
      return merged;
    }
    writeLocalCharacterSlot(uid, slotId, strictSlotSave, serverUpdatedAt || Date.now());
    removePendingSyncEntry(uid, slotId);
    return strictSlotSave;
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, slotPath);
    }
    console.warn(`loadSingleCharacterSlot(${slotId}) fallback to localStorage:`, err);
    const localSlots = readLocalCharacterSlots(uid, allowGm);
    return localSlots[slotId] ?? null;
  }
}

export async function setActiveCharacterSlot(
  user: User,
  slotId: CharacterSlotId,
): Promise<void> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  if (!MAP_ID_PATTERN.test(activeUser.uid) || !(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    return;
  }
  await ensureUserAccountDoc(activeUser, slotId, false, true);
}

function normalizeCharacterNameForKey(rawName: string): string {
  return rawName.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function encodeCharacterNameKey(rawName: string): string {
  const normalized = normalizeCharacterNameForKey(rawName);
  const bytes = new TextEncoder().encode(normalized);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `n_${hex}`;
}

export async function isCharacterNameAvailable(
  rawDisplayName: string,
  allowGm = false,
): Promise<{ available: boolean; reason?: string }> {
  const check = validateCharacterName(rawDisplayName, { minLength: 2, maxLength: 24, allowGm });
  if (!check.ok) {
    return { available: false, reason: check.reason };
  }
  const nameKey = encodeCharacterNameKey(check.cleanName);
  const namePath = `characterNames/${nameKey}`;
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, namePath)), 6000);
      if (snap.exists()) {
        return { available: false, reason: `ชื่อตัวละคร "${check.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น` };
      }
      return { available: true };
    }
    const snap = await withFirestoreTimeout(getDocFromServer(doc(db, 'characterNames', nameKey)), 8000);
    if (snap.exists()) {
      return { available: false, reason: `ชื่อตัวละคร "${check.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น` };
    }
    return { available: true };
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, namePath);
    }
    throw err;
  }
}

export async function createCharacterSlot(
  user: User,
  slotId: CharacterSlotId,
  rawDisplayName: string,
  characterClass: CharacterClass,
): Promise<PlayerSaveData> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }
  if (!(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    throw new Error('สล็อตตัวละครไม่ถูกต้อง (รองรับสูงสุด 4 สล็อต)');
  }
  const allowGm = isSuperGmEmail(activeUser.email);
  const nameCheck = validateCharacterName(rawDisplayName, { minLength: 2, maxLength: 24, allowGm });
  if (!nameCheck.ok) {
    throw new Error(nameCheck.reason);
  }

  const normalizedName = normalizeCharacterNameForKey(nameCheck.cleanName);
  const nameKey = encodeCharacterNameKey(nameCheck.cleanName);

  const starter = buildInitialGuestSave(uid, nameCheck.cleanName, characterClass, slotId);
  starter.characterNameLocked = true;
  starter.weaponMode =
    characterClass === 'elf'
      ? 'bow'
      : characterClass === 'mage'
        ? 'orb'
        : characterClass === 'assassin'
          ? 'dagger'
          : 'sword';

  const mutable = buildMutableCharacterFields(activeUser, starter);
  const slotPath = `users/${uid}/characters/${slotId}`;

  const accountDisplayName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
  const accountEmail = (activeUser.email ?? '').slice(0, 320);

  const useSaveApi = await isSaveApiAvailable();
  if (useSaveApi) {
    const existingRemote = await loadFromSaveApi(uid).catch(() => null);
    if (
      existingRemote?.found &&
      (existingRemote.blob?.resetEpoch ?? 0) >= CHARACTER_RESET_EPOCH &&
      existingRemote.blob?.slots[slotId]
    ) {
      throw new Error('สล็อตตัวละครนี้ถูกใช้งานแล้ว');
    }
    const accountMeta = await ensureUserAccountDoc(activeUser, slotId, false, true, undefined, {
      resetEpoch: CHARACTER_RESET_EPOCH,
    }).catch(
      (): UserAccountMeta => ({
        activeSlotId: slotId,
        legacyMigrated: true,
        resetEpoch: CHARACTER_RESET_EPOCH,
      }),
    );
    const accountCash = clampInt(accountMeta.cash ?? readLocalAccountCash(uid) ?? 0, 0, 0, 100_000_000);
    starter.cash = accountCash;
    mutable.cash = accountCash;
    writeLocalAccountCash(uid, accountCash);

    // Check name uniqueness BEFORE writing to Save Worker (only write name lock AFTER Save Worker succeeds)
    let ownNameDocExists = false;
    let ownNameDocClean = false;
    if (!USE_REALTIME_DATABASE) {
      const nameRef = doc(db, 'characterNames', nameKey);
      try {
        const nameSnap = await withFirestoreTimeout(getDocFromServer(nameRef), 5000);
        if (nameSnap.exists()) {
          const ownerData = nameSnap.data() as Record<string, unknown>;
          if (ownerData.ownerUid !== uid) {
            throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
          }
          ownNameDocExists = true;
          ownNameDocClean =
            hasOnlyAllowedKeys(ownerData, CHARACTER_NAME_DOC_ALLOWED_KEYS) &&
            isFirestoreTimestampLike(ownerData.createdAt);
        }
      } catch (nameErr) {
        if (nameErr instanceof Error && nameErr.message.includes('ถูกใช้งานแล้ว')) {
          throw nameErr;
        }
      }
    }

    const createdAtMs = Date.now();
    const createdSave: PlayerSaveData = { ...starter, updatedAt: createdAtMs };
    const blob = buildRemoteAccountBlobForMutation(
      activeUser,
      uid,
      allowGm,
      { slotId, save: createdSave, mutableFields: mutable, activeSlotId: slotId },
      createdAtMs,
    );
    try {
      await saveToSaveApi(uid, blob, createdAtMs);
      if (!USE_REALTIME_DATABASE) {
        const nameRef = doc(db, 'characterNames', nameKey);
        if (ownNameDocExists && ownNameDocClean) {
          await withFirestoreTimeout(
            updateDoc(nameRef, {
              ownerUid: uid,
              slotId,
              displayName: nameCheck.cleanName,
              normalizedName,
              updatedAt: serverTimestamp(),
            }),
            5000,
          ).catch(() => undefined);
        } else {
          if (ownNameDocExists) {
            await withFirestoreTimeout(deleteDoc(nameRef), 5000).catch(() => undefined);
          }
          await withFirestoreTimeout(
            setDoc(nameRef, {
              ownerUid: uid,
              slotId,
              displayName: nameCheck.cleanName,
              normalizedName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            5000,
          ).catch(() => undefined);
        }
      }
      lastSyncedServerData.set(`${uid}:${slotId}`, {
        userId: uid,
        slotId,
        characterClass,
        ...mutable,
        updatedAt: createdAtMs,
      });
      lastSyncedAccountCash.set(uid, accountCash);
      markLocalFreshResetEpoch(uid);
      clearPendingRegistrationName(activeUser.email);
      writeLocalCharacterSlot(uid, slotId, createdSave, createdAtMs);
      void syncCharacterToLeaderboard(activeUser, createdSave);
      return createdSave;
    } catch (err) {
      const errDetail = err instanceof Error ? err.message : String(err ?? 'Save API error');
      console.warn(
        `[SaveAPI] createCharacterSlot(${slotId}) failed — falling back to Firebase Firestore:`,
        errDetail,
      );
      // Fall through to Firebase Firestore / RTDB creation below.
    }
  }

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const accountMeta = await ensureUserAccountDoc(activeUser, slotId, true, true, undefined, {
        resetEpoch: CHARACTER_RESET_EPOCH,
      });
      const accountCash = clampInt(accountMeta.cash ?? readLocalAccountCash(uid) ?? 0, 0, 0, 100_000_000);
      starter.cash = accountCash;
      mutable.cash = accountCash;
      writeLocalAccountCash(uid, accountCash);
      const nameSnap = await withFirestoreTimeout(
        rtdbGet(rtdbRef(rtdb, `characterNames/${nameKey}`)),
        6000,
      );
      if (nameSnap.exists()) {
        const ownerData = nameSnap.val() as { ownerUid?: string; slotId?: string };
        if (ownerData.ownerUid !== uid || ownerData.slotId !== slotId) {
          throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
        }
      }
      await withFirestoreTimeout(
        rtdbSet(rtdbRef(rtdb, `characterNames/${nameKey}`), {
          ownerUid: uid,
          slotId,
          displayName: nameCheck.cleanName,
          normalizedName,
          createdAt: rtdbServerTimestamp(),
        }),
        6000,
      );
      await withFirestoreTimeout(
        rtdbSet(rtdbRef(rtdb, slotPath), {
          userId: uid,
          slotId,
          characterClass,
          ...mutable,
          createdAt: rtdbServerTimestamp(),
          updatedAt: rtdbServerTimestamp(),
        }),
        6000,
      );
    } else {
      const namePath = `characterNames/${nameKey}`;
      const userRef = doc(db, 'users', uid);
      const nameRef = doc(db, 'characterNames', nameKey);
      const slotRef = doc(db, 'users', uid, 'characters', slotId);

      let lastOp: OperationType = OperationType.WRITE;
      let lastPath: string = slotPath;

      const attemptCreateTx = async (): Promise<'created' | 'orphan_cleaned'> =>
        withFirestoreTimeout(
          runTransaction(db, async (tx) => {
            lastOp = OperationType.GET;
            lastPath = `${namePath} & ${slotPath}`;
            const [userSnap, nameSnap, slotSnap] = await Promise.all([
              tx.get(userRef),
              tx.get(nameRef),
              tx.get(slotRef),
            ]);
            if (slotSnap.exists()) {
              throw new Error('สล็อตตัวละครนี้ถูกใช้งานแล้ว');
            }

            let nameHandled = false;
            if (nameSnap.exists()) {
              const ownerData = nameSnap.data() as Record<string, unknown>;
              if (ownerData.ownerUid !== uid) {
                throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
              }
              if (ownerData.slotId !== slotId) {
                const ownerSlotId = sanitizeSlotId(ownerData.slotId);
                if (ownerSlotId) {
                  lastOp = OperationType.GET;
                  lastPath = `users/${uid}/characters/${ownerSlotId}`;
                  const otherSlotSnap = await tx.get(doc(db, 'users', uid, 'characters', ownerSlotId));
                  if (otherSlotSnap.exists()) {
                    throw new Error(
                      `ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานในสล็อตอื่นของคุณแล้ว กรุณาตั้งชื่ออื่น`,
                    );
                  }
                }
              }
              const nameDocClean = hasOnlyAllowedKeys(ownerData, CHARACTER_NAME_DOC_ALLOWED_KEYS);
              if (nameDocClean) {
                lastOp = OperationType.UPDATE;
                lastPath = namePath;
                tx.update(nameRef, {
                  ownerUid: uid,
                  slotId,
                  displayName: nameCheck.cleanName,
                  normalizedName,
                  ...(isFirestoreTimestampLike(ownerData.createdAt) ? {} : { createdAt: serverTimestamp() }),
                  updatedAt: serverTimestamp(),
                });
                nameHandled = true;
              } else {
                lastOp = OperationType.DELETE;
                lastPath = namePath;
                tx.delete(nameRef);
                return 'orphan_cleaned';
              }
            }

            let accountCash = clampInt(readLocalAccountCash(uid) ?? 0, 0, 0, 100_000_000);
            if (!userSnap.exists()) {
              lastOp = OperationType.CREATE;
              lastPath = `users/${uid}`;
              tx.set(userRef, {
                uid,
                email: accountEmail,
                displayName: accountDisplayName,
                cash: accountCash,
                activeSlotId: slotId,
                legacyMigrated: true,
                resetEpoch: CHARACTER_RESET_EPOCH,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              const existingUserData = userSnap.data() as Record<string, unknown>;
              const rawCash = existingUserData.cash;
              if (typeof rawCash === 'number' && Number.isFinite(rawCash)) {
                accountCash = clampInt(rawCash, 0, 0, 100_000_000);
              }
              const userCleanup = buildUserLegacyCleanupFields(existingUserData);
              const existingEpoch =
                typeof existingUserData.resetEpoch === 'number' && Number.isFinite(existingUserData.resetEpoch)
                  ? clampInt(existingUserData.resetEpoch, 0, 0, 10_000)
                  : 0;
              if (
                Object.keys(userCleanup).length > 0 ||
                existingUserData.activeSlotId !== slotId ||
                existingUserData.uid !== uid ||
                existingEpoch < CHARACTER_RESET_EPOCH
              ) {
                lastOp = OperationType.UPDATE;
                lastPath = `users/${uid}`;
                tx.update(userRef, {
                  ...userCleanup,
                  ...(existingUserData.uid !== uid ? { uid } : {}),
                  email: accountEmail,
                  displayName: accountDisplayName,
                  activeSlotId: slotId,
                  legacyMigrated: true,
                  resetEpoch: Math.max(existingEpoch, CHARACTER_RESET_EPOCH),
                  updatedAt: serverTimestamp(),
                });
              }
            }
            starter.cash = accountCash;
            mutable.cash = accountCash;
            writeLocalAccountCash(uid, accountCash);

            if (!nameHandled) {
              lastOp = OperationType.CREATE;
              lastPath = namePath;
              tx.set(nameRef, {
                ownerUid: uid,
                slotId,
                displayName: nameCheck.cleanName,
                normalizedName,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            lastOp = OperationType.CREATE;
            lastPath = `${slotPath} (tx:${nameHandled ? 'slot_only' : 'name_and_slot'})`;
            tx.set(slotRef, {
              userId: uid,
              slotId,
              characterClass,
              ...mutable,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            return 'created';
          }),
          15000,
        );

      const attemptCreateSequential = async (): Promise<void> => {
        const accountMeta = await ensureUserAccountDoc(activeUser, slotId, true, true, undefined, {
          resetEpoch: CHARACTER_RESET_EPOCH,
        });
        const accountCash = clampInt(accountMeta.cash ?? readLocalAccountCash(uid) ?? 0, 0, 0, 100_000_000);
        starter.cash = accountCash;
        mutable.cash = accountCash;
        writeLocalAccountCash(uid, accountCash);

        lastOp = OperationType.GET;
        lastPath = slotPath;
        let slotSnap;
        try {
          slotSnap = await withFirestoreTimeout(getDocFromServer(slotRef), 8000);
        } catch (err) {
          if (isFirebasePermissionError(err)) {
            handleFirestoreError(err, OperationType.GET, slotPath);
          }
          throw err;
        }
        if (slotSnap.exists()) {
          throw new Error('สล็อตตัวละครนี้ถูกใช้งานแล้ว');
        }

        lastOp = OperationType.GET;
        lastPath = namePath;
        let nameSnap;
        try {
          nameSnap = await withFirestoreTimeout(getDocFromServer(nameRef), 8000);
        } catch (err) {
          if (isFirebasePermissionError(err)) {
            handleFirestoreError(err, OperationType.GET, namePath);
          }
          throw err;
        }

        let createdNewNameDoc = false;
        let nameOp: OperationType = OperationType.CREATE;
        if (nameSnap.exists()) {
          const ownerData = nameSnap.data() as Record<string, unknown>;
          if (ownerData.ownerUid !== uid) {
            throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
          }
          if (ownerData.slotId !== slotId) {
            const ownerSlotId = sanitizeSlotId(ownerData.slotId);
            if (ownerSlotId) {
              const otherSlotPath = `users/${uid}/characters/${ownerSlotId}`;
              lastOp = OperationType.GET;
              lastPath = otherSlotPath;
              const otherSlotSnap = await withFirestoreTimeout(
                getDocFromServer(doc(db, 'users', uid, 'characters', ownerSlotId)),
                8000,
              );
              if (otherSlotSnap.exists()) {
                throw new Error(
                  `ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานในสล็อตอื่นของคุณแล้ว กรุณาตั้งชื่ออื่น`,
                );
              }
            }
          }
          const nameDocClean =
            hasOnlyAllowedKeys(ownerData, CHARACTER_NAME_DOC_ALLOWED_KEYS) &&
            isFirestoreTimestampLike(ownerData.createdAt);
          if (nameDocClean) {
            nameOp = OperationType.UPDATE;
            lastOp = OperationType.UPDATE;
            lastPath = namePath;
            try {
              await withFirestoreTimeout(
                updateDoc(nameRef, {
                  ownerUid: uid,
                  slotId,
                  displayName: nameCheck.cleanName,
                  normalizedName,
                  updatedAt: serverTimestamp(),
                }),
                8000,
              );
            } catch (err) {
              if (isFirebasePermissionError(err)) {
                handleFirestoreError(err, OperationType.UPDATE, namePath);
              }
              throw err;
            }
          } else {
            await withFirestoreTimeout(deleteDoc(nameRef), 8000).catch(() => undefined);
            nameOp = OperationType.CREATE;
            lastOp = OperationType.CREATE;
            lastPath = namePath;
            try {
              await withFirestoreTimeout(
                setDoc(nameRef, {
                  ownerUid: uid,
                  slotId,
                  displayName: nameCheck.cleanName,
                  normalizedName,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                }),
                8000,
              );
              createdNewNameDoc = true;
            } catch (err) {
              if (isFirebasePermissionError(err)) {
                handleFirestoreError(err, OperationType.CREATE, namePath);
              }
              throw err;
            }
          }
        } else {
          nameOp = OperationType.CREATE;
          lastOp = OperationType.CREATE;
          lastPath = namePath;
          try {
            await withFirestoreTimeout(
              setDoc(nameRef, {
                ownerUid: uid,
                slotId,
                displayName: nameCheck.cleanName,
                normalizedName,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }),
              8000,
            );
            createdNewNameDoc = true;
          } catch (err) {
            if (isFirebasePermissionError(err)) {
              handleFirestoreError(err, nameOp, namePath);
            }
            throw err;
          }
        }

        lastOp = OperationType.CREATE;
        lastPath = slotPath;
        try {
          await withFirestoreTimeout(
            setDoc(slotRef, {
              userId: uid,
              slotId,
              characterClass,
              ...mutable,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            10000,
          );
        } catch (err) {
          if (createdNewNameDoc) {
            await withFirestoreTimeout(deleteDoc(nameRef), 5000).catch(() => undefined);
          }
          if (isFirebasePermissionError(err)) {
            handleFirestoreError(err, OperationType.CREATE, slotPath);
          }
          throw err;
        }
      };

      const runCreateWithTokenRetry = async (): Promise<void> => {
        await activeUser.getIdToken().catch(() => undefined);
        try {
          const txOutcome = await attemptCreateTx();
          if (txOutcome === 'orphan_cleaned') {
            await attemptCreateTx();
          }
        } catch (firstErr) {
          const errCode =
            typeof firstErr === 'object' && firstErr !== null && 'code' in firstErr
              ? String((firstErr as { code: unknown }).code).toLowerCase()
              : '';
          const shouldFallback =
            isFirebasePermissionError(firstErr) ||
            errCode.includes('aborted') ||
            errCode.includes('failed-precondition') ||
            errCode.includes('unavailable') ||
            errCode.includes('deadline-exceeded') ||
            (firstErr instanceof Error &&
              (firstErr.message.includes('timeout') || firstErr.message.includes('aborted')));
          if (shouldFallback) {
            console.warn('attemptCreateTx fallback:', lastOp, lastPath, firstErr);
            await activeUser.getIdToken(true).catch(() => undefined);
            await attemptCreateSequential();
            return;
          }
          throw firstErr;
        }
      };

      await runCreateWithTokenRetry();
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('ถูกใช้งานแล้ว') ||
        err.message.includes('ถูกใช้งานในสล็อตอื่น') ||
        err.message.includes('สล็อตตัวละครนี้'))
    ) {
      throw err;
    }
    if (isFirebasePermissionError(err)) {
      const rawErrMsg = err instanceof Error ? err.message : String(err ?? '');
      let hasPath = false;
      try {
        const parsed = JSON.parse(rawErrMsg) as { path?: unknown };
        hasPath = typeof parsed?.path === 'string' && parsed.path.length > 0;
      } catch {
        hasPath = false;
      }
      console.error('Character create permission error:', { slotPath, uid, slotId, characterClass, rawErrMsg }, err);
      const wrappedErr = hasPath
        ? err
        : new Error(
            JSON.stringify({
              error: `permission-denied: ${rawErrMsg}`,
              operationType: OperationType.CREATE,
              path: slotPath,
            }),
          );
      throw new Error(
        formatFirestoreSaveError(
          wrappedErr,
          'ไม่มีสิทธิ์สร้างตัวละครบน Firebase (กรุณาตรวจสอบการเข้าสู่ระบบและกฎ Firestore Rules)',
        ),
      );
    }
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code).toLowerCase()
        : '';
    if (code.includes('already-exists')) {
      throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
    }
    console.error('Character create failed:', err);
    throw new Error(
      formatFirestoreSaveError(
        err,
        'ไม่สามารถสร้างตัวละครบนฐานข้อมูลได้ กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่',
      ),
    );
  }

  const createdAtMs = Date.now();
  const createdSave: PlayerSaveData = { ...starter, updatedAt: createdAtMs };
  lastSyncedServerData.set(`${uid}:${slotId}`, {
    userId: uid,
    slotId,
    characterClass,
    ...mutable,
    updatedAt: createdAtMs,
  });
  lastSyncedAccountCash.set(uid, clampInt(createdSave.cash, 0, 0, 100_000_000));

  markLocalFreshResetEpoch(uid);
  clearPendingRegistrationName(activeUser.email);
  writeLocalCharacterSlot(uid, slotId, createdSave, createdAtMs);
  void setActiveCharacterSlot(activeUser, slotId).catch(() => undefined);
  void syncCharacterToLeaderboard(activeUser, createdSave);

  return createdSave;
}

export async function lockCharacterSlotName(
  user: User,
  slotId: CharacterSlotId,
  rawDisplayName: string,
): Promise<PlayerSaveData> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }
  if (!(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    throw new Error('สล็อตตัวละครไม่ถูกต้อง');
  }
  const allowGm = isSuperGmEmail(activeUser.email);
  const nameCheck = validateCharacterName(rawDisplayName, { minLength: 2, maxLength: 24, allowGm });
  if (!nameCheck.ok) {
    throw new Error(nameCheck.reason);
  }
  const normalizedName = normalizeCharacterNameForKey(nameCheck.cleanName);
  const nameKey = encodeCharacterNameKey(nameCheck.cleanName);
  const fallbackName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
  const slotPath = `users/${uid}/characters/${slotId}`;

  const useSaveApi = await isSaveApiAvailable();
  if (useSaveApi) {
    const existingRemote = await loadFromSaveApi(uid).catch(() => null);
    const rawSlot = existingRemote?.blob?.slots[slotId];
    const localSlot = readLocalCharacterSlots(uid, allowGm)[slotId];
    const curSave =
      rawSlot && typeof rawSlot === 'object'
        ? parsePlayerSaveDoc(uid, { ...rawSlot, userId: uid, slotId }, fallbackName, allowGm)
        : localSlot;
    if (!curSave) {
      throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้');
    }
    if (!USE_REALTIME_DATABASE) {
      try {
        const nameRef = doc(db, 'characterNames', nameKey);
        const nameSnap = await withFirestoreTimeout(getDocFromServer(nameRef), 5000);
        if (nameSnap.exists()) {
          const ownerData = nameSnap.data() as Record<string, unknown>;
          if (ownerData.ownerUid !== uid) {
            throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
          }
          const isClean =
            hasOnlyAllowedKeys(ownerData, CHARACTER_NAME_DOC_ALLOWED_KEYS) &&
            isFirestoreTimestampLike(ownerData.createdAt);
          if (isClean) {
            await withFirestoreTimeout(
              updateDoc(nameRef, {
                ownerUid: uid,
                slotId,
                displayName: nameCheck.cleanName,
                normalizedName,
                updatedAt: serverTimestamp(),
              }),
              5000,
            ).catch(() => undefined);
          } else {
            await withFirestoreTimeout(deleteDoc(nameRef), 5000).catch(() => undefined);
            await withFirestoreTimeout(
              setDoc(nameRef, {
                ownerUid: uid,
                slotId,
                displayName: nameCheck.cleanName,
                normalizedName,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }),
              5000,
            ).catch(() => undefined);
          }
        } else {
          await withFirestoreTimeout(
            setDoc(nameRef, {
              ownerUid: uid,
              slotId,
              displayName: nameCheck.cleanName,
              normalizedName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            5000,
          ).catch(() => undefined);
        }
      } catch (nameErr) {
        if (nameErr instanceof Error && nameErr.message.includes('ถูกใช้งานแล้ว')) {
          throw nameErr;
        }
      }
    }
    const updatedSave: PlayerSaveData = {
      ...curSave,
      userId: uid,
      slotId,
      displayName: nameCheck.cleanName,
      characterNameLocked: true,
      updatedAt: Date.now(),
    };
    await saveCharacterSlot(activeUser, slotId, updatedSave);
    return updatedSave;
  }

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const slotSnap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, slotPath)), 6000);
      if (!slotSnap.exists()) {
        throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้');
      }
      const curSave = parsePlayerSaveDoc(uid, { ...(slotSnap.val() as Record<string, unknown>), slotId }, fallbackName, allowGm);
      const oldNameKey = curSave.displayName ? encodeCharacterNameKey(curSave.displayName) : '';
      const nameSnap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, `characterNames/${nameKey}`)), 6000);
      if (nameSnap.exists()) {
        const ownerData = nameSnap.val() as { ownerUid?: string; slotId?: string };
        if (ownerData.ownerUid !== uid || ownerData.slotId !== slotId) {
          throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
        }
      }
      if (oldNameKey && oldNameKey !== nameKey) {
        const oldNameSnap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, `characterNames/${oldNameKey}`)), 6000);
        if (oldNameSnap.exists()) {
          const oldOwner = oldNameSnap.val() as { ownerUid?: string; slotId?: string };
          if (oldOwner.ownerUid === uid && (!oldOwner.slotId || oldOwner.slotId === slotId)) {
            await withFirestoreTimeout(rtdbRemove(rtdbRef(rtdb, `characterNames/${oldNameKey}`)), 6000).catch(() => undefined);
          }
        }
      }
      await withFirestoreTimeout(
        rtdbSet(rtdbRef(rtdb, `characterNames/${nameKey}`), {
          ownerUid: uid,
          slotId,
          displayName: nameCheck.cleanName,
          normalizedName,
          createdAt: rtdbServerTimestamp(),
        }),
        6000,
      );
      const updatedSave: PlayerSaveData = { ...curSave, displayName: nameCheck.cleanName, characterNameLocked: true };
      await saveCharacterSlot(activeUser, slotId, updatedSave);
      return updatedSave;
    }

    const userRef = doc(db, 'users', uid);
    const slotRef = doc(db, 'users', uid, 'characters', slotId);
    const nameRef = doc(db, 'characterNames', nameKey);
    const accountDisplayName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
    const accountEmail = (activeUser.email ?? '').slice(0, 320);

    const resolveSlotSource = (slotSnapExists: boolean, rawSlotData?: Record<string, unknown>) => {
      if (slotSnapExists && rawSlotData) {
        return {
          existsOnServer: true,
          curSave: parsePlayerSaveDoc(uid, { ...rawSlotData, slotId }, fallbackName, allowGm),
        };
      }
      const localSlot = readLocalCharacterSlots(uid, allowGm)[slotId];
      if (localSlot) {
        return {
          existsOnServer: false,
          curSave: localSlot,
        };
      }
      throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้');
    };

    const attemptLockTx = async (): Promise<PlayerSaveData> => {
      let updatedResult: PlayerSaveData | null = null;
      await withFirestoreTimeout(
        runTransaction(db, async (tx) => {
          const [userSnap, slotSnap, nameSnap] = await Promise.all([
            tx.get(userRef),
            tx.get(slotRef),
            tx.get(nameRef),
          ]);
          const resolved = resolveSlotSource(
            slotSnap.exists(),
            slotSnap.exists() ? (slotSnap.data() as Record<string, unknown>) : undefined,
          );
          const curSave = resolved.curSave;
          const oldNameKey = curSave.displayName ? encodeCharacterNameKey(curSave.displayName) : '';
          const oldNameRef = oldNameKey && oldNameKey !== nameKey ? doc(db, 'characterNames', oldNameKey) : null;
          const oldNameSnap = oldNameRef ? await tx.get(oldNameRef) : null;

          let nameHandled = false;
          if (nameSnap.exists()) {
            const ownerData = nameSnap.data() as {
              ownerUid?: string;
              slotId?: string;
              createdAt?: unknown;
            };
            if (ownerData.ownerUid !== uid) {
              throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
            }
            if (ownerData.slotId !== slotId) {
              const ownerSlotId = sanitizeSlotId(ownerData.slotId);
              if (ownerSlotId) {
                const otherSlotSnap = await tx.get(doc(db, 'users', uid, 'characters', ownerSlotId));
                if (otherSlotSnap.exists()) {
                  throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานในสล็อตอื่นของคุณแล้ว กรุณาตั้งชื่ออื่น`);
                }
              }
            }
            tx.update(nameRef, {
              ownerUid: uid,
              slotId,
              displayName: nameCheck.cleanName,
              normalizedName,
              ...(isFirestoreTimestampLike(ownerData.createdAt) ? {} : { createdAt: serverTimestamp() }),
              updatedAt: serverTimestamp(),
            });
            nameHandled = true;
          }

          if (!userSnap.exists()) {
            tx.set(userRef, {
              uid,
              email: accountEmail,
              displayName: accountDisplayName,
              activeSlotId: slotId,
              legacyMigrated: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const existingUserData = userSnap.data() as Record<string, unknown>;
            tx.update(userRef, {
              ...buildUserLegacyCleanupFields(existingUserData),
              ...(existingUserData.uid !== uid ? { uid } : {}),
              email: accountEmail,
              displayName: accountDisplayName,
              activeSlotId: slotId,
              legacyMigrated: true,
              updatedAt: serverTimestamp(),
            });
          }

          if (oldNameRef && oldNameSnap && oldNameSnap.exists()) {
            const oldOwner = oldNameSnap.data() as { ownerUid?: string; slotId?: string };
            if (oldOwner.ownerUid === uid && (!oldOwner.slotId || oldOwner.slotId === slotId)) {
              tx.delete(oldNameRef);
            }
          }

          if (!nameHandled) {
            tx.set(nameRef, {
              ownerUid: uid,
              slotId,
              displayName: nameCheck.cleanName,
              normalizedName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          const updatedSave: PlayerSaveData = {
            ...curSave,
            userId: uid,
            slotId,
            characterClass: curSave.characterClass,
            displayName: nameCheck.cleanName,
            characterNameLocked: true,
          };
          const mutable = buildMutableCharacterFields(activeUser, updatedSave);
          const existingSlotRaw = slotSnap.exists() ? (slotSnap.data() as Record<string, unknown>) : undefined;
          const slotPayload = {
            userId: uid,
            slotId,
            characterClass: curSave.characterClass,
            ...mutable,
            ...(existingSlotRaw ? buildLegacyCleanupFields(existingSlotRaw) : {}),
            displayName: nameCheck.cleanName,
            characterNameLocked: true,
            updatedAt: serverTimestamp(),
          };
          if (resolved.existsOnServer) {
            tx.update(slotRef, slotPayload);
          } else {
            tx.set(slotRef, {
              ...slotPayload,
              createdAt: serverTimestamp(),
            });
          }

          updatedResult = updatedSave;
        }),
        12000,
      );
      if (!updatedResult) {
        throw new Error('ไม่สามารถตั้งชื่อตัวละครได้');
      }
      return updatedResult;
    };

    const attemptLockSequential = async (): Promise<PlayerSaveData> => {
      await ensureUserAccountDoc(activeUser, slotId, true, true);
      const [slotSnap, nameSnap] = await Promise.all([
        withFirestoreTimeout(getDocFromServer(slotRef), 8000),
        withFirestoreTimeout(getDocFromServer(nameRef), 8000),
      ]);
      const resolved = resolveSlotSource(
        slotSnap.exists(),
        slotSnap.exists() ? (slotSnap.data() as Record<string, unknown>) : undefined,
      );
      const curSave = resolved.curSave;
      const oldNameKey = curSave.displayName ? encodeCharacterNameKey(curSave.displayName) : '';
      const oldNameRef = oldNameKey && oldNameKey !== nameKey ? doc(db, 'characterNames', oldNameKey) : null;
      const oldNameSnap = oldNameRef ? await withFirestoreTimeout(getDocFromServer(oldNameRef), 8000) : null;

      const batch = writeBatch(db);
      if (nameSnap.exists()) {
        const ownerData = nameSnap.data() as {
          ownerUid?: string;
          slotId?: string;
          createdAt?: unknown;
        };
        if (ownerData.ownerUid !== uid) {
          throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
        }
        if (ownerData.slotId !== slotId) {
          const ownerSlotId = sanitizeSlotId(ownerData.slotId);
          if (ownerSlotId) {
            const otherSlotSnap = await withFirestoreTimeout(
              getDocFromServer(doc(db, 'users', uid, 'characters', ownerSlotId)),
              8000,
            );
            if (otherSlotSnap.exists()) {
              throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานในสล็อตอื่นของคุณแล้ว กรุณาตั้งชื่ออื่น`);
            }
          }
        }
        batch.update(nameRef, {
          ownerUid: uid,
          slotId,
          displayName: nameCheck.cleanName,
          normalizedName,
          ...(isFirestoreTimestampLike(ownerData.createdAt) ? {} : { createdAt: serverTimestamp() }),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(nameRef, {
          ownerUid: uid,
          slotId,
          displayName: nameCheck.cleanName,
          normalizedName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (oldNameRef && oldNameSnap && oldNameSnap.exists()) {
        const oldOwner = oldNameSnap.data() as { ownerUid?: string; slotId?: string };
        if (oldOwner.ownerUid === uid && (!oldOwner.slotId || oldOwner.slotId === slotId)) {
          batch.delete(oldNameRef);
        }
      }

      const updatedSave: PlayerSaveData = {
        ...curSave,
        userId: uid,
        slotId,
        characterClass: curSave.characterClass,
        displayName: nameCheck.cleanName,
        characterNameLocked: true,
      };
      const mutable = buildMutableCharacterFields(activeUser, updatedSave);
      const existingSlotRaw = slotSnap.exists() ? (slotSnap.data() as Record<string, unknown>) : undefined;
      const slotPayload = {
        userId: uid,
        slotId,
        characterClass: curSave.characterClass,
        ...mutable,
        ...(existingSlotRaw ? buildLegacyCleanupFields(existingSlotRaw) : {}),
        displayName: nameCheck.cleanName,
        characterNameLocked: true,
        updatedAt: serverTimestamp(),
      };
      if (resolved.existsOnServer) {
        batch.update(slotRef, slotPayload);
      } else {
        batch.set(slotRef, {
          ...slotPayload,
          createdAt: serverTimestamp(),
        });
      }

      await withFirestoreTimeout(batch.commit(), 10000);
      return updatedSave;
    };

    await activeUser.getIdToken().catch(() => undefined);
    let finalSave: PlayerSaveData;
    try {
      finalSave = await attemptLockTx();
    } catch (firstErr) {
      if (isFirebasePermissionError(firstErr)) {
        await activeUser.getIdToken(true).catch(() => undefined);
        finalSave = await attemptLockSequential();
      } else {
        throw firstErr;
      }
    }

    writeLocalCharacterSlot(uid, slotId, finalSave);
    return finalSave;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('ถูกใช้งานแล้ว') ||
        err.message.includes('ถูกใช้งานในสล็อตอื่น') ||
        err.message.includes('ล็อกชื่อถาวรแล้ว') ||
        err.message.includes('ไม่พบข้อมูลตัวละคร'))
    ) {
      throw err;
    }
    if (isFirebasePermissionError(err)) {
      throw new Error(
        formatFirestoreSaveError(err, 'ไม่มีสิทธิ์บันทึกชื่อตัวละครบน Firebase (กรุณาตรวจสอบการเข้าสู่ระบบและกฎ Firestore Rules)'),
      );
    }
    throw new Error(formatFirestoreSaveError(err, 'ไม่สามารถบันทึกชื่อตัวละครได้ กรุณาลองใหม่อีกครั้ง'));
  }
}

const inFlightSlotSaveChain = new Map<string, Promise<unknown>>();

export interface SaveSlotSmartOptions {
  updatedAtMs?: number;
  preserveServerCash?: boolean;
  skipPendingQueueOnFail?: boolean;
  forceUpload?: boolean;
}

export async function saveCharacterSlotSmart(
  user: User,
  slotId: CharacterSlotId,
  save: PlayerSaveData,
  options?: SaveSlotSmartOptions,
): Promise<SaveSlotSmartResult> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  const nowMs = options?.updatedAtMs ?? Date.now();
  if (!MAP_ID_PATTERN.test(uid) || !(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    return {
      revision: clampInt(save.saveRevision, 0, 0, 1_000_000_000),
      syncedToCloud: false,
      skippedUnchanged: false,
      fallbackReason: 'error',
    };
  }
  // Strict cross-slot / cross-account protection: never allow saving a different slot or account into slotId
  if (save.slotId && save.slotId !== slotId) {
    console.error('[saveCharacterSlot] Blocked cross-slot save attempt:', {
      targetSlotId: slotId,
      payloadSlotId: save.slotId,
      displayName: save.displayName,
      characterClass: save.characterClass,
    });
    throw new Error('ป้องกันการบันทึกข้ามสล็อตตัวละคร กรุณารีเฟรชหน้าเลือกตัวละคร');
  }
  if (save.userId && save.userId !== uid) {
    console.error('[saveCharacterSlot] Blocked cross-account save attempt:', {
      targetUid: uid,
      payloadUid: save.userId,
      slotId,
    });
    throw new Error('ป้องกันการบันทึกข้ามบัญชีสมาชิก');
  }

  const slotKey = `${uid}:${slotId}`;
  const slotPath = `users/${uid}/characters/${slotId}`;
  const characterClass = sanitizeCharacterClass(save.characterClass);
  const normalizedSave: PlayerSaveData = {
    ...save,
    userId: uid,
    slotId,
    characterClass,
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
    updatedAt: nowMs,
  };

  // Layer 1 (Local-First): Always persist to aetherknight_save_${uid}_${slotId} immediately
  writeLocalCharacterSlot(uid, slotId, normalizedSave, nowMs);

  const runSave = async (): Promise<SaveSlotSmartResult> => {
    const mutable = buildMutableCharacterFields(activeUser, normalizedSave);
    if (options?.preserveServerCash) {
      delete mutable.cash;
    }
    let resolvedRevision = clampInt(mutable.saveRevision, 0, 0, 1_000_000_000);
    let finalOp: OperationType = OperationType.UPDATE;

    const enqueueFallback = (err: unknown, reasonHint?: CloudFallbackReason): SaveSlotSmartResult => {
      const reason: CloudFallbackReason =
        reasonHint ??
        (isFirestoreQuotaError(err)
          ? 'quota'
          : isTransientFirestoreError(err) || (typeof navigator !== 'undefined' && !navigator.onLine)
            ? 'offline'
            : 'error');
      const friendlyMsg = formatFirestoreSaveError(err, 'ซิงค์เซฟขึ้นคลาวด์ไม่สำเร็จ');
      if (!options?.skipPendingQueueOnFail) {
        enqueuePendingSync(
          uid,
          slotId,
          normalizedSave,
          nowMs,
          reason,
          err instanceof Error ? err.message : String(err ?? ''),
          Boolean(options?.preserveServerCash),
        );
      }
      console.warn(`[saveCharacterSlotSmart] Fallback (${reason}) -> queued in ${PENDING_SYNC_STORAGE_KEY} for ${slotKey}`);
      return {
        revision: resolvedRevision,
        syncedToCloud: false,
        skippedUnchanged: false,
        fallbackReason: reason,
        errorMessage: friendlyMsg,
      };
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return enqueueFallback(new Error('unavailable: browser is offline'), 'offline');
    }

    try {
      let fellBackFromSaveApi = false;
      const useSaveApi = await isSaveApiAvailable();
      if (useSaveApi) {
        const allowGm = isSuperGmEmail(activeUser.email);
        const prevServer = lastSyncedServerData.get(slotKey);
        if (prevServer && !options?.forceUpload) {
          let changedCount = 0;
          const serverLocked =
            prevServer.characterNameLocked === true &&
            typeof prevServer.displayName === 'string' &&
            prevServer.displayName.length >= 1;
          for (const [k, v] of Object.entries(mutable)) {
            if (k === 'updatedAt' || k === 'saveRevision') continue;
            if (options?.preserveServerCash && k === 'cash') continue;
            if (serverLocked && (k === 'displayName' || k === 'characterNameLocked')) continue;
            if (!(k in prevServer) || stableJson(prevServer[k]) !== stableJson(v)) {
              changedCount += 1;
              break;
            }
          }
          const isQueued = readPendingSyncQueue().some((e) => e.uid === uid && e.slotId === slotId);
          if (changedCount === 0 && !isQueued) {
            const prevRev =
              typeof prevServer.saveRevision === 'number' && Number.isFinite(prevServer.saveRevision)
                ? clampInt(prevServer.saveRevision, 0, 0, 1_000_000_000)
                : resolvedRevision;
            return {
              revision: prevRev,
              syncedToCloud: true,
              skippedUnchanged: true,
              fallbackReason: null,
            };
          }
        }

        const accountBlob = buildRemoteAccountBlobForMutation(
          activeUser,
          uid,
          allowGm,
          {
            slotId,
            save: normalizedSave,
            mutableFields: mutable,
            preserveServerCash: options?.preserveServerCash,
          },
          nowMs,
        );

        let saveApiSucceeded = false;
        try {
          await saveToSaveApi(uid, accountBlob, nowMs);
          saveApiSucceeded = true;
        } catch (saveApiErr) {
          const detail = saveApiErr instanceof Error ? saveApiErr.message : String(saveApiErr ?? 'Save API error');
          console.warn(
            `[saveCharacterSlotSmart] Save API failed — falling back to Firebase Firestore (users/${uid}/characters/${slotId}):`,
            detail,
          );
          fellBackFromSaveApi = true;
        }

        if (saveApiSucceeded) {
          const syncedSnapshot: Record<string, unknown> = {
            userId: uid,
            slotId,
            characterClass,
            ...mutable,
            saveRevision: resolvedRevision,
            updatedAt: nowMs,
          };
          lastSyncedServerData.set(slotKey, syncedSnapshot);
          removePendingSyncEntry(uid, slotId);

          const syncedSave: PlayerSaveData = {
            ...normalizedSave,
            saveRevision: resolvedRevision,
            updatedAt: nowMs,
          };
          writeLocalCharacterSlot(uid, slotId, syncedSave, nowMs);

          // Keep PromptPay / Account-wide Cash synchronized on Firestore only when Cash actually changed
          const syncedCash = clampInt(syncedSave.cash, 0, 0, 100_000_000);
          if (!options?.preserveServerCash && lastSyncedAccountCash.get(uid) !== syncedCash) {
            await saveAccountCash(activeUser, syncedCash)
              .then(() => {
                lastSyncedAccountCash.set(uid, syncedCash);
              })
              .catch((cashErr) => {
                console.warn('[saveCharacterSlotSmart] Account cash sync notice:', cashErr);
              });
          }
          void syncCharacterToLeaderboard(activeUser, syncedSave);
          return {
            revision: resolvedRevision,
            syncedToCloud: true,
            skippedUnchanged: false,
            fallbackReason: null,
          };
        }

        // Continue to Firestore fallback below when fellBackFromSaveApi === true.
        if (!fellBackFromSaveApi) {
          return enqueueFallback(new Error('Save API unavailable'), 'offline');
        }
      }

      if (USE_REALTIME_DATABASE && rtdb) {
        const syncedCash = clampInt(normalizedSave.cash, 0, 0, 100_000_000);
        const shouldSyncCash = !options?.preserveServerCash && lastSyncedAccountCash.get(uid) !== syncedCash;
        await Promise.all([
          withFirestoreTimeout(
            rtdbSet(rtdbRef(rtdb, slotPath), {
              userId: uid,
              slotId,
              characterClass,
              ...mutable,
              createdAt: rtdbServerTimestamp(),
            }),
            14000,
          ),
          ...(shouldSyncCash ? [saveAccountCash(activeUser, syncedCash)] : []),
        ]);
        if (shouldSyncCash) lastSyncedAccountCash.set(uid, syncedCash);
        lastSyncedServerData.set(slotKey, { userId: uid, slotId, characterClass, ...mutable, updatedAt: nowMs });
        removePendingSyncEntry(uid, slotId);
        return { revision: resolvedRevision, syncedToCloud: true, skippedUnchanged: false, fallbackReason: null };
      }

      const slotRef = doc(db, 'users', uid, 'characters', slotId);
      const guardedUpdatePayload: Record<string, unknown> = {
        userId: uid,
        slotId,
        characterClass,
        ...mutable,
      };

      // Build minimal delta patch against last synced Firestore snapshot so unchanged fields (gearItems, etc.) aren't re-sent
      let payloadForAttempt: Record<string, unknown> = guardedUpdatePayload;
      const prevServer = lastSyncedServerData.get(slotKey);
      if (prevServer && !fellBackFromSaveApi) {
        const cleanupPatch = buildLegacyCleanupFields(prevServer);
        const deltaPatch: Record<string, unknown> = {
          ...cleanupPatch,
        };
        let changedCount = 0;
        const serverLocked = prevServer.characterNameLocked === true && typeof prevServer.displayName === 'string' && prevServer.displayName.length >= 1;
        for (const [k, v] of Object.entries(guardedUpdatePayload)) {
          if (k === 'updatedAt' || k === 'saveRevision' || k in cleanupPatch) continue;
          if ((k === 'userId' || k === 'slotId' || k === 'characterClass') && prevServer[k] === v) continue;
          if (serverLocked && (k === 'displayName' || k === 'characterNameLocked')) continue;
          if (!(k in prevServer) || stableJson(prevServer[k]) !== stableJson(v)) {
            deltaPatch[k] = v;
            changedCount += 1;
          }
        }
        if (changedCount === 0 && Object.keys(cleanupPatch).length === 0) {
          removePendingSyncEntry(uid, slotId);
          const prevRev =
            typeof prevServer.saveRevision === 'number' && Number.isFinite(prevServer.saveRevision)
              ? clampInt(prevServer.saveRevision, 0, 0, 1_000_000_000)
              : resolvedRevision;
          return {
            revision: prevRev,
            syncedToCloud: true,
            skippedUnchanged: true,
            fallbackReason: null,
          };
        }
        deltaPatch.saveRevision = resolvedRevision;
        deltaPatch.updatedAt = serverTimestamp();
        payloadForAttempt = deltaPatch;
      }

      const writeSlot = async (payloadToWrite: Record<string, unknown>, timeoutMs = 14000): Promise<void> => {
        finalOp = OperationType.UPDATE;
        try {
          await withFirestoreTimeout(updateDoc(slotRef, payloadToWrite), timeoutMs);
        } catch (updateErr) {
          const code =
            typeof updateErr === 'object' && updateErr !== null && 'code' in updateErr
              ? String((updateErr as { code: unknown }).code).toLowerCase()
              : '';
          if (code.includes('not-found')) {
            if (useSaveApi) {
              // When falling back from the Save Worker, the Firestore mirror doc may not exist yet — create it instead of deleting local data.
              finalOp = OperationType.CREATE;
              await withFirestoreTimeout(
                setDoc(slotRef, {
                  ...guardedUpdatePayload,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                }),
                timeoutMs,
              );
              return;
            }
            removeLocalCharacterSlot(uid, slotId);
            throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้บนเซิร์ฟเวอร์ (อาจถูกลบไปแล้ว)');
          }
          throw updateErr;
        }
      };

      let finalWrittenPayload: Record<string, unknown> = payloadForAttempt;
      try {
        await writeSlot(payloadForAttempt, 14000);
      } catch (firstErr) {
        if (isFirestoreQuotaError(firstErr)) {
          return enqueueFallback(firstErr, 'quota');
        }
        if (isFirebasePermissionError(firstErr)) {
          await activeUser.getIdToken(true).catch(() => undefined);
          let healedPayload: Record<string, unknown> | null = null;
          let serverDataSnapshot: Record<string, unknown> | null = null;
          let createdMirrorDocInCatch = false;
          try {
            finalOp = OperationType.GET;
            const serverSnap = await withFirestoreTimeout(getDocFromServer(slotRef), 10000);
            if (!serverSnap.exists()) {
              if (useSaveApi) {
                finalOp = OperationType.CREATE;
                const mirrorCreatePayload = {
                  ...guardedUpdatePayload,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                };
                await withFirestoreTimeout(setDoc(slotRef, mirrorCreatePayload), 14000);
                finalWrittenPayload = guardedUpdatePayload;
                createdMirrorDocInCatch = true;
              } else {
                removeLocalCharacterSlot(uid, slotId, false);
                throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้บนเซิร์ฟเวอร์ (อาจถูกลบไปแล้ว)');
              }
            } else {
              const serverData = serverSnap.data() as Record<string, unknown>;
              serverDataSnapshot = serverData;
              lastSyncedServerData.set(slotKey, serverData);
              const cleanupPatch = buildLegacyCleanupFields(serverData);
              const hasValidServerClass =
                serverData.characterClass === 'knight' ||
                serverData.characterClass === 'elf' ||
                serverData.characterClass === 'mage' ||
                serverData.characterClass === 'assassin';
              const serverClass = hasValidServerClass ? (serverData.characterClass as CharacterClass) : characterClass;
              const serverLocked = serverData.characterNameLocked === true;
              const serverHasValidDisplayName =
                typeof serverData.displayName === 'string' &&
                serverData.displayName.length >= 1 &&
                serverData.displayName.length <= 48;
              const serverDisplayName =
                serverLocked && serverHasValidDisplayName
                  ? serverData.displayName
                  : guardedUpdatePayload.displayName;
              const serverRev =
                typeof serverData.saveRevision === 'number' && Number.isFinite(serverData.saveRevision)
                  ? Math.min(1_000_000_000, Math.max(0, Math.floor(serverData.saveRevision)))
                  : 0;
              const nextRev =
                serverRev >= resolvedRevision
                  ? Math.min(1_000_000_000, serverRev + 1)
                  : resolvedRevision;
              resolvedRevision = nextRev;
              const nextPatch: Record<string, unknown> = {
                ...guardedUpdatePayload,
                ...cleanupPatch,
                saveRevision: nextRev,
              };
              if (serverData.userId === uid) delete nextPatch.userId;
              if (serverData.slotId === slotId) delete nextPatch.slotId;
              if (hasValidServerClass) delete nextPatch.characterClass;
              else nextPatch.characterClass = serverClass;
              if (serverLocked && serverHasValidDisplayName) {
                delete nextPatch.displayName;
                delete nextPatch.characterNameLocked;
              } else {
                nextPatch.displayName = serverDisplayName;
                if (serverLocked) nextPatch.characterNameLocked = true;
              }
              const deltaPatch: Record<string, unknown> = {
                ...cleanupPatch,
                saveRevision: nextRev,
                updatedAt: serverTimestamp(),
              };
              for (const [k, v] of Object.entries(nextPatch)) {
                if (k === 'updatedAt' || k === 'saveRevision' || k in cleanupPatch) continue;
                if (!(k in serverData) || stableJson(serverData[k]) !== stableJson(v)) {
                  deltaPatch[k] = v;
                }
              }
              healedPayload = deltaPatch;
            }
          } catch (probeErr) {
            if (probeErr instanceof Error && probeErr.message.includes('ไม่พบข้อมูลตัวละครในสล็อตนี้')) {
              throw probeErr;
            }
            if (isFirestoreQuotaError(probeErr)) {
              return enqueueFallback(probeErr, 'quota');
            }
            healedPayload = payloadForAttempt;
          }
          if (!createdMirrorDocInCatch && healedPayload) {
            try {
              finalWrittenPayload = healedPayload;
              await writeSlot(healedPayload, 14000);
            } catch (retryErr) {
              if (isFirestoreQuotaError(retryErr)) {
                return enqueueFallback(retryErr, 'quota');
              }
              if (isTransientFirestoreError(retryErr)) {
                return enqueueFallback(retryErr, 'offline');
              }
              if (isFirebasePermissionError(retryErr) && serverDataSnapshot) {
                console.error('[saveCharacterSlot] Retry permission-denied; preserving existing server document (no delete):', {
                  slotId,
                  deltaKeys: Object.keys(healedPayload).filter((k) => k !== 'updatedAt'),
                });
              }
              throw retryErr;
            }
          }
        } else if (isTransientFirestoreError(firstErr)) {
          await new Promise<void>((resolve) => {
            globalThis.setTimeout(resolve, 600);
          });
          try {
            await writeSlot(payloadForAttempt, 16000);
          } catch (retryTransientErr) {
            if (isFirestoreQuotaError(retryTransientErr)) {
              return enqueueFallback(retryTransientErr, 'quota');
            }
            if (isTransientFirestoreError(retryTransientErr)) {
              return enqueueFallback(retryTransientErr, 'offline');
            }
            throw retryTransientErr;
          }
        } else {
          throw firstErr;
        }
      }

      const prevBaseline = lastSyncedServerData.get(slotKey) ?? {};
      const nextBaseline: Record<string, unknown> = {
        ...prevBaseline,
        ...finalWrittenPayload,
        saveRevision: resolvedRevision,
        updatedAt: nowMs,
      };
      lastSyncedServerData.set(slotKey, nextBaseline);
      removePendingSyncEntry(uid, slotId);

      const syncedSave: PlayerSaveData = { ...normalizedSave, saveRevision: resolvedRevision, updatedAt: nowMs };
      writeLocalCharacterSlot(uid, slotId, syncedSave, nowMs);

      const syncedCash = clampInt(syncedSave.cash, 0, 0, 100_000_000);
      if (!options?.preserveServerCash && lastSyncedAccountCash.get(uid) !== syncedCash) {
        await saveAccountCash(activeUser, syncedCash)
          .then(() => {
            lastSyncedAccountCash.set(uid, syncedCash);
          })
          .catch((cashErr) => {
            console.warn('[saveCharacterSlot] Account cash sync notice:', cashErr);
          });
      }
      void syncCharacterToLeaderboard(activeUser, syncedSave);
      return {
        revision: resolvedRevision,
        syncedToCloud: true,
        skippedUnchanged: false,
        fallbackReason: null,
      };
    } catch (err) {
      if (err instanceof Error && err.message.includes('ไม่พบข้อมูลตัวละครในสล็อตนี้')) {
        throw err;
      }
      if (isFirestoreQuotaError(err)) {
        return enqueueFallback(err, 'quota');
      }
      if (isTransientFirestoreError(err)) {
        return enqueueFallback(err, 'offline');
      }
      handleFirestoreError(err, finalOp, slotPath);
    }
  };

  // Serialize writes per slot so overlapping autosaves cannot pile up on the Firestore write stream
  const prev = inFlightSlotSaveChain.get(slotKey);
  const chained = (prev ? prev.catch(() => undefined) : Promise.resolve()).then(runSave);
  inFlightSlotSaveChain.set(slotKey, chained);
  try {
    return await chained;
  } finally {
    if (inFlightSlotSaveChain.get(slotKey) === chained) {
      inFlightSlotSaveChain.delete(slotKey);
    }
  }
}

export async function saveCharacterSlot(
  user: User,
  slotId: CharacterSlotId,
  save: PlayerSaveData,
): Promise<number> {
  const res = await saveCharacterSlotSmart(user, slotId, save);
  return res.revision;
}

/**
 * Synchronous, non-blocking save designed for:
 * - pagehide / beforeunload / visibilitychange (hidden)
 * - switching character slots
 * - switching account / logout
 * Writes to localStorage immediately first, then dispatches `fetch(..., { keepalive: true })`
 * (with `sendBeacon` fallback) and queues into `aetherknight_pending_sync` on error.
 */
export function flushCharacterSlotKeepalive(
  user: User,
  slotId: CharacterSlotId,
  save: PlayerSaveData,
  options?: { updatedAtMs?: number; preserveServerCash?: boolean },
): boolean {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid) || !(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    return false;
  }
  if ((save.slotId && save.slotId !== slotId) || (save.userId && save.userId !== uid)) {
    return false;
  }

  const nowMs = options?.updatedAtMs ?? Date.now();
  const characterClass = sanitizeCharacterClass(save.characterClass);
  const normalizedSave: PlayerSaveData = {
    ...save,
    userId: uid,
    slotId,
    characterClass,
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
    updatedAt: nowMs,
  };

  // Layer 1 (Local-First): always persist immediately before network dispatch
  writeLocalCharacterSlot(uid, slotId, normalizedSave, nowMs);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueuePendingSync(
      uid,
      slotId,
      normalizedSave,
      nowMs,
      'offline',
      'Browser is offline during keepalive save',
      Boolean(options?.preserveServerCash),
    );
    return false;
  }

  const allowGm = isSuperGmEmail(activeUser.email);
  const mutable = buildMutableCharacterFields(activeUser, normalizedSave);
  if (options?.preserveServerCash) {
    delete mutable.cash;
  }
  const accountBlob = buildRemoteAccountBlobForMutation(
    activeUser,
    uid,
    allowGm,
    {
      slotId,
      save: normalizedSave,
      mutableFields: mutable,
      preserveServerCash: options?.preserveServerCash,
    },
    nowMs,
  );

  // Optimistically queue so even abrupt tab termination before response never loses data
  enqueuePendingSync(
    uid,
    slotId,
    normalizedSave,
    nowMs,
    'offline',
    'Keepalive save dispatched',
    Boolean(options?.preserveServerCash),
  );

  const resolvedRevision = clampInt(mutable.saveRevision, 0, 0, 1_000_000_000);
  const slotKey = `${uid}:${slotId}`;

  if (!getDirectSaveApiConfig().enabled) {
    void saveCharacterSlotSmart(activeUser, slotId, normalizedSave, {
      updatedAtMs: nowMs,
      preserveServerCash: options?.preserveServerCash,
    })
      .then((res) => {
        if (res.syncedToCloud) {
          removePendingSyncEntry(uid, slotId);
        }
      })
      .catch(() => {
        // Keep local copy + pending sync queue entry silently for retry
      });
    return true;
  }

  return sendSaveApiKeepalive(uid, accountBlob, nowMs, {
    onSuccess: () => {
      lastSyncedServerData.set(slotKey, {
        userId: uid,
        slotId,
        characterClass,
        ...mutable,
        saveRevision: resolvedRevision,
        updatedAt: nowMs,
      });
      removePendingSyncEntry(uid, slotId);
    },
    onError: (reason, message) => {
      enqueuePendingSync(
        uid,
        slotId,
        normalizedSave,
        nowMs,
        reason,
        message,
        Boolean(options?.preserveServerCash),
      );
    },
  });
}

let pendingQueueFlushInFlight: Promise<{
  syncedCount: number;
  remainingCount: number;
  hitQuota: boolean;
  lastErrorReason: CloudFallbackReason | null;
}> | null = null;

export async function flushPendingSyncQueue(user: User): Promise<{
  syncedCount: number;
  remainingCount: number;
  hitQuota: boolean;
  lastErrorReason: CloudFallbackReason | null;
}> {
  if (pendingQueueFlushInFlight) return pendingQueueFlushInFlight;
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  const task = (async () => {
    const allEntries = readPendingSyncQueue();
    const userEntries = allEntries.filter((e) => e.uid === uid);
    if (userEntries.length === 0) {
      return { syncedCount: 0, remainingCount: 0, hitQuota: false, lastErrorReason: null };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        syncedCount: 0,
        remainingCount: userEntries.length,
        hitQuota: false,
        lastErrorReason: 'offline' as const,
      };
    }
    let syncedCount = 0;
    let hitQuota = false;
    let lastErrorReason: CloudFallbackReason | null = null;
    for (const entry of userEntries) {
      try {
        const res = await saveCharacterSlotSmart(activeUser, entry.slotId, entry.save, {
          updatedAtMs: entry.updatedAt || Date.now(),
          // CRITICAL: Never let offline localStorage overwrite Firestore/Worker PromptPay Cash balance
          preserveServerCash: true,
        });
        if (res.syncedToCloud) {
          syncedCount += 1;
        } else {
          lastErrorReason = res.fallbackReason;
          if (res.fallbackReason === 'quota') {
            hitQuota = true;
            break;
          }
          if (res.fallbackReason === 'offline') {
            break;
          }
        }
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          hitQuota = true;
          lastErrorReason = 'quota';
          break;
        }
        lastErrorReason = isTransientFirestoreError(err) ? 'offline' : 'error';
      }
    }
    const remaining = readPendingSyncQueue().filter((e) => e.uid === uid).length;
    return { syncedCount, remainingCount: remaining, hitQuota, lastErrorReason };
  })();

  pendingQueueFlushInFlight = task;
  try {
    return await task;
  } finally {
    if (pendingQueueFlushInFlight === task) {
      pendingQueueFlushInFlight = null;
    }
  }
}

export async function deleteCharacterSlot(user: User, slotId: CharacterSlotId): Promise<void> {
  const uid = user.uid;
  if (!MAP_ID_PATTERN.test(uid) || !(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    throw new Error('สล็อตตัวละครไม่ถูกต้อง');
  }
  const slotPath = `users/${uid}/characters/${slotId}`;
  const allowGm = isSuperGmEmail(user.email);
  const preserveGmAccount = isGmAccountEmail(user.email);
  const localSlots = preserveGmAccount ? readLocalCharacterSlots(uid, true) : {};
  const lastServerDisplayName =
    typeof lastSyncedServerData.get(`${uid}:${slotId}`)?.displayName === 'string'
      ? (lastSyncedServerData.get(`${uid}:${slotId}`)!.displayName as string)
      : undefined;
  const localName = localSlots[slotId]?.displayName ?? lastServerDisplayName;

  const useSaveApi = await isSaveApiAvailable();
  if (useSaveApi) {
    try {
      const nowMs = Date.now();
      const activeUser = auth.currentUser && auth.currentUser.uid === uid ? auth.currentUser : user;
      const nextBlob = buildRemoteAccountBlobForMutation(
        activeUser,
        uid,
        allowGm,
        { slotId, deleteSlot: true },
        nowMs,
      );
      await saveToSaveApi(uid, nextBlob, nowMs);
      lastSyncedServerData.delete(`${uid}:${slotId}`);
      removeLocalCharacterSlot(uid, slotId, true);
      if (localName && !USE_REALTIME_DATABASE) {
        void withFirestoreTimeout(
          deleteDoc(doc(db, 'characterNames', encodeCharacterNameKey(localName))),
          5000,
        ).catch(() => undefined);
      }
      void removeLeaderboardSlot(user, slotId);
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? 'Save API delete error');
      console.warn(
        `[SaveAPI] deleteCharacterSlot(${slotId}) failed — falling back to Firebase Firestore:`,
        msg,
      );
      // Fall through to Firebase Firestore / RTDB delete below.
    }
  }

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      if (localName) {
        await withFirestoreTimeout(rtdbRemove(rtdbRef(rtdb, `characterNames/${encodeCharacterNameKey(localName)}`)), 6000);
      }
      await withFirestoreTimeout(rtdbRemove(rtdbRef(rtdb, slotPath)), 6000);
      removeLocalCharacterSlot(uid, slotId, true);
      return;
    }

    const slotRef = doc(db, 'users', uid, 'characters', slotId);
    await withFirestoreTimeout(
      runTransaction(db, async (tx) => {
        const slotSnap = await tx.get(slotRef);
        const cloudName =
          slotSnap.exists() && typeof slotSnap.data()?.displayName === 'string'
            ? (slotSnap.data()?.displayName as string)
            : localName;

        let nameSnap = null;
        let nameRef = null;
        if (cloudName) {
          nameRef = doc(db, 'characterNames', encodeCharacterNameKey(cloudName));
          nameSnap = await tx.get(nameRef);
        }

        if (slotSnap.exists()) {
          tx.delete(slotRef);
        }
        if (nameRef && nameSnap && nameSnap.exists()) {
          const ownerUid = (nameSnap.data() as { ownerUid?: string }).ownerUid;
          if (ownerUid === uid) {
            tx.delete(nameRef);
          }
        }
      }),
      8000,
    );
    removeLocalCharacterSlot(uid, slotId, true);
    void removeLeaderboardSlot(user, slotId);
    void ensureUserAccountDoc(user, undefined, false, true);
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      try {
        handleFirestoreError(error, OperationType.DELETE, slotPath);
      } catch (wrapped) {
        throw new Error(formatFirestoreSaveError(wrapped, 'ไม่มีสิทธิ์ลบตัวละครในระบบ'));
      }
    }
    throw new Error(formatFirestoreSaveError(error, 'ไม่สามารถลบตัวละครบนฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง'));
  }
}

export async function isGuildNameAvailableInFirebase(
  rawGuildName: string,
): Promise<{ available: boolean; cleanName?: string; reason?: string }> {
  const collapsed = rawGuildName.replace(/\s+/g, ' ').trim();
  if (collapsed.length < 2) {
    return { available: false, reason: 'กรุณาตั้งชื่อกิลด์อย่างน้อย 2 ตัวอักษร' };
  }
  if (collapsed.length > 24) {
    return { available: false, reason: 'ชื่อกิลด์ต้องไม่เกิน 24 ตัวอักษร' };
  }
  const cleanName = sanitizeSafeCharacterName(collapsed, '', 24, { allowGm: false });
  if (!cleanName || cleanName !== collapsed) {
    return { available: false, reason: 'ชื่อกิลด์มีคำต้องห้ามหรือคำไม่เหมาะสม กรุณาตั้งชื่ออื่น' };
  }
  const activeUser = auth.currentUser;
  if (!activeUser) {
    return { available: true, cleanName };
  }
  const nameKey = encodeGuildNameKey(cleanName);
  const namePath = `guildNames/${nameKey}`;
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, namePath)), 6000);
      if (snap.exists()) {
        return {
          available: false,
          cleanName,
          reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
        };
      }
      return { available: true, cleanName };
    }
    const snap = await withFirestoreTimeout(getDocFromServer(doc(db, 'guildNames', nameKey)), 6000);
    if (snap.exists()) {
      return {
        available: false,
        cleanName,
        reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
      };
    }
    return { available: true, cleanName };
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, namePath);
    }
    // Allow fallback check via live WebSocket/API server when Firestore is temporarily offline
    return { available: true, cleanName };
  }
}

export async function reserveGuildNameInFirebase(
  rawGuildName: string,
  guildId: string,
): Promise<{ ok: boolean; cleanName?: string; reason?: string; reservedInFirebase: boolean }> {
  const collapsed = rawGuildName.replace(/\s+/g, ' ').trim();
  if (collapsed.length < 2) {
    return { ok: false, reason: 'กรุณาตั้งชื่อกิลด์อย่างน้อย 2 ตัวอักษร', reservedInFirebase: false };
  }
  if (collapsed.length > 24) {
    return { ok: false, reason: 'ชื่อกิลด์ต้องไม่เกิน 24 ตัวอักษร', reservedInFirebase: false };
  }
  const cleanName = sanitizeSafeCharacterName(collapsed, '', 24, { allowGm: false });
  if (!cleanName || cleanName !== collapsed) {
    return { ok: false, reason: 'ชื่อกิลด์มีคำต้องห้ามหรือคำไม่เหมาะสม กรุณาตั้งชื่ออื่น', reservedInFirebase: false };
  }

  const activeUser = auth.currentUser;
  if (!activeUser || !MAP_ID_PATTERN.test(activeUser.uid)) {
    return { ok: true, cleanName, reservedInFirebase: false };
  }

  const uid = activeUser.uid;
  const normalizedName = normalizeGuildName(cleanName);
  const nameKey = encodeGuildNameKey(cleanName);
  const namePath = `guildNames/${nameKey}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, namePath)), 6000);
      if (snap.exists()) {
        const existingData = snap.val() as { ownerUid?: string; guildId?: string } | null;
        if (!existingData || existingData.ownerUid !== uid || existingData.guildId !== guildId) {
          return {
            ok: false,
            cleanName,
            reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
            reservedInFirebase: false,
          };
        }
      }
      await withFirestoreTimeout(
        rtdbSet(rtdbRef(rtdb, namePath), {
          ownerUid: uid,
          guildId,
          guildName: cleanName,
          normalizedName,
          createdAt: rtdbServerTimestamp(),
          updatedAt: rtdbServerTimestamp(),
        }),
        6000,
      );
      return { ok: true, cleanName, reservedInFirebase: true };
    }

    const nameRef = doc(db, 'guildNames', nameKey);
    await withFirestoreTimeout(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(nameRef);
        if (snap.exists()) {
          const existingData = snap.data() as { ownerUid?: string; guildId?: string } | undefined;
          if (existingData?.ownerUid === uid && existingData?.guildId === guildId) {
            tx.update(nameRef, {
              guildId,
              guildName: cleanName,
              updatedAt: serverTimestamp(),
            });
            return;
          }
          throw new Error(`ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
        }
        tx.set(nameRef, {
          ownerUid: uid,
          guildId,
          guildName: cleanName,
          normalizedName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }),
      8000,
    );
    return { ok: true, cleanName, reservedInFirebase: true };
  } catch (err) {
    if (err instanceof Error && err.message.includes('ถูกใช้งานแล้ว')) {
      return { ok: false, cleanName, reason: err.message, reservedInFirebase: false };
    }
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code).toLowerCase()
        : '';
    if (code.includes('already-exists')) {
      return {
        ok: false,
        cleanName,
        reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
        reservedInFirebase: false,
      };
    }
    if (isFirebasePermissionError(err)) {
      // Check if another user owns the lock (concurrent race where Firestore denied update)
      try {
        const checkSnap = await withFirestoreTimeout(getDocFromServer(doc(db, 'guildNames', nameKey)), 5000);
        if (checkSnap.exists()) {
          const data = checkSnap.data() as { ownerUid?: string; guildId?: string } | undefined;
          if (data?.ownerUid !== uid || data?.guildId !== guildId) {
            return {
              ok: false,
              cleanName,
              reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
              reservedInFirebase: false,
            };
          }
        }
      } catch {
        // Fall through to structured permission error reporting
      }
      handleFirestoreError(err, OperationType.WRITE, namePath);
    }
    // Network/timeout fallback: allow multiplayer server to arbitrate
    return { ok: true, cleanName, reservedInFirebase: false };
  }
}

export async function releaseGuildNameInFirebase(rawGuildName: string): Promise<void> {
  const activeUser = auth.currentUser;
  if (!activeUser || !MAP_ID_PATTERN.test(activeUser.uid)) return;
  const normalized = normalizeGuildName(rawGuildName);
  if (!normalized || normalized.length < 2) return;
  const nameKey = encodeGuildNameKey(normalized);
  const namePath = `guildNames/${nameKey}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, namePath)), 6000);
      if (snap.exists()) {
        const data = snap.val() as { ownerUid?: string } | null;
        if (data?.ownerUid === activeUser.uid) {
          await withFirestoreTimeout(rtdbRemove(rtdbRef(rtdb, namePath)), 6000);
        }
      }
      return;
    }

    const nameRef = doc(db, 'guildNames', nameKey);
    const snap = await withFirestoreTimeout(getDocFromServer(nameRef), 6000);
    if (snap.exists()) {
      const data = snap.data() as { ownerUid?: string } | undefined;
      if (data?.ownerUid === activeUser.uid) {
        await withFirestoreTimeout(deleteDoc(nameRef), 6000);
      }
    }
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.DELETE, namePath);
    }
    // Ignore offline/not-found errors when releasing lock
  }
}

function sanitizeGuildMemberForDoc(raw: Partial<GuildMemberInfo>): GuildMemberInfo | null {
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 48) : '';
  if (!name) return null;
  const uid = sanitizeGuildIdField(raw.uid);
  const slotId = sanitizeSlotId(raw.slotId);
  const role: GuildRole =
    raw.role === 'leader' || raw.role === 'vice_leader' ? raw.role : 'member';
  const characterClass: CharacterClass | undefined =
    raw.characterClass === 'elf' ||
    raw.characterClass === 'mage' ||
    raw.characterClass === 'assassin' ||
    raw.characterClass === 'knight'
      ? raw.characterClass
      : undefined;
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 128) : 'local',
    ...(uid ? { uid } : {}),
    ...(slotId ? { slotId } : {}),
    name,
    level: clampInt(raw.level, 1, 1, MAX_PLAYER_LEVEL),
    ...(characterClass ? { characterClass } : {}),
    role,
    online: Boolean(raw.online),
    contributedPoints: clampInt(raw.contributedPoints, 0, 0, 100000000),
  };
}

function parseTimestampMillis(val: unknown, fallback = Date.now()): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    const ms = (val as { toMillis: () => number }).toMillis();
    if (typeof ms === 'number' && Number.isFinite(ms)) return ms;
  }
  return fallback;
}

function hydrateGuildDoc(
  guildId: string,
  raw: Record<string, unknown>,
  activeUid?: string,
): GuildState | null {
  const name = sanitizeGuildNameField(raw.name).slice(0, 48);
  if (name.length < 2) return null;
  const leaderUid = sanitizeGuildIdField(raw.leaderUid);
  const leaderName =
    typeof raw.leaderName === 'string' && raw.leaderName.trim()
      ? raw.leaderName.trim().slice(0, 48)
      : 'Leader';
  const members = (Array.isArray(raw.members) ? raw.members : [])
    .slice(0, MAX_GUILD_MEMBERS)
    .map((m) => sanitizeGuildMemberForDoc(m as Partial<GuildMemberInfo>))
    .filter((m): m is GuildMemberInfo => Boolean(m));
  if (members.length === 0) return null;
  const leaderMember =
    members.find((m) => m.role === 'leader') ??
    members.find((m) => leaderUid && m.uid === leaderUid) ??
    members[0];
  const points = clampInt(raw.points, 0, 0, 10000000);
  const totalPoints = Math.max(points, clampInt(raw.totalPoints, points, 0, 100000000));
  const pendingInviteUids = Array.isArray(raw.pendingInviteUids)
    ? Array.from(
        new Set(
          raw.pendingInviteUids
            .map((u) => sanitizeGuildIdField(u))
            .filter((u) => u.length > 0),
        ),
      ).slice(0, MAX_GUILD_MEMBERS)
    : [];
  const selfMember = activeUid ? members.find((m) => m.uid === activeUid) : undefined;
  const resolvedRole: GuildRole =
    leaderUid && activeUid && leaderUid === activeUid
      ? 'leader'
      : selfMember?.role ?? 'member';

  return {
    id: guildId,
    name,
    leaderId: leaderMember?.id || 'local',
    ...(leaderUid ? { leaderUid } : {}),
    leaderName,
    createdAt: parseTimestampMillis(raw.createdAt, Date.now()),
    level: clampGuildLevel(typeof raw.level === 'number' ? raw.level : 1),
    points,
    totalPoints,
    members,
    pendingInviteUids,
    role: resolvedRole,
  };
}

export async function saveGuildToFirebase(guild: GuildState): Promise<void> {
  const activeUser = auth.currentUser;
  if (!activeUser || !MAP_ID_PATTERN.test(activeUser.uid)) return;
  const guildId = sanitizeGuildIdField(guild?.id);
  if (!guildId) return;

  const cleanName = sanitizeGuildNameField(guild.name);
  const normalizedName = normalizeGuildName(cleanName);
  if (cleanName.length < 2 || normalizedName.length < 2) return;

  const uid = activeUser.uid;
  const cleanMembers = (Array.isArray(guild.members) ? guild.members : [])
    .slice(0, MAX_GUILD_MEMBERS)
    .map((m) => sanitizeGuildMemberForDoc(m))
    .filter((m): m is GuildMemberInfo => Boolean(m));
  if (cleanMembers.length === 0) return;

  const leaderMember = cleanMembers.find((m) => m.role === 'leader');
  const resolvedLeaderUid =
    sanitizeGuildIdField(guild.leaderUid) ||
    sanitizeGuildIdField(leaderMember?.uid) ||
    (guild.role === 'leader' ? uid : '');
  if (!resolvedLeaderUid) return;

  if (leaderMember && !leaderMember.uid) {
    leaderMember.uid = resolvedLeaderUid;
  }

  const leaderName =
    (typeof guild.leaderName === 'string' && guild.leaderName.trim()) ||
    leaderMember?.name ||
    'Leader';
  const cleanLeaderName = leaderName.trim().slice(0, 48);

  const memberUidSet = new Set<string>([resolvedLeaderUid]);
  for (const m of cleanMembers) {
    if (m.uid && MAP_ID_PATTERN.test(m.uid)) {
      memberUidSet.add(m.uid);
    }
  }
  const memberUids = Array.from(memberUidSet).slice(0, MAX_GUILD_MEMBERS);

  const pendingInviteUids = Array.isArray(guild.pendingInviteUids)
    ? Array.from(
        new Set(
          guild.pendingInviteUids
            .map((u) => sanitizeGuildIdField(u))
            .filter((u) => u.length > 0),
        ),
      ).slice(0, MAX_GUILD_MEMBERS)
    : [];

  const level = clampGuildLevel(guild.level);
  const points = clampInt(guild.points, 0, 0, 10000000);
  const totalPoints = Math.max(points, clampInt(guild.totalPoints, points, 0, 100000000));
  const guildPath = `guilds/${guildId}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, guildPath)), 6000);
      const prevCreatedAt = snap.exists()
        ? ((snap.val() as { createdAt?: unknown })?.createdAt ?? rtdbServerTimestamp())
        : rtdbServerTimestamp();
      await withFirestoreTimeout(
        rtdbSet(rtdbRef(rtdb, guildPath), {
          id: guildId,
          name: cleanName,
          normalizedName,
          leaderUid: resolvedLeaderUid,
          leaderName: cleanLeaderName,
          level,
          points,
          totalPoints,
          memberUids,
          pendingInviteUids,
          members: cleanMembers,
          createdAt: prevCreatedAt,
          updatedAt: rtdbServerTimestamp(),
        }),
        8000,
      );
      return;
    }

    const guildRef = doc(db, 'guilds', guildId);
    const snap = await withFirestoreTimeout(getDocFromServer(guildRef), 6000);
    if (!snap.exists()) {
      if (resolvedLeaderUid !== uid) {
        return;
      }
      await withFirestoreTimeout(
        setDoc(guildRef, {
          id: guildId,
          name: cleanName,
          normalizedName,
          leaderUid: resolvedLeaderUid,
          leaderName: cleanLeaderName,
          level,
          points,
          totalPoints,
          memberUids,
          pendingInviteUids,
          members: cleanMembers,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        8000,
      );
      await syncPublicGuildRankingDoc(guildId, {
        name: cleanName,
        leaderName: cleanLeaderName,
        level,
        points,
        totalPoints,
        members: cleanMembers,
      });
      return;
    }

    const existingData = snap.data() as Record<string, unknown>;
    const existingLeaderUid = sanitizeGuildIdField(existingData.leaderUid);
    const existingMemberUids = Array.isArray(existingData.memberUids)
      ? existingData.memberUids.map((u) => sanitizeGuildIdField(u)).filter((u) => u.length > 0)
      : [];
    const existingPendingUids = Array.isArray(existingData.pendingInviteUids)
      ? existingData.pendingInviteUids.map((u) => sanitizeGuildIdField(u)).filter((u) => u.length > 0)
      : [];

    const isLeader = existingLeaderUid === uid;
    const isExistingMember = existingMemberUids.includes(uid);
    const isInvitedJoiner = existingPendingUids.includes(uid);
    if (!isLeader && !isExistingMember && !isInvitedJoiner) {
      return;
    }

    if (isLeader) {
      await withFirestoreTimeout(
        updateDoc(guildRef, {
          name: cleanName,
          normalizedName,
          leaderName: cleanLeaderName,
          level,
          points,
          totalPoints,
          memberUids,
          pendingInviteUids,
          members: cleanMembers,
          updatedAt: serverTimestamp(),
        }),
        8000,
      );
    } else if (isExistingMember) {
      await withFirestoreTimeout(
        updateDoc(guildRef, {
          leaderName: cleanLeaderName,
          level,
          points,
          totalPoints,
          memberUids,
          pendingInviteUids,
          members: cleanMembers,
          updatedAt: serverTimestamp(),
        }),
        8000,
      );
    } else {
      await withFirestoreTimeout(
        updateDoc(guildRef, {
          memberUids,
          pendingInviteUids,
          members: cleanMembers,
          updatedAt: serverTimestamp(),
        }),
        8000,
      );
    }
    const syncedName = isLeader
      ? cleanName
      : typeof existingData.name === 'string' && existingData.name.trim().length >= 2
        ? existingData.name
        : cleanName;
    const syncedLeaderName =
      isLeader || isExistingMember
        ? cleanLeaderName
        : typeof existingData.leaderName === 'string' && existingData.leaderName.trim().length >= 1
          ? existingData.leaderName
          : cleanLeaderName;
    const syncedLevel =
      isLeader || isExistingMember
        ? level
        : typeof existingData.level === 'number' && Number.isFinite(existingData.level)
          ? existingData.level
          : 1;
    const syncedPoints =
      isLeader || isExistingMember
        ? points
        : typeof existingData.points === 'number' && Number.isFinite(existingData.points)
          ? existingData.points
          : 0;
    const syncedTotalPoints =
      isLeader || isExistingMember
        ? totalPoints
        : typeof existingData.totalPoints === 'number' && Number.isFinite(existingData.totalPoints)
          ? existingData.totalPoints
          : syncedPoints;
    await syncPublicGuildRankingDoc(guildId, {
      name: syncedName,
      leaderName: syncedLeaderName,
      level: syncedLevel,
      points: syncedPoints,
      totalPoints: syncedTotalPoints,
      members: cleanMembers,
    });
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, guildPath);
    }
    console.warn('saveGuildToFirebase warning:', err);
  }
}

async function syncPublicGuildRankingDoc(
  guildId: string,
  payload: {
    name: string;
    leaderName: string;
    level: number;
    points: number;
    totalPoints: number;
    members: GuildMemberInfo[];
  },
): Promise<void> {
  if (!payload.members || payload.members.length === 0) return;
  const publicMembers = payload.members.slice(0, MAX_GUILD_MEMBERS).map((m) => ({
    name: (m.name || 'Knight').slice(0, 48),
    level: Math.max(1, Math.min(100, Math.round(m.level || 1))),
    characterClass:
      m.characterClass === 'elf' ||
      m.characterClass === 'mage' ||
      m.characterClass === 'assassin'
        ? m.characterClass
        : 'knight',
    role:
      m.role === 'leader' || m.role === 'vice_leader' ? m.role : 'member',
    contributedPoints: Math.max(0, Math.round(m.contributedPoints || 0)),
  }));
  const cleanPoints = clampInt(payload.points, 0, 0, 10000000);
  const cleanTotalPoints = clampInt(payload.totalPoints, cleanPoints, 0, 100000000);
  try {
    await withFirestoreTimeout(
      setDoc(doc(db, 'guildRankings', guildId), {
        guildId,
        name: payload.name.slice(0, 48),
        leaderName: payload.leaderName.slice(0, 48),
        level: clampGuildLevel(payload.level),
        points: cleanPoints,
        totalPoints: cleanTotalPoints,
        memberCount: publicMembers.length,
        members: publicMembers,
        updatedAt: serverTimestamp(),
      }),
      6000,
    );
  } catch (err) {
    console.warn('syncPublicGuildRankingDoc warning:', err);
  }
}

export async function loadGuildFromFirebase(guildIdRaw: string): Promise<GuildState | null> {
  const activeUser = auth.currentUser;
  const guildId = sanitizeGuildIdField(guildIdRaw);
  if (!activeUser || !guildId) return null;
  const guildPath = `guilds/${guildId}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, guildPath)), 6000);
      if (!snap.exists()) return null;
      return hydrateGuildDoc(guildId, snap.val() as Record<string, unknown>, activeUser.uid);
    }

    const snap = await withFirestoreTimeout(getDocFromServer(doc(db, 'guilds', guildId)), 6000);
    if (!snap.exists()) return null;
    return hydrateGuildDoc(guildId, snap.data() as Record<string, unknown>, activeUser.uid);
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, guildPath);
    }
    console.warn('loadGuildFromFirebase warning:', err);
    return null;
  }
}

export async function deleteGuildInFirebase(guildIdRaw: string, rawGuildName?: string): Promise<void> {
  const activeUser = auth.currentUser;
  const guildId = sanitizeGuildIdField(guildIdRaw);
  if (rawGuildName) {
    await releaseGuildNameInFirebase(rawGuildName);
  }
  if (!activeUser || !guildId) return;
  const guildPath = `guilds/${guildId}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, guildPath)), 6000);
      if (snap.exists()) {
        const data = snap.val() as { leaderUid?: string } | null;
        if (data?.leaderUid === activeUser.uid) {
          await withFirestoreTimeout(rtdbRemove(rtdbRef(rtdb, guildPath)), 6000);
        }
      }
      return;
    }

    const guildRef = doc(db, 'guilds', guildId);
    const snap = await withFirestoreTimeout(getDocFromServer(guildRef), 6000);
    if (snap.exists()) {
      const data = snap.data() as { leaderUid?: string } | undefined;
      if (data?.leaderUid === activeUser.uid) {
        const batch = writeBatch(db);
        batch.delete(guildRef);
        batch.delete(doc(db, 'guildRankings', guildId));
        await withFirestoreTimeout(batch.commit(), 6000);
      }
    }
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.DELETE, guildPath);
    }
    console.warn('deleteGuildInFirebase warning:', err);
  }
}

export async function leaveGuildInFirebase(
  guildIdRaw: string,
  uidRaw: string,
  slotId?: CharacterSlotId,
  characterName?: string,
): Promise<void> {
  const activeUser = auth.currentUser;
  const guildId = sanitizeGuildIdField(guildIdRaw);
  const uid = sanitizeGuildIdField(uidRaw);
  if (!activeUser || !guildId || !uid || activeUser.uid !== uid) return;

  const loaded = await loadGuildFromFirebase(guildId);
  if (!loaded) return;

  const matchesLeavingMember = (m: GuildMemberInfo): boolean => {
    if (m.uid && m.uid === uid) {
      if (slotId && m.slotId) return m.slotId === slotId;
      if (characterName && m.name) return m.name === characterName;
      return true;
    }
    return Boolean(characterName && m.name === characterName);
  };

  const leavingMember = loaded.members.find((m) => matchesLeavingMember(m));
  if (loaded.leaderUid === uid && (!leavingMember || leavingMember.role === 'leader')) {
    await deleteGuildInFirebase(guildId, loaded.name);
    return;
  }

  const remainingMembers = loaded.members.filter((m) => !matchesLeavingMember(m));
  if (remainingMembers.length === 0) {
    await deleteGuildInFirebase(guildId, loaded.name);
    return;
  }

  const leaderUid = loaded.leaderUid || '';
  const memberUidSet = new Set<string>(leaderUid ? [leaderUid] : []);
  for (const m of remainingMembers) {
    if (m.uid && MAP_ID_PATTERN.test(m.uid)) {
      memberUidSet.add(m.uid);
    }
  }
  const guildPath = `guilds/${guildId}`;
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      await saveGuildToFirebase({ ...loaded, members: remainingMembers });
      return;
    }
    const publicMembers = remainingMembers.slice(0, MAX_GUILD_MEMBERS).map((m) => ({
      name: (m.name || 'Knight').slice(0, 48),
      level: Math.max(1, Math.min(100, Math.round(m.level || 1))),
      characterClass:
        m.characterClass === 'elf' ||
        m.characterClass === 'mage' ||
        m.characterClass === 'assassin'
          ? m.characterClass
          : 'knight',
      role:
        m.role === 'leader' || m.role === 'vice_leader' ? m.role : 'member',
      contributedPoints: Math.max(0, Math.round(m.contributedPoints || 0)),
    }));
    const cleanPoints = clampInt(loaded.points ?? 0, 0, 0, 10000000);
    const cleanTotalPoints = clampInt(loaded.totalPoints ?? loaded.points ?? 0, cleanPoints, 0, 100000000);
    const batch = writeBatch(db);
    batch.update(doc(db, 'guilds', guildId), {
      members: remainingMembers,
      memberUids: Array.from(memberUidSet).slice(0, MAX_GUILD_MEMBERS),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'guildRankings', guildId), {
      guildId,
      name: loaded.name.slice(0, 48),
      leaderName: loaded.leaderName.slice(0, 48),
      level: clampGuildLevel(loaded.level ?? 1),
      points: cleanPoints,
      totalPoints: cleanTotalPoints,
      memberCount: publicMembers.length,
      members: publicMembers,
      updatedAt: serverTimestamp(),
    });
    await withFirestoreTimeout(batch.commit(), 8000);
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, guildPath);
    }
    console.warn('leaveGuildInFirebase warning:', err);
  }
}

export async function preloadUiAndMediaAssets(
  onProgress?: (pct: number, label: string, done?: number, total?: number) => void,
  forceReload = false,
): Promise<void> {
  const lowMem = shouldUseLowMemoryAssetMode();
  let done = 0;
  let cursor = 0;
  const total = ALL_PRELOAD_IMAGE_PATHS.length;
  const concurrency = lowMem ? 2 : 6;
  onProgress?.(46, `กำลังโหลดกราฟิก UI และไอคอนจาก GitHub (${done}/${total})...`, done, total);

  const worker = async () => {
    while (cursor < total) {
      const path = ALL_PRELOAD_IMAGE_PATHS[cursor++];
      await preloadImageWithFallback(path, {
        forceReload,
        crossOrigin: path.startsWith('http://') || path.startsWith('https://'),
        skipDecode: lowMem,
      });
      done++;
      const pct = 46 + Math.round((done / total) * 26);
      onProgress?.(pct, `กำลังโหลดกราฟิก UI และไอคอนจาก GitHub (${done}/${total})...`, done, total);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
}

function summarizeTradeOfferItems(offer: TradeOfferPayload): string[] {
  const out: string[] = [];
  for (const c of offer.consumables) {
    if (out.length >= 12) break;
    const meta = TRADABLE_CONSUMABLE_MAP.get(c.key);
    const label = meta ? meta.nameTh : c.key;
    out.push(`${label} x${Math.max(1, Math.floor(c.qty))}`.slice(0, 96));
  }
  for (const g of offer.gearItems) {
    if (out.length >= 12) break;
    const setName = ARMOR_SET_DEFS[g.tier]?.shortName ?? g.tier;
    const pieceName = PIECE_SLOT_LABEL_TH[g.piece] ?? g.piece;
    const plusStr = g.upgradeLevel > 0 ? ` +${g.upgradeLevel}` : '';
    const optStr = g.specialOptions && g.specialOptions.length > 0 ? ` [${g.specialOptions.length}opt]` : '';
    out.push(`${pieceName}${plusStr} (${setName})${optStr} x${Math.max(1, Math.floor(g.qty))}`.slice(0, 96));
  }
  return out;
}

export async function saveTradeReceipt(
  user: User,
  selfCharName: string,
  receipt: TradeCompletePayload,
): Promise<void> {
  if (!receipt.isInitiator) return;
  if (USE_REALTIME_DATABASE && rtdb) return;

  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  if (!activeUser) return;
  if (
    !MAP_ID_PATTERN.test(receipt.tradeId) ||
    !MAP_ID_PATTERN.test(activeUser.uid) ||
    !MAP_ID_PATTERN.test(receipt.partnerUid)
  ) {
    return;
  }

  const partyAName = sanitizeSafeCharacterName(selfCharName, 'Knight', 48, {
    allowGm: isSuperGmEmail(activeUser.email),
  });
  const partyBName = sanitizeSafeCharacterName(receipt.partnerName, 'Knight', 48, { allowGm: true });
  const tradePath = `trades/${receipt.tradeId}`;

  const payload = {
    tradeId: receipt.tradeId,
    partyAUid: activeUser.uid,
    partyAName,
    partyAGold: clampInt(receipt.removed.gold, 0, 0, TRADE_GOLD_CAP),
    partyAItems: summarizeTradeOfferItems(receipt.removed),
    partyBUid: receipt.partnerUid,
    partyBName,
    partyBGold: clampInt(receipt.received.gold, 0, 0, TRADE_GOLD_CAP),
    partyBItems: summarizeTradeOfferItems(receipt.received),
    completedAt: Math.max(1, Math.floor(receipt.completedAt)),
    createdAt: serverTimestamp(),
  };

  try {
    await withFirestoreTimeout(setDoc(doc(db, 'trades', receipt.tradeId), payload), 8000);
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, tradePath);
    }
    console.warn('saveTradeReceipt warning:', err);
  }
}

