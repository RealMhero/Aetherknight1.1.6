import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getGoldTextColorClass } from '../../shared/gold';
import {
  Award,
  BookOpen,
  CheckCircle2,
  GripVertical,
  Lock,
  Navigation,
  Play,
  RotateCcw,
  ScrollText,
  Shield,
  ShoppingBag,
  Sparkles,
  Swords,
} from 'lucide-react';
import {
  BAG_ITEM_DEFS,
  type BagItemId,
  CASH_POTION_DEFS,
  CASH_POTION_IDS,
  type CashPotionId,
  CASH_SHOP_UTILITY_SCROLL_IDS,
  computeKnightRank,
  GENERAL_SHOP_UTILITY_SCROLL_IDS,
  type InventoryState,
  makeFullSetBagItemId,
  makeGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  SHOP_EQUIPMENT_TIERS,
  UTILITY_SCROLL_DEFS,
  type UtilityScrollId,
} from '../../game/inventory';
import {
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  GEAR_PIECE_ORDER,
  type GearPieceSlot,
  getAwakenOptionMetaLabel,
  getAwakenOptionRangesForGear,
  getGearPieceStatBreakdown,
  getHighestSpecialOptionRarity,
  getXpRequiredForLevel,
  scoreSpecialOptions,
  SPECIAL_OPTION_RARITY_META,
} from '../../game/progression';
import type { ActiveBuffHudItem, QuestAutoWalkHudState, QuestAutoWalkTargetKind } from '../../game/GameEngine';
import type { WeaponMode } from '../../game/character';
import type { CharacterClass, TransformQuestStatus } from '../../game/mapData';
import type { StoryNpcId, StoryQuestDef } from '../../game/questData';
import {
  computeQuestExpReward,
  getStoryNpcLabel,
  getVisibleSequentialQuests,
  isActiveQuestReadyToTurnIn,
  type StoryQuestState,
} from '../../game/questEngine';
import {
  getCutsceneUnlockedByQuest,
  getUnlockedCutsceneIds,
  STORY_CUTSCENES,
} from '../../game/storyCutscenes';
import type { SkillHotbarsConfig } from '../../game/settings';
import { fromHotbarItemKey, getHotbarItemMeta } from '../../game/hotbar';
import { BUFF_RENEW_BLINK_THRESHOLD_SEC, getSkillById, getSkillsForClassAndForm } from '../../game/skillConfig';
import type { SkillKitId } from '../../game/skills';
import { ASSASSIN_CLASS_LOGO_URL, ELF_CLASS_LOGO_URL, KNIGHT_CLASS_LOGO_URL, MAGE_CLASS_LOGO_URL, resolveAssetUrl } from '../../config/assetManifest';
import { BagItemIcon, SkillIconBadge } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export type KnightMenuTab = 'skills' | 'quests' | 'shop' | 'npc_shop' | 'rank';

const KNIGHT_SHOP_PIECES: readonly GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', 'sword'];
const ELF_SHOP_PIECES: readonly GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', 'bow'];
const MAGE_SHOP_PIECES: readonly GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', 'orb'];
const ASSASSIN_SHOP_PIECES: readonly GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', 'dagger'];

type HotbarDragPayload =
  | { kind: 'skill'; skillId: string }
  | { kind: 'slot'; fromIndex: number };

export interface KnightMenuModalProps {
  initialTab: KnightMenuTab;
  characterClass?: CharacterClass;
  learnedSkills?: string[];
  skillHotbars?: SkillHotbarsConfig;
  onAssignHotbarSlot?: (
    characterClass: CharacterClass,
    form: 'normal' | 'seraph',
    slotIndex: number,
    skillId: string,
  ) => void;
  onSwapHotbarSlots?: (
    characterClass: CharacterClass,
    form: 'normal' | 'seraph',
    fromIndex: number,
    toIndex: number,
  ) => void;
  onResetSkillHotbars?: () => void;
  inventory: InventoryState;
  equippedSet: ArmorSetTier;
  playerLevel: number;
  playerAtk: number;
  playerDef: number;
  playerMaxHp: number;
  monstersSlain: number;
  bossesSlain: number;
  manaHits: number;
  highestDamage: number;
  skillKit: SkillKitId;
  weaponMode: WeaponMode;
  isDivine: boolean;
  onClose: () => void;
  onOpenBag: () => void;
  onOpenCharacter?: () => void;
  onCastSkillById?: (skillId: string) => void;
  activeBuffs?: ActiveBuffHudItem[];
  onBuyItem: (
    itemId:
      | 'hp_potion'
      | 'divine_elixir'
      | 'warp_scroll'
      | 'magic_scroll'
      | 'mining_gloves'
      | 'transform_scroll'
      | 'dungeon_ticket'
      | 'ancient_key',
  ) => boolean;
  onBuyGear: (tier: ArmorSetTier, target: GearPieceSlot | 'full_set') => { ok: boolean; message: string };
  onBuyCashItem?: (potionId: CashPotionId, mode: 'single' | 'bundle') => { ok: boolean; message: string };
  onBuyCashWarpScrolls?: () => { ok: boolean; message: string };
  onBuyCashUtilityScroll?: (scrollId: UtilityScrollId) => { ok: boolean; message: string };
  onBuyGeneralUtilityScroll?: (scrollId: 'location_save_scroll' | 'location_warp_scroll', count?: number) => { ok: boolean; message: string };
  onSellItem: (itemId: BagItemId, sellAll?: boolean, gearUid?: string, quantity?: number) => boolean;
  onSellItemsBatch?: (
    items: ReadonlyArray<{ itemId: BagItemId; gearUid?: string; quantity?: number; sellAll?: boolean }>,
  ) => { ok: boolean; soldItems: number; soldQty: number; totalGold: number };
  transformUnlocked?: boolean;
  transformQuestStatus?: TransformQuestStatus;
  transformQuestKills?: number;
  questAutoWalk?: QuestAutoWalkHudState;
  onStartQuestAutoWalk?: (kind: QuestAutoWalkTargetKind) => void;
  onStopQuestAutoWalk?: () => void;
  storyQuestState?: StoryQuestState;
  onOpenNpcDialogue?: (npcId: StoryNpcId) => void;
  onAcceptStoryQuest?: (questId: string) => void;
  onCompleteStoryQuest?: (questId: string) => void;
  onOpenStoryCodex?: () => void;
  onOpenCutsceneReplay?: (cutsceneId: string) => void;
  showQuestTrackerHud?: boolean;
  onToggleQuestTrackerHud?: (show: boolean) => void;
}

export const KnightMenuModal: React.FC<KnightMenuModalProps> = React.memo(({
  initialTab,
  characterClass = 'knight',
  learnedSkills = ['knight_ds_1'],
  skillHotbars,
  onAssignHotbarSlot,
  onSwapHotbarSlots,
  onResetSkillHotbars,
  inventory,
  equippedSet,
  playerLevel,
  playerAtk,
  playerDef,
  playerMaxHp,
  monstersSlain,
  bossesSlain,
  manaHits: _manaHits,
  highestDamage,
  isDivine,
  onClose,
  onOpenBag,
  onOpenCharacter,
  onCastSkillById,
  activeBuffs = [],
  onBuyItem,
  onBuyGear,
  onBuyCashItem,
  onBuyCashWarpScrolls,
  onBuyCashUtilityScroll,
  onBuyGeneralUtilityScroll,
  onSellItem,
  onSellItemsBatch,
  transformUnlocked = false,
  transformQuestStatus = 'not_started',
  transformQuestKills = 0,
  questAutoWalk,
  onStartQuestAutoWalk,
  onStopQuestAutoWalk,
  storyQuestState,
  onOpenNpcDialogue,
  onAcceptStoryQuest,
  onCompleteStoryQuest: _onCompleteStoryQuest,
  onOpenStoryCodex,
  onOpenCutsceneReplay,
  showQuestTrackerHud = true,
  onToggleQuestTrackerHud,
}) => {
  const [tab, setTab] = useState<KnightMenuTab>(initialTab);
  const [skillFormTab, setSkillFormTab] = useState<'normal' | 'seraph'>(isDivine ? 'seraph' : 'normal');
  const [pendingAssignSkillId, setPendingAssignSkillId] = useState<string | null>(null);
  const [dragPayload, setDragPayload] = useState<HotbarDragPayload | null>(null);
  const [shopCategory, setShopCategory] = useState<'items' | 'equipment'>('items');
  const [shopClassTab, setShopClassTab] = useState<CharacterClass>(characterClass);
  const [selectedSellKey, setSelectedSellKey] = useState<string | null>(null);
  const [selectedSellMap, setSelectedSellMap] = useState<Record<string, number>>({});
  const [sellQtyInput, setSellQtyInput] = useState<string>('1');
  const [shopMsg, setShopMsg] = useState<string | null>(null);
  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(null);
  const [showExtraCodex, setShowExtraCodex] = useState(false);
  const shopMsgTimerRef = useRef<number | null>(null);

  const sequentialQuests = useMemo(
    () => (storyQuestState ? getVisibleSequentialQuests(storyQuestState, playerLevel) : null),
    [storyQuestState, playerLevel],
  );
  const unlockedCutsceneIds = useMemo(
    () => getUnlockedCutsceneIds(storyQuestState?.completedQuestIds ?? []),
    [storyQuestState?.completedQuestIds],
  );
  const unlockedCutsceneSet = useMemo(() => new Set(unlockedCutsceneIds), [unlockedCutsceneIds]);

  const completedQuestCount = storyQuestState?.completedQuestIds.length ?? 0;
  const activeStoryQuestId = storyQuestState?.activeQuestId ?? null;

  useEffect(() => {
    if (!sequentialQuests) return;
    const preferred =
      sequentialQuests.activeQuest?.id ??
      sequentialQuests.nextAvailableQuest?.id ??
      sequentialQuests.nextSequentialQuest?.id ??
      (sequentialQuests.completedQuests.length > 0
        ? sequentialQuests.completedQuests[sequentialQuests.completedQuests.length - 1].id
        : null);
    setSelectedQuestId(preferred);
  }, [
    activeStoryQuestId,
    completedQuestCount,
    sequentialQuests?.nextAvailableQuest?.id,
    sequentialQuests?.nextSequentialQuest?.id,
  ]);

  useEffect(() => {
    return () => {
      if (shopMsgTimerRef.current !== null) {
        window.clearTimeout(shopMsgTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rank = computeKnightRank(playerLevel, bossesSlain, monstersSlain);
  const classLogoUrl =
    characterClass === 'mage'
      ? MAGE_CLASS_LOGO_URL
      : characterClass === 'elf'
        ? ELF_CLASS_LOGO_URL
        : characterClass === 'assassin'
          ? ASSASSIN_CLASS_LOGO_URL
          : KNIGHT_CLASS_LOGO_URL;
  const classLabel =
    characterClass === 'mage'
      ? 'Arcane Mage (จอมเวทอสุนีบาต)'
      : characterClass === 'elf'
        ? 'Elf Archer (เอลฟ์นักธนู)'
        : characterClass === 'assassin'
          ? 'Shadow Assassin (แอสซาซินกริชคู่)'
          : 'Royal Knight (อัศวินดาบคู่)';

  const formSkills = getSkillsForClassAndForm(characterClass, skillFormTab);
  const hotbarSlots = skillHotbars
    ? skillHotbars[characterClass][skillFormTab]
    : formSkills.map((s) => s.id);

  const notifyShop = (msg: string) => {
    if (shopMsgTimerRef.current !== null) {
      window.clearTimeout(shopMsgTimerRef.current);
    }
    setShopMsg(msg);
    shopMsgTimerRef.current = window.setTimeout(() => {
      setShopMsg(null);
      shopMsgTimerRef.current = null;
    }, 2000);
  };

  const tabMeta: Array<{ id: KnightMenuTab; label: string; iconSrc: string }> = [
    { id: 'skills', label: 'คัมภีร์สกิล', iconSrc: '/ui/menu-skills.webp' },
    { id: 'quests', label: 'ภารกิจ', iconSrc: '/ui/menu-quests.webp' },
    { id: 'shop', label: 'ร้านค้า Cash', iconSrc: '/ui/menu-shop.webp' },
    { id: 'rank', label: 'เกียรติยศ', iconSrc: '/ui/menu-rank.webp' },
  ];

  const activeTitle =
    tab === 'npc_shop'
      ? 'ร้านขายของจิปาถะ'
      : (tabMeta.find((t) => t.id === tab)?.label ?? 'เมนูอัศวิน');

  const quests: Array<{
    targetKind: QuestAutoWalkTargetKind;
    title: string;
    current: number;
    target: number;
    reward: string;
  }> = [
    {
      targetKind: 'quest_slayer_15',
      title: 'นักล่าอสูรฝึกหัด',
      current: monstersSlain,
      target: 15,
      reward: 'โบนัสทองคำ + ความชำนาญ',
    },
    {
      targetKind: 'quest_conqueror_25',
      title: 'นักรบผู้พิชิตดินแดน',
      current: bossesSlain * 5 + Math.floor(monstersSlain / 5),
      target: 25,
      reward: 'ผลึกอัญมณีเวทมนตร์ & ยาเสริมพลัง',
    },
    {
      targetKind: 'quest_boss_3',
      title: 'ผู้ปราบบอสแห่งแดนปีศาจ',
      current: bossesSlain,
      target: 3,
      reward: 'แก่นวิญญาณบอส & ยาเซราฟิม',
    },
    {
      targetKind: 'quest_level_20',
      title: 'เส้นทางสู่ยอดอัศวิน',
      current: playerLevel,
      target: 20,
      reward: 'ปลดล็อกสมรภูมิระดับสูง',
    },
  ];

  const shopPieces =
    shopClassTab === 'mage'
      ? MAGE_SHOP_PIECES
      : shopClassTab === 'elf'
        ? ELF_SHOP_PIECES
        : shopClassTab === 'assassin'
          ? ASSASSIN_SHOP_PIECES
          : KNIGHT_SHOP_PIECES;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/68 p-3"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="knight-menu-heading"
    >
      {shopMsg && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-[clamp(14px,3.5dvh,32px)] z-50 max-w-[min(92vw,520px)] -translate-x-1/2 rounded-lg border border-emerald-400/75 bg-emerald-950/95 px-4 py-2 text-center text-xs font-extrabold text-emerald-100 shadow-[0_12px_30px_rgba(0,0,0,0.85)]"
        >
          {shopMsg}
        </div>
      )}
      <div className="w-[min(96vw,900px)] max-h-[94dvh]" onPointerDown={(e) => e.stopPropagation()}>
        <OrnateModalFrame
          title={activeTitle}
          headingId="knight-menu-heading"
          onClose={onClose}
          bodyClassName="max-h-[78dvh] overflow-y-auto pb-8"
        >
          <div className="space-y-2.5 px-2 py-2 pb-8 text-xs text-amber-100">
            {/* Top Medallion Navigation + Direct Bag Switch */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-amber-500/30 bg-stone-950/80 p-1.5">
              <div className="flex flex-wrap items-center gap-1">
                {tabMeta.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-1.5 text-[11px] font-bold transition-all ${
                      tab === item.id
                        ? 'knight-ornate-btn-active text-amber-50'
                        : 'text-amber-200/80 hover:text-amber-100'
                    }`}
                  >
                    <img
                      src={resolveAssetUrl(item.iconSrc)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-5 w-5 object-contain"
                      draggable={false}
                    />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {onOpenCharacter && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCharacter();
                    }}
                    className="knight-btn knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-[11px] font-extrabold text-amber-100"
                  >
                    <Shield className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    <span>ตัวละคร</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBag();
                  }}
                  className="knight-btn knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-1.5 text-[11px] font-extrabold text-amber-100"
                >
                  <img
                    src={resolveAssetUrl('/ui/menu-bag.webp')}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 object-contain"
                    draggable={false}
                  />
                  <span>เปิดกระเป๋า</span>
                </button>
              </div>
            </div>

            {/* Tab 1: Skills Codex (Separated Main Skills & Transformation Skills + Drag-and-Drop Hotbar Dock) */}
            {tab === 'skills' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-400/35 bg-stone-950/80 px-3 py-2">
                  <span className="flex items-center gap-2 font-extrabold text-amber-200">
                    <img
                      src={classLogoUrl}
                      alt={classLabel}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="h-7 w-7 shrink-0 object-contain"
                    />
                    <span>{classLabel}</span>
                  </span>
                  <span className="text-[11px] font-bold text-sky-200">
                    {isDivine
                      ? characterClass === 'assassin'
                        ? 'สถานะเงาหมาป่าทมิฬ (ร่างแปลง)'
                        : 'สถานะเซราฟิม (ร่างแปลง)'
                      : 'สถานะปกติ (กด R แปลงร่าง)'}
                  </span>
                </div>

                {/* Separated Sub-Tabs: Main Skills vs Transformation Skills */}
                <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-amber-500/25 bg-stone-950/80 p-1 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSkillFormTab('normal');
                      setPendingAssignSkillId(null);
                    }}
                    className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold transition-all ${
                      skillFormTab === 'normal'
                        ? 'knight-ornate-btn-active text-amber-50'
                        : 'text-amber-200/80 hover:text-amber-100'
                    }`}
                  >
                    <Swords className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>สกิลหลัก & บัพ ({getSkillsForClassAndForm(characterClass, 'normal').length} สกิล)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSkillFormTab('seraph');
                      setPendingAssignSkillId(null);
                    }}
                    className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold transition-all ${
                      skillFormTab === 'seraph'
                        ? 'knight-ornate-btn-active text-sky-100'
                        : 'text-amber-200/80 hover:text-sky-100'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    <span>{characterClass === 'assassin' ? 'สกิลร่างหมาป่า (4 สกิล)' : 'สกิลแปลงร่าง (4 สกิล)'}</span>
                  </button>
                </div>

                {/* Interactive Hotbar Dock (Drag & Drop or Tap-to-assign) */}
                {onAssignHotbarSlot && (
                  <div className="rounded-lg border border-amber-400/40 bg-stone-950/90 p-2.5">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-extrabold text-amber-200">
                        แถบสกิลใช้งาน ({skillFormTab === 'normal' ? 'สกิลหลัก 1–9' : 'สกิลแปลงร่าง 1–4'})
                        <span className="ml-1.5 text-[10px] font-medium text-amber-200/75">
                          {pendingAssignSkillId
                            ? 'แตะช่องเป้าหมายเพื่อวางสกิล'
                            : 'ลากสกิลด้านล่างมาวาง หรือสลับช่อง'}
                        </span>
                      </div>
                      {onResetSkillHotbars && (
                        <button
                          type="button"
                          onClick={() => {
                            onResetSkillHotbars();
                            setPendingAssignSkillId(null);
                            notifyShop('รีเซ็ตแถบสกิลเป็นค่าเริ่มต้นแล้ว');
                          }}
                          className="knight-btn knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded px-3.5 py-1.5 text-[10.5px] font-extrabold text-amber-100"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>ล้างทั้งหมด</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {hotbarSlots.map((slotEntryId, idx) => {
                        const slotItemId = slotEntryId ? fromHotbarItemKey(slotEntryId) : null;
                        const slotSkill = slotEntryId && !slotItemId ? getSkillById(slotEntryId) : undefined;
                        const slotItemMeta = slotItemId ? getHotbarItemMeta(slotItemId) : null;
                        const hasContent = Boolean(slotSkill || slotItemId);
                        return (
                          <button
                            key={idx}
                            type="button"
                            draggable={hasContent}
                            onDragStart={(e) => {
                              if (!hasContent) return;
                              const payload: HotbarDragPayload = { kind: 'slot', fromIndex: idx };
                              setDragPayload(payload);
                              e.dataTransfer.setData('text/plain', JSON.stringify(payload));
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              let payload = dragPayload;
                              if (!payload) {
                                try {
                                  payload = JSON.parse(
                                    e.dataTransfer.getData('text/plain'),
                                  ) as HotbarDragPayload;
                                } catch {
                                  payload = null;
                                }
                              }
                              setDragPayload(null);
                              if (!payload) return;
                              if (payload.kind === 'skill') {
                                onAssignHotbarSlot(characterClass, skillFormTab, idx, payload.skillId);
                              } else if (
                                payload.kind === 'slot' &&
                                onSwapHotbarSlots &&
                                payload.fromIndex !== idx
                              ) {
                                onSwapHotbarSlots(characterClass, skillFormTab, payload.fromIndex, idx);
                              }
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              if (hasContent) {
                                onAssignHotbarSlot(characterClass, skillFormTab, idx, '');
                              }
                            }}
                            onClick={() => {
                              if (pendingAssignSkillId) {
                                onAssignHotbarSlot(characterClass, skillFormTab, idx, pendingAssignSkillId);
                                setPendingAssignSkillId(null);
                              }
                            }}
                            title={
                              slotSkill
                                ? `[${idx + 1}] ${slotSkill.nameTh} (คลิกขวาเพื่อล้าง)`
                                : slotItemMeta
                                  ? `[${idx + 1}] ${slotItemMeta.nameTh} (คลิกขวาเพื่อล้าง)`
                                  : `ช่องว่าง [${idx + 1}]`
                            }
                            className={`knight-ornate-slot relative flex h-11 w-11 items-center justify-center rounded-[5px] p-[2px] ${
                              pendingAssignSkillId ? 'knight-ornate-slot-active ring-2 ring-amber-300' : ''
                            }`}
                          >
                            {slotSkill ? (
                              <SkillIconBadge
                                icon={slotSkill.icon}
                                alt={slotSkill.nameTh}
                                className="h-full w-full"
                              />
                            ) : slotItemId ? (
                              <BagItemIcon
                                itemId={slotItemId}
                                characterClass={characterClass}
                                className="h-full w-full p-0.5"
                              />
                            ) : (
                              <span className="text-[10px] font-bold text-amber-200/50">ว่าง</span>
                            )}
                            <span className="knight-slot-diamond pointer-events-none absolute -bottom-[7px] left-1/2 z-20 flex h-[14px] w-[14px] -translate-x-1/2 rotate-45 items-center justify-center rounded-[2px]">
                              <span className="font-display -rotate-45 text-[8px] font-black leading-none text-amber-200">
                                {idx + 1}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Skill Cards Grid (combat skills + highlighted class support buffs) */}
                <div className="grid gap-2 sm:grid-cols-2">
                  {formSkills.map((sk) => {
                    const isSeraph = sk.form === 'seraph';
                    const learned = isSeraph || learnedSkills.includes(sk.id);
                    const isPending = pendingAssignSkillId === sk.id;
                    const buffRing = sk.isBuff
                      ? sk.classId === 'elf'
                        ? 'border-emerald-400/50 bg-emerald-950/20'
                        : sk.classId === 'mage'
                          ? 'border-purple-400/50 bg-purple-950/20'
                          : sk.classId === 'assassin'
                            ? 'border-rose-400/50 bg-rose-950/20'
                            : 'border-amber-400/55 bg-amber-950/20'
                      : 'border-amber-500/30 bg-stone-950/75';
                    return (
                      <div
                        key={sk.id}
                        draggable={learned && Boolean(onAssignHotbarSlot)}
                        onDragStart={(e) => {
                          if (!learned) return;
                          const payload: HotbarDragPayload = { kind: 'skill', skillId: sk.id };
                          setDragPayload(payload);
                          e.dataTransfer.setData('text/plain', JSON.stringify(payload));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        className={`flex items-start gap-2.5 rounded-md border p-2 transition-colors ${
                          isPending
                            ? 'border-amber-300 bg-amber-950/45 ring-1 ring-amber-300'
                            : learned
                              ? buffRing
                              : 'border-stone-700/60 bg-stone-950/55 opacity-65'
                        }`}
                      >
                        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded border border-amber-400/50 bg-stone-900">
                          <SkillIconBadge icon={sk.icon} alt={sk.nameTh} className="h-full w-full" />
                          <span className="font-display absolute bottom-0 right-0 bg-stone-950/90 px-1 text-[9px] font-bold text-amber-200">
                            {sk.isBuff ? (sk.buffTier === 'lv45' ? 'B45' : 'B5') : sk.slotIndex + 1}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate font-extrabold text-amber-200">{sk.nameTh}</span>
                            <div className="flex shrink-0 items-center gap-1">
                              {sk.isBuff && (
                                <span className="rounded border border-emerald-400/50 bg-emerald-950/80 px-1 text-[9px] font-black text-emerald-200">
                                  บัพ
                                </span>
                              )}
                              <span className="text-[9.5px] font-bold text-sky-300">
                                {isSeraph ? 'แปลงร่าง' : learned ? 'เรียนแล้ว' : `Lv.${sk.level}`}
                              </span>
                              {learned && onAssignHotbarSlot && (
                                <GripVertical className="h-3.5 w-3.5 text-amber-300/65" aria-hidden="true" />
                              )}
                            </div>
                          </div>
                          <div className="mt-0.5 text-[10px] font-semibold text-amber-300/80">
                            {sk.isBuff
                              ? `BUFF · นาน ${Math.round((sk.buffDurationSec ?? 0) / 60)} นาที · CD ${sk.cooldown}s`
                              : `CD ${sk.cooldown}s · ATK ×${sk.damageScale.toFixed(2)} · ${sk.aoeRadius}m`}
                          </div>
                          <div className="mt-0.5 text-[11px] leading-snug text-amber-100/75">{sk.descTh}</div>
                          {learned && (
                            <div className="mt-1.5 flex justify-end gap-1.5">
                              {sk.isBuff && onCastSkillById && (() => {
                                const activeMatch = activeBuffs.find((b) => b.skillId === sk.id && b.remainingSec > 0);
                                const lv5Locked = Boolean(
                                  sk.buffTier === 'lv5' &&
                                    activeMatch &&
                                    activeMatch.remainingSec > BUFF_RENEW_BLINK_THRESHOLD_SEC,
                                );
                                const lv5Blink = Boolean(
                                  sk.buffTier === 'lv5' &&
                                    activeMatch &&
                                    activeMatch.remainingSec <= BUFF_RENEW_BLINK_THRESHOLD_SEC,
                                );
                                const remSec = activeMatch ? Math.ceil(activeMatch.remainingSec) : 0;
                                const mm = Math.floor(remSec / 60);
                                const ss = String(remSec % 60).padStart(2, '0');
                                return (
                                  <button
                                    type="button"
                                    disabled={lv5Locked}
                                    onClick={() => onCastSkillById(sk.id)}
                                    title={
                                      lv5Locked
                                        ? `บัพกำลังทำงาน (${mm}:${ss}) · ใช้ซ้ำได้เมื่อกระพริบ ≤${BUFF_RENEW_BLINK_THRESHOLD_SEC} วิ`
                                        : 'เปิดใช้งานสกิลบัพ'
                                    }
                                    className={`knight-btn knight-ornate-btn !min-h-[1.85rem] min-w-fit whitespace-nowrap rounded px-3 py-1 text-[10.5px] font-extrabold ${
                                      lv5Locked
                                        ? 'opacity-55 cursor-not-allowed text-emerald-200'
                                        : lv5Blink
                                          ? 'buff-blink-warn text-amber-100'
                                          : 'text-emerald-100'
                                    }`}
                                  >
                                    {lv5Locked ? `แสดงผล (${mm}:${ss})` : lv5Blink ? 'ต่ออายุบัพ' : 'เปิดใช้บัพ'}
                                  </button>
                                );
                              })()}
                              {onAssignHotbarSlot && (
                                <button
                                  type="button"
                                  onClick={() => setPendingAssignSkillId((prev) => (prev === sk.id ? null : sk.id))}
                                  className={`knight-btn knight-ornate-btn !min-h-[1.85rem] min-w-fit whitespace-nowrap rounded px-3 py-1 text-[10.5px] font-extrabold text-amber-100 ${
                                    isPending ? 'knight-ornate-btn-active' : ''
                                  }`}
                                >
                                  {isPending ? 'ยกเลิก' : 'วางลงแถบ'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-md border border-amber-500/20 bg-stone-950/70 px-3 py-2 text-[11px] text-amber-100/80">
                  ปุ่มลัดคีย์บอร์ด: <strong className="text-amber-200">WASD</strong> เคลื่อนที่ (วิ่งอัตโนมัติ) ·{' '}
                  <strong className="text-amber-200">J / F</strong> โจมตี ·{' '}
                  <strong className="text-amber-200">C + J</strong> สไลด์หมุนฟัน / หันหลังยิง ·{' '}
                  <strong className="text-amber-200">1–9</strong> สกิลหลัก /{' '}
                  <strong className="text-amber-200">1–4</strong> สกิลแปลงร่าง ·{' '}
                  <strong className="text-amber-200">R</strong> แปลงร่าง ·{' '}
                  <strong className="text-amber-200">B / I</strong> กระเป๋า
                </div>
              </div>
            )}

            {/* Tab 2: 2-Column Story Quests (Left: Wide Quest Detail, Right: Completed & Active Sequential List) */}
            {tab === 'quests' && (() => {
              const visibleList: Array<{
                quest: StoryQuestDef;
                status: 'active' | 'ready' | 'available' | 'locked' | 'completed';
              }> = [];
              if (sequentialQuests) {
                if (sequentialQuests.activeQuest && storyQuestState) {
                  const ready = isActiveQuestReadyToTurnIn(storyQuestState);
                  visibleList.push({
                    quest: sequentialQuests.activeQuest,
                    status: ready ? 'ready' : 'active',
                  });
                } else if (sequentialQuests.nextAvailableQuest) {
                  visibleList.push({
                    quest: sequentialQuests.nextAvailableQuest,
                    status: 'available',
                  });
                } else if (sequentialQuests.nextSequentialQuest) {
                  visibleList.push({
                    quest: sequentialQuests.nextSequentialQuest,
                    status: 'locked',
                  });
                }
                for (let i = sequentialQuests.completedQuests.length - 1; i >= 0; i--) {
                  visibleList.push({
                    quest: sequentialQuests.completedQuests[i],
                    status: 'completed',
                  });
                }
              }

              const selectedEntry =
                visibleList.find((item) => item.quest.id === selectedQuestId) ??
                visibleList[0] ??
                null;
              const selectedQuest = selectedEntry?.quest ?? null;
              const selectedStatus = selectedEntry?.status ?? null;
              const selectedProgress =
                selectedQuest && selectedStatus && (selectedStatus === 'active' || selectedStatus === 'ready')
                  ? storyQuestState?.activeProgress ?? 0
                  : selectedStatus === 'completed'
                    ? selectedQuest?.targetCount ?? 1
                    : 0;
              const selectedTargetCount = Math.max(1, selectedQuest?.targetCount ?? 1);
              const selectedPct =
                selectedQuest?.objectiveType === 'talk_npc'
                  ? selectedStatus === 'completed' || selectedStatus === 'ready'
                    ? 100
                    : 0
                  : Math.min(100, Math.round((selectedProgress / selectedTargetCount) * 100));
              const selectedExpReward = selectedQuest
                ? computeQuestExpReward(selectedQuest, playerLevel, getXpRequiredForLevel)
                : 0;
              const selectedUnlockedCutscene = selectedQuest
                ? getCutsceneUnlockedByQuest(selectedQuest.id)
                : null;
              const canReplaySelectedCutscene =
                Boolean(selectedUnlockedCutscene) &&
                unlockedCutsceneSet.has(selectedUnlockedCutscene?.id ?? '');
              const isWalkingStory =
                questAutoWalk?.active && questAutoWalk.targetKind === 'story_quest';
              const showTransformCard =
                !transformUnlocked && (playerLevel >= 30 || transformQuestStatus === 'active');

              return (
                <div className="space-y-3">
                  {/* Toggle checkbox for showing/hiding on-screen Quest Tracker UI */}
                  {onToggleQuestTrackerHud && (
                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-amber-500/35 bg-stone-950/90 px-3 py-2 text-xs font-bold text-amber-100 transition hover:border-amber-400/65">
                      <span className="inline-flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={showQuestTrackerHud}
                          onChange={(e) => onToggleQuestTrackerHud(e.target.checked)}
                          className="h-4 w-4 cursor-pointer rounded border-amber-400/60 bg-stone-900 accent-amber-400"
                        />
                        <span>แสดง UI เควสบนหน้าจอ</span>
                      </span>
                      <span
                        className={`text-[10.5px] font-extrabold ${
                          showQuestTrackerHud ? 'text-emerald-300' : 'text-stone-400'
                        }`}
                      >
                        {showQuestTrackerHud ? 'เปิดแสดงอยู่' : 'ซ่อนอยู่'}
                      </span>
                    </label>
                  )}
                  {/* Primary 2-Column Quest Layout */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.65fr)_minmax(240px,1fr)]">
                    {/* LEFT COLUMN (WIDER): Title, Level, Content, Progress, Rewards & Actions */}
                    <div className="flex min-h-[260px] flex-col justify-between rounded-lg border border-amber-500/40 bg-gradient-to-b from-stone-950/95 via-[#110e0c]/95 to-stone-950/95 p-3.5 shadow-inner">
                      {selectedQuest && selectedStatus ? (
                        <div className={`space-y-3 ${selectedStatus === 'locked' ? 'text-stone-400' : ''}`}>
                          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-amber-500/20 pb-2.5">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-extrabold">
                                <span
                                  className={`rounded border px-1.5 py-0.5 tabular-nums ${
                                    selectedStatus === 'locked'
                                      ? 'border-stone-700 bg-stone-900 text-stone-500'
                                      : selectedStatus === 'completed'
                                        ? 'border-emerald-500/45 bg-emerald-950/60 text-emerald-300'
                                        : selectedStatus === 'ready'
                                          ? 'border-emerald-400/70 bg-emerald-950/70 text-emerald-200'
                                          : selectedStatus === 'available'
                                            ? 'border-sky-400/60 bg-sky-950/70 text-sky-200'
                                            : 'border-amber-400/60 bg-amber-950/65 text-amber-200'
                                  }`}
                                >
                                  {selectedStatus === 'locked'
                                    ? `ต้องใช้ Lv.${selectedQuest.minLevel}`
                                    : selectedStatus === 'completed'
                                      ? 'สำเร็จแล้ว'
                                      : selectedStatus === 'ready'
                                        ? 'กลับไปส่งที่ NPC'
                                        : selectedStatus === 'available'
                                          ? 'แนะนำถัดไป'
                                          : 'กำลังทำ'}
                                </span>
                                <span
                                  className={`font-display rounded border px-1.5 py-0.5 tabular-nums ${
                                    selectedStatus === 'locked'
                                      ? 'border-stone-700 bg-stone-900 text-stone-500'
                                      : 'border-amber-500/35 bg-stone-900/90 text-amber-200'
                                  }`}
                                >
                                  Lv.{selectedQuest.recommendedLevel}
                                </span>
                                {selectedQuest.minLevel !== selectedQuest.recommendedLevel && (
                                  <span className="text-[10px] font-semibold text-stone-500">
                                    (ขั้นต่ำ Lv.{selectedQuest.minLevel})
                                  </span>
                                )}
                              </div>
                              <h3
                                className={`text-sm font-extrabold leading-snug sm:text-base ${
                                  selectedStatus === 'locked' ? 'text-stone-400' : 'text-amber-100'
                                }`}
                              >
                                {selectedQuest.title}
                              </h3>
                            </div>
                          </div>

                          {/* Quest Description / Content */}
                          <div
                            className={`space-y-2 text-[11.5px] leading-relaxed ${
                              selectedStatus === 'locked' ? 'text-stone-500' : 'text-amber-50/90'
                            }`}
                          >
                            <p>{selectedQuest.description}</p>
                            <div
                              className={`rounded-md border px-2.5 py-2 text-[11px] italic ${
                                selectedStatus === 'locked'
                                  ? 'border-stone-800 bg-stone-900/50 text-stone-500'
                                  : 'border-amber-500/20 bg-stone-900/65 text-amber-100/80'
                              }`}
                            >
                              <span
                                className={`not-italic font-extrabold ${
                                  selectedStatus === 'locked' ? 'text-stone-400' : 'text-amber-300'
                                }`}
                              >
                                {getStoryNpcLabel(
                                  selectedStatus === 'ready' || selectedStatus === 'completed'
                                    ? selectedQuest.turnInNpcId
                                    : selectedQuest.giverNpcId,
                                )}
                                :
                              </span>{' '}
                              “
                              {selectedStatus === 'ready' || selectedStatus === 'completed'
                                ? selectedQuest.turnInDialogue
                                : selectedQuest.npcDialogue}
                              ”
                            </div>
                          </div>

                          {/* Objective & Progress */}
                          <div className="space-y-1.5 rounded-md border border-amber-500/25 bg-stone-900/60 p-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                              <span className="font-bold text-amber-200/90">
                                เป้าหมาย: {selectedQuest.targetMapLabel}
                                {selectedQuest.targetMonsterLabel
                                  ? ` · ${selectedQuest.targetMonsterLabel}`
                                  : ` · คุยกับ ${getStoryNpcLabel(selectedQuest.turnInNpcId)}`}
                              </span>
                              <span className="font-display font-extrabold tabular-nums text-amber-100">
                                {selectedQuest.objectiveType === 'talk_npc'
                                  ? selectedStatus === 'completed'
                                    ? 'เสร็จสิ้น'
                                    : 'สนทนาส่งเควส'
                                  : `${Math.min(selectedProgress, selectedTargetCount)} / ${selectedTargetCount}`}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-black/65">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  selectedStatus === 'completed' || selectedStatus === 'ready'
                                    ? 'bg-emerald-400'
                                    : 'bg-amber-400'
                                }`}
                                style={{ width: `${selectedPct}%` }}
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10.5px] text-amber-200/80">
                              <span>
                                ผู้มอบหมาย: {getStoryNpcLabel(selectedQuest.giverNpcId)} · ส่งที่:{' '}
                                {getStoryNpcLabel(selectedQuest.turnInNpcId)}
                              </span>
                            </div>
                          </div>

                          {/* Rewards */}
                          <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-500/20 bg-stone-900/45 px-2.5 py-2 text-[11px] font-bold">
                            <span className="text-sky-300 tabular-nums">
                              +{selectedExpReward.toLocaleString()} EXP
                            </span>
                            <span className="text-amber-300 tabular-nums">
                              +{selectedQuest.goldReward.toLocaleString()} Gold
                            </span>
                            {selectedQuest.band === 'relay_1_5' && (
                              <span className="text-[10px] text-emerald-300/90">
                                (เลื่อนระดับอัตโนมัติในหมู่บ้าน)
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
                          <Lock className="h-7 w-7 text-amber-400/70" aria-hidden="true" />
                          <div className="text-sm font-extrabold text-amber-100">
                            {sequentialQuests?.allCompleted
                              ? 'คุณสำเร็จเควสเนื้อเรื่องหลักครบทั้งหมดแล้ว!'
                              : 'ยังไม่ถึงเลเวลของเควสถัดไป'}
                          </div>
                          <p className="max-w-xs text-[11px] text-stone-400">
                            {sequentialQuests?.allCompleted
                              ? 'สามารถย้อนชมฉากเนื้อเรื่องทั้งหมดได้ในคลังเนื้อเรื่อง'
                              : sequentialQuests?.nextLockedMinLevel
                                ? `เก็บเลเวลเพิ่มให้ถึง Lv.${sequentialQuests.nextLockedMinLevel} เพื่อปลดล็อกเควสเนื้อเรื่องบทถัดไป`
                                : 'ออกเดินทางล่ามอนสเตอร์เพื่อพัฒนาเลเวล'}
                          </p>
                        </div>
                      )}

                      {/* Left Pane Footer Actions */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/20 pt-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {selectedQuest && selectedStatus === 'locked' && (
                            <span className="inline-flex items-center gap-1.5 rounded border border-stone-700 bg-stone-900/80 px-3 py-1.5 text-[11px] font-extrabold text-stone-500">
                              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                เลเวลไม่ถึง (ต้องการ Lv.{selectedQuest.minLevel} · ปัจจุบัน Lv.{playerLevel})
                              </span>
                            </span>
                          )}
                          {selectedQuest && selectedStatus === 'available' && playerLevel >= selectedQuest.minLevel && (
                            selectedQuest.band === 'relay_1_5' ? (
                              <span className="inline-flex animate-pulse items-center gap-1.5 rounded border border-amber-300/80 bg-amber-950/70 px-3 py-1.5 text-[11px] font-extrabold text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.28)]">
                                <ScrollText className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                                <span>เดินไปพูดคุยกับ {getStoryNpcLabel(selectedQuest.giverNpcId)}</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (onAcceptStoryQuest) {
                                    onAcceptStoryQuest(selectedQuest.id);
                                  } else if (onOpenNpcDialogue) {
                                    onOpenNpcDialogue(selectedQuest.giverNpcId);
                                    onClose();
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 rounded border border-amber-300/80 bg-amber-800/75 px-3 py-1.5 text-[11px] font-extrabold text-amber-50 transition hover:brightness-110"
                              >
                                <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>รับเควส</span>
                              </button>
                            )
                          )}
                          {selectedQuest && selectedStatus === 'ready' && (
                            <span
                              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-[11px] font-extrabold ${
                                selectedQuest.band === 'relay_1_5'
                                  ? 'animate-pulse border-amber-300/85 bg-amber-950/75 text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.3)]'
                                  : 'border-emerald-500/45 bg-emerald-950/60 text-emerald-200'
                              }`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                              <span>
                                {selectedQuest.band === 'relay_1_5'
                                  ? `เดินไปพูดคุยจบเควสกับ ${getStoryNpcLabel(selectedQuest.turnInNpcId)}`
                                  : `สำเร็จเป้าหมายแล้ว · เดินกลับไปส่งที่ ${getStoryNpcLabel(selectedQuest.turnInNpcId)}`}
                              </span>
                            </span>
                          )}
                          {selectedQuest &&
                            (selectedStatus === 'active' || selectedStatus === 'ready') &&
                            onStartQuestAutoWalk && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isWalkingStory) {
                                    onStopQuestAutoWalk?.();
                                  } else {
                                    onStartQuestAutoWalk('story_quest');
                                    onClose();
                                  }
                                }}
                                className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-[11px] font-extrabold transition hover:brightness-110 ${
                                  isWalkingStory
                                    ? 'border-rose-400/75 bg-rose-950/85 text-rose-100'
                                    : selectedStatus === 'ready'
                                      ? 'border-emerald-400/75 bg-emerald-900/75 text-emerald-50'
                                      : 'border-sky-400/70 bg-sky-950/80 text-sky-100'
                                }`}
                              >
                                <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  {isWalkingStory
                                    ? 'หยุดวิ่งอัตโนมัติ'
                                    : selectedStatus === 'ready'
                                      ? `เดินไปส่งที่ ${getStoryNpcLabel(selectedQuest.turnInNpcId)}`
                                      : 'วิ่งไปหาเป้าหมาย'}
                                </span>
                              </button>
                            )}
                          {canReplaySelectedCutscene &&
                            selectedUnlockedCutscene &&
                            onOpenCutsceneReplay && (
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenCutsceneReplay(selectedUnlockedCutscene.id);
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1.5 rounded border border-amber-400/55 bg-stone-900/90 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-200 transition hover:border-amber-300"
                              >
                                <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                                <span>ดูคัตซีน</span>
                              </button>
                            )}
                        </div>
                        {sequentialQuests?.hasLockedHigherLevelQuest &&
                          sequentialQuests.nextLockedMinLevel &&
                          selectedStatus === 'completed' && (
                            <span className="text-[10.5px] font-semibold text-stone-400">
                              ต้องการ Lv.{sequentialQuests.nextLockedMinLevel} เพื่อเปิดเควสถัดไป
                            </span>
                          )}
                      </div>
                    </div>

                    {/* RIGHT COLUMN (NARROWER): Completed Quests (1..N) + Active/Next Unlocked Quest */}
                    <div className="flex max-h-[360px] flex-col overflow-hidden rounded-lg border border-amber-500/35 bg-stone-950/88">
                      <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 bg-stone-900/75 px-3 py-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-extrabold text-amber-200">
                            ลำดับเควส ({completedQuestCount})
                          </div>
                          <div className="text-[9.5px] text-stone-400">
                            กำลังทำ &amp; เควสที่สำเร็จแล้ว
                          </div>
                        </div>
                        {onOpenStoryCodex && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenStoryCodex();
                              onClose();
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-400/55 bg-amber-950/65 px-2 py-1 text-[10px] font-extrabold text-amber-100 transition hover:border-amber-300"
                          >
                            <BookOpen className="h-3 w-3 text-amber-300" aria-hidden="true" />
                            <span>
                              คลัง ({unlockedCutsceneIds.length}/{STORY_CUTSCENES.length})
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="flex-1 space-y-1 overflow-y-auto p-2">
                        {visibleList.length === 0 ? (
                          <div className="px-2 py-6 text-center text-[11px] text-stone-400">
                            {sequentialQuests?.nextLockedMinLevel
                              ? `เก็บเลเวลถึง Lv.${sequentialQuests.nextLockedMinLevel} เพื่อรับเควสแรก`
                              : 'ยังไม่มีเควสที่ปลดล็อก'}
                          </div>
                        ) : (
                          visibleList.map(({ quest, status }) => {
                            const isSelected = selectedQuest?.id === quest.id;
                            const isLocked = status === 'locked';
                            return (
                              <button
                                key={quest.id}
                                type="button"
                                onClick={() => setSelectedQuestId(quest.id)}
                                className={`flex w-full items-start justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition ${
                                  isLocked
                                    ? isSelected
                                      ? 'border-stone-600 bg-stone-900/80 text-stone-400'
                                      : 'border-stone-800 bg-stone-950/60 text-stone-500 hover:border-stone-700'
                                    : isSelected
                                      ? 'border-amber-300/85 bg-amber-950/55 text-amber-50'
                                      : status === 'completed'
                                        ? 'border-emerald-500/20 bg-stone-900/55 text-stone-300 hover:border-emerald-400/45'
                                        : 'border-amber-500/25 bg-stone-900/80 text-amber-100 hover:border-amber-300/60'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    {isLocked ? (
                                      <Lock
                                        className="h-3.5 w-3.5 shrink-0 text-stone-500"
                                        aria-hidden="true"
                                      />
                                    ) : status === 'completed' ? (
                                      <CheckCircle2
                                        className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <ScrollText
                                        className={`h-3.5 w-3.5 shrink-0 ${
                                          status === 'ready'
                                            ? 'text-emerald-300'
                                            : status === 'available'
                                              ? 'text-sky-300'
                                              : 'text-amber-300'
                                        }`}
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span
                                      className={`truncate text-[11px] font-extrabold ${
                                        isLocked ? 'text-stone-500' : ''
                                      }`}
                                    >
                                      {quest.title}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 flex items-center justify-between gap-2 pl-5 text-[9.5px]">
                                    <span
                                      className={`font-display font-bold tabular-nums ${
                                        isLocked ? 'text-stone-500' : 'text-amber-300/90'
                                      }`}
                                    >
                                      Lv.{isLocked ? quest.minLevel : quest.recommendedLevel}
                                    </span>
                                    <span
                                      className={
                                        isLocked
                                          ? 'font-bold text-stone-500'
                                          : status === 'completed' || status === 'ready'
                                            ? 'font-bold text-emerald-300'
                                            : status === 'available'
                                              ? 'font-bold text-sky-300'
                                              : 'font-bold text-amber-200/80'
                                      }
                                    >
                                      {isLocked
                                        ? `ล็อก (Lv.${quest.minLevel})`
                                        : status === 'completed'
                                          ? 'สำเร็จ'
                                          : status === 'ready'
                                            ? 'กลับไปส่ง NPC'
                                            : status === 'available'
                                              ? 'แนะนำ'
                                              : 'กำลังทำ'}
                                    </span>
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Lv.30 Transform Quest (Only shown at Lv.30+ or while active) */}
                  {showTransformCard && (
                    <div className="rounded-md border border-amber-400/50 bg-gradient-to-r from-amber-950/60 via-stone-950/90 to-amber-950/45 px-3 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-extrabold text-amber-200">
                          <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
                          <span>เควสปลดล็อคแปลงร่าง (Lv.30) · หัวหน้าหมู่บ้าน</span>
                        </span>
                        <span className="font-display text-[11px] font-bold tabular-nums text-amber-100">
                          {transformQuestStatus === 'active'
                            ? `${Math.min(50, transformQuestKills)} / 50`
                            : 'พร้อมรับเควส'}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-900">
                        <div
                          className={`h-full transition-all duration-300 ${
                            transformQuestKills >= 50 ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                          style={{
                            width: `${
                              transformQuestStatus === 'active'
                                ? Math.min(100, Math.round((transformQuestKills / 50) * 100))
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10.5px] text-amber-100/80">
                          {transformQuestStatus === 'active'
                            ? transformQuestKills >= 50
                              ? 'ครบ 50 ตัวแล้ว! ส่งเควสที่หัวหน้าหมู่บ้าน'
                              : 'กำจัดโครงกระดูก Lv.33 (ป่าร้างวิญญาณ) 50 ตัว'
                            : 'คุยกับหัวหน้าหมู่บ้าน (รับชุด Lv.30 +8 & ปลดล็อคแปลงร่าง)'}
                        </span>
                        {onStartQuestAutoWalk && (
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                questAutoWalk?.active &&
                                questAutoWalk.targetKind === 'transform_quest'
                              ) {
                                onStopQuestAutoWalk?.();
                              } else {
                                onStartQuestAutoWalk('transform_quest');
                                onClose();
                              }
                            }}
                            className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[10.5px] font-extrabold transition hover:brightness-110 ${
                              questAutoWalk?.active && questAutoWalk.targetKind === 'transform_quest'
                                ? 'border-rose-400/70 bg-rose-950/80 text-rose-100'
                                : 'border-amber-300/70 bg-amber-900/60 text-amber-100'
                            }`}
                          >
                            <Navigation className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {questAutoWalk?.active && questAutoWalk.targetKind === 'transform_quest'
                                ? 'หยุดวิ่งอัตโนมัติ'
                                : 'วิ่งไปหาเป้าหมาย'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Collapsible Secondary Quests & Codex (keeps 2-column Quest view focused) */}
                  <div className="rounded-md border border-amber-500/25 bg-stone-950/70">
                    <button
                      type="button"
                      onClick={() => setShowExtraCodex((v) => !v)}
                      className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-extrabold text-amber-200/90 transition hover:bg-stone-900/60"
                    >
                      <span>ภารกิจล่าอสูรทั่วไป &amp; ทำเนียบไอเทม/ชุดเกราะ</span>
                      <span className="text-[10px] text-amber-300/80">
                        {showExtraCodex ? 'ซ่อน' : 'แสดง'}
                      </span>
                    </button>
                    {showExtraCodex && (
                      <div className="space-y-2.5 border-t border-amber-500/20 p-2.5">
                        {quests.map((q) => {
                          const pct = Math.min(100, Math.round((q.current / q.target) * 100));
                          const done = q.current >= q.target;
                          const isWalkingThis =
                            questAutoWalk?.active && questAutoWalk.targetKind === q.targetKind;
                          return (
                            <div
                              key={q.title}
                              className="rounded-md border border-amber-500/30 bg-stone-950/78 px-3 py-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 font-extrabold text-amber-200">
                                  {done ? (
                                    <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                                  ) : (
                                    <ScrollText className="h-4 w-4 text-amber-300" aria-hidden="true" />
                                  )}
                                  <span>{q.title}</span>
                                </span>
                                <span className="font-display text-[11px] font-bold tabular-nums text-amber-100">
                                  {Math.min(q.current, q.target)} / {q.target}
                                </span>
                              </div>
                              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-900">
                                <div
                                  className={`h-full transition-all duration-300 ${
                                    done ? 'bg-emerald-400' : 'bg-amber-400'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[10.5px] text-amber-200/75">
                                  รางวัล: {q.reward}
                                </span>
                                {onStartQuestAutoWalk && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isWalkingThis) {
                                        onStopQuestAutoWalk?.();
                                      } else {
                                        onStartQuestAutoWalk(q.targetKind);
                                        onClose();
                                      }
                                    }}
                                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-extrabold transition hover:brightness-110 ${
                                      isWalkingThis
                                        ? 'border-rose-400/70 bg-rose-950/80 text-rose-100'
                                        : 'border-amber-400/50 bg-amber-950/70 text-amber-100'
                                    }`}
                                  >
                                    <Navigation className="h-3 w-3" aria-hidden="true" />
                                    <span>{isWalkingThis ? 'หยุดวิ่ง' : 'วิ่งไปหาเป้าหมาย'}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        <div className="rounded-md border border-amber-400/35 bg-stone-950/82 p-2.5">
                          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                            <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                            <span>ขวดยาดร็อป &amp; ไอเทมจิปาถะเควสในกระเป๋า</span>
                          </div>
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {([
                              { id: 'hp_potion', count: inventory.hpPotions },
                              { id: 'warp_scroll', count: inventory.warpScrolls },
                              { id: 'transform_scroll', count: inventory.transformScrolls },
                              { id: 'dungeon_ticket', count: inventory.dungeonTickets },
                              { id: 'exp_potion', count: inventory.expPotions },
                              { id: 'ancient_key', count: inventory.ancientKeys },
                              { id: 'mana_shard', count: inventory.manaShards },
                              { id: 'magic_scroll', count: inventory.magicScrolls },
                              { id: 'crystal_seal', count: inventory.crystalSeals },
                              { id: 'upgrade_stone_normal', count: inventory.upgradeStonesNormal },
                              { id: 'upgrade_stone_high', count: inventory.upgradeStonesHigh },
                              { id: 'upgrade_stone_super', count: inventory.upgradeStonesSuper },
                              {
                                id: 'mining_gloves',
                                count: inventory.miningGloves + (inventory.miningGloveDurability > 0 ? 1 : 0),
                              },
                            ] as const).map(({ id, count }) => {
                              const def = BAG_ITEM_DEFS[id];
                              return (
                                <div
                                  key={id}
                                  className="flex items-center gap-2 rounded border border-amber-500/25 bg-stone-900/75 p-1.5"
                                >
                                  <div className="h-9 w-9 shrink-0 rounded border border-amber-500/30 bg-stone-950 p-0.5">
                                    <BagItemIcon itemId={id} characterClass={characterClass} />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="truncate text-[10.5px] font-extrabold text-amber-200">
                                        {def.nameTh}
                                      </span>
                                      <span className="shrink-0 text-[10px] font-bold tabular-nums text-emerald-300">
                                        x{count}
                                      </span>
                                    </div>
                                    <div className="truncate text-[9.5px] text-amber-100/75">
                                      {def.shortEffect}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="rounded-md border border-sky-400/30 bg-stone-950/82 p-2.5">
                          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold text-sky-200">
                            <Shield className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                            <span>ทำเนียบชุดเกราะอัศวิน Lv.1 – Lv.50 (ดรอป 1% +1 ถึง +3)</span>
                          </div>
                          <div className="grid gap-1.5 sm:grid-cols-3">
                            {ARMOR_SET_ORDER.map((tier) => {
                              const def = ARMOR_SET_DEFS[tier];
                              const itemId = makeFullSetBagItemId(tier);
                              const active = equippedSet === tier;
                              return (
                                <div
                                  key={tier}
                                  className={`flex items-center gap-2 rounded border p-1.5 ${
                                    active
                                      ? 'border-amber-300/75 bg-amber-950/45'
                                      : 'border-amber-500/20 bg-stone-900/75'
                                  }`}
                                >
                                  <div className="h-9 w-9 shrink-0 rounded border border-amber-500/30 bg-stone-950 p-0.5">
                                    <BagItemIcon itemId={itemId} characterClass={characterClass} />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="truncate text-[10.5px] font-extrabold" style={{ color: def.accentColor }}>
                                      {def.nameTh}
                                    </div>
                                    <div className="text-[9.5px] text-amber-100/80">
                                      ใช้ได้ Lv.{def.requiredLevel}+ · มอน Lv.{def.minDropMonsterLevel}+
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Tab 3: Cash Shop (Cash Buff Potions + Warp Scroll 100-bundle) */}
            {tab === 'shop' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-400/45 bg-stone-950/90 px-3 py-2">
                  <span className="flex items-center gap-1.5 font-extrabold text-emerald-200">
                    <ShoppingBag className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                    <span>ร้านค้า Cash · ยาบัพพิเศษ &amp; คำภีวาป (กระเป๋ารวมทั้งไอดี)</span>
                  </span>
                  <span className="font-display text-sm font-extrabold tabular-nums text-emerald-300">
                    {(inventory.cash ?? 0).toLocaleString()} Cash
                  </span>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {/* Warp Scroll Cash Bundle: 100 scrolls = 50 Cash */}
                  {(() => {
                    const ownedScrolls = inventory.magicScrolls ?? 0;
                    const cashBal = inventory.cash ?? 0;
                    const canBuyScrollBundle = cashBal >= 50 && ownedScrolls + 100 <= 9999;
                    return (
                      <div className="flex flex-col justify-between gap-2 rounded-lg border border-purple-400/60 bg-stone-950/85 p-2.5">
                        <div className="flex items-start gap-2.5">
                          <div className="relative h-12 w-12 shrink-0 rounded-md border border-purple-400/50 bg-stone-900/95 p-1">
                            <BagItemIcon itemId="magic_scroll" />
                            {ownedScrolls > 0 && (
                              <span className="absolute -bottom-1 -right-1 rounded bg-stone-950/95 px-1 text-[9px] font-black text-purple-200 ring-1 ring-purple-400/55">
                                x{ownedScrolls}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11.5px] font-extrabold leading-snug text-purple-100">
                              คำภีวาป (แพ็ค 100 ใบ)
                            </div>
                            <div className="mt-0.5 text-[10px] leading-relaxed text-sky-200/85">
                              กดใช้เพื่อเปิดหน้าต่างเลือกจุดวาปทั้งหมดในเกม (ใช้ 1 ใบต่อครั้ง)
                            </div>
                            <div className="mt-1 text-[9.5px] font-bold text-amber-300/85">
                              แพ็คสุดคุ้ม 100 ใบ · ราคา 50 Cash
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canBuyScrollBundle || !onBuyCashWarpScrolls}
                          onClick={() => {
                            if (!onBuyCashWarpScrolls) return;
                            const res = onBuyCashWarpScrolls();
                            notifyShop(res.message);
                          }}
                          className="knight-btn knight-ornate-btn !min-h-[2rem] w-full whitespace-nowrap rounded border-purple-400/60 px-2 py-1 text-[10.5px] font-extrabold text-purple-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          ซื้อ 100 ใบ · 50 C
                        </button>
                      </div>
                    );
                  })()}
                  {CASH_POTION_IDS.map((id) => {
                    const def = CASH_POTION_DEFS[id];
                    const owned = inventory.cashPotions?.[id] ?? 0;
                    const cashBal = inventory.cash ?? 0;
                    const canBuySingle = cashBal >= def.unitCash && owned + 1 <= 999;
                    const canBuyBundle = cashBal >= def.bundleCash && owned + def.bundleQty <= 999;
                    const borderCls =
                      def.rarity === 'legendary'
                        ? 'border-amber-400/60'
                        : def.rarity === 'epic'
                          ? 'border-purple-400/55'
                          : 'border-sky-400/45';
                    return (
                      <div
                        key={id}
                        className={`flex flex-col justify-between gap-2 rounded-lg border ${borderCls} bg-stone-950/85 p-2.5`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="relative h-12 w-12 shrink-0 rounded-md border border-amber-400/40 bg-stone-900/95 p-1">
                            <img
                              src={resolveAssetUrl(def.icon)}
                              alt={def.nameTh}
                              draggable={false}
                              className="h-full w-full object-contain select-none"
                            />
                            {owned > 0 && (
                              <span className="absolute -bottom-1 -right-1 rounded bg-stone-950/95 px-1 text-[9px] font-black text-emerald-300 ring-1 ring-emerald-400/50">
                                x{owned}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11.5px] font-extrabold leading-snug text-amber-100">
                              {def.nameTh}
                            </div>
                            <div className="mt-0.5 text-[10px] leading-relaxed text-sky-200/85">
                              {def.effectTh}
                            </div>
                            <div className="mt-1 text-[9.5px] font-bold text-amber-300/80">
                              ระยะเวลา {def.durationLabelTh} · ราคา{' '}
                              {def.bundleQty > 1
                                ? `${def.unitCash}/${def.bundleCash} Cash`
                                : `${def.unitCash} Cash / ชิ้น`}
                            </div>
                          </div>
                        </div>

                        {def.bundleQty > 1 ? (
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              disabled={!canBuySingle || !onBuyCashItem}
                              onClick={() => {
                                if (!onBuyCashItem) return;
                                const res = onBuyCashItem(id, 'single');
                                notifyShop(res.message);
                              }}
                              className="knight-btn knight-ornate-btn !min-h-[2rem] whitespace-nowrap rounded px-2 py-1 text-[10.5px] font-extrabold text-emerald-200 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              1 ชิ้น · {def.unitCash} C
                            </button>
                            <button
                              type="button"
                              disabled={!canBuyBundle || !onBuyCashItem}
                              onClick={() => {
                                if (!onBuyCashItem) return;
                                const res = onBuyCashItem(id, 'bundle');
                                notifyShop(res.message);
                              }}
                              className="knight-btn knight-ornate-btn !min-h-[2rem] whitespace-nowrap rounded border-amber-400/60 px-2 py-1 text-[10.5px] font-extrabold text-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {def.bundleQty} ชิ้น · {def.bundleCash} C
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canBuySingle || !onBuyCashItem}
                            onClick={() => {
                              if (!onBuyCashItem) return;
                              const res = onBuyCashItem(id, 'single');
                              notifyShop(res.message);
                            }}
                            className="knight-btn knight-ornate-btn !min-h-[2rem] w-full whitespace-nowrap rounded px-2 py-1 text-[10.5px] font-extrabold text-emerald-200 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            ซื้อ 1 ชิ้น · {def.unitCash} C
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {/* Cash Shop Utility Scrolls (no monster drops) */}
                  {CASH_SHOP_UTILITY_SCROLL_IDS.map((scrollId) => {
                    const def = UTILITY_SCROLL_DEFS[scrollId];
                    const owned = inventory.utilityScrolls?.[scrollId] ?? 0;
                    const priceCash = def.buyCash ?? 9999;
                    const cashBal = inventory.cash ?? 0;
                    const canBuy = cashBal >= priceCash && owned + def.bundleQty <= def.maxStack;
                    const borderCls =
                      def.rarity === 'legendary'
                        ? 'border-fuchsia-400/65'
                        : def.rarity === 'epic'
                          ? 'border-amber-400/60'
                          : 'border-emerald-400/55';
                    return (
                      <div
                        key={scrollId}
                        className={`flex flex-col justify-between gap-2 rounded-lg border ${borderCls} bg-stone-950/88 p-2.5`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="relative h-12 w-12 shrink-0 rounded-md border border-amber-400/45 bg-stone-900/95 p-0.5">
                            <img
                              src={resolveAssetUrl(def.icon)}
                              alt={def.nameTh}
                              draggable={false}
                              className="h-full w-full rounded-[3px] object-contain select-none"
                            />
                            {owned > 0 && (
                              <span className="absolute -bottom-1 -right-1 rounded bg-stone-950/95 px-1 text-[9px] font-black text-emerald-300 ring-1 ring-emerald-400/50">
                                x{owned}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[11.5px] font-extrabold leading-snug text-amber-100">
                              {def.nameTh}
                              {def.bundleQty > 1 ? ` (แพ็ค ${def.bundleQty} ใบ)` : ''}
                            </div>
                            <div className="mt-0.5 text-[10px] leading-relaxed text-sky-200/85">
                              {def.shortEffect}
                            </div>
                            <div className="mt-1 text-[9.5px] font-bold text-amber-300/85">
                              {def.bundleQty} ใบ · ราคา {priceCash.toLocaleString()} Cash
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canBuy || !onBuyCashUtilityScroll}
                          onClick={() => {
                            if (!onBuyCashUtilityScroll) return;
                            const res = onBuyCashUtilityScroll(scrollId);
                            notifyShop(res.message);
                          }}
                          className="knight-btn knight-ornate-btn !min-h-[2rem] w-full whitespace-nowrap rounded border-amber-400/65 px-2 py-1 text-[10.5px] font-extrabold text-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          ซื้อ {def.bundleQty} ใบ · {priceCash.toLocaleString()} C
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Tab 3B: Village General Store NPC (2 Categories: Items & Class-Separated Equipment Lv.1-30) */}
            {tab === 'npc_shop' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-400/40 bg-stone-950/85 px-3 py-2">
                  <span className="flex items-center gap-1.5 font-extrabold text-amber-200">
                    <ShoppingBag className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    <span>ร้านขายของจิปาถะ &amp; ยุทโธปกรณ์</span>
                  </span>
                  <span className={`flex items-center gap-1.5 font-display text-sm font-extrabold tabular-nums ${getGoldTextColorClass(inventory.gold, 'text-amber-300')}`}>
                    <img
                      src={resolveAssetUrl('/ui/drops/gold-coin.webp')}
                      alt=""
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="h-4 w-4 shrink-0 object-contain"
                    />
                    <span>{inventory.gold.toLocaleString()} ทอง</span>
                  </span>
                </div>

                {/* Shop Category Sub-Tabs */}
                <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-amber-500/25 bg-stone-950/80 p-1 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setShopCategory('items')}
                    className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold transition-all ${
                      shopCategory === 'items'
                        ? 'knight-ornate-btn-active text-amber-50'
                        : 'text-amber-200/80 hover:text-amber-100'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>หมวดไอเทม (ยา · ใบวาร์ป · ขุดแร่)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShopCategory('equipment')}
                    className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold transition-all ${
                      shopCategory === 'equipment'
                        ? 'knight-ornate-btn-active text-sky-100'
                        : 'text-amber-200/80 hover:text-amber-100'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    <span>หมวดอุปกรณ์ (แยกสายอาชีพ Lv.1–30)</span>
                  </button>
                </div>

                {shopCategory === 'items' && (
                  <>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {(['hp_potion', 'divine_elixir', 'warp_scroll', 'magic_scroll', 'transform_scroll', 'dungeon_ticket', 'ancient_key', 'mining_gloves'] as const).map((id) => {
                        const def = BAG_ITEM_DEFS[id];
                        const price = def.buyGold ?? 99;
                        const count =
                          id === 'hp_potion'
                            ? inventory.hpPotions
                            : id === 'divine_elixir'
                              ? inventory.divineElixirs
                              : id === 'warp_scroll'
                                ? inventory.warpScrolls
                                : id === 'magic_scroll'
                                  ? inventory.magicScrolls
                                  : id === 'transform_scroll'
                                    ? inventory.transformScrolls
                                    : id === 'dungeon_ticket'
                                      ? inventory.dungeonTickets
                                      : id === 'ancient_key'
                                        ? inventory.ancientKeys
                                        : inventory.miningGloves + (inventory.miningGloveDurability > 0 ? 1 : 0);
                        const canBuy = inventory.gold >= price;
                        return (
                          <div
                            key={id}
                            className={`flex items-center justify-between gap-2 rounded-md border bg-stone-950/80 p-2 ${
                              id === 'mining_gloves' ||
                              id === 'warp_scroll' ||
                              id === 'magic_scroll' ||
                              id === 'transform_scroll' ||
                              id === 'dungeon_ticket'
                                ? 'border-sky-400/45'
                                : 'border-amber-500/35'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <div className="h-10 w-10 shrink-0 rounded border border-amber-400/40 bg-stone-900 p-1">
                                <BagItemIcon itemId={id} />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate font-extrabold text-amber-200">{def.nameTh}</div>
                                <div className="text-[10.5px] text-amber-100/75">
                                  {def.shortEffect} · มีอยู่ x{count}
                                  {id === 'mining_gloves' && inventory.miningGloveDurability > 0 && (
                                    <span className="ml-1.5 font-bold text-sky-300">
                                      (กำลังสวม {inventory.miningGloveDurability}/100)
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canBuy}
                              onClick={() => {
                                const ok = onBuyItem(id);
                                notifyShop(ok ? `ซื้อ ${def.nameTh} สำเร็จ (-${price} ทอง)` : 'เหรียญทองไม่เพียงพอ');
                              }}
                              className="knight-btn knight-ornate-btn min-w-fit shrink-0 whitespace-nowrap rounded px-3.5 py-1.5 text-[11px] font-extrabold text-amber-100 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              ซื้อ {price.toLocaleString()}
                            </button>
                          </div>
                        );
                      })}
                      {GENERAL_SHOP_UTILITY_SCROLL_IDS.map((scrollId) => {
                        const def = UTILITY_SCROLL_DEFS[scrollId];
                        const price = def.buyGold ?? 1000;
                        const count = inventory.utilityScrolls?.[scrollId] ?? 0;
                        const canBuy = inventory.gold >= price;
                        return (
                          <div
                            key={scrollId}
                            className="flex items-center justify-between gap-2 rounded-md border border-sky-400/50 bg-stone-950/85 p-2"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <div className="h-10 w-10 shrink-0 rounded border border-sky-400/45 bg-stone-900 p-0.5">
                                <BagItemIcon itemId={scrollId} className="h-full w-full" />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate font-extrabold text-sky-100">{def.nameTh}</div>
                                <div className="text-[10.5px] text-amber-100/75">
                                  {def.shortEffect} · มีอยู่ x{count}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canBuy || !onBuyGeneralUtilityScroll}
                              onClick={() => {
                                if (!onBuyGeneralUtilityScroll) return;
                                const res = onBuyGeneralUtilityScroll(scrollId, 1);
                                notifyShop(res.message);
                              }}
                              className="knight-btn knight-ornate-btn min-w-fit shrink-0 whitespace-nowrap rounded px-3.5 py-1.5 text-[11px] font-extrabold text-amber-100 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              ซื้อ {price.toLocaleString()}
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Sell Loot & Duplicate Gear — Compact Bag Grid (30px–40px slots) with Quantity Input */}
                    {(() => {
                      interface SellGridSlot {
                        key: string;
                        itemId: BagItemId;
                        label: string;
                        maxQty: number;
                        unitGold: number;
                        gearUid?: string;
                        upgradeLevel?: number;
                        tier?: ArmorSetTier;
                        hasOpts?: boolean;
                        optColor?: string;
                      }
                      const sellSlots: SellGridSlot[] = [];

                      for (const id of ['exp_potion', 'ancient_key', 'mana_shard', 'magic_scroll', 'beast_trophy', 'boss_core'] as const) {
                        const def = BAG_ITEM_DEFS[id];
                        const count =
                          id === 'exp_potion'
                            ? inventory.expPotions
                            : id === 'ancient_key'
                              ? inventory.ancientKeys
                              : id === 'mana_shard'
                                ? inventory.manaShards
                                : id === 'magic_scroll'
                                  ? inventory.magicScrolls
                                  : id === 'beast_trophy'
                                    ? inventory.beastTrophies
                                    : inventory.bossCores;
                        if (count > 0) {
                          sellSlots.push({
                            key: `stack_${id}`,
                            itemId: id,
                            label: def.nameTh,
                            maxQty: count,
                            unitGold: def.sellGold ?? 10,
                          });
                        }
                      }

                      for (const tier of [...ARMOR_SET_ORDER].reverse()) {
                        const id = makeFullSetBagItemId(tier);
                        const def = BAG_ITEM_DEFS[id];
                        const count = inventory.setCounts?.[tier] ?? 0;
                        const minKeep = tier === 'lv1' ? 1 : 0;
                        const sellableCount = count - minKeep;
                        if (sellableCount > 0) {
                          sellSlots.push({
                            key: `set_${tier}`,
                            itemId: id,
                            label: def.nameTh,
                            maxQty: sellableCount,
                            unitGold: def.sellGold ?? 100,
                            tier,
                          });
                        }
                      }

                      if (inventory.gearItems && inventory.gearItems.length > 0) {
                        const sortedGear = [...inventory.gearItems]
                          .filter((item) => item.count > 0 && inventory.equippedGearIds?.[item.piece] !== item.id)
                          .sort((a, b) => {
                            const tierDiff = ARMOR_SET_ORDER.indexOf(b.tier) - ARMOR_SET_ORDER.indexOf(a.tier);
                            if (tierDiff !== 0) return tierDiff;
                            const pieceDiff = GEAR_PIECE_ORDER.indexOf(a.piece) - GEAR_PIECE_ORDER.indexOf(b.piece);
                            if (pieceDiff !== 0) return pieceDiff;
                            if (a.upgradeLevel !== b.upgradeLevel) return a.upgradeLevel - b.upgradeLevel;
                            return scoreSpecialOptions(a.specialOptions) - scoreSpecialOptions(b.specialOptions);
                          });
                        for (const item of sortedGear) {
                          const pieceItemId = makeGearPieceItemId(item.tier, item.piece);
                          const def = BAG_ITEM_DEFS[pieceItemId];
                          const hiRarity = getHighestSpecialOptionRarity(item.specialOptions);
                          sellSlots.push({
                            key: `gear_${item.id}`,
                            itemId: pieceItemId,
                            label: `${def.nameTh}${item.upgradeLevel > 0 ? ` +${item.upgradeLevel}` : ''}`,
                            maxQty: item.count,
                            unitGold: def.sellGold ?? 25,
                            gearUid: item.id,
                            upgradeLevel: item.upgradeLevel,
                            tier: item.tier,
                            hasOpts: Boolean(hiRarity),
                            optColor: hiRarity ? SPECIAL_OPTION_RARITY_META[hiRarity].colorHex : undefined,
                          });
                        }
                      } else {
                        for (const tier of [...ARMOR_SET_ORDER].reverse()) {
                          for (const piece of GEAR_PIECE_ORDER) {
                            const cnt = inventory.pieceCounts?.[tier]?.[piece] ?? 0;
                            if (cnt <= 1) continue;
                            const pieceItemId = makeGearPieceItemId(tier, piece);
                            const def = BAG_ITEM_DEFS[pieceItemId];
                            sellSlots.push({
                              key: `piece_${pieceItemId}`,
                              itemId: pieceItemId,
                              label: def.nameTh,
                              maxQty: cnt - 1,
                              unitGold: def.sellGold ?? 25,
                              tier,
                            });
                          }
                        }
                      }

                      const activeSelectionEntries = sellSlots
                        .map((s) => {
                          const rawQty = selectedSellMap[s.key];
                          if (!rawQty || rawQty <= 0) return null;
                          return {
                            slot: s,
                            qty: Math.max(1, Math.min(s.maxQty, rawQty)),
                          };
                        })
                        .filter((e): e is { slot: SellGridSlot; qty: number } => Boolean(e));

                      const batchTotalQty = activeSelectionEntries.reduce((acc, e) => acc + e.qty, 0);
                      const batchTotalGold = activeSelectionEntries.reduce(
                        (acc, e) => acc + e.qty * e.slot.unitGold,
                        0,
                      );

                      const selectedSlot = sellSlots.find((s) => s.key === selectedSellKey) ?? activeSelectionEntries[0]?.slot ?? sellSlots[0] ?? null;
                      const parsedQty = Math.max(
                        1,
                        Math.min(
                          selectedSlot?.maxQty ?? 1,
                          Number.parseInt(sellQtyInput, 10) || (selectedSlot ? (selectedSellMap[selectedSlot.key] ?? 1) : 1),
                        ),
                      );
                      const MIN_SELL_GRID_SLOTS = 30;
                      const displayCellCount = Math.max(MIN_SELL_GRID_SLOTS, Math.ceil(sellSlots.length / 10) * 10);

                      const handleBatchSell = () => {
                        if (activeSelectionEntries.length === 0) return;
                        const requests = activeSelectionEntries.map(({ slot, qty }) => ({
                          itemId: slot.itemId,
                          gearUid: slot.gearUid,
                          quantity: qty,
                          sellAll: qty >= slot.maxQty,
                        }));
                        if (onSellItemsBatch) {
                          const res = onSellItemsBatch(requests);
                          if (res.ok) {
                            notifyShop(`ขายไอเทม ${res.soldItems} รายการ (${res.soldQty.toLocaleString()} ชิ้น) สำเร็จ (+${res.totalGold.toLocaleString()} ทอง)`);
                            setSelectedSellMap({});
                            setSelectedSellKey(null);
                            setSellQtyInput('1');
                          }
                          return;
                        }
                        let soldCount = 0;
                        let totalG = 0;
                        for (const req of requests) {
                          const ok = onSellItem(req.itemId, req.sellAll, req.gearUid, req.quantity);
                          if (ok) {
                            soldCount += req.quantity ?? 1;
                            const match = activeSelectionEntries.find(
                              (e) => e.slot.itemId === req.itemId && e.slot.gearUid === req.gearUid,
                            );
                            if (match) totalG += (req.quantity ?? 1) * match.slot.unitGold;
                          }
                        }
                        if (soldCount > 0) {
                          notifyShop(`ขายไอเทม ${soldCount.toLocaleString()} ชิ้น สำเร็จ (+${totalG.toLocaleString()} ทอง)`);
                          setSelectedSellMap({});
                          setSelectedSellKey(null);
                          setSellQtyInput('1');
                        }
                      };

                      return (
                        <div className="space-y-2 rounded-md border border-amber-500/30 bg-stone-950/80 p-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold text-amber-200">
                              ช่องขายของจากกระเป๋า ({sellSlots.length} รายการ · เลือกหลายชิ้นพร้อมกันได้)
                            </span>
                            {sellSlots.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next: Record<string, number> = {};
                                    for (const s of sellSlots) {
                                      if (s.key.startsWith('gear_') || s.key.startsWith('piece_')) {
                                        next[s.key] = s.maxQty;
                                      }
                                    }
                                    setSelectedSellMap(next);
                                  }}
                                  className="rounded border border-sky-400/50 bg-sky-950/60 px-2 py-0.5 text-[9.5px] font-extrabold text-sky-200 hover:bg-sky-900/70"
                                >
                                  เลือกอุปกรณ์ซ้ำทั้งหมด
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next: Record<string, number> = {};
                                    for (const s of sellSlots) {
                                      next[s.key] = s.maxQty;
                                    }
                                    setSelectedSellMap(next);
                                  }}
                                  className="rounded border border-amber-400/55 bg-amber-950/60 px-2 py-0.5 text-[9.5px] font-extrabold text-amber-200 hover:bg-amber-900/70"
                                >
                                  เลือกทั้งหมด
                                </button>
                                {activeSelectionEntries.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedSellMap({})}
                                    className="rounded border border-stone-600 bg-stone-800 px-2 py-0.5 text-[9.5px] font-extrabold text-stone-200 hover:bg-stone-700"
                                  >
                                    ล้างที่เลือก
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="bag-scroll max-h-[168px] overflow-y-auto rounded border border-amber-500/25 bg-stone-900/80 p-1.5">
                            <div className="grid grid-cols-6 gap-1 sm:grid-cols-10">
                              {Array.from({ length: displayCellCount }, (_, idx) => {
                                const slot = sellSlots[idx];
                                const inMulti = Boolean(slot && (selectedSellMap[slot.key] ?? 0) > 0);
                                const active = Boolean(slot && selectedSlot?.key === slot.key);
                                return (
                                  <button
                                    key={slot ? slot.key : `empty_${idx}`}
                                    type="button"
                                    disabled={!slot}
                                    title={slot ? `${slot.label} (x${slot.maxQty}) · ${slot.unitGold} G/ชิ้น (คลิกเพื่อเลือก/ยกเลิก)` : undefined}
                                    onClick={() => {
                                      if (!slot) return;
                                      setSelectedSellKey(slot.key);
                                      const curSel = selectedSellMap[slot.key] ?? 0;
                                      if (curSel > 0) {
                                        setSelectedSellMap((prev) => {
                                          const copy = { ...prev };
                                          delete copy[slot.key];
                                          return copy;
                                        });
                                        setSellQtyInput('1');
                                      } else {
                                        const defQty = slot.maxQty > 1 ? 1 : 1;
                                        setSelectedSellMap((prev) => ({ ...prev, [slot.key]: defQty }));
                                        setSellQtyInput(String(defQty));
                                      }
                                    }}
                                    className={`relative flex aspect-square min-h-[30px] min-w-[30px] items-center justify-center rounded border p-0.5 transition-all ${
                                      !slot
                                        ? 'border-stone-800/80 bg-stone-950/45'
                                        : inMulti
                                          ? 'border-emerald-300 bg-emerald-500/20 ring-1 ring-emerald-300/80 shadow-[0_0_8px_rgba(52,211,153,0.45)]'
                                          : active
                                            ? 'border-amber-300 bg-amber-500/20 shadow-[0_0_8px_rgba(251,191,36,0.5)]'
                                            : 'border-amber-500/30 bg-stone-950/90 hover:border-amber-300/75'
                                    }`}
                                  >
                                    {slot && (
                                      <>
                                        <BagItemIcon
                                          itemId={slot.itemId}
                                          equippedSet={slot.tier}
                                          characterClass={characterClass}
                                          className="h-full w-full"
                                        />
                                        {inMulti && (
                                          <span className="pointer-events-none absolute left-0 top-0 rounded-br bg-emerald-500 px-1 text-[8px] font-black leading-tight text-stone-950">
                                            ✓
                                          </span>
                                        )}
                                        {slot.upgradeLevel && slot.upgradeLevel > 0 ? (
                                          <span className="pointer-events-none absolute right-0 top-0 rounded-bl bg-amber-400 px-0.5 text-[7px] font-black leading-tight text-stone-950">
                                            +{slot.upgradeLevel}
                                          </span>
                                        ) : null}
                                        {slot.hasOpts && slot.optColor && !inMulti && (
                                          <span
                                            className="pointer-events-none absolute left-0.5 top-0.5 h-1.5 w-1.5 rounded-full"
                                            style={{ backgroundColor: slot.optColor }}
                                          />
                                        )}
                                        {slot.maxQty > 1 && (
                                          <span className="pointer-events-none absolute bottom-0 right-0 rounded-tl bg-stone-950/95 px-0.5 text-[8px] font-black leading-tight tabular-nums text-amber-200">
                                            {inMulti ? `${selectedSellMap[slot.key]}/${slot.maxQty}` : slot.maxQty > 999 ? '999+' : slot.maxQty}
                                          </span>
                                        )}
                                      </>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Multi-Select Batch Sell Bar */}
                          {activeSelectionEntries.length > 0 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-400/45 bg-emerald-950/35 px-2.5 py-2">
                              <div className="text-[11px] font-extrabold text-emerald-200 tabular-nums">
                                เลือกแล้ว {activeSelectionEntries.length} รายการ ({batchTotalQty.toLocaleString()} ชิ้น) · ได้รับรวม{' '}
                                <span className="text-amber-300">+{batchTotalGold.toLocaleString()} ทอง</span>
                              </div>
                              <button
                                type="button"
                                onClick={handleBatchSell}
                                className="knight-btn knight-ornate-btn knight-ornate-btn-active !min-h-[2rem] whitespace-nowrap rounded px-4 py-1 text-[11px] font-black text-emerald-100"
                              >
                                ขายที่เลือกทั้งหมด (+{batchTotalGold.toLocaleString()} G)
                              </button>
                            </div>
                          )}

                          {selectedSlot ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-400/35 bg-stone-900/90 px-2.5 py-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <div className="h-9 w-9 shrink-0 rounded border border-amber-400/40 bg-stone-950 p-0.5">
                                  <BagItemIcon
                                    itemId={selectedSlot.itemId}
                                    equippedSet={selectedSlot.tier}
                                    characterClass={characterClass}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-extrabold text-amber-100">
                                    {selectedSlot.label}
                                  </div>
                                  <div className="text-[10px] text-amber-300/85 tabular-nums">
                                    มีขายได้ {selectedSlot.maxQty.toLocaleString()} ชิ้น · ราคา {selectedSlot.unitGold.toLocaleString()} ทอง/ชิ้น
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {selectedSlot.maxQty > 1 && (
                                  <div className="flex items-center gap-1 rounded border border-amber-500/35 bg-stone-950/90 px-1 py-0.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextQ = Math.max(1, parsedQty - 1);
                                        setSellQtyInput(String(nextQ));
                                        setSelectedSellMap((prev) => ({ ...prev, [selectedSlot.key]: nextQ }));
                                      }}
                                      className="h-6 w-6 rounded bg-stone-800 text-xs font-black text-amber-200 hover:bg-stone-700"
                                    >
                                      -
                                    </button>
                                    <input
                                      type="number"
                                      min={1}
                                      max={selectedSlot.maxQty}
                                      aria-label="จำนวนที่ต้องการขาย"
                                      value={sellQtyInput}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        if (raw === '') {
                                          setSellQtyInput('');
                                          return;
                                        }
                                        const n = Number.parseInt(raw, 10);
                                        if (Number.isFinite(n)) {
                                          const clamped = Math.max(1, Math.min(selectedSlot.maxQty, n));
                                          setSellQtyInput(String(clamped));
                                          setSelectedSellMap((prev) => ({ ...prev, [selectedSlot.key]: clamped }));
                                        }
                                      }}
                                      className="w-12 rounded bg-transparent text-center text-xs font-extrabold tabular-nums text-amber-100 focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextQ = Math.min(selectedSlot.maxQty, parsedQty + 1);
                                        setSellQtyInput(String(nextQ));
                                        setSelectedSellMap((prev) => ({ ...prev, [selectedSlot.key]: nextQ }));
                                      }}
                                      className="h-6 w-6 rounded bg-stone-800 text-xs font-black text-amber-200 hover:bg-stone-700"
                                    >
                                      +
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSellQtyInput(String(selectedSlot.maxQty));
                                        setSelectedSellMap((prev) => ({ ...prev, [selectedSlot.key]: selectedSlot.maxQty }));
                                      }}
                                      className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200 hover:bg-amber-500/35"
                                    >
                                      ทั้งหมด
                                    </button>
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    const qty = selectedSlot.maxQty > 1 ? parsedQty : 1;
                                    const total = qty * selectedSlot.unitGold;
                                    const ok = onSellItem(
                                      selectedSlot.itemId,
                                      qty >= selectedSlot.maxQty,
                                      selectedSlot.gearUid,
                                      qty,
                                    );
                                    if (ok) {
                                      notifyShop(`ขาย ${selectedSlot.label} x${qty} สำเร็จ (+${total.toLocaleString()} ทอง)`);
                                      setSellQtyInput('1');
                                      setSelectedSellMap((prev) => {
                                        const copy = { ...prev };
                                        delete copy[selectedSlot.key];
                                        return copy;
                                      });
                                      if (qty >= selectedSlot.maxQty) {
                                        setSelectedSellKey(null);
                                      }
                                    }
                                  }}
                                  className="knight-btn knight-ornate-btn !min-h-[2rem] min-w-fit whitespace-nowrap rounded px-3.5 py-1 text-[11px] font-extrabold text-emerald-200"
                                >
                                  ขายชิ้นนี้ {selectedSlot.maxQty > 1 ? `${parsedQty} ชิ้น ` : ''}(+{(parsedQty * selectedSlot.unitGold).toLocaleString()} G)
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="rounded border border-stone-800 bg-stone-900/50 px-3 py-4 text-center text-[11px] text-amber-200/60">
                              ยังไม่มีไอเทมหรืออุปกรณ์ซ้ำที่สามารถขายได้ในกระเป๋า
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </>
                )}

                {shopCategory === 'equipment' && (
                  <div className="space-y-2.5">
                    {/* Class Separation Sub-Tabs: Royal Knight vs Elf Archer vs Arcane Mage vs Shadow Assassin */}
                    <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-amber-500/30 bg-stone-950/90 p-1 sm:grid-cols-2 lg:grid-cols-4">
                      <button
                        type="button"
                        onClick={() => setShopClassTab('knight')}
                        className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold transition-all ${
                          shopClassTab === 'knight'
                            ? 'knight-ornate-btn-active text-amber-50'
                            : 'text-amber-200/75 hover:text-amber-100'
                        }`}
                      >
                        <img
                          src={KNIGHT_CLASS_LOGO_URL}
                          alt="Royal Knight"
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-5 w-5 object-contain"
                        />
                        <span>สายอัศวิน (Knight)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShopClassTab('elf')}
                        className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold transition-all ${
                          shopClassTab === 'elf'
                            ? 'knight-ornate-btn-active text-emerald-100'
                            : 'text-amber-200/75 hover:text-emerald-100'
                        }`}
                      >
                        <img
                          src={ELF_CLASS_LOGO_URL}
                          alt="Elf Archer"
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-5 w-5 object-contain"
                        />
                        <span>สายเอลฟ์ (Elf)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShopClassTab('mage')}
                        className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold transition-all ${
                          shopClassTab === 'mage'
                            ? 'knight-ornate-btn-active text-purple-100'
                            : 'text-amber-200/75 hover:text-purple-100'
                        }`}
                      >
                        <img
                          src={MAGE_CLASS_LOGO_URL}
                          alt="Arcane Mage"
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-5 w-5 object-contain"
                        />
                        <span>สายจอมเวท (Mage)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShopClassTab('assassin')}
                        className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold transition-all ${
                          shopClassTab === 'assassin'
                            ? 'knight-ornate-btn-active text-rose-100'
                            : 'text-amber-200/75 hover:text-rose-100'
                        }`}
                      >
                        <img
                          src={ASSASSIN_CLASS_LOGO_URL}
                          alt="Shadow Assassin"
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-5 w-5 object-contain"
                        />
                        <span>สายแอสซาซิน (Assassin)</span>
                      </button>
                    </div>

                    {SHOP_EQUIPMENT_TIERS.map((tier) => {
                      const setDef = ARMOR_SET_DEFS[tier];
                      const fullSetId = makeFullSetBagItemId(tier);
                      const fullSetDef = BAG_ITEM_DEFS[fullSetId];
                      const fullPrice = fullSetDef.buyGold ?? 9999;
                      const fullOwned = inventory.setCounts?.[tier] ?? 0;
                      const canBuyFull = inventory.gold >= fullPrice;

                      return (
                        <div
                          key={`${shopClassTab}_${tier}`}
                          className="rounded-md border border-amber-500/30 bg-stone-950/85 p-2.5"
                        >
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 pb-2">
                            <div className="flex items-center gap-2">
                              <div className="h-9 w-9 shrink-0 rounded border border-amber-400/45 bg-stone-900 p-0.5">
                                <BagItemIcon itemId={fullSetId} characterClass={shopClassTab} />
                              </div>
                              <div>
                                <div
                                  className="font-display text-xs font-black"
                                  style={{ color: setDef.accentColor }}
                                >
                                  {setDef.nameTh} (
                                  {shopClassTab === 'mage'
                                    ? 'สายจอมเวท'
                                    : shopClassTab === 'elf'
                                      ? 'สายเอลฟ์'
                                      : shopClassTab === 'assassin'
                                        ? 'สายแอสซาซิน'
                                        : 'สายอัศวิน'}
                                  )
                                </div>
                                <div className="text-[10px] text-amber-100/75">
                                  {fullSetDef.shortEffect} · มีแพ็คชุด x{fullOwned}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canBuyFull}
                              onClick={() => {
                                const res = onBuyGear(tier, 'full_set');
                                notifyShop(res.message);
                              }}
                              className="knight-btn knight-ornate-btn knight-ornate-btn-active min-w-fit shrink-0 whitespace-nowrap rounded px-4 py-2 text-[10.5px] font-extrabold text-amber-50 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              ซื้อทั้งชุด ({fullPrice.toLocaleString()} G)
                            </button>
                          </div>

                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                            {shopPieces.map((piece) => {
                              const pieceId = makeGearPieceItemId(tier, piece);
                              const pieceDef = BAG_ITEM_DEFS[pieceId];
                              const price = pieceDef.buyGold ?? 9999;
                              const owned = inventory.pieceCounts?.[tier]?.[piece] ?? 0;
                              const canBuyPiece = inventory.gold >= price;
                              const bd = getGearPieceStatBreakdown(tier, piece, 0);
                              const awRanges = getAwakenOptionRangesForGear(piece, tier);
                              return (
                                <div
                                  key={pieceId}
                                  className="flex flex-col justify-between gap-1.5 rounded border border-amber-500/25 bg-stone-900/75 p-2"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <div className="h-8 w-8 shrink-0 rounded border border-amber-500/30 bg-stone-950 p-0.5">
                                      <BagItemIcon itemId={pieceId} characterClass={shopClassTab} />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="truncate text-[10.5px] font-extrabold text-amber-100">
                                        {PIECE_SLOT_LABEL_TH[piece]}
                                      </div>
                                      <div className="text-[9px] text-amber-200/75">
                                        มี x{owned} · ใช้ Lv.{setDef.requiredLevel}+
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[9px] font-semibold tabular-nums text-emerald-300/95">
                                    {bd.baseAtkPct > 0 && <span>ATK +{bd.baseAtkPct}%</span>}
                                    {bd.totalAtk > 0 && <span>ATK +{bd.totalAtk}</span>}
                                    {bd.totalHp > 0 && <span>HP +{bd.totalHp}</span>}
                                    {bd.totalDef > 0 && <span>DEF +{bd.totalDef}</span>}
                                    {bd.totalCritPct > 0 && <span>CRIT +{bd.totalCritPct}%</span>}
                                    {bd.totalAccuracy > 0 && <span>แม่น +{bd.totalAccuracy}</span>}
                                    {bd.totalDodge > 0 && <span>หลบ +{bd.totalDodge}</span>}
                                  </div>
                                  <div className="rounded bg-stone-950/70 px-1.5 py-1 text-[8.5px] leading-tight text-sky-200/85">
                                    ออฟไขพลัง: {awRanges.map((r) => getAwakenOptionMetaLabel(r.stat)).join(', ')}
                                  </div>
                                  <button
                                    type="button"
                                    disabled={!canBuyPiece}
                                    onClick={() => {
                                      const res = onBuyGear(tier, piece);
                                      notifyShop(res.message);
                                    }}
                                    className="knight-btn knight-ornate-btn !min-h-[1.95rem] w-full min-w-fit whitespace-nowrap rounded px-2.5 py-1 text-[10px] font-bold text-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    ซื้อ {price.toLocaleString()} G
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Honor Rank */}
            {tab === 'rank' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-400/45 bg-stone-950/85 p-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={resolveAssetUrl('/ui/menu-rank.webp')}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 shrink-0 object-contain"
                      draggable={false}
                    />
                    <div>
                      <div className="text-[10.5px] font-bold text-amber-200/75">สมญานามอัศวินปัจจุบัน</div>
                      <div
                        className="font-display text-base font-black tracking-wide"
                        style={{ color: rank.badgeColor }}
                      >
                        {rank.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-amber-100/80">{rank.nextGoal}</div>
                    </div>
                  </div>
                  <div className="shrink-0 rounded-md border border-amber-400/40 bg-stone-900 px-3 py-1.5 text-center">
                    <div className="text-[10px] text-amber-200/75">ระดับขั้น</div>
                    <div className="font-display text-base font-black text-amber-300">
                      <Award className="mr-1 inline h-4 w-4" aria-hidden="true" />
                      Tier {rank.tier}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {[
                    { label: 'เลเวลอัศวิน', val: `Lv.${playerLevel}` },
                    { label: 'พลังชีวิตสูงสุด', val: playerMaxHp.toLocaleString() },
                    { label: 'พลังโจมตี / ป้องกัน', val: `${playerAtk} / ${playerDef}` },
                    { label: 'มอนสเตอร์ที่กำจัด', val: monstersSlain.toLocaleString() },
                    { label: 'บอสที่โค่นสำเร็จ', val: bossesSlain.toLocaleString() },
                    { label: 'ดาเมจสูงสุดที่ทำได้', val: highestDamage.toLocaleString() },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="rounded-md border border-amber-500/25 bg-stone-950/75 px-3 py-2"
                    >
                      <div className="text-[10px] text-amber-200/70">{row.label}</div>
                      <div className="font-display mt-0.5 text-sm font-extrabold tabular-nums text-amber-100">
                        {row.val}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 rounded border border-sky-400/30 bg-stone-950/75 px-3 py-2 text-[11px] text-sky-200">
                  <Sparkles className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                  <span>ข้อมูลเลเวล ตำแหน่ง เหรียญทอง และสถิติทั้งหมดถูกบันทึกแบบเรียลไทม์อัตโนมัติ</span>
                </div>
              </div>
            )}
          </div>
        </OrnateModalFrame>
      </div>
    </div>
  );
});
