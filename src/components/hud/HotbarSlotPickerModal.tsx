import React, { useMemo, useState } from 'react';
import { FlaskConical, Lock, Sparkles, Trash2 } from 'lucide-react';
import type { ActiveBuffHudItem } from '../../game/GameEngine';
import {
  fromHotbarItemKey,
  getHotbarItemCount,
  getHotbarItemMeta,
  HOTBAR_BUFF_POTION_IDS,
  HOTBAR_GENERAL_ITEM_IDS,
  type HotbarConsumableItemId,
  toHotbarItemKey,
} from '../../game/hotbar';
import type { InventoryState } from '../../game/inventory';
import type { CharacterClass } from '../../game/mapData';
import { getSkillById, getSkillsForClassAndForm } from '../../game/skillConfig';
import { BagItemIcon, SkillIconBadge } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export interface HotbarSlotPickerModalProps {
  slotIndex: number;
  characterClass: CharacterClass;
  form: 'normal' | 'seraph';
  currentEntry: string;
  learnedSkills: string[];
  inventory: InventoryState;
  activeBuffs: ActiveBuffHudItem[];
  onAssign: (entryId: string) => void;
  onClose: () => void;
}

export const HotbarSlotPickerModal: React.FC<HotbarSlotPickerModalProps> = React.memo(
  ({
    slotIndex,
    characterClass,
    form,
    currentEntry,
    learnedSkills,
    inventory,
    activeBuffs,
    onAssign,
    onClose,
  }) => {
    const [tab, setTab] = useState<'skills' | 'items'>(() =>
      currentEntry && fromHotbarItemKey(currentEntry) ? 'items' : 'skills',
    );

    const formSkills = useMemo(
      () => getSkillsForClassAndForm(characterClass, form),
      [characterClass, form],
    );

    const currentItemId = currentEntry ? fromHotbarItemKey(currentEntry) : null;
    const currentSkill = currentEntry && !currentItemId ? getSkillById(currentEntry) : null;
    const currentItemMeta = currentItemId ? getHotbarItemMeta(currentItemId) : null;

    const renderItemCard = (itemId: HotbarConsumableItemId) => {
      const meta = getHotbarItemMeta(itemId);
      const count = getHotbarItemCount(itemId, inventory);
      const entryKey = toHotbarItemKey(itemId);
      const isSelected = currentEntry === entryKey;
      const buffActive = activeBuffs.find((b) => b.skillId === itemId && b.remainingSec > 0);
      return (
        <button
          key={itemId}
          type="button"
          onClick={() => {
            onAssign(entryKey);
            onClose();
          }}
          className={`flex items-center gap-2.5 rounded-lg border p-2 text-left transition-colors ${
            isSelected
              ? 'border-amber-300 bg-amber-950/55 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
              : buffActive
                ? 'border-emerald-400/55 bg-emerald-950/35 hover:border-emerald-300/80'
                : 'border-amber-500/30 bg-stone-950/80 hover:border-amber-300/70 hover:bg-stone-900/90'
          }`}
        >
          <div className="relative h-10 w-10 shrink-0 rounded-md border border-amber-400/45 bg-stone-900/95 p-1">
            <BagItemIcon itemId={itemId} characterClass={characterClass} className="h-full w-full" />
            <span
              className={`font-display absolute -bottom-1 -right-1 rounded border px-1 text-[9px] font-black leading-tight tabular-nums ${
                count > 0
                  ? 'border-amber-300/80 bg-stone-950 text-amber-100'
                  : 'border-stone-600 bg-stone-950 text-stone-400'
              }`}
            >
              {count > 999 ? '999+' : count}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11.5px] font-extrabold text-amber-100">
                {meta.nameTh}
              </span>
              {buffActive ? (
                <span className="shrink-0 rounded border border-emerald-400/60 bg-emerald-950/80 px-1.5 py-0.5 text-[9px] font-bold tabular-nums text-emerald-200">
                  {Math.ceil(buffActive.remainingSec)}s
                </span>
              ) : meta.durationLabelTh ? (
                <span className="shrink-0 rounded border border-sky-400/40 bg-sky-950/60 px-1.5 py-0.5 text-[9px] font-bold text-sky-200">
                  {meta.durationLabelTh}
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-amber-200/75">
              {meta.shortEffect}
            </div>
          </div>
        </button>
      );
    };

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 backdrop-blur-[2px]"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label={`ตั้งค่าช่อง ${slotIndex + 1}`}
      >
        <div
          className="w-[min(95vw,660px)]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <OrnateModalFrame
            title={`ตั้งค่าช่องลัด [${slotIndex + 1}] · ${form === 'seraph' ? 'ร่างแปลงร่าง' : 'แถบหลัก'}`}
            onClose={onClose}
            bodyClassName="px-3.5 py-3 max-h-[82dvh] overflow-y-auto"
          >
            <div className="space-y-3 text-xs text-amber-100">
              {/* Current Slot Status + Clear */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-stone-950/85 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-display flex h-7 w-7 shrink-0 items-center justify-center rounded border border-amber-300/80 bg-amber-950/70 text-xs font-black text-amber-100">
                    {slotIndex + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] text-amber-200/70">กำลังใส่อยู่ในช่องนี้</div>
                    <div className="truncate text-[12px] font-extrabold text-amber-100">
                      {currentSkill
                        ? currentSkill.nameTh
                        : currentItemMeta
                          ? currentItemMeta.nameTh
                          : 'ช่องว่าง (ยังไม่ใส่สกิลหรือไอเทม)'}
                    </div>
                  </div>
                </div>

                {currentEntry && (
                  <button
                    type="button"
                    onClick={() => {
                      onAssign('');
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-rose-400/55 bg-rose-950/55 px-2.5 py-1.5 text-[11px] font-extrabold text-rose-100 hover:bg-rose-900/70"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>ล้างช่อง</span>
                  </button>
                )}
              </div>

              {/* Category Tabs */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab('skills')}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-[12px] font-extrabold transition-colors ${
                    tab === 'skills'
                      ? 'border-amber-300 bg-gradient-to-b from-amber-700/75 to-amber-950/85 text-amber-100 shadow-[0_0_10px_rgba(251,191,36,0.25)]'
                      : 'border-amber-500/30 bg-stone-950/75 text-amber-200/75 hover:border-amber-400/55'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>สกิล ({formSkills.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('items')}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-[12px] font-extrabold transition-colors ${
                    tab === 'items'
                      ? 'border-emerald-300 bg-gradient-to-b from-emerald-800/75 to-emerald-950/85 text-emerald-100 shadow-[0_0_10px_rgba(52,211,153,0.25)]'
                      : 'border-amber-500/30 bg-stone-950/75 text-amber-200/75 hover:border-amber-400/55'
                  }`}
                >
                  <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>ยาบัพ &amp; ไอเทม</span>
                </button>
              </div>

              {tab === 'skills' ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {formSkills.map((sk) => {
                    const isLearned = sk.form === 'seraph' || learnedSkills.includes(sk.id);
                    const isSelected = currentEntry === sk.id;
                    return (
                      <button
                        key={sk.id}
                        type="button"
                        disabled={!isLearned}
                        aria-disabled={!isLearned}
                        onClick={() => {
                          if (!isLearned) return;
                          onAssign(sk.id);
                          onClose();
                        }}
                        className={`flex items-center gap-2.5 rounded-lg border p-2 text-left transition-colors ${
                          !isLearned
                            ? 'cursor-not-allowed border-stone-700/60 bg-stone-950/60 opacity-55'
                            : isSelected
                              ? 'border-amber-300 bg-amber-950/55 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                              : sk.isBuff
                                ? 'border-emerald-400/40 bg-emerald-950/20 hover:border-emerald-300/75'
                                : 'border-amber-500/30 bg-stone-950/80 hover:border-amber-300/70 hover:bg-stone-900/90'
                        }`}
                      >
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-amber-400/45 bg-stone-900 p-0.5">
                          <SkillIconBadge
                            icon={sk.icon}
                            alt={sk.nameTh}
                            className={`h-full w-full ${!isLearned ? 'grayscale brightness-75' : ''}`}
                          />
                          {!isLearned && (
                            <span
                              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45"
                              aria-hidden="true"
                            >
                              <Lock className="h-4 w-4 text-amber-200/90 drop-shadow" />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span
                              className={`truncate text-[11.5px] font-extrabold ${
                                isLearned ? 'text-amber-100' : 'text-stone-300'
                              }`}
                            >
                              {sk.nameTh}
                            </span>
                            <span
                              className={`inline-flex shrink-0 items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                                isLearned
                                  ? 'border-emerald-400/50 bg-emerald-950/70 text-emerald-200'
                                  : 'border-stone-500/60 bg-stone-900 text-stone-300'
                              }`}
                            >
                              {!isLearned && <Lock className="h-2.5 w-2.5" aria-hidden="true" />}
                              {isLearned ? 'เรียนแล้ว' : `ล็อค · Lv.${sk.level}`}
                            </span>
                          </div>
                          <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-amber-200/75">
                            {isLearned ? sk.descTh : `ต้องเรียนรู้สกิลนี้ก่อนจึงจะวางลงช่องลัดได้ (Lv.${sk.level})`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="mb-1.5 text-[11px] font-extrabold text-sky-200">
                      ยาบัพ (Cash Buff Potions)
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {HOTBAR_BUFF_POTION_IDS.map((id) => renderItemCard(id))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 text-[11px] font-extrabold text-amber-200">
                      ยาฟื้นพลัง &amp; ไอเทมใช้งานด่วน
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {HOTBAR_GENERAL_ITEM_IDS.map((id) => renderItemCard(id))}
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
