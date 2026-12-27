import {
  BAG_ITEM_DEFS,
  type BagItemId,
  CASH_POTION_DEFS,
  CASH_POTION_IDS,
  type CashPotionId,
  type InventoryState,
  isCashPotionId,
} from './inventory';

export const HOTBAR_ITEM_PREFIX = 'item:';

export type HotbarConsumableItemId =
  | 'hp_potion'
  | 'divine_elixir'
  | 'exp_potion'
  | 'warp_scroll'
  | 'magic_scroll'
  | 'transform_scroll'
  | 'mana_shard'
  | 'boss_core'
  | CashPotionId;

export const HOTBAR_GENERAL_ITEM_IDS: readonly HotbarConsumableItemId[] = [
  'hp_potion',
  'divine_elixir',
  'exp_potion',
  'warp_scroll',
  'magic_scroll',
  'transform_scroll',
  'mana_shard',
  'boss_core',
];

export const HOTBAR_BUFF_POTION_IDS: readonly CashPotionId[] = CASH_POTION_IDS;

export const ASSIGNABLE_HOTBAR_ITEM_IDS: readonly HotbarConsumableItemId[] = [
  ...HOTBAR_GENERAL_ITEM_IDS,
  ...HOTBAR_BUFF_POTION_IDS,
];

const ASSIGNABLE_HOTBAR_ITEM_SET = new Set<string>(ASSIGNABLE_HOTBAR_ITEM_IDS);

export function isAssignableHotbarItemId(id: string): id is HotbarConsumableItemId {
  return ASSIGNABLE_HOTBAR_ITEM_SET.has(id);
}

export function isHotbarItemKey(entry: string): boolean {
  return entry.startsWith(HOTBAR_ITEM_PREFIX);
}

export function toHotbarItemKey(itemId: HotbarConsumableItemId): string {
  return `${HOTBAR_ITEM_PREFIX}${itemId}`;
}

export function fromHotbarItemKey(entry: string): HotbarConsumableItemId | null {
  if (!entry.startsWith(HOTBAR_ITEM_PREFIX)) return null;
  const raw = entry.slice(HOTBAR_ITEM_PREFIX.length);
  return isAssignableHotbarItemId(raw) ? raw : null;
}

export function isValidHotbarEntry(entry: unknown, validSkillSet: ReadonlySet<string>): entry is string {
  if (typeof entry !== 'string' || entry.length === 0) return false;
  if (entry.startsWith(HOTBAR_ITEM_PREFIX)) {
    return fromHotbarItemKey(entry) !== null;
  }
  return validSkillSet.has(entry);
}

export function getHotbarItemCount(itemId: HotbarConsumableItemId, inventory: InventoryState): number {
  if (isCashPotionId(itemId)) {
    return inventory.cashPotions?.[itemId] ?? 0;
  }
  switch (itemId) {
    case 'hp_potion':
      return inventory.hpPotions ?? 0;
    case 'divine_elixir':
      return inventory.divineElixirs ?? 0;
    case 'exp_potion':
      return inventory.expPotions ?? 0;
    case 'warp_scroll':
      return inventory.warpScrolls ?? 0;
    case 'magic_scroll':
      return inventory.magicScrolls ?? 0;
    case 'transform_scroll':
      return inventory.transformScrolls ?? 0;
    case 'mana_shard':
      return inventory.manaShards ?? 0;
    case 'boss_core':
      return inventory.bossCores ?? 0;
    default:
      return 0;
  }
}

export function getHotbarItemMeta(itemId: HotbarConsumableItemId): {
  nameTh: string;
  shortEffect: string;
  durationLabelTh?: string;
  isCashBuff: boolean;
} {
  if (isCashPotionId(itemId)) {
    const def = CASH_POTION_DEFS[itemId];
    return {
      nameTh: def.nameTh,
      shortEffect: def.effectTh,
      durationLabelTh: def.durationLabelTh,
      isCashBuff: true,
    };
  }
  const def = BAG_ITEM_DEFS[itemId as BagItemId];
  return {
    nameTh: def?.nameTh ?? itemId,
    shortEffect: def?.shortEffect ?? '',
    isCashBuff: false,
  };
}
