import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { getGoldTextColorClass, MAX_GOLD } from '../../shared/gold';
import {
  CheckCircle2,
  CloudOff,
  Coins,
  Crown,
  Flame,
  Gift,
  Globe,
  Loader2,
  LogOut,
  Maximize2,
  Minimize2,
  PackagePlus,
  Save,
  Sparkles,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { pickText, setActiveLanguage, useLanguage, type GameLanguage } from '../../config/i18n';
import { BAG_ITEM_DEFS, type BagItemId } from '../../game/inventory';
import type { PlayerSaveData } from '../../game/mapData';
import { MAX_PLAYER_LEVEL } from '../../game/progression';
import { type GameSettings, type QualityLevel } from '../../game/settings';
import { soundManager } from '../../game/soundManager';
import type { RedeemCodeResult } from '../../firebase/redeemService';
import { RedeemCodeForm } from '../portal/RedeemCodeModal';
import { OrnateModalFrame } from './OrnateModalFrame';

const QUALITY_OPTIONS: ReadonlyArray<{ id: QualityLevel; label: string; hint: string }> = [
  { id: 'low', label: 'ต่ำ', hint: 'ปิดเงา · ปิด Bloom · ปิดเมฆลอย · ลื่นไหลสูงสุด' },
  { id: 'medium', label: 'กลาง', hint: 'เงามาตรฐาน · แสงนุ่มนวล · หมอกสมดุล · ภาพสวยลื่น' },
  { id: 'high', label: 'สูง', hint: 'เงาคมชัด · แสง HDR จัดเต็ม · มุมมองโปร่งใสสมจริง' },
];

interface SettingsModalProps {
  zoomMultiplier: number;
  muted: boolean;
  isFullscreen: boolean;
  settings: GameSettings;
  onClose: () => void;
  onSettingsChange: (next: GameSettings) => void;
  onZoomStep: (delta: number) => void;
  onSetZoom: (mult: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onSwitchCharacter?: () => void;
  onSwitchAccount?: () => void;
  onManualSave?: () => Promise<boolean | void> | void;
  cloudFallbackNotice?: {
    reason: 'quota' | 'offline' | 'error';
    pendingCount: number;
    message: string;
  } | null;
  isGmAccount?: boolean;
  playerLevel?: number;
  playerGold?: number;
  playerCash?: number;
  onGmAddLevels?: (delta: number) => void;
  onGmSetLevel?: (level: number) => void;
  onGmAddGold?: (amount: number) => void;
  onGmAddCash?: (amount: number) => void;
  onGmSpawnAllItems?: () => void;
  onGmSpawnItem?: (itemId: BagItemId, qty: number) => void;
  onGmMaxUpgrades?: () => void;
  redeemUser?: User | null;
  playerSave?: PlayerSaveData | null;
  characterSlots?: PlayerSaveData[];
  onRedeemCodeSuccess?: (result: RedeemCodeResult) => Promise<RedeemCodeResult | void> | RedeemCodeResult | void;
}

export const SettingsModal: React.FC<SettingsModalProps> = React.memo(({
  zoomMultiplier,
  muted,
  isFullscreen,
  settings,
  onClose,
  onSettingsChange,
  onZoomStep,
  onSetZoom,
  onToggleMute,
  onToggleFullscreen,
  onSwitchCharacter,
  onSwitchAccount,
  onManualSave,
  cloudFallbackNotice,
  isGmAccount = false,
  playerLevel = 1,
  playerGold = 0,
  playerCash = 0,
  onGmAddLevels,
  onGmSetLevel,
  onGmAddGold,
  onGmAddCash,
  onGmSpawnAllItems,
  onGmSpawnItem,
  onGmMaxUpgrades,
  redeemUser = null,
  playerSave = null,
  characterSlots = [],
  onRedeemCodeSuccess,
}) => {
  const [lang] = useLanguage();
  const [gmPanelOpen, setGmPanelOpen] = useState(false);
  const [redeemPanelOpen, setRedeemPanelOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<BagItemId>('hp_potion');
  const [spawnQty, setSpawnQty] = useState<number>(10);
  const [gmNotice, setGmNotice] = useState<string | null>(null);
  const gmNoticeTimerRef = useRef<number | null>(null);
  const [manualSaving, setManualSaving] = useState(false);
  const [saveToast, setSaveToast] = useState<{ ok: boolean; text: string } | null>(null);
  const saveToastTimerRef = useRef<number | null>(null);

  const notifyGm = (msg: string) => {
    if (gmNoticeTimerRef.current !== null) {
      window.clearTimeout(gmNoticeTimerRef.current);
    }
    setGmNotice(msg);
    gmNoticeTimerRef.current = window.setTimeout(() => {
      setGmNotice(null);
      gmNoticeTimerRef.current = null;
    }, 2400);
  };

  useEffect(() => {
    return () => {
      if (gmNoticeTimerRef.current !== null) {
        window.clearTimeout(gmNoticeTimerRef.current);
      }
      if (saveToastTimerRef.current !== null) {
        window.clearTimeout(saveToastTimerRef.current);
      }
    };
  }, []);

  const handleManualSaveClick = async () => {
    if (!onManualSave || manualSaving) return;
    setManualSaving(true);
    try {
      const ok = await onManualSave();
      if (saveToastTimerRef.current !== null) {
        window.clearTimeout(saveToastTimerRef.current);
      }
      setSaveToast(
        ok === false
          ? { ok: false, text: 'บันทึกในเครื่องแล้ว (คิวรอซิงก์)' }
          : { ok: true, text: 'บันทึกและซิงก์คลาวด์สำเร็จ!' },
      );
      saveToastTimerRef.current = window.setTimeout(() => {
        setSaveToast(null);
        saveToastTimerRef.current = null;
      }, 2800);
    } finally {
      setManualSaving(false);
    }
  };

  const allItems = useMemo(() => Object.values(BAG_ITEM_DEFS), []);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const cycleZoomStep = () => {
    if (zoomMultiplier < 0.8) onSetZoom(1.0);
    else if (zoomMultiplier < 1.7) onSetZoom(2.0);
    else if (zoomMultiplier < 2.8) onSetZoom(3.0);
    else if (zoomMultiplier < 4.5) onSetZoom(5.0);
    else onSetZoom(0.6);
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-2 sm:p-4"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      {gmNotice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-[clamp(14px,3.5dvh,32px)] z-50 max-w-[min(92vw,520px)] -translate-x-1/2 rounded-lg border border-red-400/80 bg-red-950/95 px-4 py-2 text-center text-xs font-extrabold text-red-100 shadow-[0_12px_30px_rgba(0,0,0,0.85)]"
        >
          {gmNotice}
        </div>
      )}
      <div role="dialog" aria-modal="true" aria-labelledby="settings-heading" className="w-[min(96vw,720px)]">
        <OrnateModalFrame
          title={pickText(lang, 'ตั้งค่าเกม', 'Game Settings')}
          headingId="settings-heading"
          onClose={onClose}
          className="w-full"
          bodyClassName="max-h-[78dvh] overflow-y-auto"
        >
          <div className="grid grid-cols-1 gap-3 landscape:grid-cols-2 sm:grid-cols-2">
            {/* Left Column: Language, Camera, Sound/Fullscreen, Quality & Sign Out */}
            <div className="space-y-2.5">
              {/* Language Selector (TH / EN) */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-400/35 bg-sky-950/25 px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-sky-200">
                  <Globe className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                  <span>{pickText(lang, 'ภาษา / Language', 'Language / ภาษา')}</span>
                </span>
                <div className="flex items-center gap-1">
                  {(['th', 'en'] as const).map((code: GameLanguage) => {
                    const active = lang === code;
                    return (
                      <button
                        key={code}
                        type="button"
                        onClick={() => {
                          setActiveLanguage(code);
                          onSettingsChange({ ...settings, language: code });
                        }}
                        aria-pressed={active}
                        className={`rounded-md border px-2.5 py-1 text-[10.5px] font-extrabold transition ${
                          active
                            ? 'border-sky-300 bg-sky-500/35 text-white shadow'
                            : 'border-amber-500/25 bg-black/40 text-amber-100/75 hover:border-sky-300/60 hover:text-white'
                        }`}
                      >
                        {code === 'th' ? 'ไทย' : 'English'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-200">
                  {pickText(lang, 'มุมกล้อง (ซูม ×5)', 'Camera (Zoom ×5)')}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onZoomStep(-0.5)}
                    aria-label="ซูมเข้า"
                    className="knight-btn knight-ornate-btn flex !h-9 !w-9 !min-h-0 !min-w-0 items-center justify-center rounded !p-0 text-amber-100"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={cycleZoomStep}
                    aria-label="ระดับซูม"
                    className="knight-btn knight-ornate-btn flex !h-9 !min-h-0 min-w-[3.25rem] items-center justify-center rounded px-3 !py-0 text-[11px] font-bold text-amber-100 tabular-nums"
                  >
                    <span className="font-display">{zoomMultiplier.toFixed(1)}×</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onZoomStep(0.5)}
                    aria-label="ซูมออก"
                    className="knight-btn knight-ornate-btn flex !h-9 !w-9 !min-h-0 !min-w-0 items-center justify-center rounded !p-0 text-amber-100"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-pressed={!muted}
                  className={`knight-btn knight-ornate-btn flex w-full min-w-fit flex-row items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-[11px] font-semibold ${
                    !muted
                      ? 'knight-ornate-btn-active text-amber-100'
                      : 'text-stone-300 opacity-75'
                  }`}
                >
                  {muted ? <VolumeX className="h-3.5 w-3.5 shrink-0" /> : <Volume2 className="h-3.5 w-3.5 shrink-0" />}
                  <span>{muted ? pickText(lang, 'ปิดเสียง', 'Muted') : pickText(lang, 'เสียง', 'Audio')}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className={`knight-btn knight-ornate-btn flex w-full min-w-fit flex-row items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-[11px] font-semibold ${
                    isFullscreen
                      ? 'knight-ornate-btn-active text-amber-50'
                      : 'text-amber-100'
                  }`}
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  <span>{pickText(lang, 'เต็มจอ', 'Fullscreen')}</span>
                </button>
              </div>

              {/* Master / BGM / SFX Volume Sliders */}
              <div
                className={`space-y-1.5 rounded-lg border border-amber-500/25 bg-black/35 px-2.5 py-2 transition-opacity ${
                  muted ? 'opacity-55' : 'opacity-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <label htmlFor="vol-master" className="font-bold text-amber-200">
                    เสียงหลัก (Master)
                  </label>
                  <span className="font-display font-bold tabular-nums text-amber-100">
                    {Math.round(settings.masterVolume * 100)}%
                  </span>
                </div>
                <input
                  id="vol-master"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.masterVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    soundManager.setMasterVolume(v);
                    onSettingsChange({ ...settings, masterVolume: v });
                  }}
                  className="h-1.5 w-full cursor-pointer accent-amber-400"
                />

                <div className="flex items-center justify-between gap-2 pt-0.5 text-[10.5px]">
                  <label htmlFor="vol-bgm" className="font-bold text-amber-200">
                    เพลงฉาก (BGM)
                  </label>
                  <span className="font-display font-bold tabular-nums text-amber-100">
                    {Math.round(settings.bgmVolume * 100)}%
                  </span>
                </div>
                <input
                  id="vol-bgm"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.bgmVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    soundManager.setBgmVolume(v);
                    onSettingsChange({ ...settings, bgmVolume: v });
                  }}
                  className="h-1.5 w-full cursor-pointer accent-amber-400"
                />

                <div className="flex items-center justify-between gap-2 pt-0.5 text-[10.5px]">
                  <label htmlFor="vol-sfx" className="font-bold text-amber-200">
                    เสียงเอฟเฟค (SFX)
                  </label>
                  <span className="font-display font-bold tabular-nums text-amber-100">
                    {Math.round(settings.sfxVolume * 100)}%
                  </span>
                </div>
                <input
                  id="vol-sfx"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.sfxVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    soundManager.setSfxVolume(v);
                    onSettingsChange({ ...settings, sfxVolume: v });
                  }}
                  className="h-1.5 w-full cursor-pointer accent-amber-400"
                />
              </div>

              {/* Quality (Draw distance, background mist blur, sharpness) */}
              <div className="border-t border-amber-500/25 pt-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-amber-200">
                    {pickText(lang, 'คุณภาพของเกม', 'Graphics Quality')}
                  </span>
                  <span className="text-[10px] text-amber-200/70">
                    {pickText(lang, 'ความคมชัด · เงา · แสงเอฟเฟค', 'Sharpness · Shadows · VFX')}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {QUALITY_OPTIONS.map((opt) => {
                    const active = settings.quality === opt.id;
                    const label =
                      opt.id === 'low'
                        ? pickText(lang, 'ต่ำ', 'Low')
                        : opt.id === 'medium'
                          ? pickText(lang, 'กลาง', 'Medium')
                          : pickText(lang, 'สูง', 'High');
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSettingsChange({ ...settings, quality: opt.id })}
                        aria-pressed={active}
                        className={`knight-btn knight-ornate-btn w-full min-w-fit whitespace-nowrap rounded-md px-3 py-2 text-xs font-bold ${
                          active
                            ? 'knight-ornate-btn-active text-amber-50 shadow'
                            : 'text-amber-200/80'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[10px] text-amber-100/75">
                  {QUALITY_OPTIONS.find((opt) => opt.id === settings.quality)?.hint}
                </p>
              </div>
            </div>

            {/* Right Column: Performance Toggles & Switch Account */}
            <div className="flex flex-col justify-between space-y-2.5">
              <div className="space-y-1.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={!settings.hdrEnabled}
                  onClick={() => onSettingsChange({ ...settings, hdrEnabled: !settings.hdrEnabled })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-black/40 px-2.5 py-1.5 text-left hover:border-amber-400/60"
                >
                  <div>
                    <div className="text-xs font-bold text-amber-100">ปิด HDR</div>
                    <div className="text-[10px] text-amber-200/70">ลดภาระแสง Bloom</div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      !settings.hdrEnabled
                        ? 'border-emerald-300 bg-emerald-500/80'
                        : 'border-amber-500/40 bg-stone-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        !settings.hdrEnabled ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.freezeScenery}
                  onClick={() => onSettingsChange({ ...settings, freezeScenery: !settings.freezeScenery })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-black/40 px-2.5 py-1.5 text-left hover:border-amber-400/60"
                >
                  <div>
                    <div className="text-xs font-bold text-amber-100">ปิดการเคลื่อนไหวของฉาก</div>
                    <div className="text-[10px] text-amber-200/70">หยุดต้นไม้ น้ำ เมฆ</div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      settings.freezeScenery
                        ? 'border-emerald-300 bg-emerald-500/80'
                        : 'border-amber-500/40 bg-stone-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        settings.freezeScenery ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.showProfiler}
                  onClick={() => onSettingsChange({ ...settings, showProfiler: !settings.showProfiler })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-black/40 px-2.5 py-1.5 text-left hover:border-amber-400/60"
                >
                  <div>
                    <div className="text-xs font-bold text-amber-100">เครื่องมือวัดสเปค 3D (Profiler)</div>
                    <div className="text-[10px] text-amber-200/70">Draw Call · Polygon · LOD หญ้า</div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      settings.showProfiler
                        ? 'border-emerald-300 bg-emerald-500/80'
                        : 'border-amber-500/40 bg-stone-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        settings.showProfiler ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
              </div>

              {/* In-Game Redeem Item Code Section */}
              <div className="space-y-2 border-t border-amber-500/30 pt-2">
                <button
                  type="button"
                  onClick={() => setRedeemPanelOpen((prev) => !prev)}
                  aria-expanded={redeemPanelOpen}
                  className={`knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold ${
                    redeemPanelOpen ? 'knight-ornate-btn-active text-amber-100' : 'text-[#ffe6a3]'
                  }`}
                >
                  <Gift className="h-3.5 w-3.5 shrink-0 text-[#f2d084]" aria-hidden="true" />
                  <span>{redeemPanelOpen ? 'ซ่อนช่องกรอกไอเทมโค้ด' : 'กรอกไอเทมโค้ด (Redeem Code)'}</span>
                </button>
                {redeemPanelOpen && (
                  <div className="rounded-xl border border-[#d4af5f]/40 bg-[#0b1829]/95 p-3 shadow-inner">
                    {redeemUser ? (
                      <RedeemCodeForm
                        user={redeemUser}
                        playerSave={playerSave}
                        characterSlots={characterSlots}
                        onRedeemed={onRedeemCodeSuccess}
                        resetToken={redeemPanelOpen}
                        compact
                        idPrefix="settings-redeem"
                      />
                    ) : (
                      <p className="py-2 text-center text-xs font-semibold text-amber-200/85">
                        กรุณาเข้าสู่ระบบบัญชีก่อนใช้งานฟังก์ชันกรอกไอเทมโค้ด
                      </p>
                    )}
                  </div>
                )}
              </div>

              {isGmAccount && (
                <div className="border-t border-red-500/40 pt-2">
                  <button
                    type="button"
                    onClick={() => setGmPanelOpen((prev) => !prev)}
                    aria-expanded={gmPanelOpen}
                    className="knight-btn knight-ornate-btn knight-ornate-btn-active flex w-full min-w-fit items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-black text-red-200 shadow-[0_0_16px_rgba(239,68,68,0.35)]"
                  >
                    <Crown className="h-3.5 w-3.5 shrink-0 text-red-200" aria-hidden="true" />
                    <span>{gmPanelOpen ? 'ซ่อนคำสั่ง GM' : 'คำสั่ง GM (เสกของ/อัพเลเวล)'}</span>
                  </button>
                </div>
              )}

              {(onManualSave || onSwitchCharacter || onSwitchAccount) && (
                <div className="space-y-1.5 border-t border-amber-500/25 pt-2">
                  {cloudFallbackNotice && (
                    <div className="flex items-start gap-1.5 rounded-lg border border-amber-400/50 bg-amber-950/60 px-2.5 py-1.5 text-[10.5px] font-bold text-amber-200">
                      <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                      <span>{cloudFallbackNotice.message}</span>
                    </div>
                  )}
                  {onManualSave && (
                    <button
                      type="button"
                      disabled={manualSaving}
                      onClick={() => void handleManualSaveClick()}
                      className="knight-btn knight-ornate-btn knight-ornate-btn-active flex w-full min-w-fit items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold text-emerald-100 shadow disabled:opacity-60"
                    >
                      {manualSaving ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-300" aria-hidden="true" />
                      ) : (
                        <Save className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                      )}
                      <span>{manualSaving ? 'กำลังบันทึกและซิงก์...' : 'บันทึกเซฟขึ้นคลาวด์ทันที (Save Now)'}</span>
                    </button>
                  )}
                  {saveToast && (
                    <div
                      className={`flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-bold ${
                        saveToast.ok
                          ? 'border-emerald-400/50 bg-emerald-950/70 text-emerald-200'
                          : 'border-amber-400/50 bg-amber-950/70 text-amber-200'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{saveToast.text}</span>
                    </div>
                  )}
                  {onSwitchCharacter && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSwitchCharacter();
                      }}
                      className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold text-sky-100 shadow"
                    >
                      <Users className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                      <span>เปลี่ยนตัวละคร (เลือกสล็อต)</span>
                    </button>
                  )}
                  {onSwitchAccount && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSwitchAccount();
                      }}
                      className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold text-rose-100 shadow"
                    >
                      <LogOut className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
                      <span>สลับบัญชี (กลับหน้าเข้าสู่ระบบ)</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {isGmAccount && gmPanelOpen && (
            <div className="mt-3 space-y-2.5 rounded-xl border border-red-500/65 bg-gradient-to-b from-red-950/80 to-stone-950/95 p-3 shadow-[0_0_24px_rgba(239,68,68,0.28)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-500/35 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-black text-red-300">
                  <Crown className="h-4 w-4 text-red-400" aria-hidden="true" />
                  <span>แผงควบคุม Super GM (sova2519@gmail.com)</span>
                </span>
                <span className="font-display text-[11px] font-bold text-red-200 tabular-nums">
                  Lv.{playerLevel}/{MAX_PLAYER_LEVEL} ·{' '}
                  <span className={getGoldTextColorClass(playerGold, 'text-red-200')}>
                    {playerGold.toLocaleString()} G
                  </span>{' '}
                  · <span className="text-emerald-300">{playerCash.toLocaleString()} C</span>
                </span>
              </div>

              {/* Level Controls */}
              <div className="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    onGmAddLevels?.(1);
                    notifyGm('เพิ่มเลเวล +1 เรียบร้อยแล้ว');
                  }}
                  className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold text-red-100"
                >
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>+1 เลเวล</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmAddLevels?.(5);
                    notifyGm('เพิ่มเลเวล +5 เรียบร้อยแล้ว');
                  }}
                  className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold text-red-100"
                >
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>+5 เลเวล</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmSetLevel?.(MAX_PLAYER_LEVEL);
                    notifyGm(`ปรับระดับเป็น Lv.${MAX_PLAYER_LEVEL} MAX แล้ว`);
                  }}
                  className="knight-btn knight-ornate-btn knight-ornate-btn-active flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-black text-amber-100 shadow"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Lv.{MAX_PLAYER_LEVEL} MAX</span>
                </button>
              </div>

              {/* Gold Controls */}
              <div className="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    onGmAddGold?.(100000);
                    notifyGm('เสกเงิน +100,000 G เรียบร้อย');
                  }}
                  className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold text-amber-100"
                >
                  <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>+100K G</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmAddGold?.(1000000);
                    notifyGm('เสกเงิน +1,000,000 G เรียบร้อย');
                  }}
                  className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold text-amber-100"
                >
                  <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>+1M G</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmAddGold?.(MAX_GOLD);
                    notifyGm('เติมเงินสูงสุด 1,000,000,000 G เรียบร้อย');
                  }}
                  className="knight-btn knight-ornate-btn knight-ornate-btn-active flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-black text-amber-50"
                >
                  <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>MAX 1000M G</span>
                </button>
              </div>

              {/* Cash Controls */}
              <div className="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    onGmAddCash?.(5000);
                    notifyGm('เสก Cash +5,000 C เรียบร้อย');
                  }}
                  className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md border-emerald-400/55 px-3 py-2 text-[11px] font-extrabold text-emerald-200"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                  <span>+5K C</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmAddCash?.(50000);
                    notifyGm('เสก Cash +50,000 C เรียบร้อย');
                  }}
                  className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md border-emerald-400/55 px-3 py-2 text-[11px] font-extrabold text-emerald-200"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                  <span>+50K C</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmAddCash?.(100_000_000);
                    notifyGm('เติม Cash สูงสุด 100,000,000 C เรียบร้อย');
                  }}
                  className="knight-btn knight-ornate-btn knight-ornate-btn-active flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md border-emerald-400/75 px-3 py-2 text-[11px] font-black text-emerald-100"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-200" aria-hidden="true" />
                  <span>MAX 100M C</span>
                </button>
              </div>

              {/* Bulk Item & Upgrade Spawners */}
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    onGmSpawnAllItems?.();
                    notifyGm('เสกไอเทม ยา หินตีบวก และชุดเซ็ตทั้งหมดในเกมเรียบร้อยแล้ว!');
                  }}
                  className="knight-btn knight-ornate-btn knight-ornate-btn-active flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-black text-amber-50 shadow"
                >
                  <PackagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>เสกไอเทมทั้งหมดในเกม</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmMaxUpgrades?.();
                    notifyGm('ตีบวกอุปกรณ์ทั้งหมด +15 MAX เรียบร้อยแล้ว!');
                  }}
                  className="knight-btn knight-ornate-btn knight-ornate-btn-active flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-black text-rose-100 shadow"
                >
                  <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>ตีบวกอุปกรณ์ทั้งหมด +15</span>
                </button>
              </div>

              {/* Single Item Spawner */}
              <div className="space-y-1.5 border-t border-red-500/30 pt-2">
                <label htmlFor="gm-item-select" className="block text-[10.5px] font-bold text-red-200">
                  เสกไอเทมเฉพาะชิ้น (เลือกจากไอเทมทั้งหมด {allItems.length} รายการ)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    id="gm-item-select"
                    value={selectedItemId}
                    onChange={(e) => setSelectedItemId(e.target.value as BagItemId)}
                    className="min-w-0 flex-1 rounded-md border border-red-400/55 bg-stone-950 px-2 py-1.5 text-[11px] font-semibold text-amber-100 focus:border-red-300 focus:outline-none"
                  >
                    {allItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nameTh}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="จำนวนที่เสก"
                    value={spawnQty}
                    onChange={(e) => setSpawnQty(Number(e.target.value))}
                    className="w-16 rounded-md border border-red-400/55 bg-stone-950 px-1.5 py-1.5 text-[11px] font-bold text-amber-100 focus:border-red-300 focus:outline-none"
                  >
                    <option value={1}>×1</option>
                    <option value={10}>×10</option>
                    <option value={99}>×99</option>
                    <option value={999}>×999</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      onGmSpawnItem?.(selectedItemId, spawnQty);
                      const def = BAG_ITEM_DEFS[selectedItemId];
                      notifyGm(`เสก "${def?.nameTh ?? selectedItemId}" ×${spawnQty} แล้ว`);
                    }}
                    className="knight-btn knight-ornate-btn knight-ornate-btn-active min-w-fit shrink-0 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-black text-amber-50"
                  >
                    เสกเลย
                  </button>
                </div>
              </div>

              {/* Audio Debug / Test Controls */}
              <div className="space-y-1.5 border-t border-red-500/30 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-bold text-amber-200">ทดสอบระบบเสียง (Audio Debug)</span>
                  <span className="font-mono text-[9.5px] text-emerald-200/90">
                    {(() => {
                      const d = soundManager.getDiagnostics();
                      return `${d.contextState} · SFX ${d.loadedSfx}/${d.totalSfx} · Voices ${d.activeVoices}`;
                    })()}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 min-[520px]:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => {
                      void soundManager.unlock().then(() => soundManager.playBgm('bgm_dungeon_wave', 0.42, true));
                      notifyGm('เล่น BGM ดันเจี้ยน (Wave)');
                    }}
                    className="knight-btn knight-ornate-btn !min-h-[2rem] rounded px-2 py-1 text-[10px] font-bold text-amber-100"
                  >
                    BGM Wave
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void soundManager.unlock().then(() => soundManager.playBgm('bgm_dungeon_miniboss', 0.46, true));
                      notifyGm('เล่น BGM มินิบอส (ห้อง 4)');
                    }}
                    className="knight-btn knight-ornate-btn !min-h-[2rem] rounded px-2 py-1 text-[10px] font-bold text-amber-100"
                  >
                    BGM Mini-Boss
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void soundManager.unlock().then(() => soundManager.playBgm('bgm_dungeon_finalboss', 0.5, true));
                      notifyGm('เล่น BGM จอมมาร (ห้อง 6)');
                    }}
                    className="knight-btn knight-ornate-btn !min-h-[2rem] rounded px-2 py-1 text-[10px] font-bold text-rose-100"
                  >
                    BGM Final Boss
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void soundManager.unlock().then(() => {
                        soundManager.duckBgm(0.3, 1200);
                        soundManager.playSfx('boss_slam_impact', { volume: 0.85 });
                      });
                      notifyGm('ทดสอบ Boss Impact + Duck BGM');
                    }}
                    className="knight-btn knight-ornate-btn !min-h-[2rem] rounded px-2 py-1 text-[10px] font-bold text-amber-100"
                  >
                    Boss + Duck
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void soundManager.unlock().then(() => soundManager.playSfx('dual_sword_slash_fast', { volume: 0.8 }));
                    }}
                    className="knight-btn knight-ornate-btn !min-h-[2rem] rounded px-2 py-1 text-[10px] font-bold text-sky-100"
                  >
                    SFX ฟันดาบ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void soundManager.unlock().then(() => soundManager.playSfx('bow_quick_release', { volume: 0.8 }));
                    }}
                    className="knight-btn knight-ornate-btn !min-h-[2rem] rounded px-2 py-1 text-[10px] font-bold text-sky-100"
                  >
                    SFX ยิงธนู
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void soundManager.unlock().then(() => soundManager.playSfx('thud_heavy_pulse', { volume: 0.82 }));
                    }}
                    className="knight-btn knight-ornate-btn !min-h-[2rem] rounded px-2 py-1 text-[10px] font-bold text-emerald-100"
                  >
                    SFX เปิดประตู
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void soundManager.unlock().then(() => soundManager.playSfx('pickup_item_general', { volume: 0.82 }));
                    }}
                    className="knight-btn knight-ornate-btn !min-h-[2rem] rounded px-2 py-1 text-[10px] font-bold text-emerald-100"
                  >
                    SFX เก็บของ
                  </button>
                </div>
              </div>
            </div>
          )}
        </OrnateModalFrame>
      </div>
    </div>
  );
});
