import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Lock,
  MapPin,
  Navigation,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  type InventoryState,
  MAX_SAVED_LOCATIONS,
  makeGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  type SavedLocationEntry,
  type SealedOptionScrollEntry,
  SET_PIECE_NAMES_TH,
  UTILITY_SCROLL_DEFS,
  type UtilityScrollId,
} from '../../game/inventory';
import type { CharacterClass } from '../../game/mapData';
import {
  type AllocatedStats,
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  formatSpecialOptionTh,
  type GearPieceSlot,
  type GearSpecialOption,
  SPECIAL_OPTION_RARITY_META,
} from '../../game/progression';
import { BagItemIcon } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export type UtilityScrollModalMode =
  | { kind: 'scroll'; scrollId: UtilityScrollId }
  | { kind: 'sealed'; sealedScrollId: string };

interface UtilityScrollModalProps {
  mode: UtilityScrollModalMode;
  characterClass: CharacterClass;
  inventory: InventoryState;
  allocatedStats: AllocatedStats;
  currentMapId: string;
  currentMapName: string;
  playerX: number;
  playerZ: number;
  onClose: () => void;
  onUseOptionReset: (tier: ArmorSetTier, piece: GearPieceSlot, gearUid?: string) => { ok: boolean; message: string };
  onUseStatReset: () => { ok: boolean; refundedPoints: number; message: string };
  onSaveLocation: (name: string, overwriteId?: string) => { ok: boolean; entry?: SavedLocationEntry; message: string };
  onDeleteLocation: (locationId: string) => { ok: boolean; message: string };
  onWarpToLocation: (locationId: string) => { ok: boolean; message: string };
  onSealGearOptions: (tier: ArmorSetTier, piece: GearPieceSlot, gearUid?: string) => { ok: boolean; sealed?: SealedOptionScrollEntry; message: string };
  onApplySealedOptions: (sealedScrollId: string, tier: ArmorSetTier, piece: GearPieceSlot, gearUid?: string) => { ok: boolean; message: string };
}

interface PendingConfirm {
  title: string;
  description: string;
  detailLines?: string[];
  danger?: boolean;
  confirmLabel: string;
  onConfirm: () => void;
}

interface GearCandidate {
  id: string;
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  requiredLevel: number;
  name: string;
  upgradeLevel: number;
  specialOptions: GearSpecialOption[];
  equipped: boolean;
}

export const UtilityScrollModal: React.FC<UtilityScrollModalProps> = React.memo(
  ({
    mode,
    characterClass,
    inventory,
    allocatedStats,
    currentMapId,
    currentMapName,
    playerX,
    playerZ,
    onClose,
    onUseOptionReset,
    onUseStatReset,
    onSaveLocation,
    onDeleteLocation,
    onWarpToLocation,
    onSealGearOptions,
    onApplySealedOptions,
  }) => {
    const [selectedGearId, setSelectedGearId] = useState<string | null>(null);
    const [locationName, setLocationName] = useState<string>(currentMapName);
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
    const [confirm, setConfirm] = useState<PendingConfirm | null>(null);

    const utilityScrolls = inventory.utilityScrolls;
    const savedLocations = inventory.savedLocations ?? [];
    const sealedScrolls = inventory.sealedOptionScrolls ?? [];

    const activeSealed = useMemo(
      () =>
        mode.kind === 'sealed'
          ? sealedScrolls.find((s) => s.id === mode.sealedScrollId) ?? null
          : null,
      [mode, sealedScrolls],
    );

    const gearCandidates = useMemo<GearCandidate[]>(() => {
      const items = inventory.gearItems ?? [];
      return [...items]
        .filter((g) => g.count > 0)
        .sort((a, b) => {
          const aEq = inventory.equippedGearIds?.[a.piece] === a.id ? 1 : 0;
          const bEq = inventory.equippedGearIds?.[b.piece] === b.id ? 1 : 0;
          if (bEq !== aEq) return bEq - aEq;
          const tierDiff = ARMOR_SET_ORDER.indexOf(b.tier) - ARMOR_SET_ORDER.indexOf(a.tier);
          if (tierDiff !== 0) return tierDiff;
          return b.upgradeLevel - a.upgradeLevel;
        })
        .map((g) => ({
          id: g.id,
          tier: g.tier,
          piece: g.piece,
          requiredLevel: ARMOR_SET_DEFS[g.tier].requiredLevel,
          name: SET_PIECE_NAMES_TH[g.tier][g.piece],
          upgradeLevel: g.upgradeLevel,
          specialOptions: g.specialOptions ?? [],
          equipped: inventory.equippedGearIds?.[g.piece] === g.id,
        }));
    }, [inventory.gearItems, inventory.equippedGearIds]);

    const optionsGearCandidates = useMemo(
      () => gearCandidates.filter((g) => g.specialOptions.length > 0),
      [gearCandidates],
    );

    const sameLevelTargets = useMemo(() => {
      if (!activeSealed) return [];
      return gearCandidates.filter((g) => g.requiredLevel === activeSealed.requiredLevel);
    }, [gearCandidates, activeSealed]);

    const selectedGear = useMemo(() => {
      if (!selectedGearId) return null;
      return gearCandidates.find((g) => g.id === selectedGearId) ?? null;
    }, [gearCandidates, selectedGearId]);

    const totalAllocatedPoints =
      allocatedStats.str + allocatedStats.agi + allocatedStats.int + allocatedStats.vit;

    const modalTitle =
      mode.kind === 'sealed'
        ? 'ใส่ออฟชั่นจากใบกักออฟชั่น'
        : UTILITY_SCROLL_DEFS[mode.scrollId].nameTh;

    const ownedCount =
      mode.kind === 'scroll' ? utilityScrolls?.[mode.scrollId] ?? 0 : activeSealed ? 1 : 0;

    const renderOptionsBadges = (opts: GearSpecialOption[]) => (
      <div className="flex flex-wrap gap-1">
        {opts.map((opt, idx) => {
          const meta = SPECIAL_OPTION_RARITY_META[opt.rarity];
          return (
            <span
              key={`${opt.stat}_${idx}`}
              className="rounded border px-1.5 py-0.5 text-[10px] font-extrabold"
              style={{
                color: meta.colorHex,
                borderColor: `${meta.colorHex}60`,
                backgroundColor: meta.badgeBg,
              }}
            >
              {formatSpecialOptionTh(opt)}
            </span>
          );
        })}
      </div>
    );

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2.5 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget && !confirm) onClose();
        }}
        role="dialog"
        aria-modal="true"
      >
        <div
          className="relative w-[min(95vw,640px)] max-h-[90dvh]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <OrnateModalFrame
            title={modalTitle}
            onClose={onClose}
            bodyClassName="max-h-[76dvh] overflow-y-auto px-3 py-2.5 text-xs text-amber-100"
          >
            {/* Header badge */}
            <div className="mb-3 flex items-center gap-3 rounded-lg border border-amber-500/35 bg-stone-950/85 p-2.5">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-amber-400/50 bg-stone-900 p-0.5">
                <BagItemIcon
                  itemId={mode.kind === 'sealed' ? 'sealed_option_scroll' : mode.scrollId}
                  characterClass={characterClass}
                  className="h-full w-full"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-sm font-black text-amber-200">{modalTitle}</span>
                  <span className="rounded border border-emerald-400/50 bg-emerald-950/80 px-2 py-0.5 text-[10.5px] font-extrabold text-emerald-200">
                    มีในกระเป๋า x{ownedCount}
                  </span>
                </div>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-amber-100/80">
                  {mode.kind === 'sealed'
                    ? activeSealed
                      ? `บรรจุออฟชั่น ${activeSealed.options.length} แถวจาก ${activeSealed.sourceNameTh} (ใช้ได้กับอุปกรณ์ Lv.${activeSealed.requiredLevel} เท่านั้น)`
                      : 'ไม่พบใบกักออฟชั่นนี้แล้ว'
                    : UTILITY_SCROLL_DEFS[mode.scrollId].shortEffect}
                </p>
              </div>
            </div>

            {feedback && (
              <div
                className={`mb-3 rounded-lg border px-3 py-2 text-center text-[11px] font-extrabold ${
                  feedback.ok
                    ? 'border-emerald-400/70 bg-emerald-950/90 text-emerald-100'
                    : 'border-rose-400/70 bg-rose-950/90 text-rose-100'
                }`}
              >
                {feedback.text}
              </div>
            )}

            {/* 1. OPTION RESET SCROLL */}
            {mode.kind === 'scroll' && mode.scrollId === 'option_reset_scroll' && (
              <div className="space-y-2.5">
                <div className="text-[11px] font-extrabold text-amber-200">
                  เลือกอุปกรณ์ที่ต้องการล้างค่าออฟชั่น ({optionsGearCandidates.length} ชิ้น):
                </div>
                {optionsGearCandidates.length === 0 ? (
                  <div className="rounded-lg border border-stone-700/60 bg-stone-950/75 p-4 text-center text-[11px] text-amber-200/75">
                    ยังไม่มีอุปกรณ์ที่มีออฟชั่นพิเศษในกระเป๋า
                  </div>
                ) : (
                  <div className="grid max-h-[220px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                    {optionsGearCandidates.map((item) => {
                      const active = selectedGear?.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedGearId(item.id)}
                          className={`flex items-start gap-2 rounded-lg border p-2 text-left transition ${
                            active
                              ? 'border-purple-300 bg-purple-950/55 ring-1 ring-purple-300'
                              : 'border-amber-500/25 bg-stone-950/80 hover:border-purple-400/60'
                          }`}
                        >
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded border border-amber-400/40 bg-stone-900 p-0.5">
                            <BagItemIcon
                              itemId={makeGearPieceItemId(item.tier, item.piece)}
                              equippedSet={item.tier}
                              characterClass={characterClass}
                              className="h-full w-full"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[10.5px] font-extrabold text-amber-100">
                              {item.name} {item.upgradeLevel > 0 ? `+${item.upgradeLevel}` : ''}
                            </div>
                            <div className="mt-1">{renderOptionsBadges(item.specialOptions)}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedGear && selectedGear.specialOptions.length > 0 && (
                  <div className="rounded-lg border border-purple-400/50 bg-stone-950/90 p-2.5">
                    <div className="mb-1 text-[11px] font-extrabold text-purple-200">
                      ออฟชั่นที่จะถูกล้างออกทั้งหมด ({selectedGear.specialOptions.length} แถว):
                    </div>
                    {renderOptionsBadges(selectedGear.specialOptions)}
                  </div>
                )}

                <button
                  type="button"
                  disabled={!selectedGear || selectedGear.specialOptions.length === 0 || ownedCount <= 0}
                  onClick={() => {
                    if (!selectedGear) return;
                    setConfirm({
                      title: 'ยืนยันการใช้ใบรีออฟชั่น?',
                      description: `ต้องการล้างออฟชั่นทั้งหมดของ "${selectedGear.name}${selectedGear.upgradeLevel > 0 ? ` +${selectedGear.upgradeLevel}` : ''}" เพื่อไขพลังใหม่ใช่หรือไม่?`,
                      detailLines: [
                        `ใช้วัตถุดิบ: ใบรีออฟชั่น 1 ใบ (เหลือ ${ownedCount - 1} ใบ)`,
                        `ออฟชั่นที่จะหายไป: ${selectedGear.specialOptions.map((o) => formatSpecialOptionTh(o)).join(', ')}`,
                      ],
                      danger: true,
                      confirmLabel: 'ยืนยันล้างออฟชั่น',
                      onConfirm: () => {
                        const res = onUseOptionReset(selectedGear.tier, selectedGear.piece, selectedGear.id);
                        setFeedback({ ok: res.ok, text: res.message });
                        if (res.ok) setSelectedGearId(null);
                      },
                    });
                  }}
                  className="knight-btn knight-ornate-btn inline-flex w-full items-center justify-center gap-1.5 rounded-lg border-purple-400/70 px-4 py-2 text-xs font-extrabold text-purple-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>ใช้ใบรีออฟชั่นล้างค่าอุปกรณ์</span>
                </button>
              </div>
            )}

            {/* 2. STAT RESET SCROLL */}
            {mode.kind === 'scroll' && mode.scrollId === 'stat_reset_scroll' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      ['STR', allocatedStats.str, 'text-rose-300'],
                      ['AGI', allocatedStats.agi, 'text-emerald-300'],
                      ['INT', allocatedStats.int, 'text-sky-300'],
                      ['VIT', allocatedStats.vit, 'text-amber-300'],
                    ] as const
                  ).map(([label, val, cls]) => (
                    <div key={label} className="rounded-lg border border-amber-500/30 bg-stone-950/85 p-2 text-center">
                      <div className="text-[10px] font-bold text-amber-200/75">{label}</div>
                      <div className={`font-display text-lg font-black tabular-nums ${cls}`}>+{val}</div>
                    </div>
                  ))}
                </div>
                <div className="rounded-lg border border-amber-400/35 bg-stone-950/85 px-3 py-2 text-center text-[11px] font-extrabold text-amber-100">
                  แต้มสเตตัสที่จะได้รับคืนทั้งหมด: <span className="text-emerald-300">+{totalAllocatedPoints} แต้ม</span>
                </div>
                <button
                  type="button"
                  disabled={totalAllocatedPoints <= 0 || ownedCount <= 0}
                  onClick={() => {
                    setConfirm({
                      title: 'ยืนยันการใช้ใบรีสเตตัส?',
                      description: `ต้องการล้างแต้มสเตตัสที่อัพไว้ทั้งหมดและรับคืน +${totalAllocatedPoints} แต้มใช่หรือไม่?`,
                      detailLines: [`ใช้วัตถุดิบ: ใบรีสเตตัส 1 ใบ (เหลือ ${ownedCount - 1} ใบ)`],
                      confirmLabel: 'ยืนยันรีสเตตัส',
                      onConfirm: () => {
                        const res = onUseStatReset();
                        setFeedback({ ok: res.ok, text: res.message });
                      },
                    });
                  }}
                  className="knight-btn knight-ornate-btn inline-flex w-full items-center justify-center gap-1.5 rounded-lg border-amber-400/70 px-4 py-2 text-xs font-extrabold text-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>ใช้ใบรีสเตตัส (คืน +{totalAllocatedPoints} แต้ม)</span>
                </button>
              </div>
            )}

            {/* 3. LOCATION SAVE SCROLL */}
            {mode.kind === 'scroll' && mode.scrollId === 'location_save_scroll' && (
              <div className="space-y-3">
                <div className="rounded-lg border border-sky-400/40 bg-stone-950/85 p-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-sky-200">
                    <MapPin className="h-3.5 w-3.5 text-sky-300" />
                    <span>จุดยืนปัจจุบัน: {currentMapName}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] tabular-nums text-sky-100/75">
                    พิกัด X: {Math.round(playerX)} · Z: {Math.round(playerZ)} (บันทึกแล้ว {savedLocations.length}/{MAX_SAVED_LOCATIONS} จุด)
                  </div>
                  <div className="mt-2 flex flex-col gap-1.5 sm:flex-row">
                    <input
                      type="text"
                      maxLength={40}
                      value={locationName}
                      onChange={(e) => setLocationName(e.target.value)}
                      placeholder="ตั้งชื่อจุดบันทึก เช่น ลานบอสหิมะ..."
                      className="min-w-0 flex-1 rounded border border-sky-400/45 bg-stone-900 px-2.5 py-1.5 text-xs font-bold text-amber-50 outline-none focus:border-sky-300"
                    />
                    <button
                      type="button"
                      disabled={ownedCount <= 0 || savedLocations.length >= MAX_SAVED_LOCATIONS}
                      onClick={() => {
                        const trimmed = locationName.trim() || currentMapName;
                        setConfirm({
                          title: 'ยืนยันการบันทึกตำแหน่งจุดใหม่?',
                          description: `บันทึกจุดยืนปัจจุบันไว้ในชื่อ "${trimmed}" (${currentMapName})`,
                          detailLines: [`ใช้วัตถุดิบ: ใบบันทึกตำแหน่งจุด 1 ใบ (เหลือ ${ownedCount - 1} ใบ)`],
                          confirmLabel: 'ยืนยันบันทึกจุด',
                          onConfirm: () => {
                            const res = onSaveLocation(trimmed);
                            setFeedback({ ok: res.ok, text: res.message });
                          },
                        });
                      }}
                      className="knight-btn knight-ornate-btn inline-flex shrink-0 items-center justify-center gap-1 rounded border-sky-400/70 px-3 py-1.5 text-[11px] font-extrabold text-sky-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      <span>บันทึกจุดใหม่</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-extrabold text-amber-200">
                    รายการจุดที่บันทึกไว้ ({savedLocations.length}/{MAX_SAVED_LOCATIONS})
                  </div>
                  {savedLocations.length === 0 ? (
                    <div className="rounded-lg border border-stone-700/60 bg-stone-950/75 p-4 text-center text-[11px] text-amber-200/75">
                      ยังไม่มีจุดบันทึกไว้
                    </div>
                  ) : (
                    savedLocations.map((loc, idx) => (
                      <div
                        key={loc.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-stone-950/85 p-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[11px] font-extrabold text-amber-100">
                            {idx + 1}. {loc.name}
                          </div>
                          <div className="text-[10px] text-sky-200/80">
                            {loc.mapNameTh} · X:{Math.round(loc.x)} Z:{Math.round(loc.z)}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={ownedCount <= 0}
                            onClick={() => {
                              const trimmed = locationName.trim() || loc.name;
                              setConfirm({
                                title: 'ยืนยันการเซฟทับจุดเดิม?',
                                description: `เซฟทับ "${loc.name}" ด้วยจุดยืนปัจจุบัน "${trimmed}" (${currentMapName}) ใช่หรือไม่?`,
                                detailLines: [`ใช้วัตถุดิบ: ใบบันทึกตำแหน่งจุด 1 ใบ (เหลือ ${ownedCount - 1} ใบ)`],
                                confirmLabel: 'ยืนยันเซฟทับ',
                                onConfirm: () => {
                                  const res = onSaveLocation(trimmed, loc.id);
                                  setFeedback({ ok: res.ok, text: res.message });
                                },
                              });
                            }}
                            className="rounded border border-amber-400/60 bg-amber-950/80 px-2 py-1 text-[10px] font-extrabold text-amber-100 hover:bg-amber-900 disabled:opacity-40"
                          >
                            เซฟทับ
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirm({
                                title: 'ยืนยันการลบจุดบันทึก?',
                                description: `ต้องการลบจุดบันทึก "${loc.name}" (${loc.mapNameTh}) ใช่หรือไม่?`,
                                danger: true,
                                confirmLabel: 'ยืนยันลบจุด',
                                onConfirm: () => {
                                  const res = onDeleteLocation(loc.id);
                                  setFeedback({ ok: res.ok, text: res.message });
                                },
                              });
                            }}
                            className="rounded border border-rose-400/60 bg-rose-950/80 p-1 text-rose-200 hover:bg-rose-900"
                            title="ลบจุดบันทึก"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* 4. LOCATION WARP SCROLL */}
            {mode.kind === 'scroll' && mode.scrollId === 'location_warp_scroll' && (
              <div className="space-y-2">
                <div className="text-[11px] font-extrabold text-amber-200">
                  เลือกจุดหมายที่บันทึกไว้เพื่อเคลื่อนย้าย ({savedLocations.length}/{MAX_SAVED_LOCATIONS}):
                </div>
                {savedLocations.length === 0 ? (
                  <div className="rounded-lg border border-stone-700/60 bg-stone-950/75 p-4 text-center text-[11px] text-amber-200/75">
                    ยังไม่มีจุดบันทึกไว้ กรุณาซื้อและใช้ "ใบบันทึกตำแหน่งจุด" ก่อน
                  </div>
                ) : (
                  savedLocations.map((loc, idx) => (
                    <div
                      key={loc.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-sky-400/35 bg-stone-950/85 p-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11.5px] font-extrabold text-sky-100">
                          {idx + 1}. {loc.name}
                        </div>
                        <div className="text-[10px] text-amber-100/75">
                          {loc.mapNameTh} {loc.mapId === currentMapId ? '(แผนที่ปัจจุบัน)' : ''} · X:{Math.round(loc.x)} Z:{Math.round(loc.z)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={ownedCount <= 0}
                        onClick={() => {
                          setConfirm({
                            title: 'ยืนยันการเคลื่อนย้าย?',
                            description: `ต้องการเคลื่อนย้ายไปยังจุดบันทึก "${loc.name}" (${loc.mapNameTh}) ใช่หรือไม่?`,
                            detailLines: [`ใช้วัตถุดิบ: ใบเคลื่อนย้ายไปยังจุดบันทึก 1 ใบ (เหลือ ${ownedCount - 1} ใบ)`],
                            confirmLabel: 'ยืนยันเคลื่อนย้าย',
                            onConfirm: () => {
                              const res = onWarpToLocation(loc.id);
                              setFeedback({ ok: res.ok, text: res.message });
                              if (res.ok) onClose();
                            },
                          });
                        }}
                        className="knight-btn knight-ornate-btn inline-flex shrink-0 items-center gap-1 rounded border-sky-400/70 px-3 py-1.5 text-[11px] font-extrabold text-sky-100 disabled:opacity-40"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        <span>เคลื่อนย้าย</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* 5 & 6. UPGRADE SCROLL INFO */}
            {mode.kind === 'scroll' &&
              (mode.scrollId === 'upgrade_protect_scroll' || mode.scrollId === 'upgrade_chance_scroll') && (
                <div className="space-y-3 rounded-lg border border-emerald-400/40 bg-stone-950/85 p-3 text-center">
                  <ShieldCheck className="mx-auto h-8 w-8 text-emerald-300" />
                  <div className="text-xs font-extrabold text-emerald-100">
                    ใช้งานได้ที่หน้า "อัพเกรดอุปกรณ์" ของ NPC ช่างตีเหล็ก
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-100/80">
                    {mode.scrollId === 'upgrade_protect_scroll'
                      ? 'ติ๊กเปิดใช้งาน "ใบป้องกันการลดระดับ" ในหน้าตีบวก ระบบจะป้องกันการลดระดับและความเสียหาย 100% เมื่อตีบวกพลาด'
                      : 'เลือกจำนวนใบที่ต้องการใส่ในหน้าตีบวก แต่ละใบจะเพิ่มโอกาสตีบวกสำเร็จ +1% ทันที'}
                  </p>
                </div>
              )}

            {/* 7A. EMPTY OPTION SEAL SCROLL */}
            {mode.kind === 'scroll' && mode.scrollId === 'option_seal_scroll' && (
              <div className="space-y-3">
                {/* Floating Slot */}
                <div className="rounded-lg border-2 border-dashed border-fuchsia-400/60 bg-stone-950/90 p-3 text-center">
                  {selectedGear ? (
                    <div className="flex flex-col items-center gap-2 sm:flex-row sm:text-left">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-fuchsia-400/60 bg-stone-900 p-0.5">
                        <BagItemIcon
                          itemId={makeGearPieceItemId(selectedGear.tier, selectedGear.piece)}
                          equippedSet={selectedGear.tier}
                          characterClass={characterClass}
                          className="h-full w-full"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-black text-fuchsia-200">
                          {selectedGear.name} {selectedGear.upgradeLevel > 0 ? `+${selectedGear.upgradeLevel}` : ''} (Lv.{selectedGear.requiredLevel})
                        </div>
                        <div className="mt-1">{renderOptionsBadges(selectedGear.specialOptions)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedGearId(null)}
                        className="rounded border border-stone-600 bg-stone-900 px-2 py-1 text-[10px] font-bold text-amber-200"
                      >
                        นำออก
                      </button>
                    </div>
                  ) : (
                    <div className="py-2 text-[11px] font-bold text-fuchsia-200/85">
                      <Lock className="mx-auto mb-1 h-5 w-5 text-fuchsia-300" />
                      เลือกอุปกรณ์ที่มีออฟชั่นด้านล่างเพื่อนำมาวางในช่องกักออฟชั่น
                    </div>
                  )}
                </div>

                <div className="grid max-h-[200px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {optionsGearCandidates.length === 0 ? (
                    <div className="col-span-full rounded-lg border border-stone-700/60 bg-stone-950/75 p-4 text-center text-[11px] text-amber-200/75">
                      ยังไม่มีอุปกรณ์ที่มีออฟชั่นพิเศษในกระเป๋า
                    </div>
                  ) : (
                    optionsGearCandidates.map((item) => {
                      const active = selectedGear?.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedGearId(item.id)}
                          className={`flex items-start gap-2 rounded-lg border p-2 text-left transition ${
                            active
                              ? 'border-fuchsia-300 bg-fuchsia-950/50 ring-1 ring-fuchsia-300'
                              : 'border-amber-500/25 bg-stone-950/80 hover:border-fuchsia-400/60'
                          }`}
                        >
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded border border-amber-400/40 bg-stone-900 p-0.5">
                            <BagItemIcon
                              itemId={makeGearPieceItemId(item.tier, item.piece)}
                              equippedSet={item.tier}
                              characterClass={characterClass}
                              className="h-full w-full"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[10.5px] font-extrabold text-amber-100">
                              {item.name} {item.upgradeLevel > 0 ? `+${item.upgradeLevel}` : ''}
                            </div>
                            <div className="mt-1">{renderOptionsBadges(item.specialOptions)}</div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <button
                  type="button"
                  disabled={!selectedGear || selectedGear.specialOptions.length === 0 || ownedCount <= 0}
                  onClick={() => {
                    if (!selectedGear) return;
                    setConfirm({
                      title: 'ยืนยันการกักออฟชั่นเข้าใบกัก?',
                      description: `ออฟชั่นทั้งหมด ${selectedGear.specialOptions.length} แถวจะถูกดูดออกจาก "${selectedGear.name}" เข้าสู่ใบกักออฟชั่น (Lv.${selectedGear.requiredLevel})`,
                      detailLines: [
                        `ใช้วัตถุดิบ: ใบกักออฟชั่น 1 ใบ (เหลือ ${ownedCount - 1} ใบ)`,
                        `รายละเอียด: ${selectedGear.specialOptions.map((o) => formatSpecialOptionTh(o)).join(', ')}`,
                        `นำไปใส่ได้เฉพาะอุปกรณ์ระดับ Lv.${selectedGear.requiredLevel} เท่านั้น`,
                      ],
                      confirmLabel: 'ยืนยันกักออฟชั่น',
                      onConfirm: () => {
                        const res = onSealGearOptions(selectedGear.tier, selectedGear.piece, selectedGear.id);
                        setFeedback({ ok: res.ok, text: res.message });
                        if (res.ok) setSelectedGearId(null);
                      },
                    });
                  }}
                  className="knight-btn knight-ornate-btn inline-flex w-full items-center justify-center gap-1.5 rounded-lg border-fuchsia-400/70 px-4 py-2 text-xs font-extrabold text-fuchsia-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Lock className="h-4 w-4" />
                  <span>ยืนยันดูดและกักออฟชั่นลงใบ</span>
                </button>
              </div>
            )}

            {/* 7B. FILLED SEALED OPTION SCROLL */}
            {mode.kind === 'sealed' && activeSealed && (
              <div className="space-y-3">
                <div className="rounded-lg border border-fuchsia-400/55 bg-fuchsia-950/35 p-2.5">
                  <div className="mb-1 flex items-center justify-between text-[11px] font-extrabold text-fuchsia-200">
                    <span>ออฟชั่นที่กักไว้ ({activeSealed.options.length} แถว)</span>
                    <span className="rounded bg-fuchsia-900/90 px-2 py-0.5 text-[10px] text-amber-200">
                      ระดับอุปกรณ์ Lv.{activeSealed.requiredLevel}
                    </span>
                  </div>
                  {renderOptionsBadges(activeSealed.options)}
                </div>

                <div className="rounded-lg border-2 border-dashed border-amber-400/55 bg-stone-950/90 p-3 text-center">
                  {selectedGear ? (
                    <div className="flex flex-col items-center gap-2 sm:flex-row sm:text-left">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-amber-400/60 bg-stone-900 p-0.5">
                        <BagItemIcon
                          itemId={makeGearPieceItemId(selectedGear.tier, selectedGear.piece)}
                          equippedSet={selectedGear.tier}
                          characterClass={characterClass}
                          className="h-full w-full"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-black text-amber-100">
                          {selectedGear.name} {selectedGear.upgradeLevel > 0 ? `+${selectedGear.upgradeLevel}` : ''}
                        </div>
                        {selectedGear.specialOptions.length > 0 && (
                          <div className="mt-0.5 text-[10px] font-bold text-rose-300">
                            คำเตือน: อุปกรณ์นี้มีออฟชั่นเดิมอยู่แล้ว การใส่จะเขียนทับของเดิม
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedGearId(null)}
                        className="rounded border border-stone-600 bg-stone-900 px-2 py-1 text-[10px] font-bold text-amber-200"
                      >
                        นำออก
                      </button>
                    </div>
                  ) : (
                    <div className="py-2 text-[11px] font-bold text-amber-200/85">
                      <Sparkles className="mx-auto mb-1 h-5 w-5 text-amber-300" />
                      วางอุปกรณ์ระดับ Lv.{activeSealed.requiredLevel} ที่ต้องการใส่ออฟชั่น
                    </div>
                  )}
                </div>

                <div className="grid max-h-[190px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {sameLevelTargets.length === 0 ? (
                    <div className="col-span-full rounded-lg border border-stone-700/60 bg-stone-950/75 p-4 text-center text-[11px] text-amber-200/75">
                      ไม่พบอุปกรณ์ระดับ Lv.{activeSealed.requiredLevel} ในกระเป๋า
                    </div>
                  ) : (
                    sameLevelTargets.map((item) => {
                      const active = selectedGear?.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedGearId(item.id)}
                          className={`flex items-center gap-2 rounded-lg border p-2 text-left transition ${
                            active
                              ? 'border-amber-300 bg-amber-950/55 ring-1 ring-amber-300'
                              : 'border-amber-500/25 bg-stone-950/80 hover:border-amber-300/60'
                          }`}
                        >
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded border border-amber-400/40 bg-stone-900 p-0.5">
                            <BagItemIcon
                              itemId={makeGearPieceItemId(item.tier, item.piece)}
                              equippedSet={item.tier}
                              characterClass={characterClass}
                              className="h-full w-full"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[10.5px] font-extrabold text-amber-100">
                              {item.name} {item.upgradeLevel > 0 ? `+${item.upgradeLevel}` : ''}
                            </div>
                            <div className="text-[9.5px] text-sky-200/80">
                              {PIECE_SLOT_LABEL_TH[item.piece]} · Lv.{item.requiredLevel}
                              {item.specialOptions.length > 0 ? ` · มีออฟชั่นเดิม ${item.specialOptions.length} แถว` : ' · ยังไม่มีออฟชั่น'}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <button
                  type="button"
                  disabled={!selectedGear}
                  onClick={() => {
                    if (!selectedGear) return;
                    setConfirm({
                      title: 'ยืนยันการถ่ายโอนออฟชั่น?',
                      description: `ใส่ออฟชั่น ${activeSealed.options.length} แถวจากใบกักลงใน "${selectedGear.name}" ใช่หรือไม่?`,
                      detailLines: [
                        `ออฟชั่น: ${activeSealed.options.map((o) => formatSpecialOptionTh(o)).join(', ')}`,
                        selectedGear.specialOptions.length > 0
                          ? 'คำเตือน: ออฟชั่นเดิมบนอุปกรณ์ปลายทางจะถูกแทนที่'
                          : 'ใบกักออฟชั่นจะถูกใช้และหายไปหลังยืนยัน',
                      ],
                      confirmLabel: 'ยืนยันใส่ออฟชั่น',
                      onConfirm: () => {
                        const res = onApplySealedOptions(
                          activeSealed.id,
                          selectedGear.tier,
                          selectedGear.piece,
                          selectedGear.id,
                        );
                        setFeedback({ ok: res.ok, text: res.message });
                        if (res.ok) onClose();
                      },
                    });
                  }}
                  className="knight-btn knight-ornate-btn inline-flex w-full items-center justify-center gap-1.5 rounded-lg border-fuchsia-400/70 px-4 py-2 text-xs font-extrabold text-fuchsia-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Check className="h-4 w-4" />
                  <span>ยืนยันใส่ออฟชั่นลงอุปกรณ์</span>
                </button>
              </div>
            )}
          </OrnateModalFrame>
        </div>

        {/* Universal Confirmation Dialog */}
        {confirm && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="w-full max-w-[400px] rounded-xl border-2 border-amber-400/80 bg-stone-950 p-4 text-center shadow-[0_20px_50px_rgba(0,0,0,0.95)]">
              <AlertTriangle
                className={`mx-auto mb-2 h-8 w-8 ${confirm.danger ? 'text-rose-400' : 'text-amber-300'}`}
              />
              <h3 className="font-display text-sm font-black text-amber-100">{confirm.title}</h3>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-amber-100/85">
                {confirm.description}
              </p>
              {confirm.detailLines && confirm.detailLines.length > 0 && (
                <div className="mt-2 space-y-1 rounded-lg border border-amber-500/25 bg-stone-900/90 p-2 text-left text-[10.5px] text-sky-100/85">
                  {confirm.detailLines.map((line, i) => (
                    <div key={i}>• {line}</div>
                  ))}
                </div>
              )}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirm(null)}
                  className="knight-btn inline-flex items-center justify-center gap-1 rounded-lg border border-stone-600 bg-stone-800 px-3 py-2 text-xs font-extrabold text-amber-100 hover:bg-stone-700"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>ยกเลิก</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const fn = confirm.onConfirm;
                    setConfirm(null);
                    fn();
                  }}
                  className={`knight-btn inline-flex items-center justify-center gap-1 rounded-lg border px-3 py-2 text-xs font-extrabold text-white ${
                    confirm.danger
                      ? 'border-rose-400 bg-rose-700 hover:bg-rose-600'
                      : 'border-emerald-300 bg-emerald-700 hover:bg-emerald-600'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{confirm.confirmLabel}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  },
);
UtilityScrollModal.displayName = 'UtilityScrollModal';
