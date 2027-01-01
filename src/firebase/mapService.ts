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
  buildXverSerializableSaveData,
  syncCharacterSlots,
  xverCheckCharacterName,
  xverCreateCharacter,
  xverDeleteCharacter,
  xverLoadCharacters,
  xverLoadSingleCharacter,
  xverSaveAccountCash,
  xverSetActiveSlot,
  xverUpdateCharacter,
  xverUpdateCharacterKeepalive,
  xverWipeCharacters,
  XverCharacterApiError,
  type XverLoadCharactersResponse,
} from './xverCharacterApi';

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
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 4) {
    return CHARACTER_SLOT_IDS[raw - 1];
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim().toLowerCase();
    if ((CHARACTER_SLOT_IDS as readonly string[]).includes(trimmed)) {
      return trimmed as CharacterSlotId;
    }
    const asNum = Number(trimmed);
    if (Number.isInteger(asNum) && asNum >= 1 && asNum <= 4) {
      return CHARACTER_SLOT_IDS[asNum - 1];
    }
  }
  return undefined;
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
  rawInput: Record<string, unknown>,
  fallbackName: string,
  allowGm = false,
): PlayerSaveData {
  let nestedPayload: Record<string, unknown> = {};
  if (rawInput.payload && typeof rawInput.payload === 'object' && !Array.isArray(rawInput.payload)) {
    nestedPayload = rawInput.payload as Record<string, unknown>;
  } else if (typeof rawInput.payload === 'string' && rawInput.payload.trim()) {
    try {
      const parsedPayload = JSON.parse(rawInput.payload) as unknown;
      if (parsedPayload && typeof parsedPayload === 'object' && !Array.isArray(parsedPayload)) {
        nestedPayload = parsedPayload as Record<string, unknown>;
      }
    } catch {
      // Ignore malformed payload string
    }
  }
  const raw: Record<string, unknown> = { ...nestedPayload, ...rawInput };

  const rawMapId =
    typeof raw.lastMapId === 'string' && MAP_ID_PATTERN.test(raw.lastMapId)
      ? raw.lastMapId.slice(0, MAP_LIMITS.maxIdLength)
      : ACTIVE_MAP_ID;
  const fallbackMap = getFallbackWorldMap(rawMapId);
  const maxCoord = Math.max(20, fallbackMap.playableRadius - 3);
  const rawHp = typeof raw.playerHp === 'number' ? raw.playerHp : Number(raw.playerHp);
  const parsedHp = Number.isFinite(rawHp) ? Math.min(500000, Math.max(0, Math.round(rawHp))) : 120;

  const characterClass = sanitizeCharacterClass(raw.characterClass ?? raw.classId ?? raw.class_id);
  const slotId = sanitizeSlotId(raw.slotId ?? raw.slot_id ?? raw.slot);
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
  const rawDisplayName =
    typeof raw.displayName === 'string' && raw.displayName.trim()
      ? raw.displayName
      : typeof raw.name === 'string'
        ? raw.name
        : '';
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
  console.warn('[savePlayerProgress] Skipped legacy root save without valid slotId (XVer SQLite stores slot_1..slot_4 only).');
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

function formatXverCharacterError(err: unknown, fallback: string): string {
  if (err instanceof XverCharacterApiError) {
    return err.message || fallback;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return msg.trim() || fallback;
}

function isTransientXverError(err: unknown): boolean {
  if (err instanceof XverCharacterApiError) {
    return err.status === 0 || err.status >= 500 || err.status === 429;
  }
  return isTransientFirestoreError(err);
}

export async function saveAccountCash(user: User, cash: number): Promise<void> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) return;
  const clampedCash = clampInt(cash, 0, 0, 100_000_000);
  writeLocalAccountCash(uid, clampedCash);

  const runWrite = async (): Promise<void> => {
    try {
      const res = await xverSaveAccountCash(activeUser, clampedCash);
      const serverCash = clampInt(res.cash, clampedCash, 0, 100_000_000);
      lastSyncedAccountCash.set(uid, serverCash);
      writeLocalAccountCash(uid, serverCash);
    } catch (err) {
      if (isTransientXverError(err)) {
        console.warn('[saveAccountCash] XVer server unreachable — keeping local cash cache:', clampedCash);
        return;
      }
      throw new Error(formatXverCharacterError(err, 'ไม่สามารถบันทึกยอดแคชบนเซิร์ฟเวอร์ XVer ได้'));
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

// Character persistence now uses XVer SQLite exclusively via src/firebase/xverCharacterApi.ts.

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
  _options?: {
    remoteBlob?: unknown;
    saveApiConfigured?: boolean;
  },
): Promise<{ cash: number }> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }

  let preservedCash = clampInt(readLocalAccountCash(uid) ?? 0, 0, 0, 100_000_000);
  try {
    const res = await xverWipeCharacters(activeUser);
    preservedCash = clampInt(res.cash, preservedCash, 0, 100_000_000);
  } catch (err) {
    throw new Error(formatXverCharacterError(err, 'ไม่สามารถล้างข้อมูลตัวละครบนเซิร์ฟเวอร์ XVer ได้'));
  }

  for (const slotId of CHARACTER_SLOT_IDS) {
    lastSyncedServerData.delete(`${uid}:${slotId}`);
  }
  clearAllAccountLocalStorageCaches(uid);
  lastSyncedAccountCash.set(uid, preservedCash);
  if (isGmAccountEmail(activeUser.email)) {
    writeLocalAccountCash(uid, preservedCash);
  }
  markLocalFreshResetEpoch(uid);
  return { cash: preservedCash };
}

export function buildCharacterSlotsFromXverResponse(
  user: User,
  res: XverLoadCharactersResponse,
): CharacterSlotsLoadResult {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  const allowGm = isSuperGmEmail(activeUser.email);
  const fallbackName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
  const serverCash = clampInt(res.user?.cash ?? 0, 0, 0, 100_000_000);
  const slots: CharacterSlotsMap = {};

  lastSyncedAccountCash.set(uid, serverCash);
  markLocalFreshResetEpoch(uid);

  for (const slotId of CHARACTER_SLOT_IDS) {
    const slotIndex = CHARACTER_SLOT_IDS.indexOf(slotId);
    const rawFromMap = res.slots?.[slotId];
    const rawFromArr = res.characters?.[slotIndex]?.payload;
    const raw = (rawFromMap && typeof rawFromMap === 'object' ? rawFromMap : null) ??
      (rawFromArr && typeof rawFromArr === 'object' ? rawFromArr : null);

    if (raw) {
      const rawWithIds: Record<string, unknown> = { ...raw, userId: uid, slotId };
      lastSyncedServerData.set(`${uid}:${slotId}`, rawWithIds);
      const serverUpdatedAt = extractSaveEpochMs(rawWithIds.updatedAt) || res.serverTime || Date.now();
      const parsed = parsePlayerSaveDoc(uid, rawWithIds, fallbackName, allowGm);
      const strictSlotSave: PlayerSaveData = {
        ...parsed,
        userId: uid,
        slotId,
        cash: serverCash,
        ...(serverUpdatedAt > 0 ? { updatedAt: serverUpdatedAt } : {}),
      };
      // Single Source of Truth: always trust SQLite response from GET /api/characters
      slots[slotId] = strictSlotSave;
      writeLocalCharacterSlot(uid, slotId, strictSlotSave, serverUpdatedAt);
      removePendingSyncEntry(uid, slotId);
    } else {
      lastSyncedServerData.delete(`${uid}:${slotId}`);
      removeLocalCharacterSlot(uid, slotId, true);
    }
  }

  clearStoryQuestsForMissingSlots(uid, slots);
  writeLocalAccountCash(uid, serverCash);

  const resolvedActiveSlot =
    (res.activeSlotId && slots[res.activeSlotId] ? res.activeSlotId : null) ??
    (CHARACTER_SLOT_IDS.find((id) => Boolean(slots[id])) ?? null);

  return {
    slots,
    activeSlotId: resolvedActiveSlot,
    fromServer: true,
    usedLocalNewerSlots: [],
  };
}

export async function loadCharacterSlotsWithMeta(
  user: User,
  options?: { apiBase?: string; idToken?: string },
): Promise<CharacterSlotsLoadResult> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }
  const allowGm = isSuperGmEmail(activeUser.email);
  const preserveGmAccount = isGmAccountEmail(activeUser.email);

  if (!preserveGmAccount) {
    purgeLegacyPlayerStorageCaches(null);
  }

  try {
    const res =
      options?.apiBase && options?.idToken
        ? await syncCharacterSlots(options.apiBase, options.idToken)
        : await xverLoadCharacters(activeUser);
    return buildCharacterSlotsFromXverResponse(activeUser, res);
  } catch (err) {
    if (err instanceof XverCharacterApiError && err.status === 401) {
      throw new Error(err.message);
    }
    const errMsg = formatXverCharacterError(err, 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ XVer ได้ชั่วคราว');
    console.warn('[XVer] loadCharacterSlotsWithMeta failed (preserving non-empty cache only):', errMsg);
    const localSlots = readLocalCharacterSlots(uid, allowGm);
    return {
      slots: localSlots,
      activeSlotId: CHARACTER_SLOT_IDS.find((id) => Boolean(localSlots[id])) ?? null,
      fromServer: false,
      quotaExceeded: false,
      errorMessage: errMsg,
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

  try {
    const res = await xverLoadSingleCharacter(activeUser, slotId);
    const accountCash = clampInt(res.cash ?? 0, 0, 0, 100_000_000);
    lastSyncedAccountCash.set(uid, accountCash);
    writeLocalAccountCash(uid, accountCash);

    if (!res.character || typeof res.character !== 'object') {
      lastSyncedServerData.delete(`${uid}:${slotId}`);
      const localMeta = preserveGmAccount
        ? readLocalCharacterSlotWithMeta(uid, slotId, allowGm)
        : null;
      const hasPending = preserveGmAccount
        ? readPendingSyncQueue().some((e) => e.uid === uid && e.slotId === slotId)
        : false;
      if (localMeta && hasPending) {
        return { ...localMeta.save, cash: accountCash };
      }
      removeLocalCharacterSlot(uid, slotId, !preserveGmAccount);
      return null;
    }

    const rawWithIds: Record<string, unknown> = { ...res.character, userId: uid, slotId };
    lastSyncedServerData.set(`${uid}:${slotId}`, rawWithIds);
    const serverUpdatedAt = extractSaveEpochMs(rawWithIds.updatedAt) || res.serverTime || Date.now();
    const parsed = parsePlayerSaveDoc(uid, rawWithIds, fallbackName, allowGm);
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
    writeLocalCharacterSlot(uid, slotId, strictSlotSave, serverUpdatedAt);
    removePendingSyncEntry(uid, slotId);
    return strictSlotSave;
  } catch (err) {
    if (err instanceof XverCharacterApiError && err.status === 401) {
      throw new Error(err.message);
    }
    console.warn(`[XVer] loadSingleCharacterSlot(${slotId}) fallback to localStorage:`, err);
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
  await xverSetActiveSlot(activeUser, slotId);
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
  const activeUser = auth.currentUser;
  if (!activeUser) {
    return { available: true };
  }
  try {
    const res = await xverCheckCharacterName(activeUser, check.cleanName);
    return {
      available: Boolean(res.available),
      ...(res.reason ? { reason: res.reason } : {}),
    };
  } catch (err) {
    throw new Error(formatXverCharacterError(err, 'ไม่สามารถตรวจสอบชื่อตัวละครบนเซิร์ฟเวอร์ XVer ได้'));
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

  const nowMs = Date.now();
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
  const serializable = buildXverSerializableSaveData(mutable, {
    userId: uid,
    slotId,
    characterClass,
    createdAt: nowMs,
    updatedAt: nowMs,
  });

  try {
    const res = await xverCreateCharacter(activeUser, {
      slotId,
      displayName: nameCheck.cleanName,
      characterClass,
      data: serializable,
    });
    const fallbackName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
    const serverCash = clampInt(res.cash ?? 0, 0, 0, 100_000_000);
    const rawWithIds: Record<string, unknown> = {
      ...res.character,
      userId: uid,
      slotId,
    };
    const serverUpdatedAt = extractSaveEpochMs(rawWithIds.updatedAt) || res.serverTime || nowMs;
    const parsed = parsePlayerSaveDoc(uid, rawWithIds, fallbackName, allowGm);
    const createdSave: PlayerSaveData = {
      ...parsed,
      userId: uid,
      slotId,
      characterClass,
      displayName: nameCheck.cleanName,
      characterNameLocked: true,
      cash: serverCash,
      saveRevision: clampInt(res.revision ?? parsed.saveRevision ?? 1, 1, 0, 1_000_000_000),
      updatedAt: serverUpdatedAt,
    };

    lastSyncedServerData.set(`${uid}:${slotId}`, {
      ...rawWithIds,
      userId: uid,
      slotId,
      characterClass,
      displayName: nameCheck.cleanName,
      characterNameLocked: true,
      cash: serverCash,
      saveRevision: createdSave.saveRevision,
      updatedAt: serverUpdatedAt,
    });
    lastSyncedAccountCash.set(uid, serverCash);
    writeLocalAccountCash(uid, serverCash);
    markLocalFreshResetEpoch(uid);
    clearPendingRegistrationName(activeUser.email);
    writeLocalCharacterSlot(uid, slotId, createdSave, serverUpdatedAt);
    removePendingSyncEntry(uid, slotId);
    return createdSave;
  } catch (err) {
    throw new Error(
      formatXverCharacterError(err, 'ไม่สามารถสร้างตัวละครบนเซิร์ฟเวอร์ XVer ได้ กรุณาลองใหม่อีกครั้ง'),
    );
  }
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
  const fallbackName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);

  try {
    const existingRes = await xverLoadSingleCharacter(activeUser, slotId);
    if (!existingRes.character || typeof existingRes.character !== 'object') {
      throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้');
    }
    const curSave = parsePlayerSaveDoc(
      uid,
      { ...existingRes.character, userId: uid, slotId },
      fallbackName,
      allowGm,
    );
    const nowMs = Date.now();
    const updatedSave: PlayerSaveData = {
      ...curSave,
      userId: uid,
      slotId,
      characterClass: curSave.characterClass,
      displayName: nameCheck.cleanName,
      characterNameLocked: true,
      updatedAt: nowMs,
    };
    const mutable = buildMutableCharacterFields(activeUser, updatedSave);
    const serializable = buildXverSerializableSaveData(mutable, {
      userId: uid,
      slotId,
      characterClass: curSave.characterClass,
      updatedAt: nowMs,
    });
    const res = await xverUpdateCharacter(activeUser, slotId, {
      data: serializable,
      lockName: true,
      displayName: nameCheck.cleanName,
      setActive: true,
    });
    const serverCash = clampInt(res.cash ?? existingRes.cash ?? 0, 0, 0, 100_000_000);
    const serverUpdatedAt = extractSaveEpochMs(res.character?.updatedAt) || res.serverTime || nowMs;
    const finalSave: PlayerSaveData = {
      ...updatedSave,
      cash: serverCash,
      saveRevision: clampInt(res.revision ?? updatedSave.saveRevision ?? 1, 1, 0, 1_000_000_000),
      updatedAt: serverUpdatedAt,
    };
    lastSyncedServerData.set(`${uid}:${slotId}`, {
      ...res.character,
      userId: uid,
      slotId,
      characterClass: curSave.characterClass,
      displayName: nameCheck.cleanName,
      characterNameLocked: true,
      cash: serverCash,
      saveRevision: finalSave.saveRevision,
      updatedAt: serverUpdatedAt,
    });
    lastSyncedAccountCash.set(uid, serverCash);
    writeLocalAccountCash(uid, serverCash);
    writeLocalCharacterSlot(uid, slotId, finalSave, serverUpdatedAt);
    removePendingSyncEntry(uid, slotId);
    return finalSave;
  } catch (err) {
    throw new Error(
      formatXverCharacterError(err, 'ไม่สามารถบันทึกชื่อตัวละครบนเซิร์ฟเวอร์ XVer ได้ กรุณาลองใหม่อีกครั้ง'),
    );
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

  // Layer 1 (Local-First): Always persist to localStorage immediately
  writeLocalCharacterSlot(uid, slotId, normalizedSave, nowMs);

  const runSave = async (): Promise<SaveSlotSmartResult> => {
    const mutable = buildMutableCharacterFields(activeUser, normalizedSave);
    if (options?.preserveServerCash) {
      delete mutable.cash;
    }
    let resolvedRevision = clampInt(mutable.saveRevision, 0, 0, 1_000_000_000);

    const enqueueFallback = (err: unknown, reasonHint?: CloudFallbackReason): SaveSlotSmartResult => {
      const reason: CloudFallbackReason =
        reasonHint ??
        (isTransientXverError(err) || (typeof navigator !== 'undefined' && !navigator.onLine)
          ? 'offline'
          : 'error');
      const friendlyMsg = formatXverCharacterError(err, 'ซิงค์เซฟขึ้นเซิร์ฟเวอร์ XVer ไม่สำเร็จ');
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
      console.warn(`[saveCharacterSlotSmart] Queued (${reason}) for XVer retry -> ${slotKey}`);
      return {
        revision: resolvedRevision,
        syncedToCloud: false,
        skippedUnchanged: false,
        fallbackReason: reason,
        errorMessage: friendlyMsg,
      };
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return enqueueFallback(new Error('browser is offline'), 'offline');
    }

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

    const serializable = buildXverSerializableSaveData(mutable, {
      userId: uid,
      slotId,
      characterClass,
      updatedAt: nowMs,
    });

    try {
      const res = await xverUpdateCharacter(activeUser, slotId, {
        data: serializable,
        preserveServerCash: Boolean(options?.preserveServerCash),
      });
      resolvedRevision = clampInt(res.revision ?? resolvedRevision, resolvedRevision, 0, 1_000_000_000);
      const serverCash = clampInt(res.cash ?? normalizedSave.cash ?? 0, 0, 0, 100_000_000);
      const syncedSnapshot: Record<string, unknown> = {
        ...res.character,
        userId: uid,
        slotId,
        characterClass,
        cash: serverCash,
        saveRevision: resolvedRevision,
        updatedAt: nowMs,
      };
      lastSyncedServerData.set(slotKey, syncedSnapshot);
      lastSyncedAccountCash.set(uid, serverCash);
      writeLocalAccountCash(uid, serverCash);
      removePendingSyncEntry(uid, slotId);

      const syncedSave: PlayerSaveData = {
        ...normalizedSave,
        cash: serverCash,
        saveRevision: resolvedRevision,
        updatedAt: nowMs,
      };
      writeLocalCharacterSlot(uid, slotId, syncedSave, nowMs);

      return {
        revision: resolvedRevision,
        syncedToCloud: true,
        skippedUnchanged: false,
        fallbackReason: null,
      };
    } catch (err) {
      if (err instanceof XverCharacterApiError && err.status === 404) {
        removeLocalCharacterSlot(uid, slotId, false);
        lastSyncedServerData.delete(slotKey);
        throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้บนเซิร์ฟเวอร์ (อาจถูกลบไปแล้ว)');
      }
      if (isTransientXverError(err)) {
        return enqueueFallback(err, 'offline');
      }
      return enqueueFallback(err, 'error');
    }
  };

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
 * directly to XVer SQLite API (`PUT /api/characters/:slotId`).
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

  const mutable = buildMutableCharacterFields(activeUser, normalizedSave);
  if (options?.preserveServerCash) {
    delete mutable.cash;
  }
  const serializable = buildXverSerializableSaveData(mutable, {
    userId: uid,
    slotId,
    characterClass,
    updatedAt: nowMs,
  });

  enqueuePendingSync(
    uid,
    slotId,
    normalizedSave,
    nowMs,
    'offline',
    'Keepalive save dispatched',
    Boolean(options?.preserveServerCash),
  );

  const slotKey = `${uid}:${slotId}`;
  const dispatched = xverUpdateCharacterKeepalive(
    activeUser,
    slotId,
    {
      data: serializable,
      preserveServerCash: Boolean(options?.preserveServerCash),
    },
    {
      onSuccess: (res) => {
        const serverCash = clampInt(res.cash ?? normalizedSave.cash ?? 0, 0, 0, 100_000_000);
        lastSyncedServerData.set(slotKey, {
          ...res.character,
          userId: uid,
          slotId,
          characterClass,
          cash: serverCash,
          saveRevision: res.revision,
          updatedAt: nowMs,
        });
        lastSyncedAccountCash.set(uid, serverCash);
        removePendingSyncEntry(uid, slotId);
      },
      onError: (err) => {
        enqueuePendingSync(
          uid,
          slotId,
          normalizedSave,
          nowMs,
          'offline',
          err instanceof Error ? err.message : String(err ?? ''),
          Boolean(options?.preserveServerCash),
        );
      },
    },
  );

  if (!dispatched) {
    void saveCharacterSlotSmart(activeUser, slotId, normalizedSave, {
      updatedAtMs: nowMs,
      preserveServerCash: options?.preserveServerCash,
    })
      .then((res) => {
        if (res.syncedToCloud) {
          removePendingSyncEntry(uid, slotId);
        }
      })
      .catch(() => undefined);
    return true;
  }

  return true;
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
    let lastErrorReason: CloudFallbackReason | null = null;
    for (const entry of userEntries) {
      try {
        const res = await saveCharacterSlotSmart(activeUser, entry.slotId, entry.save, {
          updatedAtMs: entry.updatedAt || Date.now(),
          preserveServerCash: true,
        });
        if (res.syncedToCloud) {
          syncedCount += 1;
        } else {
          lastErrorReason = res.fallbackReason;
          if (res.fallbackReason === 'offline') {
            break;
          }
        }
      } catch (err) {
        lastErrorReason = isTransientXverError(err) ? 'offline' : 'error';
      }
    }
    const remaining = readPendingSyncQueue().filter((e) => e.uid === uid).length;
    return { syncedCount, remainingCount: remaining, hitQuota: false, lastErrorReason };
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
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid) || !(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    throw new Error('สล็อตตัวละครไม่ถูกต้อง');
  }
  try {
    await xverDeleteCharacter(activeUser, slotId);
    lastSyncedServerData.delete(`${uid}:${slotId}`);
    removeLocalCharacterSlot(uid, slotId, true);
    removePendingSyncEntry(uid, slotId);
  } catch (err) {
    throw new Error(
      formatXverCharacterError(err, 'ไม่สามารถลบตัวละครบนเซิร์ฟเวอร์ XVer ได้ กรุณาลองใหม่อีกครั้ง'),
    );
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

