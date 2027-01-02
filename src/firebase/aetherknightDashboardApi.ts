/**
 * AetherKnight Dashboard Live Data Service (No-Cache / Realtime Only)
 *
 * - Never reads, writes, or falls back to localStorage, sessionStorage, mock data, or Firebase.
 * - Actively purges any leftover legacy dashboard/leaderboard cache keys in localStorage & sessionStorage.
 * - Fetches live on every call with `cache: 'no-store'` and cache-busting timestamps (`?_t=...` / `?force=1&_t=...`).
 * - Excludes GM accounts and guild "ทีมงาน" from all summary numbers and ranking tables.
 * - Separates characters strictly into the 4 core classes (Knight, Elf, Mage, Assassin) using `byClass`.
 * - Resolves guild ranking level strictly by guild's own level (`guildLevel` / `guildLv` / `level`), never leader level.
 * - Never exposes API URLs, Worker names, endpoints, or database filenames in user-facing messages.
 */

import { buildGameServerUrl, GAME_SERVER_URL } from '../config/gameServerConfig';
import { isAdminEmail, type CharacterClass } from '../game/mapData';
import { containsForbiddenGmName, isSuperGmEmail } from '../shared/moderation';
import {
  getDisconnectedDurationMs,
  isConnected as isMultiplayerConnected,
  WS_DISCONNECT_OFFLINE_MS,
} from '../network/multiplayerClient';
import { fetchRegisteredAccountsCount } from './portalService';

/**
 * รายชื่อตัวละครที่ต้องการซ่อนออกจากหน้าเว็บและตารางอันดับทั้งหมด (ไม่สนตัวพิมพ์เล็ก-ใหญ่)
 * สามารถเพิ่มชื่ออื่นที่ต้องการซ่อนลงใน array นี้ได้เลย
 */
export const EXCLUDED_NAMES: readonly string[] = [
  'Test',
  'GM',
  'Admin',
  'Aomsin 1998',
  'ออม',
];

export const SERVER_STATUS_POLL_MS = 10_000; // 10 seconds
export const LEADERBOARD_FETCH_TIMEOUT_MS = 8_000; // 8 seconds
export const SHARED_DASHBOARD_VIEW_KEY = 'website_dashboard';
export const MAINTENANCE_NOTICE_MESSAGE =
  'เซิร์ฟเวอร์ปิดปรับปรุง ติดตามข่าวสารผ่าน เพจ Facebook : Aetherknight ขอบคุณครับ';

const LEGACY_CACHE_KEY_PREFIXES = [
  'aetherknight_leaderboard',
  'aetherknight_dashboard',
  'aetherknight_portal_overview',
  'ak_leaderboard',
  'ak_dashboard',
];

export const CORE_CLASS_ORDER = ['Knight', 'Elf', 'Mage', 'Assassin'] as const;
export type CoreClassKey = (typeof CORE_CLASS_ORDER)[number];

export interface LeaderboardPlayerRow {
  rank: number;
  entryId: string;
  uid?: string | null;
  name: string;
  characterClass: CharacterClass;
  classGroup: CoreClassKey;
  className: string;
  level: number;
  exp: number | null;
  guildName: string | null;
}

export interface LeaderboardGuildRow {
  rank: number;
  guildId: string;
  name: string;
  leaderName: string | null;
  level: number | null;
  leaderLevel: number | null;
  memberCount: number | null;
  totalPower: number | null;
}

export interface DashboardServerOverview {
  onlinePlayers: number | null;
  totalAccounts: number | null;
  totalCharacters: number | null;
  totalGuilds: number | null;
  topLevel: number | null;
  topPlayerName: string | null;
  topCharacterClass?: string | null;
  topGuildLevel: number | null;
  topGuildName: string | null;
  serverStatus: 'ONLINE' | 'OFFLINE' | null;
  patchVersion: string | null;
}

export interface ClassLeaderboardGroup {
  classKey: CoreClassKey;
  label: string;
  iconClass: CharacterClass;
  rows: LeaderboardPlayerRow[];
}

export interface DashboardByClassSummaryEntry {
  count: number;
  rows: LeaderboardPlayerRow[];
}

export interface DashboardStatsResponse {
  ok: boolean;
  classFilter: string;
  limit: number;
  summary: {
    totalCharacters: number;
    guildCount: number;
    maxLevel: number;
    topCharacterName: string | null;
    topCharacterClass: string | null;
    topGuildLevel: number;
    topGuildName: string | null;
  };
  byClass: Record<CoreClassKey, DashboardByClassSummaryEntry>;
  rankings: LeaderboardPlayerRow[];
  guilds: LeaderboardGuildRow[];
  updatedAt: number;
  errorMessage: string | null;
}

export interface LeaderboardDashboardData {
  overview: DashboardServerOverview;
  levelLeaderboard: LeaderboardPlayerRow[];
  guildLeaderboard: LeaderboardGuildRow[];
  byClass: Record<CoreClassKey, LeaderboardPlayerRow[]>;
  byClassCounts?: Record<CoreClassKey, number>;
  payloadReady: boolean;
}

export interface LoadLeaderboardResult {
  data: LeaderboardDashboardData;
  updatedAt: number | null;
  errorMessage: string | null;
}

export interface ServerStatusResult {
  ok: boolean;
  onlinePlayers: number;
  serverStatus: 'ONLINE' | 'OFFLINE';
  uptimeSec: number | null;
}

const CLASS_DISPLAY_LABELS: Record<CoreClassKey, string> = {
  Knight: 'Knight (อัศวิน)',
  Elf: 'Elf (เอลฟ์)',
  Mage: 'Mage (นักเวท)',
  Assassin: 'Assassin (นักฆ่า)',
};

const CLASS_ICON_MAP: Record<CoreClassKey, CharacterClass> = {
  Knight: 'knight',
  Elf: 'elf',
  Mage: 'mage',
  Assassin: 'assassin',
};

const dashboardListeners = new Set<(result: LoadLeaderboardResult) => void>();

export function subscribeDashboardUpdates(
  listener: (result: LoadLeaderboardResult) => void,
): () => void {
  dashboardListeners.add(listener);
  return () => {
    dashboardListeners.delete(listener);
  };
}

function notifyDashboardListeners(result: LoadLeaderboardResult): void {
  for (const listener of dashboardListeners) {
    try {
      listener(result);
    } catch {
      // Ignore subscriber UI errors
    }
  }
}

function clearStorageByPrefix(storage: Storage | undefined): void {
  if (!storage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k) continue;
      if (LEGACY_CACHE_KEY_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      storage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors gracefully
  }
}

/**
 * Purges any legacy or residual dashboard/leaderboard keys from both localStorage and sessionStorage.
 */
export function clearLegacyLeaderboardCaches(): void {
  if (typeof window === 'undefined') return;
  clearStorageByPrefix(window.localStorage);
  clearStorageByPrefix(window.sessionStorage);
}

// Immediately purge any stale dashboard/leaderboard keys on module load
clearLegacyLeaderboardCaches();

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseTimestampMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value < 1_000_000_000_000 ? Math.round(value * 1000) : Math.round(value);
  }
  if (typeof value === 'string' && value.trim()) {
    const asNum = Number(value.trim());
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum < 1_000_000_000_000 ? Math.round(asNum * 1000) : Math.round(asNum);
    }
    const parsed = Date.parse(value.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed);
    }
  }
  return null;
}

function resolveCoreClass(rawClass: unknown): {
  characterClass: CharacterClass | null;
  classGroup: CoreClassKey | null;
  className: string | null;
} {
  const rawStr = toNonEmptyString(rawClass);
  const value = (rawStr ?? '').toLowerCase();

  if (
    value === 'knight' ||
    value === 'royal knight' ||
    value === 'warrior' ||
    value === 'paladin' ||
    value === 'อัศวิน'
  ) {
    return { characterClass: 'knight', classGroup: 'Knight', className: 'Knight' };
  }
  if (
    value === 'elf' ||
    value === 'archer' ||
    value === 'elf archer' ||
    value === 'ranger' ||
    value === 'เอลฟ์' ||
    value === 'นักธนู'
  ) {
    return { characterClass: 'elf', classGroup: 'Elf', className: 'Elf' };
  }
  if (
    value === 'mage' ||
    value === 'arcane mage' ||
    value === 'wizard' ||
    value === 'sorcerer' ||
    value === 'นักเวท' ||
    value === 'จอมเวท'
  ) {
    return { characterClass: 'mage', classGroup: 'Mage', className: 'Mage' };
  }
  if (
    value === 'assassin' ||
    value === 'shadow assassin' ||
    value === 'rogue' ||
    value === 'shadow' ||
    value === 'นักฆ่า'
  ) {
    return { characterClass: 'assassin', classGroup: 'Assassin', className: 'Assassin' };
  }
  if (value === 'summoner' || value === 'ซัมมอนเนอร์' || value === 'ผู้อัญเชิญ') {
    return { characterClass: 'mage', classGroup: null, className: 'Summoner' };
  }
  return { characterClass: null, classGroup: null, className: rawStr || null };
}

function pickArray(record: Record<string, unknown>, keys: readonly string[]): unknown[] | null {
  for (const key of keys) {
    const candidate = record[key];
    if (Array.isArray(candidate)) return candidate;
  }
  return null;
}

function pickObject(
  record: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> | null {
  for (const key of keys) {
    const candidate = record[key];
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      return candidate as Record<string, unknown>;
    }
  }
  return null;
}

export function isRawUidString(value: string | null | undefined, uid?: string | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (uid && trimmed === uid.trim()) return true;
  return (
    /^[A-Za-z0-9]{24,36}$/.test(trimmed) &&
    /[0-9]/.test(trimmed) &&
    /[a-z]/.test(trimmed) &&
    /[A-Z]/.test(trimmed)
  );
}

const GM_ROLE_VALUES = new Set(['gm', 'super_gm', 'supergm', 'admin', 'staff', 'moderator', 'tester', 'test']);
const EXCLUDED_NAMES_LOWER = new Set(EXCLUDED_NAMES.map((n) => n.trim().toLowerCase()).filter(Boolean));

/**
 * Checks whether a character name should be hidden from all website cards & ranking tables:
 * 1. Exact case-insensitive match in EXCLUDED_NAMES
 * 2. Contains "gm" or "test" (case-insensitive) or "ทีมงาน"
 */
export function isExcludedCharacterName(name: string | null | undefined): boolean {
  if (!name) return false;
  const trimmed = name.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (EXCLUDED_NAMES_LOWER.has(lower)) return true;
  if (lower.includes('gm') || lower.includes('test')) return true;
  if (trimmed.includes('ทีมงาน')) return true;
  return containsForbiddenGmName(trimmed);
}

export function isTeamGuildName(guildName: string | null | undefined): boolean {
  if (!guildName) return false;
  const normalized = guildName.replace(/\s+/g, '').trim().toLowerCase();
  if (!normalized || normalized === '-') return false;
  return (
    normalized.includes('ทีมงาน') ||
    normalized === 'gm' ||
    normalized === 'staff' ||
    normalized === 'admin' ||
    normalized === 'test' ||
    normalized.includes('test')
  );
}

export function isGmLeaderboardApiRow(obj: Record<string, unknown>): boolean {
  if (
    obj.isGm === true ||
    obj.isGM === true ||
    obj.isAdmin === true ||
    obj.isStaff === true ||
    obj.isSeeded === true ||
    obj.isTest === true
  ) {
    return true;
  }
  const role = typeof obj.role === 'string' ? obj.role.trim().toLowerCase() : '';
  if (role && GM_ROLE_VALUES.has(role)) return true;

  const email = toNonEmptyString(obj.email) ?? toNonEmptyString(obj.userEmail);
  if (email && (isSuperGmEmail(email) || isAdminEmail(email))) return true;

  const uid = toNonEmptyString(obj.uid) ?? toNonEmptyString(obj.ownerUid);
  if (uid === 'hall_of_fame') return true;

  const entryId = toNonEmptyString(obj.entryId) ?? toNonEmptyString(obj.id);
  if (entryId && entryId.startsWith('hall_')) return true;

  const rawGuild = toNonEmptyString(obj.guildName) ?? toNonEmptyString(obj.guild);
  if (isTeamGuildName(rawGuild)) return true;

  const nameCandidates = [
    toNonEmptyString(obj.characterName),
    toNonEmptyString(obj.displayName),
    toNonEmptyString(obj.playerName),
    toNonEmptyString(obj.charName),
    toNonEmptyString(obj.nickname),
    toNonEmptyString(obj.name),
  ].filter((v): v is string => Boolean(v));
  if (nameCandidates.some((n) => isExcludedCharacterName(n))) {
    return true;
  }

  return false;
}

export function isGmGuildApiRow(
  obj: Record<string, unknown>,
  excludedGmUids: ReadonlySet<string>,
): boolean {
  if (
    obj.isGm === true ||
    obj.isGM === true ||
    obj.isAdmin === true ||
    obj.isStaff === true ||
    obj.isTeam === true ||
    obj.isSeeded === true ||
    obj.isTest === true
  ) {
    return true;
  }
  const role = typeof obj.role === 'string' ? obj.role.trim().toLowerCase() : '';
  if (role && GM_ROLE_VALUES.has(role)) return true;

  const guildName = toNonEmptyString(obj.name) ?? toNonEmptyString(obj.guildName);
  if (isTeamGuildName(guildName)) return true;

  const leaderName =
    toNonEmptyString(obj.leaderName) ??
    toNonEmptyString(obj.leader) ??
    toNonEmptyString(obj.masterName);
  if (leaderName && (isExcludedCharacterName(leaderName) || isTeamGuildName(leaderName))) {
    return true;
  }

  const leaderUid = toNonEmptyString(obj.leaderUid) ?? toNonEmptyString(obj.ownerUid);
  if (leaderUid && excludedGmUids.has(leaderUid)) return true;

  return false;
}

function collectGmUidsFromRaw(rawList: unknown[], targetSet: Set<string>): void {
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (isGmLeaderboardApiRow(obj)) {
      const uid = toNonEmptyString(obj.uid) ?? toNonEmptyString(obj.ownerUid);
      if (uid) targetSet.add(uid);
    }
  }
}

interface ParsedPlayerListResult {
  rows: LeaderboardPlayerRow[];
  rawCount: number;
  removedGmCount: number;
  excludedGmUids: Set<string>;
}

function parsePlayerRows(
  rawList: unknown[],
  sharedExcludedGmUids?: Set<string>,
  forcedClassGroup?: CoreClassKey,
): ParsedPlayerListResult {
  const excludedGmUids = sharedExcludedGmUids ?? new Set<string>();
  collectGmUidsFromRaw(rawList, excludedGmUids);

  const rows: LeaderboardPlayerRow[] = [];
  const seenIds = new Set<string>();
  let removedGmCount = 0;

  rawList.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const uid = toNonEmptyString(obj.uid) ?? toNonEmptyString(obj.ownerUid);

    if (isGmLeaderboardApiRow(obj) || (uid && excludedGmUids.has(uid))) {
      removedGmCount += 1;
      if (uid) excludedGmUids.add(uid);
      return;
    }

    const candidateNames = [
      toNonEmptyString(obj.characterName),
      toNonEmptyString(obj.displayName),
      toNonEmptyString(obj.playerName),
      toNonEmptyString(obj.charName),
      toNonEmptyString(obj.nickname),
      toNonEmptyString(obj.name),
    ].filter((v): v is string => Boolean(v));
    const nonUidName = candidateNames.find((candidate) => !isRawUidString(candidate, uid));
    const name = nonUidName ?? candidateNames[0] ?? null;
    const level = toFiniteNumber(obj.level ?? obj.lv);
    if (!name || level === null) return;

    const rawClass = obj.className ?? obj.characterClass ?? obj.class ?? obj.job ?? forcedClassGroup;
    const classInfo = resolveCoreClass(rawClass);
    const resolvedGroup = classInfo.classGroup ?? forcedClassGroup ?? null;
    if (!resolvedGroup) {
      return;
    }

    const charId = toNonEmptyString(obj.charId) || toNonEmptyString(obj.slotId);
    const rawEntryId =
      toNonEmptyString(obj.entryId) ||
      (uid && charId ? `${uid}_${charId}` : charId) ||
      toNonEmptyString(obj.id) ||
      (uid ? `${uid}_${name}_${resolvedGroup}` : null) ||
      `row_${index}_${name}`;
    let entryId = rawEntryId;
    let suffix = 1;
    while (seenIds.has(entryId)) {
      entryId = `${rawEntryId}_${suffix++}`;
    }
    seenIds.add(entryId);

    const exp = toFiniteNumber(obj.exp ?? obj.totalExp);
    const rawGuildName = toNonEmptyString(obj.guildName) || toNonEmptyString(obj.guild);
    const guildName =
      rawGuildName && rawGuildName !== '-' && !isTeamGuildName(rawGuildName)
        ? rawGuildName
        : null;

    rows.push({
      rank: toFiniteNumber(obj.rank) ?? index + 1,
      entryId,
      uid,
      name,
      characterClass: CLASS_ICON_MAP[resolvedGroup],
      classGroup: resolvedGroup,
      className: resolvedGroup,
      level: Math.max(1, Math.round(level)),
      exp: exp !== null ? Math.max(0, Math.round(exp)) : null,
      guildName,
    });
  });

  rows.sort((a, b) => {
    if (b.level !== a.level) return b.level - a.level;
    const expDiff = (b.exp ?? 0) - (a.exp ?? 0);
    if (expDiff !== 0) return expDiff;
    return a.rank - b.rank;
  });

  return {
    rows: rows.map((row, index) => ({
      ...row,
      rank: index + 1,
    })),
    rawCount: rawList.length,
    removedGmCount,
    excludedGmUids,
  };
}

interface ParsedGuildListResult {
  rows: LeaderboardGuildRow[];
  rawCount: number;
  removedGmCount: number;
}

function parseGuildRows(
  rawList: unknown[],
  excludedGmUids: ReadonlySet<string>,
  levelsForLeaderLookup: readonly LeaderboardPlayerRow[],
): ParsedGuildListResult {
  const leaderLevelByName = new Map<string, number>();
  for (const player of levelsForLeaderLookup) {
    const key = player.name.trim().toLowerCase();
    if (!key) continue;
    const prev = leaderLevelByName.get(key) ?? -1;
    if (player.level > prev) {
      leaderLevelByName.set(key, player.level);
    }
  }

  const rows: LeaderboardGuildRow[] = [];
  const seenGuildIds = new Set<string>();
  let removedGmCount = 0;

  rawList.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    if (isGmGuildApiRow(obj, excludedGmUids)) {
      removedGmCount += 1;
      return;
    }

    const name = toNonEmptyString(obj.name) || toNonEmptyString(obj.guildName);
    if (!name) return;

    const rawGuildId =
      toNonEmptyString(obj.guildId) || toNonEmptyString(obj.id) || `guild_${index}_${name}`;
    let guildId = rawGuildId;
    let suffix = 1;
    while (seenGuildIds.has(guildId)) {
      guildId = `${rawGuildId}_${suffix++}`;
    }
    seenGuildIds.add(guildId);

    const rawLeaderName =
      toNonEmptyString(obj.leaderName) ||
      toNonEmptyString(obj.leader) ||
      toNonEmptyString(obj.masterName) ||
      null;
    const leaderName = rawLeaderName && rawLeaderName !== '-' ? rawLeaderName : null;

    // Guild level resolution: strictly the guild's own level (never leader level or max member level)
    const resolvedRawLevel = toFiniteNumber(obj.guildLevel ?? obj.guildLv ?? obj.level);
    const resolvedLevel =
      resolvedRawLevel !== null && resolvedRawLevel >= 0 ? Math.round(resolvedRawLevel) : 1;

    const memberCountRaw = toFiniteNumber(obj.memberCount ?? obj.membersCount ?? obj.members);
    const memberCount =
      memberCountRaw !== null
        ? Math.max(0, Math.round(memberCountRaw))
        : Array.isArray(obj.members)
          ? obj.members.length
          : null;

    const totalPowerRaw = toFiniteNumber(obj.totalPower ?? obj.power ?? obj.score);

    rows.push({
      rank: toFiniteNumber(obj.rank) ?? index + 1,
      guildId,
      name,
      leaderName,
      level: resolvedLevel,
      leaderLevel: resolvedLevel,
      memberCount,
      totalPower: totalPowerRaw !== null ? Math.max(0, Math.round(totalPowerRaw)) : null,
    });
  });

  rows.sort((a, b) => {
    const lvA = a.level ?? -1;
    const lvB = b.level ?? -1;
    if (lvB !== lvA) return lvB - lvA;
    const memA = a.memberCount ?? -1;
    const memB = b.memberCount ?? -1;
    if (memB !== memA) return memB - memA;
    return (b.totalPower ?? 0) - (a.totalPower ?? 0);
  });

  return {
    rows: rows.map((row, index) => ({ ...row, rank: index + 1 })),
    rawCount: rawList.length,
    removedGmCount,
  };
}

export function createEmptyByClassMap(): Record<CoreClassKey, LeaderboardPlayerRow[]> {
  return {
    Knight: [],
    Elf: [],
    Mage: [],
    Assassin: [],
  };
}

/**
 * Groups filtered character levels into strictly the 4 allowed classes:
 *   Knight, Elf, Mage, Assassin (Summoner excluded).
 */
export function groupLevelsByClass(
  levels: LeaderboardPlayerRow[],
  byClassMap?: Record<CoreClassKey, LeaderboardPlayerRow[]>,
): ClassLeaderboardGroup[] {
  const buckets = new Map<CoreClassKey, LeaderboardPlayerRow[]>();
  for (const classKey of CORE_CLASS_ORDER) {
    buckets.set(classKey, []);
  }

  const hasExplicitByClass =
    Boolean(byClassMap) &&
    CORE_CLASS_ORDER.some((classKey) => (byClassMap?.[classKey]?.length ?? 0) > 0);

  if (hasExplicitByClass && byClassMap) {
    for (const classKey of CORE_CLASS_ORDER) {
      buckets.set(classKey, [...(byClassMap[classKey] ?? [])]);
    }
  } else {
    for (const row of levels) {
      const resolved = resolveCoreClass(row.classGroup || row.className || row.characterClass);
      if (!resolved.classGroup) continue;
      buckets.get(resolved.classGroup)?.push(row);
    }
  }

  return CORE_CLASS_ORDER.map((classKey) => {
    const rows = [...(buckets.get(classKey) ?? [])].sort((a, b) => {
      if (b.level !== a.level) return b.level - a.level;
      return (b.exp ?? 0) - (a.exp ?? 0);
    });
    return {
      classKey,
      label: CLASS_DISPLAY_LABELS[classKey],
      iconClass: CLASS_ICON_MAP[classKey],
      rows: rows.map((row, idx) => ({
        ...row,
        rank: idx + 1,
      })),
    };
  });
}

export function createEmptyLeaderboardData(): LeaderboardDashboardData {
  return {
    overview: {
      onlinePlayers: null,
      totalAccounts: null,
      totalCharacters: null,
      totalGuilds: null,
      topLevel: null,
      topPlayerName: null,
      topCharacterClass: null,
      topGuildLevel: null,
      topGuildName: null,
      serverStatus: null,
      patchVersion: null,
    },
    levelLeaderboard: [],
    guildLeaderboard: [],
    byClass: createEmptyByClassMap(),
    byClassCounts: { Knight: 0, Elf: 0, Mage: 0, Assassin: 0 },
    payloadReady: false,
  };
}

interface ParsedStatusExtraction {
  onlinePlayers: number | null;
  serverStatus: 'ONLINE' | 'OFFLINE' | null;
  uptimeSec: number | null;
}

function normalizeServerStatusValue(rawStatus: string | null, isOk?: boolean): 'ONLINE' | 'OFFLINE' {
  if (isOk === false) return 'OFFLINE';
  const upper = rawStatus ? rawStatus.trim().toUpperCase() : '';
  const isOnlineExplicit =
    upper === 'ONLINE' || upper === 'UP' || upper === 'ACTIVE' || upper === 'OK' || upper === 'RUNNING';
  if (isOnlineExplicit || isOk === true) {
    return 'ONLINE';
  }
  return 'OFFLINE';
}

function extractServerStatusFields(
  source: Record<string, unknown>,
  overviewObj: Record<string, unknown>,
  root: Record<string, unknown>,
): ParsedStatusExtraction {
  const statusObj =
    pickObject(source, ['serverStatus']) ??
    pickObject(root, ['serverStatus']) ??
    pickObject(overviewObj, ['serverStatus']);

  const isOk =
    source.ok === true ||
    overviewObj.ok === true ||
    root.ok === true ||
    statusObj?.ok === true ||
    source.status === 'online' ||
    overviewObj.status === 'online' ||
    root.status === 'online' ||
    statusObj?.status === 'online';

  const hasExplicitOfflineFlag =
    source.maintenance === true ||
    overviewObj.maintenance === true ||
    root.maintenance === true ||
    statusObj?.maintenance === true ||
    source.isMaintenance === true ||
    overviewObj.isMaintenance === true ||
    root.isMaintenance === true ||
    statusObj?.isMaintenance === true ||
    source.online === false ||
    overviewObj.online === false ||
    root.online === false ||
    statusObj?.online === false ||
    source.serverOnline === false ||
    overviewObj.serverOnline === false ||
    root.serverOnline === false ||
    statusObj?.serverOnline === false ||
    isOk === false;

  const statusText =
    toNonEmptyString(statusObj?.status) ??
    toNonEmptyString(source.status) ??
    toNonEmptyString(overviewObj.status) ??
    toNonEmptyString(root.status) ??
    toNonEmptyString(statusObj?.state) ??
    (isOk ? 'ONLINE' : 'OFFLINE');

  const rawOnlineNum = toFiniteNumber(
    source.onlineCount ??
      statusObj?.onlineCount ??
      overviewObj.onlineCount ??
      root.onlineCount ??
      source.activePlayers ??
      statusObj?.activePlayers ??
      overviewObj.activePlayers ??
      root.activePlayers ??
      source.onlineUsers ??
      statusObj?.onlineUsers ??
      overviewObj.onlineUsers ??
      root.onlineUsers ??
      source.activeCount ??
      statusObj?.activeCount ??
      overviewObj.activeCount ??
      root.activeCount ??
      source.onlinePlayersCount ??
      statusObj?.onlinePlayersCount ??
      (typeof source.onlinePlayers === 'number' ? source.onlinePlayers : null) ??
      (typeof overviewObj.onlinePlayers === 'number' ? overviewObj.onlinePlayers : null) ??
      (typeof root.onlinePlayers === 'number' ? root.onlinePlayers : null) ??
      source.online ??
      overviewObj.online ??
      root.online,
  );

  const onlinePlayersArray = Array.isArray(statusObj?.onlinePlayers)
    ? statusObj.onlinePlayers
    : Array.isArray(source.onlinePlayers)
      ? source.onlinePlayers
      : null;

  const onlinePlayers =
    rawOnlineNum !== null
      ? Math.max(0, Math.round(rawOnlineNum))
      : onlinePlayersArray !== null
        ? onlinePlayersArray.length
        : 0;

  const uptimeRaw = toFiniteNumber(statusObj?.uptimeSec ?? source.uptimeSec ?? root.uptimeSec);
  const resolvedStatus = hasExplicitOfflineFlag ? 'OFFLINE' : normalizeServerStatusValue(statusText, isOk);

  return {
    onlinePlayers: resolvedStatus === 'ONLINE' ? onlinePlayers : 0,
    serverStatus: resolvedStatus,
    uptimeSec: uptimeRaw !== null ? Math.max(0, Math.round(uptimeRaw)) : null,
  };
}

interface ParsedSummaryPayload {
  registeredAccounts: number | null;
  onlinePlayers: number | null;
  charactersCount: number | null;
  guildsCount: number | null;
  topLevel: number | null;
  topGuildLevel: number | null;
  serverStatus: 'ONLINE' | 'OFFLINE' | null;
  uptimeSec: number | null;
  patchVersion: string | null;
  levels: ParsedPlayerListResult | null;
  byClass: Record<CoreClassKey, LeaderboardPlayerRow[]> | null;
  guilds: ParsedGuildListResult | null;
  updatedAt: number | null;
  hasAnyField: boolean;
}

function parseSummaryPayload(raw: unknown): ParsedSummaryPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      registeredAccounts: null,
      onlinePlayers: null,
      charactersCount: null,
      guildsCount: null,
      topLevel: null,
      topGuildLevel: null,
      serverStatus: null,
      uptimeSec: null,
      patchVersion: null,
      levels: null,
      byClass: null,
      guilds: null,
      updatedAt: null,
      hasAnyField: false,
    };
  }

  const root = raw as Record<string, unknown>;
  const nestedData = pickObject(root, ['data', 'result', 'payload']);
  const source = nestedData ?? root;
  const overviewObj =
    pickObject(source, ['overview', 'serverStats', 'summary', 'stats']) ?? source;

  const rawPlayers = pickArray(source, [
    'levels',
    'levelLeaderboard',
    'leaderboard',
    'players',
    'rankings',
    'topPlayers',
  ]);
  const rawByClassObj = pickObject(source, ['byClass']);
  const rawGuilds = pickArray(source, [
    'guilds',
    'guildLeaderboard',
    'guildRankings',
    'topGuilds',
  ]);

  const statusFields = extractServerStatusFields(source, overviewObj, root);

  const sharedGmUids = new Set<string>();
  if (rawPlayers) {
    collectGmUidsFromRaw(rawPlayers, sharedGmUids);
  }
  if (rawByClassObj) {
    for (const val of Object.values(rawByClassObj)) {
      if (Array.isArray(val)) collectGmUidsFromRaw(val, sharedGmUids);
    }
  }

  const levels = rawPlayers ? parsePlayerRows(rawPlayers, sharedGmUids) : null;

  let parsedByClass: Record<CoreClassKey, LeaderboardPlayerRow[]> | null = null;
  if (rawByClassObj) {
    parsedByClass = createEmptyByClassMap();
    const classEntries: Array<[CoreClassKey, unknown[]]> = [];

    const knightArr = pickArray(rawByClassObj, ['Knight', 'knight']);
    if (knightArr) classEntries.push(['Knight', knightArr]);

    const elfArr = pickArray(rawByClassObj, ['Elf', 'elf', 'Archer', 'archer']);
    if (elfArr) classEntries.push(['Elf', elfArr]);

    const mageArr = pickArray(rawByClassObj, ['Mage', 'mage']);
    if (mageArr) classEntries.push(['Mage', mageArr]);

    const assassinArr = pickArray(rawByClassObj, ['Assassin', 'assassin']);
    if (assassinArr) classEntries.push(['Assassin', assassinArr]);

    for (const [classKey, arr] of classEntries) {
      const parsedClassRows = parsePlayerRows(arr, sharedGmUids, classKey);
      parsedByClass[classKey] = [
        ...parsedByClass[classKey],
        ...parsedClassRows.rows,
      ]
        .sort((a, b) => {
          if (b.level !== a.level) return b.level - a.level;
          return (b.exp ?? 0) - (a.exp ?? 0);
        })
        .map((row, idx) => ({ ...row, rank: idx + 1 }));
    }
  }

  const allPlayerRowsForLookup = levels?.rows ?? [];
  const guilds = rawGuilds
    ? parseGuildRows(rawGuilds, sharedGmUids, allPlayerRowsForLookup)
    : null;

  const rawRegisteredAccounts = toFiniteNumber(
    source.registeredAccountsCount ??
      overviewObj.registeredAccountsCount ??
      root.registeredAccountsCount ??
      source.totalAccounts ??
      overviewObj.totalAccounts ??
      root.totalAccounts,
  );
  const rawCharactersCount = toFiniteNumber(
    source.charactersCount ??
      overviewObj.charactersCount ??
      root.charactersCount ??
      source.totalCharacters ??
      overviewObj.totalCharacters ??
      root.totalCharacters,
  );
  const rawGuildsCount = toFiniteNumber(
    source.guildsCount ??
      overviewObj.guildsCount ??
      root.guildsCount ??
      source.totalGuilds ??
      overviewObj.totalGuilds ??
      root.totalGuilds,
  );
  const rawTopLevel = toFiniteNumber(
    source.topLevel ?? overviewObj.topLevel ?? root.topLevel,
  );
  const rawTopGuildLevel = toFiniteNumber(
    source.topGuildLevel ?? overviewObj.topGuildLevel ?? root.topGuildLevel,
  );
  const patchVersion = toNonEmptyString(
    source.patchVersion ??
      overviewObj.patchVersion ??
      root.patchVersion ??
      overviewObj.version ??
      source.version,
  );

  const updatedAt = parseTimestampMs(
    source.updatedAt ?? overviewObj.updatedAt ?? root.updatedAt,
  );

  const hasAnyField =
    levels !== null ||
    parsedByClass !== null ||
    guilds !== null ||
    statusFields.onlinePlayers !== null ||
    statusFields.serverStatus !== null ||
    rawRegisteredAccounts !== null ||
    rawCharactersCount !== null ||
    rawGuildsCount !== null ||
    rawTopLevel !== null ||
    rawTopGuildLevel !== null;

  return {
    registeredAccounts:
      rawRegisteredAccounts !== null ? Math.max(0, Math.round(rawRegisteredAccounts)) : null,
    onlinePlayers: statusFields.onlinePlayers,
    charactersCount:
      rawCharactersCount !== null ? Math.max(0, Math.round(rawCharactersCount)) : null,
    guildsCount: rawGuildsCount !== null ? Math.max(0, Math.round(rawGuildsCount)) : null,
    topLevel: rawTopLevel !== null ? Math.max(0, Math.round(rawTopLevel)) : null,
    topGuildLevel: rawTopGuildLevel !== null ? Math.max(0, Math.round(rawTopGuildLevel)) : null,
    serverStatus: statusFields.serverStatus,
    uptimeSec: statusFields.uptimeSec,
    patchVersion,
    levels,
    byClass: parsedByClass,
    guilds,
    updatedAt,
    hasAnyField,
  };
}

function buildDashboardData(parsed: ParsedSummaryPayload): LeaderboardDashboardData {
  const levels = parsed.levels?.rows ?? [];
  const guilds = parsed.guilds?.rows ?? [];
  const removedGmChars = parsed.levels?.removedGmCount ?? 0;
  const removedGmGuilds = parsed.guilds?.removedGmCount ?? 0;
  const excludedGmAccounts = parsed.levels?.excludedGmUids.size ?? 0;

  const totalAccounts =
    parsed.registeredAccounts !== null
      ? Math.max(0, parsed.registeredAccounts - excludedGmAccounts)
      : parsed.hasAnyField
        ? 0
        : null;

  const totalCharacters =
    parsed.charactersCount !== null
      ? Math.max(0, parsed.charactersCount - removedGmChars)
      : parsed.levels !== null
        ? levels.length
        : parsed.hasAnyField
          ? 0
          : null;

  const totalGuilds =
    parsed.guildsCount !== null
      ? Math.max(0, parsed.guildsCount - removedGmGuilds)
      : parsed.guilds !== null
        ? guilds.length
        : parsed.hasAnyField
          ? 0
          : null;

  const topPlayer = levels[0] ?? null;
  const topPlayerName =
    topPlayer && topPlayer.name && topPlayer.name !== '-' && !isRawUidString(topPlayer.name)
      ? topPlayer.name
      : null;

  // Always derive top level from the filtered remaining player list so GM/test accounts never inflate it
  const topLevel =
    levels.length > 0
      ? levels[0].level
      : parsed.hasAnyField
        ? 0
        : null;

  const firstGuildWithLevel = guilds.find((g) => g.level !== null) ?? guilds[0] ?? null;
  const topGuildName = firstGuildWithLevel?.name ?? null;
  const topGuildLevel =
    firstGuildWithLevel?.level ??
    (parsed.guilds !== null
      ? 0
      : parsed.topGuildLevel !== null
        ? parsed.topGuildLevel
        : parsed.hasAnyField
          ? 0
          : null);

  const byClass = createEmptyByClassMap();
  if (parsed.byClass) {
    for (const key of CORE_CLASS_ORDER) {
      byClass[key] = parsed.byClass[key] ?? [];
    }
  } else {
    for (const row of levels) {
      byClass[row.classGroup].push(row);
    }
  }

  return {
    overview: {
      onlinePlayers: parsed.onlinePlayers ?? (parsed.hasAnyField ? 0 : null),
      totalAccounts,
      totalCharacters,
      totalGuilds,
      topLevel,
      topPlayerName,
      topGuildLevel,
      topGuildName,
      serverStatus: parsed.serverStatus ?? (parsed.hasAnyField ? 'ONLINE' : 'OFFLINE'),
      patchVersion: parsed.patchVersion,
    },
    levelLeaderboard: levels,
    guildLeaderboard: guilds,
    byClass,
    payloadReady: parsed.hasAnyField,
  };
}

export function formatThaiTimestamp(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '-';
  try {
    return new Intl.DateTimeFormat('th-TH', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString('th-TH');
  }
}

function getBaseEndpoint(): string {
  return GAME_SERVER_URL.trim().replace(/\/+$/, '');
}

async function fetchJsonNoStore(url: string): Promise<{ ok: boolean; parsed?: ParsedSummaryPayload }> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? window.setTimeout(() => controller.abort(), LEADERBOARD_FETCH_TIMEOUT_MS)
    : null;

  try {
    const response = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!response.ok) {
      return { ok: false };
    }

    const json = (await response.json()) as unknown;
    return { ok: true, parsed: parseSummaryPayload(json) };
  } catch {
    return { ok: false };
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

let healthFailedSince: number | null = null;
let lastConfirmedVpsStatus: 'ONLINE' | 'OFFLINE' = 'ONLINE';

async function fetchLocalGameHealthOnline(): Promise<{ ok: boolean; onlinePlayers: number } | null> {
  if (typeof window === 'undefined') return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  const timer = controller
    ? window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 6_000)
    : null;
  try {
    const res = await fetch(buildGameServerUrl(`/health?_ts=${Date.now()}`), {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) {
      console.warn(
        `[aetherknightDashboardApi] /health check failed: HTTP ${res.status} ${res.statusText}`.trim(),
      );
      return { ok: false, onlinePlayers: 0 };
    }
    const json = (await res.json()) as {
      ok?: unknown;
      status?: unknown;
      online?: unknown;
      onlinePlayers?: unknown;
    };
    const isHealthOk =
      json.ok === true || String(json.status ?? '').trim().toLowerCase() === 'ok';
    const count = toFiniteNumber(json.online ?? json.onlinePlayers);
    return {
      ok: isHealthOk,
      onlinePlayers: count !== null ? Math.max(0, Math.round(count)) : 0,
    };
  } catch (err) {
    const isAbort =
      timedOut ||
      Boolean(controller?.signal.aborted) ||
      (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError'));
    if (!isAbort) {
      console.warn('[aetherknightDashboardApi] /health fetch warning:', err);
    }
    return { ok: false, onlinePlayers: 0 };
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

/**
 * Fetches live VPS server status strictly from `https://ws.aetherknight.online/health`
 * and WebSocket `isConnected()` state from `multiplayerClient.ts`.
 * Marks OFFLINE only when `/health` fails AND WebSocket has been continuously disconnected > 5s.
 */
export async function fetchServerStatus(_force: boolean = false): Promise<ServerStatusResult> {
  const wsConnected = isMultiplayerConnected();
  const localHealth = typeof window !== 'undefined' ? await fetchLocalGameHealthOnline() : null;
  const healthOk = Boolean(localHealth?.ok);
  const minLiveOnline = Math.max(localHealth?.onlinePlayers ?? 0, wsConnected ? 1 : 0);

  if (healthOk || wsConnected) {
    healthFailedSince = null;
    lastConfirmedVpsStatus = 'ONLINE';
    return {
      ok: true,
      onlinePlayers: minLiveOnline,
      serverStatus: 'ONLINE',
      uptimeSec: null,
    };
  }

  if (healthFailedSince === null) {
    healthFailedSince = Date.now();
  }
  const failElapsedMs = Date.now() - healthFailedSince;
  const wsDisconnectedMs = getDisconnectedDurationMs();
  const outageDurationMs = Math.max(wsDisconnectedMs, failElapsedMs);

  if (outageDurationMs >= WS_DISCONNECT_OFFLINE_MS) {
    lastConfirmedVpsStatus = 'OFFLINE';
    return {
      ok: false,
      onlinePlayers: 0,
      serverStatus: 'OFFLINE',
      uptimeSec: null,
    };
  }

  return {
    ok: false,
    onlinePlayers: 0,
    serverStatus: lastConfirmedVpsStatus,
    uptimeSec: null,
  };
}

let cachedLegacyRegisteredAccounts: number | null = null;
let lastDashboardResultSnapshot: LoadLeaderboardResult | null = null;

async function fetchLegacyRegisteredAccountsCount(): Promise<number | null> {
  const firestoreCount =
    typeof window !== 'undefined' ? await fetchRegisteredAccountsCount().catch(() => null) : null;
  if (firestoreCount !== null) {
    cachedLegacyRegisteredAccounts = firestoreCount;
    return firestoreCount;
  }
  const baseUrl = getBaseEndpoint();
  if (baseUrl && typeof window !== 'undefined') {
    const legacyRes = await fetchJsonNoStore(`${baseUrl}/leaderboard/summary?_ts=${Date.now()}`);
    const reg = legacyRes.ok ? legacyRes.parsed?.registeredAccounts ?? null : null;
    if (reg !== null) {
      cachedLegacyRegisteredAccounts = reg;
      return reg;
    }
  }
  return cachedLegacyRegisteredAccounts;
}

function normalizeDashboardStatsFilter(rawFilter: string): string {
  const lower = (rawFilter || 'all').trim().toLowerCase();
  if (lower === 'knight' || lower === 'elf' || lower === 'mage' || lower === 'assassin') {
    return lower;
  }
  return 'all';
}

function createEmptyByClassCountsMap(): Record<CoreClassKey, DashboardByClassSummaryEntry> {
  return {
    Knight: { count: 0, rows: [] },
    Elf: { count: 0, rows: [] },
    Mage: { count: 0, rows: [] },
    Assassin: { count: 0, rows: [] },
  };
}

/**
 * Fetches SQLite-backed character counts, class counts, rankings, and guilds from
 * `GET ${apiBase}/api/dashboard?class=${classFilter}&limit=${limit}` with `cache: 'no-store'`.
 */
export async function fetchDashboardStats(
  apiBase: string = GAME_SERVER_URL,
  classFilter: string = 'all',
  limit: number = 20,
): Promise<DashboardStatsResponse> {
  clearLegacyLeaderboardCaches();
  const cleanBase = (apiBase || GAME_SERVER_URL).trim().replace(/\/+$/, '');
  const safeFilter = normalizeDashboardStatsFilter(classFilter);
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(200, Math.round(limit))) : 20;
  const emptyByClass = createEmptyByClassCountsMap();

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), LEADERBOARD_FETCH_TIMEOUT_MS)
      : null;

  try {
    const url = `${cleanBase}/api/dashboard?class=${encodeURIComponent(safeFilter)}&limit=${safeLimit}`;
    const response = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const raw = (await response.json()) as unknown;
    const root = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const source = pickObject(root, ['data', 'result', 'payload']) ?? root;
    const summaryObj = pickObject(source, ['summary', 'overview', 'stats']) ?? {};

    const rawRankings =
      pickArray(source, ['rankings', 'levelLeaderboard', 'leaderboard', 'characters', 'players']) ?? [];
    const sharedGmUids = new Set<string>();
    collectGmUidsFromRaw(rawRankings, sharedGmUids);

    const parsedRankings = parsePlayerRows(rawRankings, sharedGmUids);

    const byClassNormalized = createEmptyByClassCountsMap();
    const rawByClassObj = pickObject(source, ['byClass']);
    if (rawByClassObj) {
      const classKeyAliases: Record<CoreClassKey, readonly string[]> = {
        Knight: ['Knight', 'knight'],
        Elf: ['Elf', 'elf', 'Archer', 'archer'],
        Mage: ['Mage', 'mage'],
        Assassin: ['Assassin', 'assassin'],
      };
      for (const classKey of CORE_CLASS_ORDER) {
        let entryVal: unknown;
        for (const alias of classKeyAliases[classKey]) {
          if (alias in rawByClassObj && rawByClassObj[alias] !== undefined) {
            entryVal = rawByClassObj[alias];
            break;
          }
        }
        if (Array.isArray(entryVal)) {
          const parsedRows = parsePlayerRows(entryVal, sharedGmUids, classKey);
          byClassNormalized[classKey] = {
            count: parsedRows.rows.length,
            rows: parsedRows.rows,
          };
        } else if (entryVal && typeof entryVal === 'object') {
          const entryObj = entryVal as Record<string, unknown>;
          const arr = pickArray(entryObj, ['rows', 'rankings', 'items', 'list', 'characters']) ?? [];
          const parsedRows = parsePlayerRows(arr, sharedGmUids, classKey);
          const rawCnt = toFiniteNumber(entryObj.count ?? entryObj.total);
          byClassNormalized[classKey] = {
            count: rawCnt !== null ? Math.max(0, Math.round(rawCnt)) : parsedRows.rows.length,
            rows: parsedRows.rows,
          };
        }
      }
    } else if (safeFilter === 'all') {
      for (const row of parsedRankings.rows) {
        byClassNormalized[row.classGroup].rows.push(row);
      }
      for (const key of CORE_CLASS_ORDER) {
        byClassNormalized[key].count = byClassNormalized[key].rows.length;
      }
    }

    const rawGuilds = pickArray(source, ['guilds', 'guildLeaderboard', 'guildRankings', 'topGuilds']) ?? [];
    const parsedGuilds = parseGuildRows(rawGuilds, sharedGmUids, parsedRankings.rows);

    const rawTotalChars = toFiniteNumber(summaryObj.totalCharacters ?? summaryObj.charactersCount);
    const totalCharactersFromByClass = CORE_CLASS_ORDER.reduce(
      (sum, k) => sum + byClassNormalized[k].count,
      0,
    );
    const totalCharacters =
      rawTotalChars !== null
        ? Math.max(0, Math.round(rawTotalChars))
        : rawByClassObj
          ? totalCharactersFromByClass
          : parsedRankings.rows.length;

    const rawGuildCount = toFiniteNumber(
      summaryObj.guildCount ?? summaryObj.totalGuilds ?? summaryObj.guildsCount,
    );
    const guildCount =
      rawGuildCount !== null ? Math.max(0, Math.round(rawGuildCount)) : parsedGuilds.rows.length;

    const rawMaxLevel = toFiniteNumber(summaryObj.maxLevel ?? summaryObj.topLevel);
    const topFromRankings = parsedRankings.rows[0] ?? null;
    const maxLevel =
      rawMaxLevel !== null
        ? Math.max(0, Math.round(rawMaxLevel))
        : topFromRankings
          ? topFromRankings.level
          : 0;

    const rawTopName =
      toNonEmptyString(summaryObj.topCharacterName) ??
      toNonEmptyString(summaryObj.topPlayerName) ??
      topFromRankings?.name ??
      null;
    const topCharacterName =
      rawTopName &&
      rawTopName !== '-' &&
      !isExcludedCharacterName(rawTopName) &&
      !isRawUidString(rawTopName)
        ? rawTopName
        : topFromRankings?.name ?? null;

    const rawTopClass = toNonEmptyString(
      summaryObj.topCharacterClass ?? summaryObj.topClass ?? summaryObj.characterClass,
    );
    const topCharacterClass = rawTopClass
      ? resolveCoreClass(rawTopClass).className
      : topFromRankings?.className ?? null;

    const topGuild = parsedGuilds.rows[0] ?? null;
    const rawTopGuildLevel = toFiniteNumber(summaryObj.topGuildLevel);
    const topGuildLevel =
      topGuild?.level ?? (rawTopGuildLevel !== null ? Math.max(0, Math.round(rawTopGuildLevel)) : 0);
    const topGuildName =
      topGuild?.name ?? toNonEmptyString(summaryObj.topGuildName) ?? null;

    const updatedAt =
      parseTimestampMs(source.serverTime ?? source.updatedAt ?? summaryObj.updatedAt) ?? Date.now();

    const statsResult: DashboardStatsResponse = {
      ok: true,
      classFilter: safeFilter,
      limit: safeLimit,
      summary: {
        totalCharacters,
        guildCount,
        maxLevel,
        topCharacterName,
        topCharacterClass,
        topGuildLevel,
        topGuildName,
      },
      byClass: byClassNormalized,
      rankings: parsedRankings.rows,
      guilds: parsedGuilds.rows,
      updatedAt,
      errorMessage: null,
    };

    if (safeFilter === 'all' && lastDashboardResultSnapshot) {
      const prev = lastDashboardResultSnapshot.data;
      const mergedData: LeaderboardDashboardData = {
        overview: {
          ...prev.overview,
          totalCharacters,
          totalGuilds: guildCount,
          topLevel: maxLevel,
          topPlayerName: topCharacterName,
          topCharacterClass,
          topGuildLevel,
          topGuildName,
        },
        levelLeaderboard: parsedRankings.rows,
        guildLeaderboard: parsedGuilds.rows,
        byClass: {
          Knight: byClassNormalized.Knight.rows,
          Elf: byClassNormalized.Elf.rows,
          Mage: byClassNormalized.Mage.rows,
          Assassin: byClassNormalized.Assassin.rows,
        },
        byClassCounts: {
          Knight: byClassNormalized.Knight.count,
          Elf: byClassNormalized.Elf.count,
          Mage: byClassNormalized.Mage.count,
          Assassin: byClassNormalized.Assassin.count,
        },
        payloadReady: true,
      };
      const updatedSnapshot: LoadLeaderboardResult = {
        data: mergedData,
        updatedAt,
        errorMessage: null,
      };
      lastDashboardResultSnapshot = updatedSnapshot;
      notifyDashboardListeners(updatedSnapshot);
    }

    return statsResult;
  } catch (err) {
    console.warn('[aetherknightDashboardApi] fetchDashboardStats failed:', err);
    return {
      ok: false,
      classFilter: safeFilter,
      limit: safeLimit,
      summary: {
        totalCharacters: 0,
        guildCount: 0,
        maxLevel: 0,
        topCharacterName: null,
        topCharacterClass: null,
        topGuildLevel: 0,
        topGuildName: null,
      },
      byClass: emptyByClass,
      rankings: [],
      guilds: [],
      updatedAt: Date.now(),
      errorMessage: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ SQLite ได้ชั่วคราว กรุณากดรีเฟรชใหม่อีกครั้ง',
    };
  } finally {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(timer);
    }
  }
}

/**
 * Always fetches fresh dashboard summary:
 * - Registered Accounts (`totalAccounts`) preserved from existing legacy source
 * - Character counts, class splits (`byClass[cls].count`), rankings, maxLevel, and guilds strictly from SQLite (`GET /api/dashboard`)
 * - Server Online/Offline status strictly from VPS `/health` and WebSocket `isConnected()`
 */
export async function fetchDashboardSummary(
  _forceOrOptions: boolean | { force?: boolean; viewKey?: string } = false,
): Promise<LoadLeaderboardResult> {
  clearLegacyLeaderboardCaches();

  const wsConnected = isMultiplayerConnected();
  const [sqliteStats, vpsStatus, totalAccounts] = await Promise.all([
    fetchDashboardStats(GAME_SERVER_URL, 'all', 20),
    fetchServerStatus(),
    fetchLegacyRegisteredAccountsCount(),
  ]);

  const isVpsOnline = vpsStatus.serverStatus === 'ONLINE';
  const liveOnlineCount = isVpsOnline
    ? Math.max(vpsStatus.onlinePlayers, wsConnected ? 1 : 0)
    : 0;

  const data: LeaderboardDashboardData = {
    overview: {
      onlinePlayers: liveOnlineCount,
      totalAccounts,
      totalCharacters: sqliteStats.ok ? sqliteStats.summary.totalCharacters : null,
      totalGuilds: sqliteStats.ok ? sqliteStats.summary.guildCount : null,
      topLevel: sqliteStats.ok ? sqliteStats.summary.maxLevel : null,
      topPlayerName: sqliteStats.ok ? sqliteStats.summary.topCharacterName : null,
      topCharacterClass: sqliteStats.ok ? sqliteStats.summary.topCharacterClass : null,
      topGuildLevel: sqliteStats.ok ? sqliteStats.summary.topGuildLevel : null,
      topGuildName: sqliteStats.ok ? sqliteStats.summary.topGuildName : null,
      serverStatus: vpsStatus.serverStatus,
      patchVersion: null,
    },
    levelLeaderboard: sqliteStats.rankings,
    guildLeaderboard: sqliteStats.guilds,
    byClass: {
      Knight: sqliteStats.byClass.Knight.rows,
      Elf: sqliteStats.byClass.Elf.rows,
      Mage: sqliteStats.byClass.Mage.rows,
      Assassin: sqliteStats.byClass.Assassin.rows,
    },
    byClassCounts: {
      Knight: sqliteStats.byClass.Knight.count,
      Elf: sqliteStats.byClass.Elf.count,
      Mage: sqliteStats.byClass.Mage.count,
      Assassin: sqliteStats.byClass.Assassin.count,
    },
    payloadReady: sqliteStats.ok,
  };

  const result: LoadLeaderboardResult = {
    data,
    updatedAt: sqliteStats.updatedAt ?? Date.now(),
    errorMessage: sqliteStats.ok
      ? null
      : isVpsOnline
        ? sqliteStats.errorMessage
        : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ชั่วคราว กรุณากดรีเฟรชใหม่อีกครั้ง',
  };

  lastDashboardResultSnapshot = result;
  notifyDashboardListeners(result);
  return result;
}
