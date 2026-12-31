import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getGoldTextColorClass } from '../../shared/gold';
import {
  ArrowLeft,
  Flame,
  Hammer,
  KeyRound,
  ShieldCheck,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import type { AwakenGearResult, ExtractStonesResult, UpgradeGearResult } from '../../game/GameEngine';
import {
  type InventoryState,
  makeGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  SET_PIECE_NAMES_TH,
} from '../../game/inventory';
import type { CharacterClass } from '../../game/mapData';
import {
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  AWAKEN_GOLD_COST,
  AWAKEN_MIN_UPGRADE_LEVEL,
  type AwakenOptionRange,
  type EquippedGearMap,
  formatSpecialOptionTh,
  GEAR_PIECE_ORDER,
  type GearPieceSlot,
  type GearSpecialOption,
  getAwakenOptionMetaLabel,
  getAwakenOptionRangesForGear,
  getGearPieceStatBreakdown,
  getHighestSpecialOptionRarity,
  getPieceUpgradeStatBonus,
  getUpgradeSuccessRate,
  MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT,
  MAX_UPGRADE_LEVEL,
  scoreSpecialOptions,
  SPECIAL_OPTION_RARITY_META,
  type UpgradeStoneType,
} from '../../game/progression';
import { pickText, useLanguage } from '../../config/i18n';
import { resolveAssetUrl } from '../../config/assetManifest';
import { BagItemIcon } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export interface BlacksmithModalProps {
  characterClass?: CharacterClass;
  inventory: InventoryState;
  equippedGear: EquippedGearMap;
  onClose: () => void;
  onExtractStones: (kind: UpgradeStoneType, batchCount?: number) => ExtractStonesResult;
  onUpgradeGear: (
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    stoneType: UpgradeStoneType,
    gearUid?: string,
    scrollOpts?: { bonusChanceScrolls?: number; useProtectScroll?: boolean },
  ) => UpgradeGearResult;
  onAwakenGear?: (
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    gearUid?: string,
  ) => AwakenGearResult;
}

type BlacksmithView = 'menu' | 'extract' | 'upgrade' | 'awaken' | 'options_guide';

interface BagEquipCandidate {
  id: string;
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  name: string;
  count: number;
  upgradeLevel: number;
  specialOptions?: GearSpecialOption[];
  equipped: boolean;
}

const STONE_META: ReadonlyArray<{
  type: UpgradeStoneType;
  bagId: 'upgrade_stone_normal' | 'upgrade_stone_high' | 'upgrade_stone_super';
  title: string;
  badge: string;
  accentClass: string;
}> = [
  {
    type: 'normal',
    bagId: 'upgrade_stone_normal',
    title: 'หินตีบวกธรรมดา',
    badge: 'โอกาสดั้งเดิม',
    accentClass: 'border-slate-400/50 text-slate-100',
  },
  {
    type: 'high',
    bagId: 'upgrade_stone_high',
    title: 'หินสกัดระดับสูง',
    badge: 'โอกาส +30% (ไม่กันลด)',
    accentClass: 'border-purple-400/60 text-purple-200',
  },
  {
    type: 'super',
    bagId: 'upgrade_stone_super',
    title: 'หินซุปเปอร์',
    badge: 'ดรอปบอส 0.01% · ติด 100%',
    accentClass: 'border-amber-300/75 text-amber-200',
  },
];

function getVisualMilestoneHint(piece: GearPieceSlot, nextLevel: number): string | null {
  if (piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger') {
    if (nextLevel >= 15) return '+15 เอฟเฟคสายฟ้าไหลเวียนรอบอาวุธระดับสูงสุด';
    if (nextLevel >= 13) return '+13 เอฟเฟคสายฟ้าธรรมชาติหมุนรอบมือ';
    if (nextLevel >= 8) return '+8 เอฟเฟคแสงสีขาวเข้มข้นรอบอาวุธ';
    if (nextLevel >= 6) return '+6 เอฟเฟคแสงสีขาววูบวาบบนอาวุธ';
    return null;
  }
  if (piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots') {
    if (nextLevel >= 15) return 'ครบเซ็ตเกราะ +15 ผิวเงาระยิบระยับ + ออร่าไอลำตัว/แขน/ขา ตามสีชุด';
    if (nextLevel >= 7) return `ครบเซ็ตเกราะ +${nextLevel} ผิวเกราะเงางามเปล่งประกายระยิบระยับ`;
    if (nextLevel >= 6) return 'ครบเซ็ตเกราะ +6 ผิวเกราะเงางามขึ้นตามโมเดล';
    if (nextLevel >= 1) return `ครบเซ็ตเกราะ +${nextLevel} ผิวเกราะด้านเรียบ`;
    return null;
  }
  return null;
}

export const BlacksmithModal: React.FC<BlacksmithModalProps> = React.memo(
  ({
    characterClass = 'knight',
    inventory,
    equippedGear,
    onClose,
    onExtractStones,
    onUpgradeGear,
    onAwakenGear,
  }) => {
    const [view, setView] = useState<BlacksmithView>('menu');
    const [extractFeedback, setExtractFeedback] = useState<{ ok: boolean; text: string } | null>(null);
    const [insertedSlot, setInsertedSlot] = useState<{
      id: string;
      tier: ArmorSetTier;
      piece: GearPieceSlot;
    } | null>(null);
    const [selectedStone, setSelectedStone] = useState<UpgradeStoneType>('normal');
    const [useProtectScroll, setUseProtectScroll] = useState(false);
    const [bonusChanceScrolls, setBonusChanceScrolls] = useState(0);
    const [lang] = useLanguage();
    const [confirmUpgradeScroll, setConfirmUpgradeScroll] = useState(false);
    const [isUpgrading, setIsUpgrading] = useState(false);
    const [upgradeResultFx, setUpgradeResultFx] = useState<'success' | 'fail' | 'destroyed' | null>(null);
    const [upgradeFeedback, setUpgradeFeedback] = useState<{ ok: boolean; text: string } | null>(null);
    const [awakenSlot, setAwakenSlot] = useState<{
      id: string;
      tier: ArmorSetTier;
      piece: GearPieceSlot;
    } | null>(null);
    const [awakenFeedback, setAwakenFeedback] = useState<{ ok: boolean; text: string } | null>(null);
    const [awakenResultOptions, setAwakenResultOptions] = useState<GearSpecialOption[] | null>(null);
    const [guideTier, setGuideTier] = useState<ArmorSetTier>('lv30');

    const feedbackTimerRef = useRef<number | null>(null);
    const upgradeAnimTimerRef = useRef<number | null>(null);
    const upgradeFxTimerRef = useRef<number | null>(null);

    useEffect(() => {
      return () => {
        if (feedbackTimerRef.current !== null) {
          window.clearTimeout(feedbackTimerRef.current);
        }
        if (upgradeAnimTimerRef.current !== null) {
          window.clearTimeout(upgradeAnimTimerRef.current);
        }
        if (upgradeFxTimerRef.current !== null) {
          window.clearTimeout(upgradeFxTimerRef.current);
        }
      };
    }, []);

    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', onKey, true);
      return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose]);

    const equipCandidates = useMemo<BagEquipCandidate[]>(() => {
      if (inventory.gearItems && inventory.gearItems.length > 0) {
        return [...inventory.gearItems]
          .filter((item) => item.count > 0)
          .sort((a, b) => {
            const aEq = inventory.equippedGearIds?.[a.piece] === a.id ? 1 : 0;
            const bEq = inventory.equippedGearIds?.[b.piece] === b.id ? 1 : 0;
            if (bEq !== aEq) return bEq - aEq;
            const tierDiff =
              ARMOR_SET_ORDER.indexOf(b.tier) - ARMOR_SET_ORDER.indexOf(a.tier);
            if (tierDiff !== 0) return tierDiff;
            const pieceDiff =
              GEAR_PIECE_ORDER.indexOf(a.piece) - GEAR_PIECE_ORDER.indexOf(b.piece);
            if (pieceDiff !== 0) return pieceDiff;
            if (b.upgradeLevel !== a.upgradeLevel) return b.upgradeLevel - a.upgradeLevel;
            return scoreSpecialOptions(b.specialOptions) - scoreSpecialOptions(a.specialOptions);
          })
          .map((item) => ({
            id: item.id,
            tier: item.tier,
            piece: item.piece,
            name: SET_PIECE_NAMES_TH[item.tier][item.piece],
            count: item.count,
            upgradeLevel: item.upgradeLevel,
            specialOptions: item.specialOptions,
            equipped: inventory.equippedGearIds?.[item.piece] === item.id,
          }));
      }

      const list: BagEquipCandidate[] = [];
      const tiers: ArmorSetTier[] = [...ARMOR_SET_ORDER].reverse();
      for (const tier of tiers) {
        const counts = inventory.pieceCounts?.[tier];
        if (!counts) continue;
        for (const piece of GEAR_PIECE_ORDER) {
          const cnt = counts[piece] ?? 0;
          if (cnt <= 0) continue;
          list.push({
            id: `${tier}:${piece}`,
            tier,
            piece,
            name: SET_PIECE_NAMES_TH[tier][piece],
            count: cnt,
            upgradeLevel: inventory.gearUpgradeLevels?.[tier]?.[piece] ?? 0,
            equipped: equippedGear[piece] === tier,
          });
        }
      }
      return list;
    }, [
      inventory.gearItems,
      inventory.equippedGearIds,
      inventory.pieceCounts,
      inventory.gearUpgradeLevels,
      equippedGear,
    ]);

    const insertedItem = useMemo(() => {
      if (!insertedSlot) return null;
      return (
        equipCandidates.find((c) => c.id === insertedSlot.id) ??
        equipCandidates.find(
          (c) => c.tier === insertedSlot.tier && c.piece === insertedSlot.piece,
        ) ??
        null
      );
    }, [insertedSlot, equipCandidates]);

    const selectedStoneCount =
      selectedStone === 'normal'
        ? inventory.upgradeStonesNormal
        : selectedStone === 'high'
          ? inventory.upgradeStonesHigh
          : inventory.upgradeStonesSuper;

    const ownedProtectScrolls = inventory.utilityScrolls?.upgrade_protect_scroll ?? 0;
    const ownedChanceScrolls = inventory.utilityScrolls?.upgrade_chance_scroll ?? 0;
    const activeProtect = selectedStone !== 'super' && useProtectScroll && ownedProtectScrolls > 0;
    const maxUsableChanceScrolls = Math.min(ownedChanceScrolls, MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT);
    const activeBonusScrolls =
      selectedStone === 'super' ? 0 : Math.min(Math.max(0, bonusChanceScrolls), maxUsableChanceScrolls);

    const currentUpgLv = insertedItem?.upgradeLevel ?? 0;
    const isMaxUpgrade = currentUpgLv >= MAX_UPGRADE_LEVEL;
    const nextUpgLv = Math.min(MAX_UPGRADE_LEVEL, currentUpgLv + 1);
    const baseRatePct = insertedItem && !isMaxUpgrade
      ? Math.round(getUpgradeSuccessRate(currentUpgLv, selectedStone) * 1000) / 10
      : 0;
    const successRatePct = insertedItem && !isMaxUpgrade
      ? Math.round(getUpgradeSuccessRate(currentUpgLv, selectedStone, activeBonusScrolls) * 1000) / 10
      : 0;

    const currentStatBonus = insertedItem
      ? getPieceUpgradeStatBonus(insertedItem.tier, insertedItem.piece, currentUpgLv)
      : null;
    const insertedBreakdown = insertedItem
      ? getGearPieceStatBreakdown(insertedItem.tier, insertedItem.piece, currentUpgLv)
      : null;
    const nextStatBonus = insertedItem && !isMaxUpgrade
      ? getPieceUpgradeStatBonus(insertedItem.tier, insertedItem.piece, nextUpgLv)
      : null;

    const milestoneHint = insertedItem && !isMaxUpgrade
      ? getVisualMilestoneHint(insertedItem.piece, nextUpgLv)
      : null;

    const awakenItem = useMemo(() => {
      if (!awakenSlot) return null;
      return (
        equipCandidates.find((c) => c.id === awakenSlot.id) ??
        equipCandidates.find(
          (c) => c.tier === awakenSlot.tier && c.piece === awakenSlot.piece,
        ) ??
        null
      );
    }, [awakenSlot, equipCandidates]);

    const awakenReqLevel = awakenItem ? ARMOR_SET_DEFS[awakenItem.tier].requiredLevel : 0;
    const awakenUpgradeLevel = awakenItem ? (awakenItem.upgradeLevel ?? 0) : 0;
    const awakenBreakdown = awakenItem
      ? getGearPieceStatBreakdown(awakenItem.tier, awakenItem.piece, awakenUpgradeLevel)
      : null;
    const awakenAlreadyDone = Boolean(awakenItem?.specialOptions && awakenItem.specialOptions.length > 0);
    const awakenUpgradeOk = Boolean(awakenItem && awakenUpgradeLevel >= AWAKEN_MIN_UPGRADE_LEVEL);
    const awakenHasKey = (inventory.ancientKeys ?? 0) >= 1;
    const awakenHasGold = (inventory.gold ?? 0) >= AWAKEN_GOLD_COST;
    const canAwakenSelected = Boolean(
      awakenItem && awakenUpgradeOk && !awakenAlreadyDone && awakenHasKey && awakenHasGold && onAwakenGear,
    );
    const formatRangeText = (r: AwakenOptionRange): string => {
      const unit =
        r.stat === 'crit_rate' ||
        r.stat === 'crit_dmg' ||
        r.stat === 'skill_dmg' ||
        r.stat === 'lifesteal' ||
        r.stat === 'skill_cd_pct' ||
        r.stat === 'atk_pct' ||
        r.stat === 'def_pct'
          ? '%'
          : r.stat === 'transform_duration_sec' || r.stat === 'transform_cd_sec'
            ? 's'
            : '';
      const lo = Number(r.min.toFixed(r.decimals));
      const hi = Number(r.max.toFixed(r.decimals));
      return `${getAwakenOptionMetaLabel(r.stat)}: +${lo}${unit} ~ +${hi}${unit}`;
    };

    const scheduleFeedbackClear = () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      feedbackTimerRef.current = window.setTimeout(() => {
        setExtractFeedback(null);
        setUpgradeFeedback(null);
        setAwakenFeedback(null);
        feedbackTimerRef.current = null;
      }, 3200);
    };

    const handleExtract = (kind: UpgradeStoneType, qty = 1) => {
      const res = onExtractStones(kind, qty);
      setUpgradeFeedback(null);
      setAwakenFeedback(null);
      setExtractFeedback({ ok: res.ok && res.succeeded > 0, text: res.message });
      scheduleFeedbackClear();
    };

    const executeUpgradeRoll = () => {
      if (!insertedItem || isMaxUpgrade || isUpgrading || selectedStoneCount <= 0) return;
      const targetTier = insertedItem.tier;
      const targetPiece = insertedItem.piece;
      const targetId = inventory.gearItems ? insertedItem.id : undefined;
      const targetStone = selectedStone;
      const reqProtect = activeProtect;
      const reqBonus = activeBonusScrolls;
      setConfirmUpgradeScroll(false);
      setIsUpgrading(true);
      setUpgradeResultFx(null);
      setExtractFeedback(null);
      setAwakenFeedback(null);
      setUpgradeFeedback(null);
      if (upgradeAnimTimerRef.current !== null) {
        window.clearTimeout(upgradeAnimTimerRef.current);
      }
      if (upgradeFxTimerRef.current !== null) {
        window.clearTimeout(upgradeFxTimerRef.current);
      }
      upgradeAnimTimerRef.current = window.setTimeout(() => {
        upgradeAnimTimerRef.current = null;
        const res = onUpgradeGear(targetTier, targetPiece, targetStone, targetId, {
          bonusChanceScrolls: reqBonus,
          useProtectScroll: reqProtect,
        });
        const succeeded = Boolean(res.ok && res.outcome === 'success');
        const destroyed = Boolean(res.destroyed);
        setIsUpgrading(false);
        setUpgradeResultFx(destroyed ? 'destroyed' : succeeded ? 'success' : 'fail');
        upgradeFxTimerRef.current = window.setTimeout(() => {
          setUpgradeResultFx(null);
          upgradeFxTimerRef.current = null;
        }, 1600);
        setUpgradeFeedback({
          ok: succeeded,
          text: res.message,
        });
        if (reqProtect && ownedProtectScrolls - 1 <= 0) setUseProtectScroll(false);
        if (reqBonus > 0) setBonusChanceScrolls((prev) => Math.max(0, prev - reqBonus));
        scheduleFeedbackClear();
        if (res.destroyed) {
          if (!res.gearUid) {
            setInsertedSlot(null);
          }
        } else if (res.gearUid && res.gearUid !== targetId) {
          setInsertedSlot({
            id: res.gearUid,
            tier: targetTier,
            piece: targetPiece,
          });
        }
      }, 1200);
    };

    const handleUpgrade = () => {
      if (!insertedItem || isMaxUpgrade || isUpgrading || selectedStoneCount <= 0) return;
      if (activeProtect || activeBonusScrolls > 0) {
        setConfirmUpgradeScroll(true);
        return;
      }
      executeUpgradeRoll();
    };

    const handleAwaken = () => {
      if (!awakenItem || !onAwakenGear || !canAwakenSelected) return;
      const res = onAwakenGear(
        awakenItem.tier,
        awakenItem.piece,
        inventory.gearItems ? awakenItem.id : undefined,
      );
      setExtractFeedback(null);
      setUpgradeFeedback(null);
      setAwakenFeedback({ ok: res.ok, text: res.message });
      if (res.ok && res.options) {
        setAwakenResultOptions(res.options);
      }
      if (res.gearUid && res.gearUid !== awakenItem.id) {
        setAwakenSlot({
          id: res.gearUid,
          tier: awakenItem.tier,
          piece: awakenItem.piece,
        });
      }
      scheduleFeedbackClear();
    };

    const activeFeedback =
      view === 'extract'
        ? extractFeedback
        : view === 'upgrade'
          ? upgradeFeedback
          : view === 'awaken'
            ? awakenFeedback
            : null;

    const modalTitle =
      view === 'menu'
        ? pickText(lang, 'ช่างตีเหล็กแห่งหมู่บ้าน', 'Village Blacksmith')
        : view === 'extract'
          ? pickText(lang, 'สกัดหินตีบวกคริสตั้น', 'Extract Crystal Stones')
          : view === 'awaken'
            ? pickText(lang, `ไขพลังอุปกรณ์ (+${AWAKEN_MIN_UPGRADE_LEVEL}+ ทุกชุด)`, `Awaken Gear (+${AWAKEN_MIN_UPGRADE_LEVEL}+)`)
            : view === 'options_guide'
              ? pickText(lang, 'รายละเอียดออฟชั่นพิเศษแยกตามส่วน & เลเวล', 'Special Options Guide')
              : pickText(lang, 'อัพเกรดอุปกรณ์ & กระเป๋า', 'Upgrade Gear & Bag');

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-2.5 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="blacksmith-heading"
      >
        {activeFeedback && (
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-none fixed left-1/2 top-[clamp(14px,3.5dvh,32px)] z-50 max-w-[min(92vw,520px)] -translate-x-1/2 rounded-lg border px-4 py-2 text-center text-xs font-extrabold shadow-[0_12px_30px_rgba(0,0,0,0.85)] ${
              activeFeedback.ok
                ? 'border-emerald-300/80 bg-emerald-950/95 text-emerald-100'
                : 'border-rose-400/80 bg-rose-950/95 text-rose-100'
            }`}
          >
            {activeFeedback.text}
          </div>
        )}
        <div
          className={
            view === 'upgrade' || view === 'awaken'
              ? 'w-[min(97vw,960px)] max-h-[95dvh]'
              : view === 'options_guide'
                ? 'w-[min(96vw,900px)] max-h-[94dvh]'
                : 'w-[min(94vw,560px)] max-h-[92dvh]'
          }
          onPointerDown={(e) => e.stopPropagation()}
        >
          <OrnateModalFrame
            title={modalTitle}
            headingId="blacksmith-heading"
            onClose={onClose}
            bodyClassName={
              view === 'upgrade' || view === 'awaken'
                ? 'h-[min(78dvh,590px)] !overflow-hidden flex flex-col'
                : 'max-h-[76dvh] overflow-y-auto'
            }
          >
            <div
              className={
                view === 'upgrade' || view === 'awaken'
                  ? 'flex min-h-0 flex-1 flex-col gap-1.5 px-1.5 py-1 text-xs text-amber-100'
                  : 'space-y-3 px-2 py-2 text-xs text-amber-100'
              }
            >
              {/* Shared Resource Header */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-stone-950/88 ${
                  view === 'upgrade' || view === 'awaken' ? 'shrink-0 px-2.5 py-1' : 'px-3 py-2'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1.5">
                    <div className={`${view === 'upgrade' || view === 'awaken' ? 'h-5 w-5' : 'h-7 w-7'} shrink-0 overflow-hidden rounded p-0.5`}>
                      <BagItemIcon itemId="crystal_seal" className="h-full w-full" />
                    </div>
                    <div className={view === 'upgrade' || view === 'awaken' ? 'flex items-baseline gap-1.5' : ''}>
                      <div className="text-[10px] text-sky-200/80">ผนึกคริสตั้น</div>
                      <div className="font-display text-xs font-black tabular-nums text-sky-300 sm:text-sm">
                        {inventory.crystalSeals.toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 border-l border-amber-500/20 pl-2.5">
                    <div className={`${view === 'upgrade' || view === 'awaken' ? 'h-5 w-5' : 'h-7 w-7'} shrink-0 overflow-hidden rounded p-0.5`}>
                      <BagItemIcon itemId="ancient_key" className="h-full w-full" />
                    </div>
                    <div className={view === 'upgrade' || view === 'awaken' ? 'flex items-baseline gap-1.5' : ''}>
                      <div className="text-[10px] text-amber-200/80">กุญแจไขพลัง</div>
                      <div className="font-display text-xs font-black tabular-nums text-amber-300 sm:text-sm">
                        {(inventory.ancientKeys ?? 0).toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div className={`border-l border-amber-500/20 pl-2.5 ${view === 'upgrade' || view === 'awaken' ? 'flex items-baseline gap-1.5' : 'flex flex-col'}`}>
                    <span className="text-[10px] text-yellow-200/80">ทองคำ</span>
                    <span className={`font-display text-xs font-black tabular-nums sm:text-sm ${getGoldTextColorClass(inventory.gold ?? 0, 'text-yellow-300')}`}>
                      {(inventory.gold ?? 0).toLocaleString()} G
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold tabular-nums">
                  <span className="inline-flex items-center gap-1 rounded border border-slate-400/35 bg-stone-900/90 px-1.5 py-0.5 text-slate-200">
                    <span className="h-3.5 w-3.5 shrink-0 overflow-hidden">
                      <BagItemIcon itemId="upgrade_stone_normal" className="h-full w-full" />
                    </span>
                    ธรรมดา: {inventory.upgradeStonesNormal}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-purple-400/40 bg-stone-900/90 px-1.5 py-0.5 text-purple-200">
                    <span className="h-3.5 w-3.5 shrink-0 overflow-hidden">
                      <BagItemIcon itemId="upgrade_stone_high" className="h-full w-full" />
                    </span>
                    ระดับสูง: {inventory.upgradeStonesHigh}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-amber-300/50 bg-stone-900/90 px-1.5 py-0.5 text-amber-200">
                    <span className="h-3.5 w-3.5 shrink-0 overflow-hidden">
                      <BagItemIcon itemId="upgrade_stone_super" className="h-full w-full" />
                    </span>
                    ซุปเปอร์: {inventory.upgradeStonesSuper}
                  </span>
                </div>
              </div>

              {/* MAIN MENU (2 Menus + Close stacked below) */}
              {view === 'menu' && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-amber-500/30 bg-stone-950/80 p-3 text-center">
                    <Hammer className="mx-auto mb-1.5 h-8 w-8 text-amber-300" aria-hidden="true" />
                    <div className="font-display text-sm font-black text-amber-200">
                      ยินดีต้อนรับสู่โรงตีเหล็กอัศวิน
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-amber-100/80">
                      นำแร่ <strong className="text-sky-300">ผนึกคริสตั้น</strong> มาสกัดเป็นหินตีบวก หรือหลอมเสริมพลังอาวุธและชุดเกราะสูงสุดถึง{' '}
                      <strong className="text-amber-300">+15</strong>
                    </p>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setExtractFeedback(null);
                        setView('extract');
                      }}
                      className="flex min-h-[72px] w-full items-center justify-between gap-3 rounded-xl border border-sky-400/50 bg-gradient-to-r from-[#131820]/95 via-[#182230]/95 to-[#131820]/95 px-4 py-3.5 text-left text-amber-100 shadow-[inset_0_1px_0_rgba(125,211,252,0.22),0_6px_16px_rgba(0,0,0,0.62)] transition-all hover:border-sky-300/85 hover:brightness-110 active:scale-[0.995]"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-sky-300/55 bg-stone-950/90 p-1 shadow-inner">
                          <BagItemIcon itemId="crystal_seal" className="h-full w-full" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-sm font-extrabold leading-snug text-sky-200">
                            1. สกัดหินตีบวก
                          </div>
                          <div className="mt-1 text-[11px] leading-relaxed text-amber-100/85">
                            ใช้ผนึกคริสตั้นสกัดหินธรรมดา (100 · 95%) · ระดับสูง (5,000) · ซุปเปอร์ (10,000)
                          </div>
                        </div>
                      </div>
                      <Sparkles className="h-5 w-5 shrink-0 text-sky-300" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setUpgradeFeedback(null);
                        setView('upgrade');
                      }}
                      className="flex min-h-[72px] w-full items-center justify-between gap-3 rounded-xl border border-amber-300/75 bg-gradient-to-r from-[#241a0d]/95 via-[#33220f]/95 to-[#241a0d]/95 px-4 py-3.5 text-left text-amber-100 shadow-[inset_0_1px_0_rgba(251,191,36,0.3),0_0_16px_rgba(251,191,36,0.16),0_6px_16px_rgba(0,0,0,0.62)] transition-all hover:border-amber-200 hover:brightness-110 active:scale-[0.995]"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-amber-300/65 bg-stone-950/90 p-1 shadow-inner">
                          <BagItemIcon itemId="upgrade_stone_super" className="h-full w-full" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-sm font-extrabold leading-snug text-amber-200">
                            2. อัพเกรดไอเทม (+1 ถึง +15)
                          </div>
                          <div className="mt-1 text-[11px] leading-relaxed text-amber-100/85">
                            เปิดกระเป๋าคู่แท่นตีบวก เลือกใส่อุปกรณ์เพื่อเสริมพลังและปลดล็อกออร่า +6/+8/+13/+15
                          </div>
                        </div>
                      </div>
                      <Flame className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAwakenFeedback(null);
                        setAwakenResultOptions(null);
                        setView('awaken');
                      }}
                      className="flex min-h-[72px] w-full items-center justify-between gap-3 rounded-xl border border-rose-400/50 bg-gradient-to-r from-[#211216]/95 via-[#2e171e]/95 to-[#211216]/95 px-4 py-3.5 text-left text-amber-100 shadow-[inset_0_1px_0_rgba(251,113,133,0.22),0_6px_16px_rgba(0,0,0,0.62)] transition-all hover:border-rose-300/85 hover:brightness-110 active:scale-[0.995]"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-rose-300/60 bg-stone-950/90 p-1 shadow-inner">
                          <BagItemIcon itemId="ancient_key" className="h-full w-full" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-sm font-extrabold leading-snug text-rose-200">
                            3. ไขพลังอุปกรณ์ (+{AWAKEN_MIN_UPGRADE_LEVEL}+ ทุกอุปกรณ์)
                          </div>
                          <div className="mt-1 text-[11px] leading-relaxed text-amber-100/85">
                            ใช้กุญแจไขพลัง 1 ดอก + {AWAKEN_GOLD_COST.toLocaleString()} G สุ่มออฟชั่น 1–4 แถว (1 ชิ้นไขได้ 1 ครั้ง)
                          </div>
                        </div>
                      </div>
                      <KeyRound className="h-5 w-5 shrink-0 text-rose-300" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setView('options_guide');
                      }}
                      className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-xl border border-emerald-400/45 bg-gradient-to-r from-[#0e1d19]/95 via-[#132922]/95 to-[#0e1d19]/95 px-4 py-3 text-left text-amber-100 shadow-[inset_0_1px_0_rgba(110,231,183,0.22),0_6px_16px_rgba(0,0,0,0.62)] transition-all hover:border-emerald-300/85 hover:brightness-110 active:scale-[0.995]"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-300/55 bg-stone-950/90 text-emerald-300 shadow-inner">
                          <Sparkles className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-sm font-extrabold leading-snug text-emerald-200">
                            4. ดูรายละเอียดออฟชั่นไอเทม (แยกส่วน · ตามระดับเลเวล)
                          </div>
                          <div className="mt-0.5 text-[11px] leading-relaxed text-amber-100/80">
                            ตรวจสอบค่าพลังและออฟชั่นสุ่มได้ของส่วนหัว แขน เสื้อ ขา แหวน สร้อย และอาวุธ ทุกระดับ Lv.1–50
                          </div>
                        </div>
                      </div>
                      <Sparkles className="h-5 w-5 shrink-0 text-emerald-300" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={onClose}
                      className="knight-btn knight-ornate-btn mt-1 flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-extrabold text-amber-100/90 hover:text-amber-50"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      <span>ปิดหน้าต่าง</span>
                    </button>
                  </div>
                </div>
              )}

              {/* MENU 4: DETAILED SLOT & LEVEL OPTION TABLE */}
              {view === 'options_guide' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-400/35 bg-stone-950/85 px-3 py-2">
                    <span className="font-display text-xs font-extrabold text-emerald-200">
                      เลือกระดับเซ็ตไอเทมเพื่อดูช่วงออฟชั่นที่สุ่มได้:
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {ARMOR_SET_ORDER.map((t) => {
                        const def = ARMOR_SET_DEFS[t];
                        const active = guideTier === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setGuideTier(t)}
                            className={`rounded border px-2 py-1 text-[10.5px] font-extrabold transition-all ${
                              active
                                ? 'border-amber-300 bg-amber-500/25 text-amber-100 shadow'
                                : 'border-stone-700 bg-stone-900/80 text-amber-200/75 hover:border-amber-500/50'
                            }`}
                          >
                            {def.shortName} (Lv.{def.requiredLevel}+)
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {(
                      [
                        { piece: 'helm' as GearPieceSlot, title: 'ส่วนหัว (หมวก)', desc: 'คริเรท · คริดาเมจ · ลดคูลดาวน์สกิล' },
                        { piece: 'arms' as GearPieceSlot, title: 'ส่วนแขน (ปลอกแขน/ถุงมือ)', desc: 'พลังโจมตีกายภาพ/เวทย์ · แม่นยำ · ดูดเลือด' },
                        { piece: 'armor' as GearPieceSlot, title: 'ส่วนเสื้อ (เกราะลำตัว)', desc: 'ป้องกัน · เลือด · ลดคูลดาวน์สกิล' },
                        { piece: 'boots' as GearPieceSlot, title: 'ส่วนขา (รองเท้า/สนับแข้ง)', desc: 'ป้องกัน · เลือด · หลบหลีก' },
                        { piece: 'ring' as GearPieceSlot, title: 'ส่วนแหวน', desc: 'คริเรท · คริดาเมจ · ลดคูลดาวน์ · เวลาร่างแปลง · โจมตีร่างแปลง' },
                        { piece: 'neck' as GearPieceSlot, title: 'ส่วนสร้อย', desc: 'ดูดเลือด · พลังโจมตีกายภาพ/เวทย์ · ลดคูลดาวน์สกิล · ดาเมจสกิล' },
                        { piece: 'sword' as GearPieceSlot, title: 'อาวุธ (ดาบ/ธนู/คฑา/กริช)', desc: 'พลังโจมตีกายภาพ/เวทย์ · คริเรท · คริดาเมจ · ดาเมจสกิล' },
                      ] as const
                    ).map((entry) => {
                      const ranges = getAwakenOptionRangesForGear(entry.piece, guideTier);
                      return (
                        <div
                          key={entry.piece}
                          className="rounded-lg border border-amber-500/30 bg-stone-950/88 p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 pb-1">
                            <span className="font-display text-xs font-black text-amber-200">
                              {entry.title}
                            </span>
                            <span
                              className="text-[10px] font-extrabold"
                              style={{ color: ARMOR_SET_DEFS[guideTier].accentColor }}
                            >
                              {ARMOR_SET_DEFS[guideTier].shortName}
                            </span>
                          </div>
                          <div className="mt-1 text-[10px] text-amber-100/70">{entry.desc}</div>
                          <ul className="mt-1.5 space-y-1 text-[10.5px] font-bold text-sky-200">
                            {ranges.map((r) => (
                              <li key={r.stat} className="flex items-center gap-1.5">
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                                <span>{formatRangeText(r)}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-col gap-1.5 pt-1 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => setView('menu')}
                      className="knight-btn knight-ornate-btn flex flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-extrabold text-amber-100"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>กลับเมนูช่างตีเหล็ก</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('awaken')}
                      className="knight-btn knight-ornate-btn knight-ornate-btn-active flex flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-extrabold text-amber-50"
                    >
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>ไปหน้าไขพลังอุปกรณ์</span>
                    </button>
                  </div>
                </div>
              )}

              {/* MENU 1: EXTRACT STONES */}
              {view === 'extract' && (
                <div className="space-y-2.5">

                  {/* Normal Stone: 50 Crystal Seals -> 1 Normal Stone (guaranteed) */}
                  <div className="rounded-lg border border-slate-400/45 bg-stone-950/85 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded border border-slate-400/45 bg-stone-900 p-1">
                          <BagItemIcon itemId="upgrade_stone_normal" className="h-full w-full" />
                        </div>
                        <div>
                          <div className="font-display text-sm font-extrabold text-slate-100">
                            แลกหินตีบวกธรรมดา
                          </div>
                          <div className="text-[11px] text-amber-100/80">
                            ใช้ <strong className="text-sky-300">50 ผนึกคริสตั้น / 1 เม็ด</strong> · ได้รับ{' '}
                            <strong className="text-emerald-300">การันตี 100%</strong>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={inventory.crystalSeals < 50}
                          onClick={() => handleExtract('normal', 1)}
                          className="knight-btn knight-ornate-btn min-w-fit whitespace-nowrap rounded px-3.5 py-2 text-[11px] font-extrabold text-sky-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          แลก 1 เม็ด (50)
                        </button>
                        <button
                          type="button"
                          disabled={inventory.crystalSeals < 500}
                          onClick={() => handleExtract('normal', 10)}
                          className="knight-btn knight-ornate-btn knight-ornate-btn-active min-w-fit whitespace-nowrap rounded px-3.5 py-2 text-[11px] font-extrabold text-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          แลก 10 เม็ด (500)
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* High Stone: 15 Normal Stones -> 1 High Stone */}
                  <div className="rounded-lg border border-purple-400/50 bg-stone-950/85 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded border border-purple-400/55 bg-stone-900 p-1">
                          <BagItemIcon itemId="upgrade_stone_high" className="h-full w-full" />
                        </div>
                        <div>
                          <div className="font-display text-sm font-extrabold text-purple-200">
                            แลกหินสกัดระดับสูง
                          </div>
                          <div className="text-[11px] text-amber-100/80">
                            ใช้ <strong className="text-sky-300">หินตีบวกธรรมดา 15 เม็ด</strong> (มี {inventory.upgradeStonesNormal} เม็ด) ·{' '}
                            <strong className="text-purple-200">เพิ่มโอกาสตีบวกสำเร็จ +30% จากหินธรรมดา</strong>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={inventory.upgradeStonesNormal < 15}
                        onClick={() => handleExtract('high', 1)}
                        className="knight-btn knight-ornate-btn min-w-fit shrink-0 whitespace-nowrap rounded px-4 py-2 text-[11px] font-extrabold text-purple-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        แลก 1 เม็ด (15 ก้อน)
                      </button>
                    </div>
                  </div>

                  {/* Info note: Super stone drops only from bosses at 0.01% */}
                  <div className="rounded-lg border border-amber-400/35 bg-stone-950/75 px-3 py-2 text-[11px] text-amber-200/85">
                    หินซุปเปอร์ (ตีติด 100%) ปิดระบบแลกเปลี่ยนแล้ว — หาได้จากการดรอปของบอสแมพและบอสดันเจี้ยนเท่านั้น (โอกาส 0.01%)
                  </div>

                  {/* Bottom stacked navigation */}
                  <div className="flex flex-col gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setView('menu')}
                      className="knight-btn knight-ornate-btn flex min-w-fit w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-extrabold text-amber-100"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>กลับเมนูช่างตีเหล็ก</span>
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="knight-btn knight-ornate-btn flex min-w-fit w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-extrabold text-amber-100/85"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>ปิด</span>
                    </button>
                  </div>
                </div>
              )}

              {/* MENU 2: SIDE-BY-SIDE BAG + UPGRADE UI */}
              {view === 'upgrade' && (
                <div className="grid min-h-0 flex-1 grid-cols-12 gap-2 overflow-hidden">
                  {/* LEFT PANEL: BAG EQUIPMENT LIST */}
                  <div className="col-span-5 flex min-h-0 flex-col rounded-lg border border-amber-500/35 bg-stone-950/88 p-2">
                    <div className="mb-1.5 flex shrink-0 items-center justify-between gap-1 border-b border-amber-500/20 pb-1">
                      <span className="flex min-w-0 items-center gap-1 font-display text-[11px] font-extrabold text-amber-200">
                        <img
                          src={resolveAssetUrl('/ui/menu-bag.webp')}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-3.5 w-3.5 shrink-0 object-contain"
                          draggable={false}
                        />
                        <span className="truncate">อุปกรณ์ ({equipCandidates.length})</span>
                      </span>
                      <span className="hidden shrink-0 text-[9.5px] text-amber-200/70 sm:inline">แตะเพื่อเลือก</span>
                    </div>

                    <div className="grid min-h-0 flex-1 content-start grid-cols-2 gap-1.5 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-3">
                      {equipCandidates.map((item) => {
                        const isInserted = insertedItem?.id === item.id;
                        const setDef = ARMOR_SET_DEFS[item.tier];
                        const hiRarity = getHighestSpecialOptionRarity(item.specialOptions);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setInsertedSlot({
                                id: item.id,
                                tier: item.tier,
                                piece: item.piece,
                              });
                              setUpgradeFeedback(null);
                            }}
                            className={`relative flex flex-col items-center rounded-md border p-1 text-center transition-all ${
                              isInserted
                                ? 'border-amber-300 bg-amber-900/55 ring-2 ring-amber-300/70'
                                : 'border-amber-500/25 bg-stone-900/80 hover:border-amber-300/60 hover:bg-stone-800/85'
                            }`}
                          >
                            {item.equipped && (
                              <span className="absolute left-0.5 top-0.5 rounded bg-emerald-950/95 px-1 text-[8px] font-extrabold text-emerald-300">
                                ใส่
                              </span>
                            )}
                            {item.upgradeLevel > 0 && (
                              <span className="absolute right-0.5 top-0.5 rounded bg-amber-400 px-1 text-[8.5px] font-black text-stone-950">
                                +{item.upgradeLevel}
                              </span>
                            )}
                            {hiRarity && (
                              <span
                                className="pointer-events-none absolute bottom-1 left-1 h-1.5 w-1.5 rounded-full"
                                style={{
                                  backgroundColor: SPECIAL_OPTION_RARITY_META[hiRarity].colorHex,
                                  boxShadow: `0 0 6px ${SPECIAL_OPTION_RARITY_META[hiRarity].colorHex}`,
                                }}
                                title="มีออฟชั่นพิเศษ"
                              />
                            )}
                            <div className="mt-2 h-8 w-8 overflow-hidden rounded p-0.5 sm:h-9 sm:w-9">
                              <BagItemIcon
                                itemId={makeGearPieceItemId(item.tier, item.piece)}
                                equippedSet={item.tier}
                                characterClass={characterClass}
                                className="h-full w-full"
                              />
                            </div>
                            <div className="mt-0.5 w-full truncate text-[9.5px] font-extrabold text-amber-100">
                              {PIECE_SLOT_LABEL_TH[item.piece]}
                            </div>
                            <div
                              className="w-full truncate text-[8.5px] font-bold"
                              style={{ color: setDef.accentColor }}
                            >
                              {setDef.shortName} (x{item.count})
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* RIGHT PANEL: FIT-TO-VIEWPORT UPGRADE ANVIL + ALWAYS-ACCESSIBLE CONTROLS */}
                  <div className="col-span-7 flex min-h-0 flex-col justify-between gap-1.5 overflow-hidden rounded-lg border border-amber-400/45 bg-stone-950/90 p-2">
                    <div className="flex shrink-0 items-center justify-between border-b border-amber-500/20 pb-1">
                      <span className="flex items-center gap-1.5 font-display text-[11px] font-extrabold text-amber-200">
                        <Hammer className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                        <span>{pickText(lang, 'แท่นอัพเกรดไอเทม', 'Upgrade Anvil')}</span>
                      </span>
                      {insertedItem && (
                        <button
                          type="button"
                          onClick={() => setInsertedSlot(null)}
                          className="rounded border border-stone-600 bg-stone-900 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-200/80 hover:border-amber-400/60 hover:text-amber-100"
                        >
                          {pickText(lang, 'นำออก', 'Remove')}
                        </button>
                      )}
                    </div>

                    <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
                      {/* Fixed-Minimum-Height Forge Slot (never clips internal stats/badges) */}
                      {!insertedItem ? (
                        <div className="flex min-h-[104px] shrink-0 flex-col items-center justify-center rounded-lg border-2 border-dashed border-amber-500/35 bg-stone-900/55 px-2.5 py-2 text-center">
                          <Swords className="mb-1 h-5 w-5 text-amber-400/55" aria-hidden="true" />
                          <div className="text-[11px] font-extrabold text-amber-200">
                            {pickText(lang, 'ยังไม่ได้ใส่อุปกรณ์ในช่องอัพเกรด', 'No item placed in the forge slot')}
                          </div>
                          <div className="text-[9.5px] text-amber-100/70">
                            {pickText(lang, 'แตะเลือกอุปกรณ์จากรายการด้านซ้ายก่อนกดอัพเกรด', 'Select an item on the left to upgrade')}
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`relative flex min-h-[104px] shrink-0 flex-col justify-start gap-1 rounded-lg border p-2 transition-colors duration-200 ${
                            isUpgrading
                              ? 'border-amber-300 bg-amber-950/45 shadow-[0_0_28px_rgba(251,191,36,0.55)] ring-2 ring-amber-300/80'
                              : upgradeResultFx === 'success'
                                ? 'upgrade-fx-success border-emerald-400 bg-emerald-950/60 shadow-[0_0_32px_rgba(34,197,94,0.8)] ring-2 ring-emerald-300'
                                : upgradeResultFx === 'destroyed'
                                  ? 'upgrade-fx-destroyed border-orange-500 bg-stone-950 shadow-[0_0_34px_rgba(249,115,22,0.8)] ring-2 ring-orange-400'
                                  : upgradeResultFx === 'fail'
                                    ? 'upgrade-fx-fail border-red-500 bg-red-950/60 shadow-[0_0_32px_rgba(239,68,68,0.8)] ring-2 ring-red-400'
                                    : 'border-amber-400/40 bg-stone-900/80'
                          }`}
                        >
                          {isUpgrading && (
                            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-amber-500/15 backdrop-blur-[1px]">
                              <div className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_center,rgba(253,224,71,0.45)_0%,rgba(251,191,36,0.12)_50%,transparent_78%)]" />
                              <Hammer className="relative z-10 h-7 w-7 animate-bounce text-amber-200 drop-shadow-[0_0_12px_rgba(253,224,71,0.95)]" aria-hidden="true" />
                              <span className="relative z-10 mt-0.5 text-[11px] font-black tracking-wide text-amber-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                                {pickText(lang, 'กำลังตีบวก...', 'Forging...')}
                              </span>
                            </div>
                          )}
                          {!isUpgrading && upgradeResultFx === 'success' && (
                            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-emerald-500/20">
                              <div className="upgrade-fx-success-ring absolute h-20 w-20 rounded-full border-4 border-emerald-300/90" />
                              <div className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_center,rgba(74,222,128,0.6)_0%,rgba(34,197,94,0.18)_52%,transparent_80%)]" />
                              <span className="relative z-10 flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-950/95 px-3.5 py-1 text-xs font-black tracking-wide text-emerald-200 shadow-[0_0_20px_rgba(34,197,94,0.95)]">
                                <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                                {pickText(lang, 'ตีบวกติด!', 'Success!')}
                              </span>
                            </div>
                          )}
                          {!isUpgrading && upgradeResultFx === 'fail' && (
                            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-red-500/22">
                              <div className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_center,rgba(248,113,113,0.58)_0%,rgba(239,68,68,0.18)_52%,transparent_80%)]" />
                              <span className="relative z-10 rounded-full border border-red-300 bg-red-950/95 px-3.5 py-1 text-xs font-black tracking-wide text-red-200 shadow-[0_0_20px_rgba(239,68,68,0.95)]">
                                {pickText(lang, 'ล้มเหลว!', 'Failed!')}
                              </span>
                            </div>
                          )}
                          {!isUpgrading && upgradeResultFx === 'destroyed' && (
                            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/55">
                              <div className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_center,rgba(251,146,60,0.5)_0%,rgba(127,29,29,0.45)_50%,transparent_82%)]" />
                              <span className="relative z-10 flex items-center gap-1 rounded-full border border-orange-300 bg-stone-950/95 px-3.5 py-1 text-xs font-black tracking-wide text-orange-200 shadow-[0_0_22px_rgba(249,115,22,0.95)]">
                                <Flame className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
                                {pickText(lang, 'สูญหาย!', 'Destroyed!')}
                              </span>
                            </div>
                          )}
                          <div className="flex items-start gap-2">
                            <div
                              className={`relative h-11 w-11 shrink-0 overflow-hidden rounded-md border bg-stone-950 p-1 transition-all duration-300 ${
                                isUpgrading
                                  ? 'scale-105 border-amber-200 shadow-[0_0_18px_rgba(253,224,71,0.85)]'
                                  : upgradeResultFx === 'success'
                                    ? 'scale-105 border-emerald-300 shadow-[0_0_18px_rgba(34,197,94,0.9)]'
                                    : upgradeResultFx === 'destroyed'
                                      ? 'scale-90 border-orange-400 opacity-75 shadow-[0_0_18px_rgba(249,115,22,0.9)]'
                                      : upgradeResultFx === 'fail'
                                        ? 'scale-95 border-red-400 shadow-[0_0_18px_rgba(239,68,68,0.9)]'
                                        : 'border-amber-300/60'
                              }`}
                            >
                              <BagItemIcon
                                itemId={makeGearPieceItemId(insertedItem.tier, insertedItem.piece)}
                                equippedSet={insertedItem.tier}
                                characterClass={characterClass}
                                className="h-full w-full"
                              />
                              <span className="absolute right-0 top-0 rounded-bl bg-amber-400 px-1 text-[9.5px] font-black text-stone-950">
                                +{currentUpgLv}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-display text-xs font-black text-amber-200">
                                {insertedItem.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                                <span style={{ color: ARMOR_SET_DEFS[insertedItem.tier].accentColor }}>
                                  {ARMOR_SET_DEFS[insertedItem.tier].nameTh}
                                </span>
                                <span className="text-sky-300">
                                  {isMaxUpgrade
                                    ? `ระดับสูงสุด +${MAX_UPGRADE_LEVEL}`
                                    : `+${currentUpgLv} → +${nextUpgLv}`}
                                </span>
                              </div>
                                {insertedBreakdown && (
                                  <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] font-semibold tabular-nums text-amber-100/85">
                                    {insertedBreakdown.baseAtkPct > 0 && (
                                      <span>พลังโจมตีพื้นฐาน +{insertedBreakdown.baseAtkPct}%</span>
                                    )}
                                    {insertedBreakdown.totalAtk > 0 && (
                                      <span>ATK +{insertedBreakdown.totalAtk}</span>
                                    )}
                                    {insertedBreakdown.totalHp > 0 && (
                                      <span>HP +{insertedBreakdown.totalHp}</span>
                                    )}
                                    {insertedBreakdown.totalDef > 0 && (
                                      <span>DEF +{insertedBreakdown.totalDef}</span>
                                    )}
                                    {insertedBreakdown.totalCritPct > 0 && (
                                      <span>CRIT +{insertedBreakdown.totalCritPct}%</span>
                                    )}
                                    {insertedBreakdown.totalAccuracy > 0 && (
                                      <span>แม่นยำ +{insertedBreakdown.totalAccuracy}</span>
                                    )}
                                    {insertedBreakdown.totalDodge > 0 && (
                                      <span>หลบหลีก +{insertedBreakdown.totalDodge}</span>
                                    )}
                                  </div>
                                )}
                                {currentStatBonus && (
                                  <div className="mt-1 flex flex-wrap gap-2 text-[10px] tabular-nums text-emerald-300">
                                      {nextStatBonus ? (
                                        <>
                                          {nextStatBonus.atk > 0 && (
                                            <span>
                                              {insertedItem.piece === 'orb' ? 'MATK' : insertedItem.piece === 'ring' || insertedItem.piece === 'neck' ? 'ATK' : 'PATK'} +{currentStatBonus.atk} → +{nextStatBonus.atk}
                                            </span>
                                          )}
                                          {nextStatBonus.def > 0 && (
                                            <span>
                                              DEF +{currentStatBonus.def} → +{nextStatBonus.def}
                                            </span>
                                          )}
                                          {nextStatBonus.hp > 0 && (
                                            <span>
                                              HP +{currentStatBonus.hp} → +{nextStatBonus.hp}
                                            </span>
                                          )}
                                          {nextStatBonus.crit > 0 && (
                                            <span className="text-rose-300">
                                              CRIT +{(currentStatBonus.crit * 100).toFixed(1)}% → +{(nextStatBonus.crit * 100).toFixed(1)}%
                                            </span>
                                          )}
                                        </>
                                      ) : (
                                        <span>
                                          โบนัสตีบวกปัจจุบัน: {insertedItem.piece === 'orb' ? 'MATK' : insertedItem.piece === 'ring' || insertedItem.piece === 'neck' ? 'ATK' : 'PATK'} +{currentStatBonus.atk} · DEF +{currentStatBonus.def} · HP +{currentStatBonus.hp}
                                          {currentStatBonus.crit > 0
                                            ? ` · CRIT +${(currentStatBonus.crit * 100).toFixed(1)}%`
                                            : ''}
                                        </span>
                                      )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {insertedItem.specialOptions && insertedItem.specialOptions.length > 0 ? (
                              <div className="space-y-1 rounded border border-amber-400/30 bg-stone-950/80 px-2 py-1.5">
                                <div className="text-[9.5px] font-extrabold text-amber-200/90">
                                  ออฟชั่นพิเศษของไอเทม ({insertedItem.specialOptions.length} แถว):
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {insertedItem.specialOptions.map((opt, idx) => {
                                    const meta = SPECIAL_OPTION_RARITY_META[opt.rarity];
                                    return (
                                      <span
                                        key={`${opt.stat}_${idx}`}
                                        className="rounded border px-1.5 py-0.5 text-[9.5px] font-extrabold"
                                        style={{
                                          color: meta.colorHex,
                                          borderColor: `${meta.colorHex}55`,
                                          backgroundColor: meta.badgeBg,
                                        }}
                                      >
                                        {formatSpecialOptionTh(opt)}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : (
                              <div className="rounded border border-stone-700/40 bg-stone-950/45 px-2 py-1 text-[9.5px] text-amber-100/70">
                                ออฟชั่นที่สามารถปลดล็อกได้เมื่อไขพลัง (+13+):{' '}
                                <span className="font-bold text-sky-200">
                                  {getAwakenOptionRangesForGear(insertedItem.piece, insertedItem.tier)
                                    .map((r) => formatRangeText(r))
                                    .join(' · ')}
                                </span>
                              </div>
                            )}

                            <div className="flex min-h-[26px] items-center">
                              {milestoneHint ? (
                                <div className="flex w-full items-center gap-1.5 truncate rounded border border-sky-400/35 bg-sky-950/55 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                                  <span className="truncate">{milestoneHint}</span>
                                </div>
                              ) : (
                                <div className="flex w-full items-center gap-1.5 truncate rounded border border-stone-700/40 bg-stone-950/45 px-2 py-0.5 text-[10px] font-semibold text-amber-200/55">
                                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300/40" aria-hidden="true" />
                                  <span className="truncate">อัพเกรดถึง +6 / +8 / +13 / +15 เพื่อปลดล็อกเอฟเฟคออร่าพิเศษ</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Stone Selector */}
                        <div className="shrink-0 space-y-1">
                          <div className="text-[10px] font-extrabold text-amber-200/85">เลือกหินสำหรับตีบวก</div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {STONE_META.map((stone) => {
                              const count =
                                stone.type === 'normal'
                                  ? inventory.upgradeStonesNormal
                                  : stone.type === 'high'
                                    ? inventory.upgradeStonesHigh
                                    : inventory.upgradeStonesSuper;
                              const active = selectedStone === stone.type;
                              return (
                                <button
                                  key={stone.type}
                                  type="button"
                                  disabled={isUpgrading}
                                  onClick={() => setSelectedStone(stone.type)}
                                  className={`flex flex-col items-center rounded-md border px-1.5 py-1 text-center transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
                                    active
                                      ? 'border-amber-300 bg-amber-900/50 ring-1 ring-amber-300'
                                      : 'border-stone-700 bg-stone-900/75 hover:border-amber-500/45'
                                  }`}
                                >
                                  <div className="h-5 w-5 overflow-hidden">
                                    <BagItemIcon itemId={stone.bagId} className="h-full w-full" />
                                  </div>
                                  <div className="mt-0.5 truncate w-full text-[9px] font-extrabold leading-tight text-amber-100">
                                    {stone.title}
                                  </div>
                                  <div className="text-[8.5px] text-amber-200/75">มี {count}</div>
                                  <div className="truncate w-full text-[8px] font-bold text-sky-300">{stone.badge}</div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Optional Utility Upgrade Scrolls (fixed min-h so switching stones never shifts layout) */}
                        <div className="shrink-0">
                          {selectedStone !== 'super' ? (
                            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                              <button
                                type="button"
                                disabled={isUpgrading || ownedProtectScrolls <= 0}
                                onClick={() => setUseProtectScroll((prev) => !prev)}
                                className={`flex min-h-[42px] items-center gap-1.5 rounded-md border px-2 py-1 text-left transition ${
                                  activeProtect
                                    ? 'border-amber-300 bg-amber-950/60 ring-1 ring-amber-300'
                                    : 'border-stone-700 bg-stone-900/75 hover:border-amber-500/45'
                                } disabled:cursor-not-allowed disabled:opacity-45`}
                              >
                                <div className="h-6 w-6 shrink-0 overflow-hidden rounded">
                                  <BagItemIcon itemId="upgrade_protect_scroll" className="h-full w-full" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[9.5px] font-extrabold text-amber-100">
                                    กันลดระดับ 100% ({activeProtect ? 'เปิดใช้' : 'ปิด'})
                                  </div>
                                  <div className="text-[8.5px] text-amber-200/75">มี {ownedProtectScrolls} ใบ</div>
                                </div>
                              </button>

                              <div className="flex min-h-[42px] items-center gap-1.5 rounded-md border border-emerald-500/35 bg-stone-900/75 px-2 py-1">
                                <div className="h-6 w-6 shrink-0 overflow-hidden rounded">
                                  <BagItemIcon itemId="upgrade_chance_scroll" className="h-full w-full" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[9.5px] font-extrabold text-emerald-100">
                                    {pickText(
                                      lang,
                                      `เพิ่มโอกาส +${activeBonusScrolls}%`,
                                      `Bonus +${activeBonusScrolls}%`,
                                    )}
                                  </div>
                                  <div className="text-[8.5px] text-emerald-200/75">
                                    {pickText(
                                      lang,
                                      `มี ${ownedChanceScrolls} ใบ (สูงสุด ${MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT})`,
                                      `Own ${ownedChanceScrolls} (Max ${MAX_UPGRADE_CHANCE_SCROLLS_PER_ATTEMPT})`,
                                    )}
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isUpgrading || activeBonusScrolls <= 0}
                                    onClick={() => setBonusChanceScrolls((prev) => Math.max(0, prev - 1))}
                                    className="h-6 w-6 rounded border border-stone-600 bg-stone-800 text-[11px] font-black text-amber-100 disabled:opacity-35"
                                  >
                                    -
                                  </button>
                                  <span className="w-5 text-center text-[10.5px] font-black tabular-nums text-emerald-200">
                                    {activeBonusScrolls}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isUpgrading || activeBonusScrolls >= maxUsableChanceScrolls || successRatePct >= 100}
                                    onClick={() =>
                                      setBonusChanceScrolls((prev) => Math.min(maxUsableChanceScrolls, prev + 1))
                                    }
                                    className="h-6 w-6 rounded border border-emerald-500/60 bg-emerald-900/70 text-[11px] font-black text-emerald-100 disabled:opacity-35"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="flex min-h-[42px] items-center justify-center rounded-md border border-amber-300/35 bg-amber-950/25 px-2.5 text-center text-[10px] font-bold text-amber-200">
                              {pickText(
                                lang,
                                'หินซุปเปอร์สำเร็จ 100% อยู่แล้ว · ไม่ต้องใช้ใบช่วยตีบวก',
                                'Super Stone is 100% guaranteed · No support scrolls needed',
                              )}
                            </div>
                          )}
                        </div>

                        {/* Success & Failure Rates Summary */}
                        <div className="shrink-0 rounded-md border border-amber-500/25 bg-stone-900/75 px-2 py-1 text-[10px]">
                          <div className="flex items-center justify-between font-extrabold">
                            <span className="text-amber-200">โอกาสอัพเกรดสำเร็จ:</span>
                            <span
                              className={`font-display text-xs tabular-nums ${
                                successRatePct >= 80
                                  ? 'text-emerald-300'
                                  : successRatePct >= 40
                                    ? 'text-amber-300'
                                    : 'text-rose-300'
                              }`}
                            >
                              {!insertedItem
                                ? '--%'
                                : isMaxUpgrade
                                  ? 'MAX +15'
                                  : activeBonusScrolls > 0
                                    ? `${baseRatePct}% → ${successRatePct}%`
                                    : `${successRatePct}%`}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-start gap-1 text-[9px] leading-snug text-amber-100/75">
                            <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-sky-300" aria-hidden="true" />
                            <span>
                              {selectedStone === 'super'
                                ? 'หินซุปเปอร์: สำเร็จ 100% ไม่มีความเสี่ยง (ดรอปเฉพาะบอส 0.01%)'
                                : activeProtect
                                  ? 'เปิดใบป้องกันการลดระดับ 100%: หากตีบวกพลาดจะไม่ลดระดับและไม่เสียหาย'
                                  : selectedStone === 'high'
                                    ? 'หินสกัดระดับสูง: เพิ่มโอกาสสำเร็จจากหินธรรมดา +30% (หากพลาด: ไม่ลด 80% · ลด 1 ระดับ 15% · ลด 2 ระดับ 4% · เสียหาย 1%)'
                                    : 'หินธรรมดาหากพลาด: ไม่ลด 80% · ลด 1 ระดับ 15% · ลด 2 ระดับ 4% · เสียหาย 1%'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Scroll Usage Confirmation Popup */}
                      {confirmUpgradeScroll && insertedItem && (
                        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
                          <div className="w-full max-w-[380px] rounded-xl border-2 border-amber-400/80 bg-stone-950 p-4 text-center shadow-2xl">
                            <div className="font-display text-sm font-black text-amber-100">
                              ยืนยันการตีบวกพร้อมใบช่วยตีบวก?
                            </div>
                            <p className="mt-1.5 text-[11px] leading-relaxed text-amber-100/85">
                              ตีบวก {insertedItem.name} (+{currentUpgLv} → +{nextUpgLv}) โอกาสสำเร็จ {successRatePct}%
                            </p>
                            <div className="mt-2 space-y-1 rounded-lg border border-amber-500/25 bg-stone-900 p-2 text-left text-[10.5px] text-sky-100">
                              {activeProtect && <div>• ใช้ ใบป้องกันการลดระดับการตีบวก 1 ใบ (กันลด 100%)</div>}
                              {activeBonusScrolls > 0 && (
                                <div>• ใช้ ใบเพิ่มโอกาสในการตีบวก 1% จำนวน {activeBonusScrolls} ใบ (+{activeBonusScrolls}%)</div>
                              )}
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmUpgradeScroll(false)}
                                className="knight-btn rounded-lg border border-stone-600 bg-stone-800 px-3 py-1.5 text-xs font-extrabold text-amber-100"
                              >
                                ยกเลิก
                              </button>
                              <button
                                type="button"
                                onClick={executeUpgradeRoll}
                                className="knight-btn rounded-lg border border-emerald-300 bg-emerald-700 px-3 py-1.5 text-xs font-extrabold text-white"
                              >
                                ยืนยันตีบวก
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Compact Action Buttons: Upgrade full-width, Back + Close side-by-side */}
                      <div className="flex shrink-0 flex-col gap-1 pt-0.5">
                        <button
                          type="button"
                          disabled={!insertedItem || isMaxUpgrade || selectedStoneCount <= 0 || isUpgrading}
                          onClick={handleUpgrade}
                          className={`knight-btn knight-ornate-btn knight-ornate-btn-active flex min-w-fit w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-black text-amber-50 shadow-md disabled:cursor-not-allowed disabled:opacity-45 ${
                            isUpgrading
                              ? 'animate-pulse ring-2 ring-amber-300'
                              : upgradeResultFx === 'success'
                                ? 'ring-2 ring-emerald-400 shadow-[0_0_20px_rgba(34,197,94,0.65)]'
                                : upgradeResultFx === 'destroyed'
                                  ? 'ring-2 ring-orange-400 shadow-[0_0_20px_rgba(249,115,22,0.75)]'
                                  : upgradeResultFx === 'fail'
                                    ? 'ring-2 ring-red-400 shadow-[0_0_20px_rgba(239,68,68,0.65)]'
                                    : ''
                          }`}
                        >
                          <Hammer className={`h-4 w-4 ${isUpgrading ? 'animate-spin' : ''}`} aria-hidden="true" />
                          <span>
                            {isUpgrading
                              ? pickText(lang, 'กำลังตีบวก... กรุณารอสักครู่', 'Forging... Please wait')
                              : !insertedItem
                                ? pickText(lang, 'กรุณาใส่ไอเทมเพื่ออัพเกรด', 'Select an item to upgrade')
                                : isMaxUpgrade
                                  ? pickText(lang, `อัพเกรดถึงระดับสูงสุด +${MAX_UPGRADE_LEVEL} แล้ว`, `Already MAX +${MAX_UPGRADE_LEVEL}`)
                                  : selectedStoneCount <= 0
                                    ? pickText(lang, 'หินตีบวกไม่เพียงพอ', 'Not enough stones')
                                    : pickText(lang, `อัพเกรด (+${currentUpgLv} → +${nextUpgLv})`, `Upgrade (+${currentUpgLv} → +${nextUpgLv})`)}
                          </span>
                        </button>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setView('menu')}
                            className="knight-btn knight-ornate-btn flex min-w-fit items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[10.5px] font-extrabold text-amber-100"
                          >
                            <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                            <span>กลับเมนูหลัก</span>
                          </button>
                          <button
                            type="button"
                            onClick={onClose}
                            className="knight-btn knight-ornate-btn flex min-w-fit items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[10.5px] font-extrabold text-amber-100/90"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                            <span>ปิด</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
              )}

              {/* MENU 3: EQUIPMENT AWAKENING (ไขพลังอุปกรณ์ +13+ ทุกชุด) */}
              {view === 'awaken' && (
                <div className="grid min-h-0 flex-1 grid-cols-12 gap-2 overflow-hidden">
                  {/* LEFT PANEL: BAG EQUIPMENT LIST */}
                  <div className="col-span-5 flex min-h-0 flex-col rounded-lg border border-amber-500/35 bg-stone-950/88 p-2">
                    <div className="mb-1.5 flex shrink-0 items-center justify-between gap-1 border-b border-amber-500/20 pb-1">
                      <span className="flex min-w-0 items-center gap-1 font-display text-[11px] font-extrabold text-amber-200">
                        <KeyRound className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
                        <span className="truncate">
                          {pickText(lang, `อุปกรณ์ (${equipCandidates.length})`, `Gear (${equipCandidates.length})`)}
                        </span>
                      </span>
                      <span className="shrink-0 text-[9.5px] text-amber-200/75">
                        +{AWAKEN_MIN_UPGRADE_LEVEL}+
                      </span>
                    </div>

                    <div className="grid min-h-0 flex-1 content-start grid-cols-2 gap-1.5 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-3">
                      {equipCandidates.map((item) => {
                        const isSelected = awakenItem?.id === item.id;
                        const setDef = ARMOR_SET_DEFS[item.tier];
                        const upgLv = item.upgradeLevel ?? 0;
                        const eligibleUpgrade = upgLv >= AWAKEN_MIN_UPGRADE_LEVEL;
                        const awakened = Boolean(item.specialOptions && item.specialOptions.length > 0);
                        const hiRarity = getHighestSpecialOptionRarity(item.specialOptions);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setAwakenSlot({ id: item.id, tier: item.tier, piece: item.piece });
                              setAwakenFeedback(null);
                              setAwakenResultOptions(null);
                            }}
                            className={`relative flex flex-col items-center rounded-md border p-1 text-center transition-all ${
                              isSelected
                                ? 'border-rose-300 bg-rose-950/50 ring-2 ring-rose-300/70'
                                : awakened
                                  ? 'border-sky-400/45 bg-stone-900/80 hover:border-sky-300/70'
                                  : eligibleUpgrade
                                    ? 'border-amber-500/35 bg-stone-900/85 hover:border-amber-300/70'
                                    : 'border-stone-700/60 bg-stone-950/60 opacity-60 hover:opacity-85'
                            }`}
                          >
                            {item.equipped && (
                              <span className="absolute left-0.5 top-0.5 rounded bg-emerald-950/95 px-1 text-[8px] font-extrabold text-emerald-300">
                                ใส่
                              </span>
                            )}
                            {awakened ? (
                              <span
                                className="absolute right-0.5 top-0.5 rounded px-1 text-[8px] font-black"
                                style={{
                                  backgroundColor: 'rgba(12,10,18,0.92)',
                                  color: hiRarity ? SPECIAL_OPTION_RARITY_META[hiRarity].colorHex : '#38bdf8',
                                }}
                              >
                                ไขแล้ว
                              </span>
                            ) : !eligibleUpgrade ? (
                              <span className="absolute right-0.5 top-0.5 rounded bg-stone-800 px-1 text-[8px] font-bold text-stone-300">
                                +{upgLv}
                              </span>
                            ) : (
                              <span className="absolute right-0.5 top-0.5 rounded bg-amber-400 px-1 text-[8px] font-black text-stone-950">
                                +{upgLv}
                              </span>
                            )}
                            <div className="mt-2 h-8 w-8 overflow-hidden rounded p-0.5 sm:h-9 sm:w-9">
                              <BagItemIcon
                                itemId={makeGearPieceItemId(item.tier, item.piece)}
                                equippedSet={item.tier}
                                characterClass={characterClass}
                                className="h-full w-full"
                              />
                            </div>
                            <div className="mt-0.5 w-full truncate text-[9.5px] font-extrabold text-amber-100">
                              {PIECE_SLOT_LABEL_TH[item.piece]} {item.upgradeLevel > 0 ? `+${item.upgradeLevel}` : ''}
                            </div>
                            <div
                              className="w-full truncate text-[8.5px] font-bold"
                              style={{ color: setDef.accentColor }}
                            >
                              {setDef.shortName} (x{item.count})
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* RIGHT PANEL: FIT-TO-VIEWPORT AWAKENING ALTAR */}
                  <div className="col-span-7 flex min-h-0 flex-col justify-between gap-1.5 overflow-hidden rounded-lg border border-rose-400/40 bg-stone-950/90 p-2">
                    <div className="flex shrink-0 items-center justify-between border-b border-amber-500/20 pb-1">
                      <span className="flex items-center gap-1.5 font-display text-[11px] font-extrabold text-rose-200">
                        <KeyRound className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
                        <span>{pickText(lang, 'แท่นไขพลังอุปกรณ์', 'Awakening Altar')}</span>
                      </span>
                      {awakenItem && (
                        <button
                          type="button"
                          onClick={() => {
                            setAwakenSlot(null);
                            setAwakenResultOptions(null);
                          }}
                          className="rounded border border-stone-600 bg-stone-900 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-200/80 hover:border-amber-400/60"
                        >
                          {pickText(lang, 'นำออก', 'Remove')}
                        </button>
                      )}
                    </div>

                    <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
                      {!awakenItem ? (
                        <div className="flex min-h-[104px] shrink-0 flex-col items-center justify-center rounded-lg border-2 border-dashed border-rose-400/35 bg-stone-900/55 px-3 py-2 text-center">
                          <KeyRound className="mb-1 h-5 w-5 text-rose-300/60" aria-hidden="true" />
                          <div className="text-[11px] font-extrabold text-amber-200">
                            {pickText(
                              lang,
                              `เลือกอุปกรณ์ +${AWAKEN_MIN_UPGRADE_LEVEL} ขึ้นไปทางด้านซ้าย (ใช้ได้ทุกเลเวล)`,
                              `Select +${AWAKEN_MIN_UPGRADE_LEVEL}+ gear on the left`,
                            )}
                          </div>
                          <div className="mt-0.5 text-[9.5px] text-amber-100/70">
                            {pickText(
                              lang,
                              'อาวุธ/ชุด/ประดับ 1 ชิ้น สามารถไขพลังได้เพียง 1 ครั้งเท่านั้น',
                              'Each piece can be awakened once (1/1)',
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="shrink-0 rounded-lg border border-rose-400/35 bg-stone-900/80 p-2">
                          <div className="flex items-start gap-2">
                            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-md border border-rose-300/60 bg-stone-950 p-1">
                              <BagItemIcon
                                itemId={makeGearPieceItemId(awakenItem.tier, awakenItem.piece)}
                                equippedSet={awakenItem.tier}
                                characterClass={characterClass}
                                className="h-full w-full"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-display text-xs font-black text-amber-200">
                                {awakenItem.name}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                                <span style={{ color: ARMOR_SET_DEFS[awakenItem.tier].accentColor }}>
                                  {ARMOR_SET_DEFS[awakenItem.tier].nameTh}
                                </span>
                                <span className="text-amber-200/80">Lv.{awakenReqLevel}</span>
                                <span className={awakenUpgradeOk ? 'text-emerald-300' : 'text-rose-300'}>
                                  +{awakenUpgradeLevel} {awakenUpgradeOk ? '(ไขได้)' : `(ต้อง +${AWAKEN_MIN_UPGRADE_LEVEL}+)`}
                                </span>
                                {awakenAlreadyDone && (
                                  <span className="font-extrabold text-rose-300">· ไขแล้ว (1/1)</span>
                                )}
                              </div>
                              {awakenBreakdown && (
                                <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[9.5px] font-semibold tabular-nums text-emerald-200/90">
                                  {awakenBreakdown.baseAtkPct > 0 && (
                                    <span>โจมตี +{awakenBreakdown.baseAtkPct}%</span>
                                  )}
                                  {awakenBreakdown.totalAtk > 0 && <span>ATK +{awakenBreakdown.totalAtk}</span>}
                                  {awakenBreakdown.totalHp > 0 && <span>HP +{awakenBreakdown.totalHp}</span>}
                                  {awakenBreakdown.totalDef > 0 && <span>DEF +{awakenBreakdown.totalDef}</span>}
                                  {awakenBreakdown.totalCritPct > 0 && (
                                    <span>CRIT +{awakenBreakdown.totalCritPct}%</span>
                                  )}
                                  {awakenBreakdown.totalAccuracy > 0 && (
                                    <span>แม่นยำ +{awakenBreakdown.totalAccuracy}</span>
                                  )}
                                  {awakenBreakdown.totalDodge > 0 && (
                                    <span>หลบหลีก +{awakenBreakdown.totalDodge}</span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Existing / Newly Awakened Options */}
                          {(awakenResultOptions || awakenAlreadyDone) && (
                            <div className="mt-1.5 space-y-1 rounded border border-amber-400/35 bg-stone-950/85 p-1.5">
                              <div className="text-[9.5px] font-extrabold text-amber-200">
                                {awakenResultOptions ? 'ผลลัพธ์การไขพลัง!' : 'ออฟชั่นที่ปลดล็อกแล้ว (ไขซ้ำไม่ได้)'}
                              </div>
                              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                                {(awakenResultOptions ?? awakenItem.specialOptions ?? []).map((opt, idx) => {
                                  const meta = SPECIAL_OPTION_RARITY_META[opt.rarity];
                                  return (
                                    <div
                                      key={`${opt.stat}_${idx}`}
                                      className="flex items-center justify-between rounded border px-1.5 py-0.5 text-[9.5px] font-extrabold"
                                      style={{
                                        color: meta.colorHex,
                                        borderColor: `${meta.colorHex}66`,
                                        backgroundColor: meta.badgeBg,
                                      }}
                                    >
                                      <span className="truncate">{formatSpecialOptionTh(opt)}</span>
                                      <span className="ml-1 shrink-0 text-[8.5px] opacity-90">{meta.labelTh}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Category & Per-Slot Option Pool Summary (Compact, Fits Cleanly) */}
                      <div className="shrink-0 rounded-md border border-amber-500/25 bg-stone-900/75 px-2 py-1.5 text-[9.5px] leading-snug text-amber-100/85">
                        <div className="flex items-center justify-between gap-2">
                          <div className="truncate font-extrabold text-amber-200">
                            {awakenItem
                              ? `ออฟชั่นที่เป็นไปได้ (${PIECE_SLOT_LABEL_TH[awakenItem.piece]} · ${ARMOR_SET_DEFS[awakenItem.tier].shortName})`
                              : 'ออฟชั่นพิเศษแยกตามส่วนสวมใส่ (ปรับสมดุลตามเลเวลชุด)'}
                          </div>
                          <button
                            type="button"
                            onClick={() => setView('options_guide')}
                            className="shrink-0 rounded border border-emerald-400/50 bg-emerald-950/60 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-200 hover:border-emerald-300"
                          >
                            ดูตารางทุกระดับ
                          </button>
                        </div>
                        {awakenItem ? (
                          <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-sky-200">
                            {getAwakenOptionRangesForGear(awakenItem.piece, awakenItem.tier).map((r) => (
                              <span key={r.stat}>• {formatRangeText(r)}</span>
                            ))}
                          </div>
                        ) : (
                          <div className="mt-1 grid grid-cols-1 gap-x-2 gap-y-0.5 text-[9px] text-amber-100/80 sm:grid-cols-2">
                            <div>• <strong>หัว</strong>: คริเรท, คริดาเมจ, ลดCD</div>
                            <div>• <strong>แขน</strong>: โจมตี, แม่นยำ, ดูดเลือด</div>
                            <div>• <strong>เสื้อ/ขา</strong>: ป้องกัน, เลือด, ลดCD/หลบ</div>
                            <div>• <strong>แหวน/สร้อย</strong>: คริ, ร่างแปลง, ดาเมจสกิล</div>
                          </div>
                        )}
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 border-t border-amber-500/15 pt-1 text-[9px] text-amber-200/80">
                          <span>
                            แถว: 1 (45%) · 2 (35%) · 3 (15%) · 4 (5%)
                          </span>
                          <span>
                            สี:{' '}
                            <span style={{ color: SPECIAL_OPTION_RARITY_META.high.colorHex }} className="font-extrabold">แดง=สูง</span> ·{' '}
                            <span style={{ color: SPECIAL_OPTION_RARITY_META.mid.colorHex }} className="font-extrabold">ฟ้า=กลาง</span> ·{' '}
                            <span style={{ color: SPECIAL_OPTION_RARITY_META.low.colorHex }} className="font-extrabold">ขาว=ต่ำ</span>
                          </span>
                        </div>
                      </div>

                      {/* Cost Check */}
                      <div className="flex shrink-0 items-center justify-between rounded-md border border-amber-500/25 bg-stone-900/75 px-2 py-1 text-[10px] font-bold">
                        <span className={awakenHasKey ? 'text-emerald-300' : 'text-rose-300'}>
                          กุญแจไขพลัง: {inventory.ancientKeys ?? 0}/1
                        </span>
                        <span className={awakenHasGold ? 'text-emerald-300' : 'text-rose-300'}>
                          ค่าใช้จ่าย: {AWAKEN_GOLD_COST.toLocaleString()} G (มี{' '}
                          <span className={`tabular-nums ${getGoldTextColorClass(inventory.gold ?? 0, awakenHasGold ? 'text-emerald-300' : 'text-rose-300')}`}>
                            {(inventory.gold ?? 0).toLocaleString()}
                          </span>{' '}
                          G)
                        </span>
                      </div>
                    </div>

                    {/* Sticky Bottom Action Bar (Always visible & non-scrolling) */}
                    <div className="flex shrink-0 flex-col gap-1 border-t border-rose-400/20 pt-1">
                      <button
                        type="button"
                        disabled={!canAwakenSelected}
                        onClick={handleAwaken}
                        className="knight-btn knight-ornate-btn knight-ornate-btn-active flex min-w-fit w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-black text-amber-50 shadow-md disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <KeyRound className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {!awakenItem
                            ? pickText(lang, 'กรุณาเลือกอุปกรณ์', 'Select gear')
                            : !awakenUpgradeOk
                              ? pickText(lang, `ต้องตีบวก +${AWAKEN_MIN_UPGRADE_LEVEL} ขึ้นไป`, `Requires +${AWAKEN_MIN_UPGRADE_LEVEL}+`)
                              : awakenAlreadyDone
                                ? pickText(lang, 'อุปกรณ์ชิ้นนี้ไขพลังแล้ว (1/1)', 'Already awakened (1/1)')
                                : !awakenHasKey
                                  ? pickText(lang, 'ไม่มีกุญแจไขพลัง', 'No Awakening Key')
                                  : !awakenHasGold
                                    ? pickText(lang, `เงินไม่พอ (${AWAKEN_GOLD_COST.toLocaleString()} G)`, `Need ${AWAKEN_GOLD_COST.toLocaleString()} G`)
                                    : pickText(lang, `ไขพลังอุปกรณ์ (-1 กุญแจ, -${AWAKEN_GOLD_COST.toLocaleString()} G)`, `Awaken (-1 Key, -${AWAKEN_GOLD_COST.toLocaleString()} G)`)}
                        </span>
                      </button>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setView('menu')}
                          className="knight-btn knight-ornate-btn flex min-w-fit items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[10.5px] font-extrabold text-amber-100"
                        >
                          <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                          <span>{pickText(lang, 'กลับเมนูหลัก', 'Main Menu')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={onClose}
                          className="knight-btn knight-ornate-btn flex min-w-fit items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[10.5px] font-extrabold text-amber-100/90"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                          <span>{pickText(lang, 'ปิด', 'Close')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);
