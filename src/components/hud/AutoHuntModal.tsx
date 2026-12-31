import React, { useEffect, useState } from 'react';
import {
  Flame,
  FlaskConical,
  Lock,
  PackageOpen,
  Power,
  RotateCcw,
  Sparkles,
  Swords,
  Target,
  X,
} from 'lucide-react';
import type { CharacterClass } from '../../game/mapData';
import {
  getBuffSkillsForClass,
  getSkillById,
  getSkillsForClassAndForm,
} from '../../game/skillConfig';
import {
  CASH_POTION_DEFS,
  CASH_POTION_IDS,
  type CashPotionId,
} from '../../game/inventory';
import type { AutoHuntSkillOrderMode } from '../../game/settings';
import { SkillIconBadge } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export interface AutoHuntConfigPatch {
  radius?: number;
  skillOrderMode?: AutoHuntSkillOrderMode;
  skills?: string[];
  buffs?: string[];
  autoPotions?: CashPotionId[];
  autoPickup?: boolean;
  autoHpPotion?: boolean;
  autoHpThreshold?: number;
  autoDivineElixir?: boolean;
  autoDivineThreshold?: number;
  autoTransform?: boolean;
}

export interface AutoHuntModalProps {
  characterClass: CharacterClass;
  learnedSkills: string[];
  enabled: boolean;
  radius: number; // 5..15m
  skillOrderMode: AutoHuntSkillOrderMode;
  autoSkills: string[]; // 9 slots (3x3 combat skills)
  autoBuffs: string[]; // configured class buffs
  autoPotions: CashPotionId[]; // configured auto-use buff/support potions
  cashPotions: Record<CashPotionId, number>;
  autoPickup: boolean;
  autoHpPotion: boolean;
  autoHpThreshold: number;
  autoDivineElixir: boolean;
  autoDivineThreshold: number;
  autoTransform: boolean;
  transformScrolls: number;
  transformUnlocked: boolean;
  isTransformed: boolean;
  hpPotions: number;
  divineElixirs: number;
  onToggleEnabled: () => void;
  onChangeRadius: (radius: number) => void;
  onChangeSkills: (skills: string[]) => void;
  onChangeBuffs: (buffs: string[]) => void;
  onChangeConfig: (patch: AutoHuntConfigPatch) => void;
  onClose: () => void;
}

type AutoModalTab = 'skills' | 'buffs';

export const AutoHuntModal: React.FC<AutoHuntModalProps> = React.memo(
  ({
    characterClass,
    learnedSkills,
    enabled,
    radius,
    skillOrderMode,
    autoSkills,
    autoBuffs,
    autoPotions,
    cashPotions,
    autoPickup,
    autoHpPotion,
    autoHpThreshold,
    autoDivineElixir,
    autoDivineThreshold,
    autoTransform,
    transformScrolls,
    transformUnlocked,
    isTransformed,
    hpPotions,
    divineElixirs,
    onToggleEnabled,
    onChangeRadius,
    onChangeSkills,
    onChangeBuffs,
    onChangeConfig,
    onClose,
  }) => {
    const [activeTab, setActiveTab] = useState<AutoModalTab>('skills');
    const [selectedSlot, setSelectedSlot] = useState<number | null>(null);

    const allNormalCombatSkills = getSkillsForClassAndForm(characterClass, 'normal').filter(
      (sk) => !sk.isBuff,
    );
    const learnedCombatList = allNormalCombatSkills.filter((sk) => learnedSkills.includes(sk.id));
    const seraphSkills = getSkillsForClassAndForm(characterClass, 'seraph');
    const classBuffSkills = getBuffSkillsForClass(characterClass);

    const slots = Array.from({ length: 9 }, (_, i) => {
      const sid = autoSkills[i] ?? '';
      const sk = getSkillById(sid);
      return sk && !sk.isBuff && sk.form === 'normal' ? sid : '';
    });

    const activeBuffCount =
      classBuffSkills.filter(
        (sk) => autoBuffs.includes(sk.id) && learnedSkills.includes(sk.id),
      ).length + autoPotions.length;

    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [onClose]);

    const handleAssignSkill = (skillId: string) => {
      const next = [...slots];
      const existingIdx = next.indexOf(skillId);
      if (existingIdx !== -1) {
        next[existingIdx] = '';
      }
      if (selectedSlot !== null && selectedSlot >= 0 && selectedSlot < 9) {
        next[selectedSlot] = skillId;
        setSelectedSlot(null);
      } else {
        const emptyIdx = next.indexOf('');
        if (emptyIdx !== -1) {
          next[emptyIdx] = skillId;
        } else {
          next[8] = skillId;
        }
      }
      onChangeSkills(next);
    };

    const handleClearSlot = (idx: number) => {
      const next = [...slots];
      next[idx] = '';
      onChangeSkills(next);
    };

    const handleClearAll = () => {
      onChangeSkills(Array(9).fill(''));
      setSelectedSlot(null);
    };

    const handleToggleBuff = (buffId: string) => {
      if (!learnedSkills.includes(buffId)) return;
      const exists = autoBuffs.includes(buffId);
      const next = exists ? autoBuffs.filter((id) => id !== buffId) : [...autoBuffs, buffId];
      onChangeBuffs(next);
    };

    const handleToggleAutoPotion = (potionId: CashPotionId) => {
      const exists = autoPotions.includes(potionId);
      if (exists) {
        onChangeConfig({ autoPotions: autoPotions.filter((id) => id !== potionId) });
        return;
      }
      const targetGroup = CASH_POTION_DEFS[potionId].group;
      const filtered = autoPotions.filter((id) => CASH_POTION_DEFS[id].group !== targetGroup);
      onChangeConfig({ autoPotions: [...filtered, potionId] });
    };

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/35 p-2.5 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auto-hunt-heading"
      >
        {/* Positioned compactly so player can still see the live 5-15m 3D radius ring around their character */}
        <div
          className="w-[min(95vw,580px)] max-h-[92dvh]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <OrnateModalFrame
            title="ตั้งค่าต่อสู้อัตโนมัติ (AUTO)"
            headingId="auto-hunt-heading"
            onClose={onClose}
            bodyClassName="max-h-[79dvh] overflow-y-auto bag-scroll"
          >
            <div className="space-y-2.5 px-1 py-1 text-[11px] text-amber-100">
              {/* Top Row: Master Toggle + Radius 5-15m Slider */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-stone-950/88 px-3 py-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
                      <Target className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      <span>ระยะค้นหา & เก็บไอเทม</span>
                    </span>
                    <span className="font-display rounded border border-amber-300/60 bg-amber-950/75 px-2 py-0.5 text-xs font-black tabular-nums text-amber-200">
                      {radius} เมตร
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={15}
                    step={1}
                    value={radius}
                    onChange={(e) => onChangeRadius(Number(e.target.value))}
                    aria-label="ระยะค้นหามอนสเตอร์และเก็บไอเทม 5 ถึง 15 เมตร"
                    className="h-2 w-full cursor-pointer appearance-none rounded-full bg-stone-800 accent-amber-400"
                  />
                  <div className="flex justify-between text-[9.5px] font-bold text-amber-200/70 tabular-nums">
                    <span>5 ม.</span>
                    <span>10 ม.</span>
                    <span>15 ม.</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onToggleEnabled}
                  className={`knight-btn knight-ornate-btn inline-flex !min-h-[2.45rem] min-w-[116px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-1.5 text-xs font-extrabold ${
                    enabled
                      ? 'knight-ornate-btn-active text-emerald-100'
                      : 'text-amber-100'
                  }`}
                >
                  <Power className={`h-3.5 w-3.5 ${enabled ? 'text-emerald-300' : 'text-amber-300'}`} />
                  <span>{enabled ? 'กำลังทำงาน' : 'เปิดออโต้'}</span>
                </button>
              </div>

              {/* Auto-Pickup, Auto-Transform & Auto-Potion Controls */}
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-amber-400/35 bg-stone-950/85 p-2.5 sm:grid-cols-2">
                {/* Auto Walk & Pickup Item */}
                <div className="flex items-center justify-between gap-2 rounded-md border border-amber-400/25 bg-black/35 px-2.5 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <PackageOpen className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="truncate text-[10.5px] font-extrabold text-amber-100">
                        เดินเก็บไอเทมอัตโนมัติ
                      </div>
                      <div className="truncate text-[9px] text-amber-200/70">
                        เก็บดรอปในรัศมี {radius} เมตร
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoPickup}
                    onClick={() => onChangeConfig({ autoPickup: !autoPickup })}
                    className={`shrink-0 rounded-md border px-2.5 py-1 text-[10px] font-extrabold transition ${
                      autoPickup
                        ? 'border-emerald-400/80 bg-emerald-900/75 text-emerald-100'
                        : 'border-stone-600/80 bg-stone-900 text-stone-300'
                    }`}
                  >
                    {autoPickup ? 'เปิดอยู่' : 'ปิดอยู่'}
                  </button>
                </div>

                {/* Auto-Transform (requires Transform Scroll) */}
                <div className="flex items-center justify-between gap-2 rounded-md border border-violet-400/35 bg-black/35 px-2.5 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Flame className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-violet-100">
                        <span className="truncate">แปลงร่างออโต้</span>
                        <span className="rounded bg-violet-950/85 px-1.5 py-0.5 text-[8.5px] font-black tabular-nums text-violet-200 border border-violet-400/40">
                          คัมภีร์ {transformScrolls}
                        </span>
                      </div>
                      <div className="truncate text-[9px] text-violet-200/75">
                        {!transformUnlocked
                          ? 'ยังไม่ปลดล็อคเควส Lv.30 (ไม่ทำงาน)'
                          : transformScrolls <= 0
                            ? 'ไม่มีใบคัมภีร์แปลงร่าง (ไม่ทำงาน)'
                            : 'ใช้ใบคัมภีร์แปลงร่างอัตโนมัติ'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoTransform}
                    onClick={() => onChangeConfig({ autoTransform: !autoTransform })}
                    className={`shrink-0 rounded-md border px-2.5 py-1 text-[10px] font-extrabold transition ${
                      autoTransform
                        ? transformUnlocked && transformScrolls > 0
                          ? 'border-violet-400/85 bg-violet-900/75 text-violet-100'
                          : 'border-amber-400/70 bg-amber-950/75 text-amber-200'
                        : 'border-stone-600/80 bg-stone-900 text-stone-300'
                    }`}
                  >
                    {autoTransform ? 'เปิดอยู่' : 'ปิดอยู่'}
                  </button>
                </div>

                {/* Auto HP Potion [H] */}
                <div className="space-y-1.5 rounded-md border border-emerald-400/30 bg-black/35 px-2.5 py-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FlaskConical className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                      <span className="truncate text-[10.5px] font-extrabold text-emerald-200">
                        กดยา HP [H] ({hpPotions})
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoHpPotion}
                      onClick={() => onChangeConfig({ autoHpPotion: !autoHpPotion })}
                      className={`shrink-0 rounded border px-2 py-0.5 text-[9.5px] font-extrabold transition ${
                        autoHpPotion
                          ? 'border-emerald-400/80 bg-emerald-900/75 text-emerald-100'
                          : 'border-stone-600/80 bg-stone-900 text-stone-300'
                      }`}
                    >
                      {autoHpPotion ? 'เปิด' : 'ปิด'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[9.5px] text-amber-100/80">
                    <span>กดใช้เมื่อ HP ต่ำกว่า</span>
                    <strong className="font-display text-emerald-200 tabular-nums">
                      ≤ {autoHpThreshold}%
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={95}
                    step={5}
                    value={autoHpThreshold}
                    disabled={!autoHpPotion}
                    onChange={(e) => onChangeConfig({ autoHpThreshold: Number(e.target.value) })}
                    aria-label="เกณฑ์กดยาฟื้นพลัง HP อัตโนมัติ"
                    className={`h-1.5 w-full cursor-pointer appearance-none rounded-full bg-stone-800 accent-emerald-400 ${
                      !autoHpPotion ? 'opacity-45 cursor-not-allowed' : ''
                    }`}
                  />
                </div>

                {/* Auto Divine Elixir [G] */}
                <div className="space-y-1.5 rounded-md border border-sky-400/30 bg-black/35 px-2.5 py-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FlaskConical className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                      <span className="truncate text-[10.5px] font-extrabold text-sky-200">
                        น้ำยาศักดิ์สิทธิ์ [G] ({divineElixirs})
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoDivineElixir}
                      onClick={() => onChangeConfig({ autoDivineElixir: !autoDivineElixir })}
                      className={`shrink-0 rounded border px-2 py-0.5 text-[9.5px] font-extrabold transition ${
                        autoDivineElixir
                          ? 'border-sky-400/80 bg-sky-900/75 text-sky-100'
                          : 'border-stone-600/80 bg-stone-900 text-stone-300'
                      }`}
                    >
                      {autoDivineElixir ? 'เปิด' : 'ปิด'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[9.5px] text-amber-100/80">
                    <span>กดใช้เมื่อ HP ต่ำกว่า</span>
                    <strong className="font-display text-sky-200 tabular-nums">
                      ≤ {autoDivineThreshold}%
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={85}
                    step={5}
                    value={autoDivineThreshold}
                    disabled={!autoDivineElixir}
                    onChange={(e) => onChangeConfig({ autoDivineThreshold: Number(e.target.value) })}
                    aria-label="เกณฑ์กดน้ำยาศักดิ์สิทธิ์อัตโนมัติ"
                    className={`h-1.5 w-full cursor-pointer appearance-none rounded-full bg-stone-800 accent-sky-400 ${
                      !autoDivineElixir ? 'opacity-45 cursor-not-allowed' : ''
                    }`}
                  />
                </div>
              </div>

              {/* Separate Tabs: Skill Page vs Buff Page */}
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-amber-400/35 bg-stone-950/90 p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('skills')}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-extrabold transition ${
                    activeTab === 'skills'
                      ? 'border border-amber-300/75 bg-amber-900/65 text-amber-100 shadow-inner'
                      : 'border border-transparent text-amber-200/70 hover:bg-stone-900/70 hover:text-amber-100'
                  }`}
                >
                  <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>หน้าสกิล (ต่อสู้)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('buffs')}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-extrabold transition ${
                    activeTab === 'buffs'
                      ? 'border border-emerald-300/75 bg-emerald-900/55 text-emerald-100 shadow-inner'
                      : 'border border-transparent text-amber-200/70 hover:bg-stone-900/70 hover:text-amber-100'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>หน้าบัพ / ยาบัพ</span>
                  <span className="rounded bg-black/50 px-1.5 py-0.5 text-[9px] font-black tabular-nums text-emerald-200">
                    {activeBuffCount}
                  </span>
                </button>
              </div>

              {/* Page 1: Combat Skills (3x3 Normal Grid + Auto Transformed Info) */}
              {activeTab === 'skills' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-stone-950/85 px-2.5 py-2">
                    <span className="text-[10.5px] font-extrabold text-amber-200">
                      โหมดการเรียงใช้สกิล
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeConfig({ skillOrderMode: 'cooldown' })}
                        className={`rounded-md border px-2.5 py-1 text-[10px] font-extrabold transition ${
                          skillOrderMode !== 'sequence'
                            ? 'border-amber-300 bg-amber-800/60 text-amber-50'
                            : 'border-amber-500/30 bg-stone-900 text-amber-200/75 hover:border-amber-300/60'
                        }`}
                      >
                        ใช้วนตามคูลดาวน์
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeConfig({ skillOrderMode: 'sequence' })}
                        className={`rounded-md border px-2.5 py-1 text-[10px] font-extrabold transition ${
                          skillOrderMode === 'sequence'
                            ? 'border-sky-300 bg-sky-800/60 text-sky-50'
                            : 'border-amber-500/30 bg-stone-900 text-amber-200/75 hover:border-amber-300/60'
                        }`}
                      >
                        เรียงตามลำดับ
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[auto_1fr]">
                    {/* Left: 3x3 Auto Combat Skill Grid */}
                    <div className="flex flex-col items-center gap-1.5 rounded-lg border border-amber-400/35 bg-stone-950/85 p-2.5">
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-[10.5px] font-extrabold text-amber-200">
                          ตารางสกิลร่างปกติ (3×3)
                        </span>
                        <button
                          type="button"
                          onClick={handleClearAll}
                          title="ล้างตารางสกิลออโต้"
                          className="inline-flex items-center gap-1 rounded border border-amber-400/35 bg-stone-900 px-1.5 py-0.5 text-[9px] font-bold text-amber-200/85 hover:border-amber-300 hover:text-amber-100"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>ล้าง</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        {slots.map((sid, idx) => {
                          const sk = getSkillById(sid);
                          const isSelected = selectedSlot === idx;
                          return (
                            <div key={idx} className="relative">
                              <button
                                type="button"
                                onClick={() => setSelectedSlot((prev) => (prev === idx ? null : idx))}
                                title={sk ? `[${idx + 1}] ${sk.nameTh}` : `ช่องที่ ${idx + 1} (ว่าง)`}
                                className={`knight-ornate-slot relative flex h-12 w-12 items-center justify-center rounded-md border p-[2px] transition ${
                                  isSelected
                                    ? 'border-amber-300 bg-amber-950/60 ring-2 ring-amber-300'
                                    : 'border-amber-500/45 bg-stone-950 hover:border-amber-300/85'
                                }`}
                              >
                                {sk ? (
                                  <SkillIconBadge icon={sk.icon} alt={sk.nameTh} className="h-full w-full" />
                                ) : (
                                  <span className="text-[9.5px] font-bold text-amber-200/45">{idx + 1}</span>
                                )}
                                <span className="font-display pointer-events-none absolute left-0.5 top-0.5 rounded bg-black/80 px-1 text-[7.5px] font-black leading-tight text-amber-200">
                                  {idx + 1}
                                </span>
                              </button>
                              {sk && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleClearSlot(idx);
                                  }}
                                  aria-label={`เอา ${sk.nameTh} ออก`}
                                  className="absolute -right-1 -top-1 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-rose-300/80 bg-rose-950 text-rose-100 hover:bg-rose-800"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Right: Learned Normal Combat Skills Selector */}
                    <div className="flex flex-col gap-1.5 rounded-lg border border-amber-400/35 bg-stone-950/85 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-extrabold text-amber-200">
                          สกิลโจมตีที่เรียนรู้แล้ว ({learnedCombatList.length})
                        </span>
                        <span className="text-[9px] text-amber-200/70">
                          {selectedSlot !== null
                            ? `แตะสกิลเพื่อใส่ช่อง ${selectedSlot + 1}`
                            : 'แตะเพื่อเพิ่มลงช่องว่าง'}
                        </span>
                      </div>

                      {learnedCombatList.length === 0 ? (
                        <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-amber-500/25 py-6 text-center text-[10.5px] text-amber-200/60">
                          ยังไม่มีสกิลโจมตีที่เรียนรู้
                        </div>
                      ) : (
                        <div className="grid max-h-[168px] grid-cols-4 gap-1.5 overflow-y-auto bag-scroll pr-0.5">
                          {learnedCombatList.map((sk) => {
                            const assignedIdx = slots.indexOf(sk.id);
                            return (
                              <button
                                key={sk.id}
                                type="button"
                                onClick={() => handleAssignSkill(sk.id)}
                                title={`${sk.nameTh} · CD ${sk.cooldown}s`}
                                className={`relative flex flex-col items-center gap-0.5 rounded-md border p-1 transition hover:brightness-115 ${
                                  assignedIdx !== -1
                                    ? 'border-emerald-400/80 bg-emerald-950/35'
                                    : 'border-amber-500/35 bg-stone-900/90 hover:border-amber-300/80'
                                }`}
                              >
                                <div className="relative h-9 w-9 overflow-hidden rounded border border-amber-400/40 bg-stone-950">
                                  <SkillIconBadge icon={sk.icon} alt={sk.nameTh} className="h-full w-full" />
                                  {assignedIdx !== -1 && (
                                    <span className="font-display absolute bottom-0 right-0 rounded-tl bg-emerald-900/95 px-1 text-[8px] font-black text-emerald-100">
                                      #{assignedIdx + 1}
                                    </span>
                                  )}
                                </div>
                                <span className="w-full truncate text-center text-[8px] font-bold leading-tight text-amber-100/90">
                                  {sk.nameTh}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Transformed Form Automatic 4-Skill Rotation Info */}
                  <div className="rounded-lg border border-violet-400/35 bg-stone-950/85 px-2.5 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-violet-200">
                        <Flame className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                        <span>สกิลร่างแปลง (รันอัตโนมัติทั้ง 4 สกิล)</span>
                      </div>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[8.5px] font-bold ${
                          isTransformed
                            ? 'border-violet-300/70 bg-violet-900/70 text-violet-100'
                            : 'border-stone-600/70 bg-stone-900/80 text-stone-300'
                        }`}
                      >
                        {isTransformed ? 'กำลังอยู่ในร่างแปลง' : 'ทำงานอัตโนมัติเมื่อแปลงร่าง'}
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                      {seraphSkills.map((sk, idx) => (
                        <div
                          key={sk.id}
                          title={`${sk.nameTh} · CD ${sk.cooldown}s`}
                          className="flex items-center gap-1.5 rounded border border-violet-400/30 bg-black/40 px-1.5 py-1"
                        >
                          <div className="h-7 w-7 shrink-0 overflow-hidden rounded border border-violet-300/40 bg-stone-950">
                            <SkillIconBadge icon={sk.icon} alt={sk.nameTh} className="h-full w-full" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[8.5px] font-extrabold text-violet-100">
                              {idx + 1}. {sk.nameTh}
                            </div>
                            <div className="text-[7.5px] font-semibold text-violet-200/70 tabular-nums">
                              CD {sk.cooldown}s
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[9.5px] text-amber-100/80">
                      ขณะแปลงร่าง ระบบจะรันสกิลร่างแปลงทั้ง 4 อัตโนมัติ (ไม่ใช้สกิลร่างปกติ) และใช้โจมตีธรรมดาเมื่อสกิลติดคูลดาวน์
                    </p>
                  </div>
                </div>
              )}

              {/* Page 2: Class Support Buffs (works in both Normal and Transformed forms) */}
              {activeTab === 'buffs' && (
                <div className="space-y-2 rounded-lg border border-emerald-400/35 bg-stone-950/85 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-emerald-200">
                      <Sparkles className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                      <span>ตั้งค่าสกิลบัพออโต้ประจำอาชีพ</span>
                    </span>
                    <span className="text-[9.5px] font-semibold text-emerald-200/75">
                      ใช้ได้ทั้งร่างปกติ & ร่างแปลง
                    </span>
                  </div>

                  <div className="space-y-2">
                    {classBuffSkills.map((sk) => {
                      const learned = learnedSkills.includes(sk.id);
                      const enabledBuff = learned && autoBuffs.includes(sk.id);
                      return (
                        <div
                          key={sk.id}
                          className={`flex items-center justify-between gap-2.5 rounded-lg border px-2.5 py-2 transition ${
                            enabledBuff
                              ? 'border-emerald-400/75 bg-emerald-950/35'
                              : learned
                                ? 'border-amber-400/30 bg-black/40'
                                : 'border-stone-700/60 bg-stone-950/70 opacity-65'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-md border border-amber-400/45 bg-stone-950">
                              <SkillIconBadge icon={sk.icon} alt={sk.nameTh} className="h-full w-full" />
                              <span className="font-display absolute bottom-0 left-0 rounded-tr bg-black/85 px-1 text-[7.5px] font-black text-amber-200">
                                Lv.{sk.level}
                              </span>
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-extrabold text-amber-100">
                                  {sk.nameTh}
                                </span>
                                <span className="rounded bg-black/60 px-1.5 py-0.5 text-[8.5px] font-bold text-amber-200/80">
                                  ผล {Math.round((sk.buffDurationSec ?? 0) / 60)} นาที · CD{' '}
                                  {sk.cooldown > 0 ? `${Math.round(sk.cooldown / 60)} นาที` : '0 วิ'}
                                </span>
                              </div>
                              <p className="text-[9.5px] leading-snug text-amber-100/75">
                                {sk.descTh}
                              </p>
                            </div>
                          </div>

                          {learned ? (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={enabledBuff}
                              onClick={() => handleToggleBuff(sk.id)}
                              className={`shrink-0 rounded-md border px-3 py-1.5 text-[10px] font-extrabold transition ${
                                enabledBuff
                                  ? 'border-emerald-300/85 bg-emerald-800/80 text-emerald-50 shadow'
                                  : 'border-stone-600/80 bg-stone-900 text-stone-300 hover:border-amber-400/60'
                              }`}
                            >
                              {enabledBuff ? 'เปิดใช้งาน' : 'ปิดอยู่'}
                            </button>
                          ) : (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-stone-700 bg-stone-900/90 px-2.5 py-1.5 text-[9.5px] font-bold text-stone-400">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              <span>ยังไม่เรียน</span>
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-md border border-emerald-400/25 bg-black/35 px-2.5 py-1.5 text-[9.5px] font-semibold text-emerald-100/85">
                    บัพที่เปิดไว้จะร่ายให้อัตโนมัติทั้งร่างปกติและร่างแปลง (บัพ Lv.5 ใช้ซ้ำได้เมื่อใกล้หมดกระพริบเตือน ≤10 วิ หรือหมดอายุแล้ว)
                  </div>

                  {/* Auto-Use Buff / Support Potions */}
                  <div className="mt-2.5 space-y-2 border-t border-emerald-400/25 pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-sky-200">
                        <FlaskConical className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                        <span>ติดตั้งยาช่วยเหลือ / ยาบัพอัตโนมัติ</span>
                      </span>
                      <span className="text-[9.5px] font-semibold text-sky-200/80 tabular-nums">
                        เลือกแล้ว {autoPotions.length} รายการ
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {CASH_POTION_IDS.map((pid) => {
                        const def = CASH_POTION_DEFS[pid];
                        const owned = cashPotions?.[pid] ?? 0;
                        const enabledPotion = autoPotions.includes(pid);
                        return (
                          <div
                            key={pid}
                            className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 transition ${
                              enabledPotion
                                ? owned > 0
                                  ? 'border-sky-300/80 bg-sky-950/40'
                                  : 'border-amber-400/60 bg-amber-950/30'
                                : 'border-amber-400/25 bg-black/40'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-md border border-amber-400/40 bg-stone-950 p-0.5">
                                <img
                                  src={def.icon}
                                  alt={def.nameTh}
                                  className="h-full w-full object-contain"
                                />
                                <span
                                  className={`font-display absolute bottom-0 right-0 rounded-tl px-1 text-[7.5px] font-black tabular-nums ${
                                    owned > 0
                                      ? 'bg-emerald-950/95 text-emerald-200'
                                      : 'bg-rose-950/95 text-rose-200'
                                  }`}
                                >
                                  {owned}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <div className="truncate text-[10px] font-extrabold text-amber-100">
                                  {def.shortNameTh} · {def.durationLabelTh}
                                </div>
                                <div className="truncate text-[8.5px] text-amber-100/70">
                                  {def.effectTh}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={enabledPotion}
                              onClick={() => handleToggleAutoPotion(pid)}
                              className={`shrink-0 rounded border px-2 py-1 text-[9.5px] font-extrabold transition ${
                                enabledPotion
                                  ? owned > 0
                                    ? 'border-sky-300/85 bg-sky-800/80 text-sky-50'
                                    : 'border-amber-300/80 bg-amber-900/75 text-amber-100'
                                  : 'border-stone-600/80 bg-stone-900 text-stone-300 hover:border-sky-400/60'
                              }`}
                            >
                              {enabledPotion ? 'เปิด' : 'ปิด'}
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded-md border border-sky-400/25 bg-black/35 px-2.5 py-1.5 text-[9px] font-semibold text-sky-100/85">
                      เมื่อเปิดโหมดออโต้ ระบบจะกดใช้ยาบัพที่เลือกให้อัตโนมัติทันทีที่มีในกระเป๋าและบัพหมดอายุ (ยากลุ่มเดียวกันจะเลือกได้ 1 ระดับ)
                    </div>
                  </div>
                </div>
              )}

              <div className="rounded-md border border-amber-400/25 bg-black/35 px-2.5 py-1.5 text-center text-[9.5px] font-semibold text-amber-100/85">
                ค่าที่ตั้งไว้จะถูกบันทึกผูกกับตัวละครในฐานข้อมูลทันที · วงขอบเขตสีทองรอบตัวจะแสดงเฉพาะขณะเปิดหน้านี้
              </div>
            </div>
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);
