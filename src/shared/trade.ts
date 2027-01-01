import {
  ARMOR_SET_ORDER,
  GEAR_PIECE_ORDER,
  MAX_UPGRADE_LEVEL,
  type ArmorSetTier,
  type EquippedGearIdsMap,
  type GearPieceInstance,
  type GearPieceSlot,
  type GearSpecialOption,
  type SpecialOptionRarity,
  type SpecialOptionStatKey,
} from '../game/progression.ts';
import { MAX_GOLD } from './gold.ts';

export const TRADE_GOLD_CAP = MAX_GOLD;
export const MAX_TRADE_ITEM_LINES = 12;
export const MAX_TRADE_GEAR_ITEMS = 220;

export type TradableConsumableId =
  | 'hp_potion'
  | 'exp_potion'
  | 'divine_elixir'
  | 'warp_scroll'
  | 'transform_scroll'
  | 'ancient_key'
  | 'mana_shard'
  | 'magic_scroll'
  | 'beast_trophy'
  | 'boss_core'
  | 'crystal_seal'
  | 'upgrade_stone_normal'
  | 'upgrade_stone_high'
  | 'upgrade_stone_super'
  | 'mining_gloves';

export interface TradableConsumableMeta {
  key: TradableConsumableId;
  inventoryField:
    | 'hpPotions'
    | 'expPotions'
    | 'divineElixirs'
    | 'warpScrolls'
    | 'transformScrolls'
    | 'ancientKeys'
    | 'manaShards'
    | 'magicScrolls'
    | 'beastTrophies'
    | 'bossCores'
    | 'crystalSeals'
    | 'upgradeStonesNormal'
    | 'upgradeStonesHigh'
    | 'upgradeStonesSuper'
    | 'miningGloves';
  nameTh: string;
  maxStack: number;
}

export const TRADABLE_CONSUMABLES: readonly TradableConsumableMeta[] = [
  { key: 'hp_potion', inventoryField: 'hpPotions', nameTh: 'ยาฟื้นพลัง HP', maxStack: 999 },
  { key: 'exp_potion', inventoryField: 'expPotions', nameTh: 'น้ำยาเพิ่ม EXP', maxStack: 999 },
  { key: 'divine_elixir', inventoryField: 'divineElixirs', nameTh: 'ฟื้นฟูเซราฟิมสวรรค์', maxStack: 999 },
  { key: 'warp_scroll', inventoryField: 'warpScrolls', nameTh: 'ใบวาร์ปกลับหมู่บ้าน', maxStack: 999 },
  { key: 'transform_scroll', inventoryField: 'transformScrolls', nameTh: 'ใบคัมภีร์แปลงร่าง', maxStack: 9999 },
  { key: 'ancient_key', inventoryField: 'ancientKeys', nameTh: 'กุญแจไขพลัง', maxStack: 9999 },
  { key: 'mana_shard', inventoryField: 'manaShards', nameTh: 'ผลึกอัญมณีเวทมนตร์', maxStack: 9999 },
  { key: 'magic_scroll', inventoryField: 'magicScrolls', nameTh: 'คำภีวาป', maxStack: 9999 },
  { key: 'beast_trophy', inventoryField: 'beastTrophies', nameTh: 'เขี้ยวอสูร', maxStack: 9999 },
  { key: 'boss_core', inventoryField: 'bossCores', nameTh: 'แก่นวิญญาณบอส', maxStack: 999 },
  { key: 'crystal_seal', inventoryField: 'crystalSeals', nameTh: 'ผนึกคริสตั้น', maxStack: 9_999_999 },
  { key: 'upgrade_stone_normal', inventoryField: 'upgradeStonesNormal', nameTh: 'หินตีบวกธรรมดา', maxStack: 99_999 },
  { key: 'upgrade_stone_high', inventoryField: 'upgradeStonesHigh', nameTh: 'หินสกัดระดับสูง', maxStack: 99_999 },
  { key: 'upgrade_stone_super', inventoryField: 'upgradeStonesSuper', nameTh: 'หินซุปเปอร์', maxStack: 99_999 },
  { key: 'mining_gloves', inventoryField: 'miningGloves', nameTh: 'ถุงมือขุดแร่ (สำรอง)', maxStack: 999 },
] as const;

export const TRADABLE_CONSUMABLE_MAP: ReadonlyMap<TradableConsumableId, TradableConsumableMeta> = new Map(
  TRADABLE_CONSUMABLES.map((c) => [c.key, c]),
);

export type TradableConsumablesRecord = Record<TradableConsumableId, number>;

export interface TradeConsumableOfferLine {
  key: TradableConsumableId;
  qty: number;
}

export interface TradeGearOfferLine {
  gearUid: string;
  qty: number;
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  upgradeLevel: number;
  specialOptions?: GearSpecialOption[];
}

export interface TradeOfferDraft {
  gold: number;
  consumables: { key: TradableConsumableId; qty: number }[];
  gearItems: { gearUid: string; qty: number }[];
}

export interface TradeOfferPayload {
  gold: number;
  consumables: TradeConsumableOfferLine[];
  gearItems: TradeGearOfferLine[];
}

export interface InventorySyncPayload {
  gold: number;
  consumables: TradableConsumablesRecord;
  gearItems: GearPieceInstance[];
  equippedGearIds: EquippedGearIdsMap;
}

export interface TradePartyView {
  id: string;
  uid?: string;
  name: string;
  level: number;
  characterClass?: 'knight' | 'elf' | 'mage' | 'assassin';
  confirmed: boolean;
  offer: TradeOfferPayload;
}

export interface TradeSessionView {
  tradeSessionId: string;
  version: number;
  status: 'open';
  self: TradePartyView;
  partner: TradePartyView;
}

export interface TradeCompletePayload {
  tradeId: string;
  isInitiator: boolean;
  partnerId: string;
  partnerName: string;
  partnerUid: string;
  removed: TradeOfferPayload;
  received: TradeOfferPayload;
  inventorySnapshot: InventorySyncPayload;
  completedAt: number;
}

export function createEmptyConsumablesRecord(): TradableConsumablesRecord {
  return {
    hp_potion: 0,
    exp_potion: 0,
    divine_elixir: 0,
    warp_scroll: 0,
    transform_scroll: 0,
    ancient_key: 0,
    mana_shard: 0,
    magic_scroll: 0,
    beast_trophy: 0,
    boss_core: 0,
    crystal_seal: 0,
    upgrade_stone_normal: 0,
    upgrade_stone_high: 0,
    upgrade_stone_super: 0,
    mining_gloves: 0,
  };
}

export function createEmptyTradeOfferPayload(): TradeOfferPayload {
  return {
    gold: 0,
    consumables: [],
    gearItems: [],
  };
}

export function isGearInstanceTimedOrBound(
  item: Pick<GearPieceInstance, 'id' | 'expiresAt'> | null | undefined,
): boolean {
  if (!item) return true;
  if (typeof item.expiresAt === 'number' && Number.isFinite(item.expiresAt) && item.expiresAt > 0) {
    return true;
  }
  if (typeof item.id === 'string' && item.id.startsWith('reward_1d_')) {
    return true;
  }
  return false;
}

export function getTradableGearQty(
  item: GearPieceInstance | null | undefined,
  equippedGearIds?: EquippedGearIdsMap,
): number {
  if (!item || typeof item.count !== 'number' || !Number.isFinite(item.count) || item.count <= 0) {
    return 0;
  }
  if (isGearInstanceTimedOrBound(item)) {
    return 0;
  }
  const safeCount = Math.floor(item.count);
  if (equippedGearIds && equippedGearIds[item.piece] === item.id) {
    return Math.max(0, safeCount - 1);
  }
  return safeCount;
}

const VALID_OPTION_STATS: ReadonlySet<SpecialOptionStatKey> = new Set([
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

const VALID_OPTION_RARITIES: ReadonlySet<SpecialOptionRarity> = new Set([
  'low',
  'mid',
  'high',
  'common',
  'rare',
  'epic',
  'legendary',
]);

export function sanitizeSpecialOptionsList(raw: unknown): GearSpecialOption[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: GearSpecialOption[] = [];
  for (let i = 0; i < Math.min(6, raw.length); i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const stat = obj.stat as SpecialOptionStatKey;
    const rarity = obj.rarity as SpecialOptionRarity;
    const val = typeof obj.value === 'number' && Number.isFinite(obj.value) ? obj.value : NaN;
    if (!VALID_OPTION_STATS.has(stat) || !VALID_OPTION_RARITIES.has(rarity) || !Number.isFinite(val)) {
      continue;
    }
    const clamped = Math.max(0, Math.min(99999, Math.round(val * 100) / 100));
    out.push({ stat, value: clamped, rarity });
  }
  return out.length > 0 ? out : undefined;
}

export function sanitizeInventorySyncPayload(raw: unknown): InventorySyncPayload {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawGold = typeof src.gold === 'number' && Number.isFinite(src.gold) ? Math.floor(src.gold) : 0;
  const gold = Math.max(0, Math.min(TRADE_GOLD_CAP, rawGold));

  const consumables = createEmptyConsumablesRecord();
  const rawCons =
    src.consumables && typeof src.consumables === 'object'
      ? (src.consumables as Record<string, unknown>)
      : {};
  for (const meta of TRADABLE_CONSUMABLES) {
    const val = rawCons[meta.key];
    const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : 0;
    consumables[meta.key] = Math.max(0, Math.min(meta.maxStack, n));
  }

  const equippedGearIds: EquippedGearIdsMap = {};
  const rawEqIds =
    src.equippedGearIds && typeof src.equippedGearIds === 'object'
      ? (src.equippedGearIds as Record<string, unknown>)
      : {};
  for (const piece of GEAR_PIECE_ORDER) {
    const val = rawEqIds[piece];
    if (typeof val === 'string' && val.length >= 1 && val.length <= 96) {
      equippedGearIds[piece] = val;
    }
  }

  const gearItems: GearPieceInstance[] = [];
  const seenIds = new Set<string>();
  const now = Date.now();
  if (Array.isArray(src.gearItems)) {
    for (let i = 0; i < src.gearItems.length && gearItems.length < MAX_TRADE_GEAR_ITEMS; i++) {
      const entry = src.gearItems[i];
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 96) : '';
      if (!id || seenIds.has(id)) continue;
      const tier = obj.tier as ArmorSetTier;
      const piece = obj.piece as GearPieceSlot;
      if (!ARMOR_SET_ORDER.includes(tier) || !GEAR_PIECE_ORDER.includes(piece)) continue;
      const rawCount = typeof obj.count === 'number' && Number.isFinite(obj.count) ? Math.floor(obj.count) : 0;
      if (rawCount <= 0) continue;
      const count = Math.max(1, Math.min(99, rawCount));
      const rawUp =
        typeof obj.upgradeLevel === 'number' && Number.isFinite(obj.upgradeLevel)
          ? Math.floor(obj.upgradeLevel)
          : 0;
      const upgradeLevel = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, rawUp));
      const specialOptions = sanitizeSpecialOptionsList(obj.specialOptions);
      const expiresAt =
        typeof obj.expiresAt === 'number' && Number.isFinite(obj.expiresAt) && obj.expiresAt > 0
          ? Math.floor(obj.expiresAt)
          : undefined;
      if (expiresAt !== undefined && expiresAt <= now) continue;
      seenIds.add(id);
      gearItems.push({
        id,
        tier,
        piece,
        upgradeLevel,
        ...(specialOptions ? { specialOptions } : {}),
        count,
        ...(expiresAt !== undefined ? { expiresAt } : {}),
      });
    }
  }

  return {
    gold,
    consumables,
    gearItems,
    equippedGearIds,
  };
}
