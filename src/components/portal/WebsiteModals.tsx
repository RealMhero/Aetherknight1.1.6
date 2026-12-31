import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coins,
  CreditCard,
  Crown,
  Download,
  Gift,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Monitor,
  Play,
  QrCode,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Swords,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { WEBSITE_THEME } from '../../config/websiteTheme';
import {
  CLASS_DISPLAY_LABELS,
  PAYMENT_METHODS,
  TOPUP_PACKAGES,
  type GuildRankingRecord,
  type LeaderboardRecord,
  type LibraryGuideId,
  type LibraryGuideRecord,
  type NewsRecord,
  type PaymentMethodId,
  type TopUpOrderRecord,
  type TopUpPackageId,
} from '../../firebase/portalService';
import type { RedeemCodeResult } from '../../firebase/redeemService';
import type { CharacterClass, PlayerSaveData } from '../../game/mapData';
import { MAINTENANCE_NOTICE_MESSAGE } from '../../firebase/aetherknightDashboardApi';
import { isSuperGmEmail, validateCharacterName } from '../../shared/moderation';
import { isExcludedCharacterName, isTeamGuildName } from '../../firebase/aetherknightDashboardApi';
import { RedeemCodeForm } from './RedeemCodeModal';

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  children,
}) => {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/82 p-3 backdrop-blur-md sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`frost-ornate-card relative flex max-h-[90dvh] w-full ${maxWidthClass} flex-col overflow-hidden text-[#edf5ff]`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#d4af5f]/25 bg-gradient-to-r from-[#0b1c31] via-[#132944] to-[#0b1c31] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold tracking-wide text-[#f7ecd0] sm:text-xl">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#9ec5e6] sm:text-[13px]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-[#d4af5f]/35 bg-[#081321] text-[#e7cf98] transition hover:border-[#f2d38a] hover:bg-[#142c49] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="bag-scroll overflow-y-auto p-5 sm:p-6">{children}</div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 1. Register / Login Account Modal                                          */
/* -------------------------------------------------------------------------- */
export interface RegisterAccountModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: 'register' | 'login';
  user: User | null;
  playerSave?: PlayerSaveData | null;
  characterSlots?: PlayerSaveData[];
  authBusy: boolean;
  authError: string | null;
  onSignInGoogle: () => Promise<void>;
  onSignInEmail: (identifier: string, password: string) => Promise<boolean>;
  onRegisterEmail: (email: string, password: string, displayName: string) => Promise<boolean>;
  onResetPassword?: (email: string) => Promise<{ ok: boolean; message: string }>;
  onStartGame: () => void;
  onSignOut?: () => Promise<void>;
  onRedeemCodeSuccess?: (result: RedeemCodeResult) => Promise<RedeemCodeResult | void> | RedeemCodeResult | void;
  isMaintenance?: boolean;
}

export const RegisterAccountModal: React.FC<RegisterAccountModalProps> = ({
  open,
  onClose,
  initialMode = 'register',
  user,
  playerSave = null,
  characterSlots = [],
  authBusy,
  authError,
  onSignInGoogle,
  onSignInEmail,
  onRegisterEmail,
  onResetPassword,
  onStartGame,
  onSignOut,
  onRedeemCodeSuccess,
  isMaintenance = false,
}) => {
  const [mode, setMode] = useState<'register' | 'login'>(initialMode);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [accountTab, setAccountTab] = useState<'info' | 'redeem'>('info');
  const [username, setUsername] = useState('');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setForgotMode(false);
      setAccountTab('info');
      setLocalError(null);
      setSuccessNotice(null);
    }
  }, [open, initialMode]);

  const isGmEmail = isSuperGmEmail(email);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setLocalError(null);
    setSuccessNotice(null);

    if (mode === 'register') {
      const cleanUser = username.trim();
      if (cleanUser) {
        if (cleanUser.length < 2) {
          setLocalError('ชื่อบัญชีต้องมีความยาวอย่างน้อย 2 ตัวอักษร');
          return;
        }
        const check = validateCharacterName(cleanUser, {
          minLength: 2,
          maxLength: 32,
          allowGm: isGmEmail,
        });
        if (!check.ok) {
          setLocalError(check.reason);
          return;
        }
      }
      if (!email.trim() || !email.includes('@')) {
        setLocalError('กรุณากรอกอีเมลที่ถูกต้อง');
        return;
      }
      if (password.length < 6) {
        setLocalError('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
      const ok = await onRegisterEmail(email.trim(), password, cleanUser);
      if (ok) {
        setSuccessNotice('สมัครไอดีสำเร็จแล้ว สามารถใช้อีเมลและรหัสผ่านเข้าสู่เกมได้ทันที');
      }
    } else if (forgotMode) {
      if (!onResetPassword) return;
      const targetEmail = (resetEmail || loginIdentifier).trim();
      if (!targetEmail || !targetEmail.includes('@')) {
        setLocalError('กรุณากรอกอีเมลที่ลงทะเบียนไว้');
        return;
      }
      setResetBusy(true);
      try {
        const res = await onResetPassword(targetEmail);
        if (res.ok) {
          setSuccessNotice(res.message);
        } else {
          setLocalError(res.message);
        }
      } finally {
        setResetBusy(false);
      }
    } else {
      const cleanId = loginIdentifier.trim();
      if (!cleanId || !cleanId.includes('@')) {
        setLocalError('กรุณากรอกอีเมลที่ถูกต้อง');
        return;
      }
      if (!password) {
        setLocalError('กรุณากรอกรหัสผ่าน');
        return;
      }
      const ok = await onSignInEmail(cleanId, password);
      if (ok) {
        onClose();
      }
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={user ? 'บัญชีสมาชิก AetherKnight' : mode === 'register' ? 'สมัครไอดีสมาชิกใหม่' : 'เข้าสู่ระบบสมาชิก'}
      subtitle="ระบบบัญชีสมาชิก AetherKnight พร้อมบันทึกตัวละครอัตโนมัติ"
      maxWidthClass="max-w-lg"
    >
      {user ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-amber-500/20 bg-black/50 p-1">
            <button
              type="button"
              onClick={() => setAccountTab('info')}
              className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg text-sm font-semibold transition ${
                accountTab === 'info'
                  ? 'bg-gradient-to-b from-amber-600/80 to-amber-900/90 text-white shadow'
                  : 'text-amber-100/70 hover:text-white'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>ข้อมูลบัญชี</span>
            </button>
            <button
              type="button"
              onClick={() => setAccountTab('redeem')}
              className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg text-sm font-semibold transition ${
                accountTab === 'redeem'
                  ? 'bg-gradient-to-b from-red-700 to-red-900 text-white shadow'
                  : 'text-amber-200/85 hover:text-white'
              }`}
            >
              <Gift className="h-4 w-4" />
              <span>กรอกไอเทมโค้ด</span>
            </button>
          </div>

          {accountTab === 'redeem' ? (
            <div className="space-y-4">
              <RedeemCodeForm
                user={user}
                playerSave={playerSave}
                characterSlots={characterSlots}
                onRedeemed={onRedeemCodeSuccess}
                resetToken={open && accountTab === 'redeem'}
                compact
                idPrefix="account-modal-redeem"
              />
              <div className="flex flex-wrap justify-between gap-2 border-t border-amber-500/20 pt-3">
                <button
                  type="button"
                  onClick={() => setAccountTab('info')}
                  className="rounded-xl border border-amber-500/30 bg-black/40 px-4 py-2 text-xs font-semibold text-amber-100 transition hover:bg-stone-900"
                >
                  กลับหน้าข้อมูลบัญชี
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-amber-500/30 bg-black/40 px-4 py-2 text-xs font-semibold text-amber-100 transition hover:bg-stone-900"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3.5 rounded-xl border border-emerald-500/35 bg-emerald-950/30 p-4">
                <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-400" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-emerald-200">เข้าสู่ระบบเรียบร้อยแล้ว</p>
                  <p className="truncate text-xs text-amber-100/80">
                    {playerSave?.displayName || user.displayName || 'นักรบแห่งเอเธอร์'} · {user.email}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-amber-500/25 bg-black/35 p-3">
                  <p className="text-amber-100/65">ตัวละครหลัก</p>
                  <p className="mt-1 truncate font-bold text-white">
                    {playerSave?.displayName || 'พร้อมสร้างตัวละคร'}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-500/25 bg-black/35 p-3">
                  <p className="text-amber-100/65">เลเวล / อาชีพ</p>
                  <p className="mt-1 truncate font-bold text-amber-200">
                    {playerSave
                      ? `Lv.${playerSave.level} (${CLASS_DISPLAY_LABELS[playerSave.characterClass]})`
                      : '4 สล็อตพร้อมเล่น'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAccountTab('redeem')}
                className="flex w-full items-center justify-between rounded-xl border border-amber-400/45 bg-gradient-to-r from-amber-950/60 via-[#1a150b] to-amber-950/60 px-4 py-3 text-left transition hover:border-amber-300"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-900/40">
                    <Gift className="h-4 w-4 text-amber-300" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-amber-100">กรอกไอเทมโค้ด (Redeem Code)</div>
                    <div className="text-[11px] text-amber-100/70">รับไอเทมโค้ดส่งเข้าตัวละครที่เลือกทันที</div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-amber-300" />
              </button>

              <div className="flex flex-wrap justify-end gap-2.5">
                {onSignOut && (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void onSignOut()}
                    className="mr-auto inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-black/40 px-3.5 py-2.5 text-xs font-semibold text-amber-100 transition hover:bg-stone-900 disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>ออกจากระบบ</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-amber-500/30 bg-black/40 px-4 py-2.5 text-sm font-semibold text-amber-100 transition hover:bg-stone-900"
                >
                  ปิดหน้าต่าง
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartGame();
                  }}
                  aria-disabled={isMaintenance}
                  className={
                    isMaintenance
                      ? 'inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-[#1a1611] px-5 py-2.5 text-sm font-bold text-amber-200/85 transition hover:border-amber-300/70'
                      : 'inline-flex items-center gap-2 rounded-xl border border-red-400/60 bg-gradient-to-b from-red-600 to-red-800 px-6 py-2.5 text-sm font-bold text-white shadow-[0_0_20px_rgba(220,38,38,0.45)] transition hover:brightness-110'
                  }
                >
                  {isMaintenance ? (
                    <>
                      <Lock className="h-4 w-4" />
                      <span>ปิดปรับปรุงเซิร์ฟเวอร์</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-current" />
                      <span>เริ่มเกมทันที</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-amber-500/20 bg-black/50 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setForgotMode(false);
                setLocalError(null);
                setSuccessNotice(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg text-sm font-semibold transition ${
                mode === 'register'
                  ? 'bg-gradient-to-b from-red-700 to-red-900 text-white shadow'
                  : 'text-amber-100/70 hover:text-white'
              }`}
            >
              <UserPlus className="h-4 w-4" />
              <span>สมัครไอดี</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setForgotMode(false);
                setLocalError(null);
                setSuccessNotice(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg text-sm font-semibold transition ${
                mode === 'login'
                  ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50'
                  : 'text-amber-100/70 hover:text-white'
              }`}
            >
              <LogIn className="h-4 w-4" />
              <span>เข้าสู่ระบบ</span>
            </button>
          </div>

          <button
            type="button"
            disabled={authBusy}
            onClick={() => void onSignInGoogle()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-amber-400/40 bg-gradient-to-b from-[#23181b] to-[#120d11] px-4 py-2.5 text-sm font-bold text-amber-100 transition hover:border-amber-300/75 hover:shadow-[0_0_16px_rgba(234,179,8,0.22)] disabled:opacity-60"
          >
            {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4 text-amber-300" />}
            <span>เชื่อมต่อด้วยบัญชี Google</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-amber-200/50">
            <span className="h-px flex-1 bg-amber-500/20" />
            <span>{mode === 'register' ? 'หรือสมัครด้วยอีเมลและรหัสผ่าน' : 'หรือเข้าสู่ระบบด้วยอีเมล'}</span>
            <span className="h-px flex-1 bg-amber-500/20" />
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {mode === 'login' && forgotMode ? (
              <>
                <div className="rounded-xl border border-amber-500/25 bg-black/40 p-3 text-xs text-amber-100/85">
                  กรอกอีเมลสมาชิกที่ลงทะเบียนไว้ ระบบจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปยังอีเมลของคุณ
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-amber-100/80">
                    อีเมลที่ลงทะเบียน
                  </label>
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-amber-500/25 bg-black/55 px-3.5 py-2.5 text-sm text-white placeholder-amber-100/35 outline-none focus:border-amber-400"
                  />
                </div>
              </>
            ) : mode === 'register' ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-amber-100/80">อีเมล</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-amber-500/25 bg-black/55 px-3.5 py-2.5 text-sm text-white placeholder-amber-100/35 outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-amber-100/80">
                    ชื่อบัญชี (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    minLength={2}
                    maxLength={32}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="nickname"
                    placeholder="เช่น SilverKnight (เว้นว่างได้)"
                    className="w-full rounded-xl border border-amber-500/25 bg-black/55 px-3.5 py-2.5 text-sm text-white placeholder-amber-100/35 outline-none focus:border-amber-400"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-medium text-amber-100/80">
                  อีเมล
                </label>
                <input
                  type="email"
                  required
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  autoComplete="email"
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-amber-500/25 bg-black/55 px-3.5 py-2.5 text-sm text-white placeholder-amber-100/35 outline-none focus:border-amber-400"
                />
              </div>
            )}

            {!(mode === 'login' && forgotMode) && (
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-amber-100/80">รหัสผ่าน</label>
                  {mode === 'login' && onResetPassword && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(loginIdentifier.trim());
                        setForgotMode(true);
                        setLocalError(null);
                        setSuccessNotice(null);
                      }}
                      className="text-xs font-semibold text-amber-300 underline decoration-amber-400/50 underline-offset-2 transition hover:text-amber-200"
                    >
                      ลืมรหัสผ่าน?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  className="w-full rounded-xl border border-amber-500/25 bg-black/55 px-3.5 py-2.5 text-sm text-white placeholder-amber-100/35 outline-none focus:border-amber-400"
                />
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-amber-100/80">
                  ยืนยันรหัสผ่าน
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="กรอกรหัสผ่านอีกครั้ง"
                  className="w-full rounded-xl border border-amber-500/25 bg-black/55 px-3.5 py-2.5 text-sm text-white placeholder-amber-100/35 outline-none focus:border-amber-400"
                />
              </div>
            )}

            {(localError || authError) && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/45 bg-red-950/55 px-3 py-2.5 text-xs text-red-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{localError || authError}</span>
              </div>
            )}

            {successNotice && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-500/45 bg-emerald-950/55 px-3 py-2.5 text-xs text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{successNotice}</span>
              </div>
            )}

            {mode === 'login' && forgotMode ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="submit"
                  disabled={resetBusy}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-amber-400/60 bg-gradient-to-b from-amber-600 to-amber-800 px-5 py-2.5 text-sm font-bold text-white shadow transition hover:brightness-110 disabled:opacity-60"
                >
                  {resetBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  <span>ส่งลิงก์รีเซ็ตรหัสผ่าน</span>
                </button>
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => {
                    setForgotMode(false);
                    setLocalError(null);
                    setSuccessNotice(null);
                  }}
                  className="min-h-[44px] rounded-xl border border-amber-500/30 bg-black/45 px-4 py-2.5 text-xs font-semibold text-amber-100 transition hover:bg-stone-900"
                >
                  กลับหน้าเข้าสู่ระบบ
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={authBusy}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-red-400/60 bg-gradient-to-b from-red-600 via-red-700 to-red-900 px-5 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_rgba(220,38,38,0.45)] transition hover:brightness-110 disabled:opacity-60"
              >
                {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                <span>{mode === 'register' ? 'ยืนยันสมัครไอดี' : 'เข้าสู่ระบบ'}</span>
              </button>
            )}
          </form>
        </div>
      )}
    </ModalShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Top-Up Modal (Connected to account top-up history)                      */
/* -------------------------------------------------------------------------- */
export interface TopUpModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  playerSave: PlayerSaveData | null;
  aetherPoints: number;
  orders: TopUpOrderRecord[];
  loadingHistory: boolean;
  onOpenRegister: () => void;
  onConfirmTopUp: (params: {
    packageId: TopUpPackageId;
    paymentMethod: PaymentMethodId;
    characterName: string;
  }) => Promise<TopUpOrderRecord>;
}

export const TopUpModal: React.FC<TopUpModalProps> = ({
  open,
  onClose,
  user,
  playerSave,
  aetherPoints,
  orders,
  loadingHistory,
  onOpenRegister,
  onConfirmTopUp,
}) => {
  const [selectedPkg, setSelectedPkg] = useState<TopUpPackageId>('pkg_300');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('promptpay');
  const [characterInput, setCharacterInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receiptSuccess, setReceiptSuccess] = useState<TopUpOrderRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePackage = useMemo(
    () => TOPUP_PACKAGES.find((p) => p.id === selectedPkg) ?? TOPUP_PACKAGES[2],
    [selectedPkg],
  );
  const targetCharacterName =
    characterInput.trim() || playerSave?.displayName || user?.displayName || 'Knight';

  const handlePurchase = async () => {
    if (!user || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    setReceiptSuccess(null);
    try {
      const order = await onConfirmTopUp({
        packageId: selectedPkg,
        paymentMethod,
        characterName: targetCharacterName,
      });
      setReceiptSuccess(order);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถทำรายการเติมเงินได้');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="เติมเงินรับ Aether Points"
      subtitle="บันทึกรายการสั่งซื้อและสะสมพอยท์ลงฐานข้อมูลบัญชีสมาชิกแบบเรียลไทม์"
      maxWidthClass="max-w-3xl"
    >
      {!user ? (
        <div className="space-y-4 py-4 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-950/35 text-amber-300">
            <Coins className="h-7 w-7" />
          </div>
          <div>
            <h3 className="text-base font-bold text-amber-100">กรุณาเข้าสู่ระบบหรือสมัครไอดีก่อนเติมเงิน</h3>
            <p className="mt-1 text-xs text-amber-100/70">
              พอยท์และประวัติการทำรายการจะผูกกับบัญชีผู้ใช้ในฐานข้อมูลโดยตรง
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenRegister();
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-red-400/60 bg-gradient-to-b from-red-600 to-red-800 px-6 py-2.5 text-sm font-bold text-white shadow-[0_0_20px_rgba(220,38,38,0.45)] transition hover:brightness-110"
          >
            <LogIn className="h-4 w-4" />
            <span>เข้าสู่ระบบ / สมัครไอดี</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Account Wallet Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-[#19121a] px-4 py-3">
            <div className="min-w-0">
              <p className="text-xs text-amber-100/65">บัญชีที่ทำรายการ</p>
              <p className="truncate text-sm font-bold text-amber-100">{user.email || user.displayName}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-amber-100/65">ยอดพอยท์สะสมในระบบ</p>
              <p className="font-display text-lg font-extrabold text-amber-300 tabular-nums">
                {aetherPoints.toLocaleString()} AP
              </p>
            </div>
          </div>

          {/* Step 1: Select Package */}
          <div>
            <p className="mb-2.5 text-xs font-semibold text-amber-200/85">
              1. เลือกแพ็กเกจ Aether Points (รับโบนัสพิเศษเพิ่มทุกแพ็กเกจ)
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {TOPUP_PACKAGES.map((pkg) => {
                const active = pkg.id === selectedPkg;
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => setSelectedPkg(pkg.id)}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                      active
                        ? 'border-red-400 bg-gradient-to-b from-red-950/75 to-[#160d12] shadow-[0_0_20px_rgba(220,38,38,0.28)]'
                        : 'border-amber-500/20 bg-black/45 hover:border-amber-400/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-amber-100/90">{pkg.name}</span>
                      {pkg.recommended && (
                        <span className="text-[11px] font-bold text-amber-300">ยอดนิยม</span>
                      )}
                    </div>
                    <div className="mt-2">
                      <p className="font-display text-lg font-extrabold text-amber-300 tabular-nums">
                        {pkg.basePoints.toLocaleString()} AP
                      </p>
                      <p className="text-xs font-semibold text-emerald-400 tabular-nums">
                        + โบนัส {pkg.bonusPoints.toLocaleString()} AP
                      </p>
                    </div>
                    <div className="mt-3 border-t border-amber-500/15 pt-2 text-right text-sm font-bold text-white tabular-nums">
                      ฿{pkg.priceThb.toLocaleString()}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Payment Method & Target Character */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-semibold text-amber-200/85">2. ช่องทางการชำระเงิน</p>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.map((pm) => {
                  const active = pm.id === paymentMethod;
                  return (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setPaymentMethod(pm.id)}
                      className={`flex min-h-[54px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                        active
                          ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                          : 'border-amber-500/20 bg-black/45 text-amber-100/70 hover:border-amber-400/45'
                      }`}
                    >
                      {pm.id === 'promptpay' ? (
                        <QrCode className="h-4 w-4 shrink-0 text-amber-300" />
                      ) : pm.id === 'truemoney' ? (
                        <Wallet className="h-4 w-4 shrink-0 text-amber-300" />
                      ) : (
                        <CreditCard className="h-4 w-4 shrink-0 text-amber-300" />
                      )}
                      <span className="truncate font-semibold">{pm.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-semibold text-amber-200/85">
                3. ชื่อตัวละครที่รับพอยท์
              </label>
              <input
                type="text"
                value={characterInput}
                onChange={(e) => setCharacterInput(e.target.value)}
                maxLength={48}
                placeholder={playerSave?.displayName || user.displayName || 'ระบุชื่อตัวละคร'}
                className="w-full rounded-xl border border-amber-500/25 bg-black/55 px-3.5 py-2.5 text-sm text-white placeholder-amber-100/40 outline-none focus:border-amber-400"
              />
              <p className="mt-1.5 text-[11px] text-amber-100/60">
                รับรวมทั้งหมด{' '}
                <strong className="text-amber-300 tabular-nums">
                  {(activePackage.basePoints + activePackage.bonusPoints).toLocaleString()} AP
                </strong>{' '}
                เข้าสู่บัญชี
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/45 bg-red-950/55 px-3.5 py-2.5 text-xs text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {receiptSuccess && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/45 bg-emerald-950/45 px-4 py-3 text-xs text-emerald-100">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div>
                <p className="font-bold text-emerald-200">
                  เติมเงินสำเร็จ! รับ {receiptSuccess.totalPoints.toLocaleString()} Aether Points
                </p>
                <p className="mt-0.5 text-emerald-100/80">
                  รหัสรายการ: {receiptSuccess.topupId} · ตัวละคร: {receiptSuccess.characterName}
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-amber-500/20 pt-4">
            <div className="text-xs text-amber-100/75">
              ยอดชำระสุทธิ{' '}
              <span className="font-display text-base font-extrabold text-amber-300 tabular-nums">
                ฿{activePackage.priceThb.toLocaleString()}
              </span>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handlePurchase()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-red-400/60 bg-gradient-to-b from-red-600 via-red-700 to-red-900 px-6 py-2.5 text-sm font-bold text-white shadow-[0_0_24px_rgba(220,38,38,0.45)] transition hover:brightness-110 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              <span>ยืนยันการเติมเงิน</span>
            </button>
          </div>

          {/* Transaction History */}
          <div className="border-t border-amber-500/15 pt-4">
            <p className="mb-2 text-xs font-semibold text-amber-200/85">ประวัติการเติมเงินล่าสุด</p>
            {loadingHistory ? (
              <div className="flex items-center gap-2 py-3 text-xs text-amber-100/65">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>กำลังโหลดประวัติจากฐานข้อมูล...</span>
              </div>
            ) : orders.length === 0 ? (
              <p className="text-xs text-amber-100/55">ยังไม่มีประวัติการเติมเงินในบัญชีนี้</p>
            ) : (
              <div className="space-y-1.5">
                {orders.slice(0, 5).map((ord) => (
                  <div
                    key={ord.topupId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/15 bg-black/40 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-amber-100">
                      {ord.packageName} · {ord.characterName}
                    </span>
                    <span className="text-emerald-400 tabular-nums">
                      +{ord.totalPoints.toLocaleString()} AP (฿{ord.priceThb.toLocaleString()})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </ModalShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 2b. Top-Up Closed Notice Modal (Temporary Maintenance / Coming Soon)       */
/* -------------------------------------------------------------------------- */
export const TopUpClosedModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => (
  <ModalShell
    open={open}
    onClose={onClose}
    title="ระบบเติมเงินปิดให้บริการชั่วคราว"
    subtitle="กำลังปรับปรุงระบบชำระเงินและตรวจสอบความปลอดภัยก่อนเปิดให้บริการ"
    maxWidthClass="max-w-md"
  >
    <div className="space-y-4 py-3 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#c59b4d]/45 bg-[#1b161e] text-amber-300">
        <Clock className="h-7 w-7" aria-hidden="true" />
      </div>
      <div className="space-y-1.5">
        <h3 className="text-base font-bold text-amber-100">
          ปิดหน้าเติมเงินชั่วคราว
        </h3>
        <p className="text-xs leading-relaxed text-amber-100/75 sm:text-sm">
          ทีมงานปิดระบบเติมเงินไว้ชั่วคราวเพื่อให้ผู้เล่นสามารถสนุกกับเกมและทดสอบสมดุลได้อย่างเต็มที่ โปรดติดตามประกาศเปิดให้บริการในหัวข้อการอัปเดต
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[#c59b4d]/60 bg-gradient-to-b from-[#9e7833] via-[#785921] to-[#4b3511] px-7 py-2 text-sm font-bold text-amber-50 transition hover:brightness-110"
      >
        รับทราบ
      </button>
    </div>
  </ModalShell>
);

/* -------------------------------------------------------------------------- */
/* 3. Full Leaderboard Modal (Players + Guild Rankings)                       */
/* -------------------------------------------------------------------------- */
export interface FullLeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  entries: LeaderboardRecord[];
  guilds: GuildRankingRecord[];
  initialTab?: 'players' | 'guilds';
  onSelectGuild: (guild: GuildRankingRecord, rank: number) => void;
}

export const FullLeaderboardModal: React.FC<FullLeaderboardModalProps> = ({
  open,
  onClose,
  entries,
  guilds,
  initialTab = 'players',
  onSelectGuild,
}) => {
  const [tab, setTab] = useState<'players' | 'guilds'>(initialTab);
  const [classFilter, setClassFilter] = useState<'all' | CharacterClass>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries
      .filter((row) => {
        if (isExcludedCharacterName(row.displayName) || isTeamGuildName(row.guildName)) return false;
        if (classFilter !== 'all' && row.characterClass !== classFilter) return false;
        if (q && !row.displayName.toLowerCase().includes(q) && !row.guildName.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.level - a.level);
  }, [entries, classFilter, search]);

  const filteredGuilds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return guilds.filter((g) => {
      if (isTeamGuildName(g.name) || isExcludedCharacterName(g.leaderName) || isTeamGuildName(g.leaderName)) {
        return false;
      }
      if (!q) return true;
      return g.name.toLowerCase().includes(q) || g.leaderName.toLowerCase().includes(q);
    });
  }, [guilds, search]);

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={tab === 'players' ? 'อันดับเลเวลสูงสุดทั้งหมด' : 'อันดับกิลด์สูงสุดทั้งหมด'}
      subtitle={
        tab === 'players'
          ? 'ทำเนียบอัศวินผู้เล่นจริงแห่ง AetherKnight (ไม่นับรวมบัญชี GM)'
          : 'คลิกที่กิลด์เพื่อดูรายชื่อสมาชิกและรายละเอียดทั้งหมด'
      }
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Main Mode Tabs: Players / Guilds */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-amber-500/25 bg-black/55 p-1">
          <button
            type="button"
            onClick={() => {
              setTab('players');
              setSearch('');
            }}
            className={`flex min-h-[38px] items-center justify-center gap-2 rounded-lg text-xs font-bold transition sm:text-sm ${
              tab === 'players'
                ? 'bg-gradient-to-b from-amber-600/80 to-amber-800/80 text-white shadow'
                : 'text-amber-100/70 hover:text-white'
            }`}
          >
            <Crown className="h-4 w-4" />
            <span>อันดับผู้เล่น</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('guilds');
              setSearch('');
            }}
            className={`flex min-h-[38px] items-center justify-center gap-2 rounded-lg text-xs font-bold transition sm:text-sm ${
              tab === 'guilds'
                ? 'bg-gradient-to-b from-red-700 to-red-900 text-white shadow'
                : 'text-amber-100/70 hover:text-white'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>อันดับกิลด์</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {tab === 'players' ? (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-500/20 bg-black/50 p-1">
              {(
                [
                  ['all', 'ทุกสายอาชีพ'],
                  ['knight', 'Knight'],
                  ['elf', 'Elf'],
                  ['mage', 'Mage'],
                  ['assassin', 'Assassin'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setClassFilter(key)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    classFilter === key
                      ? 'bg-red-700 text-white'
                      : 'text-amber-100/70 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-amber-200/75">
              ทั้งหมด <strong className="text-amber-300 tabular-nums">{guilds.length}</strong> กิลด์ · กดที่แถวเพื่อดูรายชื่อสมาชิก
            </p>
          )}

          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-200/50" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'players' ? 'ค้นหาชื่อผู้เล่นหรือกิลด์...' : 'ค้นหาชื่อกิลด์หรือหัวหน้ากิลด์...'
              }
              className="w-full rounded-xl border border-amber-500/25 bg-black/55 py-2 pl-9 pr-3 text-xs text-white placeholder-amber-100/40 outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {tab === 'players' ? (
          <div className="overflow-x-auto rounded-xl border border-amber-500/20 bg-black/40">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-amber-500/20 bg-[#1a1219] text-amber-200/80">
                  <th className="px-3.5 py-2.5 font-semibold">อันดับ</th>
                  <th className="px-3.5 py-2.5 font-semibold">ผู้เล่น</th>
                  <th className="px-3.5 py-2.5 font-semibold">Class</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Level</th>
                  <th className="hidden px-3.5 py-2.5 text-right font-semibold sm:table-cell">Combat Power</th>
                  <th className="hidden px-3.5 py-2.5 text-right font-semibold md:table-cell">บอสที่ปราบ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-500/10">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-amber-100/60">
                      ยังไม่มีข้อมูลตัวละครผู้เล่นในอันดับ (ระบบไม่นับรวมบัญชี GM)
                    </td>
                  </tr>
                ) : (
                  filtered.map((row, idx) => (
                    <tr key={`${row.entryId}_${idx}`} className="transition hover:bg-amber-500/5">
                      <td className="px-3.5 py-2.5 font-bold tabular-nums text-amber-300">
                        #{idx + 1}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          {idx === 0 && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                          <span className="font-semibold text-white">{row.displayName}</span>
                          {row.guildName && (
                            <span className="text-[11px] text-amber-200/55">[{row.guildName}]</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-amber-100/85">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <img
                            src={WEBSITE_THEME.classIcons[row.characterClass]}
                            alt={CLASS_DISPLAY_LABELS[row.characterClass]}
                            referrerPolicy="no-referrer"
                            className="h-5 w-5 shrink-0 rounded object-contain"
                          />
                          <span>{CLASS_DISPLAY_LABELS[row.characterClass]}</span>
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold text-amber-300 tabular-nums">
                        Lv.{row.level}
                      </td>
                      <td className="hidden px-3.5 py-2.5 text-right text-amber-100/85 tabular-nums sm:table-cell">
                        {row.combatPower.toLocaleString()}
                      </td>
                      <td className="hidden px-3.5 py-2.5 text-right text-red-300 tabular-nums md:table-cell">
                        {row.bossesSlain.toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-amber-500/20 bg-black/40">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-amber-500/20 bg-[#1a1219] text-amber-200/80">
                  <th className="px-3.5 py-2.5 font-semibold">อันดับ</th>
                  <th className="px-3.5 py-2.5 font-semibold">ชื่อกิลด์</th>
                  <th className="px-3.5 py-2.5 font-semibold">หัวหน้ากิลด์</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">เลเวลกิลด์</th>
                  <th className="hidden px-3.5 py-2.5 text-right font-semibold sm:table-cell">สมาชิก</th>
                  <th className="hidden px-3.5 py-2.5 text-right font-semibold md:table-cell">คะแนนรวม</th>
                  <th className="w-8 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-500/10">
                {filteredGuilds.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-amber-100/60">
                      ยังไม่มีข้อมูลกิลด์ในอันดับขณะนี้
                    </td>
                  </tr>
                ) : (
                  filteredGuilds.map((guild, idx) => {
                    const rank = guilds.findIndex((g) => g.guildId === guild.guildId) + 1;
                    return (
                      <tr
                        key={`${guild.guildId}_${idx}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectGuild(guild, rank)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectGuild(guild, rank);
                          }
                        }}
                        className="cursor-pointer transition hover:bg-amber-500/10 focus:bg-amber-500/10 focus:outline-none"
                      >
                        <td className="px-3.5 py-2.5 font-bold tabular-nums text-amber-300">
                          #{rank}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="flex items-center gap-2">
                            {rank === 1 && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                            <span className="font-semibold text-white">{guild.name}</span>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-amber-100/85">
                          {guild.leaderName}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-bold text-amber-300 tabular-nums">
                          Lv.{guild.level}
                        </td>
                        <td className="hidden px-3.5 py-2.5 text-right text-amber-100/80 tabular-nums sm:table-cell">
                          {guild.memberCount} คน
                        </td>
                        <td className="hidden px-3.5 py-2.5 text-right text-emerald-300 tabular-nums md:table-cell">
                          {guild.totalPoints.toLocaleString()}
                        </td>
                        <td className="px-2 py-2.5 text-right text-amber-300/70">
                          <ChevronRight className="ml-auto h-4 w-4" />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 3b. Guild Detail Modal (Full Member Roster)                                */
/* -------------------------------------------------------------------------- */
export interface GuildDetailModalProps {
  guild: GuildRankingRecord | null;
  rank: number | null;
  onClose: () => void;
}

const GUILD_ROLE_LABELS: Record<'leader' | 'vice_leader' | 'member', string> = {
  leader: 'หัวหน้ากิลด์',
  vice_leader: 'รองหัวหน้า',
  member: 'สมาชิก',
};

const GUILD_ROLE_STYLES: Record<'leader' | 'vice_leader' | 'member', string> = {
  leader: 'border-amber-400/50 bg-amber-500/20 text-amber-200',
  vice_leader: 'border-sky-400/45 bg-sky-500/15 text-sky-200',
  member: 'border-amber-500/20 bg-white/5 text-amber-100/75',
};

export const GuildDetailModal: React.FC<GuildDetailModalProps> = ({
  guild,
  rank,
  onClose,
}) => {
  const sortedMembers = useMemo(() => {
    if (!guild) return [];
    const roleOrder = { leader: 0, vice_leader: 1, member: 2 } as const;
    return [...guild.members].sort((a, b) => {
      const rDiff = roleOrder[a.role] - roleOrder[b.role];
      if (rDiff !== 0) return rDiff;
      if (b.level !== a.level) return b.level - a.level;
      return b.contributedPoints - a.contributedPoints;
    });
  }, [guild]);

  return (
    <ModalShell
      open={Boolean(guild)}
      onClose={onClose}
      title={guild ? `กิลด์ ${guild.name}` : 'รายละเอียดกิลด์'}
      subtitle={
        guild
          ? `อันดับ #${rank ?? '-'} · หัวหน้ากิลด์: ${guild.leaderName} · เลเวล ${guild.level}`
          : undefined
      }
      maxWidthClass="max-w-2xl"
    >
      {guild && (
        <div className="space-y-4">
          {/* Guild Summary Stats */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-amber-500/25 bg-[#181119] p-3 text-center">
              <p className="text-[11px] text-amber-100/65">อันดับกิลด์</p>
              <p className="font-display mt-0.5 text-lg font-extrabold text-amber-300 tabular-nums">
                #{rank ?? '-'}
              </p>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-[#181119] p-3 text-center">
              <p className="text-[11px] text-amber-100/65">เลเวลกิลด์</p>
              <p className="font-display mt-0.5 text-lg font-extrabold text-white tabular-nums">
                Lv.{guild.level}
              </p>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-[#181119] p-3 text-center">
              <p className="text-[11px] text-amber-100/65">จำนวนสมาชิก</p>
              <p className="font-display mt-0.5 text-lg font-extrabold text-sky-300 tabular-nums">
                {guild.memberCount} คน
              </p>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-[#181119] p-3 text-center">
              <p className="text-[11px] text-amber-100/65">คะแนนสะสม</p>
              <p className="font-display mt-0.5 text-lg font-extrabold text-emerald-300 tabular-nums">
                {guild.totalPoints.toLocaleString()}
              </p>
            </div>
          </div>

          {/* Leader Banner */}
          <div className="flex items-center gap-3 rounded-xl border border-amber-400/35 bg-gradient-to-r from-amber-950/45 to-[#161018] px-4 py-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-400/50 bg-amber-500/15 text-amber-300">
              <Crown className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-amber-200/75">หัวหน้ากิลด์</p>
              <p className="truncate text-sm font-bold text-white">{guild.leaderName}</p>
            </div>
          </div>

          {/* Full Member Roster */}
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-amber-200/85">
              <Users className="h-4 w-4 text-amber-300" />
              <span>รายชื่อสมาชิกในกิลด์ ({sortedMembers.length} คน)</span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-amber-500/20 bg-black/40">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-amber-500/20 bg-[#1a1219] text-amber-200/80">
                    <th className="px-3.5 py-2.5 font-semibold">ชื่อสมาชิก</th>
                    <th className="px-3.5 py-2.5 font-semibold">ตำแหน่ง</th>
                    <th className="px-3.5 py-2.5 font-semibold">สายอาชีพ</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">เลเวล</th>
                    <th className="hidden px-3.5 py-2.5 text-right font-semibold sm:table-cell">แต้มบริจาค</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-500/10">
                  {sortedMembers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-xs text-amber-100/60">
                        ยังไม่มีข้อมูลรายชื่อสมาชิกในกิลด์นี้
                      </td>
                    </tr>
                  ) : (
                    sortedMembers.map((member, idx) => (
                      <tr key={`${guild.guildId}_m_${idx}`} className="transition hover:bg-amber-500/5">
                        <td className="px-3.5 py-2.5 font-semibold text-white">
                          {member.name}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span
                            className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-semibold ${GUILD_ROLE_STYLES[member.role]}`}
                          >
                            {GUILD_ROLE_LABELS[member.role]}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-amber-100/85">
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <img
                              src={WEBSITE_THEME.classIcons[member.characterClass]}
                              alt={CLASS_DISPLAY_LABELS[member.characterClass]}
                              referrerPolicy="no-referrer"
                              className="h-4 w-4 shrink-0 rounded object-contain"
                            />
                            <span>{CLASS_DISPLAY_LABELS[member.characterClass]}</span>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-bold text-amber-300 tabular-nums">
                          Lv.{member.level}
                        </td>
                        <td className="hidden px-3.5 py-2.5 text-right text-emerald-300 tabular-nums sm:table-cell">
                          {member.contributedPoints.toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-amber-500/30 bg-black/40 px-5 py-2 text-xs font-semibold text-amber-100 transition hover:bg-stone-900"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. News Reader Modal                                                       */
/* -------------------------------------------------------------------------- */
export interface NewsReaderModalProps {
  article: NewsRecord | null;
  onClose: () => void;
  onStartGame: () => void;
  isMaintenance?: boolean;
}

export const NewsReaderModal: React.FC<NewsReaderModalProps> = ({
  article,
  onClose,
  onStartGame,
  isMaintenance = false,
}) => {
  const [imgErr, setImgErr] = useState(false);

  return (
    <ModalShell
      open={Boolean(article)}
      onClose={onClose}
      title={article?.title ?? 'รายละเอียดการอัพเดท'}
      subtitle={
        article
          ? `${
              article.category === 'patch'
                ? 'แพตช์อัปเดต'
                : article.category === 'event'
                  ? 'กิจกรรมพิเศษ'
                  : 'ประกาศเซิร์ฟเวอร์'
            } · ${article.publishedAtLabel}`
          : undefined
      }
      maxWidthClass="max-w-2xl"
    >
      {article && (
        <div className="space-y-4">
          <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-amber-500/25 bg-gradient-to-br from-[#281016] via-[#130d15] to-[#09070b]">
            {!imgErr && article.thumbnailUrl ? (
              <img
                src={article.thumbnailUrl}
                alt={article.title}
                referrerPolicy="no-referrer"
                onError={() => setImgErr(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-amber-200/70">
                <Swords className="h-10 w-10 text-red-400" />
                <span className="font-display text-sm tracking-wider">{WEBSITE_THEME.brandName}</span>
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#100c12]/80 via-transparent to-transparent" />
          </div>

          <p className="text-sm font-medium leading-relaxed text-amber-100/95">{article.summary}</p>
          <div className="whitespace-pre-line rounded-xl border border-amber-500/15 bg-black/40 p-4 text-sm leading-relaxed text-amber-100/80">
            {article.content}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-amber-500/25 bg-black/40 px-4 py-2 text-xs font-semibold text-amber-100 transition hover:bg-stone-900"
            >
              ปิดหน้าต่าง
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartGame();
              }}
              aria-disabled={isMaintenance}
              className={
                isMaintenance
                  ? 'inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-[#1a1611] px-4 py-2 text-xs font-bold text-amber-200/85 transition hover:border-amber-300/70'
                  : 'inline-flex items-center gap-2 rounded-xl border border-red-400/60 bg-gradient-to-b from-red-600 to-red-800 px-5 py-2 text-xs font-bold text-white shadow-[0_0_16px_rgba(220,38,38,0.45)] transition hover:brightness-110'
              }
            >
              {isMaintenance ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  <span>ปิดปรับปรุงเซิร์ฟเวอร์</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>เริ่มเกมเลย</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. Library Encyclopedia Modal                                              */
/* -------------------------------------------------------------------------- */
export interface LibraryReaderModalProps {
  open: boolean;
  onClose: () => void;
  guides: LibraryGuideRecord[];
  activeGuideId: LibraryGuideId;
  onSelectGuide: (id: LibraryGuideId) => void;
}

export const LibraryReaderModal: React.FC<LibraryReaderModalProps> = ({
  open,
  onClose,
  guides,
  activeGuideId,
  onSelectGuide,
}) => {
  const activeGuide = guides.find((g) => g.id === activeGuideId) ?? guides[0];

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="ห้องสมุดข้อมูลเกม AetherKnight"
      subtitle="คลังความรู้ครบทุกคลาส ดันเจี้ยน บอส และระบบตีบวกที่เชื่อมต่อกับตัวเกมจริง"
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-amber-500/20 bg-black/45 p-1">
          {guides.map((guide) => {
            const active = guide.id === activeGuide?.id;
            return (
              <button
                key={guide.id}
                type="button"
                onClick={() => onSelectGuide(guide.id)}
                className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-gradient-to-b from-red-700 to-red-900 text-white shadow'
                    : 'text-amber-100/75 hover:text-white'
                }`}
              >
                {guide.title}
              </button>
            );
          })}
        </div>

        {activeGuide && (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-500/20 bg-[#181119] p-4">
              <div className="flex items-center gap-2 text-amber-300">
                <BookOpen className="h-4 w-4 shrink-0" />
                <h3 className="text-base font-bold">{activeGuide.title}</h3>
              </div>
              <p className="mt-1 text-xs font-medium text-amber-200/75">{activeGuide.subtitle}</p>
              <p className="mt-2 text-sm text-amber-100/85">{activeGuide.summary}</p>
            </div>

            <div className="space-y-3">
              {activeGuide.sections.map((sec, idx) => (
                <div
                  key={`${activeGuide.id}_sec_${idx}`}
                  className="rounded-xl border border-amber-500/15 bg-black/40 p-4"
                >
                  <h4 className="text-sm font-bold text-amber-200">{sec.heading}</h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-amber-100/80">{sec.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. Launcher & Patch Download Info Modal                                    */
/* -------------------------------------------------------------------------- */
export interface LauncherModalProps {
  open: boolean;
  onClose: () => void;
  patchVersion: string;
  onLaunchGameFullscreen: () => void;
  isMaintenance?: boolean;
}

export const LauncherModal: React.FC<LauncherModalProps> = ({
  open,
  onClose,
  patchVersion,
  onLaunchGameFullscreen,
  isMaintenance = false,
}) => {
  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="AetherKnight Launcher & ดาวน์โหลดแพทช์"
      subtitle={`เวอร์ชันล่าสุด ${patchVersion} · รองรับทั้ง PC และมือถือในโหมดเต็มจอแนวนอน`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {isMaintenance && (
          <div className="rounded-xl border border-[#d4af5f]/55 bg-gradient-to-b from-[#17283f] to-[#0a1627] p-4 text-center shadow-[0_0_24px_rgba(212,175,95,0.16)]">
            <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-full border border-[#f2d38a]/60 bg-[#0d1f35] text-[#f2d38a]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-extrabold leading-relaxed text-[#fff2c6]">
              {MAINTENANCE_NOTICE_MESSAGE}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-amber-500/20 bg-black/45 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-200">
              <Monitor className="h-4 w-4 text-red-400" />
              <span>WebGL 3D Client (PC / Mac)</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-amber-100/70">
              ดาวน์โหลดแพทช์และแคชโมเดล 3D เข้าเครื่องอัตโนมัติ ไม่ต้องติดตั้งไฟล์เสริม เล่นได้ทันทีเต็มหน้าจอ
            </p>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-black/45 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-200">
              <Smartphone className="h-4 w-4 text-amber-300" />
              <span>Mobile Landscape Mode</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-amber-100/70">
              เมื่อกดเริ่มเกม ระบบจะขยายเต็มจอและปรับสู่โหมดแนวนอนอัตโนมัติพร้อมปุ่มควบคุมครบมือ
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isMaintenance}
          onClick={() => {
            if (isMaintenance) return;
            onClose();
            onLaunchGameFullscreen();
          }}
          className={
            isMaintenance
              ? 'flex min-h-[48px] w-full cursor-not-allowed items-center justify-center gap-2.5 rounded-xl border border-[#7dd3fc]/25 bg-[#0c1a2c] px-6 py-3 text-sm font-bold text-[#9ec5e6]/75'
              : 'flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-red-400/70 bg-gradient-to-b from-red-600 via-red-700 to-red-900 px-6 py-3 text-sm font-bold text-white shadow-[0_0_26px_rgba(220,38,38,0.55)] transition hover:brightness-110'
          }
        >
          {isMaintenance ? (
            <>
              <Lock className="h-4 w-4 text-[#f2d38a]" />
              <span>ล็อกปุ่มเข้าเกมชั่วคราว (เซิร์ฟเวอร์ปิดปรับปรุง)</span>
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              <span>เปิด Launcher ดาวน์โหลดแพทช์ &amp; ขยายเต็มจอทันที</span>
            </>
          )}
        </button>
      </div>
    </ModalShell>
  );
};

/* -------------------------------------------------------------------------- */
/* 6b. Server Maintenance Notice Modal                                        */
/* -------------------------------------------------------------------------- */
export const ServerMaintenanceModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => (
  <ModalShell
    open={open}
    onClose={onClose}
    title="ประกาศปิดปรับปรุงเซิร์ฟเวอร์"
    subtitle="AetherKnight Server Maintenance"
    maxWidthClass="max-w-md"
  >
    <div className="space-y-4 py-2 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#d4af5f]/60 bg-[#0d2138] text-[#f2d38a] shadow-[0_0_24px_rgba(242,211,138,0.2)]">
        <AlertTriangle className="h-7 w-7" aria-hidden="true" />
      </div>
      <div className="rounded-xl border border-[#d4af5f]/40 bg-[#081525] px-4 py-4">
        <p className="text-sm font-extrabold leading-relaxed text-[#fff2c6] sm:text-base">
          {MAINTENANCE_NOTICE_MESSAGE}
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="frost-gold-btn inline-flex min-h-[42px] items-center justify-center px-8 py-2 text-sm font-extrabold text-[#1c1304]"
      >
        รับทราบ
      </button>
    </div>
  </ModalShell>
);

/* -------------------------------------------------------------------------- */
/* 7. Privacy Statement Modal                                                 */
/* -------------------------------------------------------------------------- */
export const PrivacyModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => (
  <ModalShell
    open={open}
    onClose={onClose}
    title="Privacy Statement — AetherKnight"
    subtitle="นโยบายความเป็นส่วนตัวและการจัดเก็บข้อมูลบัญชีผู้เล่น"
    maxWidthClass="max-w-xl"
  >
    <div className="space-y-3 text-xs leading-relaxed text-amber-100/80 sm:text-sm">
      <p>
        1. ข้อมูลบัญชีผู้ใช้ (อีเมลและตัวระบุบัญชี) จัดเก็บภายใต้ระบบรักษาความปลอดภัยมาตรฐานและสิทธิ์การเข้าถึงระดับเจ้าของบัญชีเท่านั้น ไม่มีการเปิดเผยอีเมลสู่สาธารณะ
      </p>
      <p>
        2. ข้อมูลตัวละคร เลเวล คลาส และกิลด์จะแสดงเฉพาะส่วนที่ไม่ระบุตัวตนส่วนบุคคลบนตารางอันดับผู้เล่น (Leaderboard) เพื่อความโปร่งใสในการจัดอันดับภายในเกม
      </p>
      <p>
        3. ประวัติการเติมเงินและ Aether Points ถูกบันทึกเป็นเอกสารตรวจสอบแบบแก้ไขย้อนหลังไม่ได้ภายใต้บัญชีของผู้ใช้งานเองเท่านั้น
      </p>
    </div>
  </ModalShell>
);
