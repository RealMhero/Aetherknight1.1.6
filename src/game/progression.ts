import type { WeaponMode } from './character/types';
import { getGuildLevelBonuses } from '../shared/guildConfig';

export type ArmorSetTier = 'lv1' | 'lv10' | 'lv20' | 'lv30' | 'lv40' | 'lv50' | 'lv75';
export type GearSlotTier = ArmorSetTier | 'none';
export type GearPieceSlot =
  | 'helm'
  | 'armor'
  | 'arms'
  | 'boots'
  | 'ring'
  | 'neck'
  | 'sword'
  | 'bow'
  | 'orb'
  | 'dagger';
export type EquippedGearMap = Record<GearPieceSlot, GearSlotTier>;
export type GearPieceCounts = Record<ArmorSetTier, Record<GearPieceSlot, number>>;
export type GearUpgradeLevels = Record<ArmorSetTier, Record<GearPieceSlot, number>>;
export type UpgradeStoneType = 'normal' | 'high' | 'super';
export type UpgradeVisualTier = 0 | 6 | 8 | 13 | 15;

export type StatKey = 'str' | 'agi' | 'int' | 'vit';
export interface AllocatedStats {
  str: number;
  agi: number;
  int: number;
  vit: number;
}

export type SpecialOptionStatKey =
  | 'atk_flat'
  | 'atk_pct'
  | 'def_flat'
  | 'def_pct'
  | 'hp_flat'
  | 'crit_rate'
  | 'crit_dmg'
  | 'skill_dmg'
  | 'lifesteal'
  | 'accuracy'
  | 'dodge'
  | 'transform_atk_flat'
  | 'transform_def_flat'
  | 'transform_duration_sec'
  | 'skill_cd_pct'
  | 'transform_cd_sec'
  | 'str'
  | 'agi'
  | 'int'
  | 'vit';

export type SpecialOptionRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'low' | 'mid' | 'high';

export interface GearSpecialOption {
  stat: SpecialOptionStatKey;
  value: number;
  rarity: SpecialOptionRarity;
}

export type GearSpecialOptionsMap = Partial<Record<string, GearSpecialOption[]>>;

export const ONE_DAY_MS = 24 * 60 * 60 * 1000;
export const STARTER_TIMED_WEAPON_REWARD_ID = 1;

export interface GearPieceInstance {
  id: string;
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  upgradeLevel: number;
  specialOptions?: GearSpecialOption[];
  count: number;
  expiresAt?: number;
}

export function isGearItemExpired(
  item: Pick<GearPieceInstance, 'expiresAt'> | null | undefined,
  now = Date.now(),
): boolean {
  return (
    typeof item?.expiresAt === 'number' &&
    Number.isFinite(item.expiresAt) &&
    item.expiresAt > 0 &&
    item.expiresAt <= now
  );
}

export function formatRemainingDurationTh(expiresAt: number, now = Date.now()): string {
  const remainingMs = Math.max(0, expiresAt - now);
  if (remainingMs <= 0) return 'หมดอายุแล้ว';
  const totalMinutes = Math.floor(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `เหลือ ${days} วัน ${remHours} ชม.` : `เหลือ ${days} วัน`;
  }
  if (hours > 0) {
    return mins > 0 ? `เหลือ ${hours} ชม. ${mins} นาที` : `เหลือ ${hours} ชม.`;
  }
  if (mins > 0) {
    return `เหลือ ${mins} นาที`;
  }
  const secs = Math.max(1, Math.ceil(remainingMs / 1000));
  return `เหลือ ${secs} วิ`;
}

export type EquippedGearIdsMap = Partial<Record<GearPieceSlot, string>>;

export const MAX_UPGRADE_LEVEL = 15;
export const STAT_POINTS_PER_LEVEL = 5;

export const DEFAULT_ALLOCATED_STATS: AllocatedStats = {
  str: 0,
  agi: 0,
  int: 0,
  vit: 0,
};

export const GEAR_PIECE_ORDER: readonly GearPieceSlot[] = [
  'helm',
  'armor',
  'arms',
  'boots',
  'ring',
  'neck',
  'sword',
  'bow',
  'orb',
  'dagger',
];

export const ARMOR_BODY_SLOTS: readonly GearPieceSlot[] = [
  'helm',
  'armor',
  'arms',
  'boots',
];

export const ARMOR_SET_ORDER: readonly ArmorSetTier[] = [
  'lv1',
  'lv10',
  'lv20',
  'lv30',
  'lv40',
  'lv50',
  'lv75',
];

export type StarterCharacterClass = 'knight' | 'elf' | 'mage' | 'assassin';

export function getClassPrimaryWeaponSlot(characterClass: StarterCharacterClass = 'knight'): 'sword' | 'bow' | 'orb' | 'dagger' {
  if (characterClass === 'elf') return 'bow';
  if (characterClass === 'mage') return 'orb';
  if (characterClass === 'assassin') return 'dagger';
  return 'sword';
}

/**
 * Starter characters automatically equip their full Lv.1 class armor/accessory set + class Lv.1 weapon.
 * Every slot (including weapons) can be freely unequipped or re-equipped individually in Inventory.
 */
export function createStarterEquippedGear(
  characterClass: StarterCharacterClass = 'knight',
): EquippedGearMap {
  const weaponSlot = getClassPrimaryWeaponSlot(characterClass);
  return {
    helm: 'lv1',
    armor: 'lv1',
    arms: 'lv1',
    boots: 'lv1',
    ring: 'lv1',
    neck: 'lv1',
    sword: weaponSlot === 'sword' ? 'lv1' : 'none',
    bow: weaponSlot === 'bow' ? 'lv1' : 'none',
    orb: weaponSlot === 'orb' ? 'lv1' : 'none',
    dagger: weaponSlot === 'dagger' ? 'lv1' : 'none',
  };
}

export const DEFAULT_EQUIPPED_GEAR: EquippedGearMap = createStarterEquippedGear('knight');

export function normalizeArmorSetTier(
  raw: unknown,
  fallback: ArmorSetTier = 'lv1',
): ArmorSetTier {
  if (typeof raw !== 'string') return fallback;
  if (raw === 'starter') return 'lv1';
  if (raw === 'kings1') return 'lv20';
  if (raw === 'kings2') return 'lv30';
  if (
    raw === 'lv1' ||
    raw === 'lv10' ||
    raw === 'lv20' ||
    raw === 'lv30' ||
    raw === 'lv40' ||
    raw === 'lv50' ||
    raw === 'lv75'
  ) {
    return raw;
  }
  return fallback;
}

export function normalizeGearSlotTier(
  raw: unknown,
  fallback: GearSlotTier = 'none',
): GearSlotTier {
  if (raw === 'none') return 'none';
  if (typeof raw !== 'string') return fallback;
  if (
    raw === 'starter' ||
    raw === 'kings1' ||
    raw === 'kings2' ||
    raw === 'lv1' ||
    raw === 'lv10' ||
    raw === 'lv20' ||
    raw === 'lv30' ||
    raw === 'lv40' ||
    raw === 'lv50' ||
    raw === 'lv75'
  ) {
    return normalizeArmorSetTier(raw);
  }
  return fallback;
}

export function isValidArmorSetTier(raw: unknown): raw is ArmorSetTier {
  return (
    raw === 'lv1' ||
    raw === 'lv10' ||
    raw === 'lv20' ||
    raw === 'lv30' ||
    raw === 'lv40' ||
    raw === 'lv50' ||
    raw === 'lv75'
  );
}

export function isValidGearSlotTier(raw: unknown): raw is GearSlotTier {
  return raw === 'none' || isValidArmorSetTier(raw);
}

export interface ArmorSetDefinition {
  id: ArmorSetTier;
  nameTh: string;
  shortName: string;
  requiredLevel: number;
  minDropMonsterLevel: number;
  dropChance: number;
  hpBonus: number;
  atkMultiplier: number;
  defBonus: number;
  dodgeBonus: number;
  weaponAccuracyBonus: number;
  critChanceBonus: number;
  accentColor: string;
  description: string;
}

export const ARMOR_SET_DEFS: Record<ArmorSetTier, ArmorSetDefinition> = {
  lv1: {
    id: 'lv1',
    nameTh: 'ชุดอัศวินฝึกหัด (Lv.1)',
    shortName: 'Set Lv.1',
    requiredLevel: 1,
    minDropMonsterLevel: 2,
    dropChance: 0.012,
    hpBonus: 65,
    atkMultiplier: 1.06,
    defBonus: 7,
    dodgeBonus: 24,
    weaponAccuracyBonus: 16,
    critChanceBonus: 0,
    accentColor: '#cbd5e1',
    description: 'ชุดเกราะเริ่มต้น Lv.1 · อาวุธ/ประดับเพิ่ม ATK+แม่นยำ · เกราะเพิ่ม HP/DEF+หลบ',
  },
  lv10: {
    id: 'lv10',
    nameTh: 'ชุดเหล็กกล้ารุ่งอรุณ (Lv.10)',
    shortName: 'Set Lv.10',
    requiredLevel: 10,
    minDropMonsterLevel: 11,
    dropChance: 0.012,
    hpBonus: 155,
    atkMultiplier: 1.14,
    defBonus: 16,
    dodgeBonus: 46,
    weaponAccuracyBonus: 28,
    critChanceBonus: 0,
    accentColor: '#86efac',
    description: 'เกราะอัศวินเหล็กกล้า Lv.10 · ค่าพื้นฐานจากมอนสเตอร์ Lv.11+',
  },
  lv20: {
    id: 'lv20',
    nameTh: 'ชุดองครักษ์ราชันย์ (Lv.20)',
    shortName: 'Set Lv.20',
    requiredLevel: 20,
    minDropMonsterLevel: 21,
    dropChance: 0.01,
    hpBonus: 285,
    atkMultiplier: 1.24,
    defBonus: 28,
    dodgeBonus: 76,
    weaponAccuracyBonus: 44,
    critChanceBonus: 0,
    accentColor: '#38bdf8',
    description: 'เกราะราชองครักษ์สลักทอง Lv.20 · ค่าพื้นฐานจากมอนสเตอร์ Lv.21+',
  },
  lv30: {
    id: 'lv30',
    nameTh: 'ชุดขุนพลปีกแสง (Lv.30)',
    shortName: 'Set Lv.30',
    requiredLevel: 30,
    minDropMonsterLevel: 31,
    dropChance: 0.01,
    hpBonus: 445,
    atkMultiplier: 1.35,
    defBonus: 44,
    dodgeBonus: 112,
    weaponAccuracyBonus: 64,
    critChanceBonus: 0,
    accentColor: '#c084fc',
    description: 'เกราะขุนพลเกียรติยศ Lv.30 · ค่าพื้นฐานจากมอนสเตอร์ Lv.31+',
  },
  lv40: {
    id: 'lv40',
    nameTh: 'ชุดมหาอัศวินสวรรค์ (Lv.40)',
    shortName: 'Set Lv.40',
    requiredLevel: 40,
    minDropMonsterLevel: 41,
    dropChance: 0.008,
    hpBonus: 660,
    atkMultiplier: 1.50,
    defBonus: 64,
    dodgeBonus: 156,
    weaponAccuracyBonus: 88,
    critChanceBonus: 0,
    accentColor: '#fbbf24',
    description: 'เกราะศักดิ์สิทธิ์ Lv.40 · นำไปไขพลังออฟชั่นได้ที่ช่างตีเหล็กเมื่อ +13 ขึ้นไป (กุญแจไขพลัง + 10,000 G)',
  },
  lv50: {
    id: 'lv50',
    nameTh: 'ชุดเทพเซราฟิมนิรันดร์ (Lv.50)',
    shortName: 'Set Lv.50',
    requiredLevel: 50,
    minDropMonsterLevel: 50,
    dropChance: 0.008,
    hpBonus: 940,
    atkMultiplier: 1.68,
    defBonus: 90,
    dodgeBonus: 210,
    weaponAccuracyBonus: 116,
    critChanceBonus: 0,
    accentColor: '#fb7185',
    description: 'สุดยอดศาสตราแห่งเซราฟิม Lv.50 · นำไปไขพลังออฟชั่นได้ที่ช่างตีเหล็กเมื่อ +13 ขึ้นไป (กุญแจไขพลัง + 10,000 G)',
  },
  lv75: {
    id: 'lv75',
    nameTh: 'ชุดราชันย์จักรวาลนิรันดร์ (Lv.75)',
    shortName: 'Set Lv.75',
    requiredLevel: 75,
    minDropMonsterLevel: 75,
    dropChance: 0.003,
    hpBonus: 1380,
    atkMultiplier: 1.92,
    defBonus: 132,
    dodgeBonus: 290,
    weaponAccuracyBonus: 162,
    critChanceBonus: 0,
    accentColor: '#facc15',
    description: 'ศาสตราระดับตำนานขั้นสูงสุด Lv.75 · ปรับลวดลายเกราะพิเศษประจำอาชีพ · นำไปไขพลังออฟชั่นได้ที่ช่างตีเหล็กเมื่อ +13 ขึ้นไป',
  },
};

const TIER_RANK: Record<ArmorSetTier, number> = {
  lv1: 1,
  lv10: 2,
  lv20: 3,
  lv30: 4,
  lv40: 5,
  lv50: 6,
  lv75: 7,
};

// Base stats: Weapons = ATK% + Accuracy, Armor (4 pieces) = Max HP + DEF + Dodge, Accessories = ATK + Crit + Accuracy (50% of weapon)
export const PIECE_STAT_SHARE: Record<GearPieceSlot, { hp: number; atk: number; def: number; crit: number; dodge: number; accuracy: number }> = {
  helm: { hp: 0.20, atk: 0.0, def: 0.24, crit: 0.0, dodge: 0.25, accuracy: 0.0 },
  armor: { hp: 0.42, atk: 0.0, def: 0.42, crit: 0.0, dodge: 0.35, accuracy: 0.0 },
  arms: { hp: 0.18, atk: 0.0, def: 0.17, crit: 0.0, dodge: 0.18, accuracy: 0.0 },
  boots: { hp: 0.20, atk: 0.0, def: 0.17, crit: 0.0, dodge: 0.22, accuracy: 0.0 },
  ring: { hp: 0.0, atk: 0.0, def: 0.0, crit: 0.0, dodge: 0.0, accuracy: 0.5 },
  neck: { hp: 0.0, atk: 0.0, def: 0.0, crit: 0.0, dodge: 0.0, accuracy: 0.5 },
  sword: { hp: 0.0, atk: 0.45, def: 0.0, crit: 0.0, dodge: 0.0, accuracy: 1.0 },
  bow: { hp: 0.0, atk: 0.45, def: 0.0, crit: 0.0, dodge: 0.0, accuracy: 1.0 },
  orb: { hp: 0.0, atk: 0.45, def: 0.0, crit: 0.0, dodge: 0.0, accuracy: 1.0 },
  dagger: { hp: 0.0, atk: 0.45, def: 0.0, crit: 0.0, dodge: 0.0, accuracy: 1.0 },
};

// Balanced base stats (at +0) for Ring & Necklace across Lv.1, 10, 20, 30, 40, 50
// Ring leans slightly higher on Crit Chance; Necklace leans slightly higher on ATK.
// Accuracy on accessories (ring & neck) is strictly 50% of weapon base Accuracy at the same tier.
export const ACCESSORY_BASE_STATS: Record<'ring' | 'neck', Record<ArmorSetTier, { atk: number; crit: number; accuracy: number }>> = {
  ring: {
    lv1: { atk: 3, crit: 0.01, accuracy: 8 },
    lv10: { atk: 7, crit: 0.015, accuracy: 14 },
    lv20: { atk: 12, crit: 0.02, accuracy: 22 },
    lv30: { atk: 19, crit: 0.025, accuracy: 32 },
    lv40: { atk: 28, crit: 0.03, accuracy: 44 },
    lv50: { atk: 38, crit: 0.035, accuracy: 58 },
    lv75: { atk: 54, crit: 0.045, accuracy: 81 },
  },
  neck: {
    lv1: { atk: 4, crit: 0.005, accuracy: 8 },
    lv10: { atk: 9, crit: 0.01, accuracy: 14 },
    lv20: { atk: 16, crit: 0.015, accuracy: 22 },
    lv30: { atk: 24, crit: 0.02, accuracy: 32 },
    lv40: { atk: 34, crit: 0.025, accuracy: 44 },
    lv50: { atk: 46, crit: 0.03, accuracy: 58 },
    lv75: { atk: 65, crit: 0.04, accuracy: 81 },
  },
};

const TIER_UPGRADE_SCALE: Record<ArmorSetTier, number> = {
  lv1: 0.70,
  lv10: 1.12,
  lv20: 1.62,
  lv30: 2.22,
  lv40: 2.92,
  lv50: 3.75,
  lv75: 4.85,
};

export const UPGRADE_SUCCESS_RATES: readonly number[] = [
  1.0,   // 0 -> +1
  1.0,   // 1 -> +2
  1.0,   // 2 -> +3
  0.80,  // 3 -> +4
  0.80,  // 4 -> +5
  0.80,  // 5 -> +6
  0.70,  // 6 -> +7
  0.60,  // 7 -> +8
  0.50,  // 8 -> +9
  0.40,  // 9 -> +10
  0.30,  // 10 -> +11
  0.20,  // 11 -> +12
  0.10,  // 12 -> +13
  0.05,  // 13 -> +14
  0.025, // 14 -> +15
];

export const MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT = 15;

export function getUpgradeSuccessRate(
  currentLevel: number,
  stoneType: UpgradeStoneType,
  bonusChancePct = 0,
): number {
  if (stoneType === 'super') return 1.0;
  const lv = Math.max(0, Math.min(MAX_UPGRADE_LEVEL - 1, Math.round(currentLevel)));
  const baseRate = UPGRADE_SUCCESS_RATES[lv] ?? 0.025;
  const stoneRate = stoneType === 'high' ? Math.min(1.0, baseRate * 1.3) : baseRate;
  const bonusRate = Math.max(0, Math.min(MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT, bonusChancePct)) / 100;
  return Math.min(1.0, stoneRate + bonusRate);
}

export interface UpgradeAttemptOutcome {
  outcome: 'success' | 'no_change' | 'downgrade_1' | 'downgrade_2' | 'damaged';
  nextLevel: number;
  protectedByStone: boolean;
}

export type UpgradeOutcome = UpgradeAttemptOutcome['outcome'];

export function clampUpgradeLevel(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.min(MAX_UPGRADE_LEVEL, Math.max(0, Math.round(val)));
}

export function rollUpgradeAttempt(
  currentLevel: number,
  stoneType: UpgradeStoneType,
  options?: { bonusChancePct?: number; preventDowngrade?: boolean },
): UpgradeAttemptOutcome {
  const lv = Math.max(0, Math.min(MAX_UPGRADE_LEVEL - 1, Math.round(currentLevel)));
  if (stoneType === 'super') {
    return { outcome: 'success', nextLevel: lv + 1, protectedByStone: false };
  }
  const rate = getUpgradeSuccessRate(lv, stoneType, options?.bonusChancePct ?? 0);
  if (Math.random() < rate) {
    return { outcome: 'success', nextLevel: lv + 1, protectedByStone: false };
  }
  if (options?.preventDowngrade) {
    return { outcome: 'no_change', nextLevel: lv, protectedByStone: true };
  }
  const failRoll = Math.random();
  if (failRoll < 0.80) {
    return { outcome: 'no_change', nextLevel: lv, protectedByStone: false };
  }
  if (failRoll < 0.95) {
    return { outcome: 'downgrade_1', nextLevel: Math.max(0, lv - 1), protectedByStone: false };
  }
  if (failRoll < 0.99) {
    return { outcome: 'downgrade_2', nextLevel: Math.max(0, lv - 2), protectedByStone: false };
  }
  return { outcome: 'damaged', nextLevel: 0, protectedByStone: false };
}

export function getPieceUpgradeStatBonus(
  tier: ArmorSetTier,
  piece: GearPieceSlot,
  upgradeLevel: number,
): { atk: number; def: number; hp: number; crit: number; accuracy: number; dodge: number } {
  const lv = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.round(upgradeLevel)));
  if (lv <= 0) return { atk: 0, def: 0, hp: 0, crit: 0, accuracy: 0, dodge: 0 };
  const tierScale = TIER_UPGRADE_SCALE[tier];
  const milestone = lv >= 13 ? 1.38 : lv >= 8 ? 1.22 : lv >= 6 ? 1.10 : 1.0;
  const eff = (lv + Math.max(0, lv - 5) * 0.55 + Math.max(0, lv - 10) * 0.95) * tierScale * milestone;

  if (piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger') {
    return {
      atk: Math.round(eff * 2.85),
      def: 0,
      hp: 0,
      crit: 0,
      accuracy: Math.round(eff * 0.78),
      dodge: 0,
    };
  }
  if (piece === 'ring' || piece === 'neck') {
    const tierIdx = TIER_RANK[tier] - 1;
    const isRing = piece === 'ring';
    const critPerLvPct = isRing ? 0.2 + tierIdx * 0.04 : 0.16 + tierIdx * 0.03;
    const critMilestonePct = (lv >= 8 ? (isRing ? 0.3 : 0.2) : 0) + (lv >= 13 ? (isRing ? 0.5 : 0.4) : 0);
    const critPct = Math.round((lv * critPerLvPct + critMilestonePct) * 10) / 10;
    return {
      atk: Math.round(eff * (isRing ? 1.08 : 1.28)),
      def: 0,
      hp: 0,
      crit: critPct / 100,
      // Keep accessory upgrade accuracy at 50% of weapon upgrade accuracy
      accuracy: Math.round(eff * 0.39),
      dodge: 0,
    };
  }
  const slotWeight = piece === 'armor' ? 1.42 : 0.88;
  return {
    atk: 0,
    def: Math.round(eff * 1.18 * slotWeight),
    hp: Math.round(eff * 8.2 * slotWeight),
    crit: 0,
    accuracy: 0,
    dodge: Math.round(eff * 0.40 * slotWeight),
  };
}

export interface GearPieceStatBreakdown {
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  upgradeLevel: number;
  requiredLevel: number;
  damageKind: 'physical' | 'magic' | 'all' | 'none';
  baseHp: number;
  baseDef: number;
  baseAtk: number;
  baseAtkPct: number;
  baseCritPct: number;
  baseAccuracy: number;
  baseDodge: number;
  stanceAtkPct: number;
  upgradeHp: number;
  upgradeAtk: number;
  upgradeDef: number;
  upgradeCritPct: number;
  upgradeAccuracy: number;
  upgradeDodge: number;
  totalHp: number;
  totalDef: number;
  totalAtk: number;
  totalCritPct: number;
  totalAccuracy: number;
  totalDodge: number;
}

export function getGearPieceStatBreakdown(
  tier: ArmorSetTier,
  piece: GearPieceSlot,
  upgradeLevel = 0,
): GearPieceStatBreakdown {
  const def = ARMOR_SET_DEFS[tier];
  const share = PIECE_STAT_SHARE[piece];
  const lv = clampUpgradeLevel(upgradeLevel);
  const upg = getPieceUpgradeStatBonus(tier, piece, lv);
  const isAccessory = piece === 'ring' || piece === 'neck';
  const accBase = isAccessory ? ACCESSORY_BASE_STATS[piece][tier] : null;
  const damageKind: GearPieceStatBreakdown['damageKind'] =
    piece === 'orb'
      ? 'magic'
      : piece === 'sword' || piece === 'bow' || piece === 'dagger'
        ? 'physical'
        : isAccessory
          ? 'all'
          : 'none';
  const baseHp = Number((def.hpBonus * share.hp).toFixed(1));
  const baseDef = Number((def.defBonus * share.def).toFixed(1));
  const baseAtk = accBase ? accBase.atk : 0;
  const baseAtkPct = Number(((def.atkMultiplier - 1) * share.atk * 100).toFixed(1));
  const baseCritPct = accBase
    ? Number((accBase.crit * 100).toFixed(1))
    : Number((def.critChanceBonus * share.crit * 100).toFixed(1));
  const baseAccuracy = accBase
    ? accBase.accuracy
    : Math.round(def.weaponAccuracyBonus * share.accuracy);
  const baseDodge = Math.round(def.dodgeBonus * share.dodge);
  const stanceAtkPct = piece === 'sword' ? 9 : piece === 'dagger' ? 10 : piece === 'orb' ? 8 : piece === 'bow' ? 5 : 0;
  const upgradeCritPct = Number((upg.crit * 100).toFixed(1));

  return {
    tier,
    piece,
    upgradeLevel: lv,
    requiredLevel: def.requiredLevel,
    damageKind,
    baseHp,
    baseDef,
    baseAtk,
    baseAtkPct,
    baseCritPct,
    baseAccuracy,
    baseDodge,
    stanceAtkPct,
    upgradeHp: upg.hp,
    upgradeAtk: upg.atk,
    upgradeDef: upg.def,
    upgradeCritPct,
    upgradeAccuracy: upg.accuracy,
    upgradeDodge: upg.dodge,
    totalHp: Number((baseHp + upg.hp).toFixed(1)),
    totalDef: Number((baseDef + upg.def).toFixed(1)),
    totalAtk: baseAtk + upg.atk,
    totalCritPct: Number((baseCritPct + upgradeCritPct).toFixed(1)),
    totalAccuracy: baseAccuracy + upg.accuracy,
    totalDodge: baseDodge + upg.dodge,
  };
}

export function upgradeLevelToVisualTier(level: number): UpgradeVisualTier {
  if (level >= 15) return 15;
  if (level >= 13) return 13;
  if (level >= 8) return 8;
  if (level >= 6) return 6;
  return 0;
}

export function getEquippedGearInstance(
  piece: GearPieceSlot,
  equippedGear: EquippedGearMap,
  gearItems?: readonly GearPieceInstance[] | null,
  equippedGearIds?: EquippedGearIdsMap | null,
): GearPieceInstance | null {
  const slotTier = equippedGear[piece];
  if (slotTier === 'none' || !gearItems || gearItems.length === 0) return null;
  const targetId = equippedGearIds?.[piece];
  if (targetId) {
    const byId = gearItems.find(
      (item) => item.id === targetId && item.piece === piece && item.tier === slotTier && item.count > 0,
    );
    if (byId) return byId;
  }
  return (
    gearItems.find((item) => item.piece === piece && item.tier === slotTier && item.count > 0) ?? null
  );
}

export function getActiveWeaponUpgradeTier(
  weaponMode: WeaponMode,
  equippedGear: EquippedGearMap,
  upgradeLevels?: GearUpgradeLevels,
  gearItems?: readonly GearPieceInstance[] | null,
  equippedGearIds?: EquippedGearIdsMap | null,
): UpgradeVisualTier {
  const slot: GearPieceSlot = weaponMode === 'bow' ? 'bow' : weaponMode === 'orb' ? 'orb' : weaponMode === 'dagger' ? 'dagger' : 'sword';
  const tier = equippedGear[slot];
  if (tier === 'none') return 0;
  const eqInst = getEquippedGearInstance(slot, equippedGear, gearItems, equippedGearIds);
  if (eqInst) {
    return upgradeLevelToVisualTier(eqInst.upgradeLevel);
  }
  if (!upgradeLevels) return 0;
  return upgradeLevelToVisualTier(upgradeLevels[tier]?.[slot] ?? 0);
}

export function getArmorSetButterflyTier(
  armorEquipped: boolean,
  equippedGear: EquippedGearMap,
  upgradeLevels?: GearUpgradeLevels,
  gearItems?: readonly GearPieceInstance[] | null,
  equippedGearIds?: EquippedGearIdsMap | null,
): UpgradeVisualTier {
  if (!armorEquipped) return 0;
  let minLevel = Infinity;
  for (const slot of ARMOR_BODY_SLOTS) {
    const tier = equippedGear[slot];
    if (tier === 'none') return 0;
    const eqInst = getEquippedGearInstance(slot, equippedGear, gearItems, equippedGearIds);
    const lv = eqInst ? eqInst.upgradeLevel : (upgradeLevels?.[tier]?.[slot] ?? 0);
    if (lv < minLevel) minLevel = lv;
  }
  return upgradeLevelToVisualTier(Number.isFinite(minLevel) ? minLevel : 0);
}

export interface ArmorPlus15PieceFlags {
  chest: boolean;
  arms: boolean;
  legs: boolean;
}

export function getArmorPlus15PieceFlags(
  armorEquipped: boolean,
  equippedGear: EquippedGearMap,
  upgradeLevels?: GearUpgradeLevels,
  gearItems?: readonly GearPieceInstance[] | null,
  equippedGearIds?: EquippedGearIdsMap | null,
): ArmorPlus15PieceFlags {
  if (!armorEquipped) return { chest: false, arms: false, legs: false };
  const isSlotPlus15 = (slot: 'armor' | 'arms' | 'boots'): boolean => {
    const tier = equippedGear[slot];
    if (tier === 'none') return false;
    const eqInst = getEquippedGearInstance(slot, equippedGear, gearItems, equippedGearIds);
    const lv = eqInst ? eqInst.upgradeLevel : (upgradeLevels?.[tier]?.[slot] ?? 0);
    return lv >= 15;
  };
  return {
    chest: isSlotPlus15('armor'),
    arms: isSlotPlus15('arms'),
    legs: isSlotPlus15('boots'),
  };
}

export function getArmorSetUpgradeLevel(
  armorEquipped: boolean,
  equippedGear: EquippedGearMap,
  upgradeLevels?: GearUpgradeLevels,
  gearItems?: readonly GearPieceInstance[] | null,
  equippedGearIds?: EquippedGearIdsMap | null,
): number {
  if (!armorEquipped) return 0;
  let minLevel = Infinity;
  for (const slot of ARMOR_BODY_SLOTS) {
    const tier = equippedGear[slot];
    if (tier === 'none') return 0;
    const eqInst = getEquippedGearInstance(slot, equippedGear, gearItems, equippedGearIds);
    const lv = eqInst ? eqInst.upgradeLevel : (upgradeLevels?.[tier]?.[slot] ?? 0);
    if (lv < minLevel) minLevel = lv;
  }
  return Number.isFinite(minLevel) ? Math.max(0, Math.min(15, Math.floor(minLevel))) : 0;
}

export function createEmptyPieceRecord<T extends number>(
  fillValue: T,
): Record<ArmorSetTier, Record<GearPieceSlot, number>> {
  const makeRow = () => ({
    helm: fillValue,
    armor: fillValue,
    arms: fillValue,
    boots: fillValue,
    ring: fillValue,
    neck: fillValue,
    sword: fillValue,
    bow: fillValue,
    orb: fillValue,
    dagger: fillValue,
  });
  return {
    lv1: makeRow(),
    lv10: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
    lv20: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
    lv30: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
    lv40: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
    lv50: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
    lv75: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
  };
}

export function createInitialPieceCounts(
  lv1SetCount = 1,
  characterClass?: StarterCharacterClass,
): GearPieceCounts {
  const cnt = Math.max(1, Math.round(lv1SetCount));
  const counts = createEmptyPieceRecord(cnt);
  if (characterClass) {
    const primaryWeapon = getClassPrimaryWeaponSlot(characterClass);
    counts.lv1.sword = primaryWeapon === 'sword' ? cnt : 0;
    counts.lv1.bow = primaryWeapon === 'bow' ? cnt : 0;
    counts.lv1.orb = primaryWeapon === 'orb' ? cnt : 0;
    counts.lv1.dagger = primaryWeapon === 'dagger' ? cnt : 0;
  }
  return counts;
}

export function createInitialUpgradeLevels(): GearUpgradeLevels {
  const zero = () => ({
    helm: 0,
    armor: 0,
    arms: 0,
    boots: 0,
    ring: 0,
    neck: 0,
    sword: 0,
    bow: 0,
    orb: 0,
    dagger: 0,
  });
  return {
    lv1: zero(),
    lv10: zero(),
    lv20: zero(),
    lv30: zero(),
    lv40: zero(),
    lv50: zero(),
    lv75: zero(),
  };
}

export function getDominantArmorTier(gear: EquippedGearMap): ArmorSetTier {
  const slots: readonly GearPieceSlot[] = [
    'armor',
    'helm',
    'boots',
    'arms',
    'sword',
    'bow',
    'orb',
    'dagger',
    'ring',
    'neck',
  ];
  let best: ArmorSetTier = 'lv1';
  let bestRank = 0;
  for (const s of slots) {
    const t = gear[s];
    if (t !== 'none' && TIER_RANK[t] > bestRank) {
      bestRank = TIER_RANK[t];
      best = t;
    }
  }
  return best;
}

// ============================================================================
// Manual Stat Allocation System (ระบบอัพสเตตัสด้วยตัวเอง)
// ============================================================================

export function getTotalStatPointsForLevel(level: number): number {
  const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
  return (lv - 1) * STAT_POINTS_PER_LEVEL;
}

export function getSpentStatPoints(stats?: Partial<AllocatedStats> | null): number {
  if (!stats) return 0;
  return (
    Math.max(0, Math.floor(stats.str ?? 0)) +
    Math.max(0, Math.floor(stats.agi ?? 0)) +
    Math.max(0, Math.floor(stats.int ?? 0)) +
    Math.max(0, Math.floor(stats.vit ?? 0))
  );
}

export function getAvailableStatPoints(
  level: number,
  stats?: Partial<AllocatedStats> | null,
): number {
  return Math.max(0, getTotalStatPointsForLevel(level) - getSpentStatPoints(stats));
}

export function sanitizeAllocatedStats(raw: unknown, level: number): AllocatedStats {
  const maxTotal = getTotalStatPointsForLevel(level);
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const clamp = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(maxTotal, Math.floor(v))) : 0;
  let str = clamp(src.str);
  let agi = clamp(src.agi);
  let int = clamp(src.int);
  let vit = clamp(src.vit);

  // If total ever exceeds level budget (e.g. level changed), scale down proportionally
  let total = str + agi + int + vit;
  if (total > maxTotal && total > 0) {
    const ratio = maxTotal / total;
    str = Math.floor(str * ratio);
    agi = Math.floor(agi * ratio);
    int = Math.floor(int * ratio);
    vit = Math.floor(vit * ratio);
    total = str + agi + int + vit;
    while (total > maxTotal) {
      if (vit > 0) vit -= 1;
      else if (int > 0) int -= 1;
      else if (agi > 0) agi -= 1;
      else if (str > 0) str -= 1;
      total -= 1;
    }
  }

  return { str, agi, int, vit };
}

// ============================================================================
// Equipment Special Options System (ออฟชั่นพิเศษของอุปกรณ์ ดร็อปจากมอนสเตอร์)
// ============================================================================

export function makeSpecialOptionKey(tier: ArmorSetTier, piece: GearPieceSlot): string {
  return `${tier}:${piece}`;
}

export const AWAKEN_MIN_UPGRADE_LEVEL = 13;
export const AWAKEN_GOLD_COST = 10000;

export interface ClassStatRecommendation {
  classId: StarterCharacterClass;
  nameTh: string;
  roleSummaryTh: string;
  primaryStats: string;
  secondaryStats: string;
  allocationTipTh: string;
  traitHp: 'สูง' | 'กลาง' | 'น้อย';
  traitDef: 'สูง' | 'กลาง' | 'น้อย';
  traitDmg: 'สูง' | 'กลาง' | 'น้อย';
  traitCrit: 'สูงมาก' | 'กลาง' | 'น้อย';
}

export const CLASS_STAT_RECOMMENDATIONS: Record<StarterCharacterClass, ClassStatRecommendation> = {
  knight: {
    classId: 'knight',
    nameTh: 'ไนท์ (Royal Knight)',
    roleSummaryTh: 'กายภาพ · ตีหนัก · ป้องกันสูง · เลือดเยอะ · แม่น/คริ/หลบน้อย',
    primaryStats: 'VIT (50%) / STR (40%)',
    secondaryStats: 'AGI (10%)',
    allocationTipTh: 'สายกายภาพแทงก์-ตีหนัก เน้นอัพ STR เพิ่มแรงฟันและ VIT ยืนชนบอส (หลบและคริน้อยสุดในทุกอาชีพ)',
    traitHp: 'สูง',
    traitDef: 'สูง',
    traitDmg: 'สูง',
    traitCrit: 'น้อย',
  },
  elf: {
    classId: 'elf',
    nameTh: 'นักธนู (Elf Archer)',
    roleSummaryTh: 'กายภาพ · แม่นยำสูง · ตีเร็ว · คริแรง · หลบสูง · ตัวบาง',
    primaryStats: 'AGI (65%) / STR (20%)',
    secondaryStats: 'VIT (15%)',
    allocationTipTh: 'สายกายภาพยิงเร็วแม่นยำสูง อัพ AGI ดันแม่นยำ/หลบหลีก/ความเร็ว แล้วเสริม STR และ VIT กันตัวบาง',
    traitHp: 'น้อย',
    traitDef: 'น้อย',
    traitDmg: 'กลาง',
    traitCrit: 'สูงมาก',
  },
  mage: {
    classId: 'mage',
    nameTh: 'เมจ (Arcane Mage)',
    roleSummaryTh: 'โจมตีเวท · ดาเมจรุนแรง · เปราะบาง · แม่นกลาง · หลบน้อย',
    primaryStats: 'INT (75%) / VIT (15%)',
    secondaryStats: 'AGI (10%)',
    allocationTipTh: 'สายโจมตีเวทรุนแรงที่สุด ทุ่มแต้ม INT เต็มที่เพื่อระเบิดสกิลเวท และแบ่ง VIT บางส่วนเพราะตัวเปราะบาง',
    traitHp: 'น้อย',
    traitDef: 'น้อย',
    traitDmg: 'สูง',
    traitCrit: 'กลาง',
  },
  assassin: {
    classId: 'assassin',
    nameTh: 'นักฆ่า (Shadow Assassin)',
    roleSummaryTh: 'กายภาพ · เร็วจัด · คริโหด · หลบเยอะสุด · ตัวบาง',
    primaryStats: 'AGI (70%) / STR (20%)',
    secondaryStats: 'VIT (10%)',
    allocationTipTh: 'สายกายภาพความเร็วสูงสุด-หลบเยอะสุด เน้น AGI หนักๆ เพื่อติดคริติคอลถี่และแรง แล้วเสริม STR',
    traitHp: 'น้อย',
    traitDef: 'น้อย',
    traitDmg: 'กลาง',
    traitCrit: 'สูงมาก',
  },
};

export const SPECIAL_OPTION_RARITY_META: Record<
  SpecialOptionRarity,
  { labelTh: string; colorHex: string; badgeBg: string; weightScore: number }
> = {
  low: {
    labelTh: 'ต่ำ',
    colorHex: '#f8fafc',
    badgeBg: 'rgba(248,250,252,0.14)',
    weightScore: 1,
  },
  mid: {
    labelTh: 'กลาง',
    colorHex: '#38bdf8',
    badgeBg: 'rgba(56,189,248,0.22)',
    weightScore: 3,
  },
  high: {
    labelTh: 'สูงสุด',
    colorHex: '#ef4444',
    badgeBg: 'rgba(239,68,68,0.24)',
    weightScore: 6,
  },
  common: {
    labelTh: 'ทั่วไป',
    colorHex: '#f8fafc',
    badgeBg: 'rgba(248,250,252,0.14)',
    weightScore: 1,
  },
  rare: {
    labelTh: 'หายาก',
    colorHex: '#38bdf8',
    badgeBg: 'rgba(56,189,248,0.2)',
    weightScore: 2,
  },
  epic: {
    labelTh: 'มหากาพย์',
    colorHex: '#c084fc',
    badgeBg: 'rgba(192,132,252,0.22)',
    weightScore: 3.5,
  },
  legendary: {
    labelTh: 'ตำนาน',
    colorHex: '#ef4444',
    badgeBg: 'rgba(239,68,68,0.24)',
    weightScore: 5.5,
  },
};

export function formatSpecialOptionTh(opt: GearSpecialOption): string {
  const fmt = (n: number) => Number(n.toFixed(2));
  switch (opt.stat) {
    case 'atk_flat':
      return `พลังโจมตีกายภาพ/เวทย์ +${fmt(opt.value)}`;
    case 'atk_pct':
      return `พลังโจมตี +${fmt(opt.value)}%`;
    case 'def_flat':
      return `พลังป้องกัน +${fmt(opt.value)}`;
    case 'def_pct':
      return `พลังป้องกัน +${fmt(opt.value)}%`;
    case 'hp_flat':
      return `เลือดสูงสุด +${fmt(opt.value)}`;
    case 'crit_rate':
      return `คริเรท +${fmt(opt.value)}%`;
    case 'crit_dmg':
      return `คริดาเมจ +${fmt(opt.value)}%`;
    case 'skill_dmg':
      return `ดาเมจสกิล +${fmt(opt.value)}%`;
    case 'lifesteal':
      return `ดูดเลือด +${fmt(opt.value)}%`;
    case 'accuracy':
      return `แม่นยำ +${fmt(opt.value)}`;
    case 'dodge':
      return `หลบหลีก +${fmt(opt.value)}`;
    case 'transform_atk_flat':
      return `พลังโจมตีร่างแปลง +${fmt(opt.value)}`;
    case 'transform_def_flat':
      return `ป้องกันร่างแปลง +${fmt(opt.value)}`;
    case 'transform_duration_sec':
      return `ระยะเวลาร่างแปลง +${fmt(opt.value)}s`;
    case 'skill_cd_pct':
      return `ลดคูลดาวน์สกิล -${fmt(opt.value)}%`;
    case 'transform_cd_sec':
      return `ลดคูลดาวน์ร่างแปลง -${fmt(opt.value)}s`;
    case 'str':
      return `STR +${fmt(opt.value)}`;
    case 'agi':
      return `AGI +${fmt(opt.value)}`;
    case 'int':
      return `INT +${fmt(opt.value)}`;
    case 'vit':
      return `VIT +${fmt(opt.value)}`;
  }
}

export interface AwakenOptionRange {
  stat: SpecialOptionStatKey;
  min: number;
  max: number;
  decimals: number;
}

export type AwakenSlotPoolKey = 'helm' | 'arms' | 'armor' | 'boots' | 'ring' | 'neck' | 'weapon';

export const AWAKEN_SLOT_TIER_RANGES: Record<AwakenSlotPoolKey, Record<ArmorSetTier, readonly AwakenOptionRange[]>> = {
  // ส่วนหัว: คริเรท, คริดาเมจ, ลดคูลดาวน์
  helm: {
    lv1: [
      { stat: 'crit_rate', min: 0.4, max: 1.0, decimals: 2 },
      { stat: 'crit_dmg', min: 1.2, max: 2.8, decimals: 2 },
      { stat: 'skill_cd_pct', min: 0.5, max: 1.5, decimals: 1 },
    ],
    lv10: [
      { stat: 'crit_rate', min: 0.7, max: 1.5, decimals: 2 },
      { stat: 'crit_dmg', min: 2.0, max: 4.2, decimals: 2 },
      { stat: 'skill_cd_pct', min: 1.0, max: 2.2, decimals: 1 },
    ],
    lv20: [
      { stat: 'crit_rate', min: 1.0, max: 2.2, decimals: 2 },
      { stat: 'crit_dmg', min: 3.0, max: 6.0, decimals: 2 },
      { stat: 'skill_cd_pct', min: 1.5, max: 3.2, decimals: 1 },
    ],
    lv30: [
      { stat: 'crit_rate', min: 1.4, max: 3.0, decimals: 2 },
      { stat: 'crit_dmg', min: 4.2, max: 8.0, decimals: 2 },
      { stat: 'skill_cd_pct', min: 2.0, max: 4.2, decimals: 1 },
    ],
    lv40: [
      { stat: 'crit_rate', min: 1.8, max: 3.8, decimals: 2 },
      { stat: 'crit_dmg', min: 5.5, max: 10.5, decimals: 2 },
      { stat: 'skill_cd_pct', min: 2.5, max: 5.2, decimals: 1 },
    ],
    lv50: [
      { stat: 'crit_rate', min: 2.2, max: 4.8, decimals: 2 },
      { stat: 'crit_dmg', min: 7.0, max: 13.5, decimals: 2 },
      { stat: 'skill_cd_pct', min: 3.0, max: 6.5, decimals: 1 },
    ],
    lv75: [
      { stat: 'crit_rate', min: 2.8, max: 6.2, decimals: 2 },
      { stat: 'crit_dmg', min: 9.0, max: 17.5, decimals: 2 },
      { stat: 'skill_cd_pct', min: 3.8, max: 8.2, decimals: 1 },
    ],
  },
  // ส่วนแขน: พลังโจมตีกายภาพ/เวทย์, แม่นยำ, ดูดเลือด
  arms: {
    lv1: [
      { stat: 'atk_flat', min: 12, max: 28, decimals: 0 },
      { stat: 'accuracy', min: 4, max: 10, decimals: 0 },
      { stat: 'lifesteal', min: 0.3, max: 0.8, decimals: 2 },
    ],
    lv10: [
      { stat: 'atk_flat', min: 22, max: 46, decimals: 0 },
      { stat: 'accuracy', min: 8, max: 18, decimals: 0 },
      { stat: 'lifesteal', min: 0.5, max: 1.2, decimals: 2 },
    ],
    lv20: [
      { stat: 'atk_flat', min: 36, max: 72, decimals: 0 },
      { stat: 'accuracy', min: 14, max: 28, decimals: 0 },
      { stat: 'lifesteal', min: 0.8, max: 1.8, decimals: 2 },
    ],
    lv30: [
      { stat: 'atk_flat', min: 52, max: 102, decimals: 0 },
      { stat: 'accuracy', min: 20, max: 40, decimals: 0 },
      { stat: 'lifesteal', min: 1.2, max: 2.5, decimals: 2 },
    ],
    lv40: [
      { stat: 'atk_flat', min: 72, max: 138, decimals: 0 },
      { stat: 'accuracy', min: 28, max: 54, decimals: 0 },
      { stat: 'lifesteal', min: 1.6, max: 3.2, decimals: 2 },
    ],
    lv50: [
      { stat: 'atk_flat', min: 96, max: 180, decimals: 0 },
      { stat: 'accuracy', min: 38, max: 72, decimals: 0 },
      { stat: 'lifesteal', min: 2.0, max: 4.2, decimals: 2 },
    ],
    lv75: [
      { stat: 'atk_flat', min: 130, max: 245, decimals: 0 },
      { stat: 'accuracy', min: 52, max: 98, decimals: 0 },
      { stat: 'lifesteal', min: 2.6, max: 5.5, decimals: 2 },
    ],
  },
  // ส่วนเสื้อ: ป้องกัน, เลือด, ลดคูลดาวน์
  armor: {
    lv1: [
      { stat: 'def_flat', min: 8, max: 18, decimals: 0 },
      { stat: 'hp_flat', min: 60, max: 140, decimals: 0 },
      { stat: 'skill_cd_pct', min: 0.5, max: 1.5, decimals: 1 },
    ],
    lv10: [
      { stat: 'def_flat', min: 16, max: 32, decimals: 0 },
      { stat: 'hp_flat', min: 120, max: 260, decimals: 0 },
      { stat: 'skill_cd_pct', min: 1.0, max: 2.2, decimals: 1 },
    ],
    lv20: [
      { stat: 'def_flat', min: 26, max: 50, decimals: 0 },
      { stat: 'hp_flat', min: 220, max: 450, decimals: 0 },
      { stat: 'skill_cd_pct', min: 1.5, max: 3.2, decimals: 1 },
    ],
    lv30: [
      { stat: 'def_flat', min: 38, max: 72, decimals: 0 },
      { stat: 'hp_flat', min: 340, max: 680, decimals: 0 },
      { stat: 'skill_cd_pct', min: 2.0, max: 4.2, decimals: 1 },
    ],
    lv40: [
      { stat: 'def_flat', min: 54, max: 98, decimals: 0 },
      { stat: 'hp_flat', min: 480, max: 940, decimals: 0 },
      { stat: 'skill_cd_pct', min: 2.5, max: 5.2, decimals: 1 },
    ],
    lv50: [
      { stat: 'def_flat', min: 72, max: 130, decimals: 0 },
      { stat: 'hp_flat', min: 650, max: 1250, decimals: 0 },
      { stat: 'skill_cd_pct', min: 3.0, max: 6.5, decimals: 1 },
    ],
    lv75: [
      { stat: 'def_flat', min: 98, max: 175, decimals: 0 },
      { stat: 'hp_flat', min: 880, max: 1680, decimals: 0 },
      { stat: 'skill_cd_pct', min: 3.8, max: 8.2, decimals: 1 },
    ],
  },
  // ส่วนขา: ป้องกัน, เลือด, หลบหลีก
  boots: {
    lv1: [
      { stat: 'def_flat', min: 8, max: 18, decimals: 0 },
      { stat: 'hp_flat', min: 60, max: 140, decimals: 0 },
      { stat: 'dodge', min: 4, max: 10, decimals: 0 },
    ],
    lv10: [
      { stat: 'def_flat', min: 16, max: 32, decimals: 0 },
      { stat: 'hp_flat', min: 120, max: 260, decimals: 0 },
      { stat: 'dodge', min: 8, max: 18, decimals: 0 },
    ],
    lv20: [
      { stat: 'def_flat', min: 26, max: 50, decimals: 0 },
      { stat: 'hp_flat', min: 220, max: 450, decimals: 0 },
      { stat: 'dodge', min: 14, max: 28, decimals: 0 },
    ],
    lv30: [
      { stat: 'def_flat', min: 38, max: 72, decimals: 0 },
      { stat: 'hp_flat', min: 340, max: 680, decimals: 0 },
      { stat: 'dodge', min: 20, max: 40, decimals: 0 },
    ],
    lv40: [
      { stat: 'def_flat', min: 54, max: 98, decimals: 0 },
      { stat: 'hp_flat', min: 480, max: 940, decimals: 0 },
      { stat: 'dodge', min: 28, max: 54, decimals: 0 },
    ],
    lv50: [
      { stat: 'def_flat', min: 72, max: 130, decimals: 0 },
      { stat: 'hp_flat', min: 650, max: 1250, decimals: 0 },
      { stat: 'dodge', min: 38, max: 72, decimals: 0 },
    ],
    lv75: [
      { stat: 'def_flat', min: 98, max: 175, decimals: 0 },
      { stat: 'hp_flat', min: 880, max: 1680, decimals: 0 },
      { stat: 'dodge', min: 52, max: 98, decimals: 0 },
    ],
  },
  // ส่วนแหวน: คริเรท, คริดาเมจ, ลดคูลดาวน์, ระยะเวลาร่างแปลง, พลังโจมตีร่างแปลง
  ring: {
    lv1: [
      { stat: 'crit_rate', min: 0.4, max: 1.0, decimals: 2 },
      { stat: 'crit_dmg', min: 1.2, max: 2.8, decimals: 2 },
      { stat: 'skill_cd_pct', min: 0.5, max: 1.5, decimals: 1 },
      { stat: 'transform_duration_sec', min: 4, max: 10, decimals: 0 },
      { stat: 'transform_atk_flat', min: 40, max: 90, decimals: 0 },
    ],
    lv10: [
      { stat: 'crit_rate', min: 0.7, max: 1.5, decimals: 2 },
      { stat: 'crit_dmg', min: 2.0, max: 4.2, decimals: 2 },
      { stat: 'skill_cd_pct', min: 1.0, max: 2.2, decimals: 1 },
      { stat: 'transform_duration_sec', min: 7, max: 16, decimals: 0 },
      { stat: 'transform_atk_flat', min: 80, max: 160, decimals: 0 },
    ],
    lv20: [
      { stat: 'crit_rate', min: 1.0, max: 2.2, decimals: 2 },
      { stat: 'crit_dmg', min: 3.0, max: 6.0, decimals: 2 },
      { stat: 'skill_cd_pct', min: 1.5, max: 3.2, decimals: 1 },
      { stat: 'transform_duration_sec', min: 10, max: 24, decimals: 0 },
      { stat: 'transform_atk_flat', min: 130, max: 250, decimals: 0 },
    ],
    lv30: [
      { stat: 'crit_rate', min: 1.4, max: 3.0, decimals: 2 },
      { stat: 'crit_dmg', min: 4.2, max: 8.0, decimals: 2 },
      { stat: 'skill_cd_pct', min: 2.0, max: 4.2, decimals: 1 },
      { stat: 'transform_duration_sec', min: 14, max: 32, decimals: 0 },
      { stat: 'transform_atk_flat', min: 190, max: 350, decimals: 0 },
    ],
    lv40: [
      { stat: 'crit_rate', min: 1.8, max: 3.8, decimals: 2 },
      { stat: 'crit_dmg', min: 5.5, max: 10.5, decimals: 2 },
      { stat: 'skill_cd_pct', min: 2.5, max: 5.2, decimals: 1 },
      { stat: 'transform_duration_sec', min: 18, max: 42, decimals: 0 },
      { stat: 'transform_atk_flat', min: 260, max: 470, decimals: 0 },
    ],
    lv50: [
      { stat: 'crit_rate', min: 2.2, max: 4.8, decimals: 2 },
      { stat: 'crit_dmg', min: 7.0, max: 13.5, decimals: 2 },
      { stat: 'skill_cd_pct', min: 3.0, max: 6.5, decimals: 1 },
      { stat: 'transform_duration_sec', min: 24, max: 55, decimals: 0 },
      { stat: 'transform_atk_flat', min: 340, max: 620, decimals: 0 },
    ],
    lv75: [
      { stat: 'crit_rate', min: 2.8, max: 6.2, decimals: 2 },
      { stat: 'crit_dmg', min: 9.0, max: 17.5, decimals: 2 },
      { stat: 'skill_cd_pct', min: 3.8, max: 8.2, decimals: 1 },
      { stat: 'transform_duration_sec', min: 32, max: 72, decimals: 0 },
      { stat: 'transform_atk_flat', min: 460, max: 840, decimals: 0 },
    ],
  },
  // ส่วนสร้อย: ดูดเลือด, พลังโจมตีกายภาพ/เวทย์, ลดคูลดาวน์สกิล, ดาเมจสกิล
  neck: {
    lv1: [
      { stat: 'lifesteal', min: 0.3, max: 0.8, decimals: 2 },
      { stat: 'atk_flat', min: 12, max: 28, decimals: 0 },
      { stat: 'skill_cd_pct', min: 0.5, max: 1.5, decimals: 1 },
      { stat: 'skill_dmg', min: 1.0, max: 2.5, decimals: 1 },
    ],
    lv10: [
      { stat: 'lifesteal', min: 0.5, max: 1.2, decimals: 2 },
      { stat: 'atk_flat', min: 22, max: 46, decimals: 0 },
      { stat: 'skill_cd_pct', min: 1.0, max: 2.2, decimals: 1 },
      { stat: 'skill_dmg', min: 1.8, max: 4.0, decimals: 1 },
    ],
    lv20: [
      { stat: 'lifesteal', min: 0.8, max: 1.8, decimals: 2 },
      { stat: 'atk_flat', min: 36, max: 72, decimals: 0 },
      { stat: 'skill_cd_pct', min: 1.5, max: 3.2, decimals: 1 },
      { stat: 'skill_dmg', min: 2.8, max: 6.0, decimals: 1 },
    ],
    lv30: [
      { stat: 'lifesteal', min: 1.2, max: 2.5, decimals: 2 },
      { stat: 'atk_flat', min: 52, max: 102, decimals: 0 },
      { stat: 'skill_cd_pct', min: 2.0, max: 4.2, decimals: 1 },
      { stat: 'skill_dmg', min: 4.0, max: 8.5, decimals: 1 },
    ],
    lv40: [
      { stat: 'lifesteal', min: 1.6, max: 3.2, decimals: 2 },
      { stat: 'atk_flat', min: 72, max: 138, decimals: 0 },
      { stat: 'skill_cd_pct', min: 2.5, max: 5.2, decimals: 1 },
      { stat: 'skill_dmg', min: 5.5, max: 11.5, decimals: 1 },
    ],
    lv50: [
      { stat: 'lifesteal', min: 2.0, max: 4.2, decimals: 2 },
      { stat: 'atk_flat', min: 96, max: 180, decimals: 0 },
      { stat: 'skill_cd_pct', min: 3.0, max: 6.5, decimals: 1 },
      { stat: 'skill_dmg', min: 7.0, max: 15.0, decimals: 1 },
    ],
    lv75: [
      { stat: 'lifesteal', min: 2.6, max: 5.5, decimals: 2 },
      { stat: 'atk_flat', min: 130, max: 245, decimals: 0 },
      { stat: 'skill_cd_pct', min: 3.8, max: 8.2, decimals: 1 },
      { stat: 'skill_dmg', min: 9.0, max: 19.5, decimals: 1 },
    ],
  },
  // ส่วนอาวุธ: พลังโจมตีกายภาพ/เวทย์, คริเรท, คริดาเมจ, ดาเมจสกิล
  weapon: {
    lv1: [
      { stat: 'atk_flat', min: 18, max: 38, decimals: 0 },
      { stat: 'crit_rate', min: 0.5, max: 1.2, decimals: 2 },
      { stat: 'crit_dmg', min: 1.2, max: 2.8, decimals: 2 },
      { stat: 'skill_dmg', min: 1.0, max: 2.5, decimals: 1 },
    ],
    lv10: [
      { stat: 'atk_flat', min: 32, max: 64, decimals: 0 },
      { stat: 'crit_rate', min: 0.8, max: 1.8, decimals: 2 },
      { stat: 'crit_dmg', min: 2.0, max: 4.2, decimals: 2 },
      { stat: 'skill_dmg', min: 1.8, max: 4.0, decimals: 1 },
    ],
    lv20: [
      { stat: 'atk_flat', min: 50, max: 96, decimals: 0 },
      { stat: 'crit_rate', min: 1.2, max: 2.6, decimals: 2 },
      { stat: 'crit_dmg', min: 3.0, max: 6.0, decimals: 2 },
      { stat: 'skill_dmg', min: 2.8, max: 6.0, decimals: 1 },
    ],
    lv30: [
      { stat: 'atk_flat', min: 72, max: 136, decimals: 0 },
      { stat: 'crit_rate', min: 1.6, max: 3.5, decimals: 2 },
      { stat: 'crit_dmg', min: 4.2, max: 8.0, decimals: 2 },
      { stat: 'skill_dmg', min: 4.0, max: 8.5, decimals: 1 },
    ],
    lv40: [
      { stat: 'atk_flat', min: 98, max: 180, decimals: 0 },
      { stat: 'crit_rate', min: 2.0, max: 4.4, decimals: 2 },
      { stat: 'crit_dmg', min: 5.5, max: 10.5, decimals: 2 },
      { stat: 'skill_dmg', min: 5.5, max: 11.5, decimals: 1 },
    ],
    lv50: [
      { stat: 'atk_flat', min: 128, max: 235, decimals: 0 },
      { stat: 'crit_rate', min: 2.5, max: 5.5, decimals: 2 },
      { stat: 'crit_dmg', min: 7.0, max: 13.5, decimals: 2 },
      { stat: 'skill_dmg', min: 7.0, max: 15.0, decimals: 1 },
    ],
    lv75: [
      { stat: 'atk_flat', min: 175, max: 320, decimals: 0 },
      { stat: 'crit_rate', min: 3.2, max: 7.2, decimals: 2 },
      { stat: 'crit_dmg', min: 9.0, max: 17.5, decimals: 2 },
      { stat: 'skill_dmg', min: 9.0, max: 19.5, decimals: 1 },
    ],
  },
};

export const AWAKEN_WEAPON_RANGES: readonly AwakenOptionRange[] = AWAKEN_SLOT_TIER_RANGES.weapon.lv30;
export const AWAKEN_ARMOR_RANGES: readonly AwakenOptionRange[] = AWAKEN_SLOT_TIER_RANGES.armor.lv30;
export const AWAKEN_ACCESSORY_RANGES: readonly AwakenOptionRange[] = AWAKEN_SLOT_TIER_RANGES.ring.lv30;

export function getAwakenSlotPoolKeyForPiece(piece: GearPieceSlot): AwakenSlotPoolKey {
  if (piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger') return 'weapon';
  return piece;
}

export function getAwakenOptionRangesForGear(
  piece: GearPieceSlot,
  tier: ArmorSetTier = 'lv1',
): readonly AwakenOptionRange[] {
  const poolKey = getAwakenSlotPoolKeyForPiece(piece);
  return AWAKEN_SLOT_TIER_RANGES[poolKey][tier] ?? AWAKEN_SLOT_TIER_RANGES[poolKey].lv1;
}

export function getAwakenOptionMetaLabel(stat: SpecialOptionStatKey): string {
  switch (stat) {
    case 'atk_flat':
      return 'พลังโจมตี (กายภาพ/เวทย์)';
    case 'atk_pct':
      return 'พลังโจมตี %';
    case 'def_flat':
      return 'พลังป้องกัน';
    case 'def_pct':
      return 'พลังป้องกัน %';
    case 'hp_flat':
      return 'พลังชีวิต (เลือด)';
    case 'crit_rate':
      return 'คริเรท (%)';
    case 'crit_dmg':
      return 'คริดาเมจ (%)';
    case 'skill_dmg':
      return 'ดาเมจสกิล (%)';
    case 'lifesteal':
      return 'ดูดเลือด (%)';
    case 'accuracy':
      return 'แม่นยำ';
    case 'dodge':
      return 'หลบหลีก';
    case 'skill_cd_pct':
      return 'ลดคูลดาวน์สกิล (%)';
    case 'transform_duration_sec':
      return 'เพิ่มระยะเวลาร่างแปลง (วิ)';
    case 'transform_atk_flat':
      return 'เพิ่มพลังโจมตีร่างแปลง';
    case 'transform_def_flat':
      return 'เพิ่มพลังป้องกันร่างแปลง';
    case 'transform_cd_sec':
      return 'ลดคูลดาวน์ร่างแปลง (วิ)';
    default:
      return stat.toUpperCase();
  }
}

export function getAwakenCategoryForPiece(
  piece: GearPieceSlot,
): 'weapon' | 'armor' | 'accessory' {
  if (piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger') return 'weapon';
  if (piece === 'ring' || piece === 'neck') return 'accessory';
  return 'armor';
}

const VALID_SPECIAL_STATS = new Set<SpecialOptionStatKey>([
  'atk_flat',
  'atk_pct',
  'def_flat',
  'def_pct',
  'hp_flat',
  'crit_rate',
  'crit_dmg',
  'skill_dmg',
  'lifesteal',
  'accuracy',
  'dodge',
  'transform_atk_flat',
  'transform_def_flat',
  'transform_duration_sec',
  'skill_cd_pct',
  'transform_cd_sec',
  'str',
  'agi',
  'int',
  'vit',
]);

const DECIMAL_SPECIAL_STATS = new Set<SpecialOptionStatKey>([
  'crit_rate',
  'crit_dmg',
  'lifesteal',
  'skill_cd_pct',
  'skill_dmg',
  'atk_pct',
  'def_pct',
]);

const VALID_SPECIAL_RARITIES = new Set<SpecialOptionRarity>([
  'low',
  'mid',
  'high',
  'common',
  'rare',
  'epic',
  'legendary',
]);

export function scoreSpecialOptions(options?: readonly GearSpecialOption[] | null): number {
  if (!options || options.length === 0) return 0;
  let score = options.length * 10;
  for (const opt of options) {
    const r = SPECIAL_OPTION_RARITY_META[opt.rarity]?.weightScore ?? 1;
    score += r * 8 + opt.value * 0.15;
  }
  return score;
}

export function getHighestSpecialOptionRarity(
  options?: readonly GearSpecialOption[] | null,
): SpecialOptionRarity | null {
  if (!options || options.length === 0) return null;
  const order: Record<SpecialOptionRarity, number> = {
    low: 1,
    common: 1,
    rare: 2,
    mid: 3,
    epic: 4,
    legendary: 5,
    high: 6,
  };
  let best: SpecialOptionRarity = options[0].rarity;
  for (const o of options) {
    if ((order[o.rarity] ?? 0) > (order[best] ?? 0)) best = o.rarity;
  }
  return best;
}

function rollAwakenRangeValue(range: AwakenOptionRange): GearSpecialOption {
  const t = Math.random();
  const raw = range.min + t * (range.max - range.min);
  const factor = Math.pow(10, range.decimals);
  const value = Math.round(raw * factor) / factor;
  const norm = range.max > range.min ? (value - range.min) / (range.max - range.min) : 0;
  // Colors: Highest = Red ('high'), Mid = Blue ('mid'), Lowest = White ('low')
  const rarity: SpecialOptionRarity = norm >= 2 / 3 ? 'high' : norm >= 1 / 3 ? 'mid' : 'low';
  return { stat: range.stat, value, rarity };
}

/**
 * Roll Blacksmith Equipment Awakening options (Any gear at +13+, 1 time per piece, 1 Key + 10,000 G).
 * Row probabilities: 1 row 45%, 2 rows 35%, 3 rows 15%, 4 rows 5%.
 * All-same-option probability: 4 rows 0.03%, 3 rows 0.7%, 2 rows 1%.
 * Balanced per gear slot (helm, arms, armor, boots, ring, neck, weapon) and scaled by set tier level.
 */
export function rollAwakenOptionsForGear(
  piece: GearPieceSlot,
  tier: ArmorSetTier = 'lv1',
): GearSpecialOption[] {
  const rowRoll = Math.random();
  const rowCount = rowRoll < 0.45 ? 1 : rowRoll < 0.80 ? 2 : rowRoll < 0.95 ? 3 : 4;

  const ranges = getAwakenOptionRangesForGear(piece, tier);

  const sameChance = rowCount === 4 ? 0.0003 : rowCount === 3 ? 0.007 : rowCount === 2 ? 0.01 : 0;
  const allSame = rowCount >= 2 && Math.random() < sameChance;

  const result: GearSpecialOption[] = [];
  if (allSame) {
    const picked = ranges[Math.floor(Math.random() * ranges.length)];
    for (let i = 0; i < rowCount; i++) {
      result.push(rollAwakenRangeValue(picked));
    }
    return result;
  }

  const available = [...ranges];
  for (let i = 0; i < rowCount; i++) {
    let picked: AwakenOptionRange;
    if (available.length > 0) {
      const idx = Math.floor(Math.random() * available.length);
      picked = available.splice(idx, 1)[0];
    } else {
      picked = ranges[Math.floor(Math.random() * ranges.length)];
    }
    result.push(rollAwakenRangeValue(picked));
  }
  return result;
}

export function rollSpecialOptionsForGearDrop(
  _tier: ArmorSetTier,
  _piece: GearPieceSlot,
  _monsterLevel: number,
  _isBoss = false,
): GearSpecialOption[] {
  // Equipment drops with base stats only; special options must be awakened at Blacksmith (+13+ gear).
  return [];
}

export function sanitizeSingleSpecialOptionsList(raw: unknown): GearSpecialOption[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleanList: GearSpecialOption[] = [];
  for (const item of raw.slice(0, 4)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const stat = rec.stat as SpecialOptionStatKey;
    const rarity = rec.rarity as SpecialOptionRarity;
    const value = rec.value;
    if (
      !VALID_SPECIAL_STATS.has(stat) ||
      !VALID_SPECIAL_RARITIES.has(rarity) ||
      typeof value !== 'number' ||
      !Number.isFinite(value)
    ) {
      continue;
    }
    const sanitizedVal = DECIMAL_SPECIAL_STATS.has(stat)
      ? Math.max(0.01, Math.min(100, Math.round(value * 100) / 100))
      : Math.max(1, Math.min(2000, Math.round(value)));
    cleanList.push({
      stat,
      rarity,
      value: sanitizedVal,
    });
  }
  return cleanList.length > 0 ? cleanList : undefined;
}

export function cloneGearSpecialOptionsList(
  opts?: readonly GearSpecialOption[] | null,
): GearSpecialOption[] | undefined {
  if (!opts || opts.length === 0) return undefined;
  return opts.map((o) => ({ stat: o.stat, value: o.value, rarity: o.rarity }));
}

export function getSpecialOptionsSignature(opts?: readonly GearSpecialOption[] | null): string {
  if (!opts || opts.length === 0) return '';
  return opts
    .map((o) => `${o.stat}:${o.rarity}:${o.value}`)
    .sort()
    .join('|');
}

export function createGearInstanceId(prefix = 'g'): string {
  const rand = Math.random().toString(36).slice(2, 7);
  const ts = Date.now().toString(36).slice(-5);
  return `${prefix}_${ts}_${rand}`.replace(/[^-a-zA-Z0-9_]/g, '_').slice(0, 48);
}

export function sanitizeGearItems(raw: unknown): GearPieceInstance[] {
  if (!Array.isArray(raw)) return [];
  const out: GearPieceInstance[] = [];
  const seenIds = new Set<string>();
  const now = Date.now();
  for (const entry of raw) {
    if (out.length >= 220) break;
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    if (!isValidArmorSetTier(rec.tier)) continue;
    const piece = rec.piece as GearPieceSlot;
    if (!GEAR_PIECE_ORDER.includes(piece)) continue;
    const rawExpiresAt =
      typeof rec.expiresAt === 'number' && Number.isFinite(rec.expiresAt) && rec.expiresAt > 0
        ? Math.round(rec.expiresAt)
        : undefined;
    if (rawExpiresAt !== undefined && rawExpiresAt <= now) {
      continue;
    }
    const rawId = typeof rec.id === 'string' ? rec.id.replace(/[^-a-zA-Z0-9_]/g, '_').slice(0, 48) : '';
    let id = rawId.length >= 1 ? rawId : createGearInstanceId('g');
    while (seenIds.has(id)) {
      id = createGearInstanceId('g');
    }
    seenIds.add(id);
    const upgradeLevel = clampUpgradeLevel(rec.upgradeLevel);
    const count =
      typeof rec.count === 'number' && Number.isFinite(rec.count)
        ? Math.max(1, Math.min(999, Math.round(rec.count)))
        : 1;
    const specialOptions = sanitizeSingleSpecialOptionsList(rec.specialOptions);
    out.push({
      id,
      tier: rec.tier,
      piece,
      upgradeLevel,
      ...(specialOptions ? { specialOptions } : {}),
      count,
      ...(rawExpiresAt !== undefined ? { expiresAt: rawExpiresAt } : {}),
    });
  }
  return out;
}

export function sanitizeEquippedGearIds(
  raw: unknown,
  gearItems: readonly GearPieceInstance[],
): EquippedGearIdsMap {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: EquippedGearIdsMap = {};
  for (const piece of GEAR_PIECE_ORDER) {
    const val = src[piece];
    if (typeof val !== 'string' || val.length === 0) continue;
    const match = gearItems.find((item) => item.id === val && item.piece === piece && item.count > 0);
    if (match) {
      out[piece] = match.id;
    }
  }
  return out;
}

export function createInitialGearItems(
  characterClass: StarterCharacterClass = 'knight',
): { gearItems: GearPieceInstance[]; equippedGearIds: EquippedGearIdsMap } {
  const primaryWeapon = getClassPrimaryWeaponSlot(characterClass);
  const starterSlots: GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', primaryWeapon];
  const gearItems: GearPieceInstance[] = [];
  const equippedGearIds: EquippedGearIdsMap = {};
  for (const piece of starterSlots) {
    const id = `starter_lv1_${piece}`;
    gearItems.push({
      id,
      tier: 'lv1',
      piece,
      upgradeLevel: 0,
      count: 1,
    });
    equippedGearIds[piece] = id;
  }
  gearItems.push({
    id: `reward_1d_lv1_${primaryWeapon}`,
    tier: 'lv1',
    piece: primaryWeapon,
    upgradeLevel: MAX_UPGRADE_LEVEL,
    count: 1,
    expiresAt: Date.now() + ONE_DAY_MS,
  });
  return { gearItems, equippedGearIds };
}

export function reconcileGearInventory(params: {
  pieceCounts: GearPieceCounts;
  gearUpgradeLevels: GearUpgradeLevels;
  gearSpecialOptions?: GearSpecialOptionsMap;
  equippedGear: EquippedGearMap;
  rawGearItems?: unknown;
  rawEquippedGearIds?: unknown;
  characterClass?: StarterCharacterClass;
}): {
  gearItems: GearPieceInstance[];
  equippedGearIds: EquippedGearIdsMap;
  pieceCounts: GearPieceCounts;
  gearUpgradeLevels: GearUpgradeLevels;
  gearSpecialOptions: GearSpecialOptionsMap;
} {
  const {
    pieceCounts,
    gearUpgradeLevels,
    gearSpecialOptions,
    equippedGear,
    rawGearItems,
    rawEquippedGearIds,
  } = params;

  const now = Date.now();
  const expiredRawIdsByPiece = new Set<GearPieceSlot>();
  if (Array.isArray(rawGearItems) && rawEquippedGearIds && typeof rawEquippedGearIds === 'object') {
    const rawEqMap = rawEquippedGearIds as Record<string, unknown>;
    for (const piece of GEAR_PIECE_ORDER) {
      const eqIdVal = rawEqMap[piece];
      if (typeof eqIdVal !== 'string' || eqIdVal.length === 0) continue;
      const foundRaw = rawGearItems.find(
        (entry) =>
          entry &&
          typeof entry === 'object' &&
          (entry as Record<string, unknown>).id === eqIdVal &&
          isGearItemExpired(entry as Pick<GearPieceInstance, 'expiresAt'>, now),
      );
      if (foundRaw) {
        expiredRawIdsByPiece.add(piece);
      }
    }
  }

  let gearItems = sanitizeGearItems(rawGearItems).filter((item) => !isGearItemExpired(item, now));
  const hasExplicitGearItems = Array.isArray(rawGearItems) && gearItems.length > 0;

  // Migrate legacy saves (pieceCounts + gearUpgradeLevels + gearSpecialOptions) when gearItems isn't stored yet
  if (!hasExplicitGearItems) {
    gearItems = [];
    for (const tier of ARMOR_SET_ORDER) {
      for (const piece of GEAR_PIECE_ORDER) {
        const cnt = Math.max(0, Math.min(999, Math.round(pieceCounts[tier]?.[piece] ?? 0)));
        if (cnt <= 0) continue;
        const legacyUpg = clampUpgradeLevel(gearUpgradeLevels[tier]?.[piece] ?? 0);
        const legacyOpts = cloneGearSpecialOptionsList(
          gearSpecialOptions?.[makeSpecialOptionKey(tier, piece)],
        );
        const isEquippedThisTier = equippedGear[piece] === tier;
        if (isEquippedThisTier) {
          gearItems.push({
            id: `mig_${tier}_${piece}`,
            tier,
            piece,
            upgradeLevel: legacyUpg,
            ...(legacyOpts ? { specialOptions: legacyOpts } : {}),
            count: 1,
          });
          if (cnt > 1) {
            gearItems.push({
              id: `mig_${tier}_${piece}_spare`,
              tier,
              piece,
              upgradeLevel: 0,
              count: cnt - 1,
            });
          }
        } else if (cnt > 1 && (legacyUpg > 0 || Boolean(legacyOpts))) {
          gearItems.push({
            id: `mig_${tier}_${piece}`,
            tier,
            piece,
            upgradeLevel: legacyUpg,
            ...(legacyOpts ? { specialOptions: legacyOpts } : {}),
            count: 1,
          });
          gearItems.push({
            id: `mig_${tier}_${piece}_spare`,
            tier,
            piece,
            upgradeLevel: 0,
            count: cnt - 1,
          });
        } else {
          gearItems.push({
            id: `mig_${tier}_${piece}`,
            tier,
            piece,
            upgradeLevel: legacyUpg,
            ...(legacyOpts ? { specialOptions: legacyOpts } : {}),
            count: cnt,
          });
        }
      }
    }
  }

  // Ensure any pieceCounts entries missing from gearItems are accounted for (only when migrating / fallback)
  const equippedGearIds = sanitizeEquippedGearIds(rawEquippedGearIds, gearItems);
  const usedIds = new Set(gearItems.map((g) => g.id));

  for (const piece of GEAR_PIECE_ORDER) {
    const eqTier = equippedGear[piece];
    if (eqTier === 'none') {
      delete equippedGearIds[piece];
      continue;
    }

    let eqItem = equippedGearIds[piece]
      ? gearItems.find(
          (g) => g.id === equippedGearIds[piece] && g.piece === piece && g.tier === eqTier && g.count > 0,
        )
      : undefined;

    if (!eqItem) {
      const candidates = gearItems
        .filter((g) => g.piece === piece && g.tier === eqTier && g.count > 0)
        .sort((a, b) => {
          if (b.upgradeLevel !== a.upgradeLevel) return b.upgradeLevel - a.upgradeLevel;
          return scoreSpecialOptions(b.specialOptions) - scoreSpecialOptions(a.specialOptions);
        });
      eqItem = candidates[0];
    }

    if (!eqItem && expiredRawIdsByPiece.has(piece)) {
      // The equipped item expired and no non-expired item of this tier remains: unequip instead of synthesizing
      equippedGear[piece] = 'none';
      delete equippedGearIds[piece];
      continue;
    }

    if (!eqItem) {
      let newId = `sync_${eqTier}_${piece}`;
      while (usedIds.has(newId)) {
        newId = createGearInstanceId('sync');
      }
      usedIds.add(newId);
      const legacyOpts = cloneGearSpecialOptionsList(
        gearSpecialOptions?.[makeSpecialOptionKey(eqTier, piece)],
      );
      eqItem = {
        id: newId,
        tier: eqTier,
        piece,
        upgradeLevel: clampUpgradeLevel(gearUpgradeLevels[eqTier]?.[piece] ?? 0),
        ...(legacyOpts ? { specialOptions: legacyOpts } : {}),
        count: 1,
      };
      gearItems.push(eqItem);
    }

    // Keep the equipped item strictly count: 1 so equipping/upgrading/selling never touches spares
    if (eqItem.count > 1) {
      eqItem.count -= 1;
      let splitId = createGearInstanceId('eq');
      while (usedIds.has(splitId)) {
        splitId = createGearInstanceId('eq');
      }
      usedIds.add(splitId);
      const clonedOpts = cloneGearSpecialOptionsList(eqItem.specialOptions);
      const splitItem: GearPieceInstance = {
        id: splitId,
        tier: eqItem.tier,
        piece: eqItem.piece,
        upgradeLevel: eqItem.upgradeLevel,
        ...(clonedOpts ? { specialOptions: clonedOpts } : {}),
        count: 1,
        ...(typeof eqItem.expiresAt === 'number' && eqItem.expiresAt > 0
          ? { expiresAt: eqItem.expiresAt }
          : {}),
      };
      gearItems.push(splitItem);
      equippedGearIds[piece] = splitItem.id;
    } else {
      equippedGearIds[piece] = eqItem.id;
    }
  }

  // Merge identical unequipped items to keep array compact & within Firestore limits
  const equippedIdSet = new Set(Object.values(equippedGearIds).filter((v): v is string => Boolean(v)));
  const mergedItems: GearPieceInstance[] = [];
  const mergeBucket = new Map<string, GearPieceInstance>();

  for (const item of gearItems) {
    if (item.count <= 0 || isGearItemExpired(item, now)) continue;
    const cleanOpts = cloneGearSpecialOptionsList(item.specialOptions);
    const cleanExpiresAt =
      typeof item.expiresAt === 'number' && Number.isFinite(item.expiresAt) && item.expiresAt > 0
        ? Math.round(item.expiresAt)
        : undefined;
    const normalized: GearPieceInstance = {
      id: item.id,
      tier: item.tier,
      piece: item.piece,
      upgradeLevel: clampUpgradeLevel(item.upgradeLevel),
      ...(cleanOpts ? { specialOptions: cleanOpts } : {}),
      count: Math.max(1, Math.min(999, Math.round(item.count))),
      ...(cleanExpiresAt !== undefined ? { expiresAt: cleanExpiresAt } : {}),
    };

    if (equippedIdSet.has(normalized.id)) {
      normalized.count = 1;
      mergedItems.push(normalized);
      continue;
    }

    const expSig = normalized.expiresAt ? String(normalized.expiresAt) : 'perm';
    const sig = `${normalized.tier}|${normalized.piece}|${normalized.upgradeLevel}|${expSig}|${getSpecialOptionsSignature(normalized.specialOptions)}`;
    const existingBucket = mergeBucket.get(sig);
    if (existingBucket) {
      existingBucket.count = Math.min(999, existingBucket.count + normalized.count);
    } else {
      mergeBucket.set(sig, normalized);
      mergedItems.push(normalized);
    }
  }

  const finalItems = mergedItems.slice(0, 220);

  // Recompute backward-compatible summary maps from finalItems
  const nextPieceCounts: GearPieceCounts = createEmptyPieceRecord(0);
  nextPieceCounts.lv1 = {
    helm: 0,
    armor: 0,
    arms: 0,
    boots: 0,
    ring: 0,
    neck: 0,
    sword: 0,
    bow: 0,
    orb: 0,
    dagger: 0,
  };
  const nextUpgradeLevels: GearUpgradeLevels = createInitialUpgradeLevels();
  const nextSpecialOptions: GearSpecialOptionsMap = {};

  for (const item of finalItems) {
    nextPieceCounts[item.tier][item.piece] = Math.min(
      999,
      (nextPieceCounts[item.tier][item.piece] ?? 0) + item.count,
    );
    const isEq = equippedGearIds[item.piece] === item.id;
    if (isEq) {
      nextUpgradeLevels[item.tier][item.piece] = item.upgradeLevel;
      if (item.specialOptions && item.specialOptions.length > 0) {
        nextSpecialOptions[makeSpecialOptionKey(item.tier, item.piece)] = cloneGearSpecialOptionsList(
          item.specialOptions,
        );
      }
    } else {
      const hasEquippedSameTier = equippedGear[item.piece] === item.tier;
      if (!hasEquippedSameTier) {
        if (item.upgradeLevel > (nextUpgradeLevels[item.tier][item.piece] ?? 0)) {
          nextUpgradeLevels[item.tier][item.piece] = item.upgradeLevel;
        }
        if (item.specialOptions && item.specialOptions.length > 0) {
          const key = makeSpecialOptionKey(item.tier, item.piece);
          if (scoreSpecialOptions(item.specialOptions) > scoreSpecialOptions(nextSpecialOptions[key])) {
            nextSpecialOptions[key] = cloneGearSpecialOptionsList(item.specialOptions);
          }
        }
      }
    }
  }

  return {
    gearItems: finalItems,
    equippedGearIds,
    pieceCounts: nextPieceCounts,
    gearUpgradeLevels: nextUpgradeLevels,
    gearSpecialOptions: nextSpecialOptions,
  };
}

export function sanitizeGearSpecialOptions(raw: unknown): GearSpecialOptionsMap {
  if (!raw || typeof raw !== 'object') return {};
  const out: GearSpecialOptionsMap = {};
  const entries = Object.entries(raw as Record<string, unknown>);
  for (const [key, val] of entries) {
    if (Object.keys(out).length >= 60) break;
    const parts = key.split(':');
    if (parts.length !== 2) continue;
    if (!isValidArmorSetTier(parts[0]) || !GEAR_PIECE_ORDER.includes(parts[1] as GearPieceSlot)) {
      continue;
    }
    const cleanList = sanitizeSingleSpecialOptionsList(val);
    if (cleanList && cleanList.length > 0) {
      out[key] = cleanList;
    }
  }
  return out;
}

export interface RolledGearPieceDrop {
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  upgradePlus: number;
  specialOptions: GearSpecialOption[];
}

/**
 * Monster equipment drops with random enhancement (+1 to +3) AND random Special Options (ออฟชั่นพิเศษ).
 * Bosses have substantially higher drop chance and roll 2–3 high-rarity Special Options.
 */
export function rollGearPieceDropForMonsterLevel(
  monsterLevel: number,
  isBoss = false,
  monsterKind?: MonsterKind,
  mapId?: string,
): RolledGearPieceDrop | null {
  const inIceValley = mapId
    ? mapId === 'ice_valley_v1'
    : monsterKind === 'lv72_frost_wolf' ||
      monsterKind === 'lv78_ice_bear' ||
      monsterKind === 'lv84_frost_knight' ||
      monsterKind === 'lv90_ice_titan_boss' ||
      monsterKind === 'lv100_summit_raid_boss';

  // Lv.75 equipment ONLY drops inside Snow Valley (หุบเขาหิมะ / ice_valley_v1) at a rare 0.3% drop chance
  if (inIceValley && Math.random() < 0.003) {
    const piece = GEAR_PIECE_ORDER[Math.floor(Math.random() * GEAR_PIECE_ORDER.length)];
    const upgradePlus =
      monsterLevel >= 105
        ? Math.floor(Math.random() * 2) + 4
        : isBoss
          ? Math.floor(Math.random() * 3) + 3
          : Math.floor(Math.random() * 3) + 1;
    const specialOptions = rollSpecialOptionsForGearDrop('lv75', piece, monsterLevel, isBoss);
    return { tier: 'lv75', piece, upgradePlus, specialOptions };
  }

  const isIceBossHighTierOnly =
    monsterKind === 'lv90_ice_titan_boss' ||
    monsterKind === 'lv100_summit_raid_boss' ||
    (isBoss && monsterLevel >= 100);
  if (isIceBossHighTierOnly) {
    if (Math.random() >= 0.35) return null;
    const piece = GEAR_PIECE_ORDER[Math.floor(Math.random() * GEAR_PIECE_ORDER.length)];
    const rolledTier: ArmorSetTier = 'lv50';
    const upgradePlus = monsterLevel >= 105 ? Math.floor(Math.random() * 2) + 4 : Math.floor(Math.random() * 3) + 3;
    const specialOptions = rollSpecialOptionsForGearDrop(rolledTier, piece, monsterLevel, true);
    return { tier: rolledTier, piece, upgradePlus, specialOptions };
  }

  const eligibleTiers = ARMOR_SET_ORDER.filter((tier) => {
    if (tier === 'lv75') return false;
    const req = ARMOR_SET_DEFS[tier].requiredLevel;
    return tier === 'lv50' ? monsterLevel >= 50 : monsterLevel > req;
  });
  if (eligibleTiers.length === 0) return null;

  const dropChance = isBoss ? 0.12 : 0.01;
  if (Math.random() >= dropChance) return null;

  const weights = eligibleTiers.map((_, idx) => Math.pow(isBoss ? 2.8 : 2.2, idx));
  const totalW = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * totalW;
  let chosenTier: ArmorSetTier = eligibleTiers[eligibleTiers.length - 1];
  for (let i = 0; i < eligibleTiers.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      chosenTier = eligibleTiers[i];
      break;
    }
  }

  const piece = GEAR_PIECE_ORDER[Math.floor(Math.random() * GEAR_PIECE_ORDER.length)];
  const upgradePlus = isBoss ? Math.floor(Math.random() * 3) + 2 : Math.floor(Math.random() * 3) + 1;
  const specialOptions = rollSpecialOptionsForGearDrop(chosenTier, piece, monsterLevel, isBoss);
  return { tier: chosenTier, piece, upgradePlus, specialOptions };
}

export type RolledUpgradeStoneKind =
  | 'upgrade_stone_normal'
  | 'upgrade_stone_high'
  | 'upgrade_stone_super';

export function rollUpgradeStoneDrops(
  isBoss: boolean,
  monsterKind?: MonsterKind,
): RolledUpgradeStoneKind[] {
  const isIceBossHighTierOnly =
    monsterKind === 'lv90_ice_titan_boss' || monsterKind === 'lv100_summit_raid_boss';
  if (isIceBossHighTierOnly) {
    const drops: RolledUpgradeStoneKind[] = [];
    if (Math.random() < 0.25) {
      drops.push('upgrade_stone_high');
    }
    if (Math.random() < 0.0001) {
      drops.push('upgrade_stone_super');
    }
    return drops;
  }
  const drops: RolledUpgradeStoneKind[] = [];
  if (Math.random() < (isBoss ? 0.1 : 0.004)) {
    drops.push('upgrade_stone_normal');
  }
  if (Math.random() < (isBoss ? 0.03 : 0.001)) {
    drops.push('upgrade_stone_high');
  }
  if (isBoss && Math.random() < 0.0001) {
    drops.push('upgrade_stone_super');
  }
  return drops;
}

export interface LevelMilestoneReward {
  level: number;
  upgradeStonesNormal?: number;
  upgradeStonesHigh?: number;
  upgradeStonesSuper?: number;
  transformScrolls?: number;
  summaryTh: string;
}

export const LEVEL_MILESTONE_REWARDS: readonly LevelMilestoneReward[] = [
  {
    level: 10,
    upgradeStonesNormal: 20,
    summaryTh: 'หินตีบวกธรรมดา x20',
  },
  {
    level: 20,
    upgradeStonesNormal: 20,
    transformScrolls: 3,
    summaryTh: 'หินตีบวกธรรมดา x20, ใบคัมภีร์แปลงร่าง x3',
  },
  {
    level: 30,
    upgradeStonesNormal: 10,
    upgradeStonesHigh: 5,
    summaryTh: 'หินตีบวกธรรมดา x10, หินสกัดระดับสูง x5',
  },
  {
    level: 40,
    upgradeStonesHigh: 3,
    upgradeStonesSuper: 1,
    summaryTh: 'หินสกัดระดับสูง x3, หินซุปเปอร์ x1',
  },
  {
    level: 50,
    upgradeStonesHigh: 5,
    upgradeStonesSuper: 3,
    summaryTh: 'หินสกัดระดับสูง x5, หินซุปเปอร์ x3',
  },
];

export const TRANSFORM_DURATION_SECONDS = 120;
export const TRANSFORM_COOLDOWN_SECONDS = 45;
export const TRANSFORM_REVERT_GUARD_SECONDS = 3;

export interface PlayerCombatStats {
  level: number;
  exp: number;
  expToNext: number;
  maxHp: number;
  atk: number;
  physicalAtk: number;
  magicAtk: number;
  damageType: 'physical' | 'magic';
  attackSpeedMult: number;
  def: number;
  accuracy: number;
  dodge: number;
  critChance: number;
  critMultiplier: number;
  skillDamageBonus: number;
  lifestealPct: number;
  transformAtkBonus: number;
  transformDefBonus: number;
  transformDurationBonusSec: number;
  skillCooldownReductionPct: number;
  transformCooldownReductionSec: number;
  effectiveStr: number;
  effectiveAgi: number;
  effectiveInt: number;
  effectiveVit: number;
  availableStatPoints: number;
  damageReductionPct?: number;
}

export const MAX_PLAYER_LEVEL = 100;

export function getXpRequiredForLevel(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
  let base: number;
  if (clamped <= 8) {
    base = Math.round(70 + (clamped - 1) * 45 + Math.pow(clamped - 1, 1.5) * 14) * 2;
  } else if (clamped <= 25) {
    base = Math.round(520 + (clamped - 8) * 155 + Math.pow(clamped - 8, 1.85) * 24) * 2;
  } else {
    base = Math.round(5800 + (clamped - 25) * 520 + Math.pow(clamped - 25, 2.05) * 52) * 2;
  }
  // After level 30, required XP jumps 10x
  return clamped >= 30 ? base * 10 : base;
}

export function computePlayerStats(
  level: number,
  exp: number,
  armorEquipped: boolean,
  isTransformed: boolean,
  weaponMode: WeaponMode,
  equippedSet: ArmorSetTier = 'lv1',
  equippedGear?: EquippedGearMap,
  upgradeLevels?: GearUpgradeLevels,
  allocatedStats?: AllocatedStats,
  gearSpecialOptions?: GearSpecialOptionsMap,
  gearItems?: readonly GearPieceInstance[] | null,
  equippedGearIds?: EquippedGearIdsMap | null,
  guildLevel = 0,
): PlayerCombatStats {
  const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
  const gearMap: EquippedGearMap = equippedGear ?? {
    helm: armorEquipped ? equippedSet : 'none',
    armor: armorEquipped ? equippedSet : 'none',
    arms: armorEquipped ? equippedSet : 'none',
    boots: armorEquipped ? equippedSet : 'none',
    ring: equippedSet,
    neck: equippedSet,
    sword: weaponMode === 'sword' ? equippedSet : 'none',
    bow: weaponMode === 'bow' ? equippedSet : 'none',
    orb: weaponMode === 'orb' ? equippedSet : 'none',
    dagger: weaponMode === 'dagger' ? equippedSet : 'none',
  };

  let setHpBonus = 0;
  let setDefBonus = 0;
  let sharedAtkFlatBonus = 0;
  let setCritBonus = 0;
  let weaponPhysPctBonus = 0;
  let weaponMagPctBonus = 0;
  let setAccuracyBonus = 0;
  let setDodgeBonus = 0;

  let upgradeHpBonus = 0;
  let weaponPhysFlatBonus = 0;
  let weaponMagFlatBonus = 0;
  let upgradeDefBonus = 0;
  let upgradeCritBonus = 0;
  let upgradeAccuracyBonus = 0;
  let upgradeDodgeBonus = 0;

  // Special option accumulators
  let optAtkFlat = 0;
  let optAtkPct = 0;
  let optDefFlat = 0;
  let optDefPct = 0;
  let optHpFlat = 0;
  let optCritRate = 0;
  let optCritDmg = 0;
  let optSkillDmg = 0;
  let optLifesteal = 0;
  let optAccuracy = 0;
  let optDodge = 0;
  let optTransformAtkFlat = 0;
  let optTransformDefFlat = 0;
  let optTransformDurationSec = 0;
  let optSkillCdPct = 0;
  let optTransformCdSec = 0;
  let optStr = 0;
  let optAgi = 0;
  let optInt = 0;
  let optVit = 0;

  for (const piece of GEAR_PIECE_ORDER) {
    const slotTier = gearMap[piece];
    if (slotTier === 'none') continue;
    const isBodyArmorPiece =
      piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots';
    if (isBodyArmorPiece && !armorEquipped) continue;
    if (piece === 'sword' && weaponMode !== 'sword') continue;
    if (piece === 'bow' && weaponMode !== 'bow') continue;
    if (piece === 'orb' && weaponMode !== 'orb') continue;
    if (piece === 'dagger' && weaponMode !== 'dagger') continue;

    const eqInst = getEquippedGearInstance(piece, gearMap, gearItems, equippedGearIds);
    const def = ARMOR_SET_DEFS[slotTier];
    const share = PIECE_STAT_SHARE[piece];
    setHpBonus += def.hpBonus * share.hp;
    setDefBonus += def.defBonus * share.def;
    setDodgeBonus += Math.round(def.dodgeBonus * share.dodge);
    if (piece === 'ring' || piece === 'neck') {
      const accBase = ACCESSORY_BASE_STATS[piece][slotTier];
      sharedAtkFlatBonus += accBase.atk;
      setCritBonus += accBase.crit;
      setAccuracyBonus += accBase.accuracy;
    } else {
      setCritBonus += def.critChanceBonus * share.crit;
      setAccuracyBonus += Math.round(def.weaponAccuracyBonus * share.accuracy);
    }
    if (piece === 'orb') {
      weaponMagPctBonus += (def.atkMultiplier - 1) * share.atk;
    } else {
      weaponPhysPctBonus += (def.atkMultiplier - 1) * share.atk;
    }

    const upgLv = eqInst ? eqInst.upgradeLevel : (upgradeLevels?.[slotTier]?.[piece] ?? 0);
    if (upgLv > 0) {
      const bonus = getPieceUpgradeStatBonus(slotTier, piece, upgLv);
      upgradeHpBonus += bonus.hp;
      if (piece === 'orb') {
        weaponMagFlatBonus += bonus.atk;
      } else if (piece === 'sword' || piece === 'bow' || piece === 'dagger') {
        weaponPhysFlatBonus += bonus.atk;
      } else {
        sharedAtkFlatBonus += bonus.atk;
      }
      upgradeDefBonus += bonus.def;
      upgradeCritBonus += bonus.crit;
      upgradeAccuracyBonus += bonus.accuracy;
      upgradeDodgeBonus += bonus.dodge;
    }

    const opts = eqInst
      ? eqInst.specialOptions
      : gearSpecialOptions?.[makeSpecialOptionKey(slotTier, piece)];
    if (opts && opts.length > 0) {
      for (const opt of opts) {
        switch (opt.stat) {
          case 'atk_flat':
            optAtkFlat += opt.value;
            break;
          case 'atk_pct':
            optAtkPct += opt.value / 100;
            break;
          case 'def_flat':
            optDefFlat += opt.value;
            break;
          case 'def_pct':
            optDefPct += opt.value / 100;
            break;
          case 'hp_flat':
            optHpFlat += opt.value;
            break;
          case 'crit_rate':
            optCritRate += opt.value / 100;
            break;
          case 'crit_dmg':
            optCritDmg += opt.value / 100;
            break;
          case 'skill_dmg':
            optSkillDmg += opt.value / 100;
            break;
          case 'lifesteal':
            optLifesteal += opt.value / 100;
            break;
          case 'accuracy':
            optAccuracy += opt.value;
            break;
          case 'dodge':
            optDodge += opt.value;
            break;
          case 'transform_atk_flat':
            optTransformAtkFlat += opt.value;
            break;
          case 'transform_def_flat':
            optTransformDefFlat += opt.value;
            break;
          case 'transform_duration_sec':
            optTransformDurationSec += opt.value;
            break;
          case 'skill_cd_pct':
            optSkillCdPct += opt.value;
            break;
          case 'transform_cd_sec':
            optTransformCdSec += opt.value;
            break;
          case 'str':
            optStr += opt.value;
            break;
          case 'agi':
            optAgi += opt.value;
            break;
          case 'int':
            optInt += opt.value;
            break;
          case 'vit':
            optVit += opt.value;
            break;
        }
      }
    }
  }

  const guildBonus = getGuildLevelBonuses(guildLevel);
  const safeAlloc = sanitizeAllocatedStats(allocatedStats, lv);
  const effStr = safeAlloc.str + optStr + guildBonus.bonusAllStats;
  const effAgi = safeAlloc.agi + optAgi + guildBonus.bonusAllStats;
  const effInt = safeAlloc.int + optInt + guildBonus.bonusAllStats;
  const effVit = safeAlloc.vit + optVit + guildBonus.bonusAllStats;

  const isMagicClass = weaponMode === 'orb';
  const damageType: 'physical' | 'magic' = isMagicClass ? 'magic' : 'physical';

  // Separate Physical vs Magic stat scaling per class archetype
  const statPhysAtkBonus =
    weaponMode === 'sword'
      ? effStr * 3.15 + effAgi * 0.90 + effInt * 0.25
      : weaponMode === 'bow'
        ? effAgi * 2.45 + effStr * 1.15 + effInt * 0.35
        : weaponMode === 'dagger'
          ? effAgi * 2.35 + effStr * 1.45 + effInt * 0.25
          : effStr * 0.85 + effAgi * 0.50;

  const statMagAtkBonus =
    weaponMode === 'orb'
      ? effInt * 3.35 + effAgi * 0.55 + effStr * 0.25
      : effInt * 1.10;

  const statDefBonus =
    weaponMode === 'sword'
      ? effVit * 1.75 + effStr * 0.58 + effAgi * 0.30
      : weaponMode === 'bow'
        ? effVit * 1.15 + effAgi * 0.40 + effStr * 0.30
        : weaponMode === 'dagger'
          ? effVit * 1.10 + effAgi * 0.48 + effStr * 0.30
          : effVit * 1.08 + effInt * 0.30 + effAgi * 0.22;

  const statHpBonus =
    weaponMode === 'sword'
      ? effVit * 30 + effStr * 6
      : weaponMode === 'bow'
        ? effVit * 19 + effStr * 4
        : weaponMode === 'dagger'
          ? effVit * 18 + effStr * 4 + effAgi * 2
          : effVit * 18 + effInt * 3;

  const statCritBonus =
    weaponMode === 'dagger'
      ? effAgi * 0.0036 + effStr * 0.0010
      : weaponMode === 'bow'
        ? effAgi * 0.0028 + effStr * 0.0007
        : weaponMode === 'orb'
          ? effAgi * 0.0020 + effInt * 0.0012
          : effAgi * 0.0016 + effStr * 0.0005;

  const statCritDmgBonus =
    weaponMode === 'bow'
      ? effAgi * 0.0032 + effStr * 0.0012
      : weaponMode === 'dagger'
        ? effAgi * 0.0030 + effStr * 0.0014
        : effAgi * 0.0020 + effStr * 0.0010;

  const statSkillDmgBonus =
    weaponMode === 'orb'
      ? effInt * 0.0042
      : weaponMode === 'dagger'
        ? effAgi * 0.0024 + effStr * 0.0018
        : weaponMode === 'bow'
          ? effAgi * 0.0022 + effInt * 0.0020
          : effStr * 0.0022 + effInt * 0.0016;

  // Distinct Rebalanced Class Roles:
  // Knight (sword, Physical): Heavy ATK, High DEF, High HP, Low ACC, Low CRIT, Lowest Dodge
  // Archer (bow, Physical): High ACC, Fast Speed, High Crit DMG, Medium ATK, High Dodge, Low HP & Low DEF
  // Assassin (dagger, Physical): Fragile (Low HP & Low DEF), Medium ATK, Fastest Speed & Highest Crit Rate, Highest Dodge, Medium ACC
  // Mage (orb, Magic): Fragile (Low HP & Low DEF), Highest Magic ATK, Medium ACC, Low Dodge
  const hpRoleMult =
    weaponMode === 'sword' ? 1.44 : weaponMode === 'bow' ? 0.76 : weaponMode === 'dagger' ? 0.74 : 0.74;
  const defRoleMult =
    weaponMode === 'sword' ? 1.50 : weaponMode === 'bow' ? 0.76 : weaponMode === 'dagger' ? 0.72 : 0.68;
  const atkRoleMult =
    weaponMode === 'sword' ? 1.18 : weaponMode === 'bow' ? 0.94 : weaponMode === 'dagger' ? 0.92 : 1.36;
  const critRoleBonus =
    weaponMode === 'dagger' ? 0.20 : weaponMode === 'bow' ? 0.05 : weaponMode === 'orb' ? 0.02 : -0.04;
  const critDmgRoleBase =
    weaponMode === 'bow' ? 1.80 : weaponMode === 'dagger' ? 1.78 : weaponMode === 'orb' ? 1.52 : 1.42;

  const attackSpeedMult = Number(
    (
      weaponMode === 'dagger'
        ? 1.28 + Math.min(0.16, effAgi * 0.0006)
        : weaponMode === 'bow'
          ? 1.18 + Math.min(0.14, effAgi * 0.0005)
          : weaponMode === 'orb'
            ? 1.00
            : 0.90
    ).toFixed(3),
  );

  // Bare-hand penalty when player unequips their active weapon
  const activeWeaponSlot: GearPieceSlot =
    weaponMode === 'bow' ? 'bow' : weaponMode === 'orb' ? 'orb' : weaponMode === 'dagger' ? 'dagger' : 'sword';
  const hasWeaponEquipped = gearMap[activeWeaponSlot] !== 'none';
  const bareHandMult = hasWeaponEquipped ? 1.0 : 0.78;

  // All classes level-up stat gains scaled consistently
  const lvScale = 0.30;

  const baseMaxHp = Math.round(
    (185 +
      ((lv - 1) * 44 + Math.pow(Math.max(0, lv - 1), 1.38) * 14) * lvScale +
      setHpBonus +
      upgradeHpBonus +
      optHpFlat +
      statHpBonus +
      (isTransformed ? 160 + lv * 12 : 0)) *
      hpRoleMult *
      (1 + guildBonus.hpPct),
  );

  const levelBaseAtk = 24 + ((lv - 1) * 7.2 + Math.pow(Math.max(0, lv - 1), 1.28) * 2.1) * lvScale;
  const commonAtkFlat =
    sharedAtkFlatBonus + optAtkFlat + (isTransformed ? optTransformAtkFlat : 0) + guildBonus.atkFlat;
  const commonAtkMult =
    (1 + Math.min(0.65, optAtkPct) + guildBonus.atkPct) * (isTransformed ? 1.52 : 1.0);

  const physRawBase = Math.round(
    (levelBaseAtk + weaponPhysFlatBonus + commonAtkFlat + statPhysAtkBonus) *
      (isMagicClass ? 0.78 : bareHandMult),
  );
  const physMult =
    (1 + weaponPhysPctBonus) * commonAtkMult * (isMagicClass ? 0.85 : atkRoleMult);
  const physicalAtk = Math.max(1, Math.round(physRawBase * physMult));

  const magRawBase = Math.round(
    (levelBaseAtk + weaponMagFlatBonus + commonAtkFlat + statMagAtkBonus) *
      (isMagicClass ? bareHandMult : 0.78),
  );
  const magMult =
    (1 + weaponMagPctBonus) * commonAtkMult * (isMagicClass ? atkRoleMult : 0.85);
  const magicAtk = Math.max(1, Math.round(magRawBase * magMult));

  const atk = isMagicClass ? magicAtk : physicalAtk;

  const def = Math.round(
    (9 +
      ((lv - 1) * 3.15 + Math.pow(Math.max(0, lv - 1), 1.2) * 1.15) * lvScale +
      setDefBonus +
      upgradeDefBonus +
      optDefFlat +
      (isTransformed ? optTransformDefFlat : 0) +
      statDefBonus +
      guildBonus.defFlat +
      (isTransformed ? 28 + lv * 1.0 : 0)) *
      (1 + Math.min(0.65, optDefPct) + guildBonus.defPct) *
      defRoleMult,
  );

  const critChance = Math.max(
    0.04,
    Math.min(
      0.85,
      0.09 +
        (lv - 1) * 0.0065 * lvScale +
        setCritBonus +
        upgradeCritBonus +
        optCritRate +
        statCritBonus +
        critRoleBonus +
        guildBonus.critRateBonus +
        (isTransformed ? 0.14 : 0),
    ),
  );

  const critMultiplier = Math.min(
    3.15,
    (critDmgRoleBase + (isTransformed ? 0.24 : 0)) + Math.min(0.85, optCritDmg + statCritDmgBonus),
  );

  const skillDamageBonus = Math.min(0.85, optSkillDmg + statSkillDmgBonus);
  const lifestealPct = Math.min(0.20, optLifesteal);
  const skillCooldownReductionPct = Math.min(50, optSkillCdPct);
  const transformCooldownReductionSec = Math.min(TRANSFORM_COOLDOWN_SECONDS - 5, optTransformCdSec);

  // Class-differentiated Accuracy & Dodge
  const classAccBonus =
    weaponMode === 'bow' ? 38 : weaponMode === 'dagger' ? 14 : weaponMode === 'orb' ? 12 : -10;
  const classDodgeBonus =
    weaponMode === 'dagger' ? 36 : weaponMode === 'bow' ? 22 : weaponMode === 'orb' ? -4 : -12;
  const statAccBonus =
    weaponMode === 'bow'
      ? effAgi * 1.45 + effStr * 0.35
      : weaponMode === 'orb'
        ? effInt * 0.65 + effAgi * 0.95
        : weaponMode === 'dagger'
          ? effAgi * 1.15 + effStr * 0.45
          : effAgi * 0.75 + effStr * 0.35;
  const statDodgeBonus =
    weaponMode === 'dagger'
      ? effAgi * 1.55 + effVit * 0.15
      : weaponMode === 'bow'
        ? effAgi * 1.38 + effVit * 0.15
        : weaponMode === 'orb'
          ? effAgi * 0.95 + effVit * 0.15
          : effAgi * 0.90 + effVit * 0.12;
  const accuracy = Math.max(
    1,
    Math.round(
      40 +
        (lv - 1) * 3.2 +
        setAccuracyBonus +
        upgradeAccuracyBonus +
        optAccuracy +
        statAccBonus +
        classAccBonus +
        (isTransformed ? 16 : 0),
    ),
  );
  const dodge = Math.max(
    0,
    Math.round(
      34 +
        (lv - 1) * 3.0 +
        setDodgeBonus +
        upgradeDodgeBonus +
        optDodge +
        statDodgeBonus +
        classDodgeBonus +
        (isTransformed ? 14 : 0),
    ),
  );

  return {
    level: lv,
    exp: lv >= MAX_PLAYER_LEVEL ? 0 : Math.max(0, exp),
    expToNext: lv >= MAX_PLAYER_LEVEL ? 0 : getXpRequiredForLevel(lv),
    maxHp: baseMaxHp,
    atk,
    physicalAtk,
    magicAtk,
    damageType,
    attackSpeedMult,
    def,
    accuracy,
    dodge,
    critChance,
    critMultiplier,
    skillDamageBonus,
    lifestealPct,
    transformAtkBonus: optTransformAtkFlat,
    transformDefBonus: optTransformDefFlat,
    transformDurationBonusSec: optTransformDurationSec,
    skillCooldownReductionPct,
    transformCooldownReductionSec,
    effectiveStr: effStr,
    effectiveAgi: effAgi,
    effectiveInt: effInt,
    effectiveVit: effVit,
    availableStatPoints: getAvailableStatPoints(lv, safeAlloc),
  };
}

// ============================================================================
// Monster Level-Difference Color Coding (ขาว / แดง / ฟ้า)
// ============================================================================

export function getMonsterNameColorByLevelDiff(
  monsterLevel: number,
  playerLevel: number,
): '#ff5252' | '#ffffff' | '#60a5fa' {
  const diff = monsterLevel - playerLevel;
  if (diff >= 4) return '#ff5252'; // แดง: มอนสเตอร์เลเวลสูงกว่ามาก
  if (diff <= -4) return '#60a5fa'; // ฟ้า: มอนสเตอร์เลเวลต่ำกว่ามาก
  return '#ffffff'; // ขาว: เลเวลใกล้เคียงกัน
}

export type MonsterArchetype =
  | 'quadruped_agile'
  | 'quadruped_prowl'
  | 'quadruped_heavy'
  | 'quadruped_boss'
  | 'flyer'
  | 'arachnid'
  | 'serpent'
  | 'worm_boss'
  | 'flyer_spirit'
  | 'biped_warrior'
  | 'biped_shaman'
  | 'biped_colossus';

export type MonsterKind =
  | 'lv3_deer'
  | 'lv5_fierce_deer'
  | 'lv6_wolf'
  | 'lv9_alpha_wolf'
  | 'lv11_bear'
  | 'lv15_black_bear'
  | 'lv18_panther_boss'
  | 'lv20_bat'
  | 'lv23_spider'
  | 'lv26_serpent'
  | 'lv31_worm_boss'
  | 'lv33_skeleton'
  | 'lv37_shaman'
  | 'lv44_spirit'
  | 'lv50_red_giant_boss'
  | 'lv51_pharaoh_guard'
  | 'lv54_pharaoh_warden'
  | 'lv57_pharaoh_champion'
  | 'lv60_pharaoh_boss'
  | 'lv60_demon_lord_boss'
  | 'lv55_dun_raider'
  | 'lv58_dun_reaver'
  | 'lv61_dun_stalker'
  | 'lv63_dun_zealot'
  | 'lv65_dungeon_miniboss'
  | 'lv70_dungeon_finalboss'
  | 'lv72_frost_wolf'
  | 'lv78_ice_bear'
  | 'lv84_frost_knight'
  | 'lv90_ice_titan_boss'
  | 'lv100_summit_raid_boss';

export interface MonsterTierStats {
  kind: MonsterKind;
  name: string;
  level: number;
  isBoss: boolean;
  glbFile: string;
  archetype: MonsterArchetype;
  combatStyle: 'melee' | 'ranged';
  projectileSpeed?: number;
  snowVariant?: boolean;
  maxHp: number;
  atk: number;
  def: number;
  xpReward: number;
  respawnSec: number;
  targetHeight: number;
  hoverHeight: number;
  hpBarHeight: number;
  bodyRadius: number;
  yawOffset: number;
  moveSpeed: number;
  leashRange: number;
  aggroRange: number;
  attackRange: number;
  hitReach: number;
  portraitUrl: string;
  accentHex: number;
  attackLightHex: number;
  vfxCoreColor: [number, number, number];
  vfxEdgeColor: [number, number, number];
  colorTintHex?: number;
  colorDesaturate?: number;
  colorBrightness?: number;
}

/**
 * Rebalanced Monster & Boss Stats:
 * - Normal monsters have balanced HP/ATK/DEF tuned for manual stat allocation + special-option gear.
 * - Bosses are genuinely challenging encounters with high HP (~2.7-3.0x), fierce ATK (~1.65-1.75x), and tough DEF (~2.0-2.1x).
 */
export const MONSTER_TIER_STATS: Record<MonsterKind, MonsterTierStats> = {
  lv3_deer: {
    kind: 'lv3_deer',
    name: 'กวางป่าเขาเหล็ก',
    level: 3,
    isBoss: false,
    glbFile: 'mon3.glb',
    archetype: 'quadruped_agile',
    combatStyle: 'melee',
    maxHp: 340,
    atk: 26,
    def: 10,
    xpReward: 26,
    respawnSec: 6.5,
    targetHeight: 1.9,
    hoverHeight: 0,
    hpBarHeight: 2.35,
    bodyRadius: 0.9,
    yawOffset: 0,
    moveSpeed: 4.1,
    leashRange: 17,
    aggroRange: 8.5,
    attackRange: 2.35,
    hitReach: 3.15,
    portraitUrl: '',
    accentHex: 0xa3e635,
    attackLightHex: 0x84cc16,
    vfxCoreColor: [0.92, 1.0, 0.72],
    vfxEdgeColor: [0.45, 0.85, 0.16],
  },
  lv5_fierce_deer: {
    kind: 'lv5_fierce_deer',
    name: 'กวางป่าดุร้าย',
    level: 5,
    isBoss: false,
    glbFile: 'mon3.glb',
    archetype: 'quadruped_agile',
    combatStyle: 'melee',
    maxHp: 560,
    atk: 36,
    def: 16,
    xpReward: 42,
    respawnSec: 7.0,
    targetHeight: 2.38,
    hoverHeight: 0,
    hpBarHeight: 2.95,
    bodyRadius: 1.12,
    yawOffset: 0,
    moveSpeed: 4.35,
    leashRange: 17,
    aggroRange: 9.2,
    attackRange: 2.65,
    hitReach: 3.45,
    portraitUrl: '',
    accentHex: 0x9ca3af,
    attackLightHex: 0x6b7280,
    vfxCoreColor: [0.9, 0.92, 0.96],
    vfxEdgeColor: [0.45, 0.48, 0.54],
    colorTintHex: 0xc2c9d4,
    colorDesaturate: 0.94,
    colorBrightness: 1.05,
  },
  lv6_wolf: {
    kind: 'lv6_wolf',
    name: 'หมาป่าเงาจันทร์',
    level: 6,
    isBoss: false,
    glbFile: 'mon6-v1.glb',
    archetype: 'quadruped_prowl',
    combatStyle: 'melee',
    maxHp: 680,
    atk: 40,
    def: 19,
    xpReward: 50,
    respawnSec: 7.5,
    targetHeight: 1.8,
    hoverHeight: 0,
    hpBarHeight: 2.3,
    bodyRadius: 0.96,
    yawOffset: 0,
    moveSpeed: 4.35,
    leashRange: 18,
    aggroRange: 9.2,
    attackRange: 2.45,
    hitReach: 3.3,
    portraitUrl: '',
    accentHex: 0xf59e0b,
    attackLightHex: 0xf97316,
    vfxCoreColor: [1.0, 0.92, 0.65],
    vfxEdgeColor: [0.96, 0.45, 0.08],
  },
  lv9_alpha_wolf: {
    kind: 'lv9_alpha_wolf',
    name: 'จ่าฝูงหมาป่า',
    level: 9,
    isBoss: false,
    glbFile: 'mon6-v1.glb',
    archetype: 'quadruped_prowl',
    combatStyle: 'melee',
    maxHp: 1100,
    atk: 56,
    def: 27,
    xpReward: 82,
    respawnSec: 8.0,
    targetHeight: 2.34,
    hoverHeight: 0,
    hpBarHeight: 2.9,
    bodyRadius: 1.22,
    yawOffset: 0,
    moveSpeed: 4.6,
    leashRange: 19,
    aggroRange: 10.4,
    attackRange: 2.75,
    hitReach: 3.6,
    portraitUrl: '',
    accentHex: 0xef4444,
    attackLightHex: 0xb91c1c,
    vfxCoreColor: [0.95, 0.72, 0.68],
    vfxEdgeColor: [0.65, 0.14, 0.12],
    colorTintHex: 0x7a808c,
    colorDesaturate: 0.4,
    colorBrightness: 0.44,
  },
  lv11_bear: {
    kind: 'lv11_bear',
    name: 'หมีเกราะเหล็ก',
    level: 11,
    isBoss: false,
    glbFile: 'mon11-v1.glb',
    archetype: 'quadruped_heavy',
    combatStyle: 'melee',
    maxHp: 1360,
    atk: 66,
    def: 34,
    xpReward: 102,
    respawnSec: 8.5,
    targetHeight: 2.05,
    hoverHeight: 0,
    hpBarHeight: 2.55,
    bodyRadius: 1.05,
    yawOffset: 0,
    moveSpeed: 4.5,
    leashRange: 20,
    aggroRange: 10.5,
    attackRange: 2.6,
    hitReach: 3.55,
    portraitUrl: '',
    accentHex: 0x38bdf8,
    attackLightHex: 0x60a5fa,
    vfxCoreColor: [0.82, 0.96, 1.0],
    vfxEdgeColor: [0.22, 0.65, 0.98],
  },
  lv15_black_bear: {
    kind: 'lv15_black_bear',
    name: 'หมีดำ',
    level: 15,
    isBoss: false,
    glbFile: 'mon11-v1.glb',
    archetype: 'quadruped_heavy',
    combatStyle: 'melee',
    maxHp: 2150,
    atk: 88,
    def: 46,
    xpReward: 155,
    respawnSec: 9.5,
    targetHeight: 2.48,
    hoverHeight: 0,
    hpBarHeight: 3.05,
    bodyRadius: 1.28,
    yawOffset: 0,
    moveSpeed: 4.65,
    leashRange: 21,
    aggroRange: 11.2,
    attackRange: 2.9,
    hitReach: 3.85,
    portraitUrl: '',
    accentHex: 0x64748b,
    attackLightHex: 0x334155,
    vfxCoreColor: [0.75, 0.78, 0.86],
    vfxEdgeColor: [0.18, 0.22, 0.3],
    colorTintHex: 0x4b5563,
    colorDesaturate: 0.9,
    colorBrightness: 0.2,
  },
  lv18_panther_boss: {
    kind: 'lv18_panther_boss',
    name: 'เสือดำปีศาจแห่งพงไพร',
    level: 18,
    isBoss: true,
    glbFile: 'boss15.glb',
    archetype: 'quadruped_boss',
    combatStyle: 'melee',
    maxHp: 17500,
    atk: 185,
    def: 105,
    xpReward: 920,
    respawnSec: 300,
    targetHeight: 3.1,
    hoverHeight: 0,
    hpBarHeight: 3.85,
    bodyRadius: 1.45,
    yawOffset: 0,
    moveSpeed: 5.35,
    leashRange: 30,
    aggroRange: 15.0,
    attackRange: 3.55,
    hitReach: 4.65,
    portraitUrl: '',
    accentHex: 0xef4444,
    attackLightHex: 0xff5a1f,
    vfxCoreColor: [1.0, 0.85, 0.55],
    vfxEdgeColor: [0.94, 0.22, 0.14],
  },
  lv20_bat: {
    kind: 'lv20_bat',
    name: 'ค้างคาวปีศาจรัตติกาล',
    level: 20,
    isBoss: false,
    glbFile: 'mon20-v1.glb',
    archetype: 'flyer',
    combatStyle: 'melee',
    maxHp: 3650,
    atk: 125,
    def: 64,
    xpReward: 212,
    respawnSec: 9,
    targetHeight: 2.05,
    hoverHeight: 0.72,
    hpBarHeight: 3.15,
    bodyRadius: 1.0,
    yawOffset: 0,
    moveSpeed: 4.85,
    leashRange: 21,
    aggroRange: 12.5,
    attackRange: 2.75,
    hitReach: 3.65,
    portraitUrl: '',
    accentHex: 0x5eead4,
    attackLightHex: 0x2dd4bf,
    vfxCoreColor: [0.85, 1.0, 0.96],
    vfxEdgeColor: [0.18, 0.84, 0.75],
  },
  lv23_spider: {
    kind: 'lv23_spider',
    name: 'แมงมุมยักษ์ใต้พิภพ',
    level: 23,
    isBoss: false,
    glbFile: 'mon24-v1.glb',
    archetype: 'arachnid',
    combatStyle: 'melee',
    maxHp: 5450,
    atk: 158,
    def: 80,
    xpReward: 320,
    respawnSec: 9.5,
    targetHeight: 2.1,
    hoverHeight: 0,
    hpBarHeight: 2.75,
    bodyRadius: 1.12,
    yawOffset: 0,
    moveSpeed: 4.95,
    leashRange: 22,
    aggroRange: 13.0,
    attackRange: 2.85,
    hitReach: 3.8,
    portraitUrl: '',
    accentHex: 0xc084fc,
    attackLightHex: 0xa855f7,
    vfxCoreColor: [0.95, 0.85, 1.0],
    vfxEdgeColor: [0.66, 0.33, 0.97],
  },
  lv26_serpent: {
    kind: 'lv26_serpent',
    name: 'อสรพิษศิลาอาถรรพ์',
    level: 26,
    isBoss: false,
    glbFile: 'mon27-v1.glb',
    archetype: 'serpent',
    combatStyle: 'melee',
    maxHp: 7950,
    atk: 192,
    def: 102,
    xpReward: 468,
    respawnSec: 10.5,
    targetHeight: 2.4,
    hoverHeight: 0,
    hpBarHeight: 3.05,
    bodyRadius: 1.18,
    yawOffset: 0,
    moveSpeed: 4.5,
    leashRange: 22,
    aggroRange: 11.5,
    attackRange: 3.0,
    hitReach: 3.95,
    portraitUrl: '',
    accentHex: 0xfacc15,
    attackLightHex: 0xeab308,
    vfxCoreColor: [1.0, 0.96, 0.65],
    vfxEdgeColor: [0.85, 0.65, 0.08],
  },
  lv31_worm_boss: {
    kind: 'lv31_worm_boss',
    name: 'หนอนยักษ์ปีศาจแห่งหุบเหว',
    level: 31,
    isBoss: true,
    glbFile: 'boss31-v1.glb',
    archetype: 'worm_boss',
    combatStyle: 'ranged',
    projectileSpeed: 21.5,
    maxHp: 58000,
    atk: 410,
    def: 245,
    xpReward: 3040,
    respawnSec: 300,
    targetHeight: 3.45,
    hoverHeight: 0,
    hpBarHeight: 4.35,
    bodyRadius: 1.6,
    yawOffset: 0,
    moveSpeed: 5.05,
    leashRange: 32,
    aggroRange: 17.0,
    attackRange: 10.8,
    hitReach: 14.3,
    portraitUrl: '',
    accentHex: 0x38bdf8,
    attackLightHex: 0x38bdf8,
    vfxCoreColor: [0.85, 0.98, 1.0],
    vfxEdgeColor: [0.16, 0.72, 0.98],
  },
  lv33_skeleton: {
    kind: 'lv33_skeleton',
    name: 'นักรบโครงกระดูกต้องสาป',
    level: 33,
    isBoss: false,
    glbFile: 'mon33-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 11800,
    atk: 285,
    def: 140,
    xpReward: 728,
    respawnSec: 10.5,
    targetHeight: 2.25,
    hoverHeight: 0,
    hpBarHeight: 2.9,
    bodyRadius: 1.08,
    yawOffset: 0,
    moveSpeed: 5.0,
    leashRange: 24,
    aggroRange: 13.5,
    attackRange: 2.9,
    hitReach: 3.85,
    portraitUrl: '',
    accentHex: 0xfb7185,
    attackLightHex: 0xf43f5e,
    vfxCoreColor: [1.0, 0.85, 0.88],
    vfxEdgeColor: [0.95, 0.25, 0.37],
  },
  lv37_shaman: {
    kind: 'lv37_shaman',
    name: 'หมอผีวิญญาณอเวจี',
    level: 37,
    isBoss: false,
    glbFile: 'mon37-v1.glb',
    archetype: 'biped_shaman',
    combatStyle: 'ranged',
    projectileSpeed: 19.0,
    maxHp: 16400,
    atk: 340,
    def: 165,
    xpReward: 1032,
    respawnSec: 11.5,
    targetHeight: 2.35,
    hoverHeight: 0,
    hpBarHeight: 3.05,
    bodyRadius: 1.15,
    yawOffset: 0,
    moveSpeed: 5.15,
    leashRange: 25,
    aggroRange: 14.0,
    attackRange: 9.6,
    hitReach: 13.1,
    portraitUrl: '',
    accentHex: 0xf97316,
    attackLightHex: 0xea580c,
    vfxCoreColor: [1.0, 0.88, 0.68],
    vfxEdgeColor: [0.92, 0.35, 0.05],
  },
  lv44_spirit: {
    kind: 'lv44_spirit',
    name: 'ภูตวิญญาณแค้น',
    level: 44,
    isBoss: false,
    glbFile: 'mon44-v1.glb',
    archetype: 'flyer_spirit',
    combatStyle: 'ranged',
    projectileSpeed: 21.0,
    maxHp: 24800,
    atk: 415,
    def: 205,
    xpReward: 1536,
    respawnSec: 12.5,
    targetHeight: 2.65,
    hoverHeight: 0.55,
    hpBarHeight: 3.75,
    bodyRadius: 1.28,
    yawOffset: 0,
    moveSpeed: 5.2,
    leashRange: 26,
    aggroRange: 14.5,
    attackRange: 10.2,
    hitReach: 13.7,
    portraitUrl: '',
    accentHex: 0xe11d48,
    attackLightHex: 0xdc2626,
    vfxCoreColor: [1.0, 0.78, 0.86],
    vfxEdgeColor: [0.88, 0.11, 0.28],
  },
  lv50_red_giant_boss: {
    kind: 'lv50_red_giant_boss',
    name: 'ปีศาจยักษ์แดงจ้าวอเวจี',
    level: 50,
    isBoss: true,
    glbFile: 'boss50-v1.glb',
    archetype: 'biped_colossus',
    combatStyle: 'melee',
    maxHp: 172000,
    atk: 825,
    def: 495,
    xpReward: 9600,
    respawnSec: 300,
    targetHeight: 3.85,
    hoverHeight: 0,
    hpBarHeight: 4.85,
    bodyRadius: 1.85,
    yawOffset: 0,
    moveSpeed: 5.45,
    leashRange: 34,
    aggroRange: 17.5,
    attackRange: 4.05,
    hitReach: 5.15,
    portraitUrl: '',
    accentHex: 0xdc2626,
    attackLightHex: 0xef4444,
    vfxCoreColor: [1.0, 0.82, 0.58],
    vfxEdgeColor: [0.86, 0.15, 0.15],
  },
  lv51_pharaoh_guard: {
    kind: 'lv51_pharaoh_guard',
    name: 'ผู้พิทักษ์สุสารแห่งอดูบิส',
    level: 51,
    isBoss: false,
    glbFile: 'mon51-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 36500,
    atk: 480,
    def: 240,
    xpReward: 2224,
    respawnSec: 12,
    targetHeight: 2.38,
    hoverHeight: 0,
    hpBarHeight: 3.1,
    bodyRadius: 1.12,
    yawOffset: 0,
    moveSpeed: 4.9,
    leashRange: 18,
    aggroRange: 11.5,
    attackRange: 2.95,
    hitReach: 3.9,
    portraitUrl: '',
    accentHex: 0xf59e0b,
    attackLightHex: 0xfbbf24,
    vfxCoreColor: [1.0, 0.94, 0.72],
    vfxEdgeColor: [0.96, 0.62, 0.08],
  },
  lv54_pharaoh_warden: {
    kind: 'lv54_pharaoh_warden',
    name: 'องครักษ์ศิลาฟาโร',
    level: 54,
    isBoss: false,
    glbFile: 'mon54-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 49500,
    atk: 555,
    def: 275,
    xpReward: 2920,
    respawnSec: 13,
    targetHeight: 2.52,
    hoverHeight: 0,
    hpBarHeight: 3.25,
    bodyRadius: 1.18,
    yawOffset: 0,
    moveSpeed: 5.05,
    leashRange: 19,
    aggroRange: 12.0,
    attackRange: 3.05,
    hitReach: 4.05,
    portraitUrl: '',
    accentHex: 0x38bdf8,
    attackLightHex: 0x0ea5e9,
    vfxCoreColor: [0.85, 0.96, 1.0],
    vfxEdgeColor: [0.14, 0.68, 0.96],
  },
  lv57_pharaoh_champion: {
    kind: 'lv57_pharaoh_champion',
    name: 'แชมเปี้ยนต้องสาปฟาโร',
    level: 57,
    isBoss: false,
    glbFile: 'mon57-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 66500,
    atk: 630,
    def: 320,
    xpReward: 3800,
    respawnSec: 14,
    targetHeight: 2.66,
    hoverHeight: 0,
    hpBarHeight: 3.45,
    bodyRadius: 1.24,
    yawOffset: 0,
    moveSpeed: 5.2,
    leashRange: 20,
    aggroRange: 12.5,
    attackRange: 3.15,
    hitReach: 4.2,
    portraitUrl: '',
    accentHex: 0xa855f7,
    attackLightHex: 0xc084fc,
    vfxCoreColor: [0.95, 0.85, 1.0],
    vfxEdgeColor: [0.66, 0.25, 0.95],
  },
  lv60_pharaoh_boss: {
    kind: 'lv60_pharaoh_boss',
    name: 'มหาเทพฟาโรผู้พิทักษ์',
    level: 60,
    isBoss: true,
    glbFile: 'boss60-v1.glb',
    archetype: 'biped_colossus',
    combatStyle: 'melee',
    maxHp: 425000,
    atk: 1220,
    def: 725,
    xpReward: 22400,
    respawnSec: 300,
    targetHeight: 4.25,
    hoverHeight: 0,
    hpBarHeight: 5.35,
    bodyRadius: 1.95,
    yawOffset: 0,
    moveSpeed: 5.4,
    leashRange: 24,
    aggroRange: 15.0,
    attackRange: 4.25,
    hitReach: 5.4,
    portraitUrl: '',
    accentHex: 0xf59e0b,
    attackLightHex: 0xff6b1a,
    vfxCoreColor: [1.0, 0.9, 0.56],
    vfxEdgeColor: [0.96, 0.36, 0.08],
  },
  lv60_demon_lord_boss: {
    kind: 'lv60_demon_lord_boss',
    name: 'จอมมารแห่งบัลลังก์เพลิง',
    level: 60,
    isBoss: true,
    glbFile: 'boss60-v1.glb',
    archetype: 'biped_colossus',
    combatStyle: 'melee',
    maxHp: 360000,
    atk: 1090,
    def: 640,
    xpReward: 34000,
    respawnSec: 99999,
    targetHeight: 4.8,
    hoverHeight: 0,
    hpBarHeight: 5.95,
    bodyRadius: 2.05,
    yawOffset: 0,
    moveSpeed: 5.5,
    leashRange: 28,
    aggroRange: 18.0,
    attackRange: 4.5,
    hitReach: 5.8,
    portraitUrl: '',
    accentHex: 0xef4444,
    attackLightHex: 0xff3b1a,
    vfxCoreColor: [1.0, 0.78, 0.42],
    vfxEdgeColor: [0.94, 0.16, 0.08],
  },
  lv55_dun_raider: {
    kind: 'lv55_dun_raider',
    name: 'นักรบถ้ำปีศาจ',
    level: 55,
    isBoss: false,
    glbFile: 'dun55-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 66000,
    atk: 810,
    def: 285,
    xpReward: 5800,
    respawnSec: 99999,
    targetHeight: 2.35,
    hoverHeight: 0,
    hpBarHeight: 3.05,
    bodyRadius: 0.92,
    yawOffset: 0,
    moveSpeed: 4.55,
    leashRange: 38,
    aggroRange: 26.0,
    attackRange: 2.65,
    hitReach: 3.35,
    portraitUrl: '',
    accentHex: 0xf97316,
    attackLightHex: 0xff5a1f,
    vfxCoreColor: [1.0, 0.85, 0.5],
    vfxEdgeColor: [0.92, 0.25, 0.08],
  },
  lv58_dun_reaver: {
    kind: 'lv58_dun_reaver',
    name: 'เพชฌฆาตบ่อโลหิต',
    level: 58,
    isBoss: false,
    glbFile: 'dun58-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 84000,
    atk: 950,
    def: 335,
    xpReward: 6800,
    respawnSec: 99999,
    targetHeight: 2.45,
    hoverHeight: 0,
    hpBarHeight: 3.15,
    bodyRadius: 0.98,
    yawOffset: 0,
    moveSpeed: 4.8,
    leashRange: 40,
    aggroRange: 28.0,
    attackRange: 2.75,
    hitReach: 3.5,
    portraitUrl: '',
    accentHex: 0xef4444,
    attackLightHex: 0xff3b2f,
    vfxCoreColor: [1.0, 0.72, 0.55],
    vfxEdgeColor: [0.85, 0.12, 0.12],
  },
  lv61_dun_stalker: {
    kind: 'lv61_dun_stalker',
    name: 'ผู้ไล่ล่าเหวลาวา',
    level: 61,
    isBoss: false,
    glbFile: 'dun61-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 104000,
    atk: 1090,
    def: 380,
    xpReward: 8000,
    respawnSec: 99999,
    targetHeight: 2.52,
    hoverHeight: 0,
    hpBarHeight: 3.25,
    bodyRadius: 1.0,
    yawOffset: 0,
    moveSpeed: 5.1,
    leashRange: 42,
    aggroRange: 30.0,
    attackRange: 2.85,
    hitReach: 3.6,
    portraitUrl: '',
    accentHex: 0xfb923c,
    attackLightHex: 0xff6b1a,
    vfxCoreColor: [1.0, 0.88, 0.55],
    vfxEdgeColor: [0.95, 0.32, 0.06],
  },
  lv63_dun_zealot: {
    kind: 'lv63_dun_zealot',
    name: 'สาวกคลั่งแห่งแท่นพิธี',
    level: 63,
    isBoss: false,
    glbFile: 'dun63-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 124000,
    atk: 1230,
    def: 420,
    xpReward: 9400,
    respawnSec: 99999,
    targetHeight: 2.6,
    hoverHeight: 0,
    hpBarHeight: 3.35,
    bodyRadius: 1.05,
    yawOffset: 0,
    moveSpeed: 5.25,
    leashRange: 46,
    aggroRange: 32.0,
    attackRange: 3.0,
    hitReach: 3.8,
    portraitUrl: '',
    accentHex: 0xc084fc,
    attackLightHex: 0xd946ef,
    vfxCoreColor: [0.98, 0.78, 1.0],
    vfxEdgeColor: [0.68, 0.14, 0.86],
  },
  lv65_dungeon_miniboss: {
    kind: 'lv65_dungeon_miniboss',
    name: 'ผู้คุมทรมานใต้พิภพ',
    level: 65,
    isBoss: true,
    glbFile: 'bossdun1-v1.glb',
    archetype: 'biped_colossus',
    combatStyle: 'melee',
    maxHp: 510000,
    atk: 1800,
    def: 585,
    xpReward: 30000,
    respawnSec: 99999,
    targetHeight: 4.35,
    hoverHeight: 0,
    hpBarHeight: 5.45,
    bodyRadius: 1.82,
    yawOffset: 0,
    moveSpeed: 5.25,
    leashRange: 44,
    aggroRange: 30.0,
    attackRange: 4.3,
    hitReach: 5.5,
    portraitUrl: '',
    accentHex: 0xf43f5e,
    attackLightHex: 0xff2222,
    vfxCoreColor: [1.0, 0.82, 0.56],
    vfxEdgeColor: [0.9, 0.12, 0.18],
  },
  lv70_dungeon_finalboss: {
    kind: 'lv70_dungeon_finalboss',
    name: 'จอมมารแห่งบัลลังก์เพลิง',
    level: 70,
    isBoss: true,
    glbFile: 'aurasy-v1.glb',
    archetype: 'biped_colossus',
    combatStyle: 'melee',
    maxHp: 980000,
    atk: 2420,
    def: 810,
    xpReward: 62000,
    respawnSec: 99999,
    targetHeight: 5.1,
    hoverHeight: 0.9,
    hpBarHeight: 6.5,
    bodyRadius: 1.75,
    yawOffset: 0,
    moveSpeed: 5.85,
    leashRange: 56,
    aggroRange: 38.0,
    attackRange: 7.2,
    hitReach: 8.8,
    portraitUrl: '',
    accentHex: 0x6366f1,
    attackLightHex: 0x93c5fd,
    vfxCoreColor: [0.88, 0.95, 1.0],
    vfxEdgeColor: [0.36, 0.32, 0.95],
  },
  lv72_frost_wolf: {
    kind: 'lv72_frost_wolf',
    name: 'หมาป่าหิมะสีขาว',
    level: 72,
    isBoss: false,
    glbFile: 'mon6-v1.glb',
    archetype: 'quadruped_prowl',
    combatStyle: 'melee',
    snowVariant: true,
    maxHp: 142000,
    atk: 1380,
    def: 480,
    xpReward: 13200,
    respawnSec: 12,
    targetHeight: 2.35,
    hoverHeight: 0,
    hpBarHeight: 3.05,
    bodyRadius: 1.12,
    yawOffset: 0,
    moveSpeed: 5.4,
    leashRange: 28,
    aggroRange: 16.0,
    attackRange: 2.9,
    hitReach: 3.85,
    portraitUrl: '',
    accentHex: 0xe0f2fe,
    attackLightHex: 0xbae6fd,
    vfxCoreColor: [0.95, 0.99, 1.0],
    vfxEdgeColor: [0.42, 0.80, 0.98],
  },
  lv78_ice_bear: {
    kind: 'lv78_ice_bear',
    name: 'หมีขาวจ้าวเหมันต์',
    level: 78,
    isBoss: false,
    glbFile: 'mon11-v1.glb',
    archetype: 'quadruped_heavy',
    combatStyle: 'melee',
    snowVariant: true,
    maxHp: 200000,
    atk: 1690,
    def: 595,
    xpReward: 18400,
    respawnSec: 13.5,
    targetHeight: 2.75,
    hoverHeight: 0,
    hpBarHeight: 3.45,
    bodyRadius: 1.38,
    yawOffset: 0,
    moveSpeed: 5.0,
    leashRange: 30,
    aggroRange: 16.5,
    attackRange: 3.2,
    hitReach: 4.25,
    portraitUrl: '',
    accentHex: 0xdbeafe,
    attackLightHex: 0x7dd3fc,
    vfxCoreColor: [0.94, 0.99, 1.0],
    vfxEdgeColor: [0.36, 0.74, 0.96],
  },
  lv84_frost_knight: {
    kind: 'lv84_frost_knight',
    name: 'อัศวินน้ำแข็งโบราณ',
    level: 84,
    isBoss: false,
    glbFile: 'mon54-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    snowVariant: true,
    maxHp: 270000,
    atk: 2020,
    def: 720,
    xpReward: 25600,
    respawnSec: 14.5,
    targetHeight: 3.0,
    hoverHeight: 0,
    hpBarHeight: 3.85,
    bodyRadius: 1.32,
    yawOffset: 0,
    moveSpeed: 5.35,
    leashRange: 32,
    aggroRange: 17.5,
    attackRange: 3.35,
    hitReach: 4.45,
    portraitUrl: '',
    accentHex: 0xc7d2fe,
    attackLightHex: 0x93c5fd,
    vfxCoreColor: [0.95, 0.98, 1.0],
    vfxEdgeColor: [0.52, 0.68, 0.98],
  },
  lv90_ice_titan_boss: {
    kind: 'lv90_ice_titan_boss',
    name: 'ราชันย์วิญญาณน้ำแข็ง',
    level: 100,
    isBoss: true,
    glbFile: 'mon44-v1.glb',
    archetype: 'flyer_spirit',
    combatStyle: 'ranged',
    projectileSpeed: 22.0,
    snowVariant: true,
    maxHp: 10600000,
    atk: 9850,
    def: 3250,
    xpReward: 120000,
    respawnSec: 300,
    targetHeight: 13.25,
    hoverHeight: 1.5,
    hpBarHeight: 16.5,
    bodyRadius: 3.1,
    yawOffset: 0,
    moveSpeed: 5.8,
    leashRange: 40,
    aggroRange: 34.0,
    attackRange: 26.0,
    hitReach: 31.0,
    portraitUrl: '',
    accentHex: 0x7dd3fc,
    attackLightHex: 0x38bdf8,
    vfxCoreColor: [0.92, 0.99, 1.0],
    vfxEdgeColor: [0.12, 0.68, 0.96],
  },
  lv100_summit_raid_boss: {
    kind: 'lv100_summit_raid_boss',
    name: 'มหาเทพอสูรอัศวินน้ำแข็งนิรันดร์',
    level: 105,
    isBoss: true,
    glbFile: 'aura-v1.glb',
    archetype: 'biped_colossus',
    combatStyle: 'melee',
    snowVariant: true,
    maxHp: 31500000,
    atk: 48500,
    def: 15800,
    xpReward: 420000,
    respawnSec: 360,
    targetHeight: 9.0,
    hoverHeight: 0,
    hpBarHeight: 11.0,
    bodyRadius: 2.55,
    yawOffset: 0,
    moveSpeed: 6.2,
    leashRange: 38,
    aggroRange: 26.0,
    attackRange: 6.8,
    hitReach: 8.6,
    portraitUrl: '',
    accentHex: 0x818cf8,
    attackLightHex: 0x38bdf8,
    vfxCoreColor: [0.90, 0.98, 1.0],
    vfxEdgeColor: [0.32, 0.45, 0.98],
  },
};

/**
 * Balanced Accuracy & Dodge ratings for monsters and bosses by level.
 * Scaled through Lv.105 with strong monster evasion so Accuracy gear and Combo accuracy matter.
 */
export function getMonsterCombatStats(
  monsterLevel: number,
  isBoss = false,
): { accuracy: number; dodge: number } {
  const lv = Math.max(1, Math.min(110, Math.round(monsterLevel)));
  const baseAcc = 38 + (lv - 1) * 9.2;
  const baseDodge = 46 + (lv - 1) * 11.2;
  return {
    accuracy: Math.round(baseAcc * (isBoss ? 1.22 : 1.0)),
    dodge: Math.round(baseDodge * (isBoss ? 1.28 : 1.0)),
  };
}

/**
 * Shared balanced hit-chance formula offsetting attacker Accuracy vs defender Dodge.
 * Equal Accuracy & Dodge yields 88% hit chance (12% dodge).
 * Bonus accuracy % from Combo (Good +5%, Great +8%, Perfect +10%) stacks cleanly up to 100%.
 */
export function computeHitChance(
  attackerAccuracy: number,
  defenderDodge: number,
  bonusAccuracyPct = 0,
): number {
  const acc = Math.max(1, attackerAccuracy);
  const dod = Math.max(0, defenderDodge);
  const diff = acc - dod;
  const scale = Math.max(55, (acc + dod) * 0.42);
  const baseChance = Math.max(0.45, Math.min(0.98, 0.88 + (diff / scale) * 0.28));
  const bonus = Math.max(0, bonusAccuracyPct) / 100;
  return Math.max(0.42, Math.min(1.0, baseChance + bonus));
}

export interface PlayerDamageOptions {
  targetDodge?: number;
  isBoss?: boolean;
  accuracyBonusPct?: number;
  damageBonusPct?: number;
  skipDodge?: boolean;
}

export function calculatePlayerDamage(
  stats: PlayerCombatStats,
  skillRatio: number,
  targetLevel: number,
  targetDef: number,
  isSkill = false,
  options?: PlayerDamageOptions,
): { damage: number; isCrit: boolean; isMiss: boolean } {
  if (!options?.skipDodge) {
    const targetDodge =
      typeof options?.targetDodge === 'number'
        ? options.targetDodge
        : getMonsterCombatStats(targetLevel, Boolean(options?.isBoss)).dodge;
    const hitChance = computeHitChance(stats.accuracy, targetDodge, options?.accuracyBonusPct ?? 0);
    if (Math.random() >= hitChance) {
      return { damage: 0, isCrit: false, isMiss: true };
    }
  }
  const isCrit = Math.random() < stats.critChance;
  const variance = 0.93 + Math.random() * 0.14;
  const levelDiff = Math.max(-10, Math.min(8, stats.level - targetLevel));
  const levelFactor = 1 + levelDiff * 0.034;
  const defMitigation = 112 / (112 + targetDef * 1.48);
  const effectiveSkillMult =
    isSkill || skillRatio > 1.08 ? 1 + (stats.skillDamageBonus ?? 0) : 1;
  const comboDmgMult = 1 + Math.max(0, options?.damageBonusPct ?? 0) / 100;
  const raw =
    stats.atk *
    skillRatio *
    effectiveSkillMult *
    comboDmgMult *
    levelFactor *
    defMitigation *
    variance *
    (isCrit ? stats.critMultiplier : 1);
  return {
    damage: Math.max(4, Math.round(raw)),
    isCrit,
    isMiss: false,
  };
}

export function rollMonsterHit(
  monsterAtk: number,
  monsterLevel: number,
  attackMult: number,
  playerStats: PlayerCombatStats,
  isBoss = false,
): { damage: number; isMiss: boolean } {
  const mStats = getMonsterCombatStats(monsterLevel, isBoss);
  const hitChance = computeHitChance(mStats.accuracy, playerStats.dodge, 0);
  if (Math.random() >= hitChance) {
    return { damage: 0, isMiss: true };
  }
  return {
    damage: calculateMonsterDamage(monsterAtk, monsterLevel, attackMult, playerStats, isBoss),
    isMiss: false,
  };
}

export function calculateMonsterDamage(
  monsterAtk: number,
  monsterLevel: number,
  attackMult: number,
  playerStats: PlayerCombatStats,
  isBoss = false,
): number {
  const levelDiff = Math.max(-6, Math.min(12, monsterLevel - playerStats.level));
  const levelFactor = 1 + levelDiff * 0.042;
  // Boss attacks penetrate slightly more armor to remain threatening even against heavily geared heroes
  const defFactor = isBoss ? 1.52 : 1.78;
  const defMitigation = 100 / (100 + playerStats.def * defFactor);
  const variance = 0.91 + Math.random() * 0.18;
  const dr = Math.max(0, Math.min(0.6, playerStats.damageReductionPct ?? 0));
  const raw =
    monsterAtk *
    attackMult *
    (isBoss ? 1.08 : 1.0) *
    levelFactor *
    defMitigation *
    (1 - dr) *
    variance;
  return Math.max(isBoss ? 8 : 2, Math.round(raw));
}

export interface GearPieceComparisonResult {
  status: 'better' | 'equal' | 'worse' | 'empty_slot' | 'wrong_class';
  powerScoreDiff: number;
  hpDiff: number;
  defDiff: number;
  atkPctDiff: number;
  upgradeAtkDiff: number;
  critPctDiff: number;
  accuracyDiff: number;
  dodgeDiff: number;
  upgradeLevelDiff: number;
  equippedSummary: {
    tier: ArmorSetTier;
    upgradeLevel: number;
    specialOptions?: GearSpecialOption[];
  } | null;
}

function summarizePiecePowerMetrics(
  tier: ArmorSetTier,
  piece: GearPieceSlot,
  upgradeLevel: number,
  specialOptions?: readonly GearSpecialOption[] | null,
): {
  score: number;
  hp: number;
  def: number;
  atkPct: number;
  upgradeAtk: number;
  critPct: number;
  accuracy: number;
  dodge: number;
} {
  const bd = getGearPieceStatBreakdown(tier, piece, upgradeLevel);
  let hp = bd.totalHp;
  let def = bd.totalDef;
  let atkPct = bd.baseAtkPct;
  let upgradeAtk = bd.totalAtk;
  let critPct = bd.totalCritPct;
  let accuracy = bd.totalAccuracy;
  let dodge = bd.totalDodge;
  let extraScore = 0;

  if (specialOptions && specialOptions.length > 0) {
    for (const opt of specialOptions) {
      switch (opt.stat) {
        case 'hp_flat':
          hp += opt.value;
          break;
        case 'def_flat':
          def += opt.value;
          break;
        case 'def_pct':
          def += opt.value * 1.6;
          extraScore += opt.value * 3.2;
          break;
        case 'atk_flat':
          upgradeAtk += opt.value;
          break;
        case 'atk_pct':
          atkPct += opt.value;
          break;
        case 'crit_rate':
          critPct += opt.value;
          break;
        case 'crit_dmg':
          extraScore += opt.value * 2.2;
          break;
        case 'skill_dmg':
          extraScore += opt.value * 2.6;
          break;
        case 'lifesteal':
          extraScore += opt.value * 6.5;
          break;
        case 'accuracy':
          accuracy += opt.value;
          break;
        case 'dodge':
          dodge += opt.value;
          break;
        case 'transform_atk_flat':
          extraScore += opt.value * 0.45;
          break;
        case 'transform_def_flat':
          extraScore += opt.value * 0.4;
          break;
        case 'transform_duration_sec':
          extraScore += opt.value * 2.2;
          break;
        case 'skill_cd_pct':
          extraScore += opt.value * 18;
          break;
        case 'transform_cd_sec':
          extraScore += opt.value * 14;
          break;
        case 'str':
        case 'agi':
        case 'int':
          upgradeAtk += opt.value * 2.4;
          extraScore += opt.value * 1.4;
          break;
        case 'vit':
          hp += opt.value * 22;
          def += opt.value * 1.3;
          break;
      }
    }
  }

  const score =
    atkPct * 14 +
    upgradeAtk * 2.6 +
    hp * 0.28 +
    def * 2.4 +
    critPct * 9 +
    accuracy * 1.1 +
    dodge * 1.1 +
    extraScore;

  return {
    score,
    hp: Number(hp.toFixed(1)),
    def: Number(def.toFixed(1)),
    atkPct: Number(atkPct.toFixed(1)),
    upgradeAtk: Math.round(upgradeAtk),
    critPct: Number(critPct.toFixed(1)),
    accuracy: Math.round(accuracy),
    dodge: Math.round(dodge),
  };
}

export function computeGearPiecePowerScore(
  tier: ArmorSetTier,
  piece: GearPieceSlot,
  upgradeLevel: number,
  specialOptions?: readonly GearSpecialOption[] | null,
): number {
  return summarizePiecePowerMetrics(tier, piece, upgradeLevel, specialOptions).score;
}

export function compareGearPieceToEquipped(params: {
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  upgradeLevel: number;
  specialOptions?: readonly GearSpecialOption[] | null;
  equippedGear: EquippedGearMap;
  gearItems?: readonly GearPieceInstance[] | null;
  equippedGearIds?: EquippedGearIdsMap | null;
  gearUpgradeLevels?: GearUpgradeLevels;
  gearSpecialOptions?: GearSpecialOptionsMap;
  characterClass?: StarterCharacterClass;
}): GearPieceComparisonResult {
  const {
    tier,
    piece,
    upgradeLevel,
    specialOptions,
    equippedGear,
    gearItems,
    equippedGearIds,
    gearUpgradeLevels,
    gearSpecialOptions,
    characterClass,
  } = params;

  if (characterClass) {
    if (
      (characterClass === 'knight' && (piece === 'bow' || piece === 'orb' || piece === 'dagger')) ||
      (characterClass === 'elf' && (piece === 'sword' || piece === 'orb' || piece === 'dagger')) ||
      (characterClass === 'mage' && (piece === 'sword' || piece === 'bow' || piece === 'dagger')) ||
      (characterClass === 'assassin' && (piece === 'sword' || piece === 'bow' || piece === 'orb'))
    ) {
      return {
        status: 'wrong_class',
        powerScoreDiff: 0,
        hpDiff: 0,
        defDiff: 0,
        atkPctDiff: 0,
        upgradeAtkDiff: 0,
        critPctDiff: 0,
        accuracyDiff: 0,
        dodgeDiff: 0,
        upgradeLevelDiff: 0,
        equippedSummary: null,
      };
    }
  }

  const candMetrics = summarizePiecePowerMetrics(tier, piece, upgradeLevel, specialOptions);
  const eqTier = equippedGear[piece];
  if (eqTier === 'none') {
    return {
      status: 'empty_slot',
      powerScoreDiff: candMetrics.score,
      hpDiff: candMetrics.hp,
      defDiff: candMetrics.def,
      atkPctDiff: candMetrics.atkPct,
      upgradeAtkDiff: candMetrics.upgradeAtk,
      critPctDiff: candMetrics.critPct,
      accuracyDiff: candMetrics.accuracy,
      dodgeDiff: candMetrics.dodge,
      upgradeLevelDiff: upgradeLevel,
      equippedSummary: null,
    };
  }

  const eqInst = getEquippedGearInstance(piece, equippedGear, gearItems, equippedGearIds);
  const eqUpgrade = eqInst ? eqInst.upgradeLevel : (gearUpgradeLevels?.[eqTier]?.[piece] ?? 0);
  const eqOpts = eqInst
    ? eqInst.specialOptions
    : gearSpecialOptions?.[makeSpecialOptionKey(eqTier, piece)];
  const eqMetrics = summarizePiecePowerMetrics(eqTier, piece, eqUpgrade, eqOpts);

  const powerScoreDiff = Number((candMetrics.score - eqMetrics.score).toFixed(2));
  const status: GearPieceComparisonResult['status'] =
    powerScoreDiff > 0.05 ? 'better' : powerScoreDiff < -0.05 ? 'worse' : 'equal';

  return {
    status,
    powerScoreDiff,
    hpDiff: Number((candMetrics.hp - eqMetrics.hp).toFixed(1)),
    defDiff: Number((candMetrics.def - eqMetrics.def).toFixed(1)),
    atkPctDiff: Number((candMetrics.atkPct - eqMetrics.atkPct).toFixed(1)),
    upgradeAtkDiff: Math.round(candMetrics.upgradeAtk - eqMetrics.upgradeAtk),
    critPctDiff: Number((candMetrics.critPct - eqMetrics.critPct).toFixed(1)),
    accuracyDiff: Math.round(candMetrics.accuracy - eqMetrics.accuracy),
    dodgeDiff: Math.round(candMetrics.dodge - eqMetrics.dodge),
    upgradeLevelDiff: upgradeLevel - eqUpgrade,
    equippedSummary: {
      tier: eqTier,
      upgradeLevel: eqUpgrade,
      ...(eqOpts && eqOpts.length > 0 ? { specialOptions: cloneGearSpecialOptionsList(eqOpts) } : {}),
    },
  };
}
