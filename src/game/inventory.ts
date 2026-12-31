import {
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  createInitialGearItems,
  createInitialPieceCounts,
  createInitialUpgradeLevels,
  type EquippedGearIdsMap,
  type EquippedGearMap,
  GEAR_PIECE_ORDER,
  type GearPieceCounts,
  type GearPieceInstance,
  type GearPieceSlot,
  type GearSpecialOption,
  type GearSpecialOptionsMap,
  type GearUpgradeLevels,
  computeGearPiecePowerScore,
  isGearItemExpired,
  makeSpecialOptionKey,
  scoreSpecialOptions,
} from './progression';
import type { WeaponMode } from './character/types';
import { resolveAssetUrl } from '../config/assetManifest';

export type SetPieceKey = GearPieceSlot;

export type GearPieceItemId = `gear_${ArmorSetTier}_${GearPieceSlot}`;

export type FullSetBagItemId =
  | 'set_lv1'
  | 'set_lv10'
  | 'set_lv20'
  | 'set_lv30'
  | 'set_lv40'
  | 'set_lv50'
  | 'set_lv75';

export type CashPotionId =
  | 'cash_exp_x2_1h'
  | 'cash_exp_x5_10m'
  | 'cash_guild_exp_x2_1h'
  | 'cash_speed_10_10m'
  | 'cash_atk_spd_10_10m'
  | 'cash_atk_def_lv1_10m'
  | 'cash_atk_def_lv2_10m'
  | 'cash_atk_def_lv3_10m'
  | 'cash_crit_x2_10m';

export const CASH_POTION_IDS: readonly CashPotionId[] = [
  'cash_exp_x2_1h',
  'cash_exp_x5_10m',
  'cash_guild_exp_x2_1h',
  'cash_speed_10_10m',
  'cash_atk_spd_10_10m',
  'cash_atk_def_lv1_10m',
  'cash_atk_def_lv2_10m',
  'cash_atk_def_lv3_10m',
  'cash_crit_x2_10m',
];

export interface CashPotionDef {
  id: CashPotionId;
  nameTh: string;
  shortNameTh: string;
  effectTh: string;
  icon: string;
  durationSec: number;
  durationLabelTh: string;
  group: 'exp_x2' | 'exp_x5' | 'guild_exp' | 'move_speed' | 'atk_speed' | 'atk_def' | 'crit';
  unitCash: number;
  bundleQty: number;
  bundleCash: number;
  rarity: 'rare' | 'epic' | 'legendary';
  expMult?: number;
  guildExpMult?: number;
  moveSpeedPct?: number;
  atkSpeedPct?: number;
  atkFlat?: number;
  defFlat?: number;
  critMult?: number;
}

export const CASH_POTION_DEFS: Record<CashPotionId, CashPotionDef> = {
  cash_exp_x2_1h: {
    id: 'cash_exp_x2_1h',
    nameTh: 'ขวดยาคูณประสบการณ์ ×2',
    shortNameTh: 'EXP ×2',
    effectTh: 'รับค่าประสบการณ์ ×2 (1 ชม.) ใช้คู่กับ EXP ×5 ได้',
    icon: '/assets/potions/cash_exp_x2_1h.png',
    durationSec: 3600,
    durationLabelTh: '1 ชม.',
    group: 'exp_x2',
    unitCash: 25,
    bundleQty: 1,
    bundleCash: 25,
    rarity: 'rare',
    expMult: 2,
  },
  cash_exp_x5_10m: {
    id: 'cash_exp_x5_10m',
    nameTh: 'ขวดยาคูณประสบการณ์ ×5',
    shortNameTh: 'EXP ×5',
    effectTh: 'รับค่าประสบการณ์ ×5 (10 นาที) ใช้คู่กับ EXP ×2 ได้',
    icon: '/assets/potions/cash_exp_x5_10m.png',
    durationSec: 600,
    durationLabelTh: '10 นาที',
    group: 'exp_x5',
    unitCash: 30,
    bundleQty: 1,
    bundleCash: 30,
    rarity: 'epic',
    expMult: 5,
  },
  cash_guild_exp_x2_1h: {
    id: 'cash_guild_exp_x2_1h',
    nameTh: 'ขวดยาเพิ่มค่าประสบการณ์กิลด์ ×2',
    shortNameTh: 'กิลด์ ×2',
    effectTh: 'เพิ่มแต้มประสบการณ์กิลด์ ×2 เมื่อสังหารมอนสเตอร์ (1 ชม.)',
    icon: '/assets/potions/cash_guild_exp_x2_1h.png',
    durationSec: 3600,
    durationLabelTh: '1 ชม.',
    group: 'guild_exp',
    unitCash: 35,
    bundleQty: 1,
    bundleCash: 35,
    rarity: 'rare',
    guildExpMult: 2,
  },
  cash_speed_10_10m: {
    id: 'cash_speed_10_10m',
    nameTh: 'ยาเพิ่มความเร็วในการวิ่ง 10%',
    shortNameTh: 'วิ่ง +10%',
    effectTh: 'เพิ่มความเร็วในการเคลื่อนที่ +10% (10 นาที)',
    icon: '/assets/potions/cash_speed_10_10m.png',
    durationSec: 600,
    durationLabelTh: '10 นาที',
    group: 'move_speed',
    unitCash: 5,
    bundleQty: 6,
    bundleCash: 25,
    rarity: 'rare',
    moveSpeedPct: 0.1,
  },
  cash_atk_spd_10_10m: {
    id: 'cash_atk_spd_10_10m',
    nameTh: 'ยาเพิ่มความเร็วในการโจมตี 10%',
    shortNameTh: 'โจมตี +10%',
    effectTh: 'เพิ่มความเร็วในการโจมตี +10% (10 นาที)',
    icon: '/assets/potions/cash_atk_spd_10_10m.png',
    durationSec: 600,
    durationLabelTh: '10 นาที',
    group: 'atk_speed',
    unitCash: 5,
    bundleQty: 6,
    bundleCash: 25,
    rarity: 'rare',
    atkSpeedPct: 0.1,
  },
  cash_atk_def_lv1_10m: {
    id: 'cash_atk_def_lv1_10m',
    nameTh: 'ยาเพิ่มพลังโจมตีและป้องกัน Lv.1',
    shortNameTh: 'ATK/DEF +75',
    effectTh: 'เพิ่มพลังโจมตี +75 และพลังป้องกัน +75 (10 นาที)',
    icon: '/assets/potions/cash_atk_def_lv1_10m.png',
    durationSec: 600,
    durationLabelTh: '10 นาที',
    group: 'atk_def',
    unitCash: 5,
    bundleQty: 6,
    bundleCash: 25,
    rarity: 'rare',
    atkFlat: 75,
    defFlat: 75,
  },
  cash_atk_def_lv2_10m: {
    id: 'cash_atk_def_lv2_10m',
    nameTh: 'ยาเพิ่มพลังโจมตีและป้องกัน Lv.2',
    shortNameTh: 'ATK/DEF +150',
    effectTh: 'เพิ่มพลังโจมตี +150 และพลังป้องกัน +150 (10 นาที)',
    icon: '/assets/potions/cash_atk_def_lv2_10m.png',
    durationSec: 600,
    durationLabelTh: '10 นาที',
    group: 'atk_def',
    unitCash: 5,
    bundleQty: 6,
    bundleCash: 25,
    rarity: 'epic',
    atkFlat: 150,
    defFlat: 150,
  },
  cash_atk_def_lv3_10m: {
    id: 'cash_atk_def_lv3_10m',
    nameTh: 'ยาเพิ่มพลังโจมตีและป้องกัน Lv.3',
    shortNameTh: 'ATK/DEF +225',
    effectTh: 'เพิ่มพลังโจมตี +225 และพลังป้องกัน +225 (10 นาที)',
    icon: '/assets/potions/cash_atk_def_lv3_10m.png',
    durationSec: 600,
    durationLabelTh: '10 นาที',
    group: 'atk_def',
    unitCash: 5,
    bundleQty: 6,
    bundleCash: 25,
    rarity: 'legendary',
    atkFlat: 225,
    defFlat: 225,
  },
  cash_crit_x2_10m: {
    id: 'cash_crit_x2_10m',
    nameTh: 'ยาคริติคอล (โอกาสติดคริ ×2)',
    shortNameTh: 'CRIT ×2',
    effectTh: 'เพิ่มโอกาสในการติดคริติคอล 2 เท่า (10 นาที)',
    icon: '/assets/potions/cash_crit_x2_10m.png',
    durationSec: 600,
    durationLabelTh: '10 นาที',
    group: 'crit',
    unitCash: 5,
    bundleQty: 6,
    bundleCash: 25,
    rarity: 'legendary',
    critMult: 2,
  },
};

export function isCashPotionId(id: string): id is CashPotionId {
  return (CASH_POTION_IDS as readonly string[]).includes(id);
}

export function createEmptyCashPotionsRecord(): Record<CashPotionId, number> {
  return {
    cash_exp_x2_1h: 0,
    cash_exp_x5_10m: 0,
    cash_guild_exp_x2_1h: 0,
    cash_speed_10_10m: 0,
    cash_atk_spd_10_10m: 0,
    cash_atk_def_lv1_10m: 0,
    cash_atk_def_lv2_10m: 0,
    cash_atk_def_lv3_10m: 0,
    cash_crit_x2_10m: 0,
  };
}

export function sanitizeCashPotionsRecord(raw: unknown): Record<CashPotionId, number> {
  const out = createEmptyCashPotionsRecord();
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  for (const id of CASH_POTION_IDS) {
    const val = obj[id];
    const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : 0;
    out[id] = Math.max(0, Math.min(999, n));
  }
  return out;
}

export type UtilityScrollId =
  | 'option_reset_scroll'
  | 'stat_reset_scroll'
  | 'location_save_scroll'
  | 'location_warp_scroll'
  | 'upgrade_protect_scroll'
  | 'upgrade_chance_scroll'
  | 'option_seal_scroll';

export const UTILITY_SCROLL_IDS: readonly UtilityScrollId[] = [
  'option_reset_scroll',
  'stat_reset_scroll',
  'location_save_scroll',
  'location_warp_scroll',
  'upgrade_protect_scroll',
  'upgrade_chance_scroll',
  'option_seal_scroll',
];

export const CASH_SHOP_UTILITY_SCROLL_IDS: readonly UtilityScrollId[] = [
  'option_reset_scroll',
  'stat_reset_scroll',
  'upgrade_protect_scroll',
  'upgrade_chance_scroll',
  'option_seal_scroll',
];

export const GENERAL_SHOP_UTILITY_SCROLL_IDS: readonly ('location_save_scroll' | 'location_warp_scroll')[] = [
  'location_save_scroll',
  'location_warp_scroll',
];

export interface UtilityScrollDef {
  id: UtilityScrollId;
  nameTh: string;
  shortEffect: string;
  icon: string;
  rarity: 'rare' | 'epic' | 'legendary';
  shop: 'cash' | 'general';
  buyGold?: number;
  buyCash?: number;
  bundleQty: number;
  maxStack: number;
}

export const UTILITY_SCROLL_DEFS: Record<UtilityScrollId, UtilityScrollDef> = {
  option_reset_scroll: {
    id: 'option_reset_scroll',
    nameTh: 'ใบรีออฟชั่น',
    shortEffect: 'ล้างค่าสเตตัสออฟชั่นในอุปกรณ์ทั้งหมด ให้ไขพลังใหม่ได้ (ไม่ดรอปมอนสเตอร์)',
    icon: '/ui/scrolls/option_reset_scroll.webp',
    rarity: 'legendary',
    shop: 'cash',
    buyCash: 199,
    bundleQty: 1,
    maxStack: 999,
  },
  stat_reset_scroll: {
    id: 'stat_reset_scroll',
    nameTh: 'ใบรีสเตตัส',
    shortEffect: 'ล้างสเตตัสตัวละครทั้งหมดแล้วคืนแต้มให้อัพใหม่ (ไม่ดรอปมอนสเตอร์)',
    icon: '/ui/scrolls/stat_reset_scroll.webp',
    rarity: 'epic',
    shop: 'cash',
    buyCash: 149,
    bundleQty: 1,
    maxStack: 999,
  },
  location_save_scroll: {
    id: 'location_save_scroll',
    nameTh: 'ใบบันทึกตำแหน่งจุด',
    shortEffect: 'บันทึกจุดยืนปัจจุบันได้สูงสุด 10 จุด ลบหรือเซฟทับได้ (ไม่ดรอปมอนสเตอร์)',
    icon: '/ui/scrolls/location_save_scroll.webp',
    rarity: 'rare',
    shop: 'general',
    buyGold: 1000,
    bundleQty: 1,
    maxStack: 999,
  },
  location_warp_scroll: {
    id: 'location_warp_scroll',
    nameTh: 'ใบเคลื่อนย้ายไปยังจุดบันทึก',
    shortEffect: 'เคลื่อนย้ายไปยังจุดที่บันทึกไว้ได้ทันที (ไม่ดรอปมอนสเตอร์)',
    icon: '/ui/scrolls/location_warp_scroll.webp',
    rarity: 'rare',
    shop: 'general',
    buyGold: 1000,
    bundleQty: 1,
    maxStack: 999,
  },
  upgrade_protect_scroll: {
    id: 'upgrade_protect_scroll',
    nameTh: 'ใบป้องกันการลดระดับการตีบวก',
    shortEffect: 'ป้องกันการลดระดับและเสียหาย 100% เมื่อตีบวกพลาด (ไม่ดรอปมอนสเตอร์)',
    icon: '/ui/scrolls/upgrade_protect_scroll.webp',
    rarity: 'epic',
    shop: 'cash',
    buyCash: 79,
    bundleQty: 1,
    maxStack: 999,
  },
  upgrade_chance_scroll: {
    id: 'upgrade_chance_scroll',
    nameTh: 'ใบเพิ่มโอกาสในการตีบวก 1%',
    shortEffect: 'เพิ่มโอกาสตีบวกสำเร็จ +1% ต่อใบ ใช้ซ้อนได้หลายใบ (ไม่ดรอปมอนสเตอร์)',
    icon: '/ui/scrolls/upgrade_chance_scroll.webp',
    rarity: 'rare',
    shop: 'cash',
    buyCash: 19,
    bundleQty: 10,
    maxStack: 9999,
  },
  option_seal_scroll: {
    id: 'option_seal_scroll',
    nameTh: 'ใบกักออฟชั่น',
    shortEffect: 'กักออฟชั่นทั้งหมดจากอุปกรณ์แล้วย้ายไปใส่อุปกรณ์ระดับเดียวกัน (ไม่ดรอปมอนสเตอร์)',
    icon: '/ui/scrolls/option_seal_scroll.webp',
    rarity: 'legendary',
    shop: 'cash',
    buyCash: 199,
    bundleQty: 1,
    maxStack: 999,
  },
};

export const MAX_SAVED_LOCATIONS = 10;

export interface SavedLocationEntry {
  id: string;
  name: string;
  mapId: string;
  mapNameTh: string;
  x: number;
  y: number;
  z: number;
  savedAt: number;
}

export interface SealedOptionScrollEntry {
  id: string;
  sourceTier: ArmorSetTier;
  sourcePiece: GearPieceSlot;
  requiredLevel: number;
  sourceNameTh: string;
  options: GearSpecialOption[];
  sealedAt: number;
}

export function isUtilityScrollId(id: string): id is UtilityScrollId {
  return (UTILITY_SCROLL_IDS as readonly string[]).includes(id);
}

export function createEmptyUtilityScrollsRecord(): Record<UtilityScrollId, number> {
  return {
    option_reset_scroll: 0,
    stat_reset_scroll: 0,
    location_save_scroll: 0,
    location_warp_scroll: 0,
    upgrade_protect_scroll: 0,
    upgrade_chance_scroll: 0,
    option_seal_scroll: 0,
  };
}

export function sanitizeUtilityScrollsRecord(raw: unknown): Record<UtilityScrollId, number> {
  const out = createEmptyUtilityScrollsRecord();
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  for (const id of UTILITY_SCROLL_IDS) {
    const val = obj[id];
    const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : 0;
    out[id] = Math.max(0, Math.min(UTILITY_SCROLL_DEFS[id].maxStack, n));
  }
  return out;
}

export function sanitizeSavedLocations(raw: unknown): SavedLocationEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedLocationEntry[] = [];
  for (const item of raw) {
    if (out.length >= MAX_SAVED_LOCATIONS) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : '';
    const mapId = typeof obj.mapId === 'string' && obj.mapId.trim() ? obj.mapId.trim().slice(0, 64) : '';
    const mapNameTh =
      typeof obj.mapNameTh === 'string' && obj.mapNameTh.trim() ? obj.mapNameTh.trim().slice(0, 80) : mapId;
    const name =
      typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 48) : mapNameTh;
    const x = typeof obj.x === 'number' && Number.isFinite(obj.x) ? Math.round(obj.x * 100) / 100 : null;
    const y = typeof obj.y === 'number' && Number.isFinite(obj.y) ? Math.round(obj.y * 100) / 100 : 0;
    const z = typeof obj.z === 'number' && Number.isFinite(obj.z) ? Math.round(obj.z * 100) / 100 : null;
    const savedAt =
      typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt) && obj.savedAt > 0
        ? Math.round(obj.savedAt)
        : Date.now();
    if (!id || !mapId || x === null || z === null) continue;
    out.push({ id, name, mapId, mapNameTh, x, y, z, savedAt });
  }
  return out;
}

export function sanitizeSealedOptionScrolls(raw: unknown): SealedOptionScrollEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: SealedOptionScrollEntry[] = [];
  for (const item of raw) {
    if (out.length >= 60) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 80) : '';
    const sourceTier = typeof obj.sourceTier === 'string' && ARMOR_SET_ORDER.includes(obj.sourceTier as ArmorSetTier)
      ? (obj.sourceTier as ArmorSetTier)
      : null;
    const sourcePiece = typeof obj.sourcePiece === 'string' && GEAR_PIECE_ORDER.includes(obj.sourcePiece as GearPieceSlot)
      ? (obj.sourcePiece as GearPieceSlot)
      : null;
    const rawOpts = Array.isArray(obj.options) ? obj.options : [];
    const options = rawOpts.filter(
      (opt): opt is GearSpecialOption =>
        Boolean(opt) &&
        typeof opt === 'object' &&
        typeof (opt as GearSpecialOption).stat === 'string' &&
        typeof (opt as GearSpecialOption).value === 'number' &&
        Number.isFinite((opt as GearSpecialOption).value) &&
        typeof (opt as GearSpecialOption).rarity === 'string',
    ).map((opt) => ({ ...opt }));
    if (!id || !sourceTier || !sourcePiece || options.length === 0) continue;
    const requiredLevel = ARMOR_SET_DEFS[sourceTier].requiredLevel;
    const sourceNameTh =
      typeof obj.sourceNameTh === 'string' && obj.sourceNameTh.trim()
        ? obj.sourceNameTh.trim().slice(0, 80)
        : `อุปกรณ์ Lv.${requiredLevel}`;
    const sealedAt =
      typeof obj.sealedAt === 'number' && Number.isFinite(obj.sealedAt) && obj.sealedAt > 0
        ? Math.round(obj.sealedAt)
        : Date.now();
    out.push({ id, sourceTier, sourcePiece, requiredLevel, sourceNameTh, options, sealedAt });
  }
  return out;
}

export interface SavedClassBuffSlot {
  skillId: string;
  remainingSec: number;
  maxDurationSec: number;
  expiresAtMs?: number;
}

export interface SavedCashBuffSlot {
  remainingSec: number;
  maxDurationSec: number;
  expiresAtMs?: number;
}

export interface SavedActiveBuffsState {
  lv5?: SavedClassBuffSlot;
  lv45?: SavedClassBuffSlot;
  lv45CooldownSec?: number;
  lv45CooldownUntilMs?: number;
  cashPotions?: Partial<Record<CashPotionId, SavedCashBuffSlot>>;
}

function roundWholeSec(v: unknown, maxSec: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return 0;
  const rounded = Math.ceil(Math.min(maxSec, Math.max(0, v)));
  return rounded >= 1 ? rounded : 0;
}

const MAX_REASONABLE_EPOCH_MS = 4_102_444_800_000; // 2100-01-01T00:00:00Z

function normalizeExpiresAtMs(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > MAX_REASONABLE_EPOCH_MS) {
    return null;
  }
  return Math.round(v);
}

export function sanitizeSavedActiveBuffs(
  raw: unknown,
  characterClass: 'knight' | 'elf' | 'mage' | 'assassin',
  nowMs: number = Date.now(),
): SavedActiveBuffsState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const out: SavedActiveBuffsState = {};

  const expectedLv5Id = `${characterClass}_buff_5`;
  if (src.lv5 && typeof src.lv5 === 'object' && !Array.isArray(src.lv5)) {
    const lv5 = src.lv5 as Record<string, unknown>;
    const expMs = normalizeExpiresAtMs(lv5.expiresAtMs);
    const rem =
      expMs !== null
        ? roundWholeSec((expMs - nowMs) / 1000, 600)
        : roundWholeSec(lv5.remainingSec, 600);
    if (lv5.skillId === expectedLv5Id && rem > 0) {
      out.lv5 = {
        skillId: expectedLv5Id,
        remainingSec: rem,
        maxDurationSec: 600,
        ...(expMs !== null ? { expiresAtMs: Math.min(MAX_REASONABLE_EPOCH_MS, expMs) } : {}),
      };
    }
  }

  const expectedLv45Id = `${characterClass}_buff_45`;
  if (src.lv45 && typeof src.lv45 === 'object' && !Array.isArray(src.lv45)) {
    const lv45 = src.lv45 as Record<string, unknown>;
    const expMs = normalizeExpiresAtMs(lv45.expiresAtMs);
    const rem =
      expMs !== null
        ? roundWholeSec((expMs - nowMs) / 1000, 120)
        : roundWholeSec(lv45.remainingSec, 120);
    if (lv45.skillId === expectedLv45Id && rem > 0) {
      out.lv45 = {
        skillId: expectedLv45Id,
        remainingSec: rem,
        maxDurationSec: 120,
        ...(expMs !== null ? { expiresAtMs: Math.min(MAX_REASONABLE_EPOCH_MS, expMs) } : {}),
      };
    }
  }

  const cdUntilMs = normalizeExpiresAtMs(src.lv45CooldownUntilMs);
  const cdSec =
    cdUntilMs !== null
      ? roundWholeSec((cdUntilMs - nowMs) / 1000, 180)
      : roundWholeSec(src.lv45CooldownSec, 180);
  if (cdSec > 0) {
    out.lv45CooldownSec = cdSec;
    if (cdUntilMs !== null) {
      out.lv45CooldownUntilMs = Math.min(MAX_REASONABLE_EPOCH_MS, cdUntilMs);
    }
  }

  if (src.cashPotions && typeof src.cashPotions === 'object' && !Array.isArray(src.cashPotions)) {
    const rawCash = src.cashPotions as Record<string, unknown>;
    const cleanCash: Partial<Record<CashPotionId, SavedCashBuffSlot>> = {};
    let hasAnyCash = false;
    for (const id of CASH_POTION_IDS) {
      const entryRaw = rawCash[id];
      if (!entryRaw || typeof entryRaw !== 'object' || Array.isArray(entryRaw)) continue;
      const entry = entryRaw as Record<string, unknown>;
      const maxDur = CASH_POTION_DEFS[id].durationSec;
      const expMs = normalizeExpiresAtMs(entry.expiresAtMs);
      const rem =
        expMs !== null
          ? roundWholeSec((expMs - nowMs) / 1000, maxDur)
          : roundWholeSec(entry.remainingSec, maxDur);
      if (rem > 0) {
        cleanCash[id] = {
          remainingSec: rem,
          maxDurationSec: maxDur,
          ...(expMs !== null ? { expiresAtMs: Math.min(MAX_REASONABLE_EPOCH_MS, expMs) } : {}),
        };
        hasAnyCash = true;
      }
    }
    if (hasAnyCash) {
      out.cashPotions = cleanCash;
    }
  }

  return out;
}

export function getActiveBuffsSignature(buffs: SavedActiveBuffsState | undefined): string {
  if (!buffs) return '';
  const parts: string[] = [];
  if (buffs.lv5) parts.push(`lv5:${buffs.lv5.skillId}:${buffs.lv5.expiresAtMs ?? buffs.lv5.remainingSec}`);
  if (buffs.lv45) parts.push(`lv45:${buffs.lv45.skillId}:${buffs.lv45.expiresAtMs ?? buffs.lv45.remainingSec}`);
  if (buffs.lv45CooldownSec && buffs.lv45CooldownSec > 0) {
    parts.push(`cd45:${buffs.lv45CooldownUntilMs ?? buffs.lv45CooldownSec}`);
  }
  if (buffs.cashPotions) {
    for (const id of CASH_POTION_IDS) {
      const c = buffs.cashPotions[id];
      if (c && c.remainingSec > 0) {
        parts.push(`${id}:${c.expiresAtMs ?? c.remainingSec}`);
      }
    }
  }
  return parts.join('|');
}

export type BagItemId =
  | 'hp_potion'
  | 'exp_potion'
  | 'divine_elixir'
  | 'warp_scroll'
  | 'transform_scroll'
  | 'dungeon_ticket'
  | 'ancient_key'
  | 'mana_shard'
  | 'magic_scroll'
  | 'beast_trophy'
  | 'boss_core'
  | 'crystal_seal'
  | 'upgrade_stone_normal'
  | 'upgrade_stone_high'
  | 'upgrade_stone_super'
  | 'mining_gloves'
  | 'knight_helm'
  | 'silver_plate_armor'
  | 'knight_gauntlets'
  | 'knight_greaves'
  | 'lion_ring'
  | 'aether_pendant'
  | 'knight_sword_set'
  | 'celestial_bow'
  | 'mystic_orb'
  | CashPotionId
  | UtilityScrollId
  | 'sealed_option_scroll'
  | FullSetBagItemId
  | GearPieceItemId;

export type BagItemCategory = 'equipment' | 'consumable' | 'material' | 'quest';

export interface BagItemDef {
  id: BagItemId;
  nameTh: string;
  category: BagItemCategory;
  shortEffect: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  buyGold?: number;
  buyCash?: number;
  sellGold?: number;
  expValue?: number;
  setTier?: ArmorSetTier;
  pieceSlot?: GearPieceSlot;
}

export interface InventoryState {
  gold: number;
  cash: number;
  cashPotions: Record<CashPotionId, number>;
  hpPotions: number;
  expPotions: number;
  divineElixirs: number;
  warpScrolls: number;
  transformScrolls: number;
  dungeonTickets: number;
  manaShards: number;
  ancientKeys: number;
  magicScrolls: number;
  beastTrophies: number;
  bossCores: number;
  crystalSeals: number;
  upgradeStonesNormal: number;
  upgradeStonesHigh: number;
  upgradeStonesSuper: number;
  miningGloves: number;
  miningGloveDurability: number;
  setCounts: Record<ArmorSetTier, number>;
  pieceCounts: GearPieceCounts;
  gearUpgradeLevels: GearUpgradeLevels;
  gearSpecialOptions?: GearSpecialOptionsMap;
  gearItems?: GearPieceInstance[];
  equippedGearIds?: EquippedGearIdsMap;
  utilityScrolls?: Record<UtilityScrollId, number>;
  savedLocations?: SavedLocationEntry[];
  sealedOptionScrolls?: SealedOptionScrollEntry[];
}

const INITIAL_GEAR = createInitialGearItems('knight');

export const DEFAULT_INVENTORY: InventoryState = {
  gold: 420,
  cash: 0,
  cashPotions: createEmptyCashPotionsRecord(),
  hpPotions: 5,
  expPotions: 1,
  divineElixirs: 2,
  warpScrolls: 3,
  transformScrolls: 5,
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
  setCounts: {
    lv1: 1,
    lv10: 0,
    lv20: 0,
    lv30: 0,
    lv40: 0,
    lv50: 0,
    lv75: 0,
  },
  pieceCounts: createInitialPieceCounts(1),
  gearUpgradeLevels: createInitialUpgradeLevels(),
  gearSpecialOptions: {},
  gearItems: INITIAL_GEAR.gearItems,
  equippedGearIds: INITIAL_GEAR.equippedGearIds,
  utilityScrolls: createEmptyUtilityScrollsRecord(),
  savedLocations: [],
  sealedOptionScrolls: [],
};

export const PIECE_SLOT_LABEL_TH: Record<GearPieceSlot, string> = {
  helm: 'หมวกเกราะ',
  armor: 'เสื้อเกราะ',
  arms: 'ปลอกแขน/ถุงมือ',
  boots: 'รองเท้า/สนับแข้ง',
  ring: 'แหวน',
  neck: 'สร้อยคอ',
  sword: 'ดาบคู่',
  bow: 'คันธนู',
  orb: 'คฑาเวท',
  dagger: 'กริชคู่',
};

export const SET_PIECE_NAMES_TH: Record<ArmorSetTier, Record<GearPieceSlot, string>> = {
  lv1: {
    helm: 'หมวกเหล็กฝึกหัด (Lv.1)',
    armor: 'เสื้อเกราะนักรบฝึกหัด (Lv.1)',
    arms: 'ถุงมือหนังฝึกหัด (Lv.1)',
    boots: 'รองเท้าหนังฝึกหัด (Lv.1)',
    ring: 'แหวนอัศวินฝึกหัด (Lv.1)',
    neck: 'สร้อยคริสตัลฝึกหัด (Lv.1)',
    sword: 'ดาบคู่ฝึกหัด (Lv.1)',
    bow: 'ธนูไม้ฝึกหัด (Lv.1)',
    orb: 'คฑาเวทฝึกหัด (Lv.1)',
    dagger: 'กริชคู่เงาฝึกหัด (Lv.1)',
  },
  lv10: {
    helm: 'หมวกเหล็กกล้ารุ่งอรุณ (Lv.10)',
    armor: 'เกราะเหล็กกล้ารุ่งอรุณ (Lv.10)',
    arms: 'ถุงมือเหล็กกล้า (Lv.10)',
    boots: 'สนับแข้งเหล็กกล้า (Lv.10)',
    ring: 'แหวนรุ่งอรุณ (Lv.10)',
    neck: 'สร้อยรุ่งอรุณ (Lv.10)',
    sword: 'ดาบคู่เหล็กกล้า (Lv.10)',
    bow: 'ธนูเหล็กกล้า (Lv.10)',
    orb: 'คฑาสายฟ้ารุ่งอรุณ (Lv.10)',
    dagger: 'กริชคู่เหล็กทมิฬ (Lv.10)',
  },
  lv20: {
    helm: 'หมวกองครักษ์ราชันย์ (Lv.20)',
    armor: 'เกราะองครักษ์ราชันย์ (Lv.20)',
    arms: 'ปลอกแขนราชันย์ (Lv.20)',
    boots: 'สนับแข้งราชันย์ (Lv.20)',
    ring: 'แหวนราชันย์ (Lv.20)',
    neck: 'สร้อยราชันย์ (Lv.20)',
    sword: 'ดาบคู่องครักษ์ราชันย์ (Lv.20)',
    bow: 'ธนูทองคำราชันย์ (Lv.20)',
    orb: 'คฑาเวทอเวจีราชันย์ (Lv.20)',
    dagger: 'กริชคู่เขี้ยวโลหิต (Lv.20)',
  },
  lv30: {
    helm: 'หมวกขุนพลปีกแสง (Lv.30)',
    armor: 'เกราะขุนพลปีกแสง (Lv.30)',
    arms: 'ปลอกแขนปีกแสง (Lv.30)',
    boots: 'รองเท้าเกราะปีกแสง (Lv.30)',
    ring: 'แหวนขุนพลปีกแสง (Lv.30)',
    neck: 'สร้อยขุนพลปีกแสง (Lv.30)',
    sword: 'ดาบคู่ปีกแสง (Lv.30)',
    bow: 'ธนูปีกแสง (Lv.30)',
    orb: 'คฑาพายุอัสนี (Lv.30)',
    dagger: 'กริชคู่หมาป่าจันทรา (Lv.30)',
  },
  lv40: {
    helm: 'หมวกมหาอัศวินสวรรค์ (Lv.40)',
    armor: 'เกราะมหาอัศวินสวรรค์ (Lv.40)',
    arms: 'ปลอกแขนสวรรค์ (Lv.40)',
    boots: 'สนับแข้งสวรรค์ (Lv.40)',
    ring: 'แหวนมหาอัศวิน (Lv.40)',
    neck: 'สร้อยมหาอัศวิน (Lv.40)',
    sword: 'ดาบคู่ศักดิ์สิทธิ์สวรรค์ (Lv.40)',
    bow: 'ธนูเทพสวรรค์ (Lv.40)',
    orb: 'คฑาจักรพรรดิดารา (Lv.40)',
    dagger: 'กริชคู่สุริยุปราคา (Lv.40)',
  },
  lv50: {
    helm: 'มงกุฎเทพเซราฟิม (Lv.50)',
    armor: 'เกราะปีกเซราฟิมนิรันดร์ (Lv.50)',
    arms: 'ปลอกแขนเซราฟิม (Lv.50)',
    boots: 'สนับแข้งเซราฟิม (Lv.50)',
    ring: 'แหวนจักรพรรดิเซราฟิม (Lv.50)',
    neck: 'สร้อยดาราเซราฟิม (Lv.50)',
    sword: 'มหาดาบคู่เซราฟิมนิรันดร์ (Lv.50)',
    bow: 'มหาธนูเซราฟิมนิรันดร์ (Lv.50)',
    orb: 'มหาคฑาเซราฟิมนิรันดร์ (Lv.50)',
    dagger: 'มหากริชคู่ราชันย์เงา (Lv.50)',
  },
  lv75: {
    helm: 'มงกุฎนิรันดร์ทมิฬทอง (Lv.75)',
    armor: 'เกราะราชันย์จักรวาลนิรันดร์ (Lv.75)',
    arms: 'ปลอกแขนจักรวาล (Lv.75)',
    boots: 'สนับแข้งจักรวาล (Lv.75)',
    ring: 'แหวนราชันย์จักรวาล (Lv.75)',
    neck: 'สร้อยสุริยันจักรวาล (Lv.75)',
    sword: 'มหาดาบปีกสุริยันศักดิ์สิทธิ์ (Lv.75)',
    bow: 'มหาธนูปีกมรกตนิรันดร์ (Lv.75)',
    orb: 'มหาคฑาคริสตัลดาราจักรวาล (Lv.75)',
    dagger: 'มหากริชปีกมังกรโลหิต (Lv.75)',
  },
};

export function makeGearPieceItemId(tier: ArmorSetTier, piece: GearPieceSlot): GearPieceItemId {
  return `gear_${tier}_${piece}`;
}

export function makeFullSetBagItemId(tier: ArmorSetTier): FullSetBagItemId {
  return `set_${tier}` as FullSetBagItemId;
}

export function parseGearPieceItemId(
  itemId: string,
): { tier: ArmorSetTier; piece: GearPieceSlot } | null {
  if (!itemId.startsWith('gear_')) return null;
  const parts = itemId.split('_');
  if (parts.length !== 3) return null;
  const tier = parts[1];
  const piece = parts[2] as GearPieceSlot;
  if (!ARMOR_SET_ORDER.includes(tier as ArmorSetTier)) return null;
  if (!GEAR_PIECE_ORDER.includes(piece)) return null;
  return { tier: tier as ArmorSetTier, piece };
}

export function getSetPieceIconPath(tier: ArmorSetTier, piece: SetPieceKey): string {
  if (tier === 'lv75') {
    if (piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger') {
      return resolveAssetUrl(`/ui/sets/kings2_${piece}.webp`);
    }
    if (piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots') {
      return resolveAssetUrl(`/ui/sets/lv50_${piece}.webp`);
    }
    return resolveAssetUrl(`/ui/sets/kings2_${piece}.webp`);
  }
  const lvNum = tier.replace('lv', '');
  if (piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots') {
    return resolveAssetUrl(`/ui/sets/lv${lvNum}_${piece}.webp`);
  }
  const legacyPrefix =
    tier === 'lv1' || tier === 'lv10'
      ? 'starter'
      : tier === 'lv20' || tier === 'lv30'
        ? 'kings1'
        : 'kings2';
  return resolveAssetUrl(`/ui/sets/${legacyPrefix}_${piece}.webp`);
}

const RARITY_BY_TIER: Record<ArmorSetTier, 'common' | 'rare' | 'epic' | 'legendary'> = {
  lv1: 'common',
  lv10: 'rare',
  lv20: 'rare',
  lv30: 'epic',
  lv40: 'epic',
  lv50: 'legendary',
  lv75: 'legendary',
};

const BUY_PIECE_GOLD_BY_TIER: Partial<Record<ArmorSetTier, Record<GearPieceSlot, number>>> = {
  lv1: { helm: 120, armor: 180, arms: 110, boots: 120, ring: 140, neck: 150, sword: 160, bow: 160, orb: 160, dagger: 160 },
  lv10: { helm: 360, armor: 540, arms: 320, boots: 350, ring: 420, neck: 440, sword: 480, bow: 480, orb: 480, dagger: 480 },
  lv20: { helm: 850, armor: 1280, arms: 760, boots: 820, ring: 960, neck: 1020, sword: 1150, bow: 1150, orb: 1150, dagger: 1150 },
  lv30: { helm: 1950, armor: 2800, arms: 1750, boots: 1880, ring: 2200, neck: 2350, sword: 2600, bow: 2600, orb: 2600, dagger: 2600 },
};

const SELL_PIECE_GOLD_BY_TIER: Record<ArmorSetTier, number> = {
  lv1: 28,
  lv10: 75,
  lv20: 190,
  lv30: 420,
  lv40: 920,
  lv50: 2100,
  lv75: 4800,
};

const PIECE_EFFECT_TH: Record<GearPieceSlot, string> = {
  helm: 'เพิ่มพลังป้องกัน, HP สูงสุด และหลบหลีกส่วนหัว',
  armor: 'เกราะหลัก เพิ่มพลังชีวิต HP, ป้องกันสูงมาก และหลบหลีก (ออร่า +15 เฉพาะเสื้อ/แขน/ขา)',
  arms: 'เสริมพลังป้องกัน, HP และหลบหลีกส่วนแขน (ออร่า +15 แยกชิ้นส่วน)',
  boots: 'เสริม HP, พลังป้องกัน และหลบหลีกช่วงล่าง (ออร่า +15 แยกชิ้นส่วน)',
  ring: 'เพิ่มพลังโจมตีกายภาพ/เวท, คริติคอล และแม่นยำ (50% ของอาวุธ)',
  neck: 'เพิ่มพลังโจมตีกายภาพ/เวท, คริติคอล และแม่นยำ (50% ของอาวุธ)',
  sword: 'เพิ่มพลังโจมตีกายภาพและแม่นยำสายดาบคู่ (อาวุธประจำอาชีพ Royal Knight)',
  bow: 'เพิ่มพลังโจมตีกายภาพและแม่นยำสายธนู (อาวุธประจำอาชีพ Elf Archer)',
  orb: 'เพิ่มพลังโจมตีเวทและแม่นยำ (อาวุธประจำอาชีพ Mage)',
  dagger: 'เพิ่มพลังโจมตีกายภาพ, คริติคอล และแม่นยำ (อาวุธประจำอาชีพ Assassin)',
};

const GENERATED_PIECE_DEFS: Record<GearPieceItemId, BagItemDef> = {} as Record<GearPieceItemId, BagItemDef>;
for (const tier of ARMOR_SET_ORDER) {
  const setDef = ARMOR_SET_DEFS[tier];
  for (const piece of GEAR_PIECE_ORDER) {
    const id = makeGearPieceItemId(tier, piece);
    GENERATED_PIECE_DEFS[id] = {
      id,
      nameTh: SET_PIECE_NAMES_TH[tier][piece],
      category: 'equipment',
      shortEffect: `${PIECE_EFFECT_TH[piece]} (กำหนด Lv.${setDef.requiredLevel}+)`,
      rarity: RARITY_BY_TIER[tier],
      buyGold: BUY_PIECE_GOLD_BY_TIER[tier]?.[piece],
      sellGold: SELL_PIECE_GOLD_BY_TIER[tier],
      setTier: tier,
      pieceSlot: piece,
    };
  }
}

export const SHOP_EQUIPMENT_TIERS: readonly ArmorSetTier[] = ['lv1', 'lv10', 'lv20', 'lv30'];

export const BAG_ITEM_DEFS: Record<BagItemId, BagItemDef> = {
  hp_potion: {
    id: 'hp_potion',
    nameTh: 'ยาฟื้นพลัง HP',
    category: 'consumable',
    shortEffect: 'ค่อยๆ ฟื้นฟู HP 20% นาน 5 วิ (คูลดาวน์ 5 วิ · กด [H] หรือแตะ)',
    rarity: 'common',
    buyGold: 35,
    sellGold: 10,
  },
  exp_potion: {
    id: 'exp_potion',
    nameTh: 'น้ำยาเพิ่ม EXP',
    category: 'consumable',
    shortEffect: 'กดใช้รับค่าประสบการณ์ +180 EXP ทันที',
    rarity: 'rare',
    sellGold: 45,
    expValue: 180,
  },
  divine_elixir: {
    id: 'divine_elixir',
    nameTh: 'ฟื้นฟูเซราฟิมสวรรค์',
    category: 'consumable',
    shortEffect: 'ค่อยๆ ฟื้นฟู HP 50% นาน 3 วิ (คูลดาวน์ 10 วิ · กด [G] หรือแตะ)',
    rarity: 'epic',
    buyGold: 140,
    sellGold: 55,
  },
  warp_scroll: {
    id: 'warp_scroll',
    nameTh: 'ใบวาร์ปกลับหมู่บ้าน',
    category: 'consumable',
    shortEffect: 'วาร์ปกลับสู่หมู่บ้านสเตมิน่าทันทีจากทุกแผนที่',
    rarity: 'rare',
    buyGold: 80,
    sellGold: 20,
  },
  transform_scroll: {
    id: 'transform_scroll',
    nameTh: 'ใบคัมภีร์แปลงร่าง',
    category: 'consumable',
    shortEffect: 'ใช้แปลงร่างนาน 2 นาที (กดใช้หรือปุ่มแปลงร่าง)',
    rarity: 'epic',
    buyGold: 3000,
    sellGold: 750,
  },
  dungeon_ticket: {
    id: 'dungeon_ticket',
    nameTh: 'ใบดัน (LV30+)',
    category: 'consumable',
    shortEffect: 'ใช้เข้าดันเจี้ยนบัลลังก์จอมมาร 1 ครั้ง (สำหรับ Lv.30 ขึ้นไป)',
    rarity: 'epic',
    buyGold: 10000,
    sellGold: 2500,
  },
  ancient_key: {
    id: 'ancient_key',
    nameTh: 'กุญแจไขพลัง',
    category: 'quest',
    shortEffect: 'ใช้ไขพลังออฟชั่นอุปกรณ์ +13 ขึ้นไปที่ช่างตีเหล็ก (+10,000 G · ซื้อได้ที่ร้านค้า NPC)',
    rarity: 'epic',
    buyGold: 2500,
    sellGold: 625,
  },
  mana_shard: {
    id: 'mana_shard',
    nameTh: 'ผลึกอัญมณีเวทมนตร์',
    category: 'material',
    shortEffect: 'กดใช้ดูดซับพลังเวท (+60 EXP) หรือขายแลกทอง',
    rarity: 'rare',
    sellGold: 25,
    expValue: 60,
  },
  magic_scroll: {
    id: 'magic_scroll',
    nameTh: 'คำภีวาป',
    category: 'consumable',
    shortEffect: 'กดใช้เพื่อเปิดหน้าต่างเลือกจุดวาปทั้งหมดในเกม (ใช้ 1 ใบต่อครั้ง)',
    rarity: 'epic',
    buyGold: 1000,
    sellGold: 250,
  },
  beast_trophy: {
    id: 'beast_trophy',
    nameTh: 'เขี้ยวอสูร',
    category: 'quest',
    shortEffect: 'วัตถุดิบจากมอนสเตอร์ ขายในร้านค้าได้ 18 ทอง',
    rarity: 'common',
    sellGold: 18,
  },
  boss_core: {
    id: 'boss_core',
    nameTh: 'แก่นวิญญาณบอส',
    category: 'quest',
    shortEffect: 'กดใช้รับ +240 EXP หรือขายแลก 150 ทอง',
    rarity: 'legendary',
    sellGold: 150,
    expValue: 240,
  },
  crystal_seal: {
    id: 'crystal_seal',
    nameTh: 'ผนึกคริสตั้น',
    category: 'material',
    shortEffect: 'แร่สกัดจากคริสตั้น ใช้หลอมหินตีบวกที่ช่างตีเหล็ก (หน้าบ้าน)',
    rarity: 'rare',
  },
  upgrade_stone_normal: {
    id: 'upgrade_stone_normal',
    nameTh: 'หินตีบวกธรรมดา',
    category: 'material',
    shortEffect: 'ใช้ตีบวกอุปกรณ์ +1 ถึง +15 (แลก 50 ผนึกคริสตั้น / 1 เม็ด)',
    rarity: 'rare',
  },
  upgrade_stone_high: {
    id: 'upgrade_stone_high',
    nameTh: 'หินสกัดระดับสูง',
    category: 'material',
    shortEffect: 'เพิ่มโอกาสตีบวกสำเร็จจากหินธรรมดา +30% (ไม่ป้องกันลดระดับ/เสียหาย)',
    rarity: 'epic',
  },
  upgrade_stone_super: {
    id: 'upgrade_stone_super',
    nameTh: 'หินซุปเปอร์',
    category: 'material',
    shortEffect: 'ดรอปเฉพาะบอสแมพ/บอสดัน โอกาส 0.01% · ตีบวกติด 100%',
    rarity: 'legendary',
  },
  mining_gloves: {
    id: 'mining_gloves',
    nameTh: 'ถุงมือขุดแร่ (100 ครั้ง)',
    category: 'material',
    shortEffect: 'ลดเวลาขุดแร่ผนึกคริสตั้นจาก 5 วิ เหลือ 3 วิ (ใช้ครบ 100 ครั้งพังอัตโนมัติ)',
    rarity: 'rare',
    buyGold: 180,
    sellGold: 45,
  },
  knight_helm: {
    id: 'knight_helm',
    nameTh: 'หมวกเกราะอัศวิน',
    category: 'equipment',
    shortEffect: 'สวมใส่ป้องกันศีรษะ เพิ่ม HP & DEF ตามเซ็ตที่เลือก',
    rarity: 'rare',
  },
  silver_plate_armor: {
    id: 'silver_plate_armor',
    nameTh: 'เสื้อเกราะอัศวิน',
    category: 'equipment',
    shortEffect: 'สวมใส่เกราะลำตัวหลักของอัศวิน',
    rarity: 'epic',
  },
  knight_gauntlets: {
    id: 'knight_gauntlets',
    nameTh: 'ปลอกแขนและถุงมือเกราะ',
    category: 'equipment',
    shortEffect: 'สวมใส่ป้องกันแขนและเพิ่มแรงฟัน/ง้างธนู',
    rarity: 'rare',
  },
  knight_greaves: {
    id: 'knight_greaves',
    nameTh: 'สนับแข้งและรองเท้าเกราะ',
    category: 'equipment',
    shortEffect: 'สวมใส่เสริมพลังช่วงล่างและความคล่องตัว',
    rarity: 'rare',
  },
  lion_ring: {
    id: 'lion_ring',
    nameTh: 'แหวนตราอัศวิน',
    category: 'equipment',
    shortEffect: 'เพิ่มอัตราคริติคอลและพลังโจมตี',
    rarity: 'epic',
  },
  aether_pendant: {
    id: 'aether_pendant',
    nameTh: 'สร้อยเอเธอร์ศักดิ์สิทธิ์',
    category: 'equipment',
    shortEffect: 'เพิ่มพลังโจมตีและโอกาสคริติคอล (ยิ่งตีบวกสูงพลังยิ่งเพิ่ม)',
    rarity: 'epic',
  },
  knight_sword_set: {
    id: 'knight_sword_set',
    nameTh: 'ดาบคู่พิทักษ์อัศวิน',
    category: 'equipment',
    shortEffect: 'สลับถือดาบคู่ (โจมตีประชิด +9% ATK)',
    rarity: 'rare',
  },
  celestial_bow: {
    id: 'celestial_bow',
    nameTh: 'คันธนูอัศวิน',
    category: 'equipment',
    shortEffect: 'สลับถือธนู (ยิงไกล +5% ATK)',
    rarity: 'rare',
  },
  mystic_orb: {
    id: 'mystic_orb',
    nameTh: 'คฑาเวทอเวจี',
    category: 'equipment',
    shortEffect: 'ถือคฑาเวท (โจมตีเวท +8% ATK)',
    rarity: 'rare',
  },
  set_lv1: {
    id: 'set_lv1',
    nameTh: 'เซ็ตชุดอัศวินฝึกหัด (Lv.1)',
    category: 'equipment',
    shortEffect: 'Lv.1+ · กดใส่ครบเซ็ต setlv1 (+65 HP, +7 DEF, ATK x1.06)',
    rarity: 'common',
    buyGold: 620,
    sellGold: 120,
    setTier: 'lv1',
  },
  set_lv10: {
    id: 'set_lv10',
    nameTh: 'เซ็ตเหล็กกล้ารุ่งอรุณ (Lv.10)',
    category: 'equipment',
    shortEffect: 'Lv.10+ · กดใส่ครบเซ็ต setlv10 (+155 HP, +16 DEF, ATK x1.14)',
    rarity: 'rare',
    buyGold: 1950,
    sellGold: 360,
    setTier: 'lv10',
  },
  set_lv20: {
    id: 'set_lv20',
    nameTh: 'เซ็ตองครักษ์ราชันย์ (Lv.20)',
    category: 'equipment',
    shortEffect: 'Lv.20+ · กดใส่ครบเซ็ต setlv20 (+285 HP, +28 DEF, ATK x1.24)',
    rarity: 'rare',
    buyGold: 4600,
    sellGold: 850,
    setTier: 'lv20',
  },
  set_lv30: {
    id: 'set_lv30',
    nameTh: 'เซ็ตขุนพลปีกแสง (Lv.30)',
    category: 'equipment',
    shortEffect: 'Lv.30+ · กดใส่ครบเซ็ต setlv30 (+445 HP, +44 DEF, ATK x1.35)',
    rarity: 'epic',
    buyGold: 10500,
    sellGold: 1850,
    setTier: 'lv30',
  },
  set_lv40: {
    id: 'set_lv40',
    nameTh: 'เซ็ตมหาอัศวินสวรรค์ (Lv.40)',
    category: 'equipment',
    shortEffect: 'Lv.40+ · กดใส่ครบเซ็ต setlv40 (+660 HP, +64 DEF, ATK x1.50)',
    rarity: 'epic',
    sellGold: 4200,
    setTier: 'lv40',
  },
  set_lv50: {
    id: 'set_lv50',
    nameTh: 'เซ็ตเทพเซราฟิมนิรันดร์ (Lv.50)',
    category: 'equipment',
    shortEffect: 'Lv.50+ · กดใส่ครบเซ็ต setlv50 (+940 HP, +90 DEF, ATK x1.68)',
    rarity: 'legendary',
    sellGold: 9500,
    setTier: 'lv50',
  },
  set_lv75: {
    id: 'set_lv75',
    nameTh: 'เซ็ตราชันย์จักรวาลนิรันดร์ (Lv.75)',
    category: 'equipment',
    shortEffect: 'Lv.75+ · กดใส่ครบเซ็ตจักรวาล (+1380 HP, +132 DEF, ATK x1.92)',
    rarity: 'legendary',
    sellGold: 22000,
    setTier: 'lv75',
  },
  ...(Object.fromEntries(
    CASH_POTION_IDS.map((id) => {
      const p = CASH_POTION_DEFS[id];
      return [
        id,
        {
          id,
          nameTh: p.nameTh,
          category: 'consumable',
          shortEffect: `${p.effectTh} · ซื้อได้ที่ร้านค้า Cash เท่านั้น`,
          rarity: p.rarity,
          buyCash: p.unitCash,
        } satisfies BagItemDef,
      ];
    }),
  ) as Record<CashPotionId, BagItemDef>),
  ...(Object.fromEntries(
    UTILITY_SCROLL_IDS.map((id) => {
      const s = UTILITY_SCROLL_DEFS[id];
      return [
        id,
        {
          id,
          nameTh: s.nameTh,
          category: 'consumable',
          shortEffect: s.shortEffect,
          rarity: s.rarity,
          ...(s.buyGold !== undefined ? { buyGold: s.buyGold } : {}),
          ...(s.buyCash !== undefined ? { buyCash: s.buyCash } : {}),
        } satisfies BagItemDef,
      ];
    }),
  ) as Record<UtilityScrollId, BagItemDef>),
  sealed_option_scroll: {
    id: 'sealed_option_scroll',
    nameTh: 'ใบกักออฟชั่น (บรรจุแล้ว)',
    category: 'consumable',
    shortEffect: 'คลิกใช้งานเพื่อใส่ออฟชั่นที่กักไว้ลงในอุปกรณ์ระดับเดียวกัน',
    rarity: 'legendary',
  },
  ...GENERATED_PIECE_DEFS,
};

export interface BagGridEntry {
  slotIndex: number;
  itemId: BagItemId;
  count: number;
  equipped: boolean;
  gearUid?: string;
  upgradeLevel?: number;
  specialOptions?: GearSpecialOption[];
  expiresAt?: number;
  sealedScrollId?: string;
  sealedLevel?: number;
}

export const MAX_BAG_SLOTS = 200;

export type BagSortMode = 'default' | 'power_desc';

export function buildBagGridEntries(
  inv: InventoryState,
  _weaponMode: WeaponMode,
  _armorEquipped: boolean,
  _equippedSet: ArmorSetTier = 'lv1',
  equippedGear?: EquippedGearMap,
  sortMode: BagSortMode = 'default',
): BagGridEntry[] {
  const list: Omit<BagGridEntry, 'slotIndex'>[] = [];

  if (inv.hpPotions > 0) list.push({ itemId: 'hp_potion', count: inv.hpPotions, equipped: false });
  if (inv.warpScrolls > 0) list.push({ itemId: 'warp_scroll', count: inv.warpScrolls, equipped: false });
  if (inv.transformScrolls > 0) list.push({ itemId: 'transform_scroll', count: inv.transformScrolls, equipped: false });
  if (inv.dungeonTickets > 0) list.push({ itemId: 'dungeon_ticket', count: inv.dungeonTickets, equipped: false });
  if (inv.divineElixirs > 0) list.push({ itemId: 'divine_elixir', count: inv.divineElixirs, equipped: false });
  if (inv.expPotions > 0) list.push({ itemId: 'exp_potion', count: inv.expPotions, equipped: false });
  if (inv.cashPotions) {
    for (const id of CASH_POTION_IDS) {
      const c = inv.cashPotions[id] ?? 0;
      if (c > 0) list.push({ itemId: id, count: c, equipped: false });
    }
  }
  if (inv.utilityScrolls) {
    for (const id of UTILITY_SCROLL_IDS) {
      const c = inv.utilityScrolls[id] ?? 0;
      if (c > 0) list.push({ itemId: id, count: c, equipped: false });
    }
  }
  if (inv.sealedOptionScrolls && inv.sealedOptionScrolls.length > 0) {
    for (const sealed of inv.sealedOptionScrolls) {
      list.push({
        itemId: 'sealed_option_scroll',
        count: 1,
        equipped: false,
        sealedScrollId: sealed.id,
        sealedLevel: sealed.requiredLevel,
        specialOptions: sealed.options,
      });
    }
  }
  if (inv.ancientKeys > 0) list.push({ itemId: 'ancient_key', count: inv.ancientKeys, equipped: false });
  if (inv.magicScrolls > 0) list.push({ itemId: 'magic_scroll', count: inv.magicScrolls, equipped: false });
  if (inv.manaShards > 0) list.push({ itemId: 'mana_shard', count: inv.manaShards, equipped: false });
  if (inv.beastTrophies > 0) list.push({ itemId: 'beast_trophy', count: inv.beastTrophies, equipped: false });
  if (inv.bossCores > 0) list.push({ itemId: 'boss_core', count: inv.bossCores, equipped: false });

  if (inv.crystalSeals > 0) list.push({ itemId: 'crystal_seal', count: inv.crystalSeals, equipped: false });
  if (inv.upgradeStonesNormal > 0) list.push({ itemId: 'upgrade_stone_normal', count: inv.upgradeStonesNormal, equipped: false });
  if (inv.upgradeStonesHigh > 0) list.push({ itemId: 'upgrade_stone_high', count: inv.upgradeStonesHigh, equipped: false });
  if (inv.upgradeStonesSuper > 0) list.push({ itemId: 'upgrade_stone_super', count: inv.upgradeStonesSuper, equipped: false });
  const totalGloves = inv.miningGloves + (inv.miningGloveDurability > 0 ? 1 : 0);
  if (totalGloves > 0) {
    list.push({ itemId: 'mining_gloves', count: totalGloves, equipped: inv.miningGloveDurability > 0 });
  }

  // Individual gear pieces owned (1:1 per piece, keeping each piece's own upgradeLevel & specialOptions)
  const tiersHighToLow: ArmorSetTier[] = [...ARMOR_SET_ORDER].reverse();
  if (inv.gearItems && inv.gearItems.length > 0) {
    const now = Date.now();
    for (const tier of tiersHighToLow) {
      for (const piece of GEAR_PIECE_ORDER) {
        const matches = inv.gearItems
          .filter((item) => item.tier === tier && item.piece === piece && item.count > 0 && !isGearItemExpired(item, now))
          .sort((a, b) => {
            const aEq = inv.equippedGearIds?.[piece] === a.id ? 1 : 0;
            const bEq = inv.equippedGearIds?.[piece] === b.id ? 1 : 0;
            if (bEq !== aEq) return bEq - aEq;
            if (b.upgradeLevel !== a.upgradeLevel) return b.upgradeLevel - a.upgradeLevel;
            return scoreSpecialOptions(b.specialOptions) - scoreSpecialOptions(a.specialOptions);
          });
        for (const item of matches) {
          const isEq = inv.equippedGearIds?.[piece] === item.id;
          for (let i = 0; i < item.count; i++) {
            list.push({
              itemId: makeGearPieceItemId(tier, piece),
              count: 1,
              equipped: isEq && i === 0,
              gearUid: item.id,
              upgradeLevel: item.upgradeLevel,
              ...(item.specialOptions && item.specialOptions.length > 0
                ? { specialOptions: item.specialOptions }
                : {}),
              ...(typeof item.expiresAt === 'number' && item.expiresAt > 0
                ? { expiresAt: item.expiresAt }
                : {}),
            });
          }
        }
      }
    }
  } else {
    for (const tier of tiersHighToLow) {
      const counts = inv.pieceCounts?.[tier];
      if (!counts) continue;
      for (const piece of GEAR_PIECE_ORDER) {
        const cnt = counts[piece] ?? 0;
        if (cnt > 0) {
          const isEquipped = equippedGear ? equippedGear[piece] === tier : false;
          for (let i = 0; i < cnt; i++) {
            list.push({
              itemId: makeGearPieceItemId(tier, piece),
              count: 1,
              equipped: isEquipped && i === 0,
              upgradeLevel: inv.gearUpgradeLevels?.[tier]?.[piece] ?? 0,
            });
          }
        }
      }
    }
  }

  const finalEntries = [...list].sort((a, b) => {
    // Equipped items always stay at the very top of the bag
    if (a.equipped !== b.equipped) return a.equipped ? -1 : 1;

    if (sortMode === 'power_desc') {
      const ap = parseGearPieceItemId(a.itemId);
      const bp = parseGearPieceItemId(b.itemId);
      if (ap && !bp) return -1;
      if (!ap && bp) return 1;
      if (ap && bp) {
        const aUpg = a.upgradeLevel ?? inv.gearUpgradeLevels?.[ap.tier]?.[ap.piece] ?? 0;
        const bUpg = b.upgradeLevel ?? inv.gearUpgradeLevels?.[bp.tier]?.[bp.piece] ?? 0;
        const aOpts = a.specialOptions ?? (!inv.gearItems ? inv.gearSpecialOptions?.[makeSpecialOptionKey(ap.tier, ap.piece)] : undefined);
        const bOpts = b.specialOptions ?? (!inv.gearItems ? inv.gearSpecialOptions?.[makeSpecialOptionKey(bp.tier, bp.piece)] : undefined);
        const aScore = computeGearPiecePowerScore(ap.tier, ap.piece, aUpg, aOpts);
        const bScore = computeGearPiecePowerScore(bp.tier, bp.piece, bUpg, bOpts);
        if (bScore !== aScore) return bScore - aScore;
        if (bUpg !== aUpg) return bUpg - aUpg;
        return ARMOR_SET_ORDER.indexOf(bp.tier) - ARMOR_SET_ORDER.indexOf(ap.tier);
      }
      return 0;
    }

    return 0;
  });

  return finalEntries.slice(0, MAX_BAG_SLOTS).map((entry, idx) => ({
    ...entry,
    slotIndex: idx,
  }));
}

export interface KnightRankInfo {
  title: string;
  tier: number;
  badgeColor: string;
  nextGoal: string;
}

export function computeKnightRank(
  level: number,
  bossesSlain: number,
  monstersSlain: number,
): KnightRankInfo {
  if (level >= 40 || bossesSlain >= 12) {
    return {
      title: 'Seraphic Sovereign',
      tier: 5,
      badgeColor: '#7dd3fc',
      nextGoal: 'ราชาอัศวินสูงสุดแห่ง Aether Knight Realm',
    };
  }
  if (level >= 25 || bossesSlain >= 5) {
    return {
      title: 'Grand Aether Knight',
      tier: 4,
      badgeColor: '#fbbf24',
      nextGoal: 'เลเวล 40 หรือโค่นบอส 12 ตัว เพื่อสู่ระดับ 5',
    };
  }
  if (level >= 14 || bossesSlain >= 2 || monstersSlain >= 40) {
    return {
      title: 'Royal Paladin',
      tier: 3,
      badgeColor: '#e2e8f0',
      nextGoal: 'เลเวล 25 หรือโค่นบอส 5 ตัว เพื่อสู่ระดับ 4',
    };
  }
  if (level >= 5 || monstersSlain >= 10) {
    return {
      title: 'Silver Vanguard',
      tier: 2,
      badgeColor: '#86efac',
      nextGoal: 'เลเวล 14 หรือโค่นบอส 2 ตัว เพื่อสู่ระดับ 3',
    };
  }
  return {
    title: 'Initiate Squire',
    tier: 1,
    badgeColor: '#d6d3d1',
    nextGoal: 'เลเวล 5 หรือกำจัดมอนสเตอร์ 10 ตัว เพื่อเลื่อนขั้น',
  };
}
