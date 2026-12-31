import { isValidHotbarEntry } from './hotbar';
import { isCashPotionId, type CashPotionId } from './inventory';
import { getActiveLanguage, type GameLanguage } from '../config/i18n';

export type QualityLevel = 'low' | 'medium' | 'high';
export type TargetFps = 'max' | 30 | 45 | 60 | 90 | 120 | 144;

export const FPS_OPTIONS: readonly TargetFps[] = ['max', 60, 90, 120, 144, 30] as const;

export function isAppleTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ reports Macintosh in Safari desktop-mode while keeping multi-touch support
  return /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (isAppleTouchDevice()) return true;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent,
  );
  const touchTablet =
    navigator.maxTouchPoints > 1 && Math.min(window.screen.width, window.screen.height) <= 1024;
  return uaMobile || touchTablet;
}

export function isDesktopPlatform(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return true;
  if (isMobileDevice()) return false;
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 1) {
      return false;
    }
  } catch {
    // ignore matchMedia errors
  }
  return true;
}

export function isLowEndMobileDevice(): boolean {
  if (!isMobileDevice()) return false;
  // iOS Safari never exposes navigator.deviceMemory and enforces strict WebContent Jetsam RAM limits
  if (isAppleTouchDevice()) return true;
  try {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 6;
    const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 6;
    return cores <= 4 || mem <= 3;
  } catch {
    return false;
  }
}

export function shouldUseLowMemoryAssetMode(): boolean {
  return isMobileDevice() || isAppleTouchDevice() || isSaveDataMode();
}

export function isSaveDataMode(): boolean {
  if (typeof navigator === 'undefined') return false;
  try {
    const conn = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    if (!conn) return false;
    return Boolean(
      conn.saveData || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g',
    );
  } catch {
    return false;
  }
}

/**
 * Runs background tasks one at a time during browser idle slices so large
 * sprite-sheet/model prefetches never compete with active gameplay frames.
 */
export function scheduleIdleTasks(tasks: ReadonlyArray<() => void>, gapMs = 450): () => void {
  let cancelled = false;
  let timerId: number | null = null;
  let idleId: number | null = null;
  let index = 0;

  const w = typeof window !== 'undefined'
    ? (window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      })
    : null;

  const runNext = () => {
    if (cancelled || index >= tasks.length) return;
    const fn = tasks[index++];
    try {
      fn();
    } catch {
      // Never abort remaining prefetches on a single task error
    }
    if (cancelled || index >= tasks.length) return;
    timerId = window.setTimeout(queue, gapMs);
  };

  const queue = () => {
    if (cancelled || index >= tasks.length || !w) return;
    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(runNext, { timeout: 2200 });
    } else {
      timerId = window.setTimeout(runNext, 180);
    }
  };

  if (w && tasks.length > 0) {
    timerId = window.setTimeout(queue, 350);
  }

  return () => {
    cancelled = true;
    if (timerId !== null && w) window.clearTimeout(timerId);
    if (idleId !== null && w && typeof w.cancelIdleCallback === 'function') {
      w.cancelIdleCallback(idleId);
    }
  };
}

function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export interface GameSettings {
  quality: QualityLevel;
  targetFps: TargetFps;
  hdrEnabled: boolean;
  freezeScenery: boolean;
  showProfiler: boolean;
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  sfxMuted: boolean;
  vocalMuted: boolean;
  language?: GameLanguage;
}

export function getDefaultGameSettings(): GameSettings {
  const mobile = isMobileDevice();
  const lowEnd = isLowEndMobileDevice();
  return {
    quality: lowEnd ? 'low' : mobile ? 'medium' : 'high',
    targetFps: 'max',
    hdrEnabled: !mobile,
    freezeScenery: false,
    showProfiler: false,
    masterVolume: 0.9,
    bgmVolume: 0.4,
    sfxVolume: 0.9,
    sfxMuted: false,
    vocalMuted: false,
    language: getActiveLanguage(),
  };
}

export const DEFAULT_GAME_SETTINGS: GameSettings = getDefaultGameSettings();

const STORAGE_KEY = 'aetherknight_settings_v2';

export function loadGameSettings(): GameSettings {
  const defaults = getDefaultGameSettings();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const quality: QualityLevel =
      parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high'
        ? parsed.quality
        : defaults.quality;
    const targetFps: TargetFps = 'max';
    return {
      quality,
      targetFps,
      hdrEnabled: typeof parsed.hdrEnabled === 'boolean' ? parsed.hdrEnabled : defaults.hdrEnabled,
      freezeScenery:
        typeof parsed.freezeScenery === 'boolean' ? parsed.freezeScenery : defaults.freezeScenery,
      showProfiler:
        typeof parsed.showProfiler === 'boolean' ? parsed.showProfiler : defaults.showProfiler,
      masterVolume: clampVolume(parsed.masterVolume, defaults.masterVolume),
      bgmVolume: clampVolume(parsed.bgmVolume, defaults.bgmVolume),
      sfxVolume: clampVolume(parsed.sfxVolume, defaults.sfxVolume),
      sfxMuted: false,
      vocalMuted: false,
      language:
        parsed.language === 'th' || parsed.language === 'en' ? parsed.language : getActiveLanguage(),
    };
  } catch {
    return defaults;
  }
}

export function saveGameSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

export interface ClassSkillHotbar {
  normal: string[]; // 9 slots for Normal skills
  seraph: string[]; // 4 slots for Transformation skills
}

export interface SkillHotbarsConfig {
  knight: ClassSkillHotbar;
  elf: ClassSkillHotbar;
  mage: ClassSkillHotbar;
  assassin: ClassSkillHotbar;
}

const LEGACY_KNIGHT_NORMAL_SKILLS = Array.from({ length: 9 }, (_, i) => `knight_ds_${i + 1}`);
const LEGACY_ELF_NORMAL_SKILLS = Array.from({ length: 9 }, (_, i) => `elf_bow_${i + 1}`);
const LEGACY_MAGE_NORMAL_SKILLS = Array.from({ length: 9 }, (_, i) => `mage_orb_${i + 1}`);
const LEGACY_ASSASSIN_NORMAL_SKILLS = Array.from({ length: 9 }, (_, i) => `assassin_dagger_${i + 1}`);

export const HOTBAR_LAYOUT_VERSION = 2;

export function getDefaultSkillHotbars(): SkillHotbarsConfig {
  return {
    knight: {
      normal: Array<string>(9).fill(''),
      seraph: Array.from({ length: 4 }, (_, i) => `knight_seraph_${i + 1}`),
    },
    elf: {
      normal: Array<string>(9).fill(''),
      seraph: Array.from({ length: 4 }, (_, i) => `elf_seraph_${i + 1}`),
    },
    mage: {
      normal: Array<string>(9).fill(''),
      seraph: Array.from({ length: 4 }, (_, i) => `mage_seraph_${i + 1}`),
    },
    assassin: {
      normal: Array<string>(9).fill(''),
      seraph: Array.from({ length: 4 }, (_, i) => `assassin_wolf_${i + 1}`),
    },
  };
}

export const DEFAULT_SKILL_HOTBARS: SkillHotbarsConfig = getDefaultSkillHotbars();

const VALID_KNIGHT_COMBAT_SKILLS = new Set(LEGACY_KNIGHT_NORMAL_SKILLS);
const VALID_KNIGHT_BUFF_SKILLS = new Set(['knight_buff_5', 'knight_buff_45']);
const VALID_KNIGHT_NORMAL_SKILLS = new Set([...LEGACY_KNIGHT_NORMAL_SKILLS, ...VALID_KNIGHT_BUFF_SKILLS]);
const VALID_KNIGHT_SERAPH_SKILLS = new Set(DEFAULT_SKILL_HOTBARS.knight.seraph);

const VALID_ELF_COMBAT_SKILLS = new Set(LEGACY_ELF_NORMAL_SKILLS);
const VALID_ELF_BUFF_SKILLS = new Set(['elf_buff_5', 'elf_buff_45']);
const VALID_ELF_NORMAL_SKILLS = new Set([...LEGACY_ELF_NORMAL_SKILLS, ...VALID_ELF_BUFF_SKILLS]);
const VALID_ELF_SERAPH_SKILLS = new Set(DEFAULT_SKILL_HOTBARS.elf.seraph);

const VALID_MAGE_COMBAT_SKILLS = new Set(LEGACY_MAGE_NORMAL_SKILLS);
const VALID_MAGE_BUFF_SKILLS = new Set(['mage_buff_5', 'mage_buff_45']);
const VALID_MAGE_NORMAL_SKILLS = new Set([...LEGACY_MAGE_NORMAL_SKILLS, ...VALID_MAGE_BUFF_SKILLS]);
const VALID_MAGE_SERAPH_SKILLS = new Set(DEFAULT_SKILL_HOTBARS.mage.seraph);

const VALID_ASSASSIN_COMBAT_SKILLS = new Set(LEGACY_ASSASSIN_NORMAL_SKILLS);
const VALID_ASSASSIN_BUFF_SKILLS = new Set(['assassin_buff_5', 'assassin_buff_45']);
const VALID_ASSASSIN_NORMAL_SKILLS = new Set([...LEGACY_ASSASSIN_NORMAL_SKILLS, ...VALID_ASSASSIN_BUFF_SKILLS]);
const VALID_ASSASSIN_SERAPH_SKILLS = new Set(DEFAULT_SKILL_HOTBARS.assassin.seraph);

export type AutoHuntSkillOrderMode = 'cooldown' | 'sequence';

export interface AutoHuntPreferences {
  radius: number; // 5..15 meters
  skillOrderMode: AutoHuntSkillOrderMode;
  skills: {
    knight: string[];
    elf: string[];
    mage: string[];
    assassin: string[];
  };
  buffs: {
    knight: string[];
    elf: string[];
    mage: string[];
    assassin: string[];
  };
  autoPotions: CashPotionId[];
  autoPickup: boolean;
  autoHpPotion: boolean;
  autoHpThreshold: number; // 20..95 %
  autoDivineElixir: boolean;
  autoDivineThreshold: number; // 15..85 %
  autoTransform: boolean;
}

export function getDefaultAutoHuntPreferences(): AutoHuntPreferences {
  return {
    radius: 10,
    skillOrderMode: 'cooldown',
    skills: {
      knight: Array(9).fill(''),
      elf: Array(9).fill(''),
      mage: Array(9).fill(''),
      assassin: Array(9).fill(''),
    },
    buffs: {
      knight: [],
      elf: [],
      mage: [],
      assassin: [],
    },
    autoPotions: [],
    autoPickup: true,
    autoHpPotion: true,
    autoHpThreshold: 65,
    autoDivineElixir: false,
    autoDivineThreshold: 35,
    autoTransform: false,
  };
}

function sanitizeAutoSlots(raw: unknown, validSet: ReadonlySet<string>): string[] {
  const out = new Array<string>(9).fill('');
  const used = new Set<string>();
  if (Array.isArray(raw)) {
    for (let i = 0; i < 9; i++) {
      const candidate = raw[i];
      if (typeof candidate === 'string' && validSet.has(candidate) && !used.has(candidate)) {
        out[i] = candidate;
        used.add(candidate);
      }
    }
  }
  return out;
}

function sanitizeAutoBuffList(
  rawBuffs: unknown,
  legacySkillsRaw: unknown,
  validBuffSet: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  if (Array.isArray(rawBuffs)) {
    for (const candidate of rawBuffs) {
      if (typeof candidate === 'string' && validBuffSet.has(candidate) && !seen.has(candidate)) {
        out.push(candidate);
        seen.add(candidate);
      }
    }
  }
  // Migrate any buff skill IDs previously placed inside the 3x3 normal grid
  if (Array.isArray(legacySkillsRaw)) {
    for (const candidate of legacySkillsRaw) {
      if (typeof candidate === 'string' && validBuffSet.has(candidate) && !seen.has(candidate)) {
        out.push(candidate);
        seen.add(candidate);
      }
    }
  }
  return out;
}

export function sanitizeAutoHuntPreferences(raw: unknown): AutoHuntPreferences {
  const d = getDefaultAutoHuntPreferences();
  if (!raw || typeof raw !== 'object') return d;
  const src = raw as Partial<AutoHuntPreferences>;
  const radius =
    typeof src.radius === 'number' && Number.isFinite(src.radius)
      ? Math.max(5, Math.min(15, Math.round(src.radius)))
      : d.radius;
  const autoHpThreshold =
    typeof src.autoHpThreshold === 'number' && Number.isFinite(src.autoHpThreshold)
      ? Math.max(20, Math.min(95, Math.round(src.autoHpThreshold)))
      : d.autoHpThreshold;
  const autoDivineThreshold =
    typeof src.autoDivineThreshold === 'number' && Number.isFinite(src.autoDivineThreshold)
      ? Math.max(15, Math.min(85, Math.round(src.autoDivineThreshold)))
      : d.autoDivineThreshold;
  const skillOrderMode: AutoHuntSkillOrderMode =
    src.skillOrderMode === 'sequence' ? 'sequence' : 'cooldown';
  return {
    radius,
    skillOrderMode,
    skills: {
      knight: sanitizeAutoSlots(src.skills?.knight, VALID_KNIGHT_COMBAT_SKILLS),
      elf: sanitizeAutoSlots(src.skills?.elf, VALID_ELF_COMBAT_SKILLS),
      mage: sanitizeAutoSlots(src.skills?.mage, VALID_MAGE_COMBAT_SKILLS),
      assassin: sanitizeAutoSlots(src.skills?.assassin, VALID_ASSASSIN_COMBAT_SKILLS),
    },
    buffs: {
      knight: sanitizeAutoBuffList(src.buffs?.knight, src.skills?.knight, VALID_KNIGHT_BUFF_SKILLS),
      elf: sanitizeAutoBuffList(src.buffs?.elf, src.skills?.elf, VALID_ELF_BUFF_SKILLS),
      mage: sanitizeAutoBuffList(src.buffs?.mage, src.skills?.mage, VALID_MAGE_BUFF_SKILLS),
      assassin: sanitizeAutoBuffList(src.buffs?.assassin, src.skills?.assassin, VALID_ASSASSIN_BUFF_SKILLS),
    },
    autoPotions: (() => {
      const out: CashPotionId[] = [];
      const seen = new Set<string>();
      if (Array.isArray(src.autoPotions)) {
        for (const id of src.autoPotions) {
          if (typeof id === 'string' && isCashPotionId(id) && !seen.has(id)) {
            out.push(id);
            seen.add(id);
          }
        }
      }
      return out;
    })(),
    autoPickup: typeof src.autoPickup === 'boolean' ? src.autoPickup : d.autoPickup,
    autoHpPotion: typeof src.autoHpPotion === 'boolean' ? src.autoHpPotion : d.autoHpPotion,
    autoHpThreshold,
    autoDivineElixir:
      typeof src.autoDivineElixir === 'boolean' ? src.autoDivineElixir : d.autoDivineElixir,
    autoDivineThreshold,
    autoTransform: typeof src.autoTransform === 'boolean' ? src.autoTransform : d.autoTransform,
  };
}

function sanitizeBarSlots(
  raw: unknown,
  validSkillSet: ReadonlySet<string>,
  defaults: readonly string[],
  length: number,
  preserveEmpty = true,
): string[] {
  const out = new Array<string>(length).fill('');
  const used = new Set<string>();
  if (Array.isArray(raw)) {
    for (let i = 0; i < length; i++) {
      const candidate = raw[i];
      if (isValidHotbarEntry(candidate, validSkillSet) && !used.has(candidate)) {
        out[i] = candidate;
        used.add(candidate);
      }
    }
    if (!preserveEmpty && !out.some((v) => v.length > 0)) {
      return [...defaults];
    }
    return out;
  }
  return [...defaults];
}

export function sanitizeSkillHotbars(raw: unknown): SkillHotbarsConfig {
  const d = getDefaultSkillHotbars();
  if (!raw || typeof raw !== 'object') return d;
  const src = raw as Partial<SkillHotbarsConfig>;
  return {
    knight: {
      normal: sanitizeBarSlots(src.knight?.normal, VALID_KNIGHT_NORMAL_SKILLS, d.knight.normal, 9, true),
      seraph: sanitizeBarSlots(src.knight?.seraph, VALID_KNIGHT_SERAPH_SKILLS, d.knight.seraph, 4, false),
    },
    elf: {
      normal: sanitizeBarSlots(src.elf?.normal, VALID_ELF_NORMAL_SKILLS, d.elf.normal, 9, true),
      seraph: sanitizeBarSlots(src.elf?.seraph, VALID_ELF_SERAPH_SKILLS, d.elf.seraph, 4, false),
    },
    mage: {
      normal: sanitizeBarSlots(src.mage?.normal, VALID_MAGE_NORMAL_SKILLS, d.mage.normal, 9, true),
      seraph: sanitizeBarSlots(src.mage?.seraph, VALID_MAGE_SERAPH_SKILLS, d.mage.seraph, 4, false),
    },
    assassin: {
      normal: sanitizeBarSlots(src.assassin?.normal, VALID_ASSASSIN_NORMAL_SKILLS, d.assassin.normal, 9, true),
      seraph: sanitizeBarSlots(src.assassin?.seraph, VALID_ASSASSIN_SERAPH_SKILLS, d.assassin.seraph, 4, false),
    },
  };
}

export interface PlayerPreferences {
  cameraPreset: 'close' | 'standard' | 'scenic';
  atmosphere: 'day' | 'twilight';
  muted: boolean;
  sfxMuted?: boolean;
  vocalMuted?: boolean;
  quality: QualityLevel;
  targetFps: TargetFps;
  hdrEnabled: boolean;
  freezeScenery: boolean;
  showProfiler: boolean;
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  skillHotbars?: SkillHotbarsConfig;
  hotbarsVersion?: number;
  hotbarsUpdatedAt?: number;
  autoHunt?: AutoHuntPreferences;
}

const PREFS_KEY_PREFIX = 'aetherknight_user_prefs_v1_';

function hasExtractableHotbars(parsed: Partial<PlayerPreferences> | null | undefined): boolean {
  if (!parsed || typeof parsed !== 'object' || !parsed.skillHotbars || typeof parsed.skillHotbars !== 'object') {
    return false;
  }
  return parsed.hotbarsVersion === HOTBAR_LAYOUT_VERSION || parsed.hotbarsVersion === undefined;
}

function getHotbarsTimestamp(parsed: Partial<PlayerPreferences> | null | undefined): number {
  if (!parsed || typeof parsed !== 'object') return 0;
  return typeof parsed.hotbarsUpdatedAt === 'number' && Number.isFinite(parsed.hotbarsUpdatedAt)
    ? Math.max(0, Math.floor(parsed.hotbarsUpdatedAt))
    : 0;
}

function readLocalPreferencesJson(storageKey: string): Partial<PlayerPreferences> | null {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<PlayerPreferences>) : null;
  } catch {
    return null;
  }
}

export function isLocalHotbarsNewerThanCloud(
  rawCloudPrefs: unknown,
  userId: string,
  slotId: string,
): boolean {
  if (!userId || !slotId) return false;
  const localSlotParsed = readLocalPreferencesJson(`${PREFS_KEY_PREFIX}${userId}_${slotId}`);
  if (!hasExtractableHotbars(localSlotParsed)) return false;
  const localTs = getHotbarsTimestamp(localSlotParsed);
  if (localTs <= 0) return false;
  const cloudParsed =
    rawCloudPrefs && typeof rawCloudPrefs === 'object'
      ? (rawCloudPrefs as Partial<PlayerPreferences>)
      : null;
  if (!hasExtractableHotbars(cloudParsed)) return true;
  return localTs > getHotbarsTimestamp(cloudParsed);
}

export function sanitizePlayerPreferences(raw: unknown, userId = '', slotId = ''): PlayerPreferences {
  const base = loadGameSettings();
  const defaults: PlayerPreferences = {
    cameraPreset: 'standard',
    atmosphere: 'day',
    muted: false,
    sfxMuted: base.sfxMuted,
    vocalMuted: base.vocalMuted,
    quality: base.quality,
    targetFps: base.targetFps,
    hdrEnabled: base.hdrEnabled,
    freezeScenery: base.freezeScenery,
    showProfiler: base.showProfiler,
    masterVolume: base.masterVolume,
    bgmVolume: base.bgmVolume,
    sfxVolume: base.sfxVolume,
    skillHotbars: getDefaultSkillHotbars(),
    hotbarsVersion: HOTBAR_LAYOUT_VERSION,
    hotbarsUpdatedAt: 0,
    autoHunt: getDefaultAutoHuntPreferences(),
  };

  const localSlotParsed =
    userId && slotId ? readLocalPreferencesJson(`${PREFS_KEY_PREFIX}${userId}_${slotId}`) : null;
  const localUserParsed = userId ? readLocalPreferencesJson(`${PREFS_KEY_PREFIX}${userId}`) : null;

  let candidate = raw;
  if ((!candidate || typeof candidate !== 'object') && userId) {
    if (localSlotParsed) {
      candidate = localSlotParsed;
    } else if (localUserParsed) {
      // Never bleed another character's hotbars from the account-wide fallback when a slotId is targeted
      candidate = slotId
        ? { ...localUserParsed, skillHotbars: undefined, autoHunt: undefined, hotbarsUpdatedAt: 0 }
        : localUserParsed;
    }
  }
  if (!candidate || typeof candidate !== 'object') return defaults;
  const parsed = candidate as Partial<PlayerPreferences>;

  const cloudHasHotbars = hasExtractableHotbars(parsed);
  const cloudHotbarsTs = getHotbarsTimestamp(parsed);
  const localHasHotbars = hasExtractableHotbars(localSlotParsed);
  const localHotbarsTs = getHotbarsTimestamp(localSlotParsed);
  const preferLocalHotbars =
    localHasHotbars &&
    (!cloudHasHotbars || (localHotbarsTs > 0 && localHotbarsTs > cloudHotbarsTs));

  const resolvedSkillHotbars = preferLocalHotbars
    ? sanitizeSkillHotbars(localSlotParsed?.skillHotbars)
    : cloudHasHotbars
      ? sanitizeSkillHotbars(parsed.skillHotbars)
      : getDefaultSkillHotbars();
  const resolvedHotbarsUpdatedAt = preferLocalHotbars
    ? localHotbarsTs
    : cloudHasHotbars
      ? cloudHotbarsTs
      : 0;

  return {
    cameraPreset:
      parsed.cameraPreset === 'close' ||
      parsed.cameraPreset === 'standard' ||
      parsed.cameraPreset === 'scenic'
        ? parsed.cameraPreset
        : defaults.cameraPreset,
    atmosphere:
      parsed.atmosphere === 'day' || parsed.atmosphere === 'twilight'
        ? parsed.atmosphere
        : defaults.atmosphere,
    muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
    sfxMuted: false,
    vocalMuted: false,
    quality:
      parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high'
        ? parsed.quality
        : defaults.quality,
    targetFps: 'max',
    hdrEnabled: typeof parsed.hdrEnabled === 'boolean' ? parsed.hdrEnabled : defaults.hdrEnabled,
    freezeScenery:
      typeof parsed.freezeScenery === 'boolean' ? parsed.freezeScenery : defaults.freezeScenery,
    showProfiler:
      typeof parsed.showProfiler === 'boolean' ? parsed.showProfiler : defaults.showProfiler,
    masterVolume: clampVolume(parsed.masterVolume, defaults.masterVolume),
    bgmVolume: clampVolume(parsed.bgmVolume, defaults.bgmVolume),
    sfxVolume: clampVolume(parsed.sfxVolume, defaults.sfxVolume),
    skillHotbars: resolvedSkillHotbars,
    hotbarsVersion: HOTBAR_LAYOUT_VERSION,
    ...(resolvedHotbarsUpdatedAt > 0 ? { hotbarsUpdatedAt: resolvedHotbarsUpdatedAt } : {}),
    autoHunt: sanitizeAutoHuntPreferences(parsed.autoHunt),
  };
}

export function loadPlayerPreferences(userId: string, slotId = ''): PlayerPreferences {
  return sanitizePlayerPreferences(null, userId, slotId);
}

export function savePlayerPreferences(userId: string, prefs: PlayerPreferences, slotId = ''): void {
  if (!userId) return;
  try {
    if (slotId) {
      window.localStorage.setItem(`${PREFS_KEY_PREFIX}${userId}_${slotId}`, JSON.stringify(prefs));
    }
    const { skillHotbars: _s, hotbarsVersion: _v, hotbarsUpdatedAt: _t, autoHunt: _a, ...accountPrefs } =
      prefs;
    window.localStorage.setItem(`${PREFS_KEY_PREFIX}${userId}`, JSON.stringify(accountPrefs));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}
