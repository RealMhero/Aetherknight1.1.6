import React, { useState } from 'react';
import { getGoldTextColorClass } from '../shared/gold';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CloudCheck,
  CloudUpload,
  Download,
  HardDrive,
  Info,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Swords,
  UserPlus,
} from 'lucide-react';
import { MAINTENANCE_NOTICE_MESSAGE } from '../firebase/aetherknightDashboardApi';
import type { FirebaseAuthDomainStatus } from '../firebase/client';
import type { MapLoadSource } from '../firebase/mapService';
import {
  getFallbackWorldMap,
  isAdminEmail,
  MAP_BIOME_LABELS,
  MAP_SCENE_IMAGES,
  type PlayerSaveData,
  type WorldMapData,
} from '../game/mapData';
import { ARMOR_SET_DEFS, getXpRequiredForLevel } from '../game/progression';
import {
  ASSASSIN_CLASS_LOGO_URL,
  ELF_CLASS_LOGO_URL,
  GAME_LOGO_URL,
  getAssetFileName,
  KNIGHT_CLASS_LOGO_URL,
  MAGE_CLASS_LOGO_URL,
  reportAssetFailure,
  resolveAssetUrl,
} from '../config/assetManifest';
import { isSuperGmEmail, validateCharacterName } from '../shared/moderation';
import { useLanguage } from '../config/i18n';
import { PATCH_VERSION } from '../game/assetDownloader';
import { AssetFailureBanner } from './AssetFailureBanner';

export interface PatchTelemetry {
  activeFileLabel: string | null;
  completedFiles: number;
  totalFiles: number;
  speedMbps: number;
  isCachedMode: boolean;
  isOverwriteMode?: boolean;
  cacheHits: number;
  networkFiles: number;
}

export type CloudSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface HomeScreenProps {
  user: User | null;
  authLoading: boolean;
  authBusy: boolean;
  authError: string | null;
  authDomainStatus?: FirebaseAuthDomainStatus | null;
  serverStatus?: 'ONLINE' | 'OFFLINE' | null;
  saveStatus?: CloudSaveStatus;
  lastSavedAt?: number | null;
  saveErrorMessage?: string | null;
  mapData: WorldMapData | null;
  mapSource: MapLoadSource | null;
  preloadPct: number;
  preloadLabel: string;
  preloadLoadedMb?: number;
  preloadTotalMb?: number;
  patchTelemetry?: PatchTelemetry;
  bootError?: string | null;
  onRetryBoot?: () => void;
  onForceRepatch?: () => void;
  engineReady: boolean;
  cloudSettled: boolean;
  isReady: boolean;
  mapPreparing?: boolean;
  playerSave: PlayerSaveData | null;
  onSignInGoogle: () => void;
  onSignInEmail: (email: string, password: string) => void;
  onRegisterEmail: (email: string, password: string, displayName: string) => void;
  onResetPassword?: (email: string) => Promise<{ ok: boolean; message: string }>;
  onSignOut: () => void;
  onSyncSaveNow?: () => void;
  onPublishMap?: () => void;
  publishingMap?: boolean;
  publishResult?: string | null;
  onStartGame: () => void;
  onBackToWebsite?: () => void;
}

const LAUNCHER_PATCH_BG_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhvlDqi7st6CWcxHRb_Z50ByWhWn2Dsv9bBo4K5E7TX94TIuZhZXrDegYgJEehA1pnojd-bUPz_TO7-o9YMRZWS-cs-syRgBduCqGoQpea4yoAKgLG3fQUC21GXUfL0Ps2owmE_EKxa4zzB-YiiK1nbl9rno8oceo2T_Hx8pni-mabtLqxfzpkSua3fbwgW/s2956/6973.jpg';
const HERO_BG_LOGICAL = '/src/assets/images/aetherknight_hero_bg_1796748597484.jpg';
const LOGO_LOGICAL = GAME_LOGO_URL;
const HERO_BG_URL = resolveAssetUrl(HERO_BG_LOGICAL);
const LOGO_URL = GAME_LOGO_URL;

export const HomeScreen: React.FC<HomeScreenProps> = ({
  user,
  authLoading,
  authBusy,
  authError,
  authDomainStatus,
  serverStatus = null,
  saveStatus = 'idle',
  lastSavedAt = null,
  saveErrorMessage = null,
  mapData,
  mapSource,
  preloadPct,
  preloadLabel,
  preloadLoadedMb = 0,
  preloadTotalMb = 0,
  patchTelemetry,
  bootError = null,
  onRetryBoot,
  onForceRepatch,
  engineReady,
  cloudSettled,
  isReady,
  mapPreparing = false,
  playerSave,
  onSignInGoogle,
  onSignInEmail,
  onRegisterEmail,
  onResetPassword,
  onSignOut,
  onSyncSaveNow,
  onPublishMap,
  publishingMap = false,
  publishResult = null,
  onStartGame,
  onBackToWebsite,
}) => {
  const [lang] = useLanguage();
  const [patchBgFailed, setPatchBgFailed] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [forgotMode, setForgotMode] = useState(false);
  const [resetEmailInput, setResetEmailInput] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetSuccessNotice, setResetSuccessNotice] = useState<string | null>(null);
  const [loginIdentifierInput, setLoginIdentifierInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [localAuthError, setLocalAuthError] = useState<string | null>(null);

  const clampedPct = Math.max(0, Math.min(100, Math.round(preloadPct)));
  const activeMap = mapData ?? getFallbackWorldMap(playerSave?.lastMapId ?? 'village_stamina_v1');
  const sceneBackdropUrl =
    MAP_SCENE_IMAGES[activeMap.mapId] || MAP_SCENE_IMAGES[activeMap.biome] || HERO_BG_URL;

  const sourceLabel =
    mapSource === 'firebase'
      ? 'ซิงค์เรียลไทม์จากเซิร์ฟเวอร์'
      : mapSource === 'cache'
        ? 'แคชแผนที่พร้อมใช้งาน'
        : 'แผนที่มาตรฐานในเครื่อง';

  const savedLastMapName = playerSave
    ? getFallbackWorldMap(playerSave.lastMapId).name
    : activeMap.name;

  const expToNext = getXpRequiredForLevel(playerSave ? playerSave.level : 1);
  const expPct = playerSave
    ? Math.min(100, Math.round((playerSave.exp / Math.max(1, expToNext)) * 100))
    : 0;

  const completedFiles = patchTelemetry?.completedFiles ?? 0;
  const totalFiles = patchTelemetry?.totalFiles ?? 0;
  const speedMbps = patchTelemetry?.speedMbps ?? 0;
  const activeFileLabel = patchTelemetry?.activeFileLabel ?? null;
  const isCachedMode = Boolean(patchTelemetry?.isCachedMode);
  const isOverwriteMode = Boolean(patchTelemetry?.isOverwriteMode);

  const liveStatusText = bootError
    ? `เกิดข้อผิดพลาดในการโหลดแพทช์: ${bootError}`
    : !engineReady
      ? activeFileLabel
        ? `กำลังโหลดและอัพเดทไฟล์: ${activeFileLabel}`
        : preloadLabel
      : !user
        ? 'อัพเดทแพทช์เสร็จสมบูรณ์ 100% · พร้อมเข้าสู่ระบบเพื่อเล่นเกม'
        : !cloudSettled
          ? saveStatus === 'error'
            ? saveErrorMessage || 'โหลดข้อมูลสมาชิกจากฐานข้อมูลไม่สำเร็จ'
            : 'แพทช์พร้อม 100% · กำลังโหลดข้อมูลสล็อตตัวละครของสมาชิก...'
          : mapPreparing
            ? preloadLabel
            : 'ข้อมูลสมาชิกและแพทช์พร้อมสมบูรณ์ 100% · เข้าสู่หน้าเลือกตัวละคร';

  const canPublish = isAdminEmail(user?.email);
  const isGmUser = isSuperGmEmail(user?.email);
  const isRegisterGmEmail = isSuperGmEmail(emailInput);

  const totalUpgradeStones = playerSave
    ? (playerSave.upgradeStonesNormal ?? 0) +
      (playerSave.upgradeStonesHigh ?? 0) +
      (playerSave.upgradeStonesSuper ?? 0)
    : 0;
  const equippedSetLabel = playerSave
    ? ARMOR_SET_DEFS[playerSave.equippedSet]?.shortName ?? 'Set Lv.1'
    : 'Set Lv.1';

  const handleSubmitEmailForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalAuthError(null);
    setResetSuccessNotice(null);

    if (authTab === 'login' && forgotMode) {
      if (!onResetPassword || resetBusy) return;
      const targetEmail = (resetEmailInput || loginIdentifierInput).trim();
      if (!targetEmail || !targetEmail.includes('@')) {
        setLocalAuthError('กรุณากรอกอีเมลที่ลงทะเบียนไว้');
        return;
      }
      setResetBusy(true);
      try {
        const res = await onResetPassword(targetEmail);
        if (res.ok) {
          setResetSuccessNotice(res.message);
        } else {
          setLocalAuthError(res.message);
        }
      } finally {
        setResetBusy(false);
      }
      return;
    }

    if (authBusy || !passwordInput) return;
    if (authTab === 'login') {
      const cleanId = loginIdentifierInput.trim();
      if (!cleanId || !cleanId.includes('@')) {
        setLocalAuthError('กรุณากรอกอีเมลที่ถูกต้อง');
        return;
      }
      onSignInEmail(cleanId, passwordInput);
    } else {
      const cleanName = displayNameInput.trim();
      if (cleanName) {
        if (cleanName.length < 2) {
          setLocalAuthError('ชื่อบัญชีต้องมีความยาวอย่างน้อย 2 ตัวอักษร');
          return;
        }
        const check = validateCharacterName(displayNameInput, {
          minLength: 2,
          maxLength: 32,
          allowGm: isRegisterGmEmail,
          lang,
        });
        if (!check.ok) {
          setLocalAuthError(check.reason);
          return;
        }
      }
      if (!emailInput.trim() || !emailInput.includes('@')) {
        setLocalAuthError('กรุณากรอกอีเมลที่ถูกต้อง');
        return;
      }
      if (passwordInput.length < 6) {
        setLocalAuthError('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setLocalAuthError('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
      onRegisterEmail(emailInput.trim(), passwordInput, cleanName);
    }
  };

  return (
    <section
      aria-label="หน้าอัพเดทแพทช์และเข้าสู่ระบบเกม Aetherknight"
      className="fixed inset-0 z-40 flex h-[100dvh] w-screen flex-col justify-between overflow-y-auto overflow-x-hidden bg-[#050811] text-amber-50"
    >
      {/* Full-Bleed Launcher Artwork Background (4 Heroes Showcased on Right) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,_#17304d_0%,_#050811_76%)]">
        {(!patchBgFailed || !heroImgFailed) && (
          <img
            src={patchBgFailed ? sceneBackdropUrl : LAUNCHER_PATCH_BG_URL}
            alt="Aetherknight Launcher Backdrop"
            referrerPolicy="no-referrer"
            onError={() => {
              if (!patchBgFailed) {
                setPatchBgFailed(true);
                return;
              }
              reportAssetFailure({
                logicalPath: sceneBackdropUrl,
                fileName: getAssetFileName(sceneBackdropUrl),
                url: sceneBackdropUrl,
                category: 'image',
                reason: `โหลดภาพฉากหลัง ${getAssetFileName(sceneBackdropUrl)} ไม่สำเร็จ`,
              });
              setHeroImgFailed(true);
            }}
            className="h-full w-full object-cover object-[74%_18%] opacity-100 md:object-[64%_center] lg:object-center"
          />
        )}
        {/* Directional Left Scrim for Crisp Text Contrast Without Dimming Right-Side Heroes */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#04070f]/88 via-[#070c18]/58 to-[#050811]/20 md:via-[#070c18]/36 md:to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#04070f]/75 via-transparent to-[#04070f]/92" />
      </div>

      {/* Top Navigation & Patch Status Strip */}
      <header className="relative z-10 mx-auto flex w-full max-w-[1480px] flex-wrap items-center justify-between gap-3 px-4 pt-3 sm:px-8 sm:pt-4">
        <div className="flex min-w-0 items-center gap-2.5 text-xs text-amber-100/90 sm:text-sm">
          {onBackToWebsite && (
            <button
              type="button"
              onClick={onBackToWebsite}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-400/50 bg-[#080f1d]/85 px-3.5 py-1 text-[11.5px] font-bold text-amber-200 shadow-[0_4px_14px_rgba(0,0,0,0.65)] transition hover:border-amber-300 hover:bg-[#101c33]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>หน้าเว็บไซต์</span>
            </button>
          )}
          <span className="inline-flex min-w-0 items-center gap-2 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
            <CloudCheck className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
            <span className="truncate font-medium">
              {activeMap.name} · {sourceLabel}
            </span>
          </span>
        </div>

        {/* Real-time Patch Mode Badge */}
        <div className="flex items-center gap-1.5 text-[11px] font-bold">
          {engineReady ? (
            <span className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-emerald-400/55 bg-[#071619]/85 px-3.5 py-1 text-emerald-200 shadow-[0_4px_14px_rgba(0,0,0,0.65)]">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span>อัพเดทแพทช์ครบ 100%</span>
            </span>
          ) : isOverwriteMode ? (
            <span className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-sky-400/55 bg-[#071222]/88 px-3.5 py-1 text-sky-200 shadow-[0_4px_14px_rgba(0,0,0,0.65)]">
              <Download className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>อัพเดทแพทช์ทับไฟล์เดิม 100%</span>
            </span>
          ) : isCachedMode ? (
            <span className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-sky-400/50 bg-[#081221]/88 px-3.5 py-1 text-sky-100 shadow-[0_4px_14px_rgba(0,0,0,0.65)]">
              <HardDrive className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>ตรวจสอบแคชแพทช์ล่าสุด</span>
            </span>
          ) : (
            <span className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-sky-400/50 bg-[#081221]/88 px-3.5 py-1 text-sky-100 shadow-[0_4px_14px_rgba(0,0,0,0.65)]">
              <Download className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>กำลังดาวน์โหลดแพทช์เข้าเครื่อง</span>
            </span>
          )}
        </div>
      </header>

      {/* Main Launcher Stage: Left-Anchored Content Over Open Graveyard Sky, Right Half Open for 4 Heroes */}
      <div className="relative z-10 mx-auto my-auto flex w-full max-w-[1440px] flex-1 items-center justify-center px-4 py-3 sm:px-8 lg:justify-start lg:px-12 xl:px-14">
        {/* Ornate Floating Version Crest Under Full Moon (Desktop Sky Area) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[6%] left-[55%] hidden -translate-x-1/2 select-none xl:flex xl:flex-col xl:items-center 2xl:left-[52%]"
        >
          <div className="relative flex flex-col items-center rounded-xl border border-amber-400/65 bg-gradient-to-b from-[#132238]/92 via-[#091322]/95 to-[#060c16]/96 px-6 py-2 shadow-[0_12px_30px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(253,224,71,0.3)]">
            <span className="absolute top-1/2 -left-1.5 h-2.5 w-2.5 -translate-y-1/2 rotate-45 border border-sky-200/80 bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
            <span className="absolute top-1/2 -right-1.5 h-2.5 w-2.5 -translate-y-1/2 rotate-45 border border-sky-200/80 bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
            <span className="font-display text-[9px] font-bold uppercase tracking-[0.26em] text-amber-200/90">
              NEW VERSION
            </span>
            <span className="font-display bg-gradient-to-b from-amber-100 via-amber-200 to-amber-500 bg-clip-text text-xl font-black tracking-wide text-transparent drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
              {PATCH_VERSION}
            </span>
            <span className="font-display text-[8.5px] font-bold uppercase tracking-[0.28em] text-amber-300/80">
              UPDATE
            </span>
          </div>
        </div>

        <div className="flex w-full max-w-[460px] flex-col items-center text-center xl:max-w-[520px]">
          {/* Game Crest Logo */}
          <div className="flex shrink-0 flex-col items-center">
            <h1 className="sr-only">AetherKnight: Realm of Knights &amp; Gods</h1>
            <div className="relative flex justify-center">
              {!logoImgFailed ? (
                <img
                  src={LOGO_URL}
                  alt="Aetherknight Game Crest Logo"
                  referrerPolicy="no-referrer"
                  onError={() => {
                    reportAssetFailure({
                      logicalPath: LOGO_LOGICAL,
                      fileName: getAssetFileName(LOGO_LOGICAL),
                      url: LOGO_URL,
                      category: 'image',
                      reason: `โหลดโลโก้เกม ${getAssetFileName(LOGO_LOGICAL)} ไม่สำเร็จ`,
                    });
                    setLogoImgFailed(true);
                  }}
                  className={
                    !engineReady
                      ? 'max-h-[clamp(86px,17dvh,164px)] w-[min(86vw,460px)] select-none object-contain drop-shadow-[0_14px_30px_rgba(0,0,0,0.95)]'
                      : 'max-h-[clamp(66px,11.5dvh,112px)] w-[min(74vw,330px)] select-none object-contain drop-shadow-[0_12px_26px_rgba(0,0,0,0.95)]'
                  }
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-amber-300/75 bg-gradient-to-b from-amber-900/60 to-stone-950 shadow-[0_14px_38px_rgba(0,0,0,0.85)]">
                  <Swords className="h-10 w-10 text-amber-300" aria-hidden="true" />
                </div>
              )}
            </div>

            {/* Ornate Diamond-Flanked Domain Divider Matching Mockup */}
            <div className="mt-1.5 flex w-full max-w-[440px] items-center justify-center gap-3 px-2">
              <div className="h-px flex-1 bg-gradient-to-r from-transparent via-amber-300/70 to-amber-200/90" />
              <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-amber-100/95 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] sm:text-sm">
                <span className="inline-block h-1.5 w-1.5 rotate-45 border border-amber-200 bg-amber-300/80" />
                <span>www.aetherknight.online</span>
                <span className="inline-block h-1.5 w-1.5 rotate-45 border border-amber-200 bg-amber-300/80" />
              </div>
              <div className="h-px flex-1 bg-gradient-to-l from-transparent via-amber-300/70 to-amber-200/90" />
            </div>
          </div>

          {serverStatus === 'OFFLINE' && (
            <div className="mt-3 w-full rounded-2xl border border-amber-400/60 bg-gradient-to-b from-[#17283f] to-[#0a1627] px-4 py-3 text-center shadow-[0_0_24px_rgba(245,158,11,0.2)]">
              <p className="text-xs font-extrabold leading-relaxed text-amber-200 sm:text-sm">
                {MAINTENANCE_NOTICE_MESSAGE}
              </p>
            </div>
          )}

          {/* Phase 1: Ornate Patch Update Window (matches attached mockup frame) */}
          {!engineReady ? (
            <div className="relative mt-7 w-full rounded-xl border border-amber-400/60 bg-gradient-to-b from-[#101c2e]/92 via-[#09121f]/95 to-[#060c16]/96 px-5 pt-7 pb-5 text-center shadow-[0_24px_60px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(253,224,71,0.24)] sm:px-7 sm:pb-6">
              {/* Ornate Metallic-Cyan Corner Crystals */}
              <span aria-hidden="true" className="pointer-events-none absolute -top-1.5 -left-1.5 h-3 w-3 rotate-45 border border-amber-200/90 bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]" />
              <span aria-hidden="true" className="pointer-events-none absolute -top-1.5 -right-1.5 h-3 w-3 rotate-45 border border-amber-200/90 bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]" />
              <span aria-hidden="true" className="pointer-events-none absolute -bottom-1.5 -left-1.5 h-3 w-3 rotate-45 border border-amber-200/90 bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]" />
              <span aria-hidden="true" className="pointer-events-none absolute -right-1.5 -bottom-1.5 h-3 w-3 rotate-45 border border-amber-200/90 bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]" />
              {/* Inner Metallic Hairline */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-1.5 rounded-lg border border-sky-300/20" />

              {/* Top Straddling Gold-Ringed Medallion */}
              <div className="absolute -top-6 left-1/2 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full border-2 border-amber-300/90 bg-gradient-to-b from-[#173650] to-[#081523] shadow-[0_0_24px_rgba(56,189,248,0.45),0_4px_12px_rgba(0,0,0,0.85)]">
                {bootError ? (
                  <AlertTriangle className="h-5 w-5 text-rose-400" aria-hidden="true" />
                ) : (
                  <Download className="h-5 w-5 text-amber-200" aria-hidden="true" />
                )}
              </div>

              {bootError ? (
                <div className="relative flex flex-col items-center gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-rose-200 sm:text-base">
                      ดาวน์โหลดแพทช์เกมไม่สำเร็จ
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-rose-100/85">
                      {bootError}
                    </p>
                  </div>
                  {onRetryBoot && (
                    <button
                      type="button"
                      onClick={onRetryBoot}
                      className="knight-btn knight-ornate-btn inline-flex w-auto min-w-fit max-w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl px-6 py-2.5 text-sm font-extrabold text-rose-100"
                    >
                      <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>โหลดแพทช์ใหม่อีกครั้ง</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="relative flex flex-col items-center gap-3">
                  <div>
                    <h2 className="text-base font-extrabold tracking-wide text-amber-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] sm:text-lg">
                      กำลังอัพเดทแพทช์และทรัพยากรเกม 3D
                    </h2>
                    <p className="mt-1 text-xs text-sky-200/90">
                      {activeFileLabel ? `กำลังโหลดไฟล์: ${activeFileLabel}` : preloadLabel}
                    </p>
                  </div>

                  <div className="w-full space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs font-bold text-amber-200/95 tabular-nums">
                      <span>
                        {totalFiles > 0 ? `ไฟล์ ${completedFiles}/${totalFiles}` : 'กำลังเตรียมไฟล์'}
                        {preloadTotalMb > 0
                          ? ` · ${preloadLoadedMb.toFixed(1)}/${preloadTotalMb.toFixed(1)} MB`
                          : ''}
                      </span>
                      <span className="text-amber-100">{clampedPct}%</span>
                    </div>
                    <div className="h-3.5 w-full overflow-hidden rounded-full border border-amber-400/50 bg-[#040913]/95 p-0.5 shadow-inner">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-200 to-sky-300 shadow-[0_0_14px_rgba(251,191,36,0.75)] transition-[width] duration-150 ease-out"
                        style={{ width: `${clampedPct}%` }}
                      />
                    </div>
                    <p className="pt-0.5 text-[11px] text-amber-100/80">
                      เมื่อโหลดข้อมูลแพทช์เสร็จสมบูรณ์ 100% ระบบจะเปิดหน้าเข้าสู่ระบบให้อัตโนมัติ
                    </p>
                  </div>
                </div>
              )}

              <div className="relative mt-3 flex w-full justify-center">
                <AssetFailureBanner onRetry={onForceRepatch ?? onRetryBoot} />
              </div>
            </div>
        ) : authLoading ? (
          /* Phase 2: Checking existing Firebase Auth Session */
          <div className="knight-panel mt-3 flex w-full flex-col items-center gap-2 rounded-2xl p-6 text-sm text-amber-100">
            <Loader2 className="h-7 w-7 animate-spin text-amber-300" aria-hidden="true" />
            <span>อัพเดทแพทช์ครบ 100% · กำลังตรวจสอบบัญชีสมาชิก...</span>
          </div>
        ) : !user ? (
          /* Phase 3: Login / Register Screen (Shown ONLY after 100% Patch Completion) */
          <div className="mt-3 flex w-full flex-col items-center gap-2.5">
            <div className="knight-panel w-full rounded-2xl p-4 text-left sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/45 px-3 py-2 text-[11px] text-emerald-200">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                  <span>อัพเดทแพทช์ครบ 100% พร้อมเข้าเล่น</span>
                </span>
                <span className="font-semibold text-emerald-300/90">เข้าสู่ระบบสมาชิก</span>
              </div>

              {authDomainStatus?.checked && !authDomainStatus.authorized && (
                <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-400/45 bg-amber-950/60 p-2.5 text-[11px] text-amber-100">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>
                    โดเมน <strong>{authDomainStatus.hostname}</strong> ยังไม่ได้รับอนุญาตให้เข้าสู่ระบบด้วย Google ในขณะนี้ (สามารถเข้าสู่ระบบด้วยชื่อผู้ใช้และรหัสผ่านได้ตามปกติ)
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={onSignInGoogle}
                disabled={authBusy}
                className="knight-btn knight-ornate-btn flex min-h-[42px] w-full items-center justify-center gap-2.5 rounded-xl px-5 py-2.5 text-sm font-extrabold text-amber-100 disabled:opacity-60"
              >
                {authBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <LogIn className="h-4 w-4 text-amber-300" aria-hidden="true" />
                )}
                <span>เข้าสู่ระบบด้วย Google</span>
              </button>

              <div className="my-3 flex items-center gap-2 text-[11px] text-amber-200/60">
                <div className="h-px flex-1 bg-amber-300/20" />
                <span>{authTab === 'login' ? 'หรือเข้าสู่ระบบด้วยอีเมล' : 'หรือสมัครด้วยอีเมลและรหัสผ่าน'}</span>
                <div className="h-px flex-1 bg-amber-300/20" />
              </div>

              {/* Login / Register Tabs */}
              <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl bg-black/40 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setForgotMode(false);
                    setLocalAuthError(null);
                    setResetSuccessNotice(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                    authTab === 'login'
                      ? 'border border-amber-300/40 bg-amber-400/20 text-amber-200'
                      : 'text-amber-100/60 hover:text-amber-100'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>เข้าสู่ระบบ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setForgotMode(false);
                    setLocalAuthError(null);
                    setResetSuccessNotice(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                    authTab === 'register'
                      ? 'border border-sky-300/40 bg-sky-400/20 text-sky-200'
                      : 'text-amber-100/60 hover:text-amber-100'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>สมัครสมาชิก</span>
                </button>
              </div>

              <form onSubmit={(e) => void handleSubmitEmailForm(e)} className="space-y-2">
                {authTab === 'login' && forgotMode ? (
                  <>
                    <p className="rounded-lg border border-amber-300/25 bg-black/40 px-2.5 py-2 text-[11px] text-amber-100/85">
                      กรอกอีเมลที่ลงทะเบียนไว้เพื่อรับลิงก์ตั้งรหัสผ่านใหม่
                    </p>
                    <input
                      type="email"
                      required
                      value={resetEmailInput}
                      onChange={(e) => setResetEmailInput(e.target.value)}
                      placeholder="อีเมลที่ลงทะเบียน"
                      autoComplete="email"
                      className="w-full rounded-lg border border-amber-300/25 bg-black/45 px-3 py-2 text-xs text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-300/70"
                    />
                  </>
                ) : authTab === 'register' ? (
                  <>
                    <input
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="อีเมล"
                      autoComplete="email"
                      className="w-full rounded-lg border border-amber-300/25 bg-black/45 px-3 py-2 text-xs text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-300/70"
                    />
                    <input
                      type="text"
                      minLength={2}
                      value={displayNameInput}
                      onChange={(e) => setDisplayNameInput(e.target.value)}
                      autoComplete="nickname"
                      placeholder={isRegisterGmEmail ? 'ชื่อบัญชี GM (ไม่บังคับ)' : 'ชื่อบัญชี (ไม่บังคับ)'}
                      maxLength={32}
                      className={`w-full rounded-lg border px-3 py-2 text-xs outline-none ${
                        isRegisterGmEmail
                          ? 'border-red-400/70 bg-red-950/50 font-bold text-red-300 placeholder-red-200/50 focus:border-red-300'
                          : 'border-amber-300/25 bg-black/45 text-amber-50 placeholder-amber-200/40 focus:border-amber-300/70'
                      }`}
                    />
                  </>
                ) : (
                  <input
                    type="email"
                    required
                    value={loginIdentifierInput}
                    onChange={(e) => setLoginIdentifierInput(e.target.value)}
                    placeholder="อีเมล"
                    autoComplete="email"
                    className="w-full rounded-lg border border-amber-300/25 bg-black/45 px-3 py-2 text-xs text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-300/70"
                  />
                )}

                {!(authTab === 'login' && forgotMode) && (
                  <>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)"
                      autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                      className="w-full rounded-lg border border-amber-300/25 bg-black/45 px-3 py-2 text-xs text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-300/70"
                    />
                    {authTab === 'login' && onResetPassword && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setResetEmailInput(loginIdentifierInput.trim());
                            setForgotMode(true);
                            setLocalAuthError(null);
                            setResetSuccessNotice(null);
                          }}
                          className="text-[11px] font-semibold text-amber-300 underline decoration-amber-300/50 underline-offset-2 hover:text-amber-200"
                        >
                          ลืมรหัสผ่าน?
                        </button>
                      </div>
                    )}
                  </>
                )}

                {authTab === 'register' && (
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    placeholder="ยืนยันรหัสผ่านอีกครั้ง"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-amber-300/25 bg-black/45 px-3 py-2 text-xs text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-300/70"
                  />
                )}

                {(localAuthError || authError) && (
                  <p className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-2.5 py-1.5 text-[11px] font-medium text-rose-200">
                    {localAuthError || authError}
                  </p>
                )}

                {resetSuccessNotice && (
                  <p className="rounded-lg border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200">
                    {resetSuccessNotice}
                  </p>
                )}

                {authTab === 'login' && forgotMode ? (
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={resetBusy}
                      className="knight-btn knight-ornate-btn min-h-[40px] flex-1 rounded-xl px-4 py-2 text-xs font-extrabold text-amber-50 disabled:opacity-60"
                    >
                      {resetBusy ? 'กำลังส่ง...' : 'ส่งลิงก์รีเซ็ตรหัสผ่าน'}
                    </button>
                    <button
                      type="button"
                      disabled={resetBusy}
                      onClick={() => {
                        setForgotMode(false);
                        setLocalAuthError(null);
                        setResetSuccessNotice(null);
                      }}
                      className="min-h-[40px] rounded-xl border border-amber-300/30 bg-black/50 px-3 py-2 text-xs font-bold text-amber-100 hover:bg-stone-900"
                    >
                      กลับ
                    </button>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="knight-btn knight-ornate-btn min-h-[42px] w-full rounded-xl px-5 py-2.5 text-xs font-extrabold text-amber-50 disabled:opacity-60"
                  >
                    {authBusy
                      ? 'กำลังตรวจสอบบัญชีสมาชิก...'
                      : authTab === 'login'
                        ? 'เข้าสู่ระบบและโหลดข้อมูลตัวละคร'
                        : 'สมัครสมาชิกและสร้างตัวละคร'}
                  </button>
                )}
              </form>
            </div>

            {onForceRepatch && (
              <button
                type="button"
                onClick={onForceRepatch}
                className="knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-bold text-sky-100"
              >
                <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>โหลดแพทช์ทับไฟล์เดิมทั้งหมด (100%)</span>
              </button>
            )}
          </div>
        ) : !cloudSettled ? (
          /* Phase 4A: Authenticated Member -> Automatically Loading 100% of Member's Saved Data */
          <div className="knight-panel mt-3 flex w-full flex-col items-center gap-3 rounded-2xl p-5 text-center sm:p-6">
            {saveStatus === 'error' ? (
              <>
                <AlertTriangle className="h-8 w-8 text-rose-400" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-extrabold text-rose-200">
                    ไม่สามารถดึงข้อมูลตัวละครของสมาชิกได้
                  </h2>
                  <p className="mt-1 text-xs text-rose-100/85">
                    {saveErrorMessage || 'การเชื่อมต่อฐานข้อมูลขัดข้อง'}
                  </p>
                  <p className="mt-1 text-[11px] text-amber-200/75">{user.email}</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {onSyncSaveNow && (
                    <button
                      type="button"
                      onClick={onSyncSaveNow}
                      className="knight-btn inline-flex items-center gap-2 rounded-xl border border-rose-300/80 bg-gradient-to-b from-rose-500 to-rose-700 px-5 py-2 text-xs font-extrabold text-white shadow hover:brightness-110"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>ดึงข้อมูลอีกครั้ง</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSignOut}
                    disabled={authBusy}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/35 bg-stone-900/80 px-4 py-2 text-xs font-bold text-amber-100 hover:bg-stone-800"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>ออกจากระบบ</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <Loader2 className="h-8 w-8 animate-spin text-amber-300" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-extrabold text-amber-200 sm:text-base">
                    กำลังโหลดข้อมูลสมาชิกโดยอัตโนมัติ...
                  </h2>
                  <p className="mt-1 text-xs text-amber-100/80">
                    {user.email || 'บัญชีสมาชิก'}
                  </p>
                  <p className="mt-1 text-[11px] text-sky-200/85">
                    กำลังดึงเลเวล, ค่าพลัง, ไอเทมในกระเป๋า, อุปกรณ์ตีบวก และพิกัดล่าสุด 100%
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  disabled={authBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-950/55 px-3 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/70"
                >
                  <LogOut className="h-3 w-3" aria-hidden="true" />
                  <span>ยกเลิก / เปลี่ยนบัญชี</span>
                </button>
              </>
            )}
          </div>
        ) : (
          /* Phase 4B: Full Member Character Loaded & Ready to Enter World */
          <div className="mt-3 flex w-full max-w-md flex-col items-center">
            <div className="knight-panel w-full rounded-2xl p-4 text-left sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  {playerSave ? (
                    <img
                      src={
                        playerSave.characterClass === 'mage'
                          ? MAGE_CLASS_LOGO_URL
                          : playerSave.characterClass === 'elf'
                            ? ELF_CLASS_LOGO_URL
                            : playerSave.characterClass === 'assassin'
                              ? ASSASSIN_CLASS_LOGO_URL
                              : KNIGHT_CLASS_LOGO_URL
                      }
                      alt={
                        playerSave.characterClass === 'mage'
                          ? 'Arcane Mage'
                          : playerSave.characterClass === 'elf'
                            ? 'Elf Archer'
                            : playerSave.characterClass === 'assassin'
                              ? 'Shadow Assassin'
                              : 'Royal Knight'
                      }
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 shrink-0 rounded-lg border border-amber-400/55 bg-stone-950/85 object-contain p-0.5"
                    />
                  ) : user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'รูปโปรไฟล์'}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 shrink-0 rounded-full border border-emerald-400/60 object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-950/60">
                      <ShieldCheck className="h-5 w-5 text-emerald-300" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p
                      className={`flex items-center gap-1.5 truncate text-sm font-extrabold sm:text-base ${
                        isGmUser
                          ? 'text-red-400 drop-shadow-[0_0_8px_rgba(239,68,68,0.75)]'
                          : 'text-amber-100'
                      }`}
                    >
                      {isGmUser && (
                        <span className="shrink-0 rounded border border-red-400/80 bg-red-950/90 px-1.5 py-0.5 text-[10px] font-black text-red-300">
                          GM
                        </span>
                      )}
                      <span className="truncate">
                        {playerSave?.displayName || user.displayName || 'บัญชีสมาชิก (4 สล็อต)'}
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-amber-200/75">
                      {user.email || 'บัญชีสมาชิก'} · {playerSave ? `ดินแดน: ${savedLastMapName}` : 'พร้อมสร้างตัวละครใหม่'}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <span className="font-display text-lg font-black text-amber-300 tabular-nums">
                    {playerSave ? `Lv.${playerSave.level}` : '4 Slots'}
                  </span>
                </div>
              </div>

              {playerSave ? (
                <>
                  {/* EXP Bar */}
                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between text-[11px] text-amber-100/75 tabular-nums">
                      <span>ค่าประสบการณ์ (EXP)</span>
                      <span>
                        {playerSave.exp} / {expToNext} ({expPct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-500 transition-[width] duration-300"
                        style={{ width: `${expPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Player Statistics Grid */}
                  <div className="mt-3 grid grid-cols-4 gap-2 border-t border-amber-300/15 pt-3 text-center">
                    <div>
                      <div className="text-[10.5px] text-amber-200/65">มอนสเตอร์</div>
                      <div className="font-display mt-0.5 text-sm font-bold text-amber-100 tabular-nums sm:text-base">
                        {playerSave.monstersSlain}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] text-amber-200/65">บอส</div>
                      <div className="font-display mt-0.5 text-sm font-bold text-rose-300 tabular-nums sm:text-base">
                        {playerSave.bossesSlain}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] text-amber-200/65">ดาเมจสูงสุด</div>
                      <div className="font-display mt-0.5 text-sm font-bold text-sky-300 tabular-nums sm:text-base">
                        {playerSave.highestDamage}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] text-amber-200/65">เหรียญทอง</div>
                      <div className={`font-display mt-0.5 text-sm font-bold tabular-nums sm:text-base ${getGoldTextColorClass(playerSave.gold, 'text-amber-300')}`}>
                        {playerSave.gold.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* Loaded Gear & Bag Summary */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/15 bg-black/35 px-2.5 py-1.5 text-[10.5px] text-amber-100/85">
                    <span>ชุดสวมใส่: <strong className="text-amber-300">{equippedSetLabel}</strong></span>
                    <span>ยาฟื้นพลัง: <strong className="text-emerald-300">{playerSave.hpPotions}</strong></span>
                    <span>หินตีบวก: <strong className="text-sky-300">{totalUpgradeStones.toLocaleString()}</strong></span>
                  </div>
                </>
              ) : (
                <div className="mt-3 rounded-lg border border-amber-300/20 bg-black/40 px-3 py-2.5 text-center text-xs text-amber-100/85">
                  เข้าสู่หน้าเลือกตัวละคร (สูงสุด 4 สล็อต) เพื่อสร้างอัศวิน Royal Knight, เอลฟ์ Elf, จอมเวท Mage หรือแอสซาซิน Shadow Assassin ของคุณ
                </div>
              )}

              {/* Cloud Save Status + Account Controls */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-amber-300/15 pt-2.5 text-[11px]">
                <span
                  className={
                    saveStatus === 'error'
                      ? 'text-rose-300'
                      : saveStatus === 'saving'
                        ? 'text-sky-300'
                        : 'text-emerald-300'
                  }
                >
                  {saveStatus === 'error'
                    ? saveErrorMessage || 'ซิงค์เซฟไม่สำเร็จ'
                    : saveStatus === 'saving'
                      ? 'กำลังซิงค์เซฟขึ้นเซิร์ฟเวอร์...'
                      : lastSavedAt
                        ? `โหลดข้อมูลสมาชิกครบ 100% · ${new Date(lastSavedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`
                        : 'โหลดข้อมูลสมาชิกครบ 100%'}
                </span>

                <div className="flex items-center gap-1.5">
                  {onSyncSaveNow && (
                    <button
                      type="button"
                      onClick={onSyncSaveNow}
                      className="knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[11px] font-bold text-sky-100"
                    >
                      <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>รีเฟรชเซฟ</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSignOut}
                    disabled={authBusy}
                    className="knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[11px] font-bold text-rose-100 disabled:opacity-50"
                  >
                    <LogOut className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>ออกจากระบบ</span>
                  </button>
                </div>
              </div>

              {canPublish && onPublishMap && (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-amber-300/10 pt-2 text-[10.5px]">
                  <button
                    type="button"
                    onClick={onPublishMap}
                    disabled={publishingMap}
                    className="knight-ornate-btn inline-flex min-w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 font-bold text-amber-100 disabled:opacity-50"
                  >
                    {publishingMap ? (
                      <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                      <CloudUpload className="h-3 w-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>ซิงค์ 5 แมพขึ้นเซิร์ฟเวอร์</span>
                  </button>
                  {publishResult && (
                    <span className="min-w-0 truncate text-right text-emerald-300">{publishResult}</span>
                  )}
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={onStartGame}
                disabled={!isReady || serverStatus === 'OFFLINE'}
                className="knight-btn knight-ornate-btn knight-ornate-btn-active inline-flex w-auto min-w-[230px] max-w-full items-center justify-center gap-3 whitespace-nowrap rounded-2xl px-8 py-3 text-base font-extrabold tracking-wide text-amber-100 disabled:cursor-not-allowed disabled:opacity-65 sm:min-w-[260px] sm:px-10 sm:py-3.5 sm:text-lg"
              >
                {serverStatus === 'OFFLINE' ? (
                  <>
                    <Lock className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
                    <span>เซิร์ฟเวอร์ปิดปรับปรุง</span>
                  </>
                ) : !isReady ? (
                  <>
                    <Loader2 className="h-5 w-5 shrink-0 animate-spin text-amber-200" aria-hidden="true" />
                    <span className="tabular-nums">
                      {mapPreparing ? 'กำลังเตรียมแผนที่ของตัวละคร...' : 'กำลังเตรียมโลก 3D...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Swords className="h-5 w-5 shrink-0 text-amber-200" aria-hidden="true" />
                    <span>เข้าสู่เกม</span>
                  </>
                )}
              </button>

              {isReady && onForceRepatch && (
                <button
                  type="button"
                  onClick={onForceRepatch}
                  className="knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-semibold text-sky-100"
                >
                  <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>โหลดแพทช์ทับไฟล์เดิมทั้งหมด (100%)</span>
                </button>
              )}
            </div>

            <div className="mt-3 flex w-full justify-center">
              <AssetFailureBanner onRetry={onForceRepatch ?? onRetryBoot} />
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Bottom Real-Time Patch Progress Bar */}
      <footer className="relative z-10 w-full border-t border-amber-400/25 bg-[#050912]/90 px-4 pt-2 pb-2.5 backdrop-blur-sm sm:px-8 sm:pb-3">
        <div className="mx-auto max-w-[1440px]">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-100/90 sm:text-xs">
            <span className="min-w-0 truncate font-semibold">
              {activeMap.name} · {MAP_BIOME_LABELS[activeMap.biome]} —{' '}
              <span className={bootError ? 'text-rose-300' : 'text-sky-200'}>
                {liveStatusText}
              </span>
            </span>
            <span className="font-display shrink-0 font-bold text-amber-300 tabular-nums">
              {totalFiles > 0 && `ไฟล์ ${completedFiles}/${totalFiles} · `}
              {preloadTotalMb > 0 && `${preloadLoadedMb.toFixed(1)}/${preloadTotalMb.toFixed(1)} MB`}
              {speedMbps > 0.05 && !isCachedMode && !engineReady ? ` · ${speedMbps.toFixed(1)} MB/s` : ''}
              {` · ${clampedPct}%`}
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={clampedPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="ความคืบหน้าการดาวน์โหลดและอัพเดทแพทช์แบบเรียลไทม์"
            className="h-2 w-full overflow-hidden rounded-full bg-white/12"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-150 ease-out ${
                bootError
                  ? 'bg-rose-500'
                  : engineReady || (isCachedMode && !isOverwriteMode)
                    ? 'bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300'
                    : 'bg-gradient-to-r from-amber-500 via-amber-200 to-sky-300'
              }`}
              style={{ width: `${clampedPct}%` }}
            />
          </div>

          <div className="mt-1.5 flex items-center gap-1.5 text-[10.5px] font-medium text-amber-200/80 sm:text-[11px]">
            <Info className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
            <span className="truncate sm:whitespace-normal">
              หมายเหตุ: ระบบจะดาวน์โหลดและอัพเดทแพทช์ให้ครบ 100% ก่อนเข้าสู่หน้าล็อคอิน และโหลดข้อมูลตัวละครของสมาชิกทั้งหมดโดยอัตโนมัติ
            </span>
          </div>
        </div>
      </footer>
    </section>
  );
};
