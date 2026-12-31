import React, { useRef, useState } from 'react';
import { Ban, Lock, Plus, Settings2 } from 'lucide-react';
import type { ActiveBuffHudItem } from '../../game/GameEngine';
import type { WeaponMode } from '../../game/character';
import {
  fromHotbarItemKey,
  getHotbarItemCount,
  getHotbarItemMeta,
} from '../../game/hotbar';
import type { InventoryState } from '../../game/inventory';
import type { CharacterClass } from '../../game/mapData';
import type { QualityLevel, SkillHotbarsConfig } from '../../game/settings';
import { BUFF_RENEW_BLINK_THRESHOLD_SEC, getSkillById, getSkillsForClassAndForm } from '../../game/skillConfig';
import type { SkillKitId, SkillSlot } from '../../game/skills';
import { DIVINE_ELIXIR_ICON_URL, resolveAssetUrl } from '../../config/assetManifest';
import { BagItemIcon, SkillIconBadge } from './BagItemIcon';
import { HotbarSlotPickerModal } from './HotbarSlotPickerModal';
import { formatCountdown } from './OrnateModalFrame';

const VFX_QUALITY_OPTIONS: ReadonlyArray<{ id: QualityLevel; label: string }> = [
  { id: 'low', label: 'ต่ำ' },
  { id: 'medium', label: 'กลาง' },
  { id: 'high', label: 'สูง' },
];

type HotbarSlotDrag = {
  kind: 'slot';
  fromIndex: number;
  form: 'normal' | 'seraph';
};

interface CombatControlsProps {
  chatSlot?: React.ReactNode;
  isDesktop?: boolean;
  characterClass?: CharacterClass;
  learnedSkills?: string[];
  skillHotbars?: SkillHotbarsConfig;
  skillCooldownsById?: Record<string, number>;
  inventory?: InventoryState;
  vfxQuality?: QualityLevel;
  weaponMode: WeaponMode;
  isTransformed: boolean;
  isDivine: boolean;
  transformUnlocked?: boolean;
  transformScrolls?: number;
  transformRemainingSec?: number;
  transformCooldownSec?: number;
  transformMaxCooldownSec?: number;
  isSliding: boolean;
  slideCooldownSec?: number;
  slideMaxCooldownSec?: number;
  isAirborne: boolean;
  isPlunging: boolean;
  armorEquipped: boolean;
  comboStep: number;
  hasLockedTarget?: boolean;
  autoAttackActive?: boolean;
  autoHuntEnabled?: boolean;
  autoHpPotionEnabled?: boolean;
  autoDivineElixirEnabled?: boolean;
  activeBuffs?: ActiveBuffHudItem[];
  hpPotions?: number;
  divineElixirs?: number;
  hpPotionCooldown?: number;
  hpPotionMaxCooldown?: number;
  hpPotionHotRemaining?: number;
  divineElixirCooldown?: number;
  divineElixirMaxCooldown?: number;
  divineElixirHotRemaining?: number;
  playerHp?: number;
  playerMaxHp?: number;
  pvpActive?: boolean;
  skillKit: SkillKitId;
  skillCooldowns: [number, number, number, number];
  skillMaxCooldowns: [number, number, number, number];
  onToggleTransform: () => void;
  onSkillTrigger: (slot: SkillSlot) => void;
  onSkillTriggerById?: (skillId: string) => void;
  onSkillBarSlotTrigger?: (slotIndex: number) => void;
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
  onDebugSkillTrigger?: (skillId: string) => void;
  onDebugAllSkillsCombo?: () => void;
  onVfxQualityChange?: (quality: QualityLevel) => void;
  onUseHpPotion?: () => void;
  onUseDivineElixir?: () => void;
  onSlide: () => void;
  onJump: () => void;
  onPunch: () => void;
  onToggleAutoHunt?: () => void;
  onOpenAutoSettings?: () => void;
  comboActive?: boolean;
  comboCount?: number;
  comboCooldownSec?: number;
  comboMaxCooldownSec?: number;
  onToggleCombo?: () => void;
  onOpenWarpScroll?: () => void;
}

export const CombatControls: React.FC<CombatControlsProps> = React.memo(({
  chatSlot,
  isDesktop = false,
  characterClass = 'knight',
  learnedSkills = ['knight_ds_1'],
  skillHotbars,
  skillCooldownsById = {},
  inventory,
  vfxQuality = 'high',
  weaponMode,
  isTransformed,
  isDivine,
  transformUnlocked = false,
  transformScrolls = 0,
  transformRemainingSec = 0,
  transformCooldownSec = 0,
  transformMaxCooldownSec = 45,
  isSliding,
  slideCooldownSec = 0,
  slideMaxCooldownSec = 1.7,
  isAirborne,
  isPlunging,
  armorEquipped,
  comboStep,
  autoAttackActive = false,
  autoHuntEnabled = false,
  autoHpPotionEnabled = false,
  autoDivineElixirEnabled = false,
  activeBuffs = [],
  hpPotions = 0,
  divineElixirs = 0,
  hpPotionCooldown = 0,
  hpPotionMaxCooldown = 5,
  hpPotionHotRemaining = 0,
  divineElixirCooldown = 0,
  divineElixirMaxCooldown = 10,
  divineElixirHotRemaining = 0,
  playerHp = 100,
  playerMaxHp = 100,
  pvpActive = false,
  skillCooldowns,
  skillMaxCooldowns,
  onToggleTransform,
  onSkillTrigger,
  onSkillTriggerById,
  onSkillBarSlotTrigger,
  onAssignHotbarSlot,
  onSwapHotbarSlots,
  onDebugSkillTrigger,
  onDebugAllSkillsCombo,
  onVfxQualityChange,
  onUseHpPotion,
  onUseDivineElixir,
  onSlide,
  onJump,
  onPunch,
  onToggleAutoHunt,
  onOpenAutoSettings,
  comboActive = false,
  comboCount = 0,
  comboCooldownSec = 0,
  comboMaxCooldownSec = 10,
  onToggleCombo,
  onOpenWarpScroll,
}) => {
  const [attackPressed, setAttackPressed] = useState(false);
  const [jumpPressed, setJumpPressed] = useState(false);
  const [slidePressed, setSlidePressed] = useState(false);
  const [autoPressed, setAutoPressed] = useState(false);
  const [comboPressed, setComboPressed] = useState(false);
  const [comboPulseKey, setComboPulseKey] = useState(0);
  const [transformPressed, setTransformPressed] = useState(false);
  const [potionPressed, setPotionPressed] = useState(false);
  const [elixirPressed, setElixirPressed] = useState(false);
  const [pressedSlotIdx, setPressedSlotIdx] = useState<number | null>(null);
  const [draggingSlot, setDraggingSlot] = useState<HotbarSlotDrag | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editingSlotIndex, setEditingSlotIndex] = useState<number | null>(null);
  const slotHoldTimerRef = useRef<number | null>(null);
  const slotHoldFiredRef = useRef(false);
  const autoHoldTimerRef = useRef<number | null>(null);
  const autoHoldFiredRef = useRef(false);

  const clearSlotHoldTimer = () => {
    if (slotHoldTimerRef.current !== null) {
      window.clearTimeout(slotHoldTimerRef.current);
      slotHoldTimerRef.current = null;
    }
  };

  const clearAutoHoldTimer = () => {
    if (autoHoldTimerRef.current !== null) {
      window.clearTimeout(autoHoldTimerRef.current);
      autoHoldTimerRef.current = null;
    }
  };

  const isBow = characterClass === 'elf' || weaponMode === 'bow';
  const isOrb = characterClass === 'mage' || weaponMode === 'orb';
  const isAssassin = characterClass === 'assassin' || weaponMode === 'dagger';
  const isRanged = isBow || isOrb;
  const activeForm: 'normal' | 'seraph' = isTransformed ? 'seraph' : 'normal';
  const defaultSkills = getSkillsForClassAndForm(characterClass, activeForm);
  const hotbarSkillIds: string[] = skillHotbars
    ? skillHotbars[characterClass][activeForm]
    : activeForm === 'seraph'
      ? defaultSkills.map((s) => s.id)
      : Array<string>(9).fill('');

  const hpCdActive = hpPotionCooldown > 0.05;
  const hpCdRatio = Math.min(1, Math.max(0, hpPotionCooldown / Math.max(0.1, hpPotionMaxCooldown)));
  const hpHotActive = !pvpActive && hpPotionHotRemaining > 0.05;
  const canDrinkHpPotion = !pvpActive && hpPotions > 0 && playerHp < playerMaxHp && !hpCdActive;

  const elixirCdActive = divineElixirCooldown > 0.05;
  const elixirCdRatio = Math.min(1, Math.max(0, divineElixirCooldown / Math.max(0.1, divineElixirMaxCooldown)));
  const elixirHotActive = !pvpActive && divineElixirHotRemaining > 0.05;
  const canDrinkElixir = !pvpActive && divineElixirs > 0 && playerHp < playerMaxHp && !elixirCdActive;

  const transformCdActive = !isTransformed && transformCooldownSec > 0.05;
  const transformCdRatio = Math.min(
    1,
    Math.max(0, transformCooldownSec / Math.max(1, transformMaxCooldownSec)),
  );
  const canActivateTransform =
    isTransformed || (transformUnlocked && transformScrolls > 0 && !transformCdActive);

  const vfxOption =
    VFX_QUALITY_OPTIONS.find((opt) => opt.id === vfxQuality) ?? VFX_QUALITY_OPTIONS[2];
  const cycleVfxQuality = () => {
    if (!onVfxQualityChange) return;
    const idx = VFX_QUALITY_OPTIONS.findIndex((opt) => opt.id === vfxQuality);
    const next = VFX_QUALITY_OPTIONS[(idx + 1) % VFX_QUALITY_OPTIONS.length];
    onVfxQualityChange(next.id);
  };

  return (
    <div className="pointer-events-none flex min-w-0 flex-1 items-end justify-end gap-[calc(6*var(--hud-u))]">
      {/* Screen-Centered Chat Stack (mobile) + Compact PC Quick Action Row + Ornate Skill Hotbar */}
      <div className="pointer-events-none fixed bottom-[max(calc(7*var(--hud-u)),env(safe-area-inset-bottom))] left-1/2 z-20 flex w-fit max-w-[98vw] -translate-x-1/2 flex-col items-center gap-[calc(5*var(--hud-u))]">
        {!isDesktop && chatSlot && <div className="flex w-full justify-center">{chatSlot}</div>}

        {/* Tightly Fitted, Center-Aligned Ornate Skill Hotbar with 4458 Frame */}
        <div
          className={`pointer-events-auto relative flex w-fit items-center justify-center gap-[calc(2*var(--hud-u))] px-[calc(29*var(--hud-u))] py-[calc(7*var(--hud-u))] ${
            isDivine
              ? isAssassin
                ? 'drop-shadow-[0_0_16px_rgba(244,63,94,0.72)]'
                : 'drop-shadow-[0_0_16px_rgba(56,189,248,0.62)]'
              : 'drop-shadow-[0_8px_20px_rgba(0,0,0,0.9)]'
          }`}
          aria-label={
            isTransformed
              ? isAssassin
                ? 'แถบสกิลร่างเงาหมาป่า 4 ช่อง'
                : 'แถบสกิลแปลงร่าง 4 ช่อง'
              : 'แถบสกิลหลัก'
          }
        >
          {/* Proportional 3-Slice + Center Emblem 4458 Background */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-stretch select-none"
          >
            <img
              src="/ui/hud_4390/skillbar_left_4458.png"
              alt=""
              draggable={false}
              className="h-full w-auto shrink-0 select-none"
            />
            <div className="h-full min-w-0 flex-1 bg-[url('/ui/hud_4390/skillbar_mid_4458.png')] bg-[length:auto_100%] bg-left bg-repeat-x" />
            <img
              src="/ui/hud_4390/skillbar_right_4458.png"
              alt=""
              draggable={false}
              className="h-full w-auto shrink-0 select-none"
            />
            <img
              src="/ui/hud_4390/skillbar_center_4458.png"
              alt=""
              draggable={false}
              className="absolute left-1/2 top-0 h-full w-auto -translate-x-1/2 select-none"
            />
          </div>

          {hotbarSkillIds.map((entryId, idx) => {
            const itemId = entryId ? fromHotbarItemKey(entryId) : null;
            const sk = entryId && !itemId ? getSkillById(entryId) : undefined;
            const slotNum = idx + 1;
            const isSeraphSkill = sk?.form === 'seraph';
            const hasEntry = Boolean(sk || itemId);
            const isLearned = Boolean(sk && (isSeraphSkill || learnedSkills.includes(sk.id)));
            const itemMeta = itemId ? getHotbarItemMeta(itemId) : null;
            const itemCount = itemId && inventory ? getHotbarItemCount(itemId, inventory) : 0;

            let cd = 0;
            let maxCd = 1;
            if (sk) {
              const idCd = skillCooldownsById[sk.id] ?? 0;
              if (isSeraphSkill && sk.posePreset === 'legacy' && sk.legacySlot) {
                const slotCd = skillCooldowns[sk.legacySlot - 1] ?? 0;
                if (idCd > slotCd) {
                  cd = idCd;
                  maxCd = Math.max(0.1, sk.cooldown);
                } else {
                  cd = slotCd;
                  maxCd = Math.max(0.1, skillMaxCooldowns[sk.legacySlot - 1] ?? sk.cooldown);
                }
              } else {
                cd = idCd;
                maxCd = Math.max(0.1, sk.cooldown);
              }
            } else if (itemId === 'hp_potion') {
              cd = hpPotionCooldown;
              maxCd = Math.max(0.1, hpPotionMaxCooldown);
            } else if (itemId === 'divine_elixir') {
              cd = divineElixirCooldown;
              maxCd = Math.max(0.1, divineElixirMaxCooldown);
            }
            const onCd = cd > 0.05;
            const cdRatio = Math.min(1, Math.max(0, cd / maxCd));
            const isPressed = pressedSlotIdx === idx;
            const activeBuffMatch = sk?.isBuff
              ? activeBuffs.find((b) => b.skillId === sk.id && b.remainingSec > 0)
              : itemId
                ? activeBuffs.find((b) => b.skillId === itemId && b.remainingSec > 0)
                : undefined;
            const lv5BuffLocked = Boolean(
              sk &&
                sk.isBuff &&
                sk.buffTier === 'lv5' &&
                activeBuffMatch &&
                activeBuffMatch.remainingSec > BUFF_RENEW_BLINK_THRESHOLD_SEC,
            );
            const lv5BuffBlinkReady = Boolean(
              ((sk && sk.isBuff && sk.buffTier === 'lv5') || (itemMeta?.isCashBuff ?? false)) &&
                activeBuffMatch &&
                activeBuffMatch.remainingSec <= BUFF_RENEW_BLINK_THRESHOLD_SEC,
            );

            return (
              <button
                key={`${activeForm}_${idx}`}
                type="button"
                draggable={hasEntry}
                onPointerDown={(e) => {
                  // Do NOT call e.preventDefault() so browser HTML5 drag-and-drop stays active
                  e.stopPropagation();
                  setPressedSlotIdx(idx);
                  slotHoldFiredRef.current = false;
                  clearSlotHoldTimer();
                  if (onAssignHotbarSlot) {
                    slotHoldTimerRef.current = window.setTimeout(() => {
                      slotHoldFiredRef.current = true;
                      setPressedSlotIdx(null);
                      setEditingSlotIndex(idx);
                    }, 520);
                  }
                }}
                onPointerUp={() => {
                  setPressedSlotIdx(null);
                  clearSlotHoldTimer();
                }}
                onPointerLeave={() => {
                  setPressedSlotIdx(null);
                  clearSlotHoldTimer();
                }}
                onPointerCancel={() => {
                  setPressedSlotIdx(null);
                  clearSlotHoldTimer();
                }}
                onContextMenu={(e) => {
                  if (!onAssignHotbarSlot) return;
                  e.preventDefault();
                  e.stopPropagation();
                  clearSlotHoldTimer();
                  setEditingSlotIndex(idx);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (slotHoldFiredRef.current) {
                    slotHoldFiredRef.current = false;
                    return;
                  }
                  if (editMode || !hasEntry) {
                    if (onAssignHotbarSlot) {
                      setEditingSlotIndex(idx);
                    }
                    return;
                  }
                  if (itemId === 'magic_scroll' && onOpenWarpScroll) {
                    onOpenWarpScroll();
                    return;
                  }
                  if (onSkillBarSlotTrigger) {
                    onSkillBarSlotTrigger(idx);
                  } else if (sk && onSkillTriggerById) {
                    onSkillTriggerById(sk.id);
                  } else if (slotNum >= 1 && slotNum <= 4) {
                    onSkillTrigger(slotNum as SkillSlot);
                  }
                }}
                onDragStart={(e) => {
                  clearSlotHoldTimer();
                  if (!hasEntry) return;
                  const payload: HotbarSlotDrag = {
                    kind: 'slot',
                    fromIndex: idx,
                    form: activeForm,
                  };
                  setDraggingSlot(payload);
                  e.dataTransfer.setData('text/plain', JSON.stringify(payload));
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  let rawPayload: { kind?: string; fromIndex?: number; skillId?: string; form?: string } | null =
                    draggingSlot;
                  if (!rawPayload) {
                    try {
                      rawPayload = JSON.parse(e.dataTransfer.getData('text/plain')) as {
                        kind?: string;
                        fromIndex?: number;
                        skillId?: string;
                        form?: string;
                      };
                    } catch {
                      rawPayload = null;
                    }
                  }
                  setDraggingSlot(null);
                  if (!rawPayload) return;
                  if (
                    rawPayload.kind === 'slot' &&
                    typeof rawPayload.fromIndex === 'number' &&
                    rawPayload.fromIndex !== idx &&
                    onSwapHotbarSlots
                  ) {
                    onSwapHotbarSlots(characterClass, activeForm, rawPayload.fromIndex, idx);
                  } else if (
                    rawPayload.kind === 'skill' &&
                    rawPayload.skillId &&
                    onAssignHotbarSlot &&
                    (activeForm === 'seraph' || learnedSkills.includes(rawPayload.skillId))
                  ) {
                    onAssignHotbarSlot(characterClass, activeForm, idx, rawPayload.skillId);
                  }
                }}
                title={
                  sk
                    ? isLearned
                      ? lv5BuffLocked && activeBuffMatch
                        ? `[${slotNum}] ${sk.nameTh} · ทำงานอยู่ (${Math.ceil(activeBuffMatch.remainingSec)}s)`
                        : `[${slotNum}] ${sk.nameTh} · กดค้าง/คลิกขวาเพื่อเปลี่ยนช่อง`
                      : `[${slotNum}] ${sk.nameTh} · กดค้าง/คลิกขวาเพื่อเปลี่ยนช่อง`
                    : itemId && itemMeta
                      ? `[${slotNum}] ${itemMeta.nameTh} (มี ${itemCount}) · กดค้าง/คลิกขวาเพื่อเปลี่ยนช่อง`
                      : `ช่องว่าง [${slotNum}] · แตะเพื่อใส่สกิลหรือไอเทม`
                }
                aria-label={
                  sk
                    ? `ช่อง ${slotNum}: ${sk.nameTh}`
                    : itemId && itemMeta
                      ? `ช่อง ${slotNum}: ${itemMeta.nameTh}`
                      : `ช่องว่าง ${slotNum} แตะเพื่อตั้งค่า`
                }
                className={`tactile-hud-btn relative z-10 aspect-[142/137] h-[calc(27*var(--hud-u))] w-[calc(28*var(--hud-u))] shrink-0 focus-visible:outline-2 focus-visible:outline-amber-300 ${
                  editMode
                    ? 'ring-1 ring-amber-300/90 rounded-[4px]'
                    : !hasEntry
                      ? 'opacity-90 hover:brightness-120'
                      : lv5BuffBlinkReady
                        ? 'buff-blink-warn drop-shadow-[0_0_8px_rgba(250,204,21,0.85)]'
                        : itemMeta?.isCashBuff && activeBuffMatch
                          ? 'drop-shadow-[0_0_8px_rgba(52,211,153,0.75)]'
                          : isLearned && isDivine
                            ? isAssassin
                              ? 'drop-shadow-[0_0_8px_rgba(244,63,94,0.75)]'
                              : 'drop-shadow-[0_0_8px_rgba(56,189,248,0.65)]'
                            : ''
                }`}
                style={{ transform: isPressed ? 'scale(0.89)' : 'scale(1)' }}
              >
                {/* Sliced Ornate Slot Frame Background */}
                <img
                  src="/ui/hud_4390/skill_slot_frame.png"
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute inset-0 z-0 h-full w-full select-none object-contain"
                />

                {/* Inner Skill / Item Artwork */}
                <span className="pointer-events-none absolute inset-[13.5%] z-10 block overflow-hidden rounded-[3px] bg-stone-950/90">
                  {sk ? (
                    <SkillIconBadge
                      icon={sk.icon}
                      alt={sk.nameTh}
                      className={`h-full w-full ${lv5BuffLocked ? 'brightness-60 saturate-75' : ''}`}
                    />
                  ) : itemId ? (
                    <BagItemIcon
                      itemId={itemId}
                      characterClass={characterClass}
                      className={`h-full w-full p-[1px] ${itemCount <= 0 ? 'opacity-45 grayscale' : ''}`}
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-amber-300/45">
                      <Plus className="h-[calc(11*var(--hud-u))] w-[calc(11*var(--hud-u))]" aria-hidden="true" />
                    </span>
                  )}

                  {sk && lv5BuffLocked && activeBuffMatch && (
                    <span className="font-display absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/55 text-[calc(7.5*var(--hud-u))] font-extrabold tabular-nums leading-tight text-emerald-200 drop-shadow-[0_1px_3px_rgba(0,0,0,1)]">
                      <span>{Math.floor(Math.ceil(activeBuffMatch.remainingSec) / 60)}:{String(Math.ceil(activeBuffMatch.remainingSec) % 60).padStart(2, '0')}</span>
                    </span>
                  )}

                  {itemId && itemMeta?.isCashBuff && activeBuffMatch && (
                    <span className="font-display absolute inset-x-0 top-0 z-10 flex items-center justify-center bg-emerald-950/80 text-[calc(6.2*var(--hud-u))] font-extrabold tabular-nums leading-tight text-emerald-200">
                      {activeBuffMatch.remainingSec >= 60
                        ? `${Math.ceil(activeBuffMatch.remainingSec / 60)}m`
                        : `${Math.ceil(activeBuffMatch.remainingSec)}s`}
                    </span>
                  )}

                  {itemId && (
                    <span
                      className={`font-display absolute bottom-0 right-[calc(1*var(--hud-u))] z-10 rounded-tl-[3px] bg-black/80 px-[calc(2*var(--hud-u))] text-[calc(6.6*var(--hud-u))] font-black leading-tight tabular-nums ${
                        itemCount > 0 ? 'text-amber-100' : 'text-rose-300'
                      }`}
                    >
                      {itemCount > 999 ? '999+' : itemCount}
                    </span>
                  )}

                  {onCd && (sk ? isLearned : true) && (
                    <>
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 origin-bottom bg-black/72"
                        style={{ transform: `scaleY(${cdRatio})` }}
                      />
                      <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[calc(10*var(--hud-u))] font-extrabold tabular-nums text-sky-100 drop-shadow-[0_1px_3px_rgba(0,0,0,1)]">
                        {cd.toFixed(1)}
                      </span>
                    </>
                  )}
                </span>

                {/* Bottom-Center Rotated Diamond Slot Index Badge */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -bottom-[calc(4*var(--hud-u))] left-1/2 z-20 flex h-[calc(11*var(--hud-u))] w-[calc(11*var(--hud-u))] -translate-x-1/2 rotate-45 items-center justify-center rounded-[calc(2*var(--hud-u))] ${
                    isDivine
                      ? isAssassin
                        ? 'border border-rose-300 bg-rose-950 shadow-[0_0_6px_rgba(244,63,94,0.85)]'
                        : 'knight-slot-diamond-divine'
                      : 'knight-slot-diamond'
                  }`}
                >
                  <span className="font-display -rotate-45 text-[calc(7.8*var(--hud-u))] font-black leading-none text-amber-100">
                    {slotNum}
                  </span>
                </span>
              </button>
            );
          })}

          {onAssignHotbarSlot && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEditMode((v) => !v);
              }}
              title={editMode ? 'เสร็จสิ้นการตั้งค่าช่องลัด' : 'ตั้งค่า/เปลี่ยนสกิลและไอเทมในแถบ'}
              aria-label={editMode ? 'เสร็จสิ้นการตั้งค่าช่องลัด' : 'ตั้งค่าแถบช่องลัด'}
              aria-pressed={editMode}
              className={`tactile-hud-btn absolute -left-[calc(14*var(--hud-u))] top-1/2 z-20 flex h-[calc(19*var(--hud-u))] w-[calc(19*var(--hud-u))] -translate-y-1/2 items-center justify-center rounded-full border shadow-md transition ${
                editMode
                  ? 'border-amber-200 bg-amber-400 text-stone-950 shadow-[0_0_12px_rgba(251,191,36,0.95)]'
                  : isDesktop
                    ? 'border-amber-200/90 bg-gradient-to-b from-amber-400 via-orange-500 to-amber-700 text-stone-950 shadow-[0_2px_10px_rgba(245,158,11,0.55)] hover:brightness-115'
                    : 'border-[#cfa15a]/85 bg-stone-950/90 text-amber-200 hover:brightness-125'
              }`}
            >
              <Settings2 className="h-[calc(10*var(--hud-u))] w-[calc(10*var(--hud-u))]" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {editingSlotIndex !== null && inventory && onAssignHotbarSlot && (
        <HotbarSlotPickerModal
          slotIndex={editingSlotIndex}
          characterClass={characterClass}
          form={activeForm}
          currentEntry={hotbarSkillIds[editingSlotIndex] ?? ''}
          learnedSkills={learnedSkills}
          inventory={inventory}
          activeBuffs={activeBuffs}
          onAssign={(entryId) => {
            onAssignHotbarSlot(characterClass, activeForm, editingSlotIndex, entryId);
          }}
          onClose={() => setEditingSlotIndex(null)}
        />
      )}

      {/* Mobile Right Wing: Left Col (AUTO above side-by-side Potions), Middle Col (Jump above Slide), Right Col (Transform above Attack) */}
      {!isDesktop ? (
      <div className="relative flex shrink-0 items-end gap-[calc(6*var(--hud-u))] pb-[calc(2*var(--hud-u))]">
        {/* Left Column: COMBO above AUTO above side-by-side Potions [G][H] */}
        <div className="flex shrink-0 flex-col items-center justify-between gap-[calc(6*var(--hud-u))] pb-[calc(2*var(--hud-u))]">
          {onToggleCombo && (() => {
            const comboCdActive = !comboActive && comboCooldownSec > 0.05;
            const comboCdRatio = Math.min(
              1,
              Math.max(0, comboCooldownSec / Math.max(1, comboMaxCooldownSec)),
            );
            return (
              <div className="relative flex flex-col items-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (comboCdActive) {
                      onToggleCombo();
                      return;
                    }
                    setComboPressed(true);
                    setComboPulseKey((k) => k + 1);
                    onToggleCombo();
                  }}
                  onPointerUp={() => setComboPressed(false)}
                  onPointerLeave={() => setComboPressed(false)}
                  onPointerCancel={() => setComboPressed(false)}
                  aria-pressed={comboActive}
                  aria-label={
                    comboActive
                      ? `กดจังหวะคอมโบ (${comboCount} คอมโบ)`
                      : comboCdActive
                        ? `คอมโบกำลังคูลดาวน์ (เหลือ ${Math.ceil(comboCooldownSec)} วิ)`
                        : 'เปิดโหมดคอมโบ'
                  }
                  title={
                    comboActive
                      ? 'กดปุ่มโจมตีหรือปุ่มคอมโบให้ตรงแถบกลางเพื่อใช้สกิลต่อเนื่อง'
                      : comboCdActive
                        ? `คูลดาวน์คอมโบ: เหลือ ${Math.ceil(comboCooldownSec)} วินาที`
                        : 'เปิดโหมดคอมโบ · เรียงสกิลตาม Auto และเล็งมอนสเตอร์ในระยะ 10 ม. อัตโนมัติ'
                  }
                  className={`tactile-hud-btn pointer-events-auto relative flex aspect-square w-[calc(52*var(--hud-u))] shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-amber-300 ${
                    comboActive
                      ? 'brightness-120 drop-shadow-[0_0_12px_rgba(251,191,36,0.9)]'
                      : comboCdActive
                        ? 'brightness-75 grayscale-[60%]'
                        : 'hover:brightness-110'
                  }`}
                  style={{ transform: comboPressed ? 'scale(0.89)' : 'scale(1)' }}
                >
                  {comboPulseKey > 0 && (
                    <span
                      key={comboPulseKey}
                      aria-hidden="true"
                      className="combo-btn-pulse pointer-events-none absolute inset-[6%] rounded-full border-2 border-amber-200 will-change-transform"
                    />
                  )}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 100 100"
                    className="h-full w-full select-none"
                  >
                    <defs>
                      <linearGradient id="comboRimGold" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#fef08a" />
                        <stop offset="32%" stopColor="#d97706" />
                        <stop offset="68%" stopColor="#78350f" />
                        <stop offset="100%" stopColor="#fde68a" />
                      </linearGradient>
                      <radialGradient id="comboCoreBg" cx="50%" cy="46%" r="54%">
                        <stop offset="0%" stopColor="#7f1d1d" />
                        <stop offset="65%" stopColor="#2c0b0e" />
                        <stop offset="100%" stopColor="#120506" />
                      </radialGradient>
                      <linearGradient id="comboBladeGlow" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#fef9c3" />
                        <stop offset="45%" stopColor="#fbbf24" />
                        <stop offset="100%" stopColor="#ea580c" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M11 50 L2 36 L14 40 L10 27 L19 36 L18 50 L19 64 L10 73 L14 60 L2 64 Z"
                      fill="url(#comboRimGold)"
                      stroke="#451a03"
                      strokeWidth="1.2"
                    />
                    <path
                      d="M89 50 L98 36 L86 40 L90 27 L81 36 L82 50 L82 64 L90 73 L86 60 L98 64 Z"
                      fill="url(#comboRimGold)"
                      stroke="#451a03"
                      strokeWidth="1.2"
                    />
                    <circle cx="50" cy="48" r="39" fill="url(#comboRimGold)" stroke="#3b1806" strokeWidth="2.5" />
                    <circle cx="50" cy="48" r="33" fill="url(#comboCoreBg)" stroke="#f59e0b" strokeWidth="1.5" />
                    <path
                      d="M25 32 L38 42 M75 30 L61 43 M30 67 L44 54 M70 67 L58 55"
                      stroke={comboActive ? '#fbbf24' : '#ef4444'}
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      opacity={comboActive ? 0.95 : 0.65}
                    />
                    <g transform="rotate(-42 50 48)">
                      <path
                        d="M47 18 L50 10 L53 18 L53 56 L47 56 Z"
                        fill="url(#comboBladeGlow)"
                        stroke="#78350f"
                        strokeWidth="1"
                      />
                      <rect x="41" y="55" width="18" height="4.5" rx="2" fill="url(#comboRimGold)" stroke="#451a03" strokeWidth="0.9" />
                      <rect x="48" y="59.5" width="4" height="10" rx="1.2" fill="#451a03" stroke="#d97706" strokeWidth="0.8" />
                    </g>
                    <g transform="rotate(42 50 48)">
                      <path
                        d="M47 18 L50 10 L53 18 L53 56 L47 56 Z"
                        fill="url(#comboBladeGlow)"
                        stroke="#78350f"
                        strokeWidth="1"
                      />
                      <rect x="41" y="55" width="18" height="4.5" rx="2" fill="url(#comboRimGold)" stroke="#451a03" strokeWidth="0.9" />
                      <rect x="48" y="59.5" width="4" height="10" rx="1.2" fill="#451a03" stroke="#d97706" strokeWidth="0.8" />
                    </g>
                    <path
                      d="M50 38 L52.5 45.5 L60 48 L52.5 50.5 L50 58 L47.5 50.5 L40 48 L47.5 45.5 Z"
                      fill="#fef9c3"
                      opacity={comboActive ? 1 : 0.72}
                    />
                  </svg>

                  {comboCdActive && (
                    <span className="pointer-events-none absolute inset-[12%] overflow-hidden rounded-full">
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 origin-bottom bg-black/72"
                        style={{ transform: `scaleY(${comboCdRatio})` }}
                      />
                      <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[clamp(10px,1.3vw,13px)] font-extrabold tabular-nums text-amber-100">
                        {Math.ceil(comboCooldownSec)}s
                      </span>
                    </span>
                  )}

                  {comboActive && comboCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="font-display pointer-events-none absolute -top-[calc(3*var(--hud-u))] right-0 rounded border border-amber-300 bg-rose-950/95 px-[calc(3.5*var(--hud-u))] text-[calc(7.5*var(--hud-u))] font-black leading-tight tabular-nums text-amber-200 shadow"
                    >
                      {comboCount}
                    </span>
                  )}

                  <span
                    aria-hidden="true"
                    className={`font-display pointer-events-none -bottom-[calc(3*var(--hud-u))] left-1/2 absolute -translate-x-1/2 whitespace-nowrap rounded-[3px] border px-[calc(6*var(--hud-u))] py-[calc(0.5*var(--hud-u))] text-[calc(7.8*var(--hud-u))] font-black leading-tight shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
                      comboActive
                        ? 'border-amber-200 bg-gradient-to-b from-amber-500 via-amber-600 to-amber-800 text-[#1c0c02]'
                        : comboCdActive
                          ? 'border-stone-500/80 bg-stone-950/95 text-stone-300'
                          : 'border-[#d4a44d] bg-gradient-to-b from-[#3d210b] to-[#1a0d04] text-amber-100'
                    }`}
                  >
                    {comboCdActive ? `${Math.ceil(comboCooldownSec)}s` : 'คอมโบ'}
                  </span>
                </button>
              </div>
            );
          })()}

          {/* AUTO Satellite (Tap = toggle ON/OFF, Hold = open settings) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setAutoPressed(true);
              autoHoldFiredRef.current = false;
              clearAutoHoldTimer();
              autoHoldTimerRef.current = window.setTimeout(() => {
                autoHoldFiredRef.current = true;
                setAutoPressed(false);
                onOpenAutoSettings?.();
              }, 420);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setAutoPressed(false);
              clearAutoHoldTimer();
              if (!autoHoldFiredRef.current) {
                onToggleAutoHunt?.();
              }
            }}
            onPointerLeave={() => {
              setAutoPressed(false);
              clearAutoHoldTimer();
            }}
            onPointerCancel={() => {
              setAutoPressed(false);
              clearAutoHoldTimer();
            }}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="ออโต้ (แตะเพื่อเปิด/ปิด · กดค้างเพื่อตั้งค่า)"
            aria-pressed={autoHuntEnabled}
            title="แตะ: เปิด/ปิดออโต้ · กดค้าง: ตั้งค่าระยะและสกิล"
            className={`tactile-hud-btn pointer-events-auto relative aspect-[214/180] w-[calc(58*var(--hud-u))] shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-amber-300 ${
              autoHuntEnabled
                ? 'brightness-120 drop-shadow-[0_0_16px_rgba(251,191,36,0.95)]'
                : 'drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] hover:brightness-110'
            }`}
            style={{ transform: autoPressed ? 'scale(0.89)' : 'scale(1)' }}
          >
            <img
              src="/ui/hud_4390/btn_auto.png"
              alt="ออโต้"
              draggable={false}
              className={`pointer-events-none block h-full w-full select-none object-contain ${
                autoHuntEnabled ? 'saturate-125' : ''
              }`}
            />
            <span
              aria-hidden="true"
              className={`font-display pointer-events-none absolute bottom-[calc(2*var(--hud-u))] left-[46%] -translate-x-1/2 whitespace-nowrap text-[calc(8.2*var(--hud-u))] font-black leading-none tracking-tight ${
                autoHuntEnabled
                  ? 'text-emerald-950 drop-shadow-[0_1px_0_rgba(254,240,138,0.95)]'
                  : 'text-[#1c1004]'
              }`}
            >
              ออโต้
            </span>
          </button>

          {/* Horizontal Side-by-Side Potions (H & G) directly under AUTO */}
          {(onUseHpPotion || onUseDivineElixir) && (
            <div className="flex shrink-0 items-center gap-[calc(4*var(--hud-u))]">
              {onUseDivineElixir && (
                <button
                  type="button"
                  disabled={!pvpActive && !canDrinkElixir}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (pvpActive) {
                      onUseDivineElixir();
                      return;
                    }
                    if (!canDrinkElixir) return;
                    setElixirPressed(true);
                    onUseDivineElixir();
                  }}
                  onPointerUp={() => setElixirPressed(false)}
                  onPointerLeave={() => setElixirPressed(false)}
                  onPointerCancel={() => setElixirPressed(false)}
                  aria-label={
                    pvpActive
                      ? 'ถูกล็อคระหว่าง PVP (ห้ามฟื้นฟูเลือด)'
                      : `ฟื้นฟูเซราฟิมสวรรค์ (G) · ฟื้น 50% นาน 3 วิ · คงเหลือ ${divineElixirs}`
                  }
                  title={
                    pvpActive
                      ? 'สถานะ PVP: ห้ามใช้ยาฟื้นฟูพลังชีวิตทุกชนิด'
                      : `ฟื้นฟูเซราฟิมสวรรค์ [G] · ฟื้น HP 50% นาน 3 วิ (คูลดาวน์ 10 วิ · คงเหลือ ${divineElixirs})`
                  }
                  className={`tactile-hud-btn knight-hud-circle-ring pointer-events-auto relative aspect-square w-[calc(28*var(--hud-u))] shrink-0 rounded-full p-[calc(2.5*var(--hud-u))] focus-visible:outline-2 focus-visible:outline-sky-300 ${
                    pvpActive
                      ? 'cursor-not-allowed opacity-55 grayscale border-rose-500/70'
                      : elixirHotActive
                        ? 'knight-hud-circle-ring-divine brightness-120'
                        : canDrinkElixir
                          ? 'brightness-110 drop-shadow-[0_0_10px_rgba(56,189,248,0.55)] hover:brightness-120'
                          : 'cursor-not-allowed opacity-65 grayscale-[30%]'
                  }`}
                  style={{ transform: elixirPressed ? 'scale(0.89)' : 'scale(1)' }}
                >
                  <span className="pointer-events-none relative block h-full w-full overflow-hidden rounded-full">
                    <img
                      src={resolveAssetUrl(DIVINE_ELIXIR_ICON_URL)}
                      alt=""
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className={`block h-full w-full select-none object-contain ${
                        elixirCdActive || pvpActive ? 'brightness-40 saturate-50' : ''
                      }`}
                    />
                    {pvpActive ? (
                      <span className="absolute inset-0 flex items-center justify-center bg-rose-950/55">
                        <Ban className="h-4 w-4 text-rose-400" aria-hidden="true" />
                      </span>
                    ) : (
                      elixirCdActive && (
                        <>
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 origin-bottom bg-black/70"
                            style={{ transform: `scaleY(${elixirCdRatio})` }}
                          />
                          <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[clamp(9.5px,1.2vw,12.5px)] font-extrabold tabular-nums text-sky-100 drop-shadow-[0_1px_3px_rgba(0,0,0,1)]">
                            {divineElixirCooldown.toFixed(1)}
                          </span>
                        </>
                      )
                    )}
                  </span>
                  <span
                    aria-hidden="true"
                    className="font-display pointer-events-none absolute -top-[calc(3*var(--hud-u))] right-0 rounded border border-sky-300/85 bg-stone-950/95 px-[calc(3*var(--hud-u))] text-[calc(7*var(--hud-u))] font-extrabold leading-tight text-sky-200"
                  >
                    G
                  </span>
                  {autoDivineElixirEnabled && (
                    <span
                      aria-hidden="true"
                      className="font-display pointer-events-none absolute -top-[calc(3*var(--hud-u))] left-0 rounded border border-sky-300/80 bg-sky-950/95 px-[calc(2.2*var(--hud-u))] text-[calc(5.8*var(--hud-u))] font-black leading-tight text-sky-200"
                    >
                      A
                    </span>
                  )}
                  <span className="font-display pointer-events-none absolute -bottom-[calc(3*var(--hud-u))] right-0 rounded border border-amber-300/85 bg-stone-950/95 px-[calc(3*var(--hud-u))] text-[calc(7.5*var(--hud-u))] font-extrabold leading-tight tabular-nums text-amber-100">
                    {divineElixirs}
                  </span>
                </button>
              )}

              {onUseHpPotion && (
                <button
                  type="button"
                  disabled={!pvpActive && !canDrinkHpPotion}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (pvpActive) {
                      onUseHpPotion();
                      return;
                    }
                    if (!canDrinkHpPotion) return;
                    setPotionPressed(true);
                    onUseHpPotion();
                  }}
                  onPointerUp={() => setPotionPressed(false)}
                  onPointerLeave={() => setPotionPressed(false)}
                  onPointerCancel={() => setPotionPressed(false)}
                  aria-label={
                    pvpActive
                      ? 'ถูกล็อคระหว่าง PVP (ห้ามฟื้นฟูเลือด)'
                      : `ยาฟื้นพลัง HP (H) · ฟื้น 20% นาน 5 วิ · คงเหลือ ${hpPotions}`
                  }
                  title={
                    pvpActive
                      ? 'สถานะ PVP: ห้ามใช้ยาฟื้นฟูพลังชีวิตทุกชนิด'
                      : `ยาฟื้นพลัง HP [H] · ฟื้น 20% นาน 5 วิ (คูลดาวน์ 5 วิ · คงเหลือ ${hpPotions})`
                  }
                  className={`tactile-hud-btn knight-hud-circle-ring pointer-events-auto relative aspect-square w-[calc(28*var(--hud-u))] shrink-0 rounded-full p-[calc(2.5*var(--hud-u))] focus-visible:outline-2 focus-visible:outline-rose-300 ${
                    pvpActive
                      ? 'cursor-not-allowed opacity-55 grayscale border-rose-500/70'
                      : hpHotActive
                        ? 'brightness-120 drop-shadow-[0_0_14px_rgba(74,222,128,0.9)]'
                        : canDrinkHpPotion
                          ? 'brightness-110 drop-shadow-[0_0_10px_rgba(244,63,94,0.55)] hover:brightness-120'
                          : 'cursor-not-allowed opacity-65 grayscale-[30%]'
                  }`}
                  style={{ transform: potionPressed ? 'scale(0.89)' : 'scale(1)' }}
                >
                  <span className="pointer-events-none relative block h-full w-full overflow-hidden rounded-full">
                    <img
                      src={resolveAssetUrl('/ui/btn-potion.webp')}
                      alt=""
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className={`block h-full w-full select-none object-contain ${
                        hpCdActive || pvpActive ? 'brightness-40 saturate-50' : ''
                      }`}
                    />
                    {pvpActive ? (
                      <span className="absolute inset-0 flex items-center justify-center bg-rose-950/55">
                        <Ban className="h-4 w-4 text-rose-400" aria-hidden="true" />
                      </span>
                    ) : (
                      hpCdActive && (
                        <>
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 origin-bottom bg-black/65"
                            style={{ transform: `scaleY(${hpCdRatio})` }}
                          />
                          <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[clamp(9.5px,1.2vw,12.5px)] font-extrabold tabular-nums text-emerald-100 drop-shadow-[0_1px_3px_rgba(0,0,0,1)]">
                            {hpPotionCooldown.toFixed(1)}
                          </span>
                        </>
                      )
                    )}
                  </span>
                  <span
                    aria-hidden="true"
                    className="font-display pointer-events-none absolute -top-[calc(3*var(--hud-u))] right-0 rounded border border-emerald-300/80 bg-stone-950/95 px-[calc(3*var(--hud-u))] text-[calc(7*var(--hud-u))] font-extrabold leading-tight text-emerald-200"
                  >
                    H
                  </span>
                  {autoHpPotionEnabled && (
                    <span
                      aria-hidden="true"
                      className="font-display pointer-events-none absolute -top-[calc(3*var(--hud-u))] left-0 rounded border border-emerald-300/80 bg-emerald-950/95 px-[calc(2.2*var(--hud-u))] text-[calc(5.8*var(--hud-u))] font-black leading-tight text-emerald-200"
                    >
                      A
                    </span>
                  )}
                  <span className="font-display pointer-events-none absolute -bottom-[calc(3*var(--hud-u))] right-0 rounded border border-amber-300/85 bg-stone-950/95 px-[calc(3*var(--hud-u))] text-[calc(7.5*var(--hud-u))] font-extrabold leading-tight tabular-nums text-amber-100">
                    {hpPotions}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Middle Column: Jump stacked cleanly above Slide */}
        <div className="flex shrink-0 flex-col items-center gap-[calc(6*var(--hud-u))] pb-[calc(2*var(--hud-u))]">
          {/* Upper-Left Satellite: Jump (offset slightly inward along arc) */}
          <div className="relative flex translate-x-[calc(4*var(--hud-u))] flex-col items-center">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setJumpPressed(true);
                onJump();
              }}
              onPointerUp={() => setJumpPressed(false)}
              onPointerLeave={() => setJumpPressed(false)}
              onPointerCancel={() => setJumpPressed(false)}
              aria-label="กระโดด"
              className={`tactile-hud-btn pointer-events-auto relative aspect-[221/218] w-[calc(57*var(--hud-u))] shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-sky-300 ${
                isAirborne || isPlunging
                  ? 'brightness-125 drop-shadow-[0_0_14px_rgba(103,232,249,0.9)]'
                  : 'drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] hover:brightness-110'
              }`}
              style={{ transform: jumpPressed ? 'scale(0.89)' : 'scale(1)' }}
            >
              <img
                src="/ui/hud_4390/btn_jump.png"
                alt="กระโดด"
                draggable={false}
                className="pointer-events-none block h-full w-full select-none object-contain"
              />
            </button>
          </div>

          {/* Lower-Left Satellite: Slide (C) with 1.7s Cooldown Display */}
          {(() => {
            const slideCdActive = !isSliding && slideCooldownSec > 0.05;
            const slideCdRatio = Math.min(
              1,
              Math.max(0, slideCooldownSec / Math.max(0.1, slideMaxCooldownSec)),
            );
            return (
              <div className="relative flex flex-col items-center">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (slideCdActive) return;
                    setSlidePressed(true);
                    onSlide();
                  }}
                  onPointerUp={() => setSlidePressed(false)}
                  onPointerLeave={() => setSlidePressed(false)}
                  onPointerCancel={() => setSlidePressed(false)}
                  aria-label={
                    slideCdActive
                      ? `สไลด์กำลังคูลดาวน์ (เหลือ ${slideCooldownSec.toFixed(1)} วิ)`
                      : 'สไลด์ (C)'
                  }
                  className={`tactile-hud-btn pointer-events-auto relative aspect-[223/207] w-[calc(57*var(--hud-u))] shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-amber-300 ${
                    isSliding
                      ? characterClass === 'mage'
                        ? 'brightness-125 drop-shadow-[0_0_14px_rgba(192,132,252,0.95)]'
                        : characterClass === 'assassin'
                          ? 'brightness-125 drop-shadow-[0_0_14px_rgba(244,63,94,0.95)]'
                          : characterClass === 'knight'
                            ? 'brightness-125 drop-shadow-[0_0_14px_rgba(250,204,21,0.95)]'
                            : 'brightness-125 drop-shadow-[0_0_14px_rgba(74,222,128,0.95)]'
                      : slideCdActive
                        ? 'brightness-75 grayscale-[55%] drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]'
                        : 'drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] hover:brightness-110'
                  }`}
                  style={{ transform: slidePressed ? 'scale(0.89)' : 'scale(1)' }}
                >
                  <span className="pointer-events-none relative block h-full w-full overflow-hidden rounded-full">
                    <img
                      src="/ui/hud_4390/btn_slide.png"
                      alt="สไลด์"
                      draggable={false}
                      className={`block h-full w-full select-none object-contain ${
                        slideCdActive ? 'brightness-50 saturate-50' : ''
                      }`}
                    />
                    {slideCdActive && (
                      <>
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 origin-bottom bg-black/68"
                          style={{ transform: `scaleY(${slideCdRatio})` }}
                        />
                        <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[clamp(10px,1.25vw,13px)] font-extrabold tabular-nums text-amber-100 drop-shadow-[0_1px_3px_rgba(0,0,0,1)]">
                          {slideCooldownSec.toFixed(1)}
                        </span>
                      </>
                    )}
                  </span>
                  <span
                    aria-hidden="true"
                    className="font-display pointer-events-none absolute right-[calc(4*var(--hud-u))] top-[calc(2*var(--hud-u))] rounded border border-amber-300/80 bg-stone-950/95 px-[calc(3.5*var(--hud-u))] text-[calc(7.5*var(--hud-u))] font-extrabold text-amber-200"
                  >
                    C
                  </span>
                </button>
              </div>
            );
          })()}
        </div>

        {/* Far-Right Column: Transform Medallion above Large Attack Medallion */}
        <div className="flex shrink-0 flex-col items-center gap-[calc(6*var(--hud-u))]">
          <div className="relative flex flex-col items-center">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setTransformPressed(true);
                onToggleTransform();
              }}
              onPointerUp={() => setTransformPressed(false)}
              onPointerLeave={() => setTransformPressed(false)}
              onPointerCancel={() => setTransformPressed(false)}
              aria-pressed={isTransformed}
              aria-label={
                !transformUnlocked && !isTransformed
                  ? 'โหมดแปลงร่างถูกล็อค · ทำเควสหัวหน้าหมู่บ้านที่ Lv.30'
                  : isTransformed
                    ? `คืนร่างปกติ (R) · เหลือ ${formatCountdown(Math.ceil(transformRemainingSec))}`
                    : transformCdActive
                      ? `สกิลแปลงร่างกำลังคูลดาวน์ (เหลือ ${Math.ceil(transformCooldownSec)} วิ)`
                      : isAssassin
                        ? `แปลงร่างเงาหมาป่าทมิฬ (R) · ใบคัมภีร์ ${transformScrolls} ใบ`
                        : `แปลงร่างเทวปีก (R) · ใบคัมภีร์ ${transformScrolls} ใบ`
              }
              title={
                !transformUnlocked && !isTransformed
                  ? 'โหมดแปลงร่างถูกล็อค (ต้อง Lv.30 และทำเควสหัวหน้าหมู่บ้าน)'
                  : isTransformed
                    ? `คืนร่าง (R) · เหลือ ${formatCountdown(Math.ceil(transformRemainingSec))}`
                    : transformCdActive
                      ? `คูลดาวน์แปลงร่าง: เหลือ ${Math.ceil(transformCooldownSec)} วินาที`
                      : isAssassin
                        ? `แปลงร่างเงาหมาป่าทมิฬ (R) · ใช้ใบคัมภีร์ 1 ใบ (มี ${transformScrolls} ใบ)`
                        : `แปลงร่างเทวปีก (R) · ใช้ใบคัมภีร์ 1 ใบ (มี ${transformScrolls} ใบ)`
              }
              className={`tactile-hud-btn pointer-events-auto relative aspect-[221/206] w-[calc(59*var(--hud-u))] shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-sky-300 ${
                isDivine
                  ? isAssassin
                    ? 'brightness-120 drop-shadow-[0_0_16px_rgba(244,63,94,0.92)]'
                    : 'brightness-120 drop-shadow-[0_0_16px_rgba(56,189,248,0.9)]'
                  : !transformUnlocked
                    ? 'opacity-60 grayscale-[75%] drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]'
                    : transformCdActive
                      ? 'brightness-75 grayscale-[55%] drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]'
                      : canActivateTransform
                        ? 'drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] hover:brightness-110'
                        : 'opacity-65 grayscale-[45%] drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]'
              }`}
              style={{ transform: transformPressed ? 'scale(0.9)' : 'scale(1)' }}
            >
              <span className="pointer-events-none relative block h-full w-full overflow-hidden rounded-full">
                <img
                  src="/ui/hud_4390/btn_transform.png"
                  alt="แปลงร่าง"
                  draggable={false}
                  className={`block h-full w-full select-none object-contain ${
                    transformCdActive ? 'brightness-45 saturate-50' : ''
                  }`}
                />
                {transformCdActive && (
                  <>
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 origin-bottom bg-black/70"
                      style={{ transform: `scaleY(${transformCdRatio})` }}
                    />
                    <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[clamp(10px,1.3vw,13px)] font-extrabold tabular-nums text-amber-100 drop-shadow-[0_1px_3px_rgba(0,0,0,1)]">
                      {Math.ceil(transformCooldownSec)}s
                    </span>
                  </>
                )}
              </span>
              {!transformUnlocked && !isTransformed && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <span className="flex h-[calc(22*var(--hud-u))] w-[calc(22*var(--hud-u))] items-center justify-center rounded-full border border-amber-300/80 bg-stone-950/90 shadow-md">
                    <Lock className="h-[calc(13*var(--hud-u))] w-[calc(13*var(--hud-u))] text-amber-300" />
                  </span>
                </span>
              )}
              <span
                aria-hidden="true"
                className={`font-display pointer-events-none absolute right-[calc(4*var(--hud-u))] top-[calc(2*var(--hud-u))] rounded border px-[calc(3.5*var(--hud-u))] text-[calc(7.5*var(--hud-u))] font-extrabold leading-tight ${
                  isDivine
                    ? isAssassin
                      ? 'border-rose-300 bg-rose-950/95 text-rose-200'
                      : 'border-sky-200 bg-sky-950/95 text-sky-200'
                    : 'border-amber-300/80 bg-stone-950/95 text-amber-200'
                }`}
              >
                R
              </span>
              {!isTransformed && (
                <span
                  aria-hidden="true"
                  className={`font-display pointer-events-none absolute left-[calc(4*var(--hud-u))] top-[calc(2*var(--hud-u))] rounded border px-[calc(3.5*var(--hud-u))] text-[calc(7.5*var(--hud-u))] font-extrabold leading-tight tabular-nums ${
                    !transformUnlocked
                      ? 'border-stone-500/80 bg-stone-950/95 text-stone-300'
                      : transformScrolls > 0
                        ? 'border-amber-300/85 bg-stone-950/95 text-amber-100'
                        : 'border-rose-400/70 bg-rose-950/95 text-rose-200'
                  }`}
                >
                  x{transformScrolls}
                </span>
              )}
            </button>
          </div>

          <div className="relative flex flex-col items-center">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setAttackPressed(true);
                onPunch();
              }}
              onPointerUp={() => setAttackPressed(false)}
              onPointerLeave={() => setAttackPressed(false)}
              onPointerCancel={() => setAttackPressed(false)}
              aria-label={
                isOrb
                  ? 'โจมตีระยะไกล (ยิงเวทจากคฑา)'
                  : isBow
                    ? 'โจมตีระยะไกล (ยิงธนู)'
                    : isAssassin
                      ? isTransformed
                        ? 'โจมตี (กรงเล็บเงาหมาป่า)'
                        : 'โจมตี (กริชคู่)'
                      : armorEquipped || isDivine
                        ? 'โจมตี (ฟันดาบคู่)'
                        : 'โจมตี'
              }
              className={`tactile-hud-btn pointer-events-auto relative aspect-[308/310] w-[calc(77*var(--hud-u))] shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-amber-300 ${
                isSliding
                  ? 'brightness-125 drop-shadow-[0_0_16px_rgba(52,211,153,0.9)]'
                  : autoAttackActive
                    ? 'brightness-115 drop-shadow-[0_0_16px_rgba(251,191,36,0.9)]'
                    : isPlunging
                      ? 'drop-shadow-[0_0_14px_rgba(103,232,249,0.8)]'
                      : isDivine
                        ? isAssassin
                          ? 'drop-shadow-[0_0_16px_rgba(244,63,94,0.88)]'
                          : 'drop-shadow-[0_0_16px_rgba(56,189,248,0.85)]'
                        : 'drop-shadow-[0_5px_14px_rgba(0,0,0,0.9)] hover:brightness-110'
              }`}
              style={{ transform: attackPressed ? 'scale(0.90)' : 'scale(1)' }}
            >
              <img
                src="/ui/hud_4390/btn_attack.png"
                alt="โจมตี"
                draggable={false}
                className="pointer-events-none block h-full w-full select-none object-contain"
              />

              {isSliding ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-emerald-300/90 bg-stone-950/95 px-1.5 py-[1px] text-[7.5px] font-extrabold text-emerald-200 shadow"
                >
                  {isRanged ? 'หันยิง!' : 'หมุนฟัน!'}
                </span>
              ) : autoAttackActive ? (
                <span
                  aria-hidden="true"
                  className="font-display pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-amber-300/90 bg-stone-950/95 px-1.5 py-[1px] text-[7.5px] font-extrabold tracking-wider text-amber-200 shadow"
                >
                  AUTO
                </span>
              ) : null}

              {!isRanged && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-[22%] left-1/2 flex -translate-x-1/2 items-center gap-1"
                >
                  {[1, 2, 3].map((step) => (
                    <span
                      key={step}
                      className={`h-[calc(5.5*var(--hud-u))] w-[calc(5.5*var(--hud-u))] rotate-45 transition-colors duration-150 ${
                        comboStep === step
                          ? isDivine
                            ? isAssassin
                              ? 'bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.95)]'
                              : 'bg-sky-300 shadow-[0_0_6px_rgba(125,211,252,0.95)]'
                            : 'bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.95)]'
                          : 'bg-amber-200/25'
                      }`}
                    />
                  ))}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
      ) : (
        /* PC Desktop Bottom-Right 2x4 Ornate Rounded-Square Action Grid */
        <div
          className="pointer-events-auto grid shrink-0 grid-cols-4 gap-x-[calc(4.5*var(--hud-u))] gap-y-[calc(4.5*var(--hud-u))] pb-[calc(1*var(--hud-u))]"
          aria-label="ปุ่มควบคุมพีซี"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Row 1, Col 1: [G] Elixir */}
          {onUseDivineElixir ? (
            <button
              type="button"
              disabled={!pvpActive && !canDrinkElixir}
              onClick={() => onUseDivineElixir()}
              title={`ฟื้นฟูเซราฟิมสวรรค์ [G] · คงเหลือ ${divineElixirs}`}
              aria-label="ฟื้นฟูเซราฟิมสวรรค์ [G]"
              className={`tactile-hud-btn relative flex h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))] flex-col items-center justify-center overflow-hidden rounded-[calc(6*var(--hud-u))] border-[1.5px] bg-gradient-to-b from-[#2b1e13]/95 via-[#17100a]/95 to-[#0d0805]/95 shadow-[0_4px_12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,228,166,0.22)] transition ${
                pvpActive
                  ? 'cursor-not-allowed border-rose-500/70 opacity-55 grayscale'
                  : elixirHotActive
                    ? 'border-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.8)]'
                    : canDrinkElixir
                      ? 'border-[#cfa15a]/90 hover:border-amber-300 hover:brightness-115'
                      : 'cursor-not-allowed border-[#7a5d34]/65 opacity-70'
              }`}
            >
              <img
                src={resolveAssetUrl(DIVINE_ELIXIR_ICON_URL)}
                alt=""
                draggable={false}
                className={`mb-[calc(4*var(--hud-u))] h-[calc(18*var(--hud-u))] w-[calc(18*var(--hud-u))] object-contain ${elixirCdActive || pvpActive ? 'brightness-45 saturate-50' : ''}`}
              />
              {pvpActive ? (
                <Ban className="absolute h-[calc(12*var(--hud-u))] w-[calc(12*var(--hud-u))] text-rose-400" aria-hidden="true" />
              ) : elixirCdActive ? (
                <>
                  <span aria-hidden="true" className="absolute inset-0 origin-bottom bg-black/68" style={{ transform: `scaleY(${elixirCdRatio})` }} />
                  <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[calc(9.5*var(--hud-u))] font-extrabold tabular-nums text-sky-100">
                    {divineElixirCooldown.toFixed(1)}
                  </span>
                </>
              ) : null}
              <span className="font-display absolute right-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-sky-300/80 bg-stone-950/90 px-[calc(2*var(--hud-u))] text-[calc(6.2*var(--hud-u))] font-black leading-tight text-sky-200">
                G
              </span>
              {autoDivineElixirEnabled && (
                <span className="font-display absolute left-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-sky-300/80 bg-sky-950/95 px-[calc(1.8*var(--hud-u))] text-[calc(5.6*var(--hud-u))] font-black leading-tight text-sky-200">
                  A
                </span>
              )}
              <span className="font-display pointer-events-none absolute inset-x-0 bottom-[calc(1.2*var(--hud-u))] text-center text-[calc(6.8*var(--hud-u))] font-black leading-none tabular-nums text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
                {divineElixirs}
              </span>
            </button>
          ) : (
            <div className="h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))]" />
          )}

          {/* Row 1, Col 2: [Z] Auto Hunt */}
          <button
            type="button"
            onClick={() => onToggleAutoHunt?.()}
            onContextMenu={(e) => {
              e.preventDefault();
              onOpenAutoSettings?.();
            }}
            title="คลิก: เปิด/ปิดออโต้ [Z] · คลิกขวา: ตั้งค่าระยะและสกิล"
            aria-label="ออโต้ [Z]"
            aria-pressed={autoHuntEnabled}
            className={`tactile-hud-btn relative flex h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))] flex-col items-center justify-center overflow-hidden rounded-[calc(6*var(--hud-u))] border-[1.5px] bg-gradient-to-b from-[#2b1e13]/95 via-[#17100a]/95 to-[#0d0805]/95 shadow-[0_4px_12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,228,166,0.22)] transition ${
              autoHuntEnabled
                ? 'border-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.92)] brightness-115'
                : 'border-[#cfa15a]/90 hover:border-amber-300 hover:brightness-115'
            }`}
          >
            <img
              src="/ui/hud_4390/btn_auto.png"
              alt=""
              draggable={false}
              className="mb-[calc(4*var(--hud-u))] h-[calc(18*var(--hud-u))] w-[calc(18*var(--hud-u))] object-contain"
            />
            <span className="font-display absolute right-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-amber-300/80 bg-stone-950/90 px-[calc(2*var(--hud-u))] text-[calc(6.2*var(--hud-u))] font-black leading-tight text-amber-200">
              Z
            </span>
            <span className="pointer-events-none absolute inset-x-0 bottom-[calc(1.4*var(--hud-u))] text-center text-[calc(6.4*var(--hud-u))] font-extrabold leading-none text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
              ออโต้
            </span>
          </button>

          {/* Row 1, Col 3: [R] Transform */}
          <button
            type="button"
            onClick={() => onToggleTransform()}
            title={!transformUnlocked && !isTransformed ? 'ล็อค (ทำเควส Lv.30)' : isTransformed ? `คืนร่าง [R] · ${formatCountdown(Math.ceil(transformRemainingSec))}` : `แปลงร่าง [R] · ใบคัมภีร์ ${transformScrolls}`}
            aria-label="แปลงร่าง [R]"
            aria-pressed={isTransformed}
            className={`tactile-hud-btn relative flex h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))] flex-col items-center justify-center overflow-hidden rounded-[calc(6*var(--hud-u))] border-[1.5px] bg-gradient-to-b from-[#2b1e13]/95 via-[#17100a]/95 to-[#0d0805]/95 shadow-[0_4px_12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,228,166,0.22)] transition ${
              isDivine
                ? isAssassin
                  ? 'border-rose-300 shadow-[0_0_14px_rgba(244,63,94,0.88)]'
                  : 'border-sky-300 shadow-[0_0_14px_rgba(56,189,248,0.88)]'
                : canActivateTransform
                  ? 'border-[#cfa15a]/90 hover:border-amber-300 hover:brightness-115'
                  : 'border-[#7a5d34]/65 opacity-68 grayscale-[45%]'
            }`}
          >
            <img
              src="/ui/hud_4390/btn_transform.png"
              alt=""
              draggable={false}
              className={`mb-[calc(4*var(--hud-u))] h-[calc(18*var(--hud-u))] w-[calc(18*var(--hud-u))] object-contain ${transformCdActive ? 'brightness-45 saturate-50' : ''}`}
            />
            {transformCdActive && (
              <>
                <span aria-hidden="true" className="absolute inset-0 origin-bottom bg-black/68" style={{ transform: `scaleY(${transformCdRatio})` }} />
                <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[calc(9.5*var(--hud-u))] font-extrabold tabular-nums text-amber-100">
                  {Math.ceil(transformCooldownSec)}s
                </span>
              </>
            )}
            {!transformUnlocked && !isTransformed && (
              <Lock className="absolute h-[calc(10*var(--hud-u))] w-[calc(10*var(--hud-u))] text-amber-300 drop-shadow" aria-hidden="true" />
            )}
            <span className="font-display absolute right-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-amber-300/80 bg-stone-950/90 px-[calc(2*var(--hud-u))] text-[calc(6.2*var(--hud-u))] font-black leading-tight text-amber-200">
              R
            </span>
            <span className="pointer-events-none absolute inset-x-0 bottom-[calc(1.4*var(--hud-u))] text-center text-[calc(6.4*var(--hud-u))] font-extrabold leading-none text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
              {isTransformed ? 'คืนร่าง' : 'แปลงร่าง'}
            </span>
          </button>

          {/* Row 1, Col 4: [Q] Combo */}
          {onToggleCombo ? (
            <button
              type="button"
              onClick={() => onToggleCombo()}
              title={comboActive ? `คอมโบทำงานอยู่ (${comboCount}) [Q]` : comboCooldownSec > 0.05 ? `คูลดาวน์คอมโบ ${Math.ceil(comboCooldownSec)}s` : 'เปิดโหมดคอมโบ [Q]'}
              aria-label="คอมโบ [Q]"
              aria-pressed={comboActive}
              className={`tactile-hud-btn relative flex h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))] flex-col items-center justify-center overflow-hidden rounded-[calc(6*var(--hud-u))] border-[1.5px] bg-gradient-to-b from-[#331a12]/95 via-[#1c0e0a]/95 to-[#100705]/95 shadow-[0_4px_12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,228,166,0.22)] transition ${
                comboActive
                  ? 'border-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.92)] brightness-115'
                  : comboCooldownSec > 0.05
                    ? 'border-[#7a5d34]/65 opacity-68 grayscale'
                    : 'border-[#d89b52]/90 hover:border-amber-300 hover:brightness-115'
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                className="mb-[calc(4*var(--hud-u))] h-[calc(18*var(--hud-u))] w-[calc(18*var(--hud-u))] select-none"
              >
                <defs>
                  <linearGradient id="pcComboGold" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#fef9c3" />
                    <stop offset="45%" stopColor="#fbbf24" />
                    <stop offset="100%" stopColor="#ea580c" />
                  </linearGradient>
                </defs>
                <circle cx="50" cy="48" r="37" fill="#2c0b0e" stroke="#f59e0b" strokeWidth="4" />
                <g transform="rotate(-42 50 48)">
                  <path d="M47 16 L50 8 L53 16 L53 58 L47 58 Z" fill="url(#pcComboGold)" stroke="#451a03" strokeWidth="1.2" />
                  <rect x="40" y="57" width="20" height="5" rx="2" fill="#fde68a" stroke="#451a03" strokeWidth="1" />
                </g>
                <g transform="rotate(42 50 48)">
                  <path d="M47 16 L50 8 L53 16 L53 58 L47 58 Z" fill="url(#pcComboGold)" stroke="#451a03" strokeWidth="1.2" />
                  <rect x="40" y="57" width="20" height="5" rx="2" fill="#fde68a" stroke="#451a03" strokeWidth="1" />
                </g>
                <path d="M50 37 L53 45 L61 48 L53 51 L50 59 L47 51 L39 48 L47 45 Z" fill="#fef9c3" />
              </svg>
              {!comboActive && comboCooldownSec > 0.05 && (
                <span className="font-display absolute inset-0 z-10 flex items-center justify-center bg-black/68 text-[calc(9.5*var(--hud-u))] font-extrabold tabular-nums text-amber-100">
                  {Math.ceil(comboCooldownSec)}s
                </span>
              )}
              {comboActive && comboCount > 0 && (
                <span className="font-display absolute left-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-amber-300 bg-rose-950/95 px-[calc(2*var(--hud-u))] text-[calc(6*var(--hud-u))] font-black leading-tight tabular-nums text-amber-200">
                  {comboCount}
                </span>
              )}
              <span className="font-display absolute right-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-amber-300/80 bg-stone-950/90 px-[calc(2*var(--hud-u))] text-[calc(6.2*var(--hud-u))] font-black leading-tight text-amber-200">
                Q
              </span>
              <span className="pointer-events-none absolute inset-x-0 bottom-[calc(1.4*var(--hud-u))] text-center text-[calc(6.4*var(--hud-u))] font-extrabold leading-none text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
                คอมโบ
              </span>
            </button>
          ) : (
            <div className="h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))]" />
          )}

          {/* Row 2, Col 1: [H] HP Potion */}
          {onUseHpPotion ? (
            <button
              type="button"
              disabled={!pvpActive && !canDrinkHpPotion}
              onClick={() => onUseHpPotion()}
              title={`ยาฟื้นพลัง HP [H] · คงเหลือ ${hpPotions}`}
              aria-label="ยาฟื้นพลัง HP [H]"
              className={`tactile-hud-btn relative flex h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))] flex-col items-center justify-center overflow-hidden rounded-[calc(6*var(--hud-u))] border-[1.5px] bg-gradient-to-b from-[#2b1e13]/95 via-[#17100a]/95 to-[#0d0805]/95 shadow-[0_4px_12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,228,166,0.22)] transition ${
                pvpActive
                  ? 'cursor-not-allowed border-rose-500/70 opacity-55 grayscale'
                  : hpHotActive
                    ? 'border-emerald-300 shadow-[0_0_14px_rgba(74,222,128,0.8)]'
                    : canDrinkHpPotion
                      ? 'border-[#cfa15a]/90 hover:border-amber-300 hover:brightness-115'
                      : 'cursor-not-allowed border-[#7a5d34]/65 opacity-70'
              }`}
            >
              <img
                src={resolveAssetUrl('/ui/btn-potion.webp')}
                alt=""
                draggable={false}
                className={`mb-[calc(4*var(--hud-u))] h-[calc(18*var(--hud-u))] w-[calc(18*var(--hud-u))] object-contain ${hpCdActive || pvpActive ? 'brightness-45 saturate-50' : ''}`}
              />
              {pvpActive ? (
                <Ban className="absolute h-[calc(12*var(--hud-u))] w-[calc(12*var(--hud-u))] text-rose-400" aria-hidden="true" />
              ) : hpCdActive ? (
                <>
                  <span aria-hidden="true" className="absolute inset-0 origin-bottom bg-black/68" style={{ transform: `scaleY(${hpCdRatio})` }} />
                  <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[calc(9.5*var(--hud-u))] font-extrabold tabular-nums text-emerald-100">
                    {hpPotionCooldown.toFixed(1)}
                  </span>
                </>
              ) : null}
              <span className="font-display absolute right-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-emerald-300/80 bg-stone-950/90 px-[calc(2*var(--hud-u))] text-[calc(6.2*var(--hud-u))] font-black leading-tight text-emerald-200">
                H
              </span>
              {autoHpPotionEnabled && (
                <span className="font-display absolute left-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-emerald-300/80 bg-emerald-950/95 px-[calc(1.8*var(--hud-u))] text-[calc(5.6*var(--hud-u))] font-black leading-tight text-emerald-200">
                  A
                </span>
              )}
              <span className="font-display pointer-events-none absolute inset-x-0 bottom-[calc(1.2*var(--hud-u))] text-center text-[calc(6.8*var(--hud-u))] font-black leading-none tabular-nums text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
                {hpPotions}
              </span>
            </button>
          ) : (
            <div className="h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))]" />
          )}

          {/* Row 2, Col 2: [C] Slide */}
          <button
            type="button"
            onClick={() => onSlide()}
            title="สไลด์ / หลบ [C / Shift]"
            aria-label="สไลด์ [C]"
            className={`tactile-hud-btn relative flex h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))] flex-col items-center justify-center overflow-hidden rounded-[calc(6*var(--hud-u))] border-[1.5px] bg-gradient-to-b from-[#2b1e13]/95 via-[#17100a]/95 to-[#0d0805]/95 shadow-[0_4px_12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,228,166,0.22)] transition ${
              isSliding
                ? 'border-emerald-300 shadow-[0_0_14px_rgba(52,211,153,0.85)]'
                : slideCooldownSec > 0.05
                  ? 'border-[#7a5d34]/65 opacity-68 grayscale'
                  : 'border-[#cfa15a]/90 hover:border-amber-300 hover:brightness-115'
            }`}
          >
            <img
              src="/ui/hud_4390/btn_slide.png"
              alt=""
              draggable={false}
              className={`mb-[calc(4*var(--hud-u))] h-[calc(18*var(--hud-u))] w-[calc(18*var(--hud-u))] object-contain ${!isSliding && slideCooldownSec > 0.05 ? 'brightness-45 saturate-50' : ''}`}
            />
            {!isSliding && slideCooldownSec > 0.05 && (
              <>
                <span
                  aria-hidden="true"
                  className="absolute inset-0 origin-bottom bg-black/68"
                  style={{ transform: `scaleY(${Math.min(1, Math.max(0, slideCooldownSec / Math.max(0.1, slideMaxCooldownSec)))})` }}
                />
                <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[calc(9.5*var(--hud-u))] font-extrabold tabular-nums text-amber-100">
                  {slideCooldownSec.toFixed(1)}
                </span>
              </>
            )}
            <span className="font-display absolute right-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-amber-300/80 bg-stone-950/90 px-[calc(2*var(--hud-u))] text-[calc(6.2*var(--hud-u))] font-black leading-tight text-amber-200">
              C
            </span>
            <span className="pointer-events-none absolute inset-x-0 bottom-[calc(1.4*var(--hud-u))] text-center text-[calc(6.4*var(--hud-u))] font-extrabold leading-none text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
              สไลด์
            </span>
          </button>

          {/* Row 2, Col 3: [Space] Jump */}
          <button
            type="button"
            onClick={() => onJump()}
            title="กระโดด [Space]"
            aria-label="กระโดด [Space]"
            className={`tactile-hud-btn relative flex h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))] flex-col items-center justify-center overflow-hidden rounded-[calc(6*var(--hud-u))] border-[1.5px] bg-gradient-to-b from-[#2b1e13]/95 via-[#17100a]/95 to-[#0d0805]/95 shadow-[0_4px_12px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,228,166,0.22)] transition ${
              isAirborne || isPlunging
                ? 'border-sky-300 shadow-[0_0_14px_rgba(103,232,249,0.88)]'
                : 'border-[#cfa15a]/90 hover:border-amber-300 hover:brightness-115'
            }`}
          >
            <img
              src="/ui/hud_4390/btn_jump.png"
              alt=""
              draggable={false}
              className="mb-[calc(4*var(--hud-u))] h-[calc(18*var(--hud-u))] w-[calc(18*var(--hud-u))] object-contain"
            />
            <span className="pointer-events-none absolute inset-x-0 bottom-[calc(1.4*var(--hud-u))] text-center text-[calc(6.4*var(--hud-u))] font-extrabold leading-none text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
              กระโดด
            </span>
          </button>

          {/* Row 2, Col 4: [F] Attack */}
          <button
            type="button"
            onClick={() => onPunch()}
            title="โจมตี [F / J]"
            aria-label="โจมตี [F]"
            className={`tactile-hud-btn relative flex h-[calc(28*var(--hud-u))] w-[calc(28*var(--hud-u))] flex-col items-center justify-center overflow-hidden rounded-[calc(6*var(--hud-u))] border-[1.5px] bg-gradient-to-b from-[#4c1c12]/95 via-[#2c0e09]/95 to-[#150604]/95 shadow-[0_4px_14px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(254,215,170,0.3)] transition ${
              autoAttackActive
                ? 'border-amber-300 shadow-[0_0_15px_rgba(251,191,36,0.92)] brightness-115'
                : 'border-[#e09f52]/95 hover:border-amber-200 hover:brightness-115'
            }`}
          >
            <img
              src="/ui/hud_4390/btn_attack.png"
              alt=""
              draggable={false}
              className="mb-[calc(4*var(--hud-u))] h-[calc(19*var(--hud-u))] w-[calc(19*var(--hud-u))] object-contain"
            />
            {autoAttackActive && (
              <span className="font-display absolute left-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-amber-300/90 bg-stone-950/90 px-[calc(2*var(--hud-u))] text-[calc(5.2*var(--hud-u))] font-black leading-tight text-amber-200">
                AUTO
              </span>
            )}
            <span className="font-display absolute right-[calc(1.8*var(--hud-u))] top-[calc(1.5*var(--hud-u))] rounded border border-amber-300/80 bg-stone-950/90 px-[calc(2*var(--hud-u))] text-[calc(6.2*var(--hud-u))] font-black leading-tight text-amber-200">
              F
            </span>
            <span className="pointer-events-none absolute inset-x-0 bottom-[calc(1.4*var(--hud-u))] text-center text-[calc(6.6*var(--hud-u))] font-black leading-none text-amber-50 drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
              โจมตี
            </span>
          </button>
        </div>
      )}
    </div>
  );
});
